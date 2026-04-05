import { describe, it, expect } from "vitest";
import { inferPrChainsFromOpenPulls } from "../src/stack-infer-from-prs.js";
import { createInferredStackDoc, validateStackDoc } from "../src/nugit-stack.js";

function pr(num, headRef, baseRef, headRepoFull = "o/r") {
  return {
    number: num,
    head: { ref: headRef, sha: "h" + num, repo: { full_name: headRepoFull } },
    base: { ref: baseRef, sha: "b" + num }
  };
}

describe("inferPrChainsFromOpenPulls", () => {
  it("returns singleton for one PR to main", () => {
    const chains = inferPrChainsFromOpenPulls([pr(1, "f1", "main")], "o/r");
    expect(chains).toEqual([[1]]);
  });

  it("builds linear stack bottom to top", () => {
    const chains = inferPrChainsFromOpenPulls(
      [pr(1, "b1", "main"), pr(2, "b2", "b1"), pr(3, "b3", "b2")],
      "o/r"
    );
    expect(chains).toEqual([[1, 2, 3]]);
  });

  it("separates independent PRs", () => {
    const chains = inferPrChainsFromOpenPulls(
      [pr(1, "a", "main"), pr(2, "c", "main")],
      "o/r"
    );
    expect(chains).toHaveLength(2);
    expect(chains).toContainEqual([1]);
    expect(chains).toContainEqual([2]);
  });

  it("skips fork heads not in same repo", () => {
    const chains = inferPrChainsFromOpenPulls(
      [pr(1, "f", "main", "fork/other")],
      "o/r"
    );
    expect(chains).toEqual([]);
  });
});

describe("createInferredStackDoc", () => {
  it("validates as stack doc", () => {
    const doc = createInferredStackDoc("o/r", "alice", [10, 11]);
    expect(validateStackDoc(doc)).toBe(true);
    expect(doc.prs).toHaveLength(2);
    expect(doc.prs[0].pr_number).toBe(10);
    expect(doc.prs[1].position).toBe(2);
  });
});
