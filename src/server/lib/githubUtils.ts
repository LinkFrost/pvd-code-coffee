import { parseGithubOwnerRepo } from "~/utils/githubRepoUrl";

export { parseGithubOwnerRepo } from "~/utils/githubRepoUrl";

/**
 * Fetches README.md via the GitHub API, which resolves the default branch
 * automatically in a single request.
 */
export const fetchProjectReadme = async (
  repoUrl: string | null | undefined,
): Promise<string | null> => {
  if (!repoUrl?.trim()) {
    console.log("[project readme] skipped: no repo url");
    return null;
  }

  const parsed = parseGithubOwnerRepo(repoUrl.trim());
  if (!parsed) {
    console.log("[project readme] could not parse url", { repoUrl });
    return null;
  }

  const apiUrl = `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/readme`;

  const res = await fetch(apiUrl, {
    headers: {
      Accept: "application/vnd.github.raw+json",
    },
    next: { revalidate: 3600 },
  });

  if (!res.ok) {
    console.log("[project readme] not found", {
      repoUrl,
      owner: parsed.owner,
      repo: parsed.repo,
      status: res.status,
    });

    return null;
  }

  const text = await res.text();

  console.log("[project readme] fetched", {
    repoUrl,
    bytes: text.length,
  });

  return text;
};