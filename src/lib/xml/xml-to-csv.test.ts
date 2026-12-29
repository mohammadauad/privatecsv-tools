import { describe, expect, it } from "vitest";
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
} from "./xml-to-csv";

function detect(xml: string) {
  const counter = new PathCounter();
  createXmlParser(counter).write(xml).close();
  return chooseRecordPath(counter.counts);
}

function collect(xml: string, matcher: RecordMatcher) {
  const records: Record<string, string>[] = [];
  const collector = new XmlRecordCollector(matcher, (r) => records.push(Object.fromEntries(r)));
  createXmlParser(collector).write(xml).close();
  return records;
}

const catalog = `<?xml version="1.0"?>
<catalog>
  <book id="bk101" lang="en">
    <author>Gambardella, Matthew</author>
    <title><![CDATA[XML Developer's Guide]]></title>
    <price currency="USD">44.95</price>
    <tag>xml</tag><tag>guide</tag>
  </book>
  <book id="bk102">
    <author>Ralls, Kim</author>
    <publisher><name>Acme &amp; Co</name><city>Paris</city></publisher>
  </book>
</catalog>`;

describe("chooseRecordPath", () => {
  it("picks the shallowest repeated element", () => {
    expect(detect(catalog)).toEqual(["catalog", "book"]);
  });

  it("looks past wrapper elements", () => {
    const xml =
      "<response><meta><count>2</count></meta><items><item>a</item><item>b</item></items></response>";
    expect(detect(xml)).toEqual(["response", "items", "item"]);
  });

  it("falls back to the root's first child when nothing repeats", () => {
    expect(detect("<root><only><a>1</a></only></root>")).toEqual(["root", "only"]);
  });
});

describe("XmlRecordCollector", () => {
  it("flattens children, attributes, CDATA and repeated fields", () => {
    expect(collect(catalog, matchPath(["catalog", "book"]))).toEqual([
      {
        "@id": "bk101",
        "@lang": "en",
        author: "Gambardella, Matthew",
        title: "XML Developer's Guide",
        "price/@currency": "USD",
        price: "44.95",
        tag: "xml; guide",
      },
      {
        "@id": "bk102",
        author: "Ralls, Kim",
        "publisher/name": "Acme & Co",
        "publisher/city": "Paris",
      },
    ]);
  });

  it("stores a record's own text as #text", () => {
    expect(collect("<list><v>1</v><v n='2'>2</v></list>", matchName("v"))).toEqual([
      { "#text": "1" },
      { "@n": "2", "#text": "2" },
    ]);
  });

  it("does not start a nested record inside a record when matching by name", () => {
    const records = collect("<r><node><node>inner</node></node></r>", matchName("node"));
    expect(records).toEqual([{ node: "inner" }]);
  });

  it("reports malformed XML with its position", () => {
    expect(() => collect("<a><b></a>", matchName("b"))).toThrow(/1:\d+/);
  });
});

describe("common mistakes in XML files", () => {
  const explain = (xml: string, size = xml.length) => {
    const finder = new BareAmpersandFinder();
    for (let i = 0; i < xml.length; i += size) finder.write(xml.slice(i, i + size));
    return finder.problem;
  };

  it("accepts blank lines before the XML declaration", () => {
    const parser = createXmlParser(new PathCounter());
    expect(() =>
      parser.write("\n ").write('\n<?xml version="1.0"?><a><b>1</b></a>').close(),
    ).not.toThrow();
  });

  it("keeps the line numbers of the file when blank lines were skipped", () => {
    expect(() => detect("\n\n<a>\n<b>1</a>")).toThrow(/^4:/);
  });

  it("finds an unescaped ampersand and its line", () => {
    const xml = "<f>\n<l>https://x.com/?a=1&b=2</l>\n<l>y</l></f>";
    expect(explain(xml)).toEqual({ line: 2, entity: null });
    expect(explain(xml, 1)).toEqual({ line: 2, entity: null });
    expect(explain("<f><l>A & B; C</l></f>")).toEqual({ line: 1, entity: null });
  });

  it("names an HTML entity that XML does not define", () => {
    expect(explain("<f>\n<l>Desk&nbsp;lamp</l></f>", 3)).toEqual({ line: 2, entity: "&nbsp;" });
  });

  it("ignores valid entities, CDATA sections and comments", () => {
    const xml =
      '<?pi a & b?><f a="1&lt;2"><!-- a & b --><l><![CDATA[a & b\n&nbsp;]]></l><l>&#160;&#xA0;&amp;&apos;</l></f>';
    expect(explain(xml)).toBeNull();
    expect(explain(xml, 1)).toBeNull();
  });
});

describe("explainAmpersand", () => {
  it("explains the ampersand only when the parser failed at or after it", () => {
    const bare = { line: 2, entity: null };
    expect(explainAmpersand(bare, "4:7: unclosed tag: link")).toMatch(/^Line 2 .*&amp;/);
    expect(explainAmpersand({ line: 2, entity: "&nbsp;" }, "2:24: undefined entity.")).toContain(
      "&nbsp;",
    );
    expect(explainAmpersand(bare, "1:9: unexpected close tag.")).toBeNull();
    expect(explainAmpersand(null, "4:7: unclosed tag: link")).toBeNull();
  });
});
