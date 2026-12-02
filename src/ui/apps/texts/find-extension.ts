import { StateEffect, StateField, type Extension } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate } from "@codemirror/view";
import { findMatches, stepMatch } from "@/core/text/find-matches";

/** Sets the text Editor is searching for; its matches are marked in the document. */
export const setFindQuery = StateEffect.define<string>();

const findQuery = StateField.define<string>({
  create: () => "",
  update(value, tr) {
    for (const effect of tr.effects) if (effect.is(setFindQuery)) return effect.value;
    return value;
  },
});

const matchMark = Decoration.mark({ class: "cm-find-match" });
const currentMark = Decoration.mark({ class: "cm-find-match cm-find-current" });

const marker = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = this.build(view);
    }
    update(update: ViewUpdate) {
      if (update.docChanged || update.selectionSet || update.transactions.some((t) => t.effects.some((e) => e.is(setFindQuery)))) {
        this.decorations = this.build(update.view);
      }
    }
    build(view: EditorView): DecorationSet {
      const { state } = view;
      const { from, to } = state.selection.main;
      const matches = findMatches(state.doc.toString(), state.field(findQuery));
      return Decoration.set(
        matches.map((m) => (m.from === from && m.to === to ? currentMark : matchMark).range(m.from, m.to)),
      );
    }
  },
  { decorations: (plugin) => plugin.decorations },
);

const theme = EditorView.baseTheme({
  ".cm-find-match": { backgroundColor: "color-mix(in srgb, var(--ui-accent, #3584e4) 28%, transparent)", borderRadius: "2px" },
  ".cm-find-current": { backgroundColor: "color-mix(in srgb, var(--ui-accent, #3584e4) 55%, transparent)" },
});

/** Marks the matches of the query set with `setFindQuery`. */
export const findExtension: Extension = [findQuery, marker, theme];

/** Selects the next (or previous) match of `query` and scrolls to it; the number of matches. */
export function stepFind(view: EditorView, query: string, forward: boolean): number {
  const matches = findMatches(view.state.doc.toString(), query);
  const target = stepMatch(matches, view.state.selection.main, forward);
  if (target) {
    view.dispatch({
      selection: { anchor: target.from, head: target.to },
      effects: EditorView.scrollIntoView(target.from, { y: "center" }),
    });
  }
  return matches.length;
}
