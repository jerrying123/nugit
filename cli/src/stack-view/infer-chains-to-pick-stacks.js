/**
 * Build StackPickInk-shaped entries from inferred PR chains (bottom → tip) and GitHub pull payloads.
 *
 * @param {number[][]} chains
 * @param {unknown[]} pulls
 * @returns {object[]}
 */
export function inferChainsToPickStacks(chains, pulls) {
  /** @type {Map<number, Record<string, unknown>>} */
  const byNum = new Map();
  for (const raw of pulls) {
    if (!raw || typeof raw !== "object") continue;
    const p = /** @type {Record<string, unknown>} */ (raw);
    const num = p.number;
    if (typeof num !== "number") continue;
    byNum.set(num, p);
  }

  return chains.map((chain, inferChainIndex) => {
    /** @type {{ pr_number: number, position: number, head_branch?: string, title?: string, additions?: number, deletions?: number }[]} */
    const prRows = [];
    let sumAdd = 0;
    let sumDel = 0;
    for (let i = 0; i < chain.length; i++) {
      const prn = chain[i];
      const pull = byNum.get(prn);
      const head =
        pull && pull.head && typeof pull.head === "object"
          ? /** @type {Record<string, unknown>} */ (pull.head)
          : {};
      const ref = typeof head.ref === "string" ? head.ref : "";
      const add = pull && typeof pull.additions === "number" ? pull.additions : 0;
      const del = pull && typeof pull.deletions === "number" ? pull.deletions : 0;
      sumAdd += add;
      sumDel += del;
      prRows.push({
        pr_number: prn,
        position: i,
        head_branch: ref,
        title: pull && typeof pull.title === "string" ? pull.title : undefined,
        additions: add,
        deletions: del
      });
    }

    const tipPr = chain[chain.length - 1];
    const tipPull = tipPr ? byNum.get(tipPr) : undefined;
    const tipHead = prRows.length ? String(prRows[prRows.length - 1].head_branch || "") : "";
    const tip_updated_at =
      tipPull && typeof tipPull.updated_at === "string" ? tipPull.updated_at : "";
    const user =
      tipPull && tipPull.user && typeof tipPull.user === "object"
        ? /** @type {Record<string, unknown>} */ (tipPull.user)
        : {};
    const login = typeof user.login === "string" ? user.login : "";

    const hasLineStats = sumAdd > 0 || sumDel > 0;

    // base_ref: the branch that the bottom PR (chain[0]) targets
    const bottomPr = chain[0];
    const bottomPull = bottomPr ? byNum.get(bottomPr) : undefined;
    const bottomBase =
      bottomPull && bottomPull.base && typeof bottomPull.base === "object"
        ? /** @type {Record<string, unknown>} */ (bottomPull.base)
        : {};
    const base_ref = typeof bottomBase.ref === "string" ? bottomBase.ref : "";

    return {
      tip_pr_number: tipPr,
      tip_head_branch: tipHead,
      pr_count: chain.length,
      created_by: login,
      prs: prRows,
      tip_updated_at,
      inferChainIndex,
      base_ref,
      ...(hasLineStats ? { inferDiffAdd: sumAdd, inferDiffDel: sumDel } : {})
    };
  });
}
