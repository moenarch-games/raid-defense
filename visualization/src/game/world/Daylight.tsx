import { useFrame, useThree } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import { Color, type DirectionalLight, Fog, type HemisphereLight } from "three";
import { lampLight } from "./pieceKit";
import type { DayPart } from "./timeline";

// Light by the part of the day the simulation is in: a warm day to work in, a red dusk while the
// people run for shelter, a blue night for the raid. The night is dark enough for windows and
// fires to shine and light enough to see every raider.

type Light = {
  sky: string;
  ground: string;
  fill: number;
  sun: string;
  strength: number;
  air: string;
  lamps: number;
};

const LIGHTS: Record<DayPart, Light> = {
  day: {
    sky: "#f2f7ff",
    ground: "#b3ae98",
    fill: 2.1,
    sun: "#fff1d6",
    strength: 2.7,
    air: "#b9d3a6",
    lamps: 0,
  },
  dusk: {
    sky: "#f0d4d0",
    ground: "#96806f",
    fill: 1.6,
    sun: "#ffb380",
    strength: 2.2,
    air: "#a5847c",
    lamps: 0.5,
  },
  night: {
    sky: "#a9bdf5",
    ground: "#5a6290",
    fill: 1.95,
    sun: "#b9ccff",
    strength: 1.7,
    air: "#28345c",
    lamps: 1,
  },
};

/** Seconds in which the light changes from one part of the day to the next. */
const CHANGE_SECONDS = 1.6;
/** The sun stands still, so shadows need drawing only when a building changes. */
const SUN: [number, number, number] = [-11, 20, 13];
/** Half the width of the ground that gets shadows. */
const REACH = 21;

export function Daylight({ part }: { part: DayPart }) {
  const scene = useThree((state) => state.scene);
  const gl = useThree((state) => state.gl);
  const sun = useRef<DirectionalLight>(null);
  const sky = useRef<HemisphereLight>(null);
  const wanted = useMemo(
    () => ({
      sky: new Color(LIGHTS[part].sky),
      ground: new Color(LIGHTS[part].ground),
      sun: new Color(LIGHTS[part].sun),
      air: new Color(LIGHTS[part].air),
      fill: LIGHTS[part].fill,
      strength: LIGHTS[part].strength,
      lamps: LIGHTS[part].lamps,
    }),
    [part],
  );
  const lit = useRef(false);

  useLayoutEffect(() => {
    scene.background = new Color();
    scene.fog = new Fog("#000000", 34, 68);
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    return () => {
      scene.background = null;
      scene.fog = null;
      lampLight.value = 0;
    };
  }, [scene, gl]);

  useFrame((_, seconds) => {
    if (!sun.current || !sky.current) return;
    // The first frame starts in the right light; later the light glides.
    const step = lit.current ? 1 - Math.exp((-seconds * 3) / CHANGE_SECONDS) : 1;
    lit.current = true;
    sun.current.color.lerp(wanted.sun, step);
    sun.current.intensity += (wanted.strength - sun.current.intensity) * step;
    sky.current.color.lerp(wanted.sky, step);
    sky.current.groundColor.lerp(wanted.ground, step);
    sky.current.intensity += (wanted.fill - sky.current.intensity) * step;
    (scene.background as Color).lerp(wanted.air, step);
    (scene.fog as Fog).color.copy(scene.background as Color);
    lampLight.value += (wanted.lamps - lampLight.value) * step;
  });

  return (
    <>
      <hemisphereLight ref={sky} />
      <directionalLight
        ref={sun}
        position={SUN}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0006}
        shadow-normalBias={0.03}
        shadow-camera-left={-REACH}
        shadow-camera-right={REACH}
        shadow-camera-top={REACH}
        shadow-camera-bottom={-REACH}
        shadow-camera-near={2}
        shadow-camera-far={60}
      />
    </>
  );
}
