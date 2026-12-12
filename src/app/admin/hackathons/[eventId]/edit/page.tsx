import { TRPCError } from "@trpc/server";
import { notFound } from "next/navigation";
import { z } from "zod";
import { HackathonEditor } from "~/components/hackathons/HackathonEditor";
import { api } from "~/trpc/server";

export default async function EditHackathonPage({
  params,
}: {
  params: Promise<{ eventId: string }>;
}) {
  const { eventId } = await params;
  if (!z.string().uuid().safeParse(eventId).success) notFound();

  const event = await api.hackathons
    .get({ eventId })
    .catch((error: unknown) => {
      if (error instanceof TRPCError && error.code === "NOT_FOUND") notFound();
      throw error;
    });

  return <HackathonEditor initial={event} />;
}
