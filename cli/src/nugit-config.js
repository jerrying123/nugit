/**
 * Config-related actions for the `nugit config` and `nugit env` commands.
 * Extracted from the former nugit-start.js.
 */
import fs from "fs";
import path from "path";
import {
  expandUserPath,
  getConfigPath,
  inferMonorepoRootFromCli,
  readUserConfig,
  writeUserConfig,
  buildStartEnv
} from "./user-config.js";

/**
 * @param {object} opts
 * @param {string} [opts.installRoot]
 * @param {string} [opts.envFile]
 * @param {string} [opts.workingDirectory]
 */
export function runConfigInit(opts) {
  const root = path.resolve(expandUserPath(opts.installRoot || inferMonorepoRootFromCli()));
  const defaultEnv = path.join(root, ".env");
  const envFile = expandUserPath(opts.envFile || defaultEnv);
  const cfg = { installRoot: root, envFile };
  if (opts.workingDirectory) cfg.workingDirectory = expandUserPath(opts.workingDirectory);
  writeUserConfig(cfg);
  console.error(`Wrote ${getConfigPath()}`);
  console.error(`  installRoot: ${root}`);
  console.error(`  envFile: ${envFile}`);
  if (!fs.existsSync(envFile)) {
    console.error("  (env file does not exist yet — create it or run: nugit config set env-file <path>)");
  }
  if (cfg.workingDirectory) console.error(`  workingDirectory: ${cfg.workingDirectory}`);
}

export function runConfigShow() {
  console.log(JSON.stringify(readUserConfig(), null, 2));
}

/**
 * @param {string} key
 * @param {string} value
 */
export function runConfigSet(key, value) {
  const c = readUserConfig();
  const k = key.toLowerCase().replace(/_/g, "-");
  if (k === "install-root") {
    c.installRoot = path.resolve(expandUserPath(value));
  } else if (k === "env-file") {
    c.envFile = expandUserPath(value);
  } else if (k === "working-directory" || k === "cwd") {
    c.workingDirectory = expandUserPath(value);
  } else {
    throw new Error(`Unknown key "${key}". Use: install-root | env-file | working-directory`);
  }
  writeUserConfig(c);
  console.error(`Updated ${getConfigPath()}`);
}

/**
 * @param {"bash" | "fish"} shell
 */
export function runEnvExport(shell) {
  const cfg = readUserConfig();
  let env;
  try {
    env = buildStartEnv(cfg);
  } catch (e) {
    console.error(String(e?.message || e));
    process.exit(1);
  }
  const entries = Object.entries(env);
  if (shell === "fish") {
    for (const [k, v] of entries) {
      if (v !== undefined) console.log(`set -gx ${k} ${JSON.stringify(v)};`);
    }
  } else {
    for (const [k, v] of entries) {
      if (v !== undefined) console.log(`export ${k}=${JSON.stringify(v)}`);
    }
  }
}
