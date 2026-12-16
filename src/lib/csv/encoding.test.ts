import { describe, expect, it } from "vitest";
import { decodeCsv, decodeForRepair, detectCsvEncoding } from "./encoding";

/** "Café;Zoë\n" as Windows-1252. */
const cp1252 = new Uint8Array([0x43, 0x61, 0x66, 0xe9, 0x3b, 0x5a, 0x6f, 0xeb, 0x0a]);
const utf8 = new TextEncoder().encode("Café;Zoë\n");

describe("detectCsvEncoding", () => {
  it("reads plain ASCII and valid UTF-8 as UTF-8", () => {
    expect(detectCsvEncoding(new TextEncoder().encode("a,b\n1,2\n"), false)).toBe("utf-8");
    expect(detectCsvEncoding(utf8, false)).toBe("utf-8");
  });

  it("falls back to Windows-1252 when the bytes are not UTF-8", () => {
    expect(detectCsvEncoding(cp1252, false)).toBe("windows-1252");
  });

  it("tolerates a UTF-8 character cut at the end of a truncated sample", () => {
    const cut = utf8.slice(0, 4); // "Caf" + first byte of é
    expect(detectCsvEncoding(cut, true)).toBe("utf-8");
    expect(detectCsvEncoding(cut, false)).toBe("windows-1252");
  });

  it("recognises UTF-16 byte order marks", () => {
    expect(detectCsvEncoding(new Uint8Array([0xff, 0xfe, 0x61, 0x00]), false)).toBe("utf-16le");
    expect(detectCsvEncoding(new Uint8Array([0xfe, 0xff, 0x00, 0x61]), false)).toBe("utf-16be");
  });
});

describe("decodeCsv", () => {
  it("decodes Windows-1252 accents", () => {
    expect(decodeCsv(cp1252, "windows-1252")).toBe("Café;Zoë\n");
  });

  it("drops a byte order mark", () => {
    const withBom = new Uint8Array([0xef, 0xbb, 0xbf, ...utf8]);
    expect(decodeCsv(withBom, "utf-8")).toBe("Café;Zoë\n");
  });
});

describe("decodeForRepair", () => {
  const utf8 = (text: string) => new TextEncoder().encode(text);

  it("keeps valid UTF-8 and drops the BOM", () => {
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...utf8("García")]);
    expect(decodeForRepair(bytes)).toEqual({ text: "García", encoding: "utf-8" });
  });

  it("reads a file with no multi-byte UTF-8 as Windows-1252", () => {
    const bytes = new Uint8Array([0x47, 0x61, 0x72, 0x63, 0xed, 0x61, 0x20, 0x80]);
    expect(decodeForRepair(bytes)).toEqual({ text: "García €", encoding: "windows-1252" });
  });

  it("reads stray bytes as Windows-1252 in an otherwise UTF-8 file", () => {
    const bytes = new Uint8Array([...utf8("Zoë,"), 0x4d, 0xfc, 0x6c, 0x6c, 0x65, 0x72]);
    expect(decodeForRepair(bytes)).toEqual({ text: "Zoë,Müller", encoding: "mixed" });
  });
});
