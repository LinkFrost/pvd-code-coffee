import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";

import { ProjectEditor } from "~/components/projects/ProjectEditor";
import { api } from "~/trpc/server";

export default async function NewProjectPage() {
  const { userId } = await auth();

  if (!userId) {
    redirect("/projects");
  }

  const member = await api.users.getUserByClerkId({ clerkId: userId });

  if (!member?.username?.trim()) {
    redirect("/projects");
  }

  return <ProjectEditor />;
}
