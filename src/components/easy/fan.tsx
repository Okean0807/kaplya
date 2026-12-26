import { useEffect, useState, type ReactNode } from "react";
import { FAN_ITEM, fanLayout } from "@/ui/easy-fan";

/** Arc of bubbles over the dock. It lies on the drop and lets touches through between the bubbles. */
export function Fan({ label, items, foot, step, most }: { label: string; step?: number; most?: number; items: readonly { key: string; node: ReactNode }[]; foot?: ReactNode }) {
  const [width, setWidth] = useState(() => (typeof window === "undefined" ? 375 : window.innerWidth));
  useEffect(() => {
    const measure = () => setWidth(window.innerWidth);
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  const { spots, height } = fanLayout(items.length, width, most, step);
  return (
    <div role="group" aria-label={label} className="pointer-events-none absolute inset-x-0 bottom-full flex flex-col items-center gap-2 pb-2">
      <div className="relative w-0" style={{ height }}>
        {items.map((item, i) => (
          <div
            key={item.key}
            className="kaplya-pop pointer-events-auto absolute flex justify-center"
            style={{ left: spots[i]!.x - FAN_ITEM.width / 2, bottom: spots[i]!.y, width: FAN_ITEM.width, animationDelay: `${i * 25}ms` }}
          >
            {item.node}
          </div>
        ))}
      </div>
      {foot}
    </div>
  );
}
