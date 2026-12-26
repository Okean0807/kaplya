import { useState, type CSSProperties, type ReactNode } from "react";
import { Bubble } from "@/components/easy/bubble";
import { Fan } from "@/components/easy/fan";
import { Icon, type IconId } from "@/components/easy/icons";
import { STRENGTHS, type BloodScenarioId, type Strength, type TreatmentId } from "@/ui/blood";
import { FLASKS, RESIDENTS, toolHint, TOYS, type EasyTool, type ElementId, type Weather } from "@/ui/easy-tools";

export type FanId = "toys" | "weather" | "flasks" | "residents" | "peek" | "scenarios" | "care";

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

function peekFan({ onNearest, onAtlas, atlasLabel }: Peek) {
  return (
    <Fan
      key="peek"
      label="Заглянуть"
      items={[
        { key: "near", node: <Bubble tone="#8a5bd0" icon="dice" label="Любая клетка" caption="Любая клетка" onClick={onNearest} /> },
        { key: "atlas", node: <Bubble tone="#b98a3a" icon="atlas" label={atlasLabel} caption={atlasLabel} onClick={onAtlas} /> },
      ]}
    />
  );
}

/** What the held tool does. A toy with two sides has a switch here, right under the fan. */
export function ToolHint({ tool, onSide }: { tool: EasyTool; onSide: (alt: boolean) => void }) {
  const { name, hint } = toolHint(tool);
  const toy = tool.kind === "toy" ? TOYS.find((t) => t.id === tool.id) : null;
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

export function WaterDock({ fan, onFan, hint, peek, onClick, tool, onTool, weather, onElement }: Shared & { tool: EasyTool | null; onTool: (t: EasyTool | null) => void; weather: Weather; onElement: (id: ElementId) => void }) {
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
    weather: <Fan key="weather" label="Стихии" items={elements.map((e) => ({ key: e.id, node: <Bubble tone={e.tone} icon={e.icon} label={e.name} caption={e.name} pressed={e.on} onClick={() => onElement(e.id)} /> }))} />,
    flasks: <Fan key="flasks" label="Колбы" items={FLASKS.map((f) => ({ key: f.id, node: <Bubble tone={f.tone} icon={f.icon} label={f.name} caption={f.name} pressed={held({ kind: "flask", id: f.id })} onClick={pick({ kind: "flask", id: f.id })} /> }))} />,
    toys: <Fan key="toys" label="Игрушки" most={6} items={TOYS.map((t) => ({ key: t.id, node: <Bubble tone={t.tone} icon={t.icon} label={t.name} caption={t.name} pressed={held({ kind: "toy", id: t.id })} onClick={pick({ kind: "toy", id: t.id })} /> }))} />,
    residents: (
      <div key="residents" role="group" aria-label="Жители" className="kaplya-residents pointer-events-auto absolute bottom-full mb-2">
        {RESIDENTS.map((r) => {
          const on = held({ kind: "resident", id: r.id });
          return (
            <button key={r.id} type="button" aria-label={r.name} aria-pressed={on} title={`${r.name}. ${r.habit}`} onClick={pick({ kind: "resident", id: r.id })} className="kaplya-resident" style={{ "--tone": r.tone } as CSSProperties}>
              <span className="kaplya-bubble size-10">
                <Icon id={r.icon} className="size-8" />
              </span>
              <span className="min-w-0 text-left">
                <span className="block text-[13px] font-semibold leading-tight text-white">{r.name}</span>
                <span className="block text-[11px] leading-tight text-[#cfe9f2]">{r.habit}</span>
              </span>
            </button>
          );
        })}
      </div>
    ),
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
      <Bubble size="lg" tone="#2b86a8" icon="weather" label="Стихии" caption="Стихии" expanded={fan === "weather"} onClick={open("weather")} />
      <Bubble size="lg" tone="#8a5bd0" icon="flasks" label="Колбы" caption="Колбы" expanded={fan === "flasks"} onClick={open("flasks")} />
      <Bubble size="lg" tone="#4f9a2f" icon="petri" label="Жители" caption="Жители" expanded={fan === "residents"} onClick={open("residents")} />
      <Bubble size="lg" tone="#c4447f" icon="peek" label="Заглянуть" caption="Заглянуть" expanded={fan === "peek"} onClick={open("peek")} />
    </DockShell>
  );
}

const SCENES: readonly { id: BloodScenarioId; name: string; icon: IconId; tone: string }[] = [
  { id: "healthy", name: "Здоровая кровь", icon: "redcell", tone: "#3f9a5a" },
  { id: "bacteria", name: "Бактерии", icon: "bacteria", tone: "#7a9a2f" },
  { id: "malaria", name: "Паразит в красных клетках", icon: "parasite", tone: "#7a4fb8" },
  { id: "helperVirus", name: "Вирус помощников", icon: "helperVirus", tone: "#3f6fc4" },
  { id: "macrophageVirus", name: "Вирус пожирателей", icon: "macrophageVirus", tone: "#b8743a" },
  { id: "leukemia", name: "Лейкоз", icon: "blast", tone: "#8a3fa8" },
];

const CARE: readonly { id: TreatmentId; name: string; icon: IconId; tone: string; portion?: true }[] = [
  { id: "antibiotic", name: "Против бактерий", icon: "pill", tone: "#d1566a" },
  { id: "antimalarial", name: "Против паразита", icon: "antiparasite", tone: "#c9872a" },
  { id: "chemo", name: "Химиотерапия", icon: "chemo", tone: "#8a5bd0", portion: true },
  { id: "carT", name: "Обученные защитники", icon: "shield", tone: "#2b86a8" },
];

export function BloodDock({ fan, onFan, hint, peek, onClick, levelOf, onScenario, onTreat }: Shared & { levelOf: (id: TreatmentId) => Strength; onScenario: (id: BloodScenarioId) => void; onTreat: (id: TreatmentId, level: Strength) => void }) {
  const [strength, setStrength] = useState<Strength>(2);
  const open = (id: FanId) => () => {
    onClick();
    onFan(fan === id ? null : id);
  };
  const fans: Partial<Record<FanId, ReactNode>> = {
    scenarios: (
      <Fan
        key="scenarios"
        label="Сценарии"
        items={SCENES.map((s) => ({
          key: s.id,
          node: (
            <Bubble
              tone={s.tone}
              icon={s.icon}
              label={s.name}
              caption={s.name}
              onClick={() => {
                onFan(null);
                onScenario(s.id);
              }}
            />
          ),
        }))}
      />
    ),
    care: (
      <Fan
        step={96}
        key="care"
        label="Лечение"
        items={CARE.map((c) => {
          const now = levelOf(c.id);
          return {
            key: c.id,
            node: (
              <Bubble
                tone={c.tone}
                icon={c.icon}
                label={c.name}
                caption={
                  <>
                    {c.name}
                    <span className="block text-biolume">{c.portion ? "порция" : now > 0 ? STRENGTHS[now] : ""}</span>
                  </>
                }
                pressed={c.portion ? undefined : now > 0}
                onClick={() => onTreat(c.id, !c.portion && now === strength ? 0 : strength)}
              />
            ),
          };
        })}
        foot={
          <div className="kaplya-panel pointer-events-auto flex flex-col items-center gap-1 px-3 py-2">
            <div role="group" aria-label="Сила лечения" className="kaplya-switch flex">
              {([1, 2, 3] as const).map((s) => (
                <button key={s} type="button" aria-pressed={strength === s} onClick={() => setStrength(s)} style={{ "--tone": "#5b9b2f" } as React.CSSProperties} className="kaplya-switch-item h-10 px-4 text-sm font-semibold">
                  {STRENGTHS[s]}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-muted">Учебная модель, не медицинский совет</p>
          </div>
        }
      />
    ),
    peek: peekFan(peek),
  };
  return (
    <DockShell label="Инструменты для крови" hint={hint} fan={fan ? fans[fan] : null}>
      <Bubble size="lg" tone="#c4473c" icon="petri" label="Сценарии" caption="Сценарии" expanded={fan === "scenarios"} onClick={open("scenarios")} />
      <Bubble size="lg" tone="#8a5bd0" icon="chemo" label="Лечение" caption="Лечение" expanded={fan === "care"} onClick={open("care")} />
      <Bubble size="lg" tone="#c4447f" icon="peek" label="Заглянуть" caption="Заглянуть" expanded={fan === "peek"} onClick={open("peek")} />
    </DockShell>
  );
}
