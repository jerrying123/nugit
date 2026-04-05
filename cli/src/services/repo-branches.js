/**
 * Service functions for the "Branches / PRs" TUI page.
 * Fuses local git branches with remote GitHub branches into a unified model.
 */

import { execFileSync } from "child_process";
import { githubListAllBranches } from "../github-rest.js";

/**
 * @typedef {{ name: string, sha: string }} LocalBranch
 * @typedef {{ name: string, sha: string }} RemoteBranch
 * @typedef {"local_only" | "remote_only" | "in_sync" | "local_ahead" | "remote_ahead" | "diverged"} BranchStatus
 * @typedef {{ name: string, local: LocalBranch | null, remote: RemoteBranch | null, status: BranchStatus, ahead: number, behind: number }} BranchRow
 */

/**
 * @param {string} root  git working tree root
 * @returns {LocalBranch[]}
 */
export function listLocalBranches(root) {
  try {
    const out = execFileSync(
      "git",
      ["for-each-ref", "--format=%(refname:short) %(objectname:short)", "refs/heads/"],
      { cwd: root, encoding: "utf8", stdio: "pipe" }
    ).trim();
    if (!out) return [];
    return out.split("\n").map((line) => {
      const [name, sha] = line.trim().split(/\s+/);
      return { name: name || "", sha: sha || "" };
    }).filter((b) => b.name);
  } catch {
    return [];
  }
}

/**
 * @param {string} owner
 * @param {string} repo
 * @returns {Promise<RemoteBranch[]>}
 */
export async function listRemoteBranches(owner, repo) {
  const raw = await githubListAllBranches(owner, repo);
  /** @type {RemoteBranch[]} */
  const result = [];
  for (const b of raw) {
    if (!b || typeof b !== "object") continue;
    const br = /** @type {Record<string, unknown>} */ (b);
    const name = typeof br.name === "string" ? br.name : "";
    const commit =
      br.commit && typeof br.commit === "object"
        ? /** @type {Record<string, unknown>} */ (br.commit)
        : {};
    const sha = typeof commit.sha === "string" ? commit.sha.slice(0, 12) : "";
    if (name) result.push({ name, sha });
  }
  return result;
}

/**
 * Compute ahead/behind counts between two refs using `git rev-list --left-right --count`.
 * Returns { ahead, behind } where ahead = local commits not on remote, behind = remote commits not on local.
 * @param {string} root
 * @param {string} localRef  e.g. "refs/heads/feat"
 * @param {string} remoteRef  e.g. "origin/feat"
 * @returns {{ ahead: number, behind: number }}
 */
function countAheadBehind(root, localRef, remoteRef) {
  try {
    const out = execFileSync(
      "git",
      ["rev-list", "--left-right", "--count", `${remoteRef}...${localRef}`],
      { cwd: root, encoding: "utf8", stdio: "pipe" }
    ).trim();
    const parts = out.split(/\s+/);
    const behind = Number.parseInt(parts[0], 10) || 0;
    const ahead = Number.parseInt(parts[1], 10) || 0;
    return { ahead, behind };
  } catch {
    return { ahead: 0, behind: 0 };
  }
}

/**
 * Merge local and remote branch lists into a unified model.
 * When a branch exists in both, compute ahead/behind using git (requires local clone).
 *
 * @param {LocalBranch[]} localBranches
 * @param {RemoteBranch[]} remoteBranches
 * @param {string | null} root  git root for ahead/behind computation (null = no local clone)
 * @param {string} remoteName  git remote name, e.g. "origin"
 * @returns {Promise<BranchRow[]>}
 */
export async function mergeBranchModel(localBranches, remoteBranches, root, remoteName = "origin") {
  /** @type {Map<string, LocalBranch>} */
  const localMap = new Map(localBranches.map((b) => [b.name, b]));
  /** @type {Map<string, RemoteBranch>} */
  const remoteMap = new Map(remoteBranches.map((b) => [b.name, b]));

  /** @type {Set<string>} */
  const allNames = new Set([...localMap.keys(), ...remoteMap.keys()]);

  /** @type {BranchRow[]} */
  const rows = [];

  for (const name of allNames) {
    const local = localMap.get(name) ?? null;
    const remote = remoteMap.get(name) ?? null;

    /** @type {BranchStatus} */
    let status = "in_sync";
    let ahead = 0;
    let behind = 0;

    if (local && remote) {
      if (local.sha === remote.sha.slice(0, local.sha.length) || remote.sha === local.sha.slice(0, remote.sha.length)) {
        status = "in_sync";
      } else if (root) {
        const ab = countAheadBehind(root, `refs/heads/${name}`, `${remoteName}/${name}`);
        ahead = ab.ahead;
        behind = ab.behind;
        if (ahead > 0 && behind > 0) {
          status = "diverged";
        } else if (ahead > 0) {
          status = "local_ahead";
        } else if (behind > 0) {
          status = "remote_ahead";
        } else {
          status = "in_sync";
        }
      }
    } else if (local && !remote) {
      status = "local_only";
    } else if (!local && remote) {
      status = "remote_only";
    }

    rows.push({ name, local, remote, status, ahead, behind });
  }

  // Sort: local_ahead first (actionable), then diverged, local_only, in_sync, remote_ahead, remote_only
  const order = { local_ahead: 0, diverged: 1, local_only: 2, in_sync: 3, remote_ahead: 4, remote_only: 5 };
  rows.sort((a, b) => {
    const oa = order[a.status] ?? 99;
    const ob = order[b.status] ?? 99;
    if (oa !== ob) return oa - ob;
    return a.name.localeCompare(b.name);
  });

  return rows;
}
