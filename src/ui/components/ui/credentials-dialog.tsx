import * as React from "react";
import { _ } from "@/core/util/i18n";
import type { GvfsCredentials } from "@/core/files/gvfs-locations";

type Field = "user" | "domain" | "password";

/** In-window prompt for the login a server asked for when mounting. */
export function CredentialsDialog({
  location,
  fields,
  onSubmit,
  onCancel,
  allowAnonymous,
  message,
}: {
  location: string;
  fields: readonly Field[];
  onSubmit: (credentials: GvfsCredentials) => void;
  onCancel: () => void;
  /** Offers to connect without a login. */
  allowAnonymous?: boolean;
  /** Why it is asked again (a wrong password). */
  message?: string;
}) {
  const [values, setValues] = React.useState<GvfsCredentials>({});
  const labels: Record<Field, string> = { user: _("User name"), domain: _("Domain"), password: _("Password") };
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="gvfs-login-title"
      className="absolute inset-0 z-30 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
    >
      <form
        className="w-full text-ui-label max-w-xs rounded-2xl border border-ui-border bg-ui-overlay/95 p-5 shadow-2xl backdrop-blur-2xl"
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            onCancel();
          }
        }}
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit(values);
        }}
      >
        <h2 id="gvfs-login-title" className="text-ui-title font-semibold text-ui-label">
          {_("Authentication Required")}
        </h2>
        <p className="mt-1 break-all text-ui-body text-ui-label-secondary">{location}</p>
        {message && <p className="mt-2 text-ui-body text-red-500">{message}</p>}
        <div className="mt-3 flex flex-col gap-2">
          {fields.map((field, index) => (
            <label key={field} className="flex flex-col gap-1 text-ui-body text-ui-label">
              {labels[field]}
              <input
                autoFocus={index === 0}
                type={field === "password" ? "password" : "text"}
                autoComplete="off"
                value={values[field] ?? ""}
                onChange={(event) => setValues((v) => ({ ...v, [field]: event.target.value }))}
                className="rounded-ui-control border border-ui-border bg-transparent px-2 py-1 text-ui-body outline-none focus:border-ui-accent"
              />
            </label>
          ))}
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-ui-control bg-black/8 px-3 py-1.5 text-ui-body font-medium text-ui-label transition-colors hover-fill:bg-black/14 dark:bg-white/10 dark:hover-fill:bg-white/16"
          >
            {_("Cancel")}
          </button>
          {allowAnonymous && (
            <button
              type="button"
              onClick={() => onSubmit({ anonymous: true })}
              className="rounded-ui-control bg-black/8 px-3 py-1.5 text-ui-body font-medium text-ui-label transition-colors hover-fill:bg-black/14 dark:bg-white/10 dark:hover-fill:bg-white/16"
            >
              {_("Guest")}
            </button>
          )}
          <button
            type="submit"
            className="rounded-ui-control bg-ui-accent px-3 py-1.5 text-ui-body font-medium text-white transition-opacity hover-fill:opacity-90"
          >
            {_("Connect")}
          </button>
        </div>
      </form>
    </div>
  );
}
