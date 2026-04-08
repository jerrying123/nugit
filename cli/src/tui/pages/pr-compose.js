/**
 * In-TUI PR composer — multi-step flow for creating a single GitHub Pull Request.
 *
 * Steps:
 *   1. title   — single-line text input
 *   2. body    — multi-line text input (Ctrl+D or Tab to submit)
 *   3. base    — pick base branch from a list
 *   4. confirm — summary before creating
 *
 * Returns a structured result when the Ink instance exits.
 */

import React, { useLayoutEffect, useRef, useState } from "react";
import { Box, Text, useApp, useInput, render } from "ink";
import chalk from "chalk";
import { clearInkScreen } from "../../utilities/terminal.js";

/**
 * @typedef {{
 *   ok: true,
 *   title: string,
 *   body: string,
 *   base: string,
 * } | { ok: false }} PrComposeResult
 */

/**
 * Run the PR composer TUI and resolve with the user's input or `{ ok: false }`.
 *
 * @param {object} opts
 * @param {string}   opts.owner
 * @param {string}   opts.repo
 * @param {string}   opts.head           the branch being PRed
 * @param {string[]} opts.baseCandidates available base branches (already loaded)
 * @param {string}   [opts.defaultBase]  pre-selected base branch
 * @param {string}   [opts.defaultTitle] pre-filled title
 * @returns {Promise<PrComposeResult>}
 */
export async function runPrComposePage({
  owner,
  repo,
  head,
  baseCandidates,
  defaultBase,
  defaultTitle = ""
}) {
  clearInkScreen();
  /** @type {{ result: PrComposeResult }} */
  const payload = { result: { ok: false } };
  const { waitUntilExit } = render(
    React.createElement(PrComposeApp, {
      owner, repo, head, baseCandidates, defaultBase, defaultTitle, payload
    })
  );
  await waitUntilExit();
  return payload.result;
}

// ─── Steps ────────────────────────────────────────────────────────────────────

const STEPS = /** @type {const} */ (["title", "body", "base", "confirm"]);

/**
 * @param {object} props
 * @param {string}   props.owner
 * @param {string}   props.repo
 * @param {string}   props.head
 * @param {string[]} props.baseCandidates
 * @param {string}   [props.defaultBase]
 * @param {string}   [props.defaultTitle]
 * @param {{ result: PrComposeResult }} props.payload
 */
function PrComposeApp({
  owner, repo, head, baseCandidates, defaultBase, defaultTitle = "", payload
}) {
  const { exit } = useApp();

  const [step, setStep] = useState(/** @type {typeof STEPS[number]} */ ("title"));
  const [title, setTitle] = useState(defaultTitle);
  /** @type {[string[], React.Dispatch<React.SetStateAction<string[]>>]} */
  const [bodyLines, setBodyLines] = useState([""]);
  const [bodyLineIdx, setBodyLineIdx] = useState(0);

  const defaultBaseIdx = Math.max(0, baseCandidates.indexOf(defaultBase ?? ""));
  const [baseCursor, setBaseCursor] = useState(defaultBaseIdx);
  const baseCandRef = useRef(baseCandidates);
  baseCandRef.current = baseCandidates;

  // Viewport for base picker (virtual scroll)
  const [baseViewStart, setBaseViewStart] = useState(0);
  const BASE_VIEWPORT = 10;
  useLayoutEffect(() => {
    const n = baseCandRef.current.length;
    const vStart = n <= BASE_VIEWPORT
      ? 0
      : Math.max(0, Math.min(baseCursor - Math.floor(BASE_VIEWPORT / 2), n - BASE_VIEWPORT));
    setBaseViewStart(vStart);
  }, [baseCursor]);

  const selectedBase = baseCandidates[baseCursor] ?? defaultBase ?? "main";

  function cancel() {
    payload.result = { ok: false };
    exit();
  }

  function confirm() {
    payload.result = {
      ok: true,
      title: title.trim() || head,
      body: bodyLines.join("\n"),
      base: selectedBase
    };
    exit();
  }

  function advance() {
    const idx = STEPS.indexOf(step);
    const next = STEPS[idx + 1];
    if (next) {
      setStep(next);
    } else {
      confirm();
    }
  }

  function retreat() {
    const idx = STEPS.indexOf(step);
    if (idx === 0) {
      cancel();
    } else {
      setStep(STEPS[idx - 1]);
    }
  }

  useInput((input, key) => {
    // Global cancel
    if (key.escape) { cancel(); return; }

    if (step === "title") {
      if (key.backspace || key.delete) {
        setTitle((t) => t.slice(0, -1));
        return;
      }
      if (key.return) { advance(); return; }
      if (input && !key.ctrl && !key.meta) {
        setTitle((t) => t + input);
      }
      return;
    }

    if (step === "body") {
      // Ctrl+D or Tab to finish body and advance
      if ((key.ctrl && input === "\x04") || key.tab) { advance(); return; }
      if (key.upArrow) {
        setBodyLineIdx((i) => Math.max(0, i - 1));
        return;
      }
      if (key.downArrow) {
        setBodyLineIdx((i) => Math.min(bodyLines.length - 1, i + 1));
        return;
      }
      if (key.return) {
        // Insert a new line after current
        setBodyLines((lines) => {
          const copy = [...lines];
          copy.splice(bodyLineIdx + 1, 0, "");
          return copy;
        });
        setBodyLineIdx((i) => i + 1);
        return;
      }
      if (key.backspace || key.delete) {
        setBodyLines((lines) => {
          const copy = [...lines];
          const cur = copy[bodyLineIdx] ?? "";
          if (cur.length > 0) {
            copy[bodyLineIdx] = cur.slice(0, -1);
            return copy;
          }
          // Merge with previous line
          if (bodyLineIdx > 0) {
            const merged = (copy[bodyLineIdx - 1] ?? "") + cur;
            copy.splice(bodyLineIdx - 1, 2, merged);
            setBodyLineIdx((i) => i - 1);
            return copy;
          }
          return lines;
        });
        return;
      }
      if (input && !key.ctrl && !key.meta) {
        setBodyLines((lines) => {
          const copy = [...lines];
          copy[bodyLineIdx] = (copy[bodyLineIdx] ?? "") + input;
          return copy;
        });
      }
      return;
    }

    if (step === "base") {
      if (key.return || input === " ") { advance(); return; }
      if (key.backspace || input === "b") { retreat(); return; }
      if (input === "j" || key.downArrow) {
        setBaseCursor((c) => Math.min(c + 1, baseCandidates.length - 1));
        return;
      }
      if (input === "k" || key.upArrow) {
        setBaseCursor((c) => Math.max(c - 1, 0));
        return;
      }
      return;
    }

    if (step === "confirm") {
      if (key.return || input === "y") { confirm(); return; }
      if (key.backspace || input === "b" || input === "n") { retreat(); return; }
      return;
    }
  });

  // ── Render ──────────────────────────────────────────────────────────────────

  const subtitle = `Creating PR: ${chalk.bold(owner + "/" + repo)}  head: ${chalk.yellow(head)}`;

  if (step === "title") {
    return React.createElement(
      Box,
      { flexDirection: "column", padding: 1 },
      React.createElement(Text, { color: "cyan", bold: true }, "New Pull Request — Title"),
      React.createElement(Text, { dimColor: true }, subtitle),
      React.createElement(Text, { dimColor: true }, "Enter to advance · Esc to cancel"),
      React.createElement(Text, { marginTop: 1 }),
      React.createElement(
        Box,
        { borderStyle: "round", borderColor: "yellow", paddingX: 1 },
        React.createElement(Text, { color: "white" }, title || " "),
        React.createElement(Text, { color: "yellow" }, "█")
      ),
      !title.trim()
        ? React.createElement(Text, { dimColor: true, marginTop: 1 }, `(empty will default to branch name: ${head})`)
        : null
    );
  }

  if (step === "body") {
    const MAX_PREVIEW_LINES = 12;
    const viewLines = bodyLines.slice(0, MAX_PREVIEW_LINES);
    return React.createElement(
      Box,
      { flexDirection: "column", padding: 1 },
      React.createElement(Text, { color: "cyan", bold: true }, "New Pull Request — Body"),
      React.createElement(Text, { dimColor: true }, subtitle),
      React.createElement(Text, { dimColor: true }, "↑/↓ navigate lines · Enter new line · Backspace delete · Tab/Ctrl+D done · Esc cancel"),
      React.createElement(Text, { marginTop: 1 }),
      React.createElement(
        Box,
        { flexDirection: "column", borderStyle: "round", borderColor: "yellow", paddingX: 1 },
        ...viewLines.map((line, i) => {
          const isCurrent = i === bodyLineIdx;
          return React.createElement(
            Text,
            { key: String(i), color: isCurrent ? "white" : undefined, dimColor: !isCurrent },
            isCurrent ? `${line}█` : (line || " ")
          );
        })
      ),
      bodyLines.length > MAX_PREVIEW_LINES
        ? React.createElement(Text, { dimColor: true }, `… ${bodyLines.length - MAX_PREVIEW_LINES} more lines`)
        : null
    );
  }

  if (step === "base") {
    const viewSlice = baseCandidates.slice(baseViewStart, baseViewStart + BASE_VIEWPORT);
    return React.createElement(
      Box,
      { flexDirection: "column", padding: 1 },
      React.createElement(Text, { color: "cyan", bold: true }, "New Pull Request — Base Branch"),
      React.createElement(Text, { dimColor: true }, subtitle),
      React.createElement(Text, { dimColor: true }, "j/k · Enter/Space to pick · b/Backspace back · Esc cancel"),
      React.createElement(Text, { marginTop: 1 }),
      ...viewSlice.map((b, localI) => {
        const i = baseViewStart + localI;
        const sel = i === baseCursor;
        return React.createElement(
          Text,
          { key: b, color: sel ? "yellow" : "white", bold: sel },
          `${sel ? "▶ " : "  "}${b}`
        );
      }),
      baseCandidates.length > BASE_VIEWPORT
        ? React.createElement(Text, { dimColor: true }, `${baseViewStart + 1}–${Math.min(baseViewStart + BASE_VIEWPORT, baseCandidates.length)} of ${baseCandidates.length}`)
        : null
    );
  }

  // confirm
  const bodyPreview = bodyLines.join("\n").trim().slice(0, 200);
  return React.createElement(
    Box,
    { flexDirection: "column", padding: 1 },
    React.createElement(Text, { color: "cyan", bold: true }, "New Pull Request — Confirm"),
    React.createElement(Text, { dimColor: true }, subtitle),
    React.createElement(Text, { dimColor: true }, "Enter/y to create · b/n/Backspace to go back · Esc cancel"),
    React.createElement(Text, { marginTop: 1 }),
    React.createElement(Text, {}, `  ${chalk.dim("Title:")}  ${chalk.white(title.trim() || head)}`),
    React.createElement(Text, {}, `  ${chalk.dim("Head:")}   ${chalk.yellow(head)}`),
    React.createElement(Text, {}, `  ${chalk.dim("Base:")}   ${chalk.cyan(selectedBase)}`),
    React.createElement(Text, {}, `  ${chalk.dim("Body:")}   ${bodyPreview ? chalk.white(bodyPreview.slice(0, 120) + (bodyPreview.length > 120 ? "…" : "")) : chalk.dim("(empty)")}`),
    React.createElement(Text, { marginTop: 1, color: "yellow" }, "Create this PR?")
  );
}
