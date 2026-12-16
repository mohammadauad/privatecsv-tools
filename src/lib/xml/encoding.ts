/**
 * Determines the text encoding of an XML document from its first bytes: a UTF-16 byte order mark,
 * then the encoding declared in `<?xml ... encoding="..."?>`, defaulting to UTF-8. Returns a label
 * understood by TextDecoder.
 */
export function detectXmlEncoding(head: Uint8Array): string {
  if (head[0] === 0xff && head[1] === 0xfe) return "utf-16le";
  if (head[0] === 0xfe && head[1] === 0xff) return "utf-16be";

  const ascii = String.fromCharCode(...head.subarray(0, 256));
  const declared =
    /^(?:\uFEFF|\u00EF\u00BB\u00BF)?\s*<\?xml[^>]*\bencoding\s*=\s*["']([A-Za-z0-9._-]+)["']/.exec(
      ascii,
    )?.[1];
  if (!declared) return "utf-8";

  try {
    return new TextDecoder(declared).encoding;
  } catch {
    return "utf-8";
  }
}
