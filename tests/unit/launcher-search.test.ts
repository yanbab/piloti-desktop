import { describe, expect, test } from "bun:test";
import { filterAndSort, filterAndSortByName, normalizeSearch, rememberLatest, scoreMatch } from "@/core/launcher/search";

describe("launcher search", () => {
  test("ignores case and accents", () => {
    expect(normalizeSearch("  Écran Éteint ")).toBe("ecran eteint");
    expect(scoreMatch(["ecran"], "Écran de connexion")).toBeGreaterThan(0);
  });

  test("ranks a whole title, then its start, a later word, the middle and keywords", () => {
    const scores = [
      scoreMatch(["term"], "Term"),
      scoreMatch(["term"], "Terminal"),
      scoreMatch(["term"], "Color Terminal"),
      scoreMatch(["term"], "Xterm"),
      scoreMatch(["term"], "Console", "terminal shell"),
    ];
    expect(scores).toEqual([100, 60, 40, 20, 5]);
    expect(scoreMatch(["term", "zz"], "Terminal")).toBe(-1);
    expect(scoreMatch([], "Terminal")).toBe(0);
  });

  test("drops what does not match and orders the rest", () => {
    const entries = [
      { label: "b", score: 5 },
      { label: "c", score: -1 },
      { label: "a", score: 5 },
      { label: "d", score: 60 },
    ];
    expect(filterAndSort(entries).map((e) => e.label)).toEqual(["d", "b", "a"]);
    expect(filterAndSortByName(entries).map((e) => e.label)).toEqual(["d", "a", "b"]);
  });

  test("remembers the latest once, up to a limit", () => {
    expect(rememberLatest(["a", "b", "c"], "c", 3)).toEqual(["c", "a", "b"]);
    expect(rememberLatest(["a", "b"], "z", 2)).toEqual(["z", "a"]);
  });
});
