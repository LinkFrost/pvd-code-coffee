import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import mysql from "mysql2/promise";

/** @param {string} prefix */
const validatePrefix = (prefix) => {
  if (!/^[a-z][a-z0-9_]{0,15}$/.test(prefix)) {
    throw new Error("Invalid SingleStore table prefix.");
  }
};

/** @param {string} prefix @param {string} filename */
const migrationStatements = async (prefix, filename) => {
  validatePrefix(prefix);
  const migration = await readFile(
    new URL(`../drizzle/${filename}`, import.meta.url),
    "utf8",
  );
  return migration
    .split("--> statement-breakpoint")
    .map((statement) =>
      statement
        .trim()
        .replace(/^(?:--[^\r\n]*(?:\r?\n|$)\s*)+/, "")
        .replaceAll("`development_", `\`${prefix}_`),
    )
    .filter(Boolean);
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
export const migrateDedicatedSubmissions = async (connection, prefix) => {
  const [guard, create, ...drops] = await migrationStatements(
    prefix,
    "0009_dedicated_hackathon_submissions.sql",
  );
  if (!guard || !create)
    throw new Error("Missing submission migration statements.");

  const [columns] = await connection.query(
    "SELECT TABLE_NAME, COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN (?, ?)",
    [`${prefix}_projects`, `${prefix}_hackathon_teams`],
  );
  const existing = new Set(
    /** @type {import("mysql2/promise").RowDataPacket[]} */ (columns).map(
      (row) => `${row.TABLE_NAME}.${row.COLUMN_NAME}`,
    ),
  );
  if (!existing.has(`${prefix}_projects.id`)) {
    throw new Error(
      `The existing ${prefix}_projects table is required. Apply the base schema first.`,
    );
  }

  if (existing.has(`${prefix}_projects.project_type`))
    await connection.query(guard);
  await connection.query(create);

  // An interrupted 0007 may have left its staging column in place.
  if (existing.has(`${prefix}_hackathon_teams.project_id_bigint`))
    await connection.query("ALTER TABLE ?? DROP COLUMN `project_id_bigint`", [
      `${prefix}_hackathon_teams`,
    ]);

  for (const statement of drops) {
    const match = /ALTER TABLE `(\w+)` DROP COLUMN `(\w+)`/.exec(statement);
    if (!match) throw new Error("Unrecognized submission migration statement.");
    if (existing.has(`${match[1]}.${match[2]}`))
      await connection.query(statement);
  }
};

/** @param {import("mysql2/promise").Connection} connection @param {string} prefix */
export const migrateHackathonShortDescription = async (connection, prefix) => {
  const [add] = await migrationStatements(
    prefix,
    "0010_hackathon_short_description.sql",
  );
  if (!add) throw new Error("Missing hackathon short description migration.");

  const [columns] = await connection.query(
    "SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = 'short_description'",
    [`${prefix}_hackathon_events`],
  );
  if (Array.isArray(columns) && columns.length === 0)
    await connection.query(add);
};

/** @param {import("mysql2/promise").Connection} connection @param {string} prefix */
export const migrateHackathons = async (connection, prefix) => {
  const statements = await hackathonMigrationStatements(prefix);
  await connection.query("SELECT id FROM ?? LIMIT 0", [`${prefix}_projects`]);

  for (const statement of statements) {
    // The historical Project metadata is no longer needed.
    if (statement.startsWith("CREATE TABLE")) await connection.query(statement);
  }
  await migrateDedicatedSubmissions(connection, prefix);
  await migrateManualPhases(connection, prefix);
  await migrateHackathonShortDescription(connection, prefix);
};

/** @param {import("mysql2/promise").Connection} connection @param {string} table */
const tableColumns = async (connection, table) => {
  /** @type {[import("mysql2/promise").RowDataPacket[], unknown]} */
  const [columns] = await connection.query(
    "SELECT COLUMN_NAME, DATA_TYPE, IS_NULLABLE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?",
    [table],
  );
  return new Map(columns.map((column) => [column.COLUMN_NAME, column]));
};

/** @param {import("mysql2/promise").Connection} connection @param {string} table */
const prepareProjectsUpgrade = async (connection, table) => {
  const columns = await tableColumns(connection, table);
  const id = columns.get("id");
  if (!id) {
    throw new Error(
      `The existing ${table} table is required. Apply the base schema first.`,
    );
  }
  // Sharded SingleStore AUTO_INCREMENT IDs already use BIGINT, including the
  // old Projects schema. Don't try to rewrite a nonstandard primary key in place.
  if (id.DATA_TYPE !== "bigint") {
    throw new Error(
      `Expected ${table}.id to be BIGINT. Review the existing primary key before upgrading.`,
    );
  }
  const hasLegacyUrl = columns.has("github_url");
  const hasRepoUrl = columns.has("repo_url");
  if (!hasLegacyUrl && !hasRepoUrl) {
    throw new Error(`Expected ${table} to have github_url or repo_url.`);
  }
  if (hasLegacyUrl && hasRepoUrl) {
    /** @type {[import("mysql2/promise").RowDataPacket[], unknown]} */
    const [conflicts] = await connection.query(
      "SELECT id FROM ?? WHERE github_url IS NOT NULL AND repo_url IS NOT NULL AND BINARY github_url <> BINARY repo_url LIMIT 1",
      [table],
    );
    if (conflicts.length > 0) {
      throw new Error(
        `Resolve conflicting github_url and repo_url values in ${table} before upgrading.`,
      );
    }
  }

  return async () => {
    if (!hasRepoUrl) {
      await connection.query("ALTER TABLE ?? CHANGE github_url repo_url", [
        table,
      ]);
    } else if (hasLegacyUrl) {
      await connection.query(
        "UPDATE ?? SET repo_url = github_url WHERE repo_url IS NULL AND github_url IS NOT NULL",
        [table],
      );
      await connection.query("ALTER TABLE ?? DROP COLUMN github_url", [table]);
    }
    if (!columns.has("include_readme")) {
      await connection.query(
        "ALTER TABLE ?? ADD COLUMN include_readme BOOLEAN NOT NULL DEFAULT false",
        [table],
      );
    }
    if (columns.has("github_id")) {
      /** @type {[import("mysql2/promise").RowDataPacket[], unknown]} */
      const [indexes] = await connection.query("SHOW INDEX FROM ??", [table]);
      if (indexes.some((index) => index.Key_name === "github_id_index")) {
        await connection.query("ALTER TABLE ?? DROP INDEX github_id_index", [
          table,
        ]);
      }
      await connection.query("ALTER TABLE ?? DROP COLUMN github_id", [table]);
    }
  };
};

/** @param {import("mysql2/promise").Connection} connection @param {string} table */
const prepareNewsUpgrade = async (connection, table) => {
  const columns = await tableColumns(connection, table);
  if (!columns.has("id") || !columns.has("user_id")) {
    throw new Error(
      `The existing ${table} table is required. Apply the base schema first.`,
    );
  }
  const editor = columns.get("last_edited_by_user_id");
  if (
    editor &&
    (editor.DATA_TYPE !== "bigint" || editor.IS_NULLABLE !== "NO")
  ) {
    throw new Error(
      `Expected ${table}.last_edited_by_user_id to be BIGINT NOT NULL.`,
    );
  }
  return async () => {
    if (!editor) {
      // SingleStore populates existing rows with the implicit 0 for an added
      // NOT NULL BIGINT. No table rebuild or permanent DEFAULT is needed.
      await connection.query(
        "ALTER TABLE ?? ADD COLUMN last_edited_by_user_id BIGINT NOT NULL",
        [table],
      );
    }
    // Resumes if ADD succeeded before an interruption; preserve real editors.
    await connection.query(
      "UPDATE ?? SET last_edited_by_user_id = user_id WHERE last_edited_by_user_id = 0 AND user_id <> 0",
      [table],
    );
  };
};

/** @param {import("mysql2/promise").Connection} connection @param {string} prefix */
const prepareCommunityUpgrade = async (connection, prefix) => {
  validatePrefix(prefix);
  const projects = await prepareProjectsUpgrade(
    connection,
    `${prefix}_projects`,
  );
  const news = await prepareNewsUpgrade(connection, `${prefix}_news_posts`);
  return async () => {
    await news();
    await projects();
  };
};

/** @param {import("mysql2/promise").Connection} connection @param {string} prefix */
export const migrateCommunityTables = async (connection, prefix) => {
  const apply = await prepareCommunityUpgrade(connection, prefix);
  await apply();
};

/** @param {import("mysql2/promise").Connection} connection @param {string} prefix */
export const migrateRelease = async (connection, prefix) => {
  const applyCommunityChanges = await prepareCommunityUpgrade(
    connection,
    prefix,
  );

  // Create the five tables before renaming a column used by the old app. A
  // failed CREATE (e.g. table quota) then leaves ordinary Projects untouched.
  await migrateHackathons(connection, prefix);
  await applyCommunityChanges();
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
    await migrateRelease(connection, NODE_ENV);
    console.log(
      `Projects, News, and Hackathon schemas are ready for ${NODE_ENV}.`,
    );
  } finally {
    await connection.end();
  }
}
