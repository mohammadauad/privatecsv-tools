import Papa from "papaparse";

export const SAMPLE_BYTES = 64 * 1024;

/**
 * Guesses the delimiter from the start of a file. Blank lines are ignored, and when the sample is
 * cut from a larger file its last (possibly partial) line is dropped so it cannot skew the guess.
 */
export function guessDelimiter(sample: string, truncated: boolean): string {
  let text = sample;
  if (truncated) {
    const lastBreak = Math.max(text.lastIndexOf("\n"), text.lastIndexOf("\r"));
    if (lastBreak > 0) text = text.slice(0, lastBreak);
  }
  const result = Papa.parse<string[]>(text, { preview: 50, skipEmptyLines: "greedy" });
  return result.meta.delimiter || ",";
}
