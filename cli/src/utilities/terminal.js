/**
 * Terminal I/O helpers for the nugit TUI.
 * Disable alternate screen with NUGIT_NO_FULLSCREEN=1 if your terminal misbehaves.
 */

export function isAlternateScreenDisabled() {
  const v = process.env.NUGIT_NO_FULLSCREEN;
  return v === "1" || v === "true";
}

/** @param {import('node:stream').Writable | undefined} stdout */
export function enterAlternateScreen(stdout) {
  if (!stdout?.isTTY || isAlternateScreenDisabled()) return;
  stdout.write("\x1b[?1049h\x1b[2J\x1b[H");
}

/** @param {import('node:stream').Writable | undefined} stdout */
export function leaveAlternateScreen(stdout) {
  if (!stdout?.isTTY || isAlternateScreenDisabled()) return;
  stdout.write("\x1b[?1049l");
}

/**
 * Erase and home the cursor. Call before mounting a new Ink tree so previous
 * content doesn't leave ghost lines.
 * @param {import('node:stream').Writable} [out]
 */
export function clearInkScreen(out = process.stdout) {
  if (!out?.isTTY || isAlternateScreenDisabled()) return;
  out.write("\x1b[2J\x1b[H");
}
