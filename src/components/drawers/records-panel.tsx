import { Microscope, Trophy, X } from "lucide-react";
import { usePlainText } from "@/components/science-context";
import type { RecordRow } from "@/ui/records";

export function RecordsPanel({
  rows,
  onShow,
  onClose,
}: {
  rows: readonly RecordRow[];
  onShow: (cellId: number) => void;
  onClose: () => void;
}) {
  const plain = usePlainText();
  return (
    <section
      aria-label="Рекордсмены капли"
      className="rounded-2xl border border-line bg-ink-2/90 p-3 backdrop-blur-md"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 font-display text-lg leading-tight">
          <Trophy className="size-4 text-biolume" />
          Рекордсмены капли
        </p>
        <button
          type="button"
          onClick={onClose}
          aria-label="Закрыть рекорды"
          className="flex size-8 items-center justify-center rounded-full bg-line/70 text-muted hover:text-mist"
        >
          <X className="size-4" />
        </button>
      </div>
      {rows.length === 0 ? (
        <p className="mt-2 text-sm text-muted">В капле пока никого.</p>
      ) : (
        <ul className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-col gap-1.5 rounded-xl bg-ink/45 p-2.5">
              <div>
                <p className="text-xs text-muted">{plain(r.title)}</p>
                <p className="text-sm text-mist">{r.holder}</p>
                <p className="text-xs tabular-nums text-muted">{plain(r.value)}</p>
              </div>
              {r.cellId != null ? (
                <button
                  type="button"
                  onClick={() => onShow(r.cellId!)}
                  className="flex min-h-10 items-center gap-1.5 self-start rounded-full border border-line/70 bg-ink-2 px-3 py-1 text-left text-xs text-mist hover:bg-line/70"
                >
                  <Microscope className="size-3.5 shrink-0" />
                  Показать в микроскопе
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-xs text-muted">
        Время под ядами считается с момента, когда открыта страница.
      </p>
    </section>
  );
}
