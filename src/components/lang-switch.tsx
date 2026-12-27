import { chooseLang, LANGS, type Lang } from "@/i18n/lang";
import { useLang } from "@/i18n/use-lang";

const NAME: Record<Lang, string> = { ru: "Русский", en: "Английский", de: "Немецкий" };

/** «RU · EN · DE»: only the words change, the drop goes on as it is. */
export function LangSwitch({ small = false }: { small?: boolean }) {
  const lang = useLang();
  return (
    <div role="group" aria-label="Язык" className="kaplya-switch kaplya-lang pointer-events-auto flex shrink-0">
      {LANGS.map((l) => (
        <button
          key={l}
          type="button"
          aria-pressed={lang === l}
          aria-label={NAME[l]}
          title={NAME[l]}
          onClick={() => void chooseLang(l)}
          style={{ "--tone": "#2b7f97" } as React.CSSProperties}
          className={`kaplya-switch-item h-10 text-xs font-bold ${small ? "px-2" : "px-4"}`}
        >
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
