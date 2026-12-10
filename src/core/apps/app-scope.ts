/**
 * An app's command line, started in a systemd scope of its own, under the user
 * manager and so outside the desktop's login session: when the machine is busy,
 * the two share the CPU, however many processes the apps run. Without systemd
 * (or its user manager) the program starts as it is.
 */
const IN_APP_SCOPE =
  '[ -S "$XDG_RUNTIME_DIR/systemd/private" ] && command -v systemd-run >/dev/null && ' +
  'exec systemd-run --user --scope --quiet --collect --slice=app.slice -- "$@"; exec "$@"';

export const inAppScope = (argv: readonly string[]): string[] => ["sh", "-c", IN_APP_SCOPE, "sh", ...argv];
