/** The applications a user hid from the Applications location, and hiding or showing one. */
import * as React from "react";
import { inHome } from "@/core/apps/apps-listing";
import { isUtilityEntry, overrideDesktopText } from "@/core/apps/apps-visibility";
import { createInstalledApps } from "@/core/apps/installed-apps";
import { _ } from "@/core/util/i18n";
import type { XdgDesktopEntry } from "@/core/xdg/xdg-desktop-entry";
import { WEB_APPS_XDG_DIR } from "@/core/xdg/xdg-web-apps";
import { readFsTextFile, writeFsTextFile } from "@/platform/shared/fs-bridge";
import type { Piloti } from "@/platform/shared/piloti";
import { ensureXdgApplicationsDir } from "@/platform/shared/web-apps-store";
import type { FilesNotify } from "@/ui/components/files-host";

/** `listed`: the Applications are on screen with hidden items. */
export function useHiddenApps(piloti: Piloti, realFilesystem: boolean, listed: boolean, notify: FilesNotify) {
  // Entries with `NoDisplay=true`, and the changes made here (desktop id →
  // hidden) until the shell lists the apps again.
  const [hidden, setHidden] = React.useState<XdgDesktopEntry[]>([]);
  const [hiddenOverrides, setHiddenOverrides] = React.useState<Record<string, boolean>>({});

  React.useEffect(() => {
    if (!listed) return;
    let cancelled = false;
    void createInstalledApps(piloti, { session: realFilesystem })
      .list({ noDisplay: "only" })
      .then((entries) => {
        if (!cancelled) setHidden(entries);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [listed, piloti, realFilesystem]);

  /** Hides or shows an app with a copy in `~/.local/share/applications`; system files stay as they are. */
  const setAppHidden = React.useCallback(
    async (entry: XdgDesktopEntry, hide: boolean) => {
      try {
        const source = await readFsTextFile(piloti, inHome(entry.filePath) ?? entry.filePath);
        await ensureXdgApplicationsDir(piloti);
        await writeFsTextFile(
          piloti,
          `${WEB_APPS_XDG_DIR}/${entry.desktopId}`,
          overrideDesktopText(source, hide, isUtilityEntry(entry)),
        );
        setHiddenOverrides((prev) => ({ ...prev, [entry.desktopId]: hide }));
      } catch (error) {
        notify({
          appName: _("Folders"),
          summary: hide ? _("Could not hide %s", entry.name) : _("Could not show %s", entry.name),
          body: error instanceof Error ? error.message : String(error),
        });
      }
    },
    [notify, piloti],
  );

  return { hidden, hiddenOverrides, setAppHidden };
}
