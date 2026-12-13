/**
 * Domicile's calls do not throw: a refusal (disk full, no permission, the
 * compositor gone) comes back as a value, which a `.catch` never sees. These
 * turn it into an error, or into a line in the log.
 */
interface HostError {
  kind: number;
  message: string;
}

interface HostResult<T> {
  match<R>(on: { Ok: (value: T) => R; Err: (error: HostError) => R }): R;
}

/** Domicile's `SystemErrorKind` values. */
export const HOST_NOT_FOUND = 0;
export const HOST_CANCELED = 8;

/** The call's value; rejects when the host refused. */
export async function must<T>(call: Promise<HostResult<T>>, what: string): Promise<T> {
  return (await call).match<T>({
    Ok: (value) => value,
    Err: (error) => {
      throw new Error(`${what}: ${error.message}`);
    },
  });
}

/** Waits for the call and logs its failure, refused or thrown; whether it went well. */
export async function warnIfFailed<T, E>(
  call: Promise<{ match<R>(on: { Ok: (value: T) => R; Err: (error: E) => R }): R }>,
  what: string,
): Promise<boolean> {
  const warn = (error: unknown) => {
    console.warn(`[Piloti] ${what}`, error);
    return false;
  };
  try {
    return (await call).match<boolean>({ Ok: () => true, Err: warn });
  } catch (error) {
    return warn(error);
  }
}

/** A file's text, `null` only if there is none: any other failure rejects. */
export async function readHostText(
  files: { readText: (path: string) => Promise<HostResult<string>> },
  path: string,
): Promise<string | null> {
  return (await files.readText(path)).match<string | null>({
    Ok: (text) => text,
    Err: (error) => {
      if (error.kind === HOST_NOT_FOUND) return null;
      throw new Error(`${path}: ${error.message}`);
    },
  });
}
