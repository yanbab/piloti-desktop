#!/usr/bin/env node
/**
 * Checks the running desktop on the VM, with a real pointer and keyboard, for
 * what the web demo and the unit tests cannot show. Before each release.
 *
 *   node scripts/vm-check.mjs            the VM of try.conf
 *   node scripts/vm-check.mjs --force    even while somebody uses it
 *   node scripts/vm-check.mjs --web URL  the demo instead (to work on this script)
 *
 * The VM needs DevTools (Console, Tests, "Remote DevTools"), then a new login.
 * It opens the Calculator and Settings, closes them, and puts the settings back.
 */
import { execFile, spawn } from "node:child_process";
import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const ROOT = path.resolve(import.meta.dirname, "..");
const args = process.argv.slice(2);
const webUrl = args.includes("--web") ? args[args.indexOf("--web") + 1] : undefined;
const force = args.includes("--force");
if (args.includes("--help") || args.includes("-h")) {
  console.log(readFileSync(import.meta.filename, "utf8").match(/\/\*\*\n([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, ""));
  process.exit(0);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const die = (message) => {
  console.error(`vm-check: ${message}`);
  process.exit(2);
};

/** One page of the engine, over DevTools. */
async function attach(target) {
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = () => reject(new Error("DevTools refused the connection"));
  });
  let last = 0;
  const waiting = new Map();
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    waiting.get(message.id)?.(message);
    waiting.delete(message.id);
  };
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++last;
      const timer = setTimeout(() => reject(new Error(`${method}: no answer`)), 15_000);
      waiting.set(id, (message) => {
        clearTimeout(timer);
        if (message.error) reject(new Error(`${method}: ${message.error.message}`));
        else resolve(message.result);
      });
      socket.send(JSON.stringify({ id, method, params }));
    });
  return {
    send,
    close: () => socket.close(),
    /** Runs `fn(...values)` in the page. */
    run: async (fn, ...values) => {
      const { result, exceptionDetails } = await send("Runtime.evaluate", {
        expression: `(${fn})(...${JSON.stringify(values)})`,
        awaitPromise: true,
        returnByValue: true,
      });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      return result.value;
    },
  };
}

async function vmHost() {
  const conf = (name) => {
    for (const file of ["try.local.conf", "try.conf"]) {
      const full = path.join(ROOT, "scripts", file);
      const found = existsSync(full) && readFileSync(full, "utf8").match(new RegExp(`^${name}=['"]?([^'"\\n]*)`, "m"));
      if (found) return found[1];
    }
  };
  const vm = process.env.PILOTI_VM || conf("PILOTI_VM_DEFAULT");
  const ssh = async (command) => {
    const env = "export DOMICILE_SOCK=$(ls -t /run/user/$(id -u)/domicile-ipc.*.sock 2>/dev/null | head -1);";
    const { stdout } = await promisify(execFile)(
      "ssh",
      ["-o", "BatchMode=yes", "-o", "ConnectTimeout=8", vm, `${env} ${command}`],
      { timeout: 30_000 },
    );
    return stdout.trim();
  };
  const idle = await ssh("domicile idle-time").catch((error) =>
    die(error.code === 255 ? `cannot reach ${vm} over ssh (PILOTI_VM, or scripts/try.local.conf)` : `no desktop running on ${vm}`),
  );
  if (Number(idle) < 60 && !force) die(`${vm} was used ${idle} s ago: wait a minute, or --force`);
  const tunnel = spawn("ssh", ["-N", "-o", "BatchMode=yes", "-o", "ExitOnForwardFailure=yes", "-L", "19222:127.0.0.1:9222", vm], {
    stdio: "ignore",
  });
  process.on("exit", () => tunnel.kill());
  return {
    name: vm,
    port: 19222,
    shell: (t) => t.url.startsWith("domicile://shell"),
    click: (x, y) => ssh(`domicile pointer ${Math.round(x)},${Math.round(y)} click`),
    move: (x, y) => ssh(`domicile pointer ${Math.round(x)},${Math.round(y)}`),
    key: (chord) => ssh(`domicile key ${chord}`),
    screenshot: () => ssh("domicile send-shell screenshot"),
    wired: async () => /:ethernet:connected:/.test(await ssh("nmcli -t device || true")),
    stop: () => tunnel.kill(),
  };
}

/** The demo in a Chrome of its own, driven the same way. */
async function webHost() {
  const chrome =
    process.env.CHROME ||
    (process.platform === "darwin" ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : "google-chrome");
  const browser = spawn(
    chrome,
    ["--headless=new", "--remote-debugging-port=19222", "--window-size=1280,800", `--user-data-dir=${mkdtempSync(path.join(tmpdir(), "vm-check-"))}`, webUrl],
    { stdio: "ignore" },
  );
  process.on("exit", () => browser.kill());
  const mouse = (type, x, y, buttons = 0) =>
    host.page.send("Input.dispatchMouseEvent", { type, x, y, buttons, button: type === "mouseMoved" ? "none" : "left", clickCount: 1 });
  const KEYS = { super: ["Meta", 91, 4], right: ["ArrowRight", 39], left: ["ArrowLeft", 37], escape: ["Escape", 27] };
  const host = {
    name: webUrl,
    port: 19222,
    shell: (t) => t.type === "page" && t.url.startsWith(webUrl),
    move: (x, y) => mouse("mouseMoved", x, y),
    click: async (x, y) => {
      await mouse("mouseMoved", x, y);
      await mouse("mousePressed", x, y, 1);
      await mouse("mouseReleased", x, y);
    },
    key: async (chord) => {
      const keys = chord.toLowerCase().split("+").map((k) => KEYS[k]);
      let modifiers = 0;
      for (const [key, code, modifier = 0] of keys) {
        modifiers |= modifier;
        await host.page.send("Input.dispatchKeyEvent", { type: "keyDown", key, code: key, windowsVirtualKeyCode: code, modifiers });
      }
      for (const [key, code] of keys.reverse()) {
        await host.page.send("Input.dispatchKeyEvent", { type: "keyUp", key, code: key, windowsVirtualKeyCode: code });
      }
    },
    screenshot: () => host.page.run(() => void window.__PILOTI_PORTALS__.open("screenshot")),
    stop: () => browser.kill(),
  };
  return host;
}

const host = webUrl ? await webHost() : await vmHost();
const targets = async () => (await fetch(`http://127.0.0.1:${host.port}/json/list`)).json();
let target;
for (let i = 0; i < 20 && !target; i++) {
  await sleep(500);
  target = await targets().then((all) => all.find(host.shell), () => undefined);
}
if (!target) die(`no DevTools on ${host.name}: turn on "Remote DevTools" (Console, Tests), then log in again`);
const page = (host.page = await attach(target));
const { run } = page;

let failed = 0;
async function check(name, body) {
  try {
    const note = await body();
    console.log(`  ok    ${name}${note ? ` (${note})` : ""}`);
  } catch (error) {
    failed += 1;
    console.log(`  FAIL  ${name}: ${error.message}`);
  }
}
const expect = (truth, message) => {
  if (!truth) throw new Error(message);
};
async function until(what, body, ms = 6000) {
  const end = Date.now() + ms;
  for (;;) {
    const value = await body();
    if (value) return value;
    if (Date.now() > end) throw new Error(`${what}: not after ${ms / 1000} s`);
    await sleep(150);
  }
}
/** Where an element is drawn, or null. */
const rectOf = (selector) =>
  run((css) => {
    const rect = document.querySelector(css)?.getBoundingClientRect();
    return rect?.width ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height } : null;
  }, selector);
const clickOn = async (selector) => {
  const rect = await until(selector, () => rectOf(selector));
  await host.click(rect.x + rect.width / 2, rect.y + rect.height / 2);
};
const openMenus = () =>
  run(() => [...document.querySelectorAll("[data-slot=dropdown-menu-content]")].filter((el) => el.offsetWidth && !el.matches("[data-menu]")).length);

await until("the desktop", () => run(() => Boolean(window.piloti && document.querySelector("[data-slot=dock]"))), 40_000);
console.log(`${host.name}: ${webUrl ? "web demo" : "VM"}`);

const APP = "calculator";
const CALC = `[data-window-id][data-app-id=${APP}]`;
// A shell window, whose title bar is the shell's own.
const SETTINGS = "[data-window-id][data-app-id=settings]";
const opened = [];
for (const css of [CALC, SETTINGS]) if (!(await rectOf(css))) opened.push(css);
const ownScheme = await run((app) => window.piloti.apps.getSetting(app, "color-scheme") ?? null, APP);
await run((app) => void window.piloti.apps.launch(app), APP);

await check("an app opens", async () => {
  const start = Date.now();
  await until("its window", () => rectOf(CALC), 20_000);
  await sleep(1500);
  return `${Date.now() - start - 1500} ms`;
});

await check("the window menu closes on the next click", async () => {
  await run(() => void window.piloti.apps.launch("settings"));
  await until("Settings", () => rectOf(SETTINGS), 20_000);
  await sleep(1000);
  for (let i = 0; i < 3; i++) {
    await clickOn(`${SETTINGS} [data-window-menu]`);
    await until("the menu", openMenus);
    await sleep(300);
    await clickOn(`${SETTINGS} [data-window-menu]`);
    await sleep(700);
    expect((await openMenus()) === 0, `open again after click ${i + 1}`);
  }
});

await check("one app turns dark or light alone", async () => {
  const desktop = await run(() => (document.documentElement.classList.contains("dark") ? "dark" : "light"));
  const other = desktop === "dark" ? "light" : "dark";
  await run((app, scheme) => window.piloti.apps.setSetting(app, "color-scheme", scheme), APP, other);
  try {
    await until("its frame", () => run((css, c) => document.querySelector(css).classList.contains(c), CALC, other));
    if (webUrl) return "frame only: no module process in the demo";
    // Its content is a page of its own.
    const isOther = async () => {
      for (const t of (await targets()).filter((t) => t.url.startsWith("domicile://app-"))) {
        const module = await attach(t);
        const found = await module.run(() => ({
          calculator: Boolean(document.querySelector("[class*=piloti-calc]")),
          dark: document.documentElement.classList.contains("dark"),
        }));
        module.close();
        if (found.calculator) return found.dark === (other === "dark");
      }
      return false;
    };
    await until("its content", isOther);
    return `${other} on a ${desktop} desktop`;
  } finally {
    await run((app, scheme) => window.piloti.apps.setSetting(app, "color-scheme", scheme), APP, ownScheme);
  }
});

const aboutShown = () =>
  run(() => {
    const el = document.querySelector("[data-window-stage] > [data-slot=window]:not([data-window-id])");
    return Boolean(el) && getComputedStyle(el).visibility === "visible";
  });
await check("About stays on its workspace", async () => {
  await host.click(1, 1);
  await until("the Piloti menu", () => run(() => Boolean(document.querySelector("[role=menu] [role=menuitem]"))));
  await sleep(300);
  await clickOn("[role=menu] [role=menuitem]");
  await until("About", aboutShown);
  await host.key("super+Right");
  await sleep(1200);
  const seen = await aboutShown();
  await host.key("super+Left");
  await sleep(1200);
  expect(!seen, "it is on the next workspace too");
  expect(await aboutShown(), "it did not come back with its workspace");
  await run(() => document.querySelector("[data-window-stage] > [data-slot=window]:not([data-window-id]) [data-window-no-drag] button")?.click());
});

await check("the screenshot picker finds the window under the pointer", async () => {
  await run((css) => window.piloti.desktop.windows.focus(document.querySelector(css).dataset.windowId), CALC);
  await sleep(500);
  const win = await rectOf(CALC);
  await host.screenshot();
  await until("the picker", () => rectOf("[data-slot=capture-picker]"), 10_000);
  try {
    await host.move(win.x + win.width / 2, win.y + win.height / 2);
    await sleep(500);
    const found = await rectOf("[data-slot=capture-target]");
    expect(found, "nothing is highlighted");
    expect(Math.abs(found.x - win.x) < 3 && Math.abs(found.y - win.y) < 3, `highlighted at ${found.x},${found.y}, drawn at ${win.x},${win.y}`);
  } finally {
    await host.key("escape");
    await until("the picker gone", async () => !(await rectOf("[data-slot=capture-picker]")));
  }
});

await check("the control panel scrolls to its end", async () => {
  await clickOn("[data-control-panel-trigger]");
  await until("the panel", () => rectOf("[data-slot=control-panel]"));
  await sleep(500);
  const state = await run(() => {
    const scroller = document.querySelector("[data-menu=control-panel]");
    scroller.scrollTop = scroller.scrollHeight;
    const last = [...scroller.querySelectorAll("[data-slot=control-pill]")].at(-1).getBoundingClientRect();
    const wide = [...scroller.querySelectorAll("[data-slot=control-pill].col-span-2")];
    return { cut: last.bottom > innerHeight, bar: scroller.offsetWidth - scroller.clientWidth, wired: wide.some((el) => el.matches(".bg-ui-accent")) };
  });
  await host.key("escape");
  expect(!state.cut, "its last button is cut");
  expect(state.bar === 0, "a scrollbar shows");
  if (host.wired) expect(state.wired === (await host.wired()), "Ethernet does not say what NetworkManager says");
});

for (const css of opened) {
  await run((c) => window.piloti.desktop.windows.close(document.querySelector(c)?.dataset.windowId), css).catch(() => undefined);
}

if (!webUrl) {
  console.log(`
By hand:
  - Ethernet: disconnect and connect it from the control panel (it cuts ssh).
  - Eject a real USB key from the Dock, then one from Folders: grey, then gone.
  - Take a picture of a window pinned from another workspace.`);
}
page.close();
host.stop();
console.log(failed ? `\n${failed} failed` : "\nAll passed");
process.exit(failed ? 1 : 0);
