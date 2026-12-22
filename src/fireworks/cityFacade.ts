import {
  Cesium3DTileStyle, CustomShader, LightingModel, Math as CesiumMath, UniformType, VaryingType, type Cartesian3,
} from "cesium";

interface Site { longitude: number; latitude: number }

/** Which buildings show, by the distance of each one's own centre from the site: beyond `clearRadius`, within `radius` (metres; 0: no limit). */
function showCondition(site: Site, clearRadius: number, radius: number): string {
  // Degrees of latitude and (scaled) longitude are about 111.32 km anywhere.
  const scale = Math.cos(CesiumMath.toRadians(site.latitude));
  const degrees = (metres: number) => (metres / 111_320).toFixed(7);
  const distance = `distance(vec2(Number(\${feature['cesium#longitude']}) * ${scale.toFixed(6)}, Number(\${feature['cesium#latitude']})), vec2(${(site.longitude * scale).toFixed(6)}, ${site.latitude.toFixed(6)}))`;
  const conditions = [];
  if (clearRadius > 0) conditions.push(`${distance} > ${degrees(clearRadius)}`);
  // Negated, so that a building without a recorded centre stays.
  if (radius > 0) conditions.push(`!(${distance} > ${degrees(radius)})`);
  return conditions.join(" && ");
}

// Wall tints. The shader draws a curtain wall where the tint is bluer than it
// is red, and masonry with separate windows otherwise.
const GLASS = ["#b4c8d8", "#a3bccb", "#c2ced6", "#9fb4c6"];
const MASONRY = ["#ead9c0", "#d3a48d", "#f2ebdf", "#ddd5c8", "#dfc4a4", "#f7f3ea"];

const pick = (tints: string[], when: string): [string, string][] =>
  tints.map((tint, i) => [i < tints.length - 1 ? `${when} && \${pick} % ${tints.length} === ${i}` : when, `color('${tint}')`]);

/**
 * Each building's wall tint, from its OSM colour where tagged, else from its
 * use and height; also hides buildings nearer than `clearRadius` or, unless 0,
 * farther than `radius` (metres).
 * The choice of material is illustrative: OSM rarely records it.
 */
export function cityStyle(site: Site, clearRadius = 0, radius = 0): Cesium3DTileStyle {
  const kind = (names: string[]) => "(" + names.map((name) => `\${feature['building']} === '${name}'`).join(" || ") + ")";
  return new Cesium3DTileStyle({
    defines: {
      height: "Number(${feature['cesium#estimatedHeight']})",
      pick: "Number(${feature['elementId']})",
    },
    color: {
      conditions: [
        ["Boolean(${feature['cesium#color']})", "mix(color(${feature['cesium#color']}), color('#ffffff'), 0.35)"],
        ...pick(MASONRY, kind(["apartments", "residential", "house", "terrace", "church", "cathedral", "school"])),
        ...pick(GLASS, "(${height} >= 60 || ${height} >= 25 && " + kind(["office", "commercial", "hotel"]) + ")"),
        ...pick(MASONRY, "true"),
      ],
    },
    ...(clearRadius > 0 || radius > 0 ? { show: showCondition(site, clearRadius, radius) } : {}),
  });
}

/**
 * Procedural facades for the OSM building blocks: curtain walls and masonry
 * with windows, flat and pitched roofs, and lit windows at night (`u_night`).
 *
 * The per-building tint and number come from the model's own styling uniforms
 * (guarded by HAS_SELECTED_FEATURE_ID; tests/cityFacade.test.mjs checks that
 * Cesium still has them). Cesium multiplies the finished colour by the tint,
 * so what must not be tinted is divided by it here.
 */
export function cityShader(up: Cartesian3): CustomShader {
  return new CustomShader({
    lightingModel: LightingModel.PBR,
    uniforms: {
      u_siteUp: { type: UniformType.VEC3, value: up },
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
    fragmentShaderText: `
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
    // Skylight on a surface with this upward component: keeps shaded walls readable.
    vec3 cityFill(vec3 diffuse, float upward) {
      return diffuse * mix(vec3(0.13, 0.16, 0.20) * (1.0 + 0.5 * upward), vec3(0.022, 0.028, 0.045), u_night);
    }
    // The Sun below the horizon would still light walls facing it: nothing but
    // the fill and the lamps at night.
    void cityUnlit(inout czm_modelMaterial material) {
      material.diffuse *= 1.0 - u_night;
      material.specular *= 1.0 - u_night;
    }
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
      vec3 untint = 1.0 / max(czm_gammaCorrect(tint), vec3(0.15));
      float seed = cityHash(vec2(number, 7.0));
      vec3 p = v_local;
      vec3 n = normalize(v_facing);
      float shade = 0.88 + 0.12 * cityHash(vec2(number, 3.0));

      if (abs(n.z) > 0.35) {
        // Roofs: grey felt or gravel with plant boxes when flat, tiles when pitched.
        vec2 cell = floor(p.xy / 5.0);
        vec2 inside = fract(p.xy / 5.0);
        float blur = max(fwidth(p.x), fwidth(p.y)) / 5.0;
        float detail = 1.0 - smoothstep(0.15, 0.5, blur);
        if (n.z > 0.94) {
          float box = step(0.86, cityHash(cell + number)) * step(0.2, inside.x) * step(inside.x, 0.75) * step(0.25, inside.y) * step(inside.y, 0.7);
          vec3 felt = mix(vec3(0.30, 0.30, 0.29), vec3(0.47, 0.45, 0.42), seed);
          felt *= 0.92 + 0.16 * cityHash(floor(p.xy / 1.3)) * detail;
          material.diffuse = mix(felt, vec3(0.62, 0.63, 0.64), box * detail) * untint;
        } else {
          float course = cityBand(p.z / 0.35, 0.0, 0.8, max(fwidth(p.z / 0.35), 1e-4));
          material.diffuse = mix(vec3(0.33, 0.17, 0.12), vec3(0.20, 0.22, 0.25), step(0.45, seed)) * (0.75 + 0.25 * course) * untint;
        }
        material.specular = vec3(0.03);
        material.roughness = 0.95;
        material.emissive += cityFill(material.diffuse, n.z);
        cityUnlit(material);
        return;
      }

      // Walls: metres along the wall and up it.
      bool curtain = tint.b > tint.r + 0.015;
      float along = dot(p.xy, normalize(vec2(-n.y, n.x) + vec2(1e-5, 0.0)));
      vec2 module = curtain ? vec2(1.6, 3.9) : vec2(2.6 + 1.2 * seed, 3.2);
      vec2 q = vec2(along, p.z) / module;
      vec2 w = max(fwidth(q), vec2(1e-4));
      vec4 opening = curtain
        ? (seed < 0.4 ? vec4(0.0, 1.0, 0.24, 0.97) : vec4(0.07, 0.93, 0.10, 0.96))
        : (seed < 0.25 ? vec4(0.03, 0.97, 0.34, 0.82) : vec4(0.27, 0.73, 0.26, 0.80));
      float window = cityBand(q.x, opening.x, opening.y, w.x) * cityBand(q.y, opening.z, opening.w, w.y);
      vec2 pane = floor(q);
      float near = 1.0 - smoothstep(0.35, 1.0, max(w.x, w.y));
      float random = cityHash(pane + 17.0 * number);

      vec3 wall = vec3(0.92) * shade;
      // A string course every few storeys breaks up tall masonry.
      if (!curtain) wall *= 1.0 - 0.16 * cityBand(q.y / 4.0, 0.0, 0.05, max(w.y / 4.0, 1e-4));
      vec3 glass = curtain ? mix(vec3(0.07, 0.13, 0.18), vec3(0.16, 0.25, 0.31), seed) : vec3(0.07, 0.085, 0.10);
      glass *= mix(1.0, 0.7 + 0.6 * random, near);
      material.diffuse = mix(wall, glass * untint, window);
      material.specular = mix(vec3(0.03), vec3(curtain ? 0.22 : 0.10), window);
      material.roughness = mix(0.92, curtain ? 0.12 : 0.25, window);
      material.emissive += cityFill(material.diffuse, 0.0);

      // The sky, or the city below the horizon, mirrored in the glass by day.
      vec3 view = normalize(fsInput.attributes.positionEC);
      vec3 facing = normalize(fsInput.attributes.normalEC);
      vec3 mirrored = reflect(view, facing);
      float rise = dot(mirrored, normalize(czm_viewRotation * u_siteUp));
      vec3 sky = mix(vec3(0.66, 0.74, 0.80), vec3(0.20, 0.38, 0.62), smoothstep(0.0, 0.7, rise));
      sky = mix(vec3(0.20, 0.21, 0.21), sky, smoothstep(-0.12, 0.06, rise));
      float fresnel = (curtain ? 0.24 : 0.10) + 0.7 * pow(1.0 - clamp(-dot(view, facing), 0.0, 1.0), 4.0);
      material.emissive += sky * untint * fresnel * window * mix(1.0, 0.8 + 0.4 * random, near) * (1.0 - u_night);

      // Night: offices light whole stretches of a floor, homes single windows.
      float share = 0.14 + 0.24 * cityHash(vec2(number, 11.0));
      float lot = curtain ? cityHash(vec2(floor(q.x / 6.0), pane.y) + 5.0 * number) : random;
      // Lights stay distinct farther out than window frames do; beyond that, a dim glow.
      float apart = 1.0 - smoothstep(0.7, 1.8, max(curtain ? w.x / 6.0 : w.x, w.y));
      float lit = mix(0.35 * share, step(1.0 - share, lot) * mix(0.8, 0.6 + 0.4 * random, near), apart);
      vec3 lamp = curtain ? vec3(1.0, 0.86, 0.66) : mix(vec3(1.0, 0.66, 0.34), vec3(1.0, 0.82, 0.58), random);
      material.emissive += lamp * untint * window * lit * mix(0.75, 0.45 + 0.5 * fract(q.y), near) * u_night;
      cityUnlit(material);
    }`,
  });
}
