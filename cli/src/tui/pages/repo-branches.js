/**
 * Branches / PRs page — list local + remote branches for a repo, with actions:
 *   Enter / p   → push local branch to remote (when local_ahead or diverged)
 *   Enter / c   → create PR (opens gh pr create or browser compare URL)
 *   o           → open compare URL in browser
 *   j / k       → move cursor
 *   Backspace / q → go back
 */
import React, { useEffect, useRef, useState } from "react";
import { Box, Text, useApp, useInput, render } from "ink";
import chalk from "chalk";
import { execFileSync, spawnSync } from "child_process";
import { clearInkScreen } from "../../utilities/terminal.js";
import { openUrl } from "../../stack-view/open-url.js";
import {
  listLocalBranches,
  listRemoteBranches,
  mergeBranchModel
} from "../../services/repo-branches.js";
import { findGitRoot } from "../../nugit-stack.js";
import { getRepoFullNameFromGitRoot } from "../../git-info.js";
import { parseRepoFullName } from "../../nugit-stack.js";

/**
 * @param {{ repo: string }} opts
 * @returns {Promise<void>}
 */
export async function runRepoBranchesPage({ repo }) {
  clearInkScreen();
  const { waitUntilExit } = render(
    React.createElement(RepoBranchesApp, { repo })
  );
  await waitUntilExit();
}

/**
 * @param {{ repo: string }} props
 */
function RepoBranchesApp({ repo }) {
  const { exit } = useApp();
  const { owner, repo: repoName } = parseRepoFullName(repo);

  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState(/** @type {string | null} */ (null));
  const [rows, setRows] = useState(/** @type {import("../../services/repo-branches.js").BranchRow[]} */ ([]));
  const [cursor, setCursor] = useState(0);
  const [action, setAction] = useState(/** @type {string | null} */ (null));
  const [actionErr, setActionErr] = useState(/** @type {string | null} */ (null));

  // Resolve local git root (may not match repo if user launched from a different dir)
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

  const loadBranches = () => {
    setLoading(true);
    setErr(null);
    setActionErr(null);

    const local = localRoot ? listLocalBranches(localRoot) : [];
    listRemoteBranches(owner, repoName)
      .then((remote) => mergeBranchModel(local, remote, localRoot))
      .then((merged) => {
        setRows(merged);
        setCursor(0);
      })
      .catch((e) => setErr(String(e?.message || e)))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadBranches();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useInput((input, key) => {
    if (loading) return;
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

    // Push local → remote
    if (input === "p" && localRoot && (row.status === "local_ahead" || row.status === "local_only" || row.status === "diverged")) {
      setAction(`Pushing ${row.name}…`);
      setActionErr(null);
      try {
        spawnSync("git", ["push", "origin", row.name], {
          cwd: localRoot,
          stdio: "pipe"
        });
        setAction(null);
        loadBranches();
      } catch (e) {
        setActionErr(String(/** @type {{ message?: string }} */ (e)?.message || e));
        setAction(null);
      }
      return;
    }

    // Create PR via gh CLI or browser
    if (key.return || input === "c") {
      if (row.status === "remote_only" || row.status === "in_sync" || row.status === "remote_ahead") {
        // Branch is on remote — open compare URL
        const compareUrl = `https://github.com/${repo}/compare/${encodeURIComponent(row.name)}`;
        openUrl(compareUrl);
        setAction(`Opened compare URL for ${row.name}`);
        setTimeout(() => setAction(null), 2000);
      } else if (row.status === "local_only" || row.status === "local_ahead") {
        if (!localRoot) {
          setActionErr("No local clone found for push/create PR.");
          return;
        }
        // Try gh pr create, fall back to browser
        const ghResult = spawnSync("gh", ["pr", "create", "--head", row.name, "--fill"], {
          cwd: localRoot,
          encoding: "utf8",
          stdio: "pipe"
        });
        if (ghResult.status === 0) {
          setAction(`PR created via gh for ${row.name}`);
          setTimeout(() => { setAction(null); loadBranches(); }, 2000);
        } else {
          const compareUrl = `https://github.com/${repo}/compare/${encodeURIComponent(row.name)}`;
          openUrl(compareUrl);
          setAction(`Opened compare URL for ${row.name} (gh not available)`);
          setTimeout(() => setAction(null), 2000);
        }
      }
      return;
    }

    // Open compare URL in browser
    if (input === "o") {
      const compareUrl = `https://github.com/${repo}/compare/${encodeURIComponent(row.name)}`;
      openUrl(compareUrl);
      setAction(`Opened compare URL for ${row.name}`);
      setTimeout(() => setAction(null), 2000);
      return;
    }
  });

  const safeRow = rows.length ? rows[Math.min(cursor, rows.length - 1)] : null;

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

  const VIEWPORT = 14;
  const n = rows.length;
  const viewStart =
    n <= VIEWPORT ? 0 : Math.max(0, Math.min(cursor - Math.floor(VIEWPORT / 2), n - VIEWPORT));
  const viewSlice = rows.slice(viewStart, viewStart + VIEWPORT);

  /** @param {import("../../services/repo-branches.js").BranchRow} row */
  function rowActions(row) {
    const parts = [];
    if (
      localRoot &&
      (row.status === "local_ahead" || row.status === "local_only" || row.status === "diverged")
    ) {
      parts.push("[p] push");
    }
    if (row.status !== "in_sync") {
      parts.push("[Enter/c] create PR");
    }
    parts.push("[o] compare");
    return chalk.dim(parts.join(" · "));
  }

  return React.createElement(
    Box,
    { flexDirection: "column", padding: 1 },
    React.createElement(
      Text,
      { color: "cyan", bold: true },
      `Branches / PRs — ${repo}`
    ),
    React.createElement(
      Text,
      { dimColor: true },
      `j/k navigate · [r] refresh · Backspace/q back${localRoot ? " · [p] push" : " (no local clone)"}${" · [Enter/c] create PR · [o] compare"}`
    ),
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
    action ? React.createElement(Text, { color: "green" }, action) : null,
    actionErr ? React.createElement(Text, { color: "red" }, actionErr) : null
  );
}
