import { PlusIcon } from "lucide-react";
import Link from "next/link";

import { ManageableNewsPosts } from "~/components/news/ManageableNewsPosts";
import { Button } from "~/components/ui/button";
import { requireNewsAuthor } from "~/server/auth/news";

export default async function NewsEditorPage() {
  const { role } = await requireNewsAuthor();
  const isAdmin = role === "admin";

  return (
    <div className="flex flex-col justify-center align-middle">
      <section className="bg-accent">
        <div className="responsiveContainer flex h-full flex-col items-center justify-between py-6 duo:py-8 sm:py-10">
          <h1 className="break-words text-center font-din text-3xl font-bold">
            News Editor Dashboard
          </h1>

          <p className="max-w-3xl text-center text-lg sm:text-xl">
            Manage drafts and published posts for the PVD Code &amp; Coffee
            community.
          </p>
        </div>
      </section>

      <section className="bg-gray-100">
        <div className="responsiveContainer flex flex-col gap-10 py-10">
          <div className="flex justify-end">
            <Button asChild variant="cncDefault">
              <Link href="/news/editor/new">
                <PlusIcon className="size-4" />
                New Post
              </Link>
            </Button>
          </div>

          <div className="space-y-5">
            <h2 className="font-din text-3xl font-semibold">My Posts</h2>
            <ManageableNewsPosts scope="mine" />
          </div>

          {isAdmin && (
            <div className="space-y-5">
              <h2 className="font-din text-3xl font-semibold">Other Posts</h2>
              <ManageableNewsPosts scope="others" />
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
