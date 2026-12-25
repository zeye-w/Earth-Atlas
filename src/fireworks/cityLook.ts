import { PixelFormat, PostProcessStage, PostProcessStageComposite, PostProcessStageSampleMode, type Viewer } from "cesium";

/** What glares, at a quarter of the size: lamps and windows at night, a glint of the Sun by day. */
const BRIGHT = `
uniform sampler2D colorTexture;
uniform float night;
in vec2 v_textureCoordinates;
void main() {
  vec2 px = 1.0 / vec2(textureSize(colorTexture, 0));
  vec3 color = vec3(0.0);
  for (int x = 0; x < 2; x++) for (int y = 0; y < 2; y++) {
    vec3 c = texture(colorTexture, v_textureCoordinates + (vec2(x, y) * 2.0 - 1.0) * px).rgb;
    float top = max(c.r, max(c.g, c.b));
    color += c * smoothstep(mix(0.94, 0.34, night), mix(1.05, 0.95, night), top);
  }
  out_FragColor = vec4(color * 0.25, 1.0);
}`;
const BLUR = `
uniform sampler2D colorTexture;
uniform vec2 way;
in vec2 v_textureCoordinates;
void main() {
  vec2 px = way / vec2(textureSize(colorTexture, 0));
  vec3 color = texture(colorTexture, v_textureCoordinates).rgb * 0.227;
  color += (texture(colorTexture, v_textureCoordinates + px * 1.385).rgb + texture(colorTexture, v_textureCoordinates - px * 1.385).rgb) * 0.316;
  color += (texture(colorTexture, v_textureCoordinates + px * 3.231).rgb + texture(colorTexture, v_textureCoordinates - px * 3.231).rgb) * 0.0703;
  out_FragColor = vec4(color, 1.0);
}`;
/** The glare laid over the picture, then a photograph's tone: deeper shadows, softer lights, less paint-box colour. */
const DEVELOP = `
uniform sampler2D colorTexture;
uniform sampler2D closeGlare;
uniform sampler2D wideGlare;
uniform float night;
uniform float rain;
uniform float snow;
uniform float seconds;
uniform float slant;
uniform float crisp;
float dropHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
// One sheet of falling rain: thin streaks, each in a cell of its own.
float sheet(vec2 at, float cells, float speed) {
  at.x += at.y * 0.06;
  float column = floor(at.x * cells), fall = at.y * cells * 0.055 * slant + seconds * speed + dropHash(vec2(column, cells)) * 17.0;
  float drop = dropHash(vec2(column, floor(fall))), along = fract(fall), across = abs(fract(at.x * cells) - 0.2 - 0.6 * drop);
  return step(0.62, drop) * smoothstep(0.055, 0.01, across) * smoothstep(0.0, 0.25, along) * smoothstep(0.75, 0.45, along);
}
in vec2 v_textureCoordinates;
// Flakes, soft and wandering as they come down.
float flakes(vec2 at, float cells, float speed) {
  at.y += seconds * speed; at.x += 0.35 / cells * sin(at.y * 5.0 + cells) ;
  vec2 cell = floor(at * cells); float a = dropHash(cell), b = dropHash(cell + 31.7);
  float size = 0.08 + 0.10 * b;
  return step(0.55, a) * smoothstep(size, size * 0.3, length(fract(at * cells) - 0.25 - 0.5 * vec2(b, fract(a * 13.0))));
}
void main() {
  vec3 c = texture(colorTexture, v_textureCoordinates).rgb;
  if (crisp > 0.0) {
    // Edges as clear as a finer picture's: less where the contrast is high already, so that nothing gets a halo.
    vec2 px = 1.0 / vec2(textureSize(colorTexture, 0));
    vec3 n = texture(colorTexture, v_textureCoordinates + vec2(0.0, px.y)).rgb, s = texture(colorTexture, v_textureCoordinates - vec2(0.0, px.y)).rgb, e = texture(colorTexture, v_textureCoordinates + vec2(px.x, 0.0)).rgb, w = texture(colorTexture, v_textureCoordinates - vec2(px.x, 0.0)).rgb;
    vec3 low = min(c, min(min(n, s), min(e, w))), high = max(c, max(max(n, s), max(e, w)));
    vec3 share = -sqrt(clamp(min(low, 1.0 - high) / max(high, 1e-3), 0.0, 1.0)) * 0.2 * crisp;
    c = clamp((c + (n + s + e + w) * share) / (1.0 + 4.0 * share), 0.0, 1.0);
  }
  vec3 glare = texture(closeGlare, v_textureCoordinates).rgb * mix(0.10, 0.34, night) + texture(wideGlare, v_textureCoordinates).rgb * mix(0.10, 0.42, night);
  if (snow > 0.0) {
    vec2 at = v_textureCoordinates * vec2(float(textureSize(colorTexture, 0).x) / float(textureSize(colorTexture, 0).y), 1.0);
    float fall = 0.55 * flakes(at, 24.0, 0.09) + 0.60 * flakes(at + 5.3, 38.0, 0.07) + 0.50 * flakes(at + 2.9, 55.0, 0.055) + 0.40 * flakes(at + 7.7, 90.0, 0.04);
    c = mix(c, vec3(mix(0.96, 0.42, night)), min(1.0, fall) * snow * 0.85);
  }
  if (rain > 0.0) {
    vec2 at = v_textureCoordinates * vec2(float(textureSize(colorTexture, 0).x) / float(textureSize(colorTexture, 0).y), 1.0);
    float drops = 0.34 * sheet(at, 46.0, 3.0) + 0.32 * sheet(at + 3.7, 84.0, 4.0) + 0.28 * sheet(at + 9.1, 150.0, 5.4);
    // Drops pass on the light behind them.
    c += rain * drops * (0.35 * c + mix(0.16, 0.05, night));
  }
  c = 1.0 - (1.0 - min(c, 1.0)) * (1.0 - min(glare, 1.0));
  c = mix(c, c * c * (3.0 - 2.0 * c), mix(0.34, 0.18, night));
  float grey = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(grey), c, mix(1.06, 0.98, night));
  c *= mix(vec3(1.0), mix(vec3(0.97, 0.99, 1.04), vec3(1.012, 1.0, 0.985), smoothstep(0.15, 0.8, grey)), 1.0 - night);
  out_FragColor = vec4(c, 1.0);
}`;

/** How much to sharpen a picture of so many pixels shown on so many: hardly at the screen's own resolution, more below it. */
export const crispness = (drawn: number, shown: number): number => shown > 0 ? Math.min(0.9, Math.max(0, 0.25 + 1.3 * (1 - drawn / shown))) : 0;

/** The city's picture as a camera would take it, in a few small passes; there while the city shows. */
export class CityLook {
  private readonly viewer: Viewer;
  private readonly stage: PostProcessStageComposite;
  private night = 0;
  private rain = 0;
  private snow = 0;
  private slant = 1;

  constructor(viewer: Viewer) {
    this.viewer = viewer;
    const night = () => this.night, small = (name: string, fragmentShader: string, uniforms: Record<string, unknown>, textureScale: number) =>
      new PostProcessStage({ name, fragmentShader, uniforms, textureScale, sampleMode: PostProcessStageSampleMode.LINEAR, pixelFormat: PixelFormat.RGBA });
    const across = { x: 1, y: 0 }, up = { x: 0, y: 1 };
    const close = new PostProcessStageComposite({ name: "city_close_glare", stages: [
      small("city_bright", BRIGHT, { night }, 0.25), small("city_close_x", BLUR, { way: across }, 0.25), small("city_close_y", BLUR, { way: up }, 0.25)] });
    const wide = new PostProcessStageComposite({ name: "city_wide_glare", stages: [
      small("city_wide_x", BLUR, { way: across }, 0.0625), small("city_wide_y", BLUR, { way: up }, 0.0625)] });
    this.stage = new PostProcessStageComposite({ name: "city_look", inputPreviousStageTexture: false, stages: [
      new PostProcessStageComposite({ name: "city_glare", stages: [close, wide] }),
      new PostProcessStage({ name: "city_develop", fragmentShader: DEVELOP, uniforms: { closeGlare: "city_close_glare", wideGlare: "city_wide_glare", night, crisp: () => crispness(viewer.canvas.width, viewer.canvas.clientWidth * window.devicePixelRatio), rain: () => this.rain, snow: () => this.snow, slant: () => this.slant, seconds: () => performance.now() / 1000 % 600 } }),
    ] });
    viewer.scene.postProcessStages.add(this.stage);
  }

  /** `slant`: shorter streaks when looking down, along the fall. */
  set(on: boolean, night: number, rain = 0, slant = 1, snow = 0): void { this.stage.enabled = on; this.night = night; this.rain = rain; this.slant = slant; this.snow = snow; }

  dispose(): void { if (!this.viewer.isDestroyed()) this.viewer.scene.postProcessStages.remove(this.stage); }
}
