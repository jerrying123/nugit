import chalk from "chalk";

/**
 * Compact ASCII “git graph” for stacked PRs (linear chain), aligned with row index.
 * Tip is drawn first (top); base last (bottom). Selection uses a filled node + branch tint.
 *
 * @param {Array<{ entry: { pr_number: number }, pull?: unknown }>} rows
 * @param {number} selectedIndex
 * @param {number} maxLines
 * @param {number} w
 * @param {{ muted?: boolean, fullBranchNames?: boolean }} [opts] muted = dim stack-picker cards; fullBranchNames = no ellipsis (stack picker)
 * @returns {string[]}
 */
export function buildStackBranchGraphLines(rows, selectedIndex, maxLines, w, opts) {
  const muted = opts?.muted === true;
  const fullBranchNames = opts?.fullBranchNames === true;
  const n = rows.length;
  if (n === 0) return [];

  const labels = rows.map((r) => {
    const pull = r.pull && typeof r.pull === "object" ? /** @type {Record<string, unknown>} */ (r.pull) : {};
    const head = pull.head && typeof pull.head === "object" ? /** @type {Record<string, unknown>} */ (pull.head) : {};
    const href = typeof head.ref === "string" ? head.ref : "";
    const refLabel = fullBranchNames ? href : href.length > 10 ? `${href.slice(0, 9)}\u2026` : href;
    return { pr: r.entry.pr_number, ref: refLabel };
  });

  /** @type {string[]} */
  const out = [];
  const tailChalk = muted ? (/** @param {string} s */ (s) => chalk.gray.dim(s)) : chalk.white;

  for (let i = n - 1; i >= 0; i--) {
    const sel = !muted && i === selectedIndex;
    const node = muted
      ? chalk.gray.dim("\u25cb")
      : sel
        ? chalk.yellow("\u25cf")
        : chalk.gray("\u25cb");
    /** @type {string} */
    let prefix;
    if (i === n - 1) {
      if (n === 1) {
        prefix = "  ";
      } else if (muted) {
        prefix = chalk.gray("\u2502 ");
      } else {
        prefix = sel ? chalk.yellow("\u2502 ") : chalk.gray("\u2502 ");
      }
    } else if (i === 0) {
      prefix = muted ? chalk.gray("\u2514\u2500") : sel ? chalk.yellow("\u2514\u2500") : chalk.gray("\u2514\u2500");
    } else {
      prefix = muted ? chalk.gray("\u2502 ") : sel ? chalk.yellow("\u2502 ") : chalk.gray("\u2502 ");
    }
    const prefixPlain = stripAnsi(prefix).length;
    const nodePlain = stripAnsi(node).length;
    const budget = Math.max(4, w - prefixPlain - nodePlain - 1);
    const tailPlain = `#${labels[i].pr}${labels[i].ref ? " " + labels[i].ref : ""}`;
    const tailOut = fullBranchNames ? tailPlain : truncPlain(tailPlain, budget);
    const line = `${prefix}${node} ${tailChalk(tailOut)}`;
    out.push(line);
    if (out.length >= maxLines) break;
  }

  return out;
}

/**
 * Map a discovery stack’s `prs` (position-sorted, base → tip) to rows for {@link buildStackBranchGraphLines}.
 *
 * @param {{ prs?: { pr_number: number, head_branch?: string }[] }} stack
 * @returns {Array<{ entry: { pr_number: number }, pull: { head: { ref: string } } }>}
 */
export function discoveryPrsToGraphRows(stack) {
  const prs = stack && Array.isArray(stack.prs) ? stack.prs : [];
  return prs.map((p) => ({
    entry: { pr_number: p.pr_number },
    pull: { head: { ref: typeof p.head_branch === "string" ? p.head_branch : "" } }
  }));
}

/**
 * @param {string} s
 */
function stripAnsi(s) {
  return s.replace(/\x1b\[[0-9;]*m/g, "");
}

/**
 * @param {string} s
 * @param {number} w
 */
function truncPlain(s, w) {
  if (s.length <= w) return s;
  return s.slice(0, Math.max(0, w - 1)) + "\u2026";
}
