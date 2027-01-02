/** The answer to a touch on a drop that stands: why nothing moves, and the button that starts the time. In the place of the counter. */
export function PauseCue({ onRun }: { onRun: () => void }) {
  return (
    <div data-pause-cue="" role="status" className="kaplya-pop kaplya-panel pointer-events-auto flex max-w-[calc(100vw-7rem)] items-center gap-2 pl-3 text-xs font-semibold leading-tight text-white">
      <span className="min-w-0">Капля на паузе</span>
      <button type="button" onClick={onRun} className="flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-biolume px-3 text-biolume-ink">
        <span aria-hidden="true">▶</span>
        <span>Пустить время</span>
      </button>
    </div>
  );
}
