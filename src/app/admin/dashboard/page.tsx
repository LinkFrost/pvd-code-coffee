import { auth } from "@clerk/nextjs/server";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Button } from "~/components/ui/button";

export default async function Dashboard() {
  const { sessionClaims } = await auth();
  const isAdmin = sessionClaims?.metadata?.role === "admin";

  if (!isAdmin) {
    redirect("/");
  }

  return (
    <div className="flex flex-col justify-center align-middle">
      <section className="h-44 bg-accent">
        <div className="responsiveContainer flex h-full flex-col items-center justify-between py-10">
          <h1 className="break-words text-center font-din text-3xl font-bold">
            Admin Dashboard
          </h1>

          <p className="max-w-3xl text-center text-xl sm:text-xl">
            Manage site events and features.
          </p>
        </div>
      </section>

      <section className="bg-gray-100">
        <div className="responsiveContainer flex flex-col gap-8 py-12">
          <div className="space-y-3">
            <h2 className="font-din text-3xl font-semibold">Hackathons</h2>

            <p>
              Create events, manage submission and voting windows, and award
              placements.
            </p>

            <Button asChild>
              <Link href="/admin/hackathons">Manage Hackathons</Link>
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}
