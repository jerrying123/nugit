import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Box, Text, useApp, useInput, useStdout } from "ink";
import chalk from "chalk";
import { buildPickerVisibleStacks, pickViewingHighlightIndex } from "./stack-pick-sort.js";
import { buildSplitGraphPane } from "./stack-picker-graph-pane.js";
import { stackPickTerminalLayout } from "./stack-pick-layout.js";

/** Minimum terminal width to show the split-pane graph; narrower terminals fall back to text list. */
const SPLIT_MIN_COLS = 64;
const GRAPH_W = 30;

// ─── Visual design constants ──────────────────────────────────────────────────
// Cursor (hover) box: round yellow border.
// Viewing (open in viewer) box: round cyan border, nested inside cursor box
// when they are the same item — creating a concentric inset effect.
// Default text: white (not gray) so content is legible at a glance.
// Dim / secondary metadata: dimColor true (author, hint lines).
// ─────────────────────────────────────────────────────────────────────────────

/**
 * @param {object} props
 * @param {{ tip_pr_number: number, tip_head_branch: string, pr_count: number, created_by: string, prs: { pr_number: number, title?: string, head_branch?: string }[], tip_updated_at?: string, inferChainIndex?: number, inferDiffAdd?: number, inferDiffDel?: number, picker_merged_stack?: boolean, base_ref?: string }[]} props.stacks
 * @param {(stack: (typeof props.stacks)[0] | null) => void} props.onPick
 * @param {string} [props.title]
 * @param {() => void} [props.onRequestBack]
 * @param {boolean} [props.escapeToRepo]
 * @param {number | null | undefined} [props.viewingTipPrNumber]
 * @param {string | null | undefined} [props.viewingHeadRef]
 */
export function StackPickInk({
  stacks,
  onPick,
  title = "Choose stack to view",
  onRequestBack,
  escapeToRepo = false,
  viewingTipPrNumber,
  viewingHeadRef
}) {
  const { exit } = useApp();
  const { stdout } = useStdout();
  const { cols, innerW } = stackPickTerminalLayout(stdout?.columns);
  const ttyRows = stdout?.rows ?? 24;

  const openRows = useMemo(
    () => stacks.filter((s) => s && typeof s === "object" && s.picker_merged_stack !== true),
    [stacks]
  );
  const closedRows = useMemo(
    () => stacks.filter((s) => s && typeof s === "object" && s.picker_merged_stack === true),
    [stacks]
  );

  const [pickerSection, setPickerSection] = useState(() =>
    openRows.length > 0 ? "open" : "closed"
  );

  const activeRows = useMemo(
    () => (pickerSection === "open" ? openRows : closedRows),
    [pickerSection, openRows, closedRows]
  );

  const visible = useMemo(
    () => buildPickerVisibleStacks(activeRows, { viewingTipPrNumber, viewingHeadRef }),
    [activeRows, viewingTipPrNumber, viewingHeadRef]
  );

  const [cursor, setCursor] = useState(0);
  const [scrollOffset, setScrollOffset] = useState(0);

  const stacksRef = useRef(stacks);
  stacksRef.current = stacks;

  useLayoutEffect(() => {
    const all = stacksRef.current;
    const openR = all.filter((s) => s && typeof s === "object" && s.picker_merged_stack !== true);
    const closedR = all.filter((s) => s && typeof s === "object" && s.picker_merged_stack === true);
    const act = pickerSection === "open" ? openR : closedR;
    const vis = buildPickerVisibleStacks(act, { viewingTipPrNumber, viewingHeadRef });
    const hi = pickViewingHighlightIndex(vis, viewingTipPrNumber, viewingHeadRef, all);
    setCursor(hi >= 0 ? hi : 0);
  }, [pickerSection, viewingTipPrNumber, viewingHeadRef]);

  const visibleRef = useRef(visible);
  visibleRef.current = visible;

  const safe = visible.length ? Math.min(cursor, visible.length - 1) : 0;
  const safeRef = useRef(safe);
  safeRef.current = safe;

  const viewingHighlightIdx = useMemo(
    () => pickViewingHighlightIndex(visible, viewingTipPrNumber, viewingHeadRef, stacks),
    [visible, viewingTipPrNumber, viewingHeadRef, stacks]
  );

  // Virtualized list window: render only items that fit in current terminal height.
  const useSplitPane = cols >= SPLIT_MIN_COLS && visible.length > 0;
  const paneH = Math.max(4, ttyRows - 4);
  const estimatedCardRows = useSplitPane ? 6 : 5;
  const reserveRows = useSplitPane ? 2 : 3;
  const maxVisibleItems = Math.max(
    1,
    Math.min(visible.length, Math.floor(Math.max(1, paneH - reserveRows) / estimatedCardRows))
  );

  useLayoutEffect(() => {
    // Keep offset valid when list size or viewport size changes.
    setScrollOffset((off) => Math.max(0, Math.min(off, Math.max(0, visible.length - maxVisibleItems))));
  }, [visible.length, maxVisibleItems, pickerSection]);

  useLayoutEffect(() => {
    // Keep cursor inside the virtual viewport.
    setScrollOffset((off) => {
      if (safe < off) return safe;
      if (safe >= off + maxVisibleItems) return safe - maxVisibleItems + 1;
      return off;
    });
  }, [safe, maxVisibleItems]);

  const windowStart = Math.max(0, Math.min(scrollOffset, Math.max(0, visible.length - maxVisibleItems)));
  const windowEnd = Math.min(visible.length, windowStart + maxVisibleItems);
  const windowedVisible = visible.slice(windowStart, windowEnd);
  const safeWindowIndex = Math.max(0, Math.min(windowedVisible.length - 1, safe - windowStart));

  const sectionLabel =
    pickerSection === "open"
      ? chalk.green("Open stacks")
      : chalk.dim("Merged / closed");
  const backHint =
    onRequestBack && escapeToRepo
      ? " · Esc/Backspace/q: repo list"
      : onRequestBack
        ? " · Backspace: back · Esc/q: cancel"
        : " · Esc/q: cancel";
  const hintLine = `${sectionLabel}${chalk.reset("")} · Tab · j/k · 1-9 · Enter${backHint}`;
  const windowHint =
    visible.length > maxVisibleItems
      ? chalk.dim(`Showing ${windowStart + 1}-${windowEnd} of ${visible.length}`)
      : "";

  useInput((input, key) => {
    const backKey = key.backspace || key.delete || input === "\x7f" || input === "\b";
    if (backKey && onRequestBack) {
      onRequestBack();
      exit();
      return;
    }
    if (input === "q" || key.escape) {
      if (escapeToRepo && onRequestBack) {
        onRequestBack();
      } else {
        onPick(null);
      }
      exit();
      return;
    }
    if (key.tab) {
      setPickerSection((sec) => {
        if (sec === "open") return closedRows.length > 0 ? "closed" : "open";
        return openRows.length > 0 ? "open" : "closed";
      });
      return;
    }
    if (input === "j" || key.downArrow) {
      setCursor((c) => Math.min(c + 1, Math.max(0, visibleRef.current.length - 1)));
      return;
    }
    if (input === "k" || key.upArrow) {
      setCursor((c) => Math.max(c - 1, 0));
      return;
    }
    if (/^[1-9]$/.test(input)) {
      const n = Number.parseInt(input, 10) - 1;
      const idx = windowStart + n;
      if (idx < visibleRef.current.length) {
        onPick(visibleRef.current[idx] ?? null);
        exit();
      }
      return;
    }
    if (key.return || input === " ") {
      const vis = visibleRef.current;
      if (!vis.length) return;
      onPick(vis[Math.min(Math.max(0, safeRef.current), vis.length - 1)] ?? null);
      exit();
    }
  });
  const listW = Math.max(20, innerW - GRAPH_W - 2);

  const emptyTab =
    visible.length === 0
      ? React.createElement(Text, { dimColor: true }, "No stacks in this tab — press Tab to switch.")
      : null;

  if (useSplitPane) {
    const graphLines = buildSplitGraphPane(windowedVisible, safeWindowIndex, GRAPH_W, paneH);

    return React.createElement(
      Box,
      { flexDirection: "column", width: cols },
      React.createElement(Text, { color: "cyan", bold: true }, title),
      React.createElement(Text, { dimColor: true }, hintLine),
      React.createElement(
        Box,
        { flexDirection: "row", marginTop: 1 },
        // Left: graph pane
        React.createElement(
          Box,
          { flexDirection: "column", width: GRAPH_W, flexShrink: 0 },
          ...graphLines.map((ln, i) => React.createElement(Text, { key: `gp-${i}` }, ln))
        ),
        // Right: stack list with bordered cards
        React.createElement(
          Box,
          { flexDirection: "column", flexGrow: 1, width: listW },
          windowHint ? React.createElement(Text, { dimColor: true }, windowHint) : null,
          emptyTab,
          ...windowedVisible.map((s, i) => buildStackCard(s, i, {
            displayIndex: windowStart + i,
            sel: i === safeWindowIndex,
            isViewing: viewingHighlightIdx >= 0 && windowStart + i === viewingHighlightIdx,
            listW,
            inferTag: s && (s.inferredOnly || s.inferredFromViewerDoc)
          }))
        )
      )
    );
  }

  // Narrow terminal fallback: full-width stacked cards
  return React.createElement(
    Box,
    { flexDirection: "column", padding: 1, width: cols },
    React.createElement(Text, { color: "cyan", bold: true }, title),
    React.createElement(Text, { dimColor: true }, hintLine),
    windowHint ? React.createElement(Text, { dimColor: true }, windowHint) : null,
    emptyTab,
    ...windowedVisible.map((s, i) => buildStackCard(s, i, {
      displayIndex: windowStart + i,
      sel: i === safeWindowIndex,
      isViewing: viewingHighlightIdx >= 0 && windowStart + i === viewingHighlightIdx,
      listW: innerW - 4,
      inferTag: s && (s.inferredOnly || s.inferredFromViewerDoc)
    }))
  );
}

// ─── Stack card builder ───────────────────────────────────────────────────────

/**
 * Build a single stack entry with optional bordered boxes.
 *
 * Visual states:
 *  - Cursor (hover):      round yellow border (selector box)
 *  - Viewing (in viewer): round cyan border (viewing indicator box)
 *  - Both (same item):    yellow outer + cyan inner — concentric inset effect
 *  - Plain (neither):     no border, white text
 *
 * @param {object} s stack row
 * @param {number} i index
 * @param {{ displayIndex: number, sel: boolean, isViewing: boolean, listW: number, inferTag: any }} opts
 */
function buildStackCard(s, i, { displayIndex, sel, isViewing, listW }) {
  const mark = sel ? "▶ " : "  ";
  const maxLabelW = Math.max(8, listW - 6);

  const inferred = s && (s.inferredOnly || s.inferredFromViewerDoc);
  const inferSuffix = inferred ? chalk.dim(" *") : "";

  const pcLabel = `${s.pr_count ?? 1} PR${(s.pr_count ?? 1) === 1 ? "" : "s"}`;
  const diffPart =
    typeof s.inferDiffAdd === "number"
      ? ` ${chalk.green("+" + s.inferDiffAdd)} ${chalk.red("-" + (s.inferDiffDel ?? 0))}`
      : "";

  // Header: marker + index + tip PR number + PR count
  const headerColor = sel ? "yellow" : isViewing ? "cyan" : "white";
  const header = React.createElement(
    Text,
    { color: headerColor, bold: sel },
    `${mark}[${displayIndex + 1}] #${s.tip_pr_number}`,
    inferSuffix,
    ` · ${pcLabel}`,
    diffPart
  );

  // Per-PR branch name lines (tip → base)
  const prLines = Array.isArray(s.prs) && s.prs.length > 0
    ? [...s.prs].reverse()
    : [{ pr_number: s.tip_pr_number, head_branch: s.tip_head_branch }];

  const prNameNodes = prLines.map((pr, j) => {
    const name = typeof pr.head_branch === "string" && pr.head_branch
      ? pr.head_branch
      : `#${pr.pr_number}`;
    const truncated = name.slice(0, maxLabelW);
    return React.createElement(
      Text,
      { key: `pr-${j}`, color: sel ? "yellow" : isViewing ? "cyan" : "white" },
      `   ${truncated}`
    );
  });

  // Author line (dim / secondary)
  const authorNode = s.created_by
    ? React.createElement(
        Text,
        { key: "author", dimColor: true },
        `   by ${s.created_by}`
      )
    : null;

  // Content box (no border here — borders are added as wrappers below)
  let content = React.createElement(
    Box,
    { flexDirection: "column", paddingX: 1 },
    header,
    ...prNameNodes,
    authorNode
  );

  // Apply viewing indicator (cyan) box — inner
  if (isViewing) {
    content = React.createElement(
      Box,
      { borderStyle: "round", borderColor: "cyan", flexDirection: "column" },
      content
    );
  }

  // Apply cursor (selector) box — outer yellow; wraps the cyan box when both active
  if (sel) {
    content = React.createElement(
      Box,
      { borderStyle: "round", borderColor: "yellow", flexDirection: "column" },
      content
    );
  }

  return React.createElement(
    Box,
    { key: `${s.tip_pr_number}-${i}`, flexDirection: "column", marginBottom: 1 },
    content
  );
}
