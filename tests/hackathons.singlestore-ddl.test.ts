import { randomBytes } from "node:crypto";
import mysql, { type RowDataPacket } from "mysql2/promise";
import { describe, expect, it } from "vitest";
import {
  hackathonMigrationStatements,
  migrateProjectIds,
} from "../scripts/migrate-hackathons.mjs";

const connect = () =>
  mysql.createConnection({
    host: process.env.SINGLESTORE_HOST,
    port: Number(process.env.SINGLESTORE_PORT),
    user: process.env.SINGLESTORE_USER,
    password: process.env.SINGLESTORE_PASSWORD,
    database: process.env.SINGLESTORE_DB_NAME,
    ssl: {},
  });

describe.skipIf(process.env.RUN_SINGLESTORE_HACKATHON_TESTS !== "1")(
  "SingleStore migration and write locks",
  () => {
    it("runs each schema statement against disposable tables and preserves an existing Project", async () => {
      const prefix = `qa_${randomBytes(4).toString("hex")}`;
      const names = [
        "hackathon_events",
        "hackathon_team_members",
        "hackathon_teams",
        "hackathon_votes",
      ];
      const [events, members, teams, votes, ...projectChanges] =
        await hackathonMigrationStatements(prefix);
      const connection = await connect();
      try {
        for (const [index, statement] of [
          events!,
          members!,
          teams!,
          votes!,
        ].entries()) {
          const table = `${prefix}_${names[index]}`;
          try {
            await connection.query(statement);
            if (names[index] === "hackathon_team_members") {
              await connection.query(
                `INSERT INTO \`${table}\` VALUES ('event','account','team',1)`,
              );
              await expect(
                connection.query(
                  `INSERT INTO \`${table}\` VALUES ('event','account','other',1)`,
                ),
              ).rejects.toMatchObject({ code: "ER_DUP_ENTRY" });
            }
            if (names[index] === "hackathon_votes") {
              await connection.query(
                `INSERT INTO \`${table}\` VALUES ('event','account','team')`,
              );
              await expect(
                connection.query(
                  `INSERT INTO \`${table}\` VALUES ('event','account','other')`,
                ),
              ).rejects.toMatchObject({ code: "ER_DUP_ENTRY" });
            }
          } finally {
            await connection.query(`DROP TABLE IF EXISTS \`${table}\``);
          }
        }

        const projects = `${prefix}_projects`;
        try {
          await connection.query(
            `CREATE TABLE \`${projects}\` (id INT PRIMARY KEY, name TEXT)`,
          );
          await connection.query(
            `INSERT INTO \`${projects}\` VALUES (1,'Legacy Project')`,
          );
          for (const statement of projectChanges)
            await connection.query(statement);
          const [rows] = await connection.query<RowDataPacket[]>(
            `SELECT * FROM \`${projects}\``,
          );
          expect(rows).toEqual([
            {
              id: 1,
              name: "Legacy Project",
              project_type: "Project",
              team_member_ids: "[]",
            },
          ]);
        } finally {
          await connection.query(`DROP TABLE IF EXISTS \`${projects}\``);
        }
      } finally {
        await connection.end();
      }
    }, 20_000);

    it("widens a legacy team link without losing links or rounding large IDs", async () => {
      const prefix = `qa_${randomBytes(4).toString("hex")}`;
      const table = `${prefix}_hackathon_teams`;
      const [, , teams] = await hackathonMigrationStatements(prefix);
      const connection = await connect();
      try {
        await connection.query(teams!);
        await connection.query(`INSERT INTO \`${table}\`
          (event_id,id,name,name_key,creator_user_id,creator_account_id,project_id)
          VALUES ('event','linked','Existing','existing',1,'account',42),
                 ('event','unlinked','New','new',2,'account2',NULL)`);
        await migrateProjectIds(connection, prefix);
        await migrateProjectIds(connection, prefix);
        const [backfill] = await connection.query<RowDataPacket[]>(
          `SELECT id, CAST(project_id AS CHAR) AS projectId FROM \`${table}\` ORDER BY id`,
        );
        expect(backfill).toEqual([
          { id: "linked", projectId: "42" },
          { id: "unlinked", projectId: null },
        ]);
        await connection.query(
          `UPDATE \`${table}\` SET project_id = ? WHERE id = 'unlinked'`,
          [9_007_199_254_740_993n],
        );
        const [updated] = await connection.query<RowDataPacket[]>(
          `SELECT CAST(project_id AS CHAR) AS projectId FROM \`${table}\` WHERE id = 'unlinked'`,
        );
        expect(updated).toEqual([{ projectId: "9007199254740993" }]);
      } finally {
        await connection.query(`DROP TABLE IF EXISTS \`${table}\``);
        await connection.end();
      }
    }, 20_000);

    it("serializes concurrent event writes and rolls back a failed mutation", async () => {
      const prefix = `qa_${randomBytes(4).toString("hex")}`;
      const table = `${prefix}_hackathon_events`;
      const [migration] = await hackathonMigrationStatements(prefix);
      const first = await connect();
      const second = await connect();
      const lock = `UPDATE \`${table}\` SET mutation_version = mutation_version + 1 WHERE id = 'event'`;
      const select = `SELECT mutation_version, submissions_enabled FROM \`${table}\` WHERE id = 'event'`;
      try {
        await first.query(migration!);
        await first.query(`INSERT INTO \`${table}\` (
        id,title,description,location,event_at,submissions_start_at,submissions_end_at,voting_start_at,voting_end_at
      ) VALUES ('event','event','description','location',NOW(),NOW(),NOW(),NOW(),NOW())`);
        await first.beginTransaction();
        await second.beginTransaction();
        await first.query(lock);
        const secondWrite = second.query(lock);
        await first.query(
          `UPDATE \`${table}\` SET submissions_enabled = true WHERE id = 'event'`,
        );
        await first.commit();
        await secondWrite;
        const [current] = await second.query<RowDataPacket[]>(select);
        expect(current[0]).toMatchObject({
          mutation_version: 2,
          submissions_enabled: 1,
        });
        await second.rollback();
        const [committed] = await first.query<RowDataPacket[]>(select);
        expect(committed[0]).toMatchObject({
          mutation_version: 1,
          submissions_enabled: 1,
        });
      } finally {
        await second.rollback();
        await first.rollback();
        await first.query(`DROP TABLE IF EXISTS \`${table}\``);
        await Promise.all([first.end(), second.end()]);
      }
    }, 20_000);
  },
);
