import { auth } from "@clerk/nextjs/server";
import { TRPCError } from "@trpc/server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { z } from "zod";
import { HackathonEvent } from "~/components/hackathons/HackathonEvent";
import { api } from "~/trpc/server";
import { plainTextFromMarkdown } from "~/utils/projectUtils";

type Props = { params: Promise<{ eventId: string }> };

const loadEvent = cache(async (eventId: string) => {
  if (!z.string().uuid().safeParse(eventId).success) notFound();

  try {
    return await api.hackathons.get({ eventId });
  } catch (error) {
    if (error instanceof TRPCError && error.code === "NOT_FOUND") notFound();
    throw error;
  }
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { event } = await loadEvent((await params).eventId);

  return {
    title: event.title,
    description:
      event.short_description ?? plainTextFromMarkdown(event.description, 160),
  };
}

export default async function HackathonEventPage({ params }: Props) {
  const [event, session] = await Promise.all([
    loadEvent((await params).eventId),
    auth(),
  ]);

  return (
    <HackathonEvent
      initial={event}
      isAdmin={session.sessionClaims?.metadata?.role === "admin"}
    />
  );
}
