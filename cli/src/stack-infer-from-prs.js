/**
 * Infer linear stacked PR chains from open pulls using base.ref === other.head.ref (same-repo v1).
 * @param {unknown[]} pulls GitHub pull objects (open).
 * @param {string} repoFullName e.g. "owner/repo" — heads must match this repo (fork PRs skipped).
 * @returns {number[][]} Chains ordered bottom → top (PR numbers).
 */
export function inferPrChainsFromOpenPulls(pulls, repoFullName) {
  /** @type {{ number: number, headRef: string, baseRef: string }[]} */
  const prs = [];
  for (const raw of pulls) {
    if (!raw || typeof raw !== "object") continue;
    const p = /** @type {Record<string, unknown>} */ (raw);
    const num = p.number;
    const head = p.head && typeof p.head === "object" ? /** @type {Record<string, unknown>} */ (p.head) : {};
    const base = p.base && typeof p.base === "object" ? /** @type {Record<string, unknown>} */ (p.base) : {};
    const headRef = typeof head.ref === "string" ? head.ref : "";
    const baseRef = typeof base.ref === "string" ? base.ref : "";
    const headRepo =
      head.repo && typeof head.repo === "object"
        ? String(/** @type {Record<string, unknown>} */ (head.repo).full_name || "")
        : "";
    if (typeof num !== "number" || !headRef) continue;
    if (headRepo && headRepo !== repoFullName) continue;
    prs.push({ number: num, headRef, baseRef });
  }

  /** child PR# -> parent PR# below (parent.head === child.base) */
  const parentBelow = new Map();
  /** parent PR# -> child PR# above */
  const childAbove = new Map();
  for (const x of prs) {
    const below = prs.find((p) => p.headRef === x.baseRef);
    if (below && below.number !== x.number) {
      parentBelow.set(x.number, below.number);
      childAbove.set(below.number, x.number);
    }
  }

  const bottoms = prs.filter((p) => !parentBelow.has(p.number));
  /** @type {number[][]} */
  const chains = [];
  for (const b of bottoms) {
    const chain = [];
    let cur = /** @type {number | null} */ (b.number);
    const vis = new Set();
    while (cur != null && !vis.has(cur)) {
      vis.add(cur);
      chain.push(cur);
      const next = childAbove.get(cur);
      cur = next !== undefined ? next : null;
    }
    if (chain.length) {
      chains.push(chain);
    }
  }

  const inChain = new Set(chains.flat());
  for (const p of prs) {
    if (!inChain.has(p.number)) {
      chains.push([p.number]);
    }
  }

  chains.sort((a, b) => {
    const ta = a[a.length - 1] ?? 0;
    const tb = b[b.length - 1] ?? 0;
    if (ta !== tb) return ta - tb;
    return (a[0] ?? 0) - (b[0] ?? 0);
  });
  return chains;
}
