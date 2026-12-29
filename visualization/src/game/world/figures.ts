import type { EntityView, SnapshotView } from "../../simulationTypes";
import { type Look, advanceGait, chance, gait, lookOf } from "./cast";
import type { Crowd, Held, Moment } from "./crowd";
import { type ClipName, FIGURES, type GestureName, type Level, type PeopleKit } from "./peopleKit";
import { Track } from "./timeline";

// Shows people and raiders. Where they are and what they are at comes from the snapshots; this
// file decides how that looks: how they turn, which clip they play, where beside a tree they
// stand. A figure may stand a little off its true place, never more than about half a cell, so
// that it is beside the wall and not in it, and so that two on the same way do not overlap.

type Spot = { x: number; z: number };
type Point = { x: number; y: number; z: number; yaw: number };

export type FigureWorld = {
  /** World position of a point in thousandths of a cell. */
  position: (entity: Pick<EntityView, "x_milli" | "z_milli">) => [number, number];
  /** Where a crew member stands on a tower; null while the view cannot say. */
  post: (tower: number, member: number) => (Point & { busy: boolean }) | null;
};

/** How somebody goes who is no longer in the snapshot. */
/** Sheltered people are indoors, and so are those whose shelter is the Town Hall itself. */
function isIndoors(entity: EntityView, snapshot: SnapshotView | null) {
  if (entity.person_state === "sheltered") return true;
  return (
    entity.person_state === "idle_at_town_hall" &&
    (snapshot?.is_night || snapshot?.is_rallying) === true
  );
}

type Exit = "dead" | "away" | "assault";

type Mover = {
  entity: EntityView;
  look: Look;
  outfit: number;
  track: Track;
  /** -1 to 1: which side of the way they keep to. */
  lane: number;
  offset: Spot;
  shown: Spot | null;
  yaw: number;
  speed: number;
  clip: ClipName;
  phase: number;
  before: { clip: ClipName; phase: number } | null;
  fade: number;
  gesture: GestureName | null;
  gesturePhase: number;
  flash: number;
  /** 0 to 1: how much of them is out of doors. */
  present: number;
  idleSince: number | null;
  exit: { kind: Exit; seconds: number; tick: number } | null;
};

const FADE_SECONDS = 0.16;
const TURN_RATE = 11;
/** Slower than this, in cells a second, somebody stands. */
const STANDS_BELOW = 0.22;
const DEAD_SECONDS = 3.4;
const SINK_SECONDS = 0.8;
const MOST_BODIES = 48;

export type FigureMark = {
  x: number;
  y: number;
  z: number;
  size: number;
  raider: boolean;
  boss: boolean;
  health: number;
};

function angleTo(from: number, to: number) {
  let turn = (to - from) % (2 * Math.PI);
  if (turn > Math.PI) turn -= 2 * Math.PI;
  if (turn < -Math.PI) turn += 2 * Math.PI;
  return turn;
}

function towards(from: Spot, to: Spot, step: number) {
  const x = to.x - from.x;
  const z = to.z - from.z;
  const distance = Math.hypot(x, z);
  if (distance <= step) {
    from.x = to.x;
    from.z = to.z;
  } else {
    from.x += (x / distance) * step;
    from.z += (z / distance) * step;
  }
}

export class Figures {
  private readonly movers = new Map<number, Mover>();
  private leaving: Mover[] = [];
  private entities = new Map<number, EntityView>();
  private snapshot: SnapshotView | null = null;
  /** People and raiders out of doors in the last frame, for shadows and bars. */
  readonly marks: FigureMark[] = [];

  constructor(
    private readonly kit: PeopleKit,
    private readonly crowd: Crowd,
    private readonly world: FigureWorld,
  ) {}

  /** Forgets everybody, when another game or another moment is shown. */
  reset() {
    for (const mover of [...this.movers.values(), ...this.leaving])
      this.crowd.outfits.give(mover.outfit);
    this.movers.clear();
    this.leaving = [];
    this.snapshot = null;
  }

  sync(snapshot: SnapshotView) {
    const before = this.snapshot;
    this.snapshot = snapshot;
    this.entities = new Map(snapshot.entities.map((entity) => [entity.id, entity]));
    const seen = new Set<number>();
    for (const entity of snapshot.entities) {
      if (entity.kind !== "person" && entity.kind !== "raider") continue;
      seen.add(entity.id);
      const [x, z] = this.world.position(entity);
      const mover = this.movers.get(entity.id) ?? this.enter(entity, x, z, before !== null);
      const last = mover.entity;
      if (entity.health < last.health) this.struck(mover);
      if (entity.kind === "raider" && entity.cargo_wood > last.cargo_wood)
        this.gesture(mover, "Attack");
      if (entity.person_state !== last.person_state) mover.idleSince = null;
      if (entity.person_state === "idle_at_town_hall") mover.idleSince ??= snapshot.tick;
      mover.entity = entity;
      mover.track.record(snapshot.tick, x, z);
    }
    for (const [id, mover] of this.movers) {
      if (seen.has(id)) continue;
      this.movers.delete(id);
      this.leave(mover, snapshot, before);
    }
  }

  private enter(entity: EntityView, x: number, z: number, live: boolean): Mover {
    const look = lookOf(entity);
    const mover: Mover = {
      entity,
      look,
      outfit: this.crowd.outfits.take(look.outfit),
      track: new Track(),
      lane: chance(entity.id, 7) * 2 - 1,
      offset: { x: 0, z: 0 },
      shown: null,
      yaw: Math.atan2(-x, -z),
      speed: 0,
      clip: "Idle",
      phase: chance(entity.id, 8),
      before: null,
      fade: 0,
      gesture: null,
      gesturePhase: 0,
      flash: 0,
      present: isIndoors(entity, this.snapshot) ? 0 : 1,
      idleSince: null,
      exit: null,
    };
    if (entity.kind === "raider" && live) {
      // They come out of the wood behind their gate.
      const far = Math.max(Math.abs(x), Math.abs(z), 1);
      mover.offset = { x: (x / far) * 1.3, z: (z / far) * 1.3 };
    }
    this.movers.set(entity.id, mover);
    return mover;
  }

  /** Raiders vanish from the simulation when they are killed, get away or have hit the Town Hall. */
  private leave(mover: Mover, snapshot: SnapshotView, before: SnapshotView | null) {
    const { entity } = mover;
    let kind: Exit = "away";
    if (entity.kind === "raider") {
      const atGate = (before ?? snapshot).entrances.some(
        (cell) => Math.abs(cell.x - entity.cell.x) + Math.abs(cell.z - entity.cell.z) <= 1,
      );
      const hitHall = before !== null && snapshot.town_health < before.town_health;
      const nearHall = Math.hypot(mover.track.last.x, mover.track.last.z) < 2.6;
      if (hitHall && nearHall && entity.cargo_wood === 0) kind = "assault";
      else if (!(atGate && entity.raider_escaping)) kind = "dead";
    }
    mover.exit = { kind, seconds: 0, tick: snapshot.tick };
    this.leaving.push(mover);
    if (this.leaving.length > MOST_BODIES) {
      const gone = this.leaving.shift();
      if (gone) this.crowd.outfits.give(gone.outfit);
    }
  }

  private struck(mover: Mover) {
    mover.flash = 1;
    if (mover.gesture !== "Hit" || mover.gesturePhase > 0.5) this.gesture(mover, "Hit");
  }

  private gesture(mover: Mover, name: GestureName) {
    mover.gesture = name;
    mover.gesturePhase = 0;
  }

  /** Poses everybody for the moment `tick`, `seconds` of game time after the last frame. */
  frame(tick: number, seconds: number, level: (x: number, z: number, size: number) => Level) {
    this.marks.length = 0;
    this.crowd.clear();
    const gathered = new Map<string, number>();
    const crews = new Map<number, number>();
    for (const mover of this.movers.values()) {
      const { entity } = mover;
      let member = 0;
      if (entity.person_state === "at_post" && entity.person_target_entity !== null) {
        member = crews.get(entity.person_target_entity) ?? 0;
        crews.set(entity.person_target_entity, member + 1);
      }
      this.show(mover, tick, seconds, level, { gathered, member });
    }
    this.leaving = this.leaving.filter((mover) => {
      if (tick >= (mover.exit?.tick ?? 0) && !this.showLeaving(mover, seconds, level)) {
        this.crowd.outfits.give(mover.outfit);
        return false;
      }
      if (tick < (mover.exit?.tick ?? 0)) {
        this.show(mover, tick, seconds, level, { gathered, member: 0 });
      }
      return true;
    });
    this.crowd.commit();
  }

  private show(
    mover: Mover,
    tick: number,
    seconds: number,
    level: (x: number, z: number, size: number) => Level,
    { gathered, member }: { gathered: Map<string, number>; member: number },
  ) {
    const { entity, track, look } = mover;
    if (track.first.tick > tick + 1) return;
    if (entity.person_state === "at_post") {
      this.showAtPost(mover, member, seconds, level);
      return;
    }
    const at = track.at(tick);
    const soon = track.at(tick + 0.5);
    const walks = Math.hypot(soon.x - at.x, soon.z - at.z) > 0.02;
    const act = walks ? this.onTheWay(mover, at, soon) : this.standing(mover, at, tick, gathered);

    // People who are indoors walk into the wall and are gone.
    const outside = isIndoors(entity, this.snapshot) ? 0 : 1;
    mover.present += Math.max(-seconds * 4, Math.min(seconds * 4, outside - mover.present));
    if (mover.present <= 0.01) {
      mover.shown = null;
      return;
    }

    if (mover.shown === null)
      mover.offset = entity.kind === "raider" ? mover.offset : { ...act.offset };
    else towards(mover.offset, act.offset, seconds * (walks ? 2.6 : 1.5));
    const x = at.x + mover.offset.x;
    const z = at.z + mover.offset.z;
    if (mover.shown && seconds > 0) {
      const vx = (x - mover.shown.x) / seconds;
      const vz = (z - mover.shown.z) / seconds;
      const speed = Math.hypot(vx, vz);
      mover.speed += (speed - mover.speed) * Math.min(1, seconds * 14);
      const wanted = speed > STANDS_BELOW * 1.5 ? Math.atan2(vx, vz) : act.facing;
      if (wanted !== null)
        mover.yaw += angleTo(mover.yaw, wanted) * Math.min(1, seconds * TURN_RATE);
    }
    mover.shown = { x, z };

    const size = look.scale * FIGURES[look.figure].size;
    const carrying = entity.cargo_wood > 0 || entity.cargo_ammunition > 0;
    const armed = look.weapons.some((weapon) => weapon.item === "shield");
    const moves = mover.speed > STANDS_BELOW;
    const clip = moves
      ? gait(mover.speed / size, {
          carrying,
          shield: armed,
          fleeing: entity.person_state === "to_shelter",
        })
      : (act.clip ?? (carrying ? "Carry" : "Idle"));
    const air = this.play(mover, clip, seconds, moves ? mover.speed / size : null);
    const held = this.held(mover, clip, carrying);
    this.draw(
      mover,
      { x, y: air * 0.1 * look.scale, z, yaw: mover.yaw },
      look.scale * ease(mover.present),
      held,
      level,
    );
  }

  /** Walking: they keep to their side of the way. */
  private onTheWay(mover: Mover, at: Spot, soon: Spot) {
    const x = soon.x - at.x;
    const z = soon.z - at.z;
    const length = Math.hypot(x, z) || 1;
    const wide = mover.entity.kind === "raider" ? 0.24 : 0.16;
    return {
      offset: { x: (-z / length) * mover.lane * wide, z: (x / length) * mover.lane * wide },
      facing: null as number | null,
      clip: null as ClipName | null,
    };
  }

  /** Standing: beside what they work on, facing it, or resting before the Town Hall. */
  private standing(mover: Mover, at: Spot, tick: number, gathered: Map<string, number>) {
    const { entity } = mover;
    const still = {
      offset: { ...mover.offset },
      facing: null as number | null,
      clip: null as ClipName | null,
    };
    if (entity.kind === "raider") {
      // Over the ruins they cheer; anything else that stops them they hack at.
      if (this.snapshot?.town_health === 0) return { ...still, clip: "Cheer" as ClipName };
      return { ...still, facing: Math.atan2(-at.x, -at.z), clip: "Hack" as ClipName };
    }
    const target =
      entity.person_target_entity === null
        ? undefined
        : this.entities.get(entity.person_target_entity);
    const beside = (reach: number, clip: ClipName) => {
      if (!target) return still;
      const [tx, tz] = this.world.position(target);
      const x = tx - at.x;
      const z = tz - at.z;
      const length = Math.hypot(x, z) || 1;
      const side = mover.lane * 0.2;
      const offset = {
        x: (x / length) * reach - (z / length) * side,
        z: (z / length) * reach + (x / length) * side,
      };
      return { offset, facing: Math.atan2(tx - at.x - offset.x, tz - at.z - offset.z), clip };
    };
    switch (entity.person_state) {
      case "harvesting_forest":
        return beside(0.16, "Chop");
      case "repairing":
        return beside(target?.kind === "town_hall" ? -0.05 : 0.22, "Hammer");
      case "crafting":
        return beside(0.24, "Hammer_Bench");
      case "sheltered":
        return beside(0.6, "Idle");
      case "idle_at_town_hall": {
        if (isIndoors(entity, this.snapshot)) {
          return {
            ...still,
            offset: { x: -at.x * 0.6, z: -at.z * 0.6 },
            facing: Math.atan2(-at.x, -at.z),
          };
        }
        if (mover.idleSince === null || tick - mover.idleSince < 6) return still;
        return this.resting(mover, at, gathered);
      }
      default: {
        const surveying = this.snapshot?.regions.some((region) => region.explorer === entity.id);
        return surveying ? { ...still, clip: "Read_Map" as ClipName } : still;
      }
    }
  }

  /** Free people wait on the square around the Town Hall, in pairs that face each other. */
  private resting(mover: Mover, at: Spot, gathered: Map<string, number>) {
    // In the middle of the hall there is no side to go to: they wait before the door.
    const inside = Math.hypot(at.x, at.z) < 0.5;
    const cell = inside ? "door" : `${Math.round(at.x)}:${Math.round(at.z)}`;
    const place = gathered.get(cell) ?? 0;
    gathered.set(cell, place + 1);
    const out = inside ? { x: 0, z: 1 } : { x: at.x, z: at.z };
    const length = Math.hypot(out.x, out.z);
    const [ox, oz] = [out.x / length, out.z / length];
    const reach = inside ? 1.38 : length > 1.2 ? 0.2 : 0.36;
    const side = place % 2 === 0 ? -1 : 1;
    // Further pairs stand to the left and right of the first.
    const pair = Math.floor(place / 2) % 3;
    const along = side * 0.17 + (pair === 1 ? 0.62 : pair === 2 ? -0.62 : 0);
    const clips: ClipName[] = ["Idle_Shift", "Idle_Look", "Idle_Hips", "Talk", "Idle"];
    return {
      offset: { x: ox * reach - oz * along, z: oz * reach + ox * along },
      facing: Math.atan2(ox * 0.6 + oz * side, oz * 0.6 - ox * side),
      clip: clips[Math.floor(chance(mover.entity.id, 9) * clips.length)],
    };
  }

  private showAtPost(
    mover: Mover,
    member: number,
    seconds: number,
    level: (x: number, z: number, size: number) => Level,
  ) {
    const tower = mover.entity.person_target_entity;
    const place = tower === null ? null : this.world.post(tower, member);
    if (!place) return;
    mover.shown = null;
    mover.present = 1;
    mover.speed = 0;
    mover.offset = { x: 0, z: 0 };
    mover.yaw +=
      angleTo(mover.yaw, place.yaw + (member % 2 === 0 ? 0.9 : -0.9)) * Math.min(1, seconds * 6);
    this.play(
      mover,
      place.busy
        ? member % 2 === 0
          ? "Pick_Low"
          : "Hammer_Bench"
        : member % 2 === 0
          ? "Idle_Look"
          : "Idle_Hips",
      seconds,
      null,
    );
    this.draw(mover, { ...place, yaw: mover.yaw }, mover.look.scale * 0.9, [], level);
  }

  /** The last seconds of somebody who is gone. Returns false when it is over. */
  private showLeaving(
    mover: Mover,
    seconds: number,
    level: (x: number, z: number, size: number) => Level,
  ): boolean {
    const exit = mover.exit;
    if (!exit || mover.entity.kind === "person") return false;
    exit.seconds += seconds;
    const at = mover.shown ?? { x: mover.track.last.x, z: mover.track.last.z };
    const { look } = mover;
    const point = { x: at.x, y: 0, z: at.z, yaw: mover.yaw };
    switch (exit.kind) {
      case "dead": {
        this.play(mover, mover.entity.id % 2 === 0 ? "Death" : "Death_Forward", seconds, null);
        const sinking = Math.max(0, exit.seconds - (DEAD_SECONDS - SINK_SECONDS)) / SINK_SECONDS;
        if (sinking >= 1) return false;
        mover.gesture = null;
        this.draw(
          mover,
          { ...point, y: -sinking * 0.3 * look.scale },
          look.scale,
          [],
          level,
          false,
        );
        return true;
      }
      case "assault": {
        // A blow against the hall, then they are lost in the crush at its door.
        mover.yaw +=
          angleTo(mover.yaw, Math.atan2(-at.x, -at.z)) * Math.min(1, seconds * TURN_RATE);
        this.play(mover, "Attack_Heavy", seconds, null);
        const rest = 1 - Math.max(0, exit.seconds - 1.05) / 0.3;
        if (rest <= 0) return false;
        this.draw(
          mover,
          { ...point, yaw: mover.yaw },
          look.scale * ease(rest),
          look.weapons,
          level,
        );
        return true;
      }
      case "away": {
        // On through the gate and into the wood.
        const rest = 1 - exit.seconds / 0.6;
        if (rest <= 0) return false;
        at.x += Math.sin(mover.yaw) * mover.speed * seconds;
        at.z += Math.cos(mover.yaw) * mover.speed * seconds;
        mover.shown = at;
        const size = look.scale * FIGURES[look.figure].size;
        const carrying = mover.entity.cargo_wood > 0;
        this.play(
          mover,
          gait(mover.speed / size, { carrying, shield: false, fleeing: true }),
          seconds,
          mover.speed / size,
        );
        this.draw(
          mover,
          { ...point, x: at.x, z: at.z },
          look.scale * ease(rest),
          this.held(mover, "Run", carrying),
          level,
        );
        return true;
      }
    }
  }

  private held(mover: Mover, clip: ClipName, carrying: boolean): readonly Held[] {
    // Whoever repairs still has the wood they brought; their hands hold the hammer.
    if (clip === "Chop") return CHOPPING;
    if (clip === "Hammer" || clip === "Hammer_Bench") return HAMMERING;
    if (clip === "Read_Map") return READING;
    if (carrying) return mover.entity.cargo_ammunition > 0 ? AMMUNITION : LOGS;
    return mover.look.weapons;
  }

  /** Moves the clip on, fading from the one before. Returns how high a leap is, 0 to 1. */
  private play(mover: Mover, clip: ClipName, seconds: number, speed: number | null): number {
    if (clip !== mover.clip) {
      const walks = (name: ClipName) => this.facts(mover, name).speed > 0;
      mover.before = { clip: mover.clip, phase: mover.phase };
      mover.fade = 1;
      // Two gaits go on with the same step; anything else starts anew, not all at once.
      if (!(walks(clip) && walks(mover.clip))) {
        mover.phase = this.facts(mover, clip).loop ? chance(mover.entity.id, 11) : 0;
      }
      mover.clip = clip;
    }
    mover.fade = Math.max(0, mover.fade - seconds / FADE_SECONDS);
    if (mover.fade === 0) mover.before = null;
    mover.flash = Math.max(0, mover.flash - seconds * 5);
    if (mover.gesture) {
      mover.gesturePhase += seconds / this.facts(mover, mover.gesture).seconds;
      if (mover.gesturePhase >= 1) mover.gesture = null;
    }
    const facts = this.facts(mover, clip);
    if (speed !== null && facts.speed > 0) {
      const step = advanceGait(mover.phase, seconds, speed, facts);
      mover.phase = step.phase;
      return step.air;
    }
    // Nobody works in step with the others.
    const pace = 0.94 + chance(mover.entity.id, 10) * 0.12;
    mover.phase += (seconds * pace) / facts.seconds;
    mover.phase = facts.loop ? mover.phase % 1 : Math.min(1, mover.phase);
    return 0;
  }

  private skeleton(mover: Mover) {
    return this.kit.skeletons[FIGURES[mover.look.figure].skeleton];
  }

  private facts(mover: Mover, clip: string) {
    const facts = this.skeleton(mover).facts.get(clip);
    if (!facts) throw new Error(`toy-people has no facts of ${clip}`);
    return facts;
  }

  private draw(
    mover: Mover,
    at: Point,
    scale: number,
    held: readonly Held[],
    level: (x: number, z: number, size: number) => Level,
    marked = true,
  ) {
    const { poses } = this.skeleton(mover);
    const moment = (clip: string, phase: number): Moment => ({
      clip: poses.clips.get(clip)!,
      phase,
    });
    const gesture = mover.gesture ? poses.gestures.get(mover.gesture) : undefined;
    const size = scale * FIGURES[mover.look.figure].size;
    this.crowd.add(
      {
        figure: mover.look.figure,
        level: level(at.x, at.z, size),
        ...at,
        scale,
        now: moment(mover.clip, mover.phase),
        before: mover.before ? moment(mover.before.clip, mover.before.phase) : null,
        fade: ease(mover.fade),
        gesture: gesture ? { clip: gesture, phase: mover.gesturePhase } : null,
        // In quickly, out gently.
        gestureShare: gesture
          ? Math.min(1, mover.gesturePhase * 8, (1 - mover.gesturePhase) * 4)
          : 0,
        outfit: mover.outfit,
        flash: mover.flash * mover.flash * 0.7,
      },
      held,
    );
    if (!marked) return;
    const { entity } = mover;
    const raider = entity.kind === "raider";
    this.marks.push({
      x: at.x,
      y: at.y > 0.15 ? at.y : 0,
      z: at.z,
      size,
      raider,
      boss: entity.raider_archetype === "boss",
      health: entity.max_health > 0 ? entity.health / entity.max_health : 1,
    });
  }
}

const LOGS: readonly Held[] = [{ item: "load", socket: "chest.load", scale: 0.82 }];
const AMMUNITION: readonly Held[] = [
  { item: "ammunition-load", socket: "chest.load", scale: 0.85 },
];
const CHOPPING: readonly Held[] = [{ item: "axe", socket: "hand_r.weapon" }];
const HAMMERING: readonly Held[] = [{ item: "hammer", socket: "hand_r.weapon" }];
const READING: readonly Held[] = [{ item: "map", socket: "hand_l.map" }];

const ease = (part: number) => {
  const t = Math.min(1, Math.max(0, part));
  return t * t * (3 - 2 * t);
};
