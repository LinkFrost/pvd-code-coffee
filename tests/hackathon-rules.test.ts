import { describe, expect, it } from "vitest";
import {
  formatHackathonInput,
  getHackathonPhase,
  hackathonEventSchema,
  parseHackathonInput,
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
  submissions_start_at: start,
  submissions_end_at: end,
  submissions_enabled: true,
  submissions_closed_at: null,
  voting_start_at: end,
  voting_end_at: votingEnd,
  voting_enabled: false,
  voting_closed_at: null,
  event_at: start,
  description: "# Build together",
  location: "Providence",
  title: "Coffee Hacks",
};

describe("hackathon schedules", () => {
  it("uses an inclusive opening and exclusive closing, and requires admin enablement", () => {
    expect(
      getHackathonPhase(event, "submissions", new Date(+start - 1)).open,
    ).toBe(false);
    expect(getHackathonPhase(event, "submissions", start).open).toBe(true);
    expect(
      getHackathonPhase(event, "submissions", new Date(+end - 1)).open,
    ).toBe(true);
    expect(getHackathonPhase(event, "submissions", end)).toMatchObject({
      open: false,
      closed: true,
    });
    expect(getHackathonPhase(event, "voting", end)).toMatchObject({
      open: false,
      started: false,
    });
    expect(
      getHackathonPhase(
        { ...event, voting_enabled: true },
        "voting",
        votingEnd,
      ),
    ).toMatchObject({ open: false, started: true, closed: true });
  });

  it("distinguishes a cancelled round from a completed round", () => {
    const voting = { ...event, voting_enabled: true };
    expect(
      getHackathonPhase(
        { ...voting, voting_closed_at: start },
        "voting",
        votingEnd,
      ),
    ).toMatchObject({ open: false, started: false, closed: true });
    expect(
      getHackathonPhase(
        { ...voting, voting_closed_at: end },
        "voting",
        votingEnd,
      ),
    ).toMatchObject({ open: false, started: true, closed: true });
  });

  it("rejects overlapping or empty windows", () => {
    expect(hackathonEventSchema.safeParse(event).success).toBe(true);
    expect(
      hackathonEventSchema.safeParse({ ...event, voting_start_at: start })
        .success,
    ).toBe(false);
    expect(
      hackathonEventSchema.safeParse({ ...event, voting_end_at: end }).success,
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

describe("Project-backed submissions", () => {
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
      status: "Live",
    };
    expect(hackathonSubmissionSchema.safeParse(data).success).toBe(true);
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
