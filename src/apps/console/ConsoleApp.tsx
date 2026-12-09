import * as React from "react";
import { ScrollTextIcon } from "lucide-react";
import { useWindowTitle } from "@/ui/hooks/use-window-title";
import { AdvancedPane } from "@/apps/console/AdvancedPane";
import { PerformanceSection } from "@/apps/console/PerformanceSection";
import { StateSection } from "@/apps/console/StateSection";
import { AppContent, AppWindow } from "@/ui/components/elements/app-window";
import { HeaderBar, HeaderButton } from "@/ui/components/elements/header-bar";
import { GroupedForm } from "@/ui/components/ui/grouped-form";
import { Segmented } from "@/ui/components/ui/segmented";
import { useWindowManager } from "@/ui/context/DesktopStateContext";
import { resolveConsoleSection, type ConsoleSectionId } from "@/apps/console/sections";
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
      return resolveConsoleSection(readVfsStateString(VFS_STATE_PATHS.devtoolsModule)?.trim()) ?? "tests";
    } catch {
      return "tests";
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

  const sections: { id: ConsoleSectionId; label: string }[] = [
    { id: "tests", label: _("Tests") },
    { id: "data", label: _("Data") },
    { id: "rendering", label: _("Rendering") },
  ];
  useWindowTitle(sections.find((s) => s.id === active)?.label ?? null);

  return (
    <AppWindow>
      <HeaderBar>
        <HeaderBar.Title interactive>
          <Segmented value={active} options={sections} onChange={setActive} />
        </HeaderBar.Title>
        <HeaderBar.End>
          {/* The trace of the shell lives in its own app, out of the shell. */}
          <HeaderButton icon={ScrollTextIcon} label={_("Logs")} onClick={() => launchApp("logs")} />
        </HeaderBar.End>
      </HeaderBar>
      <AppContent key={active}>
        <GroupedForm>
          {active === "tests" && <AdvancedPane />}
          {active === "data" && <StateSection />}
          {active === "rendering" && <PerformanceSection />}
        </GroupedForm>
      </AppContent>
    </AppWindow>
  );
}
