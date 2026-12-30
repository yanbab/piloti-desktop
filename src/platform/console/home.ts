/** Must be the first import of the console shell: `core/state/vfs-home` reads this at load. */
import { homedir } from "node:os";

(globalThis as { __PILOTI_VFS_HOME__?: string }).__PILOTI_VFS_HOME__ = process.env.HOME || homedir();
