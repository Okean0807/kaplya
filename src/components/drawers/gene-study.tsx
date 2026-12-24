import { X } from "lucide-react";
import { useScience } from "@/components/science-context";
import type { Snapshot } from "@/sim/world";

/** Five ways a gene travels between living cells. */
export function GeneStudy({ hgt, onClose }: { hgt: Snapshot["hgt"]; onClose: () => void }) {
  const science = useScience();
  const rows = [
    {
      title: science ? "Трансформация" : "Ген из воды",
      n: hgt.transform,
      text: "ДНК погибших плавает в воде. Её подбирает клетка, которой тяжело: от голода, яда или жары. Приживается ген похожей клетки, чужой пропадает.",
    },
    {
      title: science ? "Конъюгация" : "По мостику",
      n: hgt.conjugate,
      text: "Прямой мостик между живыми. Полезный ген уходит и к дальним родственникам.",
    },
    {
      title: science ? "Трансдукция" : "Через вирус",
      n: hgt.transduce,
      text: "Когда вирус разрывает клетку, он случайно уносит обломок её ДНК и заражает только похожих.",
    },
    {
      title: science ? "Везикулы" : "В пузырьке",
      n: hgt.vesicle,
      text: "Живая клетка отпочковывает пузырёк с геном. Путь редкий и менее разборчивый.",
    },
    {
      title: "С хозяина",
      n: hgt.parasite,
      text: "Паразит на теле хозяина иногда списывает его ген — перенос при тесном соседстве.",
    },
  ];
  return (
    <div className="rounded-2xl border border-line bg-ink-2/90 p-3 backdrop-blur-md">
      <div className="flex items-center justify-between gap-2">
        <p className="font-display text-lg leading-tight">Обмен генами</p>
        <button
          type="button"
          onClick={onClose}
          aria-label="Закрыть перенос генов"
          className="flex size-8 items-center justify-center rounded-full bg-line/70 text-muted hover:text-mist"
        >
          <X className="size-4" />
        </button>
      </div>
      <p className="mt-1 text-sm leading-relaxed text-muted">
        Ген идёт не только от родителя к потомку. В воде видны спирали ДНК, шестигранные вирусы,
        пузырьки и ниточки мостиков.
      </p>
      <ul className="mt-2 flex flex-col gap-2">
        {rows.map((row) => (
          <li key={row.title} className="text-sm">
            <div className="flex items-baseline justify-between gap-3">
              <span>{row.title}</span>
              <span className="tabular-nums text-muted">{row.n}</span>
            </div>
            <p className="text-xs leading-relaxed text-muted">{row.text}</p>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs leading-relaxed text-muted">
        Сейчас в капле: ДНК {hgt.dna}, вирусы {hgt.phage}, пузырьки {hgt.vesicles}. От яда
        клетки чаще берут чужую ДНК, жара её рвёт, ползунок «Мутации» учащает все пути. Выберите клетку и
        нажмите «Отдать ДНК», чтобы пустить её гены в воду.
      </p>
    </div>
  );
}
