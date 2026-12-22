/**
 * Passing through the clouds on the way up. Below them a launch is seen in the
 * drawn scenery (flat, a few kilometres wide), above them on the globe: the
 * change happens inside the cloud, where nothing can be seen.
 */
export const CLOUD_M = 9_000;
const BELOW_M = 2_100, ABOVE_M = 3_200;

const ease = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

/** How much of the view is cloud for a camera at this height (metres): 1 where the scenery changes. */
export const veilAt = (height: number): number => height < CLOUD_M ? ease((height - CLOUD_M + BELOW_M) / (BELOW_M * 0.85)) : 1 - ease((height - CLOUD_M - ABOVE_M * 0.15) / (ABOVE_M * 0.85));

/** A sheet of cloud over the canvas. */
export class SkyVeil {
  private readonly element: HTMLDivElement;
  constructor(container: Element) {
    this.element = document.createElement("div");
    this.element.className = "sky-veil";
    container.append(this.element);
  }
  set(amount: number, night: number): void {
    this.element.style.opacity = amount.toFixed(3);
    this.element.classList.toggle("dark", night > 0.5);
  }
  dispose(): void { this.element.remove(); }
}
