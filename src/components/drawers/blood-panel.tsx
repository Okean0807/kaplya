import { X } from "lucide-react";
import { useScience } from "@/components/science-context";
import type { World } from "@/sim/world";
import {
  applyTreatment,
  BLOOD_CARD,
  BLOOD_SCENARIOS,
  bloodReadings,
  STRENGTHS,
  treatmentLevel,
  TREATMENTS,
  type BloodScenarioId,
  type Strength,
} from "@/ui/blood";

const BUTTON = "min-h-10 rounded-full px-3 text-xs";
const LEVELS: readonly Strength[] = [1, 2, 3];

/** The controls of the «Капля крови» mode: what the drop is, what lives in it, how to start it and how to treat it. */
export function BloodPanel({ world, onScenario, onChanged }: { world: World; onScenario: (id: BloodScenarioId) => void; onChanged: () => void }) {
  const science = useScience();
  const i = science ? 1 : 0;
  return (
    <div className="mt-2 flex flex-col gap-3">
      <ul className="rounded-xl border border-biolume/40 bg-ink/55 p-2.5 text-xs leading-relaxed text-muted">
        {BLOOD_CARD[science ? "science" : "plain"].map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>

      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs tabular-nums sm:grid-cols-3" aria-label="Что сейчас в капле крови">
        {bloodReadings(world).map((r) => (
          <div key={r.id} className="flex justify-between gap-2">
            <dt className="text-muted">{r.label[i]}</dt>
            <dd className={r.warn ? "text-coral" : "text-mist"}>{r.value}</dd>
          </div>
        ))}
      </dl>

      <div>
        <p className="text-xs font-medium text-mist">Начать заново с набором</p>
        <p className="text-[11px] text-muted">Текущая капля крови заменится новой.</p>
        <div className="mt-1.5 grid gap-1.5 sm:grid-cols-2">
          {BLOOD_SCENARIOS.map((s) => (
            <button key={s.id} type="button" onClick={() => onScenario(s.id)} className="min-h-10 rounded-xl bg-line/70 px-2.5 py-1.5 text-left text-xs text-mist hover:bg-line">
              <span className="block font-medium">{s.name[i]}</span>
              <span className="block text-[11px] leading-snug text-muted">{s.note[i]}</span>
            </button>
          ))}
        </div>
      </div>

      <div>
        <p className="text-xs font-medium text-mist">Воздействия</p>
        <p className="text-[11px] text-muted">Только «слабо», «средне», «сильно». Учебная модель, не медицинский совет. Инструменты воды (еда, яд, посев) здесь не действуют.</p>
        <Treatments world={world} onChanged={onChanged} />
      </div>
    </div>
  );
}

/** Medicines in three strengths; also what «Вещества» holds in a drop of blood. */
export function Treatments({ world, onChanged }: { world: World; onChanged: () => void }) {
  const i = useScience() ? 1 : 0;
  const give = (id: (typeof TREATMENTS)[number]["id"], level: Strength) => {
    applyTreatment(world, id, level);
    onChanged();
  };
  return (
    <ul className="mt-1.5 grid gap-2">
      {TREATMENTS.map((t) => {
        const now = treatmentLevel(world, t.id);
        return (
          <li key={t.id} className="rounded-xl border border-line/70 p-2">
            <p className="text-xs font-medium text-mist">{t.name[i]}</p>
            <p className="text-[11px] leading-snug text-muted">{t.note[i]}</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label={t.name[i]}>
              {t.portion ? null : (
                <button type="button" aria-pressed={now === 0} onClick={() => give(t.id, 0)} className={`${BUTTON} ${now === 0 ? "bg-biolume font-medium text-biolume-ink" : "bg-line text-mist"}`}>
                  нет
                </button>
              )}
              {LEVELS.map((level) => (
                <button
                  key={level}
                  type="button"
                  aria-pressed={t.portion ? undefined : now === level}
                  onClick={() => give(t.id, level)}
                  className={`${BUTTON} ${!t.portion && now === level ? "bg-biolume font-medium text-biolume-ink" : "bg-line text-mist hover:bg-line/80"}`}
                >
                  {STRENGTHS[level]}
                </button>
              ))}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** «Вещества» of a drop of blood: food, poisons and mixtures of the water drop have no place here. */
export function BloodSubstances({ world, onChanged, onClose }: { world: World; onChanged: () => void; onClose: () => void }) {
  return (
    <section aria-label="Лекарства" className="rounded-2xl border border-line bg-ink-2/90 p-3 backdrop-blur-md">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-display text-lg leading-tight">Добавить в кровь</p>
          <p className="text-xs text-muted">Учебная модель, не медицинский совет.</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Закрыть лекарства" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-line/70 text-muted hover:text-mist">
          <X className="size-4" />
        </button>
      </div>
      <Treatments world={world} onChanged={onChanged} />
    </section>
  );
}
