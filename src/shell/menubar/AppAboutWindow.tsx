import { AboutWindow } from "@/shell/windows/AboutWindow";
import { AppSquircleIcon } from "@/ui/components/elements/AppSymbol";
import { useApps } from "@/ui/context/DesktopStateContext";
import type { AppDefinition } from "@/core/data/catalog";
import { _ } from "@/core/util/i18n";
import { PILOTI_VERSION } from "@/core/util/version";

/** "About <App>" (Help ▸ About): one per app, moved by dragging it anywhere. */
export function AppAboutWindow({
  app,
  asked,
  index,
  onClose,
}: {
  app: AppDefinition;
  asked: number;
  index: number;
  onClose: () => void;
}) {
  const { getAppIconUrl } = useApps();
  return (
    <AboutWindow width={280} asked={asked} index={index} onClose={onClose} className="bg-ui-sidebar">
      <div data-window-drag-region="" className="flex flex-col items-center gap-1.5 px-5 pt-6 pb-5 text-center">
        <AppSquircleIcon
          iconName={app.iconName}
          iconUrl={getAppIconUrl(app.id) ?? app.iconUrl}
          squircle={false}
          className="mb-1 size-16"
          glyphClassName="size-9"
        />
        {/* font-bold maps to the UI's semibold weight: the title is heavier. */}
        <h2 className="text-ui-title font-extrabold text-ui-label">{_(app.name)}</h2>
        <p className="text-ui-body text-ui-label-secondary">{_(app.description)}</p>
        <span className="mt-1.5 rounded-full bg-black/6 px-2.5 py-0.5 text-ui-small font-medium tabular-nums text-ui-label-secondary dark:bg-white/10">
          {_("Version %s", PILOTI_VERSION)}
        </span>
      </div>
    </AboutWindow>
  );
}
