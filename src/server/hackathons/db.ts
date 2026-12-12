import { and, eq, getTableColumns, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { db } from "~/server/db";
import {
  hackathon_events_table,
  hackathon_submissions_table,
  hackathon_teams_table,
} from "~/server/db/schema";
import { getHackathonPhase } from "~/utils/hackathonSchedule";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type HackathonEvent = Omit<
  typeof hackathon_events_table.$inferSelect,
  "mutation_version"
>;
const { mutation_version: mutationVersion, ...eventFields } = getTableColumns(
  hackathon_events_table,
);
export { eventFields };

export const teamWhere = (eventId: string, teamId: string) =>
  and(
    eq(hackathon_teams_table.event_id, eventId),
    eq(hackathon_teams_table.id, teamId),
  );

export const submissionWhere = (eventId: string, teamId: string) =>
  and(
    eq(hackathon_submissions_table.event_id, eventId),
    eq(hackathon_submissions_table.team_id, teamId),
  );

export const submissionTeamJoin = and(
  eq(hackathon_submissions_table.event_id, hackathon_teams_table.event_id),
  eq(hackathon_submissions_table.team_id, hackathon_teams_table.id),
);

export const getEvent = async (eventId: string) => {
  const [event] = await db
    .select(eventFields)
    .from(hackathon_events_table)
    .where(eq(hackathon_events_table.id, eventId));

  if (!event)
    throw new TRPCError({ code: "NOT_FOUND", message: "Hackathon not found." });

  return event;
};

// Take the event's write lock before reading any state. A real UPDATE works on
// SingleStore columnstores, including shared tiers that do not allow rowstores.
export const withEvent = async <T>(
  eventId: string,
  run: (tx: Transaction, event: HackathonEvent) => Promise<T>,
) =>
  db.transaction(async (tx) => {
    await tx
      .update(hackathon_events_table)
      .set({
        mutation_version: sql`${mutationVersion} + 1`,
      })
      .where(eq(hackathon_events_table.id, eventId));

    const [event] = await tx
      .select(eventFields)
      .from(hackathon_events_table)
      .where(eq(hackathon_events_table.id, eventId));

    if (!event)
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "Hackathon not found.",
      });

    return run(tx, event);
  });

export const requireSubmissions = (event: HackathonEvent) => {
  if (!getHackathonPhase(event, "submissions").open) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Submissions are not open.",
    });
  }
};

export const conflict = (message: string): never => {
  throw new TRPCError({ code: "CONFLICT", message });
};

export const notFound = (message = "Team not found."): never => {
  throw new TRPCError({ code: "NOT_FOUND", message });
};
