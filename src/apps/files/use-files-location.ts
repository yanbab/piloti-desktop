/** Where the window is: its folder, its selection, what it was opened on, remote logins and the address field. */
import * as React from "react";
import { startFolder } from "@/apps/files/start-folder";
import { currentNavEntry, canNavigate, navGo, navPush, startNavHistory } from "@/core/address/nav-history";
import { tildePath } from "@/core/address/input";
import { pathSuggestions } from "@/core/address/path-suggestions";
import { APPS_ROOT, parseAppsLocation } from "@/core/apps/app-link";
import { planTypedLocation, shownRemote } from "@/core/files/folder-location";
import type { GvfsCredentials } from "@/core/files/gvfs-locations";
import { normalizeVfsPath, WEB_VFS_HOME } from "@/core/files/vfs-paths";
import { parentPath } from "@/core/ports/vfs";
import { _ } from "@/core/util/i18n";
import { mountFsLocation } from "@/platform/shared/fs-bridge";
import type { Piloti } from "@/platform/shared/piloti";
import { useAddressField } from "@/ui/components/address-bar/use-address-field";
import type { FilesNotify } from "@/ui/components/files-host";

/** A remote location being mounted that asked for a login. */
export interface RemoteLogin {
  uri: string;
  name: string;
  fields: readonly ("user" | "domain" | "password")[];
  rejected?: boolean;
}

export function useFilesLocation(options: {
  initialPath?: string;
  piloti: Piloti;
  realFilesystem: boolean;
  notify: FilesNotify;
  openWebUrl: (url: string) => void;
  /** Text typed in the address field that names no place. */
  onFilter: (text: string) => void;
}) {
  const { initialPath, piloti, realFilesystem, notify, openWebUrl, onFilter } = options;
  const [currentPath, setCurrentPath] = React.useState<string>(() => startFolder(initialPath));
  const [selectedIds, setSelectedIds] = React.useState<string[]>([]);
  // The app an `apps://<id>` location asks to have selected, until it is listed.
  const [wantedApp, setWantedApp] = React.useState<string | null>(() => parseAppsLocation(initialPath)?.id ?? null);
  const [loginFor, setLoginFor] = React.useState<RemoteLogin | null>(null);
  // The address a mounted location was opened with, shown instead of its gvfs-fuse folder.
  const [remoteShown, setRemoteShown] = React.useState<{ uri: string; path: string } | null>(null);

  const go = React.useCallback((path: string, select: string[] = []) => {
    setCurrentPath(path);
    setSelectedIds(select);
  }, []);

  const mountLocation = React.useCallback(
    (uri: string, name: string, credentials?: GvfsCredentials) => {
      void mountFsLocation(piloti, uri, credentials).then((result) => {
        if (result.status === "auth") {
          setLoginFor({ uri, name, fields: result.fields, rejected: result.rejected });
          return;
        }
        setLoginFor(null);
        if (result.status === "mounted") {
          setRemoteShown({ uri, path: result.path });
          go(result.path);
        } else if (result.status === "listing") {
          // A server with shares and no folder: Folders lists them itself.
          setRemoteShown(null);
          go(uri);
        } else {
          notify({ appName: _("Folders"), summary: _("Could not open %s", name), body: result.message });
        }
      });
    },
    [piloti, notify, go],
  );

  const remoteAddress = shownRemote(remoteShown, currentPath);
  // A path (`~` for home) with its subfolders suggested as it is typed; Tab
  // completes. An address opens the browser; other text filters the folder.
  const field = useAddressField({
    value: remoteAddress ?? tildePath(currentPath, WEB_VFS_HOME),
    suggest: (draft, untouched) => (untouched ? [] : pathSuggestions(draft, piloti.vfs, WEB_VFS_HOME)),
    // Enter goes to what is typed (`/` stays `/`); Tab or Right completes.
    enterCompletes: false,
    onSubmit: ({ suggestion, text }) => {
      const plan = planTypedLocation(text, WEB_VFS_HOME, suggestion);
      switch (plan.kind) {
        case "go":
          return go(plan.path);
        case "go-if-folder":
          void piloti.vfs.stat(plan.path).catch(() => null).then((stat) => {
            if (stat?.kind === "directory") go(plan.path);
          });
          return;
        case "mount":
          return mountLocation(plan.uri, plan.uri);
        case "apps":
          setWantedApp(plan.id);
          return go(APPS_ROOT);
        case "browse":
          return openWebUrl(plan.url);
        case "filter":
          return onFilter(plan.text);
      }
    },
  });

  // Opened on a file: show its folder. The demo also falls back to home for a
  // path that isn't there.
  React.useEffect(() => {
    if (!initialPath) return;
    if (initialPath.startsWith("reveal:")) {
      const target = normalizeVfsPath(initialPath.slice("reveal:".length));
      go(parentPath(target), [target]);
      return;
    }
    const appsLocation = parseAppsLocation(initialPath);
    if (appsLocation) {
      setCurrentPath(APPS_ROOT);
      setWantedApp(appsLocation.id);
      return;
    }
    const normalized = normalizeVfsPath(initialPath);
    let current = true;
    setCurrentPath(normalized);
    void piloti.vfs
      .stat(normalized)
      .catch(() => null)
      .then((stat) => {
        if (!current) return;
        if (stat?.kind === "file") go(parentPath(normalized), [normalized]);
        else if (!stat && !realFilesystem) setCurrentPath(WEB_VFS_HOME);
      });
    return () => {
      current = false;
    };
  }, [initialPath, piloti, realFilesystem, go]);

  return {
    currentPath,
    go,
    selectedIds,
    setSelectedIds,
    wantedApp,
    setWantedApp,
    loginFor,
    cancelLogin: () => setLoginFor(null),
    mountLocation,
    remoteAddress,
    field,
  };
}

/** Back and Forward walk the folders visited in this window. */
export function useFolderHistory(currentPath: string, title: string, go: (path: string) => void) {
  const [nav, setNav] = React.useState(() => startNavHistory({ location: currentPath, title: "" }));
  React.useEffect(() => {
    setNav((h) => navPush(h, { location: currentPath, title }));
  }, [currentPath, title]);
  return {
    canGoBack: canNavigate(nav, -1),
    canGoForward: canNavigate(nav, 1),
    navigate: (delta: number) => {
      const next = navGo(nav, delta);
      if (next === nav) return;
      setNav(next);
      go(currentNavEntry(next).location);
    },
  };
}
