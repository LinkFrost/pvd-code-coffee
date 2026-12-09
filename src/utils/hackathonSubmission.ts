import { z } from "zod";
import { projectStatusSchema } from "./projectUtils";

export const COMMUNITY_PROJECT = "Project";
export const HACKATHON_SUBMISSION = "Hackathon Submission";
export const MAX_TEAM_SIZE = 4;

const webUrl = z
  .string()
  .trim()
  .max(2048)
  .url()
  .refine(
    (value) => /^https?:\/\//i.test(value),
    "Enter an HTTP or HTTPS URL.",
  );

export const hackathonSubmissionSchema = z.object({
  name: z.string().trim().min(1).max(200),
  repo_url: webUrl,
  include_readme: z.boolean(),
  description: z.string().trim().max(16_000),
  project_url: webUrl.nullable(),
  tags: z.array(z.string().trim().min(1).max(120)).max(32),
  status: projectStatusSchema,
});

export const submissionTags = (title: string, tags: string[]) => [
  title,
  ...tags.filter((tag) => tag !== title),
];

export const renamedSubmissionTags = (
  oldTitle: string,
  newTitle: string,
  tags: string[],
) => {
  const editableTags = tags[0] === oldTitle ? tags.slice(1) : tags;
  return submissionTags(newTitle, editableTags);
};

export const hackathonHref = (eventId: string) => `/hackathons/${eventId}`;
export const hackathonEntryHref = (eventId: string, teamId: string) =>
  `${hackathonHref(eventId)}/submissions/${teamId}`;

export const hackathonMemberName = (member: {
  username: string | null;
  firstName: string | null;
  lastName: string | null;
}) =>
  [member.firstName, member.lastName].filter(Boolean).join(" ") ||
  (member.username ? `@${member.username}` : "Former member");
