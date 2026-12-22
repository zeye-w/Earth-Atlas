import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { SkipForward, X } from "lucide-react";
import { t } from "../i18n";
import { getCinema, subscribeCinema } from "../fireworks/cinema";
import { getExperience, subscribeExperience, type RocketPhase } from "../fireworks/experience";
import "./cinema.css";

const PHASES: Record<RocketPhase, string> = { idle: "准备发射", countdown: "准备发射", ignition: "主发动机点火", liftoff: "起飞", ascent: "持续爬升", complete: "持续爬升" };
const IDLE_MS = 2_600;

/** Cinema mode's frame: black bars, where we are, and controls that show only while the pointer moves. */
export function CinemaView({ onNext, onExit }: { onNext: () => void; onExit: () => void }) {
  const cinema = useSyncExternalStore(subscribeCinema, getCinema);
  const experience = useSyncExternalStore(subscribeExperience, getExperience);
  const [awake, setAwake] = useState(true);
  const exit = useRef(onExit);
  exit.current = onExit;

  useEffect(() => {
    if (!cinema.on) return;
    let timer = 0;
    const wake = () => { setAwake(true); window.clearTimeout(timer); timer = window.setTimeout(() => setAwake(false), IDLE_MS); };
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") { event.stopPropagation(); exit.current(); } else wake(); };
    // Leaving full screen by the browser's own means ends cinema mode too.
    let full = Boolean(document.fullscreenElement);
    const change = () => { if (document.fullscreenElement) full = true; else if (full) exit.current(); };
    wake();
    window.addEventListener("pointermove", wake);
    window.addEventListener("pointerdown", wake);
    window.addEventListener("keydown", key, true);
    document.addEventListener("fullscreenchange", change);
    // Keep the screen on, where the browser can.
    let lock: { release(): Promise<void> } | null = null, over = false;
    (navigator as Navigator & { wakeLock?: { request(type: "screen"): Promise<{ release(): Promise<void> }> } }).wakeLock?.request("screen")
      .then((held) => { if (over) void held.release(); else lock = held; }).catch(() => undefined);
    return () => {
      over = true;
      void lock?.release().catch(() => undefined);
      window.clearTimeout(timer);
      window.removeEventListener("pointermove", wake);
      window.removeEventListener("pointerdown", wake);
      window.removeEventListener("keydown", key, true);
      document.removeEventListener("fullscreenchange", change);
    };
  }, [cinema.on]);

  if (!cinema.on) return null;
  const launch = cinema.program === "launch", flying = launch && experience.phase !== "idle";
  return (
    <section className={"cinema" + (awake ? "" : " asleep")} aria-label={t("电影模式")}>
      <div className="cinema-bar top" /><div className="cinema-bar bottom" />
      <div className="cinema-caption" key={cinema.place}>
        <small>{t(cinema.title)} · {t("艺术模拟")}</small>
        <strong>{t(cinema.place)}</strong>
      </div>
      {flying && (
        <div className="cinema-telemetry" aria-hidden="true">
          {experience.phase === "countdown" || experience.phase === "ignition"
            ? <><span className="cinema-count">T−{String(experience.countdown).padStart(2, "0")}</span><small>{t(PHASES[experience.phase])}</small></>
            : <><span>{(experience.altitude / 1000).toFixed(1)}<i>km</i></span><span>{Math.round(experience.speed)}<i>m/s</i></span><small>{t(PHASES[experience.phase])}</small></>}
        </div>
      )}
      <div className="cinema-controls">
        <button type="button" onClick={onNext}><SkipForward size={14} aria-hidden="true" />{t("下一个地点")}</button>
        <button type="button" onClick={onExit}><X size={14} aria-hidden="true" />{t("退出电影模式")}</button>
      </div>
      <p className="cinema-credit">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors · <a href="https://overturemaps.org/" target="_blank" rel="noreferrer">Overture Maps</a> · NASA GIBS · CesiumJS</p>
    </section>
  );
}
