import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import {
  EFFECT_CAPACITY,
  EFFECT_KEYS,
  EFFECTS,
  effectFile,
  EffectPool,
} from "../src/game/effectPool";
import type { TickCue } from "../src/simulationTypes";

const harvest: TickCue = { type: "harvest", x_milli: 2500, z_milli: 3500 };
const impact = (archetype: "arrow" | "cannon" | "precision" | "siege"): TickCue => ({
  type: "impact",
  archetype,
  x_milli: 2500,
  z_milli: 3500,
});

describe("effect pool", () => {
  test("shows a burst where it happened and forgets it when it is over", () => {
    const pool = new EffectPool("standard");
    pool.play(harvest, [2, 3], 10);
    const chips = pool.views("wood-chips.flipbook", 10);
    expect(chips.length).toBe(7);
    for (const { position, frame, opacity } of chips) {
      expect([position[0], position[2]]).toEqual([2, 3]);
      expect([frame, opacity]).toEqual([0, 1]);
    }
    expect(pool.views("cannon-impact.flipbook", 10)).toEqual([]);
    expect(pool.count(10.3)).toBeGreaterThan(0);
    expect(pool.count(12)).toBe(0);
  });

  test("every kind of tower has an impact, and stays inside its picture frames", () => {
    for (const archetype of ["arrow", "cannon", "precision", "siege"] as const) {
      const pool = new EffectPool("standard");
      pool.play(impact(archetype), [0, 0], 0);
      expect(pool.count(0)).toBeGreaterThan(0);
      for (let now = 0; now < 1; now += 0.02) {
        for (const key of EFFECT_KEYS) {
          for (const { frame, position, opacity } of pool.views(key, now)) {
            expect(Number.isInteger(frame) && frame >= 0 && frame < 16).toBe(true);
            expect(position[1]).toBeGreaterThan(0);
            expect(opacity).toBeGreaterThanOrEqual(0);
          }
        }
      }
    }
  });

  test("stays bounded however much happens, and starts empty again", () => {
    const pool = new EffectPool("standard");
    for (let step = 0; step < 5_000; step += 1) {
      pool.play(impact("cannon"), [0, 0], step / 1_000);
      pool.play(harvest, [1, 1], step / 1_000);
    }
    expect(pool.started).toBe(10_000);
    expect(pool.peak).toBeLessThanOrEqual(EFFECT_CAPACITY * EFFECT_KEYS.length);
    expect(pool.count(100)).toBe(0);
    expect(new EffectPool("standard").count(0)).toBe(0);
  });

  test("small screens get fewer particles", () => {
    const [full, less] = (["standard", "subtle"] as const).map((preset) => {
      const pool = new EffectPool(preset);
      pool.play(impact("cannon"), [0, 0], 0);
      return pool.count(0);
    });
    expect(less).toBeLessThan(full);
  });

  test("the kit has the artwork of every effect", () => {
    const kit = new URL("../../assets/kits/raid-effects/", import.meta.url);
    expect(EFFECTS.filter(({ key }) => !existsSync(new URL(effectFile(key), kit)))).toEqual([]);
  });
});
