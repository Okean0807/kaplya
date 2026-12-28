import { num } from "@/ui/num";
import { type ReactNode, useState } from "react";
import { ChevronDown, ChevronUp, LocateFixed, Utensils, X } from "lucide-react";
import { CellInspector, type CellActions } from "@/components/microscope/cell-inspector";
import { useScience } from "@/components/science-context";
import { BLOOD_NAME } from "@/ui/blood-look";
import type { CellDetails } from "@/ui/inspect";
import { STARVING } from "@/ui/cell-condition";
import { cellStatus, energyShare, healthShare, roleName, type StatusTone } from "@/ui/plain-language";

const STATUS_COLOR: Record<StatusTone, string> = { ok: "text-biolume", warn: "text-coral", muted: "text-muted" };

/** Two levels: a low plate by default, all data and rare actions behind «Подробнее». Mount it with `key={details.id}`. */
export function CellCard({
  details,
  follow,
  onToggleFollow,
  onFeed,
  onClose,
  doing,
  ...actions
}: {
  details: CellDetails;
  follow: boolean;
  onToggleFollow: () => void;
  onFeed: () => void;
  onClose: () => void;
  /** Line «Делает прямо сейчас». */
  doing: ReactNode;
} & CellActions) {
  const science = useScience();
  const [open, setOpen] = useState(false);
  const status = cellStatus(details, science);
  // a plasma cell has no pond role and is not fed: it is called by its kind, and treatments live in the «Капля» tab
  const blood = details.form && details.form in BLOOD_NAME ? BLOOD_NAME[details.form as keyof typeof BLOOD_NAME][science ? 1 : 0] : null;

  return (
    <section
      data-cell-card
      aria-label={`Клетка ${details.name}`}
      className="flex max-h-full flex-col overflow-hidden rounded-2xl border border-line bg-ink-2/95 text-mist sm:max-h-[calc(100dvh-10.5rem)]"
    >
      <div className="flex shrink-0 flex-col gap-1.5 p-2 pl-3">
        <div className="flex items-center gap-2">
          <span className="size-3 shrink-0 rounded-full ring-1 ring-white/20" style={{ background: `hsl(${details.hue} 70% 58%)` }} />
          <div className="min-w-0 flex-1">
            <h2 className="truncate font-display text-base leading-tight">{details.name}</h2>
            <p className="text-xs leading-snug text-muted">
              <span role="status" className={STATUS_COLOR[status.tone]}>
                {status.text}
              </span>
              {" · "}
              {blood ?? roleName(details.role, science)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть карточку клетки"
            className="flex size-10 shrink-0 items-center justify-center rounded-xl text-muted hover:text-mist"
          >
            <X className="size-4" />
          </button>
        </div>

        {doing}
        <div className={`grid grid-cols-2 gap-3 pr-1 ${open ? "max-sm:hidden" : ""}`}>
          <Meter label="Энергия" low={STARVING} share={energyShare(details.energy)} exact={science ? num(details.energy, 1) : undefined} />
          <Meter
            label="Здоровье"
            low={0.5}
            share={healthShare(details.physiology.damage)}
            exact={science ? `повр. ${num(details.physiology.damage, 2)}` : undefined}
          />
        </div>

        <div className="flex gap-1.5">
          <button
            type="button"
            aria-pressed={follow}
            title="Следить за клеткой (F)"
            onClick={onToggleFollow}
            className={`flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl px-2 text-xs ${follow ? "bg-biolume font-medium text-biolume-ink" : "bg-line/70"}`}
          >
            <LocateFixed className="size-4" />
            Следить
          </button>
          {blood ? null : (
            <button type="button" onClick={onFeed} className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-line/70 px-2 text-xs">
              <Utensils className="size-4" />
              Накормить
            </button>
          )}
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            className="flex h-10 flex-1 items-center justify-center gap-1 rounded-xl bg-line/70 px-2 text-xs"
          >
            {open ? <ChevronDown className="size-4" /> : <ChevronUp className="size-4" />}
            {open ? "Свернуть" : "Подробнее"}
          </button>
        </div>
      </div>
      {open ? null : <p className="px-3 pb-2 text-[11px] leading-snug text-muted">Перенести или изменить клетку можно в режиме «Чайник».</p>}
      {open ? <CellInspector details={details} {...actions} /> : null}
    </section>
  );
}

function Meter({ label, share, low, exact }: { label: string; share: number; low: number; exact?: string }) {
  const pct = Math.round(share * 100);
  return (
    <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
      <div className="flex justify-between text-[11px] text-muted">
        <span>{label}</span>
        <span className="tabular-nums text-mist">{exact ?? `${pct}%`}</span>
      </div>
      <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-line">
        <div className={`h-full rounded-full ${share < low ? "bg-coral" : "bg-biolume"}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
