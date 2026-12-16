import { describe, expect, it } from "vitest";
import {
  chooseRecordPath,
  createXmlParser,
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
