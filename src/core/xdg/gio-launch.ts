/**
 * GLib announces each program it starts from a desktop entry, on the session
 * bus: file managers, GTK apps and `xdg-open` through GIO. That is how the
 * shell hears of launches it did not make.
 */
export const GIO_LAUNCHED = { interface: "org.gtk.gio.DesktopAppInfo", member: "Launched" } as const;

/**
 * The app id in a `Launched` body, whose first value is the desktop file's path
 * as bytes (NUL-terminated); `null` if there is none.
 */
export function launchedAppId(body: readonly unknown[]): string | null {
  const [raw] = body;
  const path =
    typeof raw === "string"
      ? raw
      : Array.isArray(raw) || raw instanceof Uint8Array
        ? new TextDecoder().decode(Uint8Array.from(raw as ArrayLike<number>))
        : "";
  const name = path.replace(/\0+$/, "").split("/").pop() ?? "";
  return name.endsWith(".desktop") ? name.slice(0, -".desktop".length) : null;
}
