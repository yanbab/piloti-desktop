/**
 * The system's language, as the installer or `update-locale` set it. The engine
 * cannot say: Domicile's only speaks English (`navigator.language`). Entries ask
 * for it before anything draws, like `$HOME`; nothing here reads the VFS.
 */

/** Debian's file, then systemd's. */
const LOCALE_FILES = ["/etc/default/locale", "/etc/locale.conf"];

let language: string | undefined;
let timeLocale: string | undefined;

/** The language of messages in a locale file: `fr` for `LANG=fr_FR.UTF-8`. */
export function parseSystemLanguage(text: string): string | undefined {
  const values = new Map<string, string>();
  for (const line of text.split("\n")) {
    const match = /^\s*(?:export\s+)?(LANG|LC_ALL|LC_MESSAGES)=["']?([^"'\s#]*)/.exec(line);
    if (match) values.set(match[1]!, match[2]!);
  }
  const locale = values.get("LC_ALL") || values.get("LC_MESSAGES") || values.get("LANG");
  if (!locale || /^(C|POSIX)(\.|$)/.test(locale)) return undefined;
  return locale.split(/[_.@-]/)[0]!.toLowerCase();
}

/** The locale dates and times follow, with its region: `en_GB` for `LC_TIME=en_GB.UTF-8`. */
export function parseSystemTimeLocale(text: string): string | undefined {
  const value = (name: string) =>
    new RegExp(`^\\s*(?:export\\s+)?${name}=["']?([^"'\\s#]+)`, "m").exec(text)?.[1];
  const locale = value("LC_ALL") ?? value("LC_TIME") ?? value("LANG");
  return locale && !/^(C|POSIX)(\.|$)/.test(locale) ? locale.split(/[.@]/)[0] : undefined;
}

export async function loadSystemLanguage(files: {
  readText(path: string): Promise<{ unwrapOr(fallback: string): string }>;
}): Promise<void> {
  for (const path of LOCALE_FILES) {
    const text = (await files.readText(path).catch(() => null))?.unwrapOr("");
    const found = text ? parseSystemLanguage(text) : undefined;
    if (text) timeLocale ??= parseSystemTimeLocale(text);
    if (found) return void (language = found);
  }
}

export const getSystemLanguage = (): string | undefined => language;
export const getSystemTimeLocale = (): string | undefined => timeLocale;
