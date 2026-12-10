import { describe, expect, it } from "bun:test";
import fs from "node:fs";
import path from "node:path";
// @ts-expect-error -- plain build script
import { indexDataFiles } from "../../scripts/data-files.mjs";
// @ts-expect-error -- plain build script
import { REPO_ROOT, stagePackageRoot } from "../../scripts/build-deb.mjs";

const live = path.join(REPO_ROOT, "packaging", "live-iso", "config", "includes.chroot");

function walk(dir: string, prefix = ""): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const rel = `${prefix}/${e.name}`;
    return e.isDirectory() ? walk(path.join(dir, e.name), rel) : [rel];
  });
}

describe("default files have one source", () => {
  it("no path is both in rootfs and in the live image", () => {
    const shipped = new Set<string>(indexDataFiles().files);
    const both = walk(live).filter((p) => p !== "/.gitkeep" && shipped.has(p));
    expect(both).toEqual([]);
  });

  it("the .deb gives new users the demo home's Templates", () => {
    const stage = fs.mkdtempSync(path.join(fs.realpathSync(process.env.TMPDIR ?? "/tmp"), "deb-"));
    const shell = path.join(stage, "shell.js");
    fs.writeFileSync(shell, "//");
    const root = path.join(stage, "root");
    stagePackageRoot({ stageDir: root, shellBundlePath: shell, greeterBundlePath: null });
    for (const name of fs.readdirSync(path.join(REPO_ROOT, "rootfs/home/user/Templates"))) {
      expect(fs.existsSync(path.join(root, "etc/skel/Templates", name))).toBe(true);
    }
    expect(fs.existsSync(path.join(root, "etc/skel/.config/piloti/domicile.json"))).toBe(false);
    fs.rmSync(stage, { recursive: true, force: true });
  });
});
