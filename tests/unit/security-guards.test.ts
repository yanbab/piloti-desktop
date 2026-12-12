import { describe, expect, test } from "bun:test";
import { normalizePosixPath } from "@/platform/native/vfs";
import { installFlatpakFile } from "@/core/packages/flatpak";
import { escapePkillPattern, killAppProcesses } from "@/platform/shared/system-commands";
import type { Piloti } from "@/platform/shared/piloti";

function mockPilotiRun() {
  const calls: string[][] = [];
  const piloti = {
    processes: {
      run: async (argv: readonly string[]) => {
        calls.push([...argv]);
        return {
          match: <T,>(handlers: {
            Ok: (ran: { code: number; stdout: string; stderr: string }) => T;
            Err: (err: unknown) => T;
          }) => handlers.Ok({ code: 0, stdout: "", stderr: "" }),
        };
      },
    },
  } as unknown as Piloti;
  return { piloti, calls };
}

describe("security guards", () => {
  test("normalizePosixPath collapses dots and parent traversal safely", () => {
    expect(normalizePosixPath("/")).toBe("/");
    expect(normalizePosixPath("///")).toBe("/");
    expect(normalizePosixPath("/home/user/../..")).toBe("/");
    expect(normalizePosixPath("/home/user/./docs/../notes.txt")).toBe("/home/user/notes.txt");
    expect(normalizePosixPath("/a/b/../../..")).toBe("/");
  });

  test("escapePkillPattern and killAppProcesses escape regex and pass --", () => {
    expect(escapePkillPattern("org.gnome.Files[1]")).toBe("org\\.gnome\\.Files\\[1\\]");

    const { piloti, calls } = mockPilotiRun();
    killAppProcesses(piloti, {
      pid: 42,
      flatpakId: "org.gnome.Files",
      execName: "nautilus",
      processName: "org.gnome.Files",
      appId: "org.gnome.Files",
    });
    expect(calls).toEqual([
      ["kill", "-9", "42"],
      ["flatpak", "kill", "--", "org.gnome.Files"],
      ["pkill", "-9", "-x", "--", "nautilus"],
      ["pkill", "-9", "-i", "--", "org\\.gnome\\.Files"],
      ["pkill", "-9", "-f", "--", "org\\.gnome\\.Files"],
    ]);

    const { piloti: p2, calls: c2 } = mockPilotiRun();
    killAppProcesses(p2, { execName: "-bad", flatpakId: "-bad.id", appId: "ab" });
    expect(c2).toEqual([]);
  });

  test("installFlatpakFile rejects option-like paths and passes --", async () => {
    const { piloti, calls } = mockPilotiRun();

    expect((await installFlatpakFile(piloti, "-y")).ok).toBe(false);
    expect(calls).toEqual([]);

    expect((await installFlatpakFile(piloti, "/tmp/app.flatpakref")).ok).toBe(true);
    expect(calls).toEqual([
      // In a pseudo-terminal when python3 is there.
      ["sh", "-c", 'command -v "$1"', "sh", "python3"],
      ["flatpak", "install", "--user", "-y", "--", "/tmp/app.flatpakref"],
    ]);
  });
});

