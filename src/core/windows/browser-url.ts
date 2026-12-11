import { webSearchHome } from "@/core/util/web-search";
import { browserPageOf, browserPageUrl } from "@/core/windows/browser-pages";

/** Start page of a new Browser window or tab: the New Tab page, which searches the web. */
export const BROWSER_HOME_URL = browserPageUrl("newtab");
/** The same in the web demo, where search results come from Wikipedia (an iframe: most engines refuse). */
export const BROWSER_DEMO_HOME_URL = browserPageUrl("newtab");
/** Where the New Tab page's search goes (`webSearchHome` stays the provider's own start page). */
export { webSearchHome };

/**
 * Normalizes a user-typed URL or host into a navigable URL string.
 */
export function normalizeWebUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const page = browserPageOf(trimmed);
  if (page) return browserPageUrl(page);
  // A scheme, but not a host with a port (`localhost:5173`, `example.com:8080`).
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:(?!\d)/.test(trimmed)) {
    return trimmed;
  }
  if (/^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(\/|$)/i.test(trimmed)) {
    return `http://${trimmed}`;
  }
  return `https://${trimmed}`;
}
