import { Matrix4, Quaternion, Vector3 } from "three";
import type { CellView, EntityView, SnapshotView, TowerArchetype } from "../../simulationTypes";
import {
  BURNS_BELOW,
  entranceYaw,
  finishedPiece,
  gateYaw,
  healthRatio,
  type Surroundings,
} from "./buildingLook";
import type { PieceKit, PieceLayer } from "./pieceKit";
import type { Smoke } from "./smoke";
import { Track } from "./timeline";

// Everything of the settlement that moves by itself: turrets that aim and fire and what they
// shoot, the saw, the grindstone, gate leaves, flags, fires. A shot in the snapshot tells which
// tower fired and at whom; between shots a turret follows the nearest raider in its range.

type Spot = { x: number; z: number };

type Turret = {
  entity: EntityView;
  at: Spot;
  yaw: number;
  target: number | null;
  /** When it fired last, in ticks. */
  shot: number;
  /** The shot that has had its smoke. */
  smoked: number;
};

type Shot = {
  entity: EntityView;
  track: Track;
  from: Spot;
  height: number;
  ends: number | null;
  last: Vector3 | null;
};

type Gate = { at: Spot; yaw: number; open: boolean; swing: number; tint: number };

const TURN_RATE: Record<TowerArchetype, number> = { arrow: 9, cannon: 6, precision: 5, siege: 3.4 };
/** How high a shot flies, as a share of its way. */
const ARC: Record<TowerArchetype, number> = {
  arrow: 0.1,
  cannon: 0.1,
  precision: 0.035,
  siege: 0.5,
};
const SHOT_PIECE: Record<TowerArchetype, string> = {
  arrow: "shot-arrow",
  cannon: "shot-ball",
  precision: "shot-bolt",
  siege: "shot-boulder",
};
/** Ticks in which a bow is drawn or a catapult is wound down again, for the eye. */
const RELOAD = 11;
const WIND = 0.7;
/** Where a shot lands on a raider. */
const CHEST = 0.36;

const UP = new Vector3(0, 1, 0);
const SIDE = new Vector3(1, 0, 0);

function angleTo(from: number, to: number) {
  let turn = (to - from) % (2 * Math.PI);
  if (turn > Math.PI) turn -= 2 * Math.PI;
  if (turn < -Math.PI) turn += 2 * Math.PI;
  return turn;
}

export type MachineWorld = {
  position: (entity: Pick<EntityView, "x_milli" | "z_milli">) => [number, number];
  cell: (cell: CellView) => [number, number];
};

export class Machines {
  private readonly turrets = new Map<number, Turret>();
  private readonly shots = new Map<number, Shot>();
  private readonly gates = new Map<number, Gate>();
  private raiders = new Map<number, EntityView>();
  private snapshot: SnapshotView | null = null;
  private around: Surroundings | null = null;
  private crafting = new Set<number>();
  private seconds = 0;
  private readonly frameMatrix = new Matrix4();
  private readonly childMatrix = new Matrix4();
  private readonly turn = new Quaternion();
  private readonly tilt = new Quaternion();
  private readonly place = new Vector3();
  private readonly size = new Vector3(1, 1, 1);
  private readonly spot = new Vector3();

  constructor(
    private readonly kit: PieceKit,
    private readonly world: MachineWorld,
    private readonly smoke: Smoke,
    /** No smoke, no flying dust: the player wants less motion. */
    private readonly calm: () => boolean,
  ) {}

  reset() {
    this.turrets.clear();
    this.shots.clear();
    this.gates.clear();
    this.snapshot = null;
  }

  sync(snapshot: SnapshotView, around: Surroundings) {
    const live = this.snapshot !== null;
    this.snapshot = snapshot;
    this.around = around;
    this.raiders = new Map(
      snapshot.entities
        .filter((entity) => entity.kind === "raider")
        .map((entity) => [entity.id, entity]),
    );
    this.crafting = new Set(
      snapshot.entities.flatMap(({ person_state, person_target_entity }) =>
        person_state === "crafting" && person_target_entity !== null ? [person_target_entity] : [],
      ),
    );
    const seen = new Set<number>();
    for (const entity of snapshot.entities) {
      if (entity.kind === "tower" && entity.tower_level > 0) {
        seen.add(entity.id);
        const turret = this.turrets.get(entity.id);
        if (turret) turret.entity = entity;
        else {
          const [x, z] = this.world.position(entity);
          this.turrets.set(entity.id, {
            entity,
            at: { x, z },
            yaw: Math.atan2(x, z),
            target: null,
            shot: -1e6,
            smoked: -1e6,
          });
        }
      } else if (entity.kind === "gate" && !entity.under_construction) {
        seen.add(entity.id);
        const [x, z] = this.world.position(entity);
        const open = entity.gate_open ?? true;
        const swing = this.gates.get(entity.id)?.swing ?? (open ? 1 : 0);
        this.gates.set(entity.id, {
          at: { x, z },
          yaw: gateYaw(entity.cell, around),
          open,
          swing,
          tint: entity.active ? 0xffffff : 0x8f98a0,
        });
      }
    }
    for (const id of this.turrets.keys()) if (!seen.has(id)) this.turrets.delete(id);
    for (const id of this.gates.keys()) if (!seen.has(id)) this.gates.delete(id);
    this.syncShots(snapshot, live);
  }

  private syncShots(snapshot: SnapshotView, live: boolean) {
    const flying = new Set<number>();
    for (const entity of snapshot.entities) {
      if (entity.kind !== "projectile") continue;
      flying.add(entity.id);
      const [x, z] = this.world.position(entity);
      let shot = this.shots.get(entity.id);
      if (!shot) {
        const turret = this.shooter(entity, x, z);
        const from = turret?.at ?? { x, z };
        shot = {
          entity,
          track: new Track(),
          from,
          height: turret ? this.muzzleHeight(turret) : 0.9,
          ends: null,
          last: null,
        };
        if (turret && live) {
          shot.track.record(snapshot.tick - 1, from.x, from.z);
          turret.shot = snapshot.tick - 1;
          turret.target = entity.projectile_target;
        }
        this.shots.set(entity.id, shot);
      }
      shot.entity = entity;
      shot.track.record(snapshot.tick, x, z);
    }
    for (const [id, shot] of this.shots) {
      if (flying.has(id) || shot.ends !== null) continue;
      // It arrived in this tick: let it fly the last bit to where the raider is, or was.
      shot.ends = snapshot.tick;
      const target = shot.entity.projectile_target;
      const raider = target === null ? undefined : this.raiders.get(target);
      if (raider) {
        const [x, z] = this.world.position(raider);
        shot.track.record(snapshot.tick, x, z);
      }
    }
  }

  /** The tower a new shot came from: the nearest one of its kind. */
  private shooter(shot: EntityView, x: number, z: number) {
    let nearest: Turret | undefined;
    let distance = 2.6;
    for (const turret of this.turrets.values()) {
      if (turret.entity.tower_archetype !== shot.tower_archetype) continue;
      const away = Math.hypot(turret.at.x - x, turret.at.z - z);
      if (away < distance) {
        nearest = turret;
        distance = away;
      }
    }
    return nearest;
  }

  private headOf(turret: Turret) {
    return this.kit.facts(finishedPiece(turret.entity) ?? "arrow-1").head ?? [0, 1, 0];
  }

  private muzzleHeight(turret: Turret) {
    return this.headOf(turret)[1] + (turret.entity.tower_archetype === "siege" ? 0.75 : 0.22);
  }

  /** Where a crew member of a siege engine stands; they walk round with it. */
  post(tower: number, member: number, tick: number) {
    const turret = this.turrets.get(tower);
    const places = turret && this.kit.facts(finishedPiece(turret.entity) ?? "").crew;
    if (!turret || !places) return null;
    const [x, y, z] = places[member % places.length];
    const sin = Math.sin(turret.yaw);
    const cos = Math.cos(turret.yaw);
    return {
      x: turret.at.x + x * cos + z * sin,
      y,
      z: turret.at.z - x * sin + z * cos,
      yaw: turret.yaw,
      busy: tick - turret.shot < RELOAD,
    };
  }

  frame(tick: number, seconds: number, night: number, layer: PieceLayer) {
    if (!this.snapshot) return;
    this.seconds += seconds;
    for (const turret of this.turrets.values()) this.showTurret(turret, tick, seconds, layer);
    for (const [id, shot] of this.shots)
      if (!this.showShot(shot, tick, layer)) this.shots.delete(id);
    for (const gate of this.gates.values()) this.showGate(gate, seconds, layer);
    for (const entity of this.snapshot.entities) this.showWorks(entity, seconds, night, layer);
    for (const cell of this.snapshot.entrances) this.showEntrance(cell, night, layer);
  }

  // ---- turrets

  private matrix(out: Matrix4, x: number, y: number, z: number, yaw = 0, pitch = 0) {
    this.turn.setFromAxisAngle(UP, yaw);
    if (pitch !== 0) this.turn.multiply(this.tilt.setFromAxisAngle(SIDE, pitch));
    return out.compose(this.place.set(x, y, z), this.turn, this.size.setScalar(1));
  }

  /** Stamps a part in the frame of the turret, and leaves its matrix in `childMatrix`. */
  private part(
    layer: PieceLayer,
    piece: string,
    tint: number,
    x: number,
    y: number,
    z: number,
    yaw = 0,
    pitch = 0,
  ) {
    this.matrix(this.childMatrix, x, y, z, yaw, pitch).premultiply(this.frameMatrix);
    layer.stamp(piece, this.childMatrix, tint);
  }

  /** The raider a turret follows: the one it fired at while that is in reach, else the nearest. */
  private aim(turret: Turret): Spot | null {
    const reach = (turret.entity.attack_range_milli / 1000) * 1.15;
    const spot = (entity: EntityView | undefined) => {
      if (!entity) return null;
      const [x, z] = this.world.position(entity);
      const away = Math.hypot(x - turret.at.x, z - turret.at.z);
      return away <= reach ? { x, z, away } : null;
    };
    const known = turret.target === null ? null : spot(this.raiders.get(turret.target));
    if (known) return known;
    let nearest: { x: number; z: number; away: number } | null = null;
    for (const raider of this.raiders.values()) {
      const place = spot(raider);
      if (place && (!nearest || place.away < nearest.away)) nearest = place;
    }
    return nearest;
  }

  private showTurret(turret: Turret, tick: number, seconds: number, layer: PieceLayer) {
    const { entity, at } = turret;
    const archetype = entity.tower_archetype ?? "arrow";
    const manned = entity.active && entity.crew_present >= entity.crew_needed;
    const target = manned ? this.aim(turret) : null;
    // With nobody to aim at it looks outwards and turns a little to and fro.
    const wanted = target
      ? Math.atan2(target.x - at.x, target.z - at.z)
      : Math.atan2(at.x, at.z) + (manned ? Math.sin(this.seconds * 0.35 + entity.id) * 0.35 : 0);
    const step = angleTo(turret.yaw, wanted);
    const rate = TURN_RATE[archetype] * (target ? 1 : 0.15) * seconds;
    turret.yaw += Math.max(-rate, Math.min(rate, step));

    const since = tick - turret.shot;
    const fired = since >= 0 && since < 40;
    const kick = fired ? Math.exp(-since * 0.9) : 0;
    const tint = entity.active ? 0xffffff : 0x8f98a0;
    const [hx, hy, hz] = this.headOf(turret);
    const facts = this.kit.facts(`${archetype}-head`);
    const [, tilt] = facts.tilt ?? [0, 0.2, 0];
    this.matrix(this.frameMatrix, at.x + hx, hy, at.z + hz, turret.yaw);
    layer.stamp(`${archetype}-head`, this.frameMatrix, tint);
    const away = target ? Math.hypot(target.x - at.x, target.z - at.z) : 3;
    const down = target ? Math.atan2(hy + tilt - CHEST, away) : 0.06;
    switch (archetype) {
      case "arrow":
        this.part(layer, "arrow-bow", tint, 0, tilt, -kick * 0.07, 0, down * 0.8);
        break;
      case "cannon":
        this.part(
          layer,
          "cannon-barrel",
          tint,
          0,
          tilt,
          0.02 - kick * 0.16,
          0,
          down * 0.5 - 0.08 - kick * 0.12,
        );
        if (fired && since < 1 && !this.calm()) this.muzzleSmoke(turret, hy + tilt, 0.5);
        break;
      case "precision":
        this.showBallista(layer, entity, tint, tilt, since, down * 0.7, kick);
        break;
      case "siege":
        this.showCatapult(layer, tint, tilt, since, manned);
        break;
    }
  }

  /** One burst for each shot, however many frames it takes. */
  private muzzleSmoke(turret: Turret, y: number, reach: number) {
    if (turret.smoked === turret.shot) return;
    turret.smoked = turret.shot;
    const x = Math.sin(turret.yaw);
    const z = Math.cos(turret.yaw);
    for (let puff = 0; puff < 4; puff += 1) {
      this.smoke.puff(
        "muzzle",
        turret.at.x + x * reach,
        y,
        turret.at.z + z * reach,
        x * (1.4 + puff * 0.7),
        z * (1.4 + puff * 0.7),
      );
    }
  }

  private showBallista(
    layer: PieceLayer,
    entity: EntityView,
    tint: number,
    tilt: number,
    since: number,
    down: number,
    kick: number,
  ) {
    const { arm = [0.09, 0.02, 0.36], bolt = [0, 0.05, 0.1] } = this.kit.facts("precision-bow");
    const { tip = [0.38, 0, -0.1] } = this.kit.facts("precision-arm");
    // The body carries everything, so the frame moves on to it.
    this.matrix(this.childMatrix, 0, tilt, -kick * 0.09, 0, down).premultiply(this.frameMatrix);
    this.frameMatrix.copy(this.childMatrix);
    layer.stamp("precision-bow", this.frameMatrix, tint);
    const loaded = entity.ammunition > 0;
    const drawn = loaded ? Math.min(1, Math.max(0, (since - 1) / RELOAD)) : 0;
    const bend = drawn * 0.5;
    const nock = 0.24 - drawn * 0.42;
    for (const side of [1, -1]) {
      this.turn.setFromAxisAngle(UP, bend * side);
      // The left arm is the right one turned over: the bow is as high above as below.
      if (side < 0) this.turn.multiply(this.tilt.setFromAxisAngle(this.spot.set(0, 0, 1), Math.PI));
      this.childMatrix.compose(
        this.place.set(arm[0] * side, arm[1], arm[2]),
        this.turn,
        this.size.setScalar(1),
      );
      const end = this.spot.set(tip[0], tip[1], tip[2]).applyMatrix4(this.childMatrix);
      layer.stamp("precision-arm", this.childMatrix.premultiply(this.frameMatrix), tint);
      this.stretch(layer, end.x, end.y, end.z, 0, arm[1] + 0.03, nock);
    }
    if (loaded && drawn > 0.55) this.part(layer, "precision-bolt", tint, 0, bolt[1], nock + 0.33);
  }

  /** A string from one point to another, in the frame of the turret. */
  private stretch(
    layer: PieceLayer,
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
  ) {
    const along = this.spot.set(x1 - x0, y1 - y0, z1 - z0);
    const length = along.length();
    this.turn.setFromUnitVectors(FORWARD, along.divideScalar(length));
    this.childMatrix
      .compose(this.place.set(x0, y0, z0), this.turn, this.size.set(1, 1, length))
      .premultiply(this.frameMatrix);
    this.size.setScalar(1);
    layer.stamp("string", this.childMatrix);
  }

  private showCatapult(
    layer: PieceLayer,
    tint: number,
    tilt: number,
    since: number,
    manned: boolean,
  ) {
    const { tilt: at = [0, tilt, 0.05] } = this.kit.facts("siege-head");
    const { cup = [0, 0.05, -0.5] } = this.kit.facts("siege-arm");
    const rest = 0.32;
    const up = 1.62;
    // Up in a blow, a moment against the bar, then wound down again.
    const angle =
      since < 0 || since > WIND + RELOAD
        ? rest
        : since < WIND
          ? rest + (up - rest) * Math.min(1, (since / WIND) ** 1.6)
          : up + (rest - up) * Math.min(1, Math.max(0, (since - WIND - 1.5) / (RELOAD - 1.5)));
    this.part(layer, "siege-arm", tint, at[0], at[1], at[2], 0, angle);
    if (manned && (since < 0 || since > WIND + RELOAD - 1.5)) {
      const load = this.spot.set(cup[0], cup[1] + 0.07, cup[2]).applyMatrix4(this.childMatrix);
      layer.add({ piece: "shot-boulder", x: load.x, y: load.y, z: load.z, scale: 0.75 });
    }
  }

  // ---- shots

  /** Draws a shot on its arc. Returns false when it has landed. */
  private showShot(shot: Shot, tick: number, layer: PieceLayer): boolean {
    const { entity, track, from } = shot;
    if (shot.ends !== null && tick >= shot.ends) return false;
    const archetype = entity.tower_archetype ?? "arrow";
    const start = track.first.tick + (archetype === "siege" ? WIND : 0);
    if (tick < start) return true;
    const at = track.at(tick);
    const target =
      entity.projectile_target === null ? undefined : this.raiders.get(entity.projectile_target);
    const goal = target ? this.world.position(target) : [track.last.x, track.last.z];
    const gone = Math.hypot(at.x - from.x, at.z - from.z);
    const left = Math.hypot(goal[0] - at.x, goal[1] - at.z);
    const way = Math.max(0.2, gone + left);
    const part = Math.min(1, gone / way);
    const y =
      shot.height + (CHEST - shot.height) * part + 4 * ARC[archetype] * way * part * (1 - part);
    const now = new Vector3(at.x, y, at.z);
    const along = shot.last
      ? now.clone().sub(shot.last)
      : this.spot.set(goal[0] - at.x, 0.2, goal[1] - at.z).clone();
    if (along.lengthSq() > 1e-8) {
      if (archetype === "arrow" || archetype === "precision")
        this.turn.setFromUnitVectors(FORWARD, along.normalize());
      else this.turn.setFromAxisAngle(SIDE, tick * 0.9);
      this.childMatrix.compose(now, this.turn, this.size.setScalar(1));
      if (gone > 0.12) layer.stamp(SHOT_PIECE[archetype], this.childMatrix);
    }
    if (!shot.last || now.distanceToSquared(shot.last) > 1e-5) shot.last = now;
    return true;
  }

  // ---- gates and works

  private showGate(gate: Gate, seconds: number, layer: PieceLayer) {
    const goal = gate.open ? 1 : 0;
    gate.swing += Math.max(-seconds * 2.2, Math.min(seconds * 2.2, goal - gate.swing));
    const swing = gate.swing * gate.swing * (3 - 2 * gate.swing) * 1.5;
    this.matrix(this.frameMatrix, gate.at.x, 0, gate.at.z, gate.yaw);
    const [left, right] = this.kit.facts("gate").hinges ?? [
      [-0.3, 0, 0],
      [0.3, 0, 0],
    ];
    this.part(layer, "gate-leaf", gate.tint, left[0], left[1], left[2], -swing);
    this.part(layer, "gate-leaf", gate.tint, right[0], right[1], right[2], Math.PI + swing);
  }

  /** What turns, burns or smokes on a building. */
  private showWorks(entity: EntityView, seconds: number, night: number, layer: PieceLayer) {
    const { kind } = entity;
    if (
      kind === "person" ||
      kind === "raider" ||
      kind === "projectile" ||
      kind === "forest" ||
      kind === "rock" ||
      kind === "road" ||
      kind === "loot"
    )
      return;
    const piece = finishedPiece(entity);
    if (
      piece === null ||
      entity.under_construction ||
      (kind === "tower" && entity.tower_level === 0)
    )
      return;
    const [x, z] = this.world.position(entity);
    const facts = this.kit.facts(piece);
    const tint = entity.active ? 0xffffff : 0x8f98a0;
    const health = healthRatio(entity);
    if (kind === "sawmill" && facts.blade && facts.bed) {
      const saws = entity.active && entity.stored_wood > 0 && night < 0.5;
      const [bx, by, bz] = facts.blade;
      const spin = saws ? this.seconds * 17 + entity.id : entity.id;
      layer.add({ piece: "saw-blade", x: x + bx, y: by, z: z + bz, pitch: spin, tint });
      if (entity.stored_wood > 0) {
        // The log goes through the blade and comes back.
        const slide = saws ? Math.sin(this.seconds * 1.7 + entity.id) : 0.8;
        const [lx, ly, lz] = facts.bed;
        layer.add({
          piece: "saw-log",
          x: x + lx - 0.1,
          y: ly,
          z: z + lz + slide * (facts.travel ?? 0.15),
          tint,
        });
      }
    }
    if (kind === "workshop" && facts.wheel) {
      const works = this.crafting.has(entity.id);
      const [wx, wy, wz] = facts.wheel;
      layer.add({
        piece: "grindstone",
        x: x + wx,
        y: wy,
        z: z + wz,
        pitch: works ? this.seconds * 9 : 0.4,
        tint,
      });
      if (works && facts.smoke) this.chimney("chimney", x, z, facts.smoke, seconds * 2.6);
    }
    if (facts.flag && entity.active && entity.health > 0) {
      const [fx, fy, fz] = facts.flag;
      const wind =
        0.5 + Math.sin(this.seconds * 1.3 + entity.id) * 0.16 + Math.sin(this.seconds * 3.1) * 0.05;
      const height = kind === "outpost" ? fy + 0.36 : fy;
      layer.add({
        piece: "flag",
        x: x + fx,
        y: height,
        z: z + fz,
        yaw: wind,
        scale: kind === "town_hall" ? 1.25 : 1.1,
      });
    }
    if ((kind === "house" || kind === "town_hall") && facts.smoke && health > BURNS_BELOW) {
      this.chimney("chimney", x, z, facts.smoke, seconds * (kind === "town_hall" ? 1.6 : 0.9));
    }
    if (health < BURNS_BELOW && entity.health > 0) {
      const top = facts.bars ?? 1.2;
      const wide = kind === "town_hall" ? 0.62 : 0.24;
      for (const [index, [fx, fz]] of [
        [0.9, 0.6],
        [-0.7, 0.9],
      ].entries()) {
        const flicker = 1.15 + Math.sin(this.seconds * 13 + index * 2 + entity.id) * 0.2;
        layer.add({
          piece: "flame",
          x: x + fx * wide,
          y: top * (0.34 + 0.2 * index),
          z: z + fz * wide,
          yaw: this.seconds * 3,
          scale: flicker,
          lamp: 2,
        });
      }
      this.chimney("burning", x, z, [0, top * 0.6, 0], seconds * 3.5);
    }
    if (kind === "town_hall" && facts.fire && entity.health > 0 && night > 0.05)
      this.flame(layer, x + facts.fire[0], facts.fire[1], z + facts.fire[2], night * 1.1);
  }

  private chimney(
    kind: "chimney" | "burning",
    x: number,
    z: number,
    at: readonly [number, number, number],
    expected: number,
  ) {
    if (this.calm()) return;
    // So many a second on average, at uneven moments.
    const wave = Math.sin(this.seconds * 91.7 + x * 7.3 + z * 3.1) * 43758.5453;
    if (wave - Math.floor(wave) < expected) this.smoke.puff(kind, x + at[0], at[1], z + at[2]);
  }

  private flame(layer: PieceLayer, x: number, y: number, z: number, scale: number) {
    const flicker =
      1 + Math.sin(this.seconds * 12 + x * 5) * 0.14 + Math.sin(this.seconds * 19 + z * 3) * 0.08;
    layer.add({
      piece: "flame",
      x,
      y,
      z,
      yaw: this.seconds * 2.2 + x,
      scale: scale * flicker,
      lamp: 2,
    });
  }

  /** The raiders' gates light their fires at dusk, before anybody comes. */
  private showEntrance(cell: CellView, night: number, layer: PieceLayer) {
    if (night < 0.05) return;
    const [x, z] = this.world.cell(cell);
    const yaw = entranceYaw(cell, this.around?.town);
    for (const [fx, fy, fz] of this.kit.facts("raid-gate").fires ?? []) {
      this.flame(
        layer,
        x + fx * Math.cos(yaw) + fz * Math.sin(yaw),
        fy,
        z - fx * Math.sin(yaw) + fz * Math.cos(yaw),
        night * 1.25,
      );
    }
  }
}

const FORWARD = new Vector3(0, 0, 1);
