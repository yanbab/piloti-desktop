import * as React from "react";
import { ComputerHardwareIllustration } from "@/shell/dialogs/AboutComputerDialog";
import { DesktopBackgroundLayers } from "@/shell/desktop/DesktopBackgroundLayers";
import type { BackgroundRenderSpec } from "@/core/system/gnome-background";

type StripSpec = BackgroundRenderSpec | undefined;

const SpecContext = React.createContext<(spec: StripSpec) => void>(() => {});

/** The laptop picture Wallpapers, Displays and System share: one element, so it does not reload when the pane changes. */
export function DeviceStrip({ children }: { children: (props: { spec: StripSpec }) => React.ReactNode }) {
  const [spec, setSpec] = React.useState<StripSpec>();
  return <SpecContext.Provider value={setSpec}>{children({ spec })}</SpecContext.Provider>;
}

export function DeviceStripView({ spec }: { spec: StripSpec }) {
  return (
    <div className="flex shrink-0 items-center justify-center border-b border-ui-separator bg-ui-window/60 px-6 pt-3 pb-4">
      <ComputerHardwareIllustration
        className="h-24 w-38 shrink-0 drop-shadow-md"
        screenContent={<DesktopBackgroundLayers spec={spec} />}
      />
    </div>
  );
}

/** A pane shows its own preview (a colour not saved yet) on the shared laptop. */
export function useDeviceStripSpec(spec: StripSpec): void {
  const set = React.useContext(SpecContext);
  React.useEffect(() => {
    set(spec);
    return () => set(undefined);
  }, [set, spec]);
}
