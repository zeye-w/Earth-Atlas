import { useEffect, useState, useSyncExternalStore } from "react";
import { Minimize } from "lucide-react";
import { t } from "../i18n";
import { getFullscreen, homeScreenHelps, leaveFullscreen, subscribeFullscreen } from "../fullscreen";

const HINT_MS = 9_000;

/** The way back while the page has cleared its panels away (src/fullscreen.ts), and how to lose the browser's own bars. */
export function ImmersiveBar() {
  const on = useSyncExternalStore(subscribeFullscreen, getFullscreen) === "page";
  const [hint, setHint] = useState(false);
  useEffect(() => {
    if (!on) return;
    setHint(homeScreenHelps());
    const timer = window.setTimeout(() => setHint(false), HINT_MS);
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") leaveFullscreen(); };
    window.addEventListener("keydown", key);
    return () => { window.clearTimeout(timer); window.removeEventListener("keydown", key); };
  }, [on]);
  if (!on) return null;
  return (
    <div className="immersive-bar">
      <button type="button" onClick={leaveFullscreen}><Minimize size={15} aria-hidden="true" />{t("退出全屏")}</button>
      {hint && <p role="status">{t("这里的浏览器不允许网页隐藏地址栏。在 Safari 里点“分享”→“添加到主屏幕”，从图标打开就是全屏")}</p>}
    </div>
  );
}
