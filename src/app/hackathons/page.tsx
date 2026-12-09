import { auth } from "@clerk/nextjs/server";
import type { Metadata } from "next";
import Link from "next/link";
import { HackathonCard } from "~/components/hackathons/HackathonCard";
import { Button } from "~/components/ui/button";
import { api } from "~/trpc/server";

export const metadata: Metadata = { title: "Hackathons" };

export default async function HackathonsPage() {
  const [events, { sessionClaims }] = await Promise.all([
    api.hackathons.list(),
    auth(),
  ]);

  return (
    <div>
      <header className="bg-accent">
        <div className="responsiveContainer space-y-4 py-10 text-center">
          <h1 className="break-words text-center font-din text-3xl font-bold">
            Hackathons
          </h1>

          <p>
            Find an event, build with a team, and see what the community
            creates.
          </p>

          {sessionClaims?.metadata?.role === "admin" && (
            <Button asChild variant="outline">
              <Link href="/admin/hackathons">Manage Hackathons</Link>
            </Button>
          )}
        </div>
      </header>

      <section className="bg-gray-100">
        <div className="responsiveContainer py-10">
          {events.length ? (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {events.map((event) => (
                <li key={event.id} className="min-w-0">
                  <HackathonCard
                    eventId={event.id}
                    title={event.title}
                    eventAt={event.event_at}
                    location={event.location}
                    description={event.description}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <p>No hackathons have been announced yet.</p>
          )}
        </div>
      </section>
    </div>
  );
}
