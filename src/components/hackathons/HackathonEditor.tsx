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
  formatHackathonDate,
  formatHackathonInput,
  hackathonEventSchema,
  hackathonPhases,
  hackathonShortDescriptionMaxLength,
  parseHackathonInput,
} from "~/utils/hackathonSchedule";
import { hackathonHref } from "~/utils/hackathonSubmission";

type EventPage = RouterOutputs["hackathons"]["get"];

const dateFields = [
  ["event_at", "Event date and time", true],
  ["submissions_scheduled_start_at", "Scheduled submissions start", false],
  ["submissions_scheduled_end_at", "Scheduled submissions end", false],
  ["voting_scheduled_start_at", "Scheduled voting start", false],
  ["voting_scheduled_end_at", "Scheduled voting end", false],
] as const;

const phaseLabels = {
  submissions: { start: "Open submissions", end: "Close submissions" },
  voting: { start: "Start voting", end: "End voting" },
};

const PhaseControls = ({ initial }: { initial: EventPage }) => {
  const eventId = initial.event.id;

  const details = api.hackathons.get.useQuery(
    { eventId },
    { initialData: initial, refetchInterval: 10_000 },
  );

  const utils = api.useUtils();
  const update = api.hackathons.setPhase.useMutation({
    onSettled: () => utils.hackathons.get.invalidate({ eventId }),
  });

  return (
    <section className="space-y-4 rounded-lg border bg-white p-5">
      <h2 className="font-din text-2xl font-semibold">Phase controls</h2>

      <p className="text-sm">
        Phase changes take effect immediately. The published schedule does not
        open or close submissions or voting.
      </p>

      {hackathonPhases.map((phase) => {
        const status = details.data[phase];
        const start = details.data.event[`${phase}_actual_start_at`];
        const end = details.data.event[`${phase}_actual_end_at`];
        const canManage =
          phase === "submissions" || details.data.submissions.closed;
        const action = status.open ? "end" : "start";

        return (
          <div
            key={phase}
            className="flex flex-wrap items-center justify-between gap-2 border-t pt-3"
          >
            <div className="space-y-1">
              <p>
                <span className="font-semibold capitalize">{phase}:</span>{" "}
                {status.closed ? "Closed" : status.open ? "Open" : "Not open"}
              </p>
              {start && (
                <p className="text-sm text-neutral-600">
                  Opened {formatHackathonDate(start)} ET
                </p>
              )}
              {end && (
                <p className="text-sm text-neutral-600">
                  Closed {formatHackathonDate(end)} ET
                </p>
              )}
            </div>

            {!canManage && !status.closed && (
              <p className="text-sm text-neutral-600">
                Available after submissions close.
              </p>
            )}

            {canManage && !status.closed && (
              <Button
                size="sm"
                variant={status.open ? "outline" : "default"}
                type="button"
                disabled={update.isPending}
                onClick={() => update.mutate({ eventId, phase, action })}
              >
                {phaseLabels[phase][action]}
              </Button>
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

    const dates: Record<string, Date | null> = {};
    for (const [key, label, required] of dateFields) {
      const value = form.get(key);
      const date =
        typeof value === "string" ? parseHackathonInput(value) : null;
      if (!date && (required || value)) {
        setError(
          `${label} must be a valid, unambiguous Eastern time. Choose a different time if it falls in a daylight saving transition.`,
        );
        return;
      }
      dates[key] = date;
    }

    const validated = hackathonEventSchema.safeParse({
      ...dates,
      title: form.get("title"),
      short_description: form.get("short_description"),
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
          <div className="flex flex-col items-start gap-1">
            <Link className="text-sm underline" href="/admin/hackathons">
              Manage Hackathons
            </Link>

            {event && (
              <Link
                className="max-w-full break-words text-sm underline"
                href={hackathonHref(event.id)}
              >
                Back to {event.title}
              </Link>
            )}
          </div>

          <h1 className="font-din text-4xl font-bold">
            {event ? "Edit Hackathon" : "Create a Hackathon"}
          </h1>
        </div>
      </header>

      <div className="bg-gray-100">
        <div className="responsiveContainer space-y-5 py-10">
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
              <Label htmlFor="hackathon-short-description">
                Short Description
              </Label>

              <Input
                id="hackathon-short-description"
                name="short_description"
                maxLength={hackathonShortDescriptionMaxLength}
                defaultValue={event?.short_description ?? ""}
                aria-describedby="hackathon-short-description-help"
              />

              <p
                id="hackathon-short-description-help"
                className="text-sm text-neutral-600"
              >
                Optional. Shown on event cards and used in page metadata.
              </p>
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

              <p className="text-sm text-neutral-600 sm:col-span-2">
                Submission and voting dates are optional and shown to attendees.
              </p>

              {dateFields.map(([key, label, required]) => {
                const date = event?.[key];
                return (
                  <div key={key} className="space-y-2">
                    <Label htmlFor={key}>{label}</Label>

                    <Input
                      id={key}
                      name={key}
                      type="datetime-local"
                      required={required}
                      defaultValue={
                        date ? formatHackathonInput(date) : undefined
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

            <div className="flex justify-end gap-2">
              <Button asChild variant="outline">
                <Link
                  href={event ? hackathonHref(event.id) : "/admin/hackathons"}
                >
                  Cancel
                </Link>
              </Button>

              <Button type="submit" disabled={pending}>
                {pending ? "Saving…" : "Save Hackathon"}
              </Button>
            </div>
          </form>

          {initial && <PhaseControls initial={initial} />}
        </div>
      </div>
    </div>
  );
};
