import React, { useEffect, useState } from "react";
import { Box, Text, render } from "ink";
import { clearInkScreen } from "./terminal-fullscreen.js";

const FRAMES = ["\u280b", "\u2819", "\u2839", "\u2838", "\u283c", "\u2834", "\u2826", "\u2827", "\u2807", "\u280f"];

/**
 * Full-screen loading line with a small terminal spinner (Ink has no Spinner export in v6).
 *
 * @param {string} message
 * @param {() => Promise<void>} work
 */
export async function withStackLoadInkScreen(message, work) {
  clearInkScreen();
  const LoadingLine = () => {
    const [i, setI] = useState(0);
    useEffect(() => {
      const t = setInterval(() => setI((n) => (n + 1) % FRAMES.length), 80);
      return () => clearInterval(t);
    }, []);
    return React.createElement(
      Box,
      { flexDirection: "row", padding: 1 },
      React.createElement(Text, { color: "cyan" }, FRAMES[i]),
      React.createElement(Text, null, ` ${message}`)
    );
  };
  const inst = render(React.createElement(LoadingLine));
  try {
    await new Promise((r) => setImmediate(r));
    await work();
  } finally {
    try {
      inst.unmount();
    } catch {
      /* ignore */
    }
    try {
      inst.clear();
    } catch {
      /* ignore */
    }
  }
}
