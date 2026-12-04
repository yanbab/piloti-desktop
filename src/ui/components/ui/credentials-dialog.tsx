import * as React from "react";
import { _ } from "@/core/util/i18n";
import type { GvfsCredentials } from "@/core/files/gvfs-locations";
import { Button } from "@/ui/components/ui/button";
import { Input } from "@/ui/components/ui/input";
import { ModalSheet } from "@/ui/components/ui/modal-sheet";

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
  const titleId = React.useId();
  const [values, setValues] = React.useState<GvfsCredentials>({});
  const labels: Record<Field, string> = {
    user: _("User name"),
    domain: _("Domain"),
    password: _("Password"),
  };

  return (
    <ModalSheet
      as="form"
      labelledBy={titleId}
      onDismiss={onCancel}
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(values);
      }}
    >
      <h2 id={titleId} className="ui-modal-title">
        {_("Authentication Required")}
      </h2>
      <p className="ui-modal-description break-all">{location}</p>
      {message && <p className="ui-modal-error">{message}</p>}
      <div className="ui-modal-fields">
        {fields.map((field, index) => (
          <label key={field} className="ui-modal-field">
            {labels[field]}
            <Input
              autoFocus={index === 0}
              type={field === "password" ? "password" : "text"}
              autoComplete="off"
              value={values[field] ?? ""}
              onChange={(event) =>
                setValues((v) => ({ ...v, [field]: event.target.value }))
              }
            />
          </label>
        ))}
      </div>
      <div className="ui-modal-actions">
        <Button type="button" variant="secondary" onClick={onCancel}>
          {_("Cancel")}
        </Button>
        {allowAnonymous && (
          <Button
            type="button"
            variant="secondary"
            onClick={() => onSubmit({ anonymous: true })}
          >
            {_("Guest")}
          </Button>
        )}
        <Button type="submit">{_("Connect")}</Button>
      </div>
    </ModalSheet>
  );
}
