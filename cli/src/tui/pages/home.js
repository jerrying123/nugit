/**
 * Home page — the first screen shown when `nugit` is run bare on a TTY.
 *
 * Keys:
 *   Enter / c   → current directory (view stack in current git repo)
 *   s / /       → review hub (repos with pending reviews)
 *   o           → open remote (search GitHub for a repo)
 *   q / Esc     → quit
 */
import React, { useEffect, useRef, useState } from "react";
import { Box, Text, useApp, useInput, render, useStdout } from "ink";
import chalk from "chalk";
import {
  parseSgrMouse,
  enableSgrMouse,
  disableSgrMouse
} from "../../stack-view/sgr-mouse.js";
import { getRepoFullNameFromGitRoot } from "../../git-info.js";
import { findGitRoot } from "../../nugit-stack.js";
import { clearInkScreen } from "../../utilities/terminal.js";

/**
 * @typedef {"cwd" | "review" | "search" | "quit"} HomeAction
 */

/**
 * Render the home page and resolve with the user's choice.
 * @returns {Promise<HomeAction>}
 */
export async function runHomePage() {
  clearInkScreen();
  const result = { action: /** @type {HomeAction} */ ("quit") };
  const { waitUntilExit } = render(React.createElement(HomeApp, { result }));
  await waitUntilExit();
  return result.action;
}

/**
 * @param {{ result: { action: HomeAction } }} props
 */
function HomeApp({ result }) {
  const { exit } = useApp();
  const { stdout } = useStdout();

  useEffect(() => {
    enableSgrMouse(stdout);
    return () => disableSgrMouse(stdout);
  }, [stdout]);

  const root = findGitRoot();
  let cwdRepo = null;
  if (root) {
    try { cwdRepo = getRepoFullNameFromGitRoot(root); } catch { cwdRepo = null; }
  }

  const finish = (action) => {
    result.action = action;
    exit();
  };

  useInput((input, key) => {
    const mouse = parseSgrMouse(input);
    if (mouse) return;

    if (key.escape || input === "q" || key.backspace || key.delete) {
      finish("quit");
      return;
    }
    if ((key.return || input === "c") && cwdRepo) {
      finish("cwd");
      return;
    }
    if (input === "s" || input === "/") {
      finish("review");
      return;
    }
    if (input === "o") {
      finish("search");
      return;
    }
  });

  return React.createElement(
    Box,
    { flexDirection: "column", padding: 1, gap: 0 },
    React.createElement(
      Text,
      { color: "cyan", bold: true },
      "nugit"
    ),
    React.createElement(Text, null, ""),
    cwdRepo
      ? React.createElement(
          Text,
          null,
          chalk.whiteBright("Enter"),
          `  view this directory: ${chalk.bold(cwdRepo)}`
        )
      : React.createElement(
          Text,
          { dimColor: true },
          "Enter  (no github.com remote — navigate to a repo with [o])"
        ),
    React.createElement(
      Text,
      null,
      chalk.whiteBright("[s]"),
      "    review hub — repos with pending reviews"
    ),
    React.createElement(
      Text,
      null,
      chalk.whiteBright("[o]"),
      "    open remote — search GitHub for any repo"
    ),
    React.createElement(
      Text,
      { dimColor: true },
      "[q]    quit"
    )
  );
}
