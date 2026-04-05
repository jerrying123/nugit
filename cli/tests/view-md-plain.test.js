import { describe, expect, it } from "vitest";
import { markdownToPlainLines } from "../src/stack-view/view-md-plain.js";

describe("markdownToPlainLines", () => {
  it("strips headings and backticks", () => {
    const s = markdownToPlainLines("## Title\n`x` and **b**");
    expect(s).toContain("Title");
    expect(s).not.toContain("##");
    expect(s).toContain("x");
    expect(s).toContain("b");
    expect(s).not.toContain("**");
  });

  it("handles empty", () => {
    expect(markdownToPlainLines("")).toBe("");
  });
});
