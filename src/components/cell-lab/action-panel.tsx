import { num } from "@/ui/num";
import { useState } from "react";
import { LAB_LEVEL, LOCAL_ONLY, PHAGE_COUNT, STRENGTH_LABEL, UV_DOSE, targetAtCell, type DropReturn, type Strength } from "@/cell-lab/bridge";
import type { CellLab, LabAction } from "@/cell-lab/sim";
import { LabButton, SourceBox, SourceTag } from "./ui";

export type DropLink = {
  /** Reason why this return is closed now, or null. */
  refusal: (action: DropReturn) => string | null;
  apply: (action: DropReturn) => void;
  neighbours: number;
};

export function ActionPanel({ lab, act, drop }: { lab: CellLab; act: (a: LabAction) => void; drop: DropLink }) {
  const [strength, setStrength] = useState<Strength>(1);
  const level = LAB_LEVEL[strength];
  const off = !lab.alive;
  const phage = lab.domain === "prokaryote";
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-1.5" role="group" aria-label="Сила воздействия">
        <span className="mr-1 text-xs text-muted">Сила</span>
        {STRENGTH_LABEL.map((label, i) => (
          <LabButton key={label} active={strength === i} onClick={() => setStrength(i as Strength)}>
            {label}
          </LabButton>
        ))}
      </div>

      <Action
        title="УФ-вспышка"
        text="Рвёт ДНК. Ремонт тратит АТФ."
        back={{ action: { type: "uv", strength }, dose: `доза ${UV_DOSE[strength]}` }}
        drop={drop}
      >
        <LabButton disabled={off} onClick={() => act({ type: "uv", level })}>Облучить</LabButton>
      </Action>
      <Action
        title="Перекись H₂O₂"
        text="Даёт АФК, а они рвут ДНК. Каталаза защищает."
        back={{ action: { type: "peroxide", strength }, dose: `+${num(targetAtCell("peroxide", strength), 2)} у клетки` }}
        drop={drop}
      >
        <LabButton disabled={off} onClick={() => act({ type: "peroxide", level })}>Добавить</LabButton>
      </Action>
      <Action
        title="Медь Cu²⁺"
        text="Держит АФК высокими, пока её не смыть."
        back={{ action: { type: "copper", strength }, dose: `+${num(targetAtCell("copper", strength), 2)} у клетки` }}
        drop={drop}
      >
        <LabButton disabled={off} onClick={() => act({ type: "copper", level })}>Добавить</LabButton>
      </Action>
      <Action title="Блок транскрипции" text="Новая мРНК не строится, старая распадается." local={LOCAL_ONLY.txBlock}>
        <LabButton disabled={off} active={lab.txBlock > 0} onClick={() => act({ type: "txBlock", level: lab.txBlock > 0 ? 0 : 1 })}>
          {lab.txBlock > 0 ? "Снять" : "Включить"}
        </LabButton>
      </Action>
      <Action
        title="Блок трансляции"
        text="Рибосомы замирают на мРНК, белка всё меньше. В капле это делает антибиотик."
        back={{ action: { type: "antibiotic", strength }, dose: `антибиотик +${num(targetAtCell("antibiotic", strength), 2)} у клетки` }}
        drop={drop}
      >
        <LabButton disabled={off} active={lab.tlBlock > 0} onClick={() => act({ type: "tlBlock", level: lab.tlBlock > 0 ? 0 : 1 })}>
          {lab.tlBlock > 0 ? "Снять" : "Включить"}
        </LabButton>
      </Action>
      {phage ? (
        <Action
          title="Фаг"
          text="Забирает рибосомы и строит свои частицы."
          back={{ action: { type: "phage", strength }, dose: `${PHAGE_COUNT[strength]} частиц` }}
          drop={drop}
        >
          <LabButton disabled={off} onClick={() => act({ type: "infect" })}>Заразить</LabButton>
        </Action>
      ) : (
        <Action title="Вирус (иллюстрация)" text="Забирает рибосомы и строит свои частицы." local={LOCAL_ONLY.virus}>
          <LabButton disabled={off} onClick={() => act({ type: "infect" })}>Заразить</LabButton>
        </Action>
      )}
      <LabButton disabled={off} onClick={() => act({ type: "wash" })}>Промыть клетку на стенде</LabButton>

      <SourceBox source="toDrop" title="Сразу с клеткой в капле">
        <p className="mb-2 text-xs text-muted">Эти кнопки меняют каплю, а не стенд.</p>
        <div className="flex flex-wrap gap-1.5">
          <DropButton action={{ type: "feed" }} drop={drop} label="Накормить" />
          <DropButton action={{ type: "shed" }} drop={drop} label="Выпустить ДНК" />
        </div>
        <Refusal text={drop.refusal({ type: "feed" })} />
      </SourceBox>
    </div>
  );
}

function Action({ title, text, children, local, back, drop }: {
  title: string;
  text: string;
  children: React.ReactNode;
  local?: string;
  back?: { action: DropReturn; dose: string };
  drop?: DropLink;
}) {
  const refusal = back && drop ? drop.refusal(back.action) : null;
  return (
    <section className="rounded-xl border border-dashed border-mist/35 p-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-medium text-mist">{title}</h3>
          <p className="text-xs text-muted">{text}</p>
        </div>
        {children}
      </div>
      {local ? (
        <p className="mt-2 text-xs text-muted">
          <span className="font-medium text-mist">Только на стенде.</span> {local}
        </p>
      ) : null}
      {back && drop ? (
        <div className="mt-2 rounded-lg border border-solid border-line bg-ink-2/70 p-2">
          <div className="flex flex-wrap items-center gap-2">
            <SourceTag source="toDrop" />
            <DropButton action={back.action} drop={drop} label={`Применить к капле: ${back.dose}`} />
          </div>
          {refusal ? <Refusal text={refusal} /> : <p className="mt-1.5 text-xs text-muted">{drop.neighbours > 0 ? `Затронет и соседей. Клеток рядом: ${drop.neighbours}.` : "Соседей рядом нет."}</p>}
        </div>
      ) : null}
    </section>
  );
}

export function DropButton({ action, drop, label }: { action: DropReturn; drop: DropLink; label: string }) {
  return (
    <LabButton tone="drop" disabled={drop.refusal(action) !== null} onClick={() => drop.apply(action)}>
      {label}
    </LabButton>
  );
}

export function Refusal({ text }: { text: string | null }) {
  return text ? <p className="mt-1.5 text-xs text-muted">Закрыто: {text}</p> : null;
}
