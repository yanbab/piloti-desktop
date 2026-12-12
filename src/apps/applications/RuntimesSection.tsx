/** Under Installed: the runtimes apps run on, and how many use each. */
import * as React from "react";
import type { PackageRuntime } from "@/core/ports/package-source";
import { _ } from "@/core/util/i18n";
import type { SourceState } from "./use-sources";

/** `installed` is read again after each install or removal: so are the runtimes. */
export function RuntimesSection({ query, state }: { query: string; state: SourceState }) {
  const { source, installed } = state;
  const [runtimes, setRuntimes] = React.useState<PackageRuntime[]>([]);

  React.useEffect(() => {
    let live = true;
    void source.listRuntimes?.().then((next) => live && setRuntimes(next));
    return () => {
      live = false;
    };
  }, [source, installed]);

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
