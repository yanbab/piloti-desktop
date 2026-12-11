/** The screen reader (Orca) and the accessibility bus it listens on. */
import type { Processes } from "@domicile-desktop/sdk/desktop/processes";

type Host = { processes: Pick<Processes, "run"> };

const run = async (host: Host, script: string): Promise<boolean> => {
  try {
    return (await host.processes.run(["sh", "-c", script])).match({ Ok: (ran) => ran.code === 0, Err: () => false });
  } catch {
    return false;
  }
};

/** Whether Orca and the accessibility bus are installed. */
export const screenReaderAvailable = (host: Host): Promise<boolean> =>
  run(host, "command -v orca >/dev/null && [ -x /usr/libexec/at-spi-bus-launcher ]");

const GSETTINGS = "org.gnome.desktop";

/**
 * Starts Orca and tells GNOME-aware apps to expose themselves, or the reverse.
 * Called when the switch is flipped only: at login Orca starts from its own
 * autostart entry, which the GNOME setting set here enables. Piloti's own
 * content is exposed from the next login: the engine reads its options at
 * start (`piloti-session` sets them).
 */
export const setScreenReader = (host: Host, on: boolean): Promise<boolean> =>
  run(
    host,
    on
      ? `gsettings set ${GSETTINGS}.interface toolkit-accessibility true; gsettings set ${GSETTINGS}.a11y.applications screen-reader-enabled true; pgrep -f "[/]usr/bin/orca" >/dev/null || nohup setsid orca >/dev/null 2>&1 &`
      : `gsettings set ${GSETTINGS}.a11y.applications screen-reader-enabled false; pkill -f "[/]usr/bin/orca"; true`,
  );
