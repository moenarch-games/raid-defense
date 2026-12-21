import { Clone, useGLTF } from "@react-three/drei";
import { Component, Suspense, type ReactNode } from "react";
import { FOREST_STAGES, type ForestStage, forestStageUrl } from "./forestAppearance";

// Renders one forest tile from asset-tooling's pinned `raid-forest` kit (#37). Clones share the
// cached geometry and materials, so every forest of a stage reuses one GPU resource set. While a
// stage loads, or when the kit was not staged (`bun run assets`), the caller's fallback is shown.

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

function ForestStageMesh({ stage }: { stage: ForestStage }) {
  const { scene } = useGLTF(forestStageUrl(stage));
  return <Clone object={scene} castShadow />;
}

export function ForestKitModel({
  stage,
  position,
  turn,
  fallback,
}: {
  stage: ForestStage;
  position: [number, number, number];
  turn: number;
  fallback: ReactNode;
}) {
  return (
    <KitBoundary fallback={fallback}>
      <Suspense fallback={fallback}>
        <group position={position} rotation={[0, turn, 0]}>
          <ForestStageMesh stage={stage} />
        </group>
      </Suspense>
    </KitBoundary>
  );
}

export function preloadForestKit() {
  for (const stage of FOREST_STAGES) useGLTF.preload(forestStageUrl(stage));
}
