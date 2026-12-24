import { WEATHER_MAX_AGE } from "../src/weatherData.ts";
import type { LastGood } from "./lastGood.ts";
/**
 * The free Workers plan allows 10 ms of CPU per request, and JSON.parse plus
 * parseWeather on the ~0.8 MB snapshot takes about that much on its own (more
 * in a fresh isolate). So the Worker never parses it: it reads the header
 * fields at the start of the text, checks that the text is complete and keeps
 * the valid time, and the browser runs the full check (src/layers/useWeather.ts).
 */
const HEAD =
  /^\{"version":1,"source":"NOAA GFS","validTime":"([^"]+)",.*?"nx":360,"ny":181,"temperatureScale":0\.1,"windScale":0\.01,/;
/** The valid time (ms) of a snapshot that looks complete and is not expired; throws otherwise. */
export function checkWeather(body: string, now = Date.now()): number {
  const head = HEAD.exec(body.slice(0, 600));
  if (!head || !/\]\s*\}\s*$/.test(body.slice(-16))) throw Error("Unexpected weather snapshot");
  const time = Date.parse(head[1]);
  if (!Number.isFinite(time) || time > now + 900_000 || now - time > WEATHER_MAX_AGE)
    throw Error("Weather snapshot expired");
  return time;
}
let cached: { body: string; at: number; validTime: number } | undefined;
let pending: Promise<string> | undefined;
const RELEASE =
  "https://github.com/zeye-w/Earth-Atlas/releases/download/weather-data/latest.json";
export async function weatherResponse(
  request: Request,
  assets: { fetch: (request: Request) => Promise<Response> },
  store?: LastGood,
): Promise<Response> {
  if (!["GET", "HEAD"].includes(request.method))
    return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
  const now = Date.now();
  const load = async () => {
    try {
      const response = await fetch(RELEASE, {
        signal: AbortSignal.timeout(8000),
        headers: { "User-Agent": "Earth-Atlas weather" },
      });
      if (!response.ok) throw Error("Weather release unavailable");
      // The generated JSON is under 2 MB; reject oversized responses before parsing.
      const reader = response.body?.getReader();
      if (!reader) throw Error("Empty weather response");
      const chunks: Uint8Array[] = [];
      let total = 0;
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > 2_000_000) {
          await reader.cancel();
          throw Error("Oversized weather response");
        }
        chunks.push(value);
      }
      const buffer = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) {
        buffer.set(chunk, offset);
        offset += chunk.length;
      }
      const body = new TextDecoder().decode(buffer);
      const validTime = checkWeather(body);
      store?.save("weather", body);
      return { body, validTime };
    } catch {
      // Another isolate's last good release, while it is still valid.
      const saved = await store?.read("weather", 24 * 3_600_000);
      if (saved) {
        try { return { body: saved, validTime: checkWeather(saved) }; } catch { /* expired: try the bundled copy */ }
      }
      const fallback = await assets.fetch(
        new Request(new URL("/data/weather/latest.json", request.url)),
      );
      if (!fallback.ok) throw Error("No weather snapshot");
      const body = await fallback.text();
      return { body, validTime: checkWeather(body) };
    }
  };
  try {
    if (!cached || now - cached.at > 900_000) {
      pending ??= load()
        .then(({ body, validTime }) => {
          cached = { body, at: Date.now(), validTime };
          return body;
        })
        .finally(() => {
          pending = undefined;
        });
      await pending;
    }
    // Only the expiry can change between requests; the text was checked when it was loaded.
    if (now - cached!.validTime > WEATHER_MAX_AGE) throw Error("Weather snapshot expired");
    return new Response(request.method === "HEAD" ? null : cached!.body, {
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "public, max-age=300",
      },
    });
  } catch {
    return new Response(
      JSON.stringify({ error: "Weather data unavailable or expired" }),
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
