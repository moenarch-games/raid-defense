import { expect, test } from "@playwright/test";

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
]) {
  test(`pause stops time and holds back orders at ${viewport.width}px`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize(viewport);
    await page.goto("/?screen=game&new=1&seed=24301");
    const timer = page.getByTestId("cycle-timer");
    // Any second of the first minute: a slow first picture may skip one of them.
    await expect(timer).toHaveText(/^Day · 00:5\d$/, { timeout: 5_000 });

    await page.getByTestId("pause-game").click();
    await expect(page.getByTestId("game-notice")).toContainText("Paused");
    await expect(page.getByTestId("build-sawmill")).toBeDisabled();
    await expect(page.getByTestId("start-wave")).toBeDisabled();
    const stopped = await timer.textContent();
    await page.waitForTimeout(1_500);
    await expect(timer).toHaveText(stopped ?? "");

    // The map can still be inspected. Phones show the coordinate fields only while placing.
    if (viewport.width > 700) {
      await page.getByTestId("cell-x").fill("10");
      await page.getByTestId("cell-z").fill("0");
      await expect(page.getByTestId("selected-building")).toHaveText("Empty tile");
    }
    await page.screenshot({ path: test.info().outputPath("paused.png") });

    await page.getByTestId("pause-game").click();
    await expect(page.getByTestId("build-sawmill")).toBeEnabled();
    await expect(timer).not.toHaveText(stopped ?? "", { timeout: 5_000 });
  });
}
