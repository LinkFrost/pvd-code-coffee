import { auth } from "@clerk/nextjs/server";
import { TRPCError } from "@trpc/server";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { ProjectEditor } from "~/components/projects/ProjectEditor";
import { api } from "~/trpc/server";
import { hackathonHref } from "~/utils/hackathonSubmission";

const paramsSchema = z.object({
  eventId: z.string().uuid(),
  teamId: z.string().uuid(),
});

export default async function SubmissionEditorPage({
  params,
}: {
  params: Promise<{ eventId: string; teamId: string }>;
}) {
  const parsed = paramsSchema.safeParse(await params);
  if (!parsed.success) notFound();
  const { eventId, teamId } = parsed.data;

  const session = await auth();

  if (!session.userId) {
    return session.redirectToSignIn();
  }

  const submission = await api.hackathons
    .submissionForEditing({ eventId, teamId })
    .catch((error: unknown) => {
      if (error instanceof TRPCError && error.code === "NOT_FOUND") notFound();
      if (error instanceof TRPCError && error.code === "FORBIDDEN") {
        redirect(`${hackathonHref(eventId)}?tab=submissions`);
      }
      throw error;
    });

  return (
    <ProjectEditor
      hackathon={{
        eventId,
        teamId,
        title: submission.eventTitle,
        submission: submission.submission,
      }}
    />
  );
}
