import { useLoader, useThree } from "@react-three/fiber";
import { Suspense } from "react";
import { type MeshStandardMaterial, RepeatWrapping, Vector2 } from "three";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import ground from "../../assets/surface-detail.pin.json" with { type: "json" };
import { KitBoundary } from "./KitLayer";
import { kitUrl } from "./kitUrl";

// The ground of the battlefield: soil relief from asset-tooling's pinned `surface-detail` kit over
// the plain tile colors, which keep saying what a tile is. The relief runs on across tiles, so the
// ground does not look stamped; a fine line keeps the tiles apart for building. Without the kit
// the tiles stay smooth.

const URL = kitUrl(ground.release, ground.files[0]);
/** Tiles that one repeat of the relief covers. It is far larger than life, for the far camera. */
const REPEAT_TILES = 3;
const STRENGTH = new Vector2(0.42, 0.42);

/** Draws the line between tiles, wider on screen the nearer the camera is but never coarse. */
const withTileLines: MeshStandardMaterial["onBeforeCompile"] = (shader) => {
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nvarying vec2 vTile;")
    .replace("#include <begin_vertex>", "#include <begin_vertex>\nvTile = position.xz;");
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", "#include <common>\nvarying vec2 vTile;")
    .replace(
      "#include <color_fragment>",
      `#include <color_fragment>
      vec2 fromEdge = 0.5 - abs(vTile);
      float edge = min(fromEdge.x, fromEdge.y);
      float soft = fwidth(edge) + 0.004;
      diffuseColor.rgb *= 1.0 - 0.17 * (1.0 - smoothstep(0.012, 0.012 + soft, edge));`,
    );
};

/** Also takes the place in the relief from the world instead of from each tile's own corners. */
const withRelief: MeshStandardMaterial["onBeforeCompile"] = (shader, renderer) => {
  withTileLines(shader, renderer);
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
      roughness={0.95}
      normalMap={relief}
      normalScale={STRENGTH}
      onBeforeCompile={withRelief}
    />
  );
}

export function GroundMaterial() {
  const smooth = <meshStandardMaterial roughness={0.95} onBeforeCompile={withTileLines} />;
  return (
    <KitBoundary fallback={smooth}>
      <Suspense fallback={smooth}>
        <SoilMaterial />
      </Suspense>
    </KitBoundary>
  );
}
