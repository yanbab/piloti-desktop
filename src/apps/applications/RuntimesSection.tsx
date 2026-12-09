/** Under Installed: the runtimes apps run on, and how many use each. */
import * as React from "react";
import { _ } from "@/core/util/i18n";
import { listFlatpakRuntimes, type FlatpakRuntime } from "@/platform/shared/flatpak";
import { usePiloti } from "@/platform/shared/piloti";
import { useCapabilities } from "@/ui/hooks/use-capabilities";

const DEMO_RUNTIMES: FlatpakRuntime[] = [
  { ref: "org.freedesktop.Platform/x86_64/24.08", name: "Freedesktop Platform", description: "Runtime platform for applications", version: "24.08", size: "612 MB", apps: 2 },
  { ref: "org.gnome.Platform/x86_64/47", name: "GNOME Application Platform", description: "Shared libraries for GNOME apps", version: "47", size: "1.1 GB", apps: 1 },
  { ref: "org.freedesktop.Platform.GL.default/x86_64/24.08", name: "Mesa", description: "Mesa OpenGL drivers", version: "24.08", size: "448 MB", apps: 0 },
];

/** `installed` is read again after each install or removal: so are the runtimes. */
export function RuntimesSection({ query, installed }: { query: string; installed: unknown }) {
  const piloti = usePiloti();
  const { systemServices } = useCapabilities();
  const [runtimes, setRuntimes] = React.useState<FlatpakRuntime[]>(systemServices ? [] : DEMO_RUNTIMES);

  React.useEffect(() => {
    if (!systemServices) return;
    let live = true;
    void listFlatpakRuntimes(piloti).then((next) => live && setRuntimes(next));
    return () => {
      live = false;
    };
  }, [piloti, systemServices, installed]);

  const needle = query.trim().toLowerCase();
  const shown = runtimes.filter((r) => !needle || `${r.name} ${r.ref}`.toLowerCase().includes(needle));
  if (shown.length === 0) return null;
  return (
    <section className="piloti-apps-section">
      <div className="piloti-apps-section-header">
        <h2 className="piloti-apps-section-title">{_("Runtimes")}</h2>
      </div>
      <div className="piloti-apps-list">
        {shown.map((runtime) => (
          <div key={runtime.ref} className="piloti-apps-runtime-row" title={runtime.ref}>
            <div className="min-w-0 flex-1">
              <div className="piloti-apps-row-title">{runtime.name}</div>
              {runtime.description && <p className="piloti-apps-row-subtitle">{runtime.description}</p>}
            </div>
            <span className="piloti-apps-runtime-meta">
              {runtime.apps === 1 ? _("Used by 1 app") : _("Used by %d apps", runtime.apps)}
            </span>
            <span className="piloti-apps-runtime-meta w-16">{runtime.version}</span>
            <span className="piloti-apps-runtime-meta w-16">{runtime.size}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
