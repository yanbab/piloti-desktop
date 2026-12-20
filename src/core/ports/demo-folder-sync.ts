/**
 * The browser demo's link to a real folder on the computer (File System
 * Access API): the demo's files are mirrored there, so they can be explored in
 * the file manager and edited on both sides. Set by the demo
 * (`platform/web/folder-sync.ts`); without it, as on Linux, nothing is offered.
 */
import type { SyncReport } from "@/core/files/folder-sync";

export interface FolderSyncStatus {
  /** The browser can pick a folder (Chromium). */
  supported: boolean;
  state: "off" | "idle" | "syncing" | "needs-permission" | "error";
  folderName?: string;
  lastSyncMs?: number;
  report?: SyncReport;
  error?: string;
}

export interface DemoFolderSync {
  status(): FolderSyncStatus;
  subscribe(listener: () => void): () => void;
  /** Asks for a folder (needs a click), then syncs. */
  connect(): Promise<void>;
  /** After a reload the browser asks again for access (needs a click). */
  reconnect(): Promise<void>;
  syncNow(): Promise<void>;
  /** Stops syncing; the files on both sides stay. */
  disconnect(): Promise<void>;
}

const off: FolderSyncStatus = { supported: false, state: "off" };
const none: DemoFolderSync = {
  status: () => off,
  subscribe: () => () => undefined,
  connect: async () => undefined,
  reconnect: async () => undefined,
  syncNow: async () => undefined,
  disconnect: async () => undefined,
};

let current: DemoFolderSync = none;

export function setDemoFolderSync(next: DemoFolderSync): void {
  current = next;
}

export const demoFolderSync = (): DemoFolderSync => current;
