import type { ThreeEvent } from "@react-three/fiber";
import { useFrame } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo } from "react";
import { type Mesh, MeshBasicMaterial } from "three";
import type { CellView, EntityView, SnapshotView } from "../../simulationTypes";
import { isTownCell, regionAt, townHall } from "../viewModel";
import { sky } from "../world/Daylight";
import { groundMesh, lakeMesh, mountainMesh, skyMesh } from "./GroundMesh";
import type { CellPaint, GroundPaint } from "./groundPaint";
import { besideWay, outside, type Terrain } from "./terrain";

// The land: ground, lake, mountains and sky, and the sheet over it that the pointer meets. What a
// cell is used for is painted into the ground (`groundPaint.ts`) whenever it changes. Lines
// between the cells show clearly only while the player places a building.

/** Pointer travel in pixels up to which a press counts as a tap and not as turning the view. */
const TAP_DISTANCE = 6;
const SELECTED = "#ffd257";
/** How clearly the lines between the cells show, in peace and while placing. */
const LINES = { rest: 0.045, placing: 0.9 };

const NO_VEIL = [0, 0, 0, 0] as const;
/** Colors over land that is not the player's, in linear light. */
const VEILS: Record<string, CellPaint["veil"]> = {
  unknown: [0.018, 0.045, 0.04, 0.8],
  discovered: [0.15, 0.195, 0.135, 0.52],
  lost: [0.115, 0.062, 0.042, 0.68],
};

const EARTH: Partial<Record<EntityView["kind"], Partial<CellPaint>>> = {
  road: { path: 1 },
  gate: { path: 1 },
  forest: { forest: 1, earth: 0.12 },
  rock: { earth: 0.42 },
  tower: { earth: 0.86 },
  sawmill: { earth: 1 },
  storage_house: { earth: 0.86 },
  house: { earth: 0.62 },
  workshop: { earth: 0.95 },
  outpost: { earth: 0.8 },
};

type LandProps = {
  snapshot: SnapshotView;
  terrain: Terrain;
  paint: GroundPaint;
  /** World position of a grid coordinate; the Town Hall lies at the origin. */
  position: (cell: CellView) => [number, number];
  selected: CellView | null;
  placing: boolean;
  onHoverCell: (cell: CellView) => void;
  onActivateCell: (cell: CellView) => void;
};

/** What every cell shows, as one text to compare and one map to paint from. */
function usePaint({ snapshot, terrain, paint }: LandProps) {
  const uses = new Map<string, Partial<CellPaint>>();
  for (const entity of snapshot.entities) {
    const use = EARTH[entity.kind];
    if (use) uses.set(`${entity.cell.x}:${entity.cell.z}`, use);
  }
  const town = townHall(snapshot)?.cell;
  const signature =
    [...uses].map(([key, use]) => `${key}${use.path}${use.earth}${use.forest}`).join() +
    snapshot.regions.map((region) => region.status).join();
  useLayoutEffect(() => {
    const { left, top } = terrain.bounds;
    const gates = new Set(snapshot.entrances.map((cell) => `${cell.x}:${cell.z}`));
    paint.paint(terrain, (cell) => {
      const key = `${cell.x}:${cell.z}`;
      const status = regionAt(snapshot, cell)?.status;
      const veil = VEILS[status ?? ""] ?? NO_VEIL;
      const [x, z] = [left + cell.x + 0.5, top + cell.z + 0.5];
      if (outside(terrain, x, z) > 0) {
        const way = Math.max(0, 1.25 - besideWay(terrain, x, z) * 0.75) * Math.max(0, 1 - outside(terrain, x, z) / 9.5);
        return { path: Math.min(1, way), earth: 0, forest: 0.55 * (1 - Math.min(1, way)), veil };
      }
      const use = status === "unknown" ? undefined : uses.get(key);
      const square = town && isTownCell(cell, town) ? 0.85 : 0;
      return {
        path: Math.max(use?.path ?? 0, gates.has(key) ? 1 : 0, square),
        earth: use?.earth ?? 0,
        forest: use?.forest ?? (status === "unknown" ? 0.8 : 0),
        veil,
      };
    });
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the signature captures every use of a cell
  }, [terrain, paint, signature]);
}

/** Four corners around the selected tile, or around the whole Town Hall. */
function Selection({ snapshot, position, selected }: LandProps) {
  const material = useMemo(() => new MeshBasicMaterial({ color: SELECTED, toneMapped: false }), []);
  useEffect(() => () => material.dispose(), [material]);
  if (!selected) return null;
  const town = townHall(snapshot)?.cell;
  const hall = town !== undefined && isTownCell(selected, town);
  const cell = hall ? town : selected;
  const half = hall ? 1.55 : 0.53;
  const arm = hall ? 0.7 : 0.28;
  const [x, z] = position({ x: cell.x + 0.5, z: cell.z + 0.5 });
  return (
    <group position={[x, 0.045, z]}>
      {[-1, 1].flatMap((sx) =>
        [-1, 1].flatMap((sz) => [
          <mesh key={`x${sx}${sz}`} position={[sx * (half - arm / 2), 0, sz * half]} material={material} raycast={() => undefined}>
            <boxGeometry args={[arm + 0.06, 0.045, 0.06]} />
          </mesh>,
          <mesh key={`z${sx}${sz}`} position={[sx * half, 0, sz * (half - arm / 2)]} material={material} raycast={() => undefined}>
            <boxGeometry args={[0.06, 0.045, arm + 0.06]} />
          </mesh>,
        ]),
      )}
    </group>
  );
}

function useScenery(terrain: Terrain, paint: GroundPaint) {
  const meshes = useMemo(
    () => [skyMesh(sky), mountainMesh(terrain, sky.horizon), groundMesh(terrain, paint), lakeMesh(terrain, sky)],
    [terrain, paint],
  );
  useEffect(
    () => () => {
      for (const { geometry, material } of meshes as Mesh[]) {
        geometry.dispose();
        (material as MeshBasicMaterial).dispose();
      }
    },
    [meshes],
  );
  return meshes;
}

export function Land(props: LandProps) {
  const { snapshot, terrain, paint, placing, onHoverCell, onActivateCell } = props;
  const { bounds } = terrain;
  usePaint(props);
  const meshes = useScenery(terrain, paint);
  useFrame((_, seconds) => {
    const { lines } = paint.uniforms;
    const wanted = placing ? LINES.placing : LINES.rest;
    lines.value += (wanted - lines.value) * Math.min(1, seconds * 9);
  });
  useEffect(() => {
    paint.uniforms.pointed.value.w = 0;
  }, [paint, placing]);

  const cellOf = (event: ThreeEvent<PointerEvent | MouseEvent>) => {
    event.stopPropagation();
    const [x, z] = [event.point.x, event.point.z];
    if (outside(terrain, x, z) >= 0) return undefined;
    const cell = { x: Math.floor(x - bounds.left), z: Math.floor(z - bounds.top) };
    return cell.x < snapshot.grid_width && cell.z < snapshot.grid_height ? cell : undefined;
  };
  const point = (cell: CellView | undefined, bright: number) =>
    paint.uniforms.pointed.value.set(
      bounds.left + (cell?.x ?? 0) + 0.5,
      bounds.top + (cell?.z ?? 0) + 0.5,
      0,
      cell ? bright : 0,
    );

  return (
    <>
      {meshes.map((mesh) => (
        <primitive key={mesh.uuid} object={mesh} />
      ))}
      <mesh
        position={[(bounds.left + bounds.right) / 2, 0, (bounds.top + bounds.bottom) / 2]}
        rotation={[-Math.PI / 2, 0, 0]}
        onPointerMove={(event) => {
          const cell = cellOf(event);
          // A finger covers what it points at; only a mouse gets a light under it.
          if (event.pointerType === "mouse") point(cell, placing ? 0 : 0.55);
          if (cell) onHoverCell(cell);
        }}
        onPointerOut={() => point(undefined, 0)}
        onClick={(event) => {
          const cell = cellOf(event);
          if (cell && event.delta <= TAP_DISTANCE) onActivateCell(cell);
        }}
      >
        <planeGeometry args={[bounds.right - bounds.left, bounds.bottom - bounds.top]} />
        <meshBasicMaterial colorWrite={false} depthWrite={false} />
      </mesh>
      <Selection {...props} />
    </>
  );
}
