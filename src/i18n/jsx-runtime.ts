import { Fragment, jsx as reactJsx, jsxs as reactJsxs } from "react/jsx-runtime";
import { wordyProps } from "./jsx-words.ts";

/** The JSX runtime of the app (vite.config.ts): React's own, with the words of host elements in the language of the screen. */
export { Fragment };

const HAS_NO_WORDS = new Set<unknown>(["style", "script"]);
const say = (type: unknown, props: Record<string, unknown>) => ((typeof type === "string" && !HAS_NO_WORDS.has(type)) || type === Fragment ? wordyProps(props) : props);

export const jsx: typeof reactJsx = (type, props, key) => reactJsx(type, say(type, props as Record<string, unknown>), key);
export const jsxs: typeof reactJsxs = (type, props, key) => reactJsxs(type, say(type, props as Record<string, unknown>), key);
