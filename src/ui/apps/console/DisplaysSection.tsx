import { useDisplays } from "@domicile-desktop/react/displays";
import { MonitorIcon } from "@/ui/components/ui/symbols";
import { useDesktopSettings } from "@/ui/context/DesktopStateContext";
import { _ } from "@/core/util/i18n";

import { InspectorJsonCard } from "@/ui/apps/console/InspectorJsonCard";

export function DisplaysSection() {
  const displays = useDisplays() ?? [];
  const settings = useDesktopSettings(["themeMode"]);
  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-ui-box bg-ui-group">
        <div className="flex items-center justify-between border-b border-ui-separator px-3.5 py-2">
          <span className="text-ui-body font-semibold text-ui-label">
            {_("Displays")}
          </span>
          <span className="rounded-full bg-black/6 px-2 py-0.5 text-ui-caption font-medium text-ui-label-secondary dark:bg-white/10">
            {displays.length}
          </span>
        </div>
        {displays.length === 0 ? (
          <div className="px-3.5 py-6 text-center text-ui-body text-ui-label-tertiary">
            {_("No displays reported.")}
          </div>
        ) : (
          <div className="divide-y divide-ui-separator">
            {displays.map((d, idx) => {
              const rec = d as unknown as Record<string, unknown>;
              const x = rec.x ?? 0;
              const y = rec.y ?? 0;
              const w = rec.width ?? "—";
              const h = rec.height ?? "—";
              const name = String(rec.name ?? rec.model ?? rec.id ?? `Display ${idx + 1}`);
              return (
                <div
                  key={String(rec.id ?? idx)}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <MonitorIcon className="size-4 shrink-0 text-ui-label-secondary" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-ui-body font-semibold text-ui-label">
                          {name}
                        </span>
                        {Boolean(rec.primary) && (
                          <span className="rounded-full bg-ui-accent/15 px-1.5 py-0.5 text-ui-caption font-medium text-ui-accent">
                            {_("Primary")}
                          </span>
                        )}
                      </div>
                      <div className="font-mono text-ui-small text-ui-label-tertiary">
                        {String(w)}×{String(h)} @ {String(x)},{String(y)} · {String(rec.scale ?? 1)}×
                      </div>
                    </div>
                  </div>
                  <span className="shrink-0 font-mono text-ui-small text-ui-label-tertiary">
                    {String(rec.id ?? "—")}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
      {displays.length > 0 && (
        <InspectorJsonCard
          title={_("Display Descriptors")}
          data={displays}
          themeMode={settings.themeMode}
        />
      )}
    </div>
  );
}
