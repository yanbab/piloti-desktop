import { SparklesIcon } from "lucide-react";
import {
  useApps,
  useWindowManagerSelector,
} from "@/ui/context/DesktopStateContext";
import { _ } from "@/core/util/i18n";
import { cn } from "@/core/util/utils";
import { AppSquircleIcon } from "@/ui/components/elements/AppSymbol";

export function AltTabSwitcher() {
  const { getAppIconUrl } = useApps();
  const {
    altTabVisible,
    altTabIndex,
    altTabWindows,
    setAltTabIndex,
    commitAltTab,
    closeAltTab,
  } = useWindowManagerSelector((wm) => ({
    altTabVisible: wm.altTabVisible,
    altTabIndex: wm.altTabIndex,
    altTabWindows: wm.altTabWindows,
    setAltTabIndex: wm.setAltTabIndex,
    commitAltTab: wm.commitAltTab,
    closeAltTab: wm.closeAltTab,
  }));

  return (
    <div
      aria-hidden={!altTabVisible || undefined}
      className={
        altTabVisible
          ? "fixed inset-0 z-[500] flex items-center justify-center p-6"
          : "hidden"
      }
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
                      "flex size-[72px] items-center justify-center rounded-[14px] p-1",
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
