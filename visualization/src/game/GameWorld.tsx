import { OrbitControls, useGLTF } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { useEffect, useMemo, useState } from "react";
import type { CellView, EntityView, SnapshotView, TickCue } from "../simulationTypes";
import { EffectsLayer } from "./EffectsLayer";
import { FOREST_STAGES, forestStage, forestStageUrl, forestTileTurn } from "./forestAppearance";
import { Ground } from "./Ground";
import { KitLayer } from "./KitLayer";
import { Rocks } from "./Rocks";
import { regionAt, townHall, type PlacementChoice } from "./viewModel";

const FOREST_URLS = FOREST_STAGES.map((stage) => forestStageUrl(stage));
useGLTF.preload(FOREST_URLS);

// The 3D battlefield. Every transform derives from authoritative snapshot positions; the only
// browser-owned state is the hovered cell used to place the translucent placement ghost.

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

function GhostMaterial() {
  return (
    <meshStandardMaterial
      color="#d8cfac"
      transparent
      opacity={0.42}
      depthWrite={false}
    />
  );
}

function PlacementGhost({
  placement,
  cell,
  snapshot,
}: {
  placement: PlacementChoice;
  cell: CellView;
  snapshot: SnapshotView;
}) {
  const [ghostX, ghostZ] = cellCenter(cell, snapshot);
  const position: [number, number, number] = [ghostX, 0, ghostZ];

  if (placement.kind === "tower") {
    return (
      <group position={position}>
        <mesh position={[0, 0.28, 0]} raycast={() => undefined}>
          <cylinderGeometry args={[0.42, 0.48, 0.54, 8]} />
          <GhostMaterial />
        </mesh>
        <mesh position={[0, 0.82, 0]} raycast={() => undefined}>
          <boxGeometry args={[0.56, 0.58, 0.56]} />
          <GhostMaterial />
        </mesh>
      </group>
    );
  }

  if (placement.kind === "road") {
    return (
      <mesh position={[position[0], 0.01, position[2]]} raycast={() => undefined}>
        <boxGeometry args={[0.96, 0.05, 0.96]} />
        <GhostMaterial />
      </mesh>
    );
  }

  if (placement.kind === "gate" || placement.kind === "outpost") {
    return (
      <group position={position}>
        {[-0.38, 0.38].map((side) => (
          <mesh key={side} position={[side, 0.45, 0]} raycast={() => undefined}>
            <boxGeometry args={[0.18, 0.9, 0.3]} />
            <GhostMaterial />
          </mesh>
        ))}
        <mesh position={[0, 0.84, 0]} raycast={() => undefined}>
          <boxGeometry args={[0.94, 0.16, 0.3]} />
          <GhostMaterial />
        </mesh>
      </group>
    );
  }

  if (placement.kind === "sawmill") {
    return (
      <group position={position}>
        <mesh position={[0, 0.3, 0]} raycast={() => undefined}>
          <boxGeometry args={[0.8, 0.54, 0.76]} />
          <GhostMaterial />
        </mesh>
        <mesh position={[0.43, 0.42, 0]} rotation={[Math.PI / 2, 0, 0]} raycast={() => undefined}>
          <cylinderGeometry args={[0.24, 0.24, 0.08, 16]} />
          <GhostMaterial />
        </mesh>
      </group>
    );
  }

  return (
    <group position={position}>
      <mesh position={[0, 0.32, 0]} raycast={() => undefined}>
        <boxGeometry args={[placement.kind === "storage_house" ? 0.9 : 0.82, 0.6, 0.78]} />
        <GhostMaterial />
      </mesh>
      <mesh position={[0, 0.78, 0]} rotation={[0, Math.PI / 4, 0]} raycast={() => undefined}>
        <coneGeometry args={[0.64, 0.5, 4]} />
        <GhostMaterial />
      </mesh>
    </group>
  );
}

/** Health over a damaged building. Whole buildings show nothing. */
function DamageBar({ entity, height, width = 0.8 }: { entity: EntityView; height: number; width?: number }) {
  if (entity.repair_wood_needed === 0 || entity.max_health === 0) return null;
  const ratio = entity.health / entity.max_health;
  return (
    <group position={[0, height, 0]}>
      <mesh>
        <boxGeometry args={[width, 0.09, 0.09]} />
        <meshBasicMaterial color="#171b18" />
      </mesh>
      <mesh position={[(-width * (1 - ratio)) / 2, 0, 0]}>
        <boxGeometry args={[Math.max(0.02, width * ratio), 0.1, 0.1]} />
        <meshBasicMaterial color={ratio < 0.4 ? "#c4573f" : "#d1a24a"} />
      </mesh>
    </group>
  );
}

function TownHallModel({ entity, snapshot }: { entity: EntityView; snapshot: SnapshotView }) {
  const [x, z] = entityPosition(entity, snapshot);
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 0.38, 0]} castShadow receiveShadow>
        <boxGeometry args={[2.7, 0.72, 2.7]} />
        <meshStandardMaterial color="#a78b5a" roughness={0.82} />
      </mesh>
      <mesh position={[0, 1.08, 0]} castShadow>
        <boxGeometry args={[1.65, 0.75, 1.65]} />
        <meshStandardMaterial color="#d1c29b" roughness={0.76} />
      </mesh>
      <mesh position={[0, 1.72, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
        <coneGeometry args={[1.35, 1.05, 4]} />
        <meshStandardMaterial color="#725246" roughness={0.8} />
      </mesh>
      <DamageBar entity={entity} height={2.55} width={1.8} />
    </group>
  );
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
      <mesh position={[0, 0.32, 0]} castShadow>
        <cylinderGeometry args={[0.1, 0.14, 0.64, 7]} />
        <meshStandardMaterial color="#6f4b2f" roughness={0.95} />
      </mesh>
      <mesh position={[0, 0.86, 0]} castShadow>
        <coneGeometry args={[0.48, 0.95, 7]} />
        <meshStandardMaterial color="#365a35" roughness={0.92} />
      </mesh>
    </group>
  );
}

function TowerModel({ entity, snapshot }: { entity: EntityView; snapshot: SnapshotView }) {
  const [x, z] = entityPosition(entity, snapshot);
  if (entity.tower_level === 0) {
    const ratio = entity.wood_capacity > 0 ? entity.stored_wood / entity.wood_capacity : 0;
    return (
      <group position={[x, 0, z]}>
        <mesh position={[0, 0.14, 0]} castShadow>
          <boxGeometry args={[0.74, 0.22, 0.74]} />
          <meshStandardMaterial color="#806b4b" roughness={0.96} />
        </mesh>
        <mesh position={[-0.26, 0.52, -0.26]} castShadow>
          <boxGeometry args={[0.08, 0.8, 0.08]} />
          <meshStandardMaterial color="#a27a45" roughness={0.92} />
        </mesh>
        <mesh position={[0.26, 0.52, 0.26]} castShadow>
          <boxGeometry args={[0.08, 0.8, 0.08]} />
          <meshStandardMaterial color="#a27a45" roughness={0.92} />
        </mesh>
        <mesh position={[0, 0.38, 0]} castShadow scale={[Math.max(0.1, ratio), 1, 1]}>
          <boxGeometry args={[0.58, 0.12, 0.18]} />
          <meshStandardMaterial color="#c69b61" roughness={0.9} />
        </mesh>
      </group>
    );
  }

  const archetype = entity.tower_archetype ?? "arrow";
  const levelScale = 1 + Math.max(0, entity.tower_level - 1) * 0.1;
  return (
    <group position={[x, 0, z]} scale={levelScale}>
      <mesh position={[0, 0.28, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.42, 0.48, 0.54, 8]} />
        <meshStandardMaterial color={archetype === "cannon" ? "#6d665e" : "#81705b"} roughness={0.86} />
      </mesh>
      <mesh position={[0, 0.82, 0]} castShadow>
        <boxGeometry args={[0.56, 0.58, 0.56]} />
        <meshStandardMaterial color={archetype === "cannon" ? "#8b806f" : "#b6a384"} roughness={0.78} />
      </mesh>
      {archetype === "siege" ? (
        <SiegeHead crew={entity.crew_present} needed={entity.crew_needed} />
      ) : archetype === "precision" ? (
        <PrecisionHead loaded={entity.ammunition > 0} />
      ) : archetype === "cannon" ? (
        <mesh position={[0, 1.03, -0.32]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[0.1, 0.14, 0.7, 10]} />
          <meshStandardMaterial color="#3d4140" metalness={0.35} roughness={0.58} />
        </mesh>
      ) : (
        <mesh position={[0, 1.3, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
          <coneGeometry args={[0.44, 0.46, 4]} />
          <meshStandardMaterial color="#5f493f" roughness={0.78} />
        </mesh>
      )}
    </group>
  );
}

/** A stubby mortar with one lit window per crew member who is inside. */
function SiegeHead({ crew, needed }: { crew: number; needed: number }) {
  return (
    <group>
      <mesh position={[0, 1.24, 0]} rotation={[-0.6, 0, 0]} castShadow>
        <cylinderGeometry args={[0.24, 0.3, 0.62, 12]} />
        <meshStandardMaterial color="#33383c" metalness={0.45} roughness={0.5} />
      </mesh>
      {Array.from({ length: needed }, (_, index) => (
        <mesh key={index} position={[-0.14 + index * 0.28, 0.86, 0.29]}>
          <boxGeometry args={[0.13, 0.16, 0.03]} />
          <meshBasicMaterial color={index < crew ? "#ffd27a" : "#1c1f1c"} />
        </mesh>
      ))}
    </group>
  );
}

/** A long crossbow. The bolt lies on it only while the tower has ammunition. */
function PrecisionHead({ loaded }: { loaded: boolean }) {
  return (
    <group position={[0, 1.24, 0]}>
      <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
        <boxGeometry args={[0.12, 1.1, 0.12]} />
        <meshStandardMaterial color="#4a3a2c" roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.02, -0.36]} castShadow>
        <boxGeometry args={[1, 0.08, 0.1]} />
        <meshStandardMaterial color="#39424a" metalness={0.4} roughness={0.5} />
      </mesh>
      {loaded ? (
        <mesh position={[0, 0.12, -0.12]} rotation={[-Math.PI / 2, 0, 0]} castShadow>
          <coneGeometry args={[0.06, 0.9, 6]} />
          <meshStandardMaterial color="#d8c485" metalness={0.3} roughness={0.4} />
        </mesh>
      ) : (
        <mesh position={[0, 0.5, 0]}>
          <octahedronGeometry args={[0.13]} />
          <meshBasicMaterial color="#c4573f" />
        </mesh>
      )}
    </group>
  );
}

/** Finished ammunition is stacked in front of the workshop. */
function WorkshopModel({ entity, snapshot }: { entity: EntityView; snapshot: SnapshotView }) {
  const [x, z] = entityPosition(entity, snapshot);
  const stacks = Math.ceil((entity.ammunition / Math.max(1, entity.ammunition_capacity)) * 4);
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 0.3, 0.06]} castShadow receiveShadow>
        <boxGeometry args={[0.84, 0.56, 0.62]} />
        <meshStandardMaterial color="#6b6259" roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.66, 0.06]} rotation={[0.18, 0, 0]} castShadow>
        <boxGeometry args={[0.94, 0.08, 0.8]} />
        <meshStandardMaterial color="#8b4a34" roughness={0.85} />
      </mesh>
      <mesh position={[0.28, 0.86, 0.2]} castShadow>
        <cylinderGeometry args={[0.09, 0.11, 0.5, 8]} />
        <meshStandardMaterial color="#4c4640" roughness={0.9} />
      </mesh>
      {Array.from({ length: stacks }, (_, index) => (
        <mesh key={index} position={[-0.3 + index * 0.2, 0.08, -0.36]} castShadow>
          <boxGeometry args={[0.14, 0.14, 0.14]} />
          <meshStandardMaterial color="#d8c485" metalness={0.3} roughness={0.4} />
        </mesh>
      ))}
      <DamageBar entity={entity} height={1.25} />
    </group>
  );
}

function SawmillModel({ entity, snapshot }: { entity: EntityView; snapshot: SnapshotView }) {
  const [x, z] = entityPosition(entity, snapshot);
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 0.3, 0]} castShadow>
        <boxGeometry args={[0.8, 0.54, 0.76]} />
        <meshStandardMaterial color="#7c5a38" roughness={0.9} />
      </mesh>
      <mesh position={[0.43, 0.42, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[0.24, 0.24, 0.08, 16]} />
        <meshStandardMaterial color="#aaa79a" metalness={0.35} roughness={0.6} />
      </mesh>
    </group>
  );
}

function StorageHouseModel({ entity, snapshot }: { entity: EntityView; snapshot: SnapshotView }) {
  const [x, z] = entityPosition(entity, snapshot);
  const ratio = entity.wood_capacity > 0 ? entity.stored_wood / entity.wood_capacity : 0;
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 0.34, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.9, 0.64, 0.84]} />
        <meshStandardMaterial color="#8a7353" roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.82, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
        <coneGeometry args={[0.68, 0.5, 4]} />
        <meshStandardMaterial color="#514137" roughness={0.86} />
      </mesh>
      <DamageBar entity={entity} height={1.3} />
      {ratio > 0 && (
        <mesh position={[0, 0.2, 0.46]} castShadow scale={[0.5 + ratio * 0.5, 1, 1]}>
          <boxGeometry args={[0.64, 0.18, 0.18]} />
          <meshStandardMaterial color="#9b6834" roughness={0.95} />
        </mesh>
      )}
    </group>
  );
}

function HouseModel({ entity, snapshot }: { entity: EntityView; snapshot: SnapshotView }) {
  const [x, z] = entityPosition(entity, snapshot);
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 0.32, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.82, 0.58, 0.72]} />
        <meshStandardMaterial color="#c0a27a" roughness={0.88} />
      </mesh>
      <mesh position={[0, 0.78, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
        <coneGeometry args={[0.62, 0.52, 4]} />
        <meshStandardMaterial color="#68483a" roughness={0.84} />
      </mesh>
    </group>
  );
}

function RoadModel({ entity, snapshot }: { entity: EntityView; snapshot: SnapshotView }) {
  const [x, z] = entityPosition(entity, snapshot);
  return (
    <mesh position={[x, 0, z]} raycast={() => undefined} receiveShadow>
      <boxGeometry args={[0.98, 0.05, 0.98]} />
      <meshStandardMaterial color="#8d8267" roughness={1} />
    </mesh>
  );
}

/** A finished gate shows its state: the bars are up when it is open and down when it is closed. */
function GateModel({ entity, snapshot }: { entity: EntityView; snapshot: SnapshotView }) {
  const [x, z] = entityPosition(entity, snapshot);
  const built = entity.under_construction
    ? Math.max(0.15, entity.stored_wood / Math.max(1, entity.wood_capacity))
    : 1;
  return (
    <group position={[x, 0, z]}>
      {[-0.38, 0.38].map((side) => (
        <mesh key={side} position={[side, 0.45 * built, 0]} castShadow>
          <boxGeometry args={[0.18, 0.9 * built, 0.34]} />
          <meshStandardMaterial color="#7b7263" roughness={0.9} />
        </mesh>
      ))}
      {entity.under_construction ? null : (
        <>
          <mesh position={[0, 0.88, 0]} castShadow>
            <boxGeometry args={[0.94, 0.16, 0.34]} />
            <meshStandardMaterial color="#6a5038" roughness={0.9} />
          </mesh>
          {[-0.2, 0, 0.2].map((bar) => (
            <mesh key={bar} position={[bar, entity.gate_open ? 1.1 : 0.42, 0]} castShadow>
              <boxGeometry args={[0.09, entity.gate_open ? 0.34 : 0.8, 0.09]} />
              <meshStandardMaterial
                color={entity.gate_open ? "#8fa35c" : "#b0563f"}
                roughness={0.7}
              />
            </mesh>
          ))}
        </>
      )}
    </group>
  );
}

/** A palisade with a watchtower. The flag goes up when the outpost is finished. */
function OutpostModel({ entity, snapshot }: { entity: EntityView; snapshot: SnapshotView }) {
  const [x, z] = entityPosition(entity, snapshot);
  const built = entity.under_construction
    ? Math.max(0.2, entity.stored_wood / Math.max(1, entity.wood_capacity))
    : 1;
  return (
    <group position={[x, 0, z]}>
      {[-0.38, 0.38].flatMap((side) => [
        <mesh key={`x${side}`} position={[side, 0.2 * built, 0]} castShadow>
          <boxGeometry args={[0.1, 0.4 * built, 0.86]} />
          <meshStandardMaterial color="#7a5a38" roughness={0.95} />
        </mesh>,
        <mesh key={`z${side}`} position={[0, 0.2 * built, side]} castShadow>
          <boxGeometry args={[0.86, 0.4 * built, 0.1]} />
          <meshStandardMaterial color="#7a5a38" roughness={0.95} />
        </mesh>,
      ])}
      <mesh position={[0, 0.55 * built, 0]} castShadow>
        <boxGeometry args={[0.36, 1.1 * built, 0.36]} />
        <meshStandardMaterial color="#96774c" roughness={0.9} />
      </mesh>
      {entity.under_construction ? null : (
        <>
          <mesh position={[0, 1.5, 0]}>
            <cylinderGeometry args={[0.025, 0.025, 0.8, 6]} />
            <meshStandardMaterial color="#4a3a2c" />
          </mesh>
          <mesh position={[0.2, 1.74, 0]}>
            <boxGeometry args={[0.38, 0.24, 0.02]} />
            <meshStandardMaterial color="#d1af63" roughness={0.7} />
          </mesh>
        </>
      )}
      <DamageBar entity={entity} height={2.1} />
    </group>
  );
}

function PersonModel({ entity, snapshot }: { entity: EntityView; snapshot: SnapshotView }) {
  const [x, z] = entityPosition(entity, snapshot);
  // Sheltered people are inside a building; selecting the House says how many.
  if (entity.person_state === "sheltered" || entity.person_state === "at_post") return null;
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 0.31, 0]} castShadow>
        <capsuleGeometry args={[0.12, 0.27, 3, 6]} />
        <meshStandardMaterial color="#4f6b55" roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.63, 0]} castShadow>
        <sphereGeometry args={[0.12, 8, 6]} />
        <meshStandardMaterial color="#bd8f6d" roughness={0.82} />
      </mesh>
      {entity.cargo_ammunition > 0 && (
        <mesh position={[0.18, 0.34, 0]} castShadow>
          <boxGeometry args={[0.18, 0.18, 0.26]} />
          <meshStandardMaterial color="#d8c485" metalness={0.3} roughness={0.4} />
        </mesh>
      )}
      {entity.cargo_wood > 0 && (
        <mesh position={[0.18, 0.32, 0]} castShadow>
          <boxGeometry args={[0.2, 0.24, 0.24]} />
          <meshStandardMaterial color="#916132" roughness={0.95} />
        </mesh>
      )}
    </group>
  );
}

const RAIDER_LOOKS: Record<
  NonNullable<EntityView["raider_archetype"]>,
  { body: string; armor: string | null; scale: number }
> = {
  basic: { body: "#7a3030", armor: null, scale: 1 },
  advanced: { body: "#4c3a3a", armor: "#8d949c", scale: 1 },
  elite: { body: "#2f2a33", armor: "#4e5663", scale: 1.25 },
  boss: { body: "#3a1f1f", armor: "#b8913f", scale: 1.9 },
};

function RaiderModel({ entity, snapshot }: { entity: EntityView; snapshot: SnapshotView }) {
  const [x, z] = entityPosition(entity, snapshot);
  const healthRatio = entity.max_health > 0 ? entity.health / entity.max_health : 0;
  const look = RAIDER_LOOKS[entity.raider_archetype ?? "basic"];
  return (
    <group position={[x, 0, z]} scale={look.scale}>
      <mesh position={[0, 0.38, 0]} castShadow>
        <capsuleGeometry args={[0.22, 0.4, 4, 8]} />
        <meshStandardMaterial color={look.body} roughness={0.72} />
      </mesh>
      <mesh position={[0, 0.82, 0]} castShadow>
        <sphereGeometry args={[0.2, 10, 8]} />
        <meshStandardMaterial color="#b78463" roughness={0.82} />
      </mesh>
      {look.armor ? (
        <>
          <mesh position={[0, 0.44, 0]} castShadow>
            <cylinderGeometry args={[0.25, 0.27, 0.34, 8]} />
            <meshStandardMaterial color={look.armor} metalness={0.4} roughness={0.5} />
          </mesh>
          <mesh position={[0, 0.92, 0]} castShadow>
            <coneGeometry args={[0.22, 0.24, 8]} />
            <meshStandardMaterial color={look.armor} metalness={0.4} roughness={0.5} />
          </mesh>
        </>
      ) : null}
      {entity.cargo_wood > 0 ? <CarriedWood height={0.56} /> : null}
      <mesh position={[0, 1.15, 0]}>
        <boxGeometry args={[0.58, 0.055, 0.07]} />
        <meshBasicMaterial color="#171b18" />
      </mesh>
      <mesh position={[-0.29 + 0.58 * healthRatio * 0.5, 1.15, -0.04]}>
        <boxGeometry args={[0.58 * healthRatio, 0.04, 0.04]} />
        <meshBasicMaterial color="#a9b75e" />
      </mesh>
    </group>
  );
}

/** A bundle of logs on the back of a raider. */
function CarriedWood({ height }: { height: number }) {
  return (
    <group position={[0, height, -0.28]} rotation={[0, 0, 0.3]}>
      {[-0.07, 0.07].map((offset) => (
        <mesh key={offset} position={[0, offset, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.07, 0.07, 0.56, 7]} />
          <meshStandardMaterial color="#9b6834" roughness={0.95} />
        </mesh>
      ))}
    </group>
  );
}

/** Stolen wood dropped by a killed raider; it lies there until a worker takes it. */
function LootModel({ entity, snapshot }: { entity: EntityView; snapshot: SnapshotView }) {
  const [x, z] = entityPosition(entity, snapshot);
  return (
    <group position={[x, 0, z]} rotation={[0, (entity.id % 8) * 0.4, 0]}>
      {[
        [-0.12, 0.08],
        [0.12, 0.08],
        [0, 0.24],
      ].map(([side, height]) => (
        <mesh key={`${side}:${height}`} position={[side, height, 0]} rotation={[Math.PI / 2, 0, 0]} raycast={() => undefined} castShadow>
          <cylinderGeometry args={[0.1, 0.1, 0.62, 8]} />
          <meshStandardMaterial color="#c08a4a" emissive="#5a3a12" roughness={0.9} />
        </mesh>
      ))}
    </group>
  );
}

function ProjectileModel({ entity, snapshot }: { entity: EntityView; snapshot: SnapshotView }) {
  const [x, z] = entityPosition(entity, snapshot);
  const siege = entity.tower_archetype === "siege";
  const cannon = siege || entity.tower_archetype === "cannon";
  return (
    <mesh position={[x, cannon ? 0.72 : 0.9, z]} castShadow>
      <sphereGeometry args={[siege ? 0.24 : cannon ? 0.14 : 0.07, 10, 8]} />
      <meshStandardMaterial color={cannon ? "#d58a49" : "#d8c485"} roughness={0.45} />
    </mesh>
  );
}

function GateMarker({ cell, snapshot }: { cell: CellView; snapshot: SnapshotView }) {
  const [x, z] = cellCenter(cell, snapshot);
  return (
    <group position={[x, 0, z]}>
      <mesh position={[-0.3, 0.38, 0]} castShadow>
        <boxGeometry args={[0.16, 0.76, 0.16]} />
        <meshStandardMaterial color="#655d50" />
      </mesh>
      <mesh position={[0.3, 0.38, 0]} castShadow>
        <boxGeometry args={[0.16, 0.76, 0.16]} />
        <meshStandardMaterial color="#655d50" />
      </mesh>
      <mesh position={[0, 0.72, 0]} castShadow>
        <boxGeometry args={[0.76, 0.14, 0.16]} />
        <meshStandardMaterial color="#655d50" />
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

  return (
    <Canvas
      camera={{ position: [15, 18, 19], fov: 42, near: 0.1, far: 100 }}
      shadows
      dpr={[1, 1.6]}
      style={{ touchAction: "none" }}
      onCreated={({ gl }) => {
        gl.domElement.addEventListener("webglcontextlost", () => {
          // Leaving the screen also drops the context; only a canvas still on the page matters.
          if (gl.domElement.isConnected) onViewLost(true);
        });
        gl.domElement.addEventListener("webglcontextrestored", () => onViewLost(false));
      }}
    >
      <color attach="background" args={["#111712"]} />
      <fog attach="fog" args={["#111712", 26, 54]} />
      <ambientLight intensity={1.3} />
      <directionalLight position={[9, 16, 10]} intensity={2.1} castShadow />
      <Ground
        snapshot={snapshot}
        position={(point) => gridPosition(point, snapshot)}
        occupied={occupied}
        selected={placement === null ? selectedCell : null}
        onHoverCell={setHoveredCell}
        onActivateCell={placement ? onPlace : onSelectCell}
      />
      {placement && ghostCell && (
        <PlacementGhost placement={placement} cell={ghostCell} snapshot={snapshot} />
      )}
      {snapshot.entrances.map((cell) => (
        <GateMarker key={`gate-${cell.x}:${cell.z}`} cell={cell} snapshot={snapshot} />
      ))}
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
      {visible.map((entity) => {
        switch (entity.kind) {
          case "town_hall":
            return <TownHallModel key={entity.id} entity={entity} snapshot={snapshot} />;
          case "tower":
            return <TowerModel key={entity.id} entity={entity} snapshot={snapshot} />;
          case "sawmill":
            return <SawmillModel key={entity.id} entity={entity} snapshot={snapshot} />;
          case "storage_house":
            return <StorageHouseModel key={entity.id} entity={entity} snapshot={snapshot} />;
          case "house":
            return <HouseModel key={entity.id} entity={entity} snapshot={snapshot} />;
          case "forest":
          case "rock":
            return null;
          case "road":
            return <RoadModel key={entity.id} entity={entity} snapshot={snapshot} />;
          case "gate":
            return <GateModel key={entity.id} entity={entity} snapshot={snapshot} />;
          case "workshop":
            return <WorkshopModel key={entity.id} entity={entity} snapshot={snapshot} />;
          case "outpost":
            return <OutpostModel key={entity.id} entity={entity} snapshot={snapshot} />;
          case "person":
            return <PersonModel key={entity.id} entity={entity} snapshot={snapshot} />;
          case "raider":
            return <RaiderModel key={entity.id} entity={entity} snapshot={snapshot} />;
          case "projectile":
            return <ProjectileModel key={entity.id} entity={entity} snapshot={snapshot} />;
          case "loot":
            return <LootModel key={entity.id} entity={entity} snapshot={snapshot} />;
        }
      })}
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
