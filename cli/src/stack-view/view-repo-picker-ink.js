import React, { useEffect, useRef, useState } from "react";
import { Box, Text, useApp, useInput, render, useStdout } from "ink";
import chalk from "chalk";
import { parseSgrMouse, enableSgrMouse, disableSgrMouse, isWheelUp, isWheelDown } from "./sgr-mouse.js";
import { getRepoMetadata, searchRepositories } from "../api-client.js";
import { getRepoFullNameFromGitRoot } from "../git-info.js";
import { findGitRoot, parseRepoFullName } from "../nugit-stack.js";
import { clearInkScreen } from "./terminal-fullscreen.js";

/**
 * @typedef {{ repo: string, ref: string }} PickedRepoRef
 */

/**
 * Ink TUI: pick owner/repo; ref is the GitHub default branch unless you use CLI args.
 * @returns {Promise<PickedRepoRef>}
 */
/**
 * @returns {Promise<PickedRepoRef | null>}
 */
export async function runRepoPickerFlow() {
  const exitPayload = /** @type {{ result: PickedRepoRef | null }} */ ({ result: null });
  clearInkScreen();
  const { waitUntilExit } = render(React.createElement(ViewRepoPickerApp, { exitPayload }));
  await waitUntilExit();
  return exitPayload.result;
}

export async function renderViewRepoPicker() {
  const r = await runRepoPickerFlow();
  if (!r) {
    throw new Error("Cancelled.");
  }
  return r;
}

/**
 * @param {{ exitPayload: { result: PickedRepoRef | null } }} props
 */
function ViewRepoPickerApp({ exitPayload }) {
  const { exit } = useApp();
  const { stdout } = useStdout();
  /** @type {React.MutableRefObject<{ firstHitRow: number, viewStart: number, windowLen: number } | null>} */
  const resultsLayoutRef = useRef(null);
  /** @type {React.MutableRefObject<{ t: number, idx: number } | null>} */
  const lastResultsClickRef = useRef(null);

  useEffect(() => {
    enableSgrMouse(stdout);
    return () => disableSgrMouse(stdout);
  }, [stdout]);

  const root = findGitRoot();
  let cwdRepo = null;
  if (root) {
    try {
      cwdRepo = getRepoFullNameFromGitRoot(root);
    } catch {
      cwdRepo = null;
    }
  }

  /** @type {'home' | 'search' | 'results'} */
  const [step, setStep] = useState("home");
  const [searchLine, setSearchLine] = useState("");
  const [err, setErr] = useState(/** @type {string | null} */ (null));
  const [loading, setLoading] = useState(false);
  /** @type {{ full_name: string, description?: string }[]} */
  const [hits, setHits] = useState([]);
  const [cursor, setCursor] = useState(0);

  const finishWith = async (repoFull) => {
    setLoading(true);
    setErr(null);
    try {
      const { owner, repo } = parseRepoFullName(repoFull);
      const meta = await getRepoMetadata(owner, repo);
      const ref = meta.default_branch || "main";
      exitPayload.result = { repo: repoFull, ref };
      exit();
    } catch (e) {
      setErr(String(/** @type {{ message?: string }} */ (e)?.message || e));
      setLoading(false);
    }
  };

  const currentHit = hits.length ? hits[Math.min(cursor, hits.length - 1)] : null;

  useInput((input, key) => {
    if (loading) return;

    const mouse = parseSgrMouse(input);
    if (mouse && step === "results" && hits.length) {
      const L = resultsLayoutRef.current;
      if (!L) {
        return;
      }
      const { row, col, button, release } = mouse;
      if (col < 2) {
        return;
      }
      if (isWheelUp(button) || isWheelDown(button)) {
        if (isWheelDown(button)) {
          setCursor((c) => Math.min(c + 1, Math.max(0, hits.length - 1)));
        } else {
          setCursor((c) => Math.max(c - 1, 0));
        }
        return;
      }
      if (release) {
        return;
      }
      const local = row - L.firstHitRow;
      if (local >= 0 && local < L.windowLen) {
        const i = L.viewStart + local;
        setCursor(i);
        const hit = hits[i];
        if (hit) {
          const now = Date.now();
          const prev = lastResultsClickRef.current;
          const dbl = prev && prev.idx === i && now - prev.t < 480;
          lastResultsClickRef.current = { t: now, idx: i };
          if (dbl) {
            void finishWith(hit.full_name);
          }
        }
      }
      return;
    }

    if (key.escape || input === "q") {
      exitPayload.result = null;
      exit();
      return;
    }

    if (step === "home") {
      const homeBack =
        key.backspace || key.delete || input === "\x7f" || input === "\b";
      if (homeBack) {
        exitPayload.result = null;
        exit();
        return;
      }
      if (key.return && cwdRepo) {
        void finishWith(cwdRepo);
        return;
      }
      if (input === "s" || input === "/") {
        setStep("search");
        setSearchLine("");
        setErr(null);
      }
      return;
    }

    if (step === "search") {
      if (key.return) {
        const q = searchLine.trim();
        if (!q) {
          setErr("Enter a search query (e.g. user:octocat or a project name).");
          return;
        }
        setLoading(true);
        setErr(null);
        searchRepositories(q, 15, 1)
          .then((data) => {
            const items = Array.isArray(data.items) ? data.items : [];
            const mapped = items
              .map((it) =>
                it && typeof it === "object" && typeof it.full_name === "string"
                  ? { full_name: it.full_name, description: String(it.description || "").slice(0, 72) }
                  : null
              )
              .filter(Boolean);
            setHits(/** @type {{ full_name: string, description?: string }[]} */ (mapped));
            setCursor(0);
            setStep("results");
            if (!mapped.length) {
              setErr("No repositories matched.");
            }
          })
          .catch((e) => {
            setErr(String(e?.message || e));
            setStep("search");
          })
          .finally(() => setLoading(false));
        return;
      }
      if (key.backspace || key.delete) {
        setSearchLine((s) => s.slice(0, -1));
        return;
      }
      if (input && !key.ctrl && !key.meta) {
        setSearchLine((s) => s + input);
      }
      return;
    }

    if (step === "results") {
      if (/^[1-9]$/.test(input) && hits.length) {
        const n = Number.parseInt(input, 10) - 1;
        if (n < hits.length) {
          void finishWith(hits[n].full_name);
        }
        return;
      }
      if (input === "j" || key.downArrow) {
        setCursor((c) => Math.min(c + 1, Math.max(0, hits.length - 1)));
        return;
      }
      if (input === "k" || key.upArrow) {
        setCursor((c) => Math.max(c - 1, 0));
        return;
      }
      if ((key.return || input === " ") && currentHit) {
        void finishWith(currentHit.full_name);
        return;
      }
      if (input === "b") {
        setStep("search");
        setErr(null);
      }
    }
  });

  if (step === "home") {
    return React.createElement(
      Box,
      { flexDirection: "column", padding: 1 },
      React.createElement(Text, { color: "cyan", bold: true }, "nugit view — choose repository"),
      cwdRepo
        ? React.createElement(
            Text,
            null,
            chalk.whiteBright("Enter "),
            `this directory: ${chalk.bold(cwdRepo)}`
          )
        : React.createElement(Text, { dimColor: true }, "(no github.com remote — pick [s] to search)"),
      React.createElement(Text, null, chalk.gray("[s] or [/] "), "Search GitHub by user, name, or query"),
      React.createElement(Text, { dimColor: true }, "Backspace or [q] quit"),
      err ? React.createElement(Text, { color: "red" }, err) : null,
      loading ? React.createElement(Text, null, chalk.yellow("Loading…")) : null
    );
  }

  if (step === "search") {
    return React.createElement(
      Box,
      { flexDirection: "column", padding: 1 },
      React.createElement(Text, { color: "cyan", bold: true }, "Search repositories"),
      React.createElement(Text, { dimColor: true }, "Enter = search · Esc = cancel"),
      React.createElement(Text, null, chalk.bold("> "), searchLine || chalk.dim("(query)")),
      err ? React.createElement(Text, { color: "red" }, err) : null,
      loading ? React.createElement(Text, null, chalk.yellow("Searching…")) : null
    );
  }

  const VIEW = 12;
  const n = hits.length;
  const viewStart =
    n <= VIEW ? 0 : Math.max(0, Math.min(cursor - Math.floor(VIEW / 2), n - VIEW));
  const windowHits = hits.slice(viewStart, viewStart + VIEW);
  const firstHitRow = 2 + (n > VIEW ? 1 : 0);
  resultsLayoutRef.current = { firstHitRow, viewStart, windowLen: windowHits.length };

  return React.createElement(
    Box,
    { flexDirection: "column", padding: 1 },
    React.createElement(
      Text,
      { color: "cyan", bold: true },
      "Results — j/k · 1-9 open · Enter/Space · dbl-click · wheel · b back"
    ),
    n > VIEW
      ? React.createElement(
          Text,
          { dimColor: true },
          `Showing ${viewStart + 1}–${Math.min(viewStart + VIEW, n)} of ${n}`
        )
      : null,
    ...windowHits.map((h, localI) => {
      const i = viewStart + localI;
      return React.createElement(
        Text,
        { key: `${h.full_name}-${i}` },
        `${i === cursor ? "▶ " : "  "}${h.full_name} ${chalk.dim(h.description || "")}`
      );
    }),
    err && !hits.length ? React.createElement(Text, { color: "yellow" }, err) : null,
    loading ? React.createElement(Text, null, chalk.yellow("Opening…")) : null
  );
}
