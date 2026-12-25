import { Cartesian3, Cesium3DTileset, Credit, Matrix3, Matrix4, type Viewer } from "cesium";

/** A photographed place drawn as Gaussian splats (a one-tile 3D Tiles set), standing in a city. */
export interface CitySplat {
  name: string;
  /** The tileset, under public/. */
  url: string;
  /** Where the middle of its ground stands: metres east and north of the city's centre. */
  at: readonly [number, number];
  /** Where its front (the tile's -y, north before turning) faces, degrees clockwise from north. */
  heading: number;
  /** Shown with Cesium's credits while the city is open: the licence asks for it. */
  credit: string;
}

/**
 * Trials of Gaussian splats in the city views, by city id. Knock Community Hall is in Ireland: it
 * stands on Peter Minuit Plaza at the southern tip of Manhattan, in front of the opening view, only to
 * see how a photographed building sits among the mapped ones. It has no collision, so the walk goes
 * through it.
 */
export const CITY_SPLATS: Readonly<Record<string, readonly CitySplat[]>> = {
  "new-york": [{
    name: "Knock Community Hall", url: "/splats/knock-hall/tileset.json", at: [-72, -558], heading: 45,
    credit: '<a href="https://superspl.at/scene/0ff2e6dc" target="_blank" rel="noopener noreferrer">Knock Community Hall splat: scbenoit · CC BY 4.0</a>',
  }],
};

/** What Cesium's splat primitive (not in its types) still has to do: it sorts and packs in workers and asks for no frame when that is done. */
interface SplatWork { _dirty?: boolean; _needsSnapshotRebuild?: boolean; _pendingSnapshot?: unknown; _pendingSortPromise?: unknown; _drawCommand?: unknown }
const KEEP_DRAWING_MS = 120;
function busy(set: Cesium3DTileset): boolean {
  const work = (set as unknown as { gaussianSplatPrimitive?: SplatWork }).gaussianSplatPrimitive;
  if (!work) return !set.tilesLoaded;
  return Boolean(work._dirty || work._needsSnapshotRebuild || work._pendingSnapshot || work._pendingSortPromise || !work._drawCommand);
}

/**
 * The splats of one city while it is open. The scene draws only when asked, and a resting city
 * stops asking, so while a splat is still being sorted or packed this asks for more frames;
 * otherwise it would appear only once the camera moved again.
 */
export class CitySplats {
  private readonly sets: Cesium3DTileset[] = [];
  private readonly credits: Credit[] = [];
  private visible = false;
  private gone = false;
  private readonly viewer: Viewer;
  private readonly stopWatching: () => void;
  private nudge: ReturnType<typeof setTimeout> | undefined;

  constructor(viewer: Viewer, frame: Matrix4, id: string | undefined) {
    this.viewer = viewer;
    this.stopWatching = viewer.scene.postRender.addEventListener(() => this.keepDrawing());
    for (const splat of (id && CITY_SPLATS[id]) || []) void this.load(splat, frame);
  }

  private async load(splat: CitySplat, frame: Matrix4): Promise<void> {
    try {
      const set = await Cesium3DTileset.fromUrl(splat.url, { maximumScreenSpaceError: 16 });
      if (this.gone || this.viewer.isDestroyed()) { set.destroy(); return; }
      const place = Matrix4.multiplyByTranslation(frame, new Cartesian3(splat.at[0], splat.at[1], 0), new Matrix4());
      set.modelMatrix = Matrix4.multiplyByMatrix3(place, Matrix3.fromRotationZ(-splat.heading * Math.PI / 180), new Matrix4());
      set.show = this.visible;
      this.viewer.scene.primitives.add(set);
      this.sets.push(set);
      const credit = new Credit(splat.credit);
      this.credits.push(credit);
      if (this.visible) this.viewer.creditDisplay.addStaticCredit(credit);
      this.viewer.scene.requestRender();
    } catch (error) {
      console.warn("City splat failed to load:", splat.name, error);
    }
  }

  private keepDrawing(): void {
    if (!this.visible || this.nudge !== undefined || !this.sets.some(busy)) return;
    this.nudge = setTimeout(() => {
      this.nudge = undefined;
      if (!this.gone && !this.viewer.isDestroyed()) this.viewer.scene.requestRender();
    }, KEEP_DRAWING_MS);
  }

  setVisible(on: boolean): void {
    if (on === this.visible) return;
    this.visible = on;
    if (this.viewer.isDestroyed()) return;
    for (const set of this.sets) set.show = on;
    for (const credit of this.credits) {
      if (on) this.viewer.creditDisplay.addStaticCredit(credit);
      else this.viewer.creditDisplay.removeStaticCredit(credit);
    }
    this.viewer.scene.requestRender();
  }

  dispose(): void {
    this.setVisible(false);
    this.gone = true;
    this.stopWatching();
    clearTimeout(this.nudge);
    if (!this.viewer.isDestroyed()) for (const set of this.sets) this.viewer.scene.primitives.remove(set);
    this.sets.length = 0;
    this.credits.length = 0;
  }
}
