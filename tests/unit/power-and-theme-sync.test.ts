import { describe, expect, test } from "bun:test";
import { applyThemeToDocument } from "@/platform/shared/app-bridge";
import { runPowerAction } from "@/platform/shared/system-commands";
import type { SystemCommandHost } from "@/platform/shared/system-commands";

describe("power suspend action and iframe theme sync", () => {
  test("runPowerAction dispatches systemctl suspend, reboot, poweroff, and sh logout", async () => {
    const calls: string[][] = [];
    const fakeHost = {
      processes: {
        run: async (argv: string[]) => {
          calls.push(argv);
          return { code: 0, stdout: "", stderr: "" };
        },
      },
    } as unknown as SystemCommandHost;

    await runPowerAction(fakeHost, "suspend");
    await runPowerAction(fakeHost, "restart");
    await runPowerAction(fakeHost, "poweroff");
    await runPowerAction(fakeHost, "logout");

    expect(calls[0]).toEqual(["systemctl", "suspend"]);
    expect(calls[1]).toEqual(["systemctl", "reboot"]);
    expect(calls[2]).toEqual(["systemctl", "poweroff"]);
    expect(calls[3][0]).toBe("sh");
    expect(calls[3][1]).toBe("-c");
  });

  test("applyThemeToDocument propagates highContrast and reducedMotion attributes", () => {
    const classes = new Set<string>();
    const styleProps: Record<string, string> = {};
    const dataset: Record<string, string> = {};
    const fakeDoc = {
      documentElement: {
        dataset,
        classList: {
          toggle: (name: string, force?: boolean) => {
            if (force) classes.add(name);
            else classes.delete(name);
          },
        },
        style: {
          setProperty: (k: string, v: string) => {
            styleProps[k] = v;
          },
        },
      },
    } as unknown as Document;

    applyThemeToDocument(fakeDoc, {
      themeMode: "dark",
      accentColor: "blue",
      fontSansFamily: "Inter",
      fontMonoFamily: "JetBrains Mono",
      fontScale: 1,
      highContrast: true,
      reducedMotion: true,
    });

    expect(classes.has("dark")).toBe(true);
    expect(dataset.highContrast).toBe("true");
    expect(dataset.reducedMotion).toBe("true");

    applyThemeToDocument(fakeDoc, {
      themeMode: "light",
      accentColor: "blue",
      fontSansFamily: "Inter",
      fontMonoFamily: "JetBrains Mono",
      fontScale: 1,
      highContrast: false,
      reducedMotion: false,
    });

    expect(classes.has("dark")).toBe(false);
    expect(dataset.highContrast).toBe("false");
    expect(dataset.reducedMotion).toBe("false");
  });
});

