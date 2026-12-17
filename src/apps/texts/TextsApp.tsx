import { useOpenDroppedItems } from "@/ui/dnd/native-items";
import { useWindowTitle } from "@/ui/hooks/use-window-title";
import * as React from "react";
import { retainVfsWatch } from "@/platform/shared/vfs-query";
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
  insertNewline,
  redo,
  undo,
} from "@codemirror/commands";
import { css } from "@codemirror/lang-css";
import { html } from "@codemirror/lang-html";
import { javascript } from "@codemirror/lang-javascript";
import { json } from "@codemirror/lang-json";
import { markdown } from "@codemirror/lang-markdown";
import {
  bracketMatching,
  codeFolding,
  foldGutter,
  foldKeymap,
  HighlightStyle,
  indentUnit,
  StreamLanguage,
  syntaxHighlighting,
} from "@codemirror/language";
import { Compartment, EditorState, Prec, Transaction, type Extension } from "@codemirror/state";
import {
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { markdownDocument } from "@/apps/texts/markdown-preview";
import { readRecentFiles, recordRecentFile } from "@/core/xdg/recent-files";
import { EllipsisVerticalIcon } from "lucide-react";
import { ClockIcon, EyeIcon, FileTextIcon, FolderOpenIcon, SaveIcon, XIcon } from "@/ui/components/ui/symbols";
import { ObjectView, themeGitHubLight, themeOneDark } from "react-obj-view";
import "react-obj-view/dist/react-obj-view.css";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/ui/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/ui/components/ui/dropdown-menu";
import { Banner } from "@/ui/components/ui/banner";
import { FilePathDialog } from "@/ui/components/ui/file-path-dialog";
import { ReplaceBar } from "@/ui/components/ui/replace-bar";
import { FileChangedDialog, UnsavedChangesDialog } from "@/ui/components/ui/unsaved-changes-dialog";
import { publishWindowMenuState, useIsolatedAppBridge } from "@/platform/shared/app-bridge";
import { pathAfterRename, uniqueName } from "@/core/ports/vfs";
import { mayTakeFocus } from "@/apps/document-focus";
import { createDrafts, draftName, newUntitledKey, textHash, type Draft } from "@/apps/texts/drafts";
import { useTextsHost, type TextsHost } from "@/apps/texts/texts-host";
import { _ } from "@/core/util/i18n";
import { parseIniText } from "@/core/config/ini";
import { cn } from "@/core/util/utils";
import { useAppChrome } from "@/ui/components/elements/app-chrome";
import { HeaderBar, HeaderButton } from "@/ui/components/elements/header-bar";
import { TextsInfoPane, type IndentPrefs } from "@/apps/texts/TextsInfoPane";
import { InfoPaneToggle, useInfoPane } from "@/ui/components/ui/info-pane";
import { clampWidth } from "@/core/text/text-info";
import { HeaderSearch } from "@/ui/components/ui/header-search";
import {
  findExtension,
  replaceAllMatches,
  replaceCurrentMatch,
  setFindQuery as findQueryEffect,
  stepFind,
} from "@/apps/texts/find-extension";

export interface TextsAppProps {
  initialPath?: string;
  windowId?: string;
}

function getBaseName(path: string): string {
  const norm = path.replace(/\/+/g, "/");
  const idx = norm.lastIndexOf("/");
  return idx >= 0 ? norm.slice(idx + 1) : norm;
}

type EditorViewMode = "code" | "preview";

const EDITOR_STATE_KEY = "editor-state";

interface PersistedFileEditorState {
  /** Unsaved text from before it had files of its own (`drafts.ts`). */
  unsavedContent?: string;
  baseHash?: number;
  cursor: number;
  scrollTop: number;
  viewMode?: EditorViewMode;
  updatedAt: number;
}

type PersistedEditorStateMap = Record<string, PersistedFileEditorState>;

function readPersistedEditorStateMap(host: TextsHost): PersistedEditorStateMap {
  return (
    host.readState<PersistedEditorStateMap>(
      EDITOR_STATE_KEY,
      (val): val is PersistedEditorStateMap =>
        Boolean(val && typeof val === "object" && !Array.isArray(val)),
    ) ?? {}
  );
}

function getFileExtension(name: string): string {
  const idx = name.lastIndexOf(".");
  return idx > 0 ? name.slice(idx).toLowerCase() : "";
}

const iniLanguage = StreamLanguage.define({
  token(stream) {
    if (stream.sol()) {
      stream.eatSpace();
      if (stream.match(/^[;#].*/)) return "comment";
      if (stream.match(/^\[[^\]]+\]/)) return "heading";
      if (stream.match(/^[^=\s;#]+(?=\s*=)/)) return "propertyName";
    }
    if (stream.match(/^\s*=\s*/)) return "operator";
    if (stream.match(/^[;#].*/)) return "comment";
    if (stream.match(/^(?:true|false)\b/i)) return "bool";
    if (stream.match(/^-?\d+(?:\.\d+)?\b/)) return "number";
    if (stream.match(/^"(?:[^"\\]|\\.)*"|^'(?:[^'\\]|\\.)*'/)) return "string";
    stream.next();
    return null;
  },
});

/** Where a new document goes: never over a file that is already there. */
async function unusedNewFilePath(host: TextsHost, name: string): Promise<string> {
  const taken = new Set<string>();
  let candidate = name;
  while (await host.vfs.stat(host.defaultNewFilePath(candidate))) {
    taken.add(candidate.toLowerCase());
    candidate = uniqueName(taken, name);
  }
  return host.defaultNewFilePath(candidate);
}

function resolveLanguageExtension(filePath: string | null): Extension[] {
  const ext = filePath?.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "js" || ext === "mjs" || ext === "cjs") return [javascript()];
  if (ext === "jsx") return [javascript({ jsx: true })];
  if (ext === "ts") return [javascript({ typescript: true })];
  if (ext === "tsx") return [javascript({ typescript: true, jsx: true })];
  if (ext === "json") return [json()];
  if (ext === "md" || ext === "markdown") return [markdown()];
  if (ext === "html" || ext === "htm" || ext === "xml" || ext === "svg")
    return [html()];
  if (ext === "css" || ext === "scss") return [css()];
  if (ext === "ini" || ext === "conf" || ext === "cfg" || ext === "desktop")
    return [iniLanguage];
  return [];
}

const adwLightHighlightStyle = HighlightStyle.define([
  { tag: tags.keyword, color: "var(--ui-accent)", fontWeight: "600" },
  { tag: [tags.name, tags.deleted, tags.character, tags.macroName], color: "#1f2937" },
  { tag: [tags.propertyName], color: "var(--ui-accent)" },
  { tag: [tags.function(tags.variableName), tags.labelName], color: "#2563eb" },
  { tag: [tags.color, tags.constant(tags.name), tags.standard(tags.name)], color: "#d97706" },
  { tag: [tags.definition(tags.name), tags.separator], color: "#374151" },
  { tag: [tags.typeName, tags.className, tags.number, tags.changed, tags.annotation, tags.modifier, tags.self, tags.namespace], color: "#b45309" },
  { tag: [tags.operator, tags.operatorKeyword, tags.url, tags.escape, tags.regexp, tags.link], color: "#0d9488" },
  { tag: [tags.meta, tags.comment], color: "#6b7280", fontStyle: "italic" },
  { tag: tags.strong, fontWeight: "bold" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.heading, fontWeight: "bold", color: "var(--ui-accent)" },
  { tag: [tags.atom, tags.bool, tags.special(tags.variableName)], color: "#7c3aed" },
  { tag: [tags.processingInstruction, tags.string, tags.inserted], color: "#059669" },
  { tag: [tags.tagName], color: "var(--ui-accent)", fontWeight: "500" },
  { tag: [tags.attributeName], color: "#7c3aed" },
]);

const adwDarkHighlightStyle = HighlightStyle.define([
  { tag: tags.keyword, color: "var(--ui-accent)", fontWeight: "600" },
  { tag: [tags.name, tags.deleted, tags.character, tags.macroName], color: "#e5e7eb" },
  { tag: [tags.propertyName], color: "var(--ui-accent)" },
  { tag: [tags.function(tags.variableName), tags.labelName], color: "#60a5fa" },
  { tag: [tags.color, tags.constant(tags.name), tags.standard(tags.name)], color: "#fbbf24" },
  { tag: [tags.definition(tags.name), tags.separator], color: "#d1d5db" },
  { tag: [tags.typeName, tags.className, tags.number, tags.changed, tags.annotation, tags.modifier, tags.self, tags.namespace], color: "#f59e0b" },
  { tag: [tags.operator, tags.operatorKeyword, tags.url, tags.escape, tags.regexp, tags.link], color: "#2dd4bf" },
  { tag: [tags.meta, tags.comment], color: "#9ca3af", fontStyle: "italic" },
  { tag: tags.strong, fontWeight: "bold" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.heading, fontWeight: "bold", color: "var(--ui-accent)" },
  { tag: [tags.atom, tags.bool, tags.special(tags.variableName)], color: "#c084fc" },
  { tag: [tags.processingInstruction, tags.string, tags.inserted], color: "#34d399" },
  { tag: [tags.tagName], color: "var(--ui-accent)", fontWeight: "500" },
  { tag: [tags.attributeName], color: "#c084fc" },
]);

const adwEditorTheme = EditorView.theme({
  "&": {
    height: "100%",
    backgroundColor: "var(--ui-content-bg, var(--ui-window))",
    color: "var(--ui-label)",
    fontFamily: "var(--font-ui-mono)",
    fontSize: "var(--ui-font-body)",
  },
  ".cm-scroller": {
    overflow: "auto",
    fontFamily: "var(--font-ui-mono)",
  },
  // The room under the last line is the content's: a scroller's own padding
  // can leave it cut off at the window's bottom edge.
  ".cm-content": {
    padding: "10px 4px 40px",
    caretColor: "var(--ui-accent)",
  },
  ".cm-gutters": {
    backgroundColor: "transparent",
    color: "var(--ui-dim)",
    border: "none",
    paddingLeft: "6px",
  },
  ".cm-activeLineGutter": {
    backgroundColor: "transparent",
    color: "var(--ui-label)",
  },
  ".cm-activeLine": {
    backgroundColor: "rgb(128 128 128 / 0.08)",
  },
  ".cm-selectionBackground, ::selection": {
    backgroundColor: "color-mix(in srgb, var(--ui-accent) 28%, transparent)",
  },
  ".cm-cursor, .cm-dropCursor": {
    borderLeftColor: "var(--ui-accent)",
  },
  ".cm-matchingBracket, .cm-nonmatchingBracket": {
    backgroundColor: "color-mix(in srgb, var(--ui-accent) 20%, transparent)",
    outline: "1px solid color-mix(in srgb, var(--ui-accent) 55%, transparent)",
    borderRadius: "2px",
  },
  "&.cm-focused": {
    outline: "none",
  },
  ".cm-foldGutter .cm-gutterElement": {
    padding: "0 4px 0 2px",
    cursor: "pointer",
    color: "var(--ui-dim)",
    opacity: "0.55",
    transition: "opacity 120ms",
  },
  ".cm-gutters:hover .cm-foldGutter .cm-gutterElement": {
    opacity: "1",
  },
  ".cm-foldPlaceholder": {
    backgroundColor: "color-mix(in srgb, var(--ui-accent) 18%, transparent)",
    border: "none",
    color: "var(--ui-accent)",
    borderRadius: "4px",
    padding: "0 4px",
    margin: "0 2px",
  },
});

export const TextsApp: React.FC<TextsAppProps> = ({
  initialPath,
  windowId = "",
}) => {
  const host = useTextsHost();
  const previewIframeRef = React.useRef<HTMLIFrameElement | null>(null);
  const viewModeRef = React.useRef<EditorViewMode>("code");

  const handlePrint = React.useCallback(() => {
    const mode = viewModeRef.current;
    if (mode === "preview" && previewIframeRef.current?.contentWindow) {
      previewIframeRef.current.contentWindow.focus();
      previewIframeRef.current.contentWindow.print();
      return;
    }
    window.print();
  }, []);

  const menuHandlersRef = React.useRef({
    newDoc: () => {},
    openDoc: () => {},
    openDropped: (_path: string) => {},
    save: () => {},
    saveAs: () => {},
    discard: () => {},
    findReplace: () => {},
  });

  const handleMenuAction = React.useCallback((actionId: string) => {
    if (actionId === "texts:toggle-line-numbers") {
      setShowLineNumbers((v) => !v);
    } else if (actionId === "texts:toggle-syntax") {
      setEnableHighlight((v) => !v);
    } else if (actionId === "texts:toggle-word-wrap") {
      setWordWrap((v) => !v);
    } else if (actionId === "texts:toggle-active-line") {
      setHighlightLine((v) => !v);
    } else if (actionId === "texts:toggle-cursor-position") {
      setShowCursorPos((v) => !v);
    } else if (actionId === "edit:undo" || actionId === "edit:redo") {
      const view = viewRef.current;
      if (view) {
        view.focus();
        (actionId === "edit:undo" ? undo : redo)(view);
      }
    } else if (actionId === "texts:new") {
      menuHandlersRef.current.newDoc();
    } else if (actionId === "texts:open") {
      menuHandlersRef.current.openDoc();
    } else if (actionId === "texts:save") {
      menuHandlersRef.current.save();
    } else if (actionId === "texts:save-as") {
      menuHandlersRef.current.saveAs();
    } else if (actionId === "texts:discard") {
      menuHandlersRef.current.discard();
    } else if (actionId === "texts:find-replace") {
      menuHandlersRef.current.findReplace();
    } else if (actionId === "file:print" || actionId === "piloti:print-focused") {
      handlePrint();
    } else if (actionId.startsWith("piloti:open-path:")) {
      const droppedPath = actionId.slice("piloti:open-path:".length).trim();
      if (droppedPath) menuHandlersRef.current.openDropped(droppedPath);
    }
  }, [handlePrint]);

  React.useEffect(() => {
    const onPrintFocused = (detail: { windowId?: string } | undefined) => {
      if (detail?.windowId && windowId && detail.windowId !== windowId) return;
      handlePrint();
    };
    return host.onPrintFocused(onPrintFocused);
  }, [handlePrint, windowId, host]);
  const { decorations } = useAppChrome();
  const baseBridge = useIsolatedAppBridge(windowId, decorations === "client", handleMenuAction);
  const bridge = React.useMemo(
    () => (host.bridge ? { ...baseBridge, ...host.bridge } : baseBridge),
    [baseBridge, host],
  );
  const resolvedPath = React.useMemo(() => {
    if (initialPath) return host.normalizePath(initialPath);
    if (typeof window !== "undefined") {
      const p = new URLSearchParams(window.location.search).get("path");
      if (p) return host.normalizePath(p);
    }
    return null;
  }, [initialPath, host]);

  const [filePath, setFilePath] = React.useState<string | null>(resolvedPath);
  const [content, setContent] = React.useState("");
  const [savedContent, setSavedContent] = React.useState("");
  const [pendingDiscardAction, setPendingDiscardAction] = React.useState<"close" | "new" | "open" | null>(null);
  const [fileDialogMode, setFileDialogMode] = React.useState<"open" | "save" | null>(null);
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const filePathRef = React.useRef(filePath);
  filePathRef.current = filePath;
  const isDirty = content !== savedContent;
  const isDirtyRef = React.useRef(isDirty);
  isDirtyRef.current = isDirty;
  const savedContentRef = React.useRef(savedContent);
  savedContentRef.current = savedContent;
  const forceCloseRef = React.useRef(false);
  // The window is going: what it keeps from now on is free for the next one.
  const closingRef = React.useRef(false);
  // Unsaved edits restored over a file that changed since they were made.
  const staleEditsRef = React.useRef(false);
  const staleBaseRef = React.useRef<number | undefined>(undefined);
  const [drafts] = React.useState(() => createDrafts(host.vfs, host.draftsDir()));
  /** The draft of the open document when it has no file. */
  const untitledKeyRef = React.useRef<string | null>(null);
  /** The file of this path is being opened: what the window shows is not its text yet. */
  const loadingPathRef = React.useRef<string | null>(resolvedPath);
  const [conflictOpen, setConflictOpen] = React.useState(false);
  const [viewMode, setViewMode] = React.useState<EditorViewMode>("code");
  viewModeRef.current = viewMode;
  const [findOpen, setFindOpen] = React.useState(false);
  const [replaceOpen, setReplaceOpen] = React.useState(false);
  const [findQuery, setFindQuery] = React.useState("");
  const [replaceValue, setReplaceValue] = React.useState("");
  const [cursorPos, setCursorPos] = React.useState<{ ln: number; col: number }>({
    ln: 1,
    col: 1,
  });

  // Editor preferences (all on by default; persisted to .config/piloti-texts/settings.ini)
  const initialEditorPrefs = React.useMemo(
    () => host.readEditorPrefs(),
    [host]
  );
  const [showLineNumbers, setShowLineNumbers] = React.useState(
    () => initialEditorPrefs.lineNumbers !== "false"
  );
  const [enableHighlight, setEnableHighlight] = React.useState(
    () => initialEditorPrefs.syntaxHighlight !== "false"
  );
  const [wordWrap, setWordWrap] = React.useState(
    () => initialEditorPrefs.wordWrap !== "false"
  );
  const [highlightLine, setHighlightLine] = React.useState(
    () => initialEditorPrefs.activeLine !== "false"
  );
  const [showCursorPos, setShowCursorPos] = React.useState(
    () => initialEditorPrefs.cursorPosition !== "false"
  );
  const [indent, setIndent] = React.useState<IndentPrefs>(() => ({
    autoIndent: initialEditorPrefs.autoIndent !== "false",
    indentChar: initialEditorPrefs.indentChar === "tab" ? "tab" : "space",
    tabWidth: clampWidth(Number(initialEditorPrefs.tabWidth), 4),
    indentWidth: clampWidth(Number(initialEditorPrefs.indentWidth), 2),
  }));
  const infoPane = useInfoPane("texts-info", {
    read: () => ({
      open: initialEditorPrefs.infoPane === "true",
      width: Number(initialEditorPrefs.infoPaneWidth) || 240,
    }),
    write: (patch) => {
      host.writeEditorPrefs({
        ...(patch.open !== undefined ? { infoPane: patch.open } : {}),
        ...(patch.width !== undefined ? { infoPaneWidth: patch.width } : {}),
      });
    },
  });
  // No UI: fold markers sit next to line numbers unless `codeFolding=false`.
  const showCodeFolding = initialEditorPrefs.codeFolding !== "false";

  React.useEffect(() => {
    host.writeEditorPrefs({
      lineNumbers: showLineNumbers,
      syntaxHighlight: enableHighlight,
      wordWrap,
      activeLine: highlightLine,
      cursorPosition: showCursorPos,
      codeFolding: showCodeFolding,
      ...indent,
    });
  }, [
    indent,
    showLineNumbers,
    enableHighlight,
    wordWrap,
    highlightLine,
    showCursorPos,
    host,
    showCodeFolding,
  ]);
  const [editingTitle, setEditingTitle] = React.useState(false);
  const [draftTitle, setDraftTitle] = React.useState("");
  const [pendingRename, setPendingRename] = React.useState<{
    nextName: string;
    oldExt: string;
    newExt: string;
  } | null>(null);
  const titleInputRef = React.useRef<HTMLInputElement | null>(null);

  const isHtmlFile = React.useMemo(
    () => Boolean(filePath && /\.(html|htm)$/i.test(filePath)),
    [filePath],
  );
  const isSvgFile = React.useMemo(
    () => Boolean(filePath && /\.svg$/i.test(filePath)),
    [filePath],
  );
  const isPreviewable = React.useMemo(
    () =>
      Boolean(
        filePath && /\.(html|htm|md|markdown|json|svg|ini)$/i.test(filePath),
      ),
    [filePath],
  );

  React.useEffect(() => {
    if (!isPreviewable && viewMode !== "code") setViewMode("code");
  }, [isPreviewable, viewMode]);

  React.useEffect(() => {
    if (!editingTitle) return;
    requestAnimationFrame(() => {
      const input = titleInputRef.current;
      if (!input) return;
      input.focus();
      const dotIdx = input.value.lastIndexOf(".");
      const end = dotIdx > 0 ? dotIdx : input.value.length;
      input.setSelectionRange(0, end);
    });
  }, [editingTitle]);


  useWindowTitle(filePath ? getBaseName(filePath) : null);

  const persistNowRef = React.useRef<(path: string | null, options?: { view?: EditorView; closed?: boolean }) => void>(() => {});

  /** Points the open document at `path` without reading it again. */
  const keepAt = React.useCallback(
    (path: string) => {
      keptPathRef.current = path;
      restoredFilePathRef.current = path;
      filePathRef.current = path;
      setFilePath(path);
    },
    [],
  );

  /** The file or a folder above it was renamed or moved. */
  const followRename = React.useCallback(
    (oldPath: string, newPath: string) => {
      const current = filePathRef.current;
      if (!current) return;
      const from = host.normalizePath(current);
      const to = pathAfterRename(from, host.normalizePath(oldPath), host.normalizePath(newPath));
      if (!to) return;
      const map = readPersistedEditorStateMap(host);
      if (map[from]) {
        map[to] = map[from];
        delete map[from];
        host.writeState(EDITOR_STATE_KEY, map);
      }
      keepAt(to);
      persistNowRef.current(to);
      drafts.drop(from);
    },
    [drafts, host, keepAt],
  );

  React.useEffect(
    () => host.onRenamed(({ oldPath, newPath }) => followRename(oldPath, newPath)),
    [followRename, host],
  );

  const applyTitleRename = React.useCallback(
    (nextName: string) => {
      if (!filePath) return;
      const renamed = `${filePath.slice(0, filePath.lastIndexOf("/"))}/${nextName}`;
      void host.vfs.move(filePath, renamed).then(
        () => {
          host.moved?.(filePath, renamed);
          followRename(filePath, renamed);
          setSaveError(null);
        },
        (error) => {
          console.warn("Could not rename", filePath, error);
          setSaveError(error instanceof Error && error.message ? error.message : _("Failed to rename file."));
        },
      );
    },
    [filePath, followRename, host],
  );

  const commitTitleRename = React.useCallback(() => {
    setEditingTitle(false);
    if (!filePath) return;
    const currentName = getBaseName(filePath);
    const nextName = draftTitle.trim().replace(/[/\\]/g, "");
    if (!nextName || nextName === currentName) return;
    const oldExt = getFileExtension(currentName);
    const newExt = getFileExtension(nextName);
    if (oldExt !== newExt) {
      setPendingRename({ nextName, oldExt, newExt });
      return;
    }
    applyTitleRename(nextName);
  }, [applyTitleRename, draftTitle, filePath]);

  React.useEffect(() => {
    if (!editingTitle) return;
    const onPointerDown = (e: PointerEvent) => {
      if (titleInputRef.current?.contains(e.target as Node)) return;
      commitTitleRename();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [commitTitleRename, editingTitle]);

  React.useEffect(() => {
    if (!windowId) return;
    publishWindowMenuState(windowId, {
      "texts:toggle-line-numbers": { checked: showLineNumbers },
      "texts:toggle-syntax": { checked: enableHighlight },
      "texts:toggle-word-wrap": { checked: wordWrap },
      "texts:toggle-active-line": { checked: highlightLine },
      "texts:toggle-cursor-position": { checked: showCursorPos },
      "texts:discard": { disabled: !isDirty },
    });
  }, [
    enableHighlight,
    highlightLine,
    isDirty,
    showCursorPos,
    showLineNumbers,
    windowId,
    wordWrap,
  ]);
  const [isDark, setIsDark] = React.useState(() =>
    typeof document !== "undefined"
      ? document.documentElement.classList.contains("dark")
      : true,
  );

  React.useEffect(() => {
    if (typeof document === "undefined" || typeof MutationObserver === "undefined")
      return;
    const root = document.documentElement;
    const obs = new MutationObserver(() => {
      setIsDark(root.classList.contains("dark"));
    });
    obs.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => obs.disconnect();
  }, []);

  const editorHostRef = React.useRef<HTMLDivElement | null>(null);
  const viewRef = React.useRef<EditorView | null>(null);
  const findInputRef = React.useRef<HTMLInputElement | null>(null);
  const replaceInputRef = React.useRef<HTMLInputElement | null>(null);
  const contentRef = React.useRef(content);
  contentRef.current = content;

  React.useEffect(() => {
    setFilePath(resolvedPath);
  }, [resolvedPath]);

  const restoredFilePathRef = React.useRef<string | null>(null);
  // The path the open document just took (renamed, moved, first save): the
  // buffer stays, it is not opened again.
  const keptPathRef = React.useRef<string | null>(null);
  const saveTimerRef = React.useRef<number | null>(null);

  const persistEditorStateNow = React.useCallback(
    (
      targetPath: string | null,
      options?: { clearUnsaved?: boolean; view?: EditorView | null; closed?: boolean },
    ) => {
      const text = contentRef.current;
      const unsaved = !options?.clearUnsaved && text !== savedContentRef.current;
      if (!targetPath) {
        if (filePathRef.current) return;
        if (unsaved) {
          untitledKeyRef.current ??= newUntitledKey();
          drafts.keep({ key: untitledKeyRef.current, text, closed: options?.closed === true || closingRef.current });
        } else if (untitledKeyRef.current) drafts.drop(untitledKeyRef.current);
        return;
      }
      if (loadingPathRef.current === targetPath) return;
      const normPath = host.normalizePath(targetPath);
      const activeView = options?.view ?? viewRef.current;
      const cursor = activeView
        ? activeView.state.selection.main.head
        : (readPersistedEditorStateMap(host)[normPath]?.cursor ?? 0);
      const scrollTop = activeView
        ? Math.round(activeView.scrollDOM.scrollTop)
        : (readPersistedEditorStateMap(host)[normPath]?.scrollTop ?? 0);

      if (activeView) {
        // A file not saved yet has nowhere to keep them.
        void host.vfs
          .setMetadata(normPath, {
            "metadata::piloti-cursor": cursor,
            "metadata::piloti-scroll": scrollTop,
          })
          .catch(() => undefined);
      }

      if (unsaved) {
        // Stale edits stay so: they started from another text than the disk's.
        drafts.keep({
          key: normPath,
          text,
          baseHash: staleEditsRef.current ? staleBaseRef.current : textHash(savedContentRef.current),
        });
      } else drafts.drop(normPath);

      const map = readPersistedEditorStateMap(host);
      map[normPath] = {
        cursor,
        scrollTop,
        viewMode: viewModeRef.current,
        updatedAt: Date.now(),
      };
      host.writeState(EDITOR_STATE_KEY, map);
    },
    [drafts, host],
  );
  persistNowRef.current = persistEditorStateNow;

  const schedulePersistEditorState = React.useCallback(
    (targetPath: string | null) => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = null;
        persistEditorStateNow(targetPath);
      }, 400);
    },
    [persistEditorStateNow],
  );

  const restoreEditorViewState = React.useCallback(
    (view: EditorView, targetPath: string | null) => {
      const applyPosition = (savedCursor: number, savedScroll: number) => {
        if (viewRef.current !== view) return;
        const clampedCursor = Math.max(
          0,
          Math.min(savedCursor, view.state.doc.length),
        );
        if (view.state.selection.main.head !== clampedCursor) {
          view.dispatch({
            selection: { anchor: clampedCursor },
          });
        }
        const line = view.state.doc.lineAt(clampedCursor);
        setCursorPos({
          ln: line.number,
          col: clampedCursor - line.from + 1,
        });
        requestAnimationFrame(() => {
          if (viewRef.current !== view) return;
          if (savedScroll > 0) {
            view.scrollDOM.scrollTop = savedScroll;
          }
          if (mayTakeFocus(view.dom)) view.focus();
        });
      };

      if (!targetPath) {
        applyPosition(0, 0);
        return;
      }

      const normPath = host.normalizePath(targetPath);
      const persisted = readPersistedEditorStateMap(host)[normPath];
      const cachedCursor = persisted?.cursor ?? 0;
      const cachedScroll = persisted?.scrollTop ?? 0;
      applyPosition(cachedCursor, cachedScroll);

      if (persisted === undefined) {
        void host.vfs
          .metadata(normPath, ["metadata::piloti-cursor", "metadata::piloti-scroll"])
          .then((meta) => {
            const cursor = Number(meta["metadata::piloti-cursor"] ?? 0) || 0;
            const scroll = Number(meta["metadata::piloti-scroll"] ?? 0) || 0;
            if (cursor || scroll) applyPosition(cursor, scroll);
          })
          .catch(() => undefined);
      }
    },
    [host],
  );

  const saveEditorViewState = React.useCallback(
    (view: EditorView | null, targetPath: string | null) => {
      // Another document took the window: this one was kept before it did.
      if (targetPath !== filePathRef.current) return;
      persistEditorStateNow(targetPath, { view });
    },
    [persistEditorStateNow],
  );

  // The open file was trashed or deleted: saving would create it again.
  const [fileGone, setFileGone] = React.useState(false);

  React.useEffect(() => {
    setFileGone(false);
    if (!filePath) return;
    let cancelled = false;
    let first = keptPathRef.current !== filePath;
    // Once switched to another file, coming back opens it again.
    if (first) keptPathRef.current = null;
    const syncFromDisk = () => {
      // The first read opens the file; later ones follow outside changes.
      const force = first;
      first = false;
      if (!force) {
        // Checked with unsaved edits too.
        void host.vfs.stat(filePath).then(
          (stat) => {
            if (!cancelled) setFileGone(!stat);
          },
          () => undefined,
        );
      }
      if (!force && isDirtyRef.current) return;
      const normPath = host.normalizePath(filePath);
      void Promise.all([
        host.vfs.readText(filePath).catch(() => null),
        force ? drafts.read(normPath) : null,
      ]).then(([onDisk, draft]) => {
        if (cancelled) return;
        if (force) loadingPathRef.current = null;
        const persisted = force ? readPersistedEditorStateMap(host)[normPath] : undefined;
        const edits: Pick<Draft, "text" | "baseHash"> | undefined =
          draft ??
          (persisted?.unsavedContent !== undefined
            ? { text: persisted.unsavedContent, baseHash: persisted.baseHash }
            : undefined);
        // Gone since it was edited: its unsaved text is all that is left.
        if (onDisk === null && edits) setFileGone(true);
        if (onDisk === null && !edits) return;
        const next = onDisk ?? "";
        if (!force && (isDirtyRef.current || next === savedContentRef.current)) return;
        const restoredText = edits ? edits.text : next;
        staleBaseRef.current = edits?.baseHash;
        staleEditsRef.current =
          onDisk !== null &&
          restoredText !== next &&
          edits?.baseHash !== undefined &&
          edits.baseHash !== textHash(next);
        setSavedContent(next);
        savedContentRef.current = next;
        setContent(restoredText);
        contentRef.current = restoredText;
        if (persisted?.viewMode) {
          // Older state may name a view that is gone.
          setViewMode(persisted.viewMode === "preview" ? "preview" : "code");
        }
        const view = viewRef.current;
        if (view && view.state.doc.toString() !== restoredText) {
          view.dispatch({
            changes: { from: 0, to: view.state.doc.length, insert: restoredText },
            // Opening is not an edit: undo must not bring back an empty page.
            annotations: Transaction.addToHistory.of(!force),
          });
        }
        if (view && restoredFilePathRef.current !== filePath) {
          restoredFilePathRef.current = filePath;
          restoreEditorViewState(view, filePath);
        }
      });
    };
    // Only this file: the editor's own state writes (cursor, scroll) must not
    // trigger a re-read of the document. Calls once when in place.
    // Shared with other views of the file; not cached (an open document).
    const unsub = retainVfsWatch(host.vfs, filePath, () => syncFromDisk());
    return () => {
      cancelled = true;
      unsub();
    };
  }, [bridge, drafts, filePath, host, restoreEditorViewState]);

  /** The document got a file, or its text was discarded. */
  const dropUntitled = React.useCallback(() => {
    if (untitledKeyRef.current) drafts.drop(untitledKeyRef.current);
    untitledKeyRef.current = null;
  }, [drafts]);

  // One save at a time: a second Ctrl+S must not create a second new file.
  const savingRef = React.useRef<Promise<boolean> | null>(null);
  const handleSave = React.useCallback((options?: { overwrite?: boolean }): Promise<boolean> => {
    const save = async () => {
      const current = filePathRef.current;
      const textToSave = contentRef.current;
      let targetPath = current;
      try {
        targetPath ??= await unusedNewFilePath(host, "Untitled.txt");
        if (current && !options?.overwrite) {
          // Never silently over what another program wrote since it was read.
          const onDisk = await host.vfs.readText(current).catch(() => null);
          if (
            onDisk !== null &&
            onDisk !== textToSave &&
            (staleEditsRef.current || onDisk !== savedContentRef.current)
          ) {
            setPendingDiscardAction(null);
            setConflictOpen(true);
            return false;
          }
        }
        await host.vfs.write(targetPath, textToSave);
      } catch (error) {
        console.warn("Could not save", targetPath, error);
        setSaveError(error instanceof Error && error.message ? error.message : _("Failed to save file."));
        return false;
      }
      staleEditsRef.current = false;
      setFileGone(false);
      setSaveError(null);
      setSavedContent(textToSave);
      savedContentRef.current = textToSave;
      if (!current) {
        dropUntitled();
        keepAt(targetPath);
      }
      persistEditorStateNow(filePathRef.current, { clearUnsaved: true });
      return true;
    };
    savingRef.current ??= save().finally(() => {
      savingRef.current = null;
    });
    return savingRef.current;
  }, [dropUntitled, host, keepAt, persistEditorStateNow]);

  const handleSaveAs = React.useCallback(
    async (rawPath: string): Promise<boolean> => {
      const targetPath = host.normalizePath(rawPath);
      const textToSave = contentRef.current;
      try {
        await host.vfs.write(targetPath, textToSave);
      } catch (error) {
        console.warn("Could not save", targetPath, error);
        setSaveError(error instanceof Error && error.message ? error.message : _("Failed to save file."));
        return false;
      }
      staleEditsRef.current = false;
      setFileGone(false);
      setSaveError(null);
      setSavedContent(textToSave);
      savedContentRef.current = textToSave;
      // The edits are in the new file: the former one is as it was on disk.
      if (filePathRef.current) drafts.drop(host.normalizePath(filePathRef.current));
      dropUntitled();
      loadingPathRef.current = null;
      keepAt(targetPath);
      persistEditorStateNow(targetPath, { clearUnsaved: true });
      return true;
    },
    [drafts, dropUntitled, host, keepAt, persistEditorStateNow],
  );

  /** Shows another document (`null`: one without a file); the text of the last one is kept. */
  const switchTo = React.useCallback(
    (path: string | null, untitled?: Draft) => {
      if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
      persistEditorStateNow(filePathRef.current, { closed: true });
      const text = untitled?.text ?? "";
      untitledKeyRef.current = untitled?.key ?? null;
      keptPathRef.current = null;
      restoredFilePathRef.current = null;
      filePathRef.current = path;
      loadingPathRef.current = path;
      staleEditsRef.current = false;
      setFileGone(false);
      setSaveError(null);
      setFilePath(path);
      setSavedContent("");
      savedContentRef.current = "";
      setContent(text);
      contentRef.current = text;
      const view = viewRef.current;
      if (view && view.state.doc.toString() !== text) {
        view.dispatch({
          changes: { from: 0, to: view.state.doc.length, insert: text },
          annotations: Transaction.addToHistory.of(false),
        });
      }
      // It is this window's now.
      if (untitled) drafts.keep({ key: untitled.key, text });
      requestAnimationFrame(() => {
        const shown = viewRef.current;
        if (shown && mayTakeFocus(shown.dom)) shown.focus();
      });
    },
    [drafts, persistEditorStateNow],
  );

  // Opened without a file: the last text closed without being saved comes back.
  const startedEmptyRef = React.useRef(!resolvedPath);
  React.useEffect(() => {
    if (!startedEmptyRef.current) return;
    startedEmptyRef.current = false;
    void (async () => {
      const [last] = await drafts.untitled(await host.isOnlyWindow?.());
      if (last && !filePathRef.current && !contentRef.current && !untitledKeyRef.current) switchTo(null, last);
    })();
  }, [drafts, host, switchTo]);

  /** Unsaved text is kept, so only the setting asks before leaving it. */
  const mustConfirm = React.useCallback(() => isDirtyRef.current && host.confirmUnsavedOnClose(), [host]);

  const requestNew = React.useCallback(() => {
    if (mustConfirm()) {
      setPendingDiscardAction("new");
      return;
    }
    switchTo(null);
  }, [mustConfirm, switchTo]);

  /** The home folder: the Desktop's parent. */
  const homeDir = React.useCallback(() => host.userDir("DESKTOP").replace(/\/[^/]+\/?$/, ""), [host]);
  const [recentFiles, setRecentFiles] = React.useState<string[]>([]);
  const [untitledDrafts, setUntitledDrafts] = React.useState<Draft[]>([]);
  const loadRecents = React.useCallback(
    (open: boolean) => {
      if (!open) return;
      void (async () => {
        const all = await drafts.untitled(await host.isOnlyWindow?.());
        setUntitledDrafts(all.filter((d) => d.key !== untitledKeyRef.current));
      })();
      void readRecentFiles(host.vfs, homeDir(), 8, (_p, mime) => mime.startsWith("text/") || /json|xml|javascript|x-shellscript/.test(mime)).then(setRecentFiles);
    },
    [drafts, host, homeDir],
  );

  const openFileRef = React.useRef<(path: string) => void>(() => {});
  /** The desktop's file chooser when the host has one; else our own dialog. */
  const showOpenDialog = React.useCallback(() => {
    if (!host.chooseFiles) return setFileDialogMode("open");
    void host.chooseFiles({ title: _("Open…") }).then((paths) => {
      if (paths?.[0]) openFileRef.current(paths[0]);
    });
  }, [host]);

  const requestOpen = React.useCallback(() => {
    if (mustConfirm()) {
      setPendingDiscardAction("open");
      return;
    }
    showOpenDialog();
  }, [mustConfirm, showOpenDialog]);

  const handleOpenFile = React.useCallback(
    (targetPath: string) => {
      const path = host.normalizePath(targetPath);
      if (path !== filePathRef.current) switchTo(path);
    },
    [host, switchTo],
  );
  openFileRef.current = handleOpenFile;

  /** What to show (a dropped or recent file, kept text) once asked about the edits it replaces. */
  const openNextRef = React.useRef<(() => void) | null>(null);
  const requestShow = (show: () => void) => {
    if (!mustConfirm()) return show();
    openNextRef.current = show;
    setPendingDiscardAction("open");
  };
  const requestOpenPath = (path: string) => {
    if (host.normalizePath(path) !== filePathRef.current) requestShow(() => handleOpenFile(path));
  };
  // Files dragged from Folders open here, not into the text.
  useOpenDroppedItems(windowId, requestOpenPath);
  const openAfterDiscard = () => {
    const next = openNextRef.current;
    openNextRef.current = null;
    (next ?? showOpenDialog)();
  };

  const openFindReplace = React.useCallback(() => {
    setFindOpen(true);
    setReplaceOpen(true);
    requestAnimationFrame(() => {
      const target = findQuery ? replaceInputRef.current : findInputRef.current;
      target?.focus();
      target?.select();
    });
  }, [findQuery]);

  menuHandlersRef.current = {
    newDoc: requestNew,
    openDoc: requestOpen,
    openDropped: requestOpenPath,
    save: () => void handleSave(),
    saveAs: () => setFileDialogMode("save"),
    discard: () => void discardChanges(),
    findReplace: openFindReplace,
  };

  /** Drops the edits for what is on disk; Undo brings them back. */
  const reloadFromDisk = React.useCallback(async () => {
    setConflictOpen(false);
    const path = filePathRef.current;
    if (!path) return;
    const next = await host.vfs.readText(path).catch(() => null);
    if (next === null) return;
    staleEditsRef.current = false;
    setSavedContent(next);
    savedContentRef.current = next;
    setContent(next);
    contentRef.current = next;
    const view = viewRef.current;
    if (view) view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: next } });
    persistEditorStateNow(path, { clearUnsaved: true });
  }, [host, persistEditorStateNow]);

  /** Back to the text on disk, or to an empty document; Undo brings the edits back. */
  const discardChanges = async () => {
    if (!isDirtyRef.current) return;
    if (filePathRef.current) return reloadFromDisk();
    const view = viewRef.current;
    if (view) view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: "" } });
    setContent("");
    contentRef.current = "";
    persistEditorStateNow(null);
  };

  const performClose = React.useCallback(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    persistEditorStateNow(filePathRef.current);
    if (typeof window !== "undefined" && window.parent === window) {
      host.close(windowId);
    } else {
      bridge.closeWindow();
    }
  }, [bridge, persistEditorStateNow, windowId, host]);

  /** Closes once the unsaved text is on disk; asks if it cannot be kept there. */
  const closeKeeping = React.useCallback(async () => {
    closingRef.current = true;
    persistEditorStateNow(filePathRef.current);
    if (!(await drafts.flush())) return setPendingDiscardAction("close");
    forceCloseRef.current = true;
    performClose();
  }, [drafts, performClose, persistEditorStateNow]);

  /** Whether the window must stay open for now: to ask, or to finish writing. */
  const holdsClose = React.useCallback(() => {
    if (forceCloseRef.current) return false;
    if (mustConfirm()) return true;
    closingRef.current = true;
    persistEditorStateNow(filePathRef.current);
    return drafts.pending();
  }, [drafts, mustConfirm, persistEditorStateNow]);

  const requestClose = React.useCallback(() => {
    if (mustConfirm()) setPendingDiscardAction("close");
    else void closeKeeping();
  }, [closeKeeping, mustConfirm]);

  React.useEffect(() => {
    host.opened?.(filePath);
    if (filePath) void recordRecentFile(host.vfs, homeDir(), filePath);
  }, [filePath, host, homeDir]);

  React.useEffect(() => host.guardClose?.(holdsClose, requestClose), [holdsClose, host, requestClose]);

  React.useEffect(() => {
    if (!windowId) return;
    return host.onBeforeClose((detail, e) => {
      if (detail?.windowId !== windowId || !holdsClose()) return;
      e.preventDefault();
      requestClose();
    });
  }, [holdsClose, host, requestClose, windowId]);

  const persistText = React.useCallback(
    (next: string) => {
      closingRef.current = false;
      contentRef.current = next;
      setContent(next);
      schedulePersistEditorState(filePathRef.current);
    },
    [schedulePersistEditorState],
  );

  // Preferences live in CodeMirror compartments so toggling them (or the theme)
  // reconfigures the existing view instead of rebuilding it — undo history,
  // selection and folds survive.
  const compartmentsRef = React.useRef<{
    gutter: Compartment;
    activeLine: Compartment;
    wrap: Compartment;
    highlight: Compartment;
    indent: Compartment;
  } | null>(null);
  if (!compartmentsRef.current) {
    compartmentsRef.current = {
      gutter: new Compartment(),
      activeLine: new Compartment(),
      wrap: new Compartment(),
      highlight: new Compartment(),
      indent: new Compartment(),
    };
  }
  const editorPrefs = {
    showLineNumbers,
    showCodeFolding,
    highlightLine,
    wordWrap,
    enableHighlight,
    isDark,
    filePath,
    indent,
  };
  const editorPrefsRef = React.useRef(editorPrefs);
  editorPrefsRef.current = editorPrefs;

  const buildPrefExtensions = React.useCallback((prefs: typeof editorPrefs) => {
    const gutter: Extension[] = [];
    if (prefs.showLineNumbers) {
      gutter.push(lineNumbers(), highlightActiveLineGutter());
      if (prefs.showCodeFolding) {
        gutter.push(
          codeFolding({ placeholderText: "…" }),
          foldGutter({ openText: "⌄", closedText: "›" }),
        );
      }
    }
    const { autoIndent, indentChar, tabWidth, indentWidth } = prefs.indent;
    return {
      indent: [
        EditorState.tabSize.of(tabWidth),
        indentUnit.of(indentChar === "tab" ? "\t" : " ".repeat(indentWidth)),
        // Without auto indent Enter starts the next line at column 0.
        autoIndent ? [] : Prec.high(keymap.of([{ key: "Enter", run: insertNewline }])),
      ],
      gutter,
      activeLine: prefs.highlightLine ? [highlightActiveLine()] : [],
      wrap: prefs.wordWrap ? [EditorView.lineWrapping] : [],
      highlight: prefs.enableHighlight
        ? [
            syntaxHighlighting(
              prefs.isDark ? adwDarkHighlightStyle : adwLightHighlightStyle,
              { fallback: true },
            ),
            ...resolveLanguageExtension(prefs.filePath),
          ]
        : [],
    };
  }, []);

  // Create the view once per file (and when returning to Code mode).
  React.useEffect(() => {
    if (viewMode !== "code") {
      viewRef.current?.destroy();
      viewRef.current = null;
      return;
    }
    const mountEl = editorHostRef.current;
    const compartments = compartmentsRef.current;
    if (!mountEl || !compartments) return;

    const prefExts = buildPrefExtensions(editorPrefsRef.current);
    const extensions: Extension[] = [
      history(),
      bracketMatching(),
      keymap.of([indentWithTab, ...defaultKeymap, ...historyKeymap, ...foldKeymap]),
      adwEditorTheme,
      // Where the shell puts the keyboard when the window comes to the front.
      EditorView.contentAttributes.of({ "data-window-autofocus": "" }),
      findExtension,
      compartments.indent.of(prefExts.indent),
      compartments.gutter.of(prefExts.gutter),
      compartments.activeLine.of(prefExts.activeLine),
      compartments.wrap.of(prefExts.wrap),
      compartments.highlight.of(prefExts.highlight),
      EditorView.updateListener.of((update) => {
        if (update.docChanged) {
          persistText(update.state.doc.toString());
        }
        if (update.selectionSet || update.docChanged) {
          const head = update.state.selection.main.head;
          const line = update.state.doc.lineAt(head);
          setCursorPos({
            ln: line.number,
            col: head - line.from + 1,
          });
          schedulePersistEditorState(filePathRef.current);
        }
      }),
    ];

    const state = EditorState.create({
      doc: contentRef.current,
      extensions,
    });

    const view = new EditorView({ state, parent: mountEl });
    viewRef.current = view;
    if (!filePath || contentRef.current.length > 0) {
      restoredFilePathRef.current = filePath;
      restoreEditorViewState(view, filePath);
    } else {
      requestAnimationFrame(() => {
        if (mayTakeFocus(view.dom)) view.focus();
      });
    }
    const onScroll = () => {
      schedulePersistEditorState(filePathRef.current);
    };
    view.scrollDOM.addEventListener("scroll", onScroll, { passive: true });
    const handlePageHide = () => {
      persistNowRef.current(filePathRef.current, { view, closed: true });
    };
    window.addEventListener("pagehide", handlePageHide);
    return () => {
      window.removeEventListener("pagehide", handlePageHide);
      view.scrollDOM.removeEventListener("scroll", onScroll);
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      saveEditorViewState(view, filePath);
      view.destroy();
      viewRef.current = null;
    };
  }, [
    buildPrefExtensions,
    filePath,
    persistText,
    restoreEditorViewState,
    saveEditorViewState,
    schedulePersistEditorState,
    viewMode,
  ]);

  // Live-reconfigure preferences / theme on the existing view.
  React.useEffect(() => {
    const view = viewRef.current;
    const compartments = compartmentsRef.current;
    if (!view || !compartments) return;
    const prefExts = buildPrefExtensions(editorPrefsRef.current);
    view.dispatch({
      effects: [
        compartments.indent.reconfigure(prefExts.indent),
        compartments.gutter.reconfigure(prefExts.gutter),
        compartments.activeLine.reconfigure(prefExts.activeLine),
        compartments.wrap.reconfigure(prefExts.wrap),
        compartments.highlight.reconfigure(prefExts.highlight),
      ],
    });
  }, [
    buildPrefExtensions,
    enableHighlight,
    highlightLine,
    indent,
    isDark,
    showCodeFolding,
    showLineNumbers,
    wordWrap,
  ]);

  // The matches are marked in the document while the search or replace field is open.
  React.useEffect(() => {
    viewRef.current?.dispatch({ effects: findQueryEffect.of(findOpen || replaceOpen ? findQuery : "") });
  }, [findOpen, replaceOpen, findQuery]);

  const findMatchCount = React.useMemo(() => {
    const q = findQuery.trim().toLowerCase();
    if (!q) return 0;
    const hay = content.toLowerCase();
    let count = 0;
    let idx = 0;
    while ((idx = hay.indexOf(q, idx)) !== -1) {
      count += 1;
      idx += q.length;
    }
    return count;
  }, [content, findQuery]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    if (mod && e.shiftKey && key === "s") {
      e.preventDefault();
      e.stopPropagation();
      setFileDialogMode("save");
    } else if (mod && !e.shiftKey && key === "s") {
      e.preventDefault();
      e.stopPropagation();
      void handleSave();
    } else if (mod && key === "n") {
      e.preventDefault();
      e.stopPropagation();
      requestNew();
    } else if (mod && key === "o") {
      e.preventDefault();
      e.stopPropagation();
      requestOpen();
    } else if (mod && key === "h") {
      e.preventDefault();
      e.stopPropagation();
      openFindReplace();
    } else if (mod && key === "f") {
      e.preventDefault();
      e.stopPropagation();
      setFindOpen(true);
      // Already open: put the cursor back in the field and select what it holds.
      requestAnimationFrame(() => {
        findInputRef.current?.focus();
        findInputRef.current?.select();
      });
    } else if (e.key === "Escape" && (findOpen || replaceOpen)) {
      e.preventDefault();
      e.stopPropagation();
      if (replaceOpen) {
        setReplaceOpen(false);
        if (!findQuery.length) setFindOpen(false);
        viewRef.current?.focus();
      } else if (findQuery.length > 0) {
        setFindQuery("");
      } else {
        setFindOpen(false);
        viewRef.current?.focus();
      }
    }
  };

  return (
    <div
      data-drop-window-id={windowId}
      onKeyDown={handleKeyDown}
      className="flex h-full w-full flex-col overflow-hidden bg-ui-window text-ui-label"
    >
      {/* Headerbar */}
      <HeaderBar onClose={requestClose}>
        <HeaderBar.Start>
          <DropdownMenu onOpenChange={loadRecents}>
            <DropdownMenuTrigger render={<HeaderButton icon={FolderOpenIcon} label={_("Open")} />} />
            <DropdownMenuContent align="start" className="w-64">
              <DropdownMenuItem onClick={requestOpen}>
                {_("Open…")}
                <DropdownMenuShortcut>Ctrl+O</DropdownMenuShortcut>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {untitledDrafts.map((draft) => (
                <DropdownMenuItem key={draft.key} onClick={() => requestShow(() => switchTo(null, draft))}>
                  <FileTextIcon className="size-4" />
                  <span className="truncate">{draftName(draft) || _("Untitled")}</span>
                  <DropdownMenuShortcut>{_("Not saved")}</DropdownMenuShortcut>
                </DropdownMenuItem>
              ))}
              {recentFiles.length === 0 ? (
                <DropdownMenuItem disabled>{_("No Recent Documents")}</DropdownMenuItem>
              ) : (
                recentFiles.map((path) => (
                  <DropdownMenuItem key={path} title={path} onClick={() => requestOpenPath(path)}>
                    <ClockIcon className="size-4" />
                    <span className="truncate">{getBaseName(path)}</span>
                  </DropdownMenuItem>
                ))
              )}
            </DropdownMenuContent>
          </DropdownMenu>
          <HeaderButton
            icon={SaveIcon}
            label={_("Save")}
            disabled={!isDirty && !fileGone}
            className={cn((isDirty || fileGone) && "text-ui-accent")}
            onClick={() => void handleSave()}
          />
          {editingTitle && filePath ? (
            <input
              ref={titleInputRef}
              type="text"
              autoFocus
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              onBlur={commitTitleRename}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === "Enter") {
                  e.preventDefault();
                  commitTitleRename();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  setEditingTitle(false);
                }
              }}
              style={{ width: `${Math.max(8, draftTitle.length + 2)}ch` }}
              className="h-6 max-w-48 rounded-ui-control border border-ui-accent/70 bg-black/8 px-2 text-center text-ui-body font-semibold text-ui-label outline-none dark:bg-white/12"
            />
          ) : (
            <button
              type="button"
              disabled={!filePath}
              title={filePath ? _("Click to rename file") : undefined}
              onClick={() => {
                if (!filePath) return;
                setDraftTitle(getBaseName(filePath));
                setEditingTitle(true);
              }}
              className={cn(
                // Untitled, it is part of the title bar: it drags and zooms the window.
                "flex items-center truncate rounded-ui-control px-2 py-0.5 text-ui-body font-semibold text-ui-label transition-colors disabled:pointer-events-none",
                filePath &&
                  "hover-fill:bg-black/8 dark:hover-fill:bg-white/10",
              )}
            >
              <span className="truncate">
                {filePath ? getBaseName(filePath) : _("Untitled")}
              </span>
            </button>
          )}
        </HeaderBar.Start>
        <HeaderBar.End>
          <HeaderSearch
            open={findOpen}
            onOpenChange={(open) => {
              setFindOpen(open);
              if (!open) {
                setReplaceOpen(false);
                viewRef.current?.focus();
              }
            }}
            query={findQuery}
            onQueryChange={setFindQuery}
            placeholder={_("Find")}
            inputRef={findInputRef}
            onSubmit={(backwards) => {
              const view = viewRef.current;
              if (view) stepFind(view, findQuery, !backwards);
            }}
            status={findQuery.trim() ? _("%d found", findMatchCount) : undefined}
          />
          {isPreviewable && (
            <HeaderButton
              icon={EyeIcon}
              label={_("Preview")}
              aria-pressed={viewMode === "preview"}
              className={cn(viewMode === "preview" && "bg-black/10 dark:bg-white/15")}
              onClick={() => setViewMode((mode) => (mode === "preview" ? "code" : "preview"))}
            />
          )}
          <InfoPaneToggle pane={infoPane} />
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<HeaderButton icon={EllipsisVerticalIcon} label={_("Editor Preferences")} />}
            />
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem onClick={requestNew}>
                {_("New")}
                <DropdownMenuShortcut>Ctrl+N</DropdownMenuShortcut>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={requestOpen}>
                {_("Open…")}
                <DropdownMenuShortcut>Ctrl+O</DropdownMenuShortcut>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setFileDialogMode("save")}>
                {_("Save As…")}
                <DropdownMenuShortcut>Ctrl+Shift+S</DropdownMenuShortcut>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={openFindReplace}>
                {_("Find & Replace…")}
                <DropdownMenuShortcut>Ctrl+H</DropdownMenuShortcut>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuCheckboxItem
                checked={showLineNumbers}
                onClick={() => setShowLineNumbers((v) => !v)}
              >
                {_("Line Numbers")}
              </DropdownMenuCheckboxItem>
              <DropdownMenuCheckboxItem
                checked={enableHighlight}
                onClick={() => setEnableHighlight((v) => !v)}
              >
                {_("Syntax Highlighting")}
              </DropdownMenuCheckboxItem>
              <DropdownMenuCheckboxItem
                checked={wordWrap}
                onClick={() => setWordWrap((v) => !v)}
              >
                {_("Word Wrap")}
              </DropdownMenuCheckboxItem>
              <DropdownMenuCheckboxItem
                checked={highlightLine}
                onClick={() => setHighlightLine((v) => !v)}
              >
                {_("Active Line")}
              </DropdownMenuCheckboxItem>
              <DropdownMenuCheckboxItem
                checked={showCursorPos}
                onClick={() => setShowCursorPos((v) => !v)}
              >
                {_("Cursor Position")}
              </DropdownMenuCheckboxItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </HeaderBar.End>
      </HeaderBar>

      <ReplaceBar
        open={replaceOpen}
        findQuery={findQuery}
        onFindQueryChange={setFindQuery}
        replaceValue={replaceValue}
        onReplaceValueChange={setReplaceValue}
        matchCount={findMatchCount}
        findInputRef={findInputRef}
        replaceInputRef={replaceInputRef}
        onStepFind={(backwards) => {
          const view = viewRef.current;
          if (view) stepFind(view, findQuery, !backwards);
        }}
        onReplace={() => {
          const view = viewRef.current;
          if (view) replaceCurrentMatch(view, findQuery, replaceValue);
        }}
        onReplaceAll={() => {
          const view = viewRef.current;
          if (view) replaceAllMatches(view, findQuery, replaceValue);
        }}
        onClose={() => {
          setReplaceOpen(false);
          viewRef.current?.focus();
        }}
      />

      {saveError && (
        <Banner>
          <span role="alert">{saveError}</span>
          <button
            type="button"
            aria-label={_("Close")}
            onClick={() => setSaveError(null)}
            className="ml-2 inline-flex align-middle"
          >
            <XIcon className="size-3.5" />
          </button>
        </Banner>
      )}

      {fileGone && <Banner>{_("This file was trashed or deleted. Saving creates it again.")}</Banner>}

      <div className="flex min-h-0 flex-1">
      {/* Editor Body */}
      <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
        {viewMode === "preview" ? (
          isHtmlFile ? (
            <iframe
              ref={previewIframeRef}
              sandbox="allow-scripts allow-modals"
              srcDoc={content}
              title={filePath ? getBaseName(filePath) : _("Preview")}
              className="h-full w-full border-0 bg-white"
            />
          ) : isSvgFile ? (
            <div className="flex h-full w-full items-center justify-center overflow-auto bg-ui-window p-6">
              <img
                src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(content)}`}
                alt={filePath ? getBaseName(filePath) : "SVG"}
                className="max-h-full max-w-full object-contain"
              />
            </div>
          ) : /\.(json|ini)$/i.test(filePath ?? "") ? (
            <div className="h-full w-full overflow-auto bg-ui-window p-4 font-mono text-ui-body select-text">
              {(() => {
                try {
                  const parsed = /\.ini$/i.test(filePath ?? "")
                    ? parseIniText(content || "")
                    : JSON.parse(content || "null");
                  return (
                    <ObjectView
                      valueGetter={() => parsed}
                      name={filePath ? getBaseName(filePath) : ""}
                      showLineNumbers={false}
                      actionRenders={() => null}
                      style={
                        {
                          ...(isDark ? themeOneDark : themeGitHubLight),
                          backgroundColor: "transparent",
                          "--bigobjview-bg-color": "transparent",
                          "--bigobjview-type-boolean-color": "var(--ui-accent)",
                          "--bigobjview-type-object-object-color": "var(--ui-accent)",
                          "--bigobjview-type-object-array-color": "var(--ui-accent)",
                          fontSize: "var(--ui-font-body)",
                        } as React.CSSProperties
                      }
                      expandLevel={2}
                    />
                  );
                } catch (err) {
                  return (
                    <div className="rounded-ui-control border border-red-500/30 bg-red-500/10 p-3 text-red-400">
                      Invalid JSON: {String(err)}
                    </div>
                  );
                }
              })()}
            </div>
          ) : (
            <iframe
              sandbox=""
              srcDoc={markdownDocument(content, isDark)}
              title={filePath ? getBaseName(filePath) : _("Preview")}
              className="h-full w-full border-0"
            />
          )
        ) : (
          <div ref={editorHostRef} className="h-full w-full" />
        )}

        {showCursorPos && (
          <div
            data-testid="texts-status-pill"
            className="pointer-events-none absolute right-2.5 bottom-2 z-10 rounded-full border border-ui-border/60 bg-ui-group/90 px-2.5 py-0.5 font-mono text-ui-caption text-ui-dim shadow-xs backdrop-blur-md"
          >
            Ln {cursorPos.ln}, Col {cursorPos.col}
          </div>
        )}

        {pendingDiscardAction && (
          <UnsavedChangesDialog
            onCancel={() => {
              openNextRef.current = null;
              setPendingDiscardAction(null);
            }}
            onDiscard={() => {
              const action = pendingDiscardAction;
              setPendingDiscardAction(null);
              persistEditorStateNow(filePathRef.current, { clearUnsaved: true });
              // Gone for whatever keeps the text of the document left.
              setContent(savedContentRef.current);
              contentRef.current = savedContentRef.current;
              if (action === "close") {
                forceCloseRef.current = true;
                performClose();
              } else if (action === "new") {
                switchTo(null);
              } else {
                openAfterDiscard();
              }
            }}
            onSave={async () => {
              const ok = await handleSave();
              if (!ok) return;
              const action = pendingDiscardAction;
              setPendingDiscardAction(null);
              if (action === "close") {
                forceCloseRef.current = true;
                performClose();
              } else if (action === "new") {
                switchTo(null);
              } else {
                openAfterDiscard();
              }
            }}
          />
        )}

        <FilePathDialog
          open={fileDialogMode !== null}
          onOpenChange={(open) => {
            if (!open) setFileDialogMode(null);
          }}
          mode={fileDialogMode ?? "open"}
          vfs={host.vfs}
          initialPath={filePath ?? host.defaultNewFilePath("Untitled.txt")}
          title={fileDialogMode === "save" ? _("Save As…") : _("Open…")}
          confirmLabel={fileDialogMode === "save" ? _("Save") : _("Open")}
          onConfirm={(target) =>
            fileDialogMode === "save" ? handleSaveAs(target) : handleOpenFile(target)
          }
        />

        {conflictOpen && (
          <FileChangedDialog
            onCancel={() => setConflictOpen(false)}
            onReload={() => void reloadFromDisk()}
            onOverwrite={() => {
              setConflictOpen(false);
              void handleSave({ overwrite: true });
            }}
          />
        )}

        <Dialog
          open={Boolean(pendingRename)}
          onOpenChange={(open) => {
            if (!open) setPendingRename(null);
          }}
        >
          <DialogContent showCloseButton={false} className="sm:max-w-sm">
            <DialogHeader>
              <DialogTitle>{_("Change File Extension?")}</DialogTitle>
              <DialogDescription>
                {pendingRename
                  ? _(
                      "Are you sure you want to change the extension from \"%s\" to \"%s\"?",
                      pendingRename.oldExt || _("none"),
                      pendingRename.newExt || _("none"),
                    )
                  : ""}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <button
                type="button"
                onClick={() => setPendingRename(null)}
                className="rounded-ui-control bg-black/8 px-3 py-1.5 text-ui-body font-medium text-ui-label transition-colors hover-fill:bg-black/14 dark:bg-white/10 dark:hover-fill:bg-white/16"
              >
                {_("Cancel")}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (pendingRename) {
                    applyTitleRename(pendingRename.nextName);
                    setPendingRename(null);
                  }
                }}
                className="rounded-ui-control bg-ui-accent px-3 py-1.5 text-ui-body font-medium text-white transition-opacity hover-fill:opacity-90"
              >
                {_("Rename")}
              </button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
      <TextsInfoPane
        pane={infoPane}
        filePath={filePath}
        content={content}
        indent={indent}
        onIndentChange={(patch) => setIndent((prev) => ({ ...prev, ...patch }))}
        onOpenFolder={(folder) => host.apps.launch("nautilus", { payload: folder })}
      />
      </div>
    </div>
  );
};
