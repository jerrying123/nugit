import { describe, it, expect } from "vitest";
import { stackPickTerminalLayout } from "../src/stack-view/stack-pick-layout.js";

describe("stackPickTerminalLayout", () => {
  it("never yields innerW greater than cols", () => {
    const { cols, innerW } = stackPickTerminalLayout(30);
    expect(cols).toBe(30);
    expect(innerW).toBeLessThanOrEqual(cols);
    expect(innerW).toBe(26);
  });

  it("uses floor default when columns missing", () => {
    const { cols, innerW } = stackPickTerminalLayout(undefined);
    expect(cols).toBe(80);
    expect(innerW).toBe(76);
  });
});
