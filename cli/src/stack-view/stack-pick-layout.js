/**
 * Stack picker layout derived from the TTY width.
 *
 * Previously `Math.max(40, cols - 4)` forced a minimum content width **wider than the
 * terminal** when `stdout.columns < 44`. Ink then reflowed on every j/k render, so the
 * title appeared to flash. Moving the cursor also changes which row has bordered Boxes
 * (padding), which can shift total height slightly. A shared large `minHeight` on every card
 * was avoided—it caused huge empty gaps between stacks in typical terminals.
 * Ink `Static` is not used for the title: it only renders newly appended `items` by length,
 * so a fixed single-item header would disappear after the first frame.
 *
 * @param {number | undefined} stdoutColumns
 * @returns {{ cols: number, innerW: number }}
 */
export function stackPickTerminalLayout(stdoutColumns) {
  const cols = Math.max(20, stdoutColumns ?? 80);
  const innerW = Math.max(16, cols - 4);
  return { cols, innerW };
}
