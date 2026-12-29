import type { PieceLayer } from "./pieceKit";

// Puffs of smoke and dust, as a toy has them: small solid balls that swell, rise and shrink away.
// They mean nothing to the game. Their number is bounded.

const MOST = 90;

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
  tint: number;
};

export type PuffKind = "chimney" | "burning" | "muzzle" | "dust";

const KINDS: Record<PuffKind, { life: number; rise: number; size: number; tint: number }> = {
  chimney: { life: 2.6, rise: 0.42, size: 0.9, tint: 0xe9e6de },
  burning: { life: 1.8, rise: 0.75, size: 1.2, tint: 0x4a4441 },
  muzzle: { life: 0.7, rise: 0.35, size: 1.5, tint: 0xf2eee6 },
  dust: { life: 0.8, rise: 0.25, size: 1.4, tint: 0xc4a77c },
};

export class Smoke {
  private puffs: Puff[] = [];
  private draws = 0;

  /** Variety that never touches the random numbers of the game. */
  private random() {
    this.draws += 1;
    const wave = Math.sin(this.draws * 12.9898) * 43758.5453;
    return wave - Math.floor(wave);
  }

  puff(kind: PuffKind, x: number, y: number, z: number, vx = 0, vz = 0) {
    if (this.puffs.length >= MOST) return;
    const { life, rise, size, tint } = KINDS[kind];
    const spread = () => (this.random() - 0.5) * 0.16;
    this.puffs.push({
      x: x + spread() * 0.4,
      y,
      z: z + spread() * 0.4,
      vx: vx + spread() + (kind === "chimney" ? 0.12 : 0),
      vy: rise * (0.8 + this.random() * 0.4),
      vz: vz + spread(),
      age: 0,
      life: life * (0.8 + this.random() * 0.4),
      size: size * (0.75 + this.random() * 0.5),
      tint,
    });
  }

  clear() {
    this.puffs = [];
  }

  frame(seconds: number, layer: PieceLayer) {
    const slow = Math.exp(-seconds * 2.2);
    this.puffs = this.puffs.filter((puff) => {
      puff.age += seconds;
      if (puff.age >= puff.life) return false;
      puff.x += puff.vx * seconds;
      puff.y += puff.vy * seconds;
      puff.z += puff.vz * seconds;
      puff.vx *= slow;
      puff.vz *= slow;
      const part = puff.age / puff.life;
      const scale = puff.size * Math.min(1, part * 5 + 0.25) * (1 - part * part);
      layer.add({
        piece: "smoke",
        x: puff.x,
        y: puff.y,
        z: puff.z,
        yaw: puff.life * 9,
        scale,
        tint: puff.tint,
      });
      return true;
    });
  }
}
