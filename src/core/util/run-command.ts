/** Runs a program and reads what it prints, for adapters and plain backends alike. */
import type { Processes } from "@domicile-desktop/sdk/desktop/processes";

export async function runText(
  piloti: { processes: Pick<Processes, "run"> },
  argv: readonly string[]
): Promise<string | null> {
  try {
    const res = await piloti.processes.run(argv);
    return res.match({
      Ok: (ran) => (ran.code === 0 ? ran.stdout : null),
      Err: () => null,
    });
  } catch {
    return null;
  }
}

export async function commandExists(
  piloti: { processes: Pick<Processes, "run"> },
  bin: string
): Promise<boolean> {
  const out = await runText(piloti, [
    "sh",
    "-c",
    'command -v "$1"',
    "sh",
    bin,
  ]);
  return Boolean(out && out.trim().length > 0);
}
