export const parseGithubOwnerRepo = (
  url: string,
): { owner: string; repo: string } | null => {
  try {
    const u = new URL(url);

    if (u.hostname !== "github.com" && u.hostname !== "www.github.com") {
      return null;
    }

    const parts = u.pathname.replace(/\/$/, "").split("/").filter(Boolean);

    if (parts.length < 2) {
      return null;
    }

    const owner = parts[0];
    const repoSegment = parts[1];

    if (!owner || !repoSegment) {
      return null;
    }

    return {
      owner,
      repo: repoSegment.replace(/\.git$/i, ""),
    };
  } catch {
    return null;
  }
};

export const isGithubRepoUrl = (url: string) =>
  parseGithubOwnerRepo(url.trim()) !== null;