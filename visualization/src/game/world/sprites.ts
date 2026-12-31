import {
  AdditiveBlending,
  type Blending,
  Matrix4,
  NormalBlending,
  type Object3D,
  PlaneGeometry,
  ShaderMaterial,
} from "three";
import { air, noiseTexture } from "../land/air";
import { Instances } from "./instances";

// Soft round pictures that always face the player: clouds of smoke and the halos of lamps. Each
// kind is one draw call.

const VERTEX = /* glsl */ `
attribute vec4 tint;
attribute float turn;
varying vec4 vTint;
varying vec2 vPlace;
varying float vTurn;
void main() {
  vTint = tint;
  vTurn = turn;
  vPlace = uv * 2.0 - 1.0;
  vec4 center = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  center.xy += position.xy * length(instanceMatrix[0].xyz);
  gl_Position = projectionMatrix * center;
}`;

/** Smoke: billows that the noise frays, light on top and darker below. */
const SMOKE = /* glsl */ `
uniform sampler2D noise;
varying vec4 vTint;
varying vec2 vPlace;
varying float vTurn;
void main() {
  float c = cos(vTurn), s = sin(vTurn);
  vec2 at = mat2(c, s, -s, c) * vPlace;
  float billow = texture2D(noise, at * 0.11 + vTurn * 0.37).g;
  float edge = 1.0 - length(vPlace) - (billow - 0.45) * 0.75;
  float body = smoothstep(0.02, 0.5, edge);
  float light = 0.78 + 0.3 * smoothstep(-0.7, 0.8, vPlace.y + (billow - 0.5));
  gl_FragColor = vec4(vTint.rgb * light, body * vTint.a);
  if (gl_FragColor.a < 0.01) discard;
  #include <colorspace_fragment>
}`;

const HALO = /* glsl */ `
varying vec4 vTint;
varying vec2 vPlace;
void main() {
  float near = max(0.0, 1.0 - length(vPlace));
  gl_FragColor = vec4(vTint.rgb * (near * near * near * 0.8 + pow(near, 9.0) * 1.2) * vTint.a, 1.0);
  #include <colorspace_fragment>
}`;

const KINDS: Record<"smoke" | "halo", { fragment: string; blending: Blending; order: number }> = {
  smoke: { fragment: SMOKE, blending: NormalBlending, order: 3 },
  halo: { fragment: HALO, blending: AdditiveBlending, order: 4 },
};

export class Sprites {
  private readonly layer: Instances;
  private readonly material: ShaderMaterial;
  private readonly shape = new PlaneGeometry(2, 2);
  private readonly matrix = new Matrix4();

  constructor(parent: Object3D, kind: keyof typeof KINDS) {
    noiseTexture();
    const { fragment, blending, order } = KINDS[kind];
    this.material = new ShaderMaterial({
      uniforms: { noise: air.noise },
      vertexShader: VERTEX,
      fragmentShader: fragment,
      transparent: true,
      depthWrite: false,
      blending,
    });
    this.layer = new Instances(parent, this.shape, this.material, {
      values: { tint: 4, turn: 1 },
      renderOrder: order,
    });
  }

  clear() {
    this.layer.clear();
  }

  add(x: number, y: number, z: number, radius: number, [r, g, b]: readonly [number, number, number], strength: number, turn = 0) {
    const index = this.layer.add(this.matrix.makeScale(radius, radius, radius).setPosition(x, y, z));
    this.layer.values.tint.setXYZW(index, r, g, b, strength);
    this.layer.values.turn.setX(index, turn);
  }

  commit() {
    this.layer.commit();
  }

  dispose() {
    this.layer.dispose();
    this.shape.dispose();
    this.material.dispose();
  }
}
