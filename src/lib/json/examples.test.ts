// @vitest-environment happy-dom
import { strToU8, zipSync } from "fflate";
import Papa from "papaparse";
import { describe, expect, it } from "vitest";
import { defaultFormatOptions, formatCsvRows } from "@/lib/csv/formatter";
import { kmzToKml } from "@/lib/geo/kmz";
import { parseKml, placesToRows } from "@/lib/geo/kml";
import { getTool, type ToolDefinition } from "@/lib/tools/registry";
import { diffJson, formatJson, parseJson, previewValue, unescapeJsonString } from "./tools";
import { xmlToJson } from "./xml-to-json";
import { yamlToJson } from "./yaml";

// The examples shown on the JSON and CSV utility pages must match what the code produces.

function example(slug: string): ToolDefinition["example"] {
  const tool = getTool(slug);
  if (!tool) throw new Error(`Unknown tool ${slug}`);
  return tool.example;
}

describe("JSON and CSV utility examples", () => {
  it("json-formatter", () => {
    const { input, output } = example("json-formatter");
    expect(formatJson(input.code, { indent: 2, sortKeys: false }).text).toBe(output.code);
  });

  it("compare-json", () => {
    const { input, output } = example("compare-json");
    const [a, b] = input.code.split("\n").map((line) => parseJson(line.slice(3)));
    const lines = diffJson(a, b).map((d) => {
      const label = { added: "Added", removed: "Removed", changed: "Changed", type: "Type" }[
        d.kind
      ];
      const values =
        d.kind === "changed"
          ? `${previewValue(d.before)} → ${previewValue(d.after)}`
          : previewValue(d.kind === "added" ? d.after : d.before);
      return `${d.path.padEnd(10)} ${label.padEnd(8)} ${values}`;
    });
    expect(lines.join("\n")).toBe(output.code);
  });

  it("json-unescape", () => {
    const { input, output } = example("json-unescape");
    expect(unescapeJsonString(input.code, { repeat: true, prettyPrint: true }).text).toBe(
      output.code,
    );
  });

  it("yaml-to-json", () => {
    const { input, output } = example("yaml-to-json");
    expect(yamlToJson(input.code).text).toBe(output.code);
  });

  it("xml-to-json", () => {
    const { input, output } = example("xml-to-json");
    expect(JSON.stringify(xmlToJson(input.code).value, null, 2)).toBe(output.code);
  });

  it("csv-formatter", () => {
    const { input, output } = example("csv-formatter");
    const rows = Papa.parse<string[]>(input.code).data;
    expect(
      formatCsvRows(rows, {
        ...defaultFormatOptions,
        lineEnding: "\n",
        ascii: "transliterate",
      }).trimEnd(),
    ).toBe(output.code);
  });

  it("kml-to-csv reads the KML inside a KMZ", () => {
    const kml = `<kml xmlns="http://www.opengis.net/kml/2.2"><Document><Folder><name>Stores</name>
      <Placemark><name>Madrid Centro</name><description>Open 9-21</description><Point><coordinates>-3.7038,40.4168</coordinates></Point></Placemark>
      <Placemark><name>Lyon Part-Dieu</name><Point><coordinates>4.8597,45.7605</coordinates></Point></Placemark>
    </Folder></Document></kml>`;
    const text = kmzToKml(zipSync({ "doc.kml": strToU8(kml) })).kml;
    const doc = new DOMParser().parseFromString(text, "application/xml");
    expect(Papa.unparse(placesToRows(parseKml(doc)), { newline: "\n" })).toBe(
      "Name,Description,Latitude,Longitude,Folder\nMadrid Centro,Open 9-21,40.4168,-3.7038,Stores\nLyon Part-Dieu,,45.7605,4.8597,Stores",
    );
  });
});
