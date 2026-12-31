import type { ReactNode } from "react";
import type { CellView, EntityView, SnapshotView } from "../../simulationTypes";

// What the battlefield shows while the kits load, or when `bun run assets` was not run: a block
// or a pin of the right color in the right place. It is no second art style, only a stand-in.

const BLOCKS: Partial<
  Record<EntityView["kind"], { size: [number, number, number]; color: string }>
> = {
  town_hall: { size: [2.6, 1.6, 2.6], color: "#c9ad78" },
  tower: { size: [0.7, 1.3, 0.7], color: "#9c8a70" },
  sawmill: { size: [0.8, 0.5, 0.8], color: "#8a6238" },
  storage_house: { size: [0.9, 0.7, 0.9], color: "#a5743f" },
  house: { size: [0.8, 0.8, 0.7], color: "#dcc9a0" },
  workshop: { size: [0.85, 0.7, 0.8], color: "#6f7a83" },
  outpost: { size: [0.8, 1.2, 0.8], color: "#8d6a40" },
  gate: { size: [0.95, 0.9, 0.3], color: "#7a5c3a" },
  forest: { size: [0.6, 1, 0.6], color: "#4f7a3c" },
  rock: { size: [0.9, 0.6, 0.9], color: "#98928a" },
  road: { size: [0.98, 0.04, 0.98], color: "#b49a74" },
  loot: { size: [0.5, 0.2, 0.4], color: "#c08a4a" },
  projectile: { size: [0.12, 0.12, 0.12], color: "#e6d9a8" },
};

type PlainProps = {
  snapshot: SnapshotView;
  position: (point: { x: number; z: number }, snapshot: SnapshotView) => [number, number];
};

const isVisible = (snapshot: SnapshotView, cell: CellView) =>
  !snapshot.regions.some(
    ({ status, first, last }) =>
      status === "unknown" &&
      cell.x >= first.x &&
      cell.x <= last.x &&
      cell.z >= first.z &&
      cell.z <= last.z,
  );

function at({ snapshot, position }: PlainProps, entity: EntityView): [number, number] {
  return position({ x: entity.x_milli / 1000, z: entity.z_milli / 1000 }, snapshot);
}

export function PlainBuildings(props: PlainProps): ReactNode {
  return props.snapshot.entities.map((entity) => {
    const block = BLOCKS[entity.kind];
    if (!block || !isVisible(props.snapshot, entity.cell)) return null;
    const [x, z] = at(props, entity);
    const height = entity.under_construction ? block.size[1] * 0.4 : block.size[1];
    return (
      <mesh key={entity.id} position={[x, entity.kind === "projectile" ? 0.8 : height / 2, z]}>
        <boxGeometry args={[block.size[0], height, block.size[2]]} />
        <meshLambertMaterial color={block.color} />
      </mesh>
    );
  });
}

export function PlainPeople(props: PlainProps): ReactNode {
  return props.snapshot.entities.map((entity) => {
    if (entity.kind !== "person" && entity.kind !== "raider") return null;
    if (entity.person_state === "sheltered" || entity.person_state === "at_post") return null;
    const [x, z] = at(props, entity);
    return (
      <mesh key={entity.id} position={[x, 0.36, z]}>
        <capsuleGeometry args={[0.14, 0.4, 2, 6]} />
        <meshLambertMaterial color={entity.kind === "raider" ? "#9c3228" : "#4f7f62"} />
      </mesh>
    );
  });
}
