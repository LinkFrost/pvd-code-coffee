import { z } from "zod";

export const hackathonTimeZone = "America/New_York";
export const hackathonShortDescriptionMaxLength = 160;
export const hackathonPhases = ["submissions", "voting"] as const;
export type HackathonPhase = (typeof hackathonPhases)[number];

export const hackathonScheduleSchema = z.object({
  event_at: z.date(),
  submissions_scheduled_start_at: z.date().nullish(),
  submissions_scheduled_end_at: z.date().nullish(),
  voting_scheduled_start_at: z.date().nullish(),
  voting_scheduled_end_at: z.date().nullish(),
});

export const hackathonEventSchema = hackathonScheduleSchema
  .extend({
    title: z.string().trim().min(1).max(160),
    short_description: z
      .string()
      .trim()
      .max(
        hackathonShortDescriptionMaxLength,
        "Use at most 160 characters for the short description.",
      )
      .transform((value) => value || null)
      .nullish(),
    description: z.string().trim().min(1).max(16_000),
    location: z.string().trim().min(1).max(2_000),
  })
  .superRefine((value, ctx) => {
    const addIssue = (path: keyof typeof value, message: string) =>
      ctx.addIssue({ code: "custom", path: [path], message });

    for (const phase of hackathonPhases) {
      const start = value[`${phase}_scheduled_start_at`];
      const endField = `${phase}_scheduled_end_at` as const;
      const end = value[endField];

      if (start && end && start >= end) {
        addIssue(
          endField,
          `The scheduled ${phase} end must be after its start.`,
        );
      }
    }

    if (
      value.voting_scheduled_start_at &&
      value.submissions_scheduled_end_at &&
      value.voting_scheduled_start_at < value.submissions_scheduled_end_at
    ) {
      addIssue(
        "voting_scheduled_start_at",
        "Schedule voting to start at or after submissions end.",
      );
    }
  });

type PhaseTimestamps = Record<
  `${HackathonPhase}_actual_${"start" | "end"}_at`,
  Date | null
>;
export const hackathonPhaseActions = ["start", "end"] as const;

export const getHackathonPhase = (
  event: PhaseTimestamps,
  phase: HackathonPhase,
) => {
  const started = event[`${phase}_actual_start_at`] !== null;
  const closed = event[`${phase}_actual_end_at`] !== null;

  return { started, closed, open: started && !closed };
};

export const phaseTransitionError = (
  event: PhaseTimestamps,
  phase: HackathonPhase,
  action: (typeof hackathonPhaseActions)[number],
) => {
  const status = getHackathonPhase(event, phase);

  if (status.closed) return `The ${phase} phase is already closed.`;

  if (phase === "voting" && !getHackathonPhase(event, "submissions").closed) {
    return "Close submissions before starting voting.";
  }

  if (action === "start" && status.started)
    return `The ${phase} phase is already open.`;

  if (action === "end" && !status.started)
    return `The ${phase} phase has not started yet.`;

  return null;
};

const easternInput = new Intl.DateTimeFormat("sv-SE", {
  timeZone: hackathonTimeZone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export const formatHackathonInput = (date: Date) =>
  easternInput.format(date).replace(" ", "T");

// Eastern Time uses UTC-04 or UTC-05. Round-trip to reject nonexistent and
// ambiguous wall times instead of silently shifting deadlines on DST weekends.
export const parseHackathonInput = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;

  const utc = Date.parse(`${value}:00Z`);

  if (!Number.isFinite(utc)) return null;

  const matches = [4, 5]
    .map((offset) => new Date(utc + offset * 3_600_000))
    .filter((date) => formatHackathonInput(date) === value);

  return matches.length === 1 ? matches[0]! : null;
};

export const formatHackathonDate = (date: Date) =>
  new Intl.DateTimeFormat("en-US", {
    timeZone: hackathonTimeZone,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
