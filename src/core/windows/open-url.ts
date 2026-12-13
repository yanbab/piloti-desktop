/** What opening a web address means: a window already there, an app, a tab or a window. */
import { canonicalizeWebUrl, findMatchingWebApp } from "@/core/data/web-apps";
import type { DesktopWindowInstance } from "@/core/windows/types";

export interface OpenUrlRequest {
  /** As an app of its own, without the Browser around it. */
  asApp?: boolean;
  appId?: string;
  title?: string;
}

export type OpenUrlPlan =
  | { kind: "focus"; windowId: string }
  | ({ /** What the launch indicator is for. */ notify: string; appId?: string; title?: string } & (
      | { kind: "app" }
      | { kind: "tab"; windowId: string }
      | { kind: "window" }
    ));

/** `url` is already a complete address. An installed web app at it gives its id and title. */
export function planOpenUrl(
  url: string,
  request: OpenUrlRequest,
  context: {
    windows: readonly DesktopWindowInstance[];
    webApps: Parameters<typeof findMatchingWebApp>[1];
  },
): OpenUrlPlan {
  const webApp = findMatchingWebApp(url, context.webApps) as { id?: string; title?: string } | undefined;
  const appId = request.appId ?? webApp?.id;
  const title = request.title ?? webApp?.title;
  const canonical = canonicalizeWebUrl(url);
  const there =
    canonical &&
    context.windows.find(
      (w) => w.browserUrl && canonicalizeWebUrl(w.browserUrl) === canonical && (!appId || w.appId === appId),
    );
  if (there) return { kind: "focus", windowId: there.id };

  const about = {
    notify: appId ?? (request.asApp && canonical ? `webview:${canonical}` : "browser"),
    appId,
    title,
  };
  if (request.asApp) return { kind: "app", ...about };
  const browser = appId ? undefined : context.windows.find((w) => w.appId === "browser" && w.browserWindowId);
  return browser ? { kind: "tab", windowId: browser.id, ...about } : { kind: "window", ...about };
}
