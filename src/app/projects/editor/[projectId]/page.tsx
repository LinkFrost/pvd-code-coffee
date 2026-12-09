import { auth } from "@clerk/nextjs/server";
import { notFound, redirect } from "next/navigation";

import { ProjectEditor } from "~/components/projects/ProjectEditor";
import { api, apiResult } from "~/trpc/server";
import { projectIdInput } from "~/utils/projectId";

export default async function EditProjectPage(props: {
  params: Promise<{ projectId: string }>;
}) {
  const { userId } = await auth();

  if (!userId) {
    redirect("/projects");
  }

  const { projectId } = await props.params;

  if (!projectIdInput.safeParse(projectId).success) {
    notFound();
  }

  const result = await apiResult(
    api.projects.getProjectForEditing({ projectId }),
  );

  if (!result.success) {
    notFound();
  }

  return <ProjectEditor key={projectId} project={result.data} />;
}
