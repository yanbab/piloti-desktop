/** What Monitor needs from whoever runs it: the shell, or its own process. */
import type { ShellHost } from "@/core/ports/shell-host";
import type { SystemSample } from "@/core/system/system-stats";
import type { StorageUsage } from "@/core/system/storage-usage";
import { defineSettings } from "@/core/state/settings";

export interface MonitorAppInfo {
  name?: string;
  iconUrl?: string;
}

export interface MonitorHost {
  shell: ShellHost;
  /** CPU, memory and processes from `/proc`; `null` if it could not be read. */
  readSample(options?: { pss?: boolean }): Promise<SystemSample | null>;
  /** What fills the main disk: `onUsage` is called as the figures come. */
  readStorage(onUsage: (usage: StorageUsage) => void): Promise<void>;
  /** Names and icons of these apps, as far as known. */
  describeApps(appIds: readonly string[]): Promise<Record<string, MonitorAppInfo>>;
  /** For a host that learns names and icons as it goes: ask again then. */
  onAppsChanged?(listener: () => void): () => void;
  /** Replaces the Dock icon with this SVG document while Monitor runs; `null` restores it. */
  setDockIcon(svg: string | null): void;
  /** The demo has no processes: its apps are given made-up ones. */
  simulatedProcesses: boolean;
}

/** Widget places and the apps list sort (`~/.config/piloti/apps/monitor.ini`). */
export const monitorSettings = defineSettings("org.piloti.monitor", {
  "widget-cells": "",
  sort: "",
});
