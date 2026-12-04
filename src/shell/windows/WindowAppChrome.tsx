import * as React from "react";
import { AppChromeProvider, type AppChrome } from "@/ui/components/elements/app-chrome";
import { HeaderBar } from "@/ui/components/elements/header-bar";
import { WindowMenuButton } from "@/ui/components/elements/WindowMenuButton";

/** The app chrome of a window the shell hosts itself. */
export function WindowAppChrome({
  windowId,
  appId,
  isCsd,
  children,
}: {
  windowId: string;
  appId: string;
  isCsd: boolean;
  children: React.ReactNode;
}) {
  const chrome = React.useMemo<AppChrome>(
    () => ({
      appId,
      windowId,
      decorations: isCsd ? "client" : "server",
      // Under a server-side titlebar the menu button is up there already.
      menu: isCsd
        ? (side) => <WindowMenuButton side={side} windowId={windowId} />
        : undefined,
    }),
    [appId, windowId, isCsd],
  );
  return <AppChromeProvider value={chrome}>{children}</AppChromeProvider>;
}

/** Apps whose page colour runs under the header: the shell's titlebar has no fill for them. */
const TRANSPARENT_HEADER_APPS = new Set(["monitor"]);

/** The titlebar the shell draws for a window with server-side decorations. */
export function ShellTitlebar({
  windowId,
  appId,
  title,
}: {
  windowId: string;
  appId: string;
  title: string;
}) {
  return (
    <WindowAppChrome windowId={windowId} appId={appId} isCsd>
      <HeaderBar variant={TRANSPARENT_HEADER_APPS.has(appId) ? "transparent" : "default"}>
        <HeaderBar.Title>{title}</HeaderBar.Title>
      </HeaderBar>
    </WindowAppChrome>
  );
}
