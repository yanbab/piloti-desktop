import { _, getLocale } from "@/core/util/i18n";

const UNITS = ["kB", "MB", "GB", "TB"] as const;

/**
 * A file size as people read it, in decimal units like GNOME Files:
 * "512 bytes", "1.3 MB" (with the locale's decimal mark).
 */
export function formatFileSize(bytes: number, locale: string = getLocale()): string {
  if (!Number.isFinite(bytes) || bytes < 1000) return _("%d bytes", Math.max(0, Math.round(bytes || 0)));
  let value = bytes;
  let unit = -1;
  while (value >= 1000 && unit < UNITS.length - 1) {
    value /= 1000;
    unit += 1;
  }
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: value < 10 ? 1 : 0 }).format(value);
  return `${number} ${_(UNITS[unit]!)}`;
}
