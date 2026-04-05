import fs from "fs";
import path from "path";
import { getConfigPath } from "../user-config.js";

/**
 * @typedef {{ owner: string, repo: string, head_ref_glob?: string, default_branch_only?: boolean }} AutoapproveRule
 * @typedef {{ rules?: AutoapproveRule[], version?: number }} AutoapproveConfig
 */

/**
 * @returns {AutoapproveConfig | null}
 */
export function loadReviewAutoapproveConfig() {
  const base = path.dirname(getConfigPath());
  const p = path.join(base, "review-autoapprove.json");
  if (!fs.existsSync(p)) {
    return null;
  }
  try {
    const raw = fs.readFileSync(p, "utf8");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/**
 * @param {AutoapproveRule} rule
 * @param {string} owner
 * @param {string} repo
 * @param {string} headRef
 */
function matchRule(rule, owner, repo, headRef) {
  if (String(rule.owner) !== owner || String(rule.repo) !== repo) {
    return false;
  }
  const glob = rule.head_ref_glob;
  if (glob) {
    const re = new RegExp(
      "^" +
        String(glob)
          .replace(/[.+^${}()|[\]\\]/g, "\\$&")
          .replace(/\*/g, ".*") +
        "$"
    );
    if (!re.test(headRef)) {
      return false;
    }
  }
  return true;
}

/**
 * @param {AutoapproveConfig | null} cfg
 * @param {string} owner
 * @param {string} repo
 * @param {string} headRef
 */
export function isRepoHeadAutoapproveEligible(cfg, owner, repo, headRef) {
  if (!cfg || !Array.isArray(cfg.rules)) {
    return false;
  }
  return cfg.rules.some((r) => r && matchRule(r, owner, repo, headRef));
}

/**
 * Heuristic: commits between base and head look like merge-only from default branch (best-effort).
 * @param {Record<string, unknown>} comparePayload from githubCompareRefs
 * @param {string} defaultBranch
 */
export function compareLooksLikeMainMergesOnly(comparePayload, defaultBranch) {
  const commits = Array.isArray(comparePayload.commits) ? comparePayload.commits : [];
  if (commits.length === 0) {
    return true;
  }
  const safeDefault = String(defaultBranch || "main");
  for (const c of commits) {
    if (!c || typeof c !== "object") continue;
    const commit = /** @type {Record<string, unknown>} */ (c).commit;
    const msg =
      commit && typeof commit === "object"
        ? String(/** @type {Record<string, unknown>} */ (commit).message || "").split("\n")[0]
        : "";
    const mergePat = new RegExp(`^Merge branch ['"]?${safeDefault}['"]?`, "i");
    const ghMerge = /^Merge pull request #\d+ from /i;
    if (mergePat.test(msg) || ghMerge.test(msg)) {
      continue;
    }
    if (/^Merge branch/i.test(msg) || /^Merge remote-tracking branch/i.test(msg)) {
      continue;
    }
    return false;
  }
  return true;
}
