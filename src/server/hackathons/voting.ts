import { TRPCError } from "@trpc/server";
import { and, count, eq } from "drizzle-orm";
import { z } from "zod";
import {
  adminProcedure,
  publicProcedure,
  signedInProcedure,
} from "~/server/api/trpc";
import { db } from "~/server/db";
import {
  hackathon_teams_table as teams,
  hackathon_votes_table as votes,
  projects_table as projects,
} from "~/server/db/schema";
import { getHackathonPhase } from "~/utils/hackathonSchedule";
import { HACKATHON_SUBMISSION } from "~/utils/hackathonSubmission";
import { conflict, getEvent, notFound, teamWhere, withEvent } from "./db";
import {
  eventInput,
  getMembership,
  listSubmissions,
  teamInput,
} from "./participation";

type Transaction = Parameters<Parameters<typeof withEvent>[1]>[0];

const ballotFor = async (
  tx: typeof db | Transaction,
  eventId: string,
  accountId: string,
) => {
  const [record] = await tx
    .select({ teamId: votes.team_id })
    .from(votes)
    .where(
      and(eq(votes.event_id, eventId), eq(votes.voter_account_id, accountId)),
    );
  return record?.teamId ?? null;
};

const requireEntry = async (
  tx: Transaction,
  eventId: string,
  teamId: string,
) => {
  const [entry] = await tx
    .select({ id: teams.id })
    .from(teams)
    .innerJoin(
      projects,
      and(
        eq(teams.project_id, projects.id),
        eq(projects.project_type, HACKATHON_SUBMISSION),
      ),
    )
    .where(teamWhere(eventId, teamId));
  if (!entry) notFound("Submission not found.");
};

export const votingProcedures = {
  myBallot: signedInProcedure
    .input(eventInput)
    .query(async ({ ctx, input }) => {
      const [votedFor, member] = await Promise.all([
        ballotFor(db, input.eventId, ctx.clerkUserId),
        getMembership(db, input.eventId, ctx.clerkUserId),
      ]);
      return { votedFor, ownTeam: member?.team_id ?? null };
    }),

  castVote: signedInProcedure.input(teamInput).mutation(({ ctx, input }) =>
    withEvent(input.eventId, async (tx, event, now) => {
      if (!getHackathonPhase(event, "voting", now).open) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Voting is not open.",
        });
      }
      if (await ballotFor(tx, event.id, ctx.clerkUserId))
        conflict("You have already voted in this hackathon.");
      const membership = await getMembership(tx, event.id, ctx.clerkUserId);
      if (membership?.team_id === input.teamId) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "You cannot vote for your own team.",
        });
      }
      await requireEntry(tx, event.id, input.teamId);
      await tx.insert(votes).values({
        event_id: event.id,
        team_id: input.teamId,
        voter_account_id: ctx.clerkUserId,
      });
    }),
  ),

  results: publicProcedure.input(eventInput).query(async ({ input }) => {
    const event = await getEvent(input.eventId);
    const voting = getHackathonPhase(event, "voting", new Date());
    if (!voting.started || !voting.closed) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "Results will be available after voting closes.",
      });
    }

    const [entries, totals] = await Promise.all([
      listSubmissions(event.id),
      db
        .select({ teamId: votes.team_id, votes: count() })
        .from(votes)
        .where(eq(votes.event_id, event.id))
        .groupBy(votes.team_id),
    ]);
    const byTeam = new Map(totals.map(({ teamId, votes }) => [teamId, votes]));
    return entries
      .map((entry) => ({ ...entry, votes: byTeam.get(entry.teamId) ?? 0 }))
      .sort((a, b) => b.votes - a.votes);
  }),

  setPlacement: adminProcedure
    .input(
      teamInput.extend({
        placement: z.number().int().min(1).max(999).nullable(),
      }),
    )
    .mutation(({ input }) =>
      withEvent(input.eventId, async (tx, event, now) => {
        const voting = getHackathonPhase(event, "voting", now);
        if (!voting.started || !voting.closed)
          conflict("Award placements after voting closes.");
        await requireEntry(tx, event.id, input.teamId);
        if (input.placement !== null) {
          const [awarded] = await tx
            .select({ id: teams.id })
            .from(teams)
            .where(
              and(
                eq(teams.event_id, event.id),
                eq(teams.placement, input.placement),
              ),
            );
          if (awarded && awarded.id !== input.teamId)
            conflict("That placement has already been awarded.");
        }
        await tx
          .update(teams)
          .set({ placement: input.placement })
          .where(teamWhere(event.id, input.teamId));
      }),
    ),
};
