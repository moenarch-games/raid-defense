import type { CellView, SnapshotView } from "../../simulationTypes";
import { regionAt } from "../viewModel";
import { chance } from "./cast";
import type { Placed } from "./pieceKit";

// The wood around the clearing. It stands only where nobody can go: beyond the edge of the map
// and over land that nobody has explored. Its trees are darker and plainer than the forests
// people fell, and a gap leads through it to every gate that raiders come from.

/** How many cells deep the wood is. */
const DEPTH = 7;

function hash(x: number, z: number, question: number) {
  return chance(x * 131 + z * 17 + 1000, question);
}

export function wildTrees(
  snapshot: SnapshotView,
  center: (cell: CellView) => [number, number],
): Placed[] {
  const { grid_width: width, grid_height: height, regions } = snapshot;
  const homeWidth = regions.find((region) => region.side === "east")?.first.x ?? width;
  const homeHeight = regions.find((region) => region.side === "south")?.first.z ?? height;
  const onMap = (x: number, z: number) =>
    x >= 0 && z >= 0 && x < width && z < height && (x < homeWidth || z < homeHeight);
  const trees: Placed[] = [];
  for (let z = -DEPTH; z < height + DEPTH; z += 1) {
    for (let x = -DEPTH; x < width + DEPTH; x += 1) {
      const inside = onMap(x, z);
      if (inside && regionAt(snapshot, { x, z })?.status !== "unknown") continue;
      // Densest at the edge, so that the clearing has a border.
      const away = inside ? 1 : Math.max(-x, -z, x - width + 1, z - height + 1, 1);
      if (hash(x, z, 1) > (inside ? 0.6 : away === 1 ? 0.35 : 0.62 - away * 0.05)) continue;
      const path = snapshot.entrances.some((gate) => {
        const alongX = gate.x <= 0 || gate.x >= homeWidth - 1;
        return alongX ? Math.abs(gate.z - z) <= 1 : Math.abs(gate.x - x) <= 1;
      });
      if (path && !inside) continue;
      const [cx, cz] = center({ x, z });
      trees.push({
        piece: hash(x, z, 2) < 0.68 ? "wild-pine" : "wild-round",
        x: cx + (hash(x, z, 3) - 0.5) * 0.6,
        z: cz + (hash(x, z, 4) - 0.5) * 0.6,
        yaw: hash(x, z, 5) * 6.28,
        scale: (inside ? 0.75 : 1) * (0.85 + hash(x, z, 6) * 0.55),
      });
    }
  }
  return trees;
}
