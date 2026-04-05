import { describe, it, expect } from "vitest";
import {
  mergeDiscoveryAndInferPickStacks,
  stackDocToPickStackRow,
  ensureDocRepresentedInPickStacks,
  filterPickStacksToOpenTipPRs,
  openPullNumbersFromList,
  tagPickStacksMergedState,
  tagPickStacksUnknownOpen
} from "../src/stack-view/merge-alternate-pick-stacks.js";

describe("openPullNumbersFromList", () => {
  it("collects number fields", () => {
    const set = openPullNumbersFromList([{ number: 3 }, { number: 10 }]);
    expect(set.has(3)).toBe(true);
    expect(set.has(10)).toBe(true);
    expect(set.size).toBe(2);
  });
});

describe("tagPickStacksMergedState", () => {
  it("marks closed tips as picker_merged_stack", () => {
    const merged = [
      { tip_pr_number: 14, tip_head_branch: "a", prs: [] },
      { tip_pr_number: 16, tip_head_branch: "b", prs: [] }
    ];
    const open = new Set([16]);
    const out = tagPickStacksMergedState(merged, open);
    expect(out[0].picker_merged_stack).toBe(true);
    expect(out[1].picker_merged_stack).toBe(false);
  });
});

describe("tagPickStacksUnknownOpen", () => {
  it("marks all rows as open-tab when API state unknown", () => {
    const base = [{ tip_pr_number: 1, prs: [] }];
    const out = tagPickStacksUnknownOpen(base);
    expect(out[0].picker_merged_stack).toBe(false);
  });
});

describe("filterPickStacksToOpenTipPRs", () => {
  it("drops rows whose tip PR is not in the open set (merged stacks in cache)", () => {
    const stacks = [
      { tip_pr_number: 14, tip_head_branch: "merged-todo-tip", pr_count: 2, prs: [] },
      { tip_pr_number: 16, tip_head_branch: "demo/tree-nav-2-tip", pr_count: 2, prs: [] }
    ];
    const open = new Set([16]);
    const out = filterPickStacksToOpenTipPRs(stacks, open);
    expect(out).toHaveLength(1);
    expect(out[0].tip_pr_number).toBe(16);
  });
});

describe("mergeDiscoveryAndInferPickStacks", () => {
  it("keeps discovery row when infer shares the same tip", () => {
    const disc = [{ tip_pr_number: 14, tip_head_branch: "a", pr_count: 2, created_by: "x", prs: [] }];
    const inf = [{ tip_pr_number: 14, tip_head_branch: "b", pr_count: 2, created_by: "y", prs: [] }];
    const m = mergeDiscoveryAndInferPickStacks(disc, inf);
    expect(m).toHaveLength(1);
    expect(m[0].tip_head_branch).toBe("a");
    expect(m[0].inferredOnly).toBeUndefined();
  });

  it("adds infer-only row with inferredOnly when tip is new", () => {
    const disc = [{ tip_pr_number: 14, tip_head_branch: "a", pr_count: 2, created_by: "x", prs: [] }];
    const inf = [{ tip_pr_number: 9, tip_head_branch: "test2", pr_count: 3, created_by: "z", prs: [] }];
    const m = mergeDiscoveryAndInferPickStacks(disc, inf);
    expect(m).toHaveLength(2);
    const onlyInf = m.find((s) => s.tip_pr_number === 9);
    expect(onlyInf?.inferredOnly).toBe(true);
  });
});

describe("stackDocToPickStackRow", () => {
  it("uses viewingHeadRef for tip_head_branch when prs lack head_branch", () => {
    const doc = {
      version: 1,
      repo_full_name: "o/r",
      created_by: "me",
      inferred: true,
      prs: [
        { pr_number: 13, position: 1 },
        { pr_number: 14, position: 2 }
      ]
    };
    const row = stackDocToPickStackRow(doc, "demo/todo");
    expect(row?.tip_pr_number).toBe(14);
    expect(row?.tip_head_branch).toBe("demo/todo");
    expect(row?.pr_count).toBe(2);
  });

  it("sets picker_merged_stack from openPullNumbers", () => {
    const doc = {
      version: 1,
      repo_full_name: "o/r",
      created_by: "me",
      prs: [{ pr_number: 14, position: 1 }]
    };
    const open = new Set([10]);
    const row = stackDocToPickStackRow(doc, "b", open);
    expect(row?.picker_merged_stack).toBe(true);
    const rowOpen = stackDocToPickStackRow(doc, "b", new Set([14]));
    expect(rowOpen?.picker_merged_stack).toBe(false);
  });
});

describe("ensureDocRepresentedInPickStacks", () => {
  it("appends a row when no stack matches the open doc", () => {
    const doc = {
      version: 1,
      repo_full_name: "o/r",
      created_by: "me",
      inferred: true,
      prs: [{ pr_number: 13, position: 1 }, { pr_number: 14, position: 2 }]
    };
    const stacks = [{ tip_pr_number: 12, tip_head_branch: "other", pr_count: 1, created_by: "a", prs: [] }];
    const out = ensureDocRepresentedInPickStacks(stacks, doc, "demo/todo", new Set([14]));
    expect(out).toHaveLength(2);
    expect(out?.[1].tip_pr_number).toBe(14);
    expect(out?.[1].inferredFromViewerDoc).toBe(true);
    expect(/** @type {{ picker_merged_stack?: boolean }} */ (out?.[1]).picker_merged_stack).toBe(false);
  });

  it("does not duplicate when a row already matches", () => {
    const doc = {
      version: 1,
      repo_full_name: "o/r",
      created_by: "me",
      prs: [{ pr_number: 14, position: 1 }]
    };
    const stacks = [
      { tip_pr_number: 14, tip_head_branch: "demo/todo", pr_count: 1, created_by: "a", prs: [{ pr_number: 14 }] }
    ];
    const out = ensureDocRepresentedInPickStacks(stacks, doc, "demo/todo");
    expect(out).toHaveLength(1);
  });
});
