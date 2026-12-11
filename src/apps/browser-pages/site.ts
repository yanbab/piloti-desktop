import { displayUrl } from "@/core/address/web-history";

/** The host of an address (`example.com`), or the address itself. */
export function siteOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return displayUrl(url);
  }
}

/** The page's title, or its address when it has none. */
export const titleOf = (entry: { title: string; url: string }): string => entry.title.trim() || displayUrl(entry.url);
