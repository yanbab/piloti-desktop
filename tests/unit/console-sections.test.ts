import { describe, expect, test } from "bun:test";
import { resolveConsoleSection } from "@/apps/console/sections";

describe("resolveConsoleSection", () => {
  test("keeps the current ids", () => {
    expect(resolveConsoleSection("tests")).toBe("tests");
    expect(resolveConsoleSection("data")).toBe("data");
    expect(resolveConsoleSection("rendering")).toBe("rendering");
  });
  test("maps the ids saved by older versions", () => {
    expect(resolveConsoleSection("tools")).toBe("tests");
    expect(resolveConsoleSection("registry")).toBe("data");
    expect(resolveConsoleSection("performance")).toBe("rendering");
    expect(resolveConsoleSection("advanced")).toBe("tests");
    expect(resolveConsoleSection("state")).toBe("data");
    expect(resolveConsoleSection("storage")).toBe("data");
    expect(resolveConsoleSection("inspector")).toBe("rendering");
    expect(resolveConsoleSection("apps")).toBe("tests");
  });
  test("ignores anything else", () => {
    expect(resolveConsoleSection("nope")).toBeNull();
    expect(resolveConsoleSection(undefined)).toBeNull();
  });
});
