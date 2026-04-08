/**
 * PRs page — list open pull requests for a repo with in-TUI actions.
 *
 * Keys:
 *   j / k          → navigate
 *   s              → split selected PR into layered PRs (in-TUI)
 *   o              → open PR URL in browser
 *   r              → refresh
 *   Backspace / q  → go back
 *
 * The split key is always shown in the hint line; when unavailable it is
 * rendered dim with the reason (no local clone, wrong clone).
 *
 * runRepoPrsPage returns a typed action so the caller (run-tui.js) can
 * orchestrate split outside the Ink render cycle, preventing the nav-flash.
 */
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Box, Text, useApp, useInput, render } from "ink";
import chalk from "chalk";
import { clearInkScreen } from "../../utilities/terminal.js";
import { listOpenPullsInRepo } from "../../api-client.js";
import { openUrl } from "../../stack-view/open-url.js";
import { findGitRoot } from "../../nugit-stack.js";
import { getRepoFullNameFromGitRoot } from "../../git-info.js";
import { parseRepoFullName } from "../../nugit-stack.js";

/**
 * @typedef {{
 *   number: number,
 *   title: string,
 *   html_url: string,
 *   head_ref: string,
 *   base_ref: string,
 *   state: string,
 *   user: string,
 * }} PrRow
 */

/**
 * @typedef {{ action: "back" } | { action: "split", prNumber: number, owner: string, repoName: string }} PrsPageResult
 */

/**
 * @param {{ repo: string }} opts
 * @returns {Promise<PrsPageResult>}
 */
export async function runRepoPrsPage({ repo }) {
  clearInkScreen();
  /** @type {{ next: { type: "back" } | { type: "split", prNumber: number } | null }} */
  const exitPayload = { next: null };
  const { waitUntilExit } = render(
    React.createElement(RepoPrsApp, { repo, exitPayload })
  );
  await waitUntilExit();
  const { owner, repo: repoName } = parseRepoFullName(repo);
  if (exitPayload.next?.type === "split") {
    return { action: "split", prNumber: exitPayload.next.prNumber, owner, repoName };
  }
  return { action: "back" };
}

/**
 * @param {{ repo: string, exitPayload: { next: { type: "back" } | { type: "split", prNumber: number } | null } }} props
 */
function RepoPrsApp({ repo, exitPayload }) {
  const { exit } = useApp();
  const { owner, repo: repoName } = parseRepoFullName(repo);

  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState(/** @type {string | null} */ (null));
  const [prs, setPrs] = useState(/** @type {PrRow[]} */ ([]));
  const [cursor, setCursor] = useState(0);
  const [statusMsg, setStatusMsg] = useState(/** @type {string | null} */ (null));
  const [statusColor, setStatusColor] = useState(/** @type {"green" | "red" | "yellow"} */ ("green"));

  // Determine local clone status (for split availability)
  const { localRoot, splitBlockReason } = (() => {
    const root = findGitRoot();
    if (!root) return { localRoot: null, splitBlockReason: "no local clone" };
    try {
      const remoteRepo = getRepoFullNameFromGitRoot(root);
      if (remoteRepo !== repo) {
        return { localRoot: null, splitBlockReason: `local clone is ${remoteRepo}` };
      }
      return { localRoot: root, splitBlockReason: null };
    } catch {
      return { localRoot: null, splitBlockReason: "could not read local remote" };
    }
  })();

  const prsRef = useRef(prs);
  prsRef.current = prs;

  function setStatus(msg, color = /** @type {"green"|"red"|"yellow"} */ ("green")) {
    setStatusMsg(msg);
    setStatusColor(color);
  }

  const loadPrs = () => {
    setLoading(true);
    setErr(null);
    setStatusMsg(null);
    listOpenPullsInRepo(owner, repoName, { perPage: 50 })
      .then(({ pulls }) => {
        const rows = (Array.isArray(pulls) ? pulls : [])
          .filter((p) => p && typeof p === "object")
          .map((p) => {
            const r = /** @type {Record<string, unknown>} */ (p);
            const head = r.head && typeof r.head === "object" ? /** @type {Record<string, unknown>} */ (r.head) : {};
            const base = r.base && typeof r.base === "object" ? /** @type {Record<string, unknown>} */ (r.base) : {};
            const userObj = r.user && typeof r.user === "object" ? /** @type {Record<string, unknown>} */ (r.user) : {};
            return /** @type {PrRow} */ ({
              number: typeof r.number === "number" ? r.number : 0,
              title: typeof r.title === "string" ? r.title : "",
              html_url: typeof r.html_url === "string" ? r.html_url : "",
              head_ref: typeof head.ref === "string" ? head.ref : "",
              base_ref: typeof base.ref === "string" ? base.ref : "",
              state: typeof r.state === "string" ? r.state : "open",
              user: typeof userObj.login === "string" ? userObj.login : ""
            });
          })
          .filter((p) => p.number > 0);
        setPrs(rows);
        setCursor((c) => Math.min(c, Math.max(0, rows.length - 1)));
      })
      .catch((e) => setErr(String(e?.message || e)))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadPrs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Virtual scroll viewport
  const VIEWPORT = 12;
  const n = prs.length;
  const [viewStart, setViewStart] = useState(0);

  useLayoutEffect(() => {
    const n2 = prsRef.current.length;
    if (n2 <= VIEWPORT) { setViewStart(0); return; }
    setViewStart((vs) => {
      if (cursor < vs) return cursor;
      if (cursor >= vs + VIEWPORT) return cursor - VIEWPORT + 1;
      return vs;
    });
  }, [cursor, n]);

  const viewSlice = prs.slice(viewStart, viewStart + VIEWPORT);

  useInput((input, key) => {
    if (loading) return;

    const backKey = key.backspace || key.delete || input === "\x7f" || input === "\b";
    if (backKey || input === "q" || key.escape) {
      exitPayload.next = { type: "back" };
      exit();
      return;
    }
    if (input === "j" || key.downArrow) {
      setCursor((c) => Math.min(c + 1, Math.max(0, prsRef.current.length - 1)));
      return;
    }
    if (input === "k" || key.upArrow) {
      setCursor((c) => Math.max(c - 1, 0));
      return;
    }
    if (input === "r") {
      loadPrs();
      return;
    }

    const pr = prsRef.current[cursor];
    if (!pr) return;

    // Open in browser
    if (input === "o") {
      openUrl(pr.html_url);
      setStatus(`Opened PR #${pr.number} in browser`, "green");
      setTimeout(() => setStatusMsg(null), 2000);
      return;
    }

    // Split — signal intent to caller; run-tui.js orchestrates outside Ink render cycle
    if (input === "s") {
      if (splitBlockReason) {
        setStatus(`Split unavailable: ${splitBlockReason}`, "red");
        return;
      }
      exitPayload.next = { type: "split", prNumber: pr.number };
      exit();
      return;
    }
  });

  // ── Hint line with always-visible split indicator ────────────────────────────

  const splitHint = splitBlockReason
    ? chalk.dim(`[s] split (${splitBlockReason})`)
    : chalk.white("[s]") + " split";

  const hintLine = `j/k navigate · ${splitHint} · [o] open in browser · [r] refresh · Backspace/q back`;

  const scrollIndicator =
    n > VIEWPORT
      ? chalk.dim(`${viewStart + 1}–${Math.min(viewStart + VIEWPORT, n)} of ${n}`)
      : null;

  return React.createElement(
    Box,
    { flexDirection: "column", padding: 1 },
    React.createElement(Text, { color: "cyan", bold: true }, `Open PRs — ${repo}`),
    React.createElement(Text, { dimColor: true }, hintLine),
    !localRoot
      ? React.createElement(
          Text,
          { color: "yellow" },
          `  Split requires a local clone of ${repo}`
        )
      : null,
    loading
      ? React.createElement(Text, { color: "yellow" }, "Loading PRs…")
      : err
        ? React.createElement(Text, { color: "red" }, err)
        : React.createElement(
            Box,
            { flexDirection: "column", marginTop: 1 },
            n === 0
              ? React.createElement(Text, { dimColor: true }, "No open PRs found.")
              : viewSlice.map((pr, localI) => {
                  const i = viewStart + localI;
                  const sel = i === cursor;
                  const mark = sel ? "▶ " : "  ";
                  const numColor = sel ? chalk.yellowBright : chalk.white;
                  const titleColor = sel ? chalk.white : chalk.dim;
                  const branchInfo = chalk.dim(` ${pr.head_ref} → ${pr.base_ref}`);

                  return React.createElement(
                    Box,
                    { key: String(pr.number), flexDirection: "column", marginBottom: sel ? 1 : 0 },
                    React.createElement(
                      Text,
                      {},
                      mark,
                      numColor(`#${pr.number}`),
                      "  ",
                      titleColor(pr.title.slice(0, 60) + (pr.title.length > 60 ? "…" : "")),
                      branchInfo
                    ),
                    sel && pr.user
                      ? React.createElement(Text, { dimColor: true }, `     by ${pr.user}`)
                      : null
                  );
                }),
            scrollIndicator
              ? React.createElement(Text, { dimColor: true }, scrollIndicator)
              : null
          ),
    statusMsg
      ? React.createElement(Text, { color: statusColor }, statusMsg)
      : null
  );
}

// ─── Split result screen ──────────────────────────────────────────────────────

/**
 * @param {{ ok: boolean, message: string }} props
 */
export function SplitResultScreen({ ok, message }) {
  const { exit } = useApp();
  useInput((_, key) => {
    if (key.return || key.escape || key.backspace) exit();
  });
  return React.createElement(
    Box,
    { flexDirection: "column", padding: 1 },
    React.createElement(
      Text,
      { color: ok ? "green" : "red", bold: true },
      ok ? "Split complete" : "Split failed"
    ),
    React.createElement(Text, {}, message),
    React.createElement(Text, { dimColor: true, marginTop: 1 }, "Press Enter or Backspace to return")
  );
}
