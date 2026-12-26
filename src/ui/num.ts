/** Numbers as they are written in Russian: with a decimal comma. Only for text on the screen, never for code or files. */
export const num = (v: number, digits: number): string => v.toFixed(digits).replace(".", ",");

/** The same for a ready text of the model: «pH 7.4» becomes «pH 7,4». Versions such as 2.0.1 and dates stay as they are. */
export const commas = (text: string): string => text.replace(/(?<![\d.])(\d+)\.(\d+)(?![\d.]*\d)/g, "$1,$2");
