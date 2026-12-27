import { Fragment, jsxDEV as reactJsx, type JSXSource } from "react/jsx-dev-runtime";
import { wordyProps } from "./jsx-words.ts";

/** The same as jsx-runtime.ts for the development server. */
export { Fragment };

export function jsxDEV(type: React.ElementType, props: unknown, key: React.Key | undefined, isStatic: boolean, source?: JSXSource, self?: unknown) {
  const wordy = (typeof type === "string" && type !== "style" && type !== "script") || (type as unknown) === Fragment;
  return reactJsx(type, wordy ? wordyProps(props as Record<string, unknown>) : props, key, isStatic, source, self);
}
