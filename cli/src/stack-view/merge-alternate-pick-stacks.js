import { githubListAllOpenPulls } from "../github-rest.js";
import { inferPrChainsFromOpenPulls } from "../stack-infer-from-prs.js";
import { inferChainsToPickStacks } from "./infer-chains-to-pick-stacks.js";
import { matchesPickerViewingStack } from "./stack-pick-sort.js";

/**
 * Stack tip PR # from layer.tip, else top entry by position in doc.prs.
 * @param {Record<string, unknown>} doc
 * @returns {number | null}
 */
export function stackTipPrNumber(doc) {
  const layer = doc.layer;
  if (layer && typeof layer === "object") {
    const tip = /** @type {{ tip?: { pr_number?: number } }} */ (layer).tip;
    if (tip && typeof tip === "object" && typeof tip.pr_number === "number" && tip.pr_number >= 1) {
      return tip.pr_number;
    }
  }
  const prs = Array.isArray(doc.prs) ? doc.prs : [];
  if (!prs.length) return null;
  const sorted = [...prs].sort(
    (a, b) => (/** @type {{ position?: number }} */ (a).position ?? 0) - (/** @type {{ position?: number }} */ (b).position ?? 0)
  );
  const top = sorted[sorted.length - 1];
  const n = top && typeof top === "object" ? /** @type {{ pr_number?: number }} */ (top).pr_number : undefined;
  return typeof n === "number" && n >= 1 ? n : null;
}

/**
 * PR numbers from GitHub open-pull payloads (see {@link githubListAllOpenPulls}).
 *
 * @param {unknown[]} pulls
 * @returns {Set<number>}
 */
export function openPullNumbersFromList(pulls) {
  /** @type {Set<number>} */
  const set = new Set();
  if (!Array.isArray(pulls)) {
    return set;
  }
  for (const raw of pulls) {
    if (!raw || typeof raw !== "object") {
      continue;
    }
    const n = /** @type {{ number?: number }} */ (raw).number;
    if (typeof n === "number") {
      set.add(n);
    }
  }
  return set;
}

/**
 * Remove picker rows whose tip PR is not open (tests / callers that need open-only slice).
 *
 * @param {unknown[]} stacks
 * @param {Set<number>} openPullNumbers
 * @returns {object[]}
 */
export function filterPickStacksToOpenTipPRs(stacks, openPullNumbers) {
  if (!Array.isArray(stacks) || !(openPullNumbers instanceof Set)) {
    return Array.isArray(stacks) ? /** @type {object[]} */ (stacks) : [];
  }
  return stacks.filter((s) => {
    if (!s || typeof s !== "object") {
      return false;
    }
    const tip = /** @type {{ tip_pr_number?: number }} */ (s).tip_pr_number;
    return typeof tip === "number" && openPullNumbers.has(tip);
  });
}

/**
 * Set `picker_merged_stack` on each row: true when tip PR is not in the open-pull set.
 *
 * @param {object[]} merged
 * @param {Set<number>} openPullNumbers
 * @returns {object[]}
 */
export function tagPickStacksMergedState(merged, openPullNumbers) {
  if (!Array.isArray(merged) || !(openPullNumbers instanceof Set)) {
    return Array.isArray(merged) ? merged : [];
  }
  return merged.map((s) => {
    if (!s || typeof s !== "object") {
      return s;
    }
    const tip = /** @type {{ tip_pr_number?: number }} */ (s).tip_pr_number;
    const mergedClosed = typeof tip === "number" && !openPullNumbers.has(tip);
    return { ...s, picker_merged_stack: mergedClosed };
  });
}

/**
 * When GitHub list failed, show stacks as open-tab candidates (unknown state).
 *
 * @param {object[]} base
 * @returns {object[]}
 */
export function tagPickStacksUnknownOpen(base) {
  if (!Array.isArray(base)) {
    return [];
  }
  return base.map((s) => (s && typeof s === "object" ? { ...s, picker_merged_stack: false } : s));
}

/**
 * Prefer discovery rows (stack.json); add infer-only chains whose tip is not already listed.
 *
 * @param {object[]} discoveryStacks
 * @param {object[]} inferStacks from {@link inferChainsToPickStacks}
 */
export function mergeDiscoveryAndInferPickStacks(discoveryStacks, inferStacks) {
  /** @type {Map<number, object>} */
  const byTip = new Map();
  for (const s of discoveryStacks) {
    if (s && typeof s === "object" && typeof /** @type {{ tip_pr_number?: number }} */ (s).tip_pr_number === "number") {
      byTip.set(s.tip_pr_number, s);
    }
  }
  for (const s of inferStacks) {
    if (!s || typeof s !== "object" || typeof s.tip_pr_number !== "number") {
      continue;
    }
    if (!byTip.has(s.tip_pr_number)) {
      byTip.set(s.tip_pr_number, { ...s, inferredOnly: true });
    }
  }
  return [...byTip.values()];
}

/**
 * Fetch open PRs, infer chains, and merge with discovery-shaped stack rows.
 * Rows include `picker_merged_stack` for the stack picker (Tab: open vs merged/closed).
 *
 * @param {string} owner
 * @param {string} repoName
 * @param {unknown[] | null | undefined} baseStacks
 * @returns {Promise<{ stacks: object[], openPullNumbers: Set<number> | null }>}
 */
export async function augmentAlternatePickStacksWithInfer(owner, repoName, baseStacks) {
  const base = Array.isArray(baseStacks) ? /** @type {object[]} */ (baseStacks) : [];
  try {
    const pulls = await githubListAllOpenPulls(owner, repoName);
    const openNums = openPullNumbersFromList(pulls);
    const repoFull = `${owner}/${repoName}`;
    const chains = inferPrChainsFromOpenPulls(pulls, repoFull);
    const inferStacks = inferChainsToPickStacks(chains, pulls);
    const merged = mergeDiscoveryAndInferPickStacks(base, inferStacks);
    return {
      stacks: tagPickStacksMergedState(merged, openNums),
      openPullNumbers: openNums
    };
  } catch {
    return { stacks: tagPickStacksUnknownOpen(base), openPullNumbers: null };
  }
}

/**
 * Build a stack-picker row from the loaded viewer doc when discovery/infer omitted it.
 *
 * @param {Record<string, unknown>} doc
 * @param {string | undefined} viewingHeadRef branch/ref used to load the doc
 * @param {Set<number> | null | undefined} [openPullNumbers] when set, sets `picker_merged_stack`
 */
export function stackDocToPickStackRow(doc, viewingHeadRef, openPullNumbers) {
  const rawPrs = Array.isArray(doc.prs) ? doc.prs : [];
  const sorted = [...rawPrs]
    .filter((e) => e && typeof e === "object")
    .sort(
      (a, b) =>
        (/** @type {{ position?: number }} */ (a).position ?? 0) -
        (/** @type {{ position?: number }} */ (b).position ?? 0)
    );
  /** @type {{ pr_number: number, position: number, head_branch?: string, title?: string }[]} */
  const prRows = [];
  for (const e of sorted) {
    const o = /** @type {Record<string, unknown>} */ (e);
    const n = o.pr_number;
    if (typeof n !== "number") {
      continue;
    }
    prRows.push({
      pr_number: n,
      position: typeof o.position === "number" ? o.position : prRows.length + 1,
      head_branch: typeof o.head_branch === "string" ? o.head_branch : undefined,
      title: typeof o.title === "string" ? o.title : undefined
    });
  }
  const tip = stackTipPrNumber(doc);
  const last = prRows.length ? prRows[prRows.length - 1] : null;
  const tipNum = tip ?? (last ? last.pr_number : null);
  if (tipNum == null) {
    return null;
  }
  const href = typeof viewingHeadRef === "string" ? viewingHeadRef.trim() : "";
  const tipHead =
    href ||
    (last && typeof last.head_branch === "string" && last.head_branch.trim()
      ? last.head_branch.trim()
      : "");
  /** @type {Record<string, unknown>} */
  const row = {
    tip_pr_number: tipNum,
    tip_head_branch: tipHead,
    pr_count: prRows.length || 1,
    created_by: String(doc.created_by || ""),
    prs: prRows.length ? prRows : [{ pr_number: tipNum, position: 1 }],
    tip_updated_at: "",
    inferredFromViewerDoc: doc.inferred === true
  };
  if (openPullNumbers instanceof Set && typeof tipNum === "number") {
    row.picker_merged_stack = !openPullNumbers.has(tipNum);
  }
  return row;
}

/**
 * If no picker row matches the open doc, append a synthetic row so Backspace → picker can re-select it.
 *
 * @param {unknown[] | null} stacks
 * @param {Record<string, unknown>} doc
 * @param {string | undefined} ref
 * @param {Set<number> | null | undefined} [openPullNumbers] for `picker_merged_stack` on appended row
 * @returns {unknown[] | null}
 */
export function ensureDocRepresentedInPickStacks(stacks, doc, ref, openPullNumbers) {
  if (!doc || typeof doc !== "object") {
    return stacks;
  }
  const arr = Array.isArray(stacks) ? [...stacks] : [];
  const tip = stackTipPrNumber(doc);
  const href = typeof ref === "string" && ref.trim() ? ref.trim() : undefined;
  if (
    arr.some((s) => s && typeof s === "object" && matchesPickerViewingStack(s, tip, href, arr))
  ) {
    return arr.length ? arr : stacks;
  }
  const row = stackDocToPickStackRow(doc, href, openPullNumbers);
  if (!row) {
    return stacks;
  }
  arr.push(row);
  return arr;
}
