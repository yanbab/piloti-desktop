/**
 * The operating system under the desktop: real Linux, or piloti-webos in the
 * browser demo. UI and the Terminal ask this port, never which engine they are
 * on. See docs/WEBOS-ISOLATION.md.
 */
import type { SystemSample } from "@/core/system/system-stats";

export interface OsIdentity {
  /** `uname -s`: "Linux" or "piloti-webos". */
  sysname: string;
  /** `uname -r`. */
  release: string;
  /** `uname -m`. */
  machine: string;
}

export interface OsRunResult {
  code: number;
  stdout: string;
  stderr: string;
}

export interface OsRunOptions {
  cwd?: string;
}

export interface OsPort {
  identity(): Promise<OsIdentity>;
  /** Names of the programs that can run now (Linux: `$PATH`; webos: its commands). */
  listCommands(): Promise<string[]>;
  /** Runs a program to completion and captures its output. */
  run(argv: readonly string[], options?: OsRunOptions): Promise<OsRunResult>;
  /** CPU, memory and processes, as `top` and System show them. */
  sample(): Promise<SystemSample | null>;
}

/** What a webos command is: the contract each shares with its Linux twin. */
export interface OsCommand {
  name: string;
  /** Flags it supports; anything else exits 2 with "unsupported option". */
  flags: readonly string[];
  run(argv: readonly string[], options: OsRunOptions): Promise<OsRunResult>;
}

export const LINUX_SYSNAME = "Linux";
export const WEBOS_SYSNAME = "piloti-webos";
