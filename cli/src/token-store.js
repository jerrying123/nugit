import fs from "fs";
import path from "path";
import { getConfigDir } from "./user-config.js";

/** @returns {string} */
export function getGithubTokenPath() {
  return path.join(getConfigDir(), "github-token");
}

/**
 * @typedef {{
 *   token: string,
 *   kind?: "oauth" | "pat",
 *   login?: string,
 *   createdAt?: string,
 *   expiresAt?: string
 * }} StoredGithubTokenRecord
 */

/**
 * Parse token file that may be either plain token text (legacy) or JSON metadata.
 * @returns {StoredGithubTokenRecord | null}
 */
export function readStoredGithubTokenRecord() {
  const p = getGithubTokenPath();
  try {
    if (!fs.existsSync(p)) return null;
    const raw = fs.readFileSync(p, "utf8").trim();
    if (!raw) return null;
    if (raw.startsWith("{")) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && typeof parsed.token === "string") {
        return /** @type {StoredGithubTokenRecord} */ (parsed);
      }
    }
    // Legacy plaintext token format
    return { token: raw };
  } catch {
    return null;
  }
}

/** @returns {string} */
export function readStoredGithubToken() {
  return readStoredGithubTokenRecord()?.token || "";
}

/**
 * @param {string} token
 * @param {{ kind?: "oauth" | "pat", login?: string, expiresAt?: string }} [meta]
 */
export function writeStoredGithubToken(token, meta) {
  const dir = getConfigDir();
  fs.mkdirSync(dir, { recursive: true });
  const p = getGithubTokenPath();
  const record = /** @type {StoredGithubTokenRecord} */ ({
    token,
    ...(meta?.kind ? { kind: meta.kind } : {}),
    ...(meta?.login ? { login: meta.login } : {}),
    createdAt: new Date().toISOString(),
    ...(meta?.expiresAt ? { expiresAt: meta.expiresAt } : {})
  });
  fs.writeFileSync(p, JSON.stringify(record, null, 2) + "\n", {
    encoding: "utf8",
    mode: 0o600
  });
  try {
    fs.chmodSync(p, 0o600);
  } catch {
    /* Windows or FS without chmod */
  }
}

export function clearStoredGithubToken() {
  const p = getGithubTokenPath();
  try {
    if (fs.existsSync(p)) {
      fs.unlinkSync(p);
    }
  } catch {
    /* ignore */
  }
}

/**
 * Build a human-readable warning for token expiry windows.
 * Returns null when no warning should be shown.
 * @param {number} [thresholdDays]
 * @returns {string | null}
 */
export function getStoredGithubTokenExpiryWarning(thresholdDays = 14) {
  const rec = readStoredGithubTokenRecord();
  if (!rec || !rec.token || rec.kind !== "pat") return null;
  if (!rec.expiresAt) return null;
  const expiryMs = Date.parse(rec.expiresAt);
  if (!Number.isFinite(expiryMs)) return null;
  const nowMs = Date.now();
  const diffMs = expiryMs - nowMs;
  const dayMs = 24 * 60 * 60 * 1000;
  const days = Math.floor(diffMs / dayMs);
  if (days < 0) {
    return `Stored GitHub PAT appears expired (${rec.expiresAt}). Run \`nugit auth pat --token ...\` to refresh it.`;
  }
  if (days <= thresholdDays) {
    return `Stored GitHub PAT expires in ${days} day(s) (${rec.expiresAt}). Refresh with \`nugit auth pat --token ... --expires-at <YYYY-MM-DD>\`.`;
  }
  return null;
}
