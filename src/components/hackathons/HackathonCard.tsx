import { CalendarDays, MapPin } from "lucide-react";
import Link from "next/link";

import { Button } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { formatHackathonDate } from "~/utils/hackathonSchedule";
import { hackathonHref } from "~/utils/hackathonSubmission";
import { plainTextFromMarkdown } from "~/utils/projectUtils";

type HackathonCardProps = {
  eventId: string;
  title: string;
  eventAt: Date;
  location: string;
  shortDescription: string | null;
  description: string;
  showEditAction?: boolean;
};

export const HackathonCard = ({
  eventId,
  title,
  eventAt,
  location,
  shortDescription,
  description,
  showEditAction = false,
}: HackathonCardProps) => (
  <Card className="transition-shadow focus-within:shadow-md hover:shadow-md">
    <CardHeader>
      <div className="flex items-start justify-between gap-3">
        <CardTitle
          role="heading"
          aria-level={2}
          className="min-w-0 break-words font-din text-2xl"
        >
          <Link href={hackathonHref(eventId)} className="hover:text-accentRed">
            {title}
          </Link>
        </CardTitle>

        {showEditAction && (
          <Button asChild size="sm" variant="outline" className="shrink-0">
            <Link
              href={`/admin/hackathons/${eventId}/edit`}
              aria-label={`Edit ${title}`}
            >
              Edit
            </Link>
          </Button>
        )}
      </div>

      <CardDescription className="flex items-start gap-2">
        <CalendarDays aria-hidden="true" className="mt-0.5 size-4 shrink-0" />

        <time dateTime={eventAt.toISOString()}>
          {formatHackathonDate(eventAt)} ET
        </time>
      </CardDescription>
    </CardHeader>

    <CardContent>
      <p className="break-words text-sm text-neutral-700 dark:text-neutral-300">
        {shortDescription ?? plainTextFromMarkdown(description)}
      </p>
    </CardContent>

    <CardFooter className="items-start gap-2 text-sm text-neutral-500 dark:text-neutral-400">
      <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0" />

      <p className="min-w-0 whitespace-pre-line break-words">{location}</p>
    </CardFooter>
  </Card>
);
