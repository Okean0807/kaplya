import { type ReactNode, useState } from "react";
import { Icon, type IconId } from "@/components/easy/icons";
import { useDiary } from "@/components/hud/use-diary";
import type { World } from "@/sim/world";
import { roleOf } from "@/sim/world/shared";
import { BLOOD_NAME, readBloodLook } from "@/ui/blood-look";
import { ageText, agoText, CURVE_S, curvePath, diary, LIFE, lifespanOf, type Point, readKin, stateChips, type VitalId, vitalsOf } from "@/ui/cell-diary";
import { AGELESS_CARD, agelessNow } from "@/ui/ageless";
import { DYNASTY_NOTE, dynastyText } from "@/ui/dynasty";
import type { CellDetails } from "@/ui/inspect";
import { num } from "@/ui/num";
import { domainName, locusName, roleName } from "@/ui/plain-language";

type Tab = "now" | "genes" | "life" | "edit";
const TABS: readonly { id: Tab; text: string }[] = [
  { id: "now", text: "Сейчас" },
  { id: "genes", text: "Гены и паспорт" },
  { id: "life", text: "Лента жизни" },
  { id: "edit", text: "Изменить" },
];

/** What the interface knows about one cell, in three tabs; «Чайник» adds a fourth one with its dials. */
export function CellStory({ world, details, science, doing, edit }: { world: World; details: CellDetails; science: boolean; /** Line «Делает прямо сейчас». */ doing: ReactNode; /** The dials of the workshop. */ edit?: ReactNode }) {
  const [tab, setTab] = useState<Tab>("now");
  useDiary();
  const page = diary.read(details.id);
  const tabs = TABS.filter((t) => t.id !== "edit" || edit);
  return (
    <div className={edit ? "mt-1.5" : ""} data-story={tab}>
      <div role="tablist" aria-label="Подноготная" className="flex gap-1 rounded-2xl bg-ink/50 p-1">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`flex min-h-9 min-w-0 flex-1 items-center justify-center rounded-xl px-1 text-center text-[0.6875rem] font-semibold leading-tight ${tab === t.id ? "bg-[#7fe3d4] text-ink" : "text-mist"}`}
          >
            {t.text}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="pt-1">
        {tab === "now" ? <Now world={world} details={details} science={science} doing={doing} points={page?.points ?? []} /> : null}
        {tab === "genes" ? <Genes world={world} details={details} science={science} /> : null}
        {tab === "life" ? <Life now={diary.now} since={page?.since ?? diary.now} events={page?.events ?? []} /> : null}
        {tab === "edit" ? edit : null}
      </div>
    </div>
  );
}

const VITALS: readonly { id: VitalId; name: string; icon: IconId; tone: string }[] = [
  { id: "energy", name: "Энергия", icon: "bolt", tone: "#ffd05a" },
  { id: "store", name: "Запас еды", icon: "crumb", tone: "#e0b483" },
  { id: "health", name: "Здоровье", icon: "heart", tone: "#ff8a98" },
];
const [WIDE, HIGH] = [120, 24];

function Now({ world, details, science, doing, points }: { world: World; details: CellDetails; science: boolean; doing: ReactNode; points: readonly Point[] }) {
  const cell = world.find(details.id);
  if (!cell) return null;
  const look = readBloodLook(world, details.id);
  const vitals = vitalsOf(cell, look);
  const star = diary.isFavorite(details.id);
  const chips = stateChips(world, cell, look);
  const exact: Record<VitalId, string> = { energy: num(details.energy, 1), store: `×${num(details.reserveRatio, 2)}`, health: `повр. ${num(details.physiology.damage, 2)}` };
  const red = look?.form === "erythrocyte";
  return (
    <div>
      {doing}
      {star && !world.blood ? (
        <dl data-dynasty="" className="mt-1 rounded-lg bg-white/10 px-2 py-1 text-xs leading-snug">
          {agelessNow(world) ? <dd data-ageless="" className="mb-0.5 font-semibold text-[#ffd98a]">{AGELESS_CARD}</dd> : null}
          <dt className="mr-1.5 inline text-mist">Род</dt>
          <dd className="inline font-semibold text-white">{dynastyText(diary.dynasty(details.id))}</dd>
          <dd className="text-[0.6875rem] text-mist">{DYNASTY_NOTE}</dd>
        </dl>
      ) : null}
      {chips.length > 0 ? (
        <ul aria-label="Состояние" className="mt-1 flex flex-wrap gap-1">
          {chips.map((c) => (
            <li key={c.text} className={`flex items-center gap-1 rounded-full pl-1 pr-2 text-[0.6875rem] font-semibold leading-5 text-white ${c.bad ? "bg-[#8f3440]" : "bg-white/15"}`}>
              <Icon id={c.icon} className="size-4" />
              {c.text}
            </li>
          ))}
        </ul>
      ) : null}
      <ul className="mt-1 flex flex-col">
        {VITALS.map((v) => {
          const name = v.id === "store" && red ? "Кислород" : v.name;
          const pct = Math.round(vitals[v.id] * 100);
          return (
            <li key={v.id} role="meter" aria-label={name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="flex h-7 items-center gap-1.5">
              <Icon id={v.id === "store" && red ? "bubbles" : v.icon} className="size-5 shrink-0" />
              <span className="w-22 shrink-0 text-xs font-semibold leading-tight text-white">{name}</span>
              <svg data-curve={v.id} viewBox={`0 0 ${WIDE} ${HIGH}`} preserveAspectRatio="none" aria-hidden="true" className="h-5.5 min-w-0 flex-1 rounded-md bg-ink/50">
                <path d={curvePath(points, v.id, WIDE, HIGH)} fill="none" stroke={v.tone} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
              </svg>
              <span className={`${science ? "w-16" : "w-10"} shrink-0 whitespace-nowrap text-right text-xs tabular-nums text-mist`}>{science && !look ? exact[v.id] : `${pct}%`}</span>
            </li>
          );
        })}
      </ul>
      <p className="mt-0.5 flex justify-between gap-2 px-0.5 text-[0.6875rem] text-mist">
        <span>
          Возраст: {ageText(details.age)} из {ageText(lifespanOf(details))}
        </span>
        <span>{`график за ${CURVE_S} с`}</span>
      </p>
    </div>
  );
}

const BY = { line: "со своим видом", role: "с соседями того же образа жизни", form: "с такими же клетками крови" } as const;

function Genes({ world, details, science }: { world: World; details: CellDetails; science: boolean }) {
  const kin = readKin(world, details, roleOf);
  const blood = details.form && details.form in BLOOD_NAME ? BLOOD_NAME[details.form as keyof typeof BLOOD_NAME][science ? 1 : 0] : null;
  const pass: [string, ReactNode][] = [
    ...(blood ? [] : ([["Имя вида", details.name], ["Кто это", domainName(details.domain, science, details.form)], ["Роль", roleName(details.role, science)]] as [string, ReactNode][])),
    ["Поколение", details.generation],
    ["Потомков", details.children],
  ];
  return (
    <div>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-0.5 px-0.5 text-xs">
        {pass.map(([k, v]) => (
          <div key={k} className="flex min-w-0 flex-wrap gap-x-1">
            <dt className="text-mist">{k}:</dt>
            <dd className="font-semibold text-white">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-1.5 px-0.5 text-[0.6875rem] leading-snug text-mist">{kin.by ? `Сравнение ${BY[kin.by]} в этой капле. Чёрточка на шкале показывает их среднее.` : "Похожих клеток в капле слишком мало, сравнить не с кем."}</p>
      <ul className="mt-1 pr-1 sm:max-h-44 sm:overflow-y-auto sm:overscroll-contain">
        {kin.rows.map((g) => (
          <li key={g.key} data-gene={g.key} className="flex min-h-7 items-center gap-2 py-0.5 text-xs">
            <span className="w-22 shrink-0 font-semibold leading-tight text-white">{locusName(g.key, science)}</span>
            <span className="relative h-2 min-w-8 flex-1 rounded-full bg-ink/60">
              <span className="absolute inset-y-0 left-0 rounded-full bg-[#5fcfc0]" style={{ width: `${Math.round(Math.min(1, g.value) * 100)}%` }} />
              {g.mean === null ? null : <span className="absolute -top-1 h-4 w-0.5 -translate-x-1/2 bg-white" style={{ left: `${Math.round(Math.min(1, g.mean) * 100)}%` }} />}
            </span>
            {science ? <span className="w-8 shrink-0 text-right tabular-nums text-mist">{num(g.value, 2)}</span> : null}
            <span className={`w-31 shrink-0 leading-tight ${g.side === 0 ? "text-muted" : "font-semibold text-[#ffd98a]"}`}>
              {g.side === 0 ? null : <span aria-hidden="true">{g.side > 0 ? "▲ " : "▼ "}</span>}
              {g.word}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Life({ now, since, events }: { now: number; since: number; events: readonly { t: number; kind: keyof typeof LIFE; note?: string }[] }) {
  return (
    <div>
      <p className="px-0.5 text-[0.6875rem] leading-snug text-mist">Только то, что видно с начала наблюдения: {agoText(now, since)}</p>
      {events.length === 0 ? <p className="mt-1 rounded-lg bg-white/10 px-2 py-2 text-xs text-white">Пока ничего не случилось.</p> : null}
      <ol className="mt-1 flex flex-col gap-0.5 sm:max-h-48 sm:overflow-y-auto sm:overscroll-contain">
        {events.map((e) => (
          <li key={`${e.kind}${e.t}`} data-event={e.kind} className="flex min-h-7 items-center gap-1.5 text-xs leading-tight">
            <Icon id={LIFE[e.kind].icon} className="size-5 shrink-0" />
            <span className={`min-w-0 flex-1 font-medium ${LIFE[e.kind].bad ? "text-[#ffb3ba]" : "text-white"}`}>
              {LIFE[e.kind].text}
              {e.note ? <span className="block text-[0.6875rem] text-mist">{e.note}</span> : null}
            </span>
            <span className="shrink-0 text-[0.6875rem] tabular-nums text-mist">{agoText(now, e.t)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
