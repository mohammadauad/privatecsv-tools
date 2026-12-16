/** Bytes in one MB, as entered in size limits. Decimal, like the limits import tools publish. */
export const BYTES_PER_MB = 1_000_000;

/** Formats a size in decimal units (1 MB = 1,000,000 bytes) to match size limits entered in MB. */
export function formatBytes(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1000;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit += 1;
  }
  return `${value.toFixed(value < 10 ? 2 : 1)} ${units[unit]}`;
}

export function baseName(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, "") || "file";
}

export function plural(count: number, noun: string): string {
  return `${count.toLocaleString("en-US")} ${noun}${count === 1 ? "" : "s"}`;
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
