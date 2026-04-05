import chalk from "chalk";

/**
 * Build ASCII railroad graph lines for the split-pane stack picker left column.
 *
 * Structure (tip-first per stack, dots connected by explicit vertical lines):
 *
 *   main                   ← base_ref label
 *   │
 *   ├─● feat/tip           ← fork row: tip PR (selected: yellow, others: dim)
 *   │ │                    ← connecting line between consecutive PR nodes
 *   │ ● feat/base          ← cont row: bottom PR
 *   │
 *   ├─◯ feat/b-tip         ← another stack (dim)
 *   └─◯ feat/c             ← last stack (dim)
 *
 * The branch `│` connector at col 3 runs through all PR nodes of the same
 * stack so dots appear visually linked. The trunk `│` at col 1 connects
 * stacks back to the base branch.
 *
 * @param {Array<{
 *   tip_pr_number: number,
 *   tip_head_branch?: string,
 *   pr_count?: number,
 *   base_ref?: string,
 *   prs?: Array<{ pr_number: number, head_branch?: string, title?: string }>
 * }>} stacks
 * @param {number} selectedIndex  cursor (0-based into stacks)
 * @param {number} paneW          total character width of the left column
 * @param {number} paneH          total character height (rows) available
 * @returns {string[]}            exactly paneH lines
 */
export function buildSplitGraphPane(stacks, selectedIndex, paneW, paneH) {
  if (!stacks.length) {
    return Array.from({ length: paneH }, () => "");
  }

  const n = stacks.length;
  const baseRef = (stacks[0]?.base_ref || "main").slice(0, paneW - 2);

  /** @type {string[]} */
  const rows = [];

  // Header: base branch label + initial trunk
  rows.push(chalk.dim.gray(` ${baseRef}`));
  rows.push(chalk.dim.gray(" │"));

  // Available rows for all stacks (min 3 per stack for fork+conn+node)
  const available = Math.max(n * 3, paneH - 2);
  const rowsPerStack = Math.max(3, Math.floor(available / n));

  const labelW = Math.max(4, paneW - 6);

  for (let si = 0; si < n; si++) {
    const stack = stacks[si];
    const sel = si === selectedIndex;
    const isLast = si === n - 1;

    // PRs ordered tip-first (tip = highest = top of branch in graph)
    const rawPrs = Array.isArray(stack.prs) && stack.prs.length > 0
      ? [...stack.prs].reverse()
      : [{ pr_number: stack.tip_pr_number, head_branch: stack.tip_head_branch }];

    const forkPrefix = isLast ? " └─" : " ├─"; // 3 chars; node lands at col 3
    const trunkCont  = isLast ? "   " : " │ "; // 3 chars; keeps trunk + branch lane aligned

    // Color helpers
    const nodeChar   = sel ? chalk.yellow("●") : chalk.dim.gray("○");
    const connChar   = sel ? chalk.yellow("│") : chalk.dim.gray("│");
    const forkCol    = sel ? chalk.yellow      : chalk.dim.gray;
    const labelCol   = sel ? chalk.yellowBright : chalk.dim.gray;

    /** @param {number} idx index into reversed prs array */
    const getLabel = (idx) => {
      const pr = rawPrs[idx];
      if (!pr) return "";
      const name = typeof pr.head_branch === "string" && pr.head_branch
        ? pr.head_branch
        : `#${pr.pr_number}`;
      return name.slice(0, labelW);
    };

    let pushed = 0; // rows pushed for this stack

    // Fork row (tip PR)
    if (rows.length < paneH) {
      rows.push(forkCol(forkPrefix) + nodeChar + " " + labelCol(getLabel(0)));
      pushed++;
    }

    // Additional PR nodes, each preceded by an explicit connecting line
    let prIdx = 1;
    while (prIdx < rawPrs.length && pushed < rowsPerStack - 1 && rows.length < paneH) {
      // Connecting vertical line between previous node and this one
      if (pushed < rowsPerStack - 1 && rows.length < paneH) {
        rows.push(chalk.dim.gray(trunkCont) + connChar);
        pushed++;
      }
      // PR node
      if (pushed < rowsPerStack && rows.length < paneH) {
        const nd = sel ? chalk.yellow("●") : chalk.dim.gray("○");
        rows.push(chalk.dim.gray(trunkCont) + nd + " " + labelCol(getLabel(prIdx)));
        pushed++;
        prIdx++;
      }
    }

    // Padding rows: trunk continues between stacks; last stack pads with empty
    while (pushed < rowsPerStack && rows.length < paneH) {
      rows.push(isLast ? "" : chalk.dim.gray(" │"));
      pushed++;
    }
  }

  // Fill remaining rows to exactly paneH
  while (rows.length < paneH) rows.push("");
  return rows.slice(0, paneH);
}
