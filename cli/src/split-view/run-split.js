import React from "react";
import { render } from "ink";
import { getPull, createPullRequest } from "../api-client.js";
import { githubPostIssueComment } from "../github-pr-social.js";
import {
  assertCleanWorkingTree,
  gitExec,
  gitFetchRefs,
  listChangedFilesBetween,
  listNumstatBetween,
  commitLayerFromPaths,
  gitPushBranch
} from "./split-git.js";
import { SplitInkApp } from "./split-ink.js";

/**
 * @param {object} ctx
 * @param {string} ctx.root
 * @param {string} ctx.owner
 * @param {string} ctx.repo
 * @param {number} ctx.prNumber
 * @param {boolean} [ctx.dryRun]
 * @param {string} [ctx.remote]
 * @returns {Promise<{ newPrNumbers: number[], newBranches: string[] } | { cancelled: true }>}
 */
export async function runSplitCommand(ctx) {
  const { root, owner, repo, prNumber, dryRun = false, remote = "origin" } = ctx;
  assertCleanWorkingTree(root);
  const pull = await getPull(owner, repo, prNumber);
  const headRepo =
    pull.head && typeof pull.head === "object" && pull.head.repo && typeof pull.head.repo === "object"
      ? String(pull.head.repo.full_name || "")
      : "";
  const here = `${owner}/${repo}`.toLowerCase();
  if (headRepo && headRepo.toLowerCase() !== here) {
    throw new Error(
      `nugit split does not support fork PRs in v1 (head repo ${headRepo}; expected ${owner}/${repo})`
    );
  }
  const baseBranch = pull.base.ref;
  const headBranch = pull.head.ref;
  gitFetchRefs(root, remote, baseBranch, headBranch);
  const baseRef = `${remote}/${baseBranch}`;
  const headRef = `${remote}/${headBranch}`;
  const files = listChangedFilesBetween(root, baseRef, headRef);
  if (!files.length) {
    throw new Error("No file changes between merge-base of base and head");
  }

  const fileStats = listNumstatBetween(root, baseRef, headRef);

  const exitPayload = { next: null };
  const { waitUntilExit } = render(
    React.createElement(SplitInkApp, { files, fileStats, root, headRef, exitPayload })
  );
  await waitUntilExit();

  const next = exitPayload.next;
  if (!next || next.type !== "confirm") {
    // User cancelled — restore branch without any error message.
    try { gitExec(root, ["checkout", baseBranch]); } catch { /* ignore */ }
    return { cancelled: true };
  }
  const { byLayer, layerCount } = next;
  for (let L = 0; L < layerCount; L++) {
    if (!byLayer[L]?.length) {
      throw new Error(`Layer ${L} has no files — assign every changed file to a layer`);
    }
  }

  const prefix = `nugit-split/pr-${prNumber}`;
  /** @type {string[]} */
  const newBranches = [];
  let startRef = baseRef;
  for (let i = 0; i < layerCount; i++) {
    const b = `${prefix}-L${i}`;
    const did = commitLayerFromPaths(
      root, remote, b, startRef, headRef, byLayer[i],
      `nugit split: PR #${prNumber} layer ${i + 1}/${layerCount}`
    );
    if (!did) throw new Error(`No commit produced for layer ${i}`);
    newBranches.push(b);
    startRef = b;
  }

  if (dryRun) {
    console.error("Dry-run: branches (not pushed):", newBranches.join(", "));
    try { gitExec(root, ["checkout", baseBranch]); } catch { /* ignore */ }
    return { cancelled: true };
  }

  for (const b of newBranches) {
    gitPushBranch(root, remote, b);
  }

  /** @type {number[]} */
  const newPrNumbers = [];
  let prevBase = baseBranch;
  for (let i = 0; i < newBranches.length; i++) {
    const title = pull.title != null
      ? `[split ${i + 1}/${newBranches.length}] ${pull.title}`
      : `Split of #${prNumber} (${i + 1}/${newBranches.length})`;
    const created = await createPullRequest(owner, repo, {
      title,
      head: newBranches[i],
      base: prevBase,
      body: `Split from #${prNumber} (nugit split layer ${i + 1}).\n\nOriginal: ${pull.html_url || ""}`
    });
    const num = /** @type {{ number?: number }} */ (created).number;
    if (typeof num !== "number") throw new Error("GitHub did not return PR number");
    newPrNumbers.push(num);
    prevBase = newBranches[i];
  }

  await githubPostIssueComment(
    owner, repo, prNumber,
    `This PR was split into: ${newPrNumbers.map((n) => `#${n}`).join(", ")}. You can close this PR when the new stack is ready.`
  );

  try { gitExec(root, ["checkout", baseBranch]); } catch { /* ignore */ }

  console.error(`Split complete. New PRs: ${newPrNumbers.join(", ")}`);
  return { newPrNumbers, newBranches };
}

/**
 * Split a branch directly (no PR required). Uses the provided baseBranch as the
 * merge-base reference; diffs everything between baseBranch and branchName.
 * Creates stacked PRs after a successful split.
 *
 * @param {object} ctx
 * @param {string} ctx.root
 * @param {string} ctx.owner
 * @param {string} ctx.repo
 * @param {string} ctx.branchName  the branch to split
 * @param {string} ctx.baseBranch  default branch of the repo (e.g. "main")
 * @param {boolean} [ctx.dryRun]
 * @param {string} [ctx.remote]
 * @returns {Promise<{ newPrNumbers: number[], newBranches: string[] } | { cancelled: true }>}
 */
export async function runSplitForBranchName(ctx) {
  const { root, owner, repo, branchName, baseBranch, dryRun = false, remote = "origin" } = ctx;
  assertCleanWorkingTree(root);

  gitFetchRefs(root, remote, baseBranch, branchName);
  const baseRef = `${remote}/${baseBranch}`;
  const headRef = `${remote}/${branchName}`;

  const files = listChangedFilesBetween(root, baseRef, headRef);
  if (!files.length) {
    throw new Error(`No file changes between ${baseBranch} and ${branchName}`);
  }

  const fileStats = listNumstatBetween(root, baseRef, headRef);

  const exitPayload = { next: null };
  const { waitUntilExit } = render(
    React.createElement(SplitInkApp, { files, fileStats, root, headRef, exitPayload })
  );
  await waitUntilExit();

  const next = exitPayload.next;
  if (!next || next.type !== "confirm") {
    try { gitExec(root, ["checkout", baseBranch]); } catch { /* ignore */ }
    return { cancelled: true };
  }

  const { byLayer, layerCount } = next;
  for (let L = 0; L < layerCount; L++) {
    if (!byLayer[L]?.length) {
      throw new Error(`Layer ${L} has no files — assign every changed file to a layer`);
    }
  }

  // Sanitise branch name for use as a path component.
  const safeName = branchName.replace(/[^a-zA-Z0-9._-]/g, "-").slice(0, 40);
  const prefix = `nugit-split/${safeName}`;
  /** @type {string[]} */
  const newBranches = [];
  let startRef = baseRef;

  for (let i = 0; i < layerCount; i++) {
    const b = `${prefix}-L${i}`;
    const did = commitLayerFromPaths(
      root, remote, b, startRef, headRef, byLayer[i],
      `nugit split: ${branchName} layer ${i + 1}/${layerCount}`
    );
    if (!did) throw new Error(`No commit produced for layer ${i}`);
    newBranches.push(b);
    startRef = b;
  }

  if (dryRun) {
    console.error("Dry-run: branches (not pushed):", newBranches.join(", "));
    try { gitExec(root, ["checkout", baseBranch]); } catch { /* ignore */ }
    return { cancelled: true };
  }

  for (const b of newBranches) {
    gitPushBranch(root, remote, b);
  }

  /** @type {number[]} */
  const newPrNumbers = [];
  let prevBase = baseBranch;
  for (let i = 0; i < newBranches.length; i++) {
    const title = `[split ${i + 1}/${newBranches.length}] ${branchName}`;
    const created = await createPullRequest(owner, repo, {
      title,
      head: newBranches[i],
      base: prevBase,
      body: `Split from branch \`${branchName}\` (nugit split layer ${i + 1} of ${layerCount}).`
    });
    const num = /** @type {{ number?: number }} */ (created).number;
    if (typeof num !== "number") throw new Error("GitHub did not return PR number");
    newPrNumbers.push(num);
    prevBase = newBranches[i];
  }

  try { gitExec(root, ["checkout", baseBranch]); } catch { /* ignore */ }

  console.error(`Split complete. New PRs: ${newPrNumbers.join(", ")}`);
  return { newPrNumbers, newBranches };
}
