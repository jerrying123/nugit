import chalk from "chalk";
import { describe, it, expect } from "vitest";
import { buildPickStackOverviewLines } from "../src/stack-view/stack-pick-graph.js";

chalk.level = 3;

function stripAnsi(s) {
  return s.replace(/\x1b\[[0-9;]*m/g, "");
}

describe("buildPickStackOverviewLines", () => {
  const stacks = [
    { tip_pr_number: 12, tip_head_branch: "a" },
    { tip_pr_number: 9, tip_head_branch: "b" }
  ];

  it("uses viewing legend when viewingTipPrNumber is set", () => {
    const lines = buildPickStackOverviewLines(stacks, 0, 120, 12);
    expect(stripAnsi(lines[0])).toContain("cyan");
    expect(stripAnsi(lines[0])).toContain("Yellow");
  });

  it("without viewing tip uses default legend", () => {
    const lines = buildPickStackOverviewLines(stacks, 0, 120);
    expect(stripAnsi(lines[0])).toContain("GitHub PR update time");
  });

  it("marks open stack by viewingHeadRef when tip PR does not match row tip", () => {
    const rows = [
      { tip_pr_number: 12, tip_head_branch: "a" },
      { tip_pr_number: 9, tip_head_branch: "feature-x" }
    ];
    const lines = buildPickStackOverviewLines(rows, 0, 120, null, "feature-x");
    expect(stripAnsi(lines[0])).toContain("Yellow");
    expect(stripAnsi(lines[0])).toContain("cyan");
    // Cursor on #12 but "open in viewer" targets #9 via branch
    expect(lines[1]).toMatch(/\x1b\[36m.*#9/);
  });
});
