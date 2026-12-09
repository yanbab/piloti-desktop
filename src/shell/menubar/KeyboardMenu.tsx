import {
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/ui/components/ui/dropdown-menu";
import { useSystemActions, useWindowActions, useDesktopSetting, useUpdateSettings } from "@/ui/context/DesktopStateContext";
import { useCapabilities } from "@/ui/hooks/use-capabilities";
import { _ } from "@/core/util/i18n";
import { usePiloti } from "@/platform/shared/piloti";
import { keyboardDescription } from "@/core/keyboard/xkb-rules";
import { useKeymaps } from "@/ui/hooks/keyboard";
import { useKeyboardConfig, useXkbRules } from "@/ui/hooks/use-keyboard-config";
import { showKeyboardLayout } from "@/platform/shared/system-commands";
import { toggleOnScreenKeyboard, useOnScreenKeyboardOpen } from "@/shell/osk/osk-store";
import { KeyboardLayoutSwitcher } from "@/shell/session/KeyboardLayoutSwitcher";

/** The menu bar's keyboard menu: layouts, the layout viewer, the on-screen keyboard. */
export function KeyboardMenu() {
  const piloti = usePiloti();
  const { systemServices } = useCapabilities();
  const keyboardLayout = useDesktopSetting("keyboardLayout");
  const updateSettings = useUpdateSettings();
  const { pushNotification } = useSystemActions();
  const { launchApp } = useWindowActions();
  const { active } = useKeymaps();
  const oskOpen = useOnScreenKeyboardOpen();
  const { keymaps } = useKeyboardConfig();
  const rules = useXkbRules();
  // The keymap's name is not its xkb id: look up what it types.
  const typed = keymaps?.find((km) => km.name === (active || keyboardLayout)) ?? keymaps?.[0];
  // Without a compositor (the demo), list what Settings configured.
  const demoLayouts = keymaps?.map((km) => ({
    id: km.name,
    short: km.layout.slice(0, 2),
    label: _(keyboardDescription(rules, km.layout, km.variant)),
  }));

  const open = async (run: () => Promise<boolean>, missing: string) => {
    if (systemServices && (await run().catch(() => false))) return;
    pushNotification({ appName: "Piloti", summary: _("Keyboard"), body: missing });
  };

  // One layout: nothing to choose, no menu in the bar.
  if ((keymaps?.length ?? 0) < 2) return null;

  return (
    <KeyboardLayoutSwitcher
      sideOffset={6}
      fallbackLayouts={systemServices ? undefined : demoLayouts}
      value={keyboardLayout}
      onValueChange={(next) => updateSettings({ keyboardLayout: next })}
    >
      <DropdownMenuSeparator />
      <DropdownMenuItem
        onClick={() =>
          void open(
            () => showKeyboardLayout(piloti, typed?.layout ?? "us", typed?.variant),
            _("Install tecla to show the keyboard layout."),
          )
        }
      >
        {_("Show Keyboard Layout")}
      </DropdownMenuItem>
      <DropdownMenuItem onClick={toggleOnScreenKeyboard}>
        {oskOpen ? _("Hide On-Screen Keyboard") : _("Show On-Screen Keyboard")}
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem onClick={() => launchApp("settings", { payload: "keyboard" })}>
        {_("Keyboard Settings…")}
      </DropdownMenuItem>
    </KeyboardLayoutSwitcher>
  );
}
