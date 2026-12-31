// Takes the pictures of the interface with the game's own renderer: the valley behind the menu, one
// for each scenario, the portraits on the build buttons, and preview.png for links. Run it after
// the models or the light have changed, and look at the result before you commit it.
//
//   bun run pictures [portraits|valley|scenarios|preview]...
//
// It needs a graphics card to be quick; PICTURES_BROWSER_ARGS passes other flags to the browser.

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { type Browser, chromium } from "@playwright/test";
import { createServer } from "vite";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "public");
const FLAGS = (
  process.env.PICTURES_BROWSER_ARGS ?? "--use-gl=angle --use-angle=gl-egl --ignore-gpu-blocklist"
).split(" ");

type Shot = {
  file: string;
  width: number;
  height: number;
  query: string;
  /** Quality of the WebP; without it the picture is a PNG. */
  quality?: number;
  title?: boolean;
};

const SCENARIOS: [id: string, query: string][] = [
  ["first-settlement", "scene=start&eye=6.5,3.4,8.5&target=0,0.9,-0.5"],
  ["the-pass", "scene=pass&eye=9,5,11.5&target=1.5,0.3,1.5"],
  ["iron-warband", "scene=town&part=night&eye=5.1,1.9,1.1&target=8.9,0.5,0.4"],
  ["the-horde", "scene=horde&part=night&eye=0.1,2.1,2.5&target=0.8,0.3,6.6"],
  ["the-frontier", "scene=frontier&east=claimed&south=unknown&eye=20.5,5,8&target=12.5,0.4,-1"],
];

const SHOTS: Record<"valley" | "scenarios" | "preview", Shot[]> = {
  valley: [
    {
      file: "art/valley.webp",
      width: 1920,
      height: 1200,
      query: "scene=village&part=dusk&eye=-1.5,4.6,14.5&target=-5.2,1.9,0",
      quality: 0.82,
    },
    {
      file: "art/valley-tall.webp",
      width: 900,
      height: 1500,
      query: "scene=village&part=dusk&eye=8,7.5,15&target=0.2,0.4,0",
      quality: 0.8,
    },
  ],
  scenarios: SCENARIOS.map(([id, query]) => ({
    file: `art/scenario/${id}.webp`,
    width: 640,
    height: 320,
    query,
    quality: 0.8,
  })),
  preview: [
    {
      file: "preview.png",
      width: 1200,
      height: 630,
      query: "scene=village&eye=9.5,7.2,12.5&target=-0.4,0.3,0",
      title: true,
    },
  ],
};

async function save(file: string, address: string) {
  const target = path.join(out, file);
  await mkdir(path.dirname(target), { recursive: true });
  const bytes = Buffer.from(address.slice(address.indexOf(",") + 1), "base64");
  await writeFile(target, bytes);
  console.log(`${file} ${(bytes.length / 1000).toFixed(0)} kB`);
}

async function shoot(browser: Browser, base: string, shot: Shot) {
  const { file, width, height, query, quality, title } = shot;
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  await page.goto(`${base}/e2e/harness/showcase.html?quality=high&${query}`);
  await page.waitForSelector("html[data-ready]", { state: "attached", timeout: 180_000 });
  if (title) {
    // The harness has no fonts of its own.
    await page.addStyleTag({
      url: "https://fonts.googleapis.com/css2?family=Grenze+Gotisch:wght@700&display=block",
    });
    await page.evaluate(async () => {
      await document.fonts.load("700 108px 'Grenze Gotisch'");
      const name = document.createElement("div");
      name.textContent = "Raid Defense";
      name.style.cssText =
        "position:fixed;left:48px;top:22px;font:700 108px 'Grenze Gotisch',serif;color:#fff6df;" +
        "text-shadow:0 3px 0 #3a2616,0 6px 26px rgb(20 10 0/.65)";
      document.body.append(name);
      await document.fonts.ready;
    });
    await page.waitForTimeout(700);
  }
  const picture = (await page.screenshot({ type: "png", timeout: 180_000 })).toString("base64");
  if (quality === undefined) await save(file, `,${picture}`);
  else {
    const address = await page.evaluate(
      async ([data, share]) => {
        const image = new Image();
        image.src = `data:image/png;base64,${data}`;
        await image.decode();
        const canvas = document.createElement("canvas");
        [canvas.width, canvas.height] = [image.width, image.height];
        canvas.getContext("2d")?.drawImage(image, 0, 0);
        return canvas.toDataURL("image/webp", share);
      },
      [picture, quality] as const,
    );
    await save(file, address);
  }
  await page.close();
}

async function takePortraits(browser: Browser, base: string) {
  const page = await browser.newPage();
  await page.goto(`${base}/e2e/harness/portrait.html`);
  await page.waitForFunction(() => "portraits" in window, undefined, { timeout: 180_000 });
  const portraits = await page.evaluate(
    () => (window as unknown as { portraits: Record<string, string> }).portraits,
  );
  if (portraits.error) throw new Error(portraits.error);
  for (const [name, address] of Object.entries(portraits)) {
    await save(`art/build/${name}.webp`, address);
  }
  await page.close();
}

const wanted = process.argv.slice(2);
const wants = (name: string) => wanted.length === 0 || wanted.includes(name);
const server = await createServer({
  root,
  // A file that changes meanwhile must not reload the page under the camera.
  server: { port: 5198, host: "127.0.0.1", hmr: false, watch: null },
  logLevel: "error",
});
await server.listen();
const base = "http://127.0.0.1:5198";
const browser = await chromium.launch({ args: FLAGS });
try {
  if (wants("portraits")) await takePortraits(browser, base);
  for (const [name, shots] of Object.entries(SHOTS)) {
    if (!wants(name)) continue;
    for (const shot of shots) await shoot(browser, base, shot);
  }
} finally {
  await browser.close();
  await server.close();
}
