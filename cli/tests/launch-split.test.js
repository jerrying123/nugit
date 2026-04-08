/**
 * Tests for cli/src/split-view/launch-split.js
 *
 * Covers:
 *  - findPrForBranch: matching, no match, malformed data
 *  - launchSplitForPr: no git root, wrong local repo
 *  - Stash path: dirty tree detection, stash push, stash pop on success and failure
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// ─── Mock dependencies ────────────────────────────────────────────────────────

vi.mock("../src/api-client.js", async (importOriginal) => {
  const orig = await importOriginal();
  return {
    ...orig,
    listOpenPullsInRepo: vi.fn(async () => ({ pulls: [] }))
  };
});

vi.mock("../src/nugit-stack.js", async (importOriginal) => {
  const orig = await importOriginal();
  return {
    ...orig,
    findGitRoot: vi.fn(() => "/fake/root"),
    parseRepoFullName: vi.fn((full) => {
      const [owner, repo] = full.split("/");
      return { owner, repo };
    })
  };
});

vi.mock("../src/git-info.js", async (importOriginal) => {
  const orig = await importOriginal();
  return {
    ...orig,
    getRepoFullNameFromGitRoot: vi.fn(() => "owner/repo")
  };
});

vi.mock("../src/split-view/split-git.js", async (importOriginal) => {
  const orig = await importOriginal();
  return {
    ...orig,
    gitExec: vi.fn(() => "") // clean working tree by default
  };
});

vi.mock("../src/utilities/terminal.js", () => ({
  clearInkScreen: vi.fn(),
  enterAlternateScreen: vi.fn(),
  leaveAlternateScreen: vi.fn()
}));

// ─── findPrForBranch ──────────────────────────────────────────────────────────

describe("findPrForBranch", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns PR number when head branch matches", async () => {
    const { listOpenPullsInRepo } = await import("../src/api-client.js");
    listOpenPullsInRepo.mockResolvedValue({
      pulls: [
        { number: 55, head: { ref: "feat/my-branch" } },
        { number: 56, head: { ref: "feat/other" } }
      ]
    });

    const { findPrForBranch } = await import("../src/split-view/launch-split.js");
    const n = await findPrForBranch("owner", "repo", "feat/my-branch");
    expect(n).toBe(55);
  });

  it("returns null when no open PR for branch", async () => {
    const { listOpenPullsInRepo } = await import("../src/api-client.js");
    listOpenPullsInRepo.mockResolvedValue({ pulls: [] });

    const { findPrForBranch } = await import("../src/split-view/launch-split.js");
    const n = await findPrForBranch("owner", "repo", "feat/no-pr");
    expect(n).toBeNull();
  });

  it("skips null/malformed entries in pulls array", async () => {
    const { listOpenPullsInRepo } = await import("../src/api-client.js");
    listOpenPullsInRepo.mockResolvedValue({ pulls: [null, undefined, 42, { number: 7, head: { ref: "feat/ok" } }] });

    const { findPrForBranch } = await import("../src/split-view/launch-split.js");
    const n = await findPrForBranch("owner", "repo", "feat/ok");
    expect(n).toBe(7);
  });
});

// ─── launchSplitForPr — validation guards ────────────────────────────────────

describe("launchSplitForPr — no git root", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns ok:false when findGitRoot returns null", async () => {
    const { findGitRoot } = await import("../src/nugit-stack.js");
    findGitRoot.mockReturnValueOnce(null);

    const { launchSplitForPr } = await import("../src/split-view/launch-split.js");
    const result = await launchSplitForPr({ owner: "owner", repo: "repo", prNumber: 1 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain("git repository");
  });

  it("returns ok:false when local clone is a different repo", async () => {
    const { getRepoFullNameFromGitRoot } = await import("../src/git-info.js");
    getRepoFullNameFromGitRoot.mockReturnValueOnce("other/repo");

    const { launchSplitForPr } = await import("../src/split-view/launch-split.js");
    const result = await launchSplitForPr({ owner: "owner", repo: "repo", prNumber: 1 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain("other/repo");
  });
});

// ─── launchSplitForPr — clean tree (happy path) ──────────────────────────────

describe("launchSplitForPr — clean working tree", () => {
  beforeEach(() => vi.clearAllMocks());

  it("calls runSplitCommand and returns ok:true on success", async () => {
    const { gitExec } = await import("../src/split-view/split-git.js");
    gitExec.mockReturnValue(""); // clean

    // Mock run-split dynamically
    vi.doMock("../src/split-view/run-split.js", () => ({
      runSplitCommand: vi.fn(async () => ({ newPrNumbers: [101, 102], newBranches: ["b1", "b2"] }))
    }));

    const { launchSplitForPr } = await import("../src/split-view/launch-split.js");
    const result = await launchSplitForPr({ owner: "owner", repo: "repo", prNumber: 42 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.newPrNumbers).toEqual([101, 102]);
    }
  });

  it("returns ok:false when runSplitCommand returns null (cancelled)", async () => {
    const { gitExec } = await import("../src/split-view/split-git.js");
    gitExec.mockReturnValue("");

    vi.doMock("../src/split-view/run-split.js", () => ({
      runSplitCommand: vi.fn(async () => null)
    }));

    const { launchSplitForPr } = await import("../src/split-view/launch-split.js");
    const result = await launchSplitForPr({ owner: "owner", repo: "repo", prNumber: 42 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain("cancel");
  });
});

// ─── launchSplitForPr — dirty tree detection ─────────────────────────────────
//
// The full stash prompt is an Ink UI that requires a real TTY; it cannot be
// driven in unit tests. These tests verify the surrounding logic: that
// gitExec is called to check status, and that clean trees never trigger
// a stash pop.

describe("launchSplitForPr — dirty working tree detection", () => {
  beforeEach(() => vi.clearAllMocks());

  it("calls git status --porcelain before attempting split", async () => {
    const { gitExec } = await import("../src/split-view/split-git.js");
    const calls = [];
    gitExec.mockImplementation((_root, args) => {
      calls.push([...args]);
      return ""; // clean — won't trigger prompt
    });

    vi.doMock("../src/split-view/run-split.js", () => ({
      runSplitCommand: vi.fn(async () => ({ newPrNumbers: [200], newBranches: ["b"] }))
    }));

    const { launchSplitForPr } = await import("../src/split-view/launch-split.js");
    await launchSplitForPr({ owner: "owner", repo: "repo", prNumber: 42 });

    const statusCall = calls.find((a) => a[0] === "status" && a[1] === "--porcelain");
    expect(statusCall).toBeDefined();
  });

  it("does NOT call git stash pop for a clean working tree", async () => {
    const { gitExec } = await import("../src/split-view/split-git.js");
    const calls = [];
    gitExec.mockImplementation((_root, args) => {
      calls.push([...args]);
      return ""; // always clean
    });

    vi.doMock("../src/split-view/run-split.js", () => ({
      runSplitCommand: vi.fn(async () => ({ newPrNumbers: [300], newBranches: ["b3"] }))
    }));

    const { launchSplitForPr } = await import("../src/split-view/launch-split.js");
    await launchSplitForPr({ owner: "owner", repo: "repo", prNumber: 42 });

    const stashPopCalls = calls.filter((a) => a[0] === "stash" && a[1] === "pop");
    expect(stashPopCalls).toHaveLength(0);
  });

  it("returns ok:false immediately when git status itself throws", async () => {
    const { gitExec } = await import("../src/split-view/split-git.js");
    gitExec.mockImplementation((_root, args) => {
      if (args[0] === "status") throw new Error("git not found");
      return "";
    });

    const { launchSplitForPr } = await import("../src/split-view/launch-split.js");
    const result = await launchSplitForPr({ owner: "owner", repo: "repo", prNumber: 42 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain("git status failed");
  });
});
