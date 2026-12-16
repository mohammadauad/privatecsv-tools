/**
 * KML (Google Earth, Google My Maps) <-> CSV. Reading walks a parsed XML document (DOMParser), so
 * it runs on the page; writing builds the KML text.
 */

export interface KmlPlace {
  name: string;
  description: string;
  /** Folder path inside the document, e.g. "Trip / Day 1". */
  folder: string;
  geometry: string;
  latitude: string;
  longitude: string;
  altitude: string;
  /** Well-known text for lines and polygons; empty for points. */
  wkt: string;
  data: Map<string, string>;
}

const children = (element: Element, name: string) =>
  [...element.children].filter((child) => child.localName === name);
const child = (element: Element, name: string) => children(element, name)[0];
const descendants = (element: Element | Document, name: string) =>
  [...element.getElementsByTagName("*")].filter((node) => node.localName === name);

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

/** Description HTML (Google My Maps writes <br>, <b>, links) as plain text. */
export function htmlToText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/?(p|div|li|tr)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, code: string) => {
      if (code[0] === "#")
        return String.fromCodePoint(
          code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : Number(code.slice(1)),
        );
      return ENTITIES[code.toLowerCase()] ?? match;
    })
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

type Coordinate = [number, number, number | null];

function parseCoordinates(text: string): Coordinate[] {
  return text
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((tuple) => {
      const [lon, lat, alt] = tuple.split(",").map(Number);
      return [lon!, lat!, alt === undefined || Number.isNaN(alt) ? null : alt] as Coordinate;
    })
    .filter(([lon, lat]) => Number.isFinite(lon) && Number.isFinite(lat));
}

const ring = (coords: Coordinate[]) =>
  `(${coords.map(([lon, lat]) => `${lon} ${lat}`).join(", ")})`;

function geometryOf(element: Element): { type: string; coords: Coordinate[]; wkt: string } | null {
  const type = element.localName;
  if (type === "Point") {
    const coords = parseCoordinates(child(element, "coordinates")?.textContent ?? "");
    return coords.length ? { type, coords, wkt: "" } : null;
  }
  if (type === "LineString" || type === "LinearRing") {
    const coords = parseCoordinates(child(element, "coordinates")?.textContent ?? "");
    return coords.length ? { type: "LineString", coords, wkt: `LINESTRING ${ring(coords)}` } : null;
  }
  if (type === "Polygon") {
    const rings = ["outerBoundaryIs", "innerBoundaryIs"].flatMap((boundary) =>
      children(element, boundary).map((b) =>
        parseCoordinates(descendants(b, "coordinates")[0]?.textContent ?? ""),
      ),
    );
    if (!rings[0]?.length) return null;
    return { type, coords: rings[0], wkt: `POLYGON (${rings.map(ring).join(", ")})` };
  }
  if (type === "MultiGeometry") {
    const parts = [...element.children].map(geometryOf).filter((part) => part !== null);
    if (!parts.length) return null;
    const wkt = `GEOMETRYCOLLECTION (${parts.map((p) => p.wkt || `POINT (${p.coords[0]![0]} ${p.coords[0]![1]})`).join(", ")})`;
    return { type, coords: parts[0]!.coords, wkt };
  }
  return null;
}

const GEOMETRIES = ["Point", "LineString", "LinearRing", "Polygon", "MultiGeometry"];

export function parseKml(doc: Document): KmlPlace[] {
  if (doc.getElementsByTagName("parsererror").length > 0)
    throw new Error("This file is not valid XML, so it cannot be read as KML.");
  const placemarks = descendants(doc, "Placemark");
  return placemarks.map((placemark) => {
    const folders: string[] = [];
    for (let parent = placemark.parentElement; parent; parent = parent.parentElement) {
      if (parent.localName === "Folder") {
        const name = child(parent, "name")?.textContent?.trim();
        if (name) folders.unshift(name);
      }
    }
    const geometryElement = [...placemark.children].find((c) => GEOMETRIES.includes(c.localName));
    const geometry = geometryElement ? geometryOf(geometryElement) : null;
    const first = geometry?.coords[0];
    const data = new Map<string, string>();
    for (const item of descendants(placemark, "Data")) {
      const key = item.getAttribute("name") ?? "";
      if (key) data.set(key, child(item, "value")?.textContent?.trim() ?? "");
    }
    for (const item of descendants(placemark, "SimpleData")) {
      const key = item.getAttribute("name") ?? "";
      if (key) data.set(key, item.textContent?.trim() ?? "");
    }
    return {
      name: child(placemark, "name")?.textContent?.trim() ?? "",
      description: htmlToText(child(placemark, "description")?.textContent ?? ""),
      folder: folders.join(" / "),
      geometry: geometry?.type ?? "",
      latitude: first ? String(first[1]) : "",
      longitude: first ? String(first[0]) : "",
      altitude: first && first[2] !== null ? String(first[2]) : "",
      wkt: geometry?.wkt ?? "",
      data,
    };
  });
}

/** Places -> rows: optional columns only appear when some place uses them. */
export function placesToRows(places: KmlPlace[]): string[][] {
  const keys: string[] = [];
  for (const place of places)
    for (const key of place.data.keys()) if (!keys.includes(key)) keys.push(key);
  const has = (pick: (p: KmlPlace) => string) => places.some((place) => pick(place) !== "");
  const columns: [string, (p: KmlPlace) => string][] = [
    ["Name", (p) => p.name],
    ["Description", (p) => p.description],
    ["Latitude", (p) => p.latitude],
    ["Longitude", (p) => p.longitude],
  ];
  if (has((p) => p.altitude)) columns.push(["Altitude", (p) => p.altitude]);
  if (places.some((p) => p.geometry && p.geometry !== "Point")) {
    columns.push(["Geometry", (p) => p.geometry]);
    columns.push(["WKT", (p) => p.wkt]);
  }
  if (has((p) => p.folder)) columns.push(["Folder", (p) => p.folder]);
  for (const key of keys)
    if (!columns.some(([name]) => name === key)) columns.push([key, (p) => p.data.get(key) ?? ""]);
  return [
    columns.map(([name]) => name),
    ...places.map((place) => columns.map(([, pick]) => pick(place))),
  ];
}

// ---------------------------------------------------------------------------------------------
// CSV -> KML

export interface KmlColumns {
  name: number;
  description: number;
  latitude: number;
  longitude: number;
  /** One "lat, lon" column (Google Maps style) when there are no separate columns. */
  coordinates: number;
}

const norm = (header: string) =>
  header
    .trim()
    .toLowerCase()
    .replace(/[_\-.]+/g, " ");

/** Guesses which columns hold the name, description and coordinates (-1 when absent). */
export function guessKmlColumns(headers: string[]): KmlColumns {
  const names = headers.map(norm);
  const find = (pattern: RegExp, exclude: number[] = []) =>
    names.findIndex((name, i) => !exclude.includes(i) && pattern.test(name));
  const latitude = find(/^(lat|latitude|y|lat dd|gps lat(itude)?|point y)$|\blatitude\b/);
  const longitude = find(
    /^(lon|lng|long|longitude|x|lon dd|gps lon(gitude)?|point x)$|\blongitude\b/,
  );
  const coordinates =
    latitude < 0 || longitude < 0
      ? find(/^(coordinates?|coords|lat ?lo?ng|location|latlon|gps)$/)
      : -1;
  const used = [latitude, longitude, coordinates];
  const name = Math.max(find(/^(name|title|label|place|store|site|location name)$/, used), -1);
  const description = find(/^(description|desc|notes?|details|comment|address)$/, [...used, name]);
  return { name: name >= 0 ? name : -1, description, latitude, longitude, coordinates };
}

const escapeXml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Reads "40.7128", "40,7128" (comma decimal), "40.7128° N" or "-74.006 W". */
export function parseCoordinate(raw: string): number | null {
  let text = raw.trim().replace(/°/g, "");
  if (!text) return null;
  let sign = 1;
  if (/[sw]$/i.test(text)) sign = -1;
  text = text.replace(/\s*[nsew]$/i, "");
  if (/^-?\d+,\d+$/.test(text)) text = text.replace(",", ".");
  const value = Number(text);
  return Number.isFinite(value) ? value * sign : null;
}

export interface CsvToKmlResult {
  kml: string;
  placemarks: number;
  skipped: number[];
}

export function rowsToKml(
  header: string[],
  body: string[][],
  columns: KmlColumns,
  documentName: string,
): CsvToKmlResult {
  const special = new Set(
    [
      columns.name,
      columns.description,
      columns.latitude,
      columns.longitude,
      columns.coordinates,
    ].filter((i) => i >= 0),
  );
  const extra = header.map((name, i) => [name, i] as const).filter(([, i]) => !special.has(i));
  const placemarks: string[] = [];
  const skipped: number[] = [];
  body.forEach((row, index) => {
    let lat: number | null = null;
    let lon: number | null = null;
    if (columns.latitude >= 0 && columns.longitude >= 0) {
      lat = parseCoordinate(row[columns.latitude] ?? "");
      lon = parseCoordinate(row[columns.longitude] ?? "");
    } else if (columns.coordinates >= 0) {
      const parts = (row[columns.coordinates] ?? "").split(/[,;\s]+/).filter(Boolean);
      if (parts.length >= 2) {
        lat = parseCoordinate(parts[0]!);
        lon = parseCoordinate(parts[1]!);
      }
    }
    if (lat === null || lon === null || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
      if (row.some((cell) => cell.trim() !== "")) skipped.push(index + 2);
      return;
    }
    const name = columns.name >= 0 ? (row[columns.name] ?? "") : "";
    const description = columns.description >= 0 ? (row[columns.description] ?? "") : "";
    const data = extra
      .filter(([, i]) => (row[i] ?? "") !== "")
      .map(
        ([key, i]) =>
          `        <Data name="${escapeXml(key.trim() || `Column ${i + 1}`)}"><value>${escapeXml(row[i]!)}</value></Data>`,
      );
    placemarks.push(
      [
        "    <Placemark>",
        `      <name>${escapeXml(name)}</name>`,
        ...(description ? [`      <description>${escapeXml(description)}</description>`] : []),
        ...(data.length ? ["      <ExtendedData>", ...data, "      </ExtendedData>"] : []),
        `      <Point><coordinates>${lon},${lat}</coordinates></Point>`,
        "    </Placemark>",
      ].join("\n"),
    );
  });
  const kml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<kml xmlns="http://www.opengis.net/kml/2.2">',
    "  <Document>",
    `    <name>${escapeXml(documentName)}</name>`,
    ...placemarks,
    "  </Document>",
    "</kml>",
    "",
  ].join("\n");
  return { kml, placemarks: placemarks.length, skipped };
}
