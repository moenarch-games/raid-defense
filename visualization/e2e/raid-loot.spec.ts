import { expect, test } from "@playwright/test";

// An undefended raid in the real game: raiders are announced by type, take wood, visibly run off
// with it, and the settlement is poorer only by what left through a gate.
test("raiders are announced, carry wood off and take it out of the settlement", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/?screen=game&new=1&seed=24301");
  await expect(page.getByTestId("wood-value")).toHaveText("120");

  const notice = page.getByTestId("game-notice");
  await page.getByTestId("start-wave").click();
  await expect(notice).toContainText("Raid 1 of 12 is coming: 2 × Basic raider (light)");

  await expect(notice).toContainText("run off with your wood", { timeout: 60_000 });
  await page.screenshot({ path: test.info().outputPath("thieves.png") });

  await expect(page.getByTestId("completed-waves-value")).toHaveText("1", { timeout: 60_000 });
  await expect(page.getByTestId("wood-value")).toHaveText("90");
  await expect(page.getByTestId("raider-count")).toHaveText("0");
});
