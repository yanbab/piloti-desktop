import { describe, expect, test } from "bun:test";
import { createAppTypeahead, TYPEAHEAD_GIVE_UP_MS, type TypeaheadEnv } from "@/ui/context/windows/app-typeahead";

function fake() {
  const log = { removed: 0, restored: 0, timers: [] as Array<() => void>, cleared: 0, focused: true };
  const field = { value: "", focus: () => {}, remove: () => void log.removed++ };
  const env: TypeaheadEnv = {
    createField: () => field,
    hasKeyboard: () => log.focused,
    restoreKeyboard: () => void log.restored++,
    setTimer: (run, ms) => {
      expect(ms).toBe(TYPEAHEAD_GIVE_UP_MS);
      log.timers.push(run);
      return log.timers.length;
    },
    clearTimer: () => void log.cleared++,
  };
  return { log, field, ta: createAppTypeahead(env) };
}

describe("app typeahead", () => {
  test("holds the keys until the app is ready, then hands them over once", () => {
    const { log, field, ta } = fake();
    ta.begin("a");
    field.value = "ls -l";
    expect(ta.has("a")).toBe(true);
    expect(ta.take("a")).toBe("ls -l");
    expect(log.removed).toBe(1);
    expect(log.cleared).toBe(1);
    expect(ta.take("a")).toBe("");
  });

  test("one field at a time", () => {
    const { log, ta } = fake();
    ta.begin("a");
    ta.begin("b");
    expect(log.timers.length).toBe(1);
    expect(ta.has("b")).toBe(false);
  });

  test("gives the keyboard back when the app never comes", () => {
    const { log, ta } = fake();
    ta.begin("a");
    log.timers[0]!();
    expect(ta.has("a")).toBe(false);
    expect(log.restored).toBe(1);
  });

  test("does not take the keyboard back from somewhere else", () => {
    const { log, ta } = fake();
    ta.begin("a");
    log.focused = false;
    ta.cancel("a");
    expect(log.restored).toBe(0);
  });
});
