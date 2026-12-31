import { useEffect, useState } from "react";
import { Bubble } from "@/components/easy/bubble";
import { Icon } from "@/components/easy/icons";
import { useDiary } from "@/components/hud/use-diary";
import type { World } from "@/sim/world";
import { AGELESS_BLOOD, AGELESS_NAME, AGELESS_NOTE, AGELESS_OFF, AGELESS_TEST, agelessNow } from "@/ui/ageless";
import { agoText, diary, type Favorite, MAX_FAVORITES } from "@/ui/cell-diary";
import { KIN_TONE } from "@/ui/drop-fx";
import { DYNASTY_NOTE, type Dynasty, dynastyText, SPORE_WAIT } from "@/ui/dynasty";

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

/** «★ не стареет»: on or off, and what it really does in this drop. */
function AgelessSwitch({ world, on, onChange }: { world: World; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} data-ageless-switch="" onClick={() => onChange(!on)} className="mt-1 flex min-h-11 shrink-0 items-center gap-2 rounded-xl bg-white/10 px-2 py-1 text-left">
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold leading-tight text-white">{AGELESS_NAME}</span>
        <span className="block text-xs leading-snug text-mist">{world.blood ? AGELESS_BLOOD : !on ? AGELESS_OFF : agelessNow(world) ? AGELESS_NOTE : AGELESS_TEST}</span>
      </span>
      <span aria-hidden="true" className={`flex h-6 w-10 shrink-0 items-center rounded-full p-0.5 ${on ? "justify-end bg-[#7fae1f]" : "bg-ink ring-1 ring-white/40"}`}>
        <span className="size-5 rounded-full bg-white" />
      </span>
    </button>
  );
}

/** Its descendants, and the way to them once it is gone. */
function Line({ dynasty, gone, onHeir }: { dynasty: Dynasty; gone: boolean; onHeir: (id: number) => void }) {
  const heir = dynasty.living[0];
  return (
    <div data-dynasty="" className="flex min-h-6 items-center gap-1.5 pl-2 text-xs leading-snug text-mist">
      <span aria-hidden="true" className="size-3.5 shrink-0 rounded-full border-2" style={{ borderColor: `rgb(${KIN_TONE.join(" ")})` }} />
      <span className="min-w-0 flex-1">
        <span className="block">{dynastyText(dynasty)}</span>
        {gone && !heir ? <span className="block font-semibold text-[#ffd98a]">{dynasty.spores > 0 ? SPORE_WAIT : "Потомков не осталось"}</span> : null}
      </span>
      {gone && heir ? (
        <button type="button" onClick={() => onHeir(heir.id)} className="min-h-11 shrink-0 rounded-xl bg-[#7fe3d4] px-3 text-sm font-semibold text-ink">
          К потомку
        </button>
      ) : null}
    </div>
  );
}

/** A small button with the number of favourites, there only while there are any, and their list. */
export function FavoritesDock({ getWorld, selected, busy, low = false, aside, ageless, onAgeless, startOpen = false, onPick }: { getWorld: () => World | null; selected: number | null; /** A shelf of tools is open and needs the room. */ busy: boolean; /** The row of the blood goes to the right edge there: the button stands under it. */ low?: boolean; /** A card stands at the right edge of a low screen: the button goes left, up or down there. */ aside?: "top" | "bottom"; /** The choice of the person about «★ не стареет». */ ageless: boolean; onAgeless: (on: boolean) => void; startOpen?: boolean; /** The cell is chosen and the camera goes with it. */ onPick: (id: number) => void }) {
  useDiary();
  const [open, setOpen] = useState(startOpen);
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
  const go = (id: number) => {
    onPick(id);
    setOpen(false);
  };
  return (
    <section aria-label="Избранное" data-favorites="open" className="kaplya-panel pointer-events-auto absolute right-2 top-1.5 z-30 flex max-h-[calc(100%-0.75rem)] min-h-28 w-[min(20rem,calc(100vw-1rem))] flex-col p-2.5 sm:right-3">
      <div className="flex shrink-0 items-center gap-2 pl-1">
        <h2 className="min-w-0 flex-1 font-display text-base leading-tight text-white">Избранное</h2>
        <Bubble size="sm" tone="#24515f" icon="close" label="Закрыть избранное" onClick={() => setOpen(false)} />
      </div>
      <AgelessSwitch world={world} on={ageless} onChange={onAgeless} />
      <ul className="mt-1 min-h-0 overflow-y-auto overscroll-contain">
        {diary.favorites.map((f) => {
          const end = diary.read(f.id)?.end;
          const who = (
            <>
              <span aria-hidden="true" className={`size-4 shrink-0 rounded-full ring-2 ring-white/40 ${end ? "opacity-40" : ""}`} style={{ background: `hsl(${f.hue} 70% 58%)` }} />
              <span className="min-w-0 flex-1">
                <span className="block break-words text-sm font-semibold leading-tight text-white">{f.name}</span>
                <span className={`block text-xs leading-snug ${end ? "text-[#ffb3ba]" : "text-mist"}`}>{end ? [<span key="why">{end.why}</span>, " · ", <span key="ago">{agoText(diary.now, end.t)}</span>] : f.id === selected ? "Выбрана сейчас" : "Показать и следить"}</span>
              </span>
            </>
          );
          return (
            <li key={f.id} data-favorite={f.id} data-dead={end ? "" : undefined} className="py-0.5">
              <div className="flex items-center gap-1.5">
              {end ? (
                <div className="flex min-h-11 min-w-0 flex-1 items-center gap-2 px-2">{who}</div>
              ) : (
                <button
                  type="button"
                  aria-pressed={f.id === selected}
                  onClick={() => go(f.id)}
                  className={`flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-xl px-2 text-left ${f.id === selected ? "bg-white/20" : "bg-white/10"}`}
                >
                  {who}
                  <Icon id="whole" className="size-5 shrink-0" />
                </button>
              )}
              <Bubble size="sm" tone="#24515f" icon="trash" label={`Убрать из списка: ${f.name}`} onClick={() => diary.remove(f.id)} />
              </div>
              {world.blood ? null : <Line dynasty={diary.dynasty(f.id)} gone={Boolean(end)} onHeir={go} />}
            </li>
          );
        })}
        {world.blood ? null : <li className="px-2 pb-1 text-[0.6875rem] leading-snug text-mist">{DYNASTY_NOTE}</li>}
      </ul>
    </section>
  );
}
