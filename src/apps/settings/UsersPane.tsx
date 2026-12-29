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
import { PlusIcon } from "lucide-react";
import { Button } from "@/ui/components/ui/button";
import { HeaderBar } from "@/ui/components/elements/header-bar";
import { Input } from "@/ui/components/ui/input";
import { Switch } from "@/ui/components/ui/switch";
import { FilePathDialog } from "@/ui/components/ui/file-path-dialog";
import { pictureUrl, UserAvatar } from "@/ui/components/ui/user-avatar";
import { usePiloti } from "@/platform/shared/piloti";
import {
  setAutologin,
  createUserAccount,
  listUserAccounts,
  setUserPassword,
  setUserPicture,
  type AccountResult,
  type UserAccount,
} from "@/platform/shared/system-commands";
import { hostFiles } from "@/core/files/host-files";
import { GDM_CONFIGS, GREETD_CONFIG, readAutologin, readGdmAutologin } from "@/core/install/autologin";
import { useCapabilities } from "@/ui/hooks/use-capabilities";
import { VFS_HOME } from "@/core/state/vfs-home";
import { _ } from "@/core/util/i18n";

/** What Linux accepts as a login name. */
const USER_NAME = /^[a-z_][a-z0-9_-]{0,31}$/;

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
  const { systemServices } = useCapabilities();
  // greetd's automatic login: `undefined` where there is no greetd (not offered), `null` for nobody.
  const [autologin, setAutologinUser] = React.useState<string | null | undefined>();

  const readAutologinUser = React.useCallback(async () => {
    if (!systemServices) return setAutologinUser(undefined);
    const read = async (path: string) => {
      const result = await hostFiles(piloti).readText(path).catch(() => null);
      return result ? result.match<string | undefined>({ Ok: (text) => text, Err: () => undefined }) : undefined;
    };
    // greetd or GDM: offered when either config is there, shown from whichever has a user.
    const [greetd, ...gdm] = await Promise.all([GREETD_CONFIG, ...GDM_CONFIGS].map(read));
    if (greetd === undefined && gdm.every((text) => text === undefined)) return setAutologinUser(undefined);
    const user =
      (greetd === undefined ? null : readAutologin(greetd)) ??
      gdm.map((text) => (text === undefined ? null : readGdmAutologin(text))).find(Boolean) ??
      null;
    setAutologinUser(user);
  }, [piloti, systemServices]);

  const reload = React.useCallback(async () => {
    void readAutologinUser();
    const found = await listUserAccounts(piloti, VFS_HOME.slice(VFS_HOME.lastIndexOf("/") + 1));
    setUsers(found);
    const read = await Promise.all(
      (found ?? []).map(async (user) => [user.path, pictureUrl(await piloti.vfs.read(user.iconFile).catch(() => null))] as const),
    );
    setPictures(Object.fromEntries(read.filter((entry): entry is [string, string] => Boolean(entry[1]))));
  }, [piloti, readAutologinUser]);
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
              {autologin !== undefined && (
                <GroupedFormRow>
                  <GroupedFormRowLabel>
                    <GroupedFormRowTitle>{_("Log in automatically")}</GroupedFormRowTitle>
                    <GroupedFormRowDescription>{_("Skip the login screen when the computer starts.")}</GroupedFormRowDescription>
                  </GroupedFormRowLabel>
                  <GroupedFormRowControl>
                    <Switch
                      aria-label={_("Log in automatically")}
                      checked={autologin === user.userName}
                      disabled={busy}
                      onCheckedChange={async (on) => {
                        setBusy(true);
                        setError("");
                        if (!(await setAutologin(piloti, on ? user.userName : null))) {
                          setError(_("The automatic login could not be changed."));
                        }
                        await readAutologinUser();
                        setBusy(false);
                      }}
                    />
                  </GroupedFormRowControl>
                </GroupedFormRow>
              )}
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

      <HeaderBar.Portal>
        <Button
          size="sm"
          variant="ghost"
          className="size-7 p-0"
          title={_("Add user…")}
          aria-label={_("Add user…")}
          aria-pressed={adding}
          onClick={() => setAdding(true)}
        >
          <PlusIcon className="size-3.5" />
        </Button>
      </HeaderBar.Portal>

      {(adding || error) && <GroupedFormSection>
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
          ) : null}
          {error && (
            <GroupedFormRow>
              <GroupedFormRowDescription>{error}</GroupedFormRowDescription>
            </GroupedFormRow>
          )}
        </GroupedFormGroup>
      </GroupedFormSection>}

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
