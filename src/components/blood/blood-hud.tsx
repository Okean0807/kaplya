import { useEffect, useRef, useState } from "react";
import { clinicEntry } from "@/ui/clinic-tools";
import { Chronicle, EVENT_TEXT, readWatch, type EventId, SIGNAL_NAME, SIGNAL_WORD, type Signal, testStrip } from "@/ui/blood-chronicle";
import { PICTURE_NOTE, RHYTHMS, rhythm, type RhythmId } from "@/ui/blood-rhythm";
import { CASE_RULES, CONDITION_TEXT, type Duty, judge, LOSS_TEXT, readCase, RULE_TEXT, VERDICT_TEXT } from "@/ui/duty-case";
import { workingOxygen } from "@/sim/blood/vessel";
import type { World } from "@/sim/world";

/** The drop is asked this often by the chronicle, the test strip and the case. */
const EVERY_MS = 1000;
/** So long a line of the chronicle stays. */
const LINE_MS = 6000;

const TONES = ["#3f9a4a", "#d58a1f", "#cf3f4c"] as const;
const CHIP = "pointer-events-auto flex h-9 items-center gap-1 rounded-full border border-white/25 bg-ink/85 px-3 text-xs font-semibold text-white";
const BUTTON = "min-h-9 rounded-full px-3 text-xs font-semibold";

export type DutyChange = Duty | null | ((d: Duty | null) => Duty | null);

export type BloodHudProps = {
  getWorld: () => World | null;
  duty: Duty | null;
  /** A new reading of the case, or null when the drop of the case is gone. */
  onDuty: (next: DutyChange) => void;
  /** Starts an unknown smear; only «Чайник» has the tools to treat it. */
  onCase: (() => void) | null;
  onEndCase: () => void;
  onRun: () => void;
};

/** The test strip and the rhythm of the plasma, and the card of the duty doctor. */
export function BloodHud({ getWorld, duty, onDuty, onCase, onEndCase, onRun }: BloodHudProps) {
  const [signals, setSignals] = useState<Signal[]>([]);
  const [open, setOpen] = useState(false);
  const [beat, setBeat] = useState<RhythmId>(rhythm.id);
  const [time, setTime] = useState(0);
  const [paused, setPaused] = useState(false);
  // per cent of the oxygen the red cells held before a transfusion that knew the groups; null until then
  const [carried, setCarried] = useState<number | null>(null);
  const seen = useRef("");
  const dutyRef = useRef(duty);
  dutyRef.current = duty;
  useEffect(() => {
    const look = () => {
      const world = getWorld();
      if (!world?.blood || document.hidden) return;
      const next = testStrip(world);
      const key = next.map((s) => `${s.level}${s.details.join()}`).join("|");
      if (key !== seen.current) {
        seen.current = key;
        setSignals(next);
      }
      setPaused(world.paused);
      const share = workingOxygen(world);
      setCarried(share === null ? null : Math.round(share * 100));
      const d = dutyRef.current;
      if (!d) return;
      if (world.blood !== d.drop) {
        onDuty(null);
        return;
      }
      setTime(Math.floor(world.time));
      const reading = readCase(world, d.c);
      // judged on the case as it is now: a remedy used a moment ago is not forgotten
      onDuty((now) => {
        if (!now || now.drop !== world.blood) return now;
        const s = judge(now.s, reading);
        return s === now.s ? now : { ...now, s };
      });
    };
    look();
    const timer = window.setInterval(look, EVERY_MS);
    return () => window.clearInterval(timer);
  }, [getWorld, onDuty]);
  const blind = duty !== null && !duty.revealed;
  const nextBeat = () => {
    const i = RHYTHMS.findIndex((r) => r.id === beat);
    rhythm.id = RHYTHMS[(i + 1) % RHYTHMS.length]!.id;
    setBeat(rhythm.id);
  };
  return (
    <div data-blood-hud="" className="pointer-events-none flex max-w-[calc(100vw-1rem)] flex-col items-start gap-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" data-test-strip="" aria-label="Тест-полоска" aria-expanded={open} onClick={() => setOpen(!open)} className={CHIP}>
          {signals.map((s) => (
            <span key={s.id} data-signal={s.id} data-level={s.level} role="img" aria-label={SIGNAL_NAME[s.id]} className="size-3.5 rounded-full border border-white/60" style={{ background: TONES[s.level] }} />
          ))}
        </button>
        <button type="button" data-rhythm={beat} aria-label="Ритм пульса" onClick={nextBeat} className={CHIP}>
          <span aria-hidden="true">♥</span>
          <span>{RHYTHMS.find((r) => r.id === beat)!.name}</span>
        </button>
        {onCase && !duty ? (
          <button type="button" data-case-start="" onClick={onCase} className={CHIP}>
            Случайная капля
          </button>
        ) : null}
      </div>
      {carried !== null ? (
        <p data-working-oxygen={carried} className="pointer-events-auto rounded-2xl border border-white/25 bg-ink/85 px-3 py-1.5 text-xs font-semibold leading-tight text-white">
          <span>Кислород в рабочих красных клетках</span> <span className="tabular-nums">{`${carried}%`}</span>
        </p>
      ) : null}
      {open ? (
        <section aria-label="Тест-полоска" className="kaplya-panel pointer-events-auto w-72 max-w-full p-3 text-xs text-mist">
          <ul className="grid gap-1.5">
            {signals.map((s) => (
              <li key={s.id}>
                <p className="flex items-center gap-2">
                  <span className="size-3 shrink-0 rounded-full" style={{ background: TONES[s.level] }} aria-hidden="true" />
                  <span className="font-semibold text-white">{SIGNAL_NAME[s.id]}</span>
                </p>
                <p className="pl-5">{SIGNAL_WORD[s.id][s.level]}</p>
                {blind
                  ? null
                  : s.details.map((d) => (
                      <p key={d} className="pl-5 text-[#ffd98a]">
                        {d}
                      </p>
                    ))}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] leading-snug text-muted">{PICTURE_NOTE}</p>
        </section>
      ) : null}
      {duty ? (
        <div className={open ? "hidden" : "contents"}>
          <CaseCard duty={duty} time={time} paused={paused} onDuty={onDuty} onCase={onCase} onEnd={onEndCase} onRun={onRun} />
        </div>
      ) : null}
    </div>
  );
}

function CaseCard({ duty, time, paused, onDuty, onCase, onEnd, onRun }: { duty: Duty; time: number; paused: boolean; onDuty: (next: DutyChange) => void; onCase: (() => void) | null; onEnd: () => void; onRun: () => void }) {
  const [rules, setRules] = useState(false);
  // folded away, the card leaves the drop free to look at and to touch
  const [folded, setFolded] = useState(false);
  const { c, s, revealed } = duty;
  const verdict = s.verdict ? VERDICT_TEXT[s.verdict] : null;
  // a verdict and a new case are news: the card opens for them
  useEffect(() => {
    setFolded(false);
  }, [s.verdict, c.seed]);
  const number = `№${c.seed % 10000}`;
  const clock = `${Math.min(time, CASE_RULES.deadline)} / ${CASE_RULES.deadline}`;
  if (folded)
    return (
      <button type="button" data-duty="folded" aria-label="Открыть карточку случая" onClick={() => setFolded(false)} className={`${CHIP} tabular-nums`}>
        <span>{number}</span>
        <span>{clock}</span>
        <span aria-hidden="true">▸</span>
      </button>
    );
  return (
    <section data-duty="" aria-label="Дежурный врач" className="kaplya-panel pointer-events-auto max-h-[38vh] w-72 max-w-full overflow-y-auto p-2.5 text-xs text-mist">
      <div className="flex items-center gap-1.5">
        {/* one face for the words and the number: the display font has no Cyrillic and only heavy digits */}
        <p className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-1.5 pl-1 font-[ui-serif,'Times_New_Roman',serif] text-sm text-white">
          <span>Неизвестный мазок</span>
          <span>{number}</span>
        </p>
        <button type="button" data-fold="" aria-label="Свернуть карточку" onClick={() => setFolded(true)} className="size-8 shrink-0 rounded-full bg-line text-sm">
          ▾
        </button>
        <button type="button" aria-label="Закончить случай" onClick={onEnd} className="size-8 shrink-0 rounded-full bg-line text-sm">
          ✕
        </button>
      </div>
      <p className="pl-1 tabular-nums">
        <span>Время модели, с:</span> <span>{clock}</span>
      </p>
      {revealed ? (
        <ul data-diagnosis="" className="pl-1 text-[#ffd98a]">
          {c.threats.map((id) => (
            <li key={id} className="font-semibold">
              {clinicEntry(id).name}
            </li>
          ))}
          {c.conditions.map((k) => (
            <li key={k}>{CONDITION_TEXT[k]}</li>
          ))}
        </ul>
      ) : (
        <p className="pl-1">Диагноз скрыт. Осмотрите клетки и лечите.</p>
      )}
      {verdict ? (
        <div data-verdict={s.verdict} role="status" className="mt-1.5 rounded-xl border border-white/25 bg-ink/60 p-2">
          <p className="font-semibold text-white">{verdict.title}</p>
          <p>{s.reason ? LOSS_TEXT[s.reason] : verdict.note}</p>
        </div>
      ) : null}
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => {
            if (paused) setFolded(true);
            onRun();
          }}
          className={`${BUTTON} bg-biolume text-biolume-ink`}
        >
          {paused ? "Пустить время" : "Пауза"}
        </button>
        {revealed ? null : (
          <button type="button" data-reveal="" onClick={() => onDuty((d) => d && { ...d, revealed: true })} className={`${BUTTON} bg-line text-mist`}>
            Раскрыть диагноз
          </button>
        )}
        {onCase ? (
          <button type="button" data-case-next="" onClick={onCase} className={`${BUTTON} bg-line text-mist`}>
            Следующий случай
          </button>
        ) : null}
        <button type="button" aria-expanded={rules} onClick={() => setRules(!rules)} className={`${BUTTON} bg-line text-mist`}>
          Правила
        </button>
      </div>
      {rules ? (
        <ul className="mt-2 grid gap-1 pl-1">
          {RULE_TEXT.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

/** One line over the dock that tells what has just happened, and goes away. `notice` is said at once. */
export function BloodChronicle({ getWorld, blind, notice }: { getWorld: () => World | null; blind: boolean; notice: { text: string; at: number } | null }) {
  const [line, setLine] = useState<{ event: EventId | null; text: string; at: number } | null>(null);
  const book = useRef(new Chronicle());
  const drop = useRef<object | null>(null);
  useEffect(() => {
    const look = () => {
      const world = getWorld();
      if (!world?.blood || document.hidden) return;
      // another drop of plasma starts its own chronicle
      if (drop.current !== world.blood) {
        drop.current = world.blood;
        book.current.reset();
        setLine(null);
      }
      const now = performance.now();
      const event = book.current.feed(readWatch(world), now);
      if (event) setLine({ event, text: "", at: now });
      else setLine((l) => (l && now - l.at > LINE_MS ? null : l));
    };
    look();
    const timer = window.setInterval(look, EVERY_MS);
    return () => window.clearInterval(timer);
  }, [getWorld]);
  useEffect(() => {
    // the chronicle comes back after a shelf closes: an old refusal must not be said again
    if (notice && performance.now() - notice.at < LINE_MS) setLine({ event: null, text: notice.text, at: performance.now() });
  }, [notice]);
  return (
    <div role="status" aria-live="polite" className="pointer-events-none absolute inset-x-2 bottom-1.5 z-10 flex justify-center">
      {line ? (
        <p data-chronicle={line.event ?? "notice"} className="kaplya-pop max-w-full truncate rounded-full border border-white/25 bg-ink/90 px-3 py-1.5 text-xs font-semibold text-white" title={line.event ? EVENT_TEXT[line.event][blind ? "hidden" : "open"] : line.text}>
          {line.event ? EVENT_TEXT[line.event][blind ? "hidden" : "open"] : line.text}
        </p>
      ) : null}
    </div>
  );
}
