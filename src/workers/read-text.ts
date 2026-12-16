import { detectXmlEncoding } from "@/lib/xml/encoding";

/**
 * Streams a file as decoded text using the encoding declared in its XML prolog. `onText` receives
 * each decoded piece and the fraction of the file read so far.
 */
export async function streamXmlText(
  file: File,
  onText: (text: string, fraction: number) => void,
): Promise<void> {
  const head = new Uint8Array(await file.slice(0, 256).arrayBuffer());
  const decoder = new TextDecoder(detectXmlEncoding(head));
  const reader = file.stream().getReader();
  let bytesRead = 0;

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytesRead += value.byteLength;
    onText(decoder.decode(value, { stream: true }), file.size > 0 ? bytesRead / file.size : 1);
  }
  const rest = decoder.decode();
  if (rest) onText(rest, 1);
}

/** Decodes only the beginning of a file, for cheap structure detection. */
export async function readXmlSample(file: File, bytes: number): Promise<string> {
  const head = new Uint8Array(await file.slice(0, 256).arrayBuffer());
  const buffer = await file.slice(0, bytes).arrayBuffer();
  return new TextDecoder(detectXmlEncoding(head)).decode(buffer);
}

/** Calls `post` at most once per percent of progress. */
export function throttleProgress(post: (fraction: number) => void): (fraction: number) => void {
  let last = -1;
  return (fraction) => {
    const percent = Math.floor(fraction * 100);
    if (percent > last) {
      last = percent;
      post(fraction);
    }
  };
}
