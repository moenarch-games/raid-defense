import { OrbitControls, PerformanceMonitor, useGLTF } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useState } from "react";
import { NeutralToneMapping } from "three";
import type { CellView, EntityView, SnapshotView, TickCue } from "../simulationTypes";
import { EffectsLayer } from "./EffectsLayer";
import { FOREST_STAGES, forestStage, forestStageUrl, forestTileTurn } from "./forestAppearance";
import { Ground } from "./Ground";
import { KitBoundary, KitLayer } from "./KitLayer";
import { Rocks } from "./Rocks";
import { regionAt, townHall, type PlacementChoice } from "./viewModel";
import { Battle } from "./world/Battle";
import { Daylight } from "./world/Daylight";
import { PlacementGhost } from "./world/PlacementGhost";
import { PlainBuildings, PlainPeople } from "./world/PlainWorld";
import { dayPart } from "./world/timeline";

const FOREST_URLS = FOREST_STAGES.map((stage) => forestStageUrl(stage));
useGLTF.preload(FOREST_URLS);

// The 3D battlefield. Every transform derives from authoritative snapshot positions; the only
// browser-owned state is the hovered cell used to place the translucent placement ghost. Land,
// forests and rocks are React components; everything that lives and works is in `world/`.

/** World position of a point in grid units. The Town Hall is the origin, however far the map reaches. */
function gridPosition(point: CellView, snapshot: SnapshotView): [number, number] {
  const town = townHall(snapshot)?.cell ?? { x: 0, z: 0 };
  return [point.x - town.x - 0.5, point.z - town.z - 0.5];
}

function cellCenter(cell: CellView, snapshot: SnapshotView) {
  return gridPosition({ x: cell.x + 0.5, z: cell.z + 0.5 }, snapshot);
}

function entityPosition(entity: EntityView, snapshot: SnapshotView): [number, number] {
  return gridPosition({ x: entity.x_milli / 1000, z: entity.z_milli / 1000 }, snapshot);
}

// Forests stay the same persistent tiles; only their kit stage follows authoritative stock. The
// tile list is rebuilt only when a forest changes stage, not on every simulation tick.
function Forests({ snapshot, entities }: { snapshot: SnapshotView; entities: EntityView[] }) {
  const forests = entities.filter((entity) => entity.kind === "forest");
  return (
    <KitLayer
      urls={FOREST_URLS}
      tiles={forests.map((entity) => {
        const [x, z] = entityPosition(entity, snapshot);
        return {
          id: entity.id,
          url: forestStageUrl(forestStage(entity.stored_wood, entity.wood_capacity)),
          position: [x, 0, z],
          turn: forestTileTurn(entity.cell),
        };
      })}
      fallback={forests.map((entity) => (
        <ProceduralForest key={entity.id} entity={entity} snapshot={snapshot} />
      ))}
    />
  );
}

function ProceduralForest({ entity, snapshot }: { entity: EntityView; snapshot: SnapshotView }) {
  const [x, z] = entityPosition(entity, snapshot);
  const ratio = entity.wood_capacity > 0 ? entity.stored_wood / entity.wood_capacity : 0;
  const scale = 0.72 + ratio * 0.28;
  return (
    <group position={[x, 0, z]} scale={scale}>
      <mesh position={[0, 0.32, 0]}>
        <cylinderGeometry args={[0.1, 0.14, 0.64, 7]} />
        <meshStandardMaterial color="#6f4b2f" roughness={0.95} />
      </mesh>
      <mesh position={[0, 0.86, 0]}>
        <coneGeometry args={[0.48, 0.95, 7]} />
        <meshStandardMaterial color="#365a35" roughness={0.92} />
      </mesh>
    </group>
  );
}

/** Everything that stands on its tile and gives it another ground color. */
const STANDING = new Set<EntityView["kind"]>([
  "tower",
  "sawmill",
  "storage_house",
  "house",
  "workshop",
  "outpost",
  "forest",
  "rock",
]);

/** How the picture is drawn, from the best to what a weak device can still show smoothly. */
const QUALITIES = [
  { pixels: 1.6, detail: 1 },
  { pixels: 1.2, detail: 0.6 },
  { pixels: 0.85, detail: 0 },
] as const;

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
  const [quality, setQuality] = useState(0);
  const { pixels, detail } = QUALITIES[quality];

  const occupied = useMemo(
    () =>
      new Set(
        snapshot.entities
          .filter((entity) =>
            STANDING.has(entity.kind),
          )
          .map((entity) => `${entity.cell.x}:${entity.cell.z}`),
      ),
    [snapshot.entities],
  );
  // What lies in unknown land is not shown before someone has been there.
  const visible = snapshot.entities.filter(
    (entity) =>
      entity.kind === "person" || regionAt(snapshot, entity.cell)?.status !== "unknown",
  );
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
      camera={{ position: [15, 18, 19], fov: 42, near: 0.5, far: 110 }}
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
        onDecline={() => setQuality((level) => Math.min(QUALITIES.length - 1, level + 1))}
      />
      <Daylight part={dayPart(snapshot)} />
      <Ground
        snapshot={snapshot}
        position={(point) => gridPosition(point, snapshot)}
        occupied={occupied}
        selected={placement === null ? selectedCell : null}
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
      <Rocks
        rocks={visible
          .filter((entity) => entity.kind === "rock")
          .map((entity) => ({
            id: entity.id,
            cell: entity.cell,
            position: entityPosition(entity, snapshot),
          }))}
      />
      <Forests snapshot={snapshot} entities={visible} />
      <KitBoundary fallback={plainWorld}>
        <Suspense fallback={plainWorld}>
          <Battle
            snapshot={snapshot}
            position={gridPosition}
            calm={subscribeCues === null}
            detail={detail}
            plainPeople={<PlainPeople {...plain} />}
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
