import { OrbitControls, PerformanceMonitor } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useState } from "react";
import { NeutralToneMapping } from "three";
import type { CellView, SnapshotView, TickCue } from "../simulationTypes";
import { EffectsLayer } from "./EffectsLayer";
import { KitBoundary, Later } from "./KitBoundary";
import { air } from "./land/air";
import { GroundPaint } from "./land/groundPaint";
import { Land } from "./land/Land";
import { terrainOf } from "./land/terrain";
import { firstQuality, fixedQuality, QUALITIES } from "./quality";
import { townHall, type PlacementChoice } from "./viewModel";
import { Battle } from "./world/Battle";
import { Daylight } from "./world/Daylight";
import { PlacementGhost } from "./world/PlacementGhost";
import { PlainBuildings, PlainPeople } from "./world/PlainWorld";
import { dayPart } from "./world/timeline";

// The 3D battlefield. Every transform derives from authoritative snapshot positions; the only
// browser-owned state is the hovered cell used to place the translucent placement ghost. The land is
// in `land/`; everything that stands, lives and works on it is in `world/`.

/** World position of a point in grid units. The Town Hall is the origin, however far the map reaches. */
function gridPosition(point: CellView, snapshot: SnapshotView): [number, number] {
  const town = townHall(snapshot)?.cell ?? { x: 0, z: 0 };
  return [point.x - town.x - 0.5, point.z - town.z - 0.5];
}

function cellCenter(cell: CellView, snapshot: SnapshotView) {
  return gridPosition({ x: cell.x + 0.5, z: cell.z + 0.5 }, snapshot);
}

export function GameWorld({
  snapshot,
  selectedCell,
  placement,
  onSelectCell,
  onPlace,
  subscribeCues,
  onViewLost,
}: {
  snapshot: SnapshotView;
  selectedCell: CellView | null;
  placement: PlacementChoice | null;
  onSelectCell: (cell: CellView) => void;
  onPlace: (cell: CellView) => void;
  /** Where to hear of harvests and impacts, or null to show none. */
  subscribeCues: ((listener: (cues: TickCue[]) => void) => () => void) | null;
  /** Called with true when the browser takes the WebGL context away, and false once it is back. */
  onViewLost: (lost: boolean) => void;
}) {
  const [hoveredCell, setHoveredCell] = useState<CellView | null>(null);
  useEffect(() => {
    setHoveredCell(null);
  }, [placement]);
  const [quality, setQuality] = useState(firstQuality);
  const { pixels, detail, shadows } = QUALITIES[quality];
  useEffect(() => {
    air.rich.value = detail > 0 ? 1 : 0;
  }, [detail]);

  const paint = useMemo(() => new GroundPaint(), []);
  useEffect(() => () => paint.dispose(), [paint]);
  // The land changes only when the scenario does; regions keep their place, whatever happens there.
  const { grid_width, grid_height, regions } = snapshot;
  const shape = [grid_width, grid_height, ...regions.map(({ side }) => side)].join();
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- the text holds everything that shapes the land
  const terrain = useMemo(() => terrainOf(snapshot), [shape]);
  const ghostCell = hoveredCell ?? selectedCell;
  const plain = { snapshot, position: gridPosition };
  const plainWorld = (
    <>
      <PlainBuildings {...plain} />
      <PlainPeople {...plain} />
    </>
  );

  return (
    <Canvas
      camera={{ position: [12.5, 14.6, 16.4], fov: 42, near: 0.5, far: 260 }}
      shadows="percentage"
      dpr={[Math.min(1, pixels), pixels]}
      gl={{ toneMapping: NeutralToneMapping }}
      style={{ touchAction: "none" }}
      onCreated={({ gl }) => {
        gl.domElement.addEventListener("webglcontextlost", () => {
          // Leaving the screen also drops the context; only a canvas still on the page matters.
          if (gl.domElement.isConnected) onViewLost(true);
        });
        gl.domElement.addEventListener("webglcontextrestored", () => onViewLost(false));
      }}
    >
      <PerformanceMonitor
        bounds={() => [28, 1000]}
        onDecline={() =>
          setQuality((level) => fixedQuality() ?? Math.min(QUALITIES.length - 1, level + 1))
        }
      />
      <Daylight part={dayPart(snapshot)} calm={subscribeCues === null} shadows={shadows} />
      <Land
        snapshot={snapshot}
        terrain={terrain}
        paint={paint}
        position={(point) => gridPosition(point, snapshot)}
        selected={placement === null ? selectedCell : null}
        placing={placement !== null}
        onHoverCell={setHoveredCell}
        onActivateCell={placement ? onPlace : onSelectCell}
      />
      {placement && ghostCell && (
        <KitBoundary fallback={null}>
          <Suspense fallback={null}>
            <PlacementGhost
              placement={placement}
              cell={ghostCell}
              snapshot={snapshot}
              position={cellCenter(ghostCell, snapshot)}
            />
          </Suspense>
        </KitBoundary>
      )}
      <KitBoundary fallback={plainWorld}>
        <Suspense fallback={<Later>{plainWorld}</Later>}>
          <Battle
            snapshot={snapshot}
            position={gridPosition}
            paint={paint}
            calm={subscribeCues === null}
            detail={detail}
            plainPeople={
              <Later>
                <PlainPeople {...plain} />
              </Later>
            }
          />
        </Suspense>
      </KitBoundary>
      {subscribeCues ? (
        <EffectsLayer
          subscribe={subscribeCues}
          position={(point) => gridPosition(point, snapshot)}
        />
      ) : null}
      <OrbitControls
        makeDefault
        target={[0, 0.4, 0]}
        minDistance={9}
        maxDistance={42}
        maxPolarAngle={Math.PI * 0.47}
        enableDamping
      />
    </Canvas>
  );
}
