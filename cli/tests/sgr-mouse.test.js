import { describe, expect, it } from "vitest";
import { parseSgrMouse, isWheelUp, isWheelDown } from "../src/stack-view/sgr-mouse.js";

describe("parseSgrMouse", () => {
  it("parses SGR press with M", () => {
    const s = "\x1b[<0;10;5M";
    expect(parseSgrMouse(s)).toEqual({
      button: 0,
      col: 10,
      row: 5,
      release: false
    });
  });

  it("parses release with m", () => {
    const s = "\x1b[<0;10;5m";
    expect(parseSgrMouse(s)).toEqual({
      button: 0,
      col: 10,
      row: 5,
      release: true
    });
  });

  it("returns null for non-mouse", () => {
    expect(parseSgrMouse("a")).toBeNull();
    expect(parseSgrMouse("\x1b[A")).toBeNull();
  });
});

describe("wheel helpers", () => {
  it("detects wheel up/down with motion bit", () => {
    expect(isWheelUp(64)).toBe(true);
    expect(isWheelUp(96)).toBe(true);
    expect(isWheelDown(65)).toBe(true);
    expect(isWheelDown(64)).toBe(false);
  });
});
