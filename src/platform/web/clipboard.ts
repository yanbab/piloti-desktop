/**
 * The demo's clipboard history. On Linux the compositor keeps it; here what is
 * copied in the page is noted, so the history has something to show.
 */
import type { FakeDomicileHost } from "@domicile-desktop/sdk/fake-host";

interface Copy {
  id: number;
  text: string;
  /** An image, as a `data:` URL, and its PNG. */
  image?: { url: string; blob: Blob };
}

const MAX_COPIES = 50;
/** The compositor sends a row, not the whole copy. */
const PREVIEW_LENGTH = 400;

const asDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

function selectedText(): string {
  const field = document.activeElement;
  if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
    // A password typed in a field cannot be copied from it either.
    if (field.type === "password") return "";
    return field.value.slice(field.selectionStart ?? 0, field.selectionEnd ?? 0);
  }
  return window.getSelection()?.toString() ?? "";
}

export function installClipboardSimulator(fake: FakeDomicileHost) {
  let copies: Copy[] = [];
  let nextId = 1;
  let holds = false;

  const publish = () =>
    fake.set({
      clipboard: copies.map((copy, index) => ({
        id: copy.id,
        image: Boolean(copy.image),
        preview: copy.text.slice(0, PREVIEW_LENGTH),
        thumbnail: copy.image?.url ?? "",
        current: holds && index === 0,
      })),
    });

  const add = (copy: Omit<Copy, "id">) => {
    const same = copies.find((c) => (copy.image ? c.image?.url === copy.image.url : !c.image && c.text === copy.text));
    copies = [same ?? { ...copy, id: nextId++ }, ...copies.filter((c) => c !== same)].slice(0, MAX_COPIES);
    holds = true;
    publish();
  };
  const addText = (text: string) => {
    if (text) add({ text });
  };

  // After the page's own listeners: an editor sets the text it copies.
  const onCopy = (e: ClipboardEvent) => addText(e.clipboardData?.getData("text/plain") || selectedText());
  const page = typeof window === "undefined" ? undefined : window;
  page?.addEventListener("copy", onCopy);
  page?.addEventListener("cut", onCopy);

  // Not there outside https and localhost.
  const board = page && (navigator.clipboard as Clipboard | undefined);
  const writeText = board?.writeText.bind(board);
  const write = board?.write?.bind(board);
  if (board && writeText) {
    board.writeText = (text) => {
      addText(text);
      return writeText(text);
    };
  }
  if (board && write) {
    board.write = async (items) => {
      for (const item of items) {
        if (!item.types.includes("image/png")) continue;
        const blob = await item.getType("image/png");
        const size = await createImageBitmap(blob);
        add({ text: `${size.width} × ${size.height}`, image: { url: await asDataUrl(blob), blob } });
        size.close();
      }
      return write(items);
    };
  }
  publish();

  return {
    copy(id: number) {
      const copy = copies.find((c) => c.id === id);
      if (!copy) return;
      add(copy);
      const done = copy.image ? write?.([new ClipboardItem({ "image/png": copy.image.blob })]) : writeText?.(copy.text);
      void done?.catch(() => undefined);
    },
    remove(id: number) {
      if (holds && copies[0]?.id === id) {
        holds = false;
        void writeText?.("").catch(() => undefined);
      }
      copies = copies.filter((c) => c.id !== id);
      publish();
    },
    dispose() {
      page?.removeEventListener("copy", onCopy);
      page?.removeEventListener("cut", onCopy);
      if (board && writeText) board.writeText = writeText;
      if (board && write) board.write = write;
    },
  };
}
