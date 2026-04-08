/**
 * Branch stack order page — used when 2+ branches are selected on the Branches
 * page for stacked PR creation.
 *
 * Modes:
 *   - Auto:   branch ancestry/topology inferred via `git rev-list`; presented
 *             for confirmation.  User may switch to Manual.
 *   - Manual: user reorders the list with j/k to navigate, u/d (or Shift+Up/Down)
 *             to swap items up/down.
 *
 * After ordering, the page shows a per-PR base preview and lets the user edit
 * the title/body template before creating the stack.
 *
 * Returns structured result on exit.
 */

import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Box, Text, useApp, useInput, render } from "ink";
import { execFileSync } from "child_process";
import chalk from "chalk";
import { clearInkScreen } from "../../utilities/terminal.js";

/**
 * @typedef {{
 *   ok: true,
 *   orderedBranches: string[],   bottom → tip
 *   baseBranch: string,
 *   titleTemplate: string,
 *   body: string,
 * } | { ok: false }} StackOrderResult
 */

/**
 * Run the stack-order TUI.
 *
 * @param {object} opts
 * @param {string[]} opts.selectedBranches  the branches the user selected (any order)
 * @param {string}   opts.baseBranch        the overall base branch (e.g. "main")
 * @param {string}   [opts.root]            git root for auto-ordering (null = no local clone)
 * @returns {Promise<StackOrderResult>}
 */
export async function runBranchStackOrderPage({ selectedBranches, baseBranch, root }) {
  clearInkScreen();
  /** @type {{ result: StackOrderResult }} */
  const payload = { result: { ok: false } };
  const autoOrder = root ? inferOrder(selectedBranches, baseBranch, root) : [...selectedBranches];
  const { waitUntilExit } = render(
    React.createElement(BranchStackOrderApp, {
      initialOrder: autoOrder,
      baseBranch,
      root: root ?? null,
      payload
    })
  );
  await waitUntilExit();
  return payload.result;
}

// ─── Auto-order helpers ───────────────────────────────────────────────────────

/**
 * Infer topological order (bottom → tip) for a set of branches.
 * Branches that are ancestors of others come first.
 *
 * @param {string[]} branches
 * @param {string}   baseBranch
 * @param {string}   root
 * @returns {string[]}
 */
function inferOrder(branches, baseBranch, root) {
  // Use git rev-list --ancestry-path to build an adjacency matrix.
  const n = branches.length;
  if (n <= 1) return [...branches];

  // ancestor[i][j] = true means branches[i] is an ancestor of branches[j]
  /** @type {boolean[][]} */
  const ancestor = Array.from({ length: n }, () => Array(n).fill(false));

  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      ancestor[i][j] = isAncestor(root, branches[i], branches[j]);
    }
  }

  // Topological sort: item with no predecessors in the selected set comes first.
  // We count how many selected branches are ancestors of each branch.
  const inDegree = branches.map((_, j) => ancestor.reduce((sum, row, i) => sum + (i !== j && row[j] ? 1 : 0), 0));

  // Sort by inDegree ascending (branches with fewer ancestors come first)
  const indices = branches.map((_, i) => i);
  indices.sort((a, b) => {
    if (inDegree[a] !== inDegree[b]) return inDegree[a] - inDegree[b];
    return branches[a].localeCompare(branches[b]);
  });

  return indices.map((i) => branches[i]);
}

/**
 * @param {string} root
 * @param {string} a
 * @param {string} b
 * @returns {boolean}  true if `a` is an ancestor of `b`
 */
function isAncestor(root, a, b) {
  try {
    // exit 0 = a is ancestor of b, exit 1 = not ancestor, exit >1 = error
    execFileSync("git", ["merge-base", "--is-ancestor", a, b], {
      cwd: root, stdio: "pipe"
    });
    return true;
  } catch {
    return false;
  }
}

// ─── Ink component ────────────────────────────────────────────────────────────

const SUB_STEPS = /** @type {const} */ (["order", "template", "confirm"]);

/**
 * @param {object} props
 * @param {string[]} props.initialOrder
 * @param {string}   props.baseBranch
 * @param {string | null} props.root
 * @param {{ result: StackOrderResult }} props.payload
 */
function BranchStackOrderApp({ initialOrder, baseBranch, root, payload }) {
  const { exit } = useApp();

  const [subStep, setSubStep] = useState(/** @type {typeof SUB_STEPS[number]} */ ("order"));
  const [orderedBranches, setOrderedBranches] = useState(initialOrder);
  const [cursor, setCursor] = useState(0);

  // Template fields
  const [titleTemplate, setTitleTemplate] = useState("{branch}");
  const [body, setBody] = useState("");
  const [templateField, setTemplateField] = useState(/** @type {"title" | "body"} */ ("title"));

  const orderedRef = useRef(orderedBranches);
  orderedRef.current = orderedBranches;

  /** Compute per-PR base mapping preview */
  const stackPreview = useMemo(() => {
    return orderedBranches.map((branch, i) => ({
      branch,
      base: i === 0 ? baseBranch : orderedBranches[i - 1]
    }));
  }, [orderedBranches, baseBranch]);

  function cancel() {
    payload.result = { ok: false };
    exit();
  }

  function finish() {
    payload.result = {
      ok: true,
      orderedBranches,
      baseBranch,
      titleTemplate,
      body
    };
    exit();
  }

  function advance() {
    const idx = SUB_STEPS.indexOf(subStep);
    const next = SUB_STEPS[idx + 1];
    if (next) setSubStep(next);
    else finish();
  }

  function retreat() {
    const idx = SUB_STEPS.indexOf(subStep);
    if (idx === 0) cancel();
    else setSubStep(SUB_STEPS[idx - 1]);
  }

  useInput((input, key) => {
    if (key.escape) { cancel(); return; }

    if (subStep === "order") {
      if (key.return || input === " ") { advance(); return; }
      if (key.backspace) { retreat(); return; }
      if (input === "j" || key.downArrow) {
        setCursor((c) => Math.min(c + 1, orderedBranches.length - 1));
        return;
      }
      if (input === "k" || key.upArrow) {
        setCursor((c) => Math.max(c - 1, 0));
        return;
      }
      // u or Shift+Up — move item up (towards base)
      if (input === "u" || input === "U") {
        setOrderedBranches((arr) => {
          if (cursor <= 0) return arr;
          const copy = [...arr];
          [copy[cursor - 1], copy[cursor]] = [copy[cursor], copy[cursor - 1]];
          return copy;
        });
        setCursor((c) => Math.max(c - 1, 0));
        return;
      }
      // d or Shift+Down — move item down (towards tip)
      if (input === "d" || input === "D") {
        setOrderedBranches((arr) => {
          if (cursor >= arr.length - 1) return arr;
          const copy = [...arr];
          [copy[cursor], copy[cursor + 1]] = [copy[cursor + 1], copy[cursor]];
          return copy;
        });
        setCursor((c) => Math.min(c + 1, orderedBranches.length - 1));
        return;
      }
      // r — reset to auto order
      if (input === "r" && root) {
        const auto = inferOrder([...orderedBranches], baseBranch, root);
        setOrderedBranches(auto);
        setCursor(0);
        return;
      }
      return;
    }

    if (subStep === "template") {
      if (key.tab) {
        setTemplateField((f) => f === "title" ? "body" : "title");
        return;
      }
      if ((key.ctrl && input === "\x04") || (key.return && templateField === "body" && key.ctrl)) {
        advance();
        return;
      }
      if (key.return && templateField === "title") {
        advance();
        return;
      }
      if (key.backspace || key.delete) {
        if (templateField === "title") setTitleTemplate((t) => t.slice(0, -1));
        else setBody((b) => b.slice(0, -1));
        return;
      }
      if (key.return && templateField === "body") {
        setBody((b) => b + "\n");
        return;
      }
      if (key.backspace) { retreat(); return; }
      if (input && !key.ctrl && !key.meta) {
        if (templateField === "title") setTitleTemplate((t) => t + input);
        else setBody((b) => b + input);
      }
      return;
    }

    if (subStep === "confirm") {
      if (key.return || input === "y") { finish(); return; }
      if (key.backspace || input === "b" || input === "n") { retreat(); return; }
      return;
    }
  });

  // ── Render ────────────────────────────────────────────────────────────────

  const header = React.createElement(
    Box,
    { flexDirection: "column" },
    React.createElement(Text, { color: "cyan", bold: true }, "Create Stacked PRs"),
    React.createElement(Text, { dimColor: true }, `Base: ${chalk.cyan(baseBranch)}  ·  ${orderedBranches.length} branch(es)`)
  );

  if (subStep === "order") {
    return React.createElement(
      Box,
      { flexDirection: "column", padding: 1 },
      header,
      React.createElement(Text, { dimColor: true }, "j/k navigate · u/d move item · r reset auto-order · Enter confirm order · Esc cancel"),
      React.createElement(Text, { marginTop: 1, dimColor: true }, "Order (bottom → tip):"),
      ...orderedBranches.map((branch, i) => {
        const sel = i === cursor;
        const base = i === 0 ? baseBranch : orderedBranches[i - 1];
        return React.createElement(
          Box,
          { key: branch, flexDirection: "column" },
          React.createElement(
            Text,
            { color: sel ? "yellow" : "white", bold: sel },
            `${sel ? "▶ " : "  "}[${i + 1}] ${branch}`
          ),
          React.createElement(
            Text,
            { dimColor: true },
            `     ↳ base: ${base}`
          )
        );
      }),
      root
        ? null
        : React.createElement(Text, { color: "yellow", marginTop: 1 }, "⚠ No local clone — auto-order unavailable. Adjust order manually.")
    );
  }

  if (subStep === "template") {
    const titleFocused = templateField === "title";
    return React.createElement(
      Box,
      { flexDirection: "column", padding: 1 },
      header,
      React.createElement(Text, { dimColor: true }, "Tab switch field · Enter/Ctrl+D advance · Esc cancel"),
      React.createElement(Text, { dimColor: true, marginTop: 1 }, "Available placeholders: {branch} {n} {total} {base}"),
      React.createElement(Text, { marginTop: 1 }),
      React.createElement(Text, { bold: true, color: titleFocused ? "yellow" : "white" }, "Title template:"),
      React.createElement(
        Box,
        { borderStyle: "round", borderColor: titleFocused ? "yellow" : "white", paddingX: 1 },
        React.createElement(Text, { color: "white" }, titleTemplate),
        titleFocused ? React.createElement(Text, { color: "yellow" }, "█") : null
      ),
      React.createElement(Text, { marginTop: 1, bold: true, color: !titleFocused ? "yellow" : "white" }, "Body (shared for all PRs):"),
      React.createElement(
        Box,
        { borderStyle: "round", borderColor: !titleFocused ? "yellow" : "white", paddingX: 1 },
        React.createElement(Text, { color: !titleFocused ? "white" : undefined, dimColor: titleFocused }, body || " "),
        !titleFocused ? React.createElement(Text, { color: "yellow" }, "█") : null
      )
    );
  }

  // confirm
  return React.createElement(
    Box,
    { flexDirection: "column", padding: 1 },
    header,
    React.createElement(Text, { dimColor: true }, "Enter/y create · b/n/Backspace back · Esc cancel"),
    React.createElement(Text, { marginTop: 1, bold: true }, "Stack to create:"),
    ...stackPreview.map(({ branch, base }, i) => {
      const vars = { branch, n: String(i + 1), total: String(orderedBranches.length), base };
      const t = resolvePreviewTemplate(titleTemplate, vars);
      return React.createElement(
        Box,
        { key: branch, flexDirection: "column", marginBottom: 0 },
        React.createElement(Text, { color: "yellow" }, `  PR ${i + 1}: ${t}`),
        React.createElement(Text, { dimColor: true }, `        ${chalk.cyan(base)} ← ${chalk.yellow(branch)}`)
      );
    }),
    body.trim()
      ? React.createElement(Text, { dimColor: true, marginTop: 1 }, `Body: ${body.trim().slice(0, 80)}…`)
      : null,
    React.createElement(Text, { marginTop: 1, color: "yellow" }, `Create ${orderedBranches.length} PR(s)?`)
  );
}

/**
 * @param {string} tpl
 * @param {Record<string, string>} vars
 */
function resolvePreviewTemplate(tpl, vars) {
  return tpl.replace(/\{(\w+)\}/g, (_, k) => (k in vars ? vars[k] : `{${k}}`));
}
