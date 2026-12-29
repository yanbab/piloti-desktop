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
