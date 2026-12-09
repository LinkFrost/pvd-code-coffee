import Link from "next/link";

import { NewsEditor } from "~/components/news/NewsEditor";
import { Button } from "~/components/ui/button";
import { requireNewsAuthor } from "~/server/auth/news";

export default async function NewNewsPostPage() {
  await requireNewsAuthor();

  return (
    <div className="flex flex-col justify-center align-middle">
      <section className="bg-accent">
        <div className="responsiveContainer flex h-full flex-col items-center gap-6 py-6 duo:py-8 sm:py-10">
          <h1 className="break-words text-center font-din text-3xl font-bold">
            Create a New Post
          </h1>

          <Button asChild variant="outline">
            <Link href="/news/editor">Back to Editor Dashboard</Link>
          </Button>
        </div>
      </section>

      <section className="bg-gray-100">
        <div className="responsiveContainer py-10">
          <NewsEditor />
        </div>
      </section>
    </div>
  );
}
