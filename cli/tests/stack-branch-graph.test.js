import { describe, it, expect } from "vitest";
import {
  buildStackBranchGraphLines,
  discoveryPrsToGraphRows
} from "../src/stack-view/stack-branch-graph.js";

function stripAnsi(s) {
  return s.replace(/\x1b\[[0-9;]*m/g, "");
}

describe("buildStackBranchGraphLines", () => {
  it("connects tip to base for two PRs (vertical rail + corner)", () => {
    const rows = [
      { entry: { pr_number: 1 }, pull: { head: { ref: "base" } } },
      { entry: { pr_number: 2 }, pull: { head: { ref: "tip" } } }
    ];
    const lines = buildStackBranchGraphLines(rows, 1, 10, 40);
    expect(lines.length).toBe(2);
    expect(stripAnsi(lines[0])).toContain("\u2502");
    expect(stripAnsi(lines[1])).toContain("\u2514");
  });

  it("single PR has no vertical rail before the node", () => {
    const rows = [{ entry: { pr_number: 1 }, pull: { head: { ref: "only" } } }];
    const lines = buildStackBranchGraphLines(rows, 0, 10, 40);
    expect(lines.length).toBe(1);
    expect(stripAnsi(lines[0])).not.toContain("\u2502");
  });

  it("three PRs include spine between tip and base", () => {
    const rows = [
      { entry: { pr_number: 1 }, pull: { head: { ref: "a" } } },
      { entry: { pr_number: 2 }, pull: { head: { ref: "b" } } },
      { entry: { pr_number: 3 }, pull: { head: { ref: "c" } } }
    ];
    const lines = buildStackBranchGraphLines(rows, 2, 10, 40);
    expect(lines.length).toBe(3);
    const flat = lines.map(stripAnsi).join("\n");
    expect(flat).toContain("\u2502");
    expect(flat).toContain("\u2514");
  });

  it("fullBranchNames keeps long head refs on the line", () => {
    const rows = [
      { entry: { pr_number: 6 }, pull: { head: { ref: "feature/very-long-branch-name" } } }
    ];
    const lines = buildStackBranchGraphLines(rows, 0, 10, 12, { fullBranchNames: true });
    expect(stripAnsi(lines[0])).toContain("feature/very-long-branch-name");
    expect(stripAnsi(lines[0])).not.toContain("\u2026");
  });

  it("muted mode uses hollow nodes only (filled node on selected PR when not muted)", () => {
    const rows = [
      { entry: { pr_number: 1 }, pull: { head: { ref: "a" } } },
      { entry: { pr_number: 2 }, pull: { head: { ref: "b" } } }
    ];
    const loud = buildStackBranchGraphLines(rows, 1, 10, 40, { muted: false }).join("\n");
    const quiet = buildStackBranchGraphLines(rows, 1, 10, 40, { muted: true }).join("\n");
    expect(stripAnsi(loud)).toContain("\u25cf");
    expect(stripAnsi(quiet)).not.toContain("\u25cf");
    expect(stripAnsi(quiet)).toContain("\u25cb");
  });
});

describe("discoveryPrsToGraphRows", () => {
  it("maps head_branch to pull.head.ref", () => {
    const rows = discoveryPrsToGraphRows({
      prs: [
        { pr_number: 10, head_branch: "feat/a" },
        { pr_number: 11, head_branch: "feat/b" }
      ]
    });
    expect(rows).toHaveLength(2);
    expect(rows[0].pull.head.ref).toBe("feat/a");
    expect(rows[1].pull.head.ref).toBe("feat/b");
  });
});
