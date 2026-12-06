import * as React from "react";
import { DatabaseIcon, GaugeIcon, ScrollTextIcon, WrenchIcon } from "lucide-react";
import { useWindowTitle } from "@/ui/hooks/use-window-title";
import { useSidebarKeyboardNav } from "@/ui/hooks/use-sidebar-keyboard-nav";
import { AdvancedPane } from "@/apps/console/AdvancedPane";
import { AppsModule } from "@/apps/console/AppsModule";
import { PerformanceSection } from "@/apps/console/PerformanceSection";
import { StateSection } from "@/apps/console/StateSection";
import { WindowsSection } from "@/apps/console/WindowsSection";
import { HeaderBar, HeaderButton, HeaderHeading } from "@/ui/components/elements/header-bar";
import { AppSplitView, type SidebarItem } from "@/ui/components/elements/split-view";
import { useWindowManager } from "@/ui/context/DesktopStateContext";
import { resolveConsoleSection, SECTION_IDS, type ConsoleSectionId } from "@/apps/console/sections";
import { _ } from "@/core/util/i18n";
import {
  parseVfsStateString,
  readVfsStateString,
  subscribeVfsPath,
  VFS_STATE_PATHS,
  writeVfsStateString,
} from "@/core/state/vfs-state";

export function ConsoleApp({ initialModule }: { initialModule?: string }) {
  const { launchApp } = useWindowManager();

  const [active, setActive] = React.useState<ConsoleSectionId>(() => {
    const fromPayload = resolveConsoleSection(initialModule);
    if (fromPayload) return fromPayload;
    try {
      return resolveConsoleSection(readVfsStateString(VFS_STATE_PATHS.devtoolsModule)?.trim()) ?? "tools";
    } catch {
      return "tools";
    }
  });

  React.useEffect(() => {
    const resolved = resolveConsoleSection(initialModule);
    if (resolved) setActive(resolved);
  }, [initialModule]);

  React.useEffect(
    () =>
      subscribeVfsPath(VFS_STATE_PATHS.devtoolsModule, (raw) => {
        const resolved = resolveConsoleSection(parseVfsStateString(raw));
        if (resolved) setActive(resolved);
      }),
    [],
  );

  React.useEffect(() => {
    try {
      writeVfsStateString(VFS_STATE_PATHS.devtoolsModule, active);
    } catch {
      // ignore storage errors
    }
  }, [active]);

  const sections: { id: ConsoleSectionId; label: string; icon: React.ReactNode }[] = [
    { id: "tools", label: _("Tools"), icon: <WrenchIcon className="size-4" /> },
    { id: "registry", label: _("Registry"), icon: <DatabaseIcon className="size-4" /> },
    { id: "performance", label: _("Performance"), icon: <GaugeIcon className="size-4" /> },
  ];
  const current = sections.find((s) => s.id === active);
  useWindowTitle(current?.label ?? null);

  const sidebarRef = React.useRef<HTMLElement | null>(null);
  const contentRef = React.useRef<HTMLDivElement | null>(null);
  const { highlightedId, onSidebarKeyDown, onSidebarKeyUp, onContentKeyDown } = useSidebarKeyboardNav({
    itemIds: [...SECTION_IDS],
    activeId: active,
    onActivate: (id) => setActive(id),
    sidebarRef,
    contentRef,
  });

  const sidebarItems: SidebarItem[] = sections.map((s) => ({
    id: s.id,
    label: s.label,
    icon: s.icon,
    selected: highlightedId === s.id,
    onClick: () => setActive(s.id),
  }));

  return (
    <AppSplitView
      title={_("DevTools")}
      sidebarItems={sidebarItems}
      sidebarWidthClass="w-[176px]"
      sidebarId="devtools-sidebar"
      sidebarRef={sidebarRef}
      onSidebarKeyDown={onSidebarKeyDown}
      onSidebarKeyUp={onSidebarKeyUp}
      contentClassName="bg-ui-window"
      header={() => (
        <HeaderBar>
          <HeaderBar.Start>
            <HeaderHeading>{current?.label ?? ""}</HeaderHeading>
          </HeaderBar.Start>
          <HeaderBar.End>
            {/* The trace of the shell lives in its own app, out of the shell. */}
            <HeaderButton icon={ScrollTextIcon} label={_("Logs")} onClick={() => launchApp("logs")} />
          </HeaderBar.End>
        </HeaderBar>
      )}
    >
      {({ onContentScroll }) => (
        <div
          ref={contentRef}
          onKeyDown={onContentKeyDown}
          onScroll={onContentScroll}
          className="min-h-0 flex-1 overflow-auto p-4"
        >
          {active === "tools" && <AdvancedPane />}
          {active === "registry" && <StateSection />}
          {active === "performance" && (
            <div className="space-y-6">
              <PerformanceSection />
              <WindowsSection />
              <div>
                <HeaderHeading className="mb-2">{_("Apps")}</HeaderHeading>
                <AppsModule />
              </div>
            </div>
          )}
        </div>
      )}
    </AppSplitView>
  );
}
