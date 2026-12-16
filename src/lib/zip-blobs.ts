import { Zip, ZipPassThrough } from "fflate";

export interface NamedBlob {
  name: string;
  blob: Blob;
}

/**
 * Packs files into a ZIP without compressing them (stored entries), one file at a time, so a split
 * of a large CSV can be saved in one click without freezing the page or doubling memory for long.
 */
export async function zipBlobs(files: readonly NamedBlob[]): Promise<Blob> {
  const chunks: Uint8Array[] = [];
  let failure: Error | null = null;
  const zip = new Zip((error, chunk) => {
    if (error) failure = error;
    else chunks.push(chunk);
  });
  for (const { name, blob } of files) {
    const entry = new ZipPassThrough(name);
    entry.mtime = new Date(2026, 0, 1);
    zip.add(entry);
    entry.push(new Uint8Array(await blob.arrayBuffer()), true);
    if (failure) throw failure;
  }
  zip.end();
  if (failure) throw failure;
  return new Blob(chunks as BlobPart[], { type: "application/zip" });
}

/** How many files a split will make, from the number of data rows (exact or estimated). */
export function splitPartCount(dataRows: number, rowsPerFile: number): number {
  return dataRows <= 0 ? 0 : Math.ceil(dataRows / Math.max(1, rowsPerFile));
}
