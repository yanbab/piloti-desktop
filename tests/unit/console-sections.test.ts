import { describe, expect, test } from "bun:test";
import { resolveConsoleSection } from "@/apps/console/sections";

describe("resolveConsoleSection", () => {
  test("keeps the current ids", () => {
    expect(resolveConsoleSection("tools")).toBe("tools");
    expect(resolveConsoleSection("registry")).toBe("registry");
    expect(resolveConsoleSection("performance")).toBe("performance");
  });
  test("maps the ids saved by older versions", () => {
    expect(resolveConsoleSection("advanced")).toBe("tools");
    expect(resolveConsoleSection("state")).toBe("registry");
    expect(resolveConsoleSection("storage")).toBe("registry");
    expect(resolveConsoleSection("inspector")).toBe("performance");
    expect(resolveConsoleSection("apps")).toBe("performance");
  });
  test("ignores anything else", () => {
    expect(resolveConsoleSection("nope")).toBeNull();
    expect(resolveConsoleSection(undefined)).toBeNull();
  });
});
