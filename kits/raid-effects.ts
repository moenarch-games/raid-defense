// Build Raid Defense's baked forestry and combat flipbooks (part of #136, raid-defense#37, kits/raid-effects.md) from
// the deterministic 2D recipe in raid-effect-flipbooks.ts:
//   bun kits/raid-effects.ts
// Each effect is one 256×256 atlas PNG (4×4 cells of 64 px, 16 frames), exported as a static-glb-png-v1 package and
// packed to target/kits/raid-effects/raid-effects.tar (+ .sha256), next to the raid-effects-descriptor-v1
// (target/kits/raid-effects/raid-effects.descriptor.json) carrying each atlas layout, its BurstPresets and the cue mapping,
// lineage.json, export.ref.json and review boards under target/kits/raid-effects/review/.
import path from "node:path";
import { burstPresetErrors, checkerboard } from "asset-tooling/effect-flipbook-raster.ts";
import { buildEffectFlipbookRelease } from "asset-tooling/effect-flipbook-release.ts";
import { runGameKit } from "asset-tooling/game-kit.ts";
import {
  RAID_EFFECT_CUES, RAID_EFFECT_KINDS, RAID_EFFECT_LAYOUT, RAID_EFFECT_RECIPES, rasterizeRaidEffectAtlas, transparentRgb, type RaidEffectKind,
} from "./raid-effect-flipbooks.ts";

export const RAID_EFFECTS_DESCRIPTOR_SCHEMA = "raid-effects-descriptor-v1";
export const RAID_EFFECTS_DESCRIPTOR_FILE = "raid-effects.descriptor.json";
/** The name of the kit, in the keys and the folder. */
export const RAID_EFFECTS_KIT = "raid-effects";
export const RAID_EFFECT_VARIANT = "raid";
/** Bundle keys are lowercase tokens: `woodChips` ships as `wood-chips.flipbook`. */
export const raidEffectName = (kind: RaidEffectKind) => kind.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
export const raidEffectKey = (kind: RaidEffectKind) => `${raidEffectName(kind)}.flipbook`;

/** Review backgrounds: checkerboard, Raid Defense's grass cell (#263129) and its occupied earth cell (#3f372e). */
const REVIEW_BACKGROUNDS = [checkerboard, () => [38, 49, 41], () => [63, 55, 46]];

export async function buildRaidEffects({ outDir, log = () => {} }: { outDir: string; log?: (line: string) => void }) {
  const { cell, columns, rows, frameCount, width, height, filter } = RAID_EFFECT_LAYOUT;
  const parts = RAID_EFFECT_KINDS.map((kind) => {
    const recipe = RAID_EFFECT_RECIPES[kind];
    for (const [name, preset] of Object.entries(recipe.presets)) {
      const errors = burstPresetErrors(preset);
      if (errors.length) throw new Error(`${kind}/${name} preset: ${errors.join("; ")}`);
    }
    log(`bake ${kind} flipbook (${columns}×${rows}, ${frameCount} frames)`);
    return {
      name: raidEffectName(kind), key: raidEffectKey(kind), variant: RAID_EFFECT_VARIANT, layout: RAID_EFFECT_LAYOUT,
      pixels: rasterizeRaidEffectAtlas(kind), reviewBackgrounds: REVIEW_BACKGROUNDS,
      describe: (png: { sha256: string; byteLength: number }) => ({
        key: raidEffectKey(kind), variant: RAID_EFFECT_VARIANT, role: raidEffectName(kind), description: recipe.description,
        atlas: { width, height, columns, rows, frameCount, filter, cell, colorSpace: "srgb", alpha: "straight", rowOrder: "top-first", transparentRgb: [...transparentRgb(kind)] },
        png, scale: recipe.scale, presets: recipe.presets,
      }),
    };
  });
  const cues = Object.fromEntries(Object.entries(RAID_EFFECT_CUES).map(([cue, { use, effects }]) => [cue, { use, effects: effects.map(raidEffectKey) }]));
  return buildEffectFlipbookRelease({
    outDir, release: RAID_EFFECTS_KIT, recipeSource: "kits/raid-effect-flipbooks.ts", recipeRoot: path.join(import.meta.dirname, ".."), descriptorFile: RAID_EFFECTS_DESCRIPTOR_FILE, parts, log,
    descriptor: (effects) => ({
      schema: RAID_EFFECTS_DESCRIPTOR_SCHEMA, units: { time: "second", distance: "metre" }, up: "+Y",
      playback: { loop: false, frameTime: "(k + 0.5) / frameCount", lastFrame: "blank" }, reducedMotion: "omit", cues, effects,
    }),
  });
}

if (import.meta.main) {
  await runGameKit({
    repository: path.join(import.meta.dirname, ".."), name: RAID_EFFECTS_KIT, build: buildRaidEffects,
    files: [...RAID_EFFECT_KINDS.map((kind) => `${raidEffectName(kind)}.png`), RAID_EFFECTS_DESCRIPTOR_FILE],
  });
}
