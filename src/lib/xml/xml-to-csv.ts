import { SaxesParser } from "saxes";

/** Separator used when one record contains the same field several times. */
export const REPEAT_SEPARATOR = "; ";

export interface XmlHandlers {
  open(name: string, attributes: Record<string, string>): void;
  text(text: string): void;
  close(): void;
}

/**
 * Skips blank lines before `<?xml ...?>`: XML forbids them, but exports often have one and nothing is
 * lost by ignoring it. Error positions still give the line in the file.
 */
class LenientStartParser extends SaxesParser {
  private started = false;
  skippedLines = 0;

  override write(chunk: string | object | null): this {
    if (this.started || typeof chunk !== "string") return super.write(chunk);
    const text = chunk.trimStart();
    this.skippedLines += chunk.slice(0, chunk.length - text.length).split("\n").length - 1;
    if (text === "") return this;
    this.started = true;
    return super.write(text);
  }
}

/** Creates a non-namespace-aware streaming parser that forwards events to `handlers`. */
export function createXmlParser(handlers: XmlHandlers): SaxesParser {
  const parser = new LenientStartParser();
  parser.on("opentag", (tag) => handlers.open(tag.name, tag.attributes as Record<string, string>));
  parser.on("text", (text) => handlers.text(text));
  parser.on("cdata", (text) => handlers.text(text));
  parser.on("closetag", () => handlers.close());
  parser.on("error", (error) => {
    error.message = error.message.replace(/^\d+/, (line) =>
      String(Number(line) + parser.skippedLines),
    );
    throw error;
  });
  return parser;
}

export interface AmpersandProblem {
  line: number;
  /** An HTML entity that XML does not define, such as "&nbsp;"; null for a bare "&". */
  entity: string | null;
}

const SKIPPED_BLOCKS: Record<string, string> = { "<![CDATA[": "]]>", "<!--": "-->", "<?": "?>" };
const REFERENCE = /^&(?:#\d+|#x[0-9a-f]+|([a-z_][\w.-]*));/i;
const XML_ENTITIES = new Set(["amp", "lt", "gt", "quot", "apos"]);
/** Longest entity name looked for; more text than this after "&" means it is a bare one. */
const REFERENCE_CHARS = 40;

/**
 * Finds the first "&" that breaks an XML file. The parser reads on to the end of the file after a bare
 * "&" and then blames an unrelated tag, so this looks for the real cause once parsing has failed.
 */
export class BareAmpersandFinder {
  private rest = "";
  private line = 1;
  private blockEnd: string | null = null;
  private found: AmpersandProblem | null = null;

  write(text: string): void {
    if (this.found) return;
    this.rest += text;
    this.scan(false);
  }

  /** The first problem in everything written so far. */
  get problem(): AmpersandProblem | null {
    if (!this.found) this.scan(true);
    return this.found;
  }

  private skip(chars: number): void {
    for (
      let i = this.rest.indexOf("\n");
      i !== -1 && i < chars;
      i = this.rest.indexOf("\n", i + 1)
    ) {
      this.line += 1;
    }
    this.rest = this.rest.slice(chars);
  }

  private scan(final: boolean): void {
    for (;;) {
      if (this.blockEnd) {
        const end = this.rest.indexOf(this.blockEnd);
        if (end === -1) return this.skip(Math.max(0, this.rest.length - 2));
        this.skip(end + this.blockEnd.length);
        this.blockEnd = null;
      }
      const at = this.rest.search(/&|<[!?]/);
      // A "<" at the very end may start a comment in the next chunk.
      if (at === -1) return this.skip(this.rest.length - (this.rest.endsWith("<") ? 1 : 0));
      this.skip(at);
      if (!final && this.rest.length < REFERENCE_CHARS) return;

      if (this.rest.startsWith("&")) {
        const match = REFERENCE.exec(this.rest.slice(0, REFERENCE_CHARS));
        if (!match || (match[1] && !XML_ENTITIES.has(match[1]))) {
          this.found = { line: this.line, entity: match ? match[0] : null };
          return;
        }
        this.skip(match[0].length);
        continue;
      }
      const start = Object.keys(SKIPPED_BLOCKS).find((block) => this.rest.startsWith(block));
      this.blockEnd = start ? SKIPPED_BLOCKS[start]! : null;
      this.skip(start ? start.length : 2);
    }
  }
}

/** What to tell the user about an "&" problem, or null when the parser stopped before reaching it. */
export function explainAmpersand(
  problem: AmpersandProblem | null,
  parserMessage: string,
): string | null {
  const failedAt = Number(/^(\d+):/.exec(parserMessage)?.[1] ?? 0);
  if (!problem || problem.line > failedAt) return null;
  return problem.entity
    ? `Line ${problem.line} contains ${problem.entity}, an HTML code that XML does not define. Replace it with the character itself, then try again.`
    : `Line ${problem.line} contains a lone “&”. XML needs it written as &amp; (for example in links and company names). Replace it, then try again.`;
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
