import Link from "next/link";

import { NewsEditor } from "~/components/news/NewsEditor";
import { requireNewsAuthor } from "~/server/auth/news";

export default async function NewNewsPostPage() {
  await requireNewsAuthor();

  return (
    <div className="flex flex-col justify-center align-middle">
      <section className="bg-accent">
        <div className="responsiveContainer space-y-4 py-10 text-left">
          <Link href="/news/editor" className="text-sm font-medium underline">
            Back to Editor Dashboard
          </Link>

          <h1 className="break-words font-din text-3xl font-bold">
            Create a New Post
          </h1>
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
