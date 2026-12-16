// @vitest-environment happy-dom
import Papa from "papaparse";
import { describe, expect, it } from "vitest";
import { eventsToRows, guessIcsColumns, parseIcs, rowsToIcs } from "@/lib/calendar/ics";
import { getTool, type ToolDefinition } from "@/lib/tools/registry";
import { guessKmlColumns, parseKml, placesToRows, rowsToKml } from "./kml";

// The examples shown on the KML and ICS pages must match what the code produces.

function example(slug: string): ToolDefinition["example"] {
  const tool = getTool(slug);
  if (!tool) throw new Error(`Unknown tool ${slug}`);
  return tool.example;
}

const lf = (text: string) => text.replace(/\r\n/g, "\n");
const trimLines = (text: string) =>
  lf(text)
    .split("\n")
    .map((line) => line.trim())
    .join("\n");
const csv = (text: string) => {
  const [header, ...body] = Papa.parse<string[]>(text, { skipEmptyLines: "greedy" }).data;
  return { header: header!, body };
};

describe("KML and ICS examples", () => {
  it("kml-to-csv", () => {
    const { input, output } = example("kml-to-csv");
    const doc = new DOMParser().parseFromString(
      `<kml xmlns="http://www.opengis.net/kml/2.2"><Document>${input.code}</Document></kml>`,
      "application/xml",
    );
    expect(lf(Papa.unparse(placesToRows(parseKml(doc))))).toBe(output.code);
  });

  it("csv-to-kml", () => {
    const { input, output } = example("csv-to-kml");
    const { header, body } = csv(input.code);
    const { kml } = rowsToKml(header, body, guessKmlColumns(header), "Stores");
    expect(trimLines(kml)).toContain(trimLines(output.code));
  });

  it("ics-to-csv", () => {
    const { input, output } = example("ics-to-csv");
    const { events } = parseIcs(`BEGIN:VCALENDAR\n${input.code}\nEND:VCALENDAR`);
    expect(lf(Papa.unparse(eventsToRows(events, { style: "iso", zone: null })))).toBe(output.code);
  });

  it("csv-to-ics", () => {
    const { input, output } = example("csv-to-ics");
    const { header, body } = csv(input.code);
    const { ics } = rowsToIcs(body, guessIcsColumns(header), {
      dateOrder: "mdy",
      defaultMinutes: 60,
      calendarName: "",
    });
    const event = lf(ics)
      .split("\n")
      .filter((line) => !/^(UID|DTSTAMP):/.test(line));
    const start = event.indexOf("BEGIN:VEVENT");
    expect(event.slice(start, event.indexOf("END:VEVENT") + 1).join("\n")).toBe(output.code);
  });
});
