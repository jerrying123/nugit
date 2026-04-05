import { findGitRoot } from "../nugit-stack.js";
import { runStackViewCommand } from "./run-stack-view.js";
import { runRepoPickerFlow } from "./view-repo-picker-ink.js";
import { RepoPickerBackError } from "./repo-picker-back.js";
import { enterAlternateScreen, leaveAlternateScreen } from "./terminal-fullscreen.js";
import { getRepoFullNameFromGitRoot } from "../git-info.js";

/**
 * @param {boolean} noTui
 * @param {() => Promise<void>} fn
 */
async function withViewFullscreen(noTui, fn) {
  const tty = process.stdin.isTTY && process.stdout.isTTY;
  if (tty && !noTui) {
    enterAlternateScreen(process.stdout);
    try {
      await fn();
    } finally {
      leaveAlternateScreen(process.stdout);
    }
  } else {
    await fn();
  }
}

/**
 * Resolve CLI args and open the stack viewer (remote repo by coords, repo picker, or current dir inference).
 * @param {string | undefined} repoPos
 * @param {string | undefined} refPos
 * @param {{ noTui?: boolean, repo?: string, ref?: string, file?: string, reviewAutoapply?: boolean }} opts
 */
export async function runNugitViewEntry(repoPos, refPos, opts) {
  if (opts.file) {
    await withViewFullscreen(!!opts.noTui, () =>
      runStackViewCommand({ file: opts.file, noTui: opts.noTui })
    );
    return;
  }

  const explicitRepo = (repoPos && String(repoPos).trim()) || (opts.repo && String(opts.repo).trim()) || "";
  const explicitRef = (refPos && String(refPos).trim()) || (opts.ref && String(opts.ref).trim()) || "";

  const tty = process.stdin.isTTY && process.stdout.isTTY;

  if (!tty || opts.noTui) {
    if (explicitRepo) {
      await withViewFullscreen(!!opts.noTui, () =>
        runStackViewCommand({
          repo: explicitRepo,
          ref: explicitRef || undefined,
          noTui: opts.noTui,
          reviewAutoapply: opts.reviewAutoapply
        })
      );
      return;
    }

    // Non-TTY with no explicit repo: infer from git remote
    const root = findGitRoot();
    let inferredRepo = null;
    if (root) {
      try { inferredRepo = getRepoFullNameFromGitRoot(root); } catch { inferredRepo = null; }
    }
    if (inferredRepo) {
      await withViewFullscreen(!!opts.noTui, () =>
        runStackViewCommand({ repo: inferredRepo, noTui: opts.noTui, reviewAutoapply: opts.reviewAutoapply })
      );
      return;
    }

    throw new Error(
      "nugit view: pass owner/repo and optional ref, or run inside a git clone with a github.com remote. " +
        "Sign in with `nugit auth login` or set NUGIT_USER_TOKEN when GitHub returns 401."
    );
  }

  // TTY: use the repo picker flow (or jump straight to current dir)
  let autoRepo = null;
  if (explicitRepo) {
    autoRepo = explicitRepo;
  } else {
    const root = findGitRoot();
    if (root) {
      try { autoRepo = getRepoFullNameFromGitRoot(root); } catch { autoRepo = null; }
    }
  }

  await withViewFullscreen(false, async () => {
    let firstRun = true;
    for (;;) {
      let useRepo;
      if (firstRun && autoRepo) {
        useRepo = autoRepo;
      } else {
        const picked = await runRepoPickerFlow();
        if (!picked) return;
        useRepo = picked.repo;
      }
      firstRun = false;
      try {
        await runStackViewCommand({
          repo: useRepo,
          ref: (useRepo === explicitRepo && explicitRef) ? explicitRef : undefined,
          noTui: false,
          reviewAutoapply: opts.reviewAutoapply,
          allowBackToRepoPicker: true
        });
        break;
      } catch (e) {
        if (e instanceof RepoPickerBackError) continue;
        throw e;
      }
    }
  });
}
