/** App Market's sources on this engine: the real ones, or those the demo sets. */
import { createPackageSources } from "@/core/packages/sources";
import type { PackageHost, PackageSource } from "@/core/ports/package-source";

type Factory = (host: PackageHost) => PackageSource[];

let factory: Factory = createPackageSources;

/** The demo's entry point gives simulated ones. */
export function setPackageSources(next: Factory): void {
  factory = next;
}

export const packageSources: Factory = (host) => factory(host);
