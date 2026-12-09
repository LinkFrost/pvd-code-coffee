import { randomUUID } from "node:crypto";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { z } from "zod";
import { adminProcedure, createTRPCRouter, publicProcedure } from "../trpc";
import { db } from "~/server/db";
import {
  hackathon_events_table,
  hackathon_teams_table,
  projects_table,
} from "~/server/db/schema";
import {
  conflict,
  eventFields,
  getEvent,
  withEvent,
} from "~/server/hackathons/db";
import {
  eventInput,
  participationProcedures,
} from "~/server/hackathons/participation";
import { votingProcedures } from "~/server/hackathons/voting";
import {
  getHackathonPhase,
  hackathonEventSchema,
  hackathonPhases,
} from "~/utils/hackathonSchedule";
import {
  HACKATHON_SUBMISSION,
  renamedSubmissionTags,
} from "~/utils/hackathonSubmission";
import { parseProjectTags, serializeProjectTags } from "~/utils/projectUtils";

export const hackathonsRouter = createTRPCRouter({
  ...participationProcedures,
  ...votingProcedures,

  list: publicProcedure.query(() =>
    db
      .select(eventFields)
      .from(hackathon_events_table)
      .orderBy(desc(hackathon_events_table.event_at)),
  ),

  get: publicProcedure.input(eventInput).query(async ({ input }) => {
    const event = await getEvent(input.eventId);
    const now = new Date();
    return {
      event,
      submissions: getHackathonPhase(event, "submissions", now),
      voting: getHackathonPhase(event, "voting", now),
    };
  }),

  create: adminProcedure
    .input(hackathonEventSchema)
    .mutation(async ({ input }) => {
      const id = randomUUID();
      await db.insert(hackathon_events_table).values({ ...input, id });
      return { id };
    }),

  update: adminProcedure
    .input(eventInput.extend({ details: hackathonEventSchema }))
    .mutation(({ input }) =>
      withEvent(input.eventId, async (tx, event, now) => {
        for (const phase of hackathonPhases) {
          const status = getHackathonPhase(event, phase, now);
          const startChanged =
            +status.start !== +input.details[`${phase}_start_at`];
          const endChanged = +status.end !== +input.details[`${phase}_end_at`];
          if (status.closed && (startChanged || endChanged)) {
            conflict(
              `The ${phase} dates cannot change after the phase closes.`,
            );
          }
          if (status.started && startChanged) {
            conflict(
              `The ${phase} start time cannot change after the phase opens.`,
            );
          }
          if (endChanged && +input.details[`${phase}_end_at`] <= +now) {
            conflict(`The new ${phase} end must be in the future.`);
          }
        }

        await tx
          .update(hackathon_events_table)
          .set(input.details)
          .where(eq(hackathon_events_table.id, event.id));
        if (event.title !== input.details.title) {
          const projects = await tx
            .select({ id: projects_table.id, tags: projects_table.tags })
            .from(hackathon_teams_table)
            .innerJoin(
              projects_table,
              eq(hackathon_teams_table.project_id, projects_table.id),
            )
            .where(
              and(
                eq(hackathon_teams_table.event_id, event.id),
                isNotNull(hackathon_teams_table.project_id),
                eq(projects_table.project_type, HACKATHON_SUBMISSION),
              ),
            );
          for (const project of projects) {
            await tx
              .update(projects_table)
              .set({
                tags: serializeProjectTags(
                  renamedSubmissionTags(
                    event.title,
                    input.details.title,
                    parseProjectTags(project.tags),
                  ),
                ),
              })
              .where(eq(projects_table.id, project.id));
          }
        }
        return { id: event.id };
      }),
    ),

  setPhase: adminProcedure
    .input(
      eventInput.extend({
        phase: z.enum(hackathonPhases),
        action: z.enum(["enable", "close"]),
      }),
    )
    .mutation(({ input }) =>
      withEvent(input.eventId, async (tx, event, now) => {
        const { phase, action } = input;
        const status = getHackathonPhase(event, phase, now);
        if (status.closed) conflict(`The ${phase} phase is already closed.`);
        if (
          phase === "voting" &&
          !getHackathonPhase(event, "submissions", now).closed
        ) {
          conflict("Close submissions before enabling or closing voting.");
        }
        await tx
          .update(hackathon_events_table)
          .set(
            action === "enable"
              ? { [`${phase}_enabled`]: true }
              : {
                  // A nullable timestamp (stored in UTC) makes early closure final.
                  [`${phase}_closed_at`]: now,
                },
          )
          .where(eq(hackathon_events_table.id, event.id));
        return { id: event.id };
      }),
    ),
});
