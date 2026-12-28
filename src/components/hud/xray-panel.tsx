import { useEffect, useState } from "react";
import { applyReturn, neighboursOf, returnRefusal, STRENGTH_LABEL, type DropReturn, type ReturnResult, type Strength } from "@/cell-lab/bridge";
import { XrayParts } from "@/components/hud/xray-parts";
import { useScience } from "@/components/science-context";
import { bloodRows, readBloodLook } from "@/ui/blood-look";
import type { World } from "@/sim/world";
import type { CellDetails } from "@/ui/inspect";
import { actionsFor } from "@/ui/xray-actions";
import { cellCard, readCellFacts } from "@/ui/xray-cards";
import { isCellPart, type PartId } from "@/ui/xray-parts";
import { readXrayState, xrayReadings, type Reading } from "@/ui/xray-state";

type Tab = "read" | "act" | "parts";

/** Readings and quick actions of the opened cell. A side panel on a wide screen, three folding cards on a narrow one. */
export function XrayPanel({
  world,
  details,
  flat,
  parts,
  part,
  isBusy,
  onPart,
  onChanged,
}: {
  world: World;
  details: CellDetails;
  /** No 3D picture: the list of parts takes its place. */
  flat: boolean;
  parts: readonly PartId[];
  part: PartId | null;
  isBusy: () => boolean;
  onPart: (p: PartId | null) => void;
  onChanged: () => void;
}) {
  const science = useScience();
  const [tab, setTab] = useState<Tab | null>(flat ? "parts" : null);
  const [strength, setStrength] = useState<Strength>(1);
  const [result, setResult] = useState<ReturnResult | null>(null);
  // a tap on the drawing opens the card of the part
  useEffect(() => {
    if (part) setTab("parts");
  }, [part]);
  const state = readXrayState(world, details);
  if (!state) return null;
  const { cell, mrna } = xrayReadings(state, science);
  const facts = readCellFacts(world, details);
  const blood = world.blood ? readBloodLook(world, details.id) : null;
  const busy = isBusy();
  const locked = blood ? "В капле крови быстрые действия не работают: лечение дают на вкладке «Капля»." : returnRefusal(world, details.id, { type: "feed" }, busy);
  const neighbours = neighboursOf(world, details.id);
  const pane = (id: Tab) => (tab === id ? "" : "max-lg:hidden");

  function act(make: (s: Strength) => DropReturn, done: string) {
    const r = applyReturn(world, details.id, make(strength), isBusy());
    setResult(r.ok && !science ? { ok: true, text: done } : r);
    onChanged();
  }

  return (
    <section aria-label="Показатели и действия рентгена" className="pointer-events-auto flex flex-col gap-1.5 max-lg:mx-auto max-lg:w-full max-lg:max-w-md lg:max-h-[calc(100dvh-6.25rem)]">
      <div className={`kaplya-hud-surface max-h-[30dvh] overflow-y-auto rounded-2xl p-3 lg:max-h-none lg:min-h-0 ${pane("read")}`}>
        {blood ? (
          <dl className="grid gap-1 text-[11px] leading-tight max-lg:grid-cols-2 max-lg:gap-x-4">
            {bloodRows(blood, science).map((r) => (
              <div key={r.id} className="flex items-baseline justify-between gap-2">
                <dt className="text-muted">{r.label}</dt>
                <dd className={`text-right tabular-nums ${r.bad ? "text-coral" : "text-mist"}`}>{r.value}</dd>
              </div>
            ))}
          </dl>
        ) : (
        <>
        <ul className="grid gap-1.5 max-lg:grid-cols-2 max-lg:gap-x-4">
          {cell.map((r) => (
            <Row key={r.id} r={r} />
          ))}
        </ul>
        <h3 className="mb-1.5 mt-2.5 border-t border-line/70 pt-2 text-xs font-medium text-mist">{science ? "Пулы мРНК" : "Копии генов в работе"}</h3>
        <ul className="grid grid-cols-2 gap-x-4 gap-y-1.5">
          {mrna.map((r) => (
            <Row key={r.id} r={r} />
          ))}
        </ul>
        {flat ? null : <p className="mt-2 text-[11px] leading-tight text-muted">Цвета точек те же, что на рисунке.</p>}
        </>
        )}
      </div>

      <div className={`kaplya-hud-surface max-h-[30dvh] shrink-0 overflow-y-auto rounded-2xl p-3 ${pane("act")}`}>
        {blood ? (
          <p className="text-[11px] leading-snug text-muted">{locked}</p>
        ) : (
        <>
        <div className="mb-2 flex gap-1" role="group" aria-label="Сила воздействия">
          {STRENGTH_LABEL.map((label, i) => (
            <button
              key={label}
              type="button"
              aria-pressed={strength === i}
              onClick={() => {
                setStrength(i as Strength);
                setResult(null);
              }}
              className={`h-10 flex-1 rounded-xl text-xs lg:h-8 ${strength === i ? "bg-line font-medium text-mist ring-1 ring-biolume/70" : "text-muted hover:text-mist"}`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-1.5 lg:grid-cols-2">
          {actionsFor(details.domain).map((a) => {
            const refusal = returnRefusal(world, details.id, a.make(strength), busy);
            return (
              <button
                key={a.id}
                type="button"
                disabled={refusal !== null}
                title={refusal ?? a.hint(strength, details.domain)}
                onClick={() => act(a.make, a.done)}
                className="h-10 rounded-xl bg-line/70 px-2 text-xs text-mist hover:bg-line disabled:opacity-40"
              >
                {science ? a.term : a.label}
              </button>
            );
          })}
        </div>
        <p role="status" className={`mt-2 text-[11px] leading-snug ${result && !result.ok ? "text-coral" : "text-muted"}`}>
          {locked ??
            result?.text ??
            (strength === 2
              ? "Сильный УФ-луч может убить клетку и соседей."
              : details.domain === "archaea"
              ? "Антибиотик почти не действует на архею. Вирусов архей в капле нет."
              : details.domain === "eukaryote"
              ? details.form === "yeast"
                ? "Антибиотик почти не действует. Вирусы не проходят через стенку дрожжей."
                : "Антибиотик почти не действует на сложную клетку. Вирусы бактерий её не заражают, у неё свои."
              : neighbours > 0
                ? `Действие заденет и соседей: ${neighbours}.`
                : "Соседей рядом нет.")}
        </p>
        </>
        )}
      </div>

      <div className={`kaplya-hud-surface max-h-[30dvh] overflow-y-auto rounded-2xl p-3 lg:fixed lg:right-3 lg:top-[5.25rem] lg:max-h-[calc(100dvh-10.75rem)] lg:w-[22rem] ${pane("parts")}`}>
        <XrayParts flat={flat} parts={parts} part={part} card={part && facts && isCellPart(part) ? cellCard(part, facts, science) : null} onPart={onPart} form={details.form} />
      </div>

      <div className="grid grid-cols-3 gap-1.5 lg:hidden">
        {(
          [
            ["read", "Показатели"],
            ["act", "Действия"],
            ["parts", "Части"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-expanded={tab === id}
            onClick={() => setTab(tab === id ? null : id)}
            className={`h-10 rounded-xl border border-line/70 text-xs ${tab === id ? "bg-biolume font-medium text-biolume-ink" : "bg-ink-2/90 text-mist"}`}
          >
            {label}
          </button>
        ))}
      </div>
    </section>
  );
}

function Row({ r }: { r: Reading }) {
  const color = `#${r.color.toString(16).padStart(6, "0")}`;
  return (
    <li className="min-w-0 text-[11px] leading-tight">
      <div className="flex items-baseline gap-1.5">
        <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: color }} />
        <span className="min-w-0 flex-1 text-muted">{r.label}</span>
        <span className={`shrink-0 tabular-nums ${r.bad ? "text-coral" : "text-mist"}`}>{r.value}</span>
      </div>
      <div className="mt-0.5 h-1 overflow-hidden rounded-full bg-line/70" aria-hidden="true">
        <div className="h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${Math.round(r.share * 100)}%`, background: color }} />
      </div>
    </li>
  );
}
