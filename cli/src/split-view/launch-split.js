/**
 * Shared split-launch orchestration used by both the PRs page, Branches page,
 * and the Viewer action loop.
 *
 * Key improvements over raw runSplitCommand calls:
 *  - Validates local clone presence and repo match before launching.
 *  - If the working tree is dirty, offers an interactive stash prompt (Ink).
 *    On confirm, stashes, runs split, then pops the stash on completion.
 *  - Returns a structured result ({ok, cancelled?, ...}) so callers never catch raw errors.
 *    When the user gracefully exits the split TUI (q/Esc), `cancelled: true` is set
 *    so callers can skip the error-result screen entirely.
 */

import React, { useState } from "react";
import { Box, Text, useApp, useInput, render } from "ink";
import { listOpenPullsInRepo } from "../api-client.js";
import { findGitRoot } from "../nugit-stack.js";
import { getRepoFullNameFromGitRoot } from "../git-info.js";
import { parseRepoFullName } from "../nugit-stack.js";
import { clearInkScreen } from "../utilities/terminal.js";
import { gitExec } from "./split-git.js";

/**
 * @typedef {{
 *   ok: true,
 *   newPrNumbers: number[],
 *   newBranches: string[],
 * } | {
 *   ok: false,
 *   cancelled?: boolean,
 *   reason: string,
 * }} SplitResult
 */

/**
 * Find the first open PR whose head branch matches `branchName`.
 * @param {string} owner
 * @param {string} repo
 * @param {string} branchName
 * @returns {Promise<number | null>}  PR number or null
 */
export async function findPrForBranch(owner, repo, branchName) {
  const result = await listOpenPullsInRepo(owner, repo, { perPage: 100 });
  const pulls = Array.isArray(result.pulls) ? result.pulls : [];
  for (const p of pulls) {
    if (!p || typeof p !== "object") continue;
    const r = /** @type {Record<string, unknown>} */ (p);
    const head = r.head && typeof r.head === "object"
      ? /** @type {Record<string, unknown>} */ (r.head)
      : {};
    const headRef = typeof head.ref === "string" ? head.ref : "";
    if (headRef === branchName && typeof r.number === "number") {
      return r.number;
    }
  }
  return null;
}

// ─── Shared validation helper ──────────────────────────────────────────────────

/**
 * Validate that the CWD is inside a local clone of `owner/repo`.
 * @param {string} owner
 * @param {string} repo
 * @returns {{ ok: true, root: string } | { ok: false, reason: string }}
 */
function _validateLocalClone(owner, repo) {
  const root = findGitRoot();
  if (!root) return { ok: false, reason: "Not inside a git repository." };
  try {
    const localFull = getRepoFullNameFromGitRoot(root);
    const { owner: lo, repo: lr } = parseRepoFullName(localFull);
    if (lo.toLowerCase() !== owner.toLowerCase() || lr.toLowerCase() !== repo.toLowerCase()) {
      return {
        ok: false,
        reason: `Local clone is ${localFull}, not ${owner}/${repo}. Navigate to the correct repo clone.`
      };
    }
    return { ok: true, root };
  } catch {
    return { ok: false, reason: "Could not determine local repo from git remote." };
  }
}

/**
 * Check for a dirty working tree and optionally stash.
 * @param {string} root
 * @returns {Promise<{ ok: true, stashed: boolean } | { ok: false, cancelled: boolean, reason: string }>}
 */
async function _checkAndStash(root) {
  let status = "";
  try {
    status = gitExec(root, ["status", "--porcelain"]);
  } catch (e) {
    return { ok: false, cancelled: false, reason: `git status failed: ${String(/** @type {{ message?: string }} */ (e)?.message || e)}` };
  }
  if (!status.trim()) return { ok: true, stashed: false };

  clearInkScreen();
  const stashDecision = await _promptStash(root);
  if (!stashDecision.proceed) {
    return { ok: false, cancelled: true, reason: "Cancelled — working tree has uncommitted changes." };
  }
  return { ok: true, stashed: stashDecision.stashed };
}

// ─── launchSplitForPr ──────────────────────────────────────────────────────────

/**
 * Launch the split TUI for a specific PR number within the current repo.
 *
 * @param {object} ctx
 * @param {string} ctx.owner
 * @param {string} ctx.repo
 * @param {number} ctx.prNumber
 * @param {string} [ctx.remote]
 * @returns {Promise<SplitResult>}
 */
export async function launchSplitForPr({ owner, repo, prNumber, remote = "origin" }) {
  const cloneCheck = _validateLocalClone(owner, repo);
  if (!cloneCheck.ok) return cloneCheck;
  const root = cloneCheck.root;

  const stashCheck = await _checkAndStash(root);
  if (!stashCheck.ok) return { ok: false, cancelled: stashCheck.cancelled, reason: stashCheck.reason };
  const stashed = stashCheck.stashed;

  let splitResult = null;
  let splitError = null;
  try {
    const { runSplitCommand } = await import("./run-split.js");
    splitResult = await runSplitCommand({ root, owner, repo, prNumber, remote });
  } catch (e) {
    splitError = String(/** @type {{ message?: string }} */ (e)?.message || e);
  }

  if (stashed) {
    try { gitExec(root, ["stash", "pop"]); } catch { /* non-fatal */ }
  }

  if (splitError) return { ok: false, reason: splitError };
  if (!splitResult) return { ok: false, cancelled: true, reason: "Split was cancelled." };
  if ("cancelled" in splitResult && splitResult.cancelled) {
    return { ok: false, cancelled: true, reason: "Split was cancelled." };
  }
  return {
    ok: true,
    newPrNumbers: /** @type {{ newPrNumbers: number[], newBranches: string[] }} */ (splitResult).newPrNumbers,
    newBranches: /** @type {{ newPrNumbers: number[], newBranches: string[] }} */ (splitResult).newBranches
  };
}

// ─── launchSplitForBranchName ─────────────────────────────────────────────────

/**
 * Launch the split TUI for a local branch without requiring a pre-existing PR.
 * Diffs the branch against `defaultBranch` and creates stacked PRs on completion.
 *
 * @param {object} ctx
 * @param {string} ctx.owner
 * @param {string} ctx.repo
 * @param {string} ctx.branchName   the branch to split
 * @param {string} ctx.defaultBranch  repo default branch (used as the base)
 * @param {string} [ctx.remote]
 * @returns {Promise<SplitResult>}
 */
export async function launchSplitForBranchName({ owner, repo, branchName, defaultBranch, remote = "origin" }) {
  const cloneCheck = _validateLocalClone(owner, repo);
  if (!cloneCheck.ok) return cloneCheck;
  const root = cloneCheck.root;

  const stashCheck = await _checkAndStash(root);
  if (!stashCheck.ok) return { ok: false, cancelled: stashCheck.cancelled, reason: stashCheck.reason };
  const stashed = stashCheck.stashed;

  let splitResult = null;
  let splitError = null;
  try {
    const { runSplitForBranchName } = await import("./run-split.js");
    splitResult = await runSplitForBranchName({
      root, owner, repo, branchName, baseBranch: defaultBranch, remote
    });
  } catch (e) {
    splitError = String(/** @type {{ message?: string }} */ (e)?.message || e);
  }

  if (stashed) {
    try { gitExec(root, ["stash", "pop"]); } catch { /* non-fatal */ }
  }

  if (splitError) return { ok: false, reason: splitError };
  if (!splitResult) return { ok: false, cancelled: true, reason: "Split was cancelled." };
  if ("cancelled" in splitResult && splitResult.cancelled) {
    return { ok: false, cancelled: true, reason: "Split was cancelled." };
  }
  return {
    ok: true,
    newPrNumbers: /** @type {{ newPrNumbers: number[], newBranches: string[] }} */ (splitResult).newPrNumbers,
    newBranches: /** @type {{ newPrNumbers: number[], newBranches: string[] }} */ (splitResult).newBranches
  };
}

// ─── launchSplitForBranch (PR lookup path — kept for viewer) ──────────────────

/**
 * Find the open PR for a branch name and launch split via the PR path.
 * @param {object} ctx
 * @param {string} ctx.owner
 * @param {string} ctx.repo
 * @param {string} ctx.branchName
 * @param {string} [ctx.remote]
 * @returns {Promise<SplitResult>}
 */
export async function launchSplitForBranch({ owner, repo, branchName, remote = "origin" }) {
  let prNumber;
  try {
    const found = await findPrForBranch(owner, repo, branchName);
    if (!found) {
      return {
        ok: false,
        reason: `No open PR found for branch "${branchName}". Open a PR first, then retry split.`
      };
    }
    prNumber = found;
  } catch (e) {
    return {
      ok: false,
      reason: `Failed to look up PR: ${String(/** @type {{ message?: string }} */ (e)?.message || e)}`
    };
  }
  return launchSplitForPr({ owner, repo, prNumber, remote });
}

// ─── Stash confirmation TUI ───────────────────────────────────────────────────

/**
 * @param {string} root
 * @returns {Promise<{ proceed: boolean, stashed: boolean }>}
 */
async function _promptStash(root) {
  const payload = { proceed: false, stashed: false };
  const { waitUntilExit } = render(React.createElement(StashConfirmApp, { root, payload }));
  await waitUntilExit();
  return payload;
}

/**
 * @param {{ root: string, payload: { proceed: boolean, stashed: boolean } }} props
 */
function StashConfirmApp({ root, payload }) {
  const { exit } = useApp();
  const [err, setErr] = useState(/** @type {string | null} */ (null));

  useInput((input, key) => {
    if (input === "y" || key.return) {
      try {
        // Include untracked files so the clean-tree check passes reliably.
        gitExec(root, ["stash", "push", "-u", "-m", "nugit split: auto-stash"]);
        payload.proceed = true;
        payload.stashed = true;
      } catch (e) {
        setErr(String(/** @type {{ message?: string }} */ (e)?.message || e));
        return;
      }
      exit();
      return;
    }
    if (input === "n" || key.escape || key.backspace) {
      payload.proceed = false;
      payload.stashed = false;
      exit();
      return;
    }
  });

  return React.createElement(
    Box,
    { flexDirection: "column", padding: 1 },
    React.createElement(Text, { color: "yellow", bold: true }, "Working tree has uncommitted changes"),
    React.createElement(Text, {}, "nugit split requires a clean working tree."),
    React.createElement(Text, { marginTop: 1 }, "Stash uncommitted changes and continue?"),
    React.createElement(Text, { dimColor: true }, "[y] stash and continue  ·  [n/Esc] cancel"),
    err
      ? React.createElement(Text, { color: "red", marginTop: 1 }, `Stash failed: ${err}`)
      : null
  );
}
