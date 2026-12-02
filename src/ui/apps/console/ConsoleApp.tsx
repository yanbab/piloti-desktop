import { useWindowTitle } from "@/ui/hooks/use-window-title";
import { AdvancedPane } from "@/ui/apps/console/AdvancedPane";
import { InspectorModule, type InspectorSectionId } from "@/ui/apps/console/InspectorModule";
import { HeaderBar } from "@/ui/components/elements/header-bar";
import { Button } from "@/ui/components/ui/button";
import { Segmented } from "@/ui/components/ui/segmented";
import * as React from "react";
import { useWindowManager } from "@/ui/context/DesktopStateContext";
import { _ } from "@/core/util/i18n";
import {
  parseVfsStateString,
  readVfsStateString,
  subscribeVfsPath,
  VFS_STATE_PATHS,
  writeVfsStateString,
} from "@/core/state/vfs-state";

export type ConsoleModuleId = "inspector" | "advanced";


/** Tab ids saved by older versions: Apps and Storage are now sections of Infos. */
function resolveLegacyModule(
  id: string | null | undefined,
): { module: ConsoleModuleId; section?: InspectorSectionId } | null {
  switch (id) {
    case "inspector":
    case "advanced":
      return { module: id };
    case "apps":
      return { module: "inspector", section: "performance" };
    case "storage":
      return { module: "inspector", section: "state" };
    default:
      return null;
  }
}

export function ConsoleApp({
  initialModule,
}: {
  initialModule?: string;
}) {
  const { launchApp } = useWindowManager();

  const DEVTOOLS_ACTIVE_MODULE_KEY = "piloti.devtools.activeModule.v1";
  const [initialSection, setInitialSection] = React.useState<InspectorSectionId | undefined>(
    () => resolveLegacyModule(initialModule)?.section,
  );

  const [activeModule, setActiveModule] = React.useState<ConsoleModuleId>(
    () => {
      const fromPayload = resolveLegacyModule(initialModule);
      if (fromPayload) return fromPayload.module;
      try {
        const saved = readVfsStateString(
          VFS_STATE_PATHS.devtoolsModule,
          DEVTOOLS_ACTIVE_MODULE_KEY
        )?.trim();
        const resolved = resolveLegacyModule(saved);
        if (resolved) return resolved.module;
      } catch {
        // ignore storage errors
      }
      return "inspector";
    }
  );

  React.useEffect(() => {
    const resolved = resolveLegacyModule(initialModule);
    if (resolved) {
      setActiveModule(resolved.module);
      setInitialSection(resolved.section);
    }
  }, [initialModule]);

  React.useEffect(() => {
    return subscribeVfsPath(VFS_STATE_PATHS.devtoolsModule, (raw) => {
      const resolved = resolveLegacyModule(parseVfsStateString(raw));
      if (resolved) {
        setActiveModule(resolved.module);
      }
    });
  }, []);

  React.useEffect(() => {
    try {
      writeVfsStateString(VFS_STATE_PATHS.devtoolsModule, activeModule);
    } catch {
      // ignore storage errors
    }
  }, [activeModule]);

  const modules: { id: ConsoleModuleId; label: string; badge?: number }[] = [
    { id: "inspector", label: _("Infos") },
    { id: "advanced", label: _("Advanced") },
  ];
  useWindowTitle(modules.find((m) => m.id === activeModule)?.label ?? null);

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-ui-window text-ui-label">
      {/* Header / Module Switcher */}
      <HeaderBar>
        <HeaderBar.Title interactive>
          <Segmented value={activeModule} onChange={setActiveModule} options={modules} />
        </HeaderBar.Title>
        <HeaderBar.End>
          {/* The trace of the shell lives in its own app, out of the shell. */}
          <Button variant="ghost" size="sm" onClick={() => launchApp("logs")}>
            {_("Logs")}
          </Button>
        </HeaderBar.End>
      </HeaderBar>

      {/* Active module */}
      {activeModule === "inspector" && (
        <InspectorModule key={initialSection ?? "default"} initialSection={initialSection} />
      )}
      {activeModule === "advanced" && (
        <div className="min-h-0 flex-1 overflow-auto p-4">
          <AdvancedPane />
        </div>
      )}
    </div>
  );
}


