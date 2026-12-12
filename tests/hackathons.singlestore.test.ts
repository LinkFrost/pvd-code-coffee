import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import mysql from "mysql2/promise";
import {
  hackathonMigrationStatements,
  migrateHackathonShortDescription,
  migrateManualPhases,
  migrateRelease,
} from "../scripts/migrate-hackathons.mjs";

const { prefix, mockAuth, liveDev } = vi.hoisted(() => {
  const liveDev = process.env.RUN_SINGLESTORE_DEV_SMOKE === "1";
  return {
    prefix: liveDev
      ? "development"
      : `qa_${Math.random().toString(16).slice(2, 12)}`,
    mockAuth: vi.fn(),
    liveDev,
  };
});
vi.mock("@clerk/nextjs/server", () => ({ auth: mockAuth }));
vi.mock("~/env", () => ({ env: { NODE_ENV: prefix } }));
vi.mock("~/server/db", async () => {
  const { drizzle } = await import("drizzle-orm/singlestore");
  const schema = await import("~/server/db/schema");
  return { db: drizzle(pool, { schema }) };
});

const connect = () => {
  const {
    SINGLESTORE_HOST,
    SINGLESTORE_PORT,
    SINGLESTORE_USER,
    SINGLESTORE_PASSWORD,
    SINGLESTORE_DB_NAME,
  } = process.env;
  return mysql.createPool({
    host: SINGLESTORE_HOST,
    port: Number(SINGLESTORE_PORT),
    user: SINGLESTORE_USER,
    password: SINGLESTORE_PASSWORD,
    database: SINGLESTORE_DB_NAME,
    ssl: {},
    supportBigNumbers: true,
    bigNumberStrings: true,
  });
};

let pool: ReturnType<typeof connect>;
const makeCaller = async () => {
  const [
    { hackathonsRouter },
    { projectsRouter },
    { createTRPCRouter, createCallerFactory, createTRPCContext },
  ] = await Promise.all([
    import("~/server/api/routers/hackathons"),
    import("~/server/api/routers/projects"),
    import("~/server/api/trpc"),
  ]);
  return createCallerFactory(
    createTRPCRouter({
      hackathons: hackathonsRouter,
      projects: projectsRouter,
    }),
  )(await createTRPCContext({ headers: new Headers() }));
};

const as = (userId: string | null, role = "member") =>
  mockAuth.mockResolvedValue({ userId, sessionClaims: { metadata: { role } } });

it.skipIf(liveDev || process.env.RUN_SINGLESTORE_HACKATHON_TESTS !== "1")(
  "changes phases and saves short descriptions using one disposable table",
  async () => {
    pool = connect();
    const table = `${prefix}_hackathon_events`;
    const connection = await pool.getConnection();
    try {
      const [legacy] = await hackathonMigrationStatements(prefix);
      await connection.query(legacy!);
      await migrateManualPhases(connection, prefix);
      const legacyId = "6a761aac-17e0-47a2-ade2-e66673e6a698";
      await connection.query(
        `INSERT INTO \`${table}\` (id,title,description,location,event_at)
         VALUES (?,'Legacy event','# Original description','Providence',NOW())`,
        [legacyId],
      );
      await migrateHackathonShortDescription(connection, prefix);
      const { hackathons } = await makeCaller();
      as("admin", "admin");
      expect((await hackathons.get({ eventId: legacyId })).event).toMatchObject(
        {
          short_description: null,
          description: "# Original description",
        },
      );
      vi.useFakeTimers({ toFake: ["Date"] });
      const now = new Date("2026-03-01T10:00:00Z");
      vi.setSystemTime(now);
      const details = {
        title: "Coffee Hacks",
        short_description: "  A coffee-fueled build session.  ",
        description: "Build together",
        location: "Providence",
        event_at: now,
        submissions_scheduled_end_at: new Date("2026-02-01T00:00:00Z"),
        voting_scheduled_start_at: new Date("2026-04-01T00:00:00Z"),
      };
      const { id: eventId } = await hackathons.create(details);
      await migrateHackathonShortDescription(connection, prefix);
      expect(await hackathons.list()).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: eventId,
            short_description: "A coffee-fueled build session.",
          }),
        ]),
      );
      const start = () =>
        hackathons.setPhase({ eventId, phase: "submissions", action: "start" });
      const end = () =>
        hackathons.setPhase({ eventId, phase: "submissions", action: "end" });
      const vote = () =>
        hackathons.setPhase({ eventId, phase: "voting", action: "start" });

      expect(await hackathons.get({ eventId })).toMatchObject({
        submissions: { started: false, closed: false },
        voting: { started: false, closed: false },
      });
      as("member");
      await expect(start()).rejects.toMatchObject({ code: "FORBIDDEN" });
      as("admin", "admin");
      await expect(vote()).rejects.toMatchObject({ code: "CONFLICT" });
      await expect(end()).rejects.toMatchObject({ code: "CONFLICT" });
      await start();
      await expect(vote()).rejects.toMatchObject({ code: "CONFLICT" });
      await end();
      await vote();
      await expect(hackathons.results({ eventId })).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      expect(await hackathons.get({ eventId })).toMatchObject({
        event: {
          submissions_actual_start_at: now,
          submissions_actual_end_at: now,
          voting_actual_start_at: now,
          voting_actual_end_at: null,
        },
        voting: { open: true },
      });
      await hackathons.setPhase({ eventId, phase: "voting", action: "end" });
      await hackathons.update({
        eventId,
        details: {
          ...details,
          short_description: "",
          submissions_scheduled_end_at: null,
        },
      });
      expect(await hackathons.get({ eventId })).toMatchObject({
        event: {
          short_description: null,
          submissions_scheduled_end_at: null,
          submissions_actual_end_at: now,
          voting_actual_end_at: now,
        },
        voting: { started: true, closed: true, open: false },
      });
      await expect(vote()).rejects.toMatchObject({ code: "CONFLICT" });
    } finally {
      vi.useRealTimers();
      try {
        await connection.query(`DROP TABLE IF EXISTS \`${table}\``);
      } finally {
        connection.release();
        await pool.end();
      }
    }
  },
  60_000,
);

describe.skipIf(liveDev || process.env.RUN_SINGLESTORE_HACKATHON_TESTS !== "1")(
  "hackathons on SingleStore",
  () => {
    beforeAll(async () => {
      pool = connect();
      await pool.query(`CREATE TABLE \`${prefix}_users\` (
      id BIGINT PRIMARY KEY AUTO_INCREMENT, clerk_id TEXT, first_name TEXT, last_name TEXT,
      email_address TEXT, username TEXT, image_url TEXT, bio TEXT
    )`);
      await pool.query(`CREATE TABLE \`${prefix}_projects\` (
      id INT PRIMARY KEY AUTO_INCREMENT, user_id BIGINT, name TEXT, description TEXT, github_url TEXT,
      github_id INT, project_url TEXT, tags TEXT DEFAULT '[]' NOT NULL,
      status TEXT NOT NULL, created_on TIMESTAMP NOT NULL, updated_on TIMESTAMP NOT NULL,
      KEY github_id_index (github_id)
    )`);
      await pool.query(`CREATE TABLE \`${prefix}_news_posts\` (
      id INT PRIMARY KEY AUTO_INCREMENT, user_id BIGINT NOT NULL, content TEXT
    )`);
      await pool.query(`INSERT INTO \`${prefix}_users\` (id, clerk_id, username, email_address) VALUES
      (1,'captain','captain','captain@example.com'), (2,'second','second','second@example.com'),
      (3,'third','third','third@example.com'), (4,'fourth','fourth','fourth@example.com'),
      (5,'fifth','fifth','fifth@example.com'), (6,'other','other','other@example.com'),
      (7,'outside','outside','outside@example.com'), (8,'zero','zero','zero@example.com')
    `);
      await pool.query(`INSERT INTO \`${prefix}_projects\` (user_id,name,github_url,status,created_on,updated_on)
      VALUES (1,'Existing Project','https://github.com/example/project','Live',NOW(),NOW())`);
      await pool.query(
        `INSERT INTO \`${prefix}_news_posts\` (user_id,content) VALUES (1,'Existing post')`,
      );
      const connection = await pool.getConnection();
      try {
        await migrateRelease(connection, prefix);
        await migrateRelease(connection, prefix);
      } finally {
        connection.release();
      }
    }, 60_000);

    afterAll(async () => {
      vi.useRealTimers();
      if (!pool) return;
      try {
        for (const table of [
          "hackathon_votes",
          "hackathon_submissions",
          "hackathon_team_members",
          "hackathon_teams",
          "hackathon_events",
          "projects",
          "news_posts",
          "users",
        ]) {
          await pool.query(`DROP TABLE IF EXISTS \`${prefix}_${table}\``);
        }
      } finally {
        await pool.end();
      }
    }, 30_000);

    it("preserves normal Projects and rejects unauthorized hackathon writes", async () => {
      const { hackathons, projects } = await makeCaller();
      const eventId = "6a761aac-17e0-47a2-ade2-e66673e6a698";
      const teamId = "6a761aac-17e0-47a2-ade2-e66673e6a699";
      as(null);
      await expect(
        hackathons.castVote({ eventId, teamId }),
      ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
      as("captain", "member");
      await expect(
        hackathons.setPhase({ eventId, phase: "voting", action: "end" }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(
        hackathons.setPlacement({ eventId, teamId, placement: 1 }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });

      const name = "Synthetic Hackathon Entry";
      await pool.query(
        `INSERT INTO \`${prefix}_hackathon_submissions\`
        (event_id,team_id,name,description,repo_url,created_on,updated_on)
        VALUES (?,?,?,'','https://example.com',NOW(),NOW())`,
        [eventId, teamId, name],
      );
      try {
        expect(await projects.getProjects()).toMatchObject([
          {
            name: "Existing Project",
            repo_url: "https://github.com/example/project",
            include_readme: false,
          },
        ]);
        expect(await projects.getProjectByName({ name })).toBeNull();
        expect(await projects.getProjects({ search: "Synthetic" })).toEqual([]);
        expect(await projects.isProjectNameAvailable({ name })).toBe(true);
        expect(
          await projects.getProjectsByUsername({ username: "captain" }),
        ).toMatchObject([{ name: "Existing Project" }]);
      } finally {
        await pool.query(
          `DELETE FROM \`${prefix}_hackathon_submissions\` WHERE event_id = ? AND team_id = ?`,
          [eventId, teamId],
        );
      }
    }, 20_000);

    it("round-trips adjacent 64-bit Project IDs through community editor procedures", async () => {
      const { projects } = await makeCaller();
      const first = "9007199254741992";
      const second = "9007199254741993";
      as("captain");
      await pool.query(
        `INSERT INTO \`${prefix}_projects\`
        (id,user_id,name,status,created_on,updated_on)
        VALUES (?,1,'Wide ID First','Live',NOW(),NOW()),
               (?,1,'Wide ID Second','Live',NOW(),NOW())`,
        [first, second],
      );
      try {
        expect(
          await projects.getProjectForEditing({ projectId: second }),
        ).toMatchObject({
          id: second,
          name: "Wide ID Second",
        });
        await projects.updateProject({
          projectId: second,
          name: "Wide ID Updated",
        });
        expect(
          await projects.getProjectByName({ name: "Wide ID Updated" }),
        ).toMatchObject({ id: second });
        expect(
          await projects.getProjectByName({ name: "Wide ID First" }),
        ).toMatchObject({ id: first });
      } finally {
        await pool.query(
          `DELETE FROM \`${prefix}_projects\` WHERE id IN (?,?)`,
          [first, second],
        );
      }
    }, 20_000);

    it("enforces the full lifecycle with concurrent requests", async () => {
      const { hackathons, projects } = await makeCaller();
      const name = `Coffee Hacks ${randomBytes(3).toString("hex")}`;
      const details = {
        title: name,
        location: "Providence",
        description: "# Build",
        event_at: new Date("2026-03-01T10:00:00Z"),
        submissions_scheduled_start_at: new Date("2026-03-01T10:00:00Z"),
        submissions_scheduled_end_at: new Date("2026-03-01T12:00:00Z"),
        voting_scheduled_start_at: new Date("2026-03-01T17:00:00Z"),
        voting_scheduled_end_at: new Date("2026-03-01T18:00:00Z"),
      };
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-03-01T09:00:00Z"));
      as("captain");
      await expect(hackathons.create(details)).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      as("admin", "admin");
      const { id: eventId } = await hackathons.create(details);
      const { id: otherEvent } = await hackathons.create({
        title: "Another hackathon",
        description: details.description,
        location: details.location,
        event_at: details.event_at,
      });
      expect(
        (await hackathons.get({ eventId: otherEvent })).event,
      ).toMatchObject({
        submissions_scheduled_start_at: null,
        voting_scheduled_end_at: null,
      });
      await expect(
        hackathons.setPhase({ eventId, phase: "voting", action: "start" }),
      ).rejects.toMatchObject({ code: "CONFLICT" });
      await expect(
        hackathons.setPhase({ eventId, phase: "submissions", action: "end" }),
      ).rejects.toMatchObject({ code: "CONFLICT" });
      as("captain");
      await expect(
        hackathons.createTeam({ eventId, name: "Team A", memberIds: [] }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      as("admin", "admin");
      const startSubmissions = () =>
        hackathons.setPhase({
          eventId,
          phase: "submissions",
          action: "start",
        });
      const starts = await Promise.allSettled([
        startSubmissions(),
        startSubmissions(),
      ]);
      expect(
        starts.filter(({ status }) => status === "fulfilled"),
      ).toHaveLength(1);
      expect(
        (await hackathons.get({ eventId })).event.submissions_actual_start_at,
      ).toEqual(new Date("2026-03-01T09:00:00Z"));
      await hackathons.setPhase({
        eventId: otherEvent,
        phase: "submissions",
        action: "start",
      });
      as("captain");
      const team = await hackathons.createTeam({
        eventId,
        name: "Team A",
        memberIds: ["2", "3"],
      });
      await hackathons.createTeam({
        eventId: otherEvent,
        name: "Team A",
        memberIds: [],
      });
      as("second");
      await expect(
        hackathons.createTeam({ eventId, name: "New Team", memberIds: [] }),
      ).rejects.toMatchObject({ code: "CONFLICT" });
      await expect(
        hackathons.removeMember({ eventId, teamId: team.id, memberId: "3" }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      const choices = await hackathons.findMembers({ eventId, query: "ou" });
      expect(choices.map(({ username }) => username)).toContain("fourth");
      expect(choices[0]).not.toHaveProperty("email_address");
      const addResults = await Promise.allSettled(
        ["4", "5"].map((id) =>
          hackathons.addMembers({ eventId, teamId: team.id, memberIds: [id] }),
        ),
      );
      expect(
        addResults.filter(({ status }) => status === "fulfilled"),
      ).toHaveLength(1);
      expect((await hackathons.myTeam({ eventId }))?.members).toHaveLength(4);
      await hackathons.renameTeam({
        eventId,
        teamId: team.id,
        name: "New Name",
      });

      const fields = {
        name: "Submission A",
        description: "A hackathon project",
        repo_url: "https://github.com/example/project",
        project_url: null,
        include_readme: false,
        tags: ["TypeScript", name],
      };
      const saves = await Promise.allSettled(
        [0, 1].map(() =>
          hackathons.saveSubmission({
            eventId,
            teamId: team.id,
            fields,
            isEditing: false,
          }),
        ),
      );
      expect(saves.filter(({ status }) => status === "fulfilled")).toHaveLength(
        1,
      );
      const entry = await hackathons.submission({ eventId, teamId: team.id });
      expect(entry.tags).toEqual([name, "TypeScript"]);

      as("captain");
      await hackathons.removeMember({
        eventId,
        teamId: team.id,
        memberId: "3",
      });
      const afterRemoval = await hackathons.submission({
        eventId,
        teamId: team.id,
      });
      expect(afterRemoval.members.map(({ id }) => id)).not.toContain("3");
      expect(afterRemoval).not.toHaveProperty("status");
      expect(await hackathons.myTeam({ eventId })).toMatchObject({
        hasSubmission: true,
      });
      expect(await projects.getProjects()).toMatchObject([
        { name: "Existing Project" },
      ]);
      expect(await projects.getProjects({ search: "Submission" })).toEqual([]);
      expect(await projects.getProjectByName({ name: fields.name })).toBeNull();
      expect(
        await projects.getProjectsByUsername({ username: "captain" }),
      ).toMatchObject([{ name: "Existing Project" }]);

      as("other");
      // The scheduled cutoff does not end submissions.
      vi.setSystemTime(new Date("2026-03-01T13:00:00Z"));
      await expect(
        hackathons.createTeam({ eventId, name: "new name", memberIds: [] }),
      ).rejects.toMatchObject({ code: "CONFLICT" });
      const other = await hackathons.createTeam({
        eventId,
        name: "Team B",
        memberIds: [],
      });
      await hackathons.saveSubmission({
        eventId,
        teamId: other.id,
        fields: { ...fields, name: "Submission B" },
        isEditing: false,
      });
      as("zero");
      const zero = await hackathons.createTeam({
        eventId,
        name: "Team C",
        memberIds: [],
      });
      await hackathons.saveSubmission({
        eventId,
        teamId: zero.id,
        fields: { ...fields, name: "Submission C" },
        isEditing: false,
      });
      as("admin", "admin");
      await hackathons.update({
        eventId,
        details: { ...details, title: "Renamed event" },
      });
      expect(
        (await hackathons.submission({ eventId, teamId: team.id })).tags[0],
      ).toBe("Renamed event");
      await hackathons.setPhase({
        eventId,
        phase: "submissions",
        action: "end",
      });
      await expect(
        hackathons.setPhase({
          eventId,
          phase: "submissions",
          action: "start",
        }),
      ).rejects.toMatchObject({ code: "CONFLICT" });
      const newScheduleEnd = new Date("2026-03-01T11:00:00Z");
      await hackathons.update({
        eventId,
        details: {
          ...details,
          title: "Renamed event",
          submissions_scheduled_end_at: newScheduleEnd,
        },
      });
      expect(await hackathons.get({ eventId })).toMatchObject({
        event: {
          submissions_scheduled_end_at: newScheduleEnd,
          submissions_actual_end_at: new Date("2026-03-01T13:00:00Z"),
        },
        submissions: { closed: true },
      });
      as("captain");
      await expect(
        hackathons.saveSubmission({
          eventId,
          teamId: team.id,
          fields,
          isEditing: true,
        }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(
        hackathons.castVote({ eventId, teamId: other.id }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      as("admin", "admin");
      await hackathons.setPhase({ eventId, phase: "voting", action: "start" });
      expect(
        (await hackathons.get({ eventId })).event.voting_actual_start_at,
      ).toEqual(new Date("2026-03-01T13:00:00Z"));
      as("captain");
      await expect(
        hackathons.castVote({ eventId, teamId: team.id }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      await hackathons.castVote({ eventId, teamId: other.id });
      as("account-without-synced-profile");
      vi.setSystemTime(new Date("2026-03-01T19:00:00Z"));
      const ballots = await Promise.allSettled(
        [0, 1].map(() => hackathons.castVote({ eventId, teamId: other.id })),
      );
      expect(
        ballots.filter(({ status }) => status === "fulfilled"),
      ).toHaveLength(1);
      await expect(hackathons.results({ eventId })).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      as("admin", "admin");
      await hackathons.setPhase({ eventId, phase: "voting", action: "end" });
      expect(
        (await hackathons.get({ eventId })).event.voting_actual_end_at,
      ).toEqual(new Date("2026-03-01T19:00:00Z"));
      expect(
        (await hackathons.results({ eventId })).map(({ votes }) => votes),
      ).toEqual([2, 0, 0]);
      await hackathons.setPlacement({
        eventId,
        teamId: other.id,
        placement: 1,
      });
      await expect(
        hackathons.setPlacement({ eventId, teamId: team.id, placement: 1 }),
      ).rejects.toMatchObject({ code: "CONFLICT" });
      as("outside");
      await expect(
        hackathons.setPlacement({ eventId, teamId: team.id, placement: 2 }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(
        hackathons.castVote({ eventId, teamId: other.id }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      as(null);
      await expect(
        hackathons.castVote({ eventId, teamId: other.id }),
      ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
      expect(
        (await hackathons.submissions({ eventId })).find(
          ({ teamId }) => teamId === other.id,
        )?.placement,
      ).toBe(1);
    }, 90_000);
  },
);

it.skipIf(!liveDev)(
  "saves and edits a submission on a migrated dev database",
  async () => {
    pool = connect();
    const account = `qa_${randomBytes(8).toString("hex")}`;
    let eventId: string | undefined;

    try {
      await pool.query(
        "INSERT INTO development_users (clerk_id, username) VALUES (?, ?)",
        [account, account],
      );
      const { hackathons } = await makeCaller();
      const now = Date.now();
      as(account, "admin");
      ({ id: eventId } = await hackathons.create({
        title: `Submission smoke test ${account}`,
        description: "Temporary integration test event.",
        location: "Development database",
        event_at: new Date(now),
        submissions_scheduled_start_at: new Date(now - 60_000),
        submissions_scheduled_end_at: new Date(now + 600_000),
        voting_scheduled_start_at: new Date(now + 600_000),
        voting_scheduled_end_at: new Date(now + 1_200_000),
      }));
      await hackathons.setPhase({
        eventId,
        phase: "submissions",
        action: "start",
      });
      as(account);
      const { id: teamId } = await hackathons.createTeam({
        eventId,
        name: "QA team",
        memberIds: [],
      });
      expect(await hackathons.myTeam({ eventId })).toMatchObject({
        hasSubmission: false,
      });
      const fields = {
        name: "Smoke-test submission",
        description: "",
        repo_url: "https://github.com/example/example",
        project_url: null,
        include_readme: false,
        tags: [],
      };
      await hackathons.saveSubmission({
        eventId,
        teamId,
        isEditing: false,
        fields,
      });
      expect(await hackathons.myTeam({ eventId })).toMatchObject({
        hasSubmission: true,
      });
      expect(
        await hackathons.submissionForEditing({ eventId, teamId }),
      ).toMatchObject({ submission: { name: fields.name } });
      await hackathons.saveSubmission({
        eventId,
        teamId,
        isEditing: true,
        fields: { ...fields, name: "Updated" },
      });
      expect(await hackathons.submission({ eventId, teamId })).toMatchObject({
        name: "Updated",
      });
    } finally {
      try {
        if (eventId) {
          await pool.query(
            "DELETE FROM development_hackathon_submissions WHERE event_id = ?",
            [eventId],
          );
          await pool.query(
            "DELETE FROM development_hackathon_team_members WHERE event_id = ?",
            [eventId],
          );
          await pool.query(
            "DELETE FROM development_hackathon_teams WHERE event_id = ?",
            [eventId],
          );
          await pool.query(
            "DELETE FROM development_hackathon_events WHERE id = ?",
            [eventId],
          );
        }
        await pool.query("DELETE FROM development_users WHERE clerk_id = ?", [
          account,
        ]);
      } finally {
        await pool.end();
      }
    }
  },
  30_000,
);
