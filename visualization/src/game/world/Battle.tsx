import { useFrame, useThree } from "@react-three/fiber";
import { type ReactNode, use, useEffect, useLayoutEffect, useMemo, useState } from "react";
import type { PerspectiveCamera } from "three";
import type { SnapshotView } from "../../simulationTypes";
import { air } from "../land/air";
import type { GroundPaint } from "../land/groundPaint";
import { TICK_INTERVAL_MS } from "../viewModel";
import { BattleView, type BattleWorld } from "./battleView";
import { loadPeopleKit } from "./peopleKit";
import { loadPieceKit } from "./pieceKit";

// Puts the living battlefield into the scene: hands it every new snapshot and draws it each frame.
// The caller wraps it in a Suspense with a plain stand-in for the time the settlement kit loads.
// The people's files are larger, so a second stand-in shows them until they are here.

type BattleProps = {
  snapshot: SnapshotView;
  position: BattleWorld["position"];
  paint: GroundPaint;
  /** No smoke or dust, for players who want less motion. */
  calm: boolean;
  /** How far away people keep their nearer model; less on weak devices. */
  detail: number;
  plainPeople: ReactNode;
};

export function Battle({ snapshot, position, paint, calm, detail, plainPeople }: BattleProps) {
  const kit = use(loadPieceKit());
  const scene = useThree((state) => state.scene);
  const gl = useThree((state) => state.gl);
  const [populated, setPopulated] = useState(false);
  const view = useMemo(() => new BattleView(kit, { position, paint }, TICK_INTERVAL_MS), [kit, position, paint]);

  useEffect(() => {
    scene.add(view.root);
    // A frame may have drawn the shadows already, without what just came.
    view.shadowsChanged = true;
    let gone = false;
    let release = () => {};
    loadPeopleKit(gl)
      .then((people) => {
        if (gone) {
          people.dispose();
          return;
        }
        view.populate(people);
        release = people.dispose;
        setPopulated(true);
        // Evidence for tests that wait until everything is here; nothing reads it back.
        gl.domElement.dataset.people = "ready";
      })
      .catch((error: unknown) => {
        // The game goes on with plain figures.
        console.error("The people of the settlement could not be loaded", error);
      });
    return () => {
      gone = true;
      view.dispose();
      release();
      setPopulated(false);
    };
  }, [scene, gl, view]);

  useLayoutEffect(() => {
    view.show(snapshot);
  }, [view, snapshot]);

  useFrame(({ camera }, seconds) => {
    view.calm = calm;
    view.frame(seconds, air.lampLight.value, camera as PerspectiveCamera, detail);
    if (view.shadowsChanged) {
      view.shadowsChanged = false;
      gl.shadowMap.needsUpdate = true;
    }
  });

  return populated ? null : plainPeople;
}
