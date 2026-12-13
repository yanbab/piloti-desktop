import * as React from "react";
import { usePiloti } from "@/platform/shared/piloti";
import { vfsKeys } from "@/platform/shared/vfs-query";
import { useQueryClient } from "@tanstack/react-query";
import {
  hasPermission,
  withPermission,
  type PermissionBit,
} from "@/core/files/permissions";
import { useVfsFileInfo } from "@/ui/hooks/use-vfs";
import { VFS_HOME } from "@/core/state/vfs-home";
import { Button } from "@/ui/components/ui/button";
import { Switch } from "@/ui/components/ui/switch";
import { InfoPaneSection } from "@/ui/components/ui/info-pane";
import { _ } from "@/core/util/i18n";

const FILE_BITS: readonly { bit: PermissionBit; label: string }[] = [
  { bit: "read", label: "Read" },
  { bit: "write", label: "Write" },
  { bit: "execute", label: "Execute" },
];

const FOLDER_BITS: readonly { bit: PermissionBit; label: string }[] = [
  { bit: "read", label: "Read" },
  { bit: "write", label: "Write" },
];

/**
 * Simplified Permissions card: ownership label (`System file` or `Owner: <user>`),
 * Read/Write toggles, and Execute for files.
 */
export function InfoPanePermissions({ path, isFolder }: { path: string; isFolder: boolean }) {
  const piloti = usePiloti();
  const client = useQueryClient();
  const info = useVfsFileInfo(path).data;
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  if (!info) return null;

  const change = async (mode: number, recursive = false) => {
    setBusy(true);
    setError(null);
    try {
      await piloti.vfs.chmod(path, mode, { recursive });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      await client.invalidateQueries({ queryKey: vfsKeys.info(path), exact: true });
    }
  };

  const ownerLabel =
    !info.ownedByUser && info.owner === "root"
      ? _("System file")
      : _("Owner: %s", info.owner);
  // Without write (or read) on the home folder no app can save in it any more:
  // the next session may not even start. One click must not do that.
  const isHome = path.replace(/\/+$/, "") === VFS_HOME;
  const bits = isFolder ? FOLDER_BITS : FILE_BITS;

  return (
    <InfoPaneSection title={_("Permissions")}>
      <div className="ui-form-row">
        <span className="text-ui-small text-ui-label-secondary">{ownerLabel}</span>
      </div>
      {bits.map(({ bit, label }) => (
        <div key={bit} className="ui-form-row">
          <span className="text-ui-body">{_(label)}</span>
          <Switch
            size="sm"
            aria-label={_(label)}
            checked={hasPermission(info.mode, "owner", bit)}
            // Can still be turned back on.
            disabled={busy || !info.ownedByUser || (isHome && hasPermission(info.mode, "owner", bit))}
            onCheckedChange={(on) => void change(withPermission(info.mode, "owner", bit, on))}
          />
        </div>
      ))}
      {isFolder && info.ownedByUser && !isHome && (
        <div className="ui-form-row">
          <Button
            variant="secondary"
            size="sm"
            className="w-full"
            disabled={busy}
            onClick={() => void change(info.mode, true)}
          >
            {_("Change Permissions for Enclosed Files")}
          </Button>
        </div>
      )}
      {error && <p className="px-0.5 py-1 text-ui-small text-destructive">{error}</p>}
    </InfoPaneSection>
  );
}
