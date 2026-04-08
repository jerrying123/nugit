import {
  getStoredGithubTokenExpiryWarning,
  readStoredGithubTokenRecord
} from "./token-store.js";

let hasPrintedExpiryNotice = false;

/**
 * PAT / OAuth token for GitHub API: env first, then saved device-flow file.
 * @returns {string}
 */
export function resolveGithubToken() {
  const forceStored = process.env.NUGIT_FORCE_STORED_TOKEN === "1";
  if (!forceStored && process.env.NUGIT_USER_TOKEN) return process.env.NUGIT_USER_TOKEN;
  if (!forceStored && process.env.STACKPR_USER_TOKEN) return process.env.STACKPR_USER_TOKEN;

  const rec = readStoredGithubTokenRecord();
  const tok = rec?.token || "";
  if (tok && !hasPrintedExpiryNotice) {
    const msg = getStoredGithubTokenExpiryWarning(14);
    if (msg) {
      console.error(msg);
    }
    hasPrintedExpiryNotice = true;
  }
  return tok;
}
