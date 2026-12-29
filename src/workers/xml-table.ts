import { errorMessage } from "@/lib/format";
import {
  BareAmpersandFinder,
  chooseRecordPath,
  createXmlParser,
  explainAmpersand,
  matchName,
  matchPath,
  PathCounter,
  XmlRecordCollector,
  type RecordMatcher,
} from "@/lib/xml/xml-to-csv";
import { readXmlSample, streamXmlText } from "./read-text";

const SAMPLE_BYTES = 2 * 1024 * 1024;

export interface XmlTablePlan {
  matcher: RecordMatcher;
  /** Human-readable row element, e.g. "<catalog/book>". */
  recordLabel: string;
  /** Union of all columns, in order of first appearance. */
  columns: string[];
  rowCount: number;
}

async function detectRecord(file: File): Promise<string[] | null> {
  const counter = new PathCounter();
  try {
    // The sample is usually cut mid-document, so errors near its end are expected and ignored.
    createXmlParser(counter).write(await readXmlSample(file, SAMPLE_BYTES));
  } catch {
    // Use whatever structure was seen before the error.
  }
  return chooseRecordPath(counter.counts);
}

export async function streamXmlRecords(
  file: File,
  matcher: RecordMatcher,
  onRecord: (record: Map<string, string>) => void,
  onProgress: (fraction: number) => void,
): Promise<void> {
  const parser = createXmlParser(new XmlRecordCollector(matcher, onRecord));
  try {
    await streamXmlText(file, (text, fraction) => {
      parser.write(text);
      onProgress(fraction);
    });
    parser.close();
  } catch (error) {
    const finder = new BareAmpersandFinder();
    await streamXmlText(file, (text) => finder.write(text));
    const explained = explainAmpersand(finder.problem, errorMessage(error));
    throw explained ? new Error(explained) : error;
  }
}

/**
 * First pass over an XML file: picks the row element (the one typed by the user, or the detected
 * repeated element) and collects every column name. A second pass with `streamXmlRecords` then
 * produces the rows.
 */
export async function planXmlTable(
  file: File,
  recordTag: string,
  onProgress: (fraction: number) => void,
): Promise<XmlTablePlan> {
  let matcher: RecordMatcher;
  let recordLabel: string;
  const tag = recordTag.trim();
  if (tag) {
    matcher = matchName(tag);
    recordLabel = `<${tag}>`;
  } else {
    const path = await detectRecord(file);
    if (!path) throw new Error("No XML elements were found in this file.");
    matcher = matchPath(path);
    recordLabel = `<${path.join("/")}>`;
  }

  const columnSet = new Set<string>();
  let rowCount = 0;
  await streamXmlRecords(
    file,
    matcher,
    (record) => {
      rowCount += 1;
      for (const column of record.keys()) columnSet.add(column);
    },
    onProgress,
  );
  if (rowCount === 0) {
    throw new Error(`No ${recordLabel} elements were found. Check the row element name.`);
  }
  return { matcher, recordLabel, columns: [...columnSet], rowCount };
}
