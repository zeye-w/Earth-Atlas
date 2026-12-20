import { BoundingSphere, Cartesian3, ComponentDatatype, Geometry, GeometryAttribute, GeometryAttributes, GeometryInstance,
  Material, MaterialAppearance, Matrix4, Primitive, PrimitiveType, type Viewer } from "cesium";
import { gunzipSync } from "fflate";
import { t } from "./i18n";
import { decodeLunarTile, lunarTileChildren, lunarTileMesh, shouldRefineLunarTile,
  LUNAR_RADIUS, TERRAIN_ROOTS, TERRAIN_SEGMENTS, type LunarTile, type LunarVector } from "./lunarTerrainMesh";

interface TileState {
  tile: LunarTile;
  primitive?: Primitive;
  children?: TileState[];
  loading?: AbortController;
  retryAfter?: number;
  lastUsed: number;
}

const MAX_REQUESTS = 8;
const MAX_CACHED_TILES = 180;
const key = (tile: LunarTile) => `${tile.level}/${tile.x}-${tile.y}`;

/** A quadtree of NASA LOLA meshes, sharing the Moon's body frame and 8K material. */
export class LunarTerrain {
  private readonly roots: TileState[];
  private readonly tiles = new Map<string, TileState>();
  private readonly appearance: MaterialAppearance;
  private readonly cameraLocal = new Cartesian3();
  private readonly directionLocal = new Cartesian3();
  private readonly inverse = new Matrix4();
  private frame = 0;
  private requested = 0;
  private disposed = false;
  private active = false;
  private matrix = Matrix4.IDENTITY;
  private visible = new Set<TileState>();
  private readonly status: HTMLDivElement;
  private readonly statusText: HTMLSpanElement;
  private readonly reliefButton: HTMLButtonElement;
  private readonly reliefDirection = new Cartesian3();
  private relief = false;

  constructor(private readonly viewer: Viewer, private readonly material: Material) {
    this.appearance = new MaterialAppearance({ material, flat: true, translucent: false,
      materialSupport: MaterialAppearance.MaterialSupport.TEXTURED, closed: true });
    this.status = document.createElement("div");
    this.status.className = "lunar-terrain-status";
    this.statusText = document.createElement("span");
    this.statusText.setAttribute("role", "status");
    this.reliefButton = document.createElement("button");
    this.reliefButton.type = "button";
    this.reliefButton.setAttribute("aria-pressed", "false");
    this.reliefButton.addEventListener("click", () => {
      this.relief = !this.relief;
      this.material.uniforms.relief = this.relief ? 1 : 0;
      this.reliefButton.setAttribute("aria-pressed", String(this.relief));
      this.viewer.scene.requestRender();
    });
    this.status.append(this.statusText, this.reliefButton);
    this.status.hidden = true;
    viewer.container.appendChild(this.status);
    this.roots = Array.from({ length: TERRAIN_ROOTS }, (_, i) => this.state({ level: 0, x: i % 4, y: Math.floor(i / 4) }));
  }

  private state(tile: LunarTile): TileState {
    const id = key(tile);
    let state = this.tiles.get(id);
    if (!state) {
      state = { tile, lastUsed: this.frame };
      this.tiles.set(id, state);
    }
    return state;
  }

  private request(state: TileState): void {
    state.lastUsed = this.frame;
    if (state.primitive || state.loading || this.requested >= MAX_REQUESTS || (state.retryAfter ?? 0) > Date.now()) return;
    const controller = new AbortController();
    state.loading = controller;
    this.requested++;
    const tile = state.tile;
    void fetch(`/planets/lola/${key(tile)}.bin.gz`, { signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw new Error(`LOLA tile HTTP ${response.status}`);
      const encoded = new Uint8Array(await response.arrayBuffer());
      const decoded = encoded[0] === 0x1f && encoded[1] === 0x8b ? gunzipSync(encoded) : encoded;
      const heights = decodeLunarTile(decoded, TERRAIN_SEGMENTS[tile.level]);
      if (this.disposed || controller.signal.aborted) return;
      const mesh = lunarTileMesh(tile, heights);
      const attributes = new GeometryAttributes();
      attributes.position = new GeometryAttribute({ componentDatatype: ComponentDatatype.DOUBLE, componentsPerAttribute: 3, values: mesh.positions });
      attributes.normal = new GeometryAttribute({ componentDatatype: ComponentDatatype.FLOAT, componentsPerAttribute: 3, values: mesh.normals });
      attributes.st = new GeometryAttribute({ componentDatatype: ComponentDatatype.FLOAT, componentsPerAttribute: 2, values: mesh.st });
      const geometry = new Geometry({ attributes, indices: mesh.indices, primitiveType: PrimitiveType.TRIANGLES,
        boundingSphere: BoundingSphere.fromVertices(mesh.positions) });
      state.primitive = this.viewer.scene.primitives.add(new Primitive({ geometryInstances: new GeometryInstance({ geometry }),
        appearance: this.appearance, modelMatrix: this.matrix, asynchronous: false, allowPicking: false, show: false })) as Primitive;
    }).catch(() => {
      // A network error keeps the parent visible; a later visit can retry.
      if (!controller.signal.aborted) state.retryAfter = Date.now() + 15_000;
    }).finally(() => {
      state.loading = undefined;
      this.requested--;
      if (!this.disposed && !this.viewer.isDestroyed()) this.viewer.scene.requestRender();
    });
  }

  /** Keep a parent until all four children are loaded so the surface never has holes. */
  private select(state: TileState, camera: LunarVector, pixels: number, view: { direction: LunarVector; halfAngle: number }, visible: Set<TileState>): void {
    state.lastUsed = this.frame;
    if (shouldRefineLunarTile(state.tile, camera, pixels, view)) {
      state.children ??= lunarTileChildren(state.tile).map((tile) => this.state(tile));
      for (const child of state.children) this.request(child);
      if (state.children.every((child) => child.primitive)) {
        for (const child of state.children) this.select(child, camera, pixels, view, visible);
        return;
      }
    }
    visible.add(state);
  }

  /** Returns true once a complete global terrain surface can replace the smooth sphere. */
  update(modelMatrix: Matrix4, pixelsPerRadian: number): boolean {
    this.active = true;
    this.matrix = modelMatrix;
    this.frame++;
    for (const root of this.roots) this.request(root);
    Matrix4.inverseTransformation(modelMatrix, this.inverse);
    Matrix4.multiplyByPoint(this.inverse, this.viewer.camera.positionWC, this.cameraLocal);
    const range = Cartesian3.magnitude(this.cameraLocal);
    const near = range < 12 * LUNAR_RADIUS;
    this.status.hidden = !near;
    if (!this.roots.every((root) => root.primitive)) {
      this.statusText.textContent = t("正在加载 NASA LOLA 地形…");
      this.reliefButton.hidden = true;
      return false;
    }
    Matrix4.multiplyByPointAsVector(this.inverse, this.viewer.camera.directionWC, this.directionLocal);
    Cartesian3.normalize(this.directionLocal, this.directionLocal);
    const camera: LunarVector = [this.cameraLocal.x, this.cameraLocal.y, this.cameraLocal.z];
    const direction: LunarVector = [this.directionLocal.x, this.directionLocal.y, this.directionLocal.z];
    const canvas = this.viewer.scene.canvas;
    const halfAngle = Math.atan(Math.hypot(canvas.clientWidth, canvas.clientHeight) / (2 * pixelsPerRadian));
    const next = new Set<TileState>();
    for (const root of this.roots) this.select(root, camera, pixelsPerRadian, { direction, halfAngle }, next);
    for (const old of this.visible) if (!next.has(old) && old.primitive) old.primitive.show = false;
    for (const tile of next) {
      tile.primitive!.modelMatrix = modelMatrix;
      tile.primitive!.show = true;
    }
    this.visible = next;
    const level = Math.max(...[...next].map((tile) => tile.tile.level));
    const altitude = Math.max(0, (range - LUNAR_RADIUS) / 1000);
    const spacing = LUNAR_RADIUS * Math.PI / 2 / 2 ** level / TERRAIN_SEGMENTS[level];
    this.status.dataset.level = String(level);
    const message = t("LOLA 地形 {0} 级 · 网格 {1} 米 · 高度 {2} 公里", level + 1, Math.round(spacing).toLocaleString(), Math.round(altitude).toLocaleString());
    if (this.statusText.textContent !== message) this.statusText.textContent = message;
    this.reliefButton.hidden = false;
    const buttonLabel = t(this.relief ? "影像模式" : "地形斜照");
    if (this.reliefButton.textContent !== buttonLabel) this.reliefButton.textContent = buttonLabel;
    if (this.relief) {
      // A low-angle inspection light follows the viewed region, using the true mesh normals.
      const radial = Cartesian3.normalize(Matrix4.multiplyByPointAsVector(modelMatrix, this.cameraLocal, new Cartesian3()), new Cartesian3());
      const right = this.viewer.camera.rightWC;
      const tangent = Cartesian3.subtract(right, Cartesian3.multiplyByScalar(radial, Cartesian3.dot(right, radial), new Cartesian3()), new Cartesian3());
      if (Cartesian3.magnitudeSquared(tangent) > 1e-8) {
        Cartesian3.normalize(tangent, tangent);
        Cartesian3.add(Cartesian3.multiplyByScalar(radial, 0.34, new Cartesian3()), Cartesian3.multiplyByScalar(tangent, 0.94, tangent), this.reliefDirection);
        Cartesian3.normalize(this.reliefDirection, this.reliefDirection);
        this.material.uniforms.reliefLight = this.reliefDirection;
      }
    }
    this.trimCache();
    return true;
  }

  private trimCache(): void {
    // Keep the tree's metadata cheap; discard old GPU meshes, but never an active tile or ancestor.
    const cached = [...this.tiles.values()].filter((state) => state.primitive && state.tile.level > 0);
    if (cached.length <= MAX_CACHED_TILES) return;
    const candidates = cached.filter((state) => state.lastUsed < this.frame - 2).sort((a, b) => a.lastUsed - b.lastUsed);
    for (const tile of candidates.slice(0, cached.length - MAX_CACHED_TILES)) {
      this.viewer.scene.primitives.remove(tile.primitive!);
      tile.primitive = undefined;
    }
  }

  hide(): void {
    if (!this.active) return;
    this.active = false;
    this.status.hidden = true;
    for (const tile of this.visible) if (tile.primitive) tile.primitive.show = false;
    this.visible.clear();
    for (const tile of this.tiles.values()) tile.loading?.abort();
  }

  dispose(): void {
    this.disposed = true;
    this.hide();
    for (const tile of this.tiles.values()) if (tile.primitive) this.viewer.scene.primitives.remove(tile.primitive);
    this.tiles.clear();
    this.status.remove();
  }
}
