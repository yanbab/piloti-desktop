import { describe, expect, test } from "bun:test";
import { readDevlog, resetDevlog } from "@/core/devlog/devlog";
import { traceApi } from "@/core/devlog/trace-api";
import { chipSelection, matchesLogRow } from "@/apps/logs/filter";

const ALL = ["a", "b", "c"] as const;

describe("chipSelection", () => {
  test("a plain click keeps only that chip, and again brings all back", () => {
    const only = chipSelection(ALL, new Set(ALL), "b", "only");
    expect([...only]).toEqual(["b"]);
    expect([...chipSelection(ALL, only, "b", "only")].sort()).toEqual(["a", "b", "c"]);
  });
  test("ctrl keeps all but that chip, and again brings all back", () => {
    const except = chipSelection(ALL, new Set(ALL), "b", "except");
    expect([...except].sort()).toEqual(["a", "c"]);
    expect([...chipSelection(ALL, except, "b", "except")].sort()).toEqual(["a", "b", "c"]);
  });
  test("shift adds or removes one chip", () => {
    expect([...chipSelection(ALL, new Set(["a"]), "b", "toggle")].sort()).toEqual(["a", "b"]);
    expect([...chipSelection(ALL, new Set(["a", "b"]), "b", "toggle")]).toEqual(["a"]);
  });
});

describe("traceApi", () => {
  resetDevlog();
  test("logs calls and failures under api", async () => {
    const api = traceApi("apps", {
      launch: (id: string) => id,
      boom: async () => {
        throw new Error("no");
      },
    });
    expect(api.launch("x")).toBe("x");
    await api.boom().catch(() => undefined);
    await Promise.resolve();
    const lines = readDevlog().entries.filter((e) => e.category === "api").map((e) => e.message);
    expect(lines.some((l) => l.startsWith('apps.launch("x")'))).toBe(true);
    expect(lines.some((l) => l.startsWith("apps.boom() failed: no"))).toBe(true);
  });
});

test("category:name in the search keeps that source", () => {
  const row = { level: "info" as const, source: "api", message: "apps.list" };
  expect(matchesLogRow(row, "debug", "category:api apps")).toBe(true);
  expect(matchesLogRow(row, "debug", "category:vfs")).toBe(false);
});
