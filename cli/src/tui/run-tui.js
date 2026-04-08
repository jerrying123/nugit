/**
 * Main TUI entry point.
 *
 * Manages navigation via an explicit navStack so that Backspace always returns
 * to the immediately previous page. The alternate screen is owned exclusively
 * here — individual pages never enter/leave it.
 *
 * navStack entry shapes:
 *   { screen: "home" }
 *   { screen: "review_hub" }
 *   { screen: "repo_search" }
 *   { screen: "repo_actions", repo: string, ref?: string, viewerLogin?: string }
 *   { screen: "viewer",       repo: string, ref?: string, viewerLogin?: string }
 *   { screen: "branches",     repo: string }
 *   { screen: "prs",          repo: string }
 */
import React from "react";
import { render } from "ink";
import {
  enterAlternateScreen,
  leaveAlternateScreen,
  clearInkScreen
} from "../utilities/terminal.js";
import { withLoadingScreen } from "../utilities/loading.js";
import { runHomePage } from "./pages/home.js";

/**
 * @typedef {{ screen: "home" }} HomeEntry
 * @typedef {{ screen: "review_hub" }} ReviewHubEntry
 * @typedef {{ screen: "repo_search" }} RepoSearchEntry
 * @typedef {{ screen: "repo_actions", repo: string, ref?: string, viewerLogin?: string }} RepoActionsEntry
 * @typedef {{ screen: "viewer",       repo: string, ref?: string, viewerLogin?: string }} ViewerEntry
 * @typedef {{ screen: "branches",     repo: string }} BranchesEntry
 * @typedef {{ screen: "prs",          repo: string }} PrsEntry
 * @typedef {HomeEntry | ReviewHubEntry | RepoSearchEntry | RepoActionsEntry | ViewerEntry | BranchesEntry | PrsEntry} NavEntry
 */

/**
 * @typedef {{ startAt?: "home" | "review_hub", startRepo?: string, startRef?: string }} TuiOpts
 */

/**
 * Run the full TUI loop until the user quits.
 * @param {TuiOpts} [opts]
 */
export async function runNugitTui(opts = {}) {
  enterAlternateScreen(process.stdout);
  try {
    await _navLoop(opts);
  } finally {
    leaveAlternateScreen(process.stdout);
  }
}

/** @param {TuiOpts} opts */
async function _navLoop(opts) {
  /** @type {NavEntry[]} */
  let navStack;

  if (opts.startRepo) {
    navStack = [
      { screen: "home" },
      { screen: "repo_actions", repo: opts.startRepo, ref: opts.startRef }
    ];
  } else if (opts.startAt === "review_hub") {
    navStack = [{ screen: "home" }, { screen: "review_hub" }];
  } else {
    navStack = [{ screen: "home" }];
  }

  while (navStack.length > 0) {
    const current = navStack[navStack.length - 1];

    if (current.screen === "home") {
      clearInkScreen();
      const action = await runHomePage();
      if (action === "quit") {
        navStack = [];
        continue;
      }
      if (action === "cwd") {
        // Resolve CWD repo immediately; push repo_actions if accessible.
        const repoRes = await _resolveCwdRepo();
        if (repoRes.ok) {
          navStack.push({ screen: "repo_actions", repo: repoRes.repo, ref: repoRes.ref });
          continue;
        }
        if (repoRes.reason === "auth_or_access") {
          console.error(
            "Current directory repo exists but is not accessible with this token. " +
              "Use [s] review hub to see repositories your token can access."
          );
        } else if (repoRes.reason === "not_repo") {
          console.error("Not inside a git repository with a GitHub remote. Use [o] to search for a repo.");
        }
        // Return to home and allow [s] review hub / [o] search.
        continue;
      }
      if (action === "review") {
        navStack.push({ screen: "review_hub" });
        continue;
      }
      if (action === "search") {
        navStack.push({ screen: "repo_search" });
        continue;
      }
      navStack = [];
      continue;
    }

    if (current.screen === "review_hub") {
      const result = await _runReviewHubScreen();
      if (result.kind === "quit" || result.kind === "back") {
        navStack.pop();
        continue;
      }
      if (result.kind === "pick") {
        navStack.push({
          screen: "repo_actions",
          repo: result.repo,
          viewerLogin: result.viewerLogin
        });
        continue;
      }
      navStack.pop();
      continue;
    }

    if (current.screen === "repo_search") {
      clearInkScreen();
      const { runRepoPickerFlow } = await import("../stack-view/view-repo-picker-ink.js");
      const picked = await runRepoPickerFlow();
      if (!picked) {
        // Cancelled (null) → back
        navStack.pop();
        continue;
      }
      navStack.push({ screen: "repo_actions", repo: picked.repo, ref: picked.ref });
      continue;
    }

    if (current.screen === "repo_actions") {
      const { runRepoActionsPage } = await import("./pages/repo-actions.js");
      const action = await runRepoActionsPage({ repo: current.repo });
      if (action === "back") {
        navStack.pop();
        continue;
      }
      if (action === "stacks") {
        navStack.push({
          screen: "viewer",
          repo: current.repo,
          ref: current.ref,
          viewerLogin: current.viewerLogin
        });
        continue;
      }
      if (action === "branches") {
        navStack.push({ screen: "branches", repo: current.repo });
        continue;
      }
      if (action === "prs") {
        navStack.push({ screen: "prs", repo: current.repo });
        continue;
      }
      navStack.pop();
      continue;
    }

    if (current.screen === "viewer") {
      let repo = current.repo;

      if (!repo) {
        const repoRes = await _resolveCwdRepo();
        if (!repoRes.ok) {
          navStack.pop();
          continue;
        }
        repo = repoRes.repo;
      }

      try {
        const { runStackViewCommand } = await import("../stack-view/run-stack-view.js");
        const { RepoPickerBackError } = await import("../stack-view/repo-picker-back.js");
        try {
          await runStackViewCommand({
            repo,
            ref: current.ref,
            noTui: false,
            shellMode: true,
            allowBackToRepoPicker: true,
            ...(current.viewerLogin
              ? {
                  reviewFetchOpts: { viewerLogin: current.viewerLogin, fullReviewFetch: true }
                }
              : {})
          });
        } catch (e) {
          if (!(e instanceof RepoPickerBackError)) throw e;
          // Back from stack picker → go back to repo_actions
        }
      } catch (e) {
        // Non-back error: surface it then pop
        console.error(String(/** @type {{ message?: string }} */ (e)?.message || e));
      }
      navStack.pop();
      continue;
    }

    if (current.screen === "branches") {
      const { runRepoBranchesPage } = await import("./pages/repo-branches.js");
      const { SplitResultScreen } = await import("./pages/repo-prs.js");
      // Loop so split / PR compose can re-open the branches page without a nav flash.
      let branchesLoop = true;
      while (branchesLoop) {
        clearInkScreen();
        const branchResult = await runRepoBranchesPage({ repo: current.repo });

        if (branchResult.action === "back") {
          branchesLoop = false;
          break;
        }

        if (branchResult.action === "split") {
          const { launchSplitForBranchName } = await import("../split-view/launch-split.js");
          clearInkScreen();
          const splitResult = await launchSplitForBranchName({
            owner: branchResult.owner,
            repo: branchResult.repoName,
            branchName: branchResult.branchName,
            defaultBranch: branchResult.defaultBranch
          });
          clearInkScreen();
          if (!splitResult.ok && splitResult.cancelled) {
            // Graceful cancel — loop back silently.
          } else {
            const resultMsg = splitResult.ok
              ? `Split complete — ${splitResult.newPrNumbers.length} new PR(s): ${splitResult.newPrNumbers.map((n) => `#${n}`).join(", ")}`
              : splitResult.reason;
            const { waitUntilExit } = render(
              React.createElement(SplitResultScreen, { ok: splitResult.ok, message: resultMsg })
            );
            await waitUntilExit();
          }
          // Loop back to branches page with fresh data.
          continue;
        }

        if (branchResult.action === "pr_compose") {
          // Push first if the branch is local-only or local-ahead.
          if (branchResult.localRoot &&
              (branchResult.status === "local_only" || branchResult.status === "local_ahead")) {
            const { spawnSync } = await import("child_process");
            spawnSync("git", ["push", "origin", branchResult.branchName],
              { cwd: branchResult.localRoot, stdio: "pipe" });
          }
          const { withLoadingScreen } = await import("../utilities/loading.js");
          const { listRemoteBranches } = await import("../services/repo-branches.js");
          let baseCandidates = ["main", "master", "develop"];
          try {
            const remoteBranches = await listRemoteBranches(branchResult.owner, branchResult.repoName);
            baseCandidates = remoteBranches.map((b) => b.name).filter(Boolean);
          } catch { /* use defaults */ }
          const preferred = ["main", "master", "develop", "dev"];
          const defaultBase = preferred.find((p) => baseCandidates.includes(p)) ?? baseCandidates[0] ?? "main";
          const { runPrComposePage } = await import("./pages/pr-compose.js");
          const composeResult = await runPrComposePage({
            owner: branchResult.owner,
            repo: branchResult.repoName,
            head: branchResult.branchName,
            baseCandidates,
            defaultBase,
            defaultTitle: branchResult.branchName
              .replace(/^(feat|fix|chore|refactor|docs|test|ci|build)\//i, "")
              .replace(/[-_/]/g, " ")
              .replace(/\b\w/g, (c) => c.toUpperCase())
              .trim()
          });
          if (composeResult.ok) {
            let created = null;
            let createErr = null;
            try {
              const { createSinglePr } = await import("../services/pr-create.js");
              await withLoadingScreen("Creating PR…", async () => {
                created = await createSinglePr({
                  owner: branchResult.owner,
                  repo: branchResult.repoName,
                  head: branchResult.branchName,
                  base: composeResult.base,
                  title: composeResult.title,
                  body: composeResult.body
                });
              });
            } catch (e) {
              createErr = String(e?.message || e);
            }
            clearInkScreen();
            const { render: inkRender } = await import("ink");
            const PrResultScreen = (await import("./pages/repo-branches.js")).PrResultScreen;
            const { waitUntilExit } = inkRender(
              React.createElement(PrResultScreen, { created, error: createErr })
            );
            await waitUntilExit();
          }
          // Loop back to branches page.
          continue;
        }
      }
      navStack.pop();
      continue;
    }

    if (current.screen === "prs") {
      const { runRepoPrsPage, SplitResultScreen } = await import("./pages/repo-prs.js");
      // Loop so split can re-open the PRs page after completing, without a nav-stack flash.
      let prsLoop = true;
      while (prsLoop) {
        clearInkScreen();
        const prsResult = await runRepoPrsPage({ repo: current.repo });
        if (prsResult.action === "back") {
          prsLoop = false;
          break;
        }
        if (prsResult.action === "split") {
          const { launchSplitForPr } = await import("../split-view/launch-split.js");
          clearInkScreen();
          const splitResult = await launchSplitForPr({
            owner: prsResult.owner,
            repo: prsResult.repoName,
            prNumber: prsResult.prNumber
          });
          clearInkScreen();
          // Graceful cancel: user pressed q/Esc — skip the result screen.
          if (!splitResult.ok && splitResult.cancelled) {
            // Loop back to PRs page silently.
          } else {
            const resultMsg = splitResult.ok
              ? `Split complete — ${splitResult.newPrNumbers.length} new PR(s): ${splitResult.newPrNumbers.map((n) => `#${n}`).join(", ")}`
              : splitResult.reason;
            const { waitUntilExit } = render(
              React.createElement(SplitResultScreen, { ok: splitResult.ok, message: resultMsg })
            );
            await waitUntilExit();
          }
          // Loop back to re-show PRs page with fresh data.
        }
      }
      navStack.pop();
      continue;
    }

    // Unknown screen — bail
    navStack.pop();
  }
}

/**
 * Resolve current directory GitHub repo with an explicit reason on failure.
 * @returns {Promise<
 *   | { ok: true, repo: string, ref: string }
 *   | { ok: false, reason: "not_repo" | "auth_or_access" }
 * >}
 */
async function _resolveCwdRepo() {
  try {
    const { findGitRoot } = await import("../nugit-stack.js");
    const { getRepoFullNameFromGitRoot } = await import("../git-info.js");
    const { getRepoMetadata } = await import("../api-client.js");
    const { parseRepoFullName } = await import("../nugit-stack.js");

    const root = findGitRoot();
    if (!root) return { ok: false, reason: "not_repo" };
    const repoFull = getRepoFullNameFromGitRoot(root);
    const { owner, repo } = parseRepoFullName(repoFull);
    const meta = await getRepoMetadata(owner, repo);
    const ref = (meta && typeof meta.default_branch === "string" ? meta.default_branch : null) || "main";
    return { ok: true, repo: repoFull, ref };
  } catch {
    return { ok: false, reason: "auth_or_access" };
  }
}

/**
 * Fetch review hub data and render the ReviewHubInk UI.
 * @returns {Promise<{ kind: "back" | "quit" } | { kind: "pick", repo: string, viewerLogin: string }>}
 */
async function _runReviewHubScreen() {
  const { fetchReviewHubData } = await import("../review-hub/run-review-hub.js");
  const { ReviewHubInk } = await import("../review-hub/review-hub-ink.js");

  let hubData = /** @type {{ login: string, lines: import("../review-hub/review-hub-ink.js").HubLine[] } | null} */ (null);
  try {
    await withLoadingScreen("Loading repositories…", async () => {
      hubData = await fetchReviewHubData();
    });
  } catch (e) {
    console.error(String(/** @type {{ message?: string }} */ (e)?.message || e));
    return { kind: "back" };
  }

  if (!hubData) return { kind: "back" };

  const lines = hubData.lines;
  const login = hubData.login;

  if (!lines.filter((l) => l.kind === "repo").length) {
    console.error("No repositories visible to this token.");
    return { kind: "back" };
  }

  clearInkScreen();

  const result = { kind: /** @type {"back" | "quit" | "pick"} */ ("back"), repo: "", viewerLogin: "" };
  const { waitUntilExit } = render(
    React.createElement(ReviewHubInk, {
      lines,
      onPickRepo: (fullName) => {
        result.kind = "pick";
        result.repo = fullName;
        result.viewerLogin = login;
      },
      onBack: () => {
        result.kind = "back";
      }
    })
  );
  await waitUntilExit();

  if (result.kind === "pick") {
    return { kind: "pick", repo: result.repo, viewerLogin: result.viewerLogin };
  }
  return { kind: result.kind === "quit" ? "quit" : "back" };
}
