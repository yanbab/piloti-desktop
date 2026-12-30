import * as React from "react";
import {
  GroupedForm,
  GroupedFormExpanderRow,
  GroupedFormGroup,
  GroupedFormRow,
  GroupedFormRowControl,
  GroupedFormRowDescription, GroupedFormRowLabel,
  GroupedFormRowTitle,
  GroupedFormSection,
  GroupedFormSectionTitle
} from "@/ui/components/ui/grouped-form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/ui/components/ui/select";
import { StyleThumbnails } from "@/ui/components/ui/style-thumbnails";
import { useDesktopSettings, useUpdateSettings } from "@/ui/context/DesktopStateContext";
import { usePiloti } from "@/platform/shared/piloti";
import { useCapabilities } from "@/ui/hooks/use-capabilities";
import { iconThemeFamilies, iconThemeFamily } from "@/core/xdg/icon-theme-variants";
import { listInstalledThemes, type InstalledThemes } from "@/core/xdg/xdg-themes";
import { hostFiles } from "@/core/files/host-files";
import { isLottieIconUrl, LottieIcon } from "@/ui/components/ui/lottie-icon";
import { buildXdgIconThemeIndex, loadXdgIconDataUrl, lookupXdgIconPath } from "@/core/xdg/xdg-icon-theme";
import { useOptionalPlugins } from "@/ui/context/PluginsContext";
import { ACCENT_COLORS } from "@/core/data/catalog";
import { _ } from "@/core/util/i18n";
import { cn } from "@/core/util/utils";
import { useThrottledColor } from "./use-throttled-color";

export function AppearancePane() {
  const settings = useDesktopSettings(["accentColor", "customAccentHex", "debugMode", "themeMode"]);
  const updateSettings = useUpdateSettings();
  const accentColorPicker = useThrottledColor(
    settings.customAccentHex || "#3584e4",
    (hex) => updateSettings({ customAccentHex: hex })
  );
  return (
    <GroupedForm>
      <GroupedFormSection>
        <GroupedFormGroup>
          <GroupedFormRow className="items-start">
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Appearance Mode")}</GroupedFormRowTitle>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <StyleThumbnails value={settings.themeMode} onChange={(themeMode) => updateSettings({ themeMode })} labels={{ system: _("Auto"), light: _("Light"), dark: _("Dark"), group: _("Appearance Mode") }} />
            </GroupedFormRowControl>
          </GroupedFormRow>

          <GroupedFormRow className="flex-wrap gap-3 py-3.5">
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Accent Color")}</GroupedFormRowTitle>
            </GroupedFormRowLabel>
            <GroupedFormRowControl className="w-full sm:w-auto">
              <div className="flex max-w-full flex-wrap items-center justify-start gap-2 sm:max-w-65 sm:justify-end">
                <label
                  title={_("Custom Accent Color")}
                  aria-label={_("Custom Accent Color")}
                  style={{
                    background: settings.customAccentHex
                      ? settings.customAccentHex
                      : "conic-gradient(#ff3b30, #ff9500, #ffcc00, #28cd41, #007aff, #af52de, #ff2d55, #ff3b30)",
                  }}
                  className={cn(
                    "relative flex size-4.5 cursor-pointer items-center justify-center overflow-hidden rounded-full ring-1 ring-white/25 transition-transform hover:scale-110",
                    Boolean(settings.customAccentHex) && "scale-110 ring-white/60"
                  )}
                >
                  <input
                    type="color"
                    value={accentColorPicker.draft}
                    onChange={(e) => accentColorPicker.onChange(e.target.value)}
                    onBlur={accentColorPicker.flush}
                    className="absolute inset-0 cursor-pointer opacity-0"
                  />
                  {settings.customAccentHex && (
                    <span className="pointer-events-none size-1.5 rounded-full bg-white shadow-xs" />
                  )}
                </label>
                {ACCENT_COLORS.map((color) => {
                  const selected =
                    !settings.customAccentHex &&
                    settings.accentColor === color.id;
                  return (
                    <button
                      key={color.id}
                      type="button"
                      title={_(color.label)}
                      aria-label={_(color.label)}
                      onClick={() =>
                        updateSettings({
                          accentColor: color.id,
                          customAccentHex: "",
                        })
                      }
                      style={{ backgroundColor: color.cssVar }}
                      className={cn(
                        "flex size-4.5 items-center justify-center rounded-full ring-1 ring-white/25 transition-transform hover:scale-110",
                        selected && "scale-110 ring-white/60"
                      )}
                    >
                      {selected && (
                        <span className="size-1.5 rounded-full bg-white shadow-xs" />
                      )}
                    </button>
                  );
                })}
              </div>
            </GroupedFormRowControl>
          </GroupedFormRow>

          <IconThemeRow />
          {settings.debugMode && <AdvancedSection />}
        </GroupedFormGroup>
      </GroupedFormSection>

    </GroupedForm>
  );
}

/** A theme's picture: still image, or the resting frame of an animated icon. */
function ThemePicture({ url, className }: { url: string; className: string }) {
  if (isLottieIconUrl(url)) {
    return <LottieIcon src={url} animateOnHover={false} className={cn("shrink-0", className)} />;
  }
  return <img src={url} alt="" draggable={false} className={cn("shrink-0 object-contain", className)} />;
}

const SYSTEM_DEFAULT = "__system__";
const BUILTIN_ICON_THEMES = ["Adwaita"];
const BUILTIN_GTK_THEMES = ["Adwaita", "Adwaita-dark"];
const BUILTIN_QT_STYLES = ["Fusion", "Windows"];

/** A theme picker: "System default" (empty value), the installed ones, then the current one if unknown. */
function ThemeRow({
  title,
  value,
  names,
  allowDefault = true,
  icons,
  onChange,
}: {
  title: string;
  value: string;
  names: readonly string[];
  allowDefault?: boolean;
  /** A 24px picture shown before each name (by theme name). */
  icons?: Readonly<Record<string, string>>;
  onChange: (value: string) => void;
}) {
  const all = React.useMemo(() => {
    const set = new Set(names);
    if (value) set.add(value);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [names, value]);
  const items = [
    ...(allowDefault ? [{ value: SYSTEM_DEFAULT, label: _("Default") }] : []),
    ...all.map((name) => ({ value: name, label: name })),
  ];
  return (
    <GroupedFormRow>
      <GroupedFormRowLabel>
        <GroupedFormRowTitle>{title}</GroupedFormRowTitle>
      </GroupedFormRowLabel>
      <GroupedFormRowControl>
        <Select
          value={value || SYSTEM_DEFAULT}
          items={items}
          onValueChange={(next) => onChange(next === SYSTEM_DEFAULT || next == null ? "" : String(next))}
        >
          <SelectTrigger variant="borderless" aria-label={title}>
            {icons && value && icons[value] ? (
              <SelectValue>
                <span className="flex min-w-0 items-center gap-1.5">
                  <ThemePicture url={icons[value]} className="size-5" />
                  <span className="truncate">{value}</span>
                </span>
              </SelectValue>
            ) : (
              <SelectValue />
            )}
          </SelectTrigger>
          <SelectContent>
            {allowDefault && (
              <>
                <SelectItem value={SYSTEM_DEFAULT}>{_("Default")}</SelectItem>
                {all.length > 0 && <SelectSeparator />}
              </>
            )}
            {all.map((name) => (
              <SelectItem key={name} value={name}>
                {icons && (
                  icons[name]
                    ? <ThemePicture url={icons[name]} className="size-6" />
                    : <span className="size-6 shrink-0" />
                )}
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </GroupedFormRowControl>
    </GroupedFormRow>
  );
}

/** The folder picture of each icon theme (found in its own folder), for the picker. */
function useThemeFolderIcons(names: readonly string[]): Record<string, string> {
  const piloti = usePiloti();
  const { systemServices } = useCapabilities();
  const [icons, setIcons] = React.useState<Record<string, string>>({});
  const key = names.join("|");
  React.useEffect(() => {
    if (!systemServices) return;
    let cancelled = false;
    const files = hostFiles(piloti);
    void Promise.all(
      names.map(async (name) => {
        try {
          const index = await buildXdgIconThemeIndex(files, [name]);
          const path = lookupXdgIconPath(index, ["folder", "inode-directory"], 24, 1);
          const url = path ? await loadXdgIconDataUrl(files, path) : undefined;
          return [name, url] as const;
        } catch {
          return [name, undefined] as const;
        }
      }),
    ).then((entries) => {
      if (cancelled) return;
      setIcons(Object.fromEntries(entries.filter((e): e is [string, string] => Boolean(e[1]))));
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [piloti, systemServices, key]);
  return icons;
}

function IconThemeRow() {
  const piloti = usePiloti();
  const { systemServices } = useCapabilities();
  const settings = useDesktopSettings(["iconTheme"]);
  const updateSettings = useUpdateSettings();
  const [installed, setInstalled] = React.useState<InstalledThemes>();
  React.useEffect(() => {
    if (!systemServices) return;
    let cancelled = false;
    void listInstalledThemes(hostFiles(piloti)).then((themes) => {
      if (!cancelled) setInstalled(themes);
    });
    return () => {
      cancelled = true;
    };
  }, [piloti, systemServices]);
  const names = React.useMemo(
    () => [...new Set([...BUILTIN_ICON_THEMES, ...(installed?.icons ?? []).filter((n) => n !== "Piloti"), settings.iconTheme].filter(Boolean))],
    [installed, settings.iconTheme],
  );
  const families = React.useMemo(() => iconThemeFamilies(names), [names]);
  const icons = useThemeFolderIcons(families);
  return (
    <ThemeRow
      title={_("Icon Style")}
      value={iconThemeFamily(settings.iconTheme, names)}
      names={families}
      icons={icons}
      allowDefault={false}
      onChange={(iconTheme) => updateSettings({ iconTheme: iconTheme || "Adwaita" })}
    />
  );
}

function AdvancedSection() {
  const piloti = usePiloti();
  const { systemServices } = useCapabilities();
  const settings = useDesktopSettings(["cursorTheme", "gtkTheme", "qtStyle"]);
  const updateSettings = useUpdateSettings();
  const [open, setOpen] = React.useState(false);
  const [installed, setInstalled] = React.useState<InstalledThemes>();

  React.useEffect(() => {
    if (!systemServices) return;
    let cancelled = false;
    void listInstalledThemes(hostFiles(piloti)).then((themes) => {
      if (!cancelled) setInstalled(themes);
    });
    return () => {
      cancelled = true;
    };
  }, [piloti, systemServices]);

  return (
      <>
        <GroupedFormExpanderRow title={_("Advanced")} expanded={open} onToggle={() => setOpen((o) => !o)} />
        {open && (<>
            <PilotiStyleRow />
            <ThemeRow
              title={_("GTK Theme")}
              value={settings.gtkTheme}
              names={[...BUILTIN_GTK_THEMES, ...(installed?.gtk ?? [])]}
              onChange={(gtkTheme) => updateSettings({ gtkTheme })}
            />
            <ThemeRow
              title={_("Qt Style")}
              value={settings.qtStyle}
              names={[...BUILTIN_QT_STYLES, ...(installed?.qt ?? [])]}
              onChange={(qtStyle) => updateSettings({ qtStyle })}
            />
            <ThemeRow
              title={_("Cursor Theme")}
              value={settings.cursorTheme}
              names={installed?.cursors ?? []}
              onChange={(cursorTheme) => updateSettings({ cursorTheme })}
            />
        </>)}
      </>
  );
}

/** The look of Piloti's own interface; plugins may add theirs. */
function PilotiStyleRow() {
  const { interfaceTheme } = useDesktopSettings(["interfaceTheme"]);
  const updateSettings = useUpdateSettings();
  const pluginsCtx = useOptionalPlugins();
  const items = [
    { value: "piloti", label: "Piloti" },
    { value: "adwaita", label: "Adwaita" },
    { value: "cupertino", label: "Cupertino" },
    ...(pluginsCtx?.plugins ?? []).filter((p) => p.kind === "theme").map((p) => ({ value: p.id, label: p.name })),
  ];
  return (
    <GroupedFormRow>
      <GroupedFormRowLabel>
        <GroupedFormRowTitle>{_("Piloti Style")}</GroupedFormRowTitle>
      </GroupedFormRowLabel>
      <GroupedFormRowControl>
        <Select
          value={interfaceTheme || "adwaita"}
          items={items}
          onValueChange={(next) => next != null && updateSettings({ interfaceTheme: String(next) })}
        >
          <SelectTrigger variant="borderless" aria-label={_("Piloti Style")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </GroupedFormRowControl>
    </GroupedFormRow>
  );
}
