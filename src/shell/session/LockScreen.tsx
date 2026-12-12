import * as React from "react";
import { KeyboardIcon } from "lucide-react";
import { BellIcon, LockIcon } from "@/ui/components/ui/symbols";
import { useSystemBackends, useDesktopSettings } from "@/ui/context/DesktopStateContext";
import { clockNow, clockShift, formatClock } from "@/core/system/clock";
import { dateLocale } from "@/core/system/date-locale";
import { _ } from "@/core/util/i18n";
import { formatRelativeNotificationTime } from "@/core/system/notifications";
import { NotificationBodyText } from "@/ui/components/elements/NicePathLabel";
import { AuthPasswordCard } from "./AuthPasswordCard";
import { KeyboardLayoutSwitcher } from "./KeyboardLayoutSwitcher";
import { DesktopBackgroundLayers } from "@/shell/desktop/DesktopBackgroundLayers";
import { FX_DURATION, fxTransition } from "@/ui/fx/motion";
import { toggleOnScreenKeyboard, useOnScreenKeyboardOpen } from "@/shell/osk/osk-store";

export function LockScreen() {
  const settings = useDesktopSettings(["clock24Hour", "notificationShowOnLockScreen", "notificationShowPreviews", "notificationsEnabled"]);
  const { locked, notifications, unlockSession, unlockError, unlockRefusal } =
    useSystemBackends();
  const dialogRef = React.useRef<HTMLDivElement>(null);
  const oskOpen = useOnScreenKeyboardOpen();
  const [passphrase, setPassphrase] = React.useState("");
  const [now, setNow] = React.useState(clockNow);
  const [retrySeconds, setRetrySeconds] = React.useState(0);
  // After unlocking, the screen stays a moment to fade away.
  const [leaving, setLeaving] = React.useState(false);
  const [wasLocked, setWasLocked] = React.useState(locked);
  if (wasLocked !== locked) {
    setWasLocked(locked);
    setLeaving(!locked);
  }
  React.useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(() => setLeaving(false), FX_DURATION.overview);
    return () => window.clearTimeout(timer);
  }, [leaving]);

  React.useEffect(() => {
    if (!locked) {
      setPassphrase("");
      setRetrySeconds(0);
      return;
    }
    const timer = setInterval(() => setNow(clockNow()), 1000);
    return () => clearInterval(timer);
  }, [locked]);

  React.useEffect(() => {
    const ms = unlockRefusal?.retryInMs ?? 0;
    if (!locked || ms <= 0) {
      setRetrySeconds(0);
      return;
    }
    const endAt = Date.now() + ms;
    setRetrySeconds(Math.ceil(ms / 1000));
    const timer = window.setInterval(() => {
      const rem = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
      setRetrySeconds(rem);
      if (rem <= 0) window.clearInterval(timer);
    }, 250);
    return () => window.clearInterval(timer);
  }, [locked, unlockRefusal]);

  if (!locked && !leaving) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (retrySeconds > 0) return;
    unlockSession(passphrase);
  };

  const localeTag = dateLocale();
  const { timeZone } = clockShift();

  const handleDialogKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Tab") return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const active = document.activeElement as HTMLElement | null;
    if (active && !dialog.contains(active)) return;
    const focusable = Array.from(
      dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((el) => el.offsetParent !== null);
    if (focusable.length === 0) return;
    const first = focusable[0]!;
    const last = focusable[focusable.length - 1]!;
    if (e.shiftKey) {
      if (!active || active === first || !dialog.contains(active)) {
        e.preventDefault();
        last.focus();
      }
    } else if (!active || active === last || !dialog.contains(active)) {
      e.preventDefault();
      first.focus();
    }
  };

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={_("Piloti Session Locked")}
      aria-hidden={leaving || undefined}
      onKeyDown={handleDialogKeyDown}
      className="fixed inset-0 z-[900] flex flex-col items-center justify-center text-white animate-in fade-in-0"
      style={{
        opacity: leaving ? 0 : 1,
        transform: leaving ? "scale(1.04)" : undefined,
        pointerEvents: leaving ? "none" : undefined,
        transition: fxTransition(FX_DURATION.overview, "settle", "opacity", "transform"),
      }}
    >
      <DesktopBackgroundLayers />
      <div className="absolute inset-0 bg-black/55 backdrop-blur-2xl" />

      <div className="absolute top-4 right-4 z-20 flex items-center gap-2">
        <KeyboardLayoutSwitcher
          triggerClassName="flex h-8 items-center gap-1.5 rounded-full bg-white/15 px-3 text-ui-small font-medium text-white backdrop-blur-md transition hover:bg-white/25"
        />
        <button
          type="button"
          aria-label={_("On-Screen Keyboard")}
          aria-pressed={oskOpen}
          title={_("On-Screen Keyboard")}
          onClick={() => toggleOnScreenKeyboard()}
          className="flex h-8 items-center gap-1.5 rounded-full bg-white/15 px-3 text-ui-small font-medium text-white backdrop-blur-md transition hover:bg-white/25 aria-pressed:bg-ui-accent"
        >
          <KeyboardIcon className="size-4" />
        </button>
      </div>

      <div className="relative z-10 mb-8 text-center">
        <div className="text-6xl font-light tracking-tight tabular-nums">
          {formatClock(now, localeTag, { hour24: settings.clock24Hour, timeZone })}
        </div>
        <div className="mt-1 text-ui-body text-white/75">
          {now.toLocaleDateString(localeTag, {
            timeZone,
            weekday: "long",
            month: "long",
            day: "numeric",
          })}
        </div>
      </div>

      <AuthPasswordCard
        avatar={<LockIcon className="size-6" />}
        title={_("Piloti Session Locked")}
        password={passphrase}
        onPasswordChange={setPassphrase}
        onSubmit={handleSubmit}
        placeholder={_("Enter password…")}
        submitLabel={retrySeconds > 0 ? _("Wait %ds…", retrySeconds) : _("Unlock")}
        disabled={retrySeconds > 0}
        autoFocus
        error={
          unlockError
            ? retrySeconds > 0
              ? _("%s (try again in %ds)", unlockError, retrySeconds)
              : unlockError
            : null
        }
      />

      {settings.notificationsEnabled &&
        settings.notificationShowOnLockScreen &&
        notifications.length > 0 && (
          <div className="relative z-10 mt-5 flex w-[320px] max-w-[calc(100vw-32px)] flex-col gap-2">
            {notifications.slice(0, 3).map((n) => (
              <div
                key={n.id}
                className="flex flex-col gap-0.5 rounded-[14px] bg-white/12 px-3.5 py-2.5 text-left text-white shadow-lg ring-1 ring-white/15 backdrop-blur-xl"
              >
                <div className="flex items-center justify-between gap-2 text-ui-caption text-white/75">
                  <span className="flex items-center gap-1 font-semibold uppercase tracking-wide">
                    <BellIcon className="size-3" />
                    {n.appName}
                  </span>
                  <span className="tabular-nums">
                    {formatRelativeNotificationTime(n.time)}
                  </span>
                </div>
                <div className="truncate text-ui-body font-semibold">
                  {n.summary}
                </div>
                {settings.notificationShowPreviews ? (
                  n.body && (
                    <div className="line-clamp-2 text-ui-small text-white/80">
                      <NotificationBodyText body={n.body} />
                    </div>
                  )
                ) : (
                  <div className="text-ui-small text-white/60 italic">
                    {_("Notification content hidden")}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
    </div>
  );
}

