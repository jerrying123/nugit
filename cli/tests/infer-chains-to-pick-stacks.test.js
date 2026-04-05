import { describe, it, expect } from "vitest";
import { inferChainsToPickStacks } from "../src/stack-view/infer-chains-to-pick-stacks.js";

function pull(n, head, add, del, updated) {
  return {
    number: n,
    head: { ref: head },
    base: { ref: "main" },
    additions: add,
    deletions: del,
    updated_at: updated,
    title: `PR ${n}`,
    user: { login: "alice" }
  };
}

describe("inferChainsToPickStacks", () => {
  it("maps chains with inferChainIndex and sums line stats", () => {
    const pulls = [pull(1, "b1", 2, 1, "2020-01-01T00:00:00Z"), pull(2, "b2", 5, 0, "2020-01-02T00:00:00Z")];
    const stacks = inferChainsToPickStacks([[1], [2]], pulls);
    expect(stacks).toHaveLength(2);
    expect(stacks[0].inferChainIndex).toBe(0);
    expect(stacks[0].tip_pr_number).toBe(1);
    expect(stacks[0].inferDiffAdd).toBe(2);
    expect(stacks[0].inferDiffDel).toBe(1);
    expect(stacks[1].inferChainIndex).toBe(1);
    expect(stacks[1].inferDiffAdd).toBe(5);
    expect(stacks[1].prs).toHaveLength(1);
    expect(stacks[1].prs[0].head_branch).toBe("b2");
  });

  it("orders prs bottom to tip in a stack", () => {
    const pulls = [
      pull(10, "t10", 1, 0, "2020-01-01T00:00:00Z"),
      pull(11, "t11", 1, 0, "2020-01-02T00:00:00Z"),
      pull(12, "t12", 1, 0, "2020-01-03T00:00:00Z")
    ];
    const stacks = inferChainsToPickStacks([[10, 11, 12]], pulls);
    expect(stacks[0].prs.map((p) => p.pr_number)).toEqual([10, 11, 12]);
    expect(stacks[0].tip_pr_number).toBe(12);
    expect(stacks[0].tip_head_branch).toBe("t12");
  });

  it("captures base_ref from bottom PR's base.ref", () => {
    const bottomPull = {
      number: 20,
      head: { ref: "feat/a" },
      base: { ref: "v2-dev" },
      additions: 3,
      deletions: 0,
      updated_at: "2020-01-01T00:00:00Z",
      title: "PR 20",
      user: { login: "bob" }
    };
    const tipPull = {
      number: 21,
      head: { ref: "feat/b" },
      base: { ref: "feat/a" },
      additions: 1,
      deletions: 0,
      updated_at: "2020-01-02T00:00:00Z",
      title: "PR 21",
      user: { login: "bob" }
    };
    const stacks = inferChainsToPickStacks([[20, 21]], [bottomPull, tipPull]);
    expect(stacks[0].base_ref).toBe("v2-dev");
    expect(stacks[0].tip_pr_number).toBe(21);
  });
});
