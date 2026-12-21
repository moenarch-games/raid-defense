import { useGLTF } from "@react-three/drei";
import { Component, Suspense, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { type InstancedMesh, Matrix4, type Mesh, type Object3D } from "three";
import { FOREST_STAGES, type ForestStage, forestStageUrl } from "./forestAppearance";

// Renders every forest tile from asset-tooling's pinned `raid-forest` kit (#37). Each stage
// primitive is one InstancedMesh shared by all forests in that stage, so the forest draw count is
// bounded by the kit (stages × materials), not by the number of tiles: the simulation clock runs
// on the main thread, and per-tile draws slowed it on software-GL runners. Forest tiles cast no
// shadow for the same reason (the shadow pass doubled their cost). While the kit loads,
// or when it was not staged (`bun run assets`), the caller's fallback is shown.

export type ForestTile = {
  id: number;
  stage: ForestStage;
  position: [number, number, number];
  turn: number;
};

class KitBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

// One stable array: the loader cache keys on it, so a fresh array per render would never resolve.
const STAGE_URLS = FOREST_STAGES.map((stage) => forestStageUrl(stage));

type StagePart = { mesh: Mesh; local: Matrix4 };

function stageParts(scene: Object3D): StagePart[] {
  scene.updateMatrixWorld(true);
  const parts: StagePart[] = [];
  scene.traverse((object) => {
    const mesh = object as Mesh;
    if (mesh.isMesh) parts.push({ mesh, local: mesh.matrixWorld.clone() });
  });
  return parts;
}

function StagePartInstances({
  part,
  tiles,
  capacity,
}: {
  part: StagePart;
  tiles: ForestTile[];
  capacity: number;
}) {
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const instances = ref.current;
    if (!instances) return;
    const tile = new Matrix4();
    const turn = new Matrix4();
    tiles.forEach((entry, index) => {
      tile.makeTranslation(...entry.position).multiply(turn.makeRotationY(entry.turn));
      instances.setMatrixAt(index, tile.multiply(part.local));
    });
    instances.count = tiles.length;
    instances.instanceMatrix.needsUpdate = true;
    instances.computeBoundingSphere();
  }, [part, tiles]);
  return (
    <instancedMesh
      ref={ref}
      args={[part.mesh.geometry, part.mesh.material, capacity]}
      frustumCulled={false}
    />
  );
}

function ForestKitInstances({ tiles }: { tiles: ForestTile[] }) {
  const gltfs = useGLTF(STAGE_URLS);
  const parts = useMemo(() => gltfs.map((gltf) => stageParts(gltf.scene)), [gltfs]);
  const capacity = Math.max(1, tiles.length);
  return (
    <>
      {FOREST_STAGES.map((stage, stageIndex) => {
        const stageTiles = tiles.filter((tile) => tile.stage === stage);
        if (stageTiles.length === 0) return null;
        return parts[stageIndex].map((part, partIndex) => (
          <StagePartInstances
            key={`${stage}:${partIndex}:${capacity}`}
            part={part}
            tiles={stageTiles}
            capacity={capacity}
          />
        ));
      })}
    </>
  );
}

export function ForestKitLayer({ tiles, fallback }: { tiles: ForestTile[]; fallback: ReactNode }) {
  return (
    <KitBoundary fallback={fallback}>
      <Suspense fallback={fallback}>
        <ForestKitInstances tiles={tiles} />
      </Suspense>
    </KitBoundary>
  );
}

export function preloadForestKit() {
  useGLTF.preload(STAGE_URLS);
}
