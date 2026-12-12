"use client";

import { useForm } from "@tanstack/react-form";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import {
  MarkdownEditorField,
  readMarkdown,
  type MarkdownEditorFieldHandle,
} from "~/components/mdx/MarkdownEditorField";
import { ProjectTagsCombobox } from "~/components/projects/ProjectTagsCombobox";
import { Badge } from "~/components/ui/badge";
import {
  RepositorySourceRadioGroup,
  type RepoSource,
} from "~/components/projects/RepositorySourceRadioGroup";
import { Button } from "~/components/ui/button";
import { FieldError } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Spinner } from "~/components/ui/spinner";
import { api, type RouterOutputs } from "~/trpc/react";
import { isGithubRepoUrl } from "~/utils/githubRepoUrl";
import { hackathonEntryHref, hackathonHref } from "~/utils/hackathonSubmission";
import {
  projectStatusSchema,
  projectStatusOptions,
  projectTagOptions,
} from "~/utils/projectUtils";

const projectHref = (name: string) => `/projects/${encodeURIComponent(name)}`;

type ProjectEditorProps =
  | {
      project?: RouterOutputs["projects"]["getProjectForEditing"];
      hackathon?: never;
    }
  | {
      project?: never;
      hackathon: {
        eventId: string;
        teamId: string;
        title: string;
        submission?: RouterOutputs["hackathons"]["submissionForEditing"]["submission"];
      };
    };

export const ProjectEditor = ({ project, hackathon }: ProjectEditorProps) => {
  const initial = hackathon?.submission ?? project;
  const initialRepoUrl = initial?.repo_url?.trim() ?? "";
  const initialGithub = isGithubRepoUrl(initialRepoUrl);
  const [repoSource, setRepoSource] = useState<RepoSource>(
    initialGithub || (!project && !hackathon) ? "github" : "other",
  );
  const [description, setDescription] = useState(initial?.description ?? "");
  const [message, setMessage] = useState<string | null>(null);
  const descriptionRef = useRef<MarkdownEditorFieldHandle>(null);
  const router = useRouter();
  const utils = api.useUtils();

  const createProject = api.projects.createProject.useMutation();
  const updateProject = api.projects.updateProject.useMutation();
  const saveSubmission = api.hackathons.saveSubmission.useMutation();
  const repos = api.projects.getUserGithubRepos.useQuery(undefined, {
    enabled: repoSource === "github",
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });
  const githubRepos = repos.data ?? [];
  const originalName = project?.name?.trim() ?? "";
  const backHref = hackathon
    ? initial
      ? hackathonEntryHref(hackathon.eventId, hackathon.teamId)
      : `${hackathonHref(hackathon.eventId)}?tab=submissions`
    : originalName
      ? projectHref(originalName)
      : "/projects";
  const label = hackathon ? "Submission" : "Project";

  const validateNameAvailability = async (value: string) => {
    const name = value.trim();
    if (hackathon || !name || name === originalName) return;

    const available = await utils.projects.isProjectNameAvailable.fetch(
      {
        name,
        ...(project ? { excludeProjectId: project.id } : {}),
      },
      { staleTime: 0 },
    );

    if (!available) return "Project name is already taken.";
  };

  const form = useForm({
    defaultValues: {
      name: initial?.name ?? "",
      githubRepoUrl: initialGithub ? initialRepoUrl : "",
      otherRepoUrl: initialGithub ? "" : initialRepoUrl,
      includeReadme: initialGithub && Boolean(initial?.include_readme),
      projectUrl: initial?.project_url ?? "",
      tags: initial?.tags ?? [],
      status: project?.status ?? projectStatusOptions[0],
    },
    onSubmit: async ({ value }) => {
      const repoUrl = (
        repoSource === "github" ? value.githubRepoUrl : value.otherRepoUrl
      ).trim();
      const name = value.name.trim();
      const markdown = readMarkdown(descriptionRef, description);

      const fields = {
        name,
        repo_url: repoUrl,
        include_readme: repoSource === "github" && value.includeReadme,
        description: markdown,
        tags: value.tags,
      };
      const url = value.projectUrl.trim();

      try {
        if (hackathon) {
          await saveSubmission.mutateAsync({
            eventId: hackathon.eventId,
            teamId: hackathon.teamId,
            isEditing: Boolean(hackathon.submission),
            fields: { ...fields, project_url: url || null },
          });
          void utils.hackathons.invalidate();
          router.replace(
            hackathonEntryHref(hackathon.eventId, hackathon.teamId),
          );
          router.refresh();
          return;
        }

        if (project) {
          await updateProject.mutateAsync({
            ...fields,
            projectId: project.id,
            project_url: url || null,
            status: value.status,
          });
        } else {
          await createProject.mutateAsync({
            ...fields,
            project_url: url || undefined,
            status: value.status,
          });
        }

        void utils.projects.getProjects.invalidate();
        void utils.projects.getProjectsByUsername.invalidate();
        void utils.projects.getProjectByName.invalidate();
        router.replace(projectHref(name));
        router.refresh();
      } catch (error) {
        setMessage(
          error instanceof Error
            ? error.message
            : `The ${label.toLowerCase()} could not be saved.`,
        );
      }
    },
  });

  return (
    <div className="flex flex-col">
      <section className="bg-accent">
        <div className="responsiveContainer space-y-4 py-10 text-left">
          <Link href={backHref} className="text-sm font-medium underline">
            {hackathon
              ? initial
                ? "Back to Submission"
                : "Back to Submissions"
              : originalName
                ? "Back to Project"
                : "Back to Projects"}
          </Link>

          <h1 className="break-words font-din text-3xl font-bold">
            {initial ? `Edit ${label}` : `Create a New ${label}`}
          </h1>
        </div>
      </section>

      <section className="bg-gray-100">
        <div className="responsiveContainer py-10">
          <form
            className="mx-auto max-w-4xl space-y-6 rounded-xl border border-neutral-200 bg-white p-4 shadow-sm sm:p-6"
            onSubmit={(event) => {
              if (event.target !== event.currentTarget) return;
              event.preventDefault();
              setMessage(null);
              void form.handleSubmit();
            }}
          >
            <RepositorySourceRadioGroup
              value={repoSource}
              onChange={(source) => {
                setRepoSource(source);
                setMessage(null);
                if (source === "other") {
                  form.setFieldValue("includeReadme", false);
                }
              }}
            />

            {repoSource === "github" ? (
              <form.Field name="githubRepoUrl">
                {(field) => {
                  const currentUrl = field.state.value;
                  const isListed = githubRepos.some(
                    (repo) => repo.html_url === currentUrl,
                  );

                  return (
                    <div className="grid gap-2">
                      <Label htmlFor="projectGithubRepo">
                        GitHub Repository
                      </Label>

                      <Select
                        value={currentUrl}
                        disabled={!githubRepos.length}
                        onValueChange={(url) => {
                          field.handleChange(url);

                          const repo = githubRepos.find(
                            (repo) => repo.html_url === url,
                          );
                          if (!initial && repo) {
                            form.setFieldValue("name", repo.name);
                            const nextDescription = repo.description ?? "";
                            setDescription(nextDescription);
                            descriptionRef.current?.setMarkdown(
                              nextDescription,
                            );
                          }
                        }}
                      >
                        <SelectTrigger id="projectGithubRepo">
                          <SelectValue
                            placeholder={
                              repos.isLoading
                                ? "Loading repositories…"
                                : githubRepos.length
                                  ? "Select a repository"
                                  : "No repositories found"
                            }
                          />
                        </SelectTrigger>

                        <SelectContent>
                          {currentUrl && !isListed && (
                            <SelectItem value={currentUrl}>
                              {currentUrl}
                            </SelectItem>
                          )}

                          {githubRepos.map((repo) => (
                            <SelectItem key={repo.id} value={repo.html_url}>
                              {repo.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  );
                }}
              </form.Field>
            ) : (
              <form.Field name="otherRepoUrl">
                {(field) => (
                  <div className="grid gap-2">
                    <Label htmlFor="projectRepoUrl">Repository URL</Label>

                    <Input
                      id="projectRepoUrl"
                      inputMode="url"
                      placeholder="https://"
                      value={field.state.value}
                      onChange={(event) =>
                        field.handleChange(event.target.value)
                      }
                    />
                  </div>
                )}
              </form.Field>
            )}

            <form.Subscribe
              selector={(state) =>
                Boolean(
                  (repoSource === "github"
                    ? state.values.githubRepoUrl
                    : state.values.otherRepoUrl
                  ).trim(),
                )
              }
            >
              {(repoReady) =>
                (initial !== undefined || repoReady) && (
                  <>
                    {repoSource === "github" && (
                      <form.Field name="includeReadme">
                        {(field) => (
                          <label className="flex items-center gap-2 text-sm">
                            <input
                              type="checkbox"
                              className="size-4"
                              checked={field.state.value}
                              onChange={(event) =>
                                field.handleChange(event.target.checked)
                              }
                            />
                            Include README file on the project page
                          </label>
                        )}
                      </form.Field>
                    )}

                    <form.Field
                      name="name"
                      validators={{
                        onChange: ({ value }) =>
                          value.trim()
                            ? undefined
                            : "Project name is required.",
                        onSubmit: ({ value }) =>
                          value.trim()
                            ? undefined
                            : "Project name is required.",
                        onBlurAsync: ({ value }) =>
                          validateNameAvailability(value).catch(
                            () => undefined,
                          ),
                        onSubmitAsync: ({ value }) =>
                          validateNameAvailability(value).catch(
                            () =>
                              "Could not check the project name. Please try again.",
                          ),
                      }}
                    >
                      {(field) => (
                        <div className="grid gap-2">
                          <Label htmlFor="projectName">{label} Name</Label>

                          <Input
                            id="projectName"
                            value={field.state.value}
                            onChange={(event) =>
                              field.handleChange(event.target.value)
                            }
                            onBlur={field.handleBlur}
                          />

                          {field.state.meta.isValidating && (
                            <p className="text-sm text-neutral-500">
                              Checking name availability…
                            </p>
                          )}

                          <FieldError>{field.state.meta.errors[0]}</FieldError>
                        </div>
                      )}
                    </form.Field>

                    <MarkdownEditorField
                      ref={descriptionRef}
                      markdown={description}
                      onChange={setDescription}
                      label={<Label>Description</Label>}
                      description={
                        <p className="text-sm text-neutral-500">
                          Write your project description using Markdown.
                        </p>
                      }
                    />

                    <form.Field name="projectUrl">
                      {(field) => (
                        <div className="grid gap-2">
                          <Label htmlFor="projectSiteUrl">
                            Project URL{" "}
                            <span className="font-normal text-neutral-500">
                              (optional)
                            </span>
                          </Label>

                          <Input
                            id="projectSiteUrl"
                            placeholder="https://"
                            maxLength={2048}
                            value={field.state.value}
                            onChange={(event) =>
                              field.handleChange(event.target.value)
                            }
                          />
                        </div>
                      )}
                    </form.Field>

                    <form.Field
                      name="tags"
                      validators={{
                        onSubmit: ({ value }) =>
                          hackathon || value.length
                            ? undefined
                            : "Select at least one tag.",
                      }}
                    >
                      {(field) => (
                        <div className="grid gap-2">
                          <Label htmlFor="projectTags">Tags</Label>

                          {hackathon && (
                            <div className="flex flex-wrap items-center gap-2 text-sm text-neutral-600">
                              <Badge variant="secondary">
                                {hackathon.title}
                              </Badge>
                              Automatically added as the first tag
                            </div>
                          )}
                          <ProjectTagsCombobox
                            id="projectTags"
                            options={
                              hackathon
                                ? projectTagOptions.filter(
                                    (tag) => tag !== hackathon.title,
                                  )
                                : projectTagOptions
                            }
                            value={field.state.value}
                            onChange={field.handleChange}
                            placeholder="Search tags…"
                          />
                          <FieldError>{field.state.meta.errors[0]}</FieldError>
                        </div>
                      )}
                    </form.Field>

                    {!hackathon && (
                      <form.Field name="status">
                        {(field) => (
                          <div className="grid gap-2">
                            <Label htmlFor="projectStatus">Status</Label>

                            <Select
                              value={field.state.value}
                              onValueChange={(value) =>
                                field.handleChange(
                                  projectStatusSchema.parse(value),
                                )
                              }
                            >
                              <SelectTrigger id="projectStatus">
                                <SelectValue placeholder="Select status" />
                              </SelectTrigger>

                              <SelectContent>
                                {projectStatusOptions.map((status) => (
                                  <SelectItem key={status} value={status}>
                                    {status}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        )}
                      </form.Field>
                    )}
                  </>
                )
              }
            </form.Subscribe>

            {message && <FieldError>{message}</FieldError>}

            <div className="flex flex-wrap justify-end gap-3">
              <Button asChild variant="outline">
                <Link href={backHref}>Cancel</Link>
              </Button>

              <form.Subscribe
                selector={(state) => ({
                  isSubmitting: state.isSubmitting,
                  repoUrl:
                    repoSource === "github"
                      ? state.values.githubRepoUrl
                      : state.values.otherRepoUrl,
                })}
              >
                {({ isSubmitting, repoUrl }) => (
                  <Button
                    type="submit"
                    variant="cncDefault"
                    disabled={isSubmitting || !repoUrl.trim()}
                  >
                    {isSubmitting && <Spinner />}
                    {isSubmitting ? "Saving…" : `Save ${label}`}
                  </Button>
                )}
              </form.Subscribe>
            </div>
          </form>
        </div>
      </section>
    </div>
  );
};
