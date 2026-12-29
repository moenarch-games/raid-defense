import {
  BufferGeometry,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedMesh,
  type Material,
  type Matrix4,
  type Object3D,
} from "three";

// Many copies of one shape in one draw call. The view writes its copies anew whenever they change:
// `clear`, `add` for each, `commit`. The buffers grow with the largest number ever shown, so a
// running game uploads matrices and nothing else.

export type InstanceOptions = {
  /** Further values per copy, by attribute name and size. */
  values?: Record<string, number>;
  castShadow?: boolean;
  receiveShadow?: boolean;
  renderOrder?: number;
};

export class Instances {
  count = 0;
  readonly values: Record<string, InstancedBufferAttribute> = {};
  private mesh: InstancedMesh | null = null;
  private capacity = 0;

  constructor(
    private readonly parent: Object3D,
    private readonly shape: BufferGeometry,
    private readonly material: Material,
    private readonly options: InstanceOptions = {},
  ) {}

  private grow() {
    const capacity = Math.max(8, this.capacity * 2);
    const geometry = new BufferGeometry();
    geometry.setIndex(this.shape.index);
    for (const [name, attribute] of Object.entries(this.shape.attributes)) {
      geometry.setAttribute(name, attribute);
    }
    for (const [name, size] of Object.entries(this.options.values ?? {})) {
      const attribute = new InstancedBufferAttribute(new Float32Array(capacity * size), size);
      attribute.setUsage(DynamicDrawUsage);
      const before = this.values[name];
      if (before) (attribute.array as Float32Array).set(before.array);
      this.values[name] = attribute;
      geometry.setAttribute(name, attribute);
    }
    const mesh = new InstancedMesh(geometry, this.material, capacity);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.castShadow = this.options.castShadow ?? false;
    mesh.receiveShadow = this.options.receiveShadow ?? false;
    mesh.renderOrder = this.options.renderOrder ?? 0;
    // Taps belong to the ground below.
    mesh.raycast = () => undefined;
    if (this.mesh) {
      (mesh.instanceMatrix.array as Float32Array).set(this.mesh.instanceMatrix.array);
      this.dispose();
    }
    this.capacity = capacity;
    this.parent.add(mesh);
    this.mesh = mesh;
    return mesh;
  }

  clear() {
    this.count = 0;
  }

  /** Adds a copy and returns its place in `values`. */
  add(matrix: Matrix4): number {
    const mesh = this.mesh === null || this.count === this.capacity ? this.grow() : this.mesh;
    matrix.toArray(mesh.instanceMatrix.array, this.count * 16);
    this.count += 1;
    return this.count - 1;
  }

  commit() {
    const { mesh } = this;
    if (!mesh) return;
    mesh.count = this.count;
    mesh.visible = this.count > 0;
    if (this.count === 0) return;
    mesh.instanceMatrix.needsUpdate = true;
    for (const attribute of Object.values(this.values)) attribute.needsUpdate = true;
  }

  /** Frees what is this object's own; the shape's attributes belong to its kit. */
  dispose() {
    const { mesh } = this;
    if (!mesh) return;
    this.parent.remove(mesh);
    for (const name of Object.keys(this.shape.attributes)) mesh.geometry.deleteAttribute(name);
    mesh.geometry.setIndex(null);
    mesh.geometry.dispose();
    mesh.dispose();
    this.mesh = null;
  }
}
