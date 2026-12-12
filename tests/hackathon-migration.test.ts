import type { Connection } from "mysql2/promise";
import { expect, it, vi } from "vitest";
import {
  migrateHackathons,
  migrateRelease,
} from "../scripts/migrate-hackathons.mjs";

it("creates all five production tables without introducing the old Project metadata", async () => {
  const query = vi.fn(async (sql: string) => {
    if (sql.includes("TABLE_NAME IN")) {
      return [[{ TABLE_NAME: "production_projects", COLUMN_NAME: "id" }]];
    }

    return [[]];
  });
  await migrateHackathons({ query } as unknown as Connection, "production");

  const statements = query.mock.calls.map(([sql]) => sql);
  const created = statements.flatMap((sql) => {
    const table = /^CREATE TABLE IF NOT EXISTS `([^`]+)`/.exec(sql)?.[1];
    return table ? [table] : [];
  });
  expect(created).toEqual([
    "production_hackathon_events",
    "production_hackathon_team_members",
    "production_hackathon_teams",
    "production_hackathon_votes",
    "production_hackathon_submissions",
  ]);
  expect(statements).toContain(
    "ALTER TABLE `production_hackathon_events` ADD `short_description` varchar(160);",
  );
  expect(statements.some((sql) => sql.includes("development_"))).toBe(false);
  expect(
    statements.some((sql) =>
      sql.startsWith("ALTER TABLE `production_projects`"),
    ),
  ).toBe(false);
});

it("does not start Projects or News changes if table creation hits the quota", async () => {
  const query = vi.fn(async (sql: string, params?: string[]) => {
    if (sql.includes("DATA_TYPE")) {
      return [
        [
          { COLUMN_NAME: "id", DATA_TYPE: "bigint" },
          {
            COLUMN_NAME:
              params?.[0] === "production_projects" ? "github_url" : "user_id",
          },
        ],
      ];
    }
    if (sql.includes("TABLE_NAME IN")) {
      return [[{ TABLE_NAME: "production_projects", COLUMN_NAME: "id" }]];
    }
    if (
      sql.startsWith(
        "CREATE TABLE IF NOT EXISTS `production_hackathon_submissions`",
      )
    )
      throw new Error("Table quota reached");
    return [[]];
  });
  await expect(
    migrateRelease({ query } as unknown as Connection, "production"),
  ).rejects.toThrow("Table quota reached");

  expect(query.mock.calls.at(-1)?.[0]).toMatch(
    /^CREATE TABLE IF NOT EXISTS `production_hackathon_submissions`/,
  );
  expect(query.mock.calls.some(([sql]) => /^(ALTER|UPDATE)/.test(sql))).toBe(
    false,
  );
});
