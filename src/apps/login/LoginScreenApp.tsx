import { useAppChrome } from "@/ui/components/elements/app-chrome";
import { VFS_HOME } from "@/core/state/vfs-home";
import * as React from "react";
import { useCapabilities } from "@/ui/hooks/use-capabilities";
import { usePiloti, type Piloti } from "@/platform/shared/piloti";
import { listUserAccounts } from "@/platform/shared/system-commands";
import { pictureUrl, UserAvatar } from "@/ui/components/ui/user-avatar";
import { ArrowLeftIcon, ArrowRightIcon, BatteryChargingIcon, BatteryIcon, ChevronDownIcon, MonitorIcon, PowerIcon, UserIcon, UserPlusIcon, WifiIcon, WifiOffIcon } from "@/ui/components/ui/symbols";
import { SoundVolumeIcon } from "@/ui/components/elements/SoundVolumeIcon";
import { AuthPasswordCard } from "@/shell/session/AuthPasswordCard";
import { FX_DURATION, fxTransition } from "@/ui/fx/motion";
import { fadeRoot } from "@/ui/fx/boot-fade";
import { KeyboardLayoutSwitcher } from "@/shell/session/KeyboardLayoutSwitcher";
import { WindowMenuButton } from "@/ui/components/elements/WindowMenuButton";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/ui/components/ui/dropdown-menu";
import { WindowControls } from "@/ui/components/ui/window";
import { useSystemBackends, useDesktopSettings } from "@/ui/context/DesktopStateContext";
import {
  authenticateAndStartGreetdSession,
  computeUserInitials,
  detectGreeterRuntime,
  discoverGreeterSessions,
  discoverGreeterUsers,
  finishGreetdGreeter,
  firstBootPending,
  runGreeterPowerAction,
  type GreeterSessionOption,
  type GreeterUserAccount,
} from "@/platform/shared/greeter";
import { _, getLocale } from "@/core/util/i18n";
import { FirstBootSetup } from "@/shell/session/FirstBootSetup";
import { needsFirstBoot } from "@/core/install/first-boot";
import { cn } from "@/core/util/utils";
import { batteryTone } from "@/ui/components/elements/power-saver";
import { readVfsStateJson, writeVfsStateJson } from "@/core/state/vfs-state";

export interface LoginScreenAppProps {
  windowId?: string;
  /**
   * `"greeter"` runs fullscreen as a Display Manager replacement (e.g. under `greetd`),
   * authenticating via `GREETD_SOCK` and using real `systemctl` power controls.
   * `"preview"` renders inside an active desktop window (auto-upgrades to live DM
   * behavior if `GREETD_SOCK` is present).
   */
  mode?: "preview" | "greeter";
}

interface SavedGreeterState {
  lastLoggedUserId: string;
  keyboardLayout: string;
  sessionId: string;
}

const GREETER_STATE_PATH = `${VFS_HOME}/.config/piloti/login-screen.json`;

const DEMO_GREETER_USERS: readonly GreeterUserAccount[] = [
  {
    id: "user",
    name: "Piloti User",
    username: "user",
    role: "Administrator",
    initials: "PU",
    gradient: "from-teal-400 via-cyan-500 to-sky-600",
  },
  {
    id: "alex",
    name: "Alex Martin",
    username: "alex",
    role: "Developer",
    initials: "AM",
    gradient: "from-indigo-400 via-blue-500 to-violet-600",
  },
  {
    id: "guest",
    name: "Guest Session",
    username: "guest",
    role: "Standard",
    initials: "GS",
    gradient: "from-amber-400 via-orange-500 to-rose-600",
    isGuest: true,
  },
];

const KEYBOARD_LAYOUTS: ReadonlyArray<{ id: string; short: string; label: string }> = [
  { id: "us", short: "en", label: "English (US)" },
  { id: "fr", short: "fr", label: "Français (AZERTY)" },
  { id: "es", short: "es", label: "Español" },
  { id: "de", short: "de", label: "Deutsch (QWERTZ)" },
];

const DEMO_SESSION_OPTIONS: readonly GreeterSessionOption[] = [
  {
    id: "wayland:piloti",
    label: "Piloti Desktop",
    subtitle: "Domicile Wayland session",
    exec: "/usr/bin/piloti-session",
    sessionType: "wayland",
    desktopNames: "Piloti;GNOME;",
  },
  {
    id: "wayland:gnome",
    label: "GNOME",
    subtitle: "GNOME Shell Wayland",
    exec: "gnome-session",
    sessionType: "wayland",
    desktopNames: "GNOME;",
  },
  {
    id: "wayland:weston",
    label: "Weston",
    subtitle: "Reference Wayland compositor",
    exec: "weston",
    sessionType: "wayland",
  },
];

/** Each account's picture, by login name: the same as in Settings. */
async function loadPictures(piloti: Piloti, someone: string): Promise<Record<string, string>> {
  const accounts = (await listUserAccounts(piloti, someone)) ?? [];
  const found: Record<string, string> = {};
  await Promise.all(
    accounts.map(async ({ userName, iconFile }) => {
      const url = iconFile && pictureUrl(await piloti.vfs.read(iconFile).catch(() => null));
      if (url) found[userName] = url;
    }),
  );
  return found;
}

function loadGreeterState(): SavedGreeterState {
  const saved = readVfsStateJson<Partial<SavedGreeterState>>(
    GREETER_STATE_PATH,
  );
  const validKb = KEYBOARD_LAYOUTS.some((k) => k.id === saved?.keyboardLayout)
    ? (saved!.keyboardLayout as string)
    : getLocale() === "fr"
      ? "fr"
      : getLocale() === "es"
        ? "es"
        : "us";
  return {
    lastLoggedUserId:
      typeof saved?.lastLoggedUserId === "string" && saved.lastLoggedUserId
        ? saved.lastLoggedUserId
        : DEMO_GREETER_USERS[0]!.id,
    keyboardLayout: validKb,
    sessionId:
      typeof saved?.sessionId === "string" && saved.sessionId
        ? saved.sessionId
        : DEMO_SESSION_OPTIONS[0]!.id,
  };
}

export const LoginScreenApp: React.FC<LoginScreenAppProps> = ({
  windowId,
  mode = "preview",
}) => {
  const isCsd = useAppChrome().decorations === "client";
  const piloti = usePiloti();
  const settings = useDesktopSettings(["clock24Hour", "muted", "powerMode", "volume", "wifiEnabled"]);
  const { systemServices } = useCapabilities();
  const { batteryInfo, pushNotification } = useSystemBackends();

  const initialState = React.useMemo(() => loadGreeterState(), []);
  const [users, setUsers] = React.useState<readonly GreeterUserAccount[]>(
    DEMO_GREETER_USERS,
  );
  const [sessions, setSessions] = React.useState<readonly GreeterSessionOption[]>(
    DEMO_SESSION_OPTIONS,
  );
  const [greetdAvailable, setGreetdAvailable] = React.useState(false);
  const [hardware, setHardware] = React.useState({ wifi: !systemServices, sound: !systemServices });
  const [pictures, setPictures] = React.useState<Record<string, string>>({});
  // The login screen stays black until it knows who can sign in.
  const [ready, setReady] = React.useState(mode !== "greeter" || !systemServices);

  const isLiveDm = mode === "greeter" || greetdAvailable;
  const showWindowChrome = !isLiveDm && isCsd && Boolean(windowId);

  const [lastLoggedUserId, setLastLoggedUserId] = React.useState(
    initialState.lastLoggedUserId,
  );
  const [selectedUserId, setSelectedUserId] = React.useState(
    initialState.lastLoggedUserId,
  );
  const [manualUsername, setManualUsername] = React.useState("");
  const [view, setView] = React.useState<"password" | "users" | "other-user">("password");
  // No account yet on a freshly installed image: the setup assistant instead of the user list.
  const [firstBoot, setFirstBoot] = React.useState(() => mode === "greeter" && new URLSearchParams(window.location.search).has("firstboot"));
  const [succeeded, setSucceeded] = React.useState(false);
  const [fadeVisible, setFadeVisible] = React.useState(false);
  const [keyboardLayout, setKeyboardLayout] = React.useState(
    initialState.keyboardLayout,
  );
  const [sessionId, setSessionId] = React.useState(initialState.sessionId);
  const [password, setPassword] = React.useState("");
  const [authenticating, setAuthenticating] = React.useState(false);
  const [authError, setAuthError] = React.useState<string | null>(null);
  const [shakeTick, setShakeTick] = React.useState(0);
  const [now, setNow] = React.useState(() => new Date());

  const passwordInputRef = React.useRef<HTMLInputElement | null>(null);
  const usernameInputRef = React.useRef<HTMLInputElement | null>(null);

  // Discover real Linux accounts (/etc/passwd), Wayland/X11 sessions, and GREETD_SOCK
  React.useEffect(() => {
    if (!systemServices) return;
    let active = true;
    void Promise.all([
      detectGreeterRuntime(piloti),
      discoverGreeterUsers(piloti),
      discoverGreeterSessions(piloti),
      mode === "greeter" ? firstBootPending(piloti) : Promise.resolve(false),
    ])
      .then(([runtime, realUsers, realSessions, pending]) => {
        if (!active) return;
        if (needsFirstBoot(pending, realUsers.length)) setFirstBoot(true);
        setGreetdAvailable(runtime.greetdAvailable);
        setHardware({ wifi: runtime.hasWifi, sound: runtime.hasSound });
        if (runtime.defaultKeymap) {
          setKeyboardLayout(runtime.defaultKeymap);
        }

        if (realUsers.length > 0) {
          setUsers(realUsers);
          setSelectedUserId((prev) =>
            realUsers.some((u) => u.id === prev) ? prev : realUsers[0]!.id,
          );
          setLastLoggedUserId((prev) =>
            realUsers.some((u) => u.id === prev) ? prev : realUsers[0]!.id,
          );
          // The pictures chosen in Settings; the screen does not wait for them.
          void loadPictures(piloti, realUsers[0]!.username).then((found) => active && setPictures(found));
        } else if (mode === "greeter") {
          setUsers([]);
          setView("other-user");
        }
        if (realSessions.length > 0) {
          setSessions(realSessions);
          setSessionId((prev) =>
            realSessions.some((s) => s.id === prev) ? prev : realSessions[0]!.id,
          );
        }
      })
      .catch((error: unknown) => console.warn("[piloti] login screen: cannot read the accounts", error))
      .finally(() => active && setReady(true));

    return () => {
      active = false;
    };
  }, [mode, piloti, systemServices]);

  React.useEffect(() => {
    if (!ready) return;
    const raf = requestAnimationFrame(() =>
      requestAnimationFrame(() => setFadeVisible(true)),
    );
    return () => cancelAnimationFrame(raf);
  }, [ready]);

  React.useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  React.useEffect(() => {
    try {
      writeVfsStateJson(GREETER_STATE_PATH, {
        lastLoggedUserId,
        keyboardLayout,
        sessionId,
      } satisfies SavedGreeterState);
    } catch {
      // ignore storage errors
    }
  }, [keyboardLayout, lastLoggedUserId, sessionId]);

  React.useEffect(() => {
    if (view === "password") {
      const raf = requestAnimationFrame(() => passwordInputRef.current?.focus());
      return () => cancelAnimationFrame(raf);
    }
    if (view === "other-user") {
      const raf = requestAnimationFrame(() => usernameInputRef.current?.focus());
      return () => cancelAnimationFrame(raf);
    }
  }, [selectedUserId, view]);

  const selectedUser: GreeterUserAccount = React.useMemo(() => {
    const found = users.find((u) => u.id === selectedUserId);
    if (found) return found;
    if (manualUsername.trim()) {
      const clean = manualUsername.trim();
      return {
        id: clean,
        name: clean,
        username: clean,
        role: "Account",
        initials: computeUserInitials(clean, clean),
        gradient: "from-sky-400 via-blue-500 to-indigo-600",
      };
    }
    return users[0] ?? DEMO_GREETER_USERS[0]!;
  }, [manualUsername, selectedUserId, users]);

  const keyboardLayouts = React.useMemo(() => {
    if (KEYBOARD_LAYOUTS.some((k) => k.id === keyboardLayout)) {
      return KEYBOARD_LAYOUTS;
    }
    return [
      {
        id: keyboardLayout,
        short: keyboardLayout.slice(0, 2).toLowerCase(),
        label: keyboardLayout.toUpperCase(),
      },
      ...KEYBOARD_LAYOUTS,
    ];
  }, [keyboardLayout]);

  const activeSession =
    sessions.find((s) => s.id === sessionId) ??
    sessions[0] ??
    DEMO_SESSION_OPTIONS[0]!;

  const localeTag =
    getLocale() === "fr" ? "fr-FR" : getLocale() === "es" ? "es-ES" : "en-US";
  const formattedClock = React.useMemo(() => {
    const datePart = now.toLocaleDateString(localeTag, {
      weekday: "short",
      month: "short",
      day: "numeric",
    });
    const timePart = now.toLocaleTimeString(localeTag, {
      hour12: !settings.clock24Hour,
      hour: "2-digit",
      minute: "2-digit",
    });
    return `${datePart}  ${timePart}`;
  }, [localeTag, now, settings.clock24Hour]);

  const triggerBadPassword = (message?: string) => {
    setAuthError(message || _("Authentication failed. Please try again."));
    setShakeTick((n) => n + 1);
    setPassword("");
    requestAnimationFrame(() => passwordInputRef.current?.focus());
  };

  const handleKeyboardChange = (nextLayout: string) => {
    setKeyboardLayout(nextLayout);
  };

  const handlePowerAction = async (action: "suspend" | "reboot" | "poweroff") => {
    if (systemServices && isLiveDm) {
      const ok = await runGreeterPowerAction(piloti, action);
      if (!ok) {
        setAuthError(_("Unable to execute system power action."));
      }
      return;
    }
    const labels = {
      suspend: {
        summary: _("Suspend"),
        body: _("Greeter preview: system suspend requested."),
      },
      reboot: {
        summary: _("Restart"),
        body: _("Greeter preview: system restart requested."),
      },
      poweroff: {
        summary: _("Power Off"),
        body: _("Greeter preview: system power-off requested."),
      },
    }[action];
    pushNotification({
      appName: _("Login Screen"),
      summary: labels.summary,
      body: labels.body,
    });
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authenticating) return;

    // Live Display Manager authentication over greetd IPC (GREETD_SOCK)
    if (systemServices && greetdAvailable) {
      setAuthenticating(true);
      setAuthError(null);
      const res = await authenticateAndStartGreetdSession(piloti, {
        username: selectedUser.username,
        password,
        session: activeSession,
      });
      setAuthenticating(false);
      if (!res.ok) {
        triggerBadPassword(res.error);
        return;
      }
      setPassword("");
      setLastLoggedUserId(selectedUser.id);
      setSucceeded(true);
      setFadeVisible(false);
      fadeRoot(false);
      // Per greetd-ipc(7), the user session starts once the greeter exits.
      window.setTimeout(() => {
        void finishGreetdGreeter(piloti);
      }, FX_DURATION.fade + 40);
      return;
    }

    // Preview / Browser Dev Mode fallback authentication
    const isGuest = Boolean(selectedUser.isGuest || selectedUser.id === "guest");
    const trimmed = password.trim();
    const isValid =
      isGuest ||
      trimmed === "piloti" ||
      trimmed === selectedUser.username ||
      trimmed === "1234";

    if (!isValid) {
      triggerBadPassword();
      return;
    }

    setAuthError(null);
    setPassword("");
    setLastLoggedUserId(selectedUser.id);
    setSucceeded(true);
    setFadeVisible(false);
    window.setTimeout(() => {
      setSucceeded(false);
      setFadeVisible(true);
    }, FX_DURATION.fade + 300);
  };

  /** The first account exists: sign it in, as a normal login. */
  const handleFirstBootCreated = async (username: string, secret: string) => {
    if (systemServices && greetdAvailable) {
      const res = await authenticateAndStartGreetdSession(piloti, { username, password: secret, session: activeSession });
      if (!res.ok) {
        // The account is made; the normal login screen takes over.
        setFirstBoot(false);
        setUsers(await discoverGreeterUsers(piloti));
        setAuthError(res.error ?? null);
        return;
      }
      setSucceeded(true);
      setFadeVisible(false);
      fadeRoot(false);
      window.setTimeout(() => {
        void finishGreetdGreeter(piloti);
      }, FX_DURATION.fade + 40);
      return;
    }
    // Preview: nothing was made.
    setFirstBoot(false);
  };

  const handleSelectUser = (userId: string) => {
    setManualUsername("");
    setSelectedUserId(userId);
    setAuthError(null);
    setPassword("");
    setView("password");
  };

  const handleSubmitOtherUser = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = manualUsername.trim();
    if (!clean) return;
    setSelectedUserId(clean);
    setAuthError(null);
    setPassword("");
    setView("password");
  };

  const avatarOf = (user: GreeterUserAccount) => (
    <UserAvatar name={user.name || user.username} src={pictures[user.username]} className="size-full bg-white/15 text-[inherit]" />
  );

  if (!ready) return <div className="h-full w-full cursor-none bg-black" />;

  if (firstBoot) {
    return <FirstBootSetup onCreated={(username, secret) => void handleFirstBootCreated(username, secret)} />;
  }

  return (
    <div
      className={cn(
        "relative flex h-full w-full flex-col overflow-hidden bg-black text-white select-none",
        // One pointer everywhere, fields included; none once signed in.
        succeeded ? "cursor-none [&_*]:cursor-none!" : "cursor-default [&_*]:cursor-default!",
      )}
    >
      <div
        style={{
          opacity: fadeVisible ? 1 : 0,
          transition: fxTransition(FX_DURATION.fade, "fade", "opacity"),
        }}
        className="relative flex h-full w-full flex-col"
      >
      <style>{`
        @keyframes piloti-gdm-shake {
          0%, 100% { transform: translate3d(0, 0, 0); }
          16% { transform: translate3d(-11px, 0, 0); }
          33% { transform: translate3d(10px, 0, 0); }
          50% { transform: translate3d(-8px, 0, 0); }
          66% { transform: translate3d(6px, 0, 0); }
          83% { transform: translate3d(-3px, 0, 0); }
        }
      `}</style>

      {/* Top Greeter Menu Bar (transparent over black background) */}
      <header
        data-window-drag-region={showWindowChrome ? "" : undefined}
        className="relative z-20 grid h-7.5 w-full shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 bg-transparent px-2 text-ui-body text-white"
      >
        {/* Left: Window menu (preview only), Session & Keyboard selectors */}
        <div className="flex items-center gap-1" data-window-no-drag>
          {showWindowChrome && windowId && (
            <>
              <WindowControls side="left" />
              <WindowMenuButton
                side="left"
                windowId={windowId}
                appId="login-screen"
                iconName="lock"
              />
            </>
          )}

          {/* Session Picker (GDM gear/monitor selector) */}
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label={_("Session")}
              className="flex h-6 items-center gap-1.5 rounded-ui-control px-2 text-ui-body font-medium outline-none transition-colors hover-fill:bg-white/10 active:bg-white/18 data-popup-open:bg-white/15"
            >
              <MonitorIcon className="size-3.5 opacity-85" />
              <span className="max-w-40 truncate">
                {_(activeSession.label)}
              </span>
              <ChevronDownIcon className="size-3 opacity-65" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-60">
              <DropdownMenuRadioGroup
                value={sessionId}
                onValueChange={(val) => setSessionId(val)}
              >
                {sessions.map((sess) => (
                  <DropdownMenuRadioItem key={sess.id} value={sess.id}>
                    <span className="truncate">{_(sess.label)}</span>
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Keyboard Layout Picker */}
          <KeyboardLayoutSwitcher
            fallbackLayouts={!systemServices ? keyboardLayouts : undefined}
            value={keyboardLayout}
            onValueChange={handleKeyboardChange}
            align="start"
            triggerClassName="h-6"
          />
        </div>

        {/* Center: Live Clock */}
        <div className="pointer-events-none truncate text-ui-body font-medium tracking-tight tabular-nums">
          {formattedClock}
        </div>

        {/* Right: System Status, Power Menu & Window Controls */}
        <div className="flex items-center justify-end gap-1.5" data-window-no-drag>
          <span className="flex items-center gap-1.5 px-1 text-white/85">
            {hardware.wifi &&
              (settings.wifiEnabled ? (
                <WifiIcon className="size-3.5" />
              ) : (
                <WifiOffIcon className="size-3.5 opacity-50" />
              ))}
            {hardware.sound && (
              <SoundVolumeIcon volume={settings.volume} muted={settings.muted} className="size-3.5" />
            )}
            {batteryInfo.present && (
              <span className={batteryTone(settings.powerMode)}>
                {batteryInfo.charging ? (
                  <BatteryChargingIcon className="size-3.5" />
                ) : (
                  <BatteryIcon className="size-3.5" />
                )}
              </span>
            )}
          </span>

          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label={_("Power")}
              className="flex size-6 items-center justify-center rounded-ui-control outline-none transition-colors hover-fill:bg-white/10 active:bg-white/18 data-popup-open:bg-white/15"
            >
              <PowerIcon className="size-3.5" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuItem onClick={() => void handlePowerAction("suspend")}>
                {_("Suspend")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => void handlePowerAction("reboot")}>
                {_("Restart…")}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onClick={() => void handlePowerAction("poweroff")}
              >
                {_("Power Off…")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {showWindowChrome && windowId && (
            <>
              <WindowMenuButton
                side="right"
                windowId={windowId}
                appId="login-screen"
                iconName="lock"
              />
              <WindowControls side="right" />
            </>
          )}
        </div>
      </header>

      {/* Main GDM Greeter Stage */}
      <div className="relative z-10 flex min-h-0 flex-1 flex-col items-center justify-center p-6">
        {view === "users" && (
          <div className="flex w-80 max-w-[calc(100vw-32px)] flex-col gap-2 animate-in fade-in-0 zoom-in-95 duration-150">
            {users.map((user) => {
              const displayName = user.name?.trim()
                ? _(user.name)
                : user.username;
              return (
                <button
                  key={user.id}
                  type="button"
                  onClick={() => handleSelectUser(user.id)}
                  className="flex w-full items-center gap-3 rounded-2xl bg-white/10 px-3.5 py-2.5 text-left text-white shadow-lg ring-1 ring-white/20 transition-colors outline-none hover-fill:bg-white/16 active:bg-white/20"
                >
                  <span className="size-9 shrink-0">{avatarOf(user)}</span>
                  <span className="min-w-0 flex-1 truncate text-ui-body font-medium">
                    {displayName}
                  </span>
                  <ArrowRightIcon className="size-4 shrink-0 text-white/60" />
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => {
                setAuthError(null);
                setManualUsername("");
                setView("other-user");
              }}
              className="flex w-full items-center justify-center gap-2 rounded-[14px] bg-white/8 px-3 py-2 text-ui-body font-medium text-white/85 ring-1 ring-white/15 transition-colors hover-fill:bg-white/14"
            >
              <UserPlusIcon className="size-3.5" />
              <span>{_("Not listed?")}</span>
            </button>
          </div>
        )}

        {view === "other-user" && (
          <form
            onSubmit={handleSubmitOtherUser}
            className="relative flex w-80 max-w-[calc(100vw-32px)] flex-col items-center gap-3.5 rounded-[22px] bg-white/10 p-6 text-white shadow-2xl ring-1 ring-white/20 animate-in fade-in-0 zoom-in-95 duration-150"
          >
            <button
              type="button"
              aria-label={_("Switch User")}
              title={_("Switch User")}
              onClick={() => setView("users")}
              className="absolute top-3.5 left-3.5 flex size-7 items-center justify-center rounded-full text-white/75 transition-colors hover-fill:bg-white/14 hover-fill:text-white"
            >
              <ArrowLeftIcon className="size-4" />
            </button>

            <div className="flex size-14 items-center justify-center rounded-full bg-white/12 text-white/85 shadow-md">
              <UserIcon className="size-6" />
            </div>

            <div className="relative flex w-full items-center">
              <input
                ref={usernameInputRef}
                type="text"
                value={manualUsername}
                onChange={(e) => setManualUsername(e.target.value)}
                placeholder={_("Username")}
                aria-label={_("Username")}
                className="h-9 w-full rounded-[10px] border border-white/20 bg-black/30 pr-9 pl-3 text-ui-body text-white placeholder:text-white/45 focus:border-white/40 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!manualUsername.trim()}
                aria-label={_("Next")}
                className="absolute right-1.5 flex size-6 items-center justify-center rounded-ui-control bg-ui-accent text-white transition-all hover-fill:brightness-110 active:scale-95 disabled:opacity-40"
              >
                <ArrowRightIcon className="size-3.5" />
              </button>
            </div>
          </form>
        )}

        {view === "password" && (
          <AuthPasswordCard
            key={`pw-${selectedUser.id}-${shakeTick}`}
            avatar={avatarOf(selectedUser)}
            avatarClassName="bg-none"
            title={
              selectedUser.name?.trim()
                ? _(selectedUser.name)
                : selectedUser.username
            }
            password={password}
            onPasswordChange={(next) => {
              setPassword(next);
              if (authError) setAuthError(null);
            }}
            onSubmit={(e) => void handleSignIn(e)}
            placeholder={
              selectedUser.isGuest
                ? _("Press Enter to start guest session…")
                : _("Password")
            }
            submitLabel={_("Sign In")}
            loading={authenticating}
            succeeded={succeeded}
            error={authError}
            shakeTick={shakeTick}
            onBack={() => {
              setAuthError(null);
              setPassword("");
              setView("users");
            }}
            backLabel={_("Switch User")}
            inputRef={passwordInputRef}
          />
        )}
      </div>
      </div>
    </div>
  );
};
