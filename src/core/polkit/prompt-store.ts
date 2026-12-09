import { applyPolkitEvent, type PolkitEvent, type PolkitRequest } from "@/core/polkit/agent-events";

/** What the dialog sends back to the agent. */
export interface PolkitAnswers {
  answer(id: string, text: string): void;
  identity(id: string, name: string): void;
  cancel(id: string): void;
}

let requests: readonly PolkitRequest[] = [];
let answers: PolkitAnswers | null = null;
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((l) => l());

export const polkitPrompts = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  snapshot: () => requests,
  /** The engine side: where answers go, and what the agent says. */
  connect(next: PolkitAnswers | null) {
    answers = next;
    if (!next) {
      requests = [];
      emit();
    }
  },
  push(event: PolkitEvent) {
    requests = applyPolkitEvent(requests, event);
    emit();
  },
  /** The dialog side. */
  answer: (id: string, text: string) => answers?.answer(id, text),
  chooseIdentity: (id: string, name: string) => answers?.identity(id, name),
  cancel: (id: string) => answers?.cancel(id),
};
