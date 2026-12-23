import type { ReactNode } from "react";

/** Solid frame: numbers of the droplet model. Dashed frame: the molecular illustration. Never mixed in one box. */
export function SourceBox({ source, title, children }: { source: "drop" | "lab"; title: string; children: ReactNode }) {
  const drop = source === "drop";
  return (
    <section className={`rounded-xl border p-3 ${drop ? "border-solid border-muted/60 bg-ink-2/70" : "border-dashed border-mist/35 bg-transparent"}`}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-sm font-medium text-mist">{title}</h3>
        <SourceTag source={source} />
      </div>
      {children}
    </section>
  );
}

export function SourceTag({ source }: { source: "drop" | "lab" }) {
  return (
    <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] text-mist ${source === "drop" ? "border-solid border-mist/60" : "border-dashed border-mist/50"}`}>
      {source === "drop" ? "Из капли" : "Иллюстрация"}
    </span>
  );
}

export function LabButton({ children, onClick, disabled, active, tone = "plain" }: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  tone?: "plain" | "drop";
}) {
  const look = active
    ? "bg-biolume font-medium text-biolume-ink"
    : tone === "drop"
      ? "border border-biolume/60 text-biolume hover:bg-biolume/10"
      : "border border-line bg-ink-2 text-mist hover:bg-line/70";
  return (
    <button type="button" aria-pressed={active} disabled={disabled} onClick={onClick} className={`min-h-9 rounded-full px-3 text-xs disabled:opacity-45 ${look}`}>
      {children}
    </button>
  );
}
