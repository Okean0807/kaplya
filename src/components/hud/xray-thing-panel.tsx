import { useEffect, useState } from "react";
import { XrayParts } from "@/components/hud/xray-parts";
import { useScience } from "@/components/science-context";
import { isCellPart, type PartId } from "@/ui/xray-parts";
import { thingCard, thingReadings, type ThingFacts } from "@/ui/xray-things";

type Tab = "read" | "parts";

/** Numbers and parts of an opened virus, spore, DNA or vesicle. It has no quick actions: they aim at a cell. */
export function XrayThingPanel({ facts, gone, flat, parts, part, onPart }: { facts: ThingFacts; gone: boolean; flat: boolean; parts: readonly PartId[]; part: PartId | null; onPart: (p: PartId | null) => void }) {
  const science = useScience();
  const [tab, setTab] = useState<Tab | null>(flat ? "parts" : null);
  useEffect(() => {
    if (part) setTab("parts");
  }, [part]);
  const pane = (id: Tab) => (tab === id ? "" : "max-lg:hidden");
  return (
    <section aria-label="Показатели и части" className="pointer-events-auto flex flex-col gap-1.5 max-lg:mx-auto max-lg:w-full max-lg:max-w-md">
      <div className={`kaplya-hud-surface max-h-[30dvh] overflow-y-auto rounded-2xl p-3 lg:max-h-[calc(100dvh-6.25rem)] ${pane("read")}`}>
        <h3 className="mb-2 flex items-baseline gap-2 text-xs font-medium text-mist">
          <span className="flex-1">{gone ? "Последние данные" : "Прямо сейчас"}</span>
          <span className={`text-[11px] font-normal ${gone ? "text-coral" : "text-biolume"}`}>Из капли</span>
        </h3>
        <dl className="grid gap-2">
          {thingReadings(facts, science).map((r) => (
            <div key={r.id} className="text-[11px] leading-tight">
              <dt className="text-muted">{r.label}</dt>
              <dd className="mt-0.5 text-xs text-mist">{r.value}</dd>
              {r.share != null ? (
                <div className="mt-1 h-1 overflow-hidden rounded-full bg-line/70" aria-hidden="true">
                  <div className="h-full rounded-full bg-biolume" style={{ width: `${Math.round(r.share * 100)}%` }} />
                </div>
              ) : null}
            </div>
          ))}
        </dl>
      </div>
      <div className={`kaplya-hud-surface max-h-[30dvh] overflow-y-auto rounded-2xl p-3 lg:fixed lg:right-3 lg:top-[5.25rem] lg:max-h-[calc(100dvh-10.75rem)] lg:w-[22rem] ${pane("parts")}`}>
        <XrayParts flat={flat} parts={parts} part={part} card={part && !isCellPart(part) ? thingCard(part, facts, science) : null} onPart={onPart} />
      </div>
      <div className="grid grid-cols-2 gap-1.5 lg:hidden">
        {(
          [
            ["read", "Показатели"],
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
