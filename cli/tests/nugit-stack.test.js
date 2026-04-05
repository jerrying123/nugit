import { describe, it, expect } from "vitest";
import {
  validateStackDoc,
  createInferredStackDoc,
  parseRepoFullName
} from "../src/nugit-stack.js";

describe("nugit-stack", () => {
  it("validateStackDoc: accepts inferred doc", () => {
    const doc = createInferredStackDoc("owner/repo", "alice", [3, 2, 1]);
    expect(() => validateStackDoc(doc)).not.toThrow();
  });

  it("validateStackDoc: rejects duplicate pr numbers", () => {
    const doc = {
      version: 1,
      repo_full_name: "o/r",
      created_by: "a",
      prs: [
        { pr_number: 1, position: 0 },
        { pr_number: 1, position: 1 }
      ]
    };
    expect(() => validateStackDoc(doc)).toThrow(/duplicate pr_number/);
  });

  it("createInferredStackDoc: bottom-to-top positions", () => {
    const doc = createInferredStackDoc("acme/app", "bob", [10, 20, 30]);
    expect(doc.version).toBe(1);
    expect(doc.repo_full_name).toBe("acme/app");
    expect(doc.created_by).toBe("bob");
    expect(doc.inferred).toBe(true);
    expect(doc.prs.map((p) => p.pr_number)).toEqual([10, 20, 30]);
    expect(doc.prs.map((p) => p.position)).toEqual([1, 2, 3]);
  });

  it("parseRepoFullName", () => {
    expect(parseRepoFullName("acme/app")).toEqual({ owner: "acme", repo: "app" });
    expect(() => parseRepoFullName("bad")).toThrow();
    expect(() => parseRepoFullName("too/many/parts")).toThrow();
  });
});
