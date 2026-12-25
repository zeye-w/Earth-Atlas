import { Cartesian3, PixelFormat, PostProcessStage, PostProcessStageComposite, PostProcessStageSampleMode, type Viewer } from "cesium";
import { cityLean } from "../performance.ts";

const EYE_GLSL = `
uniform sampler2D depthTexture;
vec3 eyeAt(vec2 uv) { vec4 p = czm_inverseProjection * vec4(uv * 2.0 - 1.0, czm_readDepth(depthTexture, uv) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
const float SKY_FROM = 9000.0;
// Fewer steps while a slow card moves.
uniform bool lean;
`;
/** How much of the sky's light corners and the ground under things miss, at half the size. */
const CORNERS = `${EYE_GLSL}
in vec2 v_textureCoordinates;
void main() {
  vec3 p = eyeAt(v_textureCoordinates);
  float far = -p.z;
  if (far > 260.0) { out_FragColor = vec4(1.0); return; }
  vec2 px = 3.0 / vec2(textureSize(depthTexture, 0));
  // The flatter neighbour on each side, so that edges do not bend the surface.
  vec3 e = eyeAt(v_textureCoordinates + vec2(px.x, 0.0)) - p, w = p - eyeAt(v_textureCoordinates - vec2(px.x, 0.0)), n = eyeAt(v_textureCoordinates + vec2(0.0, px.y)) - p, s = p - eyeAt(v_textureCoordinates - vec2(0.0, px.y));
  vec3 normal = normalize(cross(abs(e.z) < abs(w.z) ? e : w, abs(n.z) < abs(s.z) ? n : s));
  float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853, hidden = 0.0;
  int taps = lean ? 6 : 12;
  for (int i = 0; i < taps; i++) {
    float share = (float(i) + 0.5) / float(taps), a = turn + float(i) * 2.39996, reach = 1.7 * share;
    vec2 off = vec2(cos(a), sin(a)) * reach * vec2(czm_projection[0][0], czm_projection[1][1]) * 0.5 / far;
    off *= min(1.0, 0.22 / max(length(off), 1e-4));
    vec3 v = eyeAt(v_textureCoordinates + off) - p; float d2 = dot(v, v);
    // What rises above the surface by less than the depth buffer can tell does not count.
    hidden += max(0.0, (dot(v, normal) - 0.025 - 0.0035 * far) / sqrt(d2 + 1e-4) - 0.10) * smoothstep(3.4, 0.4, sqrt(d2));
  }
  out_FragColor = vec4(vec3(mix(clamp(1.0 - hidden / float(taps) * 1.9, 0.0, 1.0), 1.0, smoothstep(150.0, 260.0, far))), 1.0);
}`;
/** The bright sky around the Sun, drawn out away from it past what stands in front: shafts of light. */
const SHAFTS = `${EYE_GLSL}
uniform sampler2D colorTexture;
uniform vec3 toSun;
in vec2 v_textureCoordinates;
void main() {
  vec3 way = (czm_viewRotation * toSun);
  if (way.z > -0.05) { out_FragColor = vec4(0.0); return; }
  vec4 clip = czm_projection * vec4(way * 1000.0, 1.0);
  vec2 sun = clip.xy / clip.w * 0.5 + 0.5, step_ = (sun - v_textureCoordinates) / (lean ? 13.0 : 26.0);
  // Never much farther than the picture is wide.
  step_ *= min(1.0, 0.9 / max(1e-3, length(step_) * (lean ? 13.0 : 26.0)));
  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), light = 0.0, fade = 1.0, weight = 0.0;
  for (int i = 0; i < (lean ? 13 : 26); i++) {
    vec2 at = v_textureCoordinates + step_ * (float(i) + jitter);
    if (all(greaterThan(at, vec2(0.0))) && all(lessThan(at, vec2(1.0)))) { float open = step(SKY_FROM, -eyeAt(at).z); light += open * fade * smoothstep(0.75, 0.0, distance(at, sun)); }
    weight += fade; fade *= lean ? 0.931 : 0.965;
  }
  out_FragColor = vec4(vec3(light / weight * smoothstep(-0.05, -0.35, way.z)), 1.0);
}`;
const SOFTEN = `
uniform sampler2D colorTexture;
in vec2 v_textureCoordinates;
void main() {
  vec2 px = 1.0 / vec2(textureSize(colorTexture, 0)); vec3 sum = vec3(0.0);
  for (int x = 0; x < 2; x++) for (int y = 0; y < 2; y++) sum += texture(colorTexture, v_textureCoordinates + (vec2(x, y) * 2.0 - 1.0) * px * 1.0).rgb;
  out_FragColor = vec4(sum * 0.25, 1.0);
}`;
/** Puts them into the picture, with air between near and far and the tones of a film. */
const FILM = `${EYE_GLSL}
uniform sampler2D colorTexture;
uniform sampler2D corners;
uniform sampler2D shafts;
uniform vec3 toSun;
uniform vec3 toZenith;
uniform float night;
uniform float dusk;
uniform float grey;
in vec2 v_textureCoordinates;
void main() {
  vec3 c = pow(texture(colorTexture, v_textureCoordinates).rgb, vec3(2.2)), p = eyeAt(v_textureCoordinates), way = normalize(p);
  float far = length(p), sky = step(SKY_FROM, -p.z);
  // Corners: neighbours at about the same depth only, or a dark rim would run round everything in front.
  vec2 px = 1.0 / vec2(textureSize(corners, 0)); float open = 0.0, sum = 0.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
    vec2 at = v_textureCoordinates + vec2(x, y) * px * 1.3; float w = 1.0 / (0.02 + abs(eyeAt(at).z - p.z) / max(0.5, -p.z * 0.03));
    open += texture(corners, at).r * w; sum += w;
  }
  open = mix(open / sum, 1.0, sky);
  c *= mix(vec3(1.0), vec3(open) * vec3(open, open * 0.99 + 0.01, open * 0.96 + 0.04) , 0.80);
  float toward = dot(way, czm_viewRotation * toSun), high = dot(way, czm_viewRotation * toZenith), sunny = (1.0 - grey) * mix(1.0 - night, 0.9, dusk);
  // Air: blue away from the Sun, golden towards it.
  vec3 air = mix(mix(vec3(0.42, 0.56, 0.74), vec3(0.95, 0.80, 0.58), pow(max(0.0, toward), 4.0) * sunny), mix(vec3(0.34, 0.24, 0.32), vec3(1.10, 0.46, 0.18), smoothstep(-0.2, 1.0, toward)), dusk);
  air = mix(air, vec3(0.40, 0.42, 0.44), grey * (1.0 - night)); air = mix(air, vec3(0.040, 0.032, 0.034), night * (1.0 - dusk));
  c = mix(c, air, (1.0 - sky) * (1.0 - exp(-max(0.0, far - 25.0) / mix(1500.0, 850.0, dusk))) * 0.62);
  float beam = texture(shafts, v_textureCoordinates).r;
  c += mix(vec3(1.0, 0.86, 0.62), vec3(1.25, 0.56, 0.20), dusk) * sunny * (beam * beam * 0.42 + 0.10 * pow(max(0.0, toward), 24.0) * beam);
  // Shade keeps its drawing, as an eye would see it.
  c *= 1.0 + 0.75 * exp(-dot(c, vec3(0.2126, 0.7152, 0.0722)) * 11.0);
  // Film: a soft shoulder, a firm toe; cool shade, warm light.
  c *= mix(1.34, 1.95, night * (1.0 - 0.6 * dusk)); c += air * 0.010;
  c = c * (2.51 * c * 0.62 + 0.03) / (c * 0.62 * (2.43 * c * 0.62 + 0.59) + 0.14) * 0.62 * 1.0;
  c = pow(clamp(c * 1.28, 0.0, 1.0), vec3(1.0 / 2.2));
  float tone = dot(c, vec3(0.2126, 0.7152, 0.0722));
  // Shade is less colourful than light, and only a little cooler.
  c = mix(vec3(tone), c, mix(0.93, 0.96, max(night, dusk)) * mix(mix(0.52, 1.0, max(night, dusk)), 1.0, smoothstep(0.08, 0.46, tone)));
  c *= mix(vec3(0.975, 0.997, 1.025), vec3(1.030, 1.005, 0.950), smoothstep(0.10, 0.72, tone));
  vec2 q = v_textureCoordinates - 0.5; c *= 1.0 - 0.20 * pow(dot(q, q) * 1.6, 1.5);
  out_FragColor = vec4(c, 1.0);
}`;

/** The picture of somebody on foot: contact shade, air, shafts of sunlight and a film's tones, before cityLook.ts develops it. */
export class StreetLook {
  private readonly viewer: Viewer;
  private readonly stage: PostProcessStageComposite;
  private readonly sun = new Cartesian3(0, 0, 1);
  private readonly zenith = new Cartesian3(0, 0, 1);
  private light = { night: 0, dusk: 0, grey: 0 };

  constructor(viewer: Viewer) {
    this.viewer = viewer;
    const small = (name: string, fragmentShader: string, uniforms: Record<string, unknown>, textureScale: number) => new PostProcessStage({ name, fragmentShader, uniforms: { ...uniforms, ...(fragmentShader === SOFTEN ? {} : { lean: cityLean }) }, textureScale, sampleMode: PostProcessStageSampleMode.LINEAR, pixelFormat: PixelFormat.RGBA });
    const toSun = () => this.sun;
    this.stage = new PostProcessStageComposite({ name: "street_look", inputPreviousStageTexture: false, stages: [
      small("street_corners", CORNERS, {}, 0.5),
      new PostProcessStageComposite({ name: "street_shafts", stages: [small("street_shafts_raw", SHAFTS, { toSun }, 0.25), small("street_shafts_soft", SOFTEN, {}, 0.25)] }),
      new PostProcessStage({ name: "street_film", fragmentShader: FILM, uniforms: { lean: cityLean, corners: "street_corners", shafts: "street_shafts", toSun, toZenith: () => this.zenith, night: () => this.light.night, dusk: () => this.light.dusk, grey: () => this.light.grey } }),
    ] });
    this.stage.enabled = false;
    viewer.scene.postProcessStages.add(this.stage);
  }

  /** `sun` and `zenith`: Earth-fixed; `grey`: how much cloud or fog hides the Sun. */
  set(on: boolean, sun?: Cartesian3, zenith?: Cartesian3, night = 0, dusk = 0, grey = 0): void {
    this.stage.enabled = on;
    if (sun) Cartesian3.clone(sun, this.sun);
    if (zenith) Cartesian3.clone(zenith, this.zenith);
    this.light = { night, dusk, grey };
  }

  dispose(): void { if (!this.viewer.isDestroyed()) this.viewer.scene.postProcessStages.remove(this.stage); }
}
