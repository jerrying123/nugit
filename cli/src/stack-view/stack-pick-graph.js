import chalk from "chalk";
import { hasPickerViewingContext, pickViewingHighlightIndex } from "./stack-pick-sort.js";

/**
 * Overview row: nodes for up to 10 stacks; cursor column in yellow; open-in-viewer in cyan (when set).
 * @param {{ tip_pr_number: number, tip_head_branch?: string }[]} stacks rows shown (often visible subset)
 * @param {number} selectedIndex cursor (j/k)
 * @param {number} w
 * @param {number | null | undefined} [viewingTipPrNumber]
 * @param {string | null | undefined} [viewingHeadRef] tip branch for matching inferred / discovery rows
 * @param {unknown[] | null | undefined} [matchContextStacks] full picker list for head-ref disambiguation (defaults to `stacks`)
 * @returns {string[]}
 */
export function buildPickStackOverviewLines(
  stacks,
  selectedIndex,
  w,
  viewingTipPrNumber,
  viewingHeadRef,
  matchContextStacks
) {
  const matchCtx = matchContextStacks ?? stacks;
  if (stacks.length === 0) {
    return [];
  }
  const viewingIdx = pickViewingHighlightIndex(stacks, viewingTipPrNumber, viewingHeadRef, matchCtx);
  const n = stacks.length;
  const gap = "   ";
  /** @type {string[]} */
  const out = [];
  const legend = hasPickerViewingContext(viewingTipPrNumber, viewingHeadRef)
    ? "Yellow = cursor · cyan = open in viewer · gray = other"
    : "Top stacks by GitHub PR update time — cursor highlights one chain:";
  out.push(chalk.dim(legend));
  const nodeParts = [];
  for (let i = 0; i < n; i++) {
    const sel = i === selectedIndex;
    const open = viewingIdx >= 0 && i === viewingIdx;
    /** @type {string} */
    let node;
    if (sel) {
      node = chalk.yellow("\u25cf ");
    } else if (open) {
      node = chalk.cyan("\u25cf ");
    } else {
      node = chalk.gray("\u25cb ");
    }
    /** @type {string} */
    let pr;
    if (sel) {
      pr = chalk.yellowBright(`#${stacks[i].tip_pr_number}`);
    } else if (open) {
      pr = chalk.cyan(`#${stacks[i].tip_pr_number}`);
    } else {
      pr = chalk.gray(`#${stacks[i].tip_pr_number}`);
    }
    nodeParts.push(node + pr);
  }
  const line1 = nodeParts.join(gap);
  out.push(line1.length > w ? chalk.dim(truncPlain(stripAnsi(line1), w)) : line1);
  const brParts = [];
  for (let i = 0; i < n; i++) {
    const sel = i === selectedIndex;
    const open = viewingIdx >= 0 && i === viewingIdx;
    const raw = String(stacks[i].tip_head_branch || "").slice(0, 14);
    if (sel) {
      brParts.push(chalk.white(truncPlain(raw, 14)));
    } else if (open) {
      brParts.push(chalk.cyan(truncPlain(raw, 14)));
    } else {
      brParts.push(chalk.gray(truncPlain(raw, 14)));
    }
  }
  const line2 = brParts.join(gap);
  out.push(line2.length > w ? chalk.dim(truncPlain(stripAnsi(line2), w)) : line2);
  return out;
}

/**
 * @param {string} s
 */
function stripAnsi(s) {
  return s.replace(/\x1b\[[0-9;]*m/g, "");
}

/**
 * @param {string} s
 * @param {number} maxW
 */
function truncPlain(s, maxW) {
  if (s.length <= maxW) return s;
  return s.slice(0, Math.max(1, maxW - 1)) + "\u2026";
}
