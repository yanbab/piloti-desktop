import { Badge } from "@/ui/components/ui/badge";
import * as React from "react";
import { useCapabilities } from "@/ui/hooks/use-capabilities";
import { usePiloti } from "@/platform/shared/piloti";
import { useWatch } from "@domicile-desktop/react/use-watch";
import { AppSquircleIcon } from "@/ui/components/common/AppSymbol";
import { useApps, useWindowManager, useDesktopSettings } from "@/ui/context/DesktopStateContext";
import { _ } from "@/core/util/i18n";
import type { DesktopWindowInstance } from "@/core/windows/types";
import { cn } from "@/core/util/utils";
import { windowKind, windowKindHint, windowKindLabel } from "@/core/windows/window-kind";
import { readProcessNames } from "@/platform/shared/system-commands";

import { InspectorJsonCard } from "@/ui/apps/console/InspectorJsonCard";

/** The command of each native window's process, read again as the set of pids changes. */
function useWindowProcessNames(windows: readonly DesktopWindowInstance[]): Map<number, string> {
  const piloti = usePiloti();
  const pids = [...new Set(windows.flatMap((w) => (w.waylandAppId && w.pid ? [w.pid] : [])))].sort(
    (a, b) => a - b,
  );
  const key = pids.join(",");
  const [names, setNames] = React.useState<Map<number, string>>(() => new Map());
  React.useEffect(() => {
    if (!key) return;
    let live = true;
    void readProcessNames(piloti, key.split(",").map(Number)).then((next) => {
      if (live) setNames(next);
    });
    return () => {
      live = false;
    };
  }, [key, piloti]);
  return names;
}

export function WindowsSection() {
  const piloti = usePiloti();
  const settings = useDesktopSettings(["themeMode"]);
  const { compositor } = useCapabilities();
  const { getAppIconUrl } = useApps();
  const { windows, focusedWindowId, waylandPopups } = useWindowManager();
  const browserWindows =
    useWatch(piloti.browser, "change", () => piloti.browser.windows) ?? [];
  const processNames = useWindowProcessNames(compositor ? windows : []);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {[
          { label: _("Focused"), value: focusedWindowId ?? "—" },
          { label: _("Windows"), value: windows.length },
          { label: _("Wayland Popups"), value: waylandPopups.length },
          { label: _("Browser Windows"), value: browserWindows.length },
        ].map((stat) => (
          <div
            key={stat.label}
            className="rounded-ui-box bg-ui-group px-3.5 py-2.5"
          >
            <div className="text-ui-small font-medium text-ui-label-secondary">
              {stat.label}
            </div>
            <div className="mt-0.5 truncate font-mono text-ui-body font-semibold text-ui-label">
              {stat.value}
            </div>
          </div>
        ))}
      </div>

      <div className="overflow-hidden rounded-ui-box bg-ui-group">
        <div className="flex items-center justify-between border-b border-ui-separator px-3.5 py-2">
          <span className="text-ui-body font-semibold text-ui-label">
            {_("Windows")}
          </span>
          <span className="rounded-full bg-black/6 px-2 py-0.5 text-ui-caption font-medium text-ui-label-secondary dark:bg-white/10">
            {windows.length}
          </span>
        </div>
        {windows.length === 0 ? (
          <div className="px-3.5 py-6 text-center text-ui-body text-ui-label-tertiary">
            {_("No open windows.")}
          </div>
        ) : (
          <div className="divide-y divide-ui-separator">
            {windows.map((w) => {
              const flags = [
                w.id === focusedWindowId ? "focused" : null,
                w.minimized ? "minimized" : null,
                w.maximized ? "maximized" : null,
                w.fullscreen ? "fullscreen" : null,
                w.tiled ? `tiled:${w.tiled}` : null,
              ].filter((f): f is string => Boolean(f));
              const processName = w.pid ? processNames.get(w.pid) : undefined;
              const kind = windowKind(w, { compositor, processName });
              return (
                <div
                  key={w.id}
                  className="flex items-center gap-3 px-3.5 py-2.5 transition-colors hover-fill:bg-black/3 dark:hover-fill:bg-white/4"
                >
                  <AppSquircleIcon
                    iconUrl={w.iconUrl ?? getAppIconUrl(w.appId)}
                    className="size-7 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-ui-body font-semibold text-ui-label">
                        {w.title || w.appId}
                      </span>
                      <span className="rounded bg-black/6 px-1.5 py-0.5 font-mono text-ui-caption text-ui-label-secondary dark:bg-white/10">
                        {w.appId}
                      </span>
                      {flags.map((flag) => (
                        <span
                          key={flag}
                          className={cn(
                            "rounded-full px-1.5 py-0.5 text-ui-caption font-medium",
                            flag === "focused"
                              ? "bg-ui-accent/15 text-ui-accent"
                              : "bg-black/6 text-ui-label-secondary dark:bg-white/10"
                          )}
                        >
                          {flag}
                        </span>
                      ))}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-ui-small text-ui-label-tertiary">
                      <span>id: {w.id}</span>
                      <span>ws: {w.workspace}</span>
                      <span>
                        {w.size.width}×{w.size.height} @ {w.position.x},{w.position.y}
                      </span>
                      <span>z: {w.zIndex}</span>
                      {w.pid ? (
                        <span>
                          pid: {w.pid}
                          {processName ? ` (${processName})` : ""}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <Badge
                    className="shrink-0"
                    tone={kind === "wayland" || kind === "x11" ? "accent" : "neutral"}
                    title={windowKindHint(kind)}
                  >
                    {windowKindLabel(kind)}
                  </Badge>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {waylandPopups.length > 0 && (
        <InspectorJsonCard
          title={_("Wayland Popups")}
          data={waylandPopups}
          themeMode={settings.themeMode}
          count={waylandPopups.length}
        />
      )}
      {browserWindows.length > 0 && (
        <InspectorJsonCard
          title={_("Browser Windows")}
          data={browserWindows}
          themeMode={settings.themeMode}
          count={browserWindows.length}
        />
      )}
    </div>
  );
}
