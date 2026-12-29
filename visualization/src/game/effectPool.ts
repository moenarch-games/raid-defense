// Plays short cosmetic bursts for cues of the simulation: wood chips, sawdust and impacts (#37).
// Artwork, presets and playback come from asset-tooling's pinned `raid-effects` release. A particle
// follows a fixed curve from its start, touches nothing and is gone after its lifetime; it never
// feeds anything back into the game. The number of live particles is bounded.

import descriptor from "../../assets/raid-effects.descriptor.json" with { type: "json" };
import type { TickCue } from "../simulationTypes";

type Vector = [number, number, number];

export type EffectPreset = "standard" | "subtle";
export type EffectKey = (typeof descriptor.effects)[number]["key"];

export const EFFECTS = descriptor.effects;
export const EFFECT_KEYS: EffectKey[] = EFFECTS.map((effect) => effect.key);

/** Most live particles of one effect. A burst that does not fit is cut short. */
export const EFFECT_CAPACITY = 96;

export function effectFile(key: EffectKey) {
  const effect = EFFECTS.find((candidate) => candidate.key === key);
  return `assets/${effect?.png.sha256}.png`;
}

/**
 * What each cue looks like: the artwork, how far above the ground it starts, and how large it is
 * compared with the artwork's own size. The game camera is far away, so bursts are drawn larger.
 */
function appearance(cue: TickCue): { effects: string[]; height: number; size: number } {
  const { arrowImpact, cannonImpact, harvest } = descriptor.cues;
  if (cue.type === "harvest") return { ...harvest, height: 0.35, size: 2 };
  switch (cue.archetype) {
    case "arrow":
      return { ...arrowImpact, height: 0.6, size: 1.8 };
    case "precision":
      return { ...arrowImpact, height: 0.7, size: 3 };
    case "cannon":
      return { ...cannonImpact, height: 0.15, size: 1.2 };
    case "siege":
      return { ...cannonImpact, height: 0.15, size: 2.6 };
  }
}

type Particle = {
  start: number;
  lifetime: number;
  origin: Vector;
  velocity: Vector;
  gravity: Vector;
  scale: number;
  endScale: number;
  fadeOut: boolean;
  frames: number;
};

export type ParticleView = { position: Vector; scale: number; frame: number; opacity: number };

export class EffectPool {
  private readonly live = new Map<EffectKey, Particle[]>(EFFECT_KEYS.map((key) => [key, []]));
  private draws = 0;
  /** Bursts started since the pool was made. */
  started = 0;
  /** Most particles that were ever alive together. */
  peak = 0;

  constructor(private readonly preset: EffectPreset) {}

  /** Start what belongs to a cue at a place on the ground. */
  play(cue: TickCue, [x, z]: [number, number], now: number) {
    const look = appearance(cue);
    for (const effect of EFFECTS.filter(({ key }) => look.effects.includes(key))) {
      this.burst(effect, [x, look.height, z], look.size, now);
    }
    this.started += 1;
    this.peak = Math.max(this.peak, this.count(now));
  }

  /** Every live particle of an effect. Forgets the ones that are over. */
  views(key: EffectKey, now: number): ParticleView[] {
    return this.alive(key, now).map((particle) => {
      const age = Math.max(0, now - particle.start);
      const part = age / particle.lifetime;
      const at = (axis: 0 | 1 | 2) =>
        particle.origin[axis] +
        particle.velocity[axis] * age +
        (particle.gravity[axis] * age * age) / 2;
      return {
        position: [at(0), Math.max(0.05, at(1)), at(2)],
        scale: particle.scale * (1 + (particle.endScale - 1) * part),
        frame: Math.min(particle.frames - 1, Math.floor(part * particle.frames)),
        opacity: particle.fadeOut ? 1 - part : 1,
      };
    });
  }

  count(now: number) {
    return EFFECT_KEYS.reduce((sum, key) => sum + this.alive(key, now).length, 0);
  }

  private alive(key: EffectKey, now: number) {
    const particles = (this.live.get(key) ?? []).filter(({ start, lifetime }) => now < start + lifetime);
    this.live.set(key, particles);
    return particles;
  }

  private burst(effect: (typeof EFFECTS)[number], origin: Vector, size: number, now: number) {
    const preset = effect.presets[this.preset];
    const particles = this.alive(effect.key, now);
    const count = Math.min(preset.count, EFFECT_CAPACITY - particles.length);
    for (let index = 0; index < count; index += 1) {
      // Tilt away from the main direction (always up) and turn around it.
      const tilt = preset.spread * this.random();
      const turn = 2 * Math.PI * this.random();
      const [slow, fast] = preset.speed;
      const speed = (slow + (fast - slow) * this.random()) * size;
      particles.push({
        start: now + preset.emitDuration * this.random(),
        lifetime: preset.lifetime,
        origin,
        velocity: [
          Math.sin(tilt) * Math.cos(turn) * speed,
          Math.cos(tilt) * speed,
          Math.sin(tilt) * Math.sin(turn) * speed,
        ],
        gravity: preset.gravity as Vector,
        scale: effect.scale * size,
        endScale: preset.endScale,
        fadeOut: preset.fadeOut,
        frames: effect.atlas.frameCount,
      });
    }
  }

  /** Variety that is the same in every run and never touches the random numbers of the game. */
  private random() {
    this.draws += 1;
    const wave = Math.sin(this.draws * 12.9898) * 43758.5453;
    return wave - Math.floor(wave);
  }
}
