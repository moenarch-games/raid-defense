import { useFrame } from "@react-three/fiber";
import { use, useEffect, useMemo } from "react";
import { Color, MeshLambertMaterial } from "three";
import type { CellView, SnapshotView } from "../../simulationTypes";
import type { PlacementChoice } from "../viewModel";
import { looksPlaceable, placementPieces, surroundings } from "./buildingLook";
import { loadPieceKit } from "./pieceKit";

// The building that the player is about to place, as it will look, over the tile it will stand
// on: green where it can stand, red where it cannot. The simulation has the last word.

const FREE = new Color("#8dff8a");
const TAKEN = new Color("#ff5a48");

type GhostProps = {
  placement: PlacementChoice;
  cell: CellView;
  snapshot: SnapshotView;
  position: [number, number];
};

export function PlacementGhost({ placement, cell, snapshot, position: [x, z] }: GhostProps) {
  const kit = use(loadPieceKit());
  const placeable = looksPlaceable(snapshot, placement, cell);
  const material = useMemo(() => {
    const ghost = new MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.86 });
    // The alpha of a piece says how much it glows, not that one sees through its windows.
    ghost.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace(
        "#include <color_vertex>",
        "#include <color_vertex>\nvColor.a = 1.0;",
      );
    };
    return ghost;
  }, []);
  useEffect(() => () => material.dispose(), [material]);
  material.color.set(placeable ? "#e6ffd8" : "#ff8c7c");
  material.emissive.copy(placeable ? FREE : TAKEN);
  // It breathes a little, so that nobody takes it for a building that stands.
  useFrame(({ clock }) => {
    material.emissiveIntensity = (placeable ? 0.1 : 0.2) + Math.sin(clock.elapsedTime * 4) * 0.05;
  });
  const parts = placementPieces(placement, cell, surroundings(snapshot));
  if (placement.kind === "tower") {
    const [hx, hy, hz] = kit.facts(`${placement.archetype}-1`).head ?? [0, 1, 0];
    const [tx, ty, tz] = kit.facts(`${placement.archetype}-head`).tilt ?? [0, 0.2, 0];
    const top = {
      arrow: "arrow-bow",
      cannon: "cannon-barrel",
      precision: "precision-bow",
      siege: "siege-arm",
    }[placement.archetype];
    parts.push(
      { piece: `${placement.archetype}-head`, at: [hx, hy, hz] },
      { piece: top, at: [hx + tx, hy + ty, hz + tz] },
    );
  }
  return (
    <group position={[x, 0, z]}>
      {parts.map(({ piece, at, yaw }) => (
        <mesh
          key={piece}
          position={at}
          rotation={[0, yaw ?? 0, 0]}
          geometry={kit.shape(piece)}
          material={material}
          raycast={() => undefined}
          dispose={null}
        />
      ))}
      <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => undefined}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial
          color={placeable ? "#a6ff6a" : "#ff3b22"}
          transparent
          opacity={0.6}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}
