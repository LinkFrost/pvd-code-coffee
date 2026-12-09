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
      description: "",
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
const initialAt = (hour: number): RouterOutputs["hackathons"]["get"] => {
  const event = {
    id: "event",
    title: "Coffee Hacks",
    event_at: date(9),
    description: "# Build together",
    location: "Providence",
    submissions_start_at: date(9),
    submissions_end_at: date(12),
    submissions_enabled: true,
    submissions_closed_at: null,
    voting_start_at: date(12),
    voting_end_at: date(15),
    voting_enabled: true,
    voting_closed_at: null,
  };
  return {
    event,
    submissions: getHackathonPhase(event, "submissions", date(hour)),
    voting: getHackathonPhase(event, "voting", date(hour)),
  };
};

describe("hackathon event tabs and ballot", () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;
  const render = (hour: number, isAdmin = false) =>
    act(() =>
      root.render(
        <HackathonEvent initial={initialAt(hour)} isAdmin={isAdmin} />,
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
    render(10);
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
    render(10);
    expect(tab("Submissions")?.getAttribute("aria-selected")).toBe("true");
  });

  it("shows a sign-in prompt and makes a signed-in teammate's own entry ineligible", () => {
    history.replaceState(null, "", "?tab=voting");
    render(13);
    expect(tab("Voting")?.getAttribute("aria-selected")).toBe("true");
    expect(container.textContent).toContain("Sign in to vote");
    state.signedIn = true;
    render(13);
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
    render(16);
    expect(container.textContent).toContain("1 vote");
    expect(container.textContent).toContain("0 votes");
    expect(container.textContent).not.toContain("Cast final vote");
    expect(container.querySelector('input[type="number"]')).toBeNull();
    state.entries[0]!.placement = 1;
    render(16, true);
    expect(container.querySelector('input[type="number"]')).not.toBeNull();
    expect(tab("Winners")).toBeDefined();
    history.replaceState(null, "", "?tab=winners");
    render(16);
    expect(container.textContent).toContain("1st place");
  });
});
