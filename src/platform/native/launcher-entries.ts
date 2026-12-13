import { Bus, type DbusMatch, type DbusSignal } from "@domicile-desktop/sdk/system";
import {
  applyLauncherEntryUpdate,
  dropLauncherEntries,
  LAUNCHER_ENTRY_INTERFACE,
  parseLauncherEntryUpdate,
} from "@/core/xdg/launcher-entry";
import { beginStartupNotification } from "@/core/apps/startup-notification";
import { GIO_LAUNCHED, launchedAppId } from "@/core/xdg/gio-launch";
import { signalOf } from "@/platform/native/signal";
import type { Piloti } from "@/platform/shared/piloti";

/** Hears apps' Dock updates (Unity `LauncherEntry`) and GIO launches until the returned stop. */
export function watchLauncherEntries(piloti: Piloti): () => void {
  let stopped = false;
  const stops: Array<() => void> = [];
  const listen = (match: DbusMatch, on: (signal: DbusSignal) => void) => {
    void piloti.dbus
      .match(match)
      .then((result) =>
        result.match({
          Err: async (error) => console.warn("[piloti] Dock updates of apps are not listened to", error),
          Ok: async ({ items, stop }) => {
            if (stopped) return stop();
            stops.push(stop);
            const reader = items.getReader();
            for (;;) {
              const next = await reader.read();
              if (next.done || stopped) return;
              const signal = signalOf(next.value);
              if (signal) on(signal);
            }
          },
        }),
      )
      .catch(() => undefined);
  };

  listen({ bus: Bus.Session, interface: LAUNCHER_ENTRY_INTERFACE, member: "Update" }, (signal) => {
    const update = parseLauncherEntryUpdate(signal.body);
    if (update) applyLauncherEntryUpdate(signal.sender, update);
  });
  // An app that quits says nothing more: its connection closing does.
  listen(
    { bus: Bus.Session, sender: "org.freedesktop.DBus", interface: "org.freedesktop.DBus", member: "NameOwnerChanged" },
    (signal) => {
      const [name, , owner] = signal.body;
      if (typeof name === "string" && owner === "") dropLauncherEntries(name);
    },
  );

  // Launches the shell did not make: the same feedback as its own.
  listen({ bus: Bus.Session, ...GIO_LAUNCHED }, (signal) => {
    const appId = launchedAppId(signal.body);
    if (appId) beginStartupNotification(appId);
  });

  return () => {
    stopped = true;
    for (const stop of stops) stop();
  };
}
