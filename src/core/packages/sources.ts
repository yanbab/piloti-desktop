/**
 * The sources App Market offers, in order. To add one (Snap, Fedora...): write
 * `core/packages/<name>.ts` with a `create…Source(host): PackageSource`, and
 * list it here. One that is not `available` on this computer is not shown.
 */
import { createDebianSource } from "@/core/packages/debian";
import { createFlatpakSource } from "@/core/packages/flatpak";
import type { PackageHost, PackageSource } from "@/core/ports/package-source";

export const createPackageSources = (host: PackageHost): PackageSource[] => [
  createFlatpakSource(host),
  createDebianSource(host),
];
