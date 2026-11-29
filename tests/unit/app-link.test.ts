import { describe, expect, test } from "bun:test";
import { appIdKey, parseAppsLocation, parseStoreLink, storeLink } from "@/core/apps/app-link";

describe("app links", () => {
  test("appstream:// names an app's page in the Store", () => {
    expect(parseStoreLink(storeLink("web:https://example.org/"))).toBe("web:https://example.org/");
    expect(parseStoreLink("appstream://org.example.App.desktop")).toBe("org.example.App.desktop");
    expect(parseStoreLink("apps://calculator")).toBeNull();
    expect(parseStoreLink("install:deb:/tmp/a.deb")).toBeNull();
  });

  test("apps: is Folders' Applications, with or without an app", () => {
    expect(parseAppsLocation("apps://")).toEqual({ id: null });
    expect(parseAppsLocation("apps:")).toEqual({ id: null });
    expect(parseAppsLocation("apps://calculator")).toEqual({ id: "calculator" });
    expect(parseAppsLocation("piloti://apps/calculator")).toEqual({ id: "calculator" });
    expect(parseAppsLocation("/home/user/apps")).toBeNull();
    expect(appIdKey("org.Example.App.desktop")).toBe("org.example.app");
  });
});
