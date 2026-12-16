// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { parseHtmlTables, toHtmlTable } from "./html";

const parse = (html: string) => parseHtmlTables(new DOMParser().parseFromString(html, "text/html"));

describe("parseHtmlTables", () => {
  it("expands colspan and rowspan, keeps line breaks and skips hidden text", () => {
    const [table] = parse(`
      <table>
        <caption>Opening hours</caption>
        <thead><tr><th rowspan="2">Store</th><th colspan="2">Weekdays</th></tr>
        <tr><th>Open</th><th>Close</th></tr></thead>
        <tbody>
          <tr><td>Madrid<br>Centro</td><td>09:00</td><td>20:00 <span hidden>secret</span></td></tr>
          <tr><td>  Lyon
              Part-Dieu </td><td colspan="2"><p>Closed</p><p>for works</p></td></tr>
        </tbody>
      </table>`);
    expect(table!.label).toBe("Table 1: Opening hours");
    expect(table!.rows).toEqual([
      ["Store", "Weekdays", ""],
      ["", "Open", "Close"],
      ["Madrid\nCentro", "09:00", "20:00"],
      ["Lyon Part-Dieu", "Closed\nfor works", ""],
    ]);
  });

  it("lists several tables and ignores the rows of nested ones", () => {
    const tables = parse(`
      <table><tr><td>outer</td><td><table><tr><td>inner</td></tr></table></td></tr></table>
      <table><tfoot><tr><td>total</td></tr></tfoot><tbody><tr><td>row</td></tr></tbody></table>
      <table></table>`);
    expect(tables.map((t) => t.label)).toEqual(["Table 1", "Table 2", "Table 3"]);
    expect(tables[0]!.rows).toEqual([["outer", "inner"]]);
    expect(tables[1]!.rows).toEqual([["inner"]]);
    expect(tables[2]!.rows).toEqual([["row"], ["total"]]);
  });

  it("reads back the tables it writes", () => {
    const rows = [
      ["Name", "Amount", "Note"],
      ["Ana & Co", "1,200.50", "<b>not bold</b>"],
      ["Zoë", "35", "two\nlines"],
    ];
    const html = toHtmlTable(rows, { hasHeader: true, fullPage: true, title: "Sales" });
    expect(html).toContain('<td class="num">1,200.50</td>');
    expect(html).toContain("<caption>Sales</caption>");
    expect(html).toContain("&lt;b&gt;not bold&lt;/b&gt;");
    expect(parse(html)[0]!.rows).toEqual(rows);
  });
});
