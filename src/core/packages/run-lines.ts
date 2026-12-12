/** Runs a program and follows its output line by line. */
import type { PackageHost, PackageRunOptions } from "@/core/ports/package-source";
import { Signal, type Subprocess } from "@domicile-desktop/sdk/system";

/** What is kept to explain a failure. */
const MAX_OUTPUT = 20_000;

export async function runLines(
  host: Pick<PackageHost, "processes">,
  argv: readonly string[],
  {
    onUpdate,
    signal,
    /** Written to the program to cancel it, besides ending it. */
    cancelWith,
  }: PackageRunOptions & { cancelWith?: string } = {},
): Promise<{ code: number | null; output: string; canceled: boolean }> {
  if (signal?.aborted) return { code: null, output: "", canceled: true };
  const spawned = await host.processes.spawn([...argv], cancelWith ? { stdin: true } : undefined);
  const started = spawned.match<{ process: Subprocess | null; error: string }>({
    Ok: (process) => ({ process, error: "" }),
    Err: (error) => ({ process: null, error: String(error) }),
  });
  const { process } = started;
  if (!process) return { code: null, output: started.error, canceled: false };

  let canceled = false;
  const cancel = () => {
    canceled = true;
    if (cancelWith) process.write(cancelWith);
    // Refused once the program runs as root; works while it waits for the password.
    process.kill(Signal.Term);
  };
  // Aborted while it was starting.
  if (signal?.aborted) cancel();
  else signal?.addEventListener("abort", cancel, { once: true });

  let output = "";
  const pump = async (stream: ReadableStream<Uint8Array>, name: "stdout" | "stderr") => {
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let rest = "";
    const say = (text: string) => {
      const line = text.replace(/\r$/, "").split("\r").pop()!.trimEnd();
      if (!line) return;
      output = `${output}${line}\n`.slice(-MAX_OUTPUT);
      onUpdate?.({ line, progress: null, stream: name });
    };
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const lines = (rest + decoder.decode(value, { stream: true })).split("\n");
        rest = lines.pop()!;
        lines.forEach(say);
      }
    } catch {
      // The stream closed with the program.
    }
    say(rest + decoder.decode());
  };
  try {
    const [, , exit] = await Promise.all([pump(process.stdout, "stdout"), pump(process.stderr, "stderr"), process.exited]);
    return { code: exit.match<number | null>({ Ok: (e) => e.code ?? null, Err: () => null }), output, canceled };
  } finally {
    signal?.removeEventListener("abort", cancel);
  }
}
