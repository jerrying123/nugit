import { describe, it, expect } from "vitest";
import { diffLineToGitHub } from "../src/stack-view/diff-line-map.js";

const SAMPLE_PATCH = [
  "@@ -10,6 +10,7 @@ function foo() {",
  "   const a = 1;",
  "   const b = 2;",
  "+  const c = 3;",
  "   const d = 4;",
  "-  const e = 5;",
  "   const f = 6;"
];

describe("diffLineToGitHub", () => {
  it("returns null for hunk header lines", () => {
    expect(diffLineToGitHub(SAMPLE_PATCH, 0)).toBeNull();
  });

  it("maps first context line to RIGHT with correct line number", () => {
    const r = diffLineToGitHub(SAMPLE_PATCH, 1);
    expect(r).toEqual({ line: 10, side: "RIGHT" });
  });

  it("maps second context line", () => {
    const r = diffLineToGitHub(SAMPLE_PATCH, 2);
    expect(r).toEqual({ line: 11, side: "RIGHT" });
  });

  it("maps added line to RIGHT", () => {
    const r = diffLineToGitHub(SAMPLE_PATCH, 3);
    expect(r).toEqual({ line: 12, side: "RIGHT" });
  });

  it("maps context after addition (new-file line advances)", () => {
    const r = diffLineToGitHub(SAMPLE_PATCH, 4);
    expect(r).toEqual({ line: 13, side: "RIGHT" });
  });

  it("maps deleted line to LEFT", () => {
    const r = diffLineToGitHub(SAMPLE_PATCH, 5);
    expect(r).toEqual({ line: 13, side: "LEFT" });
  });

  it("maps context after deletion", () => {
    const r = diffLineToGitHub(SAMPLE_PATCH, 6);
    expect(r).toEqual({ line: 14, side: "RIGHT" });
  });

  it("returns null for out-of-range index", () => {
    expect(diffLineToGitHub(SAMPLE_PATCH, -1)).toBeNull();
    expect(diffLineToGitHub(SAMPLE_PATCH, 99)).toBeNull();
  });

  it("returns null for --- / +++ header lines", () => {
    const lines = ["--- a/file.js", "+++ b/file.js", "@@ -1,2 +1,2 @@", " ok"];
    expect(diffLineToGitHub(lines, 0)).toBeNull();
    expect(diffLineToGitHub(lines, 1)).toBeNull();
    expect(diffLineToGitHub(lines, 3)).toEqual({ line: 1, side: "RIGHT" });
  });

  it("handles multiple hunks", () => {
    const lines = [
      "@@ -1,3 +1,3 @@",
      " a",
      "-b",
      "+B",
      "@@ -20,2 +20,3 @@",
      " x",
      "+y",
      " z"
    ];
    expect(diffLineToGitHub(lines, 2)).toEqual({ line: 2, side: "LEFT" });
    expect(diffLineToGitHub(lines, 3)).toEqual({ line: 2, side: "RIGHT" });
    expect(diffLineToGitHub(lines, 5)).toEqual({ line: 20, side: "RIGHT" });
    expect(diffLineToGitHub(lines, 6)).toEqual({ line: 21, side: "RIGHT" });
    expect(diffLineToGitHub(lines, 7)).toEqual({ line: 22, side: "RIGHT" });
  });
});
