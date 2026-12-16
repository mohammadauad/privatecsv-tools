import { SaxesParser } from "saxes";

/** Separator used when one record contains the same field several times. */
export const REPEAT_SEPARATOR = "; ";

export interface XmlHandlers {
  open(name: string, attributes: Record<string, string>): void;
  text(text: string): void;
  close(): void;
}

/** Creates a non-namespace-aware streaming parser that forwards events to `handlers`. */
export function createXmlParser(handlers: XmlHandlers): SaxesParser {
  const parser = new SaxesParser();
  parser.on("opentag", (tag) => handlers.open(tag.name, tag.attributes as Record<string, string>));
  parser.on("text", (text) => handlers.text(text));
  parser.on("cdata", (text) => handlers.text(text));
  parser.on("closetag", () => handlers.close());
  parser.on("error", (error) => {
    throw error;
  });
  return parser;
}

/** Counts how often each element path (e.g. "catalog/book") occurs. */
export class PathCounter implements XmlHandlers {
  readonly counts = new Map<string, number>();
  private readonly stack: string[] = [];

  open(name: string): void {
    this.stack.push(name);
    const path = this.stack.join("/");
    this.counts.set(path, (this.counts.get(path) ?? 0) + 1);
  }

  text(): void {}

  close(): void {
    this.stack.pop();
  }
}

/**
 * Picks the element that represents one row: the shallowest repeated element path (ties go to the
 * most frequent). Falls back to the root's first child, then the root itself.
 */
export function chooseRecordPath(counts: Map<string, number>): string[] | null {
  let best: { path: string; depth: number; count: number } | null = null;
  for (const [path, count] of counts) {
    if (count < 2) continue;
    const depth = path.split("/").length;
    if (!best || depth < best.depth || (depth === best.depth && count > best.count)) {
      best = { path, depth, count };
    }
  }
  if (best) return best.path.split("/");

  const paths = [...counts.keys()];
  const fallback = paths.find((p) => p.split("/").length === 2) ?? paths[0];
  return fallback ? fallback.split("/") : null;
}

export type RecordMatcher = (stack: readonly string[]) => boolean;

export function matchPath(path: readonly string[]): RecordMatcher {
  return (stack) => stack.length === path.length && stack.every((name, i) => name === path[i]);
}

export function matchName(name: string): RecordMatcher {
  return (stack) => stack[stack.length - 1] === name;
}

/**
 * Turns every record element into a flat map of column -> value. Child elements become
 * "child/grandchild" columns, attributes "@attr" or "child/@attr", and the record's own text "#text".
 */
export class XmlRecordCollector implements XmlHandlers {
  private readonly stack: string[] = [];
  private readonly texts: string[] = [];
  private record: Map<string, string> | null = null;
  private recordDepth = 0;

  constructor(
    private readonly isRecord: RecordMatcher,
    private readonly onRecord: (record: Map<string, string>) => void,
  ) {}

  open(name: string, attributes: Record<string, string>): void {
    this.stack.push(name);
    if (this.record === null && this.isRecord(this.stack)) {
      this.record = new Map();
      this.recordDepth = this.stack.length;
    }
    if (this.record === null) return;

    const path = this.relativePath();
    for (const [attr, value] of Object.entries(attributes)) {
      this.add(path ? `${path}/@${attr}` : `@${attr}`, value);
    }
    this.texts.push("");
  }

  text(text: string): void {
    if (this.record !== null && this.texts.length > 0) {
      this.texts[this.texts.length - 1] += text;
    }
  }

  close(): void {
    if (this.record !== null) {
      const text = (this.texts.pop() ?? "").trim();
      if (text !== "") this.add(this.relativePath() || "#text", text);
      if (this.stack.length === this.recordDepth) {
        this.onRecord(this.record);
        this.record = null;
      }
    }
    this.stack.pop();
  }

  private relativePath(): string {
    return this.stack.slice(this.recordDepth).join("/");
  }

  private add(column: string, value: string): void {
    const existing = this.record!.get(column);
    this.record!.set(column, existing === undefined ? value : existing + REPEAT_SEPARATOR + value);
  }
}
