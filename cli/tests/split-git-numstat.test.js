/**
 * Unit tests for parseNumstat (split-git.js).
 * Tests the pure parsing logic with no git process or mocking required.
 */
import { describe, it, expect } from "vitest";
import { parseNumstat } from "../src/split-view/split-git.js";

describe("parseNumstat", () => {
  it("parses simple add/del lines", () => {
    const result = parseNumstat("5\t2\tsrc/foo.js\n3\t0\tsrc/bar.js\n");
    expect(result.get("src/foo.js")).toEqual({ add: 5, del: 2 });
    expect(result.get("src/bar.js")).toEqual({ add: 3, del: 0 });
  });

  it("handles deletion-only files", () => {
    const result = parseNumstat("0\t10\tsrc/old.js\n");
    expect(result.get("src/old.js")).toEqual({ add: 0, del: 10 });
  });

  it("handles binary files (- placeholder)", () => {
    const result = parseNumstat("-\t-\tassets/logo.png\n");
    expect(result.get("assets/logo.png")).toEqual({ add: 0, del: 0 });
  });

  it("handles renames with brace notation", () => {
    // git numstat rename: "3\t1\tsrc/{old.js => new.js}"
    const result = parseNumstat("3\t1\tsrc/{old.js => new.js}\n");
    expect(result.get("src/new.js")).toEqual({ add: 3, del: 1 });
    expect(result.has("src/old.js")).toBe(false);
  });

  it("handles renames with nested path prefix and suffix", () => {
    const result = parseNumstat("2\t0\tlib/{utils => helpers}/index.js\n");
    expect(result.get("lib/helpers/index.js")).toEqual({ add: 2, del: 0 });
  });

  it("ignores blank lines", () => {
    const result = parseNumstat("\n1\t1\tsrc/x.js\n\n");
    expect(result.size).toBe(1);
    expect(result.get("src/x.js")).toEqual({ add: 1, del: 1 });
  });

  it("returns empty map when input is empty", () => {
    expect(parseNumstat("").size).toBe(0);
  });

  it("handles multiple files in one pass", () => {
    const raw = [
      "10\t0\tnew-feature.js",
      "0\t5\tremoved.js",
      "3\t3\tmodified.js"
    ].join("\n");
    const result = parseNumstat(raw);
    expect(result.size).toBe(3);
    expect(result.get("new-feature.js")).toEqual({ add: 10, del: 0 });
    expect(result.get("removed.js")).toEqual({ add: 0, del: 5 });
    expect(result.get("modified.js")).toEqual({ add: 3, del: 3 });
  });
});
