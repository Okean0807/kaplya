import { X } from "lucide-react";
import { useState } from "react";
import { TrendArrow } from "@/components/easy/trend-arrow";
import type { FactorId } from "@/ui/drop-env";
import type { Trends } from "@/ui/drop-trend";
import { useScience } from "@/components/science-context";
import { DISEASE_IDS } from "@/sim/blood/clinic";
import type { World } from "@/sim/world";
import { PICTURE_NOTE } from "@/ui/blood-rhythm";
import { SANDBOX_NOTE, sowThreat, THREAT_TEXT, threatRefusal } from "@/ui/blood-threats";
import { clinicEntry } from "@/ui/clinic-tools";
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
/** Readings that are also scales of «Чайник» and carry the same arrow. */
const SCALE_OF: Partial<Record<string, FactorId>> = { erythrocyte: "redcells", fever: "heat", alarm: "storm" };
const LEVELS: readonly Strength[] = [1, 2, 3];

/** The controls of the «Капля крови» mode: what the drop is, what lives in it, how to start it and how to treat it. */
export function BloodPanel({ world, trends = {}, onScenario, onChanged, blind = false }: { world: World; trends?: Trends; onScenario: (id: BloodScenarioId) => void; onChanged: () => void; /** A case of the duty doctor keeps its diagnosis: the readings would give it away. */ blind?: boolean }) {
  const science = useScience();
  const i = science ? 1 : 0;
  return (
    <div className="mt-2 flex flex-col gap-3">
      <ul className="rounded-xl border border-biolume/40 bg-ink/55 p-2.5 text-xs leading-relaxed text-muted">
        {BLOOD_CARD[science ? "science" : "plain"].map((line) => (
          <li key={line}>{line}</li>
        ))}
        {science ? <li>{PICTURE_NOTE}</li> : null}
      </ul>

      {blind ? (
        <p className="text-xs text-muted">Диагноз скрыт: показания откроются после раскрытия.</p>
      ) : (
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs tabular-nums sm:grid-cols-3" aria-label="Что сейчас в капле крови">
          {bloodReadings(world).map((r) => {
            const scale = SCALE_OF[r.id];
            const trend = scale && trends[scale];
            return (
              <div key={r.id} className="flex justify-between gap-2">
                <dt className="text-muted">{r.label[i]}</dt>
                <dd className={`flex items-center gap-1 ${r.warn ? "text-coral" : "text-mist"}`}>
                  {trend ? <TrendArrow trend={trend} spoken /> : null}
                  <span>{r.value}</span>
                </dd>
              </div>
            );
          })}
        </dl>
      )}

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
        <p className="text-[11px] text-muted">Только «слабо», «средне», «сильно». Учебная модель, не медицинский совет. Клетки и болезни добавляют в режиме «Чайник».</p>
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
export function BloodSubstances({ world, onChanged, onClose, inCase = false }: { world: World; onChanged: () => void; onClose: () => void; /** A case of the duty doctor is on: nothing more is sown into it. */ inCase?: boolean }) {
  return (
    <section aria-label="Лекарства" className="rounded-2xl border border-line bg-ink-2/95 p-3">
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
      <Threats world={world} onChanged={onChanged} inCase={inCase} />
    </section>
  );
}

/** Sowing of the threats in «Наука»: the same public action that the hand of «Чайник» uses. */
function Threats({ world, onChanged, inCase }: { world: World; onChanged: () => void; inCase: boolean }) {
  const i = useScience() ? 1 : 0;
  const [refused, setRefused] = useState<string | null>(null);
  const sow = (id: (typeof DISEASE_IDS)[number]) => {
    const why = threatRefusal(world, id);
    setRefused(why);
    if (!why && sowThreat(world, id)) onChanged();
  };
  return (
    <div className="mt-3" data-threats="">
      <p className="text-xs font-medium text-mist">Угрозы</p>
      <p className="text-[11px] leading-snug text-muted">{inCase ? "Идёт случай: новые угрозы не добавляют" : SANDBOX_NOTE}</p>
      {refused ? (
        <p role="status" className="mt-1 text-xs text-coral">
          {refused}
        </p>
      ) : null}
      {inCase ? null : (
        <ul className="mt-1.5 grid gap-1.5">
          {DISEASE_IDS.map((id) => (
            <li key={id} className="flex items-start gap-2 rounded-xl border border-line/70 p-2">
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-medium text-mist">{clinicEntry(id).name}</span>
                <span className="block text-[11px] leading-snug text-muted">{THREAT_TEXT[id][i]}</span>
              </span>
              <button type="button" data-sow={id} onClick={() => sow(id)} className={`${BUTTON} shrink-0 bg-line text-mist hover:bg-line/80`}>
                Подсеять
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
