"use client";

import { SignInButton, useAuth } from "@clerk/nextjs";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { RadioGroup, RadioGroupItem } from "~/components/ui/radio-group";
import { api, type RouterOutputs } from "~/trpc/react";
import { hackathonEntryHref } from "~/utils/hackathonSubmission";

type Entry = RouterOutputs["hackathons"]["submissions"][number];

export const placementLabel = (placement: number) => {
  const suffix =
    placement % 100 >= 11 && placement % 100 <= 13
      ? "th"
      : (({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[
          placement % 10
        ] ?? "th");
  return `${placement}${suffix} place`;
};

const EntryLink = ({ eventId, entry }: { eventId: string; entry: Entry }) => (
  <Link
    href={hackathonEntryHref(eventId, entry.teamId)}
    className="font-semibold underline hover:text-accentRed"
  >
    {entry.name ?? "Untitled submission"}
  </Link>
);

export const Ballot = ({
  eventId,
  entries,
}: {
  eventId: string;
  entries: Entry[];
}) => {
  const { isLoaded, isSignedIn } = useAuth();
  const ballot = api.hackathons.myBallot.useQuery(
    { eventId },
    { enabled: Boolean(isSignedIn) },
  );
  const castVote = api.hackathons.castVote.useMutation();
  const utils = api.useUtils();
  const [selected, setSelected] = useState("");

  if (!isLoaded || (isSignedIn && ballot.isPending))
    return <p>Loading voting…</p>;
  if (ballot.error && isSignedIn)
    return <p role="alert">{ballot.error.message}</p>;
  if (!entries.length) return <p>No submissions are available to vote for.</p>;
  if (!isSignedIn) {
    return (
      <SignInButton mode="modal">
        <Button>Sign in to vote</Button>
      </SignInButton>
    );
  }
  if (ballot.data?.votedFor) {
    const entry = entries.find(
      ({ teamId }) => teamId === ballot.data?.votedFor,
    );
    return (
      <p role="status">
        Your vote was recorded
        {entry ? (
          <>
            {" "}
            for <EntryLink eventId={eventId} entry={entry} />
          </>
        ) : null}
        .
      </p>
    );
  }

  const eligible = entries.some(
    ({ teamId }) => teamId !== ballot.data?.ownTeam,
  );
  if (!eligible)
    return (
      <p>
        You cannot vote for your own team. There are no other submissions to
        vote for.
      </p>
    );

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selected || selected === ballot.data?.ownTeam) return;
    try {
      await castVote.mutateAsync({ eventId, teamId: selected });
      utils.hackathons.myBallot.setData({ eventId }, (current) => ({
        ownTeam: current?.ownTeam ?? null,
        votedFor: selected,
      }));
    } catch {
      await utils.hackathons.get.invalidate({ eventId });
      await utils.hackathons.myBallot.invalidate({ eventId });
    }
  };

  return (
    <form className="space-y-4" onSubmit={(event) => void onSubmit(event)}>
      <p id="ballot-instructions">
        Choose one submission. Your vote is final once you cast it.
      </p>
      <RadioGroup
        value={selected}
        onValueChange={setSelected}
        aria-label="Hackathon submissions"
        aria-describedby="ballot-instructions"
      >
        {entries.map((entry) => {
          const own = entry.teamId === ballot.data?.ownTeam;
          return (
            <div
              key={entry.teamId}
              className="flex flex-wrap items-center gap-3 rounded-md border bg-white p-3"
            >
              <RadioGroupItem
                id={`vote-${entry.teamId}`}
                value={entry.teamId}
                disabled={own || castVote.isPending}
              />
              <Label htmlFor={`vote-${entry.teamId}`} className="flex-1">
                {entry.name ?? "Untitled submission"} — {entry.teamName}
                {own ? " (your team)" : ""}
              </Label>
              <Link
                href={hackathonEntryHref(eventId, entry.teamId)}
                className="text-sm underline hover:text-accentRed"
                aria-label={`View ${entry.name ?? entry.teamName}`}
              >
                View submission
              </Link>
            </div>
          );
        })}
      </RadioGroup>
      {castVote.error && (
        <p role="alert" className="text-red-700">
          {castVote.error.message}
        </p>
      )}
      <Button type="submit" disabled={!selected || castVote.isPending}>
        {castVote.isPending ? "Casting vote…" : "Cast final vote"}
      </Button>
    </form>
  );
};

const PlacementEditor = ({
  eventId,
  entry,
}: {
  eventId: string;
  entry: Entry;
}) => {
  const [placement, setPlacement] = useState(entry.placement?.toString() ?? "");
  const save = api.hackathons.setPlacement.useMutation();
  const utils = api.useUtils();

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    try {
      await save.mutateAsync({
        eventId,
        teamId: entry.teamId,
        placement: placement ? Number(placement) : null,
      });
      await Promise.all([
        utils.hackathons.results.invalidate({ eventId }),
        utils.hackathons.submissions.invalidate({ eventId }),
      ]);
    } catch {
      // The mutation error is rendered next to the placement field.
    }
  };

  return (
    <form onSubmit={(event) => void onSubmit(event)} className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Label htmlFor={`placement-${entry.teamId}`}>Placement</Label>
        <Input
          id={`placement-${entry.teamId}`}
          type="number"
          min={1}
          max={999}
          step={1}
          placeholder="None"
          className="w-24"
          value={placement}
          onChange={(event) => setPlacement(event.target.value)}
        />
        <Button
          type="submit"
          size="sm"
          variant="outline"
          disabled={
            save.isPending || placement === (entry.placement?.toString() ?? "")
          }
        >
          Save placement
        </Button>
      </div>
      <p className="text-xs text-neutral-500">
        Leave blank to remove a placement.
      </p>
      {save.error && (
        <p role="alert" className="text-sm text-red-700">
          {save.error.message}
        </p>
      )}
    </form>
  );
};

export const VotingResults = ({
  eventId,
  isAdmin,
}: {
  eventId: string;
  isAdmin: boolean;
}) => {
  const results = api.hackathons.results.useQuery({ eventId });
  if (results.isPending) return <p>Loading voting results…</p>;
  if (results.error) return <p role="alert">{results.error.message}</p>;
  if (!results.data.length)
    return <p>No submissions were entered in this hackathon.</p>;

  return (
    <div className="space-y-3">
      <p>Voting has closed. Submissions are listed by vote count.</p>
      <ol className="space-y-3">
        {results.data.map((entry) => (
          <li
            key={entry.teamId}
            className="space-y-2 rounded-md border bg-white p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <EntryLink eventId={eventId} entry={entry} />
                <p className="text-sm text-neutral-600">{entry.teamName}</p>
              </div>
              <Badge variant="secondary">
                {entry.votes} {entry.votes === 1 ? "vote" : "votes"}
              </Badge>
            </div>
            {isAdmin && (
              <PlacementEditor
                key={`${entry.teamId}:${entry.placement}`}
                eventId={eventId}
                entry={entry}
              />
            )}
          </li>
        ))}
      </ol>
    </div>
  );
};
