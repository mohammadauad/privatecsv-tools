// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import {
  guessKmlColumns,
  htmlToText,
  parseCoordinate,
  parseKml,
  placesToRows,
  rowsToKml,
} from "./kml";

// happy-dom does not parse CDATA sections; the browser test (e2e/geo-calendar.spec.ts) covers them.
const xml = (text: string) => new DOMParser().parseFromString(text, "application/xml");

const MY_MAPS = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>Trip</name>
    <Folder>
      <name>Day 1</name>
      <Placemark>
        <name>Museo del Prado</name>
        <description>Open 10-20h&lt;br&gt;Tickets: &lt;b&gt;15 €&lt;/b&gt;</description>
        <ExtendedData>
          <Data name="Category"><value>Museum</value></Data>
        </ExtendedData>
        <Point><coordinates>-3.6921,40.4138,0</coordinates></Point>
      </Placemark>
      <Placemark>
        <name>Walk</name>
        <LineString><coordinates>-3.70,40.41 -3.69,40.42</coordinates></LineString>
      </Placemark>
    </Folder>
    <Placemark>
      <name>Park</name>
      <ExtendedData><SchemaData><SimpleData name="Area">118 ha</SimpleData></SchemaData></ExtendedData>
      <Polygon><outerBoundaryIs><LinearRing><coordinates>
        -3.69,40.41 -3.68,40.41 -3.68,40.42 -3.69,40.41
      </coordinates></LinearRing></outerBoundaryIs></Polygon>
    </Placemark>
  </Document>
</kml>`;

describe("parseKml", () => {
  it("reads points, lines, polygons, folders and extended data", () => {
    const rows = placesToRows(parseKml(xml(MY_MAPS)));
    expect(rows).toEqual([
      [
        "Name",
        "Description",
        "Latitude",
        "Longitude",
        "Altitude",
        "Geometry",
        "WKT",
        "Folder",
        "Category",
        "Area",
      ],
      [
        "Museo del Prado",
        "Open 10-20h\nTickets: 15 €",
        "40.4138",
        "-3.6921",
        "0",
        "Point",
        "",
        "Day 1",
        "Museum",
        "",
      ],
      [
        "Walk",
        "",
        "40.41",
        "-3.7",
        "",
        "LineString",
        "LINESTRING (-3.7 40.41, -3.69 40.42)",
        "Day 1",
        "",
        "",
      ],
      [
        "Park",
        "",
        "40.41",
        "-3.69",
        "",
        "Polygon",
        "POLYGON ((-3.69 40.41, -3.68 40.41, -3.68 40.42, -3.69 40.41))",
        "",
        "",
        "118 ha",
      ],
    ]);
  });

  it("rejects broken XML", () => {
    expect(() => parseKml(xml("<kml><Placemark>"))).toThrow(/not valid XML/);
  });

  it("turns description HTML into text", () => {
    expect(htmlToText("a<br/>b &amp; c&#233;<p>x</p>")).toBe("a\nb & cé\nx");
  });
});

describe("rowsToKml", () => {
  it("guesses coordinate columns", () => {
    expect(guessKmlColumns(["Store", "Address", "Lat", "Lng", "Phone"])).toEqual({
      name: 0,
      description: 1,
      latitude: 2,
      longitude: 3,
      coordinates: -1,
    });
    expect(guessKmlColumns(["Title", "Coordinates"]).coordinates).toBe(1);
  });

  it("reads coordinate notations", () => {
    expect(parseCoordinate("40,4138")).toBe(40.4138);
    expect(parseCoordinate("3.6921° W")).toBe(-3.6921);
    expect(parseCoordinate("abc")).toBeNull();
  });

  it("writes placemarks with extra columns as extended data and reads them back", () => {
    const header = ["Name", "Latitude", "Longitude", "Phone"];
    const body = [
      ["Café & Co", "40.4138", "-3.6921", "+34 600"],
      ["Bad row", "999", "1", ""],
      ["", "", "", ""],
    ];
    const result = rowsToKml(header, body, guessKmlColumns(header), "Stores");
    expect(result.placemarks).toBe(1);
    expect(result.skipped).toEqual([3]);
    expect(result.kml).toContain("<name>Café &amp; Co</name>");
    expect(result.kml).toContain('<Data name="Phone"><value>+34 600</value></Data>');
    expect(result.kml).toContain("<coordinates>-3.6921,40.4138</coordinates>");
    expect(placesToRows(parseKml(xml(result.kml)))).toEqual([
      ["Name", "Description", "Latitude", "Longitude", "Phone"],
      ["Café & Co", "", "40.4138", "-3.6921", "+34 600"],
    ]);
  });

  it("reads a single coordinates column", () => {
    const result = rowsToKml(
      ["Title", "Coordinates"],
      [["A", "40.4, -3.7"]],
      guessKmlColumns(["Title", "Coordinates"]),
      "x",
    );
    expect(result.kml).toContain("<coordinates>-3.7,40.4</coordinates>");
  });
});
