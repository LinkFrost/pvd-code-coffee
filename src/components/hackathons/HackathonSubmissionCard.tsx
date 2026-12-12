import Link from "next/link";

import { Badge } from "~/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import type { RouterOutputs } from "~/trpc/react";
import { hackathonEntryHref } from "~/utils/hackathonSubmission";
import {
  plainTextFromMarkdown,
  projectTagBadgeClassName,
} from "~/utils/projectUtils";
import { cn } from "~/utils/tailwindUtils";

type HackathonSubmissionCardProps = {
  eventId: string;
  entry: RouterOutputs["hackathons"]["submissions"][number];
};

const placementLabel = (placement: number) => {
  const suffix =
    placement % 100 >= 11 && placement % 100 <= 13
      ? "th"
      : ([, "st", "nd", "rd"][placement % 10] ?? "th");

  return `${placement}${suffix} place`;
};

const podiumBadgeClasses: Partial<Record<number, string>> = {
  1: "border-amber-500 bg-amber-300 text-amber-950 dark:border-amber-500 dark:text-amber-950",
  2: "border-slate-400 bg-slate-200 text-slate-900 dark:border-slate-400 dark:text-slate-900",
  3: "border-orange-700 bg-orange-800 text-orange-50 dark:border-orange-600 dark:text-orange-50",
};

const PlacementBadge = ({ placement }: { placement: number }) => {
  const podiumClass = podiumBadgeClasses[placement];

  return (
    <Badge
      variant={podiumClass ? "outline" : "default"}
      className={cn("self-start", podiumClass)}
    >
      {placementLabel(placement)}
    </Badge>
  );
};

export const HackathonSubmissionCard = ({
  eventId,
  entry,
}: HackathonSubmissionCardProps) => (
  <Card className="transition-shadow focus-within:shadow-md hover:shadow-md">
    <CardHeader>
      {entry.placement !== null && (
        <PlacementBadge placement={entry.placement} />
      )}

      <CardTitle
        role="heading"
        aria-level={3}
        className="break-words font-din text-2xl"
      >
        <Link
          href={hackathonEntryHref(eventId, entry.teamId)}
          className="hover:text-accentRed"
        >
          {entry.name ?? "Untitled submission"}
        </Link>
      </CardTitle>

      <CardDescription>By {entry.teamName}</CardDescription>
    </CardHeader>

    {entry.description && (
      <CardContent>
        <p className="break-words text-sm text-neutral-700 dark:text-neutral-300">
          {plainTextFromMarkdown(entry.description)}
        </p>
      </CardContent>
    )}

    {entry.tags.length > 0 && (
      <CardFooter className="flex-wrap gap-1">
        {entry.tags.slice(0, 3).map((tag, index) => (
          <Badge
            variant="secondary"
            key={`${index}:${tag}`}
            className={cn("font-normal", projectTagBadgeClassName(tag))}
          >
            {tag}
          </Badge>
        ))}
      </CardFooter>
    )}
  </Card>
);
