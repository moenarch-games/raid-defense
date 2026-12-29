import type { SnapshotView } from "../../simulationTypes";

// The simulation moves in ticks, ten a second; the screen shows many frames between two of them.
// The view therefore runs one tick behind the newest snapshot and glides between the places it
// knows. While the game is paused no snapshot comes, the view arrives at the last one and stands.

/** How far behind the newest snapshot the view stays, in ticks. */
const BEHIND = 1;
/** Further behind than this the view jumps, for example after the tab was in the background. */
const LOST = 6;

export class ViewClock {
  /** The moment shown, in ticks. */
  tick = 0;
  private newest = 0;
  private started = false;

  constructor(private readonly tickMilliseconds: number) {}

  /** Tells the clock of a snapshot. Returns true when the view has to start over. */
  hear(tick: number): boolean {
    const over = !this.started || tick < this.newest || tick > this.newest + LOST * 4;
    this.newest = tick;
    if (over) this.tick = tick - BEHIND;
    this.started = true;
    return over;
  }

  /** Moves on by a frame of `seconds` and returns how many ticks of time passed for the figures. */
  advance(seconds: number): number {
    const before = this.tick;
    const lag = this.newest - this.tick;
    if (lag > LOST) this.tick = this.newest - BEHIND;
    // A little faster when it falls behind, a little slower when it catches up.
    const pace = Math.min(2, Math.max(0, 1 + (lag - BEHIND) * 0.5));
    this.tick = Math.min(this.newest, this.tick + (seconds * 1000 * pace) / this.tickMilliseconds);
    return Math.max(0, this.tick - before);
  }
}

type Sample = { tick: number; x: number; z: number };

/** Where something was at the last ticks, so that the view can glide between them. */
export class Track {
  private samples: Sample[] = [];

  record(tick: number, x: number, z: number) {
    const last = this.samples.at(-1);
    if (last && last.tick === tick) {
      last.x = x;
      last.z = z;
      return;
    }
    this.samples.push({ tick, x, z });
    if (this.samples.length > 12) this.samples.shift();
  }

  get first(): Sample {
    return this.samples[0];
  }

  get last(): Sample {
    return this.samples[this.samples.length - 1];
  }

  at(tick: number): { x: number; z: number } {
    const { samples } = this;
    let index = samples.length - 1;
    while (index > 0 && samples[index].tick > tick) index -= 1;
    const from = samples[index];
    const to = samples[index + 1];
    if (!to || tick <= from.tick) return { x: from.x, z: from.z };
    const part = Math.min(1, (tick - from.tick) / (to.tick - from.tick));
    return { x: from.x + (to.x - from.x) * part, z: from.z + (to.z - from.z) * part };
  }
}

/** Which part of the day it is, as far as light and lamps go. */
export type DayPart = "day" | "dusk" | "night";

export function dayPart(snapshot: Pick<SnapshotView, "is_night" | "is_rallying">): DayPart {
  return snapshot.is_night ? "night" : snapshot.is_rallying ? "dusk" : "day";
}
