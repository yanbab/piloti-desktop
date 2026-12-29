import * as React from "react";
import { usePiloti } from "@/platform/shared/piloti";
import { listInstallDisks, startInstall, type RunningInstall } from "@/platform/shared/system-commands";
import { runGreeterPowerAction } from "@/platform/shared/greeter";
import { useWindowActions } from "@/ui/context/WindowsContext";
import { WindowIdContext } from "@/ui/hooks/use-window-title";
import { useCapabilities } from "@/ui/hooks/use-capabilities";
import { useWindowTitle } from "@/ui/hooks/use-window-title";
import { firstBootRequest, type FirstBootForm } from "@/core/install/first-boot";
import { formatDiskSize, type InstallDisk, type InstallEvent } from "@/core/install/disks";
import { _ } from "@/core/util/i18n";
import { Button } from "@/ui/components/ui/button";
import {
  AssistantBody,
  AssistantCard,
  AssistantChoice,
  AssistantChoices,
  AssistantFooter,
  AssistantHero,
  AssistantNote,
  AssistantProgress,
  AssistantWindow,
} from "@/ui/components/ui/assistant";
import { AccountPage, KeyboardPage, LanguagePage, TimezonePage, useLocaleTick, useSetupForm } from "@/ui/components/assistant/setup-pages";
import { DownloadIcon, HardDriveIcon, UsbIcon } from "@/ui/components/ui/symbols";

/**
 * Language and keyboard first, then the disk. The copy starts in the background
 * as soon as the disk is confirmed; the time zone and the account are asked while
 * it runs, and `install-disk` sets them on the new system before it finishes, so
 * the first start goes straight to the login screen.
 */
type Step = "language" | "keyboard" | "disk" | "confirm" | "timezone" | "account" | "installing" | "done" | "failed";

/** The disks of the web demo: nothing is written there. */
const DEMO_DISKS: InstallDisk[] = [
  { path: "/dev/nvme0n1", name: "nvme0n1", model: "Demo SSD", sizeBytes: 512e9, removable: false, blocked: null },
  { path: "/dev/sda", name: "sda", model: "Demo USB stick", sizeBytes: 16e9, removable: true, blocked: "live-medium" },
];

const BLOCKED_TEXT: Record<NonNullable<InstallDisk["blocked"]>, () => string> = {
  "too-small": () => _("Too small (20 GB needed)"),
  "live-medium": () => _("Piloti is running from this disk"),
  "in-use": () => _("In use"),
  "read-only": () => _("Read-Only"),
};

/** "About 3 minutes remaining", from the time spent and the share done. */
function remaining(percent: number, startedAt: number): string | null {
  if (percent < 8) return null;
  const left = ((Date.now() - startedAt) / percent) * (100 - percent);
  const minutes = Math.ceil(left / 60000);
  return minutes <= 1 ? _("Less than a minute remaining") : _("About %d minutes remaining", minutes);
}

const STEP_TEXT: Record<string, () => string> = {
  partition: () => _("Preparing the disk…"),
  format: () => _("Preparing the disk…"),
  copy: () => _("Copying the system…"),
  configure: () => _("Setting up the system…"),
  config: () => _("Setting up your account…"),
  bootloader: () => _("Making the disk bootable…"),
  finish: () => _("Finishing…"),
};

export function InstallerApp() {
  const piloti = usePiloti();
  const { systemServices } = useCapabilities();
  // The keyboard is also written to the live system's console.
  const { form, set, applyKeyboard, pickLanguage } = useSetupForm({ system: true });
  const [step, setStep] = React.useState<Step>("language");
  const [disks, setDisks] = React.useState<InstallDisk[]>([]);
  const [chosen, setChosen] = React.useState<string | null>(null);
  const [event, setEvent] = React.useState<InstallEvent>({ step: "partition", percent: 0 });
  const [error, setError] = React.useState("");
  const [outcome, setOutcome] = React.useState<InstallEvent | null>(null);
  const startedAt = React.useRef(0);
  const running = React.useRef<RunningInstall | null>(null);
  const { closeWindow } = useWindowActions();
  const windowId = React.useContext(WindowIdContext);
  useLocaleTick();

  useWindowTitle(_("Install Piloti"));

  React.useEffect(() => {
    if (step !== "disk") return;
    let live = true;
    void (systemServices ? listInstallDisks(piloti) : Promise.resolve(DEMO_DISKS)).then((found) => {
      if (!live) return;
      setDisks(found);
      setChosen((current) => current ?? found.find((disk) => !disk.blocked)?.path ?? null);
    });
    return () => {
      live = false;
    };
  }, [piloti, step, systemServices]);

  const disk = disks.find((d) => d.path === chosen);
  const diskName = disk ? `${disk.model || disk.name} (${formatDiskSize(disk.sizeBytes)})` : "";

  // The copy ended: the last page, or what went wrong (even while the account is being typed).
  React.useEffect(() => {
    if (!outcome) return;
    if (outcome.done) {
      if (step === "installing") setStep("done");
    } else {
      setError(outcome.error ?? "");
      setStep("failed");
    }
  }, [outcome, step]);

  const install = async () => {
    if (!disk) return;
    startedAt.current = Date.now();
    setEvent({ step: "partition", percent: 0 });
    setOutcome(null);
    setStep("timezone");
    let handle: RunningInstall;
    if (systemServices) {
      handle = await startInstall(piloti, disk.path, setEvent);
    } else {
      // The demo only shows the pages; the last 3% wait for the account like the real thing.
      let sent = false;
      handle = {
        sendConfig: () => {
          sent = true;
        },
        finished: (async () => {
          for (let percent = 0; percent <= 96; percent += 4) {
            setEvent({ step: "copy", percent });
            await new Promise((resolve) => window.setTimeout(resolve, 250));
          }
          setEvent({ step: "config", percent: 97 });
          while (!sent) await new Promise((resolve) => window.setTimeout(resolve, 200));
          return { step: "done", percent: 100, done: true };
        })(),
      };
    }
    running.current = handle;
    void handle.finished.then(setOutcome);
  };

  const send = (current: FirstBootForm) => {
    running.current?.sendConfig(firstBootRequest(current));
    setStep("installing");
  };

  const percent = event.percent ?? 0;
  const eta = remaining(percent, startedAt.current) ?? (STEP_TEXT[event.step]?.() ?? _("Installing…"));
  const background =
    step === "timezone" || step === "account" ? (
      <div className="mb-6 w-full max-w-md">
        <AssistantProgress percent={percent} label={_("Installing Piloti in the background…")} />
      </div>
    ) : null;

  return (
    <AssistantWindow>
      <AssistantCard flat>
        {step === "language" && (
          <LanguagePage form={form} onPick={pickLanguage} onNext={() => setStep("keyboard")} title={_("Install Piloti")} onCancel={windowId ? () => closeWindow(windowId) : undefined} />
        )}

        {step === "keyboard" && (
          <KeyboardPage form={form} set={set} applyKeyboard={applyKeyboard} onBack={() => setStep("language")} onNext={() => setStep("disk")} />
        )}

        {step === "disk" && (
          <>
            <AssistantHero icon={<HardDriveIcon />} title={_("Select a disk")} subtitle={_("Piloti will be installed on this disk.")} />
            <AssistantBody>
              {disks.length === 0 ? (
                <AssistantNote>{_("No disk was found.")}</AssistantNote>
              ) : (
                <AssistantChoices label={_("Disks")}>
                  {disks.map((d) => (
                    <AssistantChoice
                      key={d.path}
                      selected={chosen === d.path}
                      disabled={d.blocked !== null}
                      icon={d.removable ? <UsbIcon /> : <HardDriveIcon />}
                      title={d.model || d.name}
                      detail={`${formatDiskSize(d.sizeBytes)} · ${d.path}${d.blocked ? ` · ${BLOCKED_TEXT[d.blocked]()}` : ""}`}
                      onSelect={() => setChosen(d.path)}
                    />
                  ))}
                </AssistantChoices>
              )}
            </AssistantBody>
            <AssistantFooter>
              <Button variant="secondary" onClick={() => setStep("keyboard")}>{_("Back")}</Button>
              <Button disabled={!disk} onClick={() => setStep("confirm")}>{_("Continue")}</Button>
            </AssistantFooter>
          </>
        )}

        {step === "confirm" && (
          <>
            <AssistantHero
              icon={<HardDriveIcon />}
              title={_("Erase “%s” and install Piloti?", diskName)}
              subtitle={_("Everything on this disk will be erased. This cannot be undone.")}
            />
            <AssistantFooter>
              <Button variant="secondary" onClick={() => setStep("disk")}>{_("Back")}</Button>
              <Button variant="destructive" onClick={() => void install()}>{_("Erase and Install")}</Button>
            </AssistantFooter>
          </>
        )}

        {step === "timezone" && (
          <>
            {background}
            <TimezonePage form={form} set={set} onNext={() => setStep("account")} />
          </>
        )}

        {step === "account" && (
          <>
            {background}
            <AccountPage
              form={form}
              set={set}
              problem={null}
              submitLabel={_("Continue")}
              onBack={() => setStep("timezone")}
              onSubmit={() => send(form)}
            />
          </>
        )}

        {step === "installing" && (
          <>
            <AssistantHero
              icon={<HardDriveIcon />}
              title={_("Installing Piloti")}
              subtitle={_("Piloti will be installed on the disk “%s”.", diskName)}
            />
            <AssistantBody className="items-center">
              <AssistantProgress percent={percent} label={eta} />
              <AssistantNote>{_("Do not turn off the computer.")}</AssistantNote>
            </AssistantBody>
          </>
        )}

        {step === "done" && (
          <>
            <AssistantHero
              icon={<DownloadIcon />}
              title={_("Piloti is installed")}
              subtitle={_("Restart the computer and remove the installation disk.")}
            />
            <AssistantFooter>
              <span />
              <Button onClick={() => void runGreeterPowerAction(piloti, "reboot")}>{_("Restart")}</Button>
            </AssistantFooter>
          </>
        )}

        {step === "failed" && (
          <>
            <AssistantHero icon={<HardDriveIcon />} title={_("The installation failed")} />
            <AssistantBody>
              <AssistantNote tone="danger">{error}</AssistantNote>
              <AssistantNote>{_("The log is in /var/log/piloti-install.log.")}</AssistantNote>
            </AssistantBody>
            <AssistantFooter>
              <span />
              <Button
                onClick={() => {
                  setOutcome(null);
                  setStep("disk");
                }}
              >
                {_("Try Again")}
              </Button>
            </AssistantFooter>
          </>
        )}
      </AssistantCard>
    </AssistantWindow>
  );
}
