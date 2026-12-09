import { describe, expect, it } from "bun:test";
import { buildChooserPlaces } from "@/core/files/chooser-places";

describe("file chooser places", () => {
  it("lists Home, local bookmarks without repeats, then drives", () => {
    const places = buildChooserPlaces({
      home: "/home/a",
      homeLabel: "Home",
      bookmarks: [
        { path: "/home/a", label: "Again" },
        { path: "/home/a/Documents", label: "Docs" },
        { path: "/home/a/Documents" },
        { path: "smb://nas/share" },
        { path: "/srv/data" },
      ],
      drives: [{ id: "sdb1", label: "USB", mountPath: null }],
    });
    expect(places.map((p) => [p.label, p.path])).toEqual([
      ["Home", "/home/a"],
      ["Docs", "/home/a/Documents"],
      ["data", "/srv/data"],
      ["USB", "sdb1"],
    ]);
    expect(places[3]?.driveId).toBe("sdb1");
  });
});
