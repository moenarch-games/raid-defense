import type { ThreeEvent } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import { Color, type InstancedMesh, Matrix4 } from "three";
import type { CellView, SnapshotView } from "../simulationTypes";
import { GroundMaterial } from "./GroundMaterial";
import { isTownCell, regionAt, townHall } from "./viewModel";

// The ground is one InstancedMesh, so the number of draw calls does not grow with the map. Colors
// say what a tile is: protected, occupied, selected, or part of land that is not secured.

const COLORS = {
  open: "#7f9f52",
  occupied: "#9a8a5c",
  protected: "#a9a873",
  selected: "#ffd257",
  unknown: "#2c4433",
  discovered: "#7d938c",
  lost: "#8f5f50",
} as const;

/** Pointer travel in pixels up to which a press counts as a tap and not as turning the view. */
const TAP_DISTANCE = 6;

type GroundProps = {
  snapshot: SnapshotView;
  /** World position of a grid coordinate; the Town Hall lies at the origin. */
  position: (cell: CellView) => [number, number];
  occupied: Set<string>;
  selected: CellView | null;
  onHoverCell: (cell: CellView) => void;
  onActivateCell: (cell: CellView) => void;
};

function sameCell(a: CellView | null, b: CellView) {
  return a?.x === b.x && a.z === b.z;
}

/** Every cell the scenario has: the home map and its frontier regions. */
function useCells(snapshot: SnapshotView) {
  const { grid_width, grid_height, regions } = snapshot;
  const homeWidth = regions.find((region) => region.side === "east")?.first.x ?? grid_width;
  const homeHeight = regions.find((region) => region.side === "south")?.first.z ?? grid_height;
  return useMemo(() => {
    const cells: CellView[] = [];
    for (let z = 0; z < grid_height; z += 1) {
      for (let x = 0; x < grid_width; x += 1) {
        // With regions on both sides, the corner between them does not exist.
        if (x < homeWidth || z < homeHeight) cells.push({ x, z });
      }
    }
    return cells;
  }, [grid_width, grid_height, homeWidth, homeHeight]);
}

function useTileColor({ snapshot, occupied, selected }: GroundProps) {
  const town = townHall(snapshot)?.cell;
  const protectedCells = new Set(snapshot.entrances.map((cell) => `${cell.x}:${cell.z}`));
  return (cell: CellView): keyof typeof COLORS => {
    if (sameCell(selected, cell)) return "selected";
    const region = regionAt(snapshot, cell);
    if (region?.status === "unknown") return "unknown";
    if (occupied.has(`${cell.x}:${cell.z}`)) return "occupied";
    if (region && region.status !== "claimed") return region.status;
    const reserved = protectedCells.has(`${cell.x}:${cell.z}`) || (town && isTownCell(cell, town));
    return reserved ? "protected" : "open";
  };
}

/** Grass is not one green: patches of a few tiles are a little lighter or drier. */
function patch({ x, z }: CellView) {
  const wide = Math.sin(x * 0.55 + z * 0.31) * Math.sin(z * 0.47 - x * 0.19 + 1.7);
  const fine = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return 1 + wide * 0.07 + (fine - Math.floor(fine) - 0.5) * 0.045;
}

/** A frame around the selected tile, or around the whole Town Hall: the building hides its tile. */
function Selection({ snapshot, position, selected }: GroundProps) {
  if (!selected) return null;
  const town = townHall(snapshot)?.cell;
  const hall = town !== undefined && isTownCell(selected, town);
  const cell = hall ? town : selected;
  const half = hall ? 1.5 : 0.5;
  const [x, z] = position({ x: cell.x + 0.5, z: cell.z + 0.5 });
  return (
    <group position={[x, 0.05, z]}>
      {[-half, half].flatMap((side) => [
        <mesh key={`x${side}`} position={[side, 0, 0]} raycast={() => undefined}>
          <boxGeometry args={[0.07, 0.05, half * 2 + 0.07]} />
          <meshBasicMaterial color={COLORS.selected} />
        </mesh>,
        <mesh key={`z${side}`} position={[0, 0, side]} raycast={() => undefined}>
          <boxGeometry args={[half * 2 + 0.07, 0.05, 0.07]} />
          <meshBasicMaterial color={COLORS.selected} />
        </mesh>,
      ])}
    </group>
  );
}

export function Ground(props: GroundProps) {
  const { snapshot, position, onHoverCell, onActivateCell } = props;
  const mesh = useRef<InstancedMesh>(null);
  const cells = useCells(snapshot);
  const colorOf = useTileColor(props);
  const colors = cells.map(colorOf);
  const signature = colors.join("");

  useLayoutEffect(() => {
    const tiles = mesh.current;
    if (!tiles) return;
    const matrix = new Matrix4();
    cells.forEach((cell, index) => {
      const [x, z] = position({ x: cell.x + 0.5, z: cell.z + 0.5 });
      tiles.setMatrixAt(index, matrix.makeTranslation(x, -0.08, z));
    });
    tiles.instanceMatrix.needsUpdate = true;
    tiles.computeBoundingSphere();
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- tiles move only when the map changes
  }, [cells]);

  useLayoutEffect(() => {
    const tiles = mesh.current;
    if (!tiles) return;
    const color = new Color();
    colors.forEach((name, index) => {
      tiles.setColorAt(index, color.set(COLORS[name]).multiplyScalar(patch(cells[index])));
    });
    if (tiles.instanceColor) tiles.instanceColor.needsUpdate = true;
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the signature captures every color
  }, [cells, signature]);

  const cellOf = (event: ThreeEvent<PointerEvent | MouseEvent>) => {
    event.stopPropagation();
    return event.instanceId === undefined ? undefined : cells[event.instanceId];
  };

  return (
    <>
      <instancedMesh
        key={cells.length}
        ref={mesh}
        args={[undefined, undefined, cells.length]}
        onPointerMove={(event) => {
          const cell = cellOf(event);
          if (cell) onHoverCell(cell);
        }}
        onClick={(event) => {
          const cell = cellOf(event);
          if (cell && event.delta <= TAP_DISTANCE) onActivateCell(cell);
        }}
        receiveShadow
      >
        <boxGeometry args={[1, 0.12, 1]} />
        <GroundMaterial />
      </instancedMesh>
      <Selection {...props} />
      {/* The wood around the map stands on ground of its own, which nobody can select. */}
      <mesh position={[0, -0.1, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => undefined}>
        <planeGeometry args={[160, 160]} />
        <meshLambertMaterial color="#6d8f47" />
      </mesh>
    </>
  );
}
