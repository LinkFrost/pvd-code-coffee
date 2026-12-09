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
  hackathonPhaseActions,
  hackathonPhases,
  phaseTransitionError,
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
    return {
      event,
      submissions: getHackathonPhase(event, "submissions"),
      voting: getHackathonPhase(event, "voting"),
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
      withEvent(input.eventId, async (tx, event) => {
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
        action: z.enum(hackathonPhaseActions),
      }),
    )
    .mutation(({ input }) =>
      withEvent(input.eventId, async (tx, event) => {
        const { phase, action } = input;
        const error = phaseTransitionError(event, phase, action);
        if (error) conflict(error);
        await tx
          .update(hackathon_events_table)
          .set({ [`${phase}_actual_${action}_at`]: new Date() })
          .where(eq(hackathon_events_table.id, event.id));
        return { id: event.id };
      }),
    ),
});
