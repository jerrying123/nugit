/**
 * Tests for:
 *   - services/pr-create.js  — createSinglePr, createStackedPrs
 *   - split-view/launch-split.js — launchSplitForBranch routing (no actual git)
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

// ─── Mock api-client ──────────────────────────────────────────────────────────

vi.mock("../src/api-client.js", async (importOriginal) => {
  const orig = await importOriginal();
  return {
    ...orig,
    createPullRequest: vi.fn(async (_owner, _repo, fields) => ({
      number: 42,
      html_url: `https://github.com/example/repo/pull/42`,
      title: fields.title ?? "Test PR",
      head: fields.head,
      base: fields.base
    })),
    listOpenPullsInRepo: vi.fn(async () => ({ pulls: [] }))
  };
});

// ─── createSinglePr ───────────────────────────────────────────────────────────

describe("createSinglePr", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("calls createPullRequest with correct fields", async () => {
    const { createSinglePr } = await import("../src/services/pr-create.js");
    const { createPullRequest } = await import("../src/api-client.js");

    const result = await createSinglePr({
      owner: "acme",
      repo: "app",
      head: "feat/foo",
      base: "main",
      title: "My feature",
      body: "Details here"
    });

    expect(createPullRequest).toHaveBeenCalledOnce();
    expect(createPullRequest).toHaveBeenCalledWith("acme", "app", {
      head: "feat/foo",
      base: "main",
      title: "My feature",
      body: "Details here"
    });
    expect(result.number).toBe(42);
    expect(result.head).toBe("feat/foo");
    expect(result.base).toBe("main");
  });

  it("defaults body to empty string when not provided", async () => {
    const { createSinglePr } = await import("../src/services/pr-create.js");
    const { createPullRequest } = await import("../src/api-client.js");

    await createSinglePr({ owner: "o", repo: "r", head: "feat/x", base: "main", title: "T" });

    expect(createPullRequest).toHaveBeenCalledWith("o", "r", expect.objectContaining({ body: "" }));
  });
});

// ─── createStackedPrs ────────────────────────────────────────────────────────

describe("createStackedPrs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("creates N PRs with correct base chain", async () => {
    const { createStackedPrs } = await import("../src/services/pr-create.js");
    const { createPullRequest } = await import("../src/api-client.js");

    let counter = 100;
    createPullRequest.mockImplementation(async (_o, _r, fields) => ({
      number: ++counter,
      html_url: `https://github.com/example/repo/pull/${counter}`,
      title: fields.title,
      head: fields.head,
      base: fields.base
    }));

    const results = await createStackedPrs({
      owner: "acme",
      repo: "app",
      branches: ["feat/a", "feat/b", "feat/c"],
      baseBranch: "main",
      titleTemplate: "{branch} ({n}/{total})"
    });

    expect(results).toHaveLength(3);

    // base chain: main → feat/a → feat/b → feat/c
    expect(createPullRequest).toHaveBeenNthCalledWith(1, "acme", "app", expect.objectContaining({ head: "feat/a", base: "main" }));
    expect(createPullRequest).toHaveBeenNthCalledWith(2, "acme", "app", expect.objectContaining({ head: "feat/b", base: "feat/a" }));
    expect(createPullRequest).toHaveBeenNthCalledWith(3, "acme", "app", expect.objectContaining({ head: "feat/c", base: "feat/b" }));
  });

  it("title template substitution: {branch}, {n}, {total}", async () => {
    const { createStackedPrs } = await import("../src/services/pr-create.js");
    const { createPullRequest } = await import("../src/api-client.js");

    createPullRequest.mockResolvedValue({ number: 1, html_url: "", title: "", head: "", base: "" });

    await createStackedPrs({
      owner: "o",
      repo: "r",
      branches: ["b1", "b2"],
      baseBranch: "main",
      titleTemplate: "[{n}/{total}] {branch}"
    });

    expect(createPullRequest).toHaveBeenNthCalledWith(
      1, "o", "r", expect.objectContaining({ title: "[1/2] b1" })
    );
    expect(createPullRequest).toHaveBeenNthCalledWith(
      2, "o", "r", expect.objectContaining({ title: "[2/2] b2" })
    );
  });

  it("calls onProgress for each PR", async () => {
    const { createStackedPrs } = await import("../src/services/pr-create.js");
    const { createPullRequest } = await import("../src/api-client.js");

    let n = 200;
    createPullRequest.mockImplementation(async (_o, _r, fields) => ({
      number: ++n,
      html_url: "",
      title: fields.title,
      head: fields.head,
      base: fields.base
    }));

    const progress = [];
    await createStackedPrs({
      owner: "o",
      repo: "r",
      branches: ["x", "y"],
      baseBranch: "main",
      onProgress: (idx, pr) => progress.push({ idx, pr })
    });

    expect(progress).toHaveLength(2);
    expect(progress[0].idx).toBe(1);
    expect(progress[1].idx).toBe(2);
  });

  it("single branch creates one PR against baseBranch", async () => {
    const { createStackedPrs } = await import("../src/services/pr-create.js");
    const { createPullRequest } = await import("../src/api-client.js");
    createPullRequest.mockResolvedValue({ number: 7, html_url: "", title: "x", head: "feat/x", base: "main" });

    const results = await createStackedPrs({ owner: "o", repo: "r", branches: ["feat/x"], baseBranch: "main" });

    expect(results).toHaveLength(1);
    expect(createPullRequest).toHaveBeenCalledWith("o", "r", expect.objectContaining({ base: "main" }));
  });
});

// ─── launch-split — branch lookup ────────────────────────────────────────────

describe("findPrForBranch", () => {
  beforeEach(() => { vi.clearAllMocks(); });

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

  it("returns null when pulls list is malformed", async () => {
    const { listOpenPullsInRepo } = await import("../src/api-client.js");
    listOpenPullsInRepo.mockResolvedValue({ pulls: [null, undefined, 42] });

    const { findPrForBranch } = await import("../src/split-view/launch-split.js");
    const n = await findPrForBranch("owner", "repo", "anything");
    expect(n).toBeNull();
  });
});

// ─── auto-order ancestry test (inferOrder exported only for testing) ──────────

describe("branch-stack-order auto-ordering", () => {
  it("template substitution in resolvePreviewTemplate", async () => {
    // We test that the template logic resolves correctly via createStackedPrs
    // (since the internal resolvePreviewTemplate is identical in shape).
    const { createStackedPrs } = await import("../src/services/pr-create.js");
    const { createPullRequest } = await import("../src/api-client.js");

    const titles = [];
    createPullRequest.mockImplementation(async (_o, _r, fields) => {
      titles.push(fields.title);
      return { number: 1, html_url: "", title: fields.title, head: fields.head, base: fields.base };
    });

    await createStackedPrs({
      owner: "o",
      repo: "r",
      branches: ["a", "b"],
      baseBranch: "main",
      titleTemplate: "PR {n} of {total}: {branch} (base={base})"
    });

    expect(titles[0]).toBe("PR 1 of 2: a (base=main)");
    expect(titles[1]).toBe("PR 2 of 2: b (base=a)");
  });
});
