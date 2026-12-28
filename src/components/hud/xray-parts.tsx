import { X } from "lucide-react";
import { useScience } from "@/components/science-context";
import type { PartCard } from "@/ui/xray-cards";
import { partName, type PartId } from "@/ui/xray-parts";

/** The same choice as a tap on the drawing: works from the keyboard and for parts too small for a finger. */
export function XrayParts({ flat, parts, part, card, onPart, form }: { flat: boolean; parts: readonly PartId[]; part: PartId | null; card: PartCard | null; onPart: (p: PartId | null) => void; form?: string }) {
  const science = useScience();
  return (
    <div className="flex flex-col gap-2.5">
      {part && card ? (
        <article aria-label={partName(part, science, form)} className="text-xs leading-snug">
          <div className="flex items-center gap-2">
            <h3 className="min-w-0 flex-1 text-sm font-medium text-mist">{partName(part, science, form)}</h3>
            <button
              type="button"
              onClick={() => onPart(null)}
              aria-label="Снять выбор части"
              className="flex size-10 shrink-0 items-center justify-center rounded-xl text-muted hover:text-mist lg:size-8"
            >
              <X className="size-4" />
            </button>
          </div>
          <p className="text-mist">{card.what}</p>
          <Block title="Прямо сейчас" source={card.live ? "Из капли" : null} text={card.now} strong={card.live} />
          <Block title="Если сломать" source={card.fromModel ? "Так в капле" : "Из учебника"} text={card.broken} />
        </article>
      ) : (
        <p className="text-[11px] leading-tight text-muted">{flat ? "Выберите часть, чтобы узнать о ней." : "Нажмите на часть рисунка или выберите её здесь."}</p>
      )}
      <ul className="flex flex-wrap gap-1" aria-label="Части на рисунке">
        {parts.map((id) => (
          <li key={id}>
            <button
              type="button"
              aria-pressed={part === id}
              onClick={() => onPart(part === id ? null : id)}
              className={`h-10 rounded-xl px-2.5 text-xs lg:h-8 ${part === id ? "bg-biolume font-medium text-biolume-ink" : "bg-line/70 text-mist hover:bg-line"}`}
            >
              {partName(id, science, form)}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Block({ title, source, text, strong = false }: { title: string; source: string | null; text: string; strong?: boolean }) {
  return (
    <section className={`mt-2 rounded-xl border px-2.5 py-2 ${strong ? "border-biolume/50" : "border-line/70"}`}>
      <h4 className="flex items-baseline gap-2 text-[11px] font-medium text-mist">
        <span className="flex-1">{title}</span>
        {source ? <span className={`font-normal ${strong ? "text-biolume" : "text-muted"}`}>{source}</span> : null}
      </h4>
      <p className="mt-0.5 text-muted">{text}</p>
    </section>
  );
}
