// Builds a kit of pieces: one Blender recipe that lays any number of things with raid_shapes.py, painted into their vertices, each a
// node of its own in one GLB. raid-settlement.ts and raid-nature.ts are such kits; another one is another recipe and one call.
// One external.blender.script@1 run writes the pieces, checked through scene.import.gltf@2. They are exported as a gltf-resources-v1
// bundle with the descriptor attached, packed to <directory>/<name>.tar, and written once more as the single meshopt file a browser
// game downloads.
import path from "node:path";
import { mkdir, writeFile } from "node:fs/promises";
import { ALL_EXTENSIONS, Logger, MeshoptDecoder, MeshoptEncoder, NodeIO, meshopt, weld } from "asset-tooling/gltf.ts";
import { GLTF_RESOURCES_BUNDLE_PROFILE } from "asset-tooling/asset-bundle.ts";
import { resolveAssetObject, storeAssetObject } from "asset-tooling/asset-store.ts";
import { readKitRecipe } from "asset-tooling/game-kit.ts";
import { blenderScriptSpec } from "asset-tooling/blender-script-spec.ts";
import { canonicalJson } from "asset-tooling/canonical.ts";
import { buildKitPart, exportKitBundle } from "asset-tooling/kit-bundle.ts";

/** What a kit may cost: materials, megabytes of textures on the graphics card, and of the bundle before it is packed for a browser. */
export const PIECES_BUDGET = { materials: 1, textureMemoryMB: 0, downloadMB: 16 };
const RECIPES = path.join(import.meta.dirname, "recipes");
const SHAPES = "raid_shapes.py";

/** What the recipe says of a piece: its size, and the numbers a game needs, such as where a turret turns. */
export type Piece = { triangles: number; bounds: { min: number[]; max: number[] } } & Record<string, unknown>;

export type PiecesKit = {
  /** The name of the kit, in the keys, the files and the folder. */
  name: string;
  /** The recipe in kits/recipes. */
  script: string;
  /** What the alpha of the vertex colour means. */
  alpha: Record<string, string>;
};

/** The one file with every piece that a browser game loads, and what it says about them. */
export const piecesFile = (name: string) => `${name}.pieces.glb`;
export const piecesDescriptor = (name: string) => `${name}.descriptor.json`;
export const piecesKey = (name: string) => `${name}.pieces`;

export async function buildPiecesKit({ name, script: file, alpha }: PiecesKit, { outDir, log = () => {} }: { outDir: string; log?: (line: string) => void }) {
  const root = path.resolve(outDir);
  await mkdir(root, { recursive: true });
  const script = await readKitRecipe(RECIPES, file), shapes = await readKitRecipe(RECIPES, SHAPES);
  log(`lay the pieces (external.blender.script@1 ${file}, scene.import.gltf@2)`);
  const part = await buildKitPart(root, {
    workspace: path.join(root, name), files: { [file]: script.bytes, [SHAPES]: shapes.bytes },
    spec: blenderScriptSpec({
      assetId: piecesKey(name), inputs: { script: { path: file, sha256: script.sha256 }, shapes: { path: SHAPES, sha256: shapes.sha256 } },
      blenderVersion: script.blenderVersion, arguments: { schemaVersion: 1 }, output: `${name}.glb`,
    }),
  });
  const pieces = (part.observations as { pieces: Record<string, Piece> }).pieces;
  const descriptor = {
    schema: `${name}-descriptor-v1`, units: "metre", tile: { width: 1, depth: 1 }, up: "+Y", facing: "+Z", handedness: "right",
    origin: "tile-ground-center, or where a moving part turns", ...alpha, collision: "none", stateAuthority: "consumer", pieces,
  };
  const attachment = `${name}-descriptor`;
  const bytes = Buffer.from(`${canonicalJson(descriptor as never)}\n`);
  const descriptorAsset = (await storeAssetObject(root, { bytes, kind: attachment, mediaType: "application/json" })).asset;
  await writeFile(path.join(root, piecesDescriptor(name)), bytes);

  const packed = await exportKitBundle(root, {
    tarName: `${name}.tar`, log,
    invocation: {
      parameters: { profile: GLTF_RESOURCES_BUNDLE_PROFILE, assets: [{ key: piecesKey(name), variant: "default", attachments: [{ name: attachment }] }] },
      inputs: { assets: [part.asset], attachments: [descriptorAsset] },
    },
  });

  await MeshoptEncoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });
  const document = (await io.readBinary(new Uint8Array(await resolveAssetObject(root, part.asset)))).setLogger(new Logger(Logger.Verbosity.WARN));
  // One grid for the whole file, so that neighbouring pieces still meet.
  await document.transform(weld(), meshopt({ encoder: MeshoptEncoder, level: "high", quantizationVolume: "scene", quantizeColor: 8, quantizeNormal: 8 }));
  const glb = await io.writeBinary(document);
  await writeFile(path.join(root, piecesFile(name)), glb);
  const triangles = Object.values(pieces).reduce((sum, piece) => sum + piece.triangles, 0);
  log(`${Object.keys(pieces).length} pieces, ${triangles} triangles, ${(glb.byteLength / 1e3).toFixed(0)} kB as ${piecesFile(name)}`);
  return {
    ...packed, descriptor, glb, document: part.document,
    lineage: {
      release: name, descriptor: descriptorAsset, part: part.asset,
      recipe: { script: `kits/recipes/${file}`, sha256: script.sha256, shapes: { script: `kits/recipes/${SHAPES}`, sha256: shapes.sha256 }, blenderVersion: script.blenderVersion },
      provenance: "procedural: original scripted geometry, no imported meshes, no third-party assets, no textures",
    },
  };
}
