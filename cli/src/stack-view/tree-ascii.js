/**
 * Build navigable ASCII tree rows from GitHub flat git/trees entries (sorted paths).
 * @param {{ path: string, type: string }[]} entries
 * @returns {{ text: string, path: string | null, isFile: boolean }[]}
 */
export function buildAsciiTreeRows(entries) {
  if (!entries.length) {
    return [];
  }

  /** @typedef {{ children: Map<string, Node>, isFile: boolean, fullPath: string }} Node */
  /** @type {Map<string, Node>} */
  const root = new Map();

  /**
   * @param {Map<string, Node>} level
   * @param {string[]} parts
   * @param {boolean} isBlob
   * @param {string} fullPath
   */
  function ensurePath(level, parts, isBlob, fullPath) {
    if (parts.length === 0) return;
    const [head, ...rest] = parts;
    if (!level.has(head)) {
      level.set(head, { children: new Map(), isFile: false, fullPath: "" });
    }
    const n = /** @type {Node} */ (level.get(head));
    if (rest.length === 0) {
      n.isFile = isBlob;
      n.fullPath = fullPath;
    } else {
      ensurePath(n.children, rest, isBlob, fullPath);
    }
  }

  for (const e of entries) {
    const parts = e.path.split("/").filter(Boolean);
    if (parts.length === 0) continue;
    const isBlob = e.type === "blob";
    ensurePath(root, parts, isBlob, e.path);
  }

  /** @type {{ text: string, path: string | null, isFile: boolean }[]} */
  const out = [];

  /**
   * @param {Map<string, Node>} nodeMap
   * @param {string} prefix
   */
  function walk(nodeMap, prefix) {
    const keys = [...nodeMap.keys()].sort((a, b) => a.localeCompare(b));
    keys.forEach((key, i) => {
      const last = i === keys.length - 1;
      const node = /** @type {Node} */ (nodeMap.get(key));
      // Box-drawing: ├── / └── (tee and corner) + │ continuation
      const branch = last ? "\u2514\u2500\u2500 " : "\u251c\u2500\u2500 ";
      const name = node.isFile ? key : `${key}/`;
      const line = prefix + branch + name;
      out.push({
        text: line,
        path: node.isFile ? node.fullPath : null,
        isFile: node.isFile
      });
      if (node.children.size > 0) {
        const ext = last ? "    " : "\u2502   ";
        walk(node.children, prefix + ext);
      }
    });
  }

  walk(root, "");
  return out;
}
