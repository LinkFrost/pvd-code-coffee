import { auth } from "@clerk/nextjs/server";
import { notFound, redirect } from "next/navigation";

import { ProjectEditor } from "~/components/projects/ProjectEditor";
import { api, apiResult } from "~/trpc/server";

export default async function EditProjectPage(props: {
  params: Promise<{ projectId: string }>;
}) {
  const { userId } = await auth();

  if (!userId) {
    redirect("/projects");
  }

  const { projectId } = await props.params;
  const id = Number(projectId);

  if (!/^[1-9]\d*$/.test(projectId) || !Number.isSafeInteger(id)) {
    notFound();
  }

  const result = await apiResult(
    api.projects.getProjectForEditing({ projectId: id }),
  );

  if (!result.success) {
    notFound();
  }

  return <ProjectEditor key={id} project={result.data} />;
}
