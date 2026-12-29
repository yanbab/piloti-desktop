/** greetd's automatic login: the `[initial_session]` table of `/etc/greetd/config.toml`. */

export const GREETD_CONFIG = "/etc/greetd/config.toml";

/** The account greetd signs in at boot, or `null`. */
export function readAutologin(toml: string): string | null {
  let inInitial = false;
  for (const raw of toml.split("\n")) {
    const line = raw.trim();
    if (line.startsWith("[")) {
      inInitial = line === "[initial_session]";
      continue;
    }
    if (!inInitial) continue;
    const match = /^user\s*=\s*"([^"]+)"/.exec(line);
    if (match) return match[1] ?? null;
  }
  return null;
}

/** GDM's configs: Debian's `gdm3`, then the upstream name. */
export const GDM_CONFIGS = ["/etc/gdm3/daemon.conf", "/etc/gdm/custom.conf"] as const;

/** The account GDM signs in at boot (`[daemon]`: `AutomaticLoginEnable` and `AutomaticLogin`), or `null`. */
export function readGdmAutologin(ini: string): string | null {
  let inDaemon = false;
  let enabled = false;
  let user: string | null = null;
  for (const raw of ini.split("\n")) {
    const line = raw.trim();
    if (line.startsWith("[")) {
      inDaemon = line.toLowerCase() === "[daemon]";
      continue;
    }
    if (!inDaemon) continue;
    const match = /^(AutomaticLoginEnable|AutomaticLogin)\s*=\s*(.*)$/i.exec(line);
    if (!match) continue;
    const value = (match[2] ?? "").trim();
    if (match[1]!.toLowerCase() === "automaticloginenable") enabled = /^(true|1|yes|on)$/i.test(value);
    else user = value || null;
  }
  return enabled ? user : null;
}
