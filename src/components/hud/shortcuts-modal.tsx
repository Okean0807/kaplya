import type { ReactNode } from "react";
import { X } from "lucide-react";
import { SHORTCUT_GROUPS } from "@/ui/tool-preview";
import { LangSwitch } from "@/components/lang-switch";
import { AboutLinks, type AboutId } from "@/components/about/about-links";
import { VERSION } from "@/ui/version";
import { HELP_KEYS, HELP_LANGS } from "@/ui/help-text";

/** The speed test is a page of its own: it neither reads nor writes the drop of the person. */
const BENCH_LINKS = [
  { href: "/?bench=1", label: "Тест скорости: вода" },
  { href: "/?bench=1&blood=1", label: "Тест скорости: кровь" },
] as const;

/**
 * Accessible keyboard & gesture cheatsheet modal toggled by `?` or TopHud help button.
 */
export function ShortcutsModal({
  open,
  onClose,
  onStartTour,
  onWorlds,
  settings,
  onAbout,
}: {
  open: boolean;
  onClose: () => void;
  onStartTour?: () => void;
  /** Opens the start screen: on a phone the header has no button for it. */
  onWorlds?: () => void;
  settings: ReactNode;
  onAbout: (id: AboutId) => void;
}) {
  if (!open) return null;

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-6"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="kaplya-shortcuts-title"
        className="max-h-[85vh] w-full max-w-2xl overflow-y-auto overscroll-contain rounded-2xl border border-line bg-ink/95 p-4 text-mist shadow-lg sm:p-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="kaplya-shortcuts-title"
              className="font-display text-xl leading-tight sm:text-2xl"
            >
              Помощь и настройки
            </h2>
            <p className="mt-1 text-xs text-muted">
              {HELP_KEYS}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть справку (Esc)"
            className="flex size-9 shrink-0 items-center justify-center rounded-full border border-line bg-ink-2 text-muted hover:text-mist"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-y border-line/70 py-1.5">
          <LangSwitch />
          <AboutLinks onOpen={onAbout} />
          <p data-help-langs="" className="w-full text-xs text-muted">
            {HELP_LANGS}
          </p>
        </div>

        {settings}

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {SHORTCUT_GROUPS.map((group, idx) => (
            <section
              key={group.title}
              className={`rounded-xl border border-line/80 bg-ink-2/75 p-3 ${
                idx === 2 ? "sm:col-span-2" : ""
              }`}
            >
              <h3 className="text-xs font-medium uppercase tracking-wide text-biolume">
                {group.title}
              </h3>
              <ul className="mt-2 flex flex-col gap-2">
                {group.items.map((item) => (
                  <li key={item.keys} className="flex items-baseline justify-between gap-3 text-xs">
                    <kbd className="shrink-0 rounded-md border border-line bg-ink px-2 py-0.5 font-sans text-[11px] font-medium text-mist">
                      {item.keys}
                    </kbd>
                    <span className="text-right text-muted">{item.description}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <section className="mt-3 rounded-xl border border-line/80 bg-ink-2/75 p-3" aria-label="Диагностика">
          <h3 className="text-xs font-medium uppercase tracking-wide text-biolume">Диагностика</h3>
          <p className="mt-1.5 text-xs text-muted">Тест скорости 3D идёт меньше минуты на отдельной капле. Твоя капля не меняется.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {BENCH_LINKS.map((l) => (
              <a key={l.href} href={l.href} className="flex h-10 items-center rounded-full border border-line px-4 text-xs font-medium text-mist hover:bg-line/70">
                {l.label}
              </a>
            ))}
          </div>
        </section>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-3 text-xs text-muted">
          <span>{`Капля ${VERSION}`}. Esc или касание вне окна закроет справку.</span>
          {onWorlds ? (
            <button type="button" onClick={onWorlds} className="h-9 rounded-full border border-line px-4 text-xs font-medium text-mist hover:bg-line/70">
              Сменить мир
            </button>
          ) : null}
          {onStartTour ? (
            <button
              type="button"
              onClick={onStartTour}
              className="h-9 rounded-full border border-line px-4 text-xs font-medium text-mist hover:bg-line/70"
            >
              Пройти тур заново
            </button>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-full bg-biolume px-4 text-xs font-medium text-biolume-ink"
          >
            Понятно
          </button>
        </div>
      </div>
    </div>
  );
}
