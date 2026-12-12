import { Skeleton } from "~/components/ui/skeleton";

export function ProfileHeader_Loading() {
  return (
    <section className="bg-accent">
      <div className="responsiveContainer flex h-full flex-col items-start gap-8 py-12">
        <div className="flex w-full flex-col items-start gap-4 sm:gap-8 md:flex-row md:items-center md:justify-between">
          <div className="flex min-w-0 max-w-full items-center gap-4 sm:gap-8">
            <Skeleton className="size-[100px] shrink-0 rounded-full" />

            <div className="flex w-56 min-w-0 flex-col gap-3">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-7 w-40 max-w-full" />
            </div>
          </div>

          <Skeleton className="h-10 w-32" />
        </div>
        <Skeleton className="h-20 w-full rounded-md" />
      </div>
    </section>
  );
}
