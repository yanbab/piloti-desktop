import * as React from "react";
import {
  GroupedForm,
  GroupedFormGroup,
  GroupedFormRow,
  GroupedFormRowControl,
  GroupedFormRowDescription,
  GroupedFormRowLabel,
  GroupedFormRowTitle,
  GroupedFormSection,
  GroupedFormSectionTitle,
} from "@/ui/components/ui/grouped-form";
import { Button } from "@/ui/components/ui/button";
import { Input } from "@/ui/components/ui/input";
import { Switch } from "@/ui/components/ui/switch";
import { FilePathDialog } from "@/ui/components/ui/file-path-dialog";
import { UserAvatar } from "@/ui/components/ui/user-avatar";
import { usePiloti } from "@/platform/shared/piloti";
import {
  createUserAccount,
  listUserAccounts,
  setUserPassword,
  setUserPicture,
  type AccountResult,
  type UserAccount,
} from "@/platform/shared/system-commands";
import { VFS_HOME } from "@/core/state/vfs-home";
import { _ } from "@/core/util/i18n";

/** What Linux accepts as a login name. */
const USER_NAME = /^[a-z_][a-z0-9_-]{0,31}$/;

/** The picture's bytes as an address; the browser tells the format from them. */
function pictureUrl(bytes: Uint8Array | null): string | undefined {
  return bytes?.length ? URL.createObjectURL(new Blob([bytes.slice()], bytes[0] === 0x3c ? { type: "image/svg+xml" } : {})) : undefined;
}

function Field({
  title,
  value,
  onChange,
  secret,
}: {
  title: string;
  value: string;
  onChange: (value: string) => void;
  secret?: boolean;
}) {
  return (
    <GroupedFormRow>
      <GroupedFormRowLabel>
        <GroupedFormRowTitle>{title}</GroupedFormRowTitle>
      </GroupedFormRowLabel>
      <GroupedFormRowControl>
        <Input
          aria-label={title}
          type={secret ? "password" : "text"}
          autoComplete={secret ? "new-password" : "off"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </GroupedFormRowControl>
    </GroupedFormRow>
  );
}

export function UsersPane() {
  const piloti = usePiloti();
  const [users, setUsers] = React.useState<UserAccount[] | null>();
  const [pictures, setPictures] = React.useState<Record<string, string>>({});
  const [error, setError] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [passwordFor, setPasswordFor] = React.useState<string>();
  const [pictureFor, setPictureFor] = React.useState<string>();
  const [password, setPassword] = React.useState("");
  const [adding, setAdding] = React.useState(false);
  const [realName, setRealName] = React.useState("");
  const [userName, setUserName] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [administrator, setAdministrator] = React.useState(false);

  const reload = React.useCallback(async () => {
    const found = await listUserAccounts(piloti, VFS_HOME.slice(VFS_HOME.lastIndexOf("/") + 1));
    setUsers(found);
    const read = await Promise.all(
      (found ?? []).map(async (user) => [user.path, pictureUrl(await piloti.vfs.read(user.iconFile).catch(() => null))] as const),
    );
    setPictures(Object.fromEntries(read.filter((entry): entry is [string, string] => Boolean(entry[1]))));
  }, [piloti]);
  React.useEffect(() => void reload(), [reload]);
  React.useEffect(() => () => Object.values(pictures).forEach((url) => URL.revokeObjectURL(url)), [pictures]);

  const run = async (action: () => Promise<AccountResult>) => {
    setBusy(true);
    setError("");
    const result = await action();
    if (!result.ok) setError(result.error);
    await reload();
    setBusy(false);
    return result.ok;
  };

  if (users === undefined) return null;
  if (users === null) {
    return (
      <GroupedForm>
        <GroupedFormSection>
          <GroupedFormGroup>
            <GroupedFormRow>
              <GroupedFormRowDescription>{_("The accounts service is not available.")}</GroupedFormRowDescription>
            </GroupedFormRow>
          </GroupedFormGroup>
        </GroupedFormSection>
      </GroupedForm>
    );
  }
  return (
    <GroupedForm>
      <GroupedFormSection>
        <GroupedFormGroup>
          {users.map((user) => (
            <React.Fragment key={user.path}>
              <GroupedFormRow>
                <UserAvatar name={user.realName || user.userName} src={pictures[user.path]} />
                <GroupedFormRowLabel>
                  <GroupedFormRowTitle>{user.realName || user.userName}</GroupedFormRowTitle>
                  <GroupedFormRowDescription>
                    {`${user.userName} · ${user.administrator ? _("Administrator") : _("Standard")}`}
                  </GroupedFormRowDescription>
                </GroupedFormRowLabel>
                <GroupedFormRowControl>
                  <Button variant="outline" size="sm" disabled={busy} onClick={() => setPictureFor(user.path)}>
                    {_("Picture…")}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => {
                      setPassword("");
                      setPasswordFor(passwordFor === user.path ? undefined : user.path);
                    }}
                  >
                    {_("Password…")}
                  </Button>
                </GroupedFormRowControl>
              </GroupedFormRow>
              {passwordFor === user.path && (
                <>
                  <Field title={_("New password")} value={password} onChange={setPassword} secret />
                  <GroupedFormRow>
                    <GroupedFormRowControl>
                      <Button
                        size="sm"
                        disabled={busy || !password}
                        onClick={async () => {
                          if (await run(() => setUserPassword(piloti, user.path, password))) {
                            setPassword("");
                            setPasswordFor(undefined);
                          }
                        }}
                      >
                        {_("Change password")}
                      </Button>
                    </GroupedFormRowControl>
                  </GroupedFormRow>
                </>
              )}
            </React.Fragment>
          ))}
        </GroupedFormGroup>
      </GroupedFormSection>

      <GroupedFormSection>
        <GroupedFormSectionTitle>{_("Add user")}</GroupedFormSectionTitle>
        <GroupedFormGroup>
          {adding ? (
            <>
              <Field title={_("Full name")} value={realName} onChange={setRealName} />
              <Field title={_("User name")} value={userName} onChange={setUserName} />
              <Field title={_("Password")} value={newPassword} onChange={setNewPassword} secret />
              <GroupedFormRow>
                <GroupedFormRowLabel>
                  <GroupedFormRowTitle>{_("Administrator")}</GroupedFormRowTitle>
                </GroupedFormRowLabel>
                <GroupedFormRowControl>
                  <Switch checked={administrator} onCheckedChange={(on) => setAdministrator(Boolean(on))} />
                </GroupedFormRowControl>
              </GroupedFormRow>
              <GroupedFormRow>
                <GroupedFormRowControl>
                  <Button variant="outline" size="sm" onClick={() => setAdding(false)}>
                    {_("Cancel")}
                  </Button>
                  <Button
                    size="sm"
                    disabled={busy || !USER_NAME.test(userName) || !newPassword}
                    onClick={async () => {
                      const user = { userName, realName, administrator, password: newPassword };
                      if (await run(() => createUserAccount(piloti, user))) {
                        setAdding(false);
                        setRealName("");
                        setUserName("");
                        setNewPassword("");
                        setAdministrator(false);
                      }
                    }}
                  >
                    {_("Add user")}
                  </Button>
                </GroupedFormRowControl>
              </GroupedFormRow>
            </>
          ) : (
            <GroupedFormRow>
              <GroupedFormRowControl>
                <Button variant="outline" size="sm" onClick={() => setAdding(true)}>
                  {_("Add user…")}
                </Button>
              </GroupedFormRowControl>
            </GroupedFormRow>
          )}
          {error && (
            <GroupedFormRow>
              <GroupedFormRowDescription>{error}</GroupedFormRowDescription>
            </GroupedFormRow>
          )}
        </GroupedFormGroup>
      </GroupedFormSection>

      {pictureFor && (
        <FilePathDialog
          open
          onOpenChange={(open) => !open && setPictureFor(undefined)}
          mode="open"
          vfs={piloti.vfs}
          initialPath={`${VFS_HOME}/`}
          title={_("Picture…")}
          confirmLabel={_("Open")}
          filter={(name) => /\.(png|jpe?g|webp|svg)$/i.test(name)}
          onConfirm={(path) => run(() => setUserPicture(piloti, pictureFor, path))}
        />
      )}
    </GroupedForm>
  );
}
