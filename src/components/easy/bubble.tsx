import type { CSSProperties, ReactNode } from "react";
import { Icon, type IconId } from "@/components/easy/icons";

/** A glossy round button. The caption stands under it; the picture alone never carries the meaning. */
export function Bubble({
  icon,
  label,
  tone,
  size = "md",
  caption,
  pressed,
  expanded,
  disabled,
  title,
  onClick,
  children,
}: {
  icon?: IconId;
  /** Accessible name. */
  label: string;
  tone: string;
  size?: "sm" | "md" | "lg";
  caption?: ReactNode;
  pressed?: boolean;
  expanded?: boolean;
  disabled?: boolean;
  title?: string;
  onClick: () => void;
  /** Text inside the bubble instead of a picture. */
  children?: ReactNode;
}) {
  const px = { sm: "size-10", md: "size-13", lg: "size-12 min-[368px]:size-14 sm:size-16" }[size];
  const art = { sm: "size-6", md: "size-8", lg: "size-9 sm:size-10" }[size];
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      aria-expanded={expanded}
      disabled={disabled}
      title={title ?? label}
      onClick={onClick}
      // the layers over the drop let touches through, and a button would inherit that
      className="kaplya-bubble-button pointer-events-auto flex flex-col items-center gap-1 disabled:opacity-45"
    >
      <span className={`kaplya-bubble ${px}`} style={{ "--tone": tone } as CSSProperties}>
        {icon ? <Icon id={icon} className={art} /> : children}
      </span>
      {caption ? <span className="kaplya-caption">{caption}</span> : null}
    </button>
  );
}
