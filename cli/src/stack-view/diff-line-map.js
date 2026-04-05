/**
 * Map a 0-based index in a unified diff (patch) line array to the GitHub
 * pull-request review comment `line` and `side` fields.
 *
 * GitHub's `line` is the **1-based** line number in the *final* (RIGHT) or
 * *original* (LEFT) file at that position in the hunk.  Context lines map to
 * RIGHT/line in the new file.  `+` lines map to RIGHT.  `-` lines map to LEFT.
 *
 * Header lines (`@@`, `---`, `+++`) are not commentable — returns null.
 *
 * @param {string[]} patchLines  the `patch` string split by `\n`
 * @param {number} idx  0-based index into `patchLines`
 * @returns {{ line: number, side: "LEFT" | "RIGHT" } | null}
 */
export function diffLineToGitHub(patchLines, idx) {
  if (idx < 0 || idx >= patchLines.length) {
    return null;
  }
  const target = patchLines[idx];
  if (
    target.startsWith("@@") ||
    target.startsWith("--- ") ||
    target.startsWith("+++ ") ||
    target.startsWith("diff ")
  ) {
    return null;
  }

  let oldLine = 0;
  let newLine = 0;

  for (let i = 0; i <= idx; i++) {
    const ln = patchLines[i];
    if (ln.startsWith("@@")) {
      const m = ln.match(/@@ -(\d+)(?:,\d+)? \+(\d+)/);
      if (m) {
        oldLine = Number(m[1]);
        newLine = Number(m[2]);
      }
      continue;
    }
    if (ln.startsWith("--- ") || ln.startsWith("+++ ") || ln.startsWith("diff ")) {
      continue;
    }
    if (i === idx) {
      break;
    }
    if (ln.startsWith("+")) {
      newLine++;
    } else if (ln.startsWith("-")) {
      oldLine++;
    } else {
      oldLine++;
      newLine++;
    }
  }

  if (target.startsWith("-")) {
    return { line: oldLine, side: "LEFT" };
  }
  return { line: newLine, side: "RIGHT" };
}
