/**
 * Privileged apt commands without a password prompt when `sudo` allows it.
 *
 * `/etc/sudoers.d/piloti-apt` lets the sudo group run exactly
 * `apt-get update` and `apt-get -y upgrade`. Anything else (installs) still
 * goes through `pkexec`, and so does the update when the drop-in is missing.
 * The command lines here must match the drop-in word for word.
 */

export type AptAdminAction = "update" | "upgrade";

const APT_GET = "/usr/bin/apt-get";

const ARGS: Record<AptAdminAction, string[]> = {
  update: ["update"],
  upgrade: ["-y", "upgrade"],
};

/** The command words allowed by the sudoers drop-in. */
export function aptAdminCommand(action: AptAdminAction): string[] {
  return [APT_GET, ...ARGS[action]];
}

/**
 * A `sh -c` script that runs the action through `sudo -n` when sudo allows it
 * without a password (`sudo -n -l <cmd>` succeeds), else through `pkexec`.
 * It never retries after a failed run, so a network error doesn't prompt.
 */
export function aptAdminScript(action: AptAdminAction): string {
  const cmd = aptAdminCommand(action).join(" ");
  return `if sudo -n -l ${cmd} >/dev/null 2>&1; then exec sudo -n ${cmd}; else exec pkexec ${cmd}; fi`;
}

/** The text shown for the operation. */
export function aptAdminLabel(action: AptAdminAction): string {
  return `sudo -n ${aptAdminCommand(action).join(" ")}`;
}
