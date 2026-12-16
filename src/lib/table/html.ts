import { headerAndBody, isNumericColumn, rectangular, type ParsedTable } from "./common";

export interface HtmlOptions {
  hasHeader: boolean;
  /** A complete page with a little CSS, rather than only the <table> element. */
  fullPage: boolean;
  title: string;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function cellHtml(value: string): string {
  return escapeHtml(value).replace(/\r\n|\r|\n/g, "<br>");
}

const PAGE_STYLE = `body { font-family: system-ui, sans-serif; margin: 2rem; color: #1e293b; }
    table { border-collapse: collapse; font-size: 0.875rem; }
    caption { text-align: left; font-weight: 600; font-size: 1.125rem; margin-bottom: 0.5rem; }
    th, td { border: 1px solid #e2e8f0; padding: 0.375rem 0.625rem; vertical-align: top; }
    th { background: #f1f5f9; text-align: left; }
    tbody tr:nth-child(even) { background: #f8fafc; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }`;

export function toHtmlTable(rows: string[][], options: HtmlOptions): string {
  const { header, body } = headerAndBody(rows, options.hasHeader);
  const numeric = header.map((_, i) => isNumericColumn(body, i));
  const cls = (i: number) => (numeric[i] ? ' class="num"' : "");
  const title = options.title.trim();
  const lines = ["<table>"];
  if (title) lines.push(`  <caption>${escapeHtml(title)}</caption>`);
  if (options.hasHeader) {
    lines.push("  <thead>", "    <tr>");
    header.forEach((name, i) =>
      lines.push(`      <th scope="col"${cls(i)}>${cellHtml(name)}</th>`),
    );
    lines.push("    </tr>", "  </thead>");
  }
  lines.push("  <tbody>");
  for (const row of body) {
    lines.push("    <tr>");
    row.forEach((cell, i) => lines.push(`      <td${cls(i)}>${cellHtml(cell)}</td>`));
    lines.push("    </tr>");
  }
  lines.push("  </tbody>", "</table>");
  const table = lines.join("\n");
  if (!options.fullPage) return `${table}\n`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title || "Table")}</title>
  <style>
    ${PAGE_STYLE}
  </style>
</head>
<body>
${table}
</body>
</html>
`;
}

// ---------------------------------------------------------------------------------------------

const BLOCK = new Set([
  "P",
  "DIV",
  "LI",
  "UL",
  "OL",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "TR",
  "BLOCKQUOTE",
  "PRE",
]);

/** Visible text of a cell: whitespace collapsed, <br> and block elements kept as line breaks. */
function cellText(node: Node): string {
  let out = "";
  const walk = (current: Node) => {
    for (const child of Array.from(current.childNodes)) {
      if (child.nodeType === 3) {
        out += (child.textContent ?? "").replace(/\s+/g, " ");
      } else if (child.nodeType === 1) {
        const element = child as Element;
        const tag = element.tagName.toUpperCase();
        if (tag === "SCRIPT" || tag === "STYLE" || element.getAttribute("hidden") !== null)
          continue;
        if (tag === "BR") {
          out += "\n";
          continue;
        }
        if (tag === "IMG") {
          out += element.getAttribute("alt") ?? "";
          continue;
        }
        if (BLOCK.has(tag) && out && !out.endsWith("\n")) out += "\n";
        walk(element);
        if (BLOCK.has(tag) && !out.endsWith("\n")) out += "\n";
      }
    }
  };
  walk(node);
  return out
    .split("\n")
    .map((line) => line.trim())
    .join("\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

/** Rows of a table, without the rows of tables nested inside it. */
function ownRows(table: Element): Element[] {
  const rows: Element[] = [];
  for (const child of Array.from(table.children)) {
    const tag = child.tagName.toUpperCase();
    if (tag === "TR") rows.push(child);
    else if (tag === "THEAD" || tag === "TBODY" || tag === "TFOOT") {
      rows.push(...Array.from(child.children).filter((row) => row.tagName.toUpperCase() === "TR"));
    }
  }
  // thead first and tfoot last, whatever their order in the source.
  const order = (row: Element) => {
    const section = row.parentElement?.tagName.toUpperCase();
    return section === "THEAD" ? 0 : section === "TFOOT" ? 2 : 1;
  };
  return rows
    .map((row, i) => ({ row, i }))
    .sort((a, b) => order(a.row) - order(b.row) || a.i - b.i)
    .map((x) => x.row);
}

/** Expands colspan and rowspan so every cell lands in its own grid position. */
function tableGrid(table: Element): string[][] {
  const grid: string[][] = [];
  const filled: boolean[][] = [];
  ownRows(table).forEach((row, r) => {
    grid[r] ??= [];
    filled[r] ??= [];
    let c = 0;
    for (const cell of Array.from(row.children)) {
      const tag = cell.tagName.toUpperCase();
      if (tag !== "TD" && tag !== "TH") continue;
      while (filled[r]![c]) c++;
      const text = cellText(cell);
      const colspan = Math.min(
        Math.max(parseInt(cell.getAttribute("colspan") ?? "1", 10) || 1, 1),
        1000,
      );
      const rowspan = Math.min(
        Math.max(parseInt(cell.getAttribute("rowspan") ?? "1", 10) || 1, 1),
        1000,
      );
      for (let dr = 0; dr < rowspan; dr++) {
        grid[r + dr] ??= [];
        filled[r + dr] ??= [];
        for (let dc = 0; dc < colspan; dc++) {
          // The value goes in the first cell of the span; the others stay empty.
          grid[r + dr]![c + dc] = dr === 0 && dc === 0 ? text : "";
          filled[r + dr]![c + dc] = true;
        }
      }
      c += colspan;
    }
  });
  return rectangular(grid.map((row) => Array.from(row, (cell) => cell ?? "")));
}

/** Every <table> of an HTML document, as rows of plain text. */
export function parseHtmlTables(document: Document): ParsedTable[] {
  return Array.from(document.querySelectorAll("table"))
    .map((table, i) => {
      const rows = tableGrid(table).filter((row) => row.some((cell) => cell !== ""));
      const caption = table.querySelector(":scope > caption");
      const name = caption ? cellText(caption) : "";
      return { rows, label: `Table ${i + 1}${name ? `: ${name}` : ""}` };
    })
    .filter((table) => table.rows.length > 0);
}
