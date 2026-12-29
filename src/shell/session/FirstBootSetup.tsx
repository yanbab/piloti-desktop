import * as React from "react";
import { usePiloti } from "@/platform/shared/piloti";
import { connectWifi, scanWifi, submitFirstBoot, wifiSetupNeeded, type FirstBootResult } from "@/platform/shared/greeter";
import { checkWifiPassword, type WifiNetwork } from "@/core/install/wifi";
import { useCapabilities } from "@/ui/hooks/use-capabilities";
import { firstBootRequest } from "@/core/install/first-boot";
import { _ } from "@/core/util/i18n";
import { Button } from "@/ui/components/ui/button";
import { Input } from "@/ui/components/ui/input";
import {
  AssistantBody,
  AssistantChoice,
  AssistantChoices,
  AssistantCard,
  AssistantFooter,
  AssistantNote,
  AssistantHero,
  AssistantProgress,
} from "@/ui/components/ui/assistant";
import { WifiSignalIcon } from "@/ui/components/elements/WifiSignalIcon";
import { AccountPage, KeyboardPage, LanguagePage, TimezonePage, useLocaleTick, useSetupForm } from "@/ui/components/assistant/setup-pages";
import { UserIcon, WifiIcon } from "@/ui/components/ui/symbols";

type Step = "language" | "keyboard" | "timezone" | "wifi" | "account" | "creating";

export interface FirstBootSetupProps {
  /** The account exists: sign it in. */
  onCreated: (username: string, password: string) => void;
}

function describe(result: FirstBootResult): string {
  switch (result.error) {
    case "exists": return _("This login name is already taken.");
    case "reserved": return _("This name is already used by the system.");
    case "invalid": case "empty": return _("Please check the fields.");
    case "done": return _("An account already exists on this computer.");
    case "unavailable": return _("The setup service is not running. Restart the computer and try again.");
    default: return _("The account could not be created. Please try again.");
  }
}

/** The screen of the first boot: no account yet, so the language, the keyboard, the time zone and the first user. */
export function FirstBootSetup({ onCreated }: FirstBootSetupProps) {
  const piloti = usePiloti();
  const { systemServices } = useCapabilities();
  const { form, set, applyKeyboard, pickLanguage } = useSetupForm();
  const [step, setStep] = React.useState<Step>("language");
  // The Wi-Fi page shows only on a machine with Wi-Fi that is not on a cable.
  const [wifiNeeded, setWifiNeeded] = React.useState(false);
  const [networks, setNetworks] = React.useState<WifiNetwork[]>([]);
  const [ssid, setSsid] = React.useState<string | null>(null);
  const [wifiPassword, setWifiPassword] = React.useState("");
  const [wifiBusy, setWifiBusy] = React.useState(false);
  const [wifiProblem, setWifiProblem] = React.useState<string | null>(null);
  const [problem, setProblem] = React.useState<string | null>(null);
  useLocaleTick();

  React.useEffect(() => {
    let live = true;
    void (systemServices ? wifiSetupNeeded(piloti) : Promise.resolve(true)).then((needed) => live && setWifiNeeded(needed));
    return () => {
      live = false;
    };
  }, [piloti, systemServices]);

  const scan = React.useCallback(async () => {
    setWifiBusy(true);
    const found = systemServices
      ? await scanWifi(piloti)
      : [
          { ssid: "Demo Wi-Fi", signal: 82, secured: true, connected: false },
          { ssid: "Café", signal: 45, secured: false, connected: false },
        ];
    setNetworks(found);
    setWifiBusy(false);
  }, [piloti, systemServices]);

  React.useEffect(() => {
    if (step === "wifi") void scan();
  }, [step, scan]);

  const joinWifi = async () => {
    const network = networks.find((n) => n.ssid === ssid);
    if (!network) return;
    if (network.secured && !checkWifiPassword(wifiPassword)) {
      setWifiProblem(_("A Wi-Fi password has 8 to 63 characters."));
      return;
    }
    setWifiBusy(true);
    setWifiProblem(null);
    const failed = systemServices ? await connectWifi(piloti, network.ssid, wifiPassword) : null;
    setWifiBusy(false);
    if (failed) {
      setWifiProblem(_("Could not connect. Check the password."));
      return;
    }
    setNetworks((list) => list.map((n) => ({ ...n, connected: n.ssid === network.ssid })));
    setSsid(null);
    setWifiPassword("");
  };

  const create = async () => {
    setProblem(null);
    setStep("creating");
    const result = systemServices
      ? await submitFirstBoot(piloti, firstBootRequest(form))
      : await new Promise<FirstBootResult>((resolve) => window.setTimeout(() => resolve({ ok: true }), 1500));
    if (result.ok) {
      onCreated(form.username, form.password);
      return;
    }
    setProblem(describe(result));
    setStep("account");
  };

  const label = "mb-1 block text-ui-small text-ui-label-secondary";

  return (
    <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-black p-4 text-white select-none">
      <AssistantCard>
        {step === "language" && <LanguagePage form={form} onPick={pickLanguage} onNext={() => setStep("keyboard")} />}

        {step === "keyboard" && (
          <KeyboardPage form={form} set={set} applyKeyboard={applyKeyboard} onBack={() => setStep("language")} onNext={() => setStep("timezone")} />
        )}

        {step === "timezone" && (
          <TimezonePage
            form={form}
            set={set}
            onBack={() => setStep("keyboard")}
            onNext={() => setStep(wifiNeeded ? "wifi" : "account")}
          />
        )}

        {step === "wifi" && (
          <>
            <AssistantHero icon={<WifiIcon />} title={_("Wi-Fi")} subtitle={_("Choose a network, or skip this step.")} />
            <AssistantBody>
              {networks.length === 0 ? (
                <AssistantNote>{wifiBusy ? _("Looking for networks…") : _("No network found.")}</AssistantNote>
              ) : (
                <AssistantChoices label={_("Wi-Fi networks")}>
                  {networks.map((n) => (
                    <AssistantChoice
                      key={n.ssid}
                      selected={ssid === n.ssid}
                      icon={<WifiSignalIcon signal={n.signal} />}
                      title={n.ssid}
                      detail={n.connected ? _("Connected") : n.secured ? _("Secured") : _("Open")}
                      onSelect={() => {
                        setSsid(n.ssid);
                        setWifiProblem(null);
                      }}
                    />
                  ))}
                </AssistantChoices>
              )}
              {ssid && networks.find((n) => n.ssid === ssid)?.secured ? (
                <label>
                  <span className={label}>{_("Password")}</span>
                  <Input type="password" autoFocus value={wifiPassword} onChange={(e) => setWifiPassword(e.target.value)} />
                </label>
              ) : null}
              {wifiProblem ? <AssistantNote tone="danger">{wifiProblem}</AssistantNote> : null}
            </AssistantBody>
            <AssistantFooter>
              <Button variant="secondary" onClick={() => setStep("timezone")}>{_("Back")}</Button>
              <span className="flex gap-2">
                <Button variant="secondary" disabled={wifiBusy} onClick={() => void scan()}>{_("Refresh")}</Button>
                {ssid ? (
                  <Button disabled={wifiBusy} onClick={() => void joinWifi()}>{_("Connect")}</Button>
                ) : (
                  <Button onClick={() => setStep("account")}>
                    {networks.some((n) => n.connected) ? _("Continue") : _("Skip")}
                  </Button>
                )}
              </span>
            </AssistantFooter>
          </>
        )}

        {step === "account" && (
          <AccountPage
            form={form}
            set={set}
            problem={problem}
            submitLabel={_("Create account")}
            onBack={() => setStep(wifiNeeded ? "wifi" : "timezone")}
            onSubmit={() => void create()}
          />
        )}

        {step === "creating" && (
          <>
            <AssistantHero icon={<UserIcon />} title={_("Setting up your computer")} />
            <AssistantBody className="items-center pb-6">
              <AssistantProgress />
            </AssistantBody>
          </>
        )}
      </AssistantCard>
    </div>
  );
}
