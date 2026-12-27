import { BookmarkPlus, History, Trash2 } from "lucide-react";
import { usePlainText, useScience } from "@/components/science-context";
import { volumeName } from "@/ui/plain-text";
import type { Bookmark } from "@/ui/bookmarks";
import { formatSimTime } from "@/ui/events";

export function BookmarksPanel({
  items,
  auto,
  blocked,
  note,
  onAuto,
  onSave,
  onRestore,
  onRemove,
}: {
  items: readonly Bookmark[];
  auto: boolean;
  /** Why returning is impossible now, or an empty string. */
  blocked: string;
  note: string;
  onAuto: (on: boolean) => void;
  onSave: () => void;
  onRestore: (id: number) => void;
  onRemove: (id: number) => void;
}) {
  const science = useScience();
  const plain = usePlainText();
  return (
    <section aria-label="Закладки времени" className="mt-3 border-t border-line pt-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs uppercase tracking-wide text-muted">Закладки времени</p>
        <div className="flex items-center gap-2">
          <label className="flex h-8 items-center gap-1.5 text-xs text-muted">
            <input
              type="checkbox"
              checked={auto}
              onChange={(e) => onAuto(e.target.checked)}
              className="accent-biolume"
            />
            сохранять события
          </label>
          <button
            type="button"
            onClick={onSave}
            disabled={blocked !== ""}
            className="flex h-8 items-center gap-1.5 rounded-full bg-biolume px-3 text-xs font-medium text-biolume-ink disabled:opacity-45"
          >
            <BookmarkPlus className="size-3.5" />
            Запомнить момент
          </button>
        </div>
      </div>
      {blocked || note ? (
        <p role="status" className="mt-1 text-xs text-muted">
          {blocked || note}
        </p>
      ) : null}
      {items.length === 0 ? (
        <p className="mt-1.5 text-xs text-muted">
          Пока пусто. Сохраните момент, чтобы вернуться в него позже. Вспышки вирусов, цветение и
          высыхание капля запоминает сама.
        </p>
      ) : (
        <ul className="mt-1.5 flex max-h-44 flex-col gap-1 overflow-y-auto overscroll-contain pr-1">
          {items.map((b) => (
            <li
              key={b.id}
              className="flex items-center gap-1.5 rounded-xl bg-ink/45 py-1 pl-2.5 pr-1 text-xs"
            >
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 break-words text-mist">{plain(b.label)}</p>
                <p className="truncate tabular-nums text-[11px] text-muted">
                  {formatSimTime(b.time).label} · {b.alive} кл. · {volumeName(b.volumeUl, science)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onRestore(b.id)}
                disabled={blocked !== ""}
                className="flex h-9 items-center gap-1 rounded-full border border-line/70 px-2.5 text-mist hover:bg-line/70 disabled:opacity-45"
              >
                <History className="size-3.5" />
                Вернуться
              </button>
              <button
                type="button"
                onClick={() => onRemove(b.id)}
                aria-label={`Удалить закладку: ${b.label}`}
                className="flex size-9 shrink-0 items-center justify-center rounded-full text-muted hover:text-mist"
              >
                <Trash2 className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
