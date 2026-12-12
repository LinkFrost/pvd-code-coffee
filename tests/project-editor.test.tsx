// @vitest-environment happy-dom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProjectEditor } from "~/components/projects/ProjectEditor";

const mutations = vi.hoisted(() => ({
  saveSubmission: vi.fn(),
  updateProject: vi.fn(),
}));

vi.mock("next/link", () => ({ default: "a" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("~/components/mdx/MarkdownEditorField", () => ({
  MarkdownEditorField: "div",
  readMarkdown: (_ref: unknown, markdown: string) => markdown,
}));
vi.mock("~/components/projects/ProjectTagsCombobox", () => ({
  ProjectTagsCombobox: () => null,
}));
vi.mock("~/trpc/react", () => ({
  api: {
    useUtils: () => ({
      hackathons: { invalidate: vi.fn() },
      projects: {
        getProjects: { invalidate: vi.fn() },
        getProjectsByUsername: { invalidate: vi.fn() },
        getProjectByName: { invalidate: vi.fn() },
      },
    }),
    hackathons: {
      saveSubmission: {
        useMutation: () => ({ mutateAsync: mutations.saveSubmission }),
      },
    },
    projects: {
      getUserGithubRepos: { useQuery: () => ({ data: [] }) },
      createProject: { useMutation: () => ({}) },
      updateProject: {
        useMutation: () => ({ mutateAsync: mutations.updateProject }),
      },
    },
  },
}));

const draft = {
  name: "Pour-over Timer",
  description: "Times your brew.",
  repo_url: "https://example.com/repo",
  project_url: null,
  include_readme: false,
  tags: ["TypeScript"],
};

describe("ProjectEditor submission mode", () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.clearAllMocks();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  const submit = (mutation: ReturnType<typeof vi.fn>) =>
    act(async () => {
      container
        .querySelector("form")!
        .dispatchEvent(
          new Event("submit", { bubbles: true, cancelable: true }),
        );
      await vi.waitFor(() => expect(mutation).toHaveBeenCalledOnce());
    });

  it("places the underlined Projects link above the new project title", () => {
    act(() => root.render(<ProjectEditor />));

    const backLink = container.querySelector("h1")?.previousElementSibling;
    expect(backLink?.getAttribute("href")).toBe("/projects");
    expect(backLink?.textContent).toBe("Back to Projects");
    expect(backLink?.classList.contains("underline")).toBe(true);
  });

  it("edits a team's submission without rendering or sending a Status", async () => {
    act(() =>
      root.render(
        <ProjectEditor
          hackathon={{
            eventId: "event",
            teamId: "team",
            title: "Coffee Hacks",
            submission: draft,
          }}
        />,
      ),
    );
    expect(container.querySelector("#projectStatus")).toBeNull();
    await submit(mutations.saveSubmission);
    expect(mutations.saveSubmission).toHaveBeenCalledWith({
      eventId: "event",
      teamId: "team",
      isEditing: true,
      fields: draft,
    });
    expect(mutations.updateProject).not.toHaveBeenCalled();
  });

  it("still renders and saves Status when editing a community Project", async () => {
    act(() =>
      root.render(
        <ProjectEditor project={{ ...draft, id: "1", status: "Live" }} />,
      ),
    );
    expect(container.querySelector("#projectStatus")?.textContent).toBe("Live");
    await submit(mutations.updateProject);
    expect(mutations.updateProject).toHaveBeenCalledWith({
      ...draft,
      projectId: "1",
      status: "Live",
    });
    expect(mutations.saveSubmission).not.toHaveBeenCalled();
  });
});
