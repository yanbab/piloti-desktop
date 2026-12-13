import { expect, test } from "bun:test";
import { APP_MODULES, documentHash, initAppModules } from "@/core/data/app-modules";
import { restoreModuleWindows } from "@/ui/context/windows/restore-modules";

const ok = <T>(value: T) => ({ match: <R>(on: { Ok: (v: T) => R }) => on.Ok(value) });

test("the windows of the last session open together, each with its document", async () => {
  await initAppModules();
  const requests = new Map<string, string>();
  const opened: string[] = [];
  const piloti = {
    files: {
      stat: async () => ok({}),
      createDir: async () => ok(undefined),
      write: async (path: string, text: string) => ok(void requests.set(path, text)),
      readText: async (path: string) => ok(requests.get(path) ?? ""),
    },
    processes: {
      launch: (argv: string[]) =>
        setTimeout(() => {
          const id = argv.at(-1)!.split("/").pop()!.replace(".js", "");
          const request = `.cache/piloti/${id}-open`;
          opened.push(`${id} ${requests.get(request)}`);
          requests.set(request, "");
        }, 50),
    },
  };
  const url = (id: string, path: string) => {
    const mod = APP_MODULES.find((m) => m.id === id)!;
    return `domicile://app-${new Bun.CryptoHasher("sha256").update(mod.dir).digest("hex").slice(0, 32)}/${documentHash(path)}`;
  };
  const startedAt = Date.now();
  await restoreModuleWindows(piloti as never, [url("texts", "/a"), url("images", "/b"), url("texts", "/c")]);
  await new Promise((r) => setTimeout(r, 120));
  expect(opened.sort()).toEqual(["images /b", "texts /a", "texts /c"]);
  expect(Date.now() - startedAt).toBeLessThan(1500);
});
