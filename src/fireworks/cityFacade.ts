import { SHOP_SHEET, TRADES } from "./cityShops.ts";
import { MATERIALS } from "./landmarks/shape.ts";
const GLAZE = Object.keys(MATERIALS).indexOf("glaze"), LAMP = Object.keys(MATERIALS).indexOf("lamp");
const STEEL = Object.keys(MATERIALS).indexOf("steel");

/**
 * The air between the eye and the city: the colour everything fades to, and how
 * far it has faded (display values). `air` names a vec4 uniform: dusk, a grey sky
 * and fog from 0 to 1, and the eye's height in metres.
 */
export const hazeGlsl = (air: string) => `
  // Set before use: how far the line of sight points towards the Sun (-1 to 1, level), and the height of what is looked at.
  float cityToward = 0.0;
  float cityAt = 0.0;
  // Mountain air is clearer (below 1), and mountains may stand in front of the Sun (0).
  float cityThin = 1.0;
  float citySunShare = 1.0;
  // Near the ground fog is dense; towers stand out of it.
  const float FOG_TOP = 95.0;
  vec3 cityHaze(float night) {
    vec3 color = mix(vec3(0.72, 0.815, 0.905), vec3(0.105, 0.105, 0.135), night);
    vec3 dusk = mix(vec3(0.42, 0.38, 0.49), vec3(0.93, 0.58, 0.36), smoothstep(-0.35, 1.0, cityToward));
    color = mix(color, dusk, ${air}.x);
    float grey = dot(color, vec3(0.3, 0.5, 0.2));
    color = mix(color, vec3(grey) * vec3(0.76, 0.80, 0.84), 0.85 * ${air}.y);
    return mix(color, mix(vec3(0.80, 0.82, 0.83), vec3(0.200, 0.165, 0.140), night) * mix(vec3(1.0), vec3(1.25, 0.98, 0.85), ${air}.x), 0.75 * ${air}.z);
  }
  float cityHazeAmount(float metres) {
    float clear = 1.0 - exp(-pow(metres * mix(cityThin, 1.0, ${air}.y) / mix(10500.0, 4300.0, ${air}.y), 1.5));
    if (${air}.z <= 0.0) return clear;
    float a = max(${air}.w, 0.0), b = max(cityAt, 0.0);
    float dense = abs(a - b) < 2.0 ? exp(-a / FOG_TOP) : FOG_TOP * (exp(-b / FOG_TOP) - exp(-a / FOG_TOP)) / (a - b);
    return 1.0 - (1.0 - clear) * exp(-${air}.z * metres * (dense / 330.0 + 1.0 / 9000.0));
  }
  // Sunlight reaching the city, and the light of the sky.
  vec3 citySunColor() { return mix(vec3(1.78, 1.50, 1.13), vec3(3.4, 1.45, 0.52), ${air}.x) * (1.0 - 0.93 * max(${air}.y, 0.8 * ${air}.z)) * citySunShare; }
  vec3 citySkyColor(float up) {
    vec3 color = mix(vec3(0.185, 0.175, 0.160), vec3(0.27, 0.355, 0.50), up);
    color = mix(color, mix(vec3(0.22, 0.15, 0.14), vec3(0.34, 0.33, 0.50), up), ${air}.x);
    return mix(color, vec3(mix(0.20, 0.42, up)) * vec3(0.96, 1.0, 1.05), max(${air}.y, ${air}.z));
  }
`;
export const HAZE_GLSL = hazeGlsl("u_air");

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
 * What stands around a place, from a map of roof heights (cityPlan.ts:
 * drawHeights): whether the Sun reaches it, how much sky it sees, and what is
 * mirrored in a pane. Also wanted: u_season (spring, autumn, winter, lying snow) and u_wet. Wants u_lean (coarser steps), u_heights, u_top (the highest roof), u_half (half the map's side, 0 for no
 * map) and u_sunLocal (towards the Sun, in the city's frame).
 */
export const HEIGHTS_GLSL = `
    float cityRoof(vec2 p) { return textureLod(u_heights, p / (2.0 * u_half) + 0.5, 0.0).r * 637.5; }
    float citySunlit(vec3 p, vec3 n) {
      if (u_half <= 0.0 || u_sunLocal.z < 0.04) return 1.0;
      vec3 from = p + n * 3.2;
      float open = 1.0, t = 4.0;
      for (int i = 0; i < (u_lean ? 8 : 13); i++) {
        vec3 at = from + u_sunLocal * t;
        // The edge of a shadow is softer the farther off it is cast from.
        open = min(open, 1.0 - smoothstep(0.0, 1.0, (cityRoof(at.xy) - at.z) / (2.0 + 0.03 * t)));
        if (open < 0.01 || at.z > u_top) break;
        t *= 1.0 + (u_lean ? 0.75 : 0.40) * (0.75 + 0.25 * u_sunLocal.z);
      }
      return open;
    }
    float citySky(vec3 p, vec3 n) {
      if (u_half <= 0.0) return 1.0;
      if (n.z > 0.5) {
        float wall = 0.0;
        for (int i = 0; i < 4; i++) { float a = 0.8 + 1.5708 * float(i); wall += smoothstep(2.0, 14.0, cityRoof(p.xy + 6.5 * vec2(cos(a), sin(a))) - p.z); }
        return 1.0 - 0.14 * wall;
      }
      float close = smoothstep(-4.0, 16.0, cityRoof(p.xy + n.xy * 11.0) - p.z), across = smoothstep(-6.0, 34.0, cityRoof(p.xy + n.xy * 28.0) - p.z);
      return 1.0 - 0.34 * close - 0.30 * across;
    }
`;

/**
 * Procedural facades: curtain walls and masonry with windows and the rooms
 * behind them, shop fronts at street level, flat and pitched roofs. It does its
 * own lighting: sun with the shadows of other buildings, sky, and the
 * surroundings mirrored in the glass.
 *
 * `p` and `n`: position and normal in metres with z up; `ray`: from the eye, in
 * the same frame; `far`: distance to the eye; `march`: 1 to work out shadows
 * here, 0 where the scene's shadow map does.
 * Returns a linear colour, to be multiplied by the tint once converted for
 * display; what must not be tinted is divided by it here.
 */
export const FACADE_GLSL = `${HAZE_GLSL}${HEIGHTS_GLSL}
    // Set before use: metres along the wall, how long it is (0: unknown) and how high.
    vec3 cityWall = vec3(0.0);
    float cityHash(vec2 p) {
      vec3 q = fract(vec3(p.xyx) * 0.1031);
      q += dot(q, q.yzx + 33.33);
      return fract((q.x + q.y) * q.z);
    }
    float cityNoise(vec2 p) {
      vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(cityHash(i), cityHash(i + vec2(1.0, 0.0)), f.x), mix(cityHash(i + vec2(0.0, 1.0)), cityHash(i + vec2(1.0, 1.0)), f.x), f.y);
    }
    // How much of a pixel of width w falls in the part a..b of each unit: windows
    // blend into an even tone in the distance instead of flickering.
    float cityBand(float x, float a, float b, float w) {
      vec2 e = vec2(x - 0.5 * w, x + 0.5 * w);
      vec2 area = floor(e) * (b - a) + clamp(fract(e) - a, 0.0, b - a);
      return mix(clamp((area.y - area.x) / w, 0.0, 1.0), b - a, smoothstep(0.45, 0.95, w));
    }
    vec3 cityDaylight(vec3 n, float sunlit, float sky) {
      return citySunColor() * max(0.0, dot(n, u_sunLocal)) * sunlit + citySkyColor(0.5 + 0.5 * n.z) * sky;
    }
    // Snow lies on what faces up, thinner where wind and warmth have been at it.
    vec3 citySnow(vec3 surface, vec3 p, float flatness, vec3 untint) {
      if (u_season.w <= 0.0) return surface;
      float cover = smoothstep(0.0, 0.35, u_season.w * 1.25 - 0.75 * cityNoise(p.xy / 6.0) - 0.15 * cityNoise(p.xy / 1.3));
      return mix(surface, vec3(0.74, 0.77, 0.82) * untint, cover * flatness * 0.95);
    }
    // What stands on the roofs: plain surfaces in the same light. lamp: 1 for a warning light.
    vec3 cityFitting(vec3 p, vec3 n, float far, vec3 tint, float number, float lamp, float night, float march) {
      vec3 untint = pow(1.0 / max(tint, vec3(0.2)), vec3(2.2));
      float sunlit = night < 1.0 && march > 0.5 ? citySunlit(p, n) : 1.0;
      vec3 surface = vec3(0.42 + 0.30 * cityHash(vec2(number, 41.0))) * mix(cityDaylight(n, sunlit, 1.0), vec3(0.026, 0.032, 0.052), night);
      surface *= 0.86 + 0.28 * cityNoise(vec2(dot(p.xy, vec2(0.7, 0.3)), p.z) * 0.9);
      // Louvres round the sides, fans on top; an even tone from farther off.
      if (abs(n.z) < 0.35) surface *= 1.0 - 0.42 * cityBand(p.z / 0.45, 0.0, 0.5, max(fwidth(p.z / 0.45), 1e-4));
      else if (n.z > 0.9) {
        vec2 cell = fract(p.xy / 2.4) - 0.5;
        surface *= 1.0 - 0.45 * (1.0 - smoothstep(0.30, 0.36, length(cell))) * (1.0 - smoothstep(0.15, 0.5, max(fwidth(p.x), fwidth(p.y)) / 2.4)) * step(0.35, cityHash(vec2(number, 43.0)));
      }
      if (n.z > 0.9) surface = mix(surface, vec3(0.74, 0.77, 0.82) * mix(cityDaylight(n, sunlit, 1.0), vec3(0.030, 0.035, 0.055), night) * untint, 0.9 * u_season.w);
      surface += vec3(2.2, 0.8, 0.7) * lamp * mix(0.15, 1.0, night);
      return mix(surface, pow(cityHaze(night), vec3(2.2)) * untint, cityHazeAmount(far));
    }
    // Corrugated iron, painted: ribs down the slope from near, faded and rusty in places.
    vec3 cityIronRoof(vec3 p, vec3 n, float far, vec3 tint, float number, float night, float march) {
      vec3 untint = pow(1.0 / max(tint, vec3(0.2)), vec3(2.2));
      float sunlit = night < 1.0 && march > 0.5 ? citySunlit(p, n) : 1.0;
      vec3 light = mix(cityDaylight(n, sunlit, 1.0), vec3(0.034, 0.040, 0.062), night);
      float along = dot(p.xy, normalize(vec2(-n.y, n.x) + 1e-5)), rib = along / 0.32;
      float worn = 0.6 * cityNoise(p.xy * 0.55) + 0.4 * cityNoise(vec2(along * 3.0, p.z * 0.4));
      vec3 surface = vec3(0.72 + 0.34 * cityHash(vec2(number, 41.0))) * (0.84 + 0.32 * worn);
      surface *= 1.0 + 0.22 * sin(rib * 6.2831853) * (1.0 - smoothstep(0.18, 0.5, fwidth(rib)));
      surface *= 1.0 - 0.10 * step(0.93, fract(along / 2.9)) * (1.0 - smoothstep(0.1, 0.4, fwidth(along)));
      surface = mix(surface, vec3(0.34, 0.19, 0.12) * untint, 0.55 * smoothstep(0.70, 0.86, worn) * step(0.6, cityHash(vec2(number, 47.0))));
      surface = mix(surface, vec3(0.80, 0.83, 0.88) * untint, smoothstep(0.35, 0.6, n.z) * u_season.w * (0.72 + 0.28 * smoothstep(0.35, 0.55, worn)));
      return mix(surface * light, pow(cityHaze(night), vec3(2.2)) * untint, cityHazeAmount(far));
    }
    // A room of size R seen through its window at "at" (metres from its lower left corner); d goes inwards along z.
    vec3 cityRoom(vec2 at, vec3 d, vec3 R, vec2 id, float curtain) {
      float a = cityHash(id), b = cityHash(id + 11.3);
      vec3 inv = 1.0 / max(abs(d), vec3(1e-3));
      vec3 t = vec3((d.x > 0.0 ? R.x - at.x : at.x) * inv.x, (d.y > 0.0 ? R.y - at.y : at.y) * inv.y, R.z * inv.z);
      float hit = min(t.x, min(t.y, t.z));
      vec3 h = vec3(at, 0.0) + d * hit;
      vec3 walls = mix(vec3(0.78, 0.70, 0.58), vec3(0.72, 0.76, 0.78), a);
      // Light comes from the ceiling and thins out towards the floor and the window.
      float fall = 0.30 + 0.55 * h.y / R.y + 0.15 * h.z / R.z;
      vec3 color;
      if (hit == t.y) {
        float panel = smoothstep(0.30, 0.22, abs(fract(h.x / 1.8) - 0.5)) * smoothstep(0.34, 0.26, abs(fract(h.z / 2.4) - 0.5));
        color = d.y > 0.0 ? vec3(0.62) + vec3(1.5) * panel * curtain : mix(vec3(0.20, 0.15, 0.11), vec3(0.20, 0.21, 0.23), curtain) * (0.7 + 0.3 * b);
      } else {
        color = walls * fall;
        // Shelves, desks and people, as dark shapes against the wall.
        float along = hit == t.z ? h.x : h.z, thing = cityHash(vec2(floor(along / 0.9), id.x + 3.0 * id.y));
        color *= 1.0 - 0.60 * step(h.y, 0.5 + 1.5 * thing * thing) * step(0.25, thing);
      }
      return color;
    }
    vec3 cityMirroredSky(vec3 m, float night) {
      vec3 low = mix(vec3(0.44, 0.53, 0.62), vec3(0.024, 0.024, 0.032), night), high = mix(vec3(0.09, 0.20, 0.42), vec3(0.004, 0.006, 0.014), night);
      float toward = dot(normalize(m.xy + 1e-5), normalize(u_sunLocal.xy + 1e-5));
      low = mix(low, mix(vec3(0.17, 0.13, 0.22), vec3(1.15, 0.42, 0.13), smoothstep(-0.2, 1.0, toward)), u_air.x);
      high = mix(high, vec3(0.045, 0.060, 0.15), u_air.x);
      vec3 sky = mix(low, high, smoothstep(0.0, 0.65, m.z));
      return mix(sky, vec3(mix(0.36, 0.030, night)), max(u_air.y, u_air.z) * 0.85);
    }
    // What a ray from p meets: the sky, or a building it is mirrored from (w: 1).
    vec4 cityMirror(vec3 p, vec3 m, float night) {
      vec3 sky = cityMirroredSky(m, night);
      if (u_half <= 0.0) return vec4(m.z > 0.0 ? sky : sky * 0.3, 0.0);
      float t = 9.0;
      for (int i = 0; i < (u_lean ? 7 : 12); i++) {
        vec3 at = p + m * t;
        float over = cityRoof(at.xy) - at.z;
        if (at.z < 0.0) return vec4(mix(vec3(0.15, 0.15, 0.145), vec3(0.020, 0.014, 0.008), night), 1.0);
        if (over > 0.0) {
          // Its own windows, too blurred to count.
          float rows = 0.75 + 0.25 * step(0.4, fract(at.z / 4.0)), tone = 0.13 + 0.16 * cityHash(floor(at.xy / 26.0));
          float lit = step(0.72, cityHash(vec2(floor(at.z / 4.0), floor((at.x + at.y) / 5.0))));
          return vec4(mix(vec3(tone) * vec3(1.02, 1.0, 0.97) * rows * (0.55 + 0.45 * smoothstep(0.0, 60.0, at.z)), vec3(0.16, 0.115, 0.065) * lit + 0.006, night), smoothstep(0.0, 6.0 + 0.10 * t, over));
        }
        t *= u_lean ? 1.80 : 1.40;
        if (at.z > u_top && m.z > 0.0) break;
      }
      return vec4(sky, 0.0);
    }
    // Landmark models (landmarks/shape.ts): solid surfaces, floodlit from below at night; mirroring roofs and shining lamps.
    vec3 cityLandmark(vec3 p, vec3 n, vec3 ray, float far, vec3 tint, float material, float night, float march) {
      vec3 untint = pow(1.0 / max(tint, vec3(0.2)), vec3(2.2));
      float sunlit = night < 1.0 && march > 0.5 && dot(n, u_sunLocal) > 0.0 ? citySunlit(p, n) : 1.0, lamps = max(night, min(1.0, 1.7 * night * u_air.x));
      vec3 color;
      if (material > ${(LAMP - 0.5).toFixed(1)}) color = vec3(0.60) * mix(cityDaylight(n, sunlit, 1.0), vec3(1.7), lamps);
      else if (material > ${(GLAZE - 0.5).toFixed(1)}) {
        vec3 m = reflect(ray, n);
        vec4 met = cityMirror(p + n * 4.0, m, night);
        float fresnel = 0.34 + 0.60 * pow(1.0 - clamp(-dot(ray, n), 0.0, 1.0), 4.0);
        color = mix(cityMirroredSky(m, night), met.rgb, met.w) * fresnel * untint * 0.9 + vec3(0.05) * cityDaylight(n, sunlit, 1.0) * (1.0 - night);
        color += vec3(0.16, 0.12, 0.07) * lamps * untint;
      } else {
        // Weathered a little; rain has run down the walls.
        float stain = 0.86 + 0.16 * cityNoise(vec2(dot(p.xy, vec2(0.8, 0.6)) * 0.6, p.z * 0.06)) + 0.08 * (cityNoise(p.xy * 0.7 + p.z * 0.5) - 0.5);
        color = vec3(0.80) * stain * mix(cityDaylight(n, sunlit, citySky(p, n)), vec3(0.026, 0.031, 0.052), night);
        color = citySnow(color, p, smoothstep(0.55, 0.85, n.z), untint);
        // Floodlights stand around its foot and on its ledges: faces turned up stay dark, and the metal ribs of a skyscraper are hardly reached.
        lamps *= 1.0 - 0.82 * smoothstep(40.0, 130.0, p.z) * (1.0 - step(0.5, abs(material - ${STEEL.toFixed(1)})));
        color += vec3(0.62, 0.46, 0.27) * stain * lamps * (0.35 + 0.65 * max(0.0, -dot(n, ray))) * mix(1.0, 0.45, smoothstep(0.2, 0.9, n.z));
      }
      return mix(color, pow(cityHaze(night), vec3(2.2)) * untint, cityHazeAmount(far));
    }
    // A shop seen through its window: at (metres along the bay, height), looking along d (along, up, into the wall). Goods on shelves, a counter, lamps; something on show behind the pane.
    vec3 cityShop(vec2 at, vec3 d, vec2 id) {
      float kind = cityHash(id + 41.0), warm = cityHash(id + 13.0);
      // On show, 0.7 m behind the pane: figures, or things on stands.
      vec2 show = at + d.xy / d.z * 0.7;
      if (abs(show.x - 2.2) < 2.0 && show.y < 2.3) {
        float cell = floor(show.x / 0.95), x = fract(show.x / 0.95) * 0.95 - 0.475, pick = cityHash(vec2(cell, id.x + id.y * 7.0)), h = show.y - 0.5;
        vec3 dye = 0.10 + 0.55 * vec3(cityHash(vec2(pick, 1.0)), cityHash(vec2(pick, 2.0)), cityHash(vec2(pick, 3.0))) * mix(vec3(1.0, 0.8, 0.65), vec3(0.75, 0.85, 1.0), cityHash(vec2(pick, 4.0)));
        if (kind < 0.45 && pick > 0.25) {
          float wide = h < 0.75 ? 0.10 + 0.13 * smoothstep(0.75, 0.05, abs(h - 0.35)) : h < 1.28 ? 0.13 + 0.07 * smoothstep(0.80, 1.2, h) - 0.09 * smoothstep(1.2, 1.28, h) : 0.0;
          if (h > 0.0 && abs(x) < wide) return dye * (0.75 + 0.35 * (0.5 - x / max(wide, 0.01) * 0.5));
          if (length(vec2(x, (h - 1.42) * 0.8)) < 0.085) return vec3(0.55, 0.50, 0.45);
        } else if (kind >= 0.45 && pick > 0.3) {
          float stand = 0.25 + 0.55 * fract(pick * 7.0), big = 0.12 + 0.12 * fract(pick * 13.0);
          if (h > 0.0 && h < stand && abs(x) < 0.21) return vec3(0.50, 0.47, 0.42) * (0.8 + 0.3 * step(0.0, x));
          if (h >= stand && h < stand + big * 1.7 && abs(x) < big * (fract(pick * 29.0) > 0.5 ? 1.0 : sqrt(max(0.0, 1.0 - pow((h - stand) / (big * 1.7), 2.0))))) return dye * 1.1;
        }
        if (h < 0.0 && h > -0.06) return vec3(0.45, 0.40, 0.33);
      }
      // The room: 4.4 wide, 3.6 high, 5.5 deep.
      vec3 t = vec3((d.x > 0.0 ? 4.4 - at.x : at.x) / max(abs(d.x), 1e-4), (d.y > 0.0 ? 3.6 - at.y : at.y) / max(abs(d.y), 1e-4), 5.5 / d.z);
      float hit = min(t.x, min(t.y, t.z)); vec3 q = vec3(at + d.xy * hit, d.z * hit);
      vec3 wall = mix(vec3(0.60, 0.54, 0.46), vec3(0.62, 0.64, 0.64), warm);
      float deep = 1.0 - 0.07 * q.z;
      if (hit == t.y) {
        if (d.y > 0.0) { vec2 spot = fract(q.xz / vec2(1.1, 1.4)) - 0.5; return length(spot * vec2(1.1, 1.4)) < 0.10 ? vec3(3.0, 2.7, 2.2) : wall * 0.95; }
        return mix(vec3(0.30, 0.19, 0.11), vec3(0.36, 0.35, 0.33), step(0.5, fract(warm * 7.0))) * (0.85 + 0.2 * step(0.5, fract(q.x / 0.6 + 0.5 * floor(q.z / 0.6)))) * deep;
      }
      float s = hit == t.x ? q.z : q.x, shelf = q.y / 0.42, up = fract(shelf);
      if (q.y > 0.35 && q.y < 2.5) {
        if (up < 0.07) return vec3(0.34, 0.25, 0.17) * deep;
        vec2 good = vec2(floor(s / 0.17), floor(shelf)); float g = cityHash(good + id * 3.0), tall = 0.35 + 0.55 * cityHash(good + id + 9.0);
        if (g > 0.18 && up < tall && abs(fract(s / 0.17) - 0.5) < 0.42) return mix(vec3(g, fract(g * 7.3), fract(g * 13.7)), mix(vec3(0.42, 0.32, 0.22), vec3(0.30, 0.33, 0.36), kind), 0.82) * (0.35 + 0.55 * fract(g * 31.0)) * deep;
        return wall * 0.42 * deep;
      }
      return wall * deep * 0.9;
    }
    // The same from the pictures of cityShops.ts: at and d as above; pixel: metres to a pixel of the screen; bare: nothing stands in the window (a door).
    vec4 cityShopTexel(float which, vec2 uv, vec4 cell, float pixel) {
      // uv from the upper left; cell: its place and size in pixels.
      const vec2 SHEET = vec2(${SHOP_SHEET.columns * SHOP_SHEET.wide}.0, ${SHOP_SHEET.rows * (SHOP_SHEET.room + SHOP_SHEET.window)}.0);
      float level = clamp(log2(max(1.0, pixel * float(textureSize(u_shops, 0).x) / ${(SHOP_SHEET.columns * 4.4).toFixed(1)})) - 0.3, 0.0, 5.0), edge = exp2(ceil(level)) * SHEET.x / float(textureSize(u_shops, 0).x);
      vec2 at = cell.xy + clamp(uv * cell.zw, vec2(edge), cell.zw - edge);
      return textureLod(u_shops, (at + vec2(mod(which, ${SHOP_SHEET.columns}.0) * ${SHOP_SHEET.wide}.0, floor(which / ${SHOP_SHEET.columns}.0) * ${SHOP_SHEET.room + SHOP_SHEET.window}.0)) / SHEET, level);
    }
    vec3 cityShopPicture(vec2 at, vec3 d, float which, float pixel, bool bare) {
      vec2 show = at + d.xy / d.z * 0.65;
      vec4 front = vec4(0.0);
      if (!bare && show.x > 0.0 && show.x < 4.4 && show.y > 0.0 && show.y < ${SHOP_SHEET.show}) front = cityShopTexel(which, vec2(show.x / 4.4, 1.0 - show.y / ${SHOP_SHEET.show}), vec4(0.0, ${SHOP_SHEET.room}.0, ${SHOP_SHEET.wide}.0, ${SHOP_SHEET.window}.0), pixel);
      if (front.a > 0.97) return pow(front.rgb, vec3(2.2));
      vec3 t = vec3((d.x > 0.0 ? 4.4 - at.x : at.x) / max(abs(d.x), 1e-4), (d.y > 0.0 ? 3.6 - at.y : at.y) / max(abs(d.y), 1e-4), 5.5 / d.z);
      vec3 q = vec3(at, 0.0) + d * min(t.x, min(t.y, t.z));
      float k = ${SHOP_SHEET.eye}.0 / (${SHOP_SHEET.eye}.0 + q.z);
      vec3 room = cityShopTexel(which, vec2(0.5 + (q.x - 2.2) * k / 4.4, 0.5 - (q.y - 1.8) * k / 3.6), vec4(0.0, 0.0, ${SHOP_SHEET.wide}.0, ${SHOP_SHEET.room}.0), pixel).rgb;
      return pow(mix(room, front.rgb, front.a), vec3(2.2));
    }
    // How much of a pixel (px metres wide) a line covers whose middle is dist away and whose half width is thick.
    float cityLine(float dist, float thick, float px) { return clamp((thick - abs(dist)) / px + 0.5, 0.0, 1.0) * min(1.0, 2.0 * thick / px); }
    // Glass buildings with a lobby at their foot instead of shops (streetPlaces.ts: lobbyOf).
    bool cityHasLobby(float number, float top) { return top > 24.0 && cityHash(vec2(number, 71.0)) < 0.66; }
    // Shops at the foot of some houses only, and two bays each (streetPlaces.ts: shopAt).
    bool cityHasShop(float number, float pair) { return cityHash(vec2(number, 89.0)) < 0.5 && cityHash(vec2(number, 97.0 + pair)) < 0.70; }
    // The other side of the street, mirrored in glass seen from the pavement: house fronts with windows, and the sky above them (w: 1 for a house).
    vec4 cityOpposite(vec3 p, vec3 m, vec3 n, vec3 across, float night, float fine) {
      float t = 24.0 / max(0.05, dot(m, n)), up = p.z + m.z * t, u = dot(p + m * t, across) / 17.0;
      float house = floor(u), a = cityHash(vec2(house, 3.0)), high = 13.0 + 26.0 * a * a, edge = 0.4 + 0.012 * t;
      vec3 tone = mix(vec3(0.30, 0.25, 0.19), vec3(0.17, 0.185, 0.20), cityHash(vec2(house, 5.0))) * (0.7 + 0.6 * cityHash(vec2(house, 9.0)));
      vec2 cell = vec2(fract(u) * (5.0 + floor(3.0 * a)), up / 3.3);
      float pane = smoothstep(0.20, 0.27, fract(cell.x)) * smoothstep(0.80, 0.73, fract(cell.x)) * smoothstep(0.20, 0.27, fract(cell.y)) * smoothstep(0.84, 0.77, fract(cell.y)) * mix(0.35, 1.0, fine);
      tone *= 1.0 - 0.62 * pane;
      tone = mix(tone, vec3(0.012, 0.011, 0.012) + vec3(0.30, 0.19, 0.09) * pane * step(0.66, cityHash(floor(cell) + house * 7.0)), night);
      if (up < 0.0) tone = mix(vec3(0.14, 0.14, 0.135), vec3(0.030, 0.022, 0.014), night);
      return vec4(tone, 1.0 - smoothstep(high - edge, high + edge, up));
    }
    // A figure of a house number in strokes; at: 0 to 0.55 and 0 to 1.
    float cityDigit(vec2 at, int digit, float px) {
      const int STROKES[10] = int[10](119, 18, 93, 91, 58, 107, 111, 82, 127, 123);
      int on = STROKES[digit]; float t = 0.062, best = 9.0;
      vec2 q = at - vec2(0.275, 0.5), a = abs(q);
      float lie = max(a.x - 0.2, 0.0);
      if ((on & 64) != 0) best = min(best, length(vec2(lie, q.y - 0.42)));
      if ((on & 8) != 0) best = min(best, length(vec2(lie, q.y)));
      if ((on & 1) != 0) best = min(best, length(vec2(lie, q.y + 0.42)));
      float up = max(abs(a.y - 0.21) - 0.21, 0.0);
      if ((on & (q.x < 0.0 ? (q.y > 0.0 ? 32 : 4) : (q.y > 0.0 ? 16 : 2))) != 0) best = min(best, length(vec2(a.x - 0.2, up)));
      return clamp((t - best) / px + 0.5, 0.0, 1.0);
    }
    // An entrance hall behind its glass: at (metres from the wall's middle, height), looking along d; ends: metres from the middle to its side walls.
    vec3 cityLobby(vec2 at, vec3 d, float ends, float high, float number, float pixel) {
      float taste = cityHash(vec2(number, 73.0)), hand = cityHash(vec2(number, 79.0)) < 0.5 ? -1.0 : 1.0, fine = 1.0 - smoothstep(0.015, 0.06, pixel);
      vec2 slope = d.xy / d.z;
      float sides = (d.x > 0.0 ? ends - at.x : at.x + ends) / max(abs(slope.x), 1e-4), roofed = high - 0.35;
      // Plants near the glass, sofas behind them, and the reception desk.
      vec2 q = at + slope * 1.2; float cell = floor(q.x / 5.0), pick = cityHash(vec2(cell, number + 3.0)), x = (fract(q.x / 5.0) - 0.3 - 0.4 * pick) * 5.0;
      if (sides > 1.2 && abs(q.x) > 3.2 && pick > 0.35 && q.y > 0.0) {
        if (q.y < 0.55 && abs(x) < 0.17 + 0.09 * q.y) return vec3(0.44, 0.42, 0.39) * (0.75 - 1.4 * x);
        float leaf = cityNoise(vec2(x, q.y) * 9.0 + number);
        if (q.y > 0.5 && length(vec2(x / 0.55, (q.y - 1.35) / 0.85)) < 0.62 + 0.55 * leaf) return vec3(0.055, 0.12, 0.040) * (0.5 + 1.5 * cityNoise(vec2(x, q.y) * 17.0));
      }
      q = at + slope * 2.7; cell = floor(q.x / 4.2 + 0.5); pick = cityHash(vec2(cell, number + 7.0)); x = (fract(q.x / 4.2 + 0.5) - 0.5) * 4.2;
      if (sides > 2.7 && abs(q.x) > 3.4 && pick > 0.45 && abs(x) < 1.05 && q.y > 0.08 && q.y < (abs(x) > 0.86 ? 0.60 : 0.78)) return mix(vec3(0.30, 0.27, 0.23), vec3(0.10, 0.13, 0.16), step(0.72, pick)) * (abs(x) < 0.86 && q.y < 0.46 ? 1.15 : 0.80) * (0.75 + 0.35 * q.y);
      if (ends > 6.5) {
        q = at + slope * 4.8; x = q.x - 4.0 * hand;
        if (abs(x) < 1.8 && q.y > 0.0 && q.y < 1.12) return q.y > 1.04 ? vec3(0.66, 0.64, 0.60) : q.y < 0.10 ? vec3(1.1, 0.85, 0.55) : (taste < 0.5 ? vec3(0.52, 0.50, 0.47) : vec3(0.24, 0.13, 0.065)) * (0.75 + 0.3 * q.y) * (1.0 - 0.3 * fine * step(fract(x / 0.6), 0.025));
        q = at + slope * 5.5; x = q.x - 4.0 * hand - 0.5;
        if (length(vec2(x, q.y - 1.62)) < 0.105) return vec3(0.36, 0.24, 0.17);
        if (q.y > 1.0 && q.y < 1.48 && abs(x) < 0.23 - 0.10 * smoothstep(1.36, 1.48, q.y)) return vec3(0.05, 0.06, 0.09);
      }
      const float BACK = 8.0;
      float rise = (d.y > 0.0 ? roofed - at.y : at.y) / max(abs(slope.y), 1e-4), z = min(BACK, min(sides, rise));
      vec3 h = vec3(at + slope * z, z);
      vec3 stuff = taste < 0.40 ? vec3(0.44, 0.255, 0.125) : taste < 0.70 ? vec3(0.64, 0.60, 0.53) : vec3(0.30, 0.175, 0.095);
      if (z == rise) {
        if (d.y > 0.0) {
          vec2 lamp = (fract(vec2(h.x / 1.8, h.z / 1.6)) - 0.5) * vec2(1.8, 1.6);
          return vec3(0.62, 0.58, 0.52) + vec3(3.4, 2.9, 2.2) * (1.0 - smoothstep(0.09, 0.12 + pixel, length(lamp)));
        }
        // Polished stone: large slabs, and the back wall upside down in them.
        vec2 slab = abs(fract(h.xz / 1.2) - 0.5);
        return (mix(vec3(0.40, 0.375, 0.34), vec3(0.16, 0.155, 0.15), step(0.62, fract(taste * 7.0))) * (0.9 + 0.2 * cityHash(floor(h.xz / 1.2))) + stuff * 0.30 * h.z / BACK) * (1.0 - 0.25 * fine * step(0.492, max(slab.x, slab.y)));
      }
      float along = z == sides ? h.z : h.x;
      vec3 color;
      // Slats of wood, or veined marble in book-matched slabs.
      if (taste < 0.40 || taste >= 0.70) color = stuff * (0.88 + 0.24 * cityNoise(vec2(along * 5.0, h.y * 0.7))) * (1.0 - 0.50 * mix(0.28, step(0.72, fract(along / 0.16)), fine));
      else {
        vec2 v = vec2(abs(fract(along / 3.2) - 0.5) * 3.2, h.y);
        float bend = cityNoise(v * 1.3 + number) + 0.4 * cityNoise(v * 4.0), vein = abs(fract(0.55 * v.x + 0.30 * v.y + 0.55 * bend) - 0.5);
        color = stuff * (0.90 + 0.14 * bend) * (1.0 - 0.28 * (1.0 - smoothstep(0.0, 0.035, vein))) * (1.0 - 0.2 * fine * step(abs(fract(along / 1.6) - 0.5), 0.006));
      }
      // Washed with light from above.
      color *= 0.62 + 1.0 * exp(-0.75 * (roofed - h.y)) * (0.65 + 0.35 * cos(along * 6.2832 / 1.8));
      if (z == BACK && ends > 5.0) {
        // Lift doors of brushed steel.
        float lift = h.x + 2.2 * hand, one = floor(-lift * hand / 2.1), door = (fract(-lift * hand / 2.1) - 0.5) * 2.1;
        if (one >= 0.0 && one < 3.0 && h.y < 2.42 && abs(door) < 0.72) color = h.y < 2.30 && abs(door) < 0.60 ? vec3(0.50, 0.49, 0.47) * (0.75 + 0.25 * h.y / 2.3 + 0.12 * cos(door * 9.0)) * (1.0 - 0.7 * step(abs(door), 0.012 + 0.5 * pixel)) : vec3(0.13, 0.12, 0.11);
        else if (one >= 0.0 && one < 3.0 && abs(door) < 0.16 && abs(h.y - 2.62) < 0.05) color = vec3(1.6, 0.75, 0.30);
      }
      return color;
    }
    vec3 cityFacade(vec3 p, vec3 n, vec3 ray, float far, vec3 tint, float number, float night, float march) {
      // The tint multiplies display values, this shader works in linear ones.
      vec3 untint = pow(1.0 / max(tint, vec3(0.2)), vec3(2.2));
      float seed = cityHash(vec2(number, 7.0)), height = p.z, lamps = max(night, min(1.0, 1.7 * night * u_air.x));
      float sunlit = night < 1.0 && march > 0.5 && dot(n, u_sunLocal) > 0.0 ? citySunlit(p, n) : 1.0, sky = citySky(p, n);
      // Streets glow at night, and the feet of the walls with them.
      vec3 light = mix(cityDaylight(n, sunlit, sky), vec3(0.026, 0.031, 0.052) + vec3(0.13, 0.075, 0.032) * exp(-height / 14.0) * step(abs(n.z), 0.5), night);
      vec3 surface;
      vec3 glow = vec3(0.0);

      // The Oriental Pearl Tower, known by its tints: one skin all round, its spheres lit at night.
      bool sphere = distance(tint, vec3(0.639, 0.294, 0.408)) < 0.01;
      bool pearl = sphere || distance(tint, vec3(0.769, 0.765, 0.753)) < 0.01;

      if (abs(n.z) > 0.35 && !pearl) {
        if (n.z > 0.94) {
          // Felt, gravel or concrete: stained by rain, patched, with faint seams.
          vec3 felt = mix(vec3(0.17, 0.17, 0.168), vec3(0.36, 0.35, 0.33), seed);
          if (u_style > 0.5 && cityHash(vec2(number, 19.0)) < 0.75) felt = (u_style < 1.5 ? vec3(0.250, 0.275, 0.310) : vec3(0.150, 0.155, 0.168)) * (0.85 + 0.3 * seed);
          else if (seed > 0.93) felt = vec3(0.13, 0.17, 0.08);
          if (seed < 0.10) felt = vec3(0.47);
          float stains = 0.5 * cityNoise(p.xy / 11.0 + number) + 0.3 * cityNoise(p.xy / 3.1) + 0.2 * cityNoise(p.xy / 0.8) * (1.0 - smoothstep(200.0, 700.0, far));
          vec2 seam = vec2(cityBand(p.x / 6.0, 0.0, 0.02, max(fwidth(p.x / 6.0), 1e-4)), cityBand(p.y / 6.0, 0.0, 0.02, max(fwidth(p.y / 6.0), 1e-4)));
          felt *= 1.0 - 0.38 * u_wet;
          surface = felt * (0.72 + 0.56 * stains) * (1.0 - 0.25 * max(seam.x, seam.y)) * untint;
          surface = citySnow(surface, p, 1.0, untint);
        } else {
          if (u_style > 0.5 && abs(n.z) < 0.62) {
            // A steep roof storey: standing seams of zinc, or slate, and dormers between them.
            vec3 along3 = normalize(vec3(-n.y, n.x, 0.0) + vec3(1e-5, 0.0, 0.0));
            float a = dot(p, along3), up = fract(p.z / 3.2 + 0.002) * step(fract(p.z / 3.2 + 0.002), 0.999), wa = max(fwidth(a), 1e-4), wz = max(fwidth(p.z / 3.2), 1e-4);
            vec3 metal = u_style < 1.5 ? vec3(0.235, 0.262, 0.300) : vec3(0.120, 0.128, 0.145);
            metal *= (0.86 + 0.28 * seed) * (0.88 + 0.24 * cityNoise(vec2(a, p.z) / 2.3)) * (1.0 - 0.28 * (u_style < 1.5 ? cityBand(a / 0.65, 0.0, 0.10, wa / 0.65) : cityBand(p.z / 0.30, 0.0, 0.18, wz * 3.2 / 0.30)));
            float bay = a / 3.1 + seed, wb = wa / 3.1, inz = clamp((up - 0.14) / wz, 0.0, 1.0) * clamp((0.78 - up) / wz, 0.0, 1.0);
            float frame = cityBand(bay, 0.26, 0.74, wb) * inz, pane = cityBand(bay, 0.34, 0.66, wb) * clamp((up - 0.20) / wz, 0.0, 1.0) * clamp((0.68 - up) / wz, 0.0, 1.0);
            surface = mix(metal, vec3(0.52, 0.50, 0.46), frame) * untint;
            surface = citySnow(surface, p, 0.45 * (1.0 - frame), untint);
            float lit = step(cityHash(vec2(floor(bay), number + 3.0)), 0.26);
            surface *= 1.0 - pane;
            glow += untint * pane * mix(vec3(0.10, 0.125, 0.155) * (0.5 + 0.8 * sky), vec3(1.0, 0.66, 0.34) * 0.75 * lit + 0.004, lamps);
          } else {
          float course = cityBand(p.z / 0.35, 0.0, 0.8, max(fwidth(p.z / 0.35), 1e-4));
          surface = mix(vec3(0.27, 0.13, 0.085), vec3(0.12, 0.135, 0.155), max(max(max(step(0.45, seed), step(cityThin, 0.99)), step(2.5, u_style)), step(tint.r + 0.015, tint.b))) * (0.75 + 0.25 * course) * (0.8 + 0.4 * cityNoise(p.xy / 2.7)) * untint;
          surface = citySnow(surface, p, smoothstep(0.35, 0.75, abs(n.z)), untint);
          }
        }
      } else {
        // Walls: metres along the wall and up it.
        bool curtain = tint.b > tint.r + 0.015;
        vec3 across = normalize(vec3(-n.y, n.x, 0.0) + vec3(1e-5, 0.0, 0.0));
        float along = dot(p, across);
        // Five kinds of curtain wall: 0 a grid of units with capped mullions, 1 upright fins, 2 sunshades along every floor, 3 frameless glass two storeys high, 4 a frame of stone or metal with deep-set panes.
        float system = curtain ? floor(5.0 * cityHash(vec2(number, 29.0))) : -1.0, own = cityHash(vec2(number, 23.0));
        vec2 module = system < -0.5 ? vec2(2.6 + 1.2 * seed, 3.2) : system < 0.5 ? vec2(1.35 + 0.45 * own, 3.9) : system < 1.5 ? vec2(1.2 + 0.6 * own, 3.8) : system < 2.5 ? vec2(2.4 + 0.8 * own, 3.9) : system < 3.5 ? vec2(1.9 + 0.6 * own, 7.8) : vec2(2.5 + 1.2 * own, 3.8);
        bool french = u_style > 0.5 && u_style < 1.5 && !curtain;
        if (french) module = vec2(2.35 + 0.5 * seed, 3.2);
        // Whole bays from corner to corner and whole storeys from the shops to the cornice, so that no window is cut.
        bool fitted = cityWall.y > 0.0 && cityThin > 0.99, stone = !curtain, lobby = curtain && fitted && cityHasLobby(number, cityWall.z);
        float run = fitted ? cityWall.x : along, bays = max(1.0, floor(cityWall.y / module.x + 0.5)), foot = lobby ? 5.6 + 0.9 * own : 4.2, crown = !curtain ? 0.75 : cityWall.z > 60.0 ? 2.2 + 1.6 * own : 1.1, storeys = 1.0;
        if (fitted) {
          module.x = cityWall.y / bays;
          storeys = floor((cityWall.z - crown - foot) / module.y + 0.5);
          module.y = storeys > 0.5 ? (cityWall.z - crown - foot) / storeys : 3.2;
        }
        vec2 q = vec2(run, p.z) / module;
        vec2 w = max(fwidth(q), vec2(1e-4));
        if (fitted) q.y = p.z > foot ? (p.z - foot) / module.y + 1.0 : p.z / foot * 0.999;
        // What stands out, or how far the glass lies behind it, in metres.
        float proud = system < -0.5 ? 0.0 : system < 0.5 ? 0.12 : system < 1.5 ? 0.30 + 0.20 * own : system < 2.5 ? 0.55 : system < 3.5 ? 0.0 : 0.36;
        vec4 opening = curtain
          ? (system < 0.5 ? vec4(0.024, 0.976, 0.0, 1.0) : system < 1.5 ? vec4(0.032, 0.968, 0.0, 1.0) : system < 2.5 ? vec4(0.0, 1.0, 0.045, 1.0) : system < 3.5 ? vec4(0.0, 1.0, 0.0, 1.0) : own < 0.5 ? vec4(0.13, 0.87, 0.13, 0.90) : vec4(0.09, 0.91, 0.20, 0.96))
          : (seed < 0.25 ? vec4(0.03, 0.97, 0.34, 0.82) : vec4(0.27, 0.73, 0.26, 0.80));
        if (french) opening = vec4(0.29, 0.71, 0.07, 0.83); else if (u_style > 1.5 && !curtain && seed >= 0.25) opening = vec4(0.31, 0.69, 0.24, 0.80);
        bool plain = pearl || distance(tint, vec3(0.561, 0.506, 0.451)) < 0.01;
        if (pearl) glow += vec3(sphere ? 0.75 : 0.18) * mix(0.18, 1.0, pow(max(0.0, -dot(n, ray)), 1.5)) * night;
        // Monuments and the Eiffel Tower stand in warm floodlight.
        else if (plain) glow += vec3(0.85, 0.47, 0.17) * mix(0.45, 1.0, max(0.0, -dot(n, ray))) * untint * 0.55 * night;
        // The narrowest walls, and what lies above the last storey, have no windows.
        float blank = fitted ? max(stone ? step(cityWall.y, 1.5) : 0.0, max(step(storeys, 0.5), clamp((p.z - (cityWall.z - crown)) / max(fwidth(p.z), 1e-3) + 0.5, 0.0, 1.0)) * step(foot, p.z)) : 0.0;
        float window = plain ? 0.0 : (1.0 - blank) * cityBand(q.x, opening.x, opening.y, w.x) * cityBand(q.y, opening.z, opening.w, w.y);
        // Every fifteen to twenty storeys of a tower a floor of machines, behind louvres.
        float plant = 0.0;
        if (curtain && fitted && cityWall.z > 100.0) {
          float every = floor((15.0 + 5.9 * cityHash(vec2(number, 37.0))) * 3.9 / module.y + 0.5);
          plant = cityBand(q.y / every, 1.0 - 1.0 / every, 1.0, w.y / every) * step(q.y, storeys - 1.0) * step(foot, p.z);
          window *= 1.0 - plant;
        }
        vec2 pane = floor(q);
        float near = 1.0 - smoothstep(0.35, 1.0, max(w.x, w.y));
        float random = cityHash(pane + 17.0 * number);

        // Metal frames and spandrels from dark to pale, or stone and render with the marks of rain.
        float dye = cityHash(vec2(number, 3.0));
        // Anthracite, bronze, silver or white; limestone, dark granite or bronze for the frames.
        vec3 wall = system > 3.5 ? (dye < 0.45 ? vec3(0.50, 0.455, 0.385) : dye < 0.70 ? vec3(0.105, 0.105, 0.11) : dye < 0.85 ? vec3(0.105, 0.075, 0.050) : vec3(0.60, 0.595, 0.58)) * untint
          : curtain ? (dye < 0.34 ? vec3(0.050, 0.054, 0.060) : dye < 0.50 ? vec3(0.125, 0.088, 0.058) : dye < 0.80 ? vec3(0.36, 0.37, 0.38) : vec3(0.62, 0.62, 0.61)) * untint : vec3(0.62) * (0.84 + 0.16 * cityHash(vec2(number, 3.0)));
        if (!curtain) {
          wall *= 1.0 - 0.20 * cityBand(q.y / 4.0, 0.0, 0.05, max(w.y / 4.0, 1e-4));
          wall *= 0.80 + 0.24 * cityNoise(vec2(along * 0.55, p.z * 0.045) + number) + 0.16 * cityNoise(vec2(along, p.z) * 0.21 + number);
          // Timber: beams one on another.
          if (tint.r > tint.b + 0.17 && cityThin < 1.0) wall *= 1.0 - 0.40 * cityBand(p.z / 0.32, 0.0, 0.22, max(fwidth(p.z / 0.32), 1e-4));
        } else {
          wall *= 0.90 + 0.20 * cityNoise(vec2(along, p.z) / 9.0 + number);
          float px = w.y * module.y, down = cityWall.z - p.z;
          wall = mix(wall, wall * 0.35 + 0.05, plant) * (1.0 - 0.60 * plant * cityBand(p.z / 0.32, 0.0, 0.5, w.y * module.y / 0.32));
          // The parapet: a bright coping, upright joints or slats, and a dark gap where the glass ends.
          if (fitted && blank > 0.0) wall = mix(wall, wall * (cityWall.z > 60.0 ? 1.0 - 0.45 * cityBand(run / 0.45, 0.0, 0.45, w.x * module.x / 0.45) : 1.0 - 0.4 * cityBand(q.x + 0.01, 0.0, 0.02, w.x)) * (1.0 - 0.75 * cityLine(crown - down - 0.10, 0.10, px)), blank);
          if (fitted) wall = mix(wall, wall * 0.4 + 0.42 * untint, 0.8 * cityLine(down - 0.14, 0.14, px));
          // Joints between the slabs of a frame.
          if (system > 3.5) wall *= 1.0 - 0.30 * max(cityLine((fract(q.x + 0.5) - 0.5) * module.x, 0.010, w.x * module.x), cityLine((fract(q.y + 0.5) - 0.5) * module.y, 0.010, px));
        }

        // Grain that only shows from the pavement.
        if (far < 40.0) wall *= 1.0 + (curtain ? 0.05 : 0.20) * (1.0 - smoothstep(12.0, 40.0, far)) * (0.6 * cityNoise(vec2(along, p.z) * 7.0) + 0.4 * cityNoise(vec2(along, p.z) * 26.0) - 0.5);

        // Close by, windows lie deep in the wall: where the line of sight meets the pane, or the side of the opening first.
        vec3 d = vec3(dot(ray, across), ray.z, max(0.02, -dot(ray, n))), sunward = vec3(dot(u_sunLocal, across), u_sunLocal.z, dot(u_sunLocal, n));
        vec2 behind = q; float jamb = 0.0, shaded = 0.0, deep = !plain && far < 70.0 && height > (lobby ? foot : 4.3) ? (curtain ? proud : french ? 0.26 : 0.20) * (1.0 - smoothstep(45.0, 70.0, far)) : 0.0;
        vec3 turned = n;
        if (deep > 0.0 && window > 0.5) {
          vec2 went = d.xy / d.z * deep / module, at = fract(q) + went;
          vec2 over = max(opening.xz - at, at - opening.yw);
          // Bands of glass have no sides.
          if (opening.x < 0.01) over.x = -1.0;
          if (opening.z < 0.01) over.y = -1.0;
          if (max(over.x, over.y) > 0.0) {
            jamb = 1.0; window = 0.0;
            // Which side it is: the one met first.
            vec2 t = vec2(over.x > 0.0 ? 0.0 : 9.0, over.y > 0.0 ? 0.0 : 9.0) + vec2((went.x > 0.0 ? opening.y : opening.x) - fract(q.x), (went.y > 0.0 ? opening.w : opening.z) - fract(q.y)) / (abs(went) + 1e-5) * sign(went + 1e-9);
            turned = t.x < t.y ? -across * sign(went.x) : vec3(0.0, 0.0, -sign(went.y));
          } else {
            behind = floor(q) + at;
            // The opening's own shadow on the pane.
            if (sunward.z > 0.02) { vec2 s = at + sunward.xy / sunward.z * deep / module; vec2 out2 = max(opening.xz - s, s - opening.yw) * module; if (opening.x < 0.01) out2.x = -1.0; if (opening.z < 0.01) out2.y = -1.0; shaded = smoothstep(-0.015, 0.015, max(out2.x, out2.y)); }
          }
        }
        // Inside the openings of a curtain wall: mullions, joints and fixings; panes of coloured glass before the edges of the floors.
        float coloured = 0.0;
        vec2 px = w * module;
        if (curtain) {
          float still = proud > 0.0 ? 1.0 - deep / proud : 0.0;
          // Farther off, fins hide some of the glass from who looks aslant, and shade it.
          vec2 aslant = still * proud / module * vec2(system > 0.5 && system < 1.5 || system > 3.5 ? 1.0 : 0.3, system > 1.5 ? 1.0 : 0.0);
          float hidden = min(0.80, dot(abs(d.xy) / d.z, aslant));
          if (sunward.z > 0.02) shaded = min(1.0, shaded + dot(abs(sunward.xy) / sunward.z, aslant));
          wall *= 1.0 - 0.35 * hidden * (1.0 - blank);
          window *= 1.0 - hidden;
          float cap = 0.0, low = system < 0.5 ? 0.26 : system < 1.5 ? 0.20 : system < 2.5 ? 0.25 : system < 3.5 ? 0.055 : 0.0;
          float band = low > 0.0 ? cityBand(behind.y, 0.0, low, w.y) : 0.0;
          vec2 edge = (fract(behind + 0.5) - 0.5) * module;
          if (system < 0.5) cap = max(cityLine(edge.y, 0.030, px.y), cityLine(edge.y - low * module.y, 0.030, px.y));
          else if (system < 1.5) cap = cityLine(edge.y - low * module.y, 0.025, px.y);
          else if (system < 2.5) cap = max(cityLine(edge.x, 0.030, px.x), cityLine((fract(behind.y) - low) * module.y, 0.025, px.y));
          else if (system < 3.5) {
            float middle = (fract(behind.y) - 0.5) * module.y;
            cap = max(cityLine(edge.x, 0.010, px.x), max(cityLine(edge.y, 0.010, px.y), cityLine(middle, 0.010, px.y)));
            // Steel discs hold every pane near its corners.
            if (far < 45.0) cap = max(cap, 1.0 - smoothstep(0.045, 0.045 + px.y, length(vec2(abs(edge.x), min(abs(edge.y), abs(middle))) - 0.15)));
          } else cap = cityLine((fract(behind.x) - 0.5) * module.x, 0.028, px.x);
          float glass = window * (1.0 - cap);
          coloured = glass * band; window = glass - coloured;
          random = cityHash(floor(behind) + 17.0 * number);
        }
        // The foot of a building with a lobby: clad piers, tall panes behind them, and an entrance under a canopy in the middle.
        bool hall = lobby && p.z < foot;
        vec2 inward = vec2(0.0); float round_door = 0.0, eased = 1.0;
        vec3 lantern = vec3(0.0);
        if (hall) {
          float ends = 0.5 * cityWall.y, s = run - ends, count = 2.0 * floor(cityWall.y / 9.6) + 1.0, wide = cityWall.y / count, head = foot - 0.85;
          float choice = cityHash(vec2(number, 83.0)), pier = min(0.38, 0.2 * wide) / wide;
          bool door = cityWall.y > 11.0 && far < 260.0;
          vec2 slope = d.xy / d.z;
          vec3 metal_frame = (choice < 0.5 ? vec3(0.045, 0.045, 0.048) : vec3(0.13, 0.092, 0.058)) * untint;
          wall = (choice < 0.30 ? vec3(0.50, 0.455, 0.385) : choice < 0.55 ? vec3(0.13, 0.13, 0.135) : choice < 0.75 ? vec3(0.34, 0.33, 0.315) : vec3(0.115, 0.082, 0.055)) * untint * (0.88 + 0.24 * cityNoise(vec2(along, p.z) * 1.7 + number));
          if (far < 60.0) wall *= 1.0 - 0.10 * (1.0 - smoothstep(20.0, 60.0, far)) * cityNoise(vec2(along, p.z) * 30.0);
          wall *= 1.0 - 0.35 * max(cityLine((fract(p.z / 1.15) - 0.5) * 1.15, 0.008, px.y), cityLine(p.z - head - 0.02, 0.05, px.y));
          bool middle = door && abs(s) < 2.6;
          float bay = run / wide;
          window = (middle ? 1.0 : cityBand(bay, pier, 1.0 - pier, px.x / wide)) * clamp((head - height) / px.y + 0.5, 0.0, 1.0);
          jamb = 0.0; shaded = 0.0; coloured = 0.0;
          vec2 at = vec2(s, height);
          float set = 0.45 * (1.0 - smoothstep(45.0, 70.0, far));
          if (window > 0.5 && set > 0.0) {
            at += slope * set;
            float past = (at.x + ends) / wide;
            bool over = at.y > head, aside = middle ? abs(at.x) > 2.6 : floor(past) != floor(bay) || abs(fract(past) - 0.5) > 0.5 - pier || (door && abs(at.x) < 2.6);
            if (over || aside) { window = 0.0; jamb = 1.0; turned = aside ? -across * sign(slope.x) : vec3(0.0, 0.0, -1.0); lantern = wall * vec3(0.30, 0.21, 0.12) * lamps; }
            else if (sunward.z > 0.02) { float top = at.y + sunward.y / sunward.z * set; shaded = smoothstep(head - 0.02, head + 0.02, top); }
          }
          if (window > 0.0) {
            float frame = max(cityLine(at.y - 0.05, 0.06, px.y), cityLine(at.y - 3.05, 0.035, px.y));
            float handle = 0.0;
            if (middle) {
              float x = abs(at.x);
              // A revolving door between two of glass, all under one head.
              frame = max(cityLine(at.y - 3.0, 0.09, px.y), max(cityLine(x - 2.55, 0.05, px.x), cityLine(x - 1.20, 0.045, px.x)));
              if (x < 1.16 && at.y < 2.92) {
                round_door = at.x / 1.16;
                frame = max(frame, clamp((at.y - 2.42) / px.y + 0.5, 0.0, 1.0));
                float turn = 1.5708 * cityHash(vec2(number, 89.0));
                for (int i = 0; i < 4; i++) {
                  vec2 leaf = 1.08 * vec2(sin(turn), cos(turn)); turn += 1.5708;
                  frame = max(frame, step(at.y, 2.5) * cityLine(at.x + slope.x * leaf.y - leaf.x, 0.028, px.x));
                }
                frame = max(frame, step(at.y, 2.5) * max(cityLine(at.x, 0.03, px.x), cityLine(at.y - 0.06, 0.07, px.y)));
              } else if (x < 2.5 && at.y < 2.92) {
                frame = max(frame, max(cityLine(at.y - 0.04, 0.05, px.y), cityLine(x - 1.87, 0.012, px.x)));
                handle = cityLine(abs(x - 1.87) - 0.09, 0.016, px.x) * step(abs(at.y - 1.15), 0.42);
              }
            } else frame = max(frame, cityLine((fract((at.x + ends) / wide * 2.0) - 0.5) * wide * 0.5, 0.022, px.x));
            wall = mix(wall, metal_frame, window * frame);
            wall = mix(wall, vec3(0.50) * untint, handle);
            window *= 1.0 - max(frame, handle);
          }
          inward = at;
          if (door) {
            // The canopy stands out 1.3 m: its edge, its underside with lamps, its top; and its shadow.
            const float OUT = 1.3, SIDE = 3.3, LOW = 3.42, HIGH = 3.68;
            vec2 tip = vec2(s, height) - slope * OUT;
            float hit = -1.0; vec3 faced = n;
            if (abs(tip.x) < SIDE && tip.y > LOW && tip.y < HIGH) hit = OUT;
            else {
              float z = slope.y > 0.0 ? (height - LOW) / slope.y : (height - HIGH) / min(slope.y, -1e-4);
              if (z > 0.0 && z < OUT && abs(s - slope.x * z) < SIDE) { hit = z; faced = vec3(0.0, 0.0, -sign(slope.y)); }
              z = (abs(s) - SIDE) / max(abs(slope.x), 1e-4) * sign(s) * sign(slope.x);
              float level = height - slope.y * z;
              if (z > max(hit, 0.0) && z < OUT && level > LOW && level < HIGH) { hit = z; faced = -across * sign(slope.x); }
            }
            float drop = LOW - height;
            if (hit >= 0.0) {
              window = 0.0; jamb = hit == OUT ? 0.0 : 1.0; turned = faced; shaded = 0.0;
              wall = metal_frame * 1.3 + 0.02;
              lantern = vec3(0.0);
              if (faced.z < -0.5) {
                vec2 spot = vec2((fract((s - slope.x * hit) / 1.1) - 0.5) * 1.1, hit - 0.65);
                wall = vec3(0.42) * untint;
                lantern = vec3(1.0, 0.76, 0.48) * untint * (0.22 * lamps + 2.2 * max(lamps, 0.25) * (1.0 - smoothstep(0.06, 0.08 + px.x, length(spot))));
              }
            } else if (drop > 0.0) {
              float z = sunward.z > 0.02 ? drop * sunward.z / max(sunward.y, 0.01) : 9.0;
              float under = z < OUT && abs(s + sunward.x / max(sunward.z, 0.02) * z) < SIDE ? 1.0 : 0.0;
              eased = 1.0 - max(0.85 * under, 0.40 * exp(-1.6 * drop) * step(abs(s), SIDE));
              shaded = max(shaded, 1.0 - eased);
              lantern += wall * vec3(0.75, 0.52, 0.30) * lamps * exp(-0.5 * drop) * (1.0 - smoothstep(2.0, 4.5, abs(s)));
            }
            // Some have their house number standing on it.
            vec2 sign_at = (tip - vec2(0.0, HIGH + 0.03)) / 0.42;
            if (far < 90.0 && choice * 7.0 - floor(choice * 7.0) < 0.6 && sign_at.y > 0.0 && sign_at.y < 1.0 && abs(sign_at.x) < 1.3) {
              float address = 2.0 + floor(196.0 * cityHash(vec2(number, 97.0))), digits = address > 99.5 ? 3.0 : address > 9.5 ? 2.0 : 1.0, place = sign_at.x / 0.75 + 0.5 * digits;
              if (place > 0.0 && place < digits) {
                float letter = cityDigit(vec2(fract(place) * 0.75 - 0.10, sign_at.y), int(mod(floor(address / pow(10.0, digits - 1.0 - floor(place)) + 0.001), 10.0)), px.y / 0.42);
                window *= 1.0 - letter; jamb *= 1.0 - letter; wall = mix(wall, vec3(0.66, 0.64, 0.60) * untint, letter); lantern = mix(lantern, vec3(0.80, 0.66, 0.46) * untint * lamps, letter);
              }
            }
          }
        }
        // Dressed stone round the windows, a sill under them, bars between the panes.
        float trim = 0.0, bars = 0.0, rail = 0.0;
        if (!curtain && !plain && near > 0.0 && seed >= (u_style > 0.5 ? 0.0 : 0.25)) {
          vec2 edge = vec2(0.13, 0.11) / module;
          trim = near * max(0.0, cityBand(q.x, opening.x - edge.x, opening.y + edge.x, w.x) * cityBand(q.y, opening.z - edge.y * 1.4, opening.w + edge.y, w.y) - window);
          wall = mix(wall, wall * 0.35 + vec3(0.50), 0.55 * trim);
          vec2 f = fract(behind), middle = 0.5 * (opening.xz + opening.yw), thin = 0.032 / module;
          float fine = 1.0 - smoothstep(0.02, 0.07, w.x);
          bars = fine * window * max(step(abs(f.x - middle.x), thin.x), max(step(abs(f.y - mix(opening.z, opening.w, french ? 0.74 : 0.5)), thin.y), max(step(f.x, opening.x + 2.2 * thin.x), max(step(opening.y - 2.2 * thin.x, f.x), step(opening.w - 2.0 * thin.y, f.y)))));
          if (french) {
            // Iron balconies: along the whole front on the second and fifth storeys, elsewhere before each window.
            float storey = floor(q.y), whole = (storey == 2.0 || storey == 5.0) ? 1.0 : 0.0;
            float low = cityBand(q.y, 0.03, 0.31, w.y) * max(whole, cityBand(q.x, opening.x - 0.03, opening.y + 0.03, w.x));
            bars *= 1.0 - low;
            rail = low * mix(0.45, 0.30 + 0.70 * max(cityBand(along / 0.14, 0.0, 0.3, max(fwidth(along / 0.14), 1e-4)), max(step(0.29, fract(q.y)), 1.0 - step(0.05, fract(q.y)))), fine) * step(4.3, height);
            // The slab under a long one, and its shadow.
            wall *= 1.0 - 0.40 * ((storey == 1.0 || storey == 4.0) ? cityBand(q.y, 0.86, 1.0, w.y) : 0.0);
            // Courses of cut stone on the lower storeys.
            wall *= 1.0 - 0.22 * fine * step(height, 9.6) * cityBand(p.z / 0.53, 0.0, 0.09, max(fwidth(p.z / 0.53), 1e-4));
          } else if (tint.r > tint.g * 1.12) {
            // Brick, course over course.
            wall *= mix(1.0, 0.90 + 0.2 * cityHash(floor(vec2(along, p.z) / vec2(0.7, 0.5))), 0.5 * (1.0 - trim));
            float brick = 1.0 - smoothstep(0.05, 0.30, fwidth(p.z / 0.075));
            vec2 b = vec2(along / 0.23, p.z / 0.075); b.x += 0.5 * mod(floor(b.y), 2.0);
            wall *= mix(1.0, (0.80 + 0.34 * cityHash(floor(b))) * (1.0 - 0.25 * max(step(fract(b.y), 0.14), step(fract(b.x), 0.05))), brick * (1.0 - trim));
          }
        }

        // A cornice under the eaves and a string course over the shops stand out and throw a shadow; dressed corners; a rain pipe.
        if (fitted && stone && !plain && near > 0.0) {
          float wz = max(fwidth(p.z), 1e-3), down = cityWall.z - p.z, drop = sunward.z > 0.03 ? sunward.y / sunward.z : 0.0;
          float shelf = clamp((0.62 - down) / wz + 0.5, 0.0, 1.0), course = clamp((0.30 - abs(p.z - foot - 0.02)) / wz + 0.5, 0.0, 1.0) * step(5.5, cityWall.z);
          wall = mix(wall, wall * 0.4 + 0.46, 0.7 * max(shelf, course) * near);
          wall *= 1.0 - near * 0.45 * shelf * (1.0 - smoothstep(0.02, 0.05, abs(down - 0.36))) * (1.0 - smoothstep(0.03, 0.12, wz));
          wall *= 1.0 - near * 0.35 * shelf * step(down, 0.60) * step(0.45, down) * step(0.5, fract(run / 0.32)) * (1.0 - smoothstep(0.03, 0.10, wz));
          float under = max((1.0 - shelf) * (1.0 - smoothstep(0.62 + 0.30 * drop - 0.05, 0.62 + 0.30 * drop + 0.05, down)), step(p.z, foot - 0.28) * (1.0 - smoothstep(0.10 * drop, 0.10 * drop + 0.06, foot - 0.28 - p.z)) * step(5.5, cityWall.z));
          eased = 1.0 - near * under;
          wall *= 1.0 - 0.22 * near * (1.0 - shelf) * (1.0 - smoothstep(0.62, 1.15, down));
          float edge = min(run, cityWall.y - run), wx = max(fwidth(run), 1e-3);
          if (cityWall.y > 5.0 && (french || tint.r > tint.g * 1.12) && down > 0.62 && p.z > foot + 0.3) {
            float block = step(edge, 0.34 + 0.18 * step(0.5, fract(p.z / 0.9))) * (1.0 - smoothstep(0.05, 0.2, wx));
            wall = mix(wall, (wall * 0.35 + 0.42) * (1.0 - 0.3 * step(fract(p.z / 0.45), 0.07)), 0.8 * block);
          }
          if (cityWall.y > 7.0 && cityHash(vec2(number, 61.0)) > 0.45 && p.z < cityWall.z - 0.62) {
            float pipe = (edge - 0.62) * (run < 0.5 * cityWall.y ? 1.0 : 0.0) + (run < 0.5 * cityWall.y ? 0.0 : 9.0), thick = 0.055;
            float body = 1.0 - smoothstep(thick, thick + wx, abs(pipe)), hoop = step(fract(p.z / 2.1), 0.03);
            wall = mix(wall, vec3(0.17, 0.175, 0.18) * (0.6 + 0.8 * smoothstep(-thick, thick, pipe * sign(sunward.x))) * (1.0 + 0.6 * hoop), body * (1.0 - smoothstep(0.05, 0.2, wx)));
            wall *= 1.0 - 0.3 * (1.0 - body) * (1.0 - smoothstep(0.0, 0.10, abs(pipe + 0.10 * sign(sunward.x))));
          }
        }

        // Shop fronts: wide panes under a plain band, on the lowest storey.
        float shop = smoothstep(0.0, 0.3, height + 0.5) * (1.0 - smoothstep(4.0, 4.3, height));
        // Few shops in a village street.
        if (cityThin < 1.0 && cityHash(vec2(number, 53.0)) > 0.12) shop = 0.0;
        if (lobby || fitted && cityWall.y < 2.6) shop = 0.0;
        if (fitted && !cityHasShop(number, floor(run / cityWall.y * max(1.0, floor(cityWall.y / 4.4 + 0.5)) / 2.0))) shop = 0.0;
        vec2 size = module, origin = q;
        if (shop > 0.0 && !plain) {
          float wide = fitted ? cityWall.y / max(1.0, floor(cityWall.y / 4.4 + 0.5)) : 4.4, bay = run / wide, wb = max(fwidth(bay), 1e-4), wr = max(fwidth(height), 1e-4);
          float front = cityBand(bay, 0.05, 0.95, wb) * clamp((height - 0.4) / wr, 0.0, 1.0) * clamp((3.3 - height) / wr, 0.0, 1.0);
          window = mix(window, front, shop); coloured *= 1.0 - shop;
          bars *= 1.0 - shop; rail *= 1.0 - shop;
          random = mix(random, cityHash(vec2(floor(bay), number)), shop);
          size = vec2(4.4, 4.2); origin = vec2(bay, height / 4.2);
          // Joinery that shows from the street: a door in some bays, mullions, a panel below and a painted board above.
          float fine = (1.0 - smoothstep(0.02, 0.06, wb)) * shop, trade = cityHash(vec2(floor(bay / 2.0), number + 77.0)), sort = floor(fract(trade * 41.0) * ${TRADES.length}.0);
          if (fine > 0.0) {
            float x = (fract(bay) - 0.5) * 4.4, open = step(0.62, cityHash(vec2(floor(bay), number + 5.0))), thick = 0.045;
            vec3 dye = trade < 0.22 ? vec3(0.045, 0.10, 0.075) : trade < 0.40 ? vec3(0.17, 0.035, 0.035) : trade < 0.58 ? vec3(0.035, 0.055, 0.11) : trade < 0.80 ? vec3(0.035) : vec3(0.36, 0.33, 0.28);
            dye *= untint * 1.0;
            float bar_x = min(abs(abs(x) - 0.62), abs(abs(x) - 1.94)), joinery = step(height, 3.34) * max(step(bar_x, thick), max(step(abs(height - 2.55), thick), step(3.22, height) * step(height, 3.34)));
            // Beside a door the panes stand on a low wall; the door reaches the ground.
            float low = step(height, 0.62) * (1.0 - open * step(abs(x), 0.62));
            joinery = max(joinery, low);
            if (open > 0.5 && abs(x) < 0.62) joinery = max(joinery, step(height, 3.34) * max(step(0.50, abs(x)), max(step(height, 0.28), step(abs(x - 0.40), 0.018) * step(abs(height - 1.12), 0.22))));
            float board = clamp((height - 3.34) / wr, 0.0, 1.0) * clamp((3.98 - height) / wr, 0.0, 1.0) * step(abs(x), 2.1);
            float edge = board * max(step(height, 3.40), step(3.92, height));
            wall = mix(wall, dye * (0.9 + 0.2 * cityNoise(vec2(along, height) * 5.0)), fine * max(joinery, board) * step(abs(x), 2.06));
            wall = mix(wall, wall * 1.5 + 0.02, fine * edge);
            // What is sold here, in raised letters.
            if (u_shopped > 0.5 && far < 160.0 && mod(floor(bay), 2.0) < 0.5) {
              vec2 spot = vec2(x / 3.7 + 0.5, 0.5 - (height - 3.665) / 0.46);
              if (spot.x > 0.0 && spot.x < 1.0 && spot.y > 0.02 && spot.y < 0.98) {
                float level = clamp(log2(max(1.0, max(fwidth(run), wr) * 512.0 / 3.7)), 0.0, 4.0);
                float letter = textureLod(u_signs, vec2(spot.x, (sort + spot.y) / ${TRADES.length}.0), level).a, under = textureLod(u_signs, vec2(spot.x + 0.004, (sort + spot.y - 0.07) / ${TRADES.length}.0), level).a;
                bool pale = trade >= 0.80;
                wall = mix(wall * (1.0 - 0.55 * under * fine), pale ? vec3(0.035) * untint : vec3(0.78, 0.66, 0.42) * untint, letter * fine);
                if (!pale) glow += vec3(1.0, 0.80, 0.50) * untint * letter * fine * lamps * 0.9;
              }
            }
            // Lamps along the board after dark.
            glow += vec3(1.0, 0.72, 0.40) * untint * fine * board * lamps * 0.55 * exp(-3.0 * abs(fract(along / 1.1) - 0.5)) * (1.0 - smoothstep(3.4, 4.0, height));
            float pane_here = step(abs(x), 1.98) * step(height, 3.24) * step(0.02, height) * (1.0 - joinery);
            window = mix(window, pane_here, fine);
          }
        }
        // A house without shops there has its front door among the windows.
        if (fitted && stone && !plain && near > 0.0 && cityWall.y > 5.0 && p.z < foot && cityHash(vec2(number, 89.0)) >= 0.5) {
          float x = run - (floor(cityHash(vec2(number, 101.0 + floor(cityWall.y))) * bays) + 0.5) * module.x, px = max(w.x * module.x, 1e-3), pz = max(fwidth(p.z), 1e-3), wide = min(0.72, module.x * 0.5 - 0.35);
          float around = clamp((wide + 0.24 - abs(x)) / px + 0.5, 0.0, 1.0) * clamp((3.26 - p.z) / pz + 0.5, 0.0, 1.0), leaf = clamp((wide - abs(x)) / px + 0.5, 0.0, 1.0) * clamp((3.02 - p.z) / pz + 0.5, 0.0, 1.0);
          float light = leaf * step(abs(x), wide - 0.10) * step(2.46, p.z) * step(p.z, 2.92), kind = cityHash(vec2(number, 103.0)), close = 1.0 - smoothstep(0.02, 0.08, px);
          vec3 wood = (kind < 0.3 ? vec3(0.045, 0.085, 0.065) : kind < 0.55 ? vec3(0.05, 0.065, 0.10) : kind < 0.8 ? vec3(0.17, 0.085, 0.04) : vec3(0.16, 0.035, 0.03)) * untint;
          vec2 panel = vec2(abs(abs(x) - wide * 0.5), abs(mod(p.z - 0.18, 1.10) - 0.55));
          float inset = step(panel.x, wide * 0.33) * step(panel.y, 0.42), rim = inset - step(panel.x, wide * 0.33 - 0.035) * step(panel.y, 0.385);
          wood *= 1.0 - close * (0.45 * rim + 0.55 * step(abs(x), 0.012));
          wood = mix(wood, vec3(0.62, 0.48, 0.22), close * step(length(vec2(abs(x) - 0.09, p.z - 1.12)), 0.035));
          wall = mix(wall, wall * 0.45 + 0.40, 0.8 * around * near);
          wall = mix(wall, wood * (0.92 + 0.16 * cityNoise(vec2(run * 14.0, p.z * 1.5))), leaf * (1.0 - light) * near);
          window = mix(window, light, around * near); coloured *= 1.0 - around * near; bars *= 1.0 - around * near; rail *= 1.0 - around * near;
        }

        // Behind the glass: rooms, several panes wide in offices.
        vec3 R = shop > 0.5 ? vec3(4.4, 4.2, 6.0) : curtain ? vec3(size.x * (2.0 + floor(2.0 * seed + 0.5)), size.y, 6.5) : vec3(size, 4.5);
        if (deep > 0.0 && shop < 0.5) origin = behind;
        // Tall panes run past the floor halfway up them.
        if (system > 2.5 && system < 3.5 && shop < 0.5) { origin.y *= 2.0; R.y *= 0.5; }
        vec2 room = vec2(shop > 0.5 ? run / R.x : origin.x * module.x / R.x, origin.y), id = floor(room) + 17.0 * number;
        float inside = 1.0 - smoothstep(0.22, 0.75, max(w.x, w.y));
        float who = cityHash(id + 5.7), mood = cityHash(id + 2.9);
        vec3 seen = vec3(0.42);
        bool street_shop = shop > 0.5 && far < 140.0;
        if (street_shop && window > 0.02) {
          float bay = floor(origin.x), which = floor(fract(cityHash(vec2(floor(bay / 2.0), number + 77.0)) * 41.0) * ${TRADES.length}.0);
          vec2 at = vec2(fract(origin.x) * 4.4, height);
          // The neighbouring bay of the same shop is its mirror image.
          bool other = mod(bay, 2.0) > 0.5;
          if (u_shopped > 0.5) seen = cityShopPicture(other ? vec2(4.4 - at.x, at.y) : at, other ? vec3(-d.x, d.yz) : d, which, max(w.x * module.x, w.y * module.y), cityHash(vec2(bay, number + 5.0)) > 0.62);
          else seen = cityShop(at, d, id);
        }
        else if (hall) { if (window > 0.02) seen = far < 140.0 ? mix(cityLobby(inward, d, 0.5 * cityWall.y, foot, number, max(px.x, px.y)), vec3(0.27, 0.205, 0.145), smoothstep(90.0, 140.0, far)) : vec3(0.27, 0.205, 0.145); }
        else if (inside > 0.02 && window > 0.02) seen = mix(seen, cityRoom(fract(room) * R.xy, d, R, id, curtain || shop > 0.5 ? 1.0 : 0.0), inside);
        // Some have a blind down, part of the way or all of it.
        float hem = 1.0 - 1.4 * cityHash(id + 8.1), blind = inside * step(0.62, who) * step(hem, fract(origin.y)) * (1.0 - step(0.5, shop));
        if (curtain) {
          // In offices every pane has its own.
          float drawn = cityHash(floor(origin) + 17.0 * number + 8.1);
          blind = hall ? 0.0 : inside * step(0.74, drawn) * step(1.0 - 0.9 * fract(drawn * 23.0), fract(origin.y)) * (1.0 - step(0.5, shop));
          // Fins of glass stiffen tall panes from within.
          if (system > 2.5 && system < 3.5 && !hall && far < 60.0 && shop < 0.5) seen = mix(seen, vec3(0.50, 0.56, 0.55), 0.5 * cityLine((fract(q.x + d.x / d.z * 0.35 / module.x + 0.5) - 0.5) * module.x, 0.014, px.x) * (1.0 - smoothstep(30.0, 60.0, far)));
        }
        seen = mix(seen, vec3(0.52, 0.49, 0.44) * (0.9 + 0.1 * sin(fract(origin.y) * 90.0) * near), blind);

        // The surroundings in the glass; panes are never quite parallel.
        vec3 tilt = across * (random - 0.5) * 0.010 + vec3(0.0, 0.0, (fract(random * 7.3) - 0.5) * 0.008);
        if (curtain) tilt = tilt * 1.6 + across * round_door * 0.9;
        vec3 m = reflect(ray, normalize(n + tilt * near));
        float fresnel = (curtain ? 0.30 : 0.08) + (curtain ? 0.62 : 0.80) * pow(1.0 - clamp(-dot(ray, n), 0.0, 1.0), 4.0);
        // Clear, or coated to mirror; the glass of a lobby is clear.
        if (curtain) { float clear = hall || shop > 0.5 ? 0.07 : mix(0.14, 0.44, cityHash(vec2(number, 47.0))); fresnel = clear + (0.94 - clear) * pow(1.0 - clamp(-dot(ray, n) * (1.0 - 0.6 * round_door * round_door), 0.0, 1.0), 4.0); }
        float kind = cityHash(vec2(number, 31.0));
        vec3 metal = !curtain || kind > 0.6 ? vec3(0.93, 0.96, 0.97) : kind < 0.30 ? vec3(0.74, 0.88, 1.0) : kind < 0.48 ? vec3(0.76, 0.95, 0.90) : vec3(1.0, 0.86, 0.70);
        if (hall) metal = vec3(0.97, 0.98, 0.97);
        // No two panes come quite alike.
        else if (curtain) metal *= 1.0 + 0.16 * near * (fract(random * 11.7) - 0.5) * vec3(1.0, 0.9, 0.7);
        vec3 mirrored = vec3(0.0);
        if (window * fresnel > 0.03) {
          // Seen from the pavement the roof map is too coarse to mirror: a plain street front and the sky above it.
          float afoot = 1.0 - smoothstep(45.0, 110.0, far);
          if (hall) afoot = 1.0;
          vec4 met = afoot < 1.0 ? cityMirror(p + n * 4.0, m, night) : vec4(0.0);
          if (curtain) { if (afoot > 0.0) met = mix(met, cityOpposite(p, m, n, across, night, 1.0 - smoothstep(40.0, 100.0, far)), afoot); }
          else met = mix(met, vec4(mix(vec3(0.20, 0.20, 0.19), vec3(0.020, 0.018, 0.018), night) * (0.8 + 0.4 * cityNoise(vec2(dot(p + m * 14.0, across) / 5.0, 3.0))), 1.0 - smoothstep(0.30, 0.42, m.z + 0.05 * cityNoise(vec2(dot(p + m * 14.0, across) / 4.0, 1.0)))), afoot);
          vec3 above = cityMirroredSky(m, night);
          // Clouds in it, seen from below.
          if (curtain && afoot > 0.0 && m.z > 0.1) above = mix(above, vec3(0.62, 0.66, 0.70) * mix(vec3(1.0), vec3(1.0, 0.70, 0.52), u_air.x), 0.42 * afoot * (1.0 - night) * smoothstep(0.42, 0.78, 0.7 * cityNoise(m.xy / m.z * 2.3 + 5.0) + 0.3 * cityNoise(m.xy / m.z * 6.1)) * smoothstep(0.1, 0.4, m.z));
          mirrored = mix(above, met.rgb, met.w);
          mirrored += mix(vec3(1.0, 0.88, 0.68), vec3(1.3, 0.62, 0.25), u_air.x) * (1.0 - max(u_air.y, u_air.z)) * pow(max(0.0, dot(m, u_sunLocal)), 260.0) * sunlit * (1.0 - night * night) * (1.0 - met.w) * (curtain ? 5.0 : 1.5);
        }

        // At night every room has its own lamp: some bright, most subdued, colder in offices.
        float floors = cityHash(vec2(number, pane.y + 0.5)), share = (curtain ? 0.30 : 0.26) * (0.45 + 1.1 * cityHash(vec2(number, 11.0)));
        float chance = shop > 0.5 ? 0.62 : share * (curtain ? 0.25 + 1.6 * floors * floors : 1.0);
        chance = min(1.0, chance * (curtain ? u_occupancy.y : u_occupancy.x));
        float apart = 1.0 - smoothstep(0.30, 1.1, max(w.x * module.x / R.x, w.y));
        float lit = mix(chance, 1.0 - smoothstep(chance - 0.02, chance + 0.02, mood), apart);
        float power = mix(0.42, 0.16 + 0.95 * who * who, apart);
        vec3 lamp = curtain || shop > 0.5 ? mix(vec3(1.0, 0.80, 0.55), vec3(0.93, 0.95, 1.0), smoothstep(0.45, 1.0, mood / max(chance, 0.05))) : mix(vec3(1.0, 0.56, 0.24), vec3(1.0, 0.80, 0.56), who);
        vec3 room_light = mix(vec3(0.16, 0.17, 0.18) * (0.4 + 0.6 * sky), lamp * power * lit * 1.9 + 0.005, lamps);
        // Shops keep their lights on by day too.
        if (street_shop && u_shopped > 0.5) room_light = mix(vec3(0.62, 0.60, 0.57), vec3(0.74, 0.66, 0.54) * (lit < 0.5 ? 0.14 : 0.8 + 0.4 * who), lamps);
        else if (street_shop) { room_light = max(room_light, vec3(0.34, 0.31, 0.27) * mix(1.0, 0.9, night)); if (lit < 0.5 && lamps > 0.5) room_light *= 0.12; }
        if (hall) room_light = mix(vec3(0.50, 0.475, 0.44), vec3(0.60, 0.52, 0.42), lamps) * (1.0 - 0.45 * round_door * round_door);
        vec3 pane_color = seen * room_light * mix(metal, vec3(1.0), night) * (1.0 - fresnel) + mirrored * metal * fresnel;

        // The wall's thickness: the head and one side of an opening lie in shade.
        if (deep > 0.0) pane_color *= 1.0 - 0.45 * shaded * (1.0 - night) * sunlit;
        vec2 within = (fract(q) - opening.xz) / max(opening.yw - opening.xz, vec2(0.01));
        float reveal = (hall ? 0.0 : curtain ? 0.12 : 0.42) * (1.0 - smoothstep(0.0, 0.05, deep)), side = dot(u_sunLocal, across) > 0.0 ? 1.0 - within.x : within.x;
        pane_color *= 1.0 - reveal * inside * (1.0 - step(0.5, shop)) * max(1.0 - smoothstep(0.0, 0.18, 1.0 - within.y), 0.7 * (1.0 - smoothstep(0.0, 0.14, side))) * (1.0 - 0.7 * night);
        surface = wall * (1.0 - window - coloured);
        if (coloured > 0.0) {
          // Slate, sea green, pale grey, or much like the panes above; it mirrors the sky a little.
          float shade = cityHash(vec2(number, 59.0));
          vec3 enamel = system > 2.5 ? vec3(0.42, 0.44, 0.44) : shade < 0.35 ? vec3(0.060, 0.075, 0.095) : shade < 0.55 ? vec3(0.075, 0.12, 0.115) : shade < 0.78 ? vec3(0.27, 0.285, 0.30) : vec3(0.115, 0.125, 0.135);
          surface += enamel * untint * coloured * (0.92 + 0.16 * random) * (1.0 - 0.6 * shaded * sunlit * step(0.02, sunward.z));
          glow += (window * fresnel > 0.03 ? mirrored : cityMirroredSky(m, night) * (0.4 + 0.4 * sky)) * metal * untint * 0.55 * fresnel * coloured;
        }
        surface = mix(surface, vec3(0.62) * (tint.r + 0.2) * window * (1.0 - 0.5 * shaded), bars);
        window *= 1.0 - bars;
        surface *= 1.0 - rail; window *= 1.0 - rail;
        surface += vec3(0.022) * rail;
        glow += pane_color * untint * window + lantern;
        // Light on the sides of the openings, and the shade under what stands out.
        if (night < 1.0 && (jamb > 0.0 || eased < 1.0)) {
          vec3 own = jamb > 0.0 ? citySunColor() * max(0.0, dot(turned, u_sunLocal)) * sunlit * smoothstep(0.0, 0.06, sunward.z) * 0.8 + citySkyColor(0.5 + 0.5 * turned.z) * sky * 0.55 : cityDaylight(n, sunlit * eased, sky * mix(0.85, 1.0, eased));
          light = mix(own, light * mix(1.0, 0.55, jamb), night);
        } else if (jamb > 0.0) light *= 0.55;
      }

      vec3 color = surface * light + glow;
      return mix(color, pow(cityHaze(night), vec3(2.2)) * untint, cityHazeAmount(far));
    }
`;
