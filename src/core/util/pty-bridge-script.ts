/**
 * `domicile.processes.spawn` gives a program pipes, not a terminal. This small
 * Python program (stdlib only) puts the shell on a pseudo-terminal and relays
 * bytes both ways. It reads one private escape sequence from the input to learn
 * the window size: `ESC ] 777 ; resize ; <cols> ; <rows> BEL`.
 */
export const PTY_BRIDGE_PY = String.raw`
import fcntl, os, pty, re, select, signal, struct, sys, termios
cols, rows = int(sys.argv[1]), int(sys.argv[2])
command = [a for a in sys.argv[3:4] if a] + sys.argv[4:] or [os.environ.get("SHELL") or "/bin/bash"]
pid, fd = pty.fork()
if pid == 0:
    os.environ["TERM"] = "xterm-256color"
    try:
        os.execvp(command[0], command)
    except OSError as error:
        print(f"{command[0]}: {error.strerror}", flush=True)
        os._exit(127)
def size(c, r):
    fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack("HHHH", r, c, 0, 0))
size(cols, rows)
RESIZE = re.compile(rb"\x1b\]777;resize;(\d+);(\d+)\x07")
HEAD = b"\x1b]777;resize;"
held = b""
src, out = sys.stdin.fileno(), sys.stdout.buffer
while True:
    ready, _, _ = select.select([fd, src], [], [], 0.05 if held else None)
    if not ready and held:
        os.write(fd, held)
        held = b""
        continue
    if fd in ready:
        try:
            data = os.read(fd, 65536)
        except OSError:
            break
        if not data:
            break
        out.write(data)
        out.flush()
    if src in ready:
        data = os.read(src, 65536)
        if not data:
            os.kill(pid, signal.SIGHUP)
            break
        held += data
        while True:
            m = RESIZE.search(held)
            if not m:
                break
            os.write(fd, held[:m.start()])
            size(int(m.group(1)), int(m.group(2)))
            held = held[m.end():]
        k = held.rfind(b"\x1b")
        if k != -1 and (HEAD.startswith(held[k:]) or held[k:].startswith(HEAD)):
            os.write(fd, held[:k])
            held = held[k:]
        else:
            os.write(fd, held)
            held = b""
try:
    _, status = os.waitpid(pid, 0)
    sys.exit(os.waitstatus_to_exitcode(status))
except ChildProcessError:
    pass
`;
