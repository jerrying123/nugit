/**
 * Inference helpers for the stack viewer — builds viewer docs from open PR chains.
 */
import { githubListAllOpenPulls } from "../github-rest.js";
import { parseRepoFullName, createInferredStackDoc } from "../nugit-stack.js";
import { inferPrChainsFromOpenPulls } from "../stack-infer-from-prs.js";
import { authMe } from "../api-client.js";
import { RepoPickerBackError } from "./repo-picker-back.js";

/**
 * @param {unknown} e
 */
export function isGithubNotFoundError(e) {
  const s = String(/** @type {{ message?: string }} */ (e)?.message || e);
  return /not found/i.test(s) || /\b404\b/.test(s);
}

/**
 * Open PR groups inferrable as a stack.
 * @param {string} repoFull
 * @returns {Promise<number[][]>}
 */
export async function listOpenPrChainGroups(repoFull) {
  const { owner, repo } = parseRepoFullName(repoFull);
  const pulls = await githubListAllOpenPulls(owner, repo);
  return inferPrChainsFromOpenPulls(pulls, repoFull);
}

/**
 * Build a viewer doc from open PRs (same-repo chain inference).
 *
 * @param {string} repoFull
 * @param {{
 *   interactivePick?: boolean,
 *   preselectedChainIndex?: number,
 *   tuiChainPick?: (chains: number[][], pulls: unknown[]) => Promise<number>
 * }} [opts]
 */
export async function inferStackDocForRemoteView(repoFull, opts = {}) {
  const { owner, repo } = parseRepoFullName(repoFull);
  const pulls = await githubListAllOpenPulls(owner, repo);
  const chains = inferPrChainsFromOpenPulls(pulls, repoFull);

  if (chains.length === 0) {
    throw new Error(
      `No open PR stacks found in ${repoFull}. ` +
        "Open some PRs in a stacked chain and try again, or use \`nugit review\` to browse all repos."
    );
  }

  const me = await authMe();
  const login = me && typeof me.login === "string" ? me.login : "viewer";

  /** @type {number[]} */
  let chosen;
  if (chains.length === 1) {
    chosen = chains[0];
  } else if (typeof opts.preselectedChainIndex === "number" && Number.isInteger(opts.preselectedChainIndex)) {
    const i = opts.preselectedChainIndex;
    if (i < 0 || i >= chains.length) throw new Error("Invalid preselectedChainIndex for inferred stack.");
    chosen = chains[i];
  } else if (typeof opts.tuiChainPick === "function") {
    const idx = await opts.tuiChainPick(chains, pulls);
    if (idx === -2) throw new RepoPickerBackError();
    if (idx === -1) throw new Error("Stack group selection cancelled.");
    if (typeof idx === "number" && idx >= 0 && idx < chains.length) {
      chosen = chains[idx];
    } else {
      throw new Error("Invalid stack group selection.");
    }
  } else {
    chosen = chains.reduce((a, b) => (b.length > a.length ? b : a));
  }

  return { doc: createInferredStackDoc(repoFull, login, chosen), viewerLogin: login };
}
