import { expect, test } from "@playwright/test";

test("language selection is URL-backed and survives navigation and reload", async ({ page }) => {
  await page.goto("/?screen=settings&lang=en");

  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await expect(page.getByTestId("setting-language")).toHaveValue("en");

  await page.getByTestId("setting-language").selectOption("de");

  await expect(page).toHaveURL(/screen=settings.*lang=de|lang=de.*screen=settings/);
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
  await expect(page.getByRole("heading", { name: "Einstellungen" })).toBeVisible();

  await page.getByTestId("settings-back").click();
  await expect(page.getByTestId("new-game")).toHaveText("Neues Spiel");
  await expect(page).toHaveURL(/screen=menu.*lang=de|lang=de.*screen=menu/);

  await page.reload();
  await expect(page.getByTestId("new-game")).toHaveText("Neues Spiel");
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
});

test("the game, field guide and scenario editor are German when German is chosen", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/?screen=game&new=1&seed=24301&lang=de");
  await expect(page.getByTestId("raid-defense-game")).toBeVisible();
  await expect(page.getByTestId("build-sawmill")).toContainText("Sägewerk");
  await expect(page.getByTestId("start-wave")).toHaveText("Überfall jetzt starten");
  await expect(page.getByTestId("cycle-timer")).toContainText("Tag ·");
  await expect(page.getByTestId("game-notice")).toContainText("Baue ein Sägewerk");

  await page.getByTestId("build-arrow-tower").click();
  await expect(page.getByTestId("event-feedback")).toContainText("Wähle ein Feld dafür");
  await page.getByTestId("cell-x").fill("10");
  await page.getByTestId("cell-z").fill("10");
  await page.getByTestId("place-selected-cell").click();
  await expect(page.getByTestId("event-feedback")).toContainText("gehört zum Rathaus");

  await page.getByTestId("open-wiki").click();
  await expect(page.getByTestId("game-wiki")).toContainText("So wird gespielt");
  await page.keyboard.press("Escape");

  await page.goto("/?screen=settings&section=scenario&scenarioView=world&lang=de");
  await expect(page.getByTestId("scenario-editor")).toContainText("Holz zu Beginn");
});

test("German labels fit the top bar of a phone", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/?screen=game&new=1&seed=24301&lang=de");
  for (const id of ["return-to-menu", "open-wiki", "pause-game", "start-wave"]) {
    const box = await page.getByTestId(id).boundingBox();
    expect(box, id).not.toBeNull();
    expect((box?.x ?? 0) + (box?.width ?? 0), id).toBeLessThanOrEqual(360);
    expect(box?.height ?? 0, id).toBeGreaterThanOrEqual(44);
  }
  await page.screenshot({ path: test.info().outputPath("phone-de.png") });
});
