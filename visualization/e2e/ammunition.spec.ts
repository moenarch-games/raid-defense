import { expect, test } from "@playwright/test";
import { resumeOpening, selectTile } from "./harness/savedGame";
import { createScenarioOptions } from "../src/scenarios";

test("the chosen scenario brings its own buildings", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("raid-defense:progress:v1", JSON.stringify({ "first-settlement": [], "the-pass": [] }));
  });
  await page.goto("/");
  await page.getByTestId("scenario-first-settlement").check();
  await page.getByTestId("scenario-iron-warband").check();
  await page.getByTestId("new-game").click();
  await expect(page.getByTestId("raid-defense-game")).toBeVisible();
  await expect(page.getByTestId("build-workshop")).toBeVisible();
  await expect(page.getByTestId("build-precision-tower")).toContainText("70 wood");
  await expect(page.getByTestId("people-value")).toHaveText("4/4");

  await page.goto("/?screen=game&new=1&seed=24301");
  await expect(page.getByTestId("raid-defense-game")).toBeVisible();
  await expect(page.getByTestId("build-cannon-tower")).toBeVisible();
  await expect(page.getByTestId("build-workshop")).toHaveCount(0);
  await expect(page.getByTestId("build-precision-tower")).toHaveCount(0);
});

test("a precision tower waits for ammunition, gets it from workers and uses it up", async ({ page }) => {
  test.setTimeout(150_000);
  const scenario = createScenarioOptions("iron-warband");
  await resumeOpening(page, {
    seed: 7,
    scenario: { ...scenario, waves: [{ groups: [{ archetype: "elite", count: 3 }] }] },
    world: { ...scenario.world, automatic_raids: false, starting_wood: 400 },
    steps: [
      { type: "place_tower", x: 8, z: 8, archetype: "precision" },
      { until: "built" },
    ],
  });
  await selectTile(page, 8, 8);
  const selected = page.getByTestId("selected-building");
  await expect(selected).toContainText("no ammunition, cannot shoot");
  await expect(page.getByTestId("game-notice")).toContainText("Build a Workshop");

  await page.getByTestId("build-workshop").click();
  await selectTile(page, 8, 12);
  await page.getByTestId("place-selected-cell").click();
  await expect(selected).toContainText("Workshop ·");
  await selectTile(page, 8, 8);
  await expect(selected).toContainText("ammunition 12/12", { timeout: 90_000 });
  await page.screenshot({ path: test.info().outputPath("supplied.png") });

  await page.getByTestId("start-wave").click();
  await expect(page.getByTestId("game-notice")).toContainText("3 × Elite raider (heavy armor)");
  await expect(selected).toContainText(/ammunition (?:\d|1[01])\/12/, { timeout: 40_000 });
});
