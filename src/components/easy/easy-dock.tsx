import { type EvaporationControl, EvaporationSwitch } from "../evaporation-switch.tsx";
import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Bubble } from "@/components/easy/bubble";
import { Fan } from "@/components/easy/fan";
import { Icon, type IconId } from "@/components/easy/icons";
import type { ClinicId } from "@/sim/blood/clinic";
import { BLOOD_GROUPS, type BloodGroup } from "@/sim/blood/vessel";
import { ALLERGEN, BIOTECH, DISEASES, VESSEL, DRUGS, PROCEDURES } from "@/ui/clinic-tools";
import { FLASKS, RESIDENTS, toolHint, TOYS, type EasyTool, type ElementId, type Weather, threatOf } from "@/ui/easy-tools";
import { THREAT_TEXT } from "@/ui/blood-threats";

export type FanId = "toys" | "weather" | "flasks" | "residents" | "peek" | "diseases" | "drugs" | "biotech" | "procedures" | "doctor";

type Peek = { onNearest: () => void; onAtlas: () => void; atlasLabel: string };
type Shared = {
  fan: FanId | null;
  onFan: (f: FanId | null) => void;
  /** Line over the dock: what the held tool does. */
  hint: ReactNode;
  peek: Peek;
  onClick: () => void;
};

function DockShell({ label, hint, fan, children }: { label: string; hint: ReactNode; fan: ReactNode; children: ReactNode }) {
  return (
    <div className="relative mx-auto flex w-full max-w-xl flex-col items-center gap-1.5">
      {fan}
      {hint}
      <nav data-tour="dock" aria-label={label} className="pointer-events-auto flex w-full justify-around gap-0.5 pb-1 sm:justify-center sm:gap-6">
        {children}
      </nav>
    </div>
  );
}

function peekFan({ onNearest, onAtlas, atlasLabel }: Peek, more?: { key: string; node: ReactNode }) {
  return (
    <Fan
      key="peek"
      label="Заглянуть"
      items={[
        { key: "near", node: <Bubble tone="#8a5bd0" icon="dice" label="Любая клетка" caption="Любая клетка" onClick={onNearest} /> },
        { key: "atlas", node: <Bubble tone="#b98a3a" icon="atlas" label={atlasLabel} caption={atlasLabel} onClick={onAtlas} /> },
        ...(more ? [more] : []),
      ]}
    />
  );
}

/** What the held tool does. A toy with two sides has a switch here, right under the fan. */
export function ToolHint({ tool, blood, onSide, group, onDonor }: { tool: EasyTool; blood: boolean; onSide: (alt: boolean) => void; /** The group of the drop, when a transfusion is in hand. */ group?: BloodGroup | null; onDonor?: (donor: BloodGroup) => void }) {
  const { name, hint } = toolHint(tool, blood);
  const toy = tool.kind === "toy" ? TOYS.find((t) => t.id === tool.id) : null;
  const threat = threatOf(tool);
  if (threat)
    return (
      <span className="flex min-w-0 flex-col py-1">
        <span>{`${name}: ${hint}`}</span>
        <span data-threat-text={threat} className="text-xs font-normal leading-snug text-[#cfe9f2]">
          {THREAT_TEXT[threat][0]}
        </span>
      </span>
    );
  if (tool.kind === "clinic" && tool.id === "transfusion")
    return (
      <span className="flex min-w-0 flex-col items-center gap-1 py-1">
        <span data-drop-group={group ?? ""} className="text-xs">
          <span>Группа крови этой капли</span> <strong className="text-sm">{group ?? "?"}</strong>
        </span>
        <span role="group" aria-label="Группа крови донора" className="kaplya-switch flex">
          {BLOOD_GROUPS.map((g) => (
            <button key={g} type="button" data-donor={g} aria-pressed={tool.donor === g} onClick={() => onDonor?.(g)} style={{ "--tone": "#c4473c" } as CSSProperties} className="kaplya-switch-item h-10 min-w-12 px-3 text-sm font-semibold">
              {g}
            </button>
          ))}
        </span>
        <span className="text-xs font-normal leading-snug text-[#cfe9f2]">{hint}</span>
      </span>
    );
  if (tool.kind !== "toy" || !toy?.sides) return <span className="min-w-0 py-1">{`${name}: ${hint}`}</span>;
  return (
    <span className="flex min-w-0 flex-col items-center gap-1 py-1">
      <span role="group" aria-label={toy.name} className="kaplya-switch flex">
        {toy.sides.map((s, i) => (
          <button key={s.name} type="button" aria-pressed={Boolean(tool.alt) === (i === 1)} onClick={() => onSide(i === 1)} style={{ "--tone": toy.tone } as CSSProperties} className="kaplya-switch-item h-10 px-4 text-sm font-semibold">
            {s.name}
          </button>
        ))}
      </span>
      <span className="text-xs">{hint}</span>
    </span>
  );
}

export function WaterDock({ fan, onFan, hint, peek, onClick, tool, onTool, weather, onElement, gentle, onGentle, evaporation }: Shared & { tool: EasyTool | null; onTool: (t: EasyTool | null) => void; weather: Weather; onElement: (id: ElementId) => void; /** The sky of this screen: mild, or the one that the model rolls. */ gentle: boolean; onGentle: (on: boolean) => void; evaporation: EvaporationControl }) {
  const open = (id: FanId) => () => {
    onClick();
    onFan(fan === id ? null : id);
  };
  const held = (t: EasyTool) => tool !== null && tool.kind === t.kind && (!("id" in tool) || !("id" in t) || tool.id === t.id);
  const pick = (t: EasyTool) => () => {
    onClick();
    onTool(held(t) ? null : t);
  };
  const elements: { id: ElementId; icon: IconId; name: string; tone: string; on?: boolean }[] = [
    weather.night ? { id: "light", icon: "sun", name: "Свет", tone: "#d99a1c" } : { id: "light", icon: "moon", name: "Ночь", tone: "#3f4fb0" },
    { id: "heat", icon: "fire", name: "Жара", tone: "#d9592b", on: weather.hot },
    { id: "frost", icon: "frost", name: "Мороз", tone: "#3d8fd6", on: weather.cold },
    { id: "rain", icon: "rain", name: "Дождь", tone: "#2b86a8" },
    { id: "shake", icon: "shake", name: "Встряхнуть", tone: "#6a7f8a" },
  ];
  const fans: Partial<Record<FanId, ReactNode>> = {
    weather: (
      <Fan
        key="weather"
        label="Погода"
        most={6}
        items={[
          ...elements.map((e) => ({ key: e.id, node: <Bubble tone={e.tone} icon={e.icon} label={e.name} caption={e.name} pressed={e.on} onClick={() => onElement(e.id)} /> })),
          { key: "sky", node: <Bubble tone={gentle ? "#4f9a2f" : "#8a5bd0"} icon={gentle ? "mildsky" : "weather"} label={gentle ? "Погода: мягкая" : "Погода: живая"} caption={<span className="-mx-2 inline-block whitespace-nowrap">{gentle ? "Погода: мягкая" : "Погода: живая"}</span>} title={gentle ? "Включить живую погоду" : "Включить мягкую погоду"} onClick={() => onGentle(!gentle)} /> },
        ]}
        foot={<div className="kaplya-panel pointer-events-auto flex max-w-[calc(100vw-1rem)] flex-col items-center gap-1 px-3 py-1.5 text-center text-xs text-white"><p data-sky={gentle ? "gentle" : "live"} role="status" className="m-0 font-semibold [@media(max-height:430px)]:sr-only">{gentle ? "Без засухи, пыли, мороза и ливней" : "Бывают засуха, пыль, мороз и ливни"}</p><EvaporationSwitch {...evaporation} /></div>}
      />
    ),
    flasks: <Fan key="flasks" label="Колбы" items={FLASKS.map((f) => ({ key: f.id, node: <Bubble tone={f.tone} icon={f.icon} label={f.name} caption={f.name} pressed={held({ kind: "flask", id: f.id })} onClick={pick({ kind: "flask", id: f.id })} /> }))} />,
    toys: <Fan key="toys" label="Игрушки" most={6} items={TOYS.map((t) => ({ key: t.id, node: <Bubble tone={t.tone} icon={t.icon} label={t.name} caption={t.name} pressed={held({ kind: "toy", id: t.id })} onClick={pick({ kind: "toy", id: t.id })} /> }))} />,
    residents: <Shelf key="residents" label="Жители" note={null} cards={RESIDENT_CARDS} held={held} onPick={(t) => pick(t)()} />,
    peek: peekFan(peek),
  };
  return (
    <DockShell label="Инструменты" hint={hint} fan={fan ? fans[fan] : null}>
      <Bubble
        size="lg"
        tone="#d99a1c"
        icon="feed"
        label="Покормить"
        caption="Покормить"
        pressed={tool?.kind === "feed"}
        onClick={() => {
          onFan(null);
          pick({ kind: "feed" })();
        }}
      />
      <Bubble size="lg" tone="#d1464f" icon="toys" label="Игрушки" caption="Игрушки" expanded={fan === "toys"} onClick={open("toys")} />
      <Bubble size="lg" tone="#2b86a8" icon="weather" label="Погода" caption="Погода" expanded={fan === "weather"} onClick={open("weather")} />
      <Bubble size="lg" tone="#8a5bd0" icon="flasks" label="Колбы" caption="Колбы" expanded={fan === "flasks"} onClick={open("flasks")} />
      <Bubble size="lg" tone="#4f9a2f" icon="petri" label="Жители" caption="Жители" expanded={fan === "residents"} onClick={open("residents")} />
      <Bubble size="lg" tone="#c4447f" icon="peek" label="Заглянуть" caption="Заглянуть" expanded={fan === "peek"} onClick={open("peek")} />
    </DockShell>
  );
}

type Card = { key: string; name: string; habit: string; icon: IconId; tone: string; tool: EasyTool };
const clinic = (e: { id: ClinicId; name: string; habit: string; icon: IconId; tone: string }): Card => ({ key: e.id, name: e.name, habit: e.habit, icon: e.icon, tone: e.tone, tool: { kind: "clinic", id: e.id } });
type ShelfId = "diseases" | "drugs" | "biotech" | "procedures";
const RESIDENT_CARDS: readonly Card[] = RESIDENTS.map((r) => ({ key: r.id, name: r.name, habit: r.habit, icon: r.icon, tone: r.tone, tool: { kind: "resident", id: r.id } }));
const SHELVES: readonly { id: ShelfId; name: string; icon: IconId; tone: string; cards: readonly Card[] }[] = [
  { id: "diseases", name: "Угрозы", icon: "virus", tone: "#c4473c", cards: [...DISEASES, ...VESSEL, ...ALLERGEN].map(clinic) },
  { id: "drugs", name: "Аптечка", icon: "firstAid", tone: "#3f8f5f", cards: DRUGS.map(clinic) },
  { id: "procedures", name: "Процедуры", icon: "stethoscope", tone: "#2b86a8", cards: PROCEDURES.map((e): Card => (e.id === "whirl" || e.id === "laser" ? { ...e, key: e.id, tool: { kind: "toy", id: e.id } } : clinic({ ...e, id: e.id }))) },
  { id: "biotech", name: "Биотех", icon: "dna", tone: "#8a5bd0", cards: BIOTECH.map(clinic) },
];

/** A single word that fills half of a phone in 13 px («Антигистаминное»). */
const isLong = (name: string) => name.split(" ").some((w) => w.length >= 14);

/** Whole cards only: on a phone a page holds two columns and the shelf turns page by page. */
function Shelf({ label, note, cards, held, onPick }: { label: string; note: string | null; cards: readonly Card[]; held: (t: EasyTool) => boolean; onPick: (t: EasyTool) => void }) {
  const [page, setPage] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const pages = Math.ceil(cards.length / SHELF_PAGE);
  const turn = (to: number) => box.current?.scrollTo({ left: to * box.current.clientWidth, behavior: "smooth" });
  return (
    <div role="group" aria-label={label} className="kaplya-shelf pointer-events-auto absolute bottom-full mb-2">
      <div
        ref={box}
        className="kaplya-shelf-pages"
        onScroll={(e) => {
          const el = e.currentTarget;
          setPage(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
        }}
      >
        {Array.from({ length: pages }, (_, n) => (
          <div key={n} className="kaplya-shelf-page">
            {cards.slice(n * SHELF_PAGE, (n + 1) * SHELF_PAGE).map((c) => (
              <button key={c.key} type="button" aria-label={c.name} aria-pressed={held(c.tool)} title={`${c.name}. ${c.habit}`} onClick={() => onPick(c.tool)} className="kaplya-resident" style={{ "--tone": c.tone } as CSSProperties}>
                <span className="kaplya-bubble size-10 shrink-0" style={{ "--tone": c.tone } as CSSProperties}>
                  <Icon id={c.icon} className="size-8" />
                </span>
                <span className="min-w-0 text-left">
                  <span className={`block font-semibold leading-tight text-white ${isLong(c.name) ? "text-[12px]" : "text-[13px]"}`}>{c.name}</span>
                  <span className="block text-[11px] leading-tight text-[#cfe9f2]">{c.habit}</span>
                </span>
              </button>
            ))}
          </div>
        ))}
      </div>
      {pages > 1 ? (
        <div className="kaplya-shelf-turn">
          <button type="button" aria-label="Назад" disabled={page === 0} onClick={() => turn(page - 1)}>
            ‹
          </button>
          <span aria-live="polite">{`${page + 1} из ${pages}`}</span>
          <button type="button" aria-label="Дальше" disabled={page >= pages - 1} onClick={() => turn(page + 1)}>
            ›
          </button>
        </div>
      ) : null}
      {note ? <p className="kaplya-shelf-note">{note}</p> : null}
    </div>
  );
}
const SHELF_PAGE = 6;

/** «Дежурный врач»: says what will happen before the drop on the screen gives its place to an unknown smear. */
function DoctorPanel({ inCase, onCase, onClose }: { inCase: boolean; onCase: () => void; onClose: () => void }) {
  const button = "min-h-10 rounded-full px-4 text-sm font-semibold";
  return (
    <section data-doctor="" aria-label="Дежурный врач" className="kaplya-panel pointer-events-auto absolute bottom-full mb-2 w-80 max-w-[calc(100vw-1rem)] p-3 text-sm leading-snug text-mist short:w-120 short:py-2 short:text-xs">
      <h2 className="font-display text-base leading-tight text-white">Диагностика: дежурный врач</h2>
      <p className="mt-1">{inCase ? "Случай уже идёт. Его карточка стоит слева вверху." : "Вам дают неизвестный мазок крови. Осмотрите клетки, найдите причину и вылечите каплю."}</p>
      <p className="mt-1 text-xs">Новый случай заменит каплю на экране.</p>
      <div className="mt-2.5 flex flex-wrap gap-2 short:mt-1.5">
        {inCase ? (
          <button type="button" onClick={onClose} className={`${button} bg-biolume text-biolume-ink`}>
            К карточке случая
          </button>
        ) : null}
        <button type="button" data-case-start="" onClick={onCase} className={`${button} ${inCase ? "bg-line text-mist" : "bg-biolume text-biolume-ink"}`}>
          {inCase ? "Следующий случай" : "Начать диагностику"}
        </button>
      </div>
    </section>
  );
}

export function BloodDock({ fan, onFan, hint, peek, onClick, tool, onTool, onFresh, noThreats = false, onCase }: Shared & { tool: EasyTool | null; onTool: (t: EasyTool | null) => void; /** A new healthy drop. */ onFresh: () => void; /** A case of the duty doctor is on: nothing more is sown into it. */ noThreats?: boolean; /** Starts an unknown smear of the duty doctor. */ onCase?: () => void }) {
  const held = (t: EasyTool) => tool !== null && tool.kind === t.kind && "id" in tool && "id" in t && tool.id === t.id;
  const toggle = (id: FanId) => () => {
    onClick();
    onFan(fan === id ? null : id);
  };
  const shelf = SHELVES.find((s) => s.id === fan);
  const open = shelf ? (
    <Shelf
      key={shelf.id}
      label={shelf.name}
      note={shelf.id === "drugs" ? "Учебная модель, не медицинский совет" : shelf.id === "diseases" && noThreats ? "Идёт случай: новые угрозы не добавляют" : null}
      cards={shelf.id === "diseases" && noThreats ? [] : shelf.cards}
      held={held}
      onPick={(t) => {
        onClick();
        // the shelf gives way, so that every place of the drop can be reached with the tool
        onFan(null);
        onTool(held(t) ? null : t);
      }}
    />
  ) : fan === "doctor" && onCase ? (
    <DoctorPanel inCase={noThreats} onCase={onCase} onClose={() => onFan(null)} />
  ) : fan === "peek" ? (
    peekFan(peek, {
      key: "fresh",
      node: (
        <Bubble
          tone="#3f9a5a"
          icon="redcell"
          label="Новая здоровая капля"
          caption="Новая капля"
          onClick={() => {
            onFan(null);
            onFresh();
          }}
        />
      ),
    })
  ) : null;
  return (
    <DockShell label="Инструменты для крови" hint={hint} fan={open}>
      {onCase ? <Bubble size="lg" tone="#1f8f95" icon="doctor" label="Врач: диагностика" caption="Врач" expanded={fan === "doctor"} pressed={noThreats && fan === null} onClick={toggle("doctor")} /> : null}
      {SHELVES.map((s) => (
        <Bubble key={s.id} size="lg" tone={s.tone} icon={s.icon} label={s.name} caption={s.name} expanded={fan === s.id} pressed={fan === null && s.cards.some((c) => held(c.tool))} onClick={toggle(s.id)} />
      ))}
      <Bubble size="lg" tone="#c4447f" icon="peek" label="Заглянуть" caption="Заглянуть" expanded={fan === "peek"} onClick={toggle("peek")} />
    </DockShell>
  );
}
