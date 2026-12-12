"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { MarkdownContent } from "~/components/mdx/MarkdownContent";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { api, type RouterOutputs } from "~/trpc/react";
import {
  formatHackathonDate,
  hackathonPhases,
} from "~/utils/hackathonSchedule";
import { HackathonSubmissionCard } from "./HackathonSubmissionCard";
import { TeamPanel } from "./TeamPanel";
import { Ballot, VotingResults } from "./VotingPanel";
import { CalendarDays, MapPin, PencilIcon } from "lucide-react";

type EventPage = RouterOutputs["hackathons"]["get"];
type Submission = RouterOutputs["hackathons"]["submissions"][number];

const phaseStatus = ({ closed, open }: EventPage["submissions"]) =>
  open ? "Open" : closed ? "Closed" : "Not open";

const ScheduleTime = ({ date }: { date: Date }) => (
  <time dateTime={date.toISOString()}>{formatHackathonDate(date)}</time>
);

const SubmissionGrid = ({
  eventId,
  entries,
}: {
  eventId: string;
  entries: Submission[];
}) => (
  <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
    {entries.map((entry) => (
      <li key={entry.teamId} className="min-w-0">
        <HackathonSubmissionCard eventId={eventId} entry={entry} />
      </li>
    ))}
  </ul>
);

export const HackathonEvent = ({
  initial,
  isAdmin,
}: {
  initial: EventPage;
  isAdmin: boolean;
}) => {
  const eventId = initial.event.id;
  const phaseQuery = api.hackathons.get.useQuery(
    { eventId },
    {
      initialData: initial,
      refetchInterval: (query) =>
        query.state.data?.voting.closed ? false : 10_000,
    },
  );
  const { event, submissions, voting } = phaseQuery.data;

  const entries = api.hackathons.submissions.useQuery(
    { eventId },
    {
      refetchInterval: voting.closed ? false : 15_000,
    },
  );

  const winners = (entries.data ?? [])
    .filter(({ placement }) => placement !== null)
    .sort((a, b) => (a.placement ?? 0) - (b.placement ?? 0));

  const requestedTab = useSearchParams().get("tab");

  const currentTab =
    requestedTab === "submissions" ||
    (requestedTab === "voting" && voting.started) ||
    (requestedTab === "winners" && winners.length > 0)
      ? requestedTab
      : "details";

  const changeTab = (next: string) => {
    const url = new URL(window.location.href);
    if (next === "details") url.searchParams.delete("tab");
    else url.searchParams.set("tab", next);
    window.history.replaceState(null, "", url);
  };

  return (
    <div>
      <header className="bg-accent">
        <div className="responsiveContainer space-y-4 py-10">
          <Link href="/hackathons" className="text-sm font-medium underline">
            All Hackathons
          </Link>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <h1 className="break-words font-din text-3xl font-bold md:text-4xl">
              {event.title}
            </h1>

            {isAdmin && (
              <Button asChild variant="outline">
                <Link href={`/admin/hackathons/${eventId}/edit`}>
                  <PencilIcon className="size-4" /> Edit
                </Link>
              </Button>
            )}
          </div>

          <p className="flex items-center gap-2">
            <CalendarDays className="size-4" />

            <time dateTime={event.event_at.toISOString()}>
              {formatHackathonDate(event.event_at)} ET
            </time>
          </p>

          <p className="flex items-center gap-2">
            <MapPin className="size-4" />

            <span className="whitespace-pre-wrap break-words">
              {event.location}
            </span>
          </p>
        </div>
      </header>

      <section className="bg-gray-100">
        <Tabs
          value={currentTab}
          onValueChange={changeTab}
          className="responsiveContainer space-y-6 py-8"
        >
          <div className="overflow-x-auto pb-2">
            <TabsList aria-label="Hackathon sections">
              <TabsTrigger value="details">Details</TabsTrigger>

              <TabsTrigger value="submissions">Submissions</TabsTrigger>

              {voting.started && (
                <TabsTrigger value="voting">Voting</TabsTrigger>
              )}

              {winners.length > 0 && (
                <TabsTrigger value="winners">Winners</TabsTrigger>
              )}
            </TabsList>
          </div>

          <TabsContent value="details" className="space-y-6">
            <section className="space-y-2">
              <h2 className="font-din text-2xl font-semibold">
                Schedule (Eastern Time)
              </h2>

              <dl className="grid gap-4 sm:grid-cols-2">
                {hackathonPhases.map((phase) => {
                  const start = event[`${phase}_scheduled_start_at`];
                  const end = event[`${phase}_scheduled_end_at`];

                  return (
                    <div
                      key={phase}
                      className="space-y-1 rounded-md border bg-white p-4"
                    >
                      <dt className="flex flex-wrap items-center gap-2 font-semibold">
                        <span className="capitalize">{phase}</span>

                        <Badge variant="secondary">
                          {phaseStatus(phaseQuery.data[phase])}
                        </Badge>
                      </dt>

                      <dd className="text-sm">
                        {start && end ? (
                          <>
                            <ScheduleTime date={start} /> –{" "}
                            <ScheduleTime date={end} />
                          </>
                        ) : start ? (
                          <>
                            Starts <ScheduleTime date={start} />
                          </>
                        ) : end ? (
                          <>
                            Ends <ScheduleTime date={end} />
                          </>
                        ) : (
                          "Schedule not announced"
                        )}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </section>

            <section className="space-y-2">
              <h2 className="font-din text-2xl font-semibold">Description</h2>

              <MarkdownContent content={event.description} />
            </section>
          </TabsContent>

          <TabsContent value="submissions" className="space-y-6">
            <TeamPanel eventId={eventId} open={submissions.open} />

            <section className="space-y-3">
              <h2 className="font-din text-2xl font-semibold">Submissions</h2>

              <p>Submissions are {phaseStatus(submissions).toLowerCase()}.</p>

              {entries.error ? (
                <p role="alert">{entries.error.message}</p>
              ) : entries.isPending ? (
                <p>Loading submissions…</p>
              ) : entries.data.length > 0 ? (
                <SubmissionGrid eventId={eventId} entries={entries.data} />
              ) : (
                <p>No submissions yet.</p>
              )}
            </section>
          </TabsContent>

          {voting.started && (
            <TabsContent value="voting" className="space-y-4">
              <h2 className="font-din text-2xl font-semibold">
                {voting.closed ? "Voting Results" : "Voting"}
              </h2>

              {voting.closed ? (
                <VotingResults eventId={eventId} isAdmin={isAdmin} />
              ) : entries.error ? (
                <p role="alert">{entries.error.message}</p>
              ) : entries.isPending ? (
                <p>Loading submissions…</p>
              ) : (
                <Ballot eventId={eventId} entries={entries.data} />
              )}
            </TabsContent>
          )}

          {winners.length > 0 && (
            <TabsContent value="winners" className="space-y-4">
              <h2 className="font-din text-2xl font-semibold">Winners</h2>

              <SubmissionGrid eventId={eventId} entries={winners} />
            </TabsContent>
          )}
        </Tabs>
      </section>
    </div>
  );
};
