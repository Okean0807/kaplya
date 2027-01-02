import { Fragment } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useScience } from "@/components/science-context";
import type { Domain } from "@/sim/chemistry/phase12";
import type { CellForm } from "@/sim/chemistry/phase21";
import type { OpenThing } from "@/components/use-xray-thing";
import { conditionOf, FRESH_FOR_HALO, SYMPTOM_TEXT, type ConditionInput } from "@/ui/cell-condition";
import { cellStatus, domainName } from "@/ui/plain-language";
import { groupOf, lookOf, THING_GROUPS, type Rank, type ThingGroup } from "@/ui/xray-target";
import { isBloodKind, KIND_NOTE, type CellKind } from "@/ui/xray-kind";
import { GROUP_NAME, THING_LIFE, THING_NAME } from "@/ui/xray-things";

export type XrayGone = { name: string; reason: string | null };

/** Name of the opened object, or what happened to it, and the choice of another kind of object. */
export function XrayBar({
  cell,
  gone,
  kind,
  thing,
  counts,
  rank,
  onPick,
  onNext,
  onStep,
  onStand,
  onClose,
}: {
  cell: (ConditionInput & { name: string; domain: Domain; form?: CellForm }) | null;
  gone: XrayGone | null;
  kind: CellKind;
  thing: OpenThing | null;
  counts: Record<ThingGroup, number>;
  /** Place of the opened object among all of its kind. */
  rank: Rank | null;
  onPick: (g: ThingGroup | "cell") => void;
  onNext: () => void;
  /** The next or the previous object of the same kind. */
  onStep: (dir: 1 | -1) => void;
  /** Only without WebGL2: opens the flat drawing of a cell. */
  onStand?: () => void;
  onClose: () => void;
}) {
  const science = useScience();
  const i = science ? 1 : 0;
  const status = cell ? cellStatus(cell, science) : null;
  const active = thing ? groupOf(thing.thing.kind) : "cell";
  const ended = thing ? thing.gone !== null : gone !== null;
  const next = thing ? (thing.gone?.cellId != null ? "Открыть клетку" : counts[groupOf(thing.thing.kind)] > 0 ? "Следующий" : "К клетке") : "Соседняя клетка";
  return (
    <div role="region" aria-label="Рентген" className="kaplya-hud-surface pointer-events-auto mx-auto flex w-fit max-w-full flex-col gap-1.5 rounded-2xl p-1.5 shadow-lg">
      <div className="flex items-center gap-2 pl-1.5">
      <div className="min-w-0 flex-1" role="status">
        {thing ? (
          <>
            <p className="text-xs font-medium text-mist">{THING_NAME[lookOf(thing.thing)][i]}</p>
            <p className={`text-[11px] leading-tight ${thing.gone ? "text-coral" : "text-muted"}`}>{thing.gone?.text ?? `${THING_LIFE[lookOf(thing.thing)][i]}`}</p>
          </>
        ) : gone ? (
          <p className="text-xs text-mist">
            <span className="font-medium">{gone.name}: клетка погибла.</span>
            {gone.reason ? <span className="text-coral"> Причина: {gone.reason}.</span> : null}
          </p>
        ) : cell ? (
          <>
            <p className="text-xs font-medium leading-snug text-mist">
              {cell.name}{" "}
              {status?.tone === "warn" ? <span className="text-coral">· {status.text} </span> : null}
              <span className="font-normal text-muted">· {domainName(cell.domain, science, cell.form)}</span>
            </p>
            <p className="text-[11px] leading-tight text-muted">{onStand ? "3D недоступен: части показаны списком" : ((isBloodKind(kind) ? undefined : kind === "halo" && conditionOf(cell) === "salted" ? FRESH_FOR_HALO : SYMPTOM_TEXT[conditionOf(cell)]) ?? KIND_NOTE[kind])[i]}</p>
          </>
        ) : (
          <p className="text-xs text-muted">Живых клеток нет</p>
        )}
      </div>
      {ended ? (
        <button type="button" onClick={onNext} className="h-10 shrink-0 rounded-xl bg-biolume px-3 text-xs font-medium text-biolume-ink">
          {next}
        </button>
      ) : null}
      {!ended && (thing ? counts[groupOf(thing.thing.kind)] > 1 : cell) ? (
        <div className="flex shrink-0 items-center" role="group" aria-label="Другой объект того же вида">
          {([-1, 1] as const).map((dir) => (
            <Fragment key={dir}>
              {dir > 0 && rank ? <span className="whitespace-nowrap text-center text-[11px] tabular-nums text-muted">{`${rank.at} из ${rank.of}`}</span> : null}
              <button
                type="button"
                onClick={() => onStep(dir)}
                title={dir < 0 ? "Предыдущий" : "Следующий"}
                aria-label={dir < 0 ? "Предыдущий" : "Следующий"}
                className="flex h-10 w-9 items-center justify-center rounded-xl text-mist hover:bg-line"
              >
                {dir < 0 ? <ChevronLeft className="size-5" /> : <ChevronRight className="size-5" />}
              </button>
            </Fragment>
          ))}
        </div>
      ) : null}
      {onStand && !ended && !thing ? (
        <button type="button" onClick={onStand} className="h-10 shrink-0 rounded-xl border border-line/70 px-3 text-xs text-mist hover:bg-line">
          Рисунок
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
      <div className="flex flex-wrap gap-1" role="group" aria-label="Что открыть">
        {(["cell", ...THING_GROUPS] as const).map((g) => (
          <button
            key={g}
            type="button"
            aria-pressed={active === g}
            disabled={g !== "cell" && counts[g] === 0}
            title={g === "cell" ? "Открыть клетку" : counts[g] === 0 ? "Сейчас в капле таких нет" : "Открыть ближайший объект"}
            onClick={() => onPick(g)}
            className={`h-10 flex-1 whitespace-nowrap rounded-xl px-1.5 text-xs lg:h-8 ${active === g ? "bg-line font-medium text-mist ring-1 ring-biolume/70" : "text-muted hover:text-mist"} disabled:opacity-40`}
          >
            {GROUP_NAME[g]}
            {g === "cell" ? null : <span className="ml-1 tabular-nums text-muted">{counts[g]}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}
