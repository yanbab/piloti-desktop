import * as React from "react";
import { polkitPrompts } from "@/core/polkit/prompt-store";
import type { PolkitRequest } from "@/core/polkit/agent-events";
import { _ } from "@/core/util/i18n";
import { Button } from "@/ui/components/ui/button";
import { ModalSheet } from "@/ui/components/ui/modal-sheet";
import { ShieldCheckIcon } from "@/ui/components/ui/symbols";

/**
 * The administrator-password prompt. The password goes from this field to the
 * polkit agent process (`piloti-polkit-agent`) and nowhere else: it is read
 * from the input at submit, never kept in React state, and the field is
 * cleared at once.
 */
export function PolkitPrompt() {
  const requests = React.useSyncExternalStore(polkitPrompts.subscribe, polkitPrompts.snapshot);
  const current = requests[0];
  if (!current) return null;
  // A new request is a new form: nothing typed for the last one carries over.
  return <PolkitSheet key={`${current.id}:${current.identity}:${current.retry}`} request={current} />;
}

function PolkitSheet({ request }: { request: PolkitRequest }) {
  const input = React.useRef<HTMLInputElement>(null);
  const waiting = request.prompt === null;
  const details = Object.entries(request.details).filter(([k]) => k === "program" || k === "command_line" || k === "user");

  // `autoFocus` is skipped while the field is disabled, waiting for polkit's
  // question: focus it once the question is there.
  React.useEffect(() => {
    if (waiting) return;
    const frame = requestAnimationFrame(() => input.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [waiting]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const field = input.current;
    if (!field || waiting) return;
    const text = field.value;
    field.value = "";
    polkitPrompts.answer(request.id, text);
  };

  return (
    <ModalSheet
      scope="portal"
      size="md"
      as="form"
      onSubmit={submit}
      role="alertdialog"
      labelledBy="polkit-title"
      onDismiss={() => polkitPrompts.cancel(request.id)}
    >
      <div className="mb-3 flex items-center gap-2.5">
        <ShieldCheckIcon className="size-5 shrink-0 text-ui-accent" />
        <div className="min-w-0">
          <h3 id="polkit-title" className="text-ui-body font-bold">
            {_("Authentication Required")}
          </h3>
          <p className="truncate font-mono text-ui-small text-ui-label-secondary">{request.action}</p>
        </div>
      </div>

      <p className="mb-3 text-ui-small leading-relaxed text-ui-label-secondary">{request.message}</p>

      {details.length > 0 && (
        <dl className="mb-3 space-y-0.5 rounded-ui-control bg-black/5 px-2.5 py-1.5 text-ui-small dark:bg-white/8">
          {details.map(([k, v]) => (
            <div key={k} className="flex gap-2">
              <dt className="shrink-0 text-ui-label-secondary">{k === "command_line" ? _("Command") : k === "program" ? _("Program") : _("User")}</dt>
              <dd className="min-w-0 truncate font-mono">{v}</dd>
            </div>
          ))}
        </dl>
      )}

      {request.identities.length > 1 && (
        <label className="mb-2 flex items-center gap-2 text-ui-small">
          <span className="text-ui-label-secondary">{_("Authenticate as")}</span>
          <select
            value={request.identity}
            onChange={(e) => polkitPrompts.chooseIdentity(request.id, e.target.value)}
            className="h-7 rounded-ui-control border border-ui-separator bg-black/5 px-2 text-ui-body dark:bg-white/10"
          >
            {request.identities.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
      )}

      <label className="mb-1 block text-ui-small font-medium text-ui-label-secondary" htmlFor="polkit-secret">
        {request.prompt?.text || _("Password:")}
      </label>
      <input
        id="polkit-secret"
        ref={input}
        type={request.prompt?.echo ? "text" : "password"}
        autoFocus
        autoComplete="off"
        spellCheck={false}
        disabled={waiting}
        className="h-8 w-full rounded-ui-control border border-ui-separator bg-black/5 px-2 text-ui-body text-ui-label outline-none focus:border-ui-accent dark:bg-white/10"
      />
      <p role="status" className="mt-1.5 min-h-4 text-ui-small text-rose-500">
        {request.retry && !request.note ? _("Sorry, that didn't work. Please try again.") : (request.note ?? "")}
      </p>

      <div className="mt-3 flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={() => polkitPrompts.cancel(request.id)}>
          {_("Cancel")}
        </Button>
        <Button type="submit" disabled={waiting}>
          {_("Authenticate")}
        </Button>
      </div>
    </ModalSheet>
  );
}
