import * as React from "react";
import { FolderOpenIcon, InfoIcon, RefreshCwIcon } from "lucide-react";
import { usePiloti } from "@/platform/shared/piloti";
import {
  lockSharing,
  readSharingState,
  unlockSharing,
  setLocalHostname,
  setSharingServiceEnabled,
  SHARING_PROVIDERS,
  type SharingState,
} from "@/platform/shared/system-commands";
import { useWindowActions } from "@/ui/context/DesktopStateContext";
import { StatusDot } from "@/ui/components/ui/badge";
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
  GroupedFormLoading,
  GroupedFormRow,
  GroupedFormRowControl,
  GroupedFormRowDescription,
  GroupedFormRowError,
  GroupedFormRowLabel,
  GroupedFormRowTitle,
  GroupedFormSection,
  GroupedFormSectionTitle,
} from "@/ui/components/ui/grouped-form";
import { HeaderBar } from "@/ui/components/elements/header-bar";
import { Input } from "@/ui/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/ui/components/ui/popover";
import { Switch } from "@/ui/components/ui/switch";
import { _ } from "@/core/util/i18n";
import { cn } from "@/core/util/utils";

export function SharingPane() {
  const piloti = usePiloti();
  const { launchApp } = useWindowActions();

  const [state, setState] = React.useState<SharingState | null>(null);
  const [loading, setLoading] = React.useState(true);
  // Services being switched, with the position asked for.
  const [pending, setPending] = React.useState<Record<string, boolean>>({});
  const [failures, setFailures] = React.useState<Record<string, string>>({});
  const [error, setError] = React.useState<string | null>(null);

  const [editHostOpen, setEditHostOpen] = React.useState(false);
  const [hostDraft, setHostDraft] = React.useState("");
  const [savingHost, setSavingHost] = React.useState(false);

  const refresh = React.useCallback(async () => {
    setLoading(true);
    try {
      const next = await readSharingState(piloti);
      setState(next);
      return next;
    } finally {
      setLoading(false);
    }
  }, [piloti]);

  React.useEffect(() => {
    void refresh();
  }, [refresh]);

  // Which service's details popover is open (controlled, so Install/Open can close it).
  const [openPopover, setOpenPopover] = React.useState<string | null>(null);
  // After "Install" the package manager runs in another window: re-read the state
  // when the user comes back and every few seconds meanwhile.
  const [waitingInstall, setWaitingInstall] = React.useState(false);
  React.useEffect(() => {
    const onBack = () => void refresh();
    window.addEventListener("focus", onBack);
    document.addEventListener("visibilitychange", onBack);
    return () => {
      window.removeEventListener("focus", onBack);
      document.removeEventListener("visibilitychange", onBack);
    };
  }, [refresh]);
  React.useEffect(() => {
    if (!waitingInstall) return;
    const poll = window.setInterval(() => void refresh(), 3000);
    const stop = window.setTimeout(() => setWaitingInstall(false), 10 * 60 * 1000);
    return () => {
      window.clearInterval(poll);
      window.clearTimeout(stop);
    };
  }, [waitingInstall, refresh]);
  React.useEffect(() => {
    if (waitingInstall && state?.services.every((svc) => svc.installed)) setWaitingInstall(false);
  }, [state, waitingInstall]);

  const handleToggle = async (id: string, checked: boolean) => {
    if (!state || id in pending) return;
    setPending((prev) => ({ ...prev, [id]: checked }));
    setFailures(({ [id]: _gone, ...rest }) => rest);
    let failure: string | null = null;
    try {
      failure = await setSharingServiceEnabled(piloti, id, checked, state);
      const next = await refresh();
      // The command can succeed and the service still not follow.
      if (!failure && next.services.find((s) => s.id === id)?.active !== checked) {
        failure = checked ? _("The service did not start.") : _("The service did not stop.");
      }
    } catch (err) {
      failure = String(err);
    }
    if (failure) setFailures((prev) => ({ ...prev, [id]: failure }));
    setPending(({ [id]: _done, ...rest }) => rest);
  };

  // The rows are there at once; their state follows.
  const services =
    state?.services ??
    SHARING_PROVIDERS.map((p) => ({
      ...p,
      usesPublicDir: Boolean(p.usesPublicDir),
      installed: false,
      active: false,
      address: null,
    }));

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

  return (
    <GroupedForm>
      <HeaderBar.Portal>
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
      </HeaderBar.Portal>

      {state?.canUnlock && (
        <GroupedFormSection>
          <GroupedFormGroup>
            <GroupedFormRow>
              <GroupedFormRowLabel>
                <GroupedFormRowDescription>
                  {state.unlocked
                    ? _("Unlocked: changes don’t ask for your password for a few minutes.")
                    : _("Unlock to enter your password once for several changes.")}
                </GroupedFormRowDescription>
              </GroupedFormRowLabel>
              <GroupedFormRowControl>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void (state.unlocked ? lockSharing : unlockSharing)(piloti).then(refresh)}
                >
                  {state.unlocked ? _("Lock") : _("Unlock")}
                </Button>
              </GroupedFormRowControl>
            </GroupedFormRow>
          </GroupedFormGroup>
        </GroupedFormSection>
      )}

      <GroupedFormSection>
        {error && <Banner>{error}</Banner>}
        {!state && <GroupedFormLoading>{_("Checking sharing services…")}</GroupedFormLoading>}

        <GroupedFormGroup>
          {services.map((svc) => {
            const busy = svc.id in pending;
            const checked = pending[svc.id] ?? svc.active;
            const status = !state || !svc.installed ? "unavailable" : svc.active ? "on" : "off";
            const statusLabel = !state
              ? _("Checking…")
              : !svc.installed
                ? _("Not installed")
                : svc.active
                  ? _("On")
                  : _("Off");

            return (
              <GroupedFormRow key={svc.id}>
                <GroupedFormRowLabel>
                  <GroupedFormRowTitle>
                    {_(svc.title)}
                  </GroupedFormRowTitle>
                  <GroupedFormRowDescription>
                    {_(svc.description)}
                    {failures[svc.id] && <GroupedFormRowError>{failures[svc.id]}</GroupedFormRowError>}
                  </GroupedFormRowDescription>
                </GroupedFormRowLabel>
                {/* No switches until their state is known: they would be seen moving. */}
                <GroupedFormRowControl className={cn("flex items-center gap-2", !state && "invisible")}>
                  <StatusDot status={status} title={statusLabel} />
                  <Switch
                    key={state ? "known" : "unknown"}
                    checked={checked}
                    disabled={!svc.installed || busy}
                    onCheckedChange={(checked) => void handleToggle(svc.id, checked)}
                  />
                  <Popover
                    open={openPopover === svc.id}
                    onOpenChange={(next) => setOpenPopover(next ? svc.id : null)}
                  >
                    <PopoverTrigger
                      render={
                        <Button
                          size="sm"
                          variant="ghost"
                          className="size-7 p-0"
                          aria-label={_("Details")}
                        />
                      }
                    >
                      <InfoIcon className="size-4" />
                    </PopoverTrigger>
                    <PopoverContent>
                      <div className="space-y-2.5">
                        <div>
                          <GroupedFormRowTitle>{_(svc.title)}</GroupedFormRowTitle>
                          <p className="text-xs opacity-80">{_(svc.description)}</p>
                        </div>
                        {!state ? (
                          <p className="text-xs opacity-80">{_("Checking…")}</p>
                        ) : !svc.installed ? (
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs opacity-80">{_(svc.installHint)}</p>
                            {svc.aptPackage && (
                              <Button
                                size="sm"
                                onClick={() => {
                                  setOpenPopover(null);
                                  setWaitingInstall(true);
                                  launchApp("applications", {
                                    payload: `apt://${svc.aptPackage}`,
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
                            {svc.address && (
                              <code className="block break-all text-xs">
                                {svc.address}
                              </code>
                            )}
                            {svc.usesPublicDir && state && (
                              <div className="flex items-center justify-between gap-2">
                                <span className="truncate text-xs opacity-80">
                                  {_("Shared folder:")} {state.publicDir}
                                </span>
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => {
                                    setOpenPopover(null);
                                    launchApp("nautilus", {
                                      payload: state.publicDir,
                                      forceNew: true,
                                    });
                                  }}
                                >
                                  <FolderOpenIcon className="mr-1.5 size-3.5" />
                                  {_("Open")}
                                </Button>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    </PopoverContent>
                  </Popover>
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
              <GroupedFormRowTitle>
                {_("Local hostname")}
              </GroupedFormRowTitle>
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
