// @vitest-environment happy-dom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HackathonEvent } from "~/components/hackathons/HackathonEvent";
import type { RouterOutputs } from "~/trpc/react";
import { getHackathonPhase } from "~/utils/hackathonSchedule";

const state = vi.hoisted(() => ({
  entries: [
    {
      teamId: "team",
      teamName: "Team Coffee",
      name: "Pour-over Timer",
      description: "**Times your brew.**",
      tags: ["Coffee Hacks"],
      placement: null as number | null,
      votes: 1,
    },
    {
      teamId: "other",
      teamName: "Team Tea",
      name: "Steeping Timer",
      description: "",
      tags: ["Coffee Hacks"],
      placement: null as number | null,
      votes: 0,
    },
  ],
  ballot: { ownTeam: "team" as string | null, votedFor: null },
  signedIn: false,
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(location.search),
}));
vi.mock("next/link", () => ({ default: "a" }));
vi.mock("@clerk/nextjs", () => ({
  useAuth: () => ({ isLoaded: true, isSignedIn: state.signedIn }),
  SignInButton: ({ children }: { children: unknown }) => children,
}));
vi.mock("~/components/hackathons/TeamPanel", () => ({ TeamPanel: () => null }));
vi.mock("~/trpc/react", () => ({
  api: {
    useUtils: () => ({}),
    hackathons: {
      get: {
        useQuery: (
          _input: unknown,
          { initialData }: { initialData: unknown },
        ) => ({ data: initialData }),
      },
      submissions: { useQuery: () => ({ data: state.entries }) },
      myBallot: { useQuery: () => ({ data: state.ballot }) },
      castVote: { useMutation: () => ({ isPending: false }) },
      results: { useQuery: () => ({ data: state.entries }) },
      setPlacement: { useMutation: () => ({ isPending: false }) },
    },
  },
}));

const date = (hour: number) => new Date(Date.UTC(2026, 9, 10, hour));
type Stage = "pending" | "submissions" | "voting" | "results";
const initialFor = (stage: Stage): RouterOutputs["hackathons"]["get"] => {
  const event = {
    id: "event",
    title: "Coffee Hacks",
    short_description: null,
    event_at: date(9),
    description: "# Build together",
    location: "Providence",
    submissions_scheduled_start_at: date(9),
    submissions_scheduled_end_at: date(12),
    submissions_actual_start_at: stage === "pending" ? null : date(8),
    submissions_actual_end_at:
      stage === "voting" || stage === "results" ? date(10) : null,
    voting_scheduled_start_at: date(12),
    voting_scheduled_end_at: null,
    voting_actual_start_at:
      stage === "voting" || stage === "results" ? date(11) : null,
    voting_actual_end_at: stage === "results" ? date(16) : null,
  };
  return {
    event,
    submissions: getHackathonPhase(event, "submissions"),
    voting: getHackathonPhase(event, "voting"),
  };
};

describe("hackathon event tabs and ballot", () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;
  const render = (stage: Stage, isAdmin = false) =>
    act(() =>
      root.render(
        <HackathonEvent initial={initialFor(stage)} isAdmin={isAdmin} />,
      ),
    );
  const tab = (label: string) =>
    Array.from(
      container.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
    ).find((button) => button.textContent === label);

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    state.signedIn = false;
    state.ballot.ownTeam = "team";
    state.entries[0]!.placement = null;
    history.replaceState(null, "", "/hackathons/event");
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  it("defaults to Details and navigates to Submissions with the keyboard", async () => {
    render("submissions");
    expect(tab("Details")?.getAttribute("aria-selected")).toBe("true");
    expect(tab("Voting")).toBeUndefined();
    expect(tab("Winners")).toBeUndefined();
    await act(async () => {
      tab("Details")?.focus();
      tab("Details")?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
      );
      await vi.waitFor(() =>
        expect(document.activeElement).toBe(tab("Submissions")),
      );
    });
    expect(location.search).toBe("?tab=submissions");
    render("submissions");
    expect(tab("Submissions")?.getAttribute("aria-selected")).toBe("true");
  });

  it("shows scheduled dates in Details and keeps the Voting tab hidden until voting starts", () => {
    history.replaceState(null, "", "?tab=voting");
    render("pending");
    expect(tab("Details")?.getAttribute("aria-selected")).toBe("true");
    expect(tab("Voting")).toBeUndefined();
    const times = Array.from(
      container.querySelectorAll("time"),
      (time) => time.dateTime,
    );
    expect(times).toContain(date(12).toISOString());
    expect(container.textContent).toContain("Not open");
    render("voting");
    expect(tab("Voting")?.getAttribute("aria-selected")).toBe("true");
  });

  it("shows submission cards on both the Submissions and Winners tabs", () => {
    state.entries[0]!.placement = 1;
    const submissionHref = "/hackathons/event/submissions/team";

    for (const section of ["submissions", "winners"]) {
      history.replaceState(null, "", `?tab=${section}`);
      render("results");
      const link = container.querySelector(`li a[href="${submissionHref}"]`);
      expect(link?.textContent).toBe("Pour-over Timer");
      const card = link?.closest("li");
      expect(card?.textContent).toContain("By Team Coffee");
      expect(card?.textContent).toContain("Times your brew.");
      expect(card?.textContent).toContain("Coffee Hacks");
      expect(card?.textContent).toContain("1st place");
    }

    expect(container.querySelectorAll("li")).toHaveLength(1);
  });

  it.each([
    [1, "1st place", "bg-amber-300"],
    [2, "2nd place", "bg-slate-200"],
    [3, "3rd place", "bg-orange-800"],
  ] as const)(
    "styles the placement badge for rank %i",
    (rank, label, color) => {
      state.entries[0]!.placement = rank;
      history.replaceState(null, "", "?tab=winners");
      render("results");
      const badge = Array.from(container.querySelectorAll("li div")).find(
        (element) => element.textContent === label,
      );
      expect(badge?.classList.contains(color)).toBe(true);
    },
  );

  it("shows a sign-in prompt and makes a signed-in teammate's own entry ineligible", () => {
    history.replaceState(null, "", "?tab=voting");
    render("voting");
    expect(tab("Voting")?.getAttribute("aria-selected")).toBe("true");
    expect(container.textContent).toContain("Sign in to vote");
    state.signedIn = true;
    render("voting");
    expect(
      container.querySelector<HTMLButtonElement>("#vote-team")?.disabled,
    ).toBe(true);
    expect(
      container.querySelector<HTMLButtonElement>("#vote-other")?.disabled,
    ).toBe(false);
    expect(container.textContent).not.toContain("1 vote");
  });

  it("keeps Voting read-only after close, with admin placement controls and a Winners tab once awarded", () => {
    history.replaceState(null, "", "?tab=voting");
    render("results");
    expect(container.textContent).toContain("1 vote");
    expect(container.textContent).toContain("0 votes");
    expect(container.textContent).not.toContain("Cast final vote");
    expect(container.querySelector('input[type="number"]')).toBeNull();
    state.entries[0]!.placement = 1;
    render("results", true);
    expect(container.querySelector('input[type="number"]')).not.toBeNull();
    expect(tab("Winners")).toBeDefined();
    history.replaceState(null, "", "?tab=winners");
    render("results");
    expect(container.textContent).toContain("1st place");
  });
});
