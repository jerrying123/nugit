import { describe, it, expect } from "vitest";
import { STACK_PICK_BACK_TO_REPO } from "../src/stack-view/view-tui-sequential.js";

describe("view-tui-sequential", () => {
  it("exports a unique STACK_PICK_BACK_TO_REPO sentinel", () => {
    expect(typeof STACK_PICK_BACK_TO_REPO).toBe("symbol");
    expect(String(STACK_PICK_BACK_TO_REPO)).toContain("STACK_PICK_BACK_TO_REPO");
  });
});
