import { type ReactNode, useState } from "react";
import { ChevronDown, ChevronUp, LocateFixed, Utensils } from "lucide-react";
import { GLASS, InspectHead } from "@/components/hud/inspect-card";
import { CellInspector, type CellActions } from "@/components/microscope/cell-inspector";
import { useScience } from "@/components/science-context";
import { BLOOD_NAME } from "@/ui/blood-look";
import type { CellDetails } from "@/ui/inspect";
import { cellStatus, roleName, type StatusTone } from "@/ui/plain-language";

const STATUS_COLOR: Record<StatusTone, string> = { ok: "text-biolume", warn: "text-coral", muted: "text-muted" };

/** Two levels: a low plate by default, all data and rare actions behind «Подробнее». Mount it with `key={details.id}`. */
export function CellCard({
  art,
  details,
  follow,
  onToggleFollow,
  onFeed,
  onClose,
  star,
  story,
  ...actions
}: {
  /** The portrait of the cell; without it a dot of its colour stands there. */
  art?: ReactNode;
  details: CellDetails;
  follow: boolean;
  onToggleFollow: () => void;
  onFeed: () => void;
  onClose: () => void;
  /** «Избранное». */
  star?: ReactNode;
  /** The tabs about the cell. */
  story?: ReactNode;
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
      data-inspect="cell"
      className={`${GLASS} flex max-h-full flex-col overflow-hidden sm:max-h-[calc(100dvh-10.5rem)] short:max-h-[calc(100dvh-13.25rem)]`}
    >
      <div className="flex shrink-0 flex-col gap-1.5 p-2.5">
        <InspectHead
          art={art ?? <span aria-hidden="true" className="size-3 shrink-0 rounded-full ring-1 ring-white/20" style={{ background: `hsl(${details.hue} 70% 58%)` }} />}
          title={details.name}
          closeLabel="Закрыть карточку клетки"
          star={star}
          onClose={onClose}
        >
          <p className="mt-0.5 text-xs leading-snug text-muted">
            <span role="status" className={STATUS_COLOR[status.tone]}>
              {status.text}
            </span>
            {" · "}
            {blood ?? roleName(details.role, science)}
          </p>
        </InspectHead>

        <div className="flex gap-1.5">
          <button
            type="button"
            aria-pressed={follow}
            aria-label="Следить камерой"
            title="Следить камерой (F)"
            onClick={onToggleFollow}
            className={`flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full border border-white/15 px-2 text-xs ${follow ? "bg-biolume font-medium text-biolume-ink" : "bg-white/10"}`}
          >
            <LocateFixed className="size-4" />
            Следить
          </button>
          {blood ? null : (
            <button type="button" onClick={onFeed} className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-2 text-xs">
              <Utensils className="size-4" />
              Накормить
            </button>
          )}
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            className="flex h-10 flex-1 items-center justify-center gap-1 rounded-full border border-white/15 bg-white/10 px-2 text-xs"
          >
            {open ? <ChevronDown className="size-4" /> : <ChevronUp className="size-4" />}
            {open ? "Свернуть" : "Подробнее"}
          </button>
        </div>
      </div>
      {/* the name and the buttons stay in sight, only the tabs slide on a low screen */}
      {open ? null : (
        <div className="min-h-0 overflow-y-auto overscroll-contain px-2.5 pb-2">
          {story}
          <p className="mt-1 px-0.5 text-[11px] leading-snug text-muted">Перенести или изменить клетку можно в режиме «Чайник».</p>
        </div>
      )}
      {open ? <CellInspector details={details} {...actions} /> : null}
    </section>
  );
}
