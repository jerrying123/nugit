/**
 * @param {{ tip_updated_at?: string }[]} stacks
 * @param {number} max
 */
export function sortStacksByRecentActivity(stacks, max) {
  const sorted = [...stacks].sort((a, b) => {
    const ta = Date.parse(String(a.tip_updated_at || "")) || 0;
    const tb = Date.parse(String(b.tip_updated_at || "")) || 0;
    return tb - ta;
  });
  return sorted.slice(0, Math.max(1, max));
}

/**
 * @param {number | null | undefined} viewingTipPrNumber
 * @param {string | null | undefined} viewingHeadRef
 */
export function hasPickerViewingContext(viewingTipPrNumber, viewingHeadRef) {
  if (viewingTipPrNumber != null) {
    return true;
  }
  return typeof viewingHeadRef === "string" && viewingHeadRef.trim().length > 0;
}

/**
 * True if stack row's tip branch or any PR head branch equals `href`.
 *
 * @param {{ tip_head_branch?: string, prs?: { head_branch?: string }[] }} s
 * @param {string} href non-empty trimmed ref
 */
export function stackRowHeadRefMatches(s, href) {
  if (typeof s.tip_head_branch === "string" && s.tip_head_branch.trim() === href) {
    return true;
  }
  if (Array.isArray(s.prs)) {
    return s.prs.some(
      (p) =>
        p &&
        typeof p === "object" &&
        typeof p.head_branch === "string" &&
        p.head_branch.trim() === href
    );
  }
  return false;
}

/**
 * How many picker rows reference `href` on tip or on a PR in the chain.
 *
 * @param {unknown[]} stacks
 * @param {string} href trimmed non-empty
 */
export function countStacksMatchingHeadRef(stacks, href) {
  if (!href || !Array.isArray(stacks)) {
    return 0;
  }
  let n = 0;
  for (const raw of stacks) {
    if (!raw || typeof raw !== "object") {
      continue;
    }
    if (stackRowHeadRefMatches(/** @type {{ tip_head_branch?: string, prs?: unknown[] }} */ (raw), href)) {
      n += 1;
    }
  }
  return n;
}

/**
 * Tip PR# matches row tip or appears in `prs`.
 *
 * @param {{ tip_pr_number: number, prs?: { pr_number?: number }[] }} s
 * @param {number} vt
 */
function stackRowTipNumberMatches(s, vt) {
  if (s.tip_pr_number === vt) {
    return true;
  }
  if (Array.isArray(s.prs)) {
    return s.prs.some((p) => p && typeof p === "object" && p.pr_number === vt);
  }
  return false;
}

/**
 * Match discovery stack row to the stack currently open in the viewer (tip PR, tip branch, or any PR in chain).
 * Pass `allStacks` (full picker list) so a unique `viewingHeadRef` wins over a stale `viewingTipPrNumber`
 * (avoids two "open in viewer" highlights).
 *
 * @param {{ tip_pr_number: number, tip_head_branch?: string, prs?: { pr_number?: number, head_branch?: string }[] }} s
 * @param {number | null | undefined} viewingTipPrNumber
 * @param {string | null | undefined} viewingHeadRef
 * @param {unknown[] | null | undefined} [allStacks] full list for head-ref disambiguation
 */
/**
 * At most one row in `visible` should show "open in viewer" when several chains share a PR# or match loosely.
 *
 * @param {{ tip_pr_number: number, tip_head_branch?: string, prs?: { pr_number?: number, head_branch?: string }[] }[]} visible
 * @param {number | null | undefined} viewingTipPrNumber
 * @param {string | null | undefined} viewingHeadRef
 * @param {unknown[] | null | undefined} [allStacks] match context for {@link matchesPickerViewingStack}
 * @returns {number} index in `visible`, or -1 if none
 */
export function pickViewingHighlightIndex(visible, viewingTipPrNumber, viewingHeadRef, allStacks) {
  if (!Array.isArray(visible) || visible.length === 0) {
    return -1;
  }
  const ctx = Array.isArray(allStacks) && allStacks.length > 0 ? allStacks : visible;
  /** @type {number[]} */
  const idxs = [];
  for (let i = 0; i < visible.length; i++) {
    const s = visible[i];
    if (s && typeof s === "object" && matchesPickerViewingStack(s, viewingTipPrNumber, viewingHeadRef, ctx)) {
      idxs.push(i);
    }
  }
  if (idxs.length === 0) {
    return -1;
  }
  if (idxs.length === 1) {
    return idxs[0];
  }
  const vt = viewingTipPrNumber;
  if (vt != null) {
    for (const i of idxs) {
      const s = visible[i];
      if (s && typeof s === "object" && /** @type {{ tip_pr_number?: number }} */ (s).tip_pr_number === vt) {
        return i;
      }
    }
  }
  const href = typeof viewingHeadRef === "string" ? viewingHeadRef.trim() : "";
  if (href.length > 0) {
    for (const i of idxs) {
      const s = visible[i];
      if (s && typeof s === "object" && stackRowHeadRefMatches(/** @type {{ tip_head_branch?: string, prs?: unknown[] }} */ (s), href)) {
        return i;
      }
    }
  }
  return idxs[0];
}

export function matchesPickerViewingStack(s, viewingTipPrNumber, viewingHeadRef, allStacks) {
  const href = typeof viewingHeadRef === "string" ? viewingHeadRef.trim() : "";
  const vt = viewingTipPrNumber;

  if (href.length > 0 && Array.isArray(allStacks) && allStacks.length > 0) {
    const c = countStacksMatchingHeadRef(allStacks, href);
    if (c === 1) {
      return stackRowHeadRefMatches(s, href);
    }
    if (c === 0) {
      if (vt == null) {
        return false;
      }
      return stackRowTipNumberMatches(s, vt);
    }
    if (vt != null) {
      return stackRowTipNumberMatches(s, vt) && stackRowHeadRefMatches(s, href);
    }
    return stackRowHeadRefMatches(s, href);
  }

  if (vt != null && s.tip_pr_number === vt) {
    return true;
  }
  if (href.length > 0 && typeof s.tip_head_branch === "string" && s.tip_head_branch.trim() === href) {
    return true;
  }
  if (vt != null && Array.isArray(s.prs)) {
    return s.prs.some((p) => p && typeof p === "object" && p.pr_number === vt);
  }
  return false;
}

/**
 * Full list when returning from viewer; top 10 on first pick.
 *
 * @param {{ tip_updated_at?: string }[]} stacks
 * @param {{ viewingTipPrNumber?: number | null, viewingHeadRef?: string | null }} [opts]
 */
export function buildPickerVisibleStacks(stacks, opts) {
  const cap = hasPickerViewingContext(opts?.viewingTipPrNumber, opts?.viewingHeadRef)
    ? Math.max(stacks.length, 1)
    : 10;
  return sortStacksByRecentActivity(stacks, cap);
}
