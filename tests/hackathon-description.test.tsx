import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { generateMetadata } from "~/app/hackathons/[eventId]/page";
import { HackathonCard } from "~/components/hackathons/HackathonCard";

const { getEvent } = vi.hoisted(() => ({ getEvent: vi.fn() }));
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  cache: <T,>(fn: T) => fn,
}));
vi.mock("@clerk/nextjs/server", () => ({ auth: vi.fn() }));
vi.mock("next/link", () => ({ default: "a" }));
vi.mock("~/components/hackathons/HackathonEvent", () => ({
  HackathonEvent: () => null,
}));
vi.mock("~/trpc/server", () => ({
  api: { hackathons: { get: getEvent } },
}));

const event = {
  id: "6a761aac-17e0-47a2-ade2-e66673e6a698",
  title: "Coffee Hacks",
  location: "Providence",
  event_at: new Date("2026-03-01T10:00:00Z"),
  description: "# Build together",
};

it.each([
  {
    shortDescription: "A quick build session.",
    expected: "A quick build session.",
  },
  { shortDescription: null, expected: "Build together" },
])(
  "uses the event summary in cards and metadata: $expected",
  async ({ shortDescription, expected }) => {
    getEvent.mockResolvedValue({
      event: { ...event, short_description: shortDescription },
    });

    const markup = renderToStaticMarkup(
      <HackathonCard
        eventId={event.id}
        title={event.title}
        eventAt={event.event_at}
        location={event.location}
        description={event.description}
        shortDescription={shortDescription}
      />,
    );
    expect(markup).toContain(`>${expected}</p>`);
    expect(
      await generateMetadata({
        params: Promise.resolve({ eventId: event.id }),
      }),
    ).toMatchObject({ title: event.title, description: expected });
  },
);
