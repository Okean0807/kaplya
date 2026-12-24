import { useScience } from "@/components/science-context";
import { partName, type PartId } from "@/ui/xray-parts";

/** The same choice as a tap on the drawing: works from the keyboard and for parts too small for a finger. */
export function XrayParts({ parts, part, onPart }: { parts: readonly PartId[]; part: PartId | null; onPart: (p: PartId | null) => void }) {
  const science = useScience();
  return (
    <div>
      <p className="mb-2 text-[11px] leading-tight text-muted">Нажмите на часть рисунка или выберите её здесь.</p>
      <ul className="flex flex-wrap gap-1" aria-label="Части на рисунке">
        {parts.map((id) => (
          <li key={id}>
            <button
              type="button"
              aria-pressed={part === id}
              onClick={() => onPart(part === id ? null : id)}
              className={`h-10 rounded-xl px-2.5 text-xs lg:h-8 ${part === id ? "bg-biolume font-medium text-biolume-ink" : "bg-line/70 text-mist hover:bg-line"}`}
            >
              {partName(id, science)}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
