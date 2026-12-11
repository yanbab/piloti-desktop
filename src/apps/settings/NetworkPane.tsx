import * as React from "react";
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
import { Button } from "@/ui/components/ui/button";
import { Switch } from "@/ui/components/ui/switch";
import { FilePathDialog } from "@/ui/components/ui/file-path-dialog";
import { usePiloti } from "@/platform/shared/piloti";
import { VFS_HOME } from "@/core/state/vfs-home";
import { importVpn, readNetworkState, setVpnActive, type NetworkState } from "@/platform/shared/system-commands";
import { _ } from "@/core/util/i18n";

/** How often the state is read while the pane shows. */
const REFRESH_MS = 4000;

export function NetworkPane() {
  const piloti = usePiloti();
  const [state, setState] = React.useState<NetworkState | null>();
  const [error, setError] = React.useState("");
  const [busy, setBusy] = React.useState<string>();
  const [adding, setAdding] = React.useState(false);

  const reload = React.useCallback(() => readNetworkState(piloti).then(setState), [piloti]);
  React.useEffect(() => {
    void reload();
    const timer = window.setInterval(() => void reload(), REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [reload]);

  const run = async (id: string, action: () => Promise<{ ok: boolean; error: string }>) => {
    setBusy(id);
    setError("");
    const done = await action();
    if (!done.ok) setError(done.error);
    await reload();
    setBusy(undefined);
    return done.ok;
  };

  if (state === undefined) return null;
  const note = (text: string) => (
    <GroupedFormRow>
      <GroupedFormRowDescription>{text}</GroupedFormRowDescription>
    </GroupedFormRow>
  );
  return (
    <GroupedForm>
      <GroupedFormSection>
        <GroupedFormSectionTitle>{_("Wired")}</GroupedFormSectionTitle>
        <GroupedFormGroup>
          {state?.wired.length
            ? state.wired.map((device) => (
                <GroupedFormRow key={device.name}>
                  <GroupedFormRowLabel>
                    <GroupedFormRowTitle>{device.connected ? device.connection : device.name}</GroupedFormRowTitle>
                    <GroupedFormRowDescription>
                      {device.connected
                        ? [
                            device.address,
                            device.gateway && `${_("Gateway")} ${device.gateway}`,
                            device.dns.length > 0 && `DNS ${device.dns.join(", ")}`,
                          ]
                            .filter(Boolean)
                            .join(" · ")
                        : _("Not connected")}
                    </GroupedFormRowDescription>
                  </GroupedFormRowLabel>
                  <GroupedFormRowControl>
                    <GroupedFormRowDescription>{device.connected ? _("Connected") : ""}</GroupedFormRowDescription>
                  </GroupedFormRowControl>
                </GroupedFormRow>
              ))
            : note(state ? _("No wired network adapter.") : _("NetworkManager is not available."))}
        </GroupedFormGroup>
      </GroupedFormSection>

      {state && (
        <GroupedFormSection>
          <GroupedFormSectionTitle>VPN</GroupedFormSectionTitle>
          <GroupedFormGroup>
            {state.vpns.map((vpn) => (
              <GroupedFormRow key={vpn.id}>
                <GroupedFormRowLabel>
                  <GroupedFormRowTitle>{vpn.name}</GroupedFormRowTitle>
                </GroupedFormRowLabel>
                <GroupedFormRowControl>
                  <Switch
                    aria-label={vpn.name}
                    checked={vpn.active}
                    disabled={busy === vpn.id}
                    onCheckedChange={(on) => void run(vpn.id, () => setVpnActive(piloti, vpn.id, Boolean(on)))}
                  />
                </GroupedFormRowControl>
              </GroupedFormRow>
            ))}
            <GroupedFormRow>
              <GroupedFormRowLabel>
                <GroupedFormRowDescription>{error || _("OpenVPN or WireGuard configuration file.")}</GroupedFormRowDescription>
              </GroupedFormRowLabel>
              <GroupedFormRowControl>
                <Button variant="outline" size="sm" onClick={() => setAdding(true)}>
                  {_("Add VPN…")}
                </Button>
              </GroupedFormRowControl>
            </GroupedFormRow>
          </GroupedFormGroup>
        </GroupedFormSection>
      )}

      {adding && (
        <FilePathDialog
          open
          onOpenChange={setAdding}
          mode="open"
          vfs={piloti.vfs}
          initialPath={`${VFS_HOME}/`}
          title={_("Add VPN…")}
          confirmLabel={_("Open")}
          filter={(name) => /\.(ovpn|conf)$/i.test(name)}
          onConfirm={(path) => run("import", () => importVpn(piloti, path))}
        />
      )}
    </GroupedForm>
  );
}
