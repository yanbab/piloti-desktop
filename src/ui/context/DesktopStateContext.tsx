import * as React from "react";
import { AppIconProvider } from "@/ui/components/app-icons";
import { ShellFilesHost } from "@/ui/context/ShellFilesHost";
import { usePiloti } from "@/platform/shared/piloti";
import { PluginsProvider } from "@/ui/context/PluginsContext";
import { AppsContext, useApps, useAppsValue } from "./AppsContext";
import {
  type DesktopSettings,
  type InstalledWebApp,
  type SavedWindowBounds,
  SettingsContext,
  type WindowDecorationMode,
  useSettings,
  useSettingsValue,
} from "./SettingsContext";
import {
  type PowerAction,
  type ShellNotification,
  SystemActionsContext,
  type SystemActionsValue,
  SystemBackendsContext,
  type SystemBackendsContextValue,
  SystemBackendsStoreContext,
  useSystemActions,
  useSystemBackends,
  useSystemBackendsSelector,
  useSystemBackendsValue,
} from "./SystemBackendsContext";
import {
  type DesktopWindowInstance,
  normalizeWebUrl,
  type ResolvedPopupWindow,
  useWindowActions,
  useWindowManager,
  useWindowsValue,
  WindowActionsContext,
  type WindowActionsValue,
  WindowsContext,
} from "./WindowsContext";
import {
  createSelectorStore,
  createWindowManagerStore,
  type SelectorStore,
  useStoreSelector,
  useWindowManagerSelector,
  WindowManagerStoreContext,
} from "./windows/window-manager-store";
import type { SettingsContextValue } from "./SettingsContext";

const SettingsStoreContext = React.createContext<SelectorStore<SettingsContextValue> | null>(
  null,
);

function useSettingsStore(hook: string): SelectorStore<SettingsContextValue> {
  const store = React.useContext(SettingsStoreContext);
  if (!store) throw new Error(`${hook} must be used within DesktopStateProvider`);
  return store;
}

const sameFields = <T extends object>(a: T, b: T) =>
  (Object.keys(a) as (keyof T)[]).every((k) => Object.is(a[k], b[k]));

/**
 * Desktop settings by field, re-rendering only when one of `keys` changes:
 * `const settings = useDesktopSettings(["dockSize", "accentColor"])`. The same
 * values as the `org.piloti.desktop.*` schemas in settings.ini (see
 * `docs/API.md`); shell code names them by field to keep their types.
 */
export function useDesktopSettings<K extends keyof DesktopSettings>(
  keys: readonly K[],
): Pick<DesktopSettings, K> {
  const store = useSettingsStore("useDesktopSettings");
  return useStoreSelector(
    store,
    (v) => {
      const out = {} as Pick<DesktopSettings, K>;
      for (const key of keys) out[key] = v.settings[key];
      return out;
    },
    sameFields,
  );
}

/** One desktop setting; re-renders only when it changes. */
export function useDesktopSetting<K extends keyof DesktopSettings>(key: K): DesktopSettings[K] {
  const store = useSettingsStore("useDesktopSetting");
  return useStoreSelector(store, (v) => v.settings[key], Object.is);
}

/** A slice of the settings context (derived values such as `resolvedTheme`). */
export function useSettingsSelector<T>(selector: (v: SettingsContextValue) => T): T {
  return useStoreSelector(useSettingsStore("useSettingsSelector"), selector, Object.is);
}

/** `updateSettings(patch)`, without subscribing to any setting. */
export function useUpdateSettings(): SettingsContextValue["updateSettings"] {
  const store = useSettingsStore("useUpdateSettings");
  return useStoreSelector(store, (v) => v.updateSettings, Object.is);
}

export type {
  DesktopSettings,
  DesktopWindowInstance,
  InstalledWebApp,
  PowerAction,
  ResolvedPopupWindow,
  SavedWindowBounds,
  ShellNotification,
  SystemActionsValue,
  WindowActionsValue,
  WindowDecorationMode,
};

export {
  normalizeWebUrl,
  useApps,
  useSettings,
  useSystemActions,
  useSystemBackends,
  useSystemBackendsSelector,
  useWindowActions,
  useWindowManager,
  useWindowManagerSelector,
};

function WindowsLayer({ children }: { children: React.ReactNode }) {
  const settingsValue = useSettings();
  const systemBackendsValue = useSystemBackends();
  const appsValue = useApps();
  const windowsValue = useWindowsValue(
    settingsValue,
    systemBackendsValue,
    appsValue
  );
  // Latest value for the external store + stable action wrappers.
  const latestRef = React.useRef(windowsValue);
  latestRef.current = windowsValue;
  const storeRef = React.useRef<ReturnType<typeof createWindowManagerStore> | null>(null);
  if (!storeRef.current) {
    storeRef.current = createWindowManagerStore(() => latestRef.current);
  }
  const store = storeRef.current;
  React.useLayoutEffect(() => {
    store.notify();
  }, [store, windowsValue]);

  // Actions never change identity: each wrapper calls the latest implementation,
  // so `useWindowActions()` consumers don't re-render on window changes.
  const actionsValue = React.useMemo<WindowActionsValue>(() => {
    const call =
      <K extends keyof WindowActionsValue>(key: K) =>
      ((...args: unknown[]) =>
        (latestRef.current[key] as (...a: unknown[]) => unknown)(...args)) as WindowActionsValue[K];
    return {
      launchApp: call("launchApp"),
      launchXdgApp: call("launchXdgApp"),
      openFileWithXdgApp: call("openFileWithXdgApp"),
      markWindowReady: call("markWindowReady"),
      openWebUrl: call("openWebUrl"),
      focusWindow: call("focusWindow"),
      closeWindow: call("closeWindow"),
      forceQuitApp: call("forceQuitApp"),
      toggleMinimizeWindow: call("toggleMinimizeWindow"),
      minimizeWindow: call("minimizeWindow"),
      toggleMaximizeWindow: call("toggleMaximizeWindow"),
      toggleFullscreenWindow: call("toggleFullscreenWindow"),
      togglePinWindow: call("togglePinWindow"),
      toggleAlwaysOnTopWindow: call("toggleAlwaysOnTopWindow"),
      tileWindow: call("tileWindow"),
      updateWindowGeometry: call("updateWindowGeometry"),
      handleMenuAction: call("handleMenuAction"),
      setLauncherOpen: call("setLauncherOpen"),
      setControlPanelOpen: call("setControlPanelOpen"),
      setAboutOpen: call("setAboutOpen"),
      setOverviewOpen: call("setOverviewOpen"),
      toggleOverview: call("toggleOverview"),
      moveWindowToWorkspace: call("moveWindowToWorkspace"),
      removeWorkspace: call("removeWorkspace"),
      openAltTab: call("openAltTab"),
    };
  }, []);
  return (
    <WindowManagerStoreContext.Provider value={store}>
      <WindowActionsContext.Provider value={actionsValue}>
        <WindowsContext.Provider value={windowsValue}>
          <PluginsProvider>
            <ShellFilesHost>{children}</ShellFilesHost>
          </PluginsProvider>
        </WindowsContext.Provider>
      </WindowActionsContext.Provider>
    </WindowManagerStoreContext.Provider>
  );
}

function AppsLayer({
  onEssentialIconsReady,
  children,
}: {
  onEssentialIconsReady: () => void;
  children: React.ReactNode;
}) {
  const settingsValue = useSettings();
  const systemBackendsValue = useSystemBackends();
  const appsValue = useAppsValue(
    settingsValue,
    systemBackendsValue,
    onEssentialIconsReady
  );
  return (
    <AppsContext.Provider value={appsValue}>
      <AppIconProvider value={appsValue}>
        <WindowsLayer>{children}</WindowsLayer>
      </AppIconProvider>
    </AppsContext.Provider>
  );
}

function SystemBackendsLayer({
  onEssentialIconsReady,
  greeterMode,
  children,
}: {
  onEssentialIconsReady: () => void;
  greeterMode?: boolean;
  children: React.ReactNode;
}) {
  const settingsValue = useSettings();
  const systemBackendsValue = useSystemBackendsValue(settingsValue, {
    greeterMode,
  });
  const latestRef = React.useRef(systemBackendsValue);
  latestRef.current = systemBackendsValue;
  const storeRef = React.useRef<ReturnType<
    typeof createSelectorStore<SystemBackendsContextValue>
  > | null>(null);
  if (!storeRef.current) {
    storeRef.current = createSelectorStore(() => latestRef.current);
  }
  const store = storeRef.current;
  React.useLayoutEffect(() => {
    store.notify();
  }, [store, systemBackendsValue]);

  const actionsValue = React.useMemo<SystemActionsValue>(() => {
    const call =
      <K extends keyof SystemActionsValue>(key: K) =>
      ((...args: unknown[]) =>
        (latestRef.current[key] as (...a: unknown[]) => unknown)(...args)) as SystemActionsValue[K];
    return {
      toggleBluetoothDevice: call("toggleBluetoothDevice"),
      controlMpris: call("controlMpris"),
      refreshSystemBackends: call("refreshSystemBackends"),
      connectWifiNetwork: call("connectWifiNetwork"),
      selectAudioSink: call("selectAudioSink"),
      pushNotification: call("pushNotification"),
      dismissNotification: call("dismissNotification"),
      clearAllNotifications: call("clearAllNotifications"),
      markNotificationRead: call("markNotificationRead"),
      markAllNotificationsRead: call("markAllNotificationsRead"),
      invokeNotificationAction: call("invokeNotificationAction"),
      replyToNotification: call("replyToNotification"),
      lockSession: call("lockSession"),
      unlockSession: call("unlockSession"),
      powerOnSimulatedMachine: call("powerOnSimulatedMachine"),
      requestPowerAction: call("requestPowerAction"),
      cancelPowerAction: call("cancelPowerAction"),
      confirmPowerAction: call("confirmPowerAction"),
      executePowerAction: call("executePowerAction"),
      takeScreenshot: call("takeScreenshot"),
      startScreenRecording: call("startScreenRecording"),
      stopCapturing: call("stopCapturing"),
      pauseRecording: call("pauseRecording"),
      resumeRecording: call("resumeRecording"),
      discardRecording: call("discardRecording"),
    };
  }, []);

  return (
    <SystemBackendsStoreContext.Provider value={store}>
      <SystemActionsContext.Provider value={actionsValue}>
        <SystemBackendsContext.Provider value={systemBackendsValue}>
          <AppsLayer onEssentialIconsReady={onEssentialIconsReady}>
            {children}
          </AppsLayer>
        </SystemBackendsContext.Provider>
      </SystemActionsContext.Provider>
    </SystemBackendsStoreContext.Provider>
  );
}

export function DesktopStateProvider({
  greeterMode = false,
  children,
}: {
  greeterMode?: boolean;
  children: React.ReactNode;
}) {
  const piloti = usePiloti();
  const [essentialIconsReady, setEssentialIconsReady] = React.useState(false);
  const handleEssentialIconsReady = React.useCallback(() => {
    setEssentialIconsReady(true);
  }, []);

  const settingsValue = useSettingsValue({
    deferLocalWallpaper: !essentialIconsReady,
  });

  const latestSettingsRef = React.useRef(settingsValue);
  latestSettingsRef.current = settingsValue;
  const settingsStoreRef = React.useRef<ReturnType<
    typeof createSelectorStore<SettingsContextValue>
  > | null>(null);
  if (!settingsStoreRef.current) {
    settingsStoreRef.current = createSelectorStore(() => latestSettingsRef.current);
  }
  const settingsStore = settingsStoreRef.current;
  React.useLayoutEffect(() => {
    settingsStore.notify();
  }, [settingsStore, settingsValue]);

  return (
    <SettingsStoreContext.Provider value={settingsStore}>
    <SettingsContext.Provider value={settingsValue}>
      <SystemBackendsLayer
        onEssentialIconsReady={handleEssentialIconsReady}
        greeterMode={greeterMode}
      >
        {children}
      </SystemBackendsLayer>
    </SettingsContext.Provider>
    </SettingsStoreContext.Provider>
  );
}
