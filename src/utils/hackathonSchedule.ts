import { z } from "zod";

export const hackathonTimeZone = "America/New_York";
export const hackathonPhases = ["submissions", "voting"] as const;
export type HackathonPhase = (typeof hackathonPhases)[number];

export const hackathonScheduleSchema = z.object({
  event_at: z.date(),
  submissions_start_at: z.date(),
  submissions_end_at: z.date(),
  voting_start_at: z.date(),
  voting_end_at: z.date(),
});

export const hackathonEventSchema = hackathonScheduleSchema
  .extend({
    title: z.string().trim().min(1).max(160),
    description: z.string().trim().min(1).max(16_000),
    location: z.string().trim().min(1).max(2_000),
  })
  .superRefine((value, ctx) => {
    const addIssue = (path: keyof typeof value, message: string) =>
      ctx.addIssue({ code: "custom", path: [path], message });
    if (value.submissions_start_at >= value.submissions_end_at) {
      addIssue("submissions_end_at", "Submissions must end after they start.");
    }
    if (value.voting_start_at >= value.voting_end_at) {
      addIssue("voting_end_at", "Voting must end after it starts.");
    }
    if (value.voting_start_at < value.submissions_end_at) {
      addIssue(
        "voting_start_at",
        "Voting must start at or after submissions end.",
      );
    }
  });

type Schedule = z.infer<typeof hackathonScheduleSchema> &
  Record<`${HackathonPhase}_enabled`, boolean> &
  Record<`${HackathonPhase}_closed_at`, Date | null>;

export const getHackathonPhase = (
  event: Schedule,
  phase: HackathonPhase,
  now: Date,
) => {
  const start = event[`${phase}_start_at`];
  const end = event[`${phase}_end_at`];
  const enabled = event[`${phase}_enabled`];
  const closedAt = event[`${phase}_closed_at`];
  const closed = closedAt !== null || now >= end;
  const started =
    enabled && now >= start && (closedAt === null || closedAt >= start);
  return { start, end, enabled, started, closed, open: started && !closed };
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
