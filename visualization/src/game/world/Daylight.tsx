import { useFrame, useThree } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import { Color, type DirectionalLight, Fog, type HemisphereLight } from "three";
import { air } from "../land/air";
import type { DayPart } from "./timeline";

// Light by the part of the day the simulation is in: a warm morning to work in, a red dusk while
// the people run for shelter, a blue night under the moon for the raid. The night is dark enough
// for windows and fires to shine and light enough to see every raider.

type Light = {
  /** Light from above and from the ground, and how much of it. */
  sky: string;
  ground: string;
  fill: number;
  sun: string;
  strength: number;
  horizon: string;
  zenith: string;
  glow: string;
  rim: string;
  clouds: number;
  stars: number;
  lamps: number;
  /** How far colors fade. */
  dusk: number;
};

const LIGHTS: Record<DayPart, Light> = {
  day: {
    sky: "#cfe4ff",
    ground: "#9a9468",
    fill: 1.55,
    sun: "#ffe6b8",
    strength: 4.1,
    horizon: "#d3e2e6",
    zenith: "#5b9bd6",
    glow: "#ffe2a6",
    rim: "#d6e8ff",
    clouds: 0.26,
    stars: 0,
    lamps: 0,
    dusk: 0,
  },
  dusk: {
    sky: "#d9b9d6",
    ground: "#8f6a56",
    fill: 1.35,
    sun: "#ff9a58",
    strength: 3.6,
    horizon: "#f0b490",
    zenith: "#6a6aa8",
    glow: "#ff9a55",
    rim: "#ffc9a0",
    clouds: 0.2,
    stars: 0.15,
    lamps: 0.6,
    dusk: 0.08,
  },
  night: {
    sky: "#8ba6ea",
    ground: "#45507c",
    fill: 1.85,
    sun: "#a9c3ff",
    strength: 2.3,
    horizon: "#33477a",
    zenith: "#101a3c",
    glow: "#7f9be0",
    rim: "#9db8ff",
    clouds: 0.22,
    stars: 1,
    lamps: 1,
    dusk: 0.5,
  },
};

/** The colors of the sky, which the water and the haze over the mountains take on as well. */
export const sky = {
  horizon: { value: new Color() },
  zenith: { value: new Color() },
  glow: { value: new Color() },
  stars: { value: 0 },
};

/** Seconds in which the light changes from one part of the day to the next. */
const CHANGE_SECONDS = 1.6;
/** The sun stands still, so shadows need drawing only when a building changes. */
const SUN: [number, number, number] = [-17, 19, 13];
/** Half the width of the ground that gets shadows. */
const REACH = 22;

type DaylightProps = {
  part: DayPart;
  /** No wind for players who want less motion. */
  calm: boolean;
  /** Points of the shadow map along each side. */
  shadows: number;
};

export function Daylight({ part, calm, shadows }: DaylightProps) {
  const scene = useThree((state) => state.scene);
  const gl = useThree((state) => state.gl);
  const sun = useRef<DirectionalLight>(null);
  const above = useRef<HemisphereLight>(null);
  const wanted = useMemo(() => {
    const light = LIGHTS[part];
    const color = (key: "sky" | "ground" | "sun" | "horizon" | "zenith" | "glow" | "rim") => new Color(light[key]);
    return {
      ...light,
      sky: color("sky"),
      ground: color("ground"),
      sun: color("sun"),
      horizon: color("horizon"),
      zenith: color("zenith"),
      glow: color("glow"),
      rim: color("rim"),
    };
  }, [part]);
  const lit = useRef(false);

  useLayoutEffect(() => {
    scene.fog = new Fog("#000000", 36, 128);
    air.sun.value.set(...SUN).normalize();
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    return () => {
      scene.fog = null;
      air.lampLight.value = 0;
      air.dusk.value = 0;
    };
  }, [scene, gl]);

  useLayoutEffect(() => {
    gl.shadowMap.needsUpdate = true;
  }, [gl, shadows]);

  useFrame((_, seconds) => {
    if (!calm) air.wind.value += Math.min(0.1, seconds);
    if (!sun.current || !above.current) return;
    // The first frame starts in the right light; later the light glides.
    const step = lit.current ? 1 - Math.exp((-seconds * 3) / CHANGE_SECONDS) : 1;
    lit.current = true;
    const glide = (now: { value: number }, goal: number) => {
      now.value += (goal - now.value) * step;
    };
    sun.current.color.lerp(wanted.sun, step);
    sun.current.intensity += (wanted.strength - sun.current.intensity) * step;
    above.current.color.lerp(wanted.sky, step);
    above.current.groundColor.lerp(wanted.ground, step);
    above.current.intensity += (wanted.fill - above.current.intensity) * step;
    sky.horizon.value.lerp(wanted.horizon, step);
    sky.zenith.value.lerp(wanted.zenith, step);
    sky.glow.value.lerp(wanted.glow, step);
    air.rim.value.lerp(wanted.rim, step);
    (scene.fog as Fog).color.copy(sky.horizon.value);
    glide(sky.stars, wanted.stars);
    glide(air.clouds, wanted.clouds);
    glide(air.lampLight, wanted.lamps);
    glide(air.dusk, wanted.dusk);
  });

  return (
    <>
      <hemisphereLight ref={above} />
      <directionalLight
        ref={sun}
        position={SUN}
        castShadow
        key={shadows}
        shadow-mapSize={[shadows, shadows]}
        shadow-bias={-0.0006}
        shadow-normalBias={0.025}
        shadow-camera-left={-REACH}
        shadow-camera-right={REACH}
        shadow-camera-top={REACH}
        shadow-camera-bottom={-REACH}
        shadow-camera-near={2}
        shadow-camera-far={70}
      />
    </>
  );
}
