import { X } from "lucide-react";
import { useScience } from "@/components/science-context";
import type { Domain } from "@/sim/chemistry/phase12";
import { domainName } from "@/ui/plain-language";

export type XrayGone = { name: string; reason: string | null };

/** Name of the opened cell, or what happened to it. */
export function XrayBar({
  cell,
  gone,
  onNext,
  onClose,
}: {
  cell: { name: string; domain: Domain } | null;
  gone: XrayGone | null;
  onNext: () => void;
  onClose: () => void;
}) {
  const science = useScience();
  return (
    <div
      role="region"
      aria-label="Рентген клетки"
      className="kaplya-hud-surface pointer-events-auto mx-auto flex w-fit max-w-full items-center gap-2 rounded-2xl p-1.5 pl-3 shadow-lg"
    >
      <div className="min-w-0" role="status">
        {gone ? (
          <p className="text-xs text-mist">
            <span className="font-medium">{gone.name}: клетка погибла.</span>
            {gone.reason ? <span className="text-coral"> Причина: {gone.reason}.</span> : null}
          </p>
        ) : cell ? (
          <>
            <p className="truncate text-xs font-medium text-mist">
              {cell.name} <span className="font-normal text-muted">· {domainName(cell.domain, science)}</span>
            </p>
            <p className="text-[11px] leading-tight text-muted">Рисунок условный: по типу и генам клетки</p>
          </>
        ) : (
          <p className="text-xs text-muted">Живых клеток нет</p>
        )}
      </div>
      {gone ? (
        <button type="button" onClick={onNext} className="h-10 shrink-0 rounded-xl bg-biolume px-3 text-xs font-medium text-biolume-ink">
          Соседняя клетка
        </button>
      ) : null}
      <button
        type="button"
        onClick={onClose}
        title="Закрыть рентген (X)"
        aria-label="Закрыть рентген (X)"
        className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-line/70 text-muted hover:text-mist"
      >
        <X className="size-4" />
      </button>
    </div>
  );
}
