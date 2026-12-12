import * as React from "react";
import {
  getVfsClipboard,
  refreshVfsClipboard,
  setFileClipboardBackend,
  subscribeVfsClipboard,
  type VfsClipboardState,
} from "@/core/files/vfs-clipboard";
import { createFileClipboard } from "@/platform/shared/file-clipboard";
import { usePiloti } from "@/platform/shared/piloti";
import { useCapabilities } from "@/ui/hooks/use-capabilities";

/**
 * The files copied or cut, here or in any other window. Another app says
 * nothing when it copies: look as a context menu opens and, for a window
 * (`onFocus`), when it is come back to. Pasting looks by itself.
 */
export function useFileClipboard({ onFocus = false } = {}): VfsClipboardState | null {
  const piloti = usePiloti();
  const { realFilesystem } = useCapabilities();
  const [clipboard, setClipboard] = React.useState(getVfsClipboard);

  React.useEffect(() => subscribeVfsClipboard(() => setClipboard(getVfsClipboard())), []);

  React.useEffect(() => {
    if (!realFilesystem) return;
    setFileClipboardBackend(createFileClipboard(piloti));
    const look = () => void refreshVfsClipboard();
    if (onFocus) {
      look();
      window.addEventListener("focus", look);
    }
    window.addEventListener("contextmenu", look, true);
    return () => {
      window.removeEventListener("focus", look);
      window.removeEventListener("contextmenu", look, true);
    };
  }, [onFocus, piloti, realFilesystem]);

  return clipboard;
}
