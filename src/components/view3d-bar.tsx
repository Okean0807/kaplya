import { num } from "@/ui/num";
import { useState } from "react";
import { useScience } from "@/components/science-context";
import { effectName, opticsName, PLAIN_FIELD } from "@/ui/plain-language";
import type { FieldView } from "@/sim/world";
import { GRID_NZ } from "@/sim/chemistry/environment";
import { CELL_SCALES, EFFECTS, EFFECT_MIN } from "@/view3d/effects";
import { MODES, type MicroscopeMode } from "@/view3d/microscope";
import { fieldMeta, legendStops } from "@/view3d/volume";
import type { View3D, View3DState } from "@/view3d/scene";

const LEVEL_NAME = { low: "Низком", medium: "Среднем", high: "Высоком" } as const;
/** Name of a field for the current view. */
const fieldName = (kind: string, label: string, science: boolean) => (science ? label : (PLAIN_FIELD[kind as FieldView] ?? label));
const chip = (on: boolean, disabled = false) =>
  `h-9 shrink-0 rounded-full px-3 text-xs ${disabled ? "bg-ink-2/50 text-muted opacity-50" : on ? "bg-biolume text-biolume-ink" : "bg-ink-2/80 text-mist"}`;

/** Controls of the 3D view: camera, quality, cell size, effects, microscope, field, capture. */
export default function View3DBar({
  view,
  state,
  layer,
  quality,
  expanded,
  onExpanded,
  onLayer,
  onQuality,
  onChange,
}: {
  view: View3D;
  state: View3DState;
  layer: number;
  quality: string;
  expanded: boolean;
  onExpanded: (on: boolean) => void;
  onLayer: (n: number) => void;
  onQuality: (c: string) => void;
  /** Ask the host to re-read the view state after a change. */
  onChange: () => void;
}) {
  const science = useScience();
  const [note, setNote] = useState("");
  const act = (fn: () => void) => () => {
    fn();
    onChange();
  };
  const field = state.field;
  const meta = field ? fieldMeta(field.kind) : null;
  return (
    <div className="mt-2 flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-1">
        <span className="shrink-0 pr-1 text-xs text-muted">3D</span>
        <button
          type="button"
          aria-pressed={state.preset === "top"}
          className={chip(state.preset === "top")}
          onClick={act(() => view.setPreset("top"))}
        >
          Сверху
        </button>
        <button
          type="button"
          aria-pressed={state.preset === "iso"}
          className={chip(state.preset === "iso")}
          onClick={act(() => view.setPreset("iso"))}
        >
          {science ? "Изометрия" : "Под углом"}
        </button>
        <button
          type="button"
          aria-pressed={state.preset === "side"}
          className={chip(state.preset === "side")}
          onClick={act(() => view.setPreset("side"))}
        >
          Сбоку
        </button>
        <button
          type="button"
          aria-pressed={state.cut}
          className={chip(state.cut)}
          onClick={act(() => view.setCut(!state.cut))}
        >
          Разрез
        </button>
        <button
          type="button"
          aria-pressed={expanded}
          className={chip(expanded)}
          onClick={() => onExpanded(!expanded)}
        >
          {expanded ? "Меньше" : "Ещё"}
        </button>
        <span className="shrink-0 pl-1 text-[11px] tabular-nums text-muted">
          {science ? `${Math.round(state.fps)} к/с · ` : ""}
          {state.level === "low" ? "низкое" : state.level === "medium" ? "среднее" : "высокое"} качество
        </span>
      </div>

      {expanded ? (
        <div className="flex max-h-[34vh] flex-col gap-1.5 overflow-y-auto overscroll-contain pr-1">
          <Row label="качество">
            {(
              [
                ["auto", "Авто"],
                ["low", "Низ"],
                ["medium", "Сред"],
                ["high", "Выс"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={quality === id}
                className={chip(quality === id)}
                onClick={() => onQuality(id)}
              >
                {label}
              </button>
            ))}
          </Row>

          <Row label="клетки">
            {CELL_SCALES.map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={state.cellScale === n}
                className={chip(state.cellScale === n)}
                onClick={act(() => view.setCellScale(n))}
              >
                ×{n}
              </button>
            ))}
            <span className="shrink-0 text-[11px] text-muted">
              {state.cellScale === 1 ? "реальный размер" : "увеличено для наглядности"}
            </span>
          </Row>

          <Row label="эффекты">
            {EFFECTS.map((id) => {
              const e = state.effects[id];
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={e.on && e.available}
                  disabled={!e.available}
                  title={
                    e.available
                      ? effectName(id, science)
                      : `Только на «${LEVEL_NAME[EFFECT_MIN[id]]}» качестве и выше`
                  }
                  className={chip(e.on && e.available, !e.available)}
                  onClick={act(() => view.setEffect(id, !e.on))}
                >
                  {effectName(id, science)}
                </button>
              );
            })}
          </Row>

          <Row label="подложка">
            <button type="button" aria-pressed={state.grid} title="Клетка сетки 50 мкм, крупная 250 мкм" className={chip(state.grid)} onClick={act(() => view.setGrid(!state.grid))}>
              Сетка
            </button>
          </Row>

          <Row label="микроскоп">
            {(Object.keys(MODES) as MicroscopeMode[]).map((id) => (
              <button
                key={id}
                type="button"
                aria-pressed={state.microscope === id}
                className={chip(state.microscope === id)}
                onClick={act(() => view.setMicroscope(id))}
              >
                {opticsName(id, science)}
              </button>
            ))}
          </Row>

          <Row label="съёмка">
            <button type="button" className={chip(false)} onClick={() => view.photo()}>
              Снимок
            </button>
            {state.canRecord ? (
              state.recording ? (
                <button
                  type="button"
                  aria-pressed
                  className={chip(true)}
                  onClick={act(() => view.stopClip())}
                >
                  Стоп · {Math.round(state.recordSeconds)} с
                </button>
              ) : (
                <button
                  type="button"
                  className={chip(false)}
                  onClick={() => {
                    setNote(view.startClip(10) ? "" : "Запись видео недоступна в этом браузере");
                    onChange();
                  }}
                >
                  Клип 10 с
                </button>
              )
            ) : null}
            <a
              className={chip(false) + " inline-flex items-center"}
              href="?bench=1"
              title="Измерить плавность на этом устройстве (отдельный мир, сохранение не трогает)"
            >
              {science ? "Тест FPS" : "Тест скорости"}
            </a>
            {note ? <span className="shrink-0 text-[11px] text-coral">{note}</span> : null}
          </Row>
        </div>
      ) : null}

      {field && meta ? (
        <div className="flex flex-col gap-1 text-xs text-muted">
          <div className="flex flex-wrap items-center gap-1">
            <span className="shrink-0 pr-1">{science ? "поле" : "слой"} «{fieldName(field.kind, meta.label, science)}»</span>
            <button
              type="button"
              aria-pressed={state.fieldMode === "slice"}
              className={chip(state.fieldMode === "slice")}
              onClick={act(() => view.setFieldMode("slice"))}
            >
              Срез
            </button>
            <button
              type="button"
              aria-pressed={state.fieldMode === "volume"}
              disabled={!state.effects.volume.available}
              title={
                state.effects.volume.available
                  ? "Показать во всём объёме"
                  : "Объём — только на «Высоком» качестве"
              }
              className={chip(
                state.fieldMode === "volume" && state.effects.volume.available,
                !state.effects.volume.available,
              )}
              onClick={act(() => view.setFieldMode("volume"))}
            >
              Объём
            </button>
            {field.planar ? (
              <span className="shrink-0 pl-1 text-[11px]">{science ? "двумерное поле" : "одинаково на всей глубине"}</span>
            ) : null}
          </div>
          {state.fieldMode === "slice" || !state.effects.volume.available ? (
            <label className="flex items-center gap-2">
              <span className="shrink-0">{science ? "слой" : "глубина"}</span>
              <input
                type="range"
                min={1}
                max={GRID_NZ}
                step={0.05}
                value={layer}
                onChange={(e) => onLayer(Number(e.target.value))}
                className="h-6 w-36 accent-[var(--color-biolume,#7affd9)]"
                aria-label="Высота среза поля: от дна к поверхности"
              />
              {science ? <span className="tabular-nums">{num(layer, 1)}</span> : null}
              <span>дно → поверхность</span>
            </label>
          ) : null}
          <Legend kind={field.kind} />
          {field.planar && science ? (
            <p className="text-[11px]">
              Модель хранит это поле только на плоскости; на всех слоях оно одинаково.
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-1">
      <span className="w-[4.6rem] shrink-0 pr-1 text-xs text-muted">{label}</span>
      {children}
    </div>
  );
}

/** Colour scale of the field on its fixed range, with units; the isolines are drawn at 1/8 steps. */
function Legend({ kind }: { kind: string }) {
  const science = useScience();
  const m = fieldMeta(kind);
  const name = fieldName(kind, m.label, science);
  const stops = legendStops(kind, 5);
  return (
    <div className="flex flex-col gap-0.5" aria-label={science ? `Шкала ${name}, ${m.unit}` : `Цвета слоя «${name}»`}>
      <div
        className="h-2.5 w-52 rounded-full"
        style={{ background: `linear-gradient(90deg, ${stops.map((s) => s.color).join(", ")})` }}
      />
      <div className="flex w-52 justify-between text-[10px] tabular-nums">
        {science || kind === "temp" ? (
          stops.map((s, i) => <span key={i}>{num(s.value, m.digits)}</span>)
        ) : (
          <>
            <span>{kind === "ph" ? "кислее" : "мало"}</span>
            <span>{kind === "ph" ? "щелочнее" : "много"}</span>
          </>
        )}
      </div>
      {science ? <span className="text-[10px]">{m.unit} · линии через 1/8 шкалы</span> : kind === "temp" ? <span className="text-[10px]">°C</span> : null}
    </div>
  );
}
