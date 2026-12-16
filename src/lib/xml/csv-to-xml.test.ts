import { describe, expect, it } from "vitest";
import {
  escapeXml,
  isValidXmlName,
  rowToXml,
  toXmlNames,
  xmlFooter,
  xmlHeader,
} from "./csv-to-xml";

describe("toXmlNames", () => {
  it("keeps valid names and fixes invalid ones", () => {
    expect(toXmlNames(["id", "First Name", "2024", "e-mail", "price ($)", "", "xmlData"])).toEqual([
      "id",
      "First_Name",
      "_2024",
      "e-mail",
      "price",
      "column6",
      "_xmlData",
    ]);
  });

  it("keeps accented letters and makes duplicates unique", () => {
    expect(toXmlNames(["\uFEFFnom", "prénom", "nom", "nom"])).toEqual([
      "nom",
      "prénom",
      "nom_2",
      "nom_3",
    ]);
  });

  it("always produces valid XML names", () => {
    for (const name of toXmlNames(["1", "-a", ".b", "a b", "<tag>", "xml"])) {
      expect(isValidXmlName(name)).toBe(true);
    }
  });
});

describe("escapeXml", () => {
  it("escapes markup characters and strips invalid control characters", () => {
    expect(escapeXml('a < b & c > "d"\u0001')).toBe('a &lt; b &amp; c &gt; "d"');
  });
});

describe("rowToXml", () => {
  const options = { rootName: "rows", rowName: "row" };

  it("writes one element per column and self-closes empty values", () => {
    expect(rowToXml(["id", "note"], ["1", ""], options)).toBe(
      "  <row>\n    <id>1</id>\n    <note/>\n  </row>\n",
    );
  });

  it("treats missing cells as empty", () => {
    expect(rowToXml(["a", "b"], ["x"], options)).toContain("<b/>");
  });

  it("wraps rows in a declaration and root element", () => {
    expect(xmlHeader(options) + xmlFooter(options)).toBe(
      '<?xml version="1.0" encoding="UTF-8"?>\n<rows>\n</rows>\n',
    );
  });
});
