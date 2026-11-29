import pkg from "../../../package.json";

declare const __PILOTI_VERSION__: string | undefined;

/** `0.10.9-3` in a build (see scripts/version.mjs); package.json's otherwise. */
export const PILOTI_VERSION: string =
  typeof __PILOTI_VERSION__ === "string" ? __PILOTI_VERSION__ : pkg.version;

declare const __PILOTI_BUILD__: { branch: string; commit: string; time: string } | undefined;

/** Branch, short commit and build time (ISO) of this build; empty in tests. */
export const PILOTI_BUILD: { branch: string; commit: string; time: string } =
  typeof __PILOTI_BUILD__ === "object" && __PILOTI_BUILD__
    ? __PILOTI_BUILD__
    : { branch: "", commit: "", time: "" };
