/** Texts of these files are not shown on any screen. */
export const NOT_SHOWN: RegExp;
/** Russian messages of one file, with `{0}`, `{1}` in the place of values. */
export function messagesOf(file: string, source: string): Set<string>;
/** Every message of the app with the files that hold it. */
export function allMessages(): Map<string, string[]>;
