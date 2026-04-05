/**
 * Inference-only stack discovery service.
 * Replaces the .nugit/stack.json scanning approach with open-PR chain analysis.
 */
import { githubListAllOpenPulls } from "../github-rest.js";
import { inferPrChainsFromOpenPulls } from "../stack-infer-from-prs.js";
import { inferChainsToPickStacks } from "../stack-view/infer-chains-to-pick-stacks.js";
import {
  openPullNumbersFromList,
  tagPickStacksMergedState
} from "../stack-view/merge-alternate-pick-stacks.js";
import { createInferredStackDoc, parseRepoFullName } from "../nugit-stack.js";
import { authMe } from "../api-client.js";

/**
 * Discover stacks for a repo using open-PR chain inference (no .nugit required).
 * Returns rows in the same shape as StackPickInk expects.
 *
 * @param {string} owner
 * @param {string} repoName
 * @returns {Promise<{ stacks: object[], openPullNumbers: Set<number> }>}
 */
export async function discoverStacksByInference(owner, repoName) {
  const pulls = await githubListAllOpenPulls(owner, repoName);
  const openNums = openPullNumbersFromList(pulls);
  const repoFull = `${owner}/${repoName}`;
  const chains = inferPrChainsFromOpenPulls(pulls, repoFull);
  const stacks = inferChainsToPickStacks(chains, pulls).map((s) => ({
    ...s,
    inferredOnly: true
  }));
  return {
    stacks: tagPickStacksMergedState(stacks, openNums),
    openPullNumbers: openNums
  };
}

/**
 * Build an inferred stack document from open PRs, picking the best chain or
 * prompting the user. Returns a viewer-ready stack doc.
 *
 * @param {string} repoFull
 * @param {{
 *   preselectedChainIndex?: number,
 *   tuiChainPick?: (chains: number[][], pulls: unknown[]) => Promise<number>
 * }} [opts]
 * @returns {Promise<{ doc: Record<string, unknown>, viewerLogin: string, pulls: unknown[] }>}
 */
export async function buildInferredViewerDoc(repoFull, opts = {}) {
  const { owner, repo } = parseRepoFullName(repoFull);
  const pulls = await githubListAllOpenPulls(owner, repo);
  const chains = inferPrChainsFromOpenPulls(pulls, repoFull);

  if (chains.length === 0) {
    throw new Error(
      `No open PR stacks found in ${repoFull}. ` +
        "Open some PRs in a stacked chain (base of one PR = head of another) and try again."
    );
  }

  const me = await authMe();
  const viewerLogin = me && typeof me.login === "string" ? me.login : "viewer";

  let chosen;
  if (chains.length === 1) {
    chosen = chains[0];
  } else if (typeof opts.preselectedChainIndex === "number") {
    const i = opts.preselectedChainIndex;
    if (i < 0 || i >= chains.length) throw new Error("Invalid preselectedChainIndex.");
    chosen = chains[i];
  } else if (typeof opts.tuiChainPick === "function") {
    const idx = await opts.tuiChainPick(chains, pulls);
    if (idx === -2) {
      const { RepoPickerBackError } = await import("../stack-view/repo-picker-back.js");
      throw new RepoPickerBackError();
    }
    if (idx < 0 || idx >= chains.length) {
      throw new Error("Stack selection cancelled.");
    }
    chosen = chains[idx];
  } else {
    chosen = chains.reduce((a, b) => (b.length > a.length ? b : a));
  }

  return {
    doc: createInferredStackDoc(repoFull, viewerLogin, chosen),
    viewerLogin,
    pulls
  };
}
