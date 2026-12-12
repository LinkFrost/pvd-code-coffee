import { describe, expect, it } from "vitest";
import {
  formatHackathonInput,
  getHackathonPhase,
  hackathonEventSchema,
  parseHackathonInput,
  phaseTransitionError,
} from "~/utils/hackathonSchedule";
import {
  hackathonSubmissionSchema,
  renamedSubmissionTags,
  submissionTags,
} from "~/utils/hackathonSubmission";

const start = new Date("2026-10-10T12:00:00Z");
const end = new Date("2026-10-10T14:00:00Z");
const votingEnd = new Date("2026-10-11T00:00:00Z");
const event = {
  submissions_scheduled_start_at: start,
  submissions_scheduled_end_at: end,
  submissions_actual_start_at: null,
  submissions_actual_end_at: null,
  voting_scheduled_start_at: end,
  voting_scheduled_end_at: votingEnd,
  voting_actual_start_at: null,
  voting_actual_end_at: null,
  event_at: start,
  description: "# Build together",
  location: "Providence",
  title: "Coffee Hacks",
};

describe("hackathon schedules", () => {
  it("accepts an optional short description and trims or clears it", () => {
    expect(hackathonEventSchema.parse(event).short_description).toBeUndefined();
    expect(
      hackathonEventSchema.parse({ ...event, short_description: "  Build!  " })
        .short_description,
    ).toBe("Build!");
    expect(
      hackathonEventSchema.parse({ ...event, short_description: " " })
        .short_description,
    ).toBeNull();
    expect(
      hackathonEventSchema.safeParse({
        ...event,
        short_description: "a".repeat(161),
      }).success,
    ).toBe(false);
  });

  it("uses only actual action timestamps, regardless of the published schedule", () => {
    expect(getHackathonPhase(event, "submissions")).toEqual({
      started: false,
      closed: false,
      open: false,
    });
    const open = { ...event, submissions_actual_start_at: new Date(+end + 1) };
    expect(getHackathonPhase(open, "submissions")).toEqual({
      started: true,
      closed: false,
      open: true,
    });
    expect(
      getHackathonPhase(
        { ...open, submissions_actual_end_at: votingEnd },
        "submissions",
      ),
    ).toEqual({ started: true, closed: true, open: false });
  });

  it("requires the four admin actions in order and disallows repeats", () => {
    expect(phaseTransitionError(event, "submissions", "end")).toMatch(
      /not started/,
    );
    expect(phaseTransitionError(event, "voting", "start")).toMatch(
      /Close submissions/,
    );
    expect(phaseTransitionError(event, "submissions", "start")).toBeNull();
    const open = { ...event, submissions_actual_start_at: start };
    expect(phaseTransitionError(open, "submissions", "start")).toMatch(
      /already open/,
    );
    expect(phaseTransitionError(open, "voting", "start")).toMatch(
      /Close submissions/,
    );
    expect(phaseTransitionError(open, "submissions", "end")).toBeNull();
    const closed = { ...open, submissions_actual_end_at: end };
    expect(phaseTransitionError(closed, "submissions", "start")).toMatch(
      /already closed/,
    );
    expect(phaseTransitionError(closed, "voting", "end")).toMatch(
      /not started/,
    );
    expect(phaseTransitionError(closed, "voting", "start")).toBeNull();
    const voting = { ...closed, voting_actual_start_at: end };
    expect(phaseTransitionError(voting, "voting", "end")).toBeNull();
    expect(
      phaseTransitionError(
        { ...voting, voting_actual_end_at: votingEnd },
        "voting",
        "start",
      ),
    ).toMatch(/already closed/);
  });

  it("allows missing schedule dates and validates the ordering of supplied dates", () => {
    expect(hackathonEventSchema.safeParse(event).success).toBe(true);
    expect(
      hackathonEventSchema.safeParse({
        event_at: start,
        title: event.title,
        description: event.description,
        location: event.location,
        voting_scheduled_end_at: null,
      }).success,
    ).toBe(true);
    expect(
      hackathonEventSchema.safeParse({
        ...event,
        voting_scheduled_start_at: start,
      }).success,
    ).toBe(false);
    expect(
      hackathonEventSchema.safeParse({ ...event, voting_scheduled_end_at: end })
        .success,
    ).toBe(false);
  });

  it("round-trips Eastern wall time and rejects DST gaps and ambiguity", () => {
    expect(parseHackathonInput("2026-07-01T16:30")?.toISOString()).toBe(
      "2026-07-01T20:30:00.000Z",
    );
    const winter = parseHackathonInput("2026-12-01T16:30");
    expect(winter?.toISOString()).toBe("2026-12-01T21:30:00.000Z");
    expect(formatHackathonInput(winter!)).toBe("2026-12-01T16:30");
    expect(parseHackathonInput("2026-03-08T02:30")).toBeNull();
    expect(parseHackathonInput("2026-11-01T01:30")).toBeNull();
    expect(parseHackathonInput("2026-02-31T12:00")).toBeNull();
  });
});

describe("hackathon submissions", () => {
  it("pins and deduplicates the event tag, even after an event is renamed", () => {
    expect(
      submissionTags("Coffee Hacks", [
        "TypeScript",
        "Coffee Hacks",
        "Coffee Hacks",
      ]),
    ).toEqual(["Coffee Hacks", "TypeScript"]);
    expect(
      renamedSubmissionTags("Coffee Hacks", "Spring Hacks", [
        "Coffee Hacks",
        "TypeScript",
        "Spring Hacks",
      ]),
    ).toEqual(["Spring Hacks", "TypeScript"]);
  });

  it("requires a web repository URL and accepts an empty list of optional tech tags", () => {
    const data = {
      name: "Pour-over Timer",
      repo_url: "https://github.com/team/timer",
      include_readme: false,
      description: "",
      project_url: null,
      tags: [],
    };
    expect(hackathonSubmissionSchema.parse(data)).toEqual(data);
    expect(
      hackathonSubmissionSchema.parse({ ...data, status: "Live" }),
    ).toEqual(data);
    expect(
      hackathonSubmissionSchema.safeParse({ ...data, repo_url: "" }).success,
    ).toBe(false);
    expect(
      hackathonSubmissionSchema.safeParse({
        ...data,
        repo_url: "javascript:alert(1)",
      }).success,
    ).toBe(false);
  });
});
