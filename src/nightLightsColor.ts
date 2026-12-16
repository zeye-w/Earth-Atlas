/**
 * Turns a Black Marble pixel into a city-light pixel. Black Marble also
 * contains moonlit ground (snow, terrain) and a navy background; drawing it
 * as-is pastes a second, differently shaded Earth over the night side. Keep
 * only warm, bright emission: lights are yellow-white (red >= blue), the
 * background and moonlit snow are blue.
 */
const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

export function lightPixel(r: number, g: number, b: number): [number, number, number, number] {
  // Moonlit ground and the navy background have red at about half of blue;
  // whatever red exceeds that is emitted light. This keeps small towns that
  // sit on blue terrain (their pixels mix light with ground) instead of
  // dropping every pixel that is not clearly warm.
  const excess = r - 0.6 * b;
  const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  // Bright pixels are lit enough to show their own colour: grey or bluish
  // ones there are moonlit desert, snow or cloud, not lights.
  const warm = smoothstep(0, 0.22, (r - b) / Math.max(16, r));
  const gate = 1 - smoothstep(70, 110, luma) * (1 - warm);
  const alpha = Math.max(smoothstep(6, 70, excess) ** 0.7 * gate, smoothstep(170, 235, luma));
  // Sodium-amber for dim lights, whitening toward bright city cores.
  const hot = smoothstep(60, 190, excess);
  return [255, Math.round(184 + 62 * hot), Math.round(108 + 120 * hot), Math.round(alpha * 255)];
}

/** Applies lightPixel to RGBA image data in place. */
export function extractLights(data: Uint8ClampedArray): void {
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b, a] = lightPixel(data[i], data[i + 1], data[i + 2]);
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
    data[i + 3] = Math.round(a * data[i + 3] / 255);
  }
}
