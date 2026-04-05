import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Box, Text, useApp, useInput, useStdout } from "ink";
import chalk from "chalk";
import { buildPickerVisibleStacks, pickViewingHighlightIndex } from "./stack-pick-sort.js";
import { buildPickStackOverviewLines } from "./stack-pick-graph.js";
import { buildStackBranchGraphLines, discoveryPrsToGraphRows } from "./stack-branch-graph.js";
import { stackPickTerminalLayout } from "./stack-pick-layout.js";

const PICKER_GRAPH_MAX = 12;

/**
 * @param {object} props
 * @param {{ tip_pr_number: number, tip_head_branch: string, pr_count: number, created_by: string, prs: { pr_number: number, title?: string, head_branch?: string }[], tip_updated_at?: string, inferChainIndex?: number, inferDiffAdd?: number, inferDiffDel?: number, picker_merged_stack?: boolean }[]} props.stacks
 * @param {(stack: (typeof props.stacks)[0] | null) => void} props.onPick
 * @param {string} [props.title]
 * @param {() => void} [props.onRequestBack] Backspace: return to repo picker (infer flow only)
 * @param {boolean} [props.escapeToRepo] when true with onRequestBack, Esc and q also go to repo (repo-picker loop)
 * @param {number | null | undefined} [props.viewingTipPrNumber] tip PR# of the stack currently open in the viewer
 * @param {string | null | undefined} [props.viewingHeadRef] tip branch ref for matching inferred / discovery rows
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
    // Only snap when switching tabs or viewer match context — not on every stacks[] identity churn (would break j/k).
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

  const sectionLabel =
    pickerSection === "open"
      ? chalk.green("Open stacks")
      : chalk.gray.dim("Merged / closed (tip PR not open)");
  const backHint =
    onRequestBack && escapeToRepo
      ? " · Esc/Backspace/q: repo list"
      : onRequestBack
        ? " · Backspace: repo list · Esc/q: cancel"
        : " · Esc/q: cancel";
  const hintLine = `${sectionLabel}${chalk.reset("")} · Tab: switch · Showing ${visible.length} of ${activeRows.length} in tab (${openRows.length} open / ${closedRows.length} merged) · j/k · 1-9 · Enter${backHint}`;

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
        if (sec === "open") {
          return closedRows.length > 0 ? "closed" : "open";
        }
        return openRows.length > 0 ? "open" : "closed";
      });
      return;
    }
    if (input === "j" || key.downArrow) {
      setCursor((c) => {
        const vis = visibleRef.current;
        const max = Math.max(0, vis.length - 1);
        return Math.min(c + 1, max);
      });
      return;
    }
    if (input === "k" || key.upArrow) {
      setCursor((c) => Math.max(c - 1, 0));
      return;
    }
    if (/^[1-9]$/.test(input)) {
      const n = Number.parseInt(input, 10) - 1;
      const vis = visibleRef.current;
      if (n < vis.length) {
        onPick(vis[n] ?? null);
        exit();
      }
      return;
    }
    if (key.return || input === " ") {
      const vis = visibleRef.current;
      if (vis.length === 0) {
        return;
      }
      const i = Math.min(Math.max(0, safeRef.current), vis.length - 1);
      onPick(vis[i] ?? null);
      exit();
    }
  });

  const overview = buildPickStackOverviewLines(visible, safe, innerW, viewingTipPrNumber, viewingHeadRef, stacks);

  const emptyTab =
    visible.length === 0
      ? React.createElement(
          Text,
          { color: "gray", dimColor: true },
          "No stacks in this tab — press Tab to switch."
        )
      : null;

  return React.createElement(
    Box,
    { flexDirection: "column", padding: 1, width: cols },
    React.createElement(Text, { color: "cyan", bold: true }, title),
    React.createElement(Text, { color: "gray" }, hintLine),
    React.createElement(
      Box,
      { flexDirection: "column", marginY: 1, width: cols },
      ...overview.map((ln, i) => React.createElement(Text, { key: `ov-${i}` }, ln))
    ),
    emptyTab,
    ...visible.map((s, i) => {
      const sel = i === safe;
      const isViewing = viewingHighlightIdx >= 0 && i === viewingHighlightIdx;
      const mark = sel ? "\u25b6 " : "  ";
      const inferTag =
        s && typeof s === "object" && (s.inferredOnly || s.inferredFromViewerDoc)
          ? chalk.dim(" (inferred)")
          : "";
      const head =
        chalk.white(mark) +
        chalk.yellow("[" + (i + 1) + "]") +
        " " +
        (sel ? chalk.yellowBright("tip #" + s.tip_pr_number) : chalk.white("tip #" + s.tip_pr_number)) +
        inferTag;
      const graphRows = discoveryPrsToGraphRows(s);
      const tipIdx = graphRows.length ? graphRows.length - 1 : 0;
      const graphW = Math.max(10, innerW - 4);
      const graphMuted = !sel && !isViewing;
      const graphLines =
        graphRows.length === 0
          ? []
          : buildStackBranchGraphLines(graphRows, tipIdx, PICKER_GRAPH_MAX, graphW, {
              muted: graphMuted,
              fullBranchNames: true
            });

      /** @type {import('react').ReactNode[]} */
      const diffBlock =
        typeof s.inferDiffAdd === "number" || typeof s.inferDiffDel === "number"
          ? [
              React.createElement(
                Text,
                { key: "diff", color: sel ? "white" : "gray" },
                `${chalk.dim("Lines: ")}${chalk.green("+" + (s.inferDiffAdd ?? 0))} ${chalk.red("-" + (s.inferDiffDel ?? 0))}`
              )
            ]
          : [];

      let core = React.createElement(
        Box,
        { flexDirection: "column" },
        React.createElement(Text, { key: "head" }, head),
        React.createElement(Text, { key: "pc", color: sel ? "white" : "gray" }, `PR count: ${s.pr_count}`),
        ...diffBlock,
        React.createElement(Text, { key: "br", color: sel ? "cyan" : "gray" }, `branch ${s.tip_head_branch}`),
        React.createElement(Text, { key: "by", color: "gray" }, `by ${s.created_by}`),
        React.createElement(Text, { key: "lbl", color: sel ? "white" : "gray", dimColor: !sel }, "Branch"),
        ...graphLines.map((ln, gi) => React.createElement(Text, { key: `br-${gi}` }, ln))
      );

      if (isViewing) {
        core = React.createElement(
          Box,
          {
            borderStyle: "round",
            borderColor: "cyan",
            paddingLeft: 1,
            paddingRight: 1,
            paddingTop: 1,
            paddingBottom: 1,
            flexDirection: "column"
          },
          React.createElement(Text, { key: "open", color: "cyan" }, "  Open in viewer"),
          core
        );
      }

      if (sel) {
        core = React.createElement(
          Box,
          {
            borderStyle: "round",
            borderColor: "yellow",
            paddingLeft: 1,
            paddingRight: 1,
            paddingTop: 1,
            paddingBottom: 1,
            flexDirection: "column"
          },
          core
        );
      }

      return React.createElement(
        Box,
        {
          key: String(s.tip_pr_number) + "-" + i,
          flexDirection: "column",
          marginBottom: 1
        },
        core
      );
    })
  );
}
