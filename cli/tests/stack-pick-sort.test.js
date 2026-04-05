import { describe, it, expect } from "vitest";
import {
  matchesPickerViewingStack,
  buildPickerVisibleStacks,
  hasPickerViewingContext,
  countStacksMatchingHeadRef,
  pickViewingHighlightIndex
} from "../src/stack-view/stack-pick-sort.js";

describe("hasPickerViewingContext", () => {
  it("is true when tip PR is set", () => {
    expect(hasPickerViewingContext(12, undefined)).toBe(true);
  });
  it("is true when head ref is non-empty", () => {
    expect(hasPickerViewingContext(undefined, "main")).toBe(true);
  });
  it("is false when neither is set", () => {
    expect(hasPickerViewingContext(undefined, undefined)).toBe(false);
    expect(hasPickerViewingContext(null, "")).toBe(false);
  });
});

describe("matchesPickerViewingStack", () => {
  const s = {
    tip_pr_number: 9,
    tip_head_branch: "feature-x",
    prs: [{ pr_number: 7 }, { pr_number: 8 }, { pr_number: 9 }]
  };

  it("matches tip_pr_number", () => {
    expect(matchesPickerViewingStack(s, 9, "other")).toBe(true);
  });

  it("matches tip_head_branch when tip PR differs", () => {
    expect(matchesPickerViewingStack(s, 99, "feature-x")).toBe(true);
  });

  it("matches a non-tip PR in chain", () => {
    expect(matchesPickerViewingStack(s, 8, "wrong-branch")).toBe(true);
  });

  it("returns false when nothing matches", () => {
    expect(matchesPickerViewingStack(s, 1, "main")).toBe(false);
  });

  it("pickViewingHighlightIndex picks one row when two chains share a non-tip PR#", () => {
    const stackA = {
      tip_pr_number: 20,
      tip_head_branch: "tip-a",
      prs: [{ pr_number: 8 }, { pr_number: 20 }]
    };
    const stackB = {
      tip_pr_number: 30,
      tip_head_branch: "tip-b",
      prs: [{ pr_number: 8 }, { pr_number: 30 }]
    };
    const visible = [stackA, stackB];
    const all = visible;
    expect(matchesPickerViewingStack(stackA, 8, "nope", all)).toBe(true);
    expect(matchesPickerViewingStack(stackB, 8, "nope", all)).toBe(true);
    expect(pickViewingHighlightIndex(visible, 8, "nope", all)).toBe(0);
    expect(pickViewingHighlightIndex(visible, 30, "nope", all)).toBe(1);
  });

  it("with full list, unique head ref wins over stale tip# (no double open)", () => {
    const treeNav = {
      tip_pr_number: 16,
      tip_head_branch: "demo/tree-nav-2-tip",
      prs: [
        { pr_number: 15, head_branch: "demo/tree-nav-1-mid" },
        { pr_number: 16, head_branch: "demo/tree-nav-2-tip" }
      ]
    };
    const todo = {
      tip_pr_number: 12,
      tip_head_branch: "demo/todo-2-nicegui",
      prs: [
        { pr_number: 10, head_branch: "demo/todo-0-postgres" },
        { pr_number: 11, head_branch: "demo/todo-1-api" },
        { pr_number: 12, head_branch: "demo/todo-2-nicegui" }
      ]
    };
    const all = [treeNav, todo];
    expect(countStacksMatchingHeadRef(all, "demo/tree-nav-2-tip")).toBe(1);
    const staleTip = 12;
    const href = "demo/tree-nav-2-tip";
    expect(matchesPickerViewingStack(treeNav, staleTip, href, all)).toBe(true);
    expect(matchesPickerViewingStack(todo, staleTip, href, all)).toBe(false);
  });
});

describe("buildPickerVisibleStacks", () => {
  const mk = (n, t) => ({ tip_pr_number: n, tip_updated_at: t });

  it("caps at 10 without viewing context", () => {
    const stacks = Array.from({ length: 15 }, (_, i) => mk(i, `2020-01-${String(i + 1).padStart(2, "0")}T00:00:00Z`));
    const vis = buildPickerVisibleStacks(stacks, {});
    expect(vis.length).toBe(10);
  });

  it("returns all stacks when viewing context is active", () => {
    const stacks = Array.from({ length: 15 }, (_, i) => mk(i, `2020-01-${String(i + 1).padStart(2, "0")}T00:00:00Z`));
    const vis = buildPickerVisibleStacks(stacks, { viewingTipPrNumber: 3 });
    expect(vis.length).toBe(15);
  });

  it("returns all stacks when only viewingHeadRef is set", () => {
    const stacks = Array.from({ length: 12 }, (_, i) => mk(i, `2020-01-${String(i + 1).padStart(2, "0")}T00:00:00Z`));
    const vis = buildPickerVisibleStacks(stacks, { viewingHeadRef: "branch-a" });
    expect(vis.length).toBe(12);
  });
});
