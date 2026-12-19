import { expect, test } from "@playwright/test";
import { bootDesktop, getAppWindow, launchApp, launchFromDock } from "./helpers";

test.describe("Window Management", () => {
  test("opens apps, moves/resizes Terminal, and restores state on reload", async ({
    page,
  }) => {
    await bootDesktop(page);

    const filesWin = await launchFromDock(page, "nautilus");
    const textsWin = await launchApp(page, "texts");
    const termWin = await launchFromDock(page, "terminal");

    await expect(filesWin).toBeVisible();
    await expect(textsWin).toBeVisible();
    await expect(termWin).toBeVisible();

    const beforeBox = await termWin.boundingBox();
    expect(beforeBox).not.toBeNull();

    const dragHandle = termWin
      .locator('[data-slot="window-titlebar"], [data-window-drag-region]')
      .first();
    const handleBox = await dragHandle.boundingBox();
    expect(handleBox).not.toBeNull();

    const startX = handleBox!.x + handleBox!.width / 2;
    const startY = handleBox!.y + handleBox!.height / 2;
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(startX + 90, startY + 55, { steps: 10 });
    await page.mouse.up();

    const movedBox = await termWin.boundingBox();
    expect(movedBox).not.toBeNull();
    expect(Math.round(movedBox!.x)).toBeGreaterThan(
      Math.round(beforeBox!.x) + 40
    );
    expect(Math.round(movedBox!.y)).toBeGreaterThan(
      Math.round(beforeBox!.y) + 20
    );

    const resizeX = movedBox!.x + movedBox!.width - 2;
    const resizeY = movedBox!.y + movedBox!.height - 2;
    await page.mouse.move(resizeX, resizeY);
    await page.mouse.down();
    await page.mouse.move(resizeX + 80, resizeY + 60, { steps: 10 });
    await page.mouse.up();

    const resizedBox = await termWin.boundingBox();
    expect(resizedBox).not.toBeNull();
    expect(Math.round(resizedBox!.width)).toBeGreaterThan(
      Math.round(movedBox!.width) + 30
    );
    expect(Math.round(resizedBox!.height)).toBeGreaterThan(
      Math.round(movedBox!.height) + 20
    );

    // Wait for debounced VFS session persistence
    await page.waitForTimeout(450);
    await page.reload({ waitUntil: "domcontentloaded" });

    await expect(getAppWindow(page, "nautilus")).toBeVisible({ timeout: 20_000 });
    await expect(getAppWindow(page, "texts")).toBeVisible();
    const restoredTerm = getAppWindow(page, "terminal");
    await expect(restoredTerm).toBeVisible();

    const restoredBox = await restoredTerm.boundingBox();
    expect(restoredBox).not.toBeNull();
    expect(Math.abs(restoredBox!.x - resizedBox!.x)).toBeLessThanOrEqual(6);
    expect(Math.abs(restoredBox!.y - resizedBox!.y)).toBeLessThanOrEqual(6);
    expect(
      Math.abs(restoredBox!.width - resizedBox!.width)
    ).toBeLessThanOrEqual(6);
    expect(
      Math.abs(restoredBox!.height - resizedBox!.height)
    ).toBeLessThanOrEqual(6);
  });

  test("double-click titlebar maximizes and unmaximizes a window", async ({
    page,
  }) => {
    await bootDesktop(page);

    const termWin = await launchFromDock(page, "terminal");
    const titlebar = termWin.locator('[data-slot="window-titlebar"]').first();
    await titlebar.dblclick();
    await expect(termWin).toHaveAttribute("data-maximized", "true");
    await page.waitForTimeout(350);

    await titlebar.dblclick();
    await expect(termWin).not.toHaveAttribute("data-maximized", "true");
  });
});

test("Alt+Tab redraws only the switcher, and the focus change only the windows concerned", async ({ page }) => {
  await bootDesktop(page);
  for (const app of ["nautilus", "terminal", "applications"]) await launchFromDock(page, app);
  await page.waitForTimeout(1500);
  const counts = () =>
    page.evaluate(() =>
      (window as unknown as { __PILOTI_RENDER_COUNTS__: () => Record<string, number> }).__PILOTI_RENDER_COUNTS__(),
    );

  await page.keyboard.down("Alt");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  const switcher = page.getByRole("listbox", { name: "Window switcher" });
  await expect(switcher).toBeVisible();
  const before = await counts();
  await page.keyboard.press("Tab");
  await page.waitForTimeout(200);
  const afterTab = await counts();
  expect(afterTab.WindowFrame).toBe(before.WindowFrame);
  expect(afterTab.WindowView).toBe(before.WindowView);

  await page.keyboard.up("Alt");
  await expect(switcher).toBeHidden();
  await page.waitForTimeout(500);
  const afterCommit = await counts();
  expect(afterCommit.WindowBody).toBe(afterTab.WindowBody);
  console.log("renders on commit", afterCommit.WindowFrame! - afterTab.WindowFrame!, afterCommit.WindowView! - afterTab.WindowView!);
  expect(afterCommit.WindowFrame! - afterTab.WindowFrame!).toBeLessThanOrEqual(6);
});

test("stopping again while the windows come back loses none of them", async ({ page }) => {
  await bootDesktop(page);
  const apps = ["nautilus", "terminal", "texts", "calculator"];
  for (const app of apps) await launchApp(page, app);
  // Wait for debounced VFS session persistence
  await page.waitForTimeout(600);

  // At several points of the restore: before the shell draws, as it does, just after.
  for (const wait of [150, 300, 800, 1600]) {
    await page.reload({ waitUntil: "commit" });
    await page.waitForTimeout(wait);
  }
  await page.reload({ waitUntil: "domcontentloaded" });
  for (const app of apps) await expect(getAppWindow(page, app)).toBeVisible({ timeout: 20_000 });
  for (const app of apps) await expect(page.locator(`[data-slot="window"][data-app-id="${app}"]`)).toHaveCount(1);
});
