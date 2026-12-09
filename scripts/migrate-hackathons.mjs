import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import mysql from "mysql2/promise";

/** @param {string} prefix @param {string} filename */
const migrationStatements = async (prefix, filename) => {
  if (!/^[a-z][a-z0-9_]{0,15}$/.test(prefix)) {
    throw new Error("Invalid SingleStore table prefix.");
  }
  const migration = await readFile(
    new URL(`../drizzle/${filename}`, import.meta.url),
    "utf8",
  );
  return migration
    .split("--> statement-breakpoint")
    .map((statement) =>
      statement.trim().replaceAll("`development_", `\`${prefix}_`),
    );
};

/** @param {string} prefix */
export const hackathonMigrationStatements = (prefix) =>
  migrationStatements(prefix, "0006_hackathons.sql");

/** @param {import("mysql2/promise").Connection} connection @param {string} prefix */
export const migrateProjectIds = async (connection, prefix) => {
  const [add, backfill, drop, rename] = await migrationStatements(
    prefix,
    "0007_bigint_project_ids.sql",
  );
  if (!add || !backfill || !drop || !rename)
    throw new Error("Missing Project ID migration statements.");

  const [columns] = await connection.query(
    "SELECT COLUMN_NAME, DATA_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?",
    [`${prefix}_hackathon_teams`],
  );
  const types = new Map(
    /** @type {import("mysql2/promise").RowDataPacket[]} */ (columns).map(
      (row) => [row.COLUMN_NAME, row.DATA_TYPE],
    ),
  );
  const current = types.get("project_id");
  const staging = types.get("project_id_bigint");
  if (current === "bigint") return;
  if (
    (current && current !== "int") ||
    (staging && staging !== "bigint") ||
    (!current && !staging)
  ) {
    throw new Error(`Unexpected ${prefix}_hackathon_teams Project ID schema.`);
  }

  // DDL commits per statement. If interrupted after DROP, the staging column
  // already holds the copied values and only needs renaming on retry.
  if (current) {
    if (!staging) await connection.query(add);
    await connection.query(backfill);
    await connection.query(drop);
  }
  await connection.query(rename);
};

/** @param {import("mysql2/promise").Connection} connection @param {string} prefix */
export const migrateManualPhases = async (connection, prefix) => {
  const statements = await migrationStatements(
    prefix,
    "0008_manual_hackathon_phases.sql",
  );
  const [rows] = await connection.query(
    "SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?",
    [`${prefix}_hackathon_events`],
  );
  const columns = new Set(
    /** @type {import("mysql2/promise").RowDataPacket[]} */ (rows).map(
      (row) => row.COLUMN_NAME,
    ),
  );

  for (const statement of statements) {
    const add = /ADD COLUMN `(\w+)`/.exec(statement)?.[1];
    const rename = /CHANGE `(\w+)` `(\w+)`/.exec(statement);
    const legacy = /WHEN `(\w+_enabled)` AND/.exec(statement)?.[1];
    const drop = /DROP COLUMN `(\w+)`/.exec(statement)?.[1];
    if (add) {
      if (!columns.has(add)) {
        await connection.query(statement);
        columns.add(add);
      }
    } else if (rename?.[1] && rename[2]) {
      if (!columns.has(rename[2])) {
        await connection.query(statement);
        columns.delete(rename[1]);
        columns.add(rename[2]);
      }
    } else if (legacy) {
      // The first DROP removes this marker only after the backfill succeeds.
      if (columns.has(legacy)) await connection.query(statement);
    } else if (drop) {
      if (columns.has(drop)) {
        await connection.query(statement);
        columns.delete(drop);
      }
    } else {
      throw new Error("Unrecognized hackathon phase migration statement.");
    }
  }
};

/** @param {import("mysql2/promise").Connection} connection @param {string} prefix */
export const migrateHackathons = async (connection, prefix) => {
  const statements = await hackathonMigrationStatements(prefix);
  const [columns] = await connection.query(
    "SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?",
    [`${prefix}_projects`],
  );
  const existing = new Set(
    /** @type {import("mysql2/promise").RowDataPacket[]} */ (columns).map(
      (row) => row.COLUMN_NAME,
    ),
  );
  if (!existing.has("id")) {
    throw new Error(
      `The existing ${prefix}_projects table is required. Apply the base schema first.`,
    );
  }

  for (const statement of statements) {
    const column = /ADD COLUMN `([^`]+)`/.exec(statement)?.[1];
    if (column && existing.has(column)) continue;
    await connection.query(statement);
  }
  await migrateProjectIds(connection, prefix);
  await migrateManualPhases(connection, prefix);
};

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  const {
    NODE_ENV = "development",
    SINGLESTORE_HOST: host,
    SINGLESTORE_PORT: port,
    SINGLESTORE_USER: user,
    SINGLESTORE_PASSWORD: password,
    SINGLESTORE_DB_NAME: database,
  } = process.env;
  if (!["development", "test", "production"].includes(NODE_ENV)) {
    throw new Error("NODE_ENV must be development, test, or production.");
  }
  if (!host || !port || !user || !database)
    throw new Error("Configure SINGLESTORE_* before migrating.");
  const connection = await mysql.createConnection({
    host,
    port: Number(port),
    user,
    password,
    database,
    ssl: {},
  });
  try {
    await migrateHackathons(connection, NODE_ENV);
    console.log(`Hackathon schema is ready for ${NODE_ENV}.`);
  } finally {
    await connection.end();
  }
}
