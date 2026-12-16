import Papa from "papaparse";
import { guessDelimiter, SAMPLE_BYTES } from "@/lib/csv/delimiter";
import { decodeCsv, detectCsvEncoding, type CsvEncoding } from "@/lib/csv/encoding";

const CHUNK_SIZE = 4 * 1024 * 1024;

export type CsvChunk = Papa.ParseResult<string[]>;

async function readSample(file: File): Promise<{ bytes: Uint8Array; truncated: boolean }> {
  const bytes = new Uint8Array(await file.slice(0, SAMPLE_BYTES).arrayBuffer());
  return { bytes, truncated: file.size > SAMPLE_BYTES };
}

/** UTF-8 unless the start of the file is not valid UTF-8 (then usually Windows-1252 from Excel). */
export async function detectEncoding(file: File): Promise<CsvEncoding> {
  const { bytes, truncated } = await readSample(file);
  return detectCsvEncoding(bytes, truncated);
}

export async function detectDelimiter(file: File, encoding?: CsvEncoding): Promise<string> {
  const { bytes, truncated } = await readSample(file);
  const text = decodeCsv(bytes, encoding ?? detectCsvEncoding(bytes, truncated), truncated);
  return guessDelimiter(text, truncated);
}

/**
 * Streams a file through PapaParse in fixed-size chunks. Resolves when the whole file has been
 * read; rejects on a read error or if `onChunk` throws (parsing is aborted in that case).
 * The delimiter is detected up front because PapaParse's own per-chunk guess is unreliable when
 * blank lines are kept. The encoding is detected too unless given: the validator forces UTF-8 so
 * it can report text that is not.
 */
export async function streamCsv(
  file: File,
  onChunk: (chunk: CsvChunk) => void,
  options: {
    skipEmptyLines?: boolean | "greedy";
    delimiter?: string;
    encoding?: CsvEncoding;
    /** Character that quotes values; a character absent from the file turns quoting off. */
    quoteChar?: string;
  } = {},
): Promise<void> {
  const encoding = options.encoding ?? (await detectEncoding(file));
  const delimiter = options.delimiter ?? (await detectDelimiter(file, encoding));
  return new Promise((resolve, reject) => {
    let failed = false;
    Papa.parse<string[]>(file, {
      delimiter,
      encoding,
      ...(options.quoteChar ? { quoteChar: options.quoteChar } : {}),
      chunkSize: CHUNK_SIZE,
      skipEmptyLines: options.skipEmptyLines ?? "greedy",
      chunk(results, parser) {
        if (failed) return;
        try {
          onChunk(results);
        } catch (error) {
          failed = true;
          parser.abort();
          reject(error);
        }
      },
      complete() {
        if (!failed) resolve();
      },
      error(error) {
        failed = true;
        reject(error);
      },
    });
  });
}

export async function readFirstRow(file: File): Promise<string[]> {
  const encoding = await detectEncoding(file);
  const delimiter = await detectDelimiter(file, encoding);
  return new Promise((resolve, reject) => {
    Papa.parse<string[]>(file, {
      delimiter,
      encoding,
      preview: 1,
      skipEmptyLines: "greedy",
      complete: (results) => resolve(results.data[0] ?? []),
      error: reject,
    });
  });
}
