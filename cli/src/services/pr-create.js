/**
 * Service layer for creating single or stacked PRs via the GitHub REST API.
 *
 * Used by the in-TUI PR composer (pr-compose.js) and the multi-branch stack
 * composer (branch-stack-order.js).  All GitHub side-effects are centralised
 * here so the Ink pages stay pure and testable.
 */

import { createPullRequest } from "../api-client.js";

/**
 * @typedef {{
 *   number: number,
 *   html_url: string,
 *   title: string,
 *   head: string,
 *   base: string,
 * }} CreatedPr
 */

/**
 * Create a single GitHub Pull Request.
 *
 * @param {object} opts
 * @param {string} opts.owner
 * @param {string} opts.repo
 * @param {string} opts.head   head branch name
 * @param {string} opts.base   base branch name
 * @param {string} opts.title
 * @param {string} [opts.body]
 * @returns {Promise<CreatedPr>}
 */
export async function createSinglePr({ owner, repo, head, base, title, body = "" }) {
  const result = await createPullRequest(owner, repo, { head, base, title, body });
  const r = /** @type {Record<string, unknown>} */ (result);
  const num = typeof r.number === "number" ? r.number : 0;
  const url = typeof r.html_url === "string" ? r.html_url : "";
  const t = typeof r.title === "string" ? r.title : title;
  return { number: num, html_url: url, title: t, head, base };
}

/**
 * Create stacked PRs from an ordered list of branches.
 *
 * Each branch becomes a PR whose base is the previous branch (or `baseBranch`
 * for the first).  Returns an array of created PRs in the same order.
 *
 * @param {object} opts
 * @param {string}   opts.owner
 * @param {string}   opts.repo
 * @param {string[]} opts.branches    ordered list of head branches, bottom → tip
 * @param {string}   opts.baseBranch  first PR's base (e.g. "main")
 * @param {string}   [opts.titleTemplate]  may contain {branch}, {n}, {total}
 * @param {string}   [opts.bodyTemplate]   may contain {branch}, {n}, {total}, {base}
 * @param {((n: number, created: CreatedPr) => void)} [opts.onProgress]
 * @returns {Promise<CreatedPr[]>}
 */
export async function createStackedPrs({
  owner,
  repo,
  branches,
  baseBranch,
  titleTemplate = "{branch}",
  bodyTemplate = "",
  onProgress
}) {
  /** @type {CreatedPr[]} */
  const created = [];
  let prevBase = baseBranch;
  const total = branches.length;

  for (let i = 0; i < branches.length; i++) {
    const head = branches[i];
    const n = i + 1;
    const vars = { branch: head, n: String(n), total: String(total), base: prevBase };
    const title = resolveTemplate(titleTemplate, vars);
    const body = resolveTemplate(bodyTemplate, vars);
    const pr = await createSinglePr({ owner, repo, head, base: prevBase, title, body });
    created.push(pr);
    if (onProgress) onProgress(n, pr);
    prevBase = head;
  }

  return created;
}

/**
 * Simple template substitution: replace `{key}` with values from the map.
 * @param {string} tpl
 * @param {Record<string, string>} vars
 */
function resolveTemplate(tpl, vars) {
  return tpl.replace(/\{(\w+)\}/g, (_, k) => (k in vars ? vars[k] : `{${k}}`));
}
