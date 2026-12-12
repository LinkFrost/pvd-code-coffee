import { auth } from "@clerk/nextjs/server";
import { TRPCError } from "@trpc/server";
import { ExternalLink, Github, Pencil } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { MarkdownContent } from "~/components/mdx/MarkdownContent";
import { ProjectReadmeAccordion } from "~/components/projects/ProjectReadmeAccordion";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { fetchProjectReadme } from "~/server/lib/githubUtils";
import { api } from "~/trpc/server";
import { isGithubRepoUrl } from "~/utils/githubRepoUrl";
import {
  hackathonEntryHref,
  hackathonHref,
  hackathonMemberName,
} from "~/utils/hackathonSubmission";
import { projectTagBadgeClassName } from "~/utils/projectUtils";

const paramsSchema = z.object({
  eventId: z.string().uuid(),
  teamId: z.string().uuid(),
});

const SubmissionReadme = async ({ url }: { url: string }) => {
  const readme = await fetchProjectReadme(url);
  return readme ? (
    <ProjectReadmeAccordion readme={readme} />
  ) : (
    <p>No README available.</p>
  );
};

export default async function SubmissionPage({
  params,
}: {
  params: Promise<{ eventId: string; teamId: string }>;
}) {
  const parsed = paramsSchema.safeParse(await params);
  if (!parsed.success) notFound();
  const { eventId, teamId } = parsed.data;

  const [entry, details, session] = await Promise.all([
    api.hackathons.submission({ eventId, teamId }),
    api.hackathons.get({ eventId }),
    auth(),
  ]).catch((error: unknown) => {
    if (error instanceof TRPCError && error.code === "NOT_FOUND") notFound();
    throw error;
  });

  const team =
    session.userId && details.submissions.open
      ? await api.hackathons.myTeam({ eventId })
      : null;

  const canEdit = team?.id === teamId;

  return (
    <div>
      <header className="bg-accent">
        <div className="responsiveContainer space-y-4 py-10">
          <Link
            href={`${hackathonHref(eventId)}?tab=submissions`}
            className="text-sm font-medium underline"
          >
            {details.event.title} Submissions
          </Link>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <h1 className="break-words font-din text-4xl font-bold">
              {entry.name}
            </h1>

            {canEdit && (
              <Button asChild variant="outline">
                <Link href={`${hackathonEntryHref(eventId, teamId)}/edit`}>
                  <Pencil className="size-4" />
                  Edit
                </Link>
              </Button>
            )}
          </div>

          <p>By {entry.teamName}</p>

          <div className="flex flex-wrap gap-2">
            {entry.tags.map((tag, index) => (
              <Badge
                key={`${index}:${tag}`}
                variant="secondary"
                className={projectTagBadgeClassName(tag)}
              >
                {tag}
              </Badge>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            {entry.repo_url && (
              <Button variant="default" asChild>
                <Link
                  href={entry.repo_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2"
                >
                  {isGithubRepoUrl(entry.repo_url) ? (
                    <Github className="h-4 w-4" />
                  ) : (
                    // eslint-disable-next-line react/jsx-no-undef
                    <ExternalLink className="h-4 w-4" />
                  )}
                  {isGithubRepoUrl(entry.repo_url) ? "GitHub" : "Repository"}
                </Link>
              </Button>
            )}

            {entry.project_url && (
              <Button variant="default" asChild>
                <Link
                  href={entry.project_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2"
                >
                  <ExternalLink className="h-4 w-4" />
                  Project Link
                </Link>
              </Button>
            )}
          </div>
        </div>
      </header>

      <section className="bg-gray-100">
        <div className="responsiveContainer space-y-6 py-10">
          <div>
            <h2 className="mb-2 font-din text-2xl font-semibold">
              Team members
            </h2>

            <ul className="flex flex-wrap gap-x-4 gap-y-2">
              {entry.members.map((member) => (
                <li key={member.id}>
                  {member.username ? (
                    <Link
                      href={`/profile/${encodeURIComponent(member.username)}`}
                      className="underline hover:text-accentRed"
                    >
                      {hackathonMemberName(member)}
                    </Link>
                  ) : (
                    hackathonMemberName(member)
                  )}
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h2 className="mb-2 font-din text-2xl font-semibold">
              Description
            </h2>

            {entry.description ? (
              <MarkdownContent content={entry.description} />
            ) : (
              <p>No description provided.</p>
            )}
          </div>

          {entry.include_readme &&
            entry.repo_url &&
            isGithubRepoUrl(entry.repo_url) && (
              <Suspense fallback={<p>Loading README…</p>}>
                <SubmissionReadme url={entry.repo_url} />
              </Suspense>
            )}
        </div>
      </section>
    </div>
  );
}
