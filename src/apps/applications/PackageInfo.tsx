/** The info pane about a package: what its source says of it, and what can be done. */
import * as React from "react";
import { ExternalLinkIcon, Loader2Icon } from "lucide-react";
import { PackageIconBox } from "@/apps/applications/FeaturedBanner";
import { InstallButton } from "@/apps/applications/InstallButton";
import { canOpen, installedTarget, type PackageActions } from "@/apps/applications/PackageRow";
import type { PackageDetails, PackageEntry, PackageSource, PackageUpdate } from "@/core/ports/package-source";
import type { FlatpakPermissionsState } from "@/core/system/flatpak-permissions";
import {
  getAppSecurityPrefs,
  readAppPermissionsMap,
  writeAppPermissionsMap,
  type AppPermissionsMap,
} from "@/core/system/app-permissions";
import { _ } from "@/core/util/i18n";
import { Button } from "@/ui/components/ui/button";
import {
  InfoPaneHeader,
  InfoPaneRow,
  InfoPaneRows,
  InfoPaneSection,
  InfoPaneSwitchRow,
} from "@/ui/components/ui/info-pane";

const PERMISSION_LABELS: ReadonlyArray<{ key: keyof FlatpakPermissionsState; label: string }> = [
  { key: "network", label: "Network Access" },
  { key: "homeFiles", label: "Home Folder" },
  { key: "hostFiles", label: "Host Filesystem" },
  { key: "wayland", label: "Wayland Display" },
  { key: "audio", label: "Audio & Microphone" },
  { key: "devices", label: "Devices & USB" },
];

/** Mounted once per package (`key`): nothing of the previous one ever shows. */
export function PackageInfo({
  source,
  entry,
  iconUrl,
  category,
  update,
  activity,
  actions,
  openUrl,
  alternatives = [],
  sourceName = (other) => other.source,
}: {
  /** The same app in other sources. */
  alternatives?: readonly PackageEntry[];
  sourceName?: (entry: PackageEntry) => string;
  source: PackageSource;
  entry: PackageEntry;
  iconUrl?: string;
  /** Its category, for a source that has them. */
  category?: string;
  update?: PackageUpdate;
  activity?: string;
  actions: PackageActions;
  openUrl: (url: string) => void;
}) {
  const [details, setDetails] = React.useState<PackageDetails | null>(null);
  const [permissions, setPermissions] = React.useState<FlatpakPermissionsState | null>(null);
  const [prefs, setPrefs] = React.useState<AppPermissionsMap>(readAppPermissionsMap);
  const { id, installed, version } = entry;
  const target = installedTarget(entry, alternatives);

  const entryRef = React.useRef(entry);
  entryRef.current = entry;
  React.useEffect(() => {
    let live = true;
    void source
      .details(entryRef.current)
      .then((next) => live && setDetails(next))
      .catch(() => undefined);
    setPermissions(null);
    if (installed) void source.permissions?.read(id).then((next) => live && setPermissions(next)).catch(() => undefined);
    return () => {
      live = false;
    };
  }, [source, id, installed, version]);

  const prefsId = entry.launchId ?? id;
  const setPref = (key: "notifications" | "search", checked: boolean) => {
    const next = { ...prefs, [prefsId]: { ...getAppSecurityPrefs(prefsId, prefs), [key]: checked } };
    setPrefs(next);
    writeAppPermissionsMap(next);
  };
  const setPermission = async (key: keyof FlatpakPermissionsState, checked: boolean) => {
    const show = (value: boolean) => setPermissions((prev) => prev && { ...prev, [key]: value });
    show(checked);
    const result = await source.permissions?.set(id, key, checked);
    if (!result?.ok) show(!checked);
  };

  return (
    <div className="flex flex-col gap-4">
      <InfoPaneHeader
        icon={<PackageIconBox url={iconUrl} title={entry.name} className="size-16" />}
        title={entry.name}
        subtitle={entry.summary || entry.id}
        detail={
          [
            entry.version ? _("Version %s", entry.version) : null,
            update?.version ? _("Update available: %s", update.version) : null,
          ]
            .filter(Boolean)
            .join(" · ") || undefined
        }
      >
        {activity ? (
          <Button type="button" variant="secondary" disabled>
            {activity}
          </Button>
        ) : !target.installed ? (
          <InstallButton
            entry={entry}
            alternatives={alternatives}
            sourceName={sourceName}
            onInstall={actions.install}
            className="w-full"
          />
        ) : (
          <>
            {update ? (
              <Button type="button" onClick={() => actions.update(target)}>
                {_("Update")}
              </Button>
            ) : (
              canOpen(target) && (
                <Button type="button" variant="secondary" onClick={() => actions.open(target)}>
                  {_("Open")}
                </Button>
              )
            )}
            {target.protection !== "essential" && (
              <Button type="button" variant="destructive" onClick={() => actions.remove(target)}>
                {_("Uninstall")}
              </Button>
            )}
          </>
        )}
      </InfoPaneHeader>

      {entry.protection && (
        <p className="piloti-apps-info-note">
          {entry.protection === "essential"
            ? _("Essential to the system: it cannot be removed.")
            : _("Part of the desktop: this session needs it.")}
        </p>
      )}
      {details?.description && <p className="piloti-apps-info-text">{details.description}</p>}

      <InfoPaneRows>
        {category && <InfoPaneRow label={_("Category")} value={_(category)} />}
        {details?.facts.map(({ label, value }) => (
          <InfoPaneRow key={label} label={_(label)} value={value} title={value} />
        ))}
        <InfoPaneRow label={_("ID")} value={id} title={id} />
        <InfoPaneRow
          label={_("Status")}
          value={
            <span className="inline-flex items-center gap-1.5">
              {activity && <Loader2Icon className="size-3 animate-spin" />}
              {installed ? _("Installed") : target.installed ? _("Installed from %s", sourceName(target)) : _("Available")}
            </span>
          }
        />
        {alternatives.map((other) => (
          <InfoPaneRow
            key={`${other.source}:${other.id}`}
            label={_("Also in %s", sourceName(other))}
            value={other.installed ? `${other.id} · ${_("Installed")}` : other.id}
            title={other.version ? `${other.id} ${other.version}` : other.id}
          />
        ))}
        {details?.page && <LinkRow label={details.page.label} url={details.page.url} openUrl={openUrl} />}
        {details?.homepage && <LinkRow label={_("Website")} url={details.homepage} openUrl={openUrl} />}
      </InfoPaneRows>

      {installed && entry.kind === "app" && (
        <InfoPaneSection title={_("Permissions")} defaultOpen={false}>
          <InfoPaneSwitchRow
            label={_("Notifications")}
            checked={getAppSecurityPrefs(prefsId, prefs).notifications}
            onChange={(checked) => setPref("notifications", checked)}
          />
          <InfoPaneSwitchRow
            label={_("Show in Search")}
            checked={getAppSecurityPrefs(prefsId, prefs).search}
            onChange={(checked) => setPref("search", checked)}
          />
          {permissions &&
            PERMISSION_LABELS.map(({ key, label }) => (
              <InfoPaneSwitchRow
                key={key}
                label={_(label)}
                checked={permissions[key]}
                onChange={(checked) => void setPermission(key, checked)}
              />
            ))}
        </InfoPaneSection>
      )}
    </div>
  );
}

function LinkRow({ label, url, openUrl }: { label: string; url: string; openUrl: (url: string) => void }) {
  return (
    <InfoPaneRow
      label={label}
      value={
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-auto px-1.5 py-0.5 text-xs"
          title={url}
          onClick={() => openUrl(url)}
        >
          {_("Open")}
          <ExternalLinkIcon className="ml-1 size-3" />
        </Button>
      }
    />
  );
}
