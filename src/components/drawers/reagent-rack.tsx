import { useState } from "react";
import { FlaskConical, X } from "lucide-react";
import {
  COCKTAILS,
  DELIVERY_MODES,
  DOSE_LABELS,
  REAGENT_TABS,
  clampDose,
  deliveriesOf,
  doseChips,
  doseRange,
  reagentById,
  reagentTone,
  reagentsOf,
  type Cocktail,
  type Reagent,
  type ReagentTab,
} from "@/ui/reagents";
import { cocktailText, deliveryName, reagentDose, reagentName, reagentRole, reagentTabName } from "@/ui/plain-language";
import { useScience } from "@/components/science-context";
import type { PipetteDeliveryMode } from "@/ui/tool-preview";

export type RackChoice = { id: string; dose: number };

const chip = (on: boolean) =>
  `rounded-full border border-line/70 px-3 text-xs ${on ? "bg-biolume font-medium text-biolume-ink" : "bg-ink/70 text-mist hover:bg-line/70"}`;

export function ReagentRack({
  choice,
  mode,
  readout,
  note,
  onChoose,
  onMode,
  onDispense,
  onCocktail,
  onClose,
}: {
  choice: RackChoice | null;
  mode: PipetteDeliveryMode;
  /** Current state of the drop in one line. */
  readout: string;
  /** What the last action did. */
  note: string;
  onChoose: (choice: RackChoice) => void;
  onMode: (mode: PipetteDeliveryMode) => void;
  /** Whole-drop deliveries need no tap on the drop. */
  onDispense: (choice: RackChoice) => void;
  onCocktail: (cocktail: Cocktail) => void;
  onClose: () => void;
}) {
  const current = choice ? reagentById(choice.id) : undefined;
  const [tab, setTab] = useState<ReagentTab>(current?.tab ?? "food");
  const science = useScience();

  return (
    <section
      aria-label="Стойка реагентов"
      // phones: a short sheet, the drop stays in sight; wide screens: a column at the left, beside the drop
      className="max-h-[42dvh] overflow-y-auto overscroll-contain rounded-2xl border border-line bg-ink-2/90 p-3 backdrop-blur-md lg:fixed lg:bottom-56 lg:left-3 lg:z-10 lg:max-h-[calc(100dvh-27.5rem)] lg:w-[27rem]"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-display text-lg leading-tight">Добавить в каплю</p>
          <p className="text-xs tabular-nums text-muted">{readout}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Закрыть реагенты"
          className="flex size-8 shrink-0 items-center justify-center rounded-full bg-line/70 text-muted hover:text-mist"
        >
          <X className="size-4" />
        </button>
      </div>

      <div
        role="group"
        aria-label="Готовые смеси"
        className="mt-2 flex gap-1.5 overflow-x-auto pb-1"
      >
        {COCKTAILS.map((c) => (
          <button
            key={c.id}
            type="button"
            title={cocktailText(c, science).role}
            onClick={() => onCocktail(c)}
            className="flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-biolume/40 bg-biolume/10 px-3 text-xs text-mist hover:bg-biolume/20"
          >
            <FlaskConical className="size-3.5 text-biolume" />
            {cocktailText(c, science).label}
          </button>
        ))}
      </div>
      {note ? (
        <p role="status" className="mt-1 text-xs text-biolume">
          {note}
        </p>
      ) : null}

      <div
        role="tablist"
        aria-label="Группы реагентов"
        className="mt-2 grid grid-cols-2 gap-1 sm:grid-cols-4 lg:grid-cols-2"
      >
        {REAGENT_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`h-9 rounded-xl px-2 text-xs ${tab === t.id ? "bg-line font-medium text-mist" : "bg-ink/45 text-muted hover:text-mist"}`}
          >
            {science ? t.label : reagentTabName(t.id)}
          </button>
        ))}
      </div>

      <ul className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-1">
        {reagentsOf(tab).map((r) => (
          <li
            key={r.id}
            className={current?.id === r.id ? "order-first sm:col-span-2 lg:col-span-1" : ""}
          >
            <ReagentCard
              reagent={r}
              choice={current?.id === r.id ? choice : null}
              mode={mode}
              onChoose={onChoose}
              onMode={onMode}
              onDispense={onDispense}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

function ReagentCard({
  reagent,
  choice,
  mode,
  onChoose,
  onMode,
  onDispense,
}: {
  reagent: Reagent;
  choice: RackChoice | null;
  mode: PipetteDeliveryMode;
  onChoose: (choice: RackChoice) => void;
  onMode: (mode: PipetteDeliveryMode) => void;
  onDispense: (choice: RackChoice) => void;
}) {
  const science = useScience();
  const name = reagentName(reagent, science);
  const allowed = deliveriesOf(reagent);
  const active = allowed.includes(mode) ? mode : "spread";
  const chips = doseChips(reagent, active);
  const range = doseRange(reagent, active);
  const dose = clampDose(reagent, active, choice?.dose ?? chips[1]);
  return (
    <div
      className={`rounded-xl border bg-ink/45 ${choice ? "border-biolume/60" : "border-line/60"}`}
    >
      <button
        type="button"
        aria-pressed={choice != null}
        onClick={() => onChoose({ id: reagent.id, dose: chips[1] })}
        className="flex w-full items-start gap-2 px-2.5 py-2 text-left"
      >
        <span
          className="mt-1 size-3 shrink-0 rounded-full"
          style={{ background: reagentTone(reagent) }}
          aria-hidden="true"
        />
        <span className="min-w-0">
          <span className="block text-sm text-mist">
            {name} {science ? <span className="text-xs text-muted">{reagent.formula}</span> : null}
          </span>
          <span className="block text-xs leading-snug text-muted">{reagentRole(reagent, science)}</span>
        </span>
      </button>

      {choice ? (
        <div className="flex flex-col gap-2 border-t border-line/60 p-2.5">
          <div role="group" aria-label="Способ внесения" className="flex flex-wrap gap-1.5">
            {DELIVERY_MODES.filter((m) => allowed.includes(m.id)).map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={active === m.id}
                onClick={() => onMode(m.id)}
                className={`h-8 ${chip(active === m.id)}`}
              >
                {science ? m.label : deliveryName(m.id)}
              </button>
            ))}
          </div>
          <div role="group" aria-label="Доза" className="flex flex-wrap items-center gap-1.5">
            {DOSE_LABELS.map((label, i) => (
              <button
                key={label}
                type="button"
                aria-pressed={Math.abs(dose - chips[i]!) < range.step / 2}
                onClick={() => onChoose({ id: reagent.id, dose: chips[i]! })}
                className={`h-8 ${chip(Math.abs(dose - chips[i]!) < range.step / 2)}`}
              >
                {label}
              </button>
            ))}
            <span className="text-xs tabular-nums text-mist">{reagentDose(reagent, dose, science)}</span>
          </div>
          <input
            type="range"
            aria-label={`Доза: ${name}`}
            aria-valuetext={reagentDose(reagent, dose, science)}
            min={range.min}
            max={range.max}
            step={range.step}
            value={dose}
            onChange={(e) => onChoose({ id: reagent.id, dose: Number(e.target.value) })}
            className="h-6 w-full accent-biolume"
          />
          {active === "uniform" ? (
            <button
              type="button"
              onClick={() => onDispense({ id: reagent.id, dose })}
              className="h-10 rounded-full bg-biolume px-4 text-sm font-medium text-biolume-ink"
            >
              Внести во всю каплю
            </button>
          ) : (
            <p className="text-xs text-muted">
              Коснитесь капли, чтобы внести дозу. Облако под курсором показывает, куда она попадёт.
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}
