import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";

export default async function SocialMedia() {
  const { sessionClaims } = await auth();
  const isAdmin = sessionClaims?.metadata?.role === "admin";

  if (!isAdmin) {
    redirect("/");
  }

  return (
    <div className="flex flex-col justify-center align-middle">
      <section className="bg-accent">
        <div className="responsiveContainer space-y-4 py-10 text-left">
          <h1 className="break-words font-din text-3xl font-bold">
            Social Media
          </h1>

          <p className="max-w-3xl text-xl">TODO</p>
        </div>
      </section>

      <section className="bg-gray-100">
        <div className="responsiveContainer flex flex-col gap-8 py-12">
          <h2 className="font-din text-3xl font-semibold">TODO</h2>
        </div>
      </section>
    </div>
  );
}
