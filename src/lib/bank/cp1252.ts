/**
 * Windows-1252 encoder. QuickBooks reads .qbo (OFX 1.02, CHARSET:1252) and .iif files as ANSI,
 * so accented payees must be written as single bytes, not UTF-8.
 */
const SPECIAL: Record<string, number> = {
  "€": 0x80,
  "‚": 0x82,
  ƒ: 0x83,
  "„": 0x84,
  "…": 0x85,
  "†": 0x86,
  "‡": 0x87,
  ˆ: 0x88,
  "‰": 0x89,
  Š: 0x8a,
  "‹": 0x8b,
  Œ: 0x8c,
  Ž: 0x8e,
  "‘": 0x91,
  "’": 0x92,
  "“": 0x93,
  "”": 0x94,
  "•": 0x95,
  "–": 0x96,
  "—": 0x97,
  "˜": 0x98,
  "™": 0x99,
  š: 0x9a,
  "›": 0x9b,
  œ: 0x9c,
  ž: 0x9e,
  Ÿ: 0x9f,
};

/** Characters Windows-1252 cannot hold: accents are dropped, anything else becomes "?". */
const LETTERS: Record<string, string> = { Ł: "L", ł: "l", Đ: "D", đ: "d", ı: "i", Ħ: "H", ħ: "h" };

function fallback(char: string): number[] {
  if (char in LETTERS) return [LETTERS[char]!.charCodeAt(0)];
  const stripped = char.normalize("NFD").replace(/[̀-ͯ]/g, "");
  if (stripped && stripped !== char && [...stripped].every((c) => c.charCodeAt(0) < 0x80))
    return [...stripped].map((c) => c.charCodeAt(0));
  return [0x3f];
}

export function encodeWindows1252(text: string): Uint8Array<ArrayBuffer> {
  const bytes: number[] = [];
  for (const char of text) {
    const code = char.codePointAt(0)!;
    if (code < 0x80 || (code >= 0xa0 && code <= 0xff)) bytes.push(code);
    else if (char in SPECIAL) bytes.push(SPECIAL[char]!);
    else bytes.push(...fallback(char));
  }
  return new Uint8Array(bytes);
}
