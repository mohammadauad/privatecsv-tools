/**
 * UTF-8 byte order mark. Excel only detects UTF-8 in a double-clicked CSV when the file starts with
 * it; without it, accented letters are shown as mojibake (Ã© instead of é).
 */
export const UTF8_BOM = "\uFEFF";
