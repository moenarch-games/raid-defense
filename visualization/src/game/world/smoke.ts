import type { Object3D } from "three";
import { air } from "../land/air";
import { Sprites } from "./sprites";

// Smoke from chimneys, muzzles and burning houses, and the dust of what falls: soft clouds that
// swell, rise with the wind and thin out. They mean nothing to the game. Their number is bounded.

const MOST = 110;

type Puff = {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  size: number;
  turn: number;
  look: (typeof KINDS)[PuffKind];
};

export type PuffKind = "chimney" | "burning" | "muzzle" | "dust";

/** Seconds of life, metres a second upwards, radius when full, color, and how dense at most. */
const KINDS: Record<
  PuffKind,
  { life: number; rise: number; size: number; tint: readonly [number, number, number]; dense: number }
> = {
  chimney: { life: 4.2, rise: 0.4, size: 0.27, tint: [0.8, 0.8, 0.78], dense: 0.36 },
  burning: { life: 2.6, rise: 0.72, size: 0.42, tint: [0.075, 0.062, 0.056], dense: 0.72 },
  muzzle: { life: 0.9, rise: 0.3, size: 0.34, tint: [0.86, 0.83, 0.77], dense: 0.75 },
  dust: { life: 1.1, rise: 0.22, size: 0.4, tint: [0.5, 0.37, 0.22], dense: 0.55 },
};

export class Smoke {
  private puffs: Puff[] = [];
  private draws = 0;
  private readonly sprites: Sprites;

  constructor(parent: Object3D) {
    this.sprites = new Sprites(parent, "smoke");
  }

  /** Variety that never touches the random numbers of the game. */
  private random() {
    this.draws += 1;
    const wave = Math.sin(this.draws * 12.9898) * 43758.5453;
    return wave - Math.floor(wave);
  }

  puff(kind: PuffKind, x: number, y: number, z: number, vx = 0, vz = 0) {
    if (this.puffs.length >= MOST) return;
    const look = KINDS[kind];
    const spread = () => (this.random() - 0.5) * 0.16;
    this.puffs.push({
      x: x + spread() * 0.4,
      y,
      z: z + spread() * 0.4,
      vx: vx + spread() * 0.6,
      vy: look.rise * (0.8 + this.random() * 0.4),
      vz: vz + spread() * 0.6,
      age: 0,
      life: look.life * (0.8 + this.random() * 0.4),
      size: look.size * (0.75 + this.random() * 0.5),
      turn: this.random() * 6.28,
      look,
    });
  }

  clear() {
    this.puffs = [];
  }

  /** `night` darkens what is not lit by a fire. */
  frame(seconds: number, night: number) {
    const slow = Math.exp(-seconds * 2.2);
    const light = 1 - night * 0.62;
    this.sprites.clear();
    this.puffs = this.puffs.filter((puff) => {
      puff.age += seconds;
      if (puff.age >= puff.life) return false;
      const part = puff.age / puff.life;
      // The longer it is in the air, the more the wind has hold of it.
      const wind = 0.32 * part * (1 + 0.4 * Math.sin(air.wind.value * 0.7));
      puff.x += (puff.vx + wind) * seconds;
      puff.y += puff.vy * (1 - part * 0.45) * seconds;
      puff.z += (puff.vz + wind * 0.55) * seconds;
      puff.vx *= slow;
      puff.vz *= slow;
      const { tint, dense } = puff.look;
      this.sprites.add(
        puff.x,
        puff.y,
        puff.z,
        puff.size * (0.28 + 0.9 * Math.sqrt(part)),
        [tint[0] * light, tint[1] * light, tint[2] * (light + night * 0.12)],
        dense * Math.min(1, part * 9) * (1 - part) ** 1.3,
        puff.turn + part * 0.8,
      );
      return true;
    });
    this.sprites.commit();
  }

  dispose() {
    this.sprites.dispose();
  }
}
