import { useLayoutEffect, useRef } from "react";
import { Color, Euler, type InstancedMesh, Matrix4, Quaternion, Vector3 } from "three";

// The rocks that give an authored map its shape. A ridge has dozens of them, so they share one
// InstancedMesh, and like the forests they cast no shadow.

const SHADES = ["#6d6f66", "#7a7a6e", "#5f625c"];

export type RockTile = { id: number; position: [number, number] };

export function Rocks({ tiles }: { tiles: RockTile[] }) {
  const mesh = useRef<InstancedMesh>(null);
  const signature = tiles.map(({ position }) => position.join(":")).join(" ");

  useLayoutEffect(() => {
    const rocks = mesh.current;
    if (!rocks) return;
    const matrix = new Matrix4();
    const color = new Color();
    tiles.forEach(({ position: [x, z] }, index) => {
      // Size and turn differ from tile to tile, but are the same in every run.
      const variety = Math.abs(Math.round(x * 7 + z * 13));
      const height = 0.55 + (variety % 5) * 0.09;
      matrix.compose(
        new Vector3(x, height * 0.55, z),
        new Quaternion().setFromEuler(new Euler(0.2 * (variety % 3), variety * 0.9, 0)),
        new Vector3(0.52, height, 0.52),
      );
      rocks.setMatrixAt(index, matrix);
      rocks.setColorAt(index, color.set(SHADES[variety % SHADES.length]));
    });
    rocks.instanceMatrix.needsUpdate = true;
    if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
    rocks.computeBoundingSphere();
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- rocks never move within a game
  }, [signature]);

  if (tiles.length === 0) return null;
  return (
    <instancedMesh
      key={tiles.length}
      ref={mesh}
      args={[undefined, undefined, tiles.length]}
      raycast={() => undefined}
      receiveShadow
    >
      <dodecahedronGeometry args={[1, 0]} />
      <meshStandardMaterial roughness={0.95} flatShading />
    </instancedMesh>
  );
}
