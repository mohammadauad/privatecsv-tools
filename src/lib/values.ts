/** Excel and JavaScript numbers keep 15 significant digits safely; longer values lose precision. */
export const MAX_SAFE_DIGITS = 15;

// Plain decimals only: no leading zeros (ZIP codes, IDs), no exponent, no thousands separators.
const PLAIN_NUMBER = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/;

function significantDigits(text: string): number {
  return text.replace(/^-/, "").replace(".", "").replace(/^0+/, "").length;
}

/**
 * Turns CSV or XML text into a number or boolean only when nothing can be lost: "00123", "1e5",
 * "1,5" and 16-digit IDs stay text, as do dates. Everything else is returned unchanged.
 */
export function inferValue(text: string): string | number | boolean {
  if (PLAIN_NUMBER.test(text) && significantDigits(text) <= MAX_SAFE_DIGITS) {
    return Number(text);
  }
  const lower = text.toLowerCase();
  if (lower === "true") return true;
  if (lower === "false") return false;
  return text;
}
