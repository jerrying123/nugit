import React from "react";
import { render } from "ink";
import { authMe } from "../api-client.js";
import {
  githubListAllUserRepos,
  githubSearchIssues
} from "../github-rest.js";
import { resolveGithubToken } from "../auth-token.js";
import { runStackViewCommand } from "../stack-view/run-stack-view.js";
import { ReviewHubInk } from "./review-hub-ink.js";
import { ReviewHubBackError } from "./review-hub-back.js";
import {
  enterAlternateScreen,
  leaveAlternateScreen
} from "../stack-view/terminal-fullscreen.js";

/**
 * @param {string} login
 * @returns {Promise<Map<string, number>>}
 */
async function pendingReviewsByRepo(login) {
  /** @type {Map<string, number>} */
  const map = new Map();
  let page = 1;
  const maxPages = 30;
  while (page <= maxPages) {
    const res = await githubSearchIssues(
      `is:open is:pr review-requested:${login}`,
      100,
      page
    );
    const items = Array.isArray(res.items) ? res.items : [];
    if (items.length === 0) {
      break;
    }
    for (const it of items) {
      if (!it || typeof it !== "object") continue;
      const u = /** @type {Record<string, unknown>} */ (it).repository_url;
      if (typeof u !== "string") continue;
      const m = u.match(/\/repos\/([^/]+)\/([^/]+)$/);
      if (!m) continue;
      const full = `${m[1]}/${m[2]}`;
      map.set(full, (map.get(full) || 0) + 1);
    }
    if (items.length < 100) {
      break;
    }
    page += 1;
  }
  return map;
}

/**
 * @param {unknown} repoObj
 * @param {Map<string, number>} pendingMap
 */
function normalizeRepo(repoObj, pendingMap) {
  if (!repoObj || typeof repoObj !== "object") return null;
  const r = /** @type {Record<string, unknown>} */ (repoObj);
  const fn = typeof r.full_name === "string" ? r.full_name : "";
  if (!fn) return null;
  const owner = r.owner && typeof r.owner === "object" ? /** @type {Record<string, unknown>} */ (r.owner) : {};
  const ownerType = typeof owner.type === "string" ? owner.type : "User";
  const pending = pendingMap.get(fn) || 0;
  return { fullName: fn, ownerType, pending };
}

/**
 * @param {{ fullName: string, ownerType: string, pending: number }[]} repos
 */
function buildHubLines(repos) {
  const sorted = [...repos].sort((a, b) => {
    if (b.pending !== a.pending) return b.pending - a.pending;
    return a.fullName.localeCompare(b.fullName);
  });

  /** @type {import("./review-hub-ink.js").HubLine[]} */
  const lines = [];
  let lastBucket = "";
  for (const r of sorted) {
    const bucket = r.ownerType === "Organization" ? "Organizations" : "Users";
    const ownerLogin = r.fullName.split("/")[0] || "";
    const key = `${bucket}:${ownerLogin}`;
    if (key !== lastBucket) {
      lastBucket = key;
      lines.push({
        kind: "header",
        text: `${bucket} — ${ownerLogin}`
      });
    }
    lines.push({
      kind: "repo",
      fullName: r.fullName,
      pending: r.pending
    });
  }
  return lines;
}

/**
 * @param {{ noTui?: boolean, autoApply?: boolean }} opts
 */
export async function runReviewHub(opts) {
  if (!resolveGithubToken()) {
    throw new Error(
      "GitHub token required for nugit review. Run `nugit auth login` or set NUGIT_USER_TOKEN / STACKPR_USER_TOKEN " +
        "(PAT must allow repo access and search for review-requested PRs)."
    );
  }

  const me = await authMe();
  const login = me && typeof me.login === "string" ? me.login : "";
  if (!login) {
    throw new Error("Could not resolve GitHub login for review hub.");
  }

  const [rawRepos, pendingMap] = await Promise.all([
    githubListAllUserRepos(),
    pendingReviewsByRepo(login)
  ]);

  const repos = [];
  for (const r of rawRepos) {
    const n = normalizeRepo(r, pendingMap);
    if (n) repos.push(n);
  }

  if (opts.noTui || !process.stdin.isTTY || !process.stdout.isTTY) {
    for (const r of [...repos].sort((a, b) => b.pending - a.pending || a.fullName.localeCompare(b.fullName))) {
      const p = r.pending ? `  (${r.pending} pending)` : "";
      console.log(`${r.fullName}${p}`);
    }
    return;
  }

  const tty = process.stdin.isTTY && process.stdout.isTTY;
  if (tty) {
    enterAlternateScreen(process.stdout);
  }
  try {
    for (;;) {
      const lines = buildHubLines(repos);
      if (lines.filter((l) => l.kind === "repo").length === 0) {
        console.error("No repositories visible to this token.");
        return;
      }

      let picked = /** @type {string | null} */ (null);
      const { waitUntilExit } = render(
        React.createElement(ReviewHubInk, {
          lines,
          onPickRepo: (fn) => {
            picked = fn;
          }
        })
      );
      await waitUntilExit();
      if (!picked) {
        return;
      }

      try {
        await runStackViewCommand({
          repo: picked,
          noTui: false,
          allowBackToReviewHub: true,
          reviewAutoapply: !!opts.autoApply,
          reviewFetchOpts: {
            viewerLogin: login,
            fullReviewFetch: true
          },
          viewTitle: "nugit review",
          shellMode: false
        });
        break;
      } catch (e) {
        if (e instanceof ReviewHubBackError) {
          continue;
        }
        throw e;
      }
    }
  } finally {
    if (tty) {
      leaveAlternateScreen(process.stdout);
    }
  }
}
