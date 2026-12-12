import { describe, expect, it } from "bun:test";
import { listAptUpdates, parseAptUpgradableOutput } from "@/platform/native/flatpak";

// From `LC_ALL=C.UTF-8 apt list --upgradable` on Debian.
const OUTPUT = `Listing...
dbus-bin/unstable 1.16.6-2 amd64 [upgradable from: 1.16.6-1]
ghostscript/unstable 10.08.1~dfsg-1 amd64 [upgradable from: 10.08.0~dfsg-2]
`;

describe("apt updates", () => {
  it("reads both versions", () => {
    expect(parseAptUpgradableOutput(OUTPUT)).toEqual([
      { name: "dbus-bin", newVersion: "1.16.6-2", architecture: "amd64", currentVersion: "1.16.6-1" },
      { name: "ghostscript", newVersion: "10.08.1~dfsg-1", architecture: "amd64", currentVersion: "10.08.0~dfsg-2" },
    ]);
  });

  it("asks apt in English, whatever the session's language", async () => {
    let asked: readonly string[] = [];
    const ran = { code: 0, stdout: OUTPUT, stderr: "" };
    const piloti = {
      processes: {
        run: async (argv: readonly string[]) => {
          asked = argv;
          return { match: (m: { Ok: (r: typeof ran) => unknown }) => m.Ok(ran) };
        },
      },
    };
    expect(await listAptUpdates(piloti as never)).toHaveLength(2);
    expect(asked).toEqual(["env", "LC_ALL=C.UTF-8", "apt", "list", "--upgradable"]);
  });
});
