"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import {
  MarkdownEditorField,
  readMarkdown,
  type MarkdownEditorFieldHandle,
} from "~/components/mdx/MarkdownEditorField";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { api, type RouterOutputs } from "~/trpc/react";
import {
  formatHackathonInput,
  hackathonEventSchema,
  hackathonPhases,
  parseHackathonInput,
} from "~/utils/hackathonSchedule";
import { hackathonHref } from "~/utils/hackathonSubmission";

type EventPage = RouterOutputs["hackathons"]["get"];

const dateFields = [
  ["event_at", "Event date and time"],
  ["submissions_start_at", "Submissions start"],
  ["submissions_end_at", "Submissions end"],
  ["voting_start_at", "Voting starts"],
  ["voting_end_at", "Voting ends"],
] as const;

const PhaseControls = ({ initial }: { initial: EventPage }) => {
  const eventId = initial.event.id;

  const details = api.hackathons.get.useQuery(
    { eventId },
    { initialData: initial, refetchInterval: 10_000 },
  );

  const update = api.hackathons.setPhase.useMutation();
  const utils = api.useUtils();

  return (
    <section className="space-y-4 rounded-lg border bg-white p-5">
      <h2 className="font-din text-2xl font-semibold">Phase controls</h2>

      <p className="text-sm">
        Enabling a phase allows activity only during its saved time window.
        Closing a phase early is final.
      </p>

      {hackathonPhases.map((phase) => {
        const status = details.data[phase];
        const label = phase === "submissions" ? "submissions" : "voting";
        const canManage =
          phase === "submissions" || details.data.submissions.closed;

        const action = (action: "enable" | "close") =>
          update.mutate(
            { eventId, phase, action },
            {
              onSettled: () => {
                void utils.hackathons.get.invalidate({ eventId });
              },
            },
          );

        return (
          <div
            key={phase}
            className="flex flex-wrap items-center justify-between gap-2 border-t pt-3"
          >
            <p className="capitalize">
              <span className="font-semibold">{label}:</span>{" "}
              {status.closed
                ? "Closed"
                : status.open
                  ? "Open"
                  : status.enabled
                    ? "Scheduled"
                    : "Not enabled"}
            </p>

            {!canManage && !status.closed && (
              <p className="text-sm text-neutral-600">
                Available after submissions close.
              </p>
            )}

            {canManage && !status.closed && (
              <div className="flex flex-wrap gap-2">
                {!status.enabled && (
                  <Button
                    size="sm"
                    type="button"
                    disabled={update.isPending}
                    onClick={() => action("enable")}
                  >
                    Enable {label}
                  </Button>
                )}

                <Button
                  size="sm"
                  variant="outline"
                  type="button"
                  disabled={update.isPending}
                  onClick={() => action("close")}
                >
                  Close {label}
                </Button>
              </div>
            )}
          </div>
        );
      })}

      {update.error && (
        <p role="alert" className="text-sm text-red-700">
          {update.error.message}
        </p>
      )}
    </section>
  );
};

export const HackathonEditor = ({ initial }: { initial?: EventPage }) => {
  const router = useRouter();
  const utils = api.useUtils();
  const event = initial?.event;
  const [description, setDescription] = useState(event?.description ?? "");
  const [error, setError] = useState<string | null>(null);
  const descriptionRef = useRef<MarkdownEditorFieldHandle>(null);
  const create = api.hackathons.create.useMutation();
  const update = api.hackathons.update.useMutation();
  const pending = create.isPending || update.isPending;

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    if (e.target !== e.currentTarget) return;

    e.preventDefault();
    setError(null);

    const form = new FormData(e.currentTarget);

    const dates = Object.fromEntries(
      dateFields.map(([key]) => {
        const value = form.get(key);
        return [
          key,
          typeof value === "string" ? parseHackathonInput(value) : event?.[key],
        ];
      }),
    );

    const badDate = dateFields.find(([key]) => !dates[key]);
    if (badDate) {
      setError(
        `${badDate[1]} must be a valid, unambiguous Eastern time. Choose a different time if it falls in a daylight saving transition.`,
      );
      return;
    }

    const validated = hackathonEventSchema.safeParse({
      ...dates,
      title: form.get("title"),
      location: form.get("location"),
      description: readMarkdown(descriptionRef, description),
    });

    if (!validated.success) {
      setError(
        validated.error.issues[0]?.message ??
          "Check the highlighted event details.",
      );
      return;
    }

    try {
      const { id } = event
        ? await update.mutateAsync({
            eventId: event.id,
            details: validated.data,
          })
        : await create.mutateAsync(validated.data);

      await utils.hackathons.invalidate();
      router.push(hackathonHref(id));
      router.refresh();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "The event could not be saved.",
      );
    }
  };

  return (
    <div>
      <header className="bg-accent">
        <div className="responsiveContainer space-y-3 py-10">
          <Link className="text-sm underline" href="/admin/hackathons">
            Manage Hackathons
          </Link>

          <h1 className="font-din text-4xl font-bold">
            {event ? "Edit Hackathon" : "Create a Hackathon"}
          </h1>
        </div>
      </header>

      <div className="bg-gray-100">
        <div className="responsiveContainer max-w-4xl space-y-5 py-10">
          <form
            onSubmit={(e) => void onSubmit(e)}
            className="space-y-4 rounded-lg border bg-white p-5"
          >
            <div className="space-y-2">
              <Label htmlFor="hackathon-title">Title</Label>

              <Input
                id="hackathon-title"
                name="title"
                required
                maxLength={160}
                defaultValue={event?.title}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="hackathon-location">Location details</Label>

              <textarea
                id="hackathon-location"
                name="location"
                required
                maxLength={2000}
                className="w-full rounded-md border border-input bg-background p-3"
                rows={3}
                defaultValue={event?.location}
              />
            </div>

            <MarkdownEditorField
              ref={descriptionRef}
              markdown={description}
              onChange={setDescription}
              label={<Label>Description (Markdown)</Label>}
            />

            <fieldset className="grid gap-3 sm:grid-cols-2">
              <legend className="mb-2 font-semibold">
                Schedule (Eastern Time)
              </legend>

              {dateFields.map(([key, label]) => {
                const phase = key.startsWith("submissions_")
                  ? initial?.submissions
                  : key.startsWith("voting_")
                    ? initial?.voting
                    : undefined;

                return (
                  <div key={key} className="space-y-2">
                    <Label htmlFor={key}>{label}</Label>

                    <Input
                      id={key}
                      name={key}
                      type="datetime-local"
                      required
                      disabled={
                        phase
                          ? phase.closed ||
                            (phase.started && key.endsWith("_start_at"))
                          : undefined
                      }
                      defaultValue={
                        event ? formatHackathonInput(event[key]) : undefined
                      }
                    />
                  </div>
                );
              })}
            </fieldset>

            {error && (
              <p role="alert" className="text-sm text-red-700">
                {error}
              </p>
            )}

            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={pending}>
                {pending ? "Saving…" : "Save hackathon"}
              </Button>

              <Button asChild variant="outline">
                <Link
                  href={event ? hackathonHref(event.id) : "/admin/hackathons"}
                >
                  Cancel
                </Link>
              </Button>
            </div>
          </form>

          {initial && <PhaseControls initial={initial} />}
        </div>
      </div>
    </div>
  );
};
