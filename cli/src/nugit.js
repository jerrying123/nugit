#!/usr/bin/env node
import chalk from "chalk";
import { Command } from "commander";
import {
  startDeviceFlow,
  pollDeviceFlow,
  pollDeviceFlowUntilComplete,
  getToken,
  savePat,
  authMe
} from "./api-client.js";
import { findGitRoot, parseRepoFullName } from "./nugit-stack.js";
import { runNugitViewEntry } from "./stack-view/run-view-entry.js";
import { getRepoFullNameFromGitRoot } from "./git-info.js";
import {
  runConfigInit,
  runConfigShow,
  runConfigSet,
  runEnvExport
} from "./nugit-config.js";
import { openInBrowser } from "./open-browser.js";
import {
  writeStoredGithubToken,
  clearStoredGithubToken,
  getGithubTokenPath
} from "./token-store.js";
import { getConfigPath } from "./user-config.js";
import { runNugitTui } from "./tui/run-tui.js";

/**
 * Rewrite top-level `--token` flag to an internal alias to avoid colliding with
 * `nugit auth pat --token <token>`.
 *
 * Supported:
 * - `nugit --token ...`           -> `nugit --stored-token ...`
 * - `nugit auth pat --token ...`  -> unchanged
 *
 * @param {string[]} argv
 */
function normalizeTopLevelTokenFlag(argv) {
  const isAuthPat = argv[0] === "auth" && argv[1] === "pat";
  if (isAuthPat) return argv;
  /** @type {string[]} */
  const out = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--token") {
      const next = argv[i + 1];
      if (next && !next.startsWith("-")) {
        throw new Error(
          "Top-level `--token` is now a flag with no value. " +
          "Use `nugit --token --repo owner/repo` to force stored token, or `nugit auth pat --token <token>` to store a PAT."
        );
      }
      out.push("--stored-token");
      continue;
    }
    out.push(a);
  }
  return out;
}

const program = new Command();
program.name("nugit").description("Nugit — browse and review stacked GitHub PRs");

// ---------------------------------------------------------------------------
// Default: TTY → launch the TUI; non-TTY scripting flags supported
//
//   nugit                         → TUI (home screen)
//   nugit --repo owner/repo       → TUI starting from that repo's stack viewer
//   nugit --no-tui --repo o/r     → print stack summary (non-interactive)
//   nugit --review-hub            → TUI review hub
//   nugit --no-tui --review-hub   → print sorted repo list
// ---------------------------------------------------------------------------

program
  .option("--no-tui", "Non-interactive: print stack summary or repo list to stdout")
  .option("--repo <owner/repo>", "Skip home screen and open this repo directly")
  .option("--ref <branch>", "Branch or SHA for --repo (default: GitHub default branch)")
  .option("--stored-token", "Use stored GitHub token file for this run (ignore env token overrides)")
  .option("--review-hub", "Open review hub instead of home screen")
  .option("--auto-apply", "With --review-hub: auto-approve allowlisted PRs when stale approval + merge-only delta")
  .action(async (opts) => {
    const tty = process.stdin.isTTY && process.stdout.isTTY;
    if (opts.storedToken) {
      // Force stored-token resolution path globally for this process.
      process.env.NUGIT_FORCE_STORED_TOKEN = "1";
      const tok = getToken();
      if (!tok) {
        throw new Error(
          `No stored token found at ${getGithubTokenPath()}. ` +
          "Run `nugit auth login` or `nugit auth pat --token <token>` first."
        );
      }
      // Validate the stored token early so the failure mode is explicit.
      await authMe();
    }

    if (opts.reviewHub) {
      if (!opts.tui || !tty) {
        const { runReviewHub } = await import("./review-hub/run-review-hub.js");
        await runReviewHub({ noTui: true, autoApply: !!opts.autoApply });
        return;
      }
      await runNugitTui({ startAt: "review_hub" });
      return;
    }

    if (opts.repo) {
      const repoFull = String(opts.repo);
      if (!opts.tui || !tty) {
        await runNugitViewEntry(repoFull, opts.ref, { noTui: true });
        return;
      }
      await runNugitTui({ startRepo: repoFull, startRef: opts.ref });
      return;
    }

    if (tty) {
      await runNugitTui({});
    } else {
      program.outputHelp();
    }
  });

// ---------------------------------------------------------------------------
// auth
// ---------------------------------------------------------------------------

const auth = new Command("auth").description("GitHub authentication");

auth
  .command("login")
  .description(
    "OAuth device flow: opens browser (pre-filled code), waits for approval, saves token metadata to ~/.config/nugit/github-token. " +
      "Uses bundled OAuth App client id unless GITHUB_OAUTH_CLIENT_ID is set."
  )
  .option("--no-browser", "Do not launch a browser (open the printed URL yourself)", false)
  .option("--no-wait", "Only request a device code and print instructions (use nugit auth poll --device-code …)", false)
  .option("--json", "With --no-wait: raw device response. Otherwise: { login, token_path } after save", false)
  .action(async (opts) => {
    const result = await startDeviceFlow();
    const deviceCode = result.device_code;
    if (!deviceCode || typeof deviceCode !== "string") throw new Error("GitHub did not return device_code");
    const interval = Number(result.interval) || 5;

    if (opts.noWait) {
      if (opts.json) {
        console.log(JSON.stringify(result, null, 2));
      } else if (result.verification_uri && result.user_code) {
        console.error(`Open ${result.verification_uri} and enter code ${chalk.bold(String(result.user_code))}`);
        console.error(`Then: ${chalk.bold(`nugit auth poll --device-code ${deviceCode}`)} (poll every ${interval}s)`);
      }
      return;
    }

    const baseUri = String(result.verification_uri || "https://github.com/login/device");
    const userCode = result.user_code != null ? String(result.user_code) : "";
    const sep = baseUri.includes("?") ? "&" : "?";
    const verifyUrl = userCode ? `${baseUri}${sep}user_code=${encodeURIComponent(userCode)}` : baseUri;

    if (opts.noBrowser) {
      console.error(`Open in your browser:\n  ${chalk.blue.underline(verifyUrl)}`);
    } else {
      try {
        openInBrowser(verifyUrl);
        console.error(`Opened browser: ${chalk.dim(verifyUrl)}`);
      } catch {
        console.error(`Could not open a browser. Open:\n  ${chalk.blue.underline(verifyUrl)}`);
      }
    }
    if (userCode) console.error(`If prompted, code: ${chalk.bold(userCode)}`);
    console.error(chalk.dim("\nWaiting for you to authorize on GitHub…\n"));

    const final = await pollDeviceFlowUntilComplete(deviceCode, interval);
    if (!final.access_token) throw new Error("No access_token from GitHub");
    const me = await savePat(final.access_token);
    writeStoredGithubToken(final.access_token, { kind: "oauth", login: String(me.login || "") });
    const tokenPath = getGithubTokenPath();
    if (opts.json) {
      console.log(JSON.stringify({ login: me.login, token_path: tokenPath, saved: true }, null, 2));
    } else {
      console.error(chalk.green(`\nSigned in as ${chalk.bold(String(me.login))}. Token saved to ${chalk.cyan(tokenPath)}`));
      console.error(
        chalk.dim(
          "Future `nugit` runs will use this token automatically. " +
            "Environment variables NUGIT_USER_TOKEN / STACKPR_USER_TOKEN override the file if set."
        )
      );
    }
  });

auth
  .command("poll")
  .description("Complete GitHub device flow (polls until authorized); or --once for a single poll")
  .requiredOption("--device-code <code>", "device_code from nugit auth login")
  .option("--interval <sec>", "Initial poll interval from login response", "5")
  .option("--once", "Single poll only (manual retry)", false)
  .action(async (opts) => {
    const interval = Number.parseInt(String(opts.interval), 10) || 5;
    const result = opts.once
      ? await pollDeviceFlow(opts.deviceCode, interval)
      : await pollDeviceFlowUntilComplete(opts.deviceCode, interval);
    if (result.pending) {
      console.log(JSON.stringify(result, null, 2));
      console.error("Still pending; run again with --once or omit --once to wait.");
      return;
    }
    if (result.access_token) {
      await savePat(result.access_token);
      const who = await authMe();
      writeStoredGithubToken(result.access_token, { kind: "oauth", login: String(who?.login || "") });
      console.error(`\nToken saved to ${chalk.cyan(getGithubTokenPath())} (signed in as ${chalk.bold(String((await authMe()).login))}).`);
    }
  });

auth
  .command("logout")
  .description("Remove saved OAuth/PAT file (~/.config/nugit/github-token); does not unset env vars")
  .action(() => {
    clearStoredGithubToken();
    console.error(chalk.dim(`Removed ${getGithubTokenPath()} (if it existed).`));
  });

auth
  .command("pat")
  .description("Validate PAT against GitHub (GET /user) and store it in ~/.config/nugit/github-token")
  .requiredOption("--token <token>", "GitHub PAT")
  .option("--expires-at <date>", "Optional PAT expiration date (YYYY-MM-DD or ISO timestamp) for expiry warnings")
  .option("--no-store", "Validate only; do not save token file")
  .option("--json", "Print full response", false)
  .action(async (opts) => {
    if (opts.expiresAt) {
      const t = Date.parse(String(opts.expiresAt));
      if (!Number.isFinite(t)) {
        throw new Error("Invalid --expires-at. Use YYYY-MM-DD or ISO timestamp.");
      }
    }
    const result = await savePat(opts.token);
    if (opts.store) {
      writeStoredGithubToken(String(opts.token), {
        kind: "pat",
        login: String(result.login || result.me?.login || ""),
        ...(opts.expiresAt ? { expiresAt: String(opts.expiresAt) } : {})
      });
    }
    if (opts.json) {
      console.log(JSON.stringify({
        ...result,
        ...(opts.store ? { token_path: getGithubTokenPath(), stored: true } : { stored: false }),
        ...(opts.expiresAt ? { expires_at: String(opts.expiresAt) } : {})
      }, null, 2));
    } else {
      const login = result.login || result.me?.login;
      console.log(login ? chalk.green(`Token valid — signed in as ${chalk.bold(String(login))}`) : chalk.green("Token valid"));
      if (opts.store) {
        console.error(chalk.dim(`Stored token at ${getGithubTokenPath()}`));
      }
      if (opts.expiresAt) {
        console.error(chalk.dim(`Recorded PAT expiry: ${String(opts.expiresAt)}`));
      }
    }
  });

auth
  .command("whoami")
  .description("Print GitHub login for your token")
  .option("--json", "Print full JSON", false)
  .action(async (opts) => {
    const me = await authMe();
    if (opts.json) {
      console.log(JSON.stringify(me, null, 2));
    } else {
      const login = me && typeof me.login === "string" ? me.login : "(unknown)";
      console.log(login);
    }
  });

program.addCommand(auth);

// ---------------------------------------------------------------------------
// config
// ---------------------------------------------------------------------------

const config = new Command("config").description(
  "Persist install root + .env path for `eval \"$(nugit env)\"`"
);

config
  .command("init")
  .description("Write ~/.config/nugit/config.json (defaults: this repo root + <root>/.env)")
  .option("--install-root <path>", "Nugit monorepo root (contains scripts/ and cli/)")
  .option("--env-file <path>", "Dotenv file to load (default: <install-root>/.env)")
  .option("--working-directory <path>", "Default cwd when running `nugit start` (optional)")
  .action(async (opts) => {
    runConfigInit({ installRoot: opts.installRoot, envFile: opts.envFile, workingDirectory: opts.workingDirectory });
  });

config
  .command("show")
  .description("Print saved config JSON")
  .action(() => runConfigShow());

config
  .command("path")
  .description("Print path to config.json")
  .action(() => console.log(getConfigPath()));

config
  .command("set")
  .description("Set install-root, env-file, or working-directory")
  .argument("<key>", "install-root | env-file | working-directory")
  .argument("<value>", "path")
  .action((key, value) => runConfigSet(key, value));

program.addCommand(config);

// ---------------------------------------------------------------------------
// env
// ---------------------------------------------------------------------------

program
  .command("env")
  .description("Print export lines from saved config — bash/zsh: eval \"$(nugit env)\"")
  .option("--fish", "Emit fish `set -gx` instead of sh export", false)
  .action(async (opts) => {
    runEnvExport(opts.fish ? "fish" : "bash");
  });

// ---------------------------------------------------------------------------
// split
// ---------------------------------------------------------------------------

program
  .command("split")
  .description(
    "Split one PR into layered branches and new GitHub PRs (TUI assigns files to layers)"
  )
  .requiredOption("--pr <n>", "PR number to split")
  .option("--dry-run", "Materialize local branches only; do not push or create PRs", false)
  .option("--remote <name>", "Git remote name", "origin")
  .action(async (opts) => {
    const root = findGitRoot();
    if (!root) throw new Error("Not inside a git repository");
    const repoFull = getRepoFullNameFromGitRoot(root);
    const { owner, repo: repoName } = parseRepoFullName(repoFull);
    const n = Number.parseInt(String(opts.pr), 10);
    if (!Number.isFinite(n) || n < 1) throw new Error("Invalid --pr");
    const { runSplitCommand } = await import("./split-view/run-split.js");
    await runSplitCommand({ root, owner, repo: repoName, prNumber: n, dryRun: opts.dryRun, remote: opts.remote });
  });

// ---------------------------------------------------------------------------
// Parse
// ---------------------------------------------------------------------------

const normalizedArgv = normalizeTopLevelTokenFlag(process.argv.slice(2));
if (normalizedArgv.includes("--stored-token")) {
  process.env.NUGIT_FORCE_STORED_TOKEN = "1";
}
program.parseAsync(normalizedArgv, { from: "user" }).catch((error) => {
  console.error(error.message || error);
  process.exit(1);
});
