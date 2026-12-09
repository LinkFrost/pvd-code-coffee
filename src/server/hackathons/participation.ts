import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { and, asc, eq, inArray, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { publicProcedure, signedInProcedure } from "~/server/api/trpc";
import { db } from "~/server/db";
import {
  hackathon_team_members_table as members,
  hackathon_teams_table as teams,
  projects_table as projects,
  users_table as users,
} from "~/server/db/schema";
import { isGithubRepoUrl } from "~/utils/githubRepoUrl";
import {
  HACKATHON_SUBMISSION,
  MAX_TEAM_SIZE,
  hackathonSubmissionSchema,
  submissionTags,
} from "~/utils/hackathonSubmission";
import { getHackathonPhase } from "~/utils/hackathonSchedule";
import { projectIdInput } from "~/utils/projectId";
import {
  parseProjectTags,
  projectStatusSchema,
  serializeProjectTags,
} from "~/utils/projectUtils";
import {
  conflict,
  getEvent,
  notFound,
  requireSubmissions,
  teamWhere,
  withEvent,
} from "./db";

type Transaction = Parameters<Parameters<typeof withEvent>[1]>[0];
type Queryable = typeof db | Transaction;

export const eventInput = z.object({ eventId: z.string().uuid() });
export const teamInput = eventInput.extend({ teamId: z.string().uuid() });
const userIdInput = z
  .string()
  .regex(/^[1-9]\d{0,18}$/)
  .transform(BigInt);
const inviteesInput = z.array(userIdInput).max(MAX_TEAM_SIZE - 1);
const nameKey = (name: string) => name.normalize("NFKC").toLowerCase();
const teamName = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .refine((name) => nameKey(name).length <= 100, "That team name is too long.");

export const getMembership = async (
  tx: Queryable,
  eventId: string,
  accountId: string,
) => {
  const [member] = await tx
    .select()
    .from(members)
    .where(
      and(eq(members.event_id, eventId), eq(members.account_id, accountId)),
    );
  return member;
};

const getTeam = async (tx: Queryable, eventId: string, teamId: string) => {
  const [team] = await tx
    .select()
    .from(teams)
    .where(teamWhere(eventId, teamId));
  return team ?? notFound();
};

const requireTeammate = async (
  tx: Queryable,
  eventId: string,
  teamId: string,
  accountId: string,
) => {
  const member = await getMembership(tx, eventId, accountId);
  if (member?.team_id !== teamId) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Only teammates can edit this team.",
    });
  }
  return getTeam(tx, eventId, teamId);
};

const ensureTeamNameAvailable = async (
  tx: Transaction,
  eventId: string,
  name: string,
  teamId?: string,
) => {
  const [existing] = await tx
    .select({ id: teams.id })
    .from(teams)
    .where(
      and(
        eq(teams.event_id, eventId),
        eq(teams.name_key, nameKey(name)),
        teamId ? ne(teams.id, teamId) : undefined,
      ),
    );
  if (existing)
    conflict("That team name is already in use for this hackathon.");
};

const rosterFields = {
  id: members.user_id,
  teamId: members.team_id,
  username: users.username,
  firstName: users.first_name,
  lastName: users.last_name,
};

const listRoster = (eventId: string, teamIds: string[]) =>
  db
    .select(rosterFields)
    .from(members)
    .leftJoin(users, eq(users.id, members.user_id))
    .where(
      and(eq(members.event_id, eventId), inArray(members.team_id, teamIds)),
    )
    .orderBy(asc(members.user_id));

const requireLocalProfile = async (tx: Transaction, accountId: string) => {
  const [user] = await tx
    .select({ id: users.id })
    .from(users)
    .where(eq(users.clerk_id, accountId))
    .orderBy(asc(users.id))
    .limit(1);
  return (
    user ?? notFound("Your site profile is still syncing. Try again shortly.")
  );
};

const resolveInvitees = async (
  tx: Transaction,
  eventId: string,
  userIds: bigint[],
) => {
  const ids = [...new Set(userIds)];
  if (ids.length === 0) return [];

  const rows = await tx
    .select({ user_id: users.id, account_id: users.clerk_id })
    .from(users)
    .where(inArray(users.id, ids));
  if (rows.length !== ids.length)
    notFound("One of the selected users no longer exists.");

  const accounts = new Map<string, { user_id: bigint; account_id: string }>();
  for (const row of rows) {
    if (!row.account_id) continue;
    accounts.set(row.account_id, {
      user_id: row.user_id,
      account_id: row.account_id,
    });
  }
  if (accounts.size !== ids.length)
    conflict("Each team member must have a distinct site account.");

  const [existing] = await tx
    .select({ accountId: members.account_id })
    .from(members)
    .where(
      and(
        eq(members.event_id, eventId),
        inArray(members.account_id, [...accounts.keys()]),
      ),
    );
  if (existing)
    conflict("A selected user already belongs to a team in this hackathon.");
  return [...accounts.values()];
};

const syncProjectRoster = async (
  tx: Transaction,
  eventId: string,
  teamId: string,
) => {
  const team = await getTeam(tx, eventId, teamId);
  if (team.project_id === null) return;
  const teammates = await tx
    .select({ id: members.user_id })
    .from(members)
    .where(
      and(
        eq(members.event_id, eventId),
        eq(members.team_id, teamId),
        ne(members.account_id, team.creator_account_id),
      ),
    )
    .orderBy(asc(members.user_id));

  // Local database IDs are bigints; store their exact decimal strings.
  await tx
    .update(projects)
    .set({
      team_member_ids: JSON.stringify(teammates.map(({ id }) => String(id))),
    })
    .where(
      and(
        eq(projects.id, team.project_id),
        eq(projects.project_type, HACKATHON_SUBMISSION),
      ),
    );
};

const submissionFields = {
  id: projects.id,
  name: projects.name,
  description: projects.description,
  repo_url: projects.repo_url,
  project_url: projects.project_url,
  include_readme: projects.include_readme,
  tags: projects.tags,
  status: projects.status,
};

export const listSubmissions = async (eventId: string) => {
  const rows = await db
    .select({
      ...submissionFields,
      teamId: teams.id,
      teamName: teams.name,
      placement: teams.placement,
    })
    .from(teams)
    .innerJoin(
      projects,
      and(
        eq(teams.project_id, projects.id),
        eq(projects.project_type, HACKATHON_SUBMISSION),
      ),
    )
    .where(eq(teams.event_id, eventId))
    .orderBy(asc(teams.name), asc(teams.id));
  return rows.map(({ id, tags, status, ...row }) => ({
    ...row,
    id: id.toString(),
    tags: parseProjectTags(tags),
    status: projectStatusSchema.parse(status),
  }));
};

export const participationProcedures = {
  myTeam: signedInProcedure.input(eventInput).query(async ({ ctx, input }) => {
    const member = await getMembership(db, input.eventId, ctx.clerkUserId);
    if (!member) return null;
    const team = await getTeam(db, input.eventId, member.team_id);
    const roster = await listRoster(input.eventId, [team.id]);
    return {
      id: team.id,
      name: team.name,
      projectId: team.project_id?.toString() ?? null,
      isCreator: team.creator_account_id === ctx.clerkUserId,
      members: roster.map(({ id, teamId: _teamId, ...profile }) => ({
        ...profile,
        id: String(id),
        isCreator: id === team.creator_user_id,
      })),
    };
  }),

  findMembers: signedInProcedure
    .input(eventInput.extend({ query: z.string().trim().min(2).max(80) }))
    .query(async ({ ctx, input }) => {
      requireSubmissions(await getEvent(input.eventId), new Date());
      const filter = input.query.toLowerCase();
      const rows = await db
        .select({
          id: users.id,
          username: users.username,
          firstName: users.first_name,
          lastName: users.last_name,
        })
        .from(users)
        .leftJoin(
          members,
          and(
            eq(members.event_id, input.eventId),
            eq(members.account_id, users.clerk_id),
          ),
        )
        .where(
          and(
            isNotNull(users.clerk_id),
            ne(users.clerk_id, ctx.clerkUserId),
            isNull(members.account_id),
            sql`LOCATE(${filter}, LOWER(CONCAT_WS(' ', ${users.username}, ${users.first_name}, ${users.last_name}))) > 0`,
          ),
        )
        .orderBy(asc(users.username), asc(users.id))
        .limit(12);
      return rows.map(({ id, ...user }) => ({ ...user, id: String(id) }));
    }),

  createTeam: signedInProcedure
    .input(eventInput.extend({ name: teamName, memberIds: inviteesInput }))
    .mutation(({ ctx, input }) =>
      withEvent(input.eventId, async (tx, event, now) => {
        requireSubmissions(event, now);
        if (await getMembership(tx, event.id, ctx.clerkUserId))
          conflict("You already belong to a team.");
        const creator = await requireLocalProfile(tx, ctx.clerkUserId);
        await ensureTeamNameAvailable(tx, event.id, input.name);
        const invitees = await resolveInvitees(tx, event.id, input.memberIds);
        if (invitees.some(({ account_id }) => account_id === ctx.clerkUserId)) {
          conflict("You are already included as the team creator.");
        }

        const id = randomUUID();
        await tx.insert(teams).values({
          id,
          event_id: event.id,
          name: input.name,
          name_key: nameKey(input.name),
          creator_user_id: creator.id,
          creator_account_id: ctx.clerkUserId,
        });
        await tx.insert(members).values([
          {
            event_id: event.id,
            team_id: id,
            user_id: creator.id,
            account_id: ctx.clerkUserId,
          },
          ...invitees.map((member) => ({
            ...member,
            event_id: event.id,
            team_id: id,
          })),
        ]);
        return { id };
      }),
    ),

  renameTeam: signedInProcedure
    .input(teamInput.extend({ name: teamName }))
    .mutation(({ ctx, input }) =>
      withEvent(input.eventId, async (tx, event, now) => {
        requireSubmissions(event, now);
        const team = await requireTeammate(
          tx,
          event.id,
          input.teamId,
          ctx.clerkUserId,
        );
        await ensureTeamNameAvailable(tx, event.id, input.name, team.id);
        await tx
          .update(teams)
          .set({ name: input.name, name_key: nameKey(input.name) })
          .where(teamWhere(event.id, team.id));
      }),
    ),

  addMembers: signedInProcedure
    .input(
      teamInput.extend({
        memberIds: inviteesInput.refine((ids) => ids.length > 0),
      }),
    )
    .mutation(({ ctx, input }) =>
      withEvent(input.eventId, async (tx, event, now) => {
        requireSubmissions(event, now);
        const team = await requireTeammate(
          tx,
          event.id,
          input.teamId,
          ctx.clerkUserId,
        );
        const invitees = await resolveInvitees(tx, event.id, input.memberIds);
        const roster = await tx
          .select({ id: members.user_id })
          .from(members)
          .where(
            and(eq(members.event_id, event.id), eq(members.team_id, team.id)),
          );
        if (roster.length + invitees.length > MAX_TEAM_SIZE)
          conflict("A team can have at most four members.");
        await tx.insert(members).values(
          invitees.map((member) => ({
            ...member,
            event_id: event.id,
            team_id: team.id,
          })),
        );
        await syncProjectRoster(tx, event.id, team.id);
      }),
    ),

  removeMember: signedInProcedure
    .input(teamInput.extend({ memberId: userIdInput }))
    .mutation(({ ctx, input }) =>
      withEvent(input.eventId, async (tx, event, now) => {
        requireSubmissions(event, now);
        const team = await requireTeammate(
          tx,
          event.id,
          input.teamId,
          ctx.clerkUserId,
        );
        if (team.creator_account_id !== ctx.clerkUserId) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "Only the team creator can remove teammates.",
          });
        }
        if (team.creator_user_id === input.memberId)
          conflict("The team creator cannot be removed.");
        await tx
          .delete(members)
          .where(
            and(
              eq(members.event_id, event.id),
              eq(members.team_id, team.id),
              eq(members.user_id, input.memberId),
            ),
          );
        await syncProjectRoster(tx, event.id, team.id);
      }),
    ),

  submissions: publicProcedure
    .input(eventInput)
    .query(({ input }) => listSubmissions(input.eventId)),

  submission: publicProcedure.input(teamInput).query(async ({ input }) => {
    const [submission] = await db
      .select({ ...submissionFields, teamName: teams.name })
      .from(teams)
      .innerJoin(
        projects,
        and(
          eq(teams.project_id, projects.id),
          eq(projects.project_type, HACKATHON_SUBMISSION),
        ),
      )
      .where(teamWhere(input.eventId, input.teamId));
    if (!submission) return notFound("Submission not found.");
    const roster = await listRoster(input.eventId, [input.teamId]);
    return {
      ...submission,
      id: submission.id.toString(),
      tags: parseProjectTags(submission.tags),
      status: projectStatusSchema.parse(submission.status),
      members: roster.map(({ id, teamId: _teamId, ...member }) => ({
        ...member,
        id: String(id),
      })),
    };
  }),

  saveSubmission: signedInProcedure
    .input(
      teamInput.extend({
        projectId: projectIdInput.nullable(),
        fields: hackathonSubmissionSchema,
      }),
    )
    .mutation(({ ctx, input }) =>
      withEvent(input.eventId, async (tx, event, now) => {
        requireSubmissions(event, now);
        const team = await requireTeammate(
          tx,
          event.id,
          input.teamId,
          ctx.clerkUserId,
        );
        if (team.project_id !== input.projectId)
          conflict("The submission changed. Refresh and try again.");
        const fields = {
          ...input.fields,
          include_readme:
            input.fields.include_readme &&
            isGithubRepoUrl(input.fields.repo_url),
          tags: serializeProjectTags(
            submissionTags(event.title, input.fields.tags),
          ),
          updated_on: now,
        };
        if (team.project_id === null) {
          const [result] = await tx.insert(projects).values({
            ...fields,
            user_id: team.creator_user_id,
            project_type: HACKATHON_SUBMISSION,
            created_on: now,
          });
          // mysql2 can return insertId as a string with bigNumberStrings enabled.
          const projectId = projectIdInput.safeParse(result.insertId);
          if (!projectId.success)
            throw new TRPCError({
              code: "INTERNAL_SERVER_ERROR",
              message: "Submission could not be saved.",
            });
          await tx
            .update(teams)
            .set({ project_id: projectId.data })
            .where(teamWhere(event.id, team.id));
        } else {
          await tx
            .update(projects)
            .set(fields)
            .where(
              and(
                eq(projects.id, team.project_id),
                eq(projects.project_type, HACKATHON_SUBMISSION),
              ),
            );
        }
        await syncProjectRoster(tx, event.id, team.id);
      }),
    ),

  submissionForEditing: signedInProcedure
    .input(teamInput)
    .query(async ({ ctx, input }) => {
      const event = await getEvent(input.eventId);
      if (!getHackathonPhase(event, "submissions", new Date()).open) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Submissions are not open.",
        });
      }
      const team = await requireTeammate(
        db,
        input.eventId,
        input.teamId,
        ctx.clerkUserId,
      );
      const [project] =
        team.project_id === null
          ? []
          : await db
              .select(submissionFields)
              .from(projects)
              .where(
                and(
                  eq(projects.id, team.project_id),
                  eq(projects.project_type, HACKATHON_SUBMISSION),
                ),
              );
      if (team.project_id !== null && !project)
        return notFound("Submission not found.");
      return {
        eventTitle: event.title,
        teamName: team.name,
        project: project
          ? {
              ...project,
              id: project.id.toString(),
              tags: parseProjectTags(project.tags).slice(1),
              status: projectStatusSchema.parse(project.status),
            }
          : undefined,
      };
    }),
};
