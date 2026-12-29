import { useLoader, useThree } from "@react-three/fiber";
import { Suspense } from "react";
import { type MeshStandardMaterial, RepeatWrapping, Vector2 } from "three";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import ground from "../../assets/surface-detail.pin.json" with { type: "json" };
import { KitBoundary } from "./KitLayer";
import { kitUrl } from "./kitUrl";

// The ground of the battlefield: soil relief from asset-tooling's pinned `surface-detail` kit over
// the plain tile colors, which keep saying what a tile is. The relief runs on across tiles, so the
// grid does not look stamped. Without the kit the tiles stay smooth.

const URL = kitUrl(ground.release, ground.files[0]);
/** Tiles that one repeat of the relief covers. It is far larger than life, for the far camera. */
const REPEAT_TILES = 3;
const STRENGTH = new Vector2(1.1, 1.1);

/** Take the place in the relief from the world instead of from each tile's own corners. */
const continueAcrossTiles: MeshStandardMaterial["onBeforeCompile"] = (shader) => {
  shader.vertexShader = shader.vertexShader.replace(
    "#include <uv_vertex>",
    `#include <uv_vertex>
    vNormalMapUv = (instanceMatrix * vec4(position, 1.0)).xz / ${REPEAT_TILES.toFixed(1)};`,
  );
};

function SoilMaterial() {
  const gl = useThree((state) => state.gl);
  const relief = useLoader(KTX2Loader, URL, (loader) => {
    loader.detectSupport(gl);
  });
  relief.wrapS = RepeatWrapping;
  relief.wrapT = RepeatWrapping;
  return (
    <meshStandardMaterial
      roughness={0.92}
      normalMap={relief}
      normalScale={STRENGTH}
      onBeforeCompile={continueAcrossTiles}
    />
  );
}

export function GroundMaterial() {
  const smooth = <meshStandardMaterial roughness={0.92} />;
  return (
    <KitBoundary fallback={smooth}>
      <Suspense fallback={smooth}>
        <SoilMaterial />
      </Suspense>
    </KitBoundary>
  );
}
