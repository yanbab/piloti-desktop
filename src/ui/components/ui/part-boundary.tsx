import * as React from "react";
import { _ } from "@/core/util/i18n";
import { Button } from "@/ui/components/ui/button";

/**
 * One part of the desktop (a window, the Dock…): if it fails to draw, the
 * rest keeps running and this part can be tried again.
 */
export class PartBoundary extends React.Component<{ name: string; className?: string; children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error(`[piloti] ${this.props.name} failed to draw`, error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className={this.props.className ?? "flex h-full w-full flex-col items-center justify-center gap-3 bg-ui-window p-4 text-ui-body text-ui-label"}>
        <span>{_("This part of the desktop ran into a problem.")}</span>
        <Button size="sm" variant="secondary" onClick={() => this.setState({ failed: false })}>
          {_("Try Again")}
        </Button>
      </div>
    );
  }
}
