import * as React from "react";
import { usePiloti } from "@/platform/shared/piloti";
import { vfsKeys } from "@/platform/shared/vfs-query";
import { useQueryClient } from "@tanstack/react-query";
import {
  hasPermission,
  withPermission,
  type PermissionBit,
  type PermissionClass,
} from "@/core/files/permissions";
import { useVfsFileInfo } from "@/ui/hooks/use-vfs";
import { Button } from "@/ui/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/ui/components/ui/select";
import { Switch } from "@/ui/components/ui/switch";
import { InfoPaneSection } from "@/ui/components/ui/info-pane";
import { _ } from "@/core/util/i18n";

const BITS: readonly { bit: PermissionBit; label: string }[] = [
  { bit: "read", label: "Read" },
  { bit: "write", label: "Write" },
  { bit: "execute", label: "Execute" },
];

/**
 * The Permissions card of the info pane: a menu picks Owner, Group or Others,
 * and Read, Write and Execute switches show and change that class's bits.
 * A folder also offers to apply them to what it holds.
 */
export function InfoPanePermissions({ path, isFolder }: { path: string; isFolder: boolean }) {
  const piloti = usePiloti();
  const client = useQueryClient();
  const info = useVfsFileInfo(path).data;
  const [who, setWho] = React.useState<PermissionClass>("owner");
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

  const labels: Record<PermissionClass, string> = {
    owner: info.ownedByUser ? _("Owner: %s (you)", info.owner) : _("Owner: %s", info.owner),
    group: _("Group: %s", info.group),
    others: _("Others"),
  };

  return (
    <InfoPaneSection title={_("Permissions")}>
      <div className="ui-form-row">
        <Select
          value={who}
          items={(["owner", "group", "others"] as const).map((w) => ({ value: w, label: labels[w] }))}
          onValueChange={(value) => setWho(value as PermissionClass)}
        >
          <SelectTrigger size="sm" aria-label={_("Permissions for")} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(["owner", "group", "others"] as const).map((w) => (
              <SelectItem key={w} value={w}>
                {labels[w]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {BITS.map(({ bit, label }) => (
        <div key={bit} className="ui-form-row">
          <span className="text-ui-body">{_(label)}</span>
          <Switch
            size="sm"
            aria-label={_(label)}
            checked={hasPermission(info.mode, who, bit)}
            disabled={busy}
            onCheckedChange={(on) => void change(withPermission(info.mode, who, bit, on))}
          />
        </div>
      ))}
      {isFolder && (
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
