/**
 * vCard (.vcf) reading and writing for versions 2.1, 3.0 and 4.0 (RFC 2426, RFC 6350), as
 * exported by iPhone, Android, Google Contacts and Outlook.
 */

export interface Labeled {
  /** Lower-case label such as "mobile", "work" or "home"; empty when the file gives none. */
  label: string;
  value: string;
}

export interface Address {
  label: string;
  poBox: string;
  extended: string;
  street: string;
  city: string;
  region: string;
  postalCode: string;
  country: string;
}

export interface Contact {
  fullName: string;
  prefix: string;
  given: string;
  middle: string;
  family: string;
  suffix: string;
  nickname: string;
  organization: string;
  department: string;
  title: string;
  birthday: string;
  note: string;
  categories: string;
  emails: Labeled[];
  phones: Labeled[];
  addresses: Address[];
  urls: Labeled[];
}

export function emptyContact(): Contact {
  return {
    fullName: "",
    prefix: "",
    given: "",
    middle: "",
    family: "",
    suffix: "",
    nickname: "",
    organization: "",
    department: "",
    title: "",
    birthday: "",
    note: "",
    categories: "",
    emails: [],
    phones: [],
    addresses: [],
    urls: [],
  };
}

export interface ParseResult {
  contacts: Contact[];
  /** Contacts whose photo was left out (CSV has no place for images). */
  photos: number;
}

interface Property {
  name: string;
  params: Map<string, string[]>;
  value: string;
}

/** Labels that only describe the kind of value, not where it belongs. */
const IGNORED_TYPES = new Set([
  "internet",
  "voice",
  "pref",
  "x400",
  "msg",
  "intl",
  "postal",
  "parcel",
  "dom",
]);
const TYPE_LABELS: Record<string, string> = {
  cell: "mobile",
  iphone: "mobile",
  fax: "fax",
  pager: "pager",
  home: "home",
  work: "work",
  main: "main",
  other: "other",
};

/** Splits on `separator` except where it is escaped with a backslash. */
function splitEscaped(value: string, separator: string): string[] {
  const parts: string[] = [];
  let current = "";
  for (let i = 0; i < value.length; i++) {
    const char = value[i]!;
    if (char === "\\" && i + 1 < value.length) {
      current += char + value[i + 1];
      i++;
    } else if (char === separator) {
      parts.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  parts.push(current);
  return parts;
}

function unescapeValue(value: string): string {
  return value.replace(/\\([nN,;:\\])/g, (_, char: string) =>
    char === "n" || char === "N" ? "\n" : char,
  );
}

function decodeQuotedPrintable(value: string, charset: string): string {
  const bytes: number[] = [];
  for (let i = 0; i < value.length; i++) {
    const char = value[i]!;
    if (char === "=" && /^[0-9A-Fa-f]{2}$/.test(value.slice(i + 1, i + 3))) {
      bytes.push(parseInt(value.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      bytes.push(char.charCodeAt(0) & 0xff);
    }
  }
  try {
    return new TextDecoder(charset).decode(new Uint8Array(bytes));
  } catch {
    return new TextDecoder("utf-8").decode(new Uint8Array(bytes));
  }
}

/**
 * Joins folded lines (a line starting with a space or tab continues the previous one) and
 * vCard 2.1 quoted-printable soft breaks (a line ending with "=").
 */
function logicalLines(text: string): string[] {
  const raw = text.replace(/^\uFEFF/, "").split(/\r\n|\r|\n/);
  const lines: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    let line = raw[i]!;
    if ((line.startsWith(" ") || line.startsWith("\t")) && lines.length > 0) {
      lines[lines.length - 1] += line.slice(1);
      continue;
    }
    // Quoted-printable values continue while the line ends with a soft break.
    if (/;\s*ENCODING=QUOTED-PRINTABLE|;\s*QUOTED-PRINTABLE/i.test(line.split(":")[0] ?? "")) {
      while (line.endsWith("=") && i + 1 < raw.length) {
        // A soft break joins the next line as is: leading spaces there are content.
        line = line.slice(0, -1) + raw[++i]!;
      }
    }
    lines.push(line);
  }
  return lines;
}

function parseProperty(line: string): Property | null {
  // The value starts at the first colon that is not inside a quoted parameter.
  let colon = -1;
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '"') quoted = !quoted;
    else if (line[i] === ":" && !quoted) {
      colon = i;
      break;
    }
  }
  if (colon <= 0) return null;
  const [rawName, ...rawParams] = line.slice(0, colon).split(";");
  const name = rawName!.replace(/^.*\./, "").toUpperCase(); // drop "item1." groups
  const params = new Map<string, string[]>();
  for (const param of rawParams) {
    const eq = param.indexOf("=");
    // vCard 2.1 allows bare parameters such as ";WORK;VOICE".
    const key = eq === -1 ? "TYPE" : param.slice(0, eq).toUpperCase();
    const raw = eq === -1 ? param : param.slice(eq + 1);
    const values = raw
      .split(",")
      .map((v) => v.replace(/^"|"$/g, "").trim())
      .filter(Boolean);
    params.set(key, [...(params.get(key) ?? []), ...values]);
  }
  let value = line.slice(colon + 1);
  const encoding = params.get("ENCODING")?.[0]?.toUpperCase();
  const bareQp = params.get("TYPE")?.some((t) => t.toUpperCase() === "QUOTED-PRINTABLE");
  if (encoding === "QUOTED-PRINTABLE" || bareQp) {
    value = decodeQuotedPrintable(value, params.get("CHARSET")?.[0] ?? "utf-8");
  }
  return { name, params, value };
}

function labelOf(property: Property, labels: Map<string, string>, group: string): string {
  const custom = labels.get(group);
  if (custom) return custom;
  const types = (property.params.get("TYPE") ?? [])
    .flatMap((t) => t.split(","))
    .map((t) => t.toLowerCase())
    .filter((t) => !IGNORED_TYPES.has(t) && t !== "quoted-printable" && !t.startsWith("charset"));
  if (types.includes("cell") || types.includes("iphone")) return "mobile";
  if (types.includes("fax")) return types.includes("home") ? "home fax" : "work fax";
  const known = types.map((t) => TYPE_LABELS[t]).find(Boolean);
  return known ?? types[0] ?? "";
}

function components(value: string, count: number): string[] {
  const parts = splitEscaped(value, ";").map(unescapeValue);
  return Array.from({ length: count }, (_, i) => parts[i]?.trim() ?? "");
}

/** Reads every BEGIN:VCARD ... END:VCARD block of a .vcf file. */
export function parseVcf(text: string): ParseResult {
  const contacts: Contact[] = [];
  let photos = 0;
  let current: Contact | null = null;
  let hasPhoto = false;
  let groupLabels = new Map<string, string>();
  let pending: { property: Property; group: string }[] = [];

  const finish = () => {
    if (!current) return;
    for (const { property, group } of pending) addProperty(current, property, groupLabels, group);
    if (!current.fullName) {
      current.fullName = [
        current.prefix,
        current.given,
        current.middle,
        current.family,
        current.suffix,
      ]
        .filter(Boolean)
        .join(" ");
    }
    if (!current.fullName) current.fullName = current.organization;
    contacts.push(current);
    if (hasPhoto) photos++;
  };

  for (const line of logicalLines(text)) {
    if (/^BEGIN:VCARD\s*$/i.test(line)) {
      current = emptyContact();
      hasPhoto = false;
      groupLabels = new Map();
      pending = [];
      continue;
    }
    if (/^END:VCARD\s*$/i.test(line)) {
      finish();
      current = null;
      continue;
    }
    if (!current) continue;
    const property = parseProperty(line);
    if (!property) continue;
    const group = /^([^.;:]+)\./.exec(line)?.[1]?.toLowerCase() ?? "";
    if (property.name === "PHOTO" || property.name === "LOGO") {
      hasPhoto = true;
    } else if (property.name === "X-ABLABEL" && group) {
      // Apple stores custom labels in a grouped property: item1.X-ABLabel:_$!<Mobile>!$_
      groupLabels.set(
        group,
        unescapeValue(property.value)
          .replace(/^_\$!<(.*)>!\$_$/, "$1")
          .toLowerCase(),
      );
    } else {
      // Applied at END:VCARD, once every group label is known.
      pending.push({ property, group });
    }
  }
  return { contacts, photos };
}

function addProperty(
  contact: Contact,
  property: Property,
  labels: Map<string, string>,
  group: string,
): void {
  const text = () => unescapeValue(property.value).trim();
  switch (property.name) {
    case "FN":
      contact.fullName = text();
      break;
    case "N": {
      const [family, given, middle, prefix, suffix] = components(property.value, 5);
      Object.assign(contact, { family, given, middle, prefix, suffix });
      break;
    }
    case "NICKNAME":
      contact.nickname = text();
      break;
    case "ORG": {
      const [organization, department] = components(property.value, 2);
      Object.assign(contact, { organization, department });
      break;
    }
    case "TITLE":
      contact.title = text();
      break;
    case "BDAY":
      contact.birthday = text();
      break;
    case "NOTE":
      contact.note = contact.note ? `${contact.note}\n${text()}` : text();
      break;
    case "CATEGORIES":
      contact.categories = splitEscaped(property.value, ",").map(unescapeValue).join(", ");
      break;
    case "EMAIL":
      if (text()) contact.emails.push({ label: labelOf(property, labels, group), value: text() });
      break;
    case "TEL":
      if (text())
        contact.phones.push({
          label: labelOf(property, labels, group),
          value: text().replace(/^tel:/i, ""),
        });
      break;
    case "URL":
      if (text()) contact.urls.push({ label: labelOf(property, labels, group), value: text() });
      break;
    case "ADR": {
      const [poBox, extended, street, city, region, postalCode, country] = components(
        property.value,
        7,
      );
      if ([poBox, extended, street, city, region, postalCode, country].some(Boolean)) {
        contact.addresses.push({
          label: labelOf(property, labels, group),
          poBox: poBox!,
          extended: extended!,
          street: street!,
          city: city!,
          region: region!,
          postalCode: postalCode!,
          country: country!,
        });
      }
      break;
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Writing

function escapeValue(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/([,;])/g, "\\$1");
}

/** Folds lines longer than 75 octets, as the vCard specifications require. */
function fold(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let current = "";
  let size = 0;
  for (const char of line) {
    const charSize = encoder.encode(char).length;
    if (size + charSize > (parts.length === 0 ? 75 : 74)) {
      parts.push(current);
      current = "";
      size = 0;
    }
    current += char;
    size += charSize;
  }
  parts.push(current);
  return parts.join("\r\n ");
}

const VCARD_TYPES: Record<string, string> = {
  mobile: "CELL",
  cell: "CELL",
  home: "HOME",
  work: "WORK",
  fax: "FAX",
  "work fax": "WORK,FAX",
  "home fax": "HOME,FAX",
  pager: "PAGER",
  main: "MAIN",
  other: "OTHER",
};

function typeParam(label: string, version: "3.0" | "4.0", extra = ""): string {
  const known = VCARD_TYPES[label.trim().toLowerCase()];
  const types = [extra, known ?? ""].filter(Boolean).join(",");
  if (!types) return "";
  return version === "4.0" ? `;TYPE=${types.toLowerCase()}` : `;TYPE=${types}`;
}

export function serializeContact(contact: Contact, version: "3.0" | "4.0"): string {
  const lines = ["BEGIN:VCARD", `VERSION:${version}`];
  const fullName =
    contact.fullName ||
    [contact.prefix, contact.given, contact.middle, contact.family, contact.suffix]
      .filter(Boolean)
      .join(" ") ||
    contact.organization ||
    contact.emails[0]?.value ||
    contact.phones[0]?.value ||
    "Unnamed";
  lines.push(
    `N:${[contact.family, contact.given, contact.middle, contact.prefix, contact.suffix].map(escapeValue).join(";")}`,
  );
  lines.push(`FN:${escapeValue(fullName)}`);
  if (contact.nickname) lines.push(`NICKNAME:${escapeValue(contact.nickname)}`);
  if (contact.organization || contact.department) {
    lines.push(
      `ORG:${escapeValue(contact.organization)}${contact.department ? `;${escapeValue(contact.department)}` : ""}`,
    );
  }
  if (contact.title) lines.push(`TITLE:${escapeValue(contact.title)}`);
  for (const email of contact.emails) {
    lines.push(
      `EMAIL${typeParam(email.label, version, version === "3.0" ? "INTERNET" : "")}:${escapeValue(email.value)}`,
    );
  }
  for (const phone of contact.phones) {
    lines.push(`TEL${typeParam(phone.label, version)}:${escapeValue(phone.value)}`);
  }
  for (const address of contact.addresses) {
    const parts = [
      address.poBox,
      address.extended,
      address.street,
      address.city,
      address.region,
      address.postalCode,
      address.country,
    ];
    lines.push(`ADR${typeParam(address.label, version)}:${parts.map(escapeValue).join(";")}`);
  }
  for (const url of contact.urls) lines.push(`URL${typeParam(url.label, version)}:${url.value}`);
  if (contact.birthday) lines.push(`BDAY:${escapeValue(contact.birthday)}`);
  if (contact.categories) {
    lines.push(
      `CATEGORIES:${contact.categories
        .split(/\s*,\s*/)
        .filter(Boolean)
        .map(escapeValue)
        .join(",")}`,
    );
  }
  if (contact.note) lines.push(`NOTE:${escapeValue(contact.note)}`);
  lines.push("END:VCARD");
  return lines.map(fold).join("\r\n");
}

export function serializeVcf(contacts: Contact[], version: "3.0" | "4.0"): string {
  return contacts.map((contact) => serializeContact(contact, version)).join("\r\n") + "\r\n";
}
