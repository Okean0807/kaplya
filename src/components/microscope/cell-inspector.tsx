import { useState, type ReactNode } from "react";
import { Check } from "lucide-react";
import type { CellDetails, CellLocusInfo } from "@/ui/inspect";
import { acidityName, domainName, infectionName, lengthName, locusName, physioName, PLAIN_FIELD, PLAIN_GATE, PLAIN_STRESS, zoneName } from "@/ui/plain-language";
import { useScience } from "@/components/science-context";

type InspectorTab = "state" | "metabolism" | "genome";

const TAB_ITEMS: { id: InspectorTab; label: string }[] = [
  { id: "state", label: "Состояние" },
  { id: "metabolism", label: "Питание" },
  { id: "genome", label: "Гены" },
];

function fmtPool(v: number): string {
  if (!Number.isFinite(v) || v <= 0) return "0";
  if (v >= 0.01) return v.toFixed(4);
  return v.toExponential(2);
}

function fmtOptConc(v: number | null): string {
  if (v == null) return "не внесено";
  return v >= 0.01 ? v.toFixed(3) : v.toFixed(4);
}

function fmtRatio(v: number): string {
  if (!Number.isFinite(v)) return "∞";
  return v >= 100 ? v.toFixed(0) : v.toFixed(1);
}

function groupLoci(loci: CellLocusInfo[]): [string, CellLocusInfo[]][] {
  const map = new Map<string, CellLocusInfo[]>();
  for (const item of loci) {
    const bucket = map.get(item.groupLabel);
    if (bucket) bucket.push(item);
    else map.set(item.groupLabel, [item]);
  }
  return Array.from(map.entries());
}

export type CellActions = {
  microscopeOn: boolean;
  matePending: boolean;
  highlightedLineage: boolean;
  onEnterMicroscope: () => void;
  onOpenLab: () => void;
  onSplit: () => void;
  onMutate: () => void;
  onCross: () => void;
  onShed: () => void;
  onKin: () => void;
  onRemove: () => void;
};

/**
 * Detailed level of the cell card, driven only by the read-only `readCellDetails` selector.
 */
export function CellInspector({
  details,
  microscopeOn,
  matePending,
  highlightedLineage,
  onEnterMicroscope,
  onOpenLab,
  onSplit,
  onMutate,
  onCross,
  onShed,
  onKin,
  onRemove,
}: { details: CellDetails } & CellActions) {
  const science = useScience();
  const [tab, setTab] = useState<InspectorTab>("state");
  const behaviors = science ? details.behaviors : details.behaviors.filter((b) => b !== "циста");
  const locusGroups = tab === "genome" ? groupLoci(details.loci) : [];

  const stressRows: { label: string; value: number }[] = [
    { label: science ? "Гипоксия" : PLAIN_STRESS.hypoxia, value: details.stresses.hypoxia },
    { label: science ? "Осмо-стресс" : PLAIN_STRESS.osmotic, value: details.stresses.osmotic },
    { label: science ? "Термо-стресс" : PLAIN_STRESS.heat, value: details.stresses.heat },
    { label: science ? "Сдвиг pH" : PLAIN_STRESS.ph, value: details.stresses.ph },
    { label: science ? "Токсины" : PLAIN_STRESS.toxin, value: details.stresses.toxin },
    { label: science ? "Дефицит пит." : PLAIN_STRESS.nutrient, value: details.stresses.nutrient },
    { label: science ? "Рана" : PLAIN_STRESS.wound, value: details.stresses.wound },
  ];

  const limits: { label: string; value: number }[] = [
    { label: science ? "Углерод (C)" : "Еда", value: details.physiology.limitC },
    { label: science ? "Азот (N)" : "Азот", value: details.physiology.limitN },
    { label: science ? "Фосфор (P)" : "Фосфор", value: details.physiology.limitP },
    { label: science ? "Кислород (O₂)" : "Кислород", value: details.physiology.limitO2 },
    { label: "Свет", value: details.physiology.limitLight },
  ];

  return (
    <div className="min-h-0 overflow-y-auto overscroll-contain border-t border-line/60 p-3 text-mist">
      <div
        role="tablist"
        aria-label="Разделы инспектора клетки"
        className="flex gap-1 rounded-xl border border-line/80 bg-ink-2 p-1"
      >
        {TAB_ITEMS.map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.id)}
              className={`h-10 flex-1 rounded-lg px-2 text-xs transition ${
                active ? "bg-biolume font-medium text-biolume-ink" : "text-muted hover:text-mist"
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {tab === "state" ? (
        <div className="mt-3 flex flex-col gap-3">
          <div className="flex flex-wrap gap-1 text-[11px]">
            {science ? <Badge>#{details.id}</Badge> : null}
            <Badge>{domainName(details.domain, science, details.form)}</Badge>
            {science ? <Badge>{physioName(details.physio, true)}</Badge> : null}
            <Badge>поколение {details.generation}</Badge>
            <Badge>потомков {details.children}</Badge>
            {details.favored ? <Badge tone="ok">в отборе</Badge> : null}
            {details.quorumOn ? <Badge tone="ok">{science ? "кворум" : "слышит соседей"}</Badge> : null}
            {details.attached ? <Badge>{science ? "адгезия" : "прикрепилась"}</Badge> : null}
            {details.infection ? <Badge tone="warn">{infectionName(details.infection, science)}</Badge> : null}
          </div>
          <div className="rounded-xl border border-line/70 bg-ink-2/60 p-2.5 text-xs">
            <p className="text-mist">
              {details.ancestry === "основатель" ? "Основатель рода" : `Линия: от ${details.ancestry}`}
              {" · "}
              {zoneName(details.zone, science)}
              {science
                ? ` (z=${details.position.zUm.toFixed(0)} мкм, глуб. ${details.position.depthUm.toFixed(0)} мкм)`
                : `, глубина ${lengthName(details.position.depthUm, false)}`}
            </p>
            <p className="mt-1 text-muted">
              {science ? "Соседей (≤84 мкм)" : "Соседей рядом"}: {details.position.neighbors42} · скорость{" "}
              {details.position.speed.toFixed(1)} · миграций {details.migrations}
              {behaviors.length > 0 ? ` · ${behaviors.join(", ")}` : ""}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <MetricBox
              label={science ? "Возраст / ресурс жизни" : "Возраст и срок жизни"}
              value={`${details.age.toFixed(1)} / ${details.expectedLifespanS.toFixed(0)} с`}
            />
            <MetricBox
              label={science ? "Размер и биомасса" : "Размер"}
              value={
                science
                  ? `r ${details.radiusUm.toFixed(1)} мкм · ${details.biomassPg.toFixed(2)} пг`
                  : lengthName(details.radiusUm * 2, false)
              }
            />
            <MetricBox
              label={science ? "Энергия и минералы" : "Запас минералов"}
              value={`${science ? `${details.energy.toFixed(1)} · ` : ""}${(details.minerals * 100).toFixed(0)}%`}
            />
            <MetricBox
              label={science ? "Плотность / содержание" : "Расход на жизнь"}
              value={`${science ? `${details.densityKgM3.toFixed(0)} кг/м³ · ` : ""}×${details.upkeep.toFixed(2)}`}
            />
          </div>

          <div className="rounded-xl border border-line/70 bg-ink-2/60 p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-mist">{science ? "Повреждения, АФК и стрессы" : "Что ей мешает"}</span>
              <span className={science ? "tabular-nums text-muted" : "hidden"}>
                ROS {details.physiology.ros.toFixed(2)} · поврежд.{" "}
                {details.physiology.damage.toFixed(2)}
                {details.physiology.copperHeld > 1e-6
                  ? ` · Cu ${details.physiology.copperHeld.toExponential(1)}`
                  : ""}
              </span>
            </div>
            {details.physiology.drugHold || details.physiology.growthMult < 0.99 ? (
              <p className="mt-1 text-[11px] text-coral">
                Антибиотик: {science ? "скорость синтеза" : "рост"} ×{details.physiology.growthMult.toFixed(2)}
                {details.physiology.drugHold ? " · деление заторможено" : ""}
              </p>
            ) : null}
            <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5">
              {stressRows.map((row) => (
                <Bar
                  key={row.label}
                  label={row.label}
                  value={row.value}
                  pctLabel={`${(row.value * 100).toFixed(0)}%`}
                  warn={row.value > 0.25}
                />
              ))}
            </div>
            <p className={science ? "mt-2 text-[11px] text-muted" : "hidden"}>
              Память среды: O₂ {(details.physiology.memoryO2 * 100).toFixed(0)}% · пит.{" "}
              {(details.physiology.memoryNutrient * 100).toFixed(0)}% · стресс{" "}
              {(details.physiology.memoryStress * 100).toFixed(0)}%
            </p>
          </div>
        </div>
      ) : null}

      {tab === "metabolism" ? (
        <div className="mt-3 flex flex-col gap-3">
          <div className="rounded-xl border border-line/70 bg-ink-2/60 p-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium text-mist">
                {science
                  ? `${details.physiology.strategyLabel} · ${details.physiology.pathwayLabel}`
                  : details.physiology.pathway === "aerobic"
                    ? "Дышит кислородом"
                    : "Живёт без кислорода"}
              </span>
              <span className="tabular-nums text-muted">
                {science ? "темп" : "рост"} ×{details.physiology.growth.toFixed(2)}
                {details.physiology.switchLeft > 0
                  ? ` · ${science ? "перекл." : "смена через"} ${details.physiology.switchLeft.toFixed(1)} с`
                  : ""}
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-line/70 bg-ink-2/60 p-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-mist">{science ? "Созревание тела A018 и запас C:N:P" : "Рост тела и запас еды"}</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] ${
                  details.structuralMature
                    ? "bg-emerald-500/20 text-emerald-200"
                    : "bg-amber-500/20 text-amber-200"
                }`}
              >
                {details.structuralMature ? `Выросла${science ? " ≥95%" : ""}` : `Растёт${science ? " <95%" : ""}`}
              </span>
            </div>

            <div className="mt-2">
              <div className="flex justify-between text-[11px] text-muted">
                <span>{science ? "Структурный углерод C (порог деления 95%)" : "Тело (делится с 95%)"}</span>
                <span className="tabular-nums text-mist">
                  {details.structuralCPercent.toFixed(1)}%
                </span>
              </div>
              <div className="relative mt-1 h-2 overflow-hidden rounded-full bg-line">
                <div
                  className="h-full rounded-full bg-biolume"
                  style={{ width: `${Math.min(100, Math.max(0, details.structuralCPercent))}%` }}
                />
                <div
                  className="absolute inset-y-0 w-0.5 bg-mist/90"
                  style={{ left: `${Math.round(details.matureFraction * 100)}%` }}
                  title={science ? "Порог созревания A018 = 95%" : "С этой отметки клетка может делиться"}
                />
              </div>
            </div>

            <div className="mt-2.5">
              <div className="flex justify-between text-[11px] text-muted">
                <span>
                  {science ? `Резерв C:N:P (${details.reproModeLabel}, нужно ≥` : "Запас еды для потомка (нужно "}
                  {(details.childReserveRequired * 100).toFixed(0)}%)
                </span>
                <span className="tabular-nums text-mist">
                  {(details.reserveRatio * 100).toFixed(0)}%
                </span>
              </div>
              <div className="relative mt-1 h-2 overflow-hidden rounded-full bg-line">
                <div
                  className="h-full rounded-full bg-biolume"
                  style={{ width: `${Math.min(100, Math.max(0, details.reserveRatio * 100))}%` }}
                />
                <div
                  className="absolute inset-y-0 w-0.5 bg-mist/90"
                  style={{ left: `${Math.round(details.childReserveRequired * 100)}%` }}
                  title="Минимальный запас для потомка"
                />
              </div>
            </div>

            <div className={science ? "mt-2 grid grid-cols-2 gap-2 text-[11px] text-muted" : "hidden"}>
              <p className="tabular-nums">
                Структура C/N/P: {fmtPool(details.structuralC)} / {fmtPool(details.structuralN)} /{" "}
                {fmtPool(details.structuralP)}
              </p>
              <p className="tabular-nums">
                Запас C/N/P: {fmtPool(details.reserveC)} / {fmtPool(details.reserveN)} /{" "}
                {fmtPool(details.reserveP)} (C:N={fmtRatio(details.reserveCNRatio)}, C:P=
                {fmtRatio(details.reserveCPRatio)})
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-line/70 bg-ink-2/60 p-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-mist">Что нужно для деления</span>
              <span className={details.readyToDivide ? "text-emerald-300" : "text-muted"}>
                {details.readyToDivide ? "Всё готово" : "Ещё рано"}
              </span>
            </div>
            <ul className="mt-2 flex flex-col gap-1 text-xs">
              {details.divisionGates.map((gate) => (
                <li key={gate.id} className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-mist">
                    {gate.met ? (
                      <Check className="size-3.5 shrink-0 text-emerald-300" />
                    ) : (
                      <span className="mx-1 size-1.5 shrink-0 rounded-full bg-coral" />
                    )}
                    <span>{science ? gate.label : PLAIN_GATE[gate.id]}</span>
                  </span>
                  <span className="tabular-nums text-muted">{!science && gate.id === "state" ? physioName(details.physio, false).toLowerCase() : gate.detail}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl border border-line/70 bg-ink-2/60 p-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-mist">{science ? "Лимитирующие факторы Либиха" : "Чего хватает для роста"}</span>
              <span className="tabular-nums text-muted">
                {science ? "min" : "меньше всего"} {(details.physiology.liebigMin * 100).toFixed(0)}%
              </span>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5">
              {limits.map((lim) => (
                <Bar
                  key={lim.label}
                  label={lim.label}
                  value={lim.value}
                  pctLabel={`${(lim.value * 100).toFixed(0)}%`}
                  warn={lim.value < 0.35}
                />
              ))}
            </div>
          </div>

          <CellMedium medium={details.medium} science={science} />
        </div>
      ) : null}

      {tab === "genome" && !science ? (
        <div className="mt-3 rounded-xl border border-line/70 bg-ink-2/60 p-2.5">
          <p className="text-xs font-medium text-mist">
            Работают {details.activeLociCount} из {details.loci.length} генов
          </p>
          <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5">
            {details.loci.map((loc) => (
              <Bar
                key={loc.locus}
                label={locusName(loc.locus, false)}
                value={loc.present ? loc.expression : 0}
                pctLabel={loc.present ? `${(loc.expression * 100).toFixed(0)}%` : "нет"}
              />
            ))}
          </div>
        </div>
      ) : null}

      {tab === "genome" && science ? (
        <div className="mt-3 flex flex-col gap-3">
          <div className="rounded-xl border border-line/70 bg-ink-2/60 p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-mist">
                Фенотип и функциональный геном ({details.activeLociCount}/{details.loci.length} локусов)
              </span>
              <span className="text-muted">
                регуляторов {details.rulesCount} · мобильных эл. {details.mobileCount}
              </span>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5">
              {details.traits.map((trait) => (
                <Bar
                  key={trait.key}
                  label={trait.label}
                  value={trait.value}
                  pctLabel={`${(trait.value * 100).toFixed(0)}%`}
                />
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-line/70 bg-ink-2/60 p-2.5">
            <p className="text-xs font-medium text-mist">23 функциональных локуса (аллель / экспрессия)</p>
            <div className="mt-2 flex flex-col gap-2">
              {locusGroups.map(([group, items]) => (
                <div key={group}>
                  <p className="text-[11px] font-medium text-muted">{group}</p>
                  <div className="mt-1 grid grid-cols-1 gap-1 sm:grid-cols-2">
                    {items.map((loc) => (
                      <div
                        key={loc.locus}
                        className={`flex items-center justify-between rounded-lg border px-2 py-1 text-[11px] ${
                          loc.present
                            ? "border-line/70 bg-ink-2/70 text-mist"
                            : "border-line/40 bg-ink-2/30 text-muted line-through opacity-65"
                        }`}
                      >
                        <span className="truncate pr-2">{loc.label}</span>
                        <span className="shrink-0 tabular-nums text-muted">
                          {loc.present
                            ? `a ${(loc.allele * 100).toFixed(0)} · e ${(loc.expression * 100).toFixed(0)}`
                            : "удалён"}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap gap-1.5">
        <Action on={microscopeOn} onClick={onEnterMicroscope}>Микроскоп</Action>
        <Action onClick={onOpenLab}>Учебный стенд</Action>
        <Action onClick={onSplit}>Разделить</Action>
        <Action onClick={onMutate}>{science ? "Мутировать" : "Изменить гены"}</Action>
        <Action on={matePending} disabled={details.dormant} onClick={onCross}>
          Скрестить
        </Action>
        <Action onClick={onShed}>Отдать ДНК</Action>
        <Action on={highlightedLineage} onClick={onKin}>
          Родня
        </Action>
        <Action danger onClick={onRemove}>
          Убрать
        </Action>
      </div>
    </div>
  );
}

function Action({
  children,
  onClick,
  on,
  disabled,
  danger,
}: {
  children: ReactNode;
  onClick: () => void;
  on?: boolean;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
      className={`h-10 rounded-xl px-3 text-xs disabled:opacity-40 ${
        on ? "bg-biolume font-medium text-biolume-ink" : danger ? "bg-line/70 text-coral" : "bg-line/70 text-mist"
      }`}
    >
      {children}
    </button>
  );
}

/** Water around the cell. */
function CellMedium({ medium, science }: { medium: CellDetails["medium"]; science: boolean }) {
  const row = (formula: string, plain: string, v: number | null, digits = 3) => ({
    label: science ? formula : plain,
    value: v == null ? fmtOptConc(null) : digits === 3 && v !== 0 && v < 0.01 ? fmtOptConc(v) : v.toFixed(digits),
    muted: v == null,
  });
  const rows = [
    { label: "Свет", value: `${(medium.light * 100).toFixed(0)}%`, muted: false },
    { label: science ? "T воды" : "Тепло", value: `${medium.temperatureC.toFixed(1)} °C`, muted: false },
    science ? row("pH", "", medium.pH, 2) : null,
    row("O₂", PLAIN_FIELD.oxygen, medium.oxygen),
    row("CO₂", PLAIN_FIELD.co2, medium.co2),
    row("DOC", PLAIN_FIELD.doc, medium.doc),
    row("NH₄⁺", PLAIN_FIELD.ammonium, medium.ammonium),
    row("NO₃⁻", PLAIN_FIELD.nitrate, medium.nitrate),
    row("PO₄³⁻", PLAIN_FIELD.phosphate, medium.phosphorus),
    row("Соли", PLAIN_FIELD.salt, medium.solids),
    row("ЭПС", PLAIN_FIELD.eps, medium.eps),
    row("Глюкоза", PLAIN_FIELD.glucose, medium.glucose),
    row("Антибиотик", PLAIN_FIELD.antibiotic, medium.antibiotic),
    row("Медь Cu²⁺", PLAIN_FIELD.copper, medium.copper),
    row("Перекись H₂O₂", "Перекись", medium.peroxide),
    row("Ca²⁺/Mg²⁺", "Жёсткость", medium.hardness),
  ].filter((r) => r !== null && (science || !r.muted));
  return (
    <div className="rounded-xl border border-line/70 bg-ink-2/60 p-2.5">
      <p className="text-xs font-medium text-mist">
        {science ? "Локальный 3D-воксель среды вокруг клетки" : `Вода вокруг: ${acidityName(medium.pH, false)}`}
      </p>
      <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
        {rows.map((r) => (r ? <EnvRow key={r.label} label={r.label} value={r.value} muted={r.muted} /> : null))}
      </div>
    </div>
  );
}

function Badge({
  children,
  tone = "default",
}: {
  children: ReactNode;
  tone?: "default" | "ok" | "warn" | "muted";
}) {
  const cls =
    tone === "ok"
      ? "bg-emerald-500/20 text-emerald-200"
      : tone === "warn"
        ? "bg-amber-500/20 text-amber-200"
        : tone === "muted"
          ? "bg-line/50 text-muted"
          : "bg-line/70 text-mist";
  return <span className={`rounded-full px-2 py-0.5 ${cls}`}>{children}</span>;
}

function MetricBox({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-line/70 bg-ink-2/60 p-2">
      <p className="text-[11px] text-muted">{label}</p>
      <p className="mt-0.5 text-xs font-medium tabular-nums text-mist">{value}</p>
    </div>
  );
}

function EnvRow({ label, value, muted }: { label: string; value: string; muted?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-1 rounded-lg bg-ink-2/60 px-2 py-1">
      <span className="text-muted">{label}</span>
      <span className={`tabular-nums ${muted ? "text-muted" : "text-mist"}`}>{value}</span>
    </div>
  );
}

function Bar({
  label,
  value,
  pctLabel,
  warn,
}: {
  label: string;
  value: number;
  pctLabel?: string;
  warn?: boolean;
}) {
  const width = `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`;
  return (
    <div>
      <div className="flex justify-between text-[11px] text-muted">
        <span className="truncate pr-2">{label}</span>
        {pctLabel ? <span className="tabular-nums text-mist">{pctLabel}</span> : null}
      </div>
      <div className="mt-1 h-1.5 rounded-full bg-line">
        <div
          className={`h-full rounded-full ${warn ? "bg-coral" : "bg-biolume"}`}
          style={{ width }}
        />
      </div>
    </div>
  );
}
