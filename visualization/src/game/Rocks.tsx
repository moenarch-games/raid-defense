import rocks from "../../assets/zoo-scenery.pin.json" with { type: "json" };
import { KitLayer, type KitTile } from "./KitLayer";
import { kitUrl } from "./kitUrl";

// The rocks that give an authored map its shape, from the scenery kit whose trees set the style
// of the forests. Which rock stands on a tile follows from the tile alone, so it never changes.

const URLS = rocks.files.map((file) => kitUrl(rocks.release, file));

export type RockTile = { id: number; cell: { x: number; z: number }; position: [number, number] };

export function rockTile({ id, cell, position: [x, z] }: RockTile): KitTile {
  const variety = cell.x * 7 + cell.z * 13;
  return {
    id,
    url: URLS[variety % URLS.length],
    position: [x, 0, z],
    turn: variety * 0.9,
    scale: 1.3 + (variety % 4) * 0.08,
  };
}

export function Rocks({ rocks: tiles }: { rocks: RockTile[] }) {
  if (tiles.length === 0) return null;
  return (
    <KitLayer
      urls={URLS}
      tiles={tiles.map(rockTile)}
      fallback={tiles.map(({ id, position: [x, z] }) => (
        <mesh key={id} position={[x, 0.3, z]} raycast={() => undefined}>
          <dodecahedronGeometry args={[0.5, 0]} />
          <meshStandardMaterial color="#6d6f66" roughness={0.95} flatShading />
        </mesh>
      ))}
    />
  );
}
