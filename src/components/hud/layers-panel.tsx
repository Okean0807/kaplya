import type { ReactNode } from "react";
import { Eye, Maximize, Palette } from "lucide-react";
import { FlowsLegend } from "@/components/life-flows";
import { useScience } from "@/components/science-context";
import { LENSES, lensIsOn, nextLensView, type Lens, type LensView } from "@/ui/lenses";
import { PLAIN_FIELD } from "@/ui/plain-language";

const chip = (on: boolean) =>
  `flex h-10 items-center gap-1.5 rounded-xl px-3 text-xs ${on ? "bg-biolume font-medium text-biolume-ink" : "bg-line/70 text-mist"}`;

function lensLabel(lens: Lens, view: string | null, science: boolean): string {
  if (science) return lens.name(view);
  const shown = lens.views.find((v) => v === view);
  return shown ? PLAIN_FIELD[shown] : lens.views.map((v) => PLAIN_FIELD[v]).join(" / ");
}

/** Menu «Слои»: colour layers of the water, microscope, whole-drop view and the 3D controls. */
export function LayersPanel({
  view,
  onView,
  microscopeOn,
  onToggleMicroscope,
  onResetZoom,
  glOk,
  view3dSlot,
  flows,
  onWaterColors,
}: {
  view: string | null;
  onView: (view: LensView | null) => void;
  microscopeOn: boolean;
  onToggleMicroscope: () => void;
  onResetZoom: () => void;
  glOk: boolean;
  view3dSlot: ReactNode;
  /** «Потоки жизни»; null in blood, where the model does not write them down. */
  flows: { on: boolean; toggle: () => void } | null;
  /** «Цвет воды»; null in blood. */
  onWaterColors: (() => void) | null;
}) {
  const science = useScience();
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs text-muted">Слои капли</p>
      <div role="group" aria-label="Слои капли" className="flex flex-wrap gap-1.5">
        {LENSES.map((lens) => {
          const on = lensIsOn(lens, view);
          return (
            <button key={lens.id} type="button" aria-pressed={on} onClick={() => onView(nextLensView(lens, view))} className={chip(on)}>
              {lensLabel(lens, view, science)}
            </button>
          );
        })}
      </div>
      {flows ? (
        <>
          <button type="button" role="switch" aria-checked={flows.on} onClick={flows.toggle} className={`${chip(flows.on)} self-start`}>
            Потоки жизни
          </button>
          {flows.on ? <FlowsLegend /> : null}
        </>
      ) : null}
      {onWaterColors ? (
        <button type="button" onClick={onWaterColors} className={`${chip(false)} self-start`}>
          <Palette className="size-4" />
          Цвет воды
        </button>
      ) : null}
      <p className="mt-1 text-xs text-muted">Вид</p>
      <div className="flex flex-wrap gap-1.5">
        <button type="button" aria-pressed={microscopeOn} title="Микроскоп (M)" onClick={onToggleMicroscope} className={chip(microscopeOn)}>
          <Eye className="size-4" />
          Микроскоп
        </button>
        <button type="button" title="Показать всю каплю (0)" onClick={onResetZoom} className={chip(false)}>
          <Maximize className="size-4" />
          Вся капля
        </button>
      </div>
      {!glOk ? <p className="text-xs text-muted">3D недоступен: нужен WebGL2.</p> : null}
      {view3dSlot}
    </div>
  );
}
