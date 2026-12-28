import { Cartesian3, Matrix4, type Viewer } from "cesium";
// @ts-expect-error -- exported by Cesium, not in its type definitions (see src/stars/cesiumRenderer.ts)
import { ClearCommand as CesiumClearCommand } from "cesium";
import { RenderState } from "../stars/cesiumRenderer.ts";

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Each piece of the shadow map is drawn this much wider than needed, a share of its size on every side, so that it lasts while the view moves on. */
const SPARE = [0.04, 0.07, 0.08, 0.08] as const;
/** Drawn anew once this much coarser than it could be; or once what casts the shadows might lie outside, metres towards the light. */
const COARSER = 1.4, ABOVE_M = 850;
/** Cosine of how far the light may turn: a tenth of a degree. */
const SAME_LIGHT = Math.cos(0.1 * Math.PI / 180);

/** The box of a light's camera: its view, and the edges of what it sees. */
export interface Box { view: Matrix4; left: number; right: number; bottom: number; top: number; near: number; far: number }

/** Whether a box still holds all of the given places, with room for what throws shadows on them. */
export function holds({ view, left, right, bottom, top, near, far }: Box, places: readonly Cartesian3[]): boolean {
  const at = scratchPlace;
  return places.every((place) => {
    Matrix4.multiplyByPoint(view, place, at);
    // Rounding, on numbers as large as the Earth.
    const slack = 0.01;
    return at.x >= left - slack && at.x <= right + slack && at.y >= bottom - slack && at.y <= top + slack && -at.z >= near + ABOVE_M && -at.z <= far + slack;
  });
}
const scratchPlace = new Cartesian3();

interface Kept { camera: any; fresh: any; culling: any; size: number; light: Cartesian3; drawn: string | null; clear: any }

/**
 * Keeps the city's shadows. Cesium draws all houses and trees anew into each
 * of the four pieces of its shadow map for every picture, which is most of the
 * work of a picture; but houses stand still. Here a piece is drawn again only
 * when the view has left it, the light has moved, or something else casts.
 * Works on Cesium's private fields: tests/steadyShadows.test.mjs checks they are there.
 */
export class SteadyShadows {
  /** What else the casters' shapes hang on. */
  key = "";
  /** Pieces drawn so far. */
  drawn = 0;
  private readonly map: any;
  private readonly update: unknown;
  private readonly kept: Kept[] = [];
  private texture: unknown = null;
  private readonly names = new WeakMap<object, number>();
  private count = 0;
  private readonly corners = Array.from({ length: 8 }, () => new Cartesian3());

  constructor(viewer: Viewer) {
    const map = this.map = viewer.scene.shadowMap as any, prototype = Object.getPrototypeOf(map);
    map.update = (frameState: unknown) => {
      // The pieces as Cesium would fit them go into its own cameras.
      this.kept.forEach(({ fresh }, i) => { map._passes[i].camera = fresh; });
      prototype.update.call(map, frameState);
      if (map._cascadesEnabled && map._numberOfCascades > 1 && map._needsUpdate && !map._outOfView) this.settle();
    };
    map.updatePass = (context: unknown, i: number) => this.pass(context, i);
    this.update = map.update;
  }

  /** Decides which pieces last, and has the shaders look things up in those. */
  private settle(): void {
    const { map, kept, corners } = this, near = map._cascadeSplits[0], far = map._cascadeSplits[1], scene = map._sceneCamera;
    // A new texture, of another size perhaps: nothing in it yet, and the pieces lie elsewhere. (Cesium's own cameras are in place here.)
    if (this.texture !== map._shadowMapTexture) { this.texture = map._shadowMapTexture; kept.length = 0; }
    for (let i = 0; i < map._passes.length; i++) {
      const pass = map._passes[i], { camera } = pass, { frustum } = camera, size = Math.max(frustum.right - frustum.left, frustum.top - frustum.bottom);
      const old = kept[i], axis = "xyzw"[i];
      if (!old || size * COARSER < old.size || Cartesian3.dot(camera.directionWC, old.light) < SAME_LIGHT || !holds({ view: old.camera.viewMatrix, ...edges(old.camera.frustum) }, this.section(scene, near[axis], far[axis], corners))) {
        const own = old?.camera ?? new camera.constructor(), spare = size * SPARE[i];
        own.clone(camera);
        own.frustum.left -= spare; own.frustum.right += spare; own.frustum.bottom -= spare; own.frustum.top += spare; own.frustum.far += spare;
        const { x, y, width, height } = pass.passState.viewport;
        kept[i] = { camera: own, fresh: camera, size: size * (1 + 2 * SPARE[i]), light: Cartesian3.clone(camera.directionWC, old?.light), drawn: null,
          culling: own.frustum.computeCullingVolume(own.positionWC, own.directionWC, own.upWC),
          clear: old?.clear ?? new (CesiumClearCommand as any)({ depth: 1, color: map._clearCommand.color, renderState: RenderState.fromCache({ scissorTest: { enabled: true, rectangle: { x, y, width, height } } }) }) };
      }
      const piece = kept[i];
      pass.camera = piece.camera; pass.cullingVolume = piece.culling;
      Matrix4.multiply(piece.camera.getViewProjection(), scene.inverseViewMatrix, map._cascadeMatrices[i]);
      Matrix4.multiply(pass.textureOffsets, map._cascadeMatrices[i], map._cascadeMatrices[i]);
    }
    // Each piece says itself what falls into it: older ones reach beyond what this view needs.
    const { constructor } = map._shadowMapCullingVolume;
    map._shadowMapCullingVolume = new constructor([]);
  }

  /** The corners of the part of the view between two distances. */
  private section(camera: any, near: number, far: number, out: Cartesian3[]): Cartesian3[] {
    const { frustum, positionWC: eye, directionWC: ahead, upWC: up, rightWC: right } = camera;
    const tall = Math.tan((frustum.fovy ?? frustum.fov) / 2), wide = tall * frustum.aspectRatio;
    for (let k = 0; k < 8; k++) {
      const away = k & 4 ? far : near, x = (k & 1 ? 1 : -1) * wide * away, y = (k & 2 ? 1 : -1) * tall * away;
      Cartesian3.fromElements(eye.x + ahead.x * away + right.x * x + up.x * y, eye.y + ahead.y * away + right.y * x + up.y * y, eye.z + ahead.z * away + right.z * x + up.z * y, out[k]);
    }
    return out;
  }

  /** Before a piece is drawn: emptied, or left as it is with nothing to draw. */
  private pass(context: unknown, i: number): void {
    const { map, kept } = this, pass = map._passes[i], piece = kept[i];
    if (!piece) { Object.getPrototypeOf(map).updatePass.call(map, context, i); return; }
    let sum = 0;
    for (const command of pass.commandList) {
      let name = this.names.get(command);
      if (!name) this.names.set(command, name = ++this.count);
      // In whatever order they come.
      sum += name * name * 31 + (command.count ?? 0) + (command.instanceCount ?? 0) * 7;
    }
    const drawn = `${this.key}|${pass.commandList.length}|${sum}`;
    if (drawn === piece.drawn) { pass.commandList.length = 0; return; }
    piece.drawn = drawn; this.drawn++;
    piece.clear.framebuffer = pass.framebuffer;
    piece.clear.execute(context, map._clearPassState);
  }

  dispose(): void {
    const { map } = this;
    // Another keeper has taken over: a city and the global scene change places.
    if (map.update !== this.update) return;
    this.kept.forEach(({ fresh }, i) => { map._passes[i].camera = fresh; });
    delete map.update; delete map.updatePass;
  }
}

const edges = ({ left, right, bottom, top, near, far }: Omit<Box, "view">) => ({ left, right, bottom, top, near, far });
