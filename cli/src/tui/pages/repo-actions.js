/**
 * Repo Actions page — shown after a repo has been chosen, before entering the viewer.
 *
 * Keys:
 *   Enter / s   → Review stacks (stack picker + viewer)
 *   b           → Branches — list local + remote branches, push, create PRs
 *   p           → PRs — list open pull requests, split in-TUI
 *   Backspace   → go back
 *   q / Esc     → go back
 */
import React from "react";
import { Box, Text, useApp, useInput, render } from "ink";
import chalk from "chalk";
import { clearInkScreen } from "../../utilities/terminal.js";

/**
 * @typedef {"stacks" | "branches" | "prs" | "back"} RepoAction
 */

/**
 * @param {{ repo: string }} opts
 * @returns {Promise<RepoAction>}
 */
export async function runRepoActionsPage({ repo }) {
  clearInkScreen();
  const result = { action: /** @type {RepoAction} */ ("back") };
  const { waitUntilExit } = render(
    React.createElement(RepoActionsApp, { repo, result })
  );
  await waitUntilExit();
  return result.action;
}

/**
 * @param {{ repo: string, result: { action: RepoAction } }} props
 */
function RepoActionsApp({ repo, result }) {
  const { exit } = useApp();

  const finish = (/** @type {RepoAction} */ action) => {
    result.action = action;
    exit();
  };

  useInput((input, key) => {
    const backKey = key.backspace || key.delete || input === "\x7f" || input === "\b";
    if (backKey || input === "q" || key.escape) {
      finish("back");
      return;
    }
    if (key.return || input === "s") {
      finish("stacks");
      return;
    }
    if (input === "b") {
      finish("branches");
      return;
    }
    if (input === "p") {
      finish("prs");
      return;
    }
  });

  return React.createElement(
    Box,
    { flexDirection: "column", padding: 1, gap: 0 },
    React.createElement(Text, { color: "cyan", bold: true }, "nugit"),
    React.createElement(Text, { dimColor: true }, repo),
    React.createElement(Text, {}, ""),
    React.createElement(
      Text,
      {},
      chalk.whiteBright("Enter"),
      "  Review stacks — browse and approve stacked PRs"
    ),
    React.createElement(
      Text,
      {},
      chalk.whiteBright("[b]"),
      "    Branches — list local + remote branches, push, create PRs"
    ),
    React.createElement(
      Text,
      {},
      chalk.whiteBright("[p]"),
      "    PRs — open pull requests, split into stacks"
    ),
    React.createElement(Text, {}, ""),
    React.createElement(Text, { dimColor: true }, "Backspace / [q]  back")
  );
}
