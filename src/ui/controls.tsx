import { t } from "../i18n";
import { useEffect, useRef, type ReactNode } from "react";
import { ArrowUpRight, ChevronDown } from "lucide-react";

export const ICON = { size: 17, strokeWidth: 1.7 } as const;

export function coordinateLabel(value: number, positive: string, negative: string): string {
  return Math.abs(value).toFixed(4) + "° " + (value >= 0 ? positive : negative);
}

interface ToggleRowProps {
  icon: ReactNode;
  title: string;
  caption: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export function ToggleRow({ icon, title, caption, checked, onChange }: ToggleRowProps) {
  return (
    <label className="toggle-row">
      <span className="layer-icon" aria-hidden="true">{icon}</span>
      <span className="toggle-copy"><strong>{t(title)}</strong><small>{t(caption)}</small></span>
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} aria-label={t(title)} />
      <span className="switch" aria-hidden="true" />
    </label>
  );
}

interface SegmentedProps<T extends string | number> {
  label: string;
  options: readonly T[];
  value: T;
  onChange: (value: T) => void;
  format: (value: T) => string;
}

/** Radio group styled as a segmented control. */
export function Segmented<T extends string | number>({ label, options, value, onChange, format }: SegmentedProps<T>) {
  return (
    <div className="segmented" role="radiogroup" aria-label={t(label)}>
      {options.map((option) => (
        <button key={option} type="button" role="radio" aria-checked={value === option} className={value === option ? "selected" : ""} onClick={() => onChange(option)}>
          {t(format(option))}
        </button>
      ))}
    </div>
  );
}

function CardFace({ icon, title, subtitle }: { icon: ReactNode; title: string; subtitle: string }) {
  return <><i className="layer-icon" aria-hidden="true">{icon}</i><span className="card-copy"><strong>{t(title)}</strong><small>{t(subtitle)}</small></span></>;
}

/** An experience that starts at once, drawn like the cards that open. */
export function ActionCard({ icon, title, subtitle, disabled, onClick }: { icon: ReactNode; title: string; subtitle: string; disabled: boolean; onClick: () => void }) {
  return (
    <button type="button" className="experience-card experience-action" aria-label={t(title)} disabled={disabled} onClick={onClick}>
      <CardFace icon={icon} title={title} subtitle={subtitle} /><ArrowUpRight size={15} aria-hidden="true" />
    </button>
  );
}

/** Collapsible group; all start collapsed. A new non-null `reveal` value opens it (e.g. something picked on the globe). */
export function LayerGroup({ title, subtitle, children, reveal, icon }: { title: string; subtitle: string; children: ReactNode; reveal?: unknown; /** Shows the group as a card (the Experiences view). */ icon?: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => { if (reveal != null && ref.current) ref.current.open = true; }, [reveal]);
  return (
    <details className={"layer-group" + (icon ? " experience-card" : "")} ref={ref}>
      <summary>{icon ? <CardFace icon={icon} title={title} subtitle={subtitle} /> : <span>{t(title)}<small>{t(subtitle)}</small></span>}<ChevronDown size={15} aria-hidden="true" /></summary>
      {children}
    </details>
  );
}

