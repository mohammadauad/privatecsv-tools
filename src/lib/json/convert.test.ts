import { describe, expect, it } from "vitest";
import { defaultXmlToJsonOptions, xmlToJson } from "./xml-to-json";
import { jsonToYaml, yamlToJson } from "./yaml";

describe("yamlToJson", () => {
  it("converts mappings, lists, anchors and keeps dates as text", () => {
    const yaml = [
      "defaults: &defaults",
      "  retries: 3",
      "service:",
      "  name: api",
      "  <<: *defaults",
      "  ports: [80, 443]",
      "  enabled: yes",
      "  released: 2026-01-15",
      "  zip: '02139'",
    ].join("\n");
    expect(JSON.parse(yamlToJson(yaml).text)).toEqual({
      defaults: { retries: 3 },
      service: {
        name: "api",
        "<<": { retries: 3 },
        ports: [80, 443],
        enabled: "yes",
        released: "2026-01-15",
        zip: "02139",
      },
    });
  });

  it("turns several documents into an array", () => {
    const result = yamlToJson("---\na: 1\n---\na: 2\n");
    expect(result.documents).toBe(2);
    expect(JSON.parse(result.text)).toEqual([{ a: 1 }, { a: 2 }]);
  });

  it("reports errors with a line number", () => {
    expect(() => yamlToJson("a: 1\nb: [1, 2\nc: 3")).toThrow(/^Invalid YAML: .*\(line \d+\)\.$/);
    expect(() => yamlToJson("a: 1\na: 2")).toThrow(/Invalid YAML/);
    expect(() => yamlToJson("")).toThrow("The YAML is empty.");
  });
});

describe("jsonToYaml", () => {
  it("writes YAML and quotes strings that look like other types", () => {
    expect(
      jsonToYaml('{"name":"api","port":80,"zip":"02139","on":"yes","tags":["a","b"],"none":null}', {
        indent: 2,
        splitDocuments: false,
      }),
    ).toBe('name: api\nport: 80\nzip: "02139"\n"on": "yes"\ntags:\n  - a\n  - b\nnone: null\n');
  });

  it("can write one document per array item", () => {
    expect(jsonToYaml('[{"a":1},{"a":2}]', { indent: 2, splitDocuments: true })).toBe(
      "---\na: 1\n---\na: 2\n",
    );
  });
});

describe("xmlToJson", () => {
  const xml = `<?xml version="1.0"?>
<orders>
  <order id="1001" paid="true">
    <customer>Ana</customer>
    <item sku="A1">Lamp</item>
    <item sku="B2">Mug</item>
    <total currency="EUR">24.90</total>
    <zip>02139</zip>
    <note/>
  </order>
</orders>`;

  it("maps attributes, repeated elements and text", () => {
    expect(xmlToJson(xml).value).toEqual({
      orders: {
        order: {
          "@id": 1001,
          "@paid": true,
          customer: "Ana",
          item: [
            { "@sku": "A1", "#text": "Lamp" },
            { "@sku": "B2", "#text": "Mug" },
          ],
          total: { "@currency": "EUR", "#text": 24.9 },
          zip: "02139",
          note: null,
        },
      },
    });
    expect(xmlToJson(xml).elements).toBe(8);
  });

  it("honors the options", () => {
    const value = xmlToJson("<a x='1'><b>2</b></a>", {
      ...defaultXmlToJsonOptions,
      attributePrefix: "",
      detectTypes: false,
      alwaysArrays: true,
    }).value;
    expect(value).toEqual({ a: { x: "1", b: ["2"] } });
  });

  it("reports invalid XML with a position", () => {
    expect(() => xmlToJson("<a><b></a>")).toThrow(/^Invalid XML: .*\(line 1, column \d+\)\.$/);
    expect(() => xmlToJson("just text")).toThrow(/Invalid XML|No XML element/);
  });
});
