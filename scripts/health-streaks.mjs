/**
 * Decides which failing checks are worth an alert. The site and its Worker are
 * ours: any failure is an error. A public feed (CelesTrak, NOAA, NASA ...) is
 * not ours to fix and often blips, so a failing feed is only a warning until it
 * has failed FEED_ERROR_STREAK runs in a row. A CelesTrak cooldown is no new
 * observation, so it neither extends nor resets that feed's streak.
 */
export const FEED_ERROR_STREAK = 3;

/** results: [{ area, name, ok, cooldown? }]; streaks: { [name]: count } from the previous run. */
export function classify(results, streaks = {}, limit = FEED_ERROR_STREAK) {
  const next = {};
  const out = results.map((r) => {
    if (r.ok) return { ...r, level: "pass" };
    if (r.area !== "Feed") return { ...r, level: "error" };
    const streak = r.cooldown ? Math.max(1, streaks[r.name] ?? 0) : (streaks[r.name] ?? 0) + 1;
    next[r.name] = streak;
    return { ...r, streak, level: streak >= limit ? "error" : "warning" };
  });
  return { results: out, streaks: next };
}
