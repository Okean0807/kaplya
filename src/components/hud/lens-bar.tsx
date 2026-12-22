import { ScanLine } from "lucide-react";
import { LENSES, lensIsOn, nextLensView, type LensView } from "@/ui/lenses";

export function LensBar({
  view,
  open,
  onOpen,
  onView,
}: {
  view: string | null;
  open: boolean;
  onOpen: (open: boolean) => void;
  onView: (view: LensView | null) => void;
}) {
  const active = LENSES.find((l) => lensIsOn(l, view));
  return (
    <div
      role="group"
      aria-label="Рентген капли"
      className="pointer-events-auto flex min-w-0 items-center gap-1 overflow-x-auto sm:flex-wrap"
    >
      <button
        type="button"
        aria-expanded={open}
        aria-label="Рентген капли"
        title="Рентген капли: показать слой химии или течений"
        onClick={() => onOpen(!open)}
        className={`flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-line/70 px-2.5 text-xs ${
          active ? "bg-biolume font-medium text-biolume-ink" : "bg-ink-2/90 text-mist"
        }`}
      >
        <ScanLine className="size-4" />
        {open ? "Рентген" : (active?.name(view) ?? "Рентген")}
      </button>
      {open
        ? LENSES.map((lens) => {
            const on = lensIsOn(lens, view);
            return (
              <button
                key={lens.id}
                type="button"
                aria-pressed={on}
                title={lens.hint}
                onClick={() => onView(nextLensView(lens, view))}
                className={`h-9 shrink-0 whitespace-nowrap rounded-xl border border-line/70 px-2.5 text-xs ${
                  on ? "bg-biolume font-medium text-biolume-ink" : "bg-ink-2/90 text-mist"
                }`}
              >
                {lens.name(view)}
              </button>
            );
          })
        : null}
    </div>
  );
}
