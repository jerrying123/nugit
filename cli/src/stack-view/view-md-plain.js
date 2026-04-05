/**
 * Very small markdown → readable plain text for TUI PR bodies (no new deps).
 * @param {string} md
 * @returns {string}
 */
export function markdownToPlainLines(md) {
  if (!md || typeof md !== "string") {
    return "";
  }
  let s = md.replace(/\r\n/g, "\n");
  s = s.replace(/```[\s\S]*?```/g, (block) => {
    const inner = block.replace(/^```\w*\n?/, "").replace(/```$/, "");
    return "\n" + inner.trim() + "\n";
  });
  s = s.replace(/^#{1,6}\s+/gm, "");
  s = s.replace(/^\s*[-*+]\s+/gm, "• ");
  s = s.replace(/`([^`]+)`/g, "$1");
  s = s.replace(/\*\*([^*]+)\*\*/g, "$1");
  s = s.replace(/\*([^*]+)\*/g, "$1");
  s = s.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
  s = s.replace(/\n{3,}/g, "\n\n");
  return s.trim();
}
