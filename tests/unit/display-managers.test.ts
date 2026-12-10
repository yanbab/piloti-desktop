import { describe, expect, it } from "bun:test";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  findDisplayManagerSpec,
  normalizeDmUnitName,
  parseDisplayManagerProbe,
} from "@/core/system/display-managers";

const HELPER = path.resolve(
  import.meta.dir,
  "../../data/files/usr/libexec/piloti-desktop/set-display-manager",
);
const POLICY = path.resolve(
  import.meta.dir,
  "../../data/files/usr/share/polkit-1/actions/org.piloti.desktop.display-manager.policy",
);

describe("display managers", () => {
  it("normalizes systemd unit paths and names", () => {
    expect(normalizeDmUnitName("/usr/lib/systemd/system/greetd.service")).toBe("greetd");
    expect(normalizeDmUnitName("gdm3.service")).toBe("gdm3");
    expect(normalizeDmUnitName("sddm")).toBe("sddm");
  });

  it("finds known specs by id, unit, or binary", () => {
    expect(findDisplayManagerSpec("greetd")?.id).toBe("greetd");
    expect(findDisplayManagerSpec("gdm.service")?.id).toBe("gdm3");
    expect(findDisplayManagerSpec("/usr/bin/sddm")?.id).toBe("sddm");
    expect(findDisplayManagerSpec("unknown-dm")).toBeUndefined();
  });

  it("parses installed managers and resolves active from display-manager.service symlink", () => {
    const state = parseDisplayManagerProbe(`
symlink=/usr/lib/systemd/system/sddm.service
default=/usr/sbin/greetd
dm.greetd=greetd.service:/usr/sbin/greetd
dm.sddm=sddm.service:/usr/bin/sddm
dm.gdm3=gdm3.service:/usr/sbin/gdm3
`);
    expect(state.currentId).toBe("sddm");
    expect(state.installed.map((d) => d.id)).toEqual(["greetd", "sddm", "gdm3"]);
    expect(state.installed[0]?.label).toBe("Piloti (greetd)");
  });

  it("falls back to /etc/X11/default-display-manager when symlink is absent", () => {
    const state = parseDisplayManagerProbe(`
symlink=
default=/usr/sbin/lightdm
dm.greetd=greetd.service:/usr/sbin/greetd
dm.lightdm=lightdm.service:/usr/sbin/lightdm
`);
    expect(state.currentId).toBe("lightdm");
  });

  it("retains an unknown active display manager from symlink", () => {
    const state = parseDisplayManagerProbe(`
symlink=/lib/systemd/system/emptty.service
default=/usr/bin/emptty
dm.greetd=greetd.service:/usr/sbin/greetd
`);
    expect(state.currentId).toBe("emptty");
    expect(state.installed.some((d) => d.id === "emptty" && d.unit === "emptty.service")).toBe(
      true,
    );
  });

  it("ships a polkit policy matching set-display-manager", () => {
    const xml = fs.readFileSync(POLICY, "utf8");
    expect(xml).toContain("/usr/libexec/piloti-desktop/set-display-manager");
    expect(xml).toContain("auth_admin_keep");
  });

  it("set-display-manager validates arguments and writes the default file in test mode", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "piloti-dm-"));
    const target = path.join(tmpDir, "default-display-manager");

    try {
      execFileSync(HELPER, ["sddm.service", "/usr/bin/sddm", "sddm"], {
        env: { ...process.env, PILOTI_DM_DEFAULT_FILE: target },
      });
      expect(fs.readFileSync(target, "utf8")).toBe("/usr/bin/sddm\n");

      expect(() =>
        execFileSync(HELPER, ["bad;unit", "/usr/bin/sddm"], {
          env: { ...process.env, PILOTI_DM_DEFAULT_FILE: target },
          stdio: "ignore",
        }),
      ).toThrow();

      expect(() =>
        execFileSync(HELPER, ["sddm.service", "relative/bin"], {
          env: { ...process.env, PILOTI_DM_DEFAULT_FILE: target },
          stdio: "ignore",
        }),
      ).toThrow();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

