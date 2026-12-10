import * as React from "react";
import { SparklesIcon } from "lucide-react";
import { useStoreSelector } from "@/ui/context/windows/window-manager-store";
import {
  useApps,
  useWindowManagerSelector,
} from "@/ui/context/DesktopStateContext";
import { _ } from "@/core/util/i18n";
import { cn } from "@/core/util/utils";
import { AppSquircleIcon } from "@/ui/components/elements/AppSymbol";
import { isLottieIconUrl } from "@/ui/components/ui/lottie-icon";

export function AltTabSwitcher() {
  const { getAppIconUrl } = useApps();
  const {
    altTabStore,
    altTabWindows,
    mruWindows,
    setAltTabIndex,
    commitAltTab,
    closeAltTab,
  } = useWindowManagerSelector((wm) => ({
    altTabStore: wm.altTabStore,
    altTabWindows: wm.altTabWindows,
    mruWindows: wm.mruWindows,
    setAltTabIndex: wm.setAltTabIndex,
    commitAltTab: wm.commitAltTab,
    closeAltTab: wm.closeAltTab,
  }));
  const { visible: altTabVisible, index: altTabIndex } = useStoreSelector(altTabStore, (s) => s);

  // Icons are decoded before the switcher shows, not in the frame that shows it.
  React.useEffect(() => {
    for (const win of altTabWindows) {
      const url = win.iconUrl ?? getAppIconUrl(win.appId);
      if (!url || isLottieIconUrl(url)) continue;
      const image = new Image();
      image.src = url;
      image.decode?.().catch(() => {});
    }
  }, [altTabWindows, getAppIconUrl]);

  return (
    <div
      aria-hidden={!altTabVisible || undefined}
      // Hidden, not removed: it is laid out already when it has to show.
      className={cn(
        "fixed inset-0 z-[500] flex items-center justify-center p-6 contain-strict",
        !altTabVisible && "pointer-events-none invisible",
      )}
      onClick={() => closeAltTab()}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-w-[90vw] flex-col items-center overflow-hidden rounded-[22px] px-2 py-2 text-ui-label shadow-ui-menu ui-material-menu"
      >
        {altTabWindows.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-4 text-center text-ui-label-secondary">
            <SparklesIcon className="mb-2 size-7 text-ui-accent" />
            <p className="text-ui-body font-medium text-ui-label">
              No open windows
            </p>
          </div>
        ) : (
          <div
            role="listbox"
            aria-label={_("Window switcher")}
            aria-activedescendant={altTabWindows[altTabIndex]?.id ? `alttab-${altTabWindows[altTabIndex].id}` : undefined}
            className="flex max-w-full items-start gap-0.5 overflow-x-auto px-1 pt-0.5 pb-6"
          >
            {altTabWindows.map((win, index) => {
              const selected = index === altTabIndex;
              const count = mruWindows.filter((w) => w.appId === win.appId).length;
              const resolvedIconUrl =
                win.iconUrl ?? getAppIconUrl(win.appId);
              return (
                <button
                  key={win.id}
                  id={`alttab-${win.id}`}
                  role="option"
                  aria-selected={selected}
                  type="button"
                  tabIndex={-1}
                  onPointerEnter={() => setAltTabIndex(index)}
                  onClick={() => commitAltTab(win.id)}
                  className="group relative flex w-[72px] shrink-0 flex-col items-center outline-none focus-visible:outline-none"
                >
                  <div
                    className={cn(
                      "relative flex size-[72px] items-center justify-center rounded-[14px] p-1",
                      selected
                        ? "bg-black/14 dark:bg-white/16"
                        : "bg-transparent hover-fill:bg-black/6 dark:hover-fill:bg-white/8",
                      win.minimized && "opacity-65"
                    )}
                  >
                    <AppSquircleIcon
                      iconName={win.iconName}
                      iconUrl={resolvedIconUrl}
                      fallbackIconUrl={
                        win.browserWindowId ? getAppIconUrl("browser") : undefined
                      }
                      squircle={Boolean(win.browserWindowId)}
                      className="size-16"
                      glyphClassName="size-8"
                    />
                    {count > 1 && (
                      <span className="pointer-events-none absolute right-1 bottom-1 min-w-5 rounded-full bg-ui-accent px-1.5 text-center text-ui-body font-medium text-white tabular-nums">
                        {count}
                      </span>
                    )}
                  </div>
                  {selected && (
                    <span className="pointer-events-none absolute -bottom-5 left-1/2 -translate-x-1/2 whitespace-nowrap text-center text-ui-body font-medium text-ui-label-secondary">
                      {win.title}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
