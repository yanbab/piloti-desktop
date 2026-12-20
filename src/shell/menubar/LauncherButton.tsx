/** The menu bar's Launcher button, and the Launcher under it. */
import * as React from "react";
import { SearchIcon } from "lucide-react";
import { _ } from "@/core/util/i18n";
import { Launcher } from "@/shell/launcher/Launcher";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/ui/components/ui/dropdown-menu";
import { SymbolicIcon } from "@/ui/components/ui/symbolic-icon";
import { useWindowActions, useWindowManagerSelector } from "@/ui/context/DesktopStateContext";

/** `clusterRef`: the right part of the bar; the Launcher opens under it. */
export function LauncherButton({ clusterRef }: { clusterRef: React.RefObject<HTMLElement | null> }) {
  const launcherOpen = useWindowManagerSelector((wm) => wm.launcherOpen);
  const { setLauncherOpen, setControlPanelOpen } = useWindowActions();

  const launcherOpenedAtRef = React.useRef(0);
  React.useEffect(() => {
    if (launcherOpen) launcherOpenedAtRef.current = performance.now();
  }, [launcherOpen]);

  // The launcher rests under the screen's top-right corner, not under the
  // tray: the tray changes width (clock, indicators) and the launcher must
  // not move while it is open. Where it was dragged is a translate on top.
  const launcherAnchor = React.useMemo(
    () => ({
      getBoundingClientRect: () => {
        const bottom = clusterRef.current?.getBoundingClientRect().bottom ?? 0;
        return new DOMRect(window.innerWidth, 0, 0, bottom);
      },
    }),
    [clusterRef],
  );

  return (
    <DropdownMenu
      modal={false}
      open={launcherOpen}
      onOpenChange={(open, details) => {
        // Launcher toggles elsewhere (dock tile) handle their own click:
        // pressing them must not first close the launcher as an
        // outside press, then reopen it.
        // (outside press: the event target; focus moving there: the
        // related target).
        const event = details?.event as FocusEvent | undefined;
        const isToggle = (node: EventTarget | null | undefined) =>
          node instanceof Element &&
          Boolean(node.closest("[data-launcher-toggle]"));
        if (!open && (isToggle(event?.target) || isToggle(event?.relatedTarget))) {
          return;
        }
        // Opening from the keyboard moves focus to the shell, which first
        // reads as a focus loss and would close the launcher at once.
        if (
          !open &&
          details?.reason === "focus-out" &&
          performance.now() - launcherOpenedAtRef.current < 500
        ) {
          return;
        }
        setLauncherOpen(open);
        if (open) setControlPanelOpen(false);
      }}
    >
      <DropdownMenuTrigger
        data-menubar-nav="launcher"
        aria-label={`${_("Launcher")} (Super)`}
        data-back-keep
        className="flex h-full shrink-0 cursor-default items-center rounded-ui-control px-2 outline-none select-none active:bg-black/14 data-popup-open:bg-black/12 focus-visible:bg-black/10 dark:active:bg-white/18 dark:data-popup-open:bg-white/15 dark:focus-visible:bg-white/12"
      >
        <SymbolicIcon name="system-search" fallback={SearchIcon} className="size-4 text-ui-label/90 dark:text-white/90" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        anchor={launcherAnchor}
        align="end"
        alignOffset={5}
        sideOffset={6}
        keepMounted
        // The launcher keeps itself on screen (`Launcher.tsx`).
        collisionAvoidance={{ side: "none", align: "none" }}
        data-menu="launcher"
        // 6px from the screen edge (alignOffset 5 + mr-px), like the Piloti menu.
        className="mr-px w-78 max-w-[calc(100vw-16px)] overflow-hidden p-0"
      >
        <Launcher />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
