import { isCloseOnLeft } from "@/ui/components/ui/window";
import * as React from "react";
import { SunMoonIcon } from "lucide-react";
import { MoonIcon, SunIcon } from "@/ui/components/ui/symbols";
import {
  GroupedForm,
  GroupedFormExpanderRow,
  GroupedFormGroup,
  GroupedFormRow,
  GroupedFormRowControl,
  GroupedFormRowDescription,
  GroupedFormRowError,
  GroupedFormRowLabel,
  GroupedFormRowTitle,
  GroupedFormSection,
  GroupedFormSectionTitle,
} from "@/ui/components/ui/grouped-form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/ui/components/ui/select";
import { Segmented } from "@/ui/components/ui/segmented";
import { Slider } from "@/ui/components/ui/slider";
import { Switch } from "@/ui/components/ui/switch";
import { useDesktopSettings, useUpdateSettings } from "@/ui/context/DesktopStateContext";
import {
  installMissingThemePackages,
  probeThemeHealth,
} from "@/platform/shared/system-commands";
import { Button } from "@/ui/components/ui/button";
import { usePiloti } from "@/platform/shared/piloti";
import { useCapabilities } from "@/ui/hooks/use-capabilities";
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
  const settings = useDesktopSettings(["accentColor", "customAccentHex", "desktopIconAlign", "desktopIconsEnabled", "fileActivationMode", "highContrast", "interfaceTheme", "moreTransparency", "reduceMotion", "animationSpeed", "showWindowMenu", "themeMode", "windowButtonLayout"]);
  const updateSettings = useUpdateSettings();
  const accentColorPicker = useThrottledColor(
    settings.customAccentHex || "#3584e4",
    (hex) => updateSettings({ customAccentHex: hex })
  );
  const pluginsCtx = useOptionalPlugins();
  const themePlugins = React.useMemo(
    () => (pluginsCtx?.plugins ?? []).filter((p) => p.kind === "theme"),
    [pluginsCtx?.plugins]
  );
  const activeInterfaceTheme = settings.interfaceTheme || "piloti";

  const layoutRaw = (settings.windowButtonLayout ?? ":close").trim();
  // GNOME writes e.g. "appmenu:close": only Close tells the side.
  const isLeftPlacement = isCloseOnLeft(layoutRaw);
  const hasMinimize = layoutRaw.toLowerCase().includes("minimize");
  const hasMaximize = layoutRaw.toLowerCase().includes("maximize");

  const updateButtonLayout = (next: {
    left?: boolean;
    minimize?: boolean;
    maximize?: boolean;
  }) => {
    const useLeft = next.left ?? isLeftPlacement;
    const min = next.minimize ?? hasMinimize;
    const max = next.maximize ?? hasMaximize;
    const buttons = useLeft
      ? ["close", ...(min ? ["minimize"] : []), ...(max ? ["maximize"] : [])]
      : [...(min ? ["minimize"] : []), ...(max ? ["maximize"] : []), "close"];
    const joined = buttons.join(",");
    updateSettings({
      windowButtonLayout: useLeft ? `${joined}:` : `:${joined}`,
    });
  };

  return (
    <GroupedForm>
      <GroupedFormSection>
        <GroupedFormGroup>
          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Theme")}</GroupedFormRowTitle>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Segmented
                value={activeInterfaceTheme}
                onChange={(theme) => updateSettings({ interfaceTheme: theme })}
                options={[
                  { id: "piloti", label: _("Piloti") },
                  { id: "adwaita", label: "Adwaita" },
                  { id: "cupertino", label: "Cupertino" },
                  ...themePlugins.map((p) => ({ id: p.id, label: p.name })),
                ]}
              />
            </GroupedFormRowControl>
          </GroupedFormRow>

          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Style")}</GroupedFormRowTitle>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Segmented
                value={settings.themeMode}
                onChange={(themeMode) => updateSettings({ themeMode })}
                options={[
                  { id: "system", label: _("Auto"), icon: <SunMoonIcon className="size-3.5" /> },
                  { id: "light", label: _("Light"), icon: <SunIcon className="size-3.5" /> },
                  { id: "dark", label: _("Dark"), icon: <MoonIcon className="size-3.5" /> },
                ]}
              />
            </GroupedFormRowControl>
          </GroupedFormRow>

          <GroupedFormRow className="flex-wrap gap-3 py-3.5">
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Accent Color")}</GroupedFormRowTitle>
            </GroupedFormRowLabel>
            <GroupedFormRowControl className="w-full sm:w-auto">
              <div className="flex max-w-full flex-wrap items-center justify-start gap-2 sm:max-w-[260px] sm:justify-end">
                <label
                  title={_("Custom Accent Color")}
                  aria-label={_("Custom Accent Color")}
                  style={{
                    background: settings.customAccentHex
                      ? settings.customAccentHex
                      : "conic-gradient(#ff3b30, #ff9500, #ffcc00, #28cd41, #007aff, #af52de, #ff2d55, #ff3b30)",
                  }}
                  className={cn(
                    "relative flex size-[18px] cursor-pointer items-center justify-center overflow-hidden rounded-full ring-1 ring-white/25 transition-transform hover:scale-110",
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
                        "flex size-[18px] items-center justify-center rounded-full ring-1 ring-white/25 transition-transform hover:scale-110",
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

          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("High Contrast")}</GroupedFormRowTitle>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Switch
                checked={settings.highContrast}
                onCheckedChange={(checked) =>
                  updateSettings({ highContrast: checked })
                }
              />
            </GroupedFormRowControl>
          </GroupedFormRow>
          <IconThemeRow />
          <AdvancedSection />
        </GroupedFormGroup>
      </GroupedFormSection>

      <GroupedFormSection>
        <GroupedFormSectionTitle>{_("Window Controls")}</GroupedFormSectionTitle>
        <GroupedFormGroup>
          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Minimize Button")}</GroupedFormRowTitle>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Switch
                checked={hasMinimize}
                onCheckedChange={(checked) =>
                  updateButtonLayout({ minimize: Boolean(checked) })
                }
              />
            </GroupedFormRowControl>
          </GroupedFormRow>

          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Maximize Button")}</GroupedFormRowTitle>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Switch
                checked={hasMaximize}
                onCheckedChange={(checked) =>
                  updateButtonLayout({ maximize: Boolean(checked) })
                }
              />
            </GroupedFormRowControl>
          </GroupedFormRow>

          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Window Menu")}</GroupedFormRowTitle>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Switch
                checked={settings.showWindowMenu}
                onCheckedChange={(checked) =>
                  updateSettings({ showWindowMenu: Boolean(checked) })
                }
              />
            </GroupedFormRowControl>
          </GroupedFormRow>

          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Button Placement")}</GroupedFormRowTitle>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Segmented
                value={isLeftPlacement ? "left" : "right"}
                onChange={(side) => updateButtonLayout({ left: side === "left" })}
                options={[
                  { id: "left", label: _("Left") },
                  { id: "right", label: _("Right") },
                ]}
              />
            </GroupedFormRowControl>
          </GroupedFormRow>
        </GroupedFormGroup>
      </GroupedFormSection>

      <GroupedFormSection>
        <GroupedFormSectionTitle>{_("Desktop")}</GroupedFormSectionTitle>
        <GroupedFormGroup>
          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Show Desktop Icons")}</GroupedFormRowTitle>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Switch
                checked={settings.desktopIconsEnabled}
                onCheckedChange={(checked) =>
                  updateSettings({ desktopIconsEnabled: Boolean(checked) })
                }
              />
            </GroupedFormRowControl>
          </GroupedFormRow>

          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Icon Alignment")}</GroupedFormRowTitle>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Segmented
                value={settings.desktopIconAlign ?? "left"}
                onChange={(desktopIconAlign) =>
                  updateSettings({ desktopIconAlign, desktopIconPositions: {} })
                }
                options={[
                  { id: "left", label: _("Left") },
                  { id: "right", label: _("Right") },
                ]}
              />
            </GroupedFormRowControl>
          </GroupedFormRow>

          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Open Files & Folders")}</GroupedFormRowTitle>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Segmented
                value={settings.fileActivationMode}
                onChange={(fileActivationMode) => updateSettings({ fileActivationMode })}
                options={[
                  { id: "single", label: _("Single Click") },
                  { id: "double", label: _("Double Click") },
                ]}
              />
            </GroupedFormRowControl>
          </GroupedFormRow>
        </GroupedFormGroup>
      </GroupedFormSection>

      <GroupedFormSection>
        <GroupedFormSectionTitle>{_("Effects")}</GroupedFormSectionTitle>
        <GroupedFormGroup>
          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Reduce Transparency")}</GroupedFormRowTitle>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Switch
                checked={!settings.moreTransparency}
                onCheckedChange={(checked) =>
                  updateSettings({ moreTransparency: !Boolean(checked) })
                }
              />
            </GroupedFormRowControl>
          </GroupedFormRow>

          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Reduce Motion")}</GroupedFormRowTitle>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Switch
                checked={settings.reduceMotion}
                onCheckedChange={(checked) =>
                  updateSettings({ reduceMotion: Boolean(checked) })
                }
              />
            </GroupedFormRowControl>
          </GroupedFormRow>

          <AnimationSpeedRow
            speed={settings.animationSpeed}
            disabled={settings.reduceMotion}
          />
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
const BUILTIN_ICON_THEMES = ["Piloti", "Adwaita"];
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
    () => [...new Set([...BUILTIN_ICON_THEMES, ...(installed?.icons ?? []), settings.iconTheme].filter(Boolean))],
    [installed, settings.iconTheme],
  );
  const icons = useThemeFolderIcons(names);
  return (
    <ThemeRow
      title={_("Icon Theme")}
      value={settings.iconTheme}
      names={names}
      icons={icons}
      allowDefault={false}
      onChange={(iconTheme) => updateSettings({ iconTheme: iconTheme || "Piloti" })}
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
            <ThemeHealthRow />
        </>)}
      </>
  );
}

/** Slow to fast; the middle is normal speed. */
const ANIMATION_SPEEDS: readonly number[] = [0.5, 0.75, 1, 1.5, 2];

function ThemeHealthRow() {
  const piloti = usePiloti();
  const { systemServices } = useCapabilities();
  const [checking, setChecking] = React.useState(false);
  const [installing, setInstalling] = React.useState(false);
  const [missing, setMissing] = React.useState<string[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const check = async () => {
    setChecking(true);
    setError(null);
    try {
      const res = await probeThemeHealth(piloti);
      setMissing(res.missing);
    } finally {
      setChecking(false);
    }
  };

  const fix = async () => {
    if (!missing || missing.length === 0) return;
    setInstalling(true);
    setError(null);
    try {
      const err = await installMissingThemePackages(piloti, missing);
      if (err) setError(err);
      const res = await probeThemeHealth(piloti);
      setMissing(res.missing);
    } finally {
      setInstalling(false);
    }
  };

  return (
    <GroupedFormRow>
      <GroupedFormRowLabel>
        <GroupedFormRowTitle>{_("Theme Packages")}</GroupedFormRowTitle>
        <GroupedFormRowDescription>
          {missing === null
            ? _("Check for Qt, Adwaita, and X11 theme packages.")
            : missing.length === 0
              ? _("All theme packages are installed.")
              : `${_("Missing:")} ${missing.join(", ")}`}
        </GroupedFormRowDescription>
        {error && <GroupedFormRowError>{error}</GroupedFormRowError>}
      </GroupedFormRowLabel>
      <GroupedFormRowControl className="flex items-center gap-2">
        {missing && missing.length > 0 && systemServices && (
          <Button size="sm" disabled={installing} onClick={() => void fix()}>
            {installing ? _("Installing…") : _("Fix Themes")}
          </Button>
        )}
        <Button size="sm" variant="secondary" disabled={checking || installing} onClick={() => void check()}>
          {checking ? _("Checking…") : _("Check")}
        </Button>
      </GroupedFormRowControl>
    </GroupedFormRow>
  );
}

function AnimationSpeedRow({ speed, disabled }: { speed: number; disabled: boolean }) {
  const updateSettings = useUpdateSettings();
  const distance = (index: number) => Math.abs((ANIMATION_SPEEDS[index] ?? 1) - speed);
  const nearest = ANIMATION_SPEEDS.reduce<number>(
    (best, _value, index) => (distance(index) < distance(best) ? index : best),
    2,
  );
  const [dragged, setDragged] = React.useState<number>();
  const index = dragged ?? nearest;
  const first = (value: number | readonly number[]) => (typeof value === "number" ? value : value[0]);
  return (
    <GroupedFormRow>
      <GroupedFormRowLabel>
        <GroupedFormRowTitle className={cn(disabled && "opacity-45")}>
          {_("Animation Speed")}
        </GroupedFormRowTitle>
      </GroupedFormRowLabel>
      <GroupedFormRowControl className="gap-2">
        <GroupedFormRowDescription>{_("Slow")}</GroupedFormRowDescription>
        <div className="w-32">
          <Slider
            aria-label={_("Animation Speed")}
            disabled={disabled}
            min={0}
            max={ANIMATION_SPEEDS.length - 1}
            step={1}
            value={[index]}
            onValueChange={(value) => setDragged(first(value))}
            onValueCommitted={(value) => {
              setDragged(undefined);
              updateSettings({ animationSpeed: ANIMATION_SPEEDS[first(value)] ?? 1 });
            }}
          />
        </div>
        <GroupedFormRowDescription>{_("Fast")}</GroupedFormRowDescription>
      </GroupedFormRowControl>
    </GroupedFormRow>
  );
}
