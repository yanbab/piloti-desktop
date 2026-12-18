import { VFS_HOME } from "@/core/state/vfs-home";
import {
  useSystemActions,
  useSystemBackendsSelector,
  useWindowActions,
  useWindowManagerSelector,
  useDesktopSettings,
  useUpdateSettings,
} from "@/ui/context/DesktopStateContext";
import * as React from "react";
import { useVfsList } from "@/ui/hooks/use-vfs";
import { useCapabilities } from "@/ui/hooks/use-capabilities";
import { usePiloti } from "@/platform/shared/piloti";
import { useFocusTrap } from "@/ui/hooks/use-focus-trap";
import { usePortalRequests } from "@domicile-desktop/react/portals";
import {
  CastSource,
  CastSourceKind,
  FileChooserMode,
  PortalAnswer,
  PortalKind,
  WallpaperTarget,
  type FrozenDesk,
  type PortalRequest,
} from "@domicile-desktop/sdk/portal";
import { SparklesIcon } from "lucide-react";
import { AgentPortalDialog } from "@/shell/dialogs/AgentPortalDialog";
import { AlertTriangleIcon, AppWindowIcon, CameraIcon, EyeIcon, EyeOffIcon, FolderIcon, FileIcon, ImageIcon, KeyboardIcon, MonitorIcon, PipetteIcon, PrinterIcon, ShieldCheckIcon, UsbIcon, UserIcon, VideoIcon, XIcon } from "@/ui/components/ui/symbols";
import { useApps } from "@/ui/context/DesktopStateContext";
import { _ } from "@/core/util/i18n";
import { setDefaultMimeApp } from "@/core/xdg/xdg-mimeapps";
import { Button } from "@/ui/components/ui/button";
import { useChooserPlaces } from "@/shell/dialogs/use-chooser-places";
import { AddressBar } from "@/ui/components/address-bar/AddressBar";
import { useAddressField } from "@/ui/components/address-bar/use-address-field";
import { classifyAddressInput, tildePath } from "@/core/address/input";
import { pathSuggestions } from "@/core/address/path-suggestions";
import { ModalSheet } from "@/ui/components/ui/modal-sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/ui/components/ui/select";
import { cn } from "@/core/util/utils";

import { ScreenshotPortalOverlay, ScreenCastPortalDialog } from "@/shell/dialogs/CapturePortalDialogs";
import { FileChooserPortalDialog } from "@/shell/dialogs/FileChooserPortalDialog";
export { FileChooserPortalDialog };


/**
 * Human-readable label for portal kinds rendered by the fallback dialog.
 */
function describePortalKind(req: PortalRequest): string {
  switch (req.kind) {
    case PortalKind.AppChooser:
      return "an application chooser";
    case PortalKind.FileChooser:
      return "a file chooser";
    case PortalKind.Print:
      return "a print dialog";
    case PortalKind.RemoteDesktop:
      return "remote desktop access";
    case PortalKind.DynamicLauncher:
      return "a launcher installation";
    case PortalKind.GlobalShortcuts:
      return "global shortcut bindings";
    case PortalKind.Unknown:
      return `an unsupported portal (${req.wireKind})`;
    default:
      return "a desktop portal dialog";
  }
}

/**
 * Renders interactive XDG Desktop Portal dialogs pushed by Domicile
 * (Screenshots, ScreenCast source pickers, PickColor, Access, Account, Wallpaper).
 * Non-interactive state entries like `PortalKind.Inhibit` are ignored because the
 * compositor keeps them open until the app releases its inhibitor lock.
 */

function AppChooserPortalDialog({
  request,
  onAnswer,
}: {
  request: Extract<PortalRequest, { kind: PortalKind.AppChooser }>;
  onAnswer: (ans: PortalAnswer) => void;
}) {
  const piloti = usePiloti();
  const { pushNotification } = useSystemActions();
  const { realFilesystem } = useCapabilities();
  const { installedXdgApps } = useApps();
  const [selected, setSelected] = React.useState(
    request.body.lastChoice ?? request.body.choices[0] ?? ""
  );
  const [rememberDefault, setRememberDefault] = React.useState(false);

  const confirmChoice = (choice: string) => {
    if (!choice) return;
    if (rememberDefault && request.body.contentType) {
      const desktopId = choice.endsWith(".desktop")
        ? choice
        : `${choice}.desktop`;
      void setDefaultMimeApp(piloti, request.body.contentType,
        desktopId
      ).catch((error: unknown) => {
        console.warn("[Piloti] could not set the default app", error);
        pushNotification({ appName: "Piloti", summary: _("Could not set the default app"), body: String(error) });
      });
    }
    onAnswer(PortalAnswer.AppChooser(choice));
  };

  return (
    <ModalSheet
      scope="portal"
      size="sm"
      onDismiss={() => onAnswer(PortalAnswer.Canceled())}
    >
        <div className="mb-3 flex items-center gap-2.5">
          <AppWindowIcon className="size-5 text-ui-accent" />
          <div className="min-w-0">
            <h3 className="text-ui-body font-bold">{_("Open With")}</h3>
            <p className="truncate text-ui-small text-ui-label-secondary">
              {request.body.filename || request.body.contentType || request.body.uri}
            </p>
          </div>
        </div>
        <div className="max-h-56 space-y-1 overflow-y-auto">
          {request.body.choices.map((choice) => {
            const xdg = installedXdgApps.find(
              (a) => a.appId === choice || a.desktopId === `${choice}.desktop`
            );
            return (
              <button
                key={choice}
                type="button"
                onClick={() => setSelected(choice)}
                onDoubleClick={() => confirmChoice(choice)}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-ui-control border px-3 py-2 text-left text-ui-body transition-colors",
                  selected === choice
                    ? "border-ui-accent bg-ui-accent/15 font-medium"
                    : "border-transparent hover-fill:bg-black/6 dark:hover-fill:bg-white/10"
                )}
              >
                {xdg?.iconUrl ? (
                  <img src={xdg.iconUrl} alt="" className="size-5 shrink-0" />
                ) : (
                  <SparklesIcon className="size-4 shrink-0 text-ui-label-secondary" />
                )}
                <span className="truncate">{xdg?.name ?? choice}</span>
              </button>
            );
          })}
        </div>
        {request.body.contentType && (
          <label className="mt-3 flex items-center gap-2 text-ui-small text-ui-label-secondary">
            <input
              type="checkbox"
              checked={rememberDefault}
              onChange={(e) => setRememberDefault(e.target.checked)}
            />
            <span>{_("Always use for %s", request.body.contentType)}</span>
          </label>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <Button
            variant="secondary"
            onClick={() => onAnswer(PortalAnswer.Canceled())}
          >
            {_("Cancel")}
          </Button>
          <Button
            disabled={!selected}
            onClick={() => confirmChoice(selected)}
          >
            {_("Open")}
          </Button>
        </div>
    </ModalSheet>
  );
}

function DynamicLauncherPortalDialog({
  request,
  onAnswer,
}: {
  request: Extract<PortalRequest, { kind: PortalKind.DynamicLauncher }>;
  onAnswer: (ans: PortalAnswer) => void;
}) {
  const [name, setName] = React.useState(request.body.name);
  return (
    <ModalSheet
      scope="portal"
      size="sm"
      onDismiss={() => onAnswer(PortalAnswer.Canceled())}
    >
        <div className="mb-3 flex items-center gap-3">
          {request.body.icon ? (
            <img
              src={request.body.icon}
              alt=""
              className="size-10 rounded-ui-control object-contain"
            />
          ) : (
            <SparklesIcon className="size-6 text-ui-accent" />
          )}
          <div className="min-w-0">
            <h3 className="text-ui-body font-bold">{_("Install Application Launcher")}</h3>
            {request.body.target && (
              <p className="truncate text-ui-small text-ui-label-secondary">
                {request.body.target}
              </p>
            )}
          </div>
        </div>
        <input
          type="text"
          disabled={!request.body.editableName}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="h-8 w-full rounded-ui-control border border-ui-separator bg-black/5 px-2.5 text-ui-body text-ui-label outline-none focus:border-ui-accent disabled:opacity-70 dark:bg-white/10"
        />
        <div className="mt-4 flex justify-end gap-2">
          <Button
            variant="secondary"
            onClick={() => onAnswer(PortalAnswer.Canceled())}
          >
            Cancel
          </Button>
          <Button
            disabled={!name.trim()}
            onClick={() => onAnswer(PortalAnswer.DynamicLauncher(name.trim()))}
          >
            Add
          </Button>
        </div>
    </ModalSheet>
  );
}

function formatKeyboardEventChord(e: React.KeyboardEvent): string | null {
  const key = e.key;
  if (
    key === "Control" ||
    key === "Alt" ||
    key === "Shift" ||
    key === "Meta" ||
    key === "OS" ||
    key === "Super"
  ) {
    return null;
  }
  const parts: string[] = [];
  if (e.metaKey) parts.push("Super");
  if (e.ctrlKey) parts.push("Ctrl");
  if (e.altKey) parts.push("Alt");
  if (e.shiftKey) parts.push("Shift");
  const normalizedKey =
    key === " " ? "Space" : key.length === 1 ? key.toUpperCase() : key;
  parts.push(normalizedKey);
  return parts.join("+");
}

function GlobalShortcutsPortalDialog({
  request,
  onAnswer,
}: {
  request: Extract<PortalRequest, { kind: PortalKind.GlobalShortcuts }>;
  onAnswer: (ans: PortalAnswer) => void;
}) {
  const [triggers, setTriggers] = React.useState<Record<string, string | undefined>>(
    () =>
      Object.fromEntries(
        request.body.shortcuts.map((s) => [s.id, s.trigger])
      )
  );
  const [recordingId, setRecordingId] = React.useState<string | null>(null);

  const takenMap = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const t of request.body.taken) {
      map.set(t.chord.toLowerCase(), t.appId);
    }
    return map;
  }, [request.body.taken]);

  return (
    <ModalSheet
      scope="portal"
      size="lg"
      onDismiss={() => (recordingId ? setRecordingId(null) : onAnswer(PortalAnswer.Canceled()))}
    >
        <div className="mb-3 flex items-center gap-2.5">
          <KeyboardIcon className="size-5 text-ui-accent" />
          <div>
            <h3 className="text-ui-body font-bold">{_("Global Shortcuts")}</h3>
            <p className="text-ui-small text-ui-label-secondary">
              {_("%s requests global shortcuts", request.appId || _("Application"))}
            </p>
          </div>
        </div>
        <div className="max-h-64 space-y-2 overflow-y-auto">
          {request.body.shortcuts.map((sc) => {
            const currentChord = triggers[sc.id];
            const conflictApp = currentChord
              ? takenMap.get(currentChord.toLowerCase())
              : undefined;
            const isRecording = recordingId === sc.id;
            return (
              <div
                key={sc.id}
                className="flex flex-col gap-1 rounded-ui-control border border-ui-separator/60 px-3 py-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-ui-body font-medium">
                    {sc.description || sc.id}
                  </span>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        setRecordingId(isRecording ? null : sc.id)
                      }
                      onKeyDown={(e) => {
                        if (!isRecording) return;
                        e.preventDefault();
                        e.stopPropagation();
                        if (e.key === "Escape") {
                          setRecordingId(null);
                          return;
                        }
                        if (e.key === "Backspace" || e.key === "Delete") {
                          setTriggers((prev) => ({
                            ...prev,
                            [sc.id]: undefined,
                          }));
                          setRecordingId(null);
                          return;
                        }
                        const chord = formatKeyboardEventChord(e);
                        if (chord) {
                          setTriggers((prev) => ({ ...prev, [sc.id]: chord }));
                          setRecordingId(null);
                        }
                      }}
                      className={cn(
                        "h-6 min-w-[96px] rounded border px-2 text-center font-mono text-ui-small outline-none transition-colors",
                        isRecording
                          ? "border-ui-accent bg-ui-accent/15 text-ui-accent"
                          : "border-ui-separator bg-black/5 hover-fill:bg-black/10 dark:bg-white/10 dark:hover-fill:bg-white/15"
                      )}
                    >
                      {isRecording
                        ? _("Press keys…")
                        : currentChord || _("Unassigned")}
                    </button>
                    {currentChord && (
                      <button
                        type="button"
                        aria-label={_("Clear shortcut")}
                        onClick={() =>
                          setTriggers((prev) => ({
                            ...prev,
                            [sc.id]: undefined,
                          }))
                        }
                        className="flex size-6 items-center justify-center rounded text-ui-label-secondary hover-fill:bg-black/10 dark:hover-fill:bg-white/15"
                      >
                        <XIcon className="size-3" />
                      </button>
                    )}
                  </div>
                </div>
                {conflictApp && (
                  <div className="flex items-center gap-1 text-ui-caption text-amber-600 dark:text-amber-400">
                    <AlertTriangleIcon className="size-3 shrink-0" />
                    <span>
                      {_("Already used by %s", conflictApp)}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button
            variant="secondary"
            onClick={() => onAnswer(PortalAnswer.Canceled())}
          >
            {_("Cancel")}
          </Button>
          <Button
            onClick={() =>
              onAnswer(
                PortalAnswer.GlobalShortcuts(
                  request.body.shortcuts.map((s) => ({
                    id: s.id,
                    trigger: triggers[s.id],
                  }))
                )
              )
            }
          >
            {_("Save")}
          </Button>
        </div>
    </ModalSheet>
  );
}

function RemoteDesktopPortalDialog({
  request,
  onAnswer,
}: {
  request: Extract<PortalRequest, { kind: PortalKind.RemoteDesktop }>;
  onAnswer: (ans: PortalAnswer) => void;
}) {
  const [keyboard, setKeyboard] = React.useState(request.body.devices.keyboard);
  const [pointer, setPointer] = React.useState(request.body.devices.pointer);
  const [touchscreen, setTouchscreen] = React.useState(
    request.body.devices.touchscreen
  );
  const [clipboard, setClipboard] = React.useState(request.body.clipboard);

  return (
    <ModalSheet
      scope="portal"
      size="sm"
      onDismiss={() => onAnswer(PortalAnswer.Canceled())}
    >
        <div className="mb-3 flex items-center gap-2.5">
          <MonitorIcon className="size-5 text-ui-accent" />
          <div>
            <h3 className="text-ui-body font-bold">{_("Remote Desktop Access")}</h3>
            <p className="text-ui-small text-ui-label-secondary">
              {request.appId || "Application"} requests remote control
            </p>
          </div>
        </div>
        <div className="space-y-1.5 text-ui-body">
          {request.body.devices.keyboard && (
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={keyboard}
                onChange={(e) => setKeyboard(e.target.checked)}
              />
              <span>{_("Keyboard input")}</span>
            </label>
          )}
          {request.body.devices.pointer && (
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={pointer}
                onChange={(e) => setPointer(e.target.checked)}
              />
              <span>{_("Pointer control")}</span>
            </label>
          )}
          {request.body.devices.touchscreen && (
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={touchscreen}
                onChange={(e) => setTouchscreen(e.target.checked)}
              />
              <span>{_("Touchscreen input")}</span>
            </label>
          )}
          {request.body.clipboard && (
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={clipboard}
                onChange={(e) => setClipboard(e.target.checked)}
              />
              <span>{_("Shared clipboard")}</span>
            </label>
          )}
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button
            variant="secondary"
            onClick={() => onAnswer(PortalAnswer.Canceled())}
          >
            Deny
          </Button>
          <Button
            onClick={() =>
              onAnswer(
                PortalAnswer.RemoteDesktop(
                  { keyboard, pointer, touchscreen },
                  clipboard
                )
              )
            }
          >
            Allow
          </Button>
        </div>
    </ModalSheet>
  );
}

function PrintPortalDialog({
  request,
  onAnswer,
}: {
  request: Extract<PortalRequest, { kind: PortalKind.Print }>;
  onAnswer: (ans: PortalAnswer) => void;
}) {
  const printers = request.body.printers;
  const pdfTarget = request.body.pdf;
  const [selectedPrinter, setSelectedPrinter] = React.useState(
    request.body.printer ?? printers[0]?.name ?? pdfTarget.name
  );
  const [copies, setCopies] = React.useState(1);
  const [pdfPath, setPdfPath] = React.useState(
    `${request.body.home.replace(/\/$/, "")}/output.pdf`
  );
  const isPdf = selectedPrinter === pdfTarget.name;

  return (
    <ModalSheet
      scope="portal"
      size="md"
      onDismiss={() => onAnswer(PortalAnswer.Canceled())}
    >
        <div className="mb-3 flex items-center gap-2.5">
          <PrinterIcon className="size-5 text-ui-accent" />
          <h3 className="text-ui-body font-bold">{request.body.title || "Print"}</h3>
        </div>
        <div className="space-y-2.5 text-ui-body">
          <div className="block">
            <span className="text-ui-label-secondary">Printer</span>
            <Select
              value={selectedPrinter}
              items={[
                ...printers.map((p) => ({ value: p.name, label: p.name })),
                { value: pdfTarget.name, label: _("Save to PDF") },
              ]}
              onValueChange={(val) => setSelectedPrinter(String(val))}
            >
              <SelectTrigger size="lg" aria-label={_("Printer")} className="mt-1 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {printers.map((p) => (
                  <SelectItem key={p.name} value={p.name}>
                    {p.name}
                  </SelectItem>
                ))}
                <SelectItem value={pdfTarget.name}>{_("Save to PDF")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {isPdf ? (
            <label className="block">
              <span className="text-ui-label-secondary">PDF Path</span>
              <input
                type="text"
                value={pdfPath}
                onChange={(e) => setPdfPath(e.target.value)}
                className="mt-1 h-8 w-full rounded border border-ui-separator bg-black/5 px-2 font-mono dark:bg-white/10"
              />
            </label>
          ) : (
            <label className="block">
              <span className="text-ui-label-secondary">{_("Copies")}</span>
              <input
                type="number"
                min={1}
                max={99}
                value={copies}
                onChange={(e) => setCopies(Math.max(1, Number(e.target.value) || 1))}
                className="mt-1 h-8 w-24 rounded border border-ui-separator bg-black/5 px-2 dark:bg-white/10"
              />
            </label>
          )}
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button
            variant="secondary"
            onClick={() => onAnswer(PortalAnswer.Canceled())}
          >
            Cancel
          </Button>
          <Button
            onClick={() => {
              const opts = {
                colorMode: undefined,
                copies,
                media: undefined,
                orientation: undefined,
                pages: [],
                quality: undefined,
                sides: undefined,
              };
              onAnswer(
                isPdf
                  ? PortalAnswer.SaveToPdf(pdfPath, opts)
                  : PortalAnswer.Print(selectedPrinter, opts)
              );
            }}
          >
            {request.body.acceptLabel || "Print"}
          </Button>
        </div>
    </ModalSheet>
  );
}

function PickColorPortalOverlay({
  onAnswer,
}: {
  onAnswer: (ans: PortalAnswer) => void;
}) {
  const [cursor, setCursor] = React.useState<{ x: number; y: number } | null>(
    null
  );

  return (
    <div
      className="fixed inset-0 z-[800] flex cursor-crosshair items-center justify-center bg-black/15 select-none"
      onPointerMove={(e) =>
        setCursor({
          x: Math.max(0, Math.round(e.clientX)),
          y: Math.max(0, Math.round(e.clientY)),
        })
      }
      onClick={(e) => {
        onAnswer(
          PortalAnswer.PickColor({
            x: Math.max(0, Math.round(e.clientX)),
            y: Math.max(0, Math.round(e.clientY)),
          })
        );
      }}
    >
      <div className="pointer-events-none flex items-center gap-2 rounded-full bg-ui-hud-dark px-4 py-2 text-ui-body font-medium text-ui-hud-dark-label shadow-xl ring-1 ring-ui-hud-dark-border">
        <PipetteIcon className="size-4 text-sky-400" />
        <span>
          {_("Click anywhere to sample pixel color (Esc to cancel)")}
        </span>
      </div>
      {cursor && (
        <div
          style={{
            left: `${Math.min(window.innerWidth - 110, cursor.x + 16)}px`,
            top: `${Math.min(window.innerHeight - 36, cursor.y + 16)}px`,
          }}
          className="pointer-events-none fixed flex items-center gap-1.5 rounded-full bg-ui-hud-dark px-2.5 py-1 font-mono text-ui-small text-ui-hud-dark-label shadow-lg ring-1 ring-ui-hud-dark-border"
        >
          <PipetteIcon className="size-3 text-sky-400" />
          <span>
            {cursor.x}, {cursor.y}
          </span>
        </div>
      )}
    </div>
  );
}

type PermissionPortalRequest = Extract<
  PortalRequest,
  {
    kind:
      | PortalKind.Access
      | PortalKind.Account
      | PortalKind.Wallpaper
      | PortalKind.InputCapture
      | PortalKind.Usb;
  }
>;

function PermissionPortalDialog({
  request,
  onAnswer,
}: {
  request: PermissionPortalRequest;
  onAnswer: (ans: PortalAnswer) => void;
}) {
  const piloti = usePiloti();
  const { realFilesystem } = useCapabilities();
  const [wallpaperPreviewUrl, setWallpaperPreviewUrl] = React.useState<
    string | null
  >(null);

  React.useEffect(() => {
    if (request.kind !== PortalKind.Wallpaper || !realFilesystem) {
      setWallpaperPreviewUrl(null);
      return;
    }
    let active = true;
    void piloti.vfs
      .read(request.body.path)
      .then((bytes) => {
        if (!active) return;
        if (!bytes || bytes.length === 0) return;
        const ext = request.body.path.toLowerCase();
        const mime = ext.endsWith(".png")
          ? "image/png"
          : ext.endsWith(".webp")
            ? "image/webp"
            : ext.endsWith(".svg")
              ? "image/svg+xml"
              : "image/jpeg";
        const copy = new Uint8Array(bytes.byteLength);
        copy.set(bytes);
        const url = URL.createObjectURL(new Blob([copy], { type: mime }));
        setWallpaperPreviewUrl(url);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [piloti, realFilesystem, request]);

  React.useEffect(() => {
    return () => {
      if (wallpaperPreviewUrl) URL.revokeObjectURL(wallpaperPreviewUrl);
    };
  }, [wallpaperPreviewUrl]);

  let title = _("Permission Request");
  let subtitle = request.appId || _("System Application");
  let bodyText: string | undefined;
  let grantLabel = _("Allow");
  let denyLabel = _("Deny");
  let destructive = false;
  let icon: React.ReactNode = (
    <ShieldCheckIcon className="size-5 shrink-0 text-ui-accent" />
  );

  if (request.kind === PortalKind.Access) {
    title = request.body.title || title;
    subtitle = request.body.subtitle || subtitle;
    bodyText = request.body.body || undefined;
    grantLabel = request.body.grantLabel || grantLabel;
    denyLabel = request.body.denyLabel || denyLabel;
    destructive = Boolean(request.body.destructive);
    if (destructive) {
      icon = <AlertTriangleIcon className="size-5 shrink-0 text-rose-500" />;
    }
  } else if (request.kind === PortalKind.Account) {
    title = _("Share Account Information?");
    bodyText =
      request.body.reason ||
      _("Allow %s to access your user name and profile picture.", subtitle);
    icon = <UserIcon className="size-5 shrink-0 text-ui-accent" />;
  } else if (request.kind === PortalKind.Wallpaper) {
    title = _("Set Desktop Wallpaper?");
    const targetLabel =
      request.body.setOn === WallpaperTarget.Lockscreen
        ? _("Lock Screen")
        : request.body.setOn === WallpaperTarget.Both
          ? _("Desktop & Lock Screen")
          : _("Desktop Background");
    bodyText = _("Apply image to %s.", targetLabel);
    grantLabel = _("Set Wallpaper");
    icon = <ImageIcon className="size-5 shrink-0 text-ui-accent" />;
  } else if (request.kind === PortalKind.Usb) {
    title = _("Allow USB Device Access?");
    bodyText = _(
      "%s wants to access the following USB devices:",
      subtitle
    );
    icon = <UsbIcon className="size-5 shrink-0 text-ui-accent" />;
  } else if (request.kind === PortalKind.InputCapture) {
    title = _("Allow Input Capture?");
    bodyText = _(
      "%s requests permission to capture pointer or keyboard input across screen edges.",
      subtitle
    );
  }

  return (
    <ModalSheet
      scope="portal"
      size="md"
      onDismiss={() => onAnswer(PortalAnswer.Canceled())}
    >
        <div className="mb-3 flex items-center gap-2.5">
          {icon}
          <div className="min-w-0">
            <h3 className="text-ui-body font-bold">{title}</h3>
            <p className="truncate text-ui-small text-ui-label-secondary">
              {subtitle}
            </p>
          </div>
        </div>

        {bodyText && (
          <p className="mb-3 text-ui-small leading-relaxed text-ui-label-secondary">
            {bodyText}
          </p>
        )}

        {request.kind === PortalKind.Account && request.body.name && (
          <div className="mb-3 flex items-center gap-2.5 rounded-ui-control bg-black/5 px-3 py-2 text-ui-body dark:bg-white/8">
            <UserIcon className="size-4 text-ui-accent" />
            <span className="font-medium">{request.body.name}</span>
          </div>
        )}

        {request.kind === PortalKind.Wallpaper && (
          <div className="mb-3 space-y-1.5">
            {wallpaperPreviewUrl && (
              <div className="overflow-hidden rounded-ui-control border border-ui-separator/70 bg-black/25">
                <img
                  src={wallpaperPreviewUrl}
                  alt={_("Wallpaper preview")}
                  className="max-h-36 w-full object-cover"
                />
              </div>
            )}
            <p className="truncate font-mono text-ui-small text-ui-label-secondary">
              {request.body.path}
            </p>
          </div>
        )}

        {request.kind === PortalKind.Usb && request.body.devices.length > 0 && (
          <div className="mb-3 max-h-40 space-y-1 overflow-y-auto">
            {request.body.devices.map((dev) => (
              <div
                key={dev.id}
                className="flex items-center justify-between gap-2 rounded-ui-control bg-black/5 px-2.5 py-1.5 text-ui-body dark:bg-white/8"
              >
                <div className="min-w-0">
                  <div className="truncate font-medium">
                    {dev.product || dev.id}
                  </div>
                  {dev.vendor && (
                    <div className="truncate text-ui-caption text-ui-label-secondary">
                      {dev.vendor}
                    </div>
                  )}
                </div>
                <span
                  className={cn(
                    "shrink-0 rounded-full px-2 py-0.5 text-ui-caption font-medium",
                    dev.writable
                      ? "bg-amber-500/20 text-amber-700 dark:text-amber-300"
                      : "bg-black/8 text-ui-label-secondary dark:bg-white/10"
                  )}
                >
                  {dev.writable ? _("Read/Write") : _("Read-Only")}
                </span>
              </div>
            ))}
          </div>
        )}

        {request.kind === PortalKind.InputCapture && (
          <div className="mb-3 flex flex-wrap gap-1.5">
            {request.body.devices.keyboard && (
              <span className="rounded-full bg-black/8 px-2.5 py-0.5 text-ui-small font-medium dark:bg-white/10">
                {_("Keyboard")}
              </span>
            )}
            {request.body.devices.pointer && (
              <span className="rounded-full bg-black/8 px-2.5 py-0.5 text-ui-small font-medium dark:bg-white/10">
                {_("Pointer")}
              </span>
            )}
            {request.body.devices.touchscreen && (
              <span className="rounded-full bg-black/8 px-2.5 py-0.5 text-ui-small font-medium dark:bg-white/10">
                {_("Touchscreen")}
              </span>
            )}
          </div>
        )}

        <div className="mt-4 flex justify-end gap-2">
          <Button
            variant="secondary"
            onClick={() => onAnswer(PortalAnswer.Canceled())}
          >
            {denyLabel}
          </Button>
          <Button
            variant={destructive ? "destructive" : "default"}
            onClick={() =>
              onAnswer(
                request.kind === PortalKind.InputCapture
                  ? PortalAnswer.InputCapture()
                  : PortalAnswer.Access()
              )
            }
          >
            {grantLabel}
          </Button>
        </div>
    </ModalSheet>
  );
}

export function PortalDialogs() {
  const piloti = usePiloti();
  const requests = usePortalRequests();
  const [dismissedIds, setDismissedIds] = React.useState<Set<number>>(
    () => new Set()
  );

  React.useEffect(() => {
    if (!requests) return;
    setDismissedIds((prev) => {
      if (prev.size === 0) return prev;
      const activeIds = new Set(requests.map((r) => r.id));
      let changed = false;
      const next = new Set<number>();
      for (const id of prev) {
        if (activeIds.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [requests]);

  const current = requests?.find(
    (r) => r.kind !== PortalKind.Inhibit && !dismissedIds.has(r.id)
  );
  const isCaptureOverlay =
    current?.kind === PortalKind.Screenshot ||
    current?.kind === PortalKind.PickColor;
  const dialogRef = React.useRef<HTMLDivElement | null>(null);
  useFocusTrap(dialogRef, isCaptureOverlay);

  React.useEffect(() => {
    if (!isCaptureOverlay || !current) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      piloti.portals.answer(current.id, PortalAnswer.Canceled());
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [current, isCaptureOverlay, piloti.portals]);

  if (!current) return null;

  const answer = (ans: PortalAnswer) => {
    piloti.portals.answer(current.id, ans);
  };

  const dismissFallback = () => {
    setDismissedIds((prev) => new Set(prev).add(current.id));
    answer(
      current.kind === PortalKind.Unknown
        ? PortalAnswer.Refused()
        : PortalAnswer.Canceled()
    );
  };

  const renderDialog = () => {
    if (current.kind === PortalKind.Screenshot) {
      return <ScreenshotPortalOverlay request={current} onAnswer={answer} />;
    }
    if (current.kind === PortalKind.ScreenCast) {
      return <ScreenCastPortalDialog request={current} onAnswer={answer} />;
    }
    if (current.kind === PortalKind.FileChooser) {
      return <FileChooserPortalDialog request={current} onAnswer={answer} />;
    }
    if (current.kind === PortalKind.AppChooser) {
      return <AppChooserPortalDialog request={current} onAnswer={answer} />;
    }
    if (current.kind === PortalKind.DynamicLauncher) {
      return <DynamicLauncherPortalDialog request={current} onAnswer={answer} />;
    }
    if (current.kind === PortalKind.GlobalShortcuts) {
      return <GlobalShortcutsPortalDialog request={current} onAnswer={answer} />;
    }
    if (current.kind === PortalKind.RemoteDesktop) {
      return <RemoteDesktopPortalDialog request={current} onAnswer={answer} />;
    }
    if (current.kind === PortalKind.Print) {
      return <PrintPortalDialog request={current} onAnswer={answer} />;
    }
    if (current.kind === PortalKind.Agent) {
      // Keyed: a new request starts with nothing chosen.
      return <AgentPortalDialog key={current.id} request={current} onAnswer={answer} />;
    }
    if (current.kind === PortalKind.PickColor) {
      return <PickColorPortalOverlay onAnswer={answer} />;
    }
    if (
      current.kind === PortalKind.Access ||
      current.kind === PortalKind.Account ||
      current.kind === PortalKind.Wallpaper ||
      current.kind === PortalKind.InputCapture ||
      current.kind === PortalKind.Usb
    ) {
      return <PermissionPortalDialog request={current} onAnswer={answer} />;
    }
    // Fallback for unhandled portal request kinds
    return (
      <ModalSheet scope="portal" size="sm" onDismiss={dismissFallback}>
        <h3 className="text-ui-body font-bold">{_("Application Portal Request")}</h3>
        <p className="mt-1 text-ui-small text-ui-label-secondary">
          {current.appId || "Application"} requested{" "}
          {describePortalKind(current)}.
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="secondary" onClick={dismissFallback}>
            Dismiss
          </Button>
        </div>
      </ModalSheet>
    );
  };

  if (isCaptureOverlay) {
    return (
      <div ref={dialogRef} role="dialog" aria-modal="true" tabIndex={-1} className="outline-none">
        {renderDialog()}
      </div>
    );
  }
  return renderDialog();
}

