/**
 * Build a single scrollable view: file text with deletions (from patch) and
 * additions/context aligned to the PR blob, so we do not duplicate a separate diff pane.
 *
 * @param {string} blobText
 * @param {string} patchText unified diff (may contain multiple files)
 * @param {string} filePath path in repo (e.g. src/a.ts)
 * @returns {{ text: string, kind: "add" | "del" | "ctx" }[] | null}
 */
export function buildMergedPreviewFromPatch(blobText, patchText, filePath) {
  if (!blobText || !patchText || !filePath) return null;
  const section = extractPatchSectionForFile(patchText, filePath);
  if (!section) return null;

  const blobLines = blobText.split(/\r\n|\r|\n/);
  let bi = 0;
  /** @type {{ text: string, kind: "add" | "del" | "ctx" }[]} */
  const out = [];
  const lines = section.split(/\n/);
  let inHunk = false;

  for (const line of lines) {
    if (line.startsWith("@@")) {
      inHunk = true;
      continue;
    }
    if (line.startsWith("\\")) continue;
    if (!inHunk) continue;
    if (line.length === 0) continue;
    const c = line[0];
    const rest = line.slice(1);
    if (c === "+") {
      const text = blobLines[bi] !== undefined ? blobLines[bi] : rest;
      out.push({ text, kind: "add" });
      bi += 1;
    } else if (c === " ") {
      const text = blobLines[bi] !== undefined ? blobLines[bi] : rest;
      out.push({ text, kind: "ctx" });
      bi += 1;
    } else if (c === "-") {
      out.push({ text: rest, kind: "del" });
    }
  }

  while (bi < blobLines.length) {
    out.push({ text: blobLines[bi], kind: "ctx" });
    bi += 1;
  }

  return out.length > 0 ? out : null;
}

/**
 * @param {string} patchText
 * @param {string} filePath
 * @returns {string | null}
 */
function extractPatchSectionForFile(patchText, filePath) {
  const norm = normalizePath(filePath);
  const blocks = patchText.split(/^diff --git /m);
  for (let b = 1; b < blocks.length; b++) {
    const block = "diff --git " + blocks[b];
    const head = block.slice(0, Math.min(block.length, 800));
    if (blockIncludesPath(head, norm)) {
      return block.trimEnd();
    }
  }
  if (blocks.length === 1 && patchText.includes("@@")) {
    if (patchTextIncludesFilePath(patchText, norm)) {
      return patchText.trimEnd();
    }
  }
  return null;
}

/**
 * @param {string} p
 */
function normalizePath(p) {
  return p.replace(/^a\//, "").replace(/^b\//, "").replace(/\\/g, "/");
}

/**
 * @param {string} head start of diff block
 * @param {string} norm
 */
function blockIncludesPath(head, norm) {
  const patterns = [
    `b/${norm}`,
    `b/${norm}\t`,
    `b/${norm}\n`,
    `/${norm}`,
    ` ${norm}`
  ];
  return patterns.some((x) => head.includes(x));
}

/**
 * @param {string} patchText
 * @param {string} norm
 */
function patchTextIncludesFilePath(patchText, norm) {
  return (
    patchText.includes(`+++ b/${norm}`) ||
    patchText.includes(`--- a/${norm}`) ||
    patchText.includes(`+++ b/${norm}\t`)
  );
}
