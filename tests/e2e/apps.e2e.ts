import { expect, test } from "@playwright/test";
import {
  bootDesktop,
  getAppWindow,
  launchFromDock,
  openViaLauncher,
  settledBox,
} from "./helpers";

test.describe("Built-in Apps", () => {
  test("Calculator toggles Scientific mode, resizes, and closes", async ({
    page,
  }) => {
    await bootDesktop(page);

    const calcWin = await launchFromDock(page, "calculator");
    const basicBox = await settledBox(calcWin);

    const sciToggle = calcWin.getByRole("button", { name: "Scientific" });
    await sciToggle.click();
    await expect(sciToggle).toHaveAttribute("aria-pressed", "true");

    const sciBox = await settledBox(calcWin);
    expect(sciBox.width).toBeGreaterThan(basicBox.width + 50);

    await sciToggle.click();
    await expect(sciToggle).toHaveAttribute("aria-pressed", "false");

    // It shrinks back with an animation.
    await expect
      .poll(async () => Math.abs((await calcWin.boundingBox())!.width - basicBox.width))
      .toBeLessThanOrEqual(6);

    await calcWin.getByRole("button", { name: "Close window" }).click();
    await expect(calcWin).toBeHidden();
  });

  test("Applications switches categories and searches Flathub", async ({
    page,
  }) => {
    test.slow();
    await bootDesktop(page);

    const storeWin = await launchFromDock(page, "applications");
    const updatesItem = storeWin.locator('[data-sidebar-item="updates"]');
    await expect(updatesItem).toBeVisible({ timeout: 25_000 });
    await updatesItem.click();
    await expect(storeWin.getByText(/Software is up to date|updates? available/).first()).toBeVisible({ timeout: 15_000 });

    await storeWin.locator('[data-sidebar-item="discover"]').click();
    await storeWin.locator('[data-slot="header-search-toggle"]').click();
    const searchInput = storeWin.locator("input").first();
    await expect(searchInput).toBeVisible();
    await searchInput.fill("Firefox");
    await expect(storeWin.getByText("Firefox").first()).toBeVisible();
    await searchInput.fill("");
  });

  test("Desktop Console switches between its modules", async ({
    page,
  }) => {
    await bootDesktop(page);

    await openViaLauncher(page, "Console", "console");
    const consoleWin = getAppWindow(page, "console");

    const testsTab = consoleWin.getByRole("button", { name: /^Tests$/ });
    await expect(testsTab).toBeVisible({ timeout: 15_000 });
    await expect(testsTab).toHaveAttribute("aria-pressed", "true");

    const dataTab = consoleWin.getByRole("button", { name: /^Data$/ });
    await dataTab.click();
    await expect(dataTab).toHaveAttribute("aria-pressed", "true");

    await testsTab.click();
    await expect(testsTab).toHaveAttribute("aria-pressed", "true");
  });
});

