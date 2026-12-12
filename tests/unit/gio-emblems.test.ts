import { describe, expect, test } from "bun:test";
import { listEmblems, parseGioInfoEmblems, parseGioListEmblems } from "@/platform/native/gio";

describe("gio emblems", () => {
  test("parses `gio list -a` and `gio info` output", () => {
    expect(
      parseGioListEmblems(
        "a.txt\t0\t(regular)\tmetadata::emblems=[emblem-favorite, emblem-important]\nb.txt\t3\t(regular)\nDocs\t0\t(directory)\tmetadata::emblems=[emblem-work]\n",
      ),
    ).toEqual({ "a.txt": ["emblem-favorite", "emblem-important"], Docs: ["emblem-work"] });
    expect(parseGioInfoEmblems("attributs :\n  metadata::emblems: [emblem-favorite, emblem-x]\n")).toEqual([
      "emblem-favorite",
      "emblem-x",
    ]);
    expect(parseGioInfoEmblems("attributs :\n")).toEqual([]);
  });

  test("asks for the long format, the only one with attributes", async () => {
    let argv: readonly string[] = [];
    await listEmblems({ run: async (a: readonly string[]) => ((argv = a), null) } as never, "/tmp").catch(() => null);
    expect(argv).toContain("-l");
    expect(argv).toContain("-h");
  });
});
