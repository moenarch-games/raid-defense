// Takes the portraits of the buildings for their build buttons: /e2e/harness/portrait.html
//
// Every building stands alone before nothing, in the light and the colors of the game's day. The
// page offers them as `window.portraits`, a picture as a data address by name; `bun run pictures`
// saves them.

import {
  Box3,
  CircleGeometry,
  type BufferGeometry,
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  NeutralToneMapping,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from "three";
import { loadPieceKit, type PieceKit } from "../../src/game/world/pieceKit";

const SIZE = 224;
/** Drawn this much larger and then made smaller, for clean edges. */
const FINER = 2;

const TOPS = { arrow: "arrow-bow", cannon: "cannon-barrel", precision: "precision-bow", siege: "siege-arm" } as const;

const PORTRAITS: Record<string, string[]> = {
  sawmill: ["sawmill", "saw-blade"],
  storage_house: ["storage"],
  house: ["house"],
  workshop: ["workshop", "grindstone"],
  outpost: ["outpost"],
  gate: ["gate"],
  road: ["road-cross"],
  arrow: ["arrow-2"],
  cannon: ["cannon-2"],
  precision: ["precision-2"],
  siege: ["siege-2"],
};

function assemble(kit: PieceKit, name: string, pieces: string[], material: MeshLambertMaterial) {
  const group = new Group();
  const add = (piece: string, at: readonly number[] = [0, 0, 0]) => {
    const mesh = new Mesh<BufferGeometry>(kit.shape(piece), material);
    mesh.position.set(at[0], at[1], at[2]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  const [body, part] = pieces;
  const facts = kit.facts(body);
  add(body);
  if (name === "gate") {
    const [left, right] = facts.hinges ?? [];
    add("gate-leaf", left).rotation.y = -0.5;
    add("gate-leaf", right).rotation.y = Math.PI + 0.5;
  }
  if (name === "road") {
    // The path itself is painted into the ground of the game.
    const earth = new Mesh(new CircleGeometry(0.56, 40).rotateX(-Math.PI / 2), new MeshLambertMaterial({ color: "#a98f68" }));
    earth.receiveShadow = true;
    group.add(earth);
  }
  if (part === "saw-blade") add(part, facts.blade);
  if (part === "grindstone") add(part, facts.wheel);
  const stock = name === "storage_house" ? "bundle" : name === "sawmill" ? "log" : null;
  if (stock) for (const at of (facts.slots ?? []).slice(0, 9)) add(stock, at);
  if (name in TOPS) {
    const archetype = name as keyof typeof TOPS;
    const [hx, hy, hz] = facts.head ?? [0, 1, 0];
    const turn = new Matrix4().makeRotationY(0.5).setPosition(hx, hy, hz);
    const head = `${archetype}-head`;
    const [tx, ty, tz] = kit.facts(head).tilt ?? [0, 0.2, 0];
    for (const [piece, at] of [
      [head, [0, 0, 0]],
      [TOPS[archetype], [tx, ty, tz]],
    ] as const) {
      const mesh = add(piece);
      mesh.matrixAutoUpdate = false;
      mesh.matrix.copy(turn).multiply(new Matrix4().makeTranslation(at[0], at[1], at[2]));
    }
    if (archetype === "precision") {
      const { arm = [0.09, 0.02, 0.36] } = kit.facts("precision-bow");
      for (const side of [1, -1]) {
        const mesh = add("precision-arm");
        mesh.matrixAutoUpdate = false;
        mesh.matrix
          .copy(turn)
          .multiply(new Matrix4().makeTranslation(tx + arm[0] * side, ty + arm[1], tz + arm[2]))
          .multiply(new Matrix4().makeRotationZ(side < 0 ? Math.PI : 0));
      }
    }
  }
  return group;
}

async function take() {
  const kit = await loadPieceKit();
  const renderer = new WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(SIZE * FINER, SIZE * FINER);
  renderer.toneMapping = NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  const material = new MeshLambertMaterial({ vertexColors: true });
  // The alpha of a piece says how much it glows, not that one sees through its windows.
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace("#include <color_vertex>", "#include <color_vertex>\nvColor.a = 1.0;");
  };
  const portraits: Record<string, string> = {};
  for (const [name, pieces] of Object.entries(PORTRAITS)) {
    const scene = new Scene();
    const group = assemble(kit, name, pieces, material);
    scene.add(group, new HemisphereLight(new Color("#cfe4ff"), new Color("#9a9468"), 1.7));
    const sun = new DirectionalLight(new Color("#ffe6b8"), 4.2);
    sun.position.set(-3, 4.2, 3.4);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.normalBias = 0.01;
    Object.assign(sun.shadow.camera, { left: -1.3, right: 1.3, top: 1.6, bottom: -1.3 });
    scene.add(sun);
    group.updateMatrixWorld(true);
    const box = new Box3().setFromObject(group);
    const middle = box.getCenter(new Vector3());
    const camera = new PerspectiveCamera(24, 1, 0.1, 50);
    const away = new Vector3(0.62, 0.62, 1).normalize();
    const radius = box.getSize(new Vector3()).length() / 2;
    camera.position.copy(middle).addScaledVector(away, (radius * (name === "road" ? 0.86 : 0.94)) / Math.sin((12 * Math.PI) / 180));
    camera.lookAt(middle);
    renderer.render(scene, camera);
    const picture = document.createElement("canvas");
    picture.width = SIZE;
    picture.height = SIZE;
    const pen = picture.getContext("2d");
    if (!pen) throw new Error("no 2D context");
    pen.imageSmoothingQuality = "high";
    pen.drawImage(renderer.domElement, 0, 0, SIZE, SIZE);
    portraits[name] = picture.toDataURL("image/webp", 0.88);
  }
  Object.assign(window, { portraits });
}

take().catch((error: unknown) => Object.assign(window, { portraits: { error: String(error) } }));
