import { Group, type PerspectiveCamera } from "three";
import type { CellView, EntityView, SnapshotView } from "../../simulationTypes";
import { Grass } from "../land/grass";
import type { GroundPaint } from "../land/groundPaint";
import { boulder, grove, meadow, wildWood } from "../land/growth";
import { type Terrain, terrainOf } from "../land/terrain";
import { regionAt, townHall } from "../viewModel";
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
import { Sprites } from "./sprites";
import { ViewClock } from "./timeline";


// The living battlefield: everything that stands, moves, flies and burns, drawn from snapshots.
// Snapshots come ten times a second through `show`; `frame` draws the moments between them.
// It owns no game state: whatever it shows it can show again from the next snapshot alone.

export type BattleWorld = {
  position: (point: { x: number; z: number }, snapshot: SnapshotView) => [number, number];
  /** The paint of the ground, which the grass takes its color from. */
  paint: GroundPaint;
};

/** From how far away the plain copies of the buildings are enough. */
const PLAIN_FROM = 31;
/** Ticks for which the ruins of a building stay visible. The cell is free at once. */
const RUIN_TICKS = 260;

/** What nothing else grows on. */
const NEEDS_GROUND = new Set<EntityView["kind"]>(["road", "gate", "tower", "sawmill", "storage_house", "house", "workshop", "outpost", "forest", "rock"]);

type Ruin = { piece: string; x: number; z: number; key: string; until: number; yaw: number };

export class BattleView {
  readonly root = new Group();
  private readonly clock: ViewClock;
  private readonly still: PieceLayer;
  private readonly moving: PieceLayer;
  private readonly wild: PieceLayer;
  private readonly bloom: PieceLayer;
  /** What each of the two shows, to know when it has to change. */
  private readonly grown = new Map<PieceLayer, string>();
  private readonly smoke: Smoke;
  private readonly machines: Machines;
  private readonly shadows: Discs;
  private readonly lights: Discs;
  private readonly signs: Signs;
  private readonly halos: Sprites;
  /** Where lamps burn at night, by what is built. */
  private lamps: { x: number; y: number; z: number; strength: number }[] = [];
  private seconds = 0;
  private crowd: Crowd | null = null;
  private figures: Figures | null = null;
  private snapshot: SnapshotView | null = null;
  private signature = "";
  private terrain: Terrain | null = null;
  private terrainKey = "";
  private grass: Grass | null = null;
  /** Whether the plain copies of the buildings stand there, for far away and for weak devices. */
  private plain = false;
  /** How much grows: 1 everything, 0 only what a weak device draws with ease. */
  private lush = 1;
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
    this.wild = new PieceLayer(kit, this.root, true);
    this.bloom = new PieceLayer(kit, this.root, false);
    this.smoke = new Smoke(this.root);
    this.halos = new Sprites(this.root, "halo");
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
    this.survey(snapshot);
    const around = surroundings(snapshot);
    this.machines.sync(snapshot, around);
    this.figures?.sync(snapshot);
    this.build(snapshot, around);
  }

  /** Looks at the land again when the map has another shape. */
  private survey(snapshot: SnapshotView) {
    const key = [snapshot.grid_width, snapshot.grid_height, ...snapshot.regions.map(({ side }) => side)].join();
    if (this.terrain && key === this.terrainKey) return;
    this.terrainKey = key;
    this.terrain = terrainOf(snapshot);
    this.grass?.dispose();
    this.grass = new Grass(this.kit.shape("grass"), this.terrain, this.world.paint);
    this.grass.share = this.lush;
    this.root.add(this.grass.mesh);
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
    this.lamps = [];
    const housed = new Set(
      snapshot.entities.flatMap(({ person_state, person_target_entity }) =>
        person_state === "sheltered" && person_target_entity !== null ? [person_target_entity] : [],
      ),
    );
    const used = new Set(snapshot.entrances.map(cellKey));
    if (around.town)
      for (let cell = 0; cell < 9; cell += 1)
        used.add(cellKey({ x: around.town.x - 1 + (cell % 3), z: around.town.z - 1 + Math.floor(cell / 3) }));
    for (const entity of snapshot.entities) {
      if (regionAt(snapshot, entity.cell)?.status === "unknown") continue;
      const growing = entity.kind === "forest" || entity.kind === "rock";
      if (NEEDS_GROUND.has(entity.kind)) used.add(cellKey(entity.cell));
      const parts = growing ? [] : buildingParts(entity, around, (piece) => this.kit.facts(piece));
      if (parts.length === 0 && !growing) continue;
      const [x, z] = this.place(entity);
      if (growing) {
        const plants = entity.kind === "forest" ? grove(entity) : [boulder(entity.cell)];
        for (const plant of plants) placed.push({ ...plant, x: x + plant.x, z: z + plant.z });
        continue;
      }
      const tint = entity.active ? 0xffffff : IDLE_TINT;
      // A house with nobody in it stays nearly dark.
      const lamp = !entity.active
        ? 0
        : entity.kind === "house" && !housed.has(entity.id)
          ? 0.25
          : 1;
      for (const { piece, at, yaw } of parts) {
        const far = `${piece}-far`;
        const shown = this.plain && this.kit.has(far) ? far : piece;
        placed.push({ piece: shown, x: x + at[0], y: at[1], z: z + at[2], yaw, tint, lamp });
        const turn = yaw ?? 0;
        for (const [lx, ly, lz] of this.kit.facts(piece).lamps ?? []) {
          this.lamps.push({
            x: x + at[0] + lx * Math.cos(turn) + lz * Math.sin(turn),
            y: at[1] + ly,
            z: z + at[2] - lx * Math.sin(turn) + lz * Math.cos(turn),
            strength: lamp,
          });
        }
      }
    }
    for (const cell of snapshot.entrances) {
      const [x, z] = this.center(cell);
      placed.push({ piece: "raid-gate", x, z, yaw: entranceYaw(cell, around.town) });
    }
    for (const { piece, x, z, yaw } of this.ruins) placed.push({ piece, x, z, yaw });
    this.grow(snapshot, used);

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

  /** What grows by itself changes only with the land and with what is built on it. */
  private grow(snapshot: SnapshotView, used: ReadonlySet<string>) {
    const terrain = this.terrain!;
    const center = (cell: CellView) => this.center(cell);
    const land = `${this.terrainKey}|${snapshot.regions.map(({ status }) => status).join()}|${this.lush}`;
    const layers = [
      { layer: this.wild, key: land, plants: () => wildWood(snapshot, center, terrain, this.lush) },
      { layer: this.bloom, key: `${land}|${[...used].join()}`, plants: () => meadow(snapshot, used, center, terrain) },
    ];
    for (const { layer, key, plants } of layers) {
      if (this.grown.get(layer) === key) continue;
      this.grown.set(layer, key);
      layer.clear();
      for (const plant of plants()) layer.add(plant);
      layer.commit();
      this.shadowsChanged = true;
    }
  }

  /** Draws the moment `seconds` after the last one. `night` runs from 0 by day to 1. */
  frame(seconds: number, night: number, camera: PerspectiveCamera, detail: number) {
    const { snapshot } = this;
    if (!snapshot) return;
    // Details smaller than a point of the screen only flicker. The two bounds keep it from changing to and fro.
    const height = camera.position.length();
    const plain = detail === 0 || height > (this.plain ? PLAIN_FROM - 2 : PLAIN_FROM);
    if (detail !== this.lush || plain !== this.plain) {
      this.lush = detail;
      this.plain = plain;
      if (this.grass) this.grass.share = detail;
      this.build(snapshot, surroundings(snapshot));
    }
    const ticks = this.clock.advance(Math.min(0.25, seconds));
    // After the fall of the Town Hall the simulation stands still, but the raiders do not.
    const passed = snapshot.town_health > 0 ? ticks / 10 : Math.min(0.1, seconds);
    this.moving.clear();
    this.machines.frame(this.clock.tick, passed, night, this.moving);
    this.smoke.frame(passed, night);
    this.moving.commit();

    this.shadows.clear();
    this.lights.clear();
    this.halos.clear();
    this.seconds += passed;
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
    this.halos.commit();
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
    for (const { x, y, z, strength } of this.lamps) {
      this.halos.add(x, y, z, 0.3, WINDOW, night * strength * 0.75);
    }
    if (!this.calm) this.fireflies(snapshot, night);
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
      for (const side of [-0.45, 0.45]) {
        const across = entranceYaw(cell, townHall(snapshot)?.cell) === 0;
        this.halos.add(x + (across ? side : 0), 1.2, z + (across ? 0 : side), 0.75, EMBER, night * 0.6);
      }
    }
  }

  /** Fireflies over the forests, a few to each; they come out as it gets dark. */
  private fireflies(snapshot: SnapshotView, night: number) {
    const share = Math.max(0, night - 0.4) / 0.6;
    if (share === 0 || this.lush === 0) return;
    for (const entity of snapshot.entities) {
      if (entity.kind !== "forest" || regionAt(snapshot, entity.cell)?.status === "unknown") continue;
      const [x, z] = this.place(entity);
      for (let one = 0; one < 3; one += 1) {
        const t = this.seconds * 0.35 + entity.id * 2.1 + one * 7.7;
        const blink = Math.max(0, Math.sin(t * 3.1 + one)) ** 2;
        this.halos.add(
          x + Math.sin(t) * 0.7 + Math.sin(t * 2.3) * 0.2,
          0.45 + Math.sin(t * 1.4 + one) * 0.3,
          z + Math.cos(t * 0.9) * 0.7,
          0.09,
          FIREFLY,
          share * blink,
        );
      }
    }
  }

  dispose() {
    this.root.removeFromParent();
    this.grass?.dispose();
    this.grass = null;
    this.terrain = null;
    this.still.dispose();
    this.moving.dispose();
    this.wild.dispose();
    this.bloom.dispose();
    this.grown.clear();
    this.crowd?.dispose();
    this.crowd = null;
    this.figures = null;
    // Should it be shown again, everything is built again.
    this.signature = "";
    this.shadows.dispose();
    this.lights.dispose();
    this.halos.dispose();
    this.smoke.dispose();
    this.signs.dispose();
  }
}

const NOBODY = [0, 0, 0] as const;
const RAIDER = [0.75, 0.06, 0.03] as const;
const BOSS = [0.95, 0.42, 0.03] as const;
const WINDOW = [1, 0.62, 0.22] as const;
const EMBER = [1, 0.36, 0.08] as const;
const FIREFLY = [0.75, 1, 0.3] as const;
