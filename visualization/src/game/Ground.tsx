import type { ThreeEvent } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import { Color, type InstancedMesh, Matrix4 } from "three";
import type { CellView, SnapshotView } from "../simulationTypes";
import { GroundMaterial } from "./GroundMaterial";
import { isTownCell, regionAt, townHall } from "./viewModel";

// The ground is one InstancedMesh, so the number of draw calls does not grow with the map. Colors
// say what a tile is: protected, occupied, selected, or part of land that is not secured.

const COLORS = {
  open: "#263129",
  occupied: "#3f372e",
  protected: "#384238",
  selected: "#d1af63",
  unknown: "#0f1411",
  discovered: "#22303a",
  lost: "#3a2424",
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
    colors.forEach((name, index) => tiles.setColorAt(index, color.set(COLORS[name])));
    if (tiles.instanceColor) tiles.instanceColor.needsUpdate = true;
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the signature captures every color
  }, [cells, signature]);

  const cellOf = (event: ThreeEvent<PointerEvent | MouseEvent>) => {
    event.stopPropagation();
    return event.instanceId === undefined ? undefined : cells[event.instanceId];
  };

  return (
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
      <boxGeometry args={[0.94, 0.12, 0.94]} />
      <GroundMaterial />
    </instancedMesh>
  );
}
