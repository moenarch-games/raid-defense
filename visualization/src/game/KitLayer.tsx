import { useGLTF } from "@react-three/drei";
import { Component, Suspense, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { useThree } from "@react-three/fiber";
import { type InstancedMesh, Matrix4, type Mesh, type Object3D } from "three";

// Draws scenery tiles from asset-tooling's pinned kits (#37), such as forests and rocks. Each
// primitive of a model is one InstancedMesh shared by all tiles that show the model, so the draw
// count is bounded by the kit, not by the number of tiles: the simulation clock runs on the main
// thread, and per-tile draws slowed it on software-GL runners. The shadow map is drawn only when a
// tile or a building changes, not in every frame. While a kit loads, or when it was not staged
// (`bun run assets`), the caller's fallback is shown.

export type KitTile = {
  id: number;
  /** One of the layer's `urls`. */
  url: string;
  position: [number, number, number];
  turn: number;
  scale?: number;
};

export class KitBoundary extends Component<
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

type ModelPart = { mesh: Mesh; local: Matrix4 };

function modelParts(scene: Object3D): ModelPart[] {
  scene.updateMatrixWorld(true);
  const parts: ModelPart[] = [];
  scene.traverse((object) => {
    const mesh = object as Mesh;
    if (mesh.isMesh) parts.push({ mesh, local: mesh.matrixWorld.clone() });
  });
  return parts;
}

function PartInstances({
  part,
  tiles,
  capacity,
}: {
  part: ModelPart;
  tiles: KitTile[];
  capacity: number;
}) {
  const ref = useRef<InstancedMesh>(null);
  const gl = useThree((state) => state.gl);
  useLayoutEffect(() => {
    const instances = ref.current;
    if (!instances) return;
    const tile = new Matrix4();
    const other = new Matrix4();
    tiles.forEach((entry, index) => {
      const scale = entry.scale ?? 1;
      tile
        .makeTranslation(...entry.position)
        .multiply(other.makeRotationY(entry.turn))
        .multiply(other.makeScale(scale, scale, scale));
      instances.setMatrixAt(index, tile.multiply(part.local));
    });
    instances.count = tiles.length;
    instances.instanceMatrix.needsUpdate = true;
    instances.computeBoundingSphere();
    gl.shadowMap.needsUpdate = true;
  }, [gl, part, tiles]);
  return (
    <instancedMesh
      ref={ref}
      args={[part.mesh.geometry, part.mesh.material, capacity]}
      frustumCulled={false}
      castShadow
    />
  );
}

function KitInstances({ urls, tiles }: { urls: string[]; tiles: KitTile[] }) {
  const gltfs = useGLTF(urls);
  const models = useMemo(() => gltfs.map((gltf) => modelParts(gltf.scene)), [gltfs]);
  const capacity = Math.max(1, tiles.length);
  return urls.map((url, index) => {
    const shown = tiles.filter((tile) => tile.url === url);
    if (shown.length === 0) return null;
    return models[index].map((part, partIndex) => (
      <PartInstances
        key={`${url}:${partIndex}:${capacity}`}
        part={part}
        tiles={shown}
        capacity={capacity}
      />
    ));
  });
}

/**
 * `urls` must be one stable array: the loader cache keys on it, so a fresh array per render would
 * never resolve.
 */
export function KitLayer({
  urls,
  tiles,
  fallback,
}: {
  urls: string[];
  tiles: KitTile[];
  fallback: ReactNode;
}) {
  const signature = tiles
    .map((tile) => `${tile.id}:${tile.url}:${tile.position.join(",")}`)
    .join("|");
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- the signature captures every tile field
  const stableTiles = useMemo(() => tiles, [signature]);
  return (
    <KitBoundary fallback={fallback}>
      <Suspense fallback={fallback}>
        <KitInstances urls={urls} tiles={stableTiles} />
      </Suspense>
    </KitBoundary>
  );
}
