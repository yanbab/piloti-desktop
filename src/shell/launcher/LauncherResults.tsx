/** The Launcher's results, in their sections. */
import * as React from "react";
import { ClipboardListIcon, FileIcon, LayersIcon, LayoutTemplateIcon, TerminalIcon } from "lucide-react";
import { BellRingIcon, CalculatorIcon, CameraIcon, Columns2Icon, FolderIcon, GlobeIcon, LockIcon, Maximize2Icon, MoonIcon, PaletteIcon, SettingsIcon, PuzzleIcon, SunIcon, VideoIcon, Volume2Icon, VolumeXIcon } from "@/ui/components/ui/symbols";
import { AppSquircleIcon } from "@/ui/components/elements/AppSymbol";
import { CommandGroup, CommandItem, CommandSeparator } from "@/ui/components/ui/command";
import type { LauncherIcon, LauncherItem, LauncherSection, LauncherSymbol } from "@/core/launcher/items";
import { _ } from "@/core/util/i18n";
import { cn } from "@/core/util/utils";
import { captureLaunchOriginFromElement } from "@/core/windows/launch-origin";

const SYMBOLS: Record<LauncherSymbol, React.ComponentType<{ className?: string }>> = {
  "appearance-dark": MoonIcon,
  "appearance-light": SunIcon,
  bell: BellRingIcon,
  calculator: CalculatorIcon,
  camera: CameraIcon,
  clipboard: ClipboardListIcon,
  columns: Columns2Icon,
  file: FileIcon,
  folder: FolderIcon,
  globe: GlobeIcon,
  layers: LayersIcon,
  layout: LayoutTemplateIcon,
  lock: LockIcon,
  maximize: Maximize2Icon,
  palette: PaletteIcon,
  puzzle: PuzzleIcon,
  result: CalculatorIcon,
  settings: SettingsIcon,
  terminal: TerminalIcon,
  video: VideoIcon,
  volume: Volume2Icon,
  "volume-off": VolumeXIcon,
};

const SHAPES = {
  app: "size-5 shrink-0 rounded-[5px]",
  window: "size-5",
  "web-app": "size-5 shrink-0",
  "web-window": "size-5",
};

function ResultIcon({ icon }: { icon: LauncherIcon }) {
  if ("symbol" in icon) {
    const Symbol = SYMBOLS[icon.symbol];
    return <Symbol className={cn("size-4", icon.symbol === "result" && "text-ui-accent")} />;
  }
  return (
    <AppSquircleIcon
      iconUrl={icon.url}
      fallbackIconUrl={icon.fallbackUrl}
      squircle={icon.shape === "web-app" || icon.shape === "web-window"}
      className={SHAPES[icon.shape]}
    />
  );
}

/** Memoised: moving the selection redraws the rows it concerns, not the list. */
export const LauncherResults = React.memo(function LauncherResults({
  sections,
  onOpen,
}: {
  sections: readonly LauncherSection[];
  onOpen: (item: LauncherItem) => void;
}) {
  if (sections.length === 0) {
    return (
      <div className="py-6 text-center text-ui-body text-ui-label-secondary">
        {_("No matching apps, folders, settings, or commands.")}
      </div>
    );
  }
  return sections.map((section, idx) => (
    <React.Fragment key={section.heading}>
      {idx > 0 && <CommandSeparator />}
      <CommandGroup heading={_(section.heading)}>
        {section.items.map((item) => (
          <CommandItem
            key={item.value}
            value={item.value}
            data-launcher-item={item.value}
            onSelect={() => {
              // The window opens from this row.
              captureLaunchOriginFromElement(
                document.querySelector<HTMLElement>(`[data-launcher-item="${CSS.escape(item.value)}"]`),
              );
              onOpen(item);
            }}
          >
            <ResultIcon icon={item.icon} />
            <span className="min-w-0 flex-1 truncate font-medium">{item.label}</span>
            {item.hint && <span className="shrink-0 text-ui-small text-ui-label-tertiary">{item.hint}</span>}
          </CommandItem>
        ))}
      </CommandGroup>
    </React.Fragment>
  ));
});
