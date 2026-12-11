/**
 * User accounts through AccountsService on the system bus, as GNOME's Users
 * panel does: it asks for an administrator's password itself (polkit).
 */
import { Bus } from "@domicile-desktop/sdk/system";
import type { Piloti } from "@/platform/shared/piloti";

const SERVICE = "org.freedesktop.Accounts";
const ROOT = "/org/freedesktop/Accounts";
const USER = "org.freedesktop.Accounts.User";

export interface UserAccount {
  /** The account's object on the bus. */
  path: string;
  userName: string;
  realName: string;
  administrator: boolean;
  iconFile: string;
}

export type AccountResult = { ok: true } | { ok: false; error: string };

async function call(
  piloti: Piloti,
  path: string,
  iface: string,
  member: string,
  signature = "",
  body: unknown[] = [],
): Promise<{ ok: true; body: unknown[] } | { ok: false; error: string }> {
  try {
    const res = await piloti.dbus.call({
      bus: Bus.System,
      destination: SERVICE,
      path,
      interface: iface,
      member,
      ...(signature ? { signature, body } : {}),
    });
    return res.match<{ ok: true; body: unknown[] } | { ok: false; error: string }>({
      Ok: (reply) => ({ ok: true, body: reply.body }),
      Err: (error) => ({ ok: false, error: String((error as { message?: string }).message ?? error) }),
    });
  } catch (error) {
    return { ok: false, error: String(error) };
  }
}

type Variant = { value?: unknown } | undefined;

/** The people who can sign in, or `null` without AccountsService. */
export async function listUserAccounts(piloti: Piloti, currentUser: string): Promise<UserAccount[] | null> {
  const cached = await call(piloti, ROOT, SERVICE, "ListCachedUsers");
  if (!cached.ok) return null;
  // Who is signed in isn't "cached" on a machine with one account.
  const own = await call(piloti, ROOT, SERVICE, "FindUserByName", "s", [currentUser]);
  const paths = new Set([...(own.ok ? [own.body[0] as string] : []), ...((cached.body[0] as string[]) ?? [])]);
  const users = await Promise.all(
    [...paths].map(async (path): Promise<UserAccount | null> => {
      const all = await call(piloti, path, "org.freedesktop.DBus.Properties", "GetAll", "s", [USER]);
      if (!all.ok) return null;
      const props = all.body[0] as Record<string, Variant>;
      if (props.SystemAccount?.value) return null;
      return {
        path,
        userName: String(props.UserName?.value ?? ""),
        realName: String(props.RealName?.value ?? ""),
        administrator: Number(props.AccountType?.value) === 1,
        iconFile: String(props.IconFile?.value ?? ""),
      };
    }),
  );
  return users.filter((user) => user !== null);
}

/**
 * AccountsService only asks for a password when the call allows it, which
 * `piloti.dbus` can't say: changes go through GLib. The request travels in the
 * environment, so the password hash isn't in the process list.
 */
const CHANGE = `
import json, os, sys
from gi.repository import Gio, GLib
path, iface, member, signature, args = json.loads(os.environ["CALL"])
try:
    bus = Gio.bus_get_sync(Gio.BusType.SYSTEM)
    reply = bus.call_sync("${SERVICE}", path, iface, member, GLib.Variant("(" + signature + ")", tuple(args)),
                          None, Gio.DBusCallFlags.ALLOW_INTERACTIVE_AUTHORIZATION, 300000, None)
except GLib.Error as error:
    sys.exit(error.message)
print(json.dumps(reply.unpack()))
`;

async function change(
  piloti: Piloti,
  path: string,
  iface: string,
  member: string,
  signature: string,
  body: unknown[],
): Promise<{ ok: true; body: unknown[] } | { ok: false; error: string }> {
  const run = await piloti.processes.run(["python3", "-c", CHANGE], {
    env: { CALL: JSON.stringify([path, iface, member, signature, body]) },
  });
  return run.match<{ ok: true; body: unknown[] } | { ok: false; error: string }>({
    Ok: (ran) =>
      ran.code === 0
        ? { ok: true, body: JSON.parse(ran.stdout) as unknown[] }
        : { ok: false, error: ran.stderr.trim() },
    Err: (error) => ({ ok: false, error: String(error) }),
  });
}

const done = (res: { ok: true } | { ok: false; error: string }): AccountResult =>
  res.ok ? { ok: true } : { ok: false, error: res.error };

/** Sends a hash, never the password: it goes to `openssl` through the environment, then its standard input. */
export async function setUserPassword(piloti: Piloti, path: string, password: string): Promise<AccountResult> {
  const run = await piloti.processes.run(["sh", "-c", 'printf %s "$P" | openssl passwd -6 -stdin'], {
    env: { P: password },
  });
  const hash = run.match({ Ok: (ran) => (ran.code === 0 ? ran.stdout.trim() : ""), Err: () => "" });
  if (!hash) return { ok: false, error: "openssl" };
  return done(await change(piloti, path, USER, "SetPassword", "ss", [hash, ""]));
}

export async function createUserAccount(
  piloti: Piloti,
  user: { userName: string; realName: string; administrator: boolean; password: string },
): Promise<AccountResult> {
  const created = await change(piloti, ROOT, SERVICE, "CreateUser", "ssi", [
    user.userName,
    user.realName,
    user.administrator ? 1 : 0,
  ]);
  if (!created.ok) return done(created);
  return setUserPassword(piloti, created.body[0] as string, user.password);
}

export const setUserPicture = async (piloti: Piloti, path: string, file: string): Promise<AccountResult> =>
  done(await change(piloti, path, USER, "SetIconFile", "s", [file]));
