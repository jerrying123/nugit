/**
 * Call GitHub's REST API directly (no StackPR/nugit FastAPI proxy).
 * Direct GitHub REST for the nugit CLI (PAT / OAuth token).
 */

import { resolveGithubToken } from "./auth-token.js";

const GITHUB_API_BASE = (
  process.env.GITHUB_API_URL || "https://api.github.com"
).replace(/\/$/, "");

export function getGithubPat() {
  return resolveGithubToken();
}

/** @deprecated All GitHub calls are direct; proxy env vars are ignored. */
export function useDirectGithub() {
  return true;
}

/**
 * @param {string} method
 * @param {string} path API path starting with /
 * @param {Record<string, unknown> | undefined} jsonBody
 * @param {string} [tokenOverride] PAT for this call only (e.g. `nugit auth pat --token`)
 */
export async function githubRestJson(method, path, jsonBody, tokenOverride) {
  const token = tokenOverride ?? getGithubPat();
  const methodUpper = String(method).toUpperCase();
  const unauthDisabled =
    process.env.NUGIT_GITHUB_UNAUTHENTICATED === "0" ||
    process.env.NUGIT_GITHUB_UNAUTHENTICATED === "false";
  const allowUnauthenticatedGet =
    !unauthDisabled &&
    !token &&
    (methodUpper === "GET" || methodUpper === "HEAD");

  if (!token && !allowUnauthenticatedGet) {
    throw new Error(
      "GitHub authentication required for this request. Run `nugit auth login` or `nugit auth pat --token …`, " +
        "or set NUGIT_USER_TOKEN / STACKPR_USER_TOKEN. " +
        "Some read-only public GETs work without a token (low rate limits); set NUGIT_GITHUB_UNAUTHENTICATED=0 to disable that."
    );
  }
  const headers = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "nugit-cli"
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (jsonBody !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  const response = await fetch(`${GITHUB_API_BASE}${path}`, {
    method,
    headers,
    body: jsonBody !== undefined ? JSON.stringify(jsonBody) : undefined
  });
  const text = await response.text();
  let payload = {};
  try {
    payload = text ? JSON.parse(text) : {};
  } catch {
    payload = { message: text };
  }
  if (!response.ok) {
    const msg =
      payload.message ||
      payload.detail ||
      `GitHub API ${response.status}: ${response.statusText}`;
    throw new Error(typeof msg === "string" ? msg : JSON.stringify(payload));
  }
  return payload;
}

export async function githubGetViewer() {
  return githubRestJson("GET", "/user");
}

/**
 * @param {string} owner
 * @param {string} repo
 */
export async function githubGetRepoMetadata(owner, repo) {
  return githubRestJson(
    "GET",
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`
  );
}

/**
 * @param {string} owner
 * @param {string} repo
 * @param {string} filePath e.g. ".nugit/stack.json"
 * @param {string} [ref]
 */
export async function githubGetContents(owner, repo, filePath, ref) {
  const pathSeg = filePath
    .split("/")
    .filter(Boolean)
    .map(encodeURIComponent)
    .join("/");
  const q = ref ? `?ref=${encodeURIComponent(ref)}` : "";
  return githubRestJson(
    "GET",
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${pathSeg}${q}`
  );
}

/**
 * @param {string} owner
 * @param {string} repo
 * @param {number} number
 */
export async function githubGetPull(owner, repo, number) {
  return githubRestJson(
    "GET",
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${number}`
  );
}

/**
 * List changed files for a pull request (single page up to 100 files).
 * @param {string} owner
 * @param {string} repo
 * @param {number} number
 */
export async function githubListPullFiles(owner, repo, number) {
  return githubRestJson(
    "GET",
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${encodeURIComponent(
      String(number)
    )}/files?per_page=100&page=1`
  );
}

/**
 * @param {string} owner
 * @param {string} repo
 * @param {{ title: string, head: string, base: string, body?: string, draft?: boolean }} fields
 */
export async function githubCreatePullRequest(owner, repo, fields) {
  const payload = {
    title: fields.title,
    head: fields.head,
    base: fields.base,
    draft: !!fields.draft
  };
  if (fields.body) {
    payload.body = fields.body;
  }
  return githubRestJson(
    "POST",
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls`,
    payload
  );
}

/**
 * @param {number} page
 */
/**
 * @param {number} [page]
 * @param {number} [perPage] max 100
 */
export async function githubListUserRepos(page = 1, perPage = 100) {
  const pp = Math.min(100, Math.max(1, perPage));
  const p = Math.max(1, page);
  return githubRestJson(
    "GET",
    `/user/repos?page=${encodeURIComponent(String(p))}&per_page=${encodeURIComponent(String(pp))}&sort=full_name`
  );
}

/**
 * @returns {Promise<unknown[]>}
 */
export async function githubListAllUserRepos() {
  /** @type {unknown[]} */
  const all = [];
  let page = 1;
  for (;;) {
    const chunk = await githubListUserRepos(page, 100);
    if (!Array.isArray(chunk) || chunk.length === 0) {
      break;
    }
    all.push(...chunk);
    if (chunk.length < 100) {
      break;
    }
    page += 1;
  }
  return all;
}

/**
 * @param {string} owner
 * @param {string} repo
 * @param {string} base
 * @param {string} head
 */
export async function githubCompareRefs(owner, repo, base, head) {
  const o = encodeURIComponent(owner);
  const r = encodeURIComponent(repo);
  const bh = `${base}...${head}`;
  return githubRestJson("GET", `/repos/${o}/${r}/compare/${encodeURIComponent(bh)}`);
}

/**
 * @param {string} owner
 * @param {string} repo
 * @param {string} treeSha commit or tree sha
 * @param {boolean} [recursive]
 */
export async function githubGetGitTree(owner, repo, treeSha, recursive = false) {
  const o = encodeURIComponent(owner);
  const r = encodeURIComponent(repo);
  const sha = encodeURIComponent(treeSha);
  const q = recursive ? "?recursive=1" : "";
  return githubRestJson("GET", `/repos/${o}/${r}/git/trees/${sha}${q}`);
}

/**
 * Search issues (includes PRs). `q` is GitHub search query syntax.
 * @param {string} q
 * @param {number} [perPage] max 100
 * @param {number} [page] 1-based
 */
/**
 * GitHub repository search (`q` uses GitHub search syntax, e.g. `todo language:python` or `user:orgname`).
 * @param {string} q
 * @param {number} [perPage]
 * @param {number} [page]
 */
export async function githubSearchRepositories(q, perPage = 20, page = 1) {
  const pp = Math.min(100, Math.max(1, perPage));
  const p = Math.max(1, page);
  const query = new URLSearchParams({
    q,
    per_page: String(pp),
    page: String(p)
  });
  return githubRestJson("GET", `/search/repositories?${query.toString()}`);
}

/**
 * List branches in a repository (one page).
 * @param {string} owner
 * @param {string} repo
 * @param {number} [page] 1-based
 * @param {number} [perPage] max 100
 */
export async function githubListBranches(owner, repo, page = 1, perPage = 100) {
  const pp = Math.min(100, Math.max(1, perPage));
  const p = Math.max(1, page);
  return githubRestJson(
    "GET",
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/branches?page=${p}&per_page=${pp}`
  );
}

/**
 * @param {string} owner
 * @param {string} repo
 * @returns {Promise<unknown[]>}
 */
export async function githubListAllBranches(owner, repo) {
  /** @type {unknown[]} */
  const all = [];
  let page = 1;
  for (;;) {
    const chunk = await githubListBranches(owner, repo, page, 100);
    if (!Array.isArray(chunk) || chunk.length === 0) break;
    all.push(...chunk);
    if (chunk.length < 100) break;
    page += 1;
  }
  return all;
}

export async function githubSearchIssues(q, perPage = 30, page = 1) {
  const pp = Math.min(100, Math.max(1, perPage));
  const p = Math.max(1, page);
  const query = new URLSearchParams({
    q,
    per_page: String(pp),
    page: String(p),
    sort: "updated",
    order: "desc"
  });
  return githubRestJson("GET", `/search/issues?${query.toString()}`);
}

/**
 * Open pull requests in a repository (paginated). Prefer this over search for “all open PRs”.
 * @param {string} owner
 * @param {string} repo
 * @param {number} [page] 1-based
 * @param {number} [perPage] max 100
 */
export async function githubListOpenPulls(owner, repo, page = 1, perPage = 30) {
  const pp = Math.min(100, Math.max(1, perPage));
  const p = Math.max(1, page);
  return githubRestJson(
    "GET",
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls?state=open&page=${p}&per_page=${pp}`
  );
}

/**
 * @param {string} owner
 * @param {string} repo
 * @returns {Promise<unknown[]>}
 */
export async function githubListAllOpenPulls(owner, repo) {
  /** @type {unknown[]} */
  const all = [];
  let page = 1;
  for (;;) {
    const chunk = await githubListOpenPulls(owner, repo, page, 100);
    if (!Array.isArray(chunk) || chunk.length === 0) {
      break;
    }
    all.push(...chunk);
    if (chunk.length < 100) {
      break;
    }
    page += 1;
  }
  return all;
}

/**
 * @param {string} owner
 * @param {string} repo
 * @param {string} path file path
 * @param {string} ref branch or sha
 */
export async function githubGetBlobText(owner, repo, path, ref) {
  const pathSeg = path
    .split("/")
    .filter(Boolean)
    .map(encodeURIComponent)
    .join("/");
  const item = await githubRestJson(
    "GET",
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${pathSeg}?ref=${encodeURIComponent(ref)}`
  );
  if (!item || item.type !== "file" || item.encoding !== "base64" || !item.content) {
    return null;
  }
  return Buffer.from(String(item.content).replace(/\s/g, ""), "base64").toString("utf8");
}
