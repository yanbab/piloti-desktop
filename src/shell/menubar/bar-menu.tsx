/**
 * A menu of the bar that becomes a submenu when it moves under "»": the same
 * menu components render in both places.
 */
import * as React from "react";
import {
  MenubarContent,
  MenubarMenu,
  MenubarSub,
  MenubarSubContent,
  MenubarSubTrigger,
  MenubarTrigger,
} from "@/ui/components/ui/menubar";

const InOverflowContext = React.createContext(false);

/** What is inside renders as submenus. */
export function OverflowScope({ children }: { children: React.ReactNode }) {
  return <InOverflowContext.Provider value>{children}</InOverflowContext.Provider>;
}

export function BarMenu(props: React.ComponentProps<typeof MenubarMenu>) {
  const inOverflow = React.useContext(InOverflowContext);
  return inOverflow ? <MenubarSub {...(props as React.ComponentProps<typeof MenubarSub>)} /> : <MenubarMenu {...props} />;
}

export function BarTrigger(props: React.ComponentProps<typeof MenubarTrigger>) {
  const inOverflow = React.useContext(InOverflowContext);
  if (!inOverflow) return <MenubarTrigger {...props} />;
  const { app: _app, ...rest } = props;
  return <MenubarSubTrigger {...(rest as React.ComponentProps<typeof MenubarSubTrigger>)} />;
}

export function BarContent(props: React.ComponentProps<typeof MenubarContent>) {
  const inOverflow = React.useContext(InOverflowContext);
  return inOverflow ? (
    <MenubarSubContent {...(props as React.ComponentProps<typeof MenubarSubContent>)} />
  ) : (
    <MenubarContent {...props} />
  );
}
