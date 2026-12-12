import { randomBytes } from "node:crypto";
import mysql, { type RowDataPacket } from "mysql2/promise";
import { describe, expect, it, vi } from "vitest";
import {
  hackathonMigrationStatements,
  migrateCommunityTables,
  migrateDedicatedSubmissions,
  migrateManualPhases,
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
    it("upgrades main's Projects and News in place and resumes an interrupted backfill", async () => {
      const prefix = `qa_${randomBytes(4).toString("hex")}`;
      const projects = `${prefix}_projects`;
      const news = `${prefix}_news_posts`;
      const connection = await connect();
      try {
        await connection.query(
          "CREATE TABLE ?? (id INT AUTO_INCREMENT PRIMARY KEY, github_id INT, github_url TEXT, KEY github_id_index (github_id))",
          [projects],
        );
        await connection.query(
          "CREATE TABLE ?? (id INT AUTO_INCREMENT PRIMARY KEY, user_id BIGINT NOT NULL, content TEXT)",
          [news],
        );
        await connection.query(
          "INSERT INTO ?? (github_id, github_url) VALUES (123,'https://github.com/example/project'), (NULL,NULL)",
          [projects],
        );
        await connection.query(
          "INSERT INTO ?? (user_id, content) VALUES (9007199254740993,'Keep this post')",
          [news],
        );

        const query = connection.query.bind(connection);
        const interrupt = vi.spyOn(connection, "query").mockImplementation(((
          sql: string,
          params?: unknown[],
        ) => {
          if (sql.startsWith("UPDATE ?? SET last_edited_by_user_id"))
            return Promise.reject(new Error("Interrupted after ADD COLUMN"));
          return query(sql, params);
        }) as typeof connection.query);
        try {
          await expect(
            migrateCommunityTables(connection, prefix),
          ).rejects.toThrow("Interrupted after ADD COLUMN");
        } finally {
          interrupt.mockRestore();
        }

        await migrateCommunityTables(connection, prefix);
        const [projectRows] = await connection.query<RowDataPacket[]>(
          "SELECT repo_url, include_readme FROM ?? ORDER BY id",
          [projects],
        );
        expect(projectRows).toEqual([
          { repo_url: "https://github.com/example/project", include_readme: 0 },
          { repo_url: null, include_readme: 0 },
        ]);
        const [projectColumns] = await connection.query<RowDataPacket[]>(
          "SHOW COLUMNS FROM ??",
          [projects],
        );
        expect(projectColumns.map(({ Field }) => Field)).toEqual([
          "id",
          "repo_url",
          "include_readme",
        ]);
        const newsRows = async () => {
          const [rows] = await connection.query<RowDataPacket[]>(
            "SELECT content, CAST(last_edited_by_user_id AS CHAR) AS editor FROM ??",
            [news],
          );
          return rows;
        };
        expect(await newsRows()).toEqual([
          { content: "Keep this post", editor: "9007199254740993" },
        ]);

        await connection.query("UPDATE ?? SET last_edited_by_user_id = 42", [
          news,
        ]);
        await connection.query("ALTER TABLE ?? ADD COLUMN github_url TEXT", [
          projects,
        ]);
        await connection.query(
          "UPDATE ?? SET github_url = 'https://github.com/example/other' WHERE repo_url IS NOT NULL",
          [projects],
        );
        await expect(
          migrateCommunityTables(connection, prefix),
        ).rejects.toThrow("Resolve conflicting github_url and repo_url");
        await connection.query(
          "UPDATE ?? SET github_url = IF(repo_url IS NULL, 'https://example.com/repo', repo_url)",
          [projects],
        );
        await connection.query(
          "UPDATE ?? SET include_readme = true WHERE repo_url IS NOT NULL",
          [projects],
        );
        await migrateCommunityTables(connection, prefix);
        expect(await newsRows()).toEqual([
          { content: "Keep this post", editor: "42" },
        ]);
        const [readmes] = await connection.query<RowDataPacket[]>(
          "SELECT repo_url, include_readme FROM ?? ORDER BY id",
          [projects],
        );
        expect(readmes).toEqual([
          { repo_url: "https://github.com/example/project", include_readme: 1 },
          { repo_url: "https://example.com/repo", include_readme: 0 },
        ]);
      } finally {
        try {
          for (const table of [projects, news]) {
            await connection.query("DROP TABLE IF EXISTS ??", [table]);
          }
        } finally {
          await connection.end();
        }
      }
    }, 60_000);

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
        const submissions = `${prefix}_hackathon_submissions`;
        try {
          await connection.query(
            `CREATE TABLE \`${projects}\` (id INT PRIMARY KEY, name TEXT)`,
          );
          await connection.query(
            `INSERT INTO \`${projects}\` VALUES (1,'Legacy Project')`,
          );
          await migrateDedicatedSubmissions(connection, prefix);
          const [entries] = await connection.query<RowDataPacket[]>(
            "SELECT team_id FROM ??",
            [submissions],
          );
          expect(entries).toEqual([]);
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
          await connection.query("DROP TABLE IF EXISTS ??", [submissions]);
          await connection.query(`DROP TABLE IF EXISTS \`${projects}\``);
        }
      } finally {
        await connection.end();
      }
    }, 20_000);

    it("blocks legacy Project rows and installs one submission per event and team without changing ordinary Projects", async () => {
      const prefix = `qa_${randomBytes(4).toString("hex")}`;
      const projects = `${prefix}_projects`;
      const submissions = `${prefix}_hackathon_submissions`;
      const teams = `${prefix}_hackathon_teams`;
      const [, , createTeams, , ...projectChanges] =
        await hackathonMigrationStatements(prefix);
      const connection = await connect();
      try {
        await connection.query(
          `CREATE TABLE \`${projects}\` (id INT PRIMARY KEY, name TEXT)`,
        );
        await connection.query(createTeams!);
        for (const change of projectChanges) await connection.query(change);
        await connection.query(`INSERT INTO \`${projects}\` (id,name,project_type)
          VALUES (1,'Community Build','Project'),(2,'Legacy Entry','Hackathon Submission')`);
        await expect(
          migrateDedicatedSubmissions(connection, prefix),
        ).rejects.toThrow("Remove or archive legacy Hackathon Submission rows");
        const [before] = await connection.query<RowDataPacket[]>(
          `SELECT id,project_type FROM \`${projects}\` ORDER BY id`,
        );
        expect(before).toEqual([
          { id: 1, project_type: "Project" },
          { id: 2, project_type: "Hackathon Submission" },
        ]);
        await connection.query(`DELETE FROM \`${projects}\` WHERE id = 2`);
        await migrateDedicatedSubmissions(connection, prefix);
        await migrateDedicatedSubmissions(connection, prefix);
        const [after] = await connection.query<RowDataPacket[]>(
          `SELECT * FROM \`${projects}\``,
        );
        expect(after).toEqual([{ id: 1, name: "Community Build" }]);
        const [teamColumns] = await connection.query<RowDataPacket[]>(
          `SHOW COLUMNS FROM \`${teams}\``,
        );
        expect(teamColumns.map((column) => column.Field)).not.toContain(
          "project_id",
        );
        const add = (eventId: string) =>
          connection.query(
            `INSERT INTO \`${submissions}\` (event_id,team_id,name,description,repo_url,created_on,updated_on)
           VALUES (?,'team','Entry','','https://example.com',NOW(),NOW())`,
            [eventId],
          );
        await add("event-a");
        await expect(add("event-a")).rejects.toMatchObject({
          code: "ER_DUP_ENTRY",
        });
        await add("event-b");
      } finally {
        try {
          for (const table of [submissions, teams, projects]) {
            await connection.query(`DROP TABLE IF EXISTS \`${table}\``);
          }
        } finally {
          await connection.end();
        }
      }
    }, 60_000);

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

    it("preserves legacy schedules and status in place and resumes a partial migration", async () => {
      const prefix = `qa_${randomBytes(4).toString("hex")}`;
      const table = `${prefix}_hackathon_events`;
      const [migration] = await hackathonMigrationStatements(prefix);
      const connection = await connect();
      const rows = async () => {
        const [result] = await connection.query<RowDataPacket[]>(`
          SELECT id,
            CAST(submissions_scheduled_start_at AS CHAR) AS scheduledStart,
            CAST(submissions_scheduled_end_at AS CHAR) AS scheduledEnd,
            CAST(submissions_actual_start_at AS CHAR) AS submittedFrom,
            CAST(submissions_actual_end_at AS CHAR) AS submittedUntil,
            CAST(voting_actual_start_at AS CHAR) AS votedFrom,
            CAST(voting_actual_end_at AS CHAR) AS votedUntil
          FROM \`${table}\` ORDER BY id`);
        return result;
      };
      try {
        await connection.query(migration!);
        await connection.query(`INSERT INTO \`${table}\` (
          id, title, description, location, event_at,
          submissions_start_at, submissions_end_at, submissions_enabled, submissions_closed_at,
          voting_start_at, voting_end_at, voting_enabled, voting_closed_at
        ) VALUES
          ('active','Event','Description','Location','2000-01-01',
            '2000-01-01','2099-01-01',true,NULL,'2099-01-01','2099-01-02',false,NULL),
          ('completed','Event','Description','Location','2000-01-01',
            '2000-01-01','2000-01-03',true,'2000-01-02','2000-01-03','2000-01-04',true,NULL),
          ('pending','Event','Description','Location','2099-01-01',
            '2099-01-01','2099-01-02',true,NULL,'2099-01-02','2099-01-03',false,NULL)`);
        const query = connection.query.bind(connection);
        const interrupt = vi.spyOn(connection, "query").mockImplementation(((
          sql: string,
          values?: unknown[],
        ) => {
          if (sql.includes("DROP COLUMN `submissions_start_at`")) {
            return Promise.reject(new Error("Interrupted after backfill"));
          }
          return query(sql, values);
        }) as typeof connection.query);
        try {
          await expect(migrateManualPhases(connection, prefix)).rejects.toThrow(
            "Interrupted after backfill",
          );
        } finally {
          interrupt.mockRestore();
        }
        await migrateManualPhases(connection, prefix);
        expect(await rows()).toEqual([
          {
            id: "active",
            scheduledStart: "2000-01-01 00:00:00",
            scheduledEnd: "2099-01-01 00:00:00",
            submittedFrom: "2000-01-01 00:00:00",
            submittedUntil: null,
            votedFrom: null,
            votedUntil: null,
          },
          {
            id: "completed",
            scheduledStart: "2000-01-01 00:00:00",
            scheduledEnd: "2000-01-03 00:00:00",
            submittedFrom: "2000-01-01 00:00:00",
            submittedUntil: "2000-01-02 00:00:00",
            votedFrom: "2000-01-03 00:00:00",
            votedUntil: "2000-01-04 00:00:00",
          },
          {
            id: "pending",
            scheduledStart: "2099-01-01 00:00:00",
            scheduledEnd: "2099-01-02 00:00:00",
            submittedFrom: null,
            submittedUntil: null,
            votedFrom: null,
            votedUntil: null,
          },
        ]);
        await connection.query(
          `UPDATE \`${table}\` SET submissions_scheduled_start_at = NULL WHERE id = 'pending'`,
        );
        const afterEdit = await rows();
        await migrateManualPhases(connection, prefix);
        expect(await rows()).toEqual(afterEdit);
        expect(afterEdit[2]?.scheduledStart).toBeNull();
      } finally {
        await connection.query(`DROP TABLE IF EXISTS \`${table}\``);
        await connection.end();
      }
    }, 60_000);

    it("serializes concurrent event writes and rolls back a failed mutation", async () => {
      const prefix = `qa_${randomBytes(4).toString("hex")}`;
      const table = `${prefix}_hackathon_events`;
      const [migration] = await hackathonMigrationStatements(prefix);
      const first = await connect();
      const second = await connect();
      const lock = `UPDATE \`${table}\` SET mutation_version = mutation_version + 1 WHERE id = 'event'`;
      const select = `SELECT mutation_version, submissions_actual_start_at IS NOT NULL AS started FROM \`${table}\` WHERE id = 'event'`;
      try {
        await first.query(migration!);
        await migrateManualPhases(first, prefix);
        await first.query(`INSERT INTO \`${table}\` (
        id,title,description,location,event_at
      ) VALUES ('event','event','description','location',NOW())`);
        await first.beginTransaction();
        await second.beginTransaction();
        await first.query(lock);
        const secondWrite = second.query(lock);
        await first.query(
          `UPDATE \`${table}\` SET submissions_actual_start_at = UTC_TIMESTAMP() WHERE id = 'event'`,
        );
        await first.commit();
        await secondWrite;
        const [current] = await second.query<RowDataPacket[]>(select);
        expect(current[0]).toMatchObject({
          mutation_version: 2,
          started: 1,
        });
        await second.rollback();
        const [committed] = await first.query<RowDataPacket[]>(select);
        expect(committed[0]).toMatchObject({
          mutation_version: 1,
          started: 1,
        });
      } finally {
        await second.rollback();
        await first.rollback();
        await first.query(`DROP TABLE IF EXISTS \`${table}\``);
        await Promise.all([first.end(), second.end()]);
      }
    }, 60_000);
  },
);
