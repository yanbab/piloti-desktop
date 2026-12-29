/**
 * The pages the first-boot assistant and the installer share: language,
 * keyboard, time zone and account. Each renders the hero, the body and the
 * buttons inside an `AssistantCard`; the caller owns the form and the steps.
 */
import * as React from "react";
import { usePiloti } from "@/platform/shared/piloti";
import { listTimeZones, writeSystemKeyboard } from "@/platform/shared/system-commands";
import { useCapabilities } from "@/ui/hooks/use-capabilities";
import { saveKeymaps, useKeyboardConfig, useXkbRules } from "@/ui/hooks/use-keyboard-config";
import { changeKeymap, type KeymapEntry } from "@/core/keyboard/keymaps";
import { systemKeyboard } from "@/core/keyboard/system-keyboard";
import {
  FIRST_BOOT_LANGUAGES,
  checkFullName,
  checkHostname,
  checkPassword,
  checkUsername,
  firstBootErrors,
  languageOf,
  suggestHostname,
  suggestUsername,
  type FieldError,
  type FirstBootForm,
} from "@/core/install/first-boot";
import { _, setLocale, subscribeLocale } from "@/core/util/i18n";
import { Button } from "@/ui/components/ui/button";
import { Input } from "@/ui/components/ui/input";
import {
  AssistantBody,
  AssistantChoice,
  AssistantChoices,
  AssistantFooter,
  AssistantHero,
} from "@/ui/components/ui/assistant";
import { ClockIcon, GlobeIcon, KeyboardIcon, UserIcon } from "@/ui/components/ui/symbols";

export const ERROR_TEXT: Record<FieldError, () => string> = {
  empty: () => _("This field is required."),
  invalid: () => _("Some of these characters are not allowed."),
  reserved: () => _("This name is already used by the system."),
  mismatch: () => _("The passwords do not match."),
  "too-long": () => _("This is too long."),
};

export const initialSetupForm = (): FirstBootForm => ({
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
  autologin: true,
});

/** Re-renders when the language changes: the words follow a picked language at once. */
export function useLocaleTick(): void {
  const [, setTick] = React.useState(0);
  React.useEffect(() => subscribeLocale(() => setTick((t) => t + 1)), []);
}

/**
 * The form and what changing it does: a picked language sets the words and its
 * usual keyboard, a keyboard is applied at once (the compositor, and with
 * `system` the console too), so what is typed next is what the screen says.
 */
export function useSetupForm({ system = false }: { system?: boolean } = {}) {
  const piloti = usePiloti();
  const keymaps = useKeyboardConfig().keymaps;
  const [form, setForm] = React.useState<FirstBootForm>(initialSetupForm);
  const set = React.useCallback((patch: Partial<FirstBootForm>) => setForm((f) => ({ ...f, ...patch })), []);

  const applyKeyboard = React.useCallback(
    (layout: string, variant: string) => {
      const base: KeymapEntry[] =
        keymaps && keymaps.length > 0 ? keymaps : [{ name: layout, layout, variant, model: "" }];
      const next = changeKeymap(base, 0, { layout, variant });
      void saveKeymaps(piloti, next);
      if (system) {
        const wanted = systemKeyboard(next, next[0]?.name ?? "");
        if (wanted) void writeSystemKeyboard(piloti, wanted);
      }
    },
    [piloti, keymaps, system],
  );

  const pickLanguage = (id: string) => {
    const language = languageOf(id);
    setLocale(language.id);
    set({ language: id, keyboardLayout: language.keyboard, keyboardVariant: "" });
    applyKeyboard(language.keyboard, "");
  };

  return { form, set, applyKeyboard, pickLanguage };
}

const labelClass = "mb-1 block text-ui-small text-ui-label-secondary";
const selectClass = "ui-input w-full";

interface PageNav {
  onBack?: () => void;
  onNext: () => void;
}

export function LanguagePage({
  form,
  onPick,
  onNext,
  title,
  onCancel,
}: { form: FirstBootForm; onPick: (id: string) => void; onNext: () => void; title?: string; onCancel?: () => void }) {
  useLocaleTick();
  return (
    <>
      <AssistantHero icon={<GlobeIcon />} title={title ?? _("Welcome to Piloti")} subtitle={_("Choose your language.")} />
      <AssistantBody>
        <AssistantChoices label={_("Language")}>
          {FIRST_BOOT_LANGUAGES.map((language) => (
            <AssistantChoice
              key={language.id}
              selected={form.language === language.id}
              title={language.label}
              onSelect={() => onPick(language.id)}
            />
          ))}
        </AssistantChoices>
      </AssistantBody>
      <AssistantFooter>
        {onCancel ? (
          <Button variant="secondary" onClick={onCancel}>{_("Maybe later")}</Button>
        ) : (
          <span />
        )}
        <Button onClick={onNext}>{_("Continue")}</Button>
      </AssistantFooter>
    </>
  );
}

export function KeyboardPage({
  form,
  set,
  applyKeyboard,
  onBack,
  onNext,
}: PageNav & { form: FirstBootForm; set: (patch: Partial<FirstBootForm>) => void; applyKeyboard: (layout: string, variant: string) => void }) {
  useLocaleTick();
  const rules = useXkbRules();
  const layouts = rules?.layouts ?? [];
  const variants = rules?.variants[form.keyboardLayout] ?? [];
  return (
    <>
      <AssistantHero icon={<KeyboardIcon />} title={_("Keyboard")} subtitle={_("Which keyboard does this computer have?")} />
      <AssistantBody>
        <label>
          <span className={labelClass}>{_("Layout")}</span>
          <select
            className={selectClass}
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
            <span className={labelClass}>{_("Variant")}</span>
            <select
              className={selectClass}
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
          <span className={labelClass}>{_("Try it here")}</span>
          <Input placeholder={_("Type to test the keyboard")} />
        </label>
      </AssistantBody>
      <AssistantFooter>
        {onBack ? <Button variant="secondary" onClick={onBack}>{_("Back")}</Button> : <span />}
        <Button onClick={onNext}>{_("Continue")}</Button>
      </AssistantFooter>
    </>
  );
}

export function TimezonePage({
  form,
  set,
  onBack,
  onNext,
}: PageNav & { form: FirstBootForm; set: (patch: Partial<FirstBootForm>) => void }) {
  useLocaleTick();
  const piloti = usePiloti();
  const [zones, setZones] = React.useState<string[]>([]);

  React.useEffect(() => {
    let live = true;
    void listTimeZones(piloti).then((list) => {
      if (!live) return;
      setZones(list);
      if (form.timezone) return;
      const guess = Intl.DateTimeFormat().resolvedOptions().timeZone;
      set({ timezone: list.includes(guess) ? guess : list.includes("UTC") ? "UTC" : (list[0] ?? "") });
    });
    return () => {
      live = false;
    };
    // The guess is made once, when the list arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [piloti]);

  const zoneGroups = React.useMemo(() => {
    const groups = new Map<string, string[]>();
    for (const zone of zones) {
      const [area = "", ...rest] = zone.split("/");
      const key = rest.length ? area : "";
      groups.set(key, [...(groups.get(key) ?? []), zone]);
    }
    return [...groups.entries()];
  }, [zones]);

  return (
    <>
      <AssistantHero icon={<ClockIcon />} title={_("Time Zone")} subtitle={_("Where are you?")} />
      <AssistantBody>
        <select className={selectClass} aria-label={_("Time Zone")} value={form.timezone} onChange={(e) => set({ timezone: e.target.value })}>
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
        {onBack ? <Button variant="secondary" onClick={onBack}>{_("Back")}</Button> : <span />}
        <Button disabled={!form.timezone} onClick={onNext}>{_("Continue")}</Button>
      </AssistantFooter>
    </>
  );
}

export function AccountPage({
  form,
  set,
  problem,
  submitLabel,
  onBack,
  onSubmit,
}: {
  form: FirstBootForm;
  set: (patch: Partial<FirstBootForm>) => void;
  problem: string | null;
  submitLabel: string;
  onBack?: () => void;
  onSubmit: () => void;
}) {
  useLocaleTick();
  const [touched, setTouched] = React.useState(false);
  // Once the login or the computer name is typed by hand, it is no longer suggested.
  const [typed, setTyped] = React.useState({ username: false, hostname: false });
  const errors = firstBootErrors(form);
  const accountOk = !errors.fullName && !errors.username && !errors.passwordAgain && !errors.hostname;
  const fieldError = (error: FieldError | null | undefined) =>
    touched && error ? <p className="mt-1 text-ui-small text-red-500">{ERROR_TEXT[error]()}</p> : null;

  return (
    <>
      <AssistantHero icon={<UserIcon />} title={_("Create your account")} subtitle={_("You will use it to sign in.")} />
      <form
        className="w-full max-w-md"
        onSubmit={(e) => {
          e.preventDefault();
          setTouched(true);
          if (accountOk) onSubmit();
        }}
      >
        <AssistantBody>
          <label>
            <span className={labelClass}>{_("Full name")}</span>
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
            <span className={labelClass}>{_("Login name")}</span>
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
            <span className={labelClass}>{_("Password")}</span>
            <Input type="password" value={form.password} onChange={(e) => set({ password: e.target.value })} />
          </label>
          <label>
            <span className={labelClass}>{_("Confirm the password")}</span>
            <Input type="password" value={form.passwordAgain} onChange={(e) => set({ passwordAgain: e.target.value })} />
            {fieldError(checkPassword(form.password, form.passwordAgain))}
          </label>
          <label>
            <span className={labelClass}>{_("Computer name")}</span>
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
          <label className="flex items-center gap-2 text-ui-body">
            <input type="checkbox" checked={form.autologin} onChange={(e) => set({ autologin: e.target.checked })} />
            {_("Log in automatically")}
          </label>
          {problem ? <p role="alert" className="text-ui-small text-red-500">{problem}</p> : null}
        </AssistantBody>
        <AssistantFooter>
          {onBack ? <Button type="button" variant="secondary" onClick={onBack}>{_("Back")}</Button> : <span />}
          <Button type="submit">{submitLabel}</Button>
        </AssistantFooter>
      </form>
    </>
  );
}
