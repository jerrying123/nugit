/**
 * Stack loader — inference-only. All stacks are discovered from open PR chains.
 * .nugit/stack.json is no longer read or written.
 */
import { buildInferredViewerDoc } from "../services/stack-inference.js";
import { parseRepoFullName } from "../nugit-stack.js";

export { isGithubNotFoundError } from "./remote-infer-doc.js";

/**
 * Build a viewer-ready stack doc for the given repo via open-PR inference.
 *
 * @param {{
 *   repo: string,
 *   tuiChainPick?: (chains: number[][], pulls: unknown[]) => Promise<number>,
 *   preselectedChainIndex?: number
 * }} opts
 */
export async function loadStackDocForView(opts) {
  const { owner, repo } = parseRepoFullName(opts.repo);
  const repoFull = `${owner}/${repo}`;
  const { doc, viewerLogin, pulls } = await buildInferredViewerDoc(repoFull, {
    preselectedChainIndex: opts.preselectedChainIndex,
    tuiChainPick: opts.tuiChainPick
  });
  return { doc, viewerLogin, pulls };
}
