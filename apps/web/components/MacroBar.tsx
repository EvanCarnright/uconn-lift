interface Props {
  label: string;
  value: number;
  target: number | null | undefined;
  unit?: string;
}

export default function MacroBar({ label, value, target, unit = "g" }: Props) {
  const pct = target ? Math.min(100, (value / target) * 100) : 0;
  const over = target ? value > target * 1.05 : false;
  return (
    <div className="macro">
      <div className="macro-head">
        <span>{label}</span>
        <span className="muted">
          {Math.round(value)}
          {target ? ` / ${target}` : ""} {unit}
        </span>
      </div>
      <div className="bar">
        <div className={`fill ${over ? "over" : ""}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
