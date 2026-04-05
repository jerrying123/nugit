/**
 * xterm SGR mouse protocol (CSI ?1006 h).
 * Sequence: ESC [ < Pb ; Px ; Py M  (press) or m (release)
 * Px = column (1-based), Py = row (1-based).
 * @see https://invisible-island.net/xterm/ctlseqs/ctlseqs.html
 */

const SGR_MOUSE_RE = /^\x1b\[<(\d+);(\d+);(\d+)([Mm])$/;

/**
 * @param {string} input
 * @returns {{ button: number, col: number, row: number, release: boolean } | null}
 */
export function parseSgrMouse(input) {
  if (typeof input !== "string" || !input.startsWith("\x1b[<")) {
    return null;
  }
  const m = SGR_MOUSE_RE.exec(input);
  if (!m) {
    return null;
  }
  const button = Number.parseInt(m[1], 10);
  const col = Number.parseInt(m[2], 10);
  const row = Number.parseInt(m[3], 10);
  const release = m[4] === "m";
  return { button, col, row, release };
}

/** Wheel (motion bit 32 may be set by some terminals). */
export function isWheelUp(btn) {
  return (btn & ~32) === 64;
}

export function isWheelDown(btn) {
  return (btn & ~32) === 65;
}

/**
 * @param {import('node:stream').Writable} stdout
 */
export function enableSgrMouse(stdout) {
  if (!stdout?.isTTY) {
    return;
  }
  stdout.write("\x1b[?1000h\x1b[?1002h\x1b[?1006h");
}

/**
 * @param {import('node:stream').Writable} stdout
 */
export function disableSgrMouse(stdout) {
  if (!stdout?.isTTY) {
    return;
  }
  stdout.write("\x1b[?1006l\x1b[?1002l\x1b[?1000l");
}
