import { useEffect, useState } from "react";
import { Bubble } from "@/components/easy/bubble";
import { Icon } from "@/components/easy/icons";
import { useDiary } from "@/components/hud/use-diary";
import type { World } from "@/sim/world";
import { agoText, diary, type Favorite, MAX_FAVORITES } from "@/ui/cell-diary";

const GOLD = "#c99412";

/** The star in the head of a card. */
export function StarButton({ world, favorite }: { world: World; favorite: Favorite }) {
  useDiary();
  const on = diary.isFavorite(favorite.id);
  const full = !on && diary.favorites.length >= MAX_FAVORITES;
  return (
    <Bubble
      size="sm"
      tone={on ? GOLD : "#24515f"}
      icon={on ? "star" : "starOff"}
      label={on ? "Убрать из избранного" : full ? "В избранном нет места, убери кого-нибудь" : "В избранное"}
      pressed={on}
      disabled={full}
      onClick={() => {
        if (on) diary.remove(favorite.id);
        else diary.add(world, favorite);
      }}
    />
  );
}

/** A small button with the number of favourites, there only while there are any, and their list. */
export function FavoritesDock({ getWorld, selected, busy, low = false, aside, onPick }: { getWorld: () => World | null; selected: number | null; /** A shelf of tools is open and needs the room. */ busy: boolean; /** The row of the blood goes to the right edge there: the button stands under it. */ low?: boolean; /** A card stands at the right edge of a low screen: the button goes left, up or down there. */ aside?: "top" | "bottom"; /** The cell is chosen and the camera goes with it. */ onPick: (id: number) => void }) {
  useDiary();
  const [open, setOpen] = useState(false);
  const count = diary.favorites.length;
  useEffect(() => {
    if (busy || count === 0) setOpen(false);
  }, [busy, count]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  const world = getWorld();
  if (!world || count === 0) return null;
  if (!open)
    return (
      <div className={`absolute right-2 z-10 sm:right-3 ${low ? "top-26 sm:top-13" : "top-13"} ${aside ? "short:left-2 short:right-auto" : ""} ${aside === "bottom" ? "short:bottom-2 short:top-auto" : ""} ${busy ? "short:hidden" : ""}`} data-favorites="closed">
        <Bubble size="sm" tone={GOLD} icon="star" label={`Избранное: ${count}`} expanded={false} onClick={() => setOpen(true)} />
        <span aria-hidden="true" className="absolute -bottom-1 -right-1 flex size-4.5 items-center justify-center rounded-full bg-ink text-[0.6875rem] font-bold text-white">{String(count)}</span>
      </div>
    );
  return (
    <section aria-label="Избранное" data-favorites="open" className="kaplya-panel pointer-events-auto absolute right-2 top-1.5 z-30 flex max-h-[calc(100%-0.75rem)] min-h-28 w-[min(20rem,calc(100vw-1rem))] flex-col p-2.5 sm:right-3">
      <div className="flex shrink-0 items-center gap-2 pl-1">
        <h2 className="min-w-0 flex-1 font-display text-base leading-tight text-white">Избранное</h2>
        <Bubble size="sm" tone="#24515f" icon="close" label="Закрыть избранное" onClick={() => setOpen(false)} />
      </div>
      <ul className="mt-1 min-h-0 overflow-y-auto overscroll-contain">
        {diary.favorites.map((f) => {
          const end = diary.read(f.id)?.end;
          const who = (
            <>
              <span aria-hidden="true" className={`size-4 shrink-0 rounded-full ring-2 ring-white/40 ${end ? "opacity-40" : ""}`} style={{ background: `hsl(${f.hue} 70% 58%)` }} />
              <span className="min-w-0 flex-1">
                <span className="block break-words text-sm font-semibold leading-tight text-white">{f.name}</span>
                <span className={`block text-xs leading-snug ${end ? "text-[#ffb3ba]" : "text-mist"}`}>{end ? `${end.why}, ${agoText(diary.now, end.t)}` : f.id === selected ? "Выбрана сейчас" : "Показать и следить"}</span>
              </span>
            </>
          );
          return (
            <li key={f.id} data-favorite={f.id} data-dead={end ? "" : undefined} className="flex items-center gap-1.5 py-0.5">
              {end ? (
                <div className="flex min-h-11 min-w-0 flex-1 items-center gap-2 px-2">{who}</div>
              ) : (
                <button
                  type="button"
                  aria-pressed={f.id === selected}
                  onClick={() => {
                    onPick(f.id);
                    setOpen(false);
                  }}
                  className={`flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-xl px-2 text-left ${f.id === selected ? "bg-white/20" : "bg-white/10"}`}
                >
                  {who}
                  <Icon id="whole" className="size-5 shrink-0" />
                </button>
              )}
              <Bubble size="sm" tone="#24515f" icon="trash" label={`Убрать из списка: ${f.name}`} onClick={() => diary.remove(f.id)} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
