import { Group, type PerspectiveCamera } from "three";
import type { CellView, EntityView, SnapshotView } from "../../simulationTypes";
import { regionAt } from "../viewModel";
import {
  buildingParts,
  cellKey,
  entranceYaw,
  finishedPiece,
  healthRatio,
  HURT_BELOW,
  IDLE_TINT,
  ruinPiece,
  type Surroundings,
  surroundings,
} from "./buildingLook";
import { Crowd } from "./crowd";
import { Figures } from "./figures";
import { Machines } from "./machines";
import { Discs, Signs } from "./marks";
import type { PeopleKit } from "./peopleKit";
import { type PieceKit, PieceLayer, type Placed } from "./pieceKit";
import { Smoke } from "./smoke";
import { ViewClock } from "./timeline";
import { wildTrees } from "./wilderness";

// The living battlefield: everything that stands, moves, flies and burns, drawn from snapshots.
// Snapshots come ten times a second through `show`; `frame` draws the moments between them.
// It owns no game state: whatever it shows it can show again from the next snapshot alone.

export type BattleWorld = {
  position: (point: { x: number; z: number }, snapshot: SnapshotView) => [number, number];
};

/** Ticks for which the ruins of a building stay visible. The cell is free at once. */
const RUIN_TICKS = 260;

type Ruin = { piece: string; x: number; z: number; key: string; until: number; yaw: number };

export class BattleView {
  readonly root = new Group();
  private readonly clock: ViewClock;
  private readonly still: PieceLayer;
  private readonly moving: PieceLayer;
  private readonly smoke = new Smoke();
  private readonly machines: Machines;
  private readonly shadows: Discs;
  private readonly lights: Discs;
  private readonly signs: Signs;
  private crowd: Crowd | null = null;
  private figures: Figures | null = null;
  private snapshot: SnapshotView | null = null;
  private signature = "";
  private ruins: Ruin[] = [];
  /** No smoke or dust, for players who want less motion. */
  calm = false;
  /** Set when something that casts a shadow has changed. */
  shadowsChanged = true;

  constructor(
    private readonly kit: PieceKit,
    private readonly world: BattleWorld,
    tickMilliseconds: number,
  ) {
    this.clock = new ViewClock(tickMilliseconds);
    this.still = new PieceLayer(kit, this.root, true);
    this.moving = new PieceLayer(kit, this.root, false);
    this.shadows = new Discs(this.root, "shadow");
    this.lights = new Discs(this.root, "light");
    this.signs = new Signs(this.root);
    this.machines = new Machines(
      kit,
      { position: (entity) => this.place(entity), cell: (cell) => this.center(cell) },
      this.smoke,
      () => this.calm,
    );
  }

  /** The people come later than the buildings: their files are larger. */
  populate(people: PeopleKit) {
    this.crowd = new Crowd(people, this.root, (item) =>
      this.kit.has(item) ? this.kit.shape(item) : null,
    );
    this.figures = new Figures(people, this.crowd, {
      position: (entity) => this.place(entity),
      post: (tower, member) => this.machines.post(tower, member, this.clock.tick),
    });
    if (this.snapshot) this.figures.sync(this.snapshot);
  }

  private place(entity: Pick<EntityView, "x_milli" | "z_milli">): [number, number] {
    return this.world.position(
      { x: entity.x_milli / 1000, z: entity.z_milli / 1000 },
      this.snapshot!,
    );
  }

  private center(cell: CellView): [number, number] {
    return this.world.position({ x: cell.x + 0.5, z: cell.z + 0.5 }, this.snapshot!);
  }

  show(snapshot: SnapshotView) {
    const before = this.snapshot;
    this.snapshot = snapshot;
    if (this.clock.hear(snapshot.tick)) {
      this.machines.reset();
      this.figures?.reset();
      this.smoke.clear();
      this.ruins = [];
    } else if (before && before !== snapshot) {
      this.fall(before, snapshot);
    }
    const around = surroundings(snapshot);
    this.machines.sync(snapshot, around);
    this.figures?.sync(snapshot);
    this.build(snapshot, around);
  }

  /** Buildings that were there a moment ago and are not any more leave their ruins. */
  private fall(before: SnapshotView, now: SnapshotView) {
    const standing = new Set(now.entities.map((entity) => entity.id));
    const taken = new Set(
      now.entities
        .filter((entity) => finishedPiece(entity) !== null)
        .map((entity) => cellKey(entity.cell)),
    );
    this.ruins = this.ruins.filter((ruin) => now.tick < ruin.until && !taken.has(ruin.key));
    for (const entity of before.entities) {
      if (
        standing.has(entity.id) ||
        finishedPiece(entity) === null ||
        taken.has(cellKey(entity.cell))
      )
        continue;
      const piece = ruinPiece(entity);
      if (!piece) continue;
      const [x, z] = this.place(entity);
      this.ruins.push({
        piece,
        x,
        z,
        key: cellKey(entity.cell),
        until: now.tick + RUIN_TICKS,
        yaw: (entity.id % 4) * 1.57,
      });
      if (!this.calm)
        for (let puff = 0; puff < 9; puff += 1)
          this.smoke.puff(
            "dust",
            x,
            0.25,
            z,
            Math.sin(puff * 0.7) * 1.3,
            Math.cos(puff * 0.7) * 1.3,
          );
    }
  }

  /** Rebuilds what stands still, but only when it has changed. */
  private build(snapshot: SnapshotView, around: Surroundings) {
    const placed: Placed[] = [];
    const housed = new Set(
      snapshot.entities.flatMap(({ person_state, person_target_entity }) =>
        person_state === "sheltered" && person_target_entity !== null ? [person_target_entity] : [],
      ),
    );
    for (const entity of snapshot.entities) {
      if (regionAt(snapshot, entity.cell)?.status === "unknown") continue;
      const parts = buildingParts(entity, around, (piece) => this.kit.facts(piece));
      if (parts.length === 0) continue;
      const [x, z] = this.place(entity);
      const tint = entity.active ? 0xffffff : IDLE_TINT;
      // A house with nobody in it stays nearly dark.
      const lamp = !entity.active
        ? 0
        : entity.kind === "house" && !housed.has(entity.id)
          ? 0.25
          : 1;
      for (const { piece, at, yaw } of parts) {
        placed.push({ piece, x: x + at[0], y: at[1], z: z + at[2], yaw, tint, lamp });
      }
    }
    for (const cell of snapshot.entrances) {
      const [x, z] = this.center(cell);
      placed.push({ piece: "raid-gate", x, z, yaw: entranceYaw(cell, around.town) });
    }
    for (const { piece, x, z, yaw } of this.ruins) placed.push({ piece, x, z, yaw });
    placed.push(...wildTrees(snapshot, (cell) => this.center(cell)));

    const signature = placed
      .map(({ piece, x, z, yaw, tint, lamp }) => `${piece},${x},${z},${yaw},${tint},${lamp}`)
      .join("|");
    if (signature === this.signature) return;
    this.signature = signature;
    this.still.clear();
    for (const piece of placed) this.still.add(piece);
    this.still.commit();
    this.shadowsChanged = true;
  }

  /** Draws the moment `seconds` after the last one. `night` runs from 0 by day to 1. */
  frame(seconds: number, night: number, camera: PerspectiveCamera, detail: number) {
    const { snapshot } = this;
    if (!snapshot) return;
    const ticks = this.clock.advance(Math.min(0.25, seconds));
    // After the fall of the Town Hall the simulation stands still, but the raiders do not.
    const passed = snapshot.town_health > 0 ? ticks / 10 : Math.min(0.1, seconds);
    this.moving.clear();
    this.machines.frame(this.clock.tick, passed, night, this.moving);
    this.smoke.frame(passed, this.moving);
    this.moving.commit();

    this.shadows.clear();
    this.lights.clear();
    this.signs.clear();
    if (this.figures) {
      const eye = camera.position;
      // The nearer model is worth its triangles only where a figure is large on the screen.
      this.figures.frame(this.clock.tick, passed, (x, z, size) =>
        Math.hypot(eye.x - x, eye.y, eye.z - z) < size * 26 * detail ? "lod1" : "lod2",
      );
      for (const mark of this.figures.marks) {
        const radius = mark.size * (mark.raider ? 0.62 : 0.42);
        const color = mark.boss ? BOSS : mark.raider ? RAIDER : NOBODY;
        this.shadows.add(mark.x, mark.z, radius, color, mark.y > 0 ? 0.5 : 1, mark.y + 0.035);
        if (mark.raider && mark.health < 1) {
          this.signs.bar(
            mark.x,
            mark.size * 1.95 + 0.1,
            mark.z,
            mark.boss ? 1.1 : 0.55,
            mark.health,
          );
        }
      }
    }
    this.label(snapshot);
    if (night > 0.03) this.shine(snapshot, night);
    this.shadows.commit();
    this.lights.commit();
    this.signs.commit();
  }

  /** Bars over damaged buildings and signs over those that lack something or are full. */
  private label(snapshot: SnapshotView) {
    for (const entity of snapshot.entities) {
      const piece = finishedPiece(entity);
      if (piece === null || regionAt(snapshot, entity.cell)?.status === "unknown") continue;
      const [x, z] = this.place(entity);
      let y = this.kit.facts(piece).bars ?? 1.4;
      if (entity.health > 0 && healthRatio(entity) < 1 && entity.repair_wood_needed > 0) {
        this.signs.bar(x, y, z, entity.kind === "town_hall" ? 1.7 : 0.85, healthRatio(entity));
        y += 0.34;
      }
      if (!entity.active) continue;
      const works = entity.kind === "tower" && entity.tower_level > 0;
      if (works && entity.ammunition_capacity > 0 && entity.ammunition === 0)
        this.signs.sign("ammunition", x, y + 0.12, z);
      else if (works && entity.crew_assigned < entity.crew_needed)
        this.signs.sign("crew", x, y + 0.12, z);
      else if (
        (entity.kind === "storage_house" || entity.kind === "sawmill") &&
        entity.wood_capacity > 0 &&
        entity.stored_wood >= entity.wood_capacity
      ) {
        this.signs.sign("full", x, y + 0.06, z, 0.34);
      }
    }
  }

  /** Pools of light on the ground at night, beneath windows and fires. */
  private shine(snapshot: SnapshotView, night: number) {
    for (const entity of snapshot.entities) {
      if (!entity.active || entity.under_construction) continue;
      const [x, z] = this.place(entity);
      if (entity.kind === "house") this.lights.add(x + 0.15, z + 0.55, 0.95, WINDOW, night * 0.55);
      else if (entity.kind === "workshop")
        this.lights.add(x + 0.2, z + 0.35, 0.85, EMBER, night * 0.6);
      else if (entity.kind === "town_hall" && entity.health > 0) {
        this.lights.add(x, z + 1.1, 1.7, WINDOW, night * 0.65);
        this.lights.add(x + 1.12, z + 1.12, 1.6, EMBER, night * 0.95);
      }
      if (
        entity.kind !== "person" &&
        entity.kind !== "raider" &&
        entity.health > 0 &&
        healthRatio(entity) < HURT_BELOW * 0.58
      ) {
        this.lights.add(x, z, 1.4, EMBER, night * 0.8);
      }
    }
    for (const cell of snapshot.entrances) {
      const [x, z] = this.center(cell);
      this.lights.add(x, z, 2.1, EMBER, night * 0.95);
    }
  }

  dispose() {
    this.root.removeFromParent();
    this.still.dispose();
    this.moving.dispose();
    this.crowd?.dispose();
    this.crowd = null;
    this.figures = null;
    // Should it be shown again, everything is built again.
    this.signature = "";
    this.shadows.dispose();
    this.lights.dispose();
    this.signs.dispose();
  }
}

const NOBODY = [0, 0, 0] as const;
const RAIDER = [0.75, 0.06, 0.03] as const;
const BOSS = [0.95, 0.42, 0.03] as const;
const WINDOW = [1, 0.62, 0.22] as const;
const EMBER = [1, 0.36, 0.08] as const;
