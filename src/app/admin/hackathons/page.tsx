import { PlusIcon } from "lucide-react";
import Link from "next/link";
import { HackathonCard } from "~/components/hackathons/HackathonCard";
import { Button } from "~/components/ui/button";
import { api } from "~/trpc/server";

export default async function ManageHackathonsPage() {
  const events = await api.hackathons.list();

  return (
    <div>
      <header className="bg-accent">
        <div className="responsiveContainer flex flex-wrap items-center justify-between gap-4 py-10">
          <h1 className="font-din text-4xl font-bold">Manage Hackathons</h1>

          <Button asChild>
            <Link href="/admin/hackathons/new">
              <PlusIcon className="size-4" /> Create Hackathon
            </Link>
          </Button>
        </div>
      </header>

      <section className="bg-gray-100">
        <div className="responsiveContainer space-y-4 py-10">
          {events.length ? (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {events.map((event) => (
                <li key={event.id} className="min-w-0">
                  <HackathonCard
                    eventId={event.id}
                    title={event.title}
                    eventAt={event.event_at}
                    location={event.location}
                    shortDescription={event.short_description}
                    description={event.description}
                    showEditAction
                  />
                </li>
              ))}
            </ul>
          ) : (
            <p>No hackathons yet.</p>
          )}
        </div>
      </section>
    </div>
  );
}
