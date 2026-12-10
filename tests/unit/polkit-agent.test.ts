import { describe, expect, it } from "bun:test";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const AGENT = join(process.cwd(), "data/files/usr/libexec/piloti-desktop/piloti-polkit-agent");

/** Runs the agent's Authentication class against a fake polkit-agent-helper-1. */
function drive(helperBody: string, steps: string): { events: Record<string, unknown>[]; finish: unknown[] } {
  const dir = mkdtempSync(join(tmpdir(), "polkit-agent-"));
  const helper = join(dir, "helper");
  writeFileSync(helper, `#!/bin/sh\n${helperBody}\n`);
  chmodSync(helper, 0o755);
  const script = `
import importlib.machinery, importlib.util, json, sys, time
loader = importlib.machinery.SourceFileLoader("agent", ${JSON.stringify(AGENT)})
spec = importlib.util.spec_from_loader("agent", loader)
agent = importlib.util.module_from_spec(spec); loader.exec_module(agent)
events, finished = [], []
auth = agent.Authentication("a1", "COOKIE", ["root"], ${JSON.stringify(helper)}, events.append,
                            lambda ok, cancelled: finished.append([ok, cancelled]))
auth.start()
def wait(n):
    for _ in range(300):
        if len(events) >= n: return
        time.sleep(0.01)
def done():
    for _ in range(300):
        if finished: return
        time.sleep(0.01)
${steps}
done()
print(json.dumps({"events": events, "finish": finished}))
`;
  const run = Bun.spawnSync(["python3", "-I", "-B", "-c", script]);
  if (run.exitCode !== 0) throw new Error(run.stderr.toString());
  return JSON.parse(run.stdout.toString());
}

describe("piloti-polkit-agent", () => {
  it("sends the cookie to the helper, relays the prompt and succeeds", () => {
    const out = drive(
      'read cookie; [ "$cookie" = COOKIE ] || exit 9\necho "PAM_PROMPT_ECHO_OFF Password:"\nread pw\n[ "$pw" = secret ] && echo SUCCESS || echo FAILURE',
      'wait(1)\nauth.answers.put("secret")',
    );
    expect(out.events[0]).toEqual({ type: "prompt", id: "a1", text: "Password:", echo: false });
    expect(out.finish).toEqual([[true, false]]);
    expect(JSON.stringify(out.events)).not.toContain("COOKIE");
  });

  it("asks again after a wrong password", () => {
    const out = drive(
      'read cookie\necho "PAM_PROMPT_ECHO_OFF Password:"\nread pw\n[ "$pw" = secret ] && echo SUCCESS || echo FAILURE',
      'wait(1)\nauth.answers.put("nope")\nwait(3)\nauth.answers.put("secret")',
    );
    expect(out.events.map((e) => e.type)).toEqual(["prompt", "retry", "prompt"]);
    expect(out.finish).toEqual([[true, false]]);
  });

  it("cancels while the prompt waits", () => {
    const out = drive('read cookie\necho "PAM_PROMPT_ECHO_OFF Password:"\nread pw', "wait(1)\nauth.cancel()");
    expect(out.finish).toEqual([[false, true]]);
  });

  it("speaks to the socket-activated helper: user, then cookie", () => {
    const path = join(mkdtempSync("/tmp/pk-"), "h.socket");
    const script = `
import importlib.machinery, importlib.util, json, socket, threading
loader = importlib.machinery.SourceFileLoader("agent", ${JSON.stringify(AGENT)})
spec = importlib.util.spec_from_loader("agent", loader)
agent = importlib.util.module_from_spec(spec); loader.exec_module(agent)
server = socket.socket(socket.AF_UNIX); server.bind(${JSON.stringify(path)}); server.listen(1)
heard = []
def serve():
    conn = server.accept()[0]; lines = conn.makefile("r")
    heard.extend([lines.readline().strip(), lines.readline().strip()])
    conn.sendall(b"SUCCESS\\n"); conn.close()
threading.Thread(target=serve, daemon=True).start()
done = threading.Event(); result = []
auth = agent.Authentication("a1", "COOKIE", ["root"], ${JSON.stringify(path)}, lambda e: None,
                            lambda ok, cancelled: (result.append(ok), done.set()))
auth.start(); done.wait(3)
print(json.dumps([heard, result]))
`;
    const run = Bun.spawnSync(["python3", "-I", "-B", "-c", script]);
    expect(JSON.parse(run.stdout.toString())).toEqual([["root", "COOKIE"], [true]]);
  });

  it("fails when the helper stops without a verdict", () => {
    const out = drive("read cookie\nexit 1", "pass");
    expect(out.finish).toEqual([[false, false]]);
  });
});
