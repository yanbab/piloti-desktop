import * as React from "react";
import { SHELL_STATE_KEYS, type PluginsRuntime, type ShellStateMap } from "@/core/ports/shell-state";
import { moduleIds, moduleState, onModuleState, sendToModule } from "@/platform/shared/module-ipc";
import { usePiloti } from "@/platform/shared/piloti";
import { useSystemBackends } from "@/ui/context/DesktopStateContext";
import { useOptionalPlugins } from "@/ui/context/PluginsContext";

const NO_PLUGINS: PluginsRuntime = { wallpapers: [], safeMode: false, loading: false, ready: true };

/** The state the shell can give to apps that watch it (`ShellStateHost`). */
export function useShellStateValues(): ShellStateMap {
  const { notifications } = useSystemBackends();
  const plugins = useOptionalPlugins();
  const runtime = React.useMemo<PluginsRuntime>(
    () =>
      plugins
        ? { wallpapers: plugins.pluginWallpapers, safeMode: plugins.safeMode, loading: plugins.loading, ready: plugins.ready }
        : NO_PLUGINS,
    [plugins],
  );
  return React.useMemo(() => ({ notifications, plugins: runtime }), [notifications, runtime]);
}

/**
 * Modules that watch a piece of the shell's state (`ShellStateHost`) are sent
 * it when they start watching and each time it changes.
 */
export function useModuleShellState(): void {
  const piloti = usePiloti();
  const state = useShellStateValues();
  const values = React.useRef(state);
  values.current = state;
  /** What each module was last sent, by `<module> <key>`. */
  const told = React.useRef(new Map<string, string>());

  const tell = React.useCallback(() => {
    const watching = new Set<string>();
    for (const id of moduleIds()) {
      for (const key of SHELL_STATE_KEYS) {
        if (!moduleState(id)?.watch?.includes(key)) continue;
        const name = `${id} ${key}`;
        watching.add(name);
        const value = values.current[key];
        const json = JSON.stringify(value);
        if (told.current.get(name) === json) continue;
        told.current.set(name, json);
        sendToModule(piloti, { to: id, type: "state", key, value } as never);
      }
    }
    // A module that stopped watching is told again when it restarts.
    for (const name of [...told.current.keys()]) if (!watching.has(name)) told.current.delete(name);
  }, [piloti]);

  React.useEffect(() => onModuleState(tell), [tell]);
  React.useEffect(tell, [tell, state]);
}
