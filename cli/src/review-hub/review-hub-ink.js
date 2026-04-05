import React, { useEffect, useMemo, useRef, useState } from "react";
import { Box, Text, useApp, useInput, useStdout } from "ink";
import { parseSgrMouse, enableSgrMouse, disableSgrMouse, isWheelUp, isWheelDown } from "../stack-view/sgr-mouse.js";

const VIEWPORT_ROWS = 14;

/**
 * @typedef {{ kind: "header"; text: string }} HubHeader
 * @typedef {{ kind: "repo"; fullName: string; pending: number; subtitle?: string }} HubRepo
 * @typedef {HubHeader | HubRepo} HubLine
 */

/**
 * @param {object} props
 * @param {HubLine[]} props.lines
 * @param {(fullName: string) => void} props.onPickRepo
 * @param {() => void} [props.onBack] Called when user presses Backspace/Esc to go back
 */
export function ReviewHubInk({ lines, onPickRepo, onBack }) {
  const { exit } = useApp();
  const { stdout } = useStdout();
  /** @type {React.MutableRefObject<{ firstListRow: number, viewStart: number, slice: HubLine[] } | null>} */
  const layoutRef = useRef(null);
  /** @type {React.MutableRefObject<{ t: number, lineIdx: number } | null>} */
  const lastClickRef = useRef(null);

  useEffect(() => {
    enableSgrMouse(stdout);
    return () => disableSgrMouse(stdout);
  }, [stdout]);

  const repoIndices = useMemo(
    () => lines.map((l, i) => (l.kind === "repo" ? i : -1)).filter((i) => i >= 0),
    [lines]
  );

  const [rpos, setRpos] = useState(0);
  const safeRpos = repoIndices.length === 0 ? 0 : Math.min(rpos, repoIndices.length - 1);
  const idx = repoIndices.length ? repoIndices[safeRpos] : 0;

  const total = lines.length;
  const viewStart =
    total <= VIEWPORT_ROWS
      ? 0
      : Math.max(0, Math.min(idx - Math.floor(VIEWPORT_ROWS / 2), total - VIEWPORT_ROWS));
  const slice = lines.slice(viewStart, viewStart + VIEWPORT_ROWS);

  useInput((input, key) => {
    const mouse = parseSgrMouse(input);
    if (mouse) {
      const L = layoutRef.current;
      if (!L) {
        return;
      }
      const { row, col, button, release } = mouse;
      if (col < 2) {
        return;
      }
      if (isWheelUp(button) || isWheelDown(button)) {
        const down = isWheelDown(button);
        if (repoIndices.length) {
          if (down) {
            setRpos((p) => Math.min(p + 1, repoIndices.length - 1));
          } else {
            setRpos((p) => Math.max(p - 1, 0));
          }
        }
        return;
      }
      if (release) {
        return;
      }
      const local = row - L.firstListRow;
      if (local >= 0 && local < L.slice.length) {
        const i = L.viewStart + local;
        const line = lines[i];
        if (line && line.kind === "repo") {
          const ri = repoIndices.indexOf(i);
          if (ri >= 0) {
            setRpos(ri);
            const now = Date.now();
            const prev = lastClickRef.current;
            const dbl = prev && prev.lineIdx === i && now - prev.t < 480;
            lastClickRef.current = { t: now, lineIdx: i };
            if (dbl) {
              onPickRepo(line.fullName);
              exit();
            }
          }
        }
      }
      return;
    }

    const backKey = key.backspace || key.delete || input === "\x7f" || input === "\b";
    if (input === "q" || key.escape || backKey) {
      onBack?.();
      exit();
      return;
    }
    if (/^[1-9]$/.test(input) && repoIndices.length) {
      const n = Number.parseInt(input, 10) - 1;
      if (n < repoIndices.length) {
        const lineIdx = repoIndices[n];
        const line = lines[lineIdx];
        if (line && line.kind === "repo") {
          onPickRepo(line.fullName);
          exit();
        }
      }
      return;
    }
    if (input === "j" || key.downArrow) {
      if (repoIndices.length) {
        setRpos((p) => Math.min(p + 1, repoIndices.length - 1));
      }
      return;
    }
    if (input === "k" || key.upArrow) {
      setRpos((p) => Math.max(p - 1, 0));
      return;
    }
    if (key.return || input === " ") {
      const line = lines[idx];
      if (line && line.kind === "repo") {
        onPickRepo(line.fullName);
        exit();
      }
    }
  });

  const status =
    total > VIEWPORT_ROWS
      ? `Lines ${viewStart + 1}–${Math.min(viewStart + VIEWPORT_ROWS, total)} of ${total} · repo ${safeRpos + 1}/${repoIndices.length}`
      : repoIndices.length
        ? `Repo ${safeRpos + 1}/${repoIndices.length}`
        : "";

  const rendered = slice.map((line, localI) => {
    const i = viewStart + localI;
    if (line.kind === "header") {
      return React.createElement(Text, { key: `h-${i}`, color: "magenta", bold: true }, line.text);
    }
    const mark = i === idx ? "▶ " : "  ";
    const pend = line.pending > 0 ? ` · ${line.pending} review request(s)` : "";
    const hot = line.pending > 0;
    return React.createElement(
      Text,
      {
        key: `r-${i}`,
        color: hot ? "yellow" : "white",
        bold: hot
      },
      `${mark}${line.fullName}${pend}`
    );
  });

  const firstListRow = status ? 4 : 3;
  layoutRef.current = { firstListRow, viewStart, slice };

  return React.createElement(
    Box,
    { flexDirection: "column", padding: 1 },
    React.createElement(Text, { color: "cyan", bold: true }, "nugit review — repositories"),
    React.createElement(Text, { dimColor: true }, "j/k · 1-9 open · Enter/Space · click · wheel · Backspace/q back"),
    status ? React.createElement(Text, { dimColor: true }, status) : null,
    ...rendered
  );
}
