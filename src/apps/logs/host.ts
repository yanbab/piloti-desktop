/** What Logs needs from whoever runs it: the shell's trace, read by id. */
import type { DevlogRead } from "@/core/devlog/devlog";

export interface LogsHost {
  /** The lines newer than `after`, oldest first. */
  read(after: number, limit?: number): Promise<DevlogRead>;
  /** Also record the chatty lines (VFS reads, focus changes, IPC). */
  setVerbose(verbose: boolean): Promise<void>;
  /** Opens DevTools (the Console), which stays in the shell for now. */
  openDevtools(): void;
}
