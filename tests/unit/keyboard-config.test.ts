import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { changeKeymap, keymapName, readKeymaps, writeKeymaps } from "@/core/keyboard/keymaps";
import { isSystemKeyboard, systemKeyboard } from "@/core/keyboard/system-keyboard";
import { DEMO_XKB_RULES, isListedKeyboard, keyboardDescription, parseXkbRules } from "@/core/keyboard/xkb-rules";

const CONFIG = JSON.stringify({
  shell: "/s.js",
  input: {
    mouse: { speed: 0 },
    keyboard: { repeat: { rate: 30 }, keymaps: [{ name: "fr", xkb_layout: "fr" }, { name: "es" }] },
  },
});

describe("xkb rules", () => {
  const rules = parseXkbRules(`${DEMO_XKB_RULES}! layout\n  custom          A user-defined custom Layout\n`);

  test("reads layouts, their variants and models", () => {
    expect(rules.layouts.map((l) => l.id)).toContain("fr");
    expect(rules.variants.fr.map((v) => v.id)).toContain("mac");
    expect(rules.models.map((m) => m.id)).toContain("pc105");
    expect(keyboardDescription(rules, "fr", "mac")).toBe("French (Macintosh)");
  });

  test("leaves out the layout that does not compile", () => {
    expect(rules.layouts.some((l) => l.id === "custom")).toBe(false);
  });

  test("tells a keymap name from a variant", () => {
    expect(isListedKeyboard(rules, "fr", "mac", "")).toBe(true);
    expect(isListedKeyboard(rules, "fr", "fr-mac", "")).toBe(false);
  });
});

describe("keymaps of the compositor config", () => {
  test("an entry without a layout types us", () => {
    expect(readKeymaps(CONFIG)[1]).toEqual({ name: "es", layout: "us", variant: "", model: "" });
  });

  test("writing keeps everything else", () => {
    const next = JSON.parse(writeKeymaps(CONFIG, readKeymaps(CONFIG)));
    expect(next.shell).toBe("/s.js");
    expect(next.input.mouse).toEqual({ speed: 0 });
    expect(next.input.keyboard.repeat).toEqual({ rate: 30 });
    expect(next.input.keyboard.keymaps[0]).toEqual({ name: "fr", xkb_layout: "fr" });
  });

  test("the fields beside keymaps are removed", () => {
    const single = JSON.stringify({ input: { keyboard: { xkb_layout: "de", xkb_options: ["caps:escape"] } } });
    const next = JSON.parse(writeKeymaps(single, readKeymaps(single)));
    expect(next.input.keyboard).toEqual({
      keymaps: [{ name: "de", xkb_layout: "de", xkb_options: ["caps:escape"] }],
    });
  });

  test("names are unique and never `next`", () => {
    const list = readKeymaps(CONFIG);
    expect(keymapName("fr", "", list)).toBe("fr-2");
    expect(keymapName("fr", "mac", list)).toBe("fr-mac");
    expect(keymapName("next", "", [])).toBe("next-2");
  });

  test("a new layout drops the variant and renames the keymap", () => {
    const mac = changeKeymap(readKeymaps(CONFIG), 0, { variant: "mac" });
    expect(mac[0].name).toBe("fr-mac");
    expect(changeKeymap(mac, 0, { layout: "de" })[0]).toMatchObject({ name: "de", layout: "de", variant: "" });
    expect(changeKeymap(mac, 0, { model: "pc104" })[0].name).toBe("fr-mac");
  });
});

describe("system-keyboard.py", () => {
  const share = path.resolve(import.meta.dir, "../../data/files/usr/share/piloti-desktop");
  const seed = (system: string) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "piloti-kb-"));
    const [from, out] = [path.join(dir, "keyboard"), path.join(dir, "domicile.json")];
    fs.writeFileSync(from, system);
    spawnSync("python3", ["-I", path.join(share, "system-keyboard.py"), path.join(share, "domicile.json"), out, from]);
    const { keymaps } = JSON.parse(fs.readFileSync(out, "utf8")).input.keyboard;
    fs.rmSync(dir, { recursive: true });
    return keymaps;
  };

  test("a new user gets the system keyboard and no other", () => {
    expect(seed('XKBMODEL="pc105"\nXKBLAYOUT="de"\nXKBVARIANT="nodeadkeys"\n')).toEqual([
      { name: "de-nodeadkeys", xkb_layout: "de", xkb_variant: "nodeadkeys", xkb_model: "pc105" },
    ]);
  });
});

describe("system keyboard from Settings", () => {
  const keymaps = [
    { name: "us", layout: "us", variant: "", model: "" },
    { name: "fr-mac", layout: "fr", variant: "mac", model: "" },
  ];
  const wanted = systemKeyboard(keymaps, "fr-mac")!;

  test("the selected keyboard comes first", () => {
    expect(wanted).toEqual({ layouts: "fr,us", variants: "mac,", model: "", options: "" });
  });

  test("set-keyboard writes what is then read back as unchanged", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "piloti-kb-"));
    const file = path.join(dir, "keyboard");
    fs.writeFileSync(file, '# kept\nXKBMODEL="pc105"\nXKBLAYOUT="us"\n');
    const script = path.resolve(import.meta.dir, "../../data/files/usr/libexec/piloti-desktop/set-keyboard");
    const run = (...args: string[]) =>
      spawnSync("sh", [script, ...args], { env: { ...process.env, PILOTI_KEYBOARD_FILE: file } }).status;
    expect(isSystemKeyboard(fs.readFileSync(file, "utf8"), wanted)).toBe(false);
    expect(run(wanted.layouts, wanted.variants, wanted.model, wanted.options)).toBe(0);
    const written = fs.readFileSync(file, "utf8");
    expect(written).toBe('# kept\nXKBMODEL="pc105"\nXKBLAYOUT="fr,us"\nXKBVARIANT="mac,"\n');
    expect(isSystemKeyboard(written, wanted)).toBe(true);
    expect(run('fr"; reboot', "", "", "")).toBe(2);
    fs.rmSync(dir, { recursive: true });
  });
});

// The startup repair compiles with libxkbcommon: Linux only.
const SCRIPT = path.resolve(import.meta.dir, "../../data/files/usr/share/piloti-desktop/check-keyboard.py");
const hasXkb =
  spawnSync("python3", ["-c", "import ctypes; ctypes.CDLL('libxkbcommon.so.0')"]).status === 0;

describe.skipIf(!hasXkb)("check-keyboard.py", () => {
  const check = (config: string) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "piloti-kb-"));
    const file = path.join(dir, "domicile.json");
    fs.writeFileSync(file, config);
    spawnSync("python3", ["-I", SCRIPT, file, "/nonexistent"]);
    const result = { keyboard: JSON.parse(fs.readFileSync(file, "utf8")).input.keyboard, files: fs.readdirSync(dir) };
    fs.rmSync(dir, { recursive: true });
    return result;
  };

  test("drops an invalid variant and keeps a copy", () => {
    const { keyboard, files } = check(
      JSON.stringify({ input: { keyboard: { keymaps: [{ name: "fr", xkb_layout: "fr", xkb_variant: "fr-mac" }] } } }),
    );
    expect(keyboard.keymaps).toEqual([{ name: "fr", xkb_layout: "fr" }]);
    expect(files.some((f) => f.startsWith("domicile.json.invalid-"))).toBe(true);
  });

  test("leaves a good config alone", () => {
    expect(check(CONFIG).files).toEqual(["domicile.json"]);
  });
});
