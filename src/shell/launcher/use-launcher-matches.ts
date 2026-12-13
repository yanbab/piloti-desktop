/** What is looked up for the words typed: paths, programs, files, pages. */
import * as React from "react";
import { expandPath, looksLikePath } from "@/core/address/input";
import { pathSuggestions } from "@/core/address/path-suggestions";
import { addressSuggestions, readBrowserHistory } from "@/core/address/web-history";
import type { LauncherMatches } from "@/core/launcher/sections";
import { getEngine } from "@/core/ports/engine";
import { VFS_HOME } from "@/core/state/vfs-home";
import type { LauncherSourceId } from "@/core/system/launcher-sources";
import { listFsRecentEntries } from "@/platform/shared/fs-bridge";
import { usePiloti } from "@/platform/shared/piloti";
import { listPathPrograms, searchFiles } from "@/platform/shared/system-commands";
import { readBrowserBookmarks } from "@/shell/windows/browser-bookmarks";
import type { useOpenPath } from "@/ui/hooks/use-open-path";

export function useLauncherMatches({
  launcherOpen,
  query,
  searches,
  getOpenWithApps,
}: {
  launcherOpen: boolean;
  query: string;
  searches: (source: LauncherSourceId) => boolean;
  getOpenWithApps: ReturnType<typeof useOpenPath>["getOpenWithApps"];
}): LauncherMatches {
  const piloti = usePiloti();

  // A path typed (`/`, `~/Doc`): its folders, as in the Folders location field.
  const [folders, setFolders] = React.useState<LauncherMatches["folders"]>([]);
  React.useEffect(() => {
    if (!launcherOpen || !looksLikePath(query)) {
      setFolders([]);
      return;
    }
    let current = true;
    void pathSuggestions(query, piloti.vfs, VFS_HOME, 6).then((list) => current && setFolders(list));
    return () => {
      current = false;
    };
  }, [launcherOpen, piloti, query]);

  // A typed file path: the application that opens it.
  const [file, setFile] = React.useState<LauncherMatches["file"]>(null);
  React.useEffect(() => {
    const path = launcherOpen ? expandPath(query, VFS_HOME) : null;
    if (!path || path === "/") {
      setFile(null);
      return;
    }
    let current = true;
    void (async () => {
      const entry = await piloti.vfs.stat(path).catch(() => null);
      if (!current) return;
      if (entry?.kind !== "file") return setFile(null);
      const name = path.slice(path.lastIndexOf("/") + 1);
      const apps = await getOpenWithApps(name).catch(() => []);
      if (current) setFile({ path, appLabel: apps[0]?.label ?? "" });
    })();
    return () => {
      current = false;
    };
  }, [getOpenWithApps, launcherOpen, piloti, query]);

  // A typed command of `$PATH`: run it in a terminal (a real system only).
  const { systemServices } = getEngine().capabilities;
  const pathProgramsRef = React.useRef<Set<string> | null>(null);
  const [program, setProgram] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!launcherOpen) pathProgramsRef.current = null;
  }, [launcherOpen]);
  React.useEffect(() => {
    const command = query.trim();
    const name = command.split(/\s+/)[0] ?? "";
    if (!launcherOpen || !systemServices || !name || /[\\/~]/.test(name[0] ?? "")) {
      setProgram(null);
      return;
    }
    let current = true;
    void (async () => {
      pathProgramsRef.current ??= new Set(await listPathPrograms(piloti).catch(() => []));
      if (current) setProgram(pathProgramsRef.current.has(name) ? command : null);
    })();
    return () => {
      current = false;
    };
  }, [launcherOpen, piloti, query, systemServices]);

  // The files GTK apps and Piloti opened last.
  const [recentFiles, setRecentFiles] = React.useState<LauncherMatches["recentFiles"]>([]);
  React.useEffect(() => {
    if (!launcherOpen || !searches("recent-files")) return;
    let current = true;
    void listFsRecentEntries(piloti)
      .then((list) => current && setRecentFiles(list.slice(0, 60)))
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [launcherOpen, piloti, searches]);

  // Files of the home folder, by name or content, once typing pauses.
  const [files, setFiles] = React.useState<LauncherMatches["files"]>(null);
  React.useEffect(() => {
    const words = query.trim();
    if (!launcherOpen || !searches("files") || words.length < 2 || looksLikePath(words)) return;
    let current = true;
    const timer = setTimeout(() => {
      void searchFiles(piloti, VFS_HOME, words)
        .then((hits) => current && setFiles({ query, ...hits }))
        .catch(() => undefined);
    }, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [launcherOpen, piloti, query, searches]);

  // Pages from the browser's bookmarks and history.
  const pages = React.useMemo(
    () =>
      launcherOpen && query.trim() && !looksLikePath(query)
        ? addressSuggestions(query, readBrowserBookmarks(), readBrowserHistory(), Date.now(), 4)
        : [],
    [launcherOpen, query],
  );

  return React.useMemo(
    () => ({ folders, file, program, recentFiles, files, pages }),
    [folders, file, program, recentFiles, files, pages],
  );
}
