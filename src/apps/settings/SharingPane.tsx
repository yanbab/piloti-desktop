import * as React from "react";
import { FolderOpenIcon, InfoIcon, RefreshCwIcon } from "lucide-react";
import { usePiloti } from "@/platform/shared/piloti";
import {
  readSharingState,
  setLocalHostname,
  setSharingServiceEnabled,
  type SharingState,
} from "@/platform/shared/system-commands";
import { useWindowActions } from "@/ui/context/DesktopStateContext";
import { Badge } from "@/ui/components/ui/badge";
import { Banner } from "@/ui/components/ui/banner";
import { Button } from "@/ui/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/ui/components/ui/dialog";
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
import { Input } from "@/ui/components/ui/input";
import { Switch } from "@/ui/components/ui/switch";
import { _ } from "@/core/util/i18n";
import { cn } from "@/core/util/utils";

export function SharingPane() {
  const piloti = usePiloti();
  const { launchApp } = useWindowActions();

  const [state, setState] = React.useState<SharingState | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [infoId, setInfoId] = React.useState<string | null>(null);

  const [editHostOpen, setEditHostOpen] = React.useState(false);
  const [hostDraft, setHostDraft] = React.useState("");
  const [savingHost, setSavingHost] = React.useState(false);

  const refresh = React.useCallback(async () => {
    setLoading(true);
    try {
      const next = await readSharingState(piloti);
      setState(next);
    } finally {
      setLoading(false);
    }
  }, [piloti]);

  React.useEffect(() => {
    void refresh();
  }, [refresh]);

  const handleToggle = async (id: string, checked: boolean) => {
    if (!state || busyId) return;
    setBusyId(id);
    setError(null);
    const err = await setSharingServiceEnabled(piloti, id, checked, state);
    if (err) {
      setError(err);
    }
    await refresh();
    setBusyId(null);
  };

  const handleSaveHostname = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hostDraft.trim() || savingHost) return;
    setSavingHost(true);
    setError(null);
    const err = await setLocalHostname(piloti, hostDraft);
    setSavingHost(false);
    if (err) {
      setError(err);
      return;
    }
    setEditHostOpen(false);
    await refresh();
  };

  const infoService = infoId && state
    ? state.services.find((s) => s.id === infoId) ?? null
    : null;

  return (
    <GroupedForm>
      <GroupedFormSection>
        <div className="flex items-center justify-between gap-2">
          <GroupedFormSectionTitle>{_("Sharing")}</GroupedFormSectionTitle>
          <Button
            size="sm"
            variant="ghost"
            className="size-7 p-0"
            title={_("Refresh")}
            disabled={loading}
            onClick={() => void refresh()}
          >
            <RefreshCwIcon className={cn("size-3.5", loading && "animate-spin")} />
          </Button>
        </div>

        {error && <Banner>{error}</Banner>}

        <GroupedFormGroup>
          {(state?.services ?? []).map((svc) => {
            const busy = busyId === svc.id;
            return (
              <GroupedFormRow key={svc.id}>
                <GroupedFormRowLabel>
                  <GroupedFormRowTitle>{_(svc.title)}</GroupedFormRowTitle>
                  <GroupedFormRowDescription>
                    {_(svc.description)}
                  </GroupedFormRowDescription>
                </GroupedFormRowLabel>
                <GroupedFormRowControl className="flex items-center gap-2">
                  {!svc.installed && svc.aptPackage ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        launchApp("applications", {
                          payload: `apt://${svc.aptPackage}`,
                          forceNew: true,
                        })
                      }
                    >
                      {_("Install")}
                    </Button>
                  ) : (
                    <Badge tone={svc.installed && svc.active ? "accent" : "neutral"}>
                      {!svc.installed
                        ? _("Not installed")
                        : svc.active
                          ? _("On")
                          : _("Off")}
                    </Badge>
                  )}
                  <Switch
                    checked={svc.active}
                    disabled={!svc.installed || busy}
                    onCheckedChange={(checked) => void handleToggle(svc.id, checked)}
                  />
                  <Button
                    size="sm"
                    variant="ghost"
                    className="size-7 p-0"
                    aria-label={_("Details")}
                    onClick={() => setInfoId(svc.id)}
                  >
                    <InfoIcon className="size-4" />
                  </Button>
                </GroupedFormRowControl>
              </GroupedFormRow>
            );
          })}
        </GroupedFormGroup>
      </GroupedFormSection>

      <GroupedFormSection>
        <GroupedFormSectionTitle>{_("Local Hostname")}</GroupedFormSectionTitle>
        <GroupedFormGroup>
          <GroupedFormRow>
            <GroupedFormRowLabel>
              <GroupedFormRowTitle>{_("Local hostname")}</GroupedFormRowTitle>
              <GroupedFormRowDescription>
                {_(
                  "Computers on your local network can access your computer at this address.",
                )}
              </GroupedFormRowDescription>
            </GroupedFormRowLabel>
            <GroupedFormRowControl className="flex items-center gap-2">
              <code className="text-xs">
                {state ? `${state.hostname}.local` : "…"}
              </code>
              <Button
                size="sm"
                variant="secondary"
                disabled={!state}
                onClick={() => {
                  setHostDraft(state?.hostname ?? "piloti");
                  setEditHostOpen(true);
                }}
              >
                {_("Edit…")}
              </Button>
            </GroupedFormRowControl>
          </GroupedFormRow>
        </GroupedFormGroup>
      </GroupedFormSection>

      <Dialog open={Boolean(infoService)} onOpenChange={(open) => !open && setInfoId(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{infoService ? _(infoService.title) : ""}</DialogTitle>
            <DialogDescription>
              {infoService ? _(infoService.description) : ""}
            </DialogDescription>
          </DialogHeader>

          {infoService && state && (
            <div className="space-y-3">
              {!infoService.installed ? (
                <div className="flex items-center justify-between gap-2">
                  <p>{_(infoService.installHint)}</p>
                  {infoService.aptPackage && (
                    <Button
                      size="sm"
                      onClick={() => {
                        setInfoId(null);
                        launchApp("applications", {
                          payload: `apt://${infoService.aptPackage}`,
                          forceNew: true,
                        });
                      }}
                    >
                      {_("Install")}
                    </Button>
                  )}
                </div>
              ) : (
                <>
                  {infoService.address && (
                    <code className="block break-all text-xs">
                      {infoService.address}
                    </code>
                  )}
                  {infoService.usesPublicDir && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs">
                        {_("Shared folder:")} {state.publicDir}
                      </span>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          launchApp("nautilus", {
                            payload: state.publicDir,
                            forceNew: true,
                          })
                        }
                      >
                        <FolderOpenIcon className="mr-1.5 size-3.5" />
                        {_("Open")}
                      </Button>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          <DialogFooter>
            <Button variant="secondary" onClick={() => setInfoId(null)}>
              {_("Done")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={editHostOpen} onOpenChange={setEditHostOpen}>
        <DialogContent className="max-w-sm">
          <form onSubmit={(e) => void handleSaveHostname(e)} className="space-y-4">
            <DialogHeader>
              <DialogTitle>{_("Local Hostname")}</DialogTitle>
              <DialogDescription>
                {_("Enter a name for this computer on the local network.")}
              </DialogDescription>
            </DialogHeader>
            <div className="flex items-center gap-1.5">
              <Input
                value={hostDraft}
                onChange={(e) => setHostDraft(e.target.value)}
                placeholder="piloti"
                autoFocus
              />
              <span className="text-xs">.local</span>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setEditHostOpen(false)}
              >
                {_("Cancel")}
              </Button>
              <Button type="submit" disabled={savingHost || !hostDraft.trim()}>
                {_("Save")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </GroupedForm>
  );
}
