import * as React from "react";
import { usePiloti } from "@/platform/shared/piloti";
import { listTimeZones } from "@/platform/shared/system-commands";
import { submitFirstBoot, type FirstBootResult } from "@/platform/shared/greeter";
import { useCapabilities } from "@/ui/hooks/use-capabilities";
import { saveKeymaps, useKeyboardConfig, useXkbRules } from "@/ui/hooks/use-keyboard-config";
import { changeKeymap } from "@/core/keyboard/keymaps";
import {
  FIRST_BOOT_LANGUAGES,
  checkFullName,
  checkHostname,
  checkPassword,
  checkUsername,
  firstBootErrors,
  firstBootRequest,
  languageOf,
  suggestHostname,
  suggestUsername,
  type FieldError,
  type FirstBootForm,
} from "@/core/install/first-boot";
import { _, followLocale } from "@/core/util/i18n";
import { cn } from "@/core/util/utils";
import { Button } from "@/ui/components/ui/button";
import { Input } from "@/ui/components/ui/input";
import {
  AssistantBody,
  AssistantCard,
  AssistantFooter,
  AssistantHero,
  AssistantProgress,
} from "@/ui/components/ui/assistant";
import { ClockIcon, GlobeIcon, KeyboardIcon, UserIcon } from "@/ui/components/ui/symbols";

type Step = "language" | "keyboard" | "timezone" | "account" | "creating";

export interface FirstBootSetupProps {
  /** The account exists: sign it in. */
  onCreated: (username: string, password: string) => void;
}

const ERROR_TEXT: Record<FieldError, () => string> = {
  empty: () => _("This field is required."),
  invalid: () => _("Some of these characters are not allowed."),
  reserved: () => _("This name is already used by the system."),
  mismatch: () => _("The passwords do not match."),
  "too-long": () => _("This is too long."),
};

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

const initialForm = (): FirstBootForm => ({
  language: "en",
  keyboardLayout: "us",
  keyboardVariant: "",
  timezone: "",
  fullName: "",
  username: "",
  password: "",
  passwordAgain: "",
  hostname: "piloti",
  admin: true,
});

/** The screen of the first boot: no account yet, so the language, the keyboard, the time zone and the first user. */
export function FirstBootSetup({ onCreated }: FirstBootSetupProps) {
  const piloti = usePiloti();
  const { systemServices } = useCapabilities();
  const rules = useXkbRules();
  const keymaps = useKeyboardConfig().keymaps;
  const [step, setStep] = React.useState<Step>("language");
  const [form, setForm] = React.useState<FirstBootForm>(initialForm);
  const [zones, setZones] = React.useState<string[]>([]);
  const [touched, setTouched] = React.useState(false);
  const [problem, setProblem] = React.useState<string | null>(null);
  // Once the login or the computer name is typed by hand, it is no longer suggested.
  const [typed, setTyped] = React.useState({ username: false, hostname: false });
  const set = (patch: Partial<FirstBootForm>) => setForm((f) => ({ ...f, ...patch }));

  React.useEffect(() => {
    let live = true;
    void listTimeZones(piloti).then((list) => {
      if (!live) return;
      setZones(list);
      const guess = Intl.DateTimeFormat().resolvedOptions().timeZone;
      setForm((f) => (f.timezone ? f : { ...f, timezone: list.includes(guess) ? guess : list.includes("UTC") ? "UTC" : (list[0] ?? "") }));
    });
    return () => {
      live = false;
    };
  }, [piloti]);

  // The keyboard follows the chosen layout at once, so the password is typed on what the screen says.
  const applyKeyboard = (layout: string, variant: string) => {
    if (!keymaps || keymaps.length === 0) return;
    void saveKeymaps(piloti, changeKeymap(keymaps, 0, { layout, variant }));
  };

  const pickLanguage = (id: string) => {
    const language = languageOf(id);
    followLocale(language.id);
    set({ language: id, keyboardLayout: language.keyboard, keyboardVariant: "" });
    applyKeyboard(language.keyboard, "");
  };

  const errors = firstBootErrors(form);
  const accountOk = !errors.fullName && !errors.username && !errors.passwordAgain && !errors.hostname;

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

  const layouts = rules?.layouts ?? [];
  const variants = rules?.variants[form.keyboardLayout] ?? [];
  const zoneGroups = React.useMemo(() => {
    const groups = new Map<string, string[]>();
    for (const zone of zones) {
      const [area = "", ...rest] = zone.split("/");
      const key = rest.length ? area : "";
      groups.set(key, [...(groups.get(key) ?? []), zone]);
    }
    return [...groups.entries()];
  }, [zones]);

  const fieldError = (error: FieldError | null | undefined) =>
    touched && error ? <p className="mt-1 text-ui-small text-red-500">{ERROR_TEXT[error]()}</p> : null;

  const label = "mb-1 block text-ui-small text-ui-label-secondary";
  const select = "ui-input w-full";

  return (
    <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-black p-4 text-white select-none">
      <AssistantCard>
        {step === "language" && (
          <>
            <AssistantHero icon={<GlobeIcon />} title={_("Welcome to Piloti")} subtitle={_("Choose your language.")} />
            <AssistantBody>
              <div role="radiogroup" className="flex flex-col overflow-hidden rounded-xl border border-ui-separator">
                {FIRST_BOOT_LANGUAGES.map((language) => (
                  <button
                    key={language.id}
                    type="button"
                    role="radio"
                    aria-checked={form.language === language.id}
                    onClick={() => pickLanguage(language.id)}
                    className={cn(
                      "px-4 py-3 text-left text-ui-body not-last:border-b not-last:border-ui-separator",
                      form.language === language.id ? "bg-ui-accent text-ui-accent-foreground" : "hover:bg-ui-fill",
                    )}
                  >
                    {language.label}
                  </button>
                ))}
              </div>
            </AssistantBody>
            <AssistantFooter>
              <span />
              <Button onClick={() => setStep("keyboard")}>{_("Continue")}</Button>
            </AssistantFooter>
          </>
        )}

        {step === "keyboard" && (
          <>
            <AssistantHero icon={<KeyboardIcon />} title={_("Keyboard")} subtitle={_("Which keyboard does this computer have?")} />
            <AssistantBody>
              <label>
                <span className={label}>{_("Layout")}</span>
                <select
                  className={select}
                  value={form.keyboardLayout}
                  onChange={(e) => {
                    set({ keyboardLayout: e.target.value, keyboardVariant: "" });
                    applyKeyboard(e.target.value, "");
                  }}
                >
                  {layouts.length === 0 && <option value={form.keyboardLayout}>{form.keyboardLayout}</option>}
                  {layouts.map((layout) => (
                    <option key={layout.id} value={layout.id}>{layout.description}</option>
                  ))}
                </select>
              </label>
              {variants.length > 0 && (
                <label>
                  <span className={label}>{_("Variant")}</span>
                  <select
                    className={select}
                    value={form.keyboardVariant}
                    onChange={(e) => {
                      set({ keyboardVariant: e.target.value });
                      applyKeyboard(form.keyboardLayout, e.target.value);
                    }}
                  >
                    <option value="">{_("Default")}</option>
                    {variants.map((variant) => (
                      <option key={variant.id} value={variant.id}>{variant.description}</option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                <span className={label}>{_("Try it here")}</span>
                <Input placeholder={_("Type to test the keyboard")} />
              </label>
            </AssistantBody>
            <AssistantFooter>
              <Button variant="secondary" onClick={() => setStep("language")}>{_("Back")}</Button>
              <Button onClick={() => setStep("timezone")}>{_("Continue")}</Button>
            </AssistantFooter>
          </>
        )}

        {step === "timezone" && (
          <>
            <AssistantHero icon={<ClockIcon />} title={_("Time zone")} subtitle={_("Where are you?")} />
            <AssistantBody>
              <select className={select} aria-label={_("Time zone")} value={form.timezone} onChange={(e) => set({ timezone: e.target.value })}>
                {zoneGroups.map(([area, list]) =>
                  area ? (
                    <optgroup key={area} label={area}>
                      {list.map((zone) => (
                        <option key={zone} value={zone}>{zone.slice(area.length + 1).replace(/_/g, " ")}</option>
                      ))}
                    </optgroup>
                  ) : (
                    list.map((zone) => <option key={zone} value={zone}>{zone}</option>)
                  ),
                )}
              </select>
            </AssistantBody>
            <AssistantFooter>
              <Button variant="secondary" onClick={() => setStep("keyboard")}>{_("Back")}</Button>
              <Button disabled={!form.timezone} onClick={() => setStep("account")}>{_("Continue")}</Button>
            </AssistantFooter>
          </>
        )}

        {step === "account" && (
          <>
            <AssistantHero icon={<UserIcon />} title={_("Create your account")} subtitle={_("You will use it to sign in.")} />
            <form
              className="w-full max-w-md"
              onSubmit={(e) => {
                e.preventDefault();
                setTouched(true);
                if (accountOk) void create();
              }}
            >
              <AssistantBody>
                <label>
                  <span className={label}>{_("Full name")}</span>
                  <Input
                    autoFocus
                    value={form.fullName}
                    onChange={(e) => {
                      const fullName = e.target.value;
                      const username = typed.username ? form.username : suggestUsername(fullName);
                      set({
                        fullName,
                        username,
                        hostname: typed.hostname ? form.hostname : suggestHostname(username),
                      });
                    }}
                  />
                  {fieldError(checkFullName(form.fullName))}
                </label>
                <label>
                  <span className={label}>{_("Login name")}</span>
                  <Input
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={form.username}
                    onChange={(e) => {
                      setTyped((t) => ({ ...t, username: true }));
                      set({
                        username: e.target.value,
                        hostname: typed.hostname ? form.hostname : suggestHostname(e.target.value),
                      });
                    }}
                  />
                  {fieldError(checkUsername(form.username))}
                </label>
                <label>
                  <span className={label}>{_("Password")}</span>
                  <Input type="password" value={form.password} onChange={(e) => set({ password: e.target.value })} />
                </label>
                <label>
                  <span className={label}>{_("Confirm the password")}</span>
                  <Input type="password" value={form.passwordAgain} onChange={(e) => set({ passwordAgain: e.target.value })} />
                  {fieldError(checkPassword(form.password, form.passwordAgain))}
                </label>
                <label>
                  <span className={label}>{_("Computer name")}</span>
                  <Input
                    autoCapitalize="none"
                    spellCheck={false}
                    value={form.hostname}
                    onChange={(e) => {
                      setTyped((t) => ({ ...t, hostname: true }));
                      set({ hostname: e.target.value });
                    }}
                  />
                  {fieldError(checkHostname(form.hostname))}
                </label>
                <label className="flex items-center gap-2 text-ui-body">
                  <input type="checkbox" checked={form.admin} onChange={(e) => set({ admin: e.target.checked })} />
                  {_("This account is an administrator")}
                </label>
                {problem ? <p role="alert" className="text-ui-small text-red-500">{problem}</p> : null}
              </AssistantBody>
              <AssistantFooter>
                <Button type="button" variant="secondary" onClick={() => setStep("timezone")}>{_("Back")}</Button>
                <Button type="submit">{_("Create account")}</Button>
              </AssistantFooter>
            </form>
          </>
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
