import chalk from "chalk";
import { authMe } from "../api-client.js";
import { githubListAllOpenPulls } from "../github-rest.js";
import { parseRepoFullName, createInferredStackDoc } from "../nugit-stack.js";
import { inferPrChainsFromOpenPulls } from "../stack-infer-from-prs.js";
import { questionLine } from "./prompt-line.js";
import { RepoPickerBackError } from "./repo-picker-back.js";

/**
 * Open PR groups inferrable as a stack (for TUI pickers).
 * @param {string} repoFull
 * @returns {Promise<number[][]>}
 */
export async function listOpenPrChainGroups(repoFull) {
  const { owner, repo } = parseRepoFullName(repoFull);
  const pulls = await githubListAllOpenPulls(owner, repo);
  return inferPrChainsFromOpenPulls(pulls, repoFull);
}

/**
 * @param {unknown} e
 */
export function isGithubNotFoundError(e) {
  const s = String(/** @type {{ message?: string }} */ (e)?.message || e);
  return /not found/i.test(s) || /\b404\b/.test(s);
}

/**
 * When `.nugit/stack.json` is missing on the remote ref, build a viewer doc from open PRs (same-repo inference).
 * @param {string} repoFull
 * @param {{ interactivePick?: boolean, preselectedChainIndex?: number, tuiChainPick?: (chains: number[][], pulls: unknown[]) => Promise<number> }} [opts]
 */
export async function inferStackDocForRemoteView(repoFull, opts = {}) {
  const interactive = opts.interactivePick !== false && process.stdin.isTTY;
  const me = await authMe();
  const login = me && typeof me.login === "string" ? me.login : "viewer";
  const { owner, repo } = parseRepoFullName(repoFull);
  const pulls = await githubListAllOpenPulls(owner, repo);
  const chains = inferPrChainsFromOpenPulls(pulls, repoFull);

  if (chains.length === 0) {
    throw new Error(
      `No .nugit/stack.json on that ref, and no inferrable same-repo open PR stack in ${repoFull}. ` +
        `Try a branch that contains .nugit/stack.json (often the stack tip), or use \`nugit review\`.`
    );
  }

  /** @type {number[]} */
  let chosen;
  if (chains.length === 1) {
    chosen = chains[0];
  } else if (typeof opts.preselectedChainIndex === "number" && Number.isInteger(opts.preselectedChainIndex)) {
    const i = opts.preselectedChainIndex;
    if (i < 0 || i >= chains.length) {
      throw new Error("Invalid preselectedChainIndex for inferred stack.");
    }
    chosen = chains[i];
  } else if (typeof opts.tuiChainPick === "function") {
    const idx = await opts.tuiChainPick(chains, pulls);
    if (idx === -2) {
      throw new RepoPickerBackError();
    }
    if (idx === -1) {
      throw new Error("Stack group selection cancelled.");
    }
    if (typeof idx === "number" && idx >= 0 && idx < chains.length) {
      chosen = chains[idx];
    } else {
      throw new Error("Invalid stack group selection.");
    }
  } else if (interactive) {
    console.error(chalk.bold.cyan(`No stack.json on default ref — inferred ${chains.length} open PR group(s):`));
    for (let i = 0; i < chains.length; i++) {
      const c = chains[i];
      const label = c.length > 1 ? `stack ${c.join(" → ")}` : `PR #${c[0]}`;
      console.error(`  ${chalk.yellow("[" + (i + 1) + "]")} ${label}`);
    }
    const ans = String(await questionLine(chalk.green("Select group (empty = use largest stack): "))).trim();
    if (ans) {
      const n = Number.parseInt(ans, 10);
      if (!Number.isInteger(n) || n < 1 || n > chains.length) {
        throw new Error("Invalid selection.");
      }
      chosen = chains[n - 1];
    } else {
      chosen = chains.reduce((a, b) => (b.length > a.length ? b : a));
    }
  } else {
    chosen = chains.reduce((a, b) => (b.length > a.length ? b : a));
  }

  return { doc: createInferredStackDoc(repoFull, login, chosen), viewerLogin: login };
}
