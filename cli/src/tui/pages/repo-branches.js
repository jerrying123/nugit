/**
 * Branches page — list local + remote branches for a repo.
 *
 * Keys:
 *   j/k            → navigate
 *   Enter / Space  → act on selected branch (push if needed, then PR composer)
 *   p              → push/pull local branch
 *   s              → split selected branch into layered PRs
 *   c              → open PR composer for selected branch
 *   r              → refresh list
 *   Backspace / q  → go back
 */
import React, { useEffect, useRef, useState } from "react";
import { Box, Text, useApp, useInput, render } from "ink";
import chalk from "chalk";
import { spawnSync } from "child_process";
import { clearInkScreen } from "../../utilities/terminal.js";
import {
  listLocalBranches,
  listRemoteBranches,
  mergeBranchModel
} from "../../services/repo-branches.js";
import { findGitRoot } from "../../nugit-stack.js";
import { getRepoFullNameFromGitRoot } from "../../git-info.js";
import { parseRepoFullName } from "../../nugit-stack.js";

/**
 * @typedef {{ action: "back" }
 *   | { action: "split", branchName: string, owner: string, repoName: string, defaultBranch: string }
 *   | { action: "pr_compose", branchName: string, owner: string, repoName: string, localRoot: string | null, status: string }
 * } BranchesPageResult
 */

/**
 * @param {{ repo: string }} opts
 * @returns {Promise<BranchesPageResult>}
 */
export async function runRepoBranchesPage({ repo }) {
  clearInkScreen();
  /** @type {{ next: BranchesPageResult | null }} */
  const exitPayload = { next: null };
  const { waitUntilExit } = render(
    React.createElement(RepoBranchesApp, { repo, exitPayload })
  );
  await waitUntilExit();
  return exitPayload.next ?? { action: "back" };
}

/**
 * @param {{ repo: string, exitPayload: { next: BranchesPageResult | null } }} props
 */
function RepoBranchesApp({ repo, exitPayload }) {
  const { exit } = useApp();
  const { owner, repo: repoName } = parseRepoFullName(repo);

  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState(/** @type {string | null} */ (null));
  const [rows, setRows] = useState(/** @type {import("../../services/repo-branches.js").BranchRow[]} */ ([]));
  const [cursor, setCursor] = useState(0);
  const [defaultBranch, setDefaultBranch] = useState(/** @type {string} */ ("main"));

  const [statusMsg, setStatusMsg] = useState(/** @type {string | null} */ (null));
  const [statusColor, setStatusColor] = useState(/** @type {"green" | "red" | "yellow"} */ ("green"));

  const [busy, setBusy] = useState(false);

  // Resolve local git root (null if CWD doesn't match this repo)
  const localRoot = (() => {
    const root = findGitRoot();
    if (!root) return null;
    try {
      const remoteRepo = getRepoFullNameFromGitRoot(root);
      return remoteRepo === repo ? root : null;
    } catch {
      return null;
    }
  })();

  const rowsRef = useRef(rows);
  rowsRef.current = rows;

  function setStatus(msg, color = /** @type {"green"|"red"|"yellow"} */ ("green")) {
    setStatusMsg(msg);
    setStatusColor(color);
  }

  const loadBranches = () => {
    setLoading(true);
    setErr(null);
    setStatusMsg(null);
    const local = localRoot ? listLocalBranches(localRoot) : [];
    listRemoteBranches(owner, repoName)
      .then((remote) => mergeBranchModel(local, remote, localRoot))
      .then((merged) => {
        setRows(merged);
        setCursor((c) => Math.min(c, Math.max(0, merged.length - 1)));
      })
      .catch((e) => setErr(String(e?.message || e)))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadBranches();
    // Fetch the default branch in the background so [s] knows the base ref.
    import("../../api-client.js")
      .then(({ getRepoMetadata }) => getRepoMetadata(owner, repoName))
      .then((meta) => {
        const db = meta && typeof meta.default_branch === "string" ? meta.default_branch : "main";
        setDefaultBranch(db);
      })
      .catch(() => { /* keep "main" as fallback */ });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useInput((input, key) => {
    if (loading || busy) return;

    const backKey = key.backspace || key.delete || input === "\x7f" || input === "\b";
    if (backKey || input === "q" || key.escape) {
      exit();
      return;
    }

    if (input === "j" || key.downArrow) {
      setCursor((c) => Math.min(c + 1, Math.max(0, rowsRef.current.length - 1)));
      return;
    }
    if (input === "k" || key.upArrow) {
      setCursor((c) => Math.max(c - 1, 0));
      return;
    }
    if (input === "r") {
      loadBranches();
      return;
    }

    const row = rowsRef.current[cursor];
    if (!row) return;

    // Push (local ahead/only) or Pull (remote ahead)
    if (input === "p") {
      if (!localRoot) {
        setStatus("Push/pull requires a local clone of this repo.", "red");
        return;
      }
      if (row.status === "remote_ahead") {
        setStatus(`Pulling ${row.name}…`, "yellow");
        setBusy(true);
        // Fetch the remote branch then fast-forward the local ref so the
        // operation works whether or not this branch is currently checked out,
        // and without requiring pull.rebase/merge to be configured.
        const fetchResult = spawnSync(
          "git", ["fetch", "origin", `${row.name}:${row.name}`],
          { cwd: localRoot, stdio: "pipe" }
        );
        if (fetchResult.status === 0) {
          setStatus(`Pulled ${row.name} (fast-forwarded)`, "green");
          loadBranches();
        } else {
          // fetch into ref failed (e.g. branch is currently checked out).
          // Fall back to pull --rebase which handles the checked-out case.
          const pullResult = spawnSync(
            "git", ["pull", "--rebase", "origin", row.name],
            { cwd: localRoot, stdio: "pipe" }
          );
          if (pullResult.status === 0) {
            setStatus(`Pulled ${row.name}`, "green");
            loadBranches();
          } else {
            const msg = (pullResult.stderr?.toString() || "").trim().slice(0, 200) || "Pull failed.";
            setStatus(msg, "red");
          }
        }
        setBusy(false);
        return;
      }
      if (row.status !== "local_ahead" && row.status !== "local_only" && row.status !== "diverged") {
        setStatus(`${row.name} is already in sync.`, "yellow");
        return;
      }
      setStatus(`Pushing ${row.name}…`, "yellow");
      setBusy(true);
      const result = spawnSync("git", ["push", "origin", row.name], { cwd: localRoot, stdio: "pipe" });
      if (result.status === 0) {
        setStatus(`Pushed ${row.name}`, "green");
        loadBranches();
      } else {
        const msg = (result.stderr?.toString() || "").trim().slice(0, 200) || "Push failed.";
        setStatus(msg, "red");
      }
      setBusy(false);
      return;
    }

    // Split branch into layered PRs
    if (input === "s") {
      if (!localRoot) {
        setStatus("Split requires a local clone of this repo.", "red");
        return;
      }
      exitPayload.next = {
        action: "split",
        branchName: row.name,
        owner,
        repoName,
        defaultBranch
      };
      exit();
      return;
    }

    // Open PR composer (Enter, Space, or c) — exit with action so run-tui loops back.
    if (key.return || input === " " || input === "c") {
      exitPayload.next = {
        action: "pr_compose",
        branchName: row.name,
        owner,
        repoName,
        localRoot,
        status: row.status
      };
      exit();
      return;
    }
  });

  // Viewport (virtual scroll)
  const VIEWPORT = 14;
  const n = rows.length;
  const viewStart =
    n <= VIEWPORT ? 0 : Math.max(0, Math.min(cursor - Math.floor(VIEWPORT / 2), n - VIEWPORT));
  const viewSlice = rows.slice(viewStart, viewStart + VIEWPORT);

  /** @param {import("../../services/repo-branches.js").BranchStatus} status */
  function statusBadge(status) {
    switch (status) {
      case "local_ahead": return chalk.green("↑ local ahead");
      case "remote_ahead": return chalk.yellow("↓ remote ahead");
      case "diverged": return chalk.red("⇅ diverged");
      case "local_only": return chalk.cyan("local only");
      case "remote_only": return chalk.gray("remote only");
      case "in_sync": return chalk.dim("in sync");
      default: return "";
    }
  }

  /** @param {import("../../services/repo-branches.js").BranchRow} row */
  function rowActions(row) {
    const parts = [];
    if (localRoot) {
      if (row.status === "remote_ahead") {
        parts.push("[p] pull");
      } else if (row.status === "local_ahead" || row.status === "local_only" || row.status === "diverged") {
        parts.push("[p] push");
      }
      parts.push("[s] split");
    }
    parts.push("[Enter/Space/c] create PR");
    return chalk.dim(parts.join(" · "));
  }

  const splitHint = localRoot ? " · [s] split" : "";
  const syncHint = localRoot ? " · [p] push/pull" : "";
  const hintLine = `j/k navigate · [Enter/Space/c] create PR${syncHint}${splitHint} · [r] refresh · Backspace/q back`;

  return React.createElement(
    Box,
    { flexDirection: "column", padding: 1 },
    React.createElement(Text, { color: "cyan", bold: true }, `Branches — ${repo}`),
    React.createElement(Text, { dimColor: true }, hintLine),
    loading
      ? React.createElement(Text, { color: "yellow" }, "Loading branches…")
      : err
        ? React.createElement(Text, { color: "red" }, err)
        : React.createElement(
            Box,
            { flexDirection: "column", marginTop: 1 },
            n === 0
              ? React.createElement(Text, { dimColor: true }, "No branches found.")
              : viewSlice.map((row, localI) => {
                  const i = viewStart + localI;
                  const sel = i === cursor;
                  const mark = sel ? "▶ " : "  ";
                  const nameColor = sel ? chalk.yellowBright : chalk.white;
                  const aheadBehind =
                    row.ahead || row.behind
                      ? chalk.dim(` (${row.ahead}↑ ${row.behind}↓)`)
                      : "";

                  return React.createElement(
                    Box,
                    { key: row.name, flexDirection: "column", marginBottom: sel ? 1 : 0 },
                    React.createElement(
                      Text,
                      {},
                      mark,
                      nameColor(row.name),
                      " ",
                      statusBadge(row.status),
                      aheadBehind
                    ),
                    sel
                      ? React.createElement(Text, {}, "   ", rowActions(row))
                      : null
                  );
                })
          ),
    statusMsg
      ? React.createElement(Text, { color: statusColor }, statusMsg)
      : null
  );
}

// ─── PR result screen ─────────────────────────────────────────────────────────

/**
 * @param {object} props
 * @param {import("../../services/pr-create.js").CreatedPr | null} props.created
 * @param {string | null} props.error
 */
export function PrResultScreen({ created, error }) {
  const { exit } = useApp();
  useInput((_, key) => {
    if (key.return || key.escape || key.backspace) exit();
  });
  return React.createElement(
    Box,
    { flexDirection: "column", padding: 1 },
    error
      ? React.createElement(Text, { color: "red" }, `Failed to create PR: ${error}`)
      : created
        ? React.createElement(
            Box,
            { flexDirection: "column" },
            React.createElement(Text, { color: "green", bold: true }, `PR #${created.number} created!`),
            React.createElement(Text, {}, `  ${chalk.white(created.title)}`),
            React.createElement(Text, { dimColor: true }, `  ${created.html_url}`)
          )
        : null,
    React.createElement(Text, { dimColor: true, marginTop: 1 }, "Press Enter or Backspace to return")
  );
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

async function _fetchBaseCandidates(owner, repo) {
  try {
    const { listRemoteBranches: lb } = await import("../../services/repo-branches.js");
    const branches = await lb(owner, repo);
    return branches.map((b) => b.name).filter(Boolean);
  } catch {
    return ["main", "master", "develop"];
  }
}

function _guessDefaultBase(candidates) {
  const preferred = ["main", "master", "develop", "dev"];
  for (const p of preferred) {
    if (candidates.includes(p)) return p;
  }
  return candidates[0] ?? "main";
}

function _titleFromBranch(name) {
  return name
    .replace(/^(feat|fix|chore|refactor|docs|test|ci|build)\//i, "")
    .replace(/[-_/]/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}
