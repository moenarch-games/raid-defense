import { expect, test } from "@playwright/test";

test("the menu says why Resume is off and puts the useful button first", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("resume-game")).toBeDisabled();
  await expect(page.getByTestId("save-note")).toContainText("No saved game");
  await expect(page.locator(".menu-actions button").first()).toHaveText("New game");

  await page.getByTestId("new-game").click();
  await expect(page.getByTestId("raid-defense-game")).toBeVisible();
  await page.getByTestId("return-to-menu").click();
  await expect(page.locator(".menu-actions button").first()).toHaveText("Resume");
  await expect(page.getByTestId("save-note")).toContainText("Before the first raid");
});

test("text on the dark start and game screens is light", async ({ page }) => {
  // @moritzbrantner/ui sets a body color; in its light theme that made titles and numbers unreadable.
  const lightness = (selector: string) =>
    page.locator(selector).evaluate((element) => {
      const context = document.createElement("canvas").getContext("2d");
      if (!context) throw new Error("no 2d context");
      context.fillStyle = getComputedStyle(element).color;
      context.fillRect(0, 0, 1, 1);
      return Math.max(...context.getImageData(0, 0, 1, 1).data.slice(0, 3));
    });
  await page.goto("/");
  await expect(page.getByTestId("start-menu")).toBeVisible();
  expect(await lightness("h1")).toBeGreaterThan(180);
  await page.goto("/?screen=game&new=1&seed=24301");
  await expect(page.getByTestId("raid-defense-game")).toBeVisible();
  expect(await lightness('[data-testid="wood-value"]')).toBeGreaterThan(180);
});

test("a failed download is explained and leads back to the menu", async ({ page }) => {
  await page.route("**/raid_defense_wasm_bg.wasm*", (route) => route.abort());
  await page.goto("/?screen=game&new=1");
  await expect(page.getByTestId("start-failure")).toContainText("The game did not load");
  await page.getByRole("button", { name: "Main menu" }).click();
  await expect(page.getByTestId("start-menu")).toBeVisible();
});

test("a browser without WebGL is told before the game starts", async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function getContext(
      this: HTMLCanvasElement,
      kind: string,
    ) {
      return kind.startsWith("webgl") ? null : original.call(this, kind);
    } as typeof original;
  });
  await page.goto("/");
  await expect(page.getByRole("alert")).toContainText("WebGL 2");
  await expect(page.getByTestId("new-game")).toBeDisabled();
  await page.goto("/?screen=game");
  await expect(page.getByTestId("no-webgl")).toBeVisible();
});

test("the clock stops while the field guide is open", async ({ page }) => {
  await page.goto("/?screen=game&new=1&seed=24301");
  await expect(page.getByTestId("raid-defense-game")).toBeVisible();
  await page.getByTestId("open-wiki").click();
  await expect(page.getByTestId("game-wiki")).toContainText("The game is paused while you read");
  const checksum = page.getByTestId("checksum");
  // The clock hears of the guide one render after it shows, and a slow machine takes its time for that.
  let before = await checksum.textContent();
  await expect(async () => {
    before = await checksum.textContent();
    await page.waitForTimeout(600);
    expect(await checksum.textContent()).toBe(before);
  }).toPass({ timeout: 10_000 });
  await page.getByTestId("close-wiki").click();
  await expect.poll(() => checksum.textContent()).not.toBe(before);
});

test("a building can be put back without a keyboard", async ({ page }) => {
  await page.goto("/?screen=game&new=1&seed=24301");
  await page.getByTestId("build-sawmill").click();
  await page.getByTestId("cancel-placement").click();
  await expect(page.getByTestId("build-sawmill")).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByTestId("sawmill-count")).toHaveText("0");
});
