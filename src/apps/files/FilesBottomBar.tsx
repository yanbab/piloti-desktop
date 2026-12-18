/** Item count and zoom, under the files. */
import { _ } from "@/core/util/i18n";
import { Slider } from "@/ui/components/ui/slider";

export function FilesBottomBar({
  text,
  zoom,
  maxZoom,
  zoomDisabled,
  onZoom,
}: {
  text: string | null;
  zoom: number;
  maxZoom: number;
  zoomDisabled: boolean;
  onZoom: (zoom: number) => void;
}) {
  return (
    <div
      data-slot="files-bottom-bar"
      data-window-no-drag
      className="flex h-6.5 shrink-0 items-center justify-between gap-3 border-t border-ui-separator bg-black/3 px-2.5 dark:bg-white/4"
    >
      <span data-testid="files-status-pill" className="min-w-0 truncate text-ui-small text-ui-label-secondary">
        {text}
      </span>
      <div className="w-17 shrink-0">
        <Slider
          aria-label={_("Zoom")}
          disabled={zoomDisabled}
          size="sm"
          min={0}
          max={maxZoom}
          step={1}
          value={[zoom]}
          onValueChange={(value) => {
            const next = Array.isArray(value) ? value[0] : value;
            if (typeof next === "number") onZoom(Math.max(0, Math.min(maxZoom, next)));
          }}
        />
      </div>
    </div>
  );
}
