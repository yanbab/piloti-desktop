import * as React from "react";
import { GaugeIcon, DatabaseIcon } from "lucide-react";
import { AppWindowIcon, MonitorIcon } from "@/ui/components/ui/symbols";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/ui/components/ui/tooltip";
import { useSidebarKeyboardNav } from "@/ui/hooks/use-sidebar-keyboard-nav";
import { _ } from "@/core/util/i18n";
import { cn } from "@/core/util/utils";

import { AppsModule } from "@/ui/apps/console/AppsModule";
import { DisplaysSection } from "@/ui/apps/console/DisplaysSection";
import { PerformanceSection } from "@/ui/apps/console/PerformanceSection";
import { StateSection } from "@/ui/apps/console/StateSection";
import { WindowsSection } from "@/ui/apps/console/WindowsSection";

export type InspectorSectionId = "windows" | "displays" | "state" | "performance";

export function InspectorModule({ initialSection }: { initialSection?: InspectorSectionId }) {
  const [activeSection, setActiveSection] =
    React.useState<InspectorSectionId>(initialSection ?? "windows");
  const inspectorSidebarRef = React.useRef<HTMLElement | null>(null);
  const inspectorContentRef = React.useRef<HTMLDivElement | null>(null);

  const sections: { id: InspectorSectionId; label: string; icon: React.ReactNode }[] = [
    { id: "windows", label: "Windows", icon: <AppWindowIcon className="size-4 shrink-0" /> },
    { id: "displays", label: "Displays", icon: <MonitorIcon className="size-4 shrink-0" /> },
    { id: "state", label: _("State"), icon: <DatabaseIcon className="size-4 shrink-0" /> },
    { id: "performance", label: _("Performance"), icon: <GaugeIcon className="size-4 shrink-0" /> },
  ];
  const {
    highlightedId: highlightedSection,
    onSidebarKeyDown: onInspectorSidebarKeyDown,
    onSidebarKeyUp: onInspectorSidebarKeyUp,
    onContentKeyDown: onInspectorContentKeyDown,
  } = useSidebarKeyboardNav({
    itemIds: sections.map((s) => s.id),
    activeId: activeSection,
    onActivate: (id) => setActiveSection(id),
    sidebarRef: inspectorSidebarRef,
    contentRef: inspectorContentRef,
  });

  return (
    <div className="flex min-h-0 flex-1">
      {/* Settings-style Left Sidebar (collapses to VS Code-style icon bar when narrow) */}
      <TooltipProvider delay={450}>
        <aside
          ref={inspectorSidebarRef}
          onKeyDown={onInspectorSidebarKeyDown}
          onKeyUp={onInspectorSidebarKeyUp}
          className="flex min-h-0 w-[52px] shrink-0 flex-col space-y-1 overflow-x-hidden overflow-y-auto border-r border-ui-separator bg-ui-sidebar p-1.5 transition-[width] duration-150 sm:w-44 sm:p-2"
        >
          {sections.map((section) => {
            const active = highlightedSection === section.id;
            const btn = (
              <button
                key={section.id}
                type="button"
                aria-label={section.label}
                data-sidebar-item={section.id}
                onClick={() => setActiveSection(section.id)}
                className={cn(
                  "flex w-full shrink-0 items-center gap-2.5 rounded-ui-control px-2.5 py-2 text-left text-ui-body transition-colors",
                  active
                    ? "bg-ui-accent font-medium text-white shadow-xs"
                    : "font-normal text-ui-label/85 hover-fill:bg-black/5 dark:hover-fill:bg-white/6"
                )}
              >
                <span className="shrink-0 opacity-85">{section.icon}</span>
                <span className="truncate opacity-0 transition-opacity duration-150 sm:opacity-100">
                  {section.label}
                </span>
              </button>
            );
            return (
              <Tooltip key={section.id}>
                <TooltipTrigger render={btn} />
                <TooltipContent
                  side="right"
                  sideOffset={-36}
                  className={cn(
                    "pointer-events-none h-[34px] gap-2.5 rounded-ui-control border border-ui-separator px-2.5 py-2 text-ui-body shadow-md sm:hidden",
                    active
                      ? "bg-ui-accent font-medium text-white shadow-xs"
                      : "bg-ui-sidebar font-normal text-ui-label"
                  )}
                >
                  <span className="shrink-0 opacity-85">{section.icon}</span>
                  <span className="whitespace-nowrap">{section.label}</span>
                </TooltipContent>
              </Tooltip>
            );
          })}
        </aside>
      </TooltipProvider>

      {/* Right Content: Structured Tables */}
      <div
        ref={inspectorContentRef}
        onKeyDown={onInspectorContentKeyDown}
        className="flex min-w-0 flex-1 flex-col overflow-hidden bg-black/2 dark:bg-white/2"
      >
        <div className="min-h-0 flex-1 overflow-auto p-4">
          {activeSection === "windows" && <WindowsSection />}
          {activeSection === "displays" && <DisplaysSection />}
          {activeSection === "state" && <StateSection />}
          {activeSection === "performance" && (
            <div className="space-y-6">
              <PerformanceSection />
              <div>
                <div className="mb-2 text-ui-body font-semibold text-ui-label">{_("Apps")}</div>
                <AppsModule />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
