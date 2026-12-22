import { Cartesian3, Cesium3DTileStyle, CustomShader, LightingModel, Math as CesiumMath, UniformType, VaryingType } from "cesium";
import { TINTS } from "./cityMesh.ts";

interface Site { longitude: number; latitude: number }

/** Condition that hides OSM buildings within `radius` metres of the site, by each building's own centre. */
function clearingCondition(site: Site, radius: number): string {
  // Degrees of latitude and (scaled) longitude are about 111.32 km anywhere.
  const scale = Math.cos(CesiumMath.toRadians(site.latitude));
  const degrees = radius / 111_320;
  return `distance(vec2(Number(\${feature['cesium#longitude']}) * ${scale.toFixed(6)}, Number(\${feature['cesium#latitude']})), vec2(${(site.longitude * scale).toFixed(6)}, ${site.latitude.toFixed(6)})) > ${degrees.toFixed(7)}`;
}

/** The colour everything fades to towards the horizon, by day and by night (display values). */
export const HAZE_GLSL = `
  vec3 cityHaze(float night) { return mix(vec3(0.76, 0.83, 0.89), vec3(0.075, 0.085, 0.125), night); }
  float cityHazeAmount(float metres) { return 1.0 - exp(-pow(metres / 11000.0, 1.6)); }
`;

// Wall tints. The shader draws a curtain wall where the tint is bluer than it
// is red, masonry with separate windows otherwise, and towers and monuments
// without windows, which it knows by their very tint.
const GLASS: readonly string[] = TINTS.glass, MASONRY: readonly string[] = TINTS.masonry, PLAIN = TINTS.plain;

const pick = (tints: readonly string[], when: string): [string, string][] =>
  tints.map((tint, i) => [i < tints.length - 1 ? `${when} && \${pick} % ${tints.length} === ${i}` : when, `color('${tint}')`]);

/**
 * Each building's wall tint, from its OSM colour where tagged, else from its
 * use and height; `clearRadius` (metres) also hides buildings near the site.
 * The choice of material is illustrative: OSM rarely records it.
 */
export function cityStyle(site: Site, clearRadius = 0): Cesium3DTileStyle {
  const kind = (names: string[]) => "(" + names.map((name) => `\${feature['building']} === '${name}'`).join(" || ") + ")";
  return new Cesium3DTileStyle({
    defines: {
      height: "Number(${feature['cesium#estimatedHeight']})",
      pick: "Number(${feature['elementId']})",
    },
    color: {
      conditions: [
        [kind(["tower", "monument", "obelisk"]), `color('${PLAIN}')`],
        ["Boolean(${feature['cesium#color']})", "mix(color(${feature['cesium#color']}), color('#ffffff'), 0.35)"],
        ...pick(MASONRY, kind(["apartments", "residential", "house", "terrace", "church", "cathedral", "school"])),
        ...pick(GLASS, "(${height} >= 60 || ${height} >= 25 && " + kind(["office", "commercial", "hotel"]) + ")"),
        ...pick(MASONRY, "true"),
      ],
    },
    ...(clearRadius > 0 ? { show: clearingCondition(site, clearRadius) } : {}),
  });
}

/**
 * Light of a bursting firework on a surface at `p` with normal `n` (metres in
 * the city's frame), and its glint towards the eye on glass or water.
 */
export const BURST_GLSL = `
    vec3 cityBurst(vec3 p, vec3 n, vec3 at, vec3 color) {
      vec3 to = at - p;
      float far = length(to);
      return color * (0.12 + 0.88 * max(0.0, dot(n, to / far))) / (1.0 + far * far / 160000.0);
    }
    float cityBurstGlint(vec3 p, vec3 eye, vec3 normalEye, vec3 at, float sharp) {
      return pow(max(0.0, dot(reflect(normalize(eye), normalEye), normalize(czm_normal * (at - p)))), sharp);
    }
`;

/**
 * Procedural facades: curtain walls and masonry with windows, shop fronts at
 * street level, flat and pitched roofs, and lit windows at night. It does its
 * own simple lighting (sun, sky and a glance of the sky in the glass).
 *
 * `p` and `n`: position and normal in metres with z up; `eye`, `facing`,
 * `upEye`, `sunEye`: position, normal, up and Sun in eye coordinates;
 * `height`: above the street; `hazy`: 1 fades far buildings into the horizon.
 * Returns a linear colour, to be multiplied by the tint once converted for
 * display; what must not be tinted is divided by it here.
 */
export const FACADE_GLSL = `${HAZE_GLSL}
    float cityHash(vec2 p) {
      vec3 q = fract(vec3(p.xyx) * 0.1031);
      q += dot(q, q.yzx + 33.33);
      return fract((q.x + q.y) * q.z);
    }
    // How much of a pixel of width w falls in the part a..b of each unit: windows
    // blend into an even tone in the distance instead of flickering.
    float cityBand(float x, float a, float b, float w) {
      vec2 e = vec2(x - 0.5 * w, x + 0.5 * w);
      vec2 area = floor(e) * (b - a) + clamp(fract(e) - a, 0.0, b - a);
      return mix(clamp((area.y - area.x) / w, 0.0, 1.0), b - a, smoothstep(0.45, 0.95, w));
    }
    vec3 cityFacade(vec3 p, vec3 n, vec3 eye, vec3 facing, vec3 tint, float number, float height, vec3 upEye, vec3 sunEye, float night, float hazy) {
      // The tint multiplies display values, this shader works in linear ones.
      vec3 untint = pow(1.0 / max(tint, vec3(0.2)), vec3(2.2));
      float seed = cityHash(vec2(number, 7.0));
      vec3 view = normalize(eye);

      float sun = max(0.0, dot(facing, sunEye));
      vec3 daylight = vec3(1.10, 1.01, 0.87) * sun + mix(vec3(0.22, 0.22, 0.22), vec3(0.37, 0.43, 0.51), 0.5 + 0.5 * n.z);
      vec3 light = mix(daylight, vec3(0.026, 0.032, 0.052), night);
      // Streets are darker than rooftops: less sky reaches the foot of a wall.
      light *= mix(0.55, 1.0, smoothstep(-2.0, 22.0, height));
      vec3 surface;
      vec3 glow = vec3(0.0);

      // The Oriental Pearl Tower, known by its tints: one skin all round, its spheres lit at night.
      bool sphere = distance(tint, vec3(0.639, 0.294, 0.408)) < 0.01;
      bool pearl = sphere || distance(tint, vec3(0.769, 0.765, 0.753)) < 0.01;

      if (abs(n.z) > 0.35 && !pearl) {
        // Roofs: grey felt or gravel with plant boxes when flat, tiles when pitched.
        vec2 cell = floor(p.xy / 5.0);
        vec2 inside = fract(p.xy / 5.0);
        float blur = max(fwidth(p.x), fwidth(p.y)) / 5.0;
        float detail = 1.0 - smoothstep(0.15, 0.5, blur);
        if (n.z > 0.94) {
          float box = step(0.9, cityHash(cell + number)) * step(0.2, inside.x) * step(inside.x, 0.75) * step(0.25, inside.y) * step(inside.y, 0.7);
          vec3 felt = mix(vec3(0.27, 0.27, 0.265), vec3(0.50, 0.485, 0.455), seed);
          // Some roofs are planted, some white.
          if (seed > 0.93) felt = vec3(0.21, 0.27, 0.12);
          if (seed < 0.10) felt = vec3(0.62);
          felt *= 0.93 + 0.14 * cityHash(floor(p.xy / 1.3)) * detail;
          surface = mix(felt, vec3(0.55, 0.56, 0.57), box * detail) * untint;
        } else {
          float course = cityBand(p.z / 0.35, 0.0, 0.8, max(fwidth(p.z / 0.35), 1e-4));
          surface = mix(vec3(0.36, 0.17, 0.11), vec3(0.17, 0.19, 0.22), max(step(0.45, seed), step(tint.r + 0.015, tint.b))) * (0.75 + 0.25 * course) * untint;
        }
      } else {
        // Walls: metres along the wall and up it.
        bool curtain = tint.b > tint.r + 0.015;
        float along = dot(p.xy, normalize(vec2(-n.y, n.x) + vec2(1e-5, 0.0)));
        vec2 module = curtain ? vec2(1.5 + 0.6 * cityHash(vec2(number, 23.0)), 3.9) : vec2(2.6 + 1.2 * seed, 3.2);
        vec2 q = vec2(along, p.z) / module;
        vec2 w = max(fwidth(q), vec2(1e-4));
        vec4 opening = curtain
          ? (seed < 0.35 ? vec4(0.0, 1.0, 0.24, 0.97) : seed < 0.55 ? vec4(0.24, 0.93, 0.0, 1.0) : vec4(0.07, 0.93, 0.10, 0.96))
          : (seed < 0.25 ? vec4(0.03, 0.97, 0.34, 0.82) : vec4(0.27, 0.73, 0.26, 0.80));
        bool plain = pearl || distance(tint, vec3(0.561, 0.506, 0.451)) < 0.01;
        if (pearl) glow += vec3(sphere ? 0.75 : 0.18) * mix(0.18, 1.0, pow(max(0.0, dot(facing, -view)), 1.5)) * night;
        // Monuments and the Eiffel Tower stand in warm floodlight.
        else if (plain) glow += vec3(0.85, 0.47, 0.17) * mix(0.45, 1.0, max(0.0, dot(facing, -view))) * untint * 0.55 * night;
        float window = plain ? 0.0 : cityBand(q.x, opening.x, opening.y, w.x) * cityBand(q.y, opening.z, opening.w, w.y);
        vec2 pane = floor(q);
        float near = 1.0 - smoothstep(0.35, 1.0, max(w.x, w.y));
        float random = cityHash(pane + 17.0 * number);

        vec3 wall = vec3(0.78) * (0.86 + 0.14 * cityHash(vec2(number, 3.0)));
        // String courses break up tall masonry; rain has left faint streaks on it.
        if (!curtain) {
          wall *= 1.0 - 0.16 * cityBand(q.y / 4.0, 0.0, 0.05, max(w.y / 4.0, 1e-4));
          wall *= 0.95 + 0.05 * cityHash(vec2(floor(along * 1.7), number));
        }
        // Glass comes in blue, green, grey and bronze.
        float kind = cityHash(vec2(number, 31.0));
        vec3 glass = !curtain ? vec3(0.035, 0.042, 0.050)
          : kind < 0.40 ? vec3(0.030, 0.070, 0.115) : kind < 0.62 ? vec3(0.030, 0.085, 0.080) : kind < 0.85 ? vec3(0.055, 0.065, 0.075) : vec3(0.100, 0.065, 0.040);
        glass *= mix(1.0, 0.7 + 0.6 * random, near);

        // Shop fronts: wide panes under a plain band, on the lowest storey.
        float shop = smoothstep(0.0, 0.3, height + 0.5) * (1.0 - smoothstep(4.0, 4.3, height));
        if (shop > 0.0 && !plain) {
          float bay = along / 4.4, wb = max(fwidth(bay), 1e-4), rise = height, wr = max(fwidth(rise), 1e-4);
          float front = cityBand(bay, 0.05, 0.95, wb) * clamp((rise - 0.4) / wr, 0.0, 1.0) * clamp((3.3 - rise) / wr, 0.0, 1.0);
          window = mix(window, front, shop);
          random = mix(random, cityHash(vec2(floor(bay), number)), shop);
        }
        surface = mix(wall, glass * untint, window);

        // The sky, or the city below the horizon, mirrored in the glass by day;
        // panes are never quite parallel.
        vec3 mirrored = reflect(view, facing);
        float rise = dot(mirrored, upEye) + (random - 0.5) * 0.10 * near;
        vec3 sky = mix(vec3(0.55, 0.65, 0.74), vec3(0.10, 0.24, 0.50), smoothstep(0.0, 0.7, rise));
        sky = mix(vec3(0.13, 0.135, 0.13), sky, smoothstep(-0.16, 0.06, rise));
        float glint = pow(max(0.0, dot(mirrored, sunEye)), 220.0) * step(0.001, sun);
        float fresnel = (curtain ? 0.30 : 0.10) + 0.65 * pow(1.0 - clamp(-dot(view, facing), 0.0, 1.0), 4.0);
        vec3 metal = !curtain || kind < 0.85 ? vec3(1.0) : vec3(1.0, 0.80, 0.58);
        glow += (sky * metal * fresnel + vec3(1.0, 0.9, 0.72) * glint * (curtain ? 1.6 : 0.5)) * untint * window * (1.0 - night);

        // Night: offices light whole stretches of a floor, homes single windows.
        float share = 0.14 + 0.24 * cityHash(vec2(number, 11.0));
        float lot = curtain ? cityHash(vec2(floor(q.x / 6.0), pane.y) + 5.0 * number) : random;
        // Lights stay distinct farther out than window frames do; beyond that, a dim glow.
        float apart = 1.0 - smoothstep(0.7, 1.8, max(curtain ? w.x / 6.0 : w.x, w.y));
        float lit = mix(0.35 * share, step(1.0 - share, lot) * mix(0.8, 0.6 + 0.4 * random, near), apart);
        lit = mix(lit, step(0.45, random), shop);
        vec3 lamp = curtain ? vec3(1.0, 0.86, 0.66) : mix(vec3(1.0, 0.66, 0.34), vec3(1.0, 0.82, 0.58), random);
        glow += lamp * untint * window * lit * mix(1.15, 0.40 + 0.55 * fract(q.y), near) * night;
      }

      vec3 color = surface * light + glow;
      return mix(color, pow(cityHaze(night), vec3(2.2)) * untint, cityHazeAmount(length(eye)) * hazy);
    }
`;

/**
 * The same facades on Cesium's OSM Buildings, the backdrop of the shows. The
 * per-building tint and number come from the model's own styling uniforms
 * (guarded by HAS_SELECTED_FEATURE_ID; tests/cityFacade.test.mjs checks that
 * Cesium still has them); Cesium multiplies the finished colour by the tint.
 */
export function cityShader(up: Cartesian3): CustomShader {
  return new CustomShader({
    lightingModel: LightingModel.UNLIT,
    uniforms: {
      // Copies: setting a uniform writes into the object given here.
      u_siteUp: { type: UniformType.VEC3, value: Cartesian3.clone(up) },
      /** Towards the Sun, Earth-fixed. */
      u_sun: { type: UniformType.VEC3, value: Cartesian3.clone(up) },
      u_night: { type: UniformType.FLOAT, value: 0 },
    },
    varyings: { v_local: VaryingType.VEC3, v_facing: VaryingType.VEC3 },
    // Tile model axes are not guaranteed to be Z-up. Project model positions
    // into a basis whose up vector is the site's geodetic normal in model space.
    vertexShaderText: `void vertexMain(VertexInput vsInput, inout czm_modelVertexOutput vsOutput) {
      vec3 upMC = normalize((czm_inverseModel * vec4(u_siteUp, 0.0)).xyz);
      vec3 reference = abs(upMC.x) < 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
      vec3 eastMC = normalize(cross(reference, upMC));
      vec3 northMC = cross(upMC, eastMC);
      vec3 p = vsInput.attributes.positionMC;
      vec3 n = vsInput.attributes.normalMC;
      v_local = vec3(dot(p, eastMC), dot(p, northMC), dot(p, upMC));
      v_facing = vec3(dot(n, eastMC), dot(n, northMC), dot(n, upMC));
    }`,
    fragmentShaderText: `${FACADE_GLSL}
    void fragmentMain(FragmentInput fsInput, inout czm_modelMaterial material) {
      vec3 tint = vec3(1.0);
      float number = 0.0;
      #ifdef HAS_SELECTED_FEATURE_ID
      int featureId = fsInput.featureIds.SELECTED_FEATURE_ID;
      number = float(featureId);
      if (featureId < model_featuresLength) {
        ivec2 size = textureSize(model_batchTexture, 0);
        tint = texelFetch(model_batchTexture, ivec2(featureId % size.x, featureId / size.x), 0).rgb;
      }
      #endif
      // Heights above the street are unknown here: no shop fronts, no dimmer ground floors.
      material.diffuse = cityFacade(v_local, normalize(v_facing), fsInput.attributes.positionEC, normalize(fsInput.attributes.normalEC), tint, number, 60.0,
        normalize(czm_viewRotation * u_siteUp), normalize(czm_viewRotation * u_sun), u_night, 0.0);
    }`,
  });
}
