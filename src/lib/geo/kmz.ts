import { unzipSync } from "fflate";

/**
 * Reads the KML document inside a KMZ (a ZIP archive). Google Earth stores it as doc.kml at the
 * root; otherwise the first .kml file found is used. Images and other files are ignored.
 */
export function kmzToKml(bytes: Uint8Array): { kml: string; name: string } {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, { filter: (file) => /\.kml$/i.test(file.name) });
  } catch {
    throw new Error("This file is not a valid KMZ (ZIP) archive.");
  }
  const names = Object.keys(files).sort((a, b) => {
    const rank = (n: string) => (/^doc\.kml$/i.test(n) ? 0 : n.includes("/") ? 2 : 1);
    return rank(a) - rank(b) || a.localeCompare(b);
  });
  const name = names[0];
  if (!name) throw new Error("No KML document found inside this KMZ file.");
  return { kml: new TextDecoder("utf-8").decode(files[name]), name };
}
