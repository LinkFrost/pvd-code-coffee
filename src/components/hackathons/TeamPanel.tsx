"use client";

import { SignInButton, useAuth } from "@clerk/nextjs";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { api, type RouterOutputs } from "~/trpc/react";
import {
  hackathonEntryHref,
  hackathonMemberName as memberName,
  MAX_TEAM_SIZE,
} from "~/utils/hackathonSubmission";

type Candidate = RouterOutputs["hackathons"]["findMembers"][number];
type Team = NonNullable<RouterOutputs["hackathons"]["myTeam"]>;

const MemberPicker = ({
  eventId,
  capacity,
  selected,
  onChange,
}: {
  eventId: string;
  capacity: number;
  selected: Candidate[];
  onChange: (selected: Candidate[]) => void;
}) => {
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const hasSpace = selected.length < capacity;
  const ready = query.trim() === search;

  const candidates = api.hackathons.findMembers.useQuery(
    { eventId, query: search },
    { enabled: ready && hasSpace && search.length >= 2, retry: false },
  );

  const matches =
    candidates.data?.filter(
      (candidate) => !selected.some(({ id }) => id === candidate.id),
    ) ?? [];

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(query.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  return (
    <div className="space-y-2">
      {selected.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Selected members">
          {selected.map((member) => (
            <li key={member.id}>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  onChange(selected.filter(({ id }) => id !== member.id))
                }
                aria-label={`Remove ${memberName(member)} from selection`}
              >
                {memberName(member)} <span aria-hidden="true">×</span>
              </Button>
            </li>
          ))}
        </ul>
      )}

      {hasSpace && (
        <>
          <Label htmlFor="hackathon-member-search">Find teammates</Label>

          <Input
            id="hackathon-member-search"
            value={query}
            maxLength={80}
            placeholder="Search by name or username"
            autoComplete="off"
            onChange={(event) => setQuery(event.target.value)}
          />

          {ready && search.length >= 2 && (
            <div aria-live="polite">
              {candidates.isFetching ? (
                <p className="text-sm">Searching…</p>
              ) : candidates.error ? (
                <p role="alert" className="text-sm">
                  {candidates.error.message}
                </p>
              ) : matches.length === 0 ? (
                <p className="text-sm">No eligible users found.</p>
              ) : (
                <ul className="space-y-1">
                  {matches.map((member) => (
                    <li key={member.id}>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          onChange([...selected, member]);
                          setQuery("");
                        }}
                      >
                        Add {memberName(member)}
                        {member.username &&
                          memberName(member) !== `@${member.username}` && (
                            <span className="text-neutral-500">
                              @{member.username}
                            </span>
                          )}
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};

const TeamForm = ({ eventId, team }: { eventId: string; team?: Team }) => {
  const utils = api.useUtils();
  const [name, setName] = useState(team?.name ?? "");
  const [selection, setSelection] = useState<Candidate[]>([]);
  const [error, setError] = useState<string | null>(null);
  const create = api.hackathons.createTeam.useMutation();
  const rename = api.hackathons.renameTeam.useMutation();
  const add = api.hackathons.addMembers.useMutation();
  const remove = api.hackathons.removeMember.useMutation();
  const pending =
    create.isPending || rename.isPending || add.isPending || remove.isPending;
  const capacity = MAX_TEAM_SIZE - (team?.members.length ?? 1);
  const memberIds = selection.map(({ id }) => id);

  const update = async (action: () => Promise<unknown>) => {
    setError(null);
    try {
      await action();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "The team could not be updated.",
      );
    } finally {
      await utils.hackathons.invalidate();
    }
  };

  const saveName = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    void update(async () => {
      if (team) {
        await rename.mutateAsync({ eventId, teamId: team.id, name });
      } else {
        await create.mutateAsync({ eventId, name, memberIds });
        setSelection([]);
      }
    });
  };

  const picker = (
    <MemberPicker
      eventId={eventId}
      capacity={capacity}
      selected={selection}
      onChange={setSelection}
    />
  );

  return (
    <div className="space-y-4">
      <form className="space-y-3" onSubmit={saveName}>
        <Label htmlFor="hackathon-team-name">Team name</Label>

        <Input
          id="hackathon-team-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={100}
          required
        />

        {!team && picker}

        <Button
          type="submit"
          disabled={pending || !name.trim() || name.trim() === team?.name}
        >
          {team ? "Rename team" : "Create team"}
        </Button>
      </form>

      {team && (
        <>
          <Roster
            team={team}
            onRemove={(id) =>
              void update(() =>
                remove.mutateAsync({
                  eventId,
                  teamId: team.id,
                  memberId: id,
                }),
              )
            }
            pending={pending}
          />
          {capacity > 0 && (
            <div className="space-y-3">
              {picker}
              <Button
                type="button"
                disabled={pending || memberIds.length === 0}
                onClick={() =>
                  void update(async () => {
                    await add.mutateAsync({
                      eventId,
                      teamId: team.id,
                      memberIds,
                    });
                    setSelection([]);
                  })
                }
              >
                Add selected teammates
              </Button>
            </div>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
};

const Roster = ({
  team,
  onRemove,
  pending,
}: {
  team: Team;
  onRemove?: (memberId: string) => void;
  pending?: boolean;
}) => (
  <div className="space-y-2">
    <h3 className="font-semibold">
      Team members ({team.members.length}/{MAX_TEAM_SIZE})
    </h3>

    <ul className="space-y-1">
      {team.members.map((member) => (
        <li
          key={member.id}
          className="flex flex-wrap items-center justify-between gap-2"
        >
          <span>
            {memberName(member)}{" "}
            {member.isCreator && (
              <span className="text-sm text-neutral-500">(creator)</span>
            )}
          </span>

          {team.isCreator && !member.isCreator && onRemove && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={pending}
              aria-label={`Remove ${memberName(member)} from the team`}
              onClick={() => onRemove(member.id)}
            >
              Remove
            </Button>
          )}
        </li>
      ))}
    </ul>
  </div>
);

export const TeamPanel = ({
  eventId,
  open,
}: {
  eventId: string;
  open: boolean;
}) => {
  const { isLoaded, isSignedIn, userId } = useAuth();
  const team = api.hackathons.myTeam.useQuery(
    { eventId },
    {
      enabled: Boolean(isSignedIn),
      refetchInterval: open ? 15_000 : false,
      retry: false,
    },
  );

  if (!isLoaded || (isSignedIn && team.isPending))
    return <p>Loading your team…</p>;
  if (!isSignedIn) {
    if (!open) return null;
    return (
      <SignInButton mode="modal">
        <Button>Sign in to enter</Button>
      </SignInButton>
    );
  }
  if (team.error) return <p role="alert">{team.error.message}</p>;
  if (!open && !team.data) return null;

  return (
    <section className="space-y-4 rounded-lg border bg-white p-5">
      <h2 className="font-din text-2xl font-semibold">
        {team.data ? `Your team: ${team.data.name}` : "Create a team"}
      </h2>
      {open ? (
        <TeamForm
          key={`${userId}:${team.data?.id ?? "new"}`}
          eventId={eventId}
          team={team.data ?? undefined}
        />
      ) : (
        team.data && <Roster team={team.data} />
      )}
      {team.data && (open || team.data.projectId !== null) && (
        <Button asChild variant="outline">
          <Link
            href={`${hackathonEntryHref(eventId, team.data.id)}${open ? "/edit" : ""}`}
          >
            {open
              ? team.data.projectId === null
                ? "Create submission"
                : "Edit submission"
              : "View submission"}
          </Link>
        </Button>
      )}
    </section>
  );
};
