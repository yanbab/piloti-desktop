import { afterEach, describe, expect, it } from "bun:test";
import type { Piloti } from "@/platform/shared/piloti";
import {
  getPopularFlathubApps,
  syncFlathubCatalog,
} from "@/core/packages/flathub-catalog";

const origFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = origFetch;
});

function makeMockPiloti() {
  const written = new Map<string, string>();
  const createdDirs: string[] = [];
  const piloti = {
    files: {
      read: async () => ({ match: ({ Err }: { Err: (e: unknown) => unknown }) => Err(new Error("enoent")) }),
      write: async (p: string, data: Uint8Array) => {
        written.set(p, new TextDecoder().decode(data));
        return { match: ({ Ok }: { Ok: (v: undefined) => unknown }) => Ok(undefined) };
      },
      writeText: async (p: string, text: string) => {
        written.set(p, text);
        return { match: ({ Ok }: { Ok: (v: undefined) => unknown }) => Ok(undefined) };
      },
      createDir: async (p: string) => {
        createdDirs.push(p);
        return { match: ({ Ok }: { Ok: (v: undefined) => unknown }) => Ok(undefined) };
      },
    },
  } as unknown as Piloti;
  return { piloti, written, createdDirs };
}

describe("Flathub full catalog cache", () => {
  it("paginates Flathub search, deduplicates, and writes compact .cache/piloti/flathub-catalog.json", async () => {
    const { piloti, written, createdDirs } = makeMockPiloti();
    const pagesFetched: number[] = [];

    globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as { page?: number };
      const page = body.page ?? 1;
      pagesFetched.push(page);
      if (page === 1) {
        return new Response(
          JSON.stringify({
            totalPages: 2,
            hits: [
              { app_id: "org.example.One", name: "One", summary: "First", main_categories: ["utility"] },
              { app_id: "org.example.Two", name: "Two", summary: "Second", main_categories: "game" },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          totalPages: 2,
          hits: [
            { app_id: "org.example.Two", name: "Two Dup", summary: "Dup" },
            { app_id: "org.example.Three", name: "Three", icon: "https://example.org/3.png" },
          ],
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const res = await syncFlathubCatalog(piloti, { force: true });
    expect(res).toEqual({ updated: true, count: 3 });
    expect(pagesFetched).toEqual([1, 2]);
    expect(createdDirs).toContain(".cache/piloti");

    const raw = written.get(".cache/piloti/flathub-catalog.json");
    expect(raw).toBeDefined();
    const parsed = JSON.parse(raw!) as { updatedAt: number; hits: Array<{ app_id: string; name: string }> };
    expect(typeof parsed.updatedAt).toBe("number");
    expect(parsed.hits.map((h) => h.app_id)).toEqual([
      "org.example.One",
      "org.example.Two",
      "org.example.Three",
    ]);

    const apps = getPopularFlathubApps(new Set(["org.example.Two"]));
    expect(apps).toHaveLength(3);
    expect(apps.find((a) => a.appId === "org.example.Two")?.installed).toBe(true);
    expect(apps.find((a) => a.appId === "org.example.Two")?.mainCategories).toEqual(["game"]);
  });

  // Runs after the test above: three apps are already in memory.
  it("never saves a catalog with a page missing", async () => {
    const { piloti, written } = makeMockPiloti();
    globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      const page = (JSON.parse(String(init?.body ?? "{}")) as { page?: number }).page ?? 1;
      if (page > 1) return new Response("", { status: 500 });
      return new Response(JSON.stringify({ totalPages: 2, hits: [{ app_id: "org.example.Four", name: "Four" }] }));
    }) as unknown as typeof fetch;

    expect(await syncFlathubCatalog(piloti, { force: true })).toEqual({ updated: false, count: 3 });
    expect(written.size).toBe(0);
    expect(getPopularFlathubApps()).toHaveLength(3);
  });

  it("asks through curl when the page's fetch is refused", async () => {
    const { piloti } = makeMockPiloti();
    globalThis.fetch = (async () => {
      throw new TypeError("Failed to fetch");
    }) as unknown as typeof fetch;
    const commands: string[][] = [];
    const hits = ["A", "B", "C", "D"].map((name) => ({ app_id: `org.example.${name}`, name }));
    Object.assign(piloti, {
      processes: {
        run: async (argv: string[]) => {
          commands.push(argv);
          const stdout = JSON.stringify({ totalPages: 1, hits });
          return { match: ({ Ok }: { Ok: (v: unknown) => unknown }) => Ok({ code: 0, stdout }) };
        },
      },
    });

    expect(await syncFlathubCatalog(piloti, { force: true })).toEqual({ updated: true, count: 4 });
    expect(commands[0]![0]).toBe("curl");
    expect(commands[0]!.at(-1)).toBe("https://flathub.org/api/v2/search");
  });
});
