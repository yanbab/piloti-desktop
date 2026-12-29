import { afterEach, describe, expect, test } from "bun:test";
import {
  _,
  getLocale,
  getLocalePreference,
  getSystemLocale,
  ensureLocale,
  setLocale,
  translate,
} from "@/core/util/i18n";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import es from "../../locales/es.json";
import fr from "../../locales/fr.json";
import de from "../../locales/de.json";
import zh from "../../locales/zh.json";

/** Literal `_("…")` keys under src/. */
function sourceKeys(): string[] {
  const root = join(import.meta.dir, "../../src");
  const keys = new Set<string>();
  for (const file of readdirSync(root, { recursive: true, encoding: "utf8" })) {
    if (!/\.tsx?$/.test(file)) continue;
    const text = readFileSync(join(root, file), "utf8");
    for (const match of text.matchAll(/\b_\(\s*("(?:[^"\\\n]|\\.)*")/g)) {
      keys.add(JSON.parse(match[1]!) as string);
    }
  }
  return [...keys];
}

describe("i18n translation helper", () => {
  afterEach(() => {
    setLocale("en");
  });

  test("fr and es cover every literal string in the source", () => {
    const keys = sourceKeys();
    expect(keys.length).toBeGreaterThan(500);
    for (const dict of [fr, es, de, zh]) {
      expect(keys.filter((key) => !(key in dict) && !(key.endsWith("…") && key.slice(0, -1) in dict))).toEqual([]);
    }
  });

  test("locale files hold no dead key and the same keys in every language", () => {
    // Keys the tests themselves use count as alive.
    const code = ["../../src", "."]
      .flatMap((dir) => {
        const root = join(import.meta.dir, dir);
        return readdirSync(root, { recursive: true, encoding: "utf8" })
          .filter((file) => /\.tsx?$|\.json$/.test(file))
          .map((file) => readFileSync(join(root, file), "utf8"));
      })
      .join("\n");
    const dead = [...Object.keys(fr), ...Object.keys(de), ...Object.keys(zh)].filter(
      (key) => ![key, `${key}…`].some((text) => code.includes(JSON.stringify(text).slice(1, -1))),
    );
    expect(dead).toEqual([]);
    for (const dict of [es, de, zh]) {
      const covered = (key: string) => key in dict || (key.endsWith("…") && key.slice(0, -1) in dict);
      expect(Object.keys(dict).filter((key) => !(key in fr))).toEqual([]);
      expect(Object.keys(fr).filter((key) => !covered(key))).toEqual([]);
    }
  });

  test("an action opening a window reuses the plain entry plus an ellipsis", () => {
    expect(translate(fr, "Settings…")).toBe("Réglages…");
    expect(translate(fr, "Edit…")).toBe("Modifier…");
    expect(translate(de, "Print…")).toBe("Drucken…");
    expect(translate(zh, "Open Folder…")).toBe("打开文件夹…");
    expect(translate(fr, "Unknown…")).toBe("Unknown…");
  });

  test("falls back to English key when English needs no file and formats %s/%d", () => {
    setLocale("en");
    expect(getLocale()).toBe("en");
    expect(getLocalePreference()).toBe("en");
    expect(_("My english sentence is: %s", "hello friend")).toBe(
      "My english sentence is: hello friend"
    );
    expect(_("Items: %d / 100%%", 42)).toBe("Items: 42 / 100%");
  });

  test("translates using fr.json when French locale is active and supports default preference", async () => {
    setLocale("fr-FR");
    await ensureLocale();
    expect(getLocale()).toBe("fr");
    expect(getLocalePreference()).toBe("fr");
    expect(_("My english sentence is: %s", "hello friend")).toBe(
      "Ma phrase anglaise est : hello friend"
    );
    expect(_("Hide Desktop Icons")).toBe("Masquer les icônes du bureau");
    expect(_("Untranslated English fallback %s", "ok")).toBe(
      "Untranslated English fallback ok"
    );

    setLocale("default");
    expect(getLocalePreference()).toBe("default");
    expect(getLocale()).toBe(getSystemLocale());
  });
});

