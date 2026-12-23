import type { ReactNode } from "react";
import { Bell, X } from "lucide-react";
import {
  EVENT_CATEGORIES,
  formatSimTime,
  type EventCategory,
  type EventFeedItem,
  type EventFeedMode,
} from "@/ui/events";

const CATEGORY_DOT: Record<EventFeedItem["category"], string> = {
  ecology: "bg-biolume",
  genetics: "bg-role-sip",
  environment: "bg-role-filter",
  lab: "bg-role-graze",
};

export function EventTicker({
  items,
  open,
  onClick,
}: {
  items: EventFeedItem[];
  open: boolean;
  onClick: () => void;
}) {
  const latest = items[0];
  return (
    <button
      type="button"
      aria-pressed={open}
      onClick={onClick}
      className={`mt-1 inline-flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-1 text-left text-xs transition ${
        open ? "bg-biolume text-biolume-ink" : "bg-ink-2/75 text-mist hover:bg-line/80"
      }`}
    >
      <Bell className="size-3.5 shrink-0" />
      <span className="truncate">
        {latest ? latest.text : "Хроника: пока тихо"}
      </span>
      {items.length > 1 ? (
        <span className="shrink-0 tabular-nums opacity-70">({items.length})</span>
      ) : null}
    </button>
  );
}

export function EventFeedDrawer({
  items,
  mode,
  category,
  onMode,
  onCategory,
  onClose,
  children,
}: {
  items: EventFeedItem[];
  mode: EventFeedMode;
  category: EventCategory;
  onMode: (mode: EventFeedMode) => void;
  onCategory: (category: EventCategory) => void;
  onClose: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-line bg-ink-2/90 p-3 backdrop-blur-md">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <p className="font-display text-lg leading-tight">Хроника</p>
          <div className="flex h-8 overflow-hidden rounded-full bg-line/70 text-xs">
            <button
              type="button"
              aria-pressed={mode === "chronicle"}
              onClick={() => onMode("chronicle")}
              className={`px-3 ${mode === "chronicle" ? "bg-biolume text-biolume-ink font-medium" : "text-mist"}`}
            >
              События
            </button>
            <button
              type="button"
              aria-pressed={mode === "journal"}
              onClick={() => onMode("journal")}
              className={`px-3 ${mode === "journal" ? "bg-biolume text-biolume-ink font-medium" : "text-mist"}`}
            >
              Журнал
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Закрыть хронику"
          className="flex size-8 items-center justify-center rounded-full bg-line/70 text-muted hover:text-mist"
        >
          <X className="size-4" />
        </button>
      </div>

      <div className="mt-2 flex flex-wrap gap-1">
        {EVENT_CATEGORIES.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={category === item.id}
            onClick={() => onCategory(item.id)}
            className={`h-8 rounded-full px-2.5 text-xs ${
              category === item.id ? "bg-biolume text-biolume-ink font-medium" : "bg-line text-mist"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {items.length === 0 ? (
        <p className="mt-3 text-sm text-muted">По выбранному фильтру записей пока нет.</p>
      ) : (
        <ul className="mt-2 flex max-h-56 flex-col gap-1.5 overflow-y-auto overscroll-contain pr-1">
          {items.map((item) => (
            <li
              key={item.key}
              className="flex items-start justify-between gap-2 rounded-xl bg-ink/45 px-2.5 py-1.5 text-xs"
            >
              <div className="flex min-w-0 items-start gap-2">
                <span className={`mt-1 size-2 shrink-0 rounded-full ${CATEGORY_DOT[item.category]}`} />
                <span className="text-mist leading-snug">{item.text}</span>
              </div>
              {item.time != null ? (
                <span className="shrink-0 tabular-nums text-[11px] text-muted">
                  {formatSimTime(item.time).label}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {children}
    </div>
  );
}
