/** Updates: each source's, with what is wrong when they could not be read. */
import * as React from "react";
import { PackageIconBox } from "@/apps/applications/FeaturedBanner";
import { RepairNotice } from "@/apps/applications/SourcePage";
import type { PackageEntry, PackageUpdate } from "@/core/ports/package-source";
import { _ } from "@/core/util/i18n";
import { Button } from "@/ui/components/ui/button";
import { ChevronDownIcon, ChevronRightIcon, RefreshCwIcon } from "@/ui/components/ui/symbols";
import { packageKey } from "./data";
import type { ActivityOf } from "./PackageRow";
import type { SourceState } from "./use-sources";

export interface UpdatesPageProps {
  states: readonly SourceState[];
  selectedKey: string | null;
  activityOf: ActivityOf;
  /** What a list knows of an updated package: its name, icon, present version. */
  entryOf: (state: SourceState, update: PackageUpdate) => PackageEntry;
  iconOf: (entry: PackageEntry) => string | undefined;
  busy: (state: SourceState) => boolean;
  onSelect: (entry: PackageEntry) => void;
  onCheck: (state: SourceState) => void;
  /** `offline`: installed when the computer next starts. */
  onUpdateAll: (state: SourceState, offline?: boolean) => void;
  onCancelOffline: (state: SourceState) => void;
  onRestart: () => void;
  onUpdate: (entry: PackageEntry) => void;
  onRepair: (state: SourceState) => void;
}

export function UpdatesPage({ states, ...props }: UpdatesPageProps) {
  return (
    <section className="piloti-apps-section">
      {states
        .filter((state) => state.availability?.available)
        .map((state) => (
          <SourceUpdates key={state.source.id} state={state} {...props} />
        ))}
    </section>
  );
}

function SourceUpdates({
  state,
  selectedKey,
  activityOf,
  entryOf,
  iconOf,
  busy,
  onSelect,
  onCheck,
  onUpdateAll,
  onUpdate,
  onRepair,
  onCancelOffline,
  onRestart,
}: Omit<UpdatesPageProps, "states"> & { state: SourceState }) {
  const { source, updates, updatesError, availability } = state;
  // Applications by name; a system's packages are a long list that says little.
  const [open, setOpen] = React.useState(!source.can.libraries);
  const working = busy(state);
  return (
    <>
      {availability?.interrupted && <RepairNotice onRepair={() => onRepair(state)} />}
      {availability?.offlinePending && (
        <div role="status" className="piloti-apps-updates-banner">
          <div className="min-w-0">
            <div className="piloti-apps-row-title">{_("Updates will be installed at the next restart")}</div>
            <p className="piloti-apps-row-subtitle">
              {_("They are installed before the desktop starts, then the computer restarts again.")}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button type="button" size="sm" variant="secondary" disabled={working} onClick={() => onCancelOffline(state)}>
              {_("Cancel")}
            </Button>
            <Button type="button" size="sm" disabled={working} onClick={onRestart}>
              {_("Restart Now")}
            </Button>
          </div>
        </div>
      )}
      <div className="piloti-apps-updates-banner">
        <div className="flex min-w-0 items-center gap-2">
          {updates.length > 0 && (
            <button
              type="button"
              aria-expanded={open}
              aria-label={open ? _("Collapse") : _("Expand")}
              onClick={(e) => {
                e.stopPropagation();
                setOpen((prev) => !prev);
              }}
              className="piloti-apps-icon-btn shrink-0"
            >
              {open ? <ChevronDownIcon className="size-4" /> : <ChevronRightIcon className="size-4" />}
            </button>
          )}
          <div className="min-w-0">
            <div className="piloti-apps-row-title">
              {updatesError
                ? _("Updates could not be checked")
                : updates.length === 0
                  ? _("Up to date")
                  : updates.length === 1
                    ? _("1 update available")
                    : _("%d updates available", updates.length)}
            </div>
            <p className="piloti-apps-row-subtitle" title={updatesError ?? undefined}>
              {updatesError ?? `${_(source.title)} (${source.name})`}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button type="button" size="sm" variant="secondary" disabled={working} onClick={() => onCheck(state)}>
            <RefreshCwIcon className="mr-1.5 size-3.5" />
            {_("Check")}
          </Button>
          {updates.length > 0 && source.can.offlineUpdates && !availability?.offlinePending && (
            <>
              <Button type="button" size="sm" variant="secondary" disabled={working} onClick={() => onUpdateAll(state)}>
                {_("Update Now")}
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={working}
                title={_("Installed before the desktop starts: nothing in use is replaced while it runs.")}
                onClick={() => onUpdateAll(state, true)}
              >
                {_("Update at Restart")}
              </Button>
            </>
          )}
          {updates.length > 0 && !source.can.offlineUpdates && (
            <Button type="button" size="sm" disabled={working} onClick={() => onUpdateAll(state)}>
              {_("Update All")}
            </Button>
          )}
        </div>
      </div>

      {open && updates.length > 0 && (
        <div className="piloti-apps-list">
          {updates.map((update) => {
            const entry = entryOf(state, update);
            const key = packageKey(source.id, update.id);
            const from = update.currentVersion ?? entry.version;
            const activity = activityOf(entry);
            return (
              <div
                key={key}
                role="button"
                tabIndex={0}
                data-selected={selectedKey === key ? "true" : undefined}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelect(entry);
                }}
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
                  e.preventDefault();
                  onSelect(entry);
                }}
                className="piloti-apps-row"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <PackageIconBox url={iconOf(entry)} title={update.name} className="size-10" />
                  <div className="min-w-0">
                    <div className="piloti-apps-row-title">{entry.name}</div>
                    <p className="piloti-apps-row-subtitle">
                      {update.version
                        ? from && from !== update.version
                          ? `${from} → ${update.version}`
                          : update.version
                        : update.id}
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={working || Boolean(activity)}
                  onClick={(e) => {
                    e.stopPropagation();
                    onUpdate(entry);
                  }}
                >
                  {activity ?? _("Update")}
                </Button>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
