/** Everyday gestures that broke once: the window menu, the control panel, light and dark per app, About, ejecting. */
import { expect, test, type Page } from "@playwright/test";
import { bootDesktop, getAppWindow, launchFromDock } from "./helpers";

const menuItem = (page: Page, name: string | RegExp) => page.getByRole("menuitem", { name });

test("the window menu closes on the click that follows, however long the press", async ({ page }) => {
  await bootDesktop(page);
  const win = await launchFromDock(page, "nautilus");
  const button = win.locator("[data-window-menu]");
  const entry = menuItem(page, "Minimize");
  for (const held of [0, 250, 0, 250]) {
    await button.click({ delay: held });
    await expect(entry).toBeVisible();
    // Open and settled: a late reopening would show.
    await button.click({ delay: held });
    await page.waitForTimeout(400);
    await expect(entry).toBeHidden();
  }
});

test("the window menu holds the window's entries, not the app's", async ({ page }) => {
  await bootDesktop(page);
  const win = await launchFromDock(page, "nautilus");
  await win.locator("[data-window-menu]").click();
  await expect(menuItem(page, /^Force Quit…/)).toBeVisible();
  for (const name of [/^New Window/, /^New Tab/, /^Close Tab/, /^Quit/]) await expect(menuItem(page, name)).toHaveCount(0);
});

test.describe("on a small screen", () => {
  test.use({ viewport: { width: 1280, height: 480 } });

  test("the control panel scrolls to its end without a scrollbar", async ({ page }) => {
    await bootDesktop(page);
    const trigger = page.locator("[data-control-panel-trigger]");
    await trigger.click();
    const panel = page.locator("[data-slot=control-panel]");
    const before = (await panel.boundingBox())!;
    await panel.locator("button[aria-expanded]").first().click();
    await expect(panel.getByRole("grid")).toBeVisible();

    const scroller = page.locator("[data-menu=control-panel]");
    const room = await scroller.evaluate((el) => ({
      overflows: el.scrollHeight > el.clientHeight,
      bar: (el as HTMLElement).offsetWidth - el.clientWidth,
      inside: el.getBoundingClientRect().bottom <= window.innerHeight,
    }));
    expect(room).toEqual({ overflows: true, bar: 0, inside: true });
    expect((await panel.boundingBox())!.x).toBe(before.x);

    const last = panel.locator("[data-slot=control-pill]").last();
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport({ ratio: 1 });
  });
});

test("Dark Mode turns one app dark on a light desktop, light on a dark one, and back", async ({ page }) => {
  await bootDesktop(page);
  const win = await launchFromDock(page, "nautilus");
  const toggle = async () => {
    await win.locator("[data-window-menu]").click();
    await page.getByRole("menuitemcheckbox", { name: "Dark Mode" }).click();
  };
  const windowColor = () => win.evaluate((el) => getComputedStyle(el).getPropertyValue("--ui-window").trim());
  const desktopColor = () =>
    page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--ui-window").trim());

  for (const other of ["dark", "light"]) {
    const desktop = await desktopColor();
    expect(await windowColor()).toBe(desktop);
    await toggle();
    await expect(win).toHaveClass(new RegExp(`(^| )${other}( |$)`));
    expect(await windowColor()).not.toBe(desktop);
    expect(await desktopColor()).toBe(desktop);
    await toggle();
    await expect(win).not.toHaveClass(new RegExp(`(^| )${other}( |$)`));
    expect(await windowColor()).toBe(desktop);

    if (other === "dark") {
      await page.locator("[data-control-panel-trigger]").click();
      await page.locator("[data-slot=control-panel]").getByRole("button", { name: "Dark Mode" }).click();
      await page.keyboard.press("Escape");
      await expect(page.locator("html")).toHaveClass(/(^| )dark( |$)/);
      await expect(page.locator("[data-slot=control-panel]")).toBeHidden();
    }
  }
});

test("About Computer stays on its workspace, and comes to the one it is asked for on", async ({ page }) => {
  await bootDesktop(page);
  const about = page.locator("[data-window-stage] > [data-slot=window]:not([data-window-id])");
  const ask = async () => {
    await page.mouse.click(0, 0);
    await page.getByRole("menuitem", { name: "About", exact: true }).click();
  };
  await ask();
  await expect(about).toBeVisible();
  await page.keyboard.press("Meta+ArrowRight");
  await expect(about).toBeHidden();
  await ask();
  await expect(about).toBeVisible();
  await expect(about).toHaveCount(1);
  await page.keyboard.press("Meta+ArrowLeft");
  await expect(about).toBeHidden();
});

test("a drive being ejected is greyed in the Dock until it leaves", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("piloti.simulated-usb.mounted", "1"));
  await bootDesktop(page);
  const drive = page.locator('[data-dock-context^="drive:"]');
  await expect(drive).toBeVisible();
  await expect(drive).not.toHaveAttribute("aria-busy", "true");
  await drive.click({ button: "right" });
  await menuItem(page, "Eject").click();
  await expect(drive).toHaveAttribute("aria-busy", "true");
  await expect(drive).toHaveCount(0);
});

test("the list view's lasso takes the rows whose name it touches", async ({ page }) => {
  await bootDesktop(page);
  const win = await launchFromDock(page, "nautilus");
  await win.getByRole("button", { name: "List view" }).click();
  const list = win.getByRole("treegrid");
  const rows = list.locator("[data-slot=list-view-row]");
  const chosen = list.locator("[data-slot=list-view-row][aria-selected=true]");
  await expect(rows.first()).toBeVisible();
  const box = (await list.boundingBox())!;
  const right = box.x + box.width - 14;
  const bottom = box.y + box.height - 8;
  const lasso = async (x: number) => {
    await page.mouse.move(right, bottom);
    await page.mouse.down();
    await page.mouse.move(x, box.y + 36, { steps: 8 });
    await page.waitForTimeout(100);
    await page.mouse.up();
  };
  await lasso(right - 40);
  await expect(chosen).toHaveCount(0);
  await lasso(box.x + 60);
  await expect(chosen).toHaveCount(await rows.count());
});

test("at rest, an address bar is a title", async ({ page }) => {
  await bootDesktop(page);
  await launchFromDock(page, "nautilus");
  const address = getAppWindow(page, "nautilus").locator("[data-slot=address-box]");
  const look = () =>
    address.evaluate((el) => [
      getComputedStyle(el).backgroundColor,
      getComputedStyle(el.querySelector("button, input")!).cursor,
    ]);
  expect(await look()).toEqual(["rgba(0, 0, 0, 0)", "default"]);
  await address.locator("button").first().click();
  await expect(address.locator("input")).toBeFocused();
  expect((await look())[1]).toBe("text");
});
