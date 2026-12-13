import { BatteryChargingIcon, BatteryIcon, BatteryLowIcon, BellIcon, BellOffIcon, BluetoothIcon, BluetoothOffIcon, WifiOffIcon } from "lucide-react";
import { SoundVolumeIcon } from "@/ui/components/elements/SoundVolumeIcon";
import { WifiSignalIcon } from "@/ui/components/elements/WifiSignalIcon";
import { SymbolicIcon } from "@/ui/components/ui/symbolic-icon";
import { useSystemBackendsSelector, useDesktopSettings } from "@/ui/context/DesktopStateContext";
import { shallowEqual } from "@/ui/context/windows/window-manager-store";
import { _ } from "@/core/util/i18n";
import { cn } from "@/core/util/utils";
import { batteryTone } from "@/ui/components/elements/power-saver";

/** Do not disturb, network, Bluetooth, sound and battery, on the control panel's button. */
export function StatusIcons() {
  const settings = useDesktopSettings(["bluetoothEnabled", "connectedWifi", "doNotDisturb", "muted", "powerMode", "showBatteryPercentage", "volume", "wifiEnabled"]);
  const { batteryInfo, hasNotifications, hasCriticalNotification, wifiPresent, bluetoothPresent, connectedSignal } =
    useSystemBackendsSelector(
      (s) => ({
        batteryInfo: s.batteryInfo,
        hasNotifications: s.notifications.length > 0,
        hasCriticalNotification: s.notifications.some((n) => !n.read && n.urgency === "critical"),
        wifiPresent: s.wifiPresent,
        bluetoothPresent: s.bluetoothPresent,
        connectedSignal: s.liveWifiNetworks.find((n) => n.ssid === settings.connectedWifi)?.signal,
      }),
      shallowEqual,
    );
  return (
    <span className="flex items-center gap-1.5 text-ui-label/90 dark:text-white/90">
      {settings.doNotDisturb ? (
        <SymbolicIcon name="notifications-disabled" fallback={BellOffIcon} className="size-4 text-ui-label/45 dark:text-white/45" />
      ) : hasNotifications ? (
        <SymbolicIcon name="preferences-system-notifications" fallback={BellIcon}
          className={cn(
            "size-4",
            hasCriticalNotification
              ? "text-ui-accent"
              : "text-ui-label/90 dark:text-white/90"
          )}
        />
      ) : null}
      {!wifiPresent ? null : settings.wifiEnabled ? (
        <WifiSignalIcon signal={connectedSignal} className="size-4" />
      ) : (
        <SymbolicIcon name="network-wireless-disabled" fallback={WifiOffIcon} className="size-4 text-ui-label/45 dark:text-white/45" />
      )}
      {!bluetoothPresent ? null : settings.bluetoothEnabled ? (
        <SymbolicIcon name="bluetooth-active" fallback={BluetoothIcon} className="size-4" />
      ) : (
        <SymbolicIcon name="bluetooth-disabled" fallback={BluetoothOffIcon} className="size-4 text-ui-label/45 dark:text-white/45" />
      )}
      <SoundVolumeIcon volume={settings.volume} muted={settings.muted} className="size-4" />
      {batteryInfo.present && (
        <span
          data-slot="menubar-battery"
          // The icon turns orange in power saver mode, not the percentage.
          {...(settings.powerMode === "power-saver" && { title: _("Power Saver") })}
          className={cn(
            "inline-flex items-center gap-1 text-ui-body tabular-nums",
            batteryTone(settings.powerMode)
          )}
        >
          {batteryInfo.charging ? (
            <SymbolicIcon name="battery-good-charging" fallback={BatteryChargingIcon} className="size-4" />
          ) : batteryInfo.percentage <= 20 ? (
            <SymbolicIcon name="battery-caution" fallback={BatteryLowIcon} className="size-4 text-amber-500" />
          ) : (
            <SymbolicIcon name="battery-good" fallback={BatteryIcon} className="size-4" />
          )}
          {settings.showBatteryPercentage && (
            <span>{batteryInfo.percentage}%</span>
          )}
        </span>
      )}
    </span>
  );
}
