/**
 * The page of a source whose packages are listed one by one (Debian): what is
 * installed, and with a search what could be. Applications first; libraries and
 * the rest behind the filter.
 */
import * as React from "react";
import { PackageList, type ActivityOf, type PackageActions } from "@/apps/applications/PackageRow";
import { mergeSearch, sortByName } from "@/core/packages/match";
import type { PackageEntry } from "@/core/ports/package-source";
import { _ } from "@/core/util/i18n";
import { Button } from "@/ui/components/ui/button";
import { EmptyState } from "@/ui/components/ui/empty-state";
import { Segmented } from "@/ui/components/ui/segmented";
import { PackageIcon } from "@/ui/components/ui/symbols";
import type { SourceState } from "./use-sources";

export type KindFilter = "app" | "all";

/** A search that is not finished, finished, or failed. */
function useSearch({ source }: SourceState, query: string, installed: readonly PackageEntry[]) {
  const [found, setFound] = React.useState<{ query: string; entries: PackageEntry[] }>({ query: "", entries: [] });
  const wanted = query.trim();
  React.useEffect(() => {
    if (!wanted) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      source.search(wanted, controller.signal).then(
        (entries) => !controller.signal.aborted && setFound({ query: wanted, entries }),
        () => !controller.signal.aborted && setFound({ query: wanted, entries: [] }),
      );
    }, 240);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
    // `installed`: what was found may have been installed or removed since.
  }, [source, wanted, installed]);
  return { found: wanted ? found.entries : [], searching: wanted !== "" && found.query !== wanted };
}

export function SourcePage({
  state,
  query,
  kind,
  onKindChange,
  onRepair,
  ...list
}: {
  state: SourceState;
  query: string;
  kind: KindFilter;
  onKindChange: (kind: KindFilter) => void;
  onRepair: () => void;
  scrollRef: React.RefObject<HTMLElement | null>;
  selectedKey: string | null;
  activityOf: ActivityOf;
  hasUpdate: (entry: PackageEntry) => boolean;
  iconOf: (entry: PackageEntry) => string | undefined;
  actions: PackageActions;
}) {
  const { availability, installed, source } = state;
  const { found, searching } = useSearch(state, query, installed);
  const all = React.useMemo(
    () => (query.trim() ? mergeSearch(installed, found, query) : sortByName(installed)),
    [found, installed, query],
  );
  const apps = React.useMemo(() => all.filter((entry) => entry.kind === "app"), [all]);
  const shown = source.can.libraries && kind === "app" ? apps : all;
  const loading = searching || (!query.trim() && installed.length === 0 && (!availability || availability.available));

  return (
    <>
      {availability?.interrupted && <RepairNotice onRepair={onRepair} />}
      {source.can.libraries && (
        <div className="flex items-center justify-between gap-3">
          <Segmented<KindFilter>
            value={kind}
            onChange={onKindChange}
            options={[
              { id: "app", label: _("Applications") },
              { id: "all", label: _("All Packages") },
            ]}
          />
          <span className="piloti-apps-runtime-meta">
            {searching ? _("Searching…") : [
              shown.length === 1 ? _("1 package") : _("%d packages", shown.length),
              query.trim() ? null : _("type to find others"),
            ]
              .filter(Boolean)
              .join(", ")}
          </span>
        </div>
      )}
      {shown.length > 0 ? (
        <PackageList entries={shown} {...list} />
      ) : loading ? (
        <EmptyState icon={<PackageIcon />} title={searching ? _("Searching…") : _("Loading…")} />
      ) : (
        <EmptyState
          icon={<PackageIcon />}
          title={all.length > 0 ? _("No applications found") : _("No packages found")}
          description={all.length > 0 ? _("Libraries, data or tools match.") : undefined}
          action={
            all.length > 0 ? (
              <Button type="button" variant="secondary" onClick={() => onKindChange("all")}>
                {_("Show all packages")}
              </Button>
            ) : undefined
          }
        />
      )}
    </>
  );
}

export function RepairNotice({ onRepair }: { onRepair: () => void }) {
  return (
    <div role="alert" className="piloti-apps-updates-banner">
      <div className="min-w-0">
        <div className="piloti-apps-row-title">{_("An installation was interrupted")}</div>
        <p className="piloti-apps-row-subtitle">{_("Nothing can be installed until it is finished.")}</p>
      </div>
      <Button type="button" size="sm" onClick={onRepair}>
        {_("Repair")}
      </Button>
    </div>
  );
}
