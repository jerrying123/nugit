/**
 * Alternate screen buffer for a cleaner fullscreen TUI.
 * Disable with NUGIT_NO_FULLSCREEN=1 if your terminal misbehaves.
 */

/**
 * @returns {boolean}
 */
export function isAlternateScreenDisabled() {
  const v = process.env.NUGIT_NO_FULLSCREEN;
  return v === "1" || v === "true";
}

/**
 * @param {import('node:stream').Writable | undefined} stdout
 */
export function enterAlternateScreen(stdout) {
  if (!stdout?.isTTY || isAlternateScreenDisabled()) {
    return;
  }
  stdout.write("\x1b[?1049h\x1b[2J\x1b[H");
}

/**
 * @param {import('node:stream').Writable | undefined} stdout
 */
export function leaveAlternateScreen(stdout) {
  if (!stdout?.isTTY || isAlternateScreenDisabled()) {
    return;
  }
  stdout.write("\x1b[?1049l");
}

/**
 * Erase and home the cursor on the TTY Ink uses (stdout). Use before mounting a new Ink tree
 * so a previous fullscreen app does not leave ghost lines (e.g. shell footer over stack picker).
 *
 * @param {import('node:stream').Writable} [out] defaults to process.stdout
 */
export function clearInkScreen(out = process.stdout) {
  if (!out?.isTTY || isAlternateScreenDisabled()) {
    return;
  }
  out.write("\x1b[2J\x1b[H");
}
