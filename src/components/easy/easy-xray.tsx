import { useEffect, useRef, useState } from "react";
import { Bubble } from "@/components/easy/bubble";
import type { Act, CutState, Pieces } from "@/ui/surgery";
import { partName, type PartId } from "@/ui/xray-parts";

/** Name of the opened object between two arrows; the table of readings stays in «Наука». */
export function EasyXrayBar({ title, note, gone, nextLabel, onNext, onStep, onClose }: { title: string; note: string; gone: boolean; nextLabel: string; onNext: () => void; onStep: (dir: 1 | -1) => void; onClose: () => void }) {
  return (
    <div role="region" aria-label="Рентген" className="kaplya-panel pointer-events-auto mx-auto flex w-full max-w-md items-center gap-2 p-1.5">
      <Bubble size="sm" tone="#8a5bd0" icon="left" label="Предыдущая" disabled={gone} onClick={() => onStep(-1)} />
      <div role="status" className="min-w-0 flex-1 text-center">
        <p className="truncate text-sm font-semibold text-white">{title}</p>
        <p className={`text-xs leading-tight ${gone ? "text-coral" : "text-muted"}`}>{note}</p>
      </div>
      {gone ? (
        <button type="button" onClick={onNext} className="h-10 shrink-0 rounded-full bg-biolume px-3 text-xs font-semibold text-biolume-ink">
          {nextLabel}
        </button>
      ) : (
        <Bubble size="sm" tone="#8a5bd0" icon="right" label="Следующая" onClick={() => onStep(1)} />
      )}
      <Bubble size="sm" tone="#24515f" icon="close" label="Выйти из клетки" onClick={onClose} />
    </div>
  );
}

/** Parts of the section as chips; one sentence about the chosen one, the rest on request. */
export function EasyXrayParts({
  parts,
  part,
  what,
  more,
  onPart,
  lost = [],
  cut = null,
  onCut,
  counts = {},
  form,
}: {
  parts: readonly PartId[];
  part: PartId | null;
  what: string | null;
  more: string | null;
  onPart: (p: PartId | null) => void;
  /** Parts that were taken out of this cell. */
  lost?: readonly string[];
  /** Taking the chosen part out or putting it back; null where nothing can be taken. */
  cut?: CutState | null;
  onCut?: (p: PartId, act?: Act) => void;
  /** Parts of which only some pieces are left. */
  counts?: Partial<Record<PartId, Pieces>>;
  /** Blood form of the cell, for the names that depend on it. */
  form?: string;
}) {
  const [open, setOpen] = useState(false);
  const row = useRef<HTMLUListElement>(null);
  // on a phone the parts are one row that slides: the chosen one, also when it was touched in the cell itself, comes to the middle
  useEffect(() => {
    const ul = row.current;
    const li = ul?.querySelector('[aria-pressed="true"]')?.parentElement;
    if (!ul || !li || ul.scrollWidth <= ul.clientWidth) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const by = li.getBoundingClientRect().left + li.offsetWidth / 2 - ul.getBoundingClientRect().left - ul.clientWidth / 2;
    ul.scrollBy({ left: by, behavior: calm ? "auto" : "smooth" });
  }, [part]);
  if (parts.length === 0) return null;
  return (
    <section aria-label="Части клетки" className="pointer-events-auto mx-auto flex w-full max-w-2xl flex-col gap-2">
      {part && what ? (
        <div className="kaplya-panel kaplya-pop mx-auto w-full max-w-md px-4 py-2.5 text-center">
          <h3 className="font-sans text-base font-semibold leading-tight text-white">{cut?.title ?? partName(part, false, form)}</h3>
          <p className="mt-0.5 text-sm leading-snug text-mist">{what}</p>
          {more && open ? <p className="mt-1 text-xs leading-snug text-muted">{more}</p> : null}
          <p role="status" className={cut?.note ? `mt-1.5 rounded-xl px-3 py-1.5 text-sm font-semibold leading-snug ${cut.can === "mend" ? "bg-coral/20 text-[#ffd3c9]" : "bg-biolume/15 text-biolume"}` : "sr-only"}>
            {cut?.note}
          </p>
          <div className="mt-1 flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5">
            {more && (!cut || (cut.can === "cut" && !cut.more?.length)) ? (
              <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="h-10 px-1 text-xs font-medium text-biolume">
                {open ? "Короче" : "Что с ней сейчас?"}
              </button>
            ) : null}
            {cut?.can && onCut ? (
              <button
                type="button"
                onClick={() => onCut(part, cut.act)}
                className={`h-10 rounded-full px-4 text-sm font-semibold ${cut.can === "mend" ? "bg-biolume text-biolume-ink" : "bg-[#b8453a] text-white"}`}
              >
                {cut.label}
              </button>
            ) : null}
            {onCut
              ? cut?.more?.map((m) => (
                  <button key={m.act} type="button" onClick={() => onCut(part, m.act)} className="h-10 rounded-full bg-[#1d566a] px-3 text-xs font-semibold text-white">
                    {m.label}
                  </button>
                ))
              : null}
          </div>
        </div>
      ) : null}
      <ul ref={row} className="kaplya-parts flex gap-1.5 sm:flex-wrap sm:justify-center" aria-label="Части на рисунке">
        {parts.map((id) => (
          <li key={id} className="shrink-0">
            <button
              type="button"
              aria-pressed={part === id}
              onClick={() => onPart(part === id ? null : id)}
              className={`kaplya-chip h-10 whitespace-nowrap rounded-full px-3 text-xs font-semibold ${part === id ? "bg-biolume text-biolume-ink" : "bg-[#1d566a]/95 text-white"} ${lost.includes(id) ? "line-through opacity-70" : ""}`}
              aria-label={lost.includes(id) ? `${partName(id, false, form)}, удалено` : undefined}
            >
              {partName(id, false, form)}
              {counts[id] ? ` ${counts[id].left}/${counts[id].of}` : ""}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
