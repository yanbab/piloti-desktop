/**
 * The first-boot assistant's fields: what is asked, how it is checked, and the
 * request sent to `piloti-firstboot` (the root service of the installed image).
 * The service checks everything again: this only keeps the form honest.
 */

export const FIRST_BOOT_MARKER = "/var/lib/piloti/first-boot";
export const FIRST_BOOT_SOCKET = "/run/piloti-firstboot.sock";

/** Languages the assistant offers: the ones Piloti is translated into. */
export const FIRST_BOOT_LANGUAGES = [
  { id: "en", locale: "en_US.UTF-8", label: "English", keyboard: "us" },
  { id: "fr", locale: "fr_FR.UTF-8", label: "Français", keyboard: "fr" },
  { id: "es", locale: "es_ES.UTF-8", label: "Español", keyboard: "es" },
  { id: "de", locale: "de_DE.UTF-8", label: "Deutsch", keyboard: "de" },
  { id: "zh", locale: "zh_CN.UTF-8", label: "简体中文", keyboard: "us" },
] as const;

export type FirstBootLanguage = (typeof FIRST_BOOT_LANGUAGES)[number];

const USERNAME = /^[a-z_][a-z0-9_-]{0,30}$/;
const HOSTNAME = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;
/** Names that already mean something on the system. */
const RESERVED = new Set([
  "root", "daemon", "bin", "sys", "sync", "games", "man", "lp", "mail", "news", "uucp", "proxy",
  "www-data", "backup", "list", "irc", "nobody", "user", "domicile", "greeter", "sudo", "admin",
]);

export type FieldError = "empty" | "invalid" | "reserved" | "mismatch" | "too-long";

export function checkUsername(name: string): FieldError | null {
  if (!name) return "empty";
  if (RESERVED.has(name) || name.startsWith("_")) return "reserved";
  return USERNAME.test(name) ? null : "invalid";
}

export function checkHostname(name: string): FieldError | null {
  if (!name) return "empty";
  return HOSTNAME.test(name) ? null : "invalid";
}

export function checkPassword(password: string, again: string): FieldError | null {
  if (!password) return "empty";
  if (password.length > 256 || /[\n\0]/.test(password)) return "invalid";
  return password === again ? null : "mismatch";
}

export function checkFullName(name: string): FieldError | null {
  if (name.length > 100) return "too-long";
  // The GECOS field: no colon or line break (they break /etc/passwd).
  return /[:\n\0,]/.test(name) ? "invalid" : null;
}

/** A login name from a full name: "Éloïse Dupont" gives "eloise". */
export function suggestUsername(fullName: string): string {
  const first = fullName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .split(/\s+/)[0] ?? "";
  const clean = first.replace(/[^a-z0-9_-]/g, "").replace(/^[^a-z_]+/, "");
  return clean.slice(0, 31);
}

/** The machine's name from the login: "eloise" gives "eloise-pc". */
export function suggestHostname(username: string): string {
  return username ? `${username.slice(0, 40)}-pc`.replace(/_/g, "-") : "piloti";
}

export interface FirstBootForm {
  language: string;
  keyboardLayout: string;
  keyboardVariant: string;
  timezone: string;
  fullName: string;
  username: string;
  password: string;
  passwordAgain: string;
  hostname: string;
  admin: boolean;
  /** greetd signs this account in at boot. */
  autologin: boolean;
}

export function languageOf(id: string): FirstBootLanguage {
  return FIRST_BOOT_LANGUAGES.find((language) => language.id === id) ?? FIRST_BOOT_LANGUAGES[0];
}

/** Fields that stop the form from being sent, by field name. */
export function firstBootErrors(form: FirstBootForm): Partial<Record<keyof FirstBootForm, FieldError>> {
  const errors: Partial<Record<keyof FirstBootForm, FieldError>> = {};
  const set = (key: keyof FirstBootForm, error: FieldError | null) => {
    if (error) errors[key] = error;
  };
  set("fullName", checkFullName(form.fullName));
  set("username", checkUsername(form.username));
  set("hostname", checkHostname(form.hostname));
  set("passwordAgain", checkPassword(form.password, form.passwordAgain));
  if (!form.timezone) errors.timezone = "empty";
  if (!form.keyboardLayout) errors.keyboardLayout = "empty";
  return errors;
}

/** What goes down the socket, as one JSON line. */
export interface FirstBootRequest {
  locale: string;
  keyboard_layout: string;
  keyboard_variant: string;
  timezone: string;
  hostname: string;
  full_name: string;
  username: string;
  password: string;
  admin: boolean;
  autologin: boolean;
}

export function firstBootRequest(form: FirstBootForm): FirstBootRequest {
  return {
    locale: languageOf(form.language).locale,
    keyboard_layout: form.keyboardLayout,
    keyboard_variant: form.keyboardVariant,
    timezone: form.timezone,
    hostname: form.hostname,
    full_name: form.fullName.trim(),
    username: form.username,
    password: form.password,
    admin: form.admin,
    autologin: form.autologin,
  };
}

/** Whether the assistant replaces the user list: marker present, no real account. */
export function needsFirstBoot(markerPresent: boolean, realUsers: number): boolean {
  return markerPresent && realUsers === 0;
}
