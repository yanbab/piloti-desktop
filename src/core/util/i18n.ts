import { getSystemLanguage } from "@/core/util/system-language";
import { parseIniText, serializeIniText } from "@/core/config/ini";
import {
  readVfsStateText,
  subscribeVfsPath,
  VFS_STATE_PATHS,
  writeVfsStateText,
} from "@/core/state/vfs-state";

export const SUPPORTED_LOCALES = ["en", "fr", "es", "de", "zh"] as const;
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];
export type LocalePreference = "default" | SupportedLocale;

// English is the keys themselves. The other languages load on demand: an app
// module carries only the one in use (`ensureLocale` before the first drawing).
const DICTIONARIES: Partial<Record<SupportedLocale, Record<string, string>>> = { en: {} };
const LOADERS: Record<Exclude<SupportedLocale, "en">, () => Promise<{ default: Record<string, string> }>> = {
  fr: () => import("../../../locales/fr.json"),
  es: () => import("../../../locales/es.json"),
  de: () => import("../../../locales/de.json"),
  zh: () => import("../../../locales/zh.json"),
};
const loading = new Map<SupportedLocale, Promise<void>>();

function loadDictionary(locale: SupportedLocale): Promise<void> {
  if (DICTIONARIES[locale]) return Promise.resolve();
  let pending = loading.get(locale);
  if (!pending) {
    pending = LOADERS[locale as Exclude<SupportedLocale, "en">]()
      .then((m) => void (DICTIONARIES[locale] = m.default))
      .catch((error) => {
        loading.delete(locale);
        console.warn(`[piloti] no ${locale} translations`, error);
      });
    loading.set(locale, pending);
  }
  return pending;
}

/** Loads the active language's strings; await it before the first drawing. */
export function ensureLocale(): Promise<void> {
  return loadDictionary(activeLocale);
}

/** Says the language changed, once its strings are in. */
function announceLocale(): void {
  if (typeof window === "undefined") return;
  void ensureLocale().then(() =>
    window.dispatchEvent(
      new CustomEvent(LOCALE_CHANGED_EVENT, {
        detail: { locale: activeLocale, preference: activePreference },
      }),
    ),
  );
}

export const LOCALE_CHANGED_EVENT = "piloti:locale-changed";

function normalizeLocale(raw: string | null | undefined): SupportedLocale {
  if (!raw) return "en";
  const base = raw.trim().toLowerCase().split(/[-_]/)[0] ?? "";
  return (SUPPORTED_LOCALES as readonly string[]).includes(base) ? (base as SupportedLocale) : "en";
}

export function getSystemLocale(): SupportedLocale {
  const system = getSystemLanguage();
  if (system) return normalizeLocale(system);
  if (typeof navigator !== "undefined") {
    const langs =
      Array.isArray(navigator.languages) && navigator.languages.length > 0
        ? navigator.languages
        : navigator.language
          ? [navigator.language]
          : [];
    for (const lang of langs) {
      const base = lang.trim().toLowerCase().split(/[-_]/)[0] ?? "";
      if ((SUPPORTED_LOCALES as readonly string[]).includes(base)) return base as SupportedLocale;
    }
    if (navigator.language) {
      return normalizeLocale(navigator.language);
    }
  }
  return "en";
}

const LOCALE_INI_SECTION = "org.piloti.desktop.locale";

function parseLocaleIniValue(raw: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.includes("[") || trimmed.includes("=")) {
    const parsed = parseIniText(trimmed);
    return (
      parsed[LOCALE_INI_SECTION]?.locale ??
      parsed.General?.locale ??
      null
    );
  }
  return trimmed;
}

function serializeLocaleIniValue(pref: LocalePreference): string {
  return serializeIniText({
    [LOCALE_INI_SECTION]: { locale: pref },
  });
}

function detectInitialState(): {
  preference: LocalePreference;
  locale: SupportedLocale;
} {
  try {
    const raw = readVfsStateText(VFS_STATE_PATHS.locale);
    const saved = parseLocaleIniValue(raw)?.trim();
    if ((SUPPORTED_LOCALES as readonly string[]).includes(saved ?? "")) {
      return { preference: saved as SupportedLocale, locale: saved as SupportedLocale };
    }
    if (saved && saved !== "default") {
      const norm = normalizeLocale(saved);
      return { preference: norm, locale: norm };
    }
  } catch {
    // ignore VFS read errors
  }
  return { preference: "default", locale: getSystemLocale() };
}

function normalizeLocalePrefValue(raw: string | null | undefined): LocalePreference {
  const trimmed = raw?.trim().toLowerCase();
  if (!trimmed || trimmed === "default" || trimmed === "system" || trimmed === "auto") {
    return "default";
  }
  return normalizeLocale(trimmed);
}

const initialState = detectInitialState();
let activePreference: LocalePreference = initialState.preference;
let activeLocale: SupportedLocale = initialState.locale;

function applyLocaleString(locale: string): {
  changed: boolean;
  preference: LocalePreference;
  locale: SupportedLocale;
} {
  const extracted = parseLocaleIniValue(locale) ?? locale;
  const trimmed = extracted.trim().toLowerCase();
  let nextPreference: LocalePreference;
  let nextLocale: SupportedLocale;
  if (trimmed === "default" || trimmed === "system" || trimmed === "auto" || !trimmed) {
    nextPreference = "default";
    nextLocale = getSystemLocale();
  } else {
    const norm = normalizeLocale(trimmed);
    nextPreference = norm;
    nextLocale = norm;
  }
  const changed =
    nextPreference !== activePreference || nextLocale !== activeLocale;
  activePreference = nextPreference;
  activeLocale = nextLocale;
  return { changed, preference: nextPreference, locale: nextLocale };
}

export function getLocale(): SupportedLocale {
  return activeLocale;
}

/**
 * The language to read translated files in (`.desktop` names). Not only the
 * ones Piloti speaks: without a choice in Settings, the system's.
 */
export function getContentLocale(): string {
  const system =
    getSystemLanguage() || (typeof navigator !== "undefined" ? navigator.language : "") || activeLocale;
  const follows = activePreference === "default" || normalizeLocale(system) === activeLocale;
  return follows ? system : activeLocale;
}

/** The BCP 47 tag for dates and numbers in the active language. */
export function getDateLocale(): string {
  return { en: "en-US", fr: "fr-FR", es: "es-ES", de: "de-DE", zh: "zh-CN" }[activeLocale];
}

export function getLocalePreference(): LocalePreference {
  return activePreference;
}

/**
 * Takes the desktop's language (the text of `locale.ini`, or `null`) without
 * writing it, for an app module; `true` if it changed.
 */
export function followLocale(raw: string | null): boolean {
  return applyLocaleString(raw ?? "default").changed;
}

export function setLocale(locale: string): SupportedLocale {
  applyLocaleString(locale);
  try {
    writeVfsStateText(
      VFS_STATE_PATHS.locale,
      serializeLocaleIniValue(activePreference),
    );
  } catch {
    // ignore VFS write errors
  }
  announceLocale();
  return activeLocale;
}

if (typeof window !== "undefined") {
  subscribeVfsPath(VFS_STATE_PATHS.locale, (content) => {
    const { changed } = applyLocaleString(content ?? "default");
    if (changed) announceLocale();
  });
}

export function subscribeLocale(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(LOCALE_CHANGED_EVENT, listener);
  return () => {
    window.removeEventListener(LOCALE_CHANGED_EVENT, listener);
  };
}

function formatTemplate(
  template: string,
  args: readonly (string | number)[]
): string {
  if (args.length === 0) return template;
  let argIndex = 0;
  return template.replace(/%%|%[sd]/g, (token) => {
    if (token === "%%") return "%";
    if (argIndex >= args.length) return token;
    const val = args[argIndex++];
    if (token === "%d") {
      const num = Number(val);
      return Number.isFinite(num) ? String(Math.trunc(num)) : String(val);
    }
    return String(val);
  });
}

/**
 * One entry serves "Open" and "Open…": a key ending in "…" (an action that
 * opens a window) falls back to its plain entry plus "…". An entry of its own
 * wins, for a language that words the two differently.
 */
export function translate(dict: Record<string, string> | undefined, key: string): string {
  const own = dict?.[key];
  if (own !== undefined) return own;
  if (key.endsWith("…")) {
    const plain = dict?.[key.slice(0, -1)];
    if (plain !== undefined) return `${plain}…`;
  }
  return key;
}

/**
 * Translates an English-indexed string key using the active locale JSON
 * (falling back to the English key with no English file) and formats
 * positional `%s` / `%d` placeholders.
 */
export function _(key: string, ...args: (string | number)[]): string {
  const dict = DICTIONARIES[activeLocale];
  return formatTemplate(translate(dict, key), args);
}

