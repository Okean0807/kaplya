import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

/** Window over everything, the start screen included. The drop below goes on and nothing of it is touched. */
export function Sheet({ title, onClose, wide = false, children }: { title: string; onClose: () => void; wide?: boolean; children: ReactNode }) {
  const close = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const done = useRef(onClose);
  useEffect(() => {
    done.current = onClose;
  }, [onClose]);
  useEffect(() => {
    const before = document.activeElement;
    close.current?.focus({ preventScroll: true });
    // the keys of the drop must not act while a letter is being written
    const block = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === "Escape") {
        e.preventDefault();
        done.current();
      }
      if (e.key !== "Tab" || !box.current) return;
      const all = [...box.current.querySelectorAll<HTMLElement>("a[href], button:not(:disabled), textarea, input")];
      const edge = e.shiftKey ? all[0] : all[all.length - 1];
      if (document.activeElement === edge) {
        e.preventDefault();
        (e.shiftKey ? all[all.length - 1] : all[0])?.focus();
      }
    };
    window.addEventListener("keydown", block, true);
    return () => {
      window.removeEventListener("keydown", block, true);
      if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
    };
  }, []);
  return (
    <div
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="pointer-events-auto fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-2 sm:p-6"
    >
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`kaplya-sheet flex max-h-[92dvh] w-full select-text flex-col text-mist ${wide ? "max-w-3xl" : "max-w-xl"}`}
      >
        <div className="flex items-center justify-between gap-3 px-4 pb-2 pt-3 sm:px-6 sm:pt-5">
          <h2 className="min-w-0 break-words font-display text-2xl leading-tight text-white sm:text-3xl">{title}</h2>
          <button ref={close} type="button" aria-label="Закрыть" onClick={onClose} className="flex size-10 shrink-0 items-center justify-center rounded-full bg-black/30 text-mist hover:text-white">
            <X className="size-5" />
          </button>
        </div>
        <div className="min-h-0 overflow-y-auto overscroll-contain px-4 pb-5 sm:px-6 sm:pb-6">{children}</div>
      </div>
    </div>
  );
}
