import { useState, type ReactNode } from "react";
import { Check, Dna, Eye, LocateFixed, X } from "lucide-react";
import type { CellDetails, CellLocusInfo } from "@/ui/inspect";

type InspectorTab = "state" | "metabolism" | "genome";

const TAB_ITEMS: { id: InspectorTab; label: string }[] = [
  { id: "state", label: "Состояние" },
  { id: "metabolism", label: "Метаболизм и деление" },
  { id: "genome", label: "Геном и микросреда" },
];

function fmtPool(v: number): string {
  if (!Number.isFinite(v) || v <= 0) return "0";
  if (v >= 0.01) return v.toFixed(4);
  return v.toExponential(2);
}

function fmtOptConc(v: number | null, unit = ""): string {
  if (v == null) return "не внесено";
  const text = v >= 0.01 ? v.toFixed(3) : v.toFixed(4);
  return unit ? `${text} ${unit}` : text;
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

/**
 * 3-tab deep cell inspector driven exclusively by the read-only `readCellDetails` selector.
 */
export function CellInspector({
  details,
  microscopeOn,
  follow,
  matePending,
  highlightedLineage,
  onEnterMicroscope,
  onOpenLab,
  onToggleFollow,
  onFeed,
  onSplit,
  onMutate,
  onCross,
  onShed,
  onKin,
  onRemove,
  onClose,
}: {
  details: CellDetails;
  microscopeOn: boolean;
  follow: boolean;
  matePending: boolean;
  highlightedLineage: boolean;
  onEnterMicroscope: () => void;
  onOpenLab: () => void;
  onToggleFollow: () => void;
  onFeed: () => void;
  onSplit: () => void;
  onMutate: () => void;
  onCross: () => void;
  onShed: () => void;
  onKin: () => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<InspectorTab>("state");
  const locusGroups = tab === "genome" ? groupLoci(details.loci) : [];

  const stressRows: { label: string; value: number }[] = [
    { label: "Гипоксия", value: details.stresses.hypoxia },
    { label: "Осмо-стресс", value: details.stresses.osmotic },
    { label: "Термо-стресс", value: details.stresses.heat },
    { label: "Сдвиг pH", value: details.stresses.ph },
    { label: "Токсины", value: details.stresses.toxin },
    { label: "Дефицит пит.", value: details.stresses.nutrient },
    { label: "Рана", value: details.stresses.wound },
  ];

  const limits: { label: string; value: number }[] = [
    { label: "Углерод (C)", value: details.physiology.limitC },
    { label: "Азот (N)", value: details.physiology.limitN },
    { label: "Фосфор (P)", value: details.physiology.limitP },
    { label: "Кислород (O₂)", value: details.physiology.limitO2 },
    { label: "Свет", value: details.physiology.limitLight },
  ];

  return (
    <section className="p-3 text-mist">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className="size-3 shrink-0 rounded-full ring-1 ring-white/20"
              style={{ background: `hsl(${details.hue} 70% 58%)` }}
            />
            <h2 className="truncate font-display text-lg leading-tight">{details.name}</h2>
            <span className="rounded-md bg-line/70 px-1.5 py-0.5 text-[11px] tabular-nums text-muted">
              #{details.id}
            </span>
          </div>

          <div className="mt-1.5 flex flex-wrap gap-1 text-[11px]">
            <Badge>{details.domainLabel}</Badge>
            <Badge>{details.roleLabel}</Badge>
            <Badge tone={details.dormant ? "muted" : details.physio === "stressed" ? "warn" : "ok"}>
              {details.physioLabel}
            </Badge>
            <Badge>пок. {details.generation}</Badge>
            <Badge>потомков {details.children}</Badge>
            {details.favored ? <Badge tone="ok">в отборе</Badge> : null}
            {details.quorumOn ? <Badge tone="ok">кворум</Badge> : null}
            {details.attached ? <Badge>адгезия</Badge> : null}
            {details.infection ? (
              <Badge tone="warn">
                {details.infection.lysogenic ? "лизогенный фаг" : "литический фаг"}
              </Badge>
            ) : null}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onOpenLab}
            aria-label="Разрез"
            title="Живой разрез клетки: ДНК, РНК, белки"
            className="inline-flex h-8 items-center gap-1 rounded-full border border-line bg-ink-2 px-2.5 text-xs text-mist hover:bg-line/70"
          >
            <Dna className="size-3.5" />
            <span className="max-sm:hidden">Разрез</span>
          </button>
          <button
            type="button"
            aria-pressed={microscopeOn}
            onClick={onEnterMicroscope}
            title="Приблизить в микроскопе (M)"
            className={`inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-xs ${
              microscopeOn
                ? "bg-biolume font-medium text-biolume-ink"
                : "border border-line bg-ink-2 text-mist hover:bg-line/70"
            }`}
          >
            <Eye className="size-3.5" />
            <span className="hidden sm:inline">Микроскоп</span>
          </button>
          <button
            type="button"
            aria-pressed={follow}
            onClick={onToggleFollow}
            title="Следить за клеткой (F)"
            className={`flex size-8 items-center justify-center rounded-full ${
              follow
                ? "bg-biolume text-biolume-ink"
                : "border border-line bg-ink-2 text-muted hover:text-mist"
            }`}
            aria-label="Следить за клеткой"
          >
            <LocateFixed className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть инспектор"
            className="flex size-8 items-center justify-center rounded-full bg-line/70 text-muted hover:text-mist"
          >
            <X className="size-4" />
          </button>
        </div>
      </div>

      <div
        role="tablist"
        aria-label="Разделы инспектора клетки"
        className="mt-2.5 flex gap-1 rounded-xl border border-line/80 bg-ink-2 p-1"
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
              className={`flex-1 rounded-lg px-2 py-1.5 text-xs transition ${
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
          <div className="rounded-xl border border-line/70 bg-ink-2/60 p-2.5 text-xs">
            <p className="text-mist">
              {details.ancestry === "основатель" ? "Основатель рода" : `Линия: от ${details.ancestry}`}
              {" · "}
              {details.zoneLabel} (z={details.position.zUm.toFixed(0)} мкм, глуб.{" "}
              {details.position.depthUm.toFixed(0)} мкм)
            </p>
            <p className="mt-1 text-muted">
              Соседей (≤84 мкм): {details.position.neighbors42} · скорость{" "}
              {details.position.speed.toFixed(1)} · миграций {details.migrations}
              {details.behaviors.length > 0 ? ` · ${details.behaviors.join(", ")}` : ""}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <MetricBox
              label="Возраст / ресурс жизни"
              value={`${details.age.toFixed(1)} / ${details.expectedLifespanS.toFixed(0)} с`}
            />
            <MetricBox
              label="Размер и биомасса"
              value={`r ${details.radiusUm.toFixed(1)} мкм · ${details.biomassPg.toFixed(2)} пг`}
            />
            <MetricBox
              label="Энергия и минералы"
              value={`${details.energy.toFixed(1)} · ${(details.minerals * 100).toFixed(0)}%`}
            />
            <MetricBox
              label="Плотность / содержание"
              value={`${details.densityKgM3.toFixed(0)} кг/м³ · ×${details.upkeep.toFixed(2)}`}
            />
          </div>

          <div className="rounded-xl border border-line/70 bg-ink-2/60 p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-mist">Повреждения, АФК и стрессы</span>
              <span className="tabular-nums text-muted">
                ROS {details.physiology.ros.toFixed(2)} · поврежд.{" "}
                {details.physiology.damage.toFixed(2)}
                {details.physiology.copperHeld > 1e-6
                  ? ` · Cu ${details.physiology.copperHeld.toExponential(1)}`
                  : ""}
              </span>
            </div>
            {details.physiology.drugHold || details.physiology.growthMult < 0.99 ? (
              <p className="mt-1 text-[11px] text-coral">
                Антибиотик: скорость синтеза ×{details.physiology.growthMult.toFixed(2)}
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
            <p className="mt-2 text-[11px] text-muted">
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
                {details.physiology.strategyLabel} · {details.physiology.pathwayLabel}
              </span>
              <span className="tabular-nums text-muted">
                темп ×{details.physiology.growth.toFixed(2)}
                {details.physiology.switchLeft > 0
                  ? ` · перекл. ${details.physiology.switchLeft.toFixed(1)} с`
                  : ""}
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-line/70 bg-ink-2/60 p-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-mist">Созревание тела A018 и запас C:N:P</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] ${
                  details.structuralMature
                    ? "bg-emerald-500/20 text-emerald-200"
                    : "bg-amber-500/20 text-amber-200"
                }`}
              >
                {details.structuralMature ? "Созрела ≥95%" : "Созревает <95%"}
              </span>
            </div>

            <div className="mt-2">
              <div className="flex justify-between text-[11px] text-muted">
                <span>Структурный углерод C (порог деления 95%)</span>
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
                  title="Порог созревания A018 = 95%"
                />
              </div>
            </div>

            <div className="mt-2.5">
              <div className="flex justify-between text-[11px] text-muted">
                <span>
                  Резерв C:N:P ({details.reproModeLabel}, нужно ≥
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

            <div className="mt-2 grid grid-cols-2 gap-2 text-[11px] text-muted">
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
              <span className="font-medium text-mist">Условия следующего деления</span>
              <span className={details.readyToDivide ? "text-emerald-300" : "text-muted"}>
                {details.readyToDivide ? "Все ворота открыты" : "Ожидает условий"}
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
                    <span>{gate.label}</span>
                  </span>
                  <span className="tabular-nums text-muted">{gate.detail}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl border border-line/70 bg-ink-2/60 p-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-mist">Лимитирующие факторы Либиха</span>
              <span className="tabular-nums text-muted">
                min {(details.physiology.liebigMin * 100).toFixed(0)}%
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
        </div>
      ) : null}

      {tab === "genome" ? (
        <div className="mt-3 flex flex-col gap-3">
          <div className="rounded-xl border border-line/70 bg-ink-2/60 p-2.5">
            <p className="text-xs font-medium text-mist">Локальный 3D-воксель среды вокруг клетки</p>
            <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs sm:grid-cols-3">
              <EnvRow label="Свет" value={`${(details.medium.light * 100).toFixed(0)}%`} />
              <EnvRow label="T воды" value={`${details.medium.temperatureC.toFixed(1)} °C`} />
              <EnvRow label="pH" value={details.medium.pH.toFixed(2)} />
              <EnvRow label="O₂" value={details.medium.oxygen.toFixed(3)} />
              <EnvRow label="CO₂" value={details.medium.co2.toFixed(3)} />
              <EnvRow label="DOC" value={details.medium.doc.toFixed(3)} />
              <EnvRow label="NH₄⁺" value={details.medium.ammonium.toFixed(3)} />
              <EnvRow label="NO₃⁻" value={details.medium.nitrate.toFixed(3)} />
              <EnvRow label="PO₄³⁻" value={details.medium.phosphorus.toFixed(3)} />
              <EnvRow label="Соли" value={details.medium.solids.toFixed(3)} />
              <EnvRow label="ЭПС" value={details.medium.eps.toFixed(3)} />
              <EnvRow label="Глюкоза" value={fmtOptConc(details.medium.glucose)} muted={details.medium.glucose == null} />
              <EnvRow label="Антибиотик" value={fmtOptConc(details.medium.antibiotic)} muted={details.medium.antibiotic == null} />
              <EnvRow label="Медь Cu²⁺" value={fmtOptConc(details.medium.copper)} muted={details.medium.copper == null} />
              <EnvRow label="Перекись H₂O₂" value={fmtOptConc(details.medium.peroxide)} muted={details.medium.peroxide == null} />
              <EnvRow label="Ca²⁺/Mg²⁺" value={fmtOptConc(details.medium.hardness)} muted={details.medium.hardness == null} />
            </div>
          </div>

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

      <div className="mt-3 flex gap-2 overflow-x-auto pb-0.5">
        <button
          type="button"
          onClick={onFeed}
          className="h-9 shrink-0 rounded-full bg-biolume px-3 text-xs font-medium text-biolume-ink"
        >
          Накормить
        </button>
        <button
          type="button"
          onClick={onOpenLab}
          className="h-9 shrink-0 rounded-full border border-biolume/60 px-3 text-xs text-biolume sm:hidden"
        >
          Живой разрез
        </button>
        <button
          type="button"
          onClick={onSplit}
          className="h-9 shrink-0 rounded-full bg-line px-3 text-xs text-mist"
        >
          Разделить
        </button>
        <button
          type="button"
          onClick={onMutate}
          className="h-9 shrink-0 rounded-full bg-line px-3 text-xs text-mist"
        >
          Мутировать
        </button>
        <button
          type="button"
          onClick={onCross}
          disabled={details.dormant}
          className={`h-9 shrink-0 rounded-full px-3 text-xs disabled:opacity-40 ${
            matePending ? "bg-biolume font-medium text-biolume-ink" : "bg-line text-mist"
          }`}
        >
          Скрестить
        </button>
        <button
          type="button"
          onClick={onShed}
          className="h-9 shrink-0 rounded-full bg-line px-3 text-xs text-mist"
        >
          Отдать ДНК
        </button>
        <button
          type="button"
          onClick={onKin}
          className={`h-9 shrink-0 rounded-full px-3 text-xs ${
            highlightedLineage ? "bg-biolume font-medium text-biolume-ink" : "bg-line text-mist"
          }`}
        >
          Род
        </button>
        <button
          type="button"
          onClick={onRemove}
          className="h-9 shrink-0 rounded-full bg-line px-3 text-xs text-coral"
        >
          Убрать
        </button>
      </div>
    </section>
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
