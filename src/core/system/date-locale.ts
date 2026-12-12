import { getLocale } from "@/core/util/i18n";
import { getSystemTimeLocale } from "@/core/util/system-language";

const DEFAULT_REGION: Record<string, string> = { fr: "FR", es: "ES", en: "US" };

/**
 * The tag dates and times are written with: the desktop's language, in the
 * system's region when it is of that language (`en-GB`, `fr-CA`).
 */
export function dateLocale(
  language: string = getLocale(),
  preferred: readonly (string | null | undefined)[] = [
    getSystemTimeLocale(),
    ...(typeof navigator === "undefined" ? [] : (navigator.languages ?? [])),
  ],
): string {
  for (const raw of preferred) {
    // `fr_CA.UTF-8` as the environment has it, or `fr-CA`.
    const [base, region] = (raw ?? "").replace(/[.@].*$/, "").split(/[-_]/);
    if (base?.toLowerCase() === language && region && /^[A-Za-z]{2}$/.test(region)) {
      return `${language}-${region.toUpperCase()}`;
    }
  }
  return `${language}-${DEFAULT_REGION[language] ?? "US"}`;
}
