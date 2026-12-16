import { describe, expect, it } from "vitest";
import { detectXmlEncoding } from "./encoding";

const bytes = (text: string) => new TextEncoder().encode(text);

describe("detectXmlEncoding", () => {
  it("defaults to UTF-8", () => {
    expect(detectXmlEncoding(bytes("<root/>"))).toBe("utf-8");
    expect(detectXmlEncoding(bytes('<?xml version="1.0"?><root/>'))).toBe("utf-8");
  });

  it("reads the encoding declaration", () => {
    expect(detectXmlEncoding(bytes("<?xml version='1.0' encoding='ISO-8859-1'?><r/>"))).toBe(
      "windows-1252",
    );
    expect(detectXmlEncoding(bytes('\uFEFF<?xml version="1.0" encoding="UTF-8"?><r/>'))).toBe(
      "utf-8",
    );
  });

  it("detects UTF-16 byte order marks", () => {
    expect(detectXmlEncoding(new Uint8Array([0xff, 0xfe, 0x3c, 0x00]))).toBe("utf-16le");
    expect(detectXmlEncoding(new Uint8Array([0xfe, 0xff, 0x00, 0x3c]))).toBe("utf-16be");
  });

  it("falls back to UTF-8 for unknown labels", () => {
    expect(detectXmlEncoding(bytes('<?xml version="1.0" encoding="x-unknown"?><r/>'))).toBe(
      "utf-8",
    );
  });
});
