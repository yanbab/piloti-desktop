/** The shell's end of `core/apps/module-channel.ts`. */
import {
  type ModuleRequest,
  type ModuleWindowState,
  parseRequestWords,
  parseStateWords,
  type ShellMessage,
} from "@/core/apps/module-channel";
import { devlog } from "@/core/devlog/devlog";
import type { Piloti } from "@/platform/shared/piloti";
import {
  emitShellSignal,
  type ModuleIpcBridge,
  startModuleIpcBridge,
} from "@/platform/shared/system-commands";

let activeBridge: ModuleIpcBridge | null = null;

/** Starts the persistent D-Bus bridge for module IPC and returns a cleanup handle. */
export function connectModuleIpc(piloti: Pick<Piloti, "processes">): () => void {
  activeBridge?.stop();
  const bridge = startModuleIpcBridge(piloti, (words) => {
    void receiveModuleCommand(words);
  });
  activeBridge = bridge;
  return () => {
    if (activeBridge === bridge) activeBridge = null;
    bridge.stop();
  };
}

const states = new Map<string, ModuleWindowState>();
const lastStates = new Map<string, string>();
const listeners = new Set<() => void>();
const requestListeners = new Set<(id: string, request: ModuleRequest) => void>();

/** Takes a module's message from the shell commands; false if it is not one. */
export function receiveModuleCommand(words: readonly string[]): boolean {
  const request = parseRequestWords(words);
  if (request) {
    // Calls are traced with their result (category api).
    if (request.request.do !== "call") devlog("ipc", "info", () => `${request.id} → shell: ${request.request.do}`);
    requestListeners.forEach((l) => l(request.id, request.request));
    return true;
  }
  const message = parseStateWords(words);
  if (!message) return false;
  // A module repeats its state often: only a change is a line.
  const summary = JSON.stringify(message.state);
  if (lastStates.get(message.id) !== summary) {
    lastStates.set(message.id, summary);
    devlog("ipc", "info", () => `${message.id} → shell: state ${summary}`);
  }
  if (message.state.ready && !states.get(message.id)?.ready) devlog("module", "info", `${message.id} is ready`);
  // Kept even before the module's window is listed.
  states.set(message.id, message.state);
  listeners.forEach((l) => l());
  return true;
}

export const moduleState = (id: string) => states.get(id);

export const forgetModule = (id: string) => {
  states.delete(id);
  lastStates.delete(id);
};

export function onModuleState(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Requests from modules (close or focus a window), with the module's name. */
export function onModuleRequest(listener: (id: string, request: ModuleRequest) => void): () => void {
  requestListeners.add(listener);
  return () => void requestListeners.delete(listener);
}

export function sendToModule(piloti: Pick<Piloti, "processes">, message: ShellMessage): void {
  if (message.type !== "reply") devlog("ipc", "info", () => `shell → ${message.to}: ${message.type}`);
  const payload = JSON.stringify(message);
  if (activeBridge?.send(payload)) return;
  emitShellSignal(piloti, payload);
}
