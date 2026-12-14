import * as React from "react";
import { useCapabilities } from "@/ui/hooks/use-capabilities";
import { Popover } from "@base-ui/react/popover";
import { ChevronsUpDownIcon } from "lucide-react";
import { CheckIcon, SearchIcon } from "@/ui/components/ui/symbols";
import { usePiloti } from "@/platform/shared/piloti";
import {
  GroupedForm,
  GroupedFormGroup,
  GroupedFormRow,
  GroupedFormRowControl,
  GroupedFormRowDescription,
  GroupedFormRowLabel,
  GroupedFormRowTitle,
  GroupedFormSection,
  GroupedFormSectionTitle,
} from "@/ui/components/ui/grouped-form";
import { Input } from "@/ui/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/ui/components/ui/select";
import { Slider } from "@/ui/components/ui/slider";
import { useDesktopSettings, useUpdateSettings } from "@/ui/context/DesktopStateContext";
import type { CssFontStyle } from "@/ui/context/SettingsContext";
import type { GtkFontAntialiasing, GtkFontHinting, GtkFontRgbaOrder } from "@/core/config/desktop-settings";
import { listInstalledFontFamilies } from "@/platform/shared/system-commands";
import { _ } from "@/core/util/i18n";
import { cn } from "@/core/util/utils";

const SANS_PRESETS = [
  "Adwaita Sans",
  "Cantarell",
  "Inter",
  "Noto Sans",
  "Ubuntu",
  "Liberation Sans",
  "DejaVu Sans",
  "system-ui",
] as const;

const MONO_PRESETS = [
  "Adwaita Mono",
  "JetBrains Mono",
  "Source Code Pro",
  "DejaVu Sans Mono",
  "monospace",
] as const;

const FONT_STYLE_OPTIONS: Array<{ value: CssFontStyle; label: string }> = [
  { value: "light", label: "Light" },
  { value: "regular", label: "Regular" },
  { value: "medium", label: "Medium" },
  { value: "semibold", label: "Semibold" },
  { value: "italic", label: "Italic" },
];

/** Names that only CSS knows: other apps keep their family when one is picked. */
const CSS_ONLY_FAMILIES = new Set(["system-ui"]);

/** `Adwaita Sans 10` with another family: the size stays. */
function withFontFamily(gnomeFont: string, family: string): string {
  const size = /\s(\d+(?:\.\d+)?)$/.exec(gnomeFont.trim())?.[1] ?? "10";
  return `${family} ${size}`;
}

const SMOOTHING_OPTIONS: Array<{ value: GtkFontAntialiasing; label: string }> = [
  { value: "grayscale", label: "Grayscale" },
  { value: "rgba", label: "Subpixel (LCD)" },
  { value: "none", label: "None" },
];

const HINTING_OPTIONS: Array<{ value: GtkFontHinting; label: string }> = [
  { value: "none", label: "None" },
  { value: "slight", label: "Slight" },
  { value: "medium", label: "Medium" },
  { value: "full", label: "Full" },
];

const RGBA_ORDER_OPTIONS: Array<{ value: GtkFontRgbaOrder; label: string }> = [
  { value: "rgb", label: "RGB" },
  { value: "bgr", label: "BGR" },
  { value: "vrgb", label: "Vertical RGB" },
  { value: "vbgr", label: "Vertical BGR" },
];

function ChoiceRow<T extends string>({
  title,
  description,
  value,
  options,
  onChange,
}: {
  title: string;
  description?: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
}) {
  const items = options.map((opt) => ({ value: opt.value, label: _(opt.label) }));
  return (
    <GroupedFormRow>
      <GroupedFormRowLabel>
        <GroupedFormRowTitle>{title}</GroupedFormRowTitle>
        {description && <GroupedFormRowDescription>{description}</GroupedFormRowDescription>}
      </GroupedFormRowLabel>
      <GroupedFormRowControl>
        <Select
          value={value}
          items={items}
          onValueChange={(val) => {
            const picked = options.find((opt) => opt.value === val);
            if (picked) onChange(picked.value);
          }}
        >
          <SelectTrigger variant="borderless">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {items.map((opt) => (
              <SelectItem key={opt.value} value={opt.value}>
                {opt.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </GroupedFormRowControl>
    </GroupedFormRow>
  );
}

/**
 * How GTK, Qt, Chromium and Electron apps draw text. The theme engine writes
 * it to fontconfig, GTK's settings.ini and GNOME's keys (`core/theme/`).
 */
function AppTextRenderingSection() {
  const settings = useDesktopSettings(["gtkFontAntialiasing", "gtkFontHinting", "gtkFontRgbaOrder"]);
  const updateSettings = useUpdateSettings();
  return (
    <GroupedFormSection>
      <GroupedFormSectionTitle>{_("Text in Apps")}</GroupedFormSectionTitle>
      <GroupedFormGroup>
        <ChoiceRow
          title={_("Smoothing")}
          description={_("Subpixel is sharper on most LCD screens at 100%, but GTK 4 apps stay in grayscale.")}
          value={settings.gtkFontAntialiasing}
          options={SMOOTHING_OPTIONS}
          onChange={(gtkFontAntialiasing) => updateSettings({ gtkFontAntialiasing })}
        />
        <ChoiceRow
          title={_("Hinting")}
          description={_("Fits letters to the pixel grid. Slight keeps their shapes.")}
          value={settings.gtkFontHinting}
          options={HINTING_OPTIONS}
          onChange={(gtkFontHinting) => updateSettings({ gtkFontHinting })}
        />
        {settings.gtkFontAntialiasing === "rgba" && (
          <ChoiceRow
            title={_("Subpixel Order")}
            value={settings.gtkFontRgbaOrder}
            options={RGBA_ORDER_OPTIONS}
            onChange={(gtkFontRgbaOrder) => updateSettings({ gtkFontRgbaOrder })}
          />
        )}
      </GroupedFormGroup>
    </GroupedFormSection>
  );
}

type RenderingStylePreset = "default" | "subpixel" | "geometric" | "darkened";

const RENDERING_STYLE_OPTIONS: Array<{
  value: RenderingStylePreset;
  label: string;
}> = [
    { value: "default", label: "Default (Antialiased)" },
    { value: "subpixel", label: "Subpixel (LCD)" },
    { value: "geometric", label: "Geometric Precision" },
    { value: "darkened", label: "Darkened" },
  ];

function inferRenderingStyle(settings: {
  cssFontSmoothing: string;
  cssTextRendering: string;
  cssTextStrokePx: number;
}): RenderingStylePreset {
  if (settings.cssTextStrokePx > 0) return "darkened";
  if (settings.cssFontSmoothing === "subpixel-antialiased") return "subpixel";
  if (settings.cssTextRendering === "geometricPrecision") return "geometric";
  return "default";
}

interface FontPopoverSelectorProps {
  value: string;
  fonts: string[];
  summary: string;
  onSelectFont: (family: string) => void;
  fontStyle?: CssFontStyle;
  onChangeStyle?: (style: CssFontStyle) => void;
}

/** The text size of every font, applied when the knob is let go: applying it
 *  while dragging would resize the slider under the pointer. */
function FontSizeRow() {
  const { fontScale } = useDesktopSettings(["fontScale"]);
  const updateSettings = useUpdateSettings();
  const [dragged, setDragged] = React.useState<number>();
  const scale = dragged ?? fontScale;
  const first = (value: number | readonly number[]) => (typeof value === "number" ? value : value[0]);
  return (
    <GroupedFormRow>
      <GroupedFormRowLabel>
        <GroupedFormRowTitle>{_("Size")}</GroupedFormRowTitle>
      </GroupedFormRowLabel>
      <GroupedFormRowControl>
        <span className="text-ui-small tabular-nums text-ui-label-secondary">
          {Math.round(13 * scale)}px ({Math.round(scale * 100)}%)
        </span>
        <div className="w-40">
          <Slider
            aria-label={_("Size")}
            min={0.85}
            max={1.35}
            step={0.05}
            value={[scale]}
            onValueChange={(value) => setDragged(first(value))}
            onValueCommitted={(value) => {
              setDragged(undefined);
              updateSettings({ fontScale: first(value) });
            }}
          />
        </div>
      </GroupedFormRowControl>
    </GroupedFormRow>
  );
}

function FontPopoverSelector({
  value,
  fonts,
  summary,
  onSelectFont,
  fontStyle,
  onChangeStyle,
}: FontPopoverSelectorProps) {
  const [open, setOpen] = React.useState(false);
  const [search, setSearch] = React.useState("");

  const filteredFonts = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = q
      ? fonts.filter((f) => f.toLowerCase().includes(q))
      : fonts;
    if (value && !list.includes(value) && (!q || value.toLowerCase().includes(q))) {
      return [value, ...list];
    }
    return list;
  }, [fonts, search, value]);

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setSearch("");
      }}
    >
      <Popover.Trigger data-slot="select-trigger" className="inline-flex h-7 max-w-[260px] items-center gap-1.5 rounded-ui-control px-2.5 text-ui-body font-medium text-ui-label transition-colors hover-fill:bg-black/6 focus-visible:outline-none dark:hover-fill:bg-white/10">
        <span className="truncate">{summary}</span>
        <ChevronsUpDownIcon className="size-3.5 shrink-0 text-ui-label-secondary" />
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Positioner side="bottom" align="end" sideOffset={6} className="z-50">
          <Popover.Popup className="w-72 overflow-hidden rounded-ui-box p-2 text-ui-label shadow-ui-menu ui-material-menu outline-none">
            <div className="relative mb-2">
              <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ui-label-tertiary" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape" && search.length > 0) {
                    e.preventDefault();
                    e.stopPropagation();
                    setSearch("");
                  }
                }}
                placeholder={_("Search fonts…")}
                className="h-7 pl-8 text-ui-body"
              />
            </div>

            <div className="max-h-52 overflow-y-auto pr-0.5">
              {filteredFonts.length === 0 ? (
                <div className="px-2 py-4 text-center text-ui-body text-ui-label-secondary">
                  {_("No matching fonts")}
                </div>
              ) : (
                filteredFonts.map((family) => {
                  const selected = value === family;
                  return (
                    <button
                      key={family}
                      type="button"
                      onClick={() => onSelectFont(family)}
                      className={cn(
                        "flex w-full items-center justify-between gap-2 rounded-ui-control px-2.5 py-1.5 text-left text-ui-body transition-colors",
                        selected
                          ? "bg-ui-accent/15 font-medium text-ui-label"
                          : "hover-fill:bg-black/6 dark:hover-fill:bg-white/8",
                      )}
                    >
                      <span className="truncate">{family}</span>
                      {selected && (
                        <CheckIcon className="size-3.5 shrink-0 text-ui-accent" />
                      )}
                    </button>
                  );
                })
              )}
            </div>

            {fontStyle !== undefined && onChangeStyle && (
              <div className="mt-2 border-t border-ui-separator pt-2">
                <div className="mb-1.5 text-ui-small text-ui-label-secondary">
                  {_("Style")}
                </div>
                <div className="flex flex-wrap gap-1">
                  {FONT_STYLE_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onChangeStyle(opt.value)}
                      className={cn(
                        "rounded-ui-control px-2 py-0.5 text-ui-small font-medium transition-colors",
                        fontStyle === opt.value
                          ? "bg-ui-accent text-white"
                          : "bg-black/6 text-ui-label-secondary hover-fill:text-ui-label dark:bg-white/8",
                      )}
                    >
                      {_(opt.label)}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function FontsPane() {
  const piloti = usePiloti();
  const settings = useDesktopSettings(["cssFontSmoothing", "cssTextRendering", "cssTextStrokePx", "fontMonoFamily", "fontSansFamily", "fontSansStyle", "fontScale", "gtkFontName", "gtkMonospaceFontName"]);
  const updateSettings = useUpdateSettings();
  const { systemServices } = useCapabilities();
  const [installedFonts, setInstalledFonts] = React.useState<string[]>([]);

  React.useEffect(() => {
    if (!systemServices) return;
    let cancelled = false;
    void listInstalledFontFamilies(piloti).then((fonts) => {
      if (!cancelled && fonts.length > 0) {
        setInstalledFonts(fonts);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [piloti, systemServices]);

  const sansFonts = React.useMemo(() => {
    const set = new Set<string>([...SANS_PRESETS, ...installedFonts]);
    return Array.from(set);
  }, [installedFonts]);

  const monoFonts = React.useMemo(() => {
    const set = new Set<string>([...MONO_PRESETS, ...installedFonts]);
    return Array.from(set);
  }, [installedFonts]);

  const renderingPreset = inferRenderingStyle(settings);

  const applyRenderingPreset = (preset: RenderingStylePreset) => {
    if (preset === "default") {
      updateSettings({
        cssFontSmoothing: "antialiased",
        cssTextRendering: "auto",
        cssFontOpticalSizing: "auto",
        cssFontKerning: "auto",
        cssFontSynthesis: "auto",
        cssLetterSpacingEm: 0,
        cssTextStrokePx: 0,
      });
    } else if (preset === "subpixel") {
      updateSettings({
        cssFontSmoothing: "subpixel-antialiased",
        cssTextRendering: "optimizeLegibility",
        cssFontOpticalSizing: "auto",
        cssFontKerning: "normal",
        cssFontSynthesis: "auto",
        cssLetterSpacingEm: 0,
        cssTextStrokePx: 0,
      });
    } else if (preset === "geometric") {
      updateSettings({
        cssFontSmoothing: "antialiased",
        cssTextRendering: "geometricPrecision",
        cssFontOpticalSizing: "auto",
        cssFontKerning: "normal",
        cssFontSynthesis: "none",
        cssLetterSpacingEm: 0,
        cssTextStrokePx: 0,
      });
    } else {
      updateSettings({
        cssFontSmoothing: "antialiased",
        cssTextRendering: "optimizeLegibility",
        cssFontOpticalSizing: "auto",
        cssFontKerning: "normal",
        cssFontSynthesis: "auto",
        cssLetterSpacingEm: 0.005,
        cssTextStrokePx: 0.15,
      });
    }
  };

  const styleLabel = _(
    FONT_STYLE_OPTIONS.find((o) => o.value === settings.fontSansStyle)?.label ??
      "Regular"
  );

  const translatedRenderingOptions = RENDERING_STYLE_OPTIONS.map((opt) => ({
    value: opt.value,
    label: _(opt.label),
  }));

  return (
    <GroupedForm>
      <GroupedFormSection>
        <GroupedFormGroup>
          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Interface Font")}</GroupedFormRowTitle>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <FontPopoverSelector
                value={settings.fontSansFamily}
                fonts={sansFonts}
                summary={`${settings.fontSansFamily} · ${Math.round(13 * settings.fontScale)}px · ${styleLabel}`}
                onSelectFont={(fontSansFamily) =>
                  // Other apps (GTK, Qt) get the same family.
                  updateSettings(
                    CSS_ONLY_FAMILIES.has(fontSansFamily)
                      ? { fontSansFamily }
                      : { fontSansFamily, gtkFontName: withFontFamily(settings.gtkFontName, fontSansFamily) },
                  )
                }
                fontStyle={settings.fontSansStyle}
                onChangeStyle={(fontSansStyle) =>
                  updateSettings({ fontSansStyle })
                }
              />
            </GroupedFormRowControl>
          </GroupedFormRow>

          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Monospace Font")}</GroupedFormRowTitle>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <FontPopoverSelector
                value={settings.fontMonoFamily}
                fonts={monoFonts}
                summary={`${settings.fontMonoFamily} · ${Math.round(13 * settings.fontScale)}px`}
                onSelectFont={(fontMonoFamily) =>
                  updateSettings({
                    fontMonoFamily,
                    gtkMonospaceFontName: withFontFamily(settings.gtkMonospaceFontName, fontMonoFamily),
                  })
                }
              />
            </GroupedFormRowControl>
          </GroupedFormRow>

          <FontSizeRow />

          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Rendering")}</GroupedFormRowTitle>
            </GroupedFormRowLabel>
            <GroupedFormRowControl>
              <Select
                value={renderingPreset}
                items={translatedRenderingOptions}
                onValueChange={(val) => {
                  if (
                    val === "default" ||
                    val === "subpixel" ||
                    val === "geometric" ||
                    val === "darkened"
                  ) {
                    applyRenderingPreset(val);
                  }
                }}
              >
                <SelectTrigger variant="borderless">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {translatedRenderingOptions.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </GroupedFormRowControl>
          </GroupedFormRow>
        </GroupedFormGroup>
      </GroupedFormSection>
      <AppTextRenderingSection />
    </GroupedForm>
  );
}
