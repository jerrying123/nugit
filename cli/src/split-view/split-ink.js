/**
 * SplitInkApp — two-pane TUI for the split workflow.
 *
 * Left pane:   collapsible directory tree. Directories start collapsed.
 *              Single-child-dir chains are smart-compressed (e.g. a/b/c/).
 *              Enter on a dir expands/collapses it. Filenames are color-coded
 *              by numstat (green +, red -, yellow ~, cyan ·) and carry a layer
 *              badge + +N -N counts.
 * Right pane:  inline file preview fetched from git (git show <headRef>:<path>).
 * Header:      title · file count · key hints · layer-count strip.
 * Footer:      per-layer file count summary · confirm prompt.
 *
 * Focus model:
 *   "tree"    →  Enter on file   "preview"
 *   "preview" →  Esc/q           "tree"
 *
 * Keys (tree):
 *   j / ↓        move cursor down
 *   k / ↑        move cursor up
 *   Enter        expand/collapse dir  OR  open/close file preview
 *   0–8          assign highlighted file to layer n
 *   PgUp         increment layer count (max 9)
 *   PgDn         decrement layer count (min 2)
 *   c / y        confirm split
 *   q / Esc      cancel
 *
 * Keys (preview):
 *   j / ↓        scroll down
 *   k / ↑        scroll up
 *   Enter / Esc / q   close preview
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Box, Text, useApp, useInput, useStdout } from "ink";
import chalk from "chalk";
import { gitExec } from "./split-git.js";

const MAX_PREVIEW_LINES = 400;

/** Cycle of chalk color names indexed by layer number. */
const LAYER_COLORS = [
  "cyanBright", "greenBright", "yellowBright", "magentaBright",
  "blueBright", "white", "cyan", "green", "yellow"
];

// ── Collapsible tree data structures ─────────────────────────────────────────

/**
 * @typedef {{ dirs: Map<string, DirNode>, fileFullPaths: string[] }} DirNode
 */

/**
 * Build a nested directory tree from flat file paths (forward-slash separated).
 * @param {string[]} files
 * @returns {DirNode}
 */
function buildDirTree(files) {
  /** @type {DirNode} */
  const root = { dirs: new Map(), fileFullPaths: [] };
  for (const f of files) {
    const parts = f.split("/");
    let cur = root;
    for (let i = 0; i < parts.length - 1; i++) {
      const part = parts[i];
      if (!cur.dirs.has(part)) {
        cur.dirs.set(part, { dirs: new Map(), fileFullPaths: [] });
      }
      cur = /** @type {DirNode} */ (cur.dirs.get(part));
    }
    cur.fileFullPaths.push(f);
  }
  return root;
}

/**
 * @typedef {{
 *   type: "dir",
 *   displayName: string,
 *   key: string,
 *   depth: number,
 *   isExpanded: boolean,
 * } | {
 *   type: "file",
 *   displayName: string,
 *   filePath: string,
 *   depth: number,
 * }} VisibleRow
 */

/**
 * Flatten the tree into visible rows respecting expand/collapse state.
 *
 * Smart compression: a chain of directories where every node has exactly one
 * child directory (and no files at that level) is merged into a single row
 * with a compound display name such as "samples/tree-showcase/data/json/".
 * This keeps the tree readable without requiring many Enter presses to reach
 * a leaf file.
 *
 * @param {DirNode} node
 * @param {Set<string>} expanded  set of expanded dir keys
 * @param {string} keyPrefix      absolute key prefix for the current node
 * @param {number} depth
 * @returns {VisibleRow[]}
 */
function flattenTree(node, expanded, keyPrefix, depth) {
  const rows = /** @type {VisibleRow[]} */ ([]);

  // Directories first, sorted alphabetically.
  const sortedDirs = [...node.dirs.entries()].sort((a, b) => a[0].localeCompare(b[0]));

  for (const [name, dirNode] of sortedDirs) {
    // Smart compression: follow single-child-subdir-only chains.
    let displayName = name;
    let leafNode = dirNode;
    let leafKey = keyPrefix ? `${keyPrefix}/${name}` : name;

    while (leafNode.fileFullPaths.length === 0 && leafNode.dirs.size === 1) {
      const [childName, childNode] = /** @type {[string, DirNode]} */ (
        leafNode.dirs.entries().next().value
      );
      displayName += "/" + childName;
      leafKey += "/" + childName;
      leafNode = childNode;
    }

    const isExpanded = expanded.has(leafKey);
    rows.push({ type: "dir", displayName: displayName + "/", key: leafKey, depth, isExpanded });

    if (isExpanded) {
      for (const row of flattenTree(leafNode, expanded, leafKey, depth + 1)) {
        rows.push(row);
      }
    }
  }

  // Then files, sorted alphabetically by basename.
  const sortedFiles = [...node.fileFullPaths].sort((a, b) => {
    const an = a.split("/").pop() || a;
    const bn = b.split("/").pop() || b;
    return an.localeCompare(bn);
  });

  for (const filePath of sortedFiles) {
    const displayName = filePath.split("/").pop() || filePath;
    rows.push({ type: "file", displayName, filePath, depth });
  }

  return rows;
}

// ── Viewport helper ───────────────────────────────────────────────────────────

/**
 * @template T
 * @param {T[]} items
 * @param {number} cursor
 * @param {number} maxVisible
 * @returns {{ slice: T[], start: number }}
 */
function sliceViewport(items, cursor, maxVisible) {
  const n = items.length;
  if (n === 0) return { slice: [], start: 0 };
  if (n <= maxVisible) return { slice: items, start: 0 };
  const half = Math.floor(maxVisible / 2);
  const start = Math.max(0, Math.min(cursor - half, n - maxVisible));
  return { slice: items.slice(start, start + maxVisible), start };
}

/**
 * @param {string} s
 * @param {number} w
 */
function truncVis(s, w) {
  if (w < 4) return "";
  if (s.length <= w) return s;
  return s.slice(0, w - 1) + "\u2026";
}

// ── Component ─────────────────────────────────────────────────────────────────

/**
 * @param {object} props
 * @param {string[]}                               props.files       changed file paths
 * @param {Map<string, {add: number, del: number}>} props.fileStats  numstat per file
 * @param {string}                                 props.root        git root
 * @param {string}                                 props.headRef     e.g. "origin/feat"
 * @param {{ next: null | Record<string, unknown> }} props.exitPayload
 */
export function SplitInkApp({ files, fileStats, root, headRef, exitPayload }) {
  const { exit } = useApp();
  const { stdout } = useStdout();
  const [cols, setCols] = useState(() => stdout?.columns || 80);
  const [ttyRows, setTtyRows] = useState(() => stdout?.rows || 24);

  useEffect(() => {
    const upd = () => {
      setCols(stdout?.columns || 80);
      setTtyRows(stdout?.rows || 24);
    };
    stdout?.on?.("resize", upd);
    return () => stdout?.off?.("resize", upd);
  }, [stdout]);

  const [focus, setFocus] = useState(/** @type {"tree"|"preview"} */ ("tree"));
  const [layerCount, setLayerCount] = useState(2);
  const [assign, setAssign] = useState(() => {
    /** @type {Record<string, number>} */
    const a = {};
    for (const f of files) a[f] = 0;
    return a;
  });
  const [treeCursor, setTreeCursor] = useState(0);
  // expanded: set of directory keys (compressed path) that are open.
  const [expanded, setExpanded] = useState(() => new Set(/** @type {string[]} */ ([])));
  const [previewLines, setPreviewLines] = useState(/** @type {string[]} */ ([]));
  const [previewPath, setPreviewPath] = useState(/** @type {string | null} */ (null));
  const [previewScroll, setPreviewScroll] = useState(0);
  const [statusMsg, setStatusMsg] = useState(/** @type {string | null} */ (null));
  const statusTimer = useRef(/** @type {ReturnType<typeof setTimeout> | null} */ (null));

  function flashStatus(msg) {
    setStatusMsg(msg);
    if (statusTimer.current) clearTimeout(statusTimer.current);
    statusTimer.current = setTimeout(() => setStatusMsg(null), 1800);
  }

  // Build the collapsible tree and compute visible rows.
  const dirTree = useMemo(() => buildDirTree(files), [files]);
  const visibleRows = useMemo(
    () => flattenTree(dirTree, expanded, "", 0),
    [dirTree, expanded]
  );
  const treeSafe = Math.min(treeCursor, Math.max(0, visibleRows.length - 1));

  // Clamp cursor when rows disappear (e.g. after collapsing a directory).
  useEffect(() => {
    setTreeCursor((c) => Math.min(c, Math.max(0, visibleRows.length - 1)));
  }, [visibleRows.length]);

  // Re-clamp layer assignments when layerCount shrinks.
  useEffect(() => {
    setAssign((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const [f, l] of Object.entries(next)) {
        const clamped = Math.min(layerCount - 1, l);
        if (clamped !== l) { next[f] = clamped; changed = true; }
      }
      return changed ? next : prev;
    });
  }, [layerCount]);

  const byLayer = useMemo(() => {
    /** @type {string[][]} */
    const buckets = Array.from({ length: layerCount }, () => []);
    for (const f of files) {
      const L = Math.min(layerCount - 1, Math.max(0, assign[f] ?? 0));
      buckets[L].push(f);
    }
    return buckets;
  }, [files, assign, layerCount]);

  const byLayerRef = useRef(byLayer);
  byLayerRef.current = byLayer;
  const layerCountRef = useRef(layerCount);
  layerCountRef.current = layerCount;
  const assignRef = useRef(assign);
  assignRef.current = assign;

  function doConfirm() {
    exitPayload.next = {
      type: "confirm",
      layerCount: layerCountRef.current,
      assignment: { ...assignRef.current },
      byLayer: byLayerRef.current
    };
    exit();
  }

  function doCancel() {
    exitPayload.next = { type: "cancel" };
    exit();
  }

  function openPreview(filePath) {
    if (!filePath) return;
    setPreviewScroll(0);
    setPreviewPath(filePath);
    try {
      const content = gitExec(root, ["show", `${headRef}:${filePath}`]);
      setPreviewLines(content.split("\n").slice(0, MAX_PREVIEW_LINES));
    } catch {
      setPreviewLines(["(cannot preview: binary or inaccessible file)"]);
    }
    setFocus("preview");
  }

  function closePreview() {
    setPreviewPath(null);
    setPreviewLines([]);
    setFocus("tree");
  }

  function toggleDir(key) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) { next.delete(key); } else { next.add(key); }
      return next;
    });
  }

  useInput((input, key) => {
    // q always exits the split TUI completely, regardless of focus.
    if (input === "q") { doCancel(); return; }

    if (focus === "preview") {
      const pLen = previewLines.length;
      if (key.return || key.escape) { closePreview(); return; }
      if (input === "j" || key.downArrow) { setPreviewScroll((s) => Math.min(s + 1, Math.max(0, pLen - 1))); return; }
      if (input === "k" || key.upArrow) { setPreviewScroll((s) => Math.max(0, s - 1)); return; }
      return;
    }

    // focus === "tree"
    if (key.escape) { doCancel(); return; }
    if (input === "c" || input === "y") { doConfirm(); return; }

    // PgUp / PgDn adjust layer count.
    if (key.pageUp) { setLayerCount((n) => Math.min(9, n + 1)); return; }
    if (key.pageDown) { setLayerCount((n) => Math.max(2, n - 1)); return; }

    if (input === "j" || key.downArrow) {
      setTreeCursor((c) => Math.min(c + 1, Math.max(0, visibleRows.length - 1)));
      return;
    }
    if (input === "k" || key.upArrow) {
      setTreeCursor((c) => Math.max(c - 1, 0));
      return;
    }
    if (key.return) {
      const row = visibleRows[treeSafe];
      if (!row) return;
      if (row.type === "dir") {
        toggleDir(row.key);
        return;
      }
      // File: toggle preview.
      if (previewPath === row.filePath) { closePreview(); } else { openPreview(row.filePath); }
      return;
    }
    // Digit keys: assign file to layer.
    const d = Number.parseInt(input, 10);
    if (Number.isInteger(d) && d >= 0 && d < layerCountRef.current) {
      const row = visibleRows[treeSafe];
      if (!row) return;
      if (row.type !== "file") { flashStatus("Navigate to a file to assign a layer."); return; }
      setAssign((prev) => ({ ...prev, [row.filePath]: d }));
      flashStatus(`Assigned ${row.displayName} → L${d}`);
    }
  });

  // ── Layout ───────────────────────────────────────────────────────────────────
  const w = Math.max(40, cols);
  const h = Math.max(16, ttyRows);
  const HEADER_H = 4;
  const FOOTER_H = 3;
  const bodyH = Math.max(4, h - HEADER_H - FOOTER_H);
  const leftW = Math.floor(w * 0.42);
  const rightW = Math.max(20, w - leftW - 3);
  const previewOpen = previewPath !== null;

  // ── Tree rendering ───────────────────────────────────────────────────────────
  // Layout per row:
  //   dir : "{marker}{indent}▶/▼ {dimName}"
  //   file: "{marker}{indent}   {coloredName}  {badge}  {+N -N}"
  // indent = "  " × depth; files get an extra "  " to align with dir content.
  const treeDisplay = visibleRows.map((r, i) => {
    const sel = i === treeSafe;
    const marker = sel ? chalk.yellowBright(">") : " ";
    const indent = "  ".repeat(r.depth);

    if (r.type === "dir") {
      const arrow = r.isExpanded ? chalk.dim("\u25bc") : chalk.dim("\u25b6");
      const name = sel ? chalk.bold.white(r.displayName) : chalk.dim(r.displayName);
      return `${marker}${indent}${arrow} ${name}`;
    }

    // File
    const stat = fileStats.get(r.filePath);
    const add = stat?.add ?? 0;
    const del = stat?.del ?? 0;

    let coloredName;
    if (add > 0 && del > 0)  coloredName = sel ? chalk.yellow.bold(r.displayName) : chalk.yellow(r.displayName);
    else if (add > 0)         coloredName = sel ? chalk.green.bold(r.displayName)  : chalk.green(r.displayName);
    else if (del > 0)         coloredName = sel ? chalk.red.bold(r.displayName)    : chalk.red(r.displayName);
    else                      coloredName = sel ? chalk.cyan.bold(r.displayName)   : chalk.cyan(r.displayName);

    if (r.filePath === previewPath) coloredName = chalk.underline(coloredName);

    const fileLayer = assign[r.filePath] ?? 0;
    const layerColor = /** @type {keyof import("chalk").Chalk} */ (LAYER_COLORS[fileLayer] ?? "white");
    const badge = chalk[layerColor](`[L${fileLayer}]`);

    const addStr = add > 0 ? chalk.green(`+${add}`) : "";
    const delStr = del > 0 ? chalk.red(`-${del}`) : "";
    const stats = [addStr, delStr].filter(Boolean).join(" ");

    // Extra "  " to visually indent files past the ▶/▼ arrow.
    return `${marker}${indent}  ${coloredName}  ${badge}  ${stats}`;
  });

  const { slice: treeSlice, start: treeStart } = sliceViewport(treeDisplay, treeSafe, bodyH - 1);
  /** @type {string[]} */
  const treePane = [];
  if (treeStart > 0) treePane.push(chalk.dim(`\u2191 ${treeStart} more`));
  treePane.push(...treeSlice);
  if (treeStart + treeSlice.length < treeDisplay.length)
    treePane.push(chalk.dim(`\u2193 ${treeDisplay.length - treeStart - treeSlice.length} more`));

  // ── Preview pane ─────────────────────────────────────────────────────────────
  const previewVisH = bodyH - 2;
  /** @type {string[]} */
  const previewPane = [];
  if (previewOpen) {
    const { slice: pvSlice, start: pvStart } = sliceViewport(previewLines, previewScroll, previewVisH);
    if (pvStart > 0) previewPane.push(chalk.dim(`\u2191 ${pvStart} more lines`));
    for (const ln of pvSlice) previewPane.push(truncVis(ln, rightW - 2));
    const remaining = previewLines.length - pvStart - pvSlice.length;
    if (remaining > 0) previewPane.push(chalk.dim(`\u2193 ${remaining} more lines`));
  } else {
    previewPane.push(chalk.dim("Press Enter on a file to preview its content."));
    previewPane.push("");
    previewPane.push(chalk.dim("Keybinds:"));
    previewPane.push(chalk.dim("  j / k        navigate"));
    previewPane.push(chalk.dim("  Enter        expand dir / preview file"));
    previewPane.push(chalk.dim("  0 \u2013 9        assign to layer"));
    previewPane.push(chalk.dim("  PgUp / PgDn  adjust layer count"));
    previewPane.push(chalk.dim("  c / y        confirm split"));
    previewPane.push(chalk.dim("  q            exit (from anywhere)"));
    previewPane.push(chalk.dim("  Esc          cancel / close preview"));
  }

  // ── Layer strip ──────────────────────────────────────────────────────────────
  const layerCountStr = chalk.yellowBright.bold(`[ ${layerCount} ]`) + chalk.dim("  PgUp/PgDn to adjust");
  const layerStrip = `Layers: ${layerCountStr}`;

  // ── Footer summary ────────────────────────────────────────────────────────────
  const summaryParts = byLayer.map((bucket, li) => {
    const color = /** @type {keyof import("chalk").Chalk} */ (LAYER_COLORS[li] ?? "white");
    return chalk[color](`L${li}`) + chalk.dim(`: ${bucket.length}`);
  });
  const footerSummary = summaryParts.join(chalk.dim("  "));

  // ── Hint line ─────────────────────────────────────────────────────────────────
  const hintLine = focus === "preview"
    ? chalk.dim("j/k scroll \u00b7 Enter/Esc close preview \u00b7 q exit")
    : chalk.dim(`j/k navigate \u00b7 Enter expand/preview \u00b7 0\u2013${layerCount - 1} assign \u00b7 PgUp/PgDn layers \u00b7 c confirm \u00b7 q exit`);

  const dividerHeight = bodyH + 1;

  return React.createElement(
    Box,
    { flexDirection: "column", width: w, paddingX: 1 },

    React.createElement(
      Box,
      { flexDirection: "row", justifyContent: "space-between" },
      React.createElement(Text, { color: "cyan", bold: true }, "nugit split"),
      React.createElement(Text, { dimColor: true }, `${files.length} changed file${files.length !== 1 ? "s" : ""}`)
    ),

    React.createElement(Text, {}, hintLine),
    React.createElement(Text, {}, layerStrip),
    React.createElement(Text, { color: "gray" }, "\u2500".repeat(Math.max(4, w - 2))),

    React.createElement(
      Box,
      { flexDirection: "row", width: w - 2 },

      // Left: file tree
      React.createElement(
        Box,
        { flexDirection: "column", width: leftW },
        React.createElement(
          Text,
          { bold: true, color: focus === "preview" ? "white" : "yellow" },
          `Files \u25cf`
        ),
        ...treePane.map((ln, i) => React.createElement(Text, { key: `t${i}` }, ln))
      ),

      // Divider
      React.createElement(
        Box,
        { flexDirection: "column", width: 1 },
        ...Array.from({ length: dividerHeight }, (_, i) =>
          React.createElement(Text, { key: `dv${i}`, color: "gray" }, "\u2502")
        )
      ),

      // Right: preview
      React.createElement(
        Box,
        { flexDirection: "column", width: rightW, paddingLeft: 1 },
        React.createElement(
          Box,
          { flexDirection: "row", justifyContent: "space-between" },
          React.createElement(
            Text,
            { bold: true, color: focus === "preview" ? "yellow" : previewOpen ? "white" : "gray" },
            previewOpen
              ? `Preview: ${truncVis(previewPath || "", rightW - 12)}${focus === "preview" ? " \u25cf" : ""}`
              : "Preview"
          ),
          previewOpen && focus === "preview"
            ? React.createElement(Text, { dimColor: true }, "Esc to close")
            : null
        ),
        ...previewPane.map((ln, i) => React.createElement(Text, { key: `p${i}` }, ln))
      )
    ),

    React.createElement(Text, { color: "gray" }, "\u2500".repeat(Math.max(4, w - 2))),
    React.createElement(Text, {}, footerSummary),

    statusMsg
      ? React.createElement(Text, { color: "yellow" }, statusMsg)
      : React.createElement(
          Text,
          { dimColor: true },
          focus === "preview"
            ? "Esc/Enter close preview \u00b7 then [c/y] to confirm \u00b7 q to exit"
            : `[c / y] confirm split  \u00b7  ensure every file is assigned`
        )
  );
}
