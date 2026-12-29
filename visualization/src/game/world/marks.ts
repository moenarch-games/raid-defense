import {
  AdditiveBlending,
  CanvasTexture,
  Matrix4,
  type Object3D,
  PlaneGeometry,
  ShaderMaterial,
  SRGBColorSpace,
} from "three";
import { Instances } from "./instances";

// What a player has to see at a glance, from far away and on a phone: discs under people (red
// under raiders), bars over what is damaged, and signs over what lacks something or is full.

const DISC_VERTEX = /* glsl */ `
attribute vec4 tint;
varying vec4 vTint;
varying vec2 vPlace;
void main() {
  vTint = tint;
  vPlace = uv * 2.0 - 1.0;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}`;

const SHADOW_FRAGMENT = /* glsl */ `
varying vec4 vTint;
varying vec2 vPlace;
void main() {
  float far = length(vPlace);
  if (far > 1.0) discard;
  // A soft shadow; a colored one has a clear rim.
  float colored = step(0.02, vTint.r);
  float rim = colored * smoothstep(0.66, 0.74, far) * (1.0 - smoothstep(0.92, 1.0, far));
  float soft = (1.0 - smoothstep(0.35, 1.0, far)) * 0.5;
  gl_FragColor = vec4(mix(vec3(0.02, 0.03, 0.04), vTint.rgb, max(rim, colored * 0.6)), max(soft, rim * 0.9) * vTint.a);
  #include <colorspace_fragment>
}`;

const LIGHT_FRAGMENT = /* glsl */ `
varying vec4 vTint;
varying vec2 vPlace;
void main() {
  float near = max(0.0, 1.0 - length(vPlace));
  gl_FragColor = vec4(vTint.rgb * near * near * vTint.a * 0.34, 1.0);
  #include <colorspace_fragment>
}`;

/** Discs on the ground: shadows and rings, or pools of light at night. */
export class Discs {
  private readonly layer: Instances;
  private readonly material: ShaderMaterial;
  private readonly shape = new PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  private readonly matrix = new Matrix4();

  constructor(parent: Object3D, kind: "shadow" | "light") {
    this.material = new ShaderMaterial({
      vertexShader: DISC_VERTEX,
      fragmentShader: kind === "shadow" ? SHADOW_FRAGMENT : LIGHT_FRAGMENT,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      ...(kind === "light" ? { blending: AdditiveBlending } : {}),
    });
    this.layer = new Instances(parent, this.shape, this.material, {
      values: { tint: 4 },
      renderOrder: kind === "light" ? 1 : 2,
    });
  }

  clear() {
    this.layer.clear();
  }

  add(
    x: number,
    z: number,
    radius: number,
    [r, g, b]: readonly [number, number, number],
    strength: number,
    y = 0.03,
  ) {
    const index = this.layer.add(this.matrix.makeScale(radius, 1, radius).setPosition(x, y, z));
    this.layer.values.tint.setXYZW(index, r, g, b, strength);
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

// ---- bars and signs

export type Sign = "ammunition" | "crew" | "full";
const SIGNS: readonly Sign[] = ["ammunition", "crew", "full"];
const SIGN_PIXELS = 96;

/** Draws the signs once: a round plate with a plain picture, readable at the size of a fingertip. */
function drawSigns() {
  const canvas = document.createElement("canvas");
  canvas.width = SIGN_PIXELS * SIGNS.length;
  canvas.height = SIGN_PIXELS;
  const pen = canvas.getContext("2d");
  if (!pen) return canvas;
  SIGNS.forEach((sign, index) => {
    pen.save();
    pen.translate((index + 0.5) * SIGN_PIXELS, SIGN_PIXELS / 2);
    pen.scale(SIGN_PIXELS / 96, SIGN_PIXELS / 96);
    pen.lineCap = "round";
    pen.lineJoin = "round";
    pen.fillStyle = sign === "full" ? "#2f6b3a" : "#b13a2a";
    pen.strokeStyle = "#fff6e0";
    pen.lineWidth = 6;
    pen.beginPath();
    pen.arc(0, 0, 40, 0, 2 * Math.PI);
    pen.fill();
    pen.stroke();
    pen.lineWidth = 8;
    pen.fillStyle = "#fff6e0";
    pen.beginPath();
    if (sign === "ammunition") {
      // An arrow, struck out.
      pen.moveTo(-17, 17);
      pen.lineTo(15, -15);
      pen.moveTo(2, -17);
      pen.lineTo(17, -17);
      pen.lineTo(17, -2);
      pen.stroke();
      pen.beginPath();
      pen.moveTo(-18, -14);
      pen.lineTo(18, 20);
      pen.stroke();
    } else if (sign === "crew") {
      // A person.
      pen.arc(0, -13, 11, 0, 2 * Math.PI);
      pen.fill();
      pen.beginPath();
      pen.moveTo(-20, 24);
      pen.quadraticCurveTo(-18, 2, 0, 2);
      pen.quadraticCurveTo(18, 2, 20, 24);
      pen.closePath();
      pen.fill();
    } else {
      // A tick over a full stack.
      pen.moveTo(-18, 1);
      pen.lineTo(-5, 15);
      pen.lineTo(19, -14);
      pen.stroke();
    }
    pen.restore();
  });
  return canvas;
}

const SIGN_VERTEX = /* glsl */ `
// Kind (0 a bar, then the signs) and how full a bar is.
attribute vec2 look;
attribute vec3 tint;
varying vec2 vUv;
varying vec2 vLook;
varying vec3 vTint;
void main() {
  vUv = uv;
  vLook = look;
  vTint = tint;
  vec4 center = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  // Far away they grow, so that they stay as large as a finger can point at.
  float grow = max(1.0, -center.z / 20.0);
  center.xy += position.xy * vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz)) * grow;
  gl_Position = projectionMatrix * center;
}`;

const SIGN_FRAGMENT = /* glsl */ `
uniform sampler2D signs;
varying vec2 vUv;
varying vec2 vLook;
varying vec3 vTint;
void main() {
  if (vLook.x < 0.5) {
    vec2 edge = min(vUv, 1.0 - vUv);
    if (edge.x < 0.04 || edge.y < 0.2) gl_FragColor = vec4(0.03, 0.035, 0.03, 0.92);
    else gl_FragColor = vec4((vUv.x - 0.04) / 0.92 < vLook.y ? vTint : vec3(0.09, 0.08, 0.07), 1.0);
  } else {
    gl_FragColor = texture2D(signs, vec2((vLook.x - 1.0 + vUv.x) / ${SIGNS.length.toFixed(1)}, vUv.y));
    if (gl_FragColor.a < 0.3) discard;
  }
  #include <colorspace_fragment>
}`;

const GOOD = [0.36, 0.6, 0.16] as const;
const WORN = [0.85, 0.5, 0.08] as const;
const BAD = [0.75, 0.09, 0.04] as const;

export class Signs {
  private readonly layer: Instances;
  private readonly picture: CanvasTexture;
  private readonly material: ShaderMaterial;
  private readonly shape = new PlaneGeometry(1, 1);
  private readonly matrix = new Matrix4();

  constructor(parent: Object3D) {
    this.picture = new CanvasTexture(drawSigns());
    this.picture.colorSpace = SRGBColorSpace;
    this.material = new ShaderMaterial({
      uniforms: { signs: { value: this.picture } },
      vertexShader: SIGN_VERTEX,
      fragmentShader: SIGN_FRAGMENT,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    this.layer = new Instances(parent, this.shape, this.material, {
      values: { look: 2, tint: 3 },
      renderOrder: 5,
    });
  }

  clear() {
    this.layer.clear();
  }

  bar(x: number, y: number, z: number, width: number, share: number) {
    const index = this.layer.add(this.matrix.makeScale(width, 0.1, 1).setPosition(x, y, z));
    this.layer.values.look.setXY(index, 0, share);
    const [r, g, b] = share < 0.35 ? BAD : share < 0.7 ? WORN : GOOD;
    this.layer.values.tint.setXYZ(index, r, g, b);
  }

  sign(sign: Sign, x: number, y: number, z: number, size = 0.42) {
    const index = this.layer.add(this.matrix.makeScale(size, size, 1).setPosition(x, y, z));
    this.layer.values.look.setXY(index, 1 + SIGNS.indexOf(sign), 0);
    this.layer.values.tint.setXYZ(index, 1, 1, 1);
  }

  commit() {
    this.layer.commit();
  }

  dispose() {
    this.layer.dispose();
    this.picture.dispose();
    this.shape.dispose();
    this.material.dispose();
  }
}
