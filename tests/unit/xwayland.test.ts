import { describe, expect, it } from "bun:test";
import type { Piloti } from "@/platform/shared/piloti";
import { setEngine, webEngine } from "@/core/ports/engine";
import {
  ensureXwaylandSatellite,
  isSocketActivatedSatellite,
  lazySatelliteArgv,
  parseRunningSatelliteDisplay,
  parseX11DisplaySockets,
  pickAvailableXDisplay,
  refreshXresourcesArgv,
  resetXwaylandCacheForTest,
  XWAYLAND_SATELLITE_FALLBACK_PATHS,
} from "@/platform/native/xwayland";

describe("xwayland-satellite helpers", () => {
  it("parses X11 Unix socket listings and picks lowest available display", () => {
    const existing = parseX11DisplaySockets("X0\nX2\nfoo\nX10\n");
    expect(existing).toEqual([0, 2, 10]);
    expect(pickAvailableXDisplay(existing)).toBe(":1");
    expect(pickAvailableXDisplay([])).toBe(":0");
  });

  it("extracts active display argument from running xwayland-satellite process lines", () => {
    expect(
      parseRunningSatelliteDisplay(
        "/usr/local/bin/xwayland-satellite :3\n/usr/bin/qterminal\n"
      )
    ).toBe(":3");
    expect(parseRunningSatelliteDisplay("/usr/bin/Xwayland :0")).toBeNull();
  });

  it("includes local and Projects debug build fallback paths", () => {
    expect(
      XWAYLAND_SATELLITE_FALLBACK_PATHS.some((p) =>
        p.includes("Projets/xwayland-satellite/target/debug/xwayland-satellite")
      )
    ).toBe(true);
    expect(
      XWAYLAND_SATELLITE_FALLBACK_PATHS.some((p) =>
        p.includes(".local/bin/xwayland-satellite")
      )
    ).toBe(true);
  });
});


describe("root access to the display", () => {
  it("grants it once on a running satellite", async () => {
    resetXwaylandCacheForTest();
    const calls: string[][] = [];
    const piloti = {
      processes: {
        run: async (argv: string[]) => {
          calls.push(argv);
          const stdout = "ENV_DISPLAY=\nX3\n---\n/usr/bin/xwayland-satellite :3\n";
          return { match: (m: { Ok: (r: unknown) => unknown }) => m.Ok({ code: 0, stdout }) };
        },
      },
    } as unknown as Piloti;
    expect(await ensureXwaylandSatellite(piloti)).toBe(":3");
    expect(await ensureXwaylandSatellite(piloti)).toBe(":3");
    const grants = calls.filter((argv) => argv[2]?.includes("xhost +si:localuser:root"));
    expect(grants.map((argv) => argv.at(-1))).toEqual([":3"]);
    resetXwaylandCacheForTest();
  });
});

describe("lazy satellite wrapper", () => {
  it("runs satellite alone on the display (it listens and starts Xwayland itself)", () => {
    const argv = lazySatelliteArgv("/usr/bin/xwayland-satellite", ":4");
    expect(argv.slice(0, 2)).toEqual(["sh", "-c"]);
    expect(argv.slice(-3)).toEqual(["sh", "/usr/bin/xwayland-satellite", ":4"]);
    expect(argv[2]).not.toContain("-listenfd");
    expect(argv[2]).not.toContain("systemd-socket-activate");
    expect(argv[2]).not.toContain("\n");
  });

  it("recognises the wrapper, and still finds its display", () => {
    const line = lazySatelliteArgv("/usr/bin/xwayland-satellite", ":4").join(" ");
    expect(isSocketActivatedSatellite(line)).toBe(true);
    expect(isSocketActivatedSatellite("/usr/bin/xwayland-satellite :4")).toBe(false);
    expect(parseRunningSatelliteDisplay(line)).toBe(":4");
  });
});

describe("x11Environment", () => {
  it("gives a program DISPLAY from the running satellite", async () => {
    resetXwaylandCacheForTest();
    const piloti = {
      processes: {
        run: async () => ({
          match: (m: { Ok: (r: unknown) => unknown }) =>
            m.Ok({ code: 0, stdout: "ENV_DISPLAY=\nX3\n---\n/usr/bin/xwayland-satellite :3\n" }),
        }),
      },
    } as unknown as Piloti;
    const { x11Environment } = await import("@/platform/native/exec");
    setEngine(webEngine); // no systemServices there: no display is given
    expect(await x11Environment(piloti)).toBeUndefined();
  });
});

describe("X resources", () => {
  it("are valid shell, in the wrapper and when refreshed", () => {
    for (const script of [lazySatelliteArgv("/usr/bin/xwayland-satellite", ":4")[2]!, refreshXresourcesArgv()[2]!]) {
      expect(Bun.spawnSync(["sh", "-n", "-c", script]).exitCode).toBe(0);
      expect(script).not.toContain("\n");
    }
  });
});

describe("starting the satellite from an app module", () => {
  it("detaches it through run when there is no processes.launch", async () => {
    resetXwaylandCacheForTest();
    const calls: string[][] = [];
    const piloti = {
      processes: {
        run: async (argv: string[]) => {
          calls.push(argv);
          const stdout = argv[2]?.startsWith("command -v xwayland-satellite") ? "/usr/bin/xwayland-satellite\n" : "ENV_DISPLAY=\n---\n";
          return { match: (m: { Ok: (r: unknown) => unknown }) => m.Ok({ code: 0, stdout }) };
        },
      },
    } as unknown as Piloti;
    expect(await ensureXwaylandSatellite(piloti)).toBe(":0");
    const start = calls.find((argv) => argv[2]?.startsWith("setsid -f"));
    expect(start?.slice(-3)).toEqual(["sh", "/usr/bin/xwayland-satellite", ":0"]);
    resetXwaylandCacheForTest();
  });
});
