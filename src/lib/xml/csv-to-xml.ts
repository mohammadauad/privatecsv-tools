// Characters not allowed in XML 1.0 documents (C0 controls other than tab, LF and CR).
const INVALID_XML_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g;

export function escapeXml(value: string): string {
  return value
    .replace(INVALID_XML_CHARS, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * Turns an arbitrary header into a valid, unique XML element name: invalid characters become "_",
 * names that cannot start an element get a "_" prefix, and duplicates get a numeric suffix.
 */
export function toXmlNames(headers: string[]): string[] {
  const used = new Set<string>();
  return headers.map((header, i) => {
    let name = header
      .replace(/^\uFEFF/, "")
      .trim()
      .replace(/[^\p{L}\p{N}_.-]+/gu, "_")
      .replace(/_{2,}/g, "_")
      .replace(/(.)_$/u, "$1");
    if (name === "") name = `column${i + 1}`;
    if (!/^[\p{L}_]/u.test(name) || /^xml/i.test(name)) name = `_${name}`;

    let unique = name;
    for (let n = 2; used.has(unique); n += 1) unique = `${name}_${n}`;
    used.add(unique);
    return unique;
  });
}

export interface XmlWriterOptions {
  rootName: string;
  rowName: string;
}

export function xmlHeader({ rootName }: XmlWriterOptions): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<${rootName}>\n`;
}

export function xmlFooter({ rootName }: XmlWriterOptions): string {
  return `</${rootName}>\n`;
}

/** Serializes one CSV row. Cells beyond the known columns are dropped by the caller's choice. */
export function rowToXml(names: string[], row: string[], { rowName }: XmlWriterOptions): string {
  let xml = `  <${rowName}>\n`;
  names.forEach((name, i) => {
    const value = row[i] ?? "";
    xml += value === "" ? `    <${name}/>\n` : `    <${name}>${escapeXml(value)}</${name}>\n`;
  });
  return `${xml}  </${rowName}>\n`;
}

export function isValidXmlName(name: string): boolean {
  return /^[\p{L}_][\p{L}\p{N}_.-]*$/u.test(name) && !/^xml/i.test(name);
}
