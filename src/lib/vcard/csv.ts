import { emptyContact, type Address, type Contact, type Labeled } from "./vcard";

// ---------------------------------------------------------------------------------------------
// Contacts -> CSV, with the column names of a Google Contacts export, which Google imports back
// and Excel reads as plain columns.

function capitalize(label: string): string {
  return label ? label[0]!.toUpperCase() + label.slice(1) : "";
}

function formatAddress(address: Address): string {
  return [
    address.street,
    address.extended,
    address.poBox,
    [address.postalCode, address.city].filter(Boolean).join(" "),
    address.region,
    address.country,
  ]
    .filter(Boolean)
    .join("\n");
}

export function contactsToRows(contacts: Contact[]): string[][] {
  const max = (pick: (c: Contact) => unknown[]) =>
    contacts.reduce((n, c) => Math.max(n, pick(c).length), 0);
  const emails = max((c) => c.emails);
  const phones = max((c) => c.phones);
  const addresses = max((c) => c.addresses);
  const urls = max((c) => c.urls);
  const numbered = (count: number, name: string, parts: string[]) =>
    Array.from({ length: count }, (_, i) =>
      parts.map((part) => `${name} ${i + 1} - ${part}`),
    ).flat();
  const addressParts = [
    "Label",
    "Formatted",
    "Street",
    "City",
    "PO Box",
    "Region",
    "Postal Code",
    "Country",
    "Extended Address",
  ];

  const header = [
    "Full Name",
    "First Name",
    "Middle Name",
    "Last Name",
    "Name Prefix",
    "Name Suffix",
    "Nickname",
    "Organization Name",
    "Organization Title",
    "Organization Department",
    "Birthday",
    "Notes",
    "Labels",
    ...numbered(emails, "E-mail", ["Label", "Value"]),
    ...numbered(phones, "Phone", ["Label", "Value"]),
    ...numbered(addresses, "Address", addressParts),
    ...numbered(urls, "Website", ["Label", "Value"]),
  ];

  const pairs = (items: Labeled[], count: number) =>
    Array.from({ length: count }, (_, i) => [
      capitalize(items[i]?.label ?? ""),
      items[i]?.value ?? "",
    ]).flat();

  const rows = contacts.map((c) => [
    c.fullName,
    c.given,
    c.middle,
    c.family,
    c.prefix,
    c.suffix,
    c.nickname,
    c.organization,
    c.title,
    c.department,
    c.birthday,
    c.note,
    c.categories,
    ...pairs(c.emails, emails),
    ...pairs(c.phones, phones),
    ...Array.from({ length: addresses }, (_, i) => {
      const a = c.addresses[i];
      return a
        ? [
            capitalize(a.label),
            formatAddress(a),
            a.street,
            a.city,
            a.poBox,
            a.region,
            a.postalCode,
            a.country,
            a.extended,
          ]
        : Array<string>(addressParts.length).fill("");
    }).flat(),
    ...pairs(c.urls, urls),
  ]);
  return [header, ...rows];
}

// ---------------------------------------------------------------------------------------------
// CSV -> contacts: each column is mapped to a vCard field, guessed from its header.

export const FIELDS = {
  ignore: "Do not import",
  fullName: "Full name",
  given: "First name",
  middle: "Middle name",
  family: "Last name",
  prefix: "Name prefix",
  suffix: "Name suffix",
  nickname: "Nickname",
  organization: "Company",
  department: "Department",
  title: "Job title",
  email: "Email",
  phone: "Phone",
  street: "Street",
  city: "City",
  region: "State / region",
  postalCode: "Postal code",
  country: "Country",
  poBox: "PO box",
  extended: "Address line 2",
  url: "Website",
  birthday: "Birthday",
  note: "Notes",
  categories: "Labels / groups",
  label: "Label of the matching email, phone or address",
} as const;

export type Field = keyof typeof FIELDS;

export interface ColumnMapping {
  field: Field;
  /** Label for emails, phones, websites and addresses: "mobile", "work", "home"... */
  label: string;
  /** Groups the columns of one email, phone or address ("1", "2", or a label like "home"). */
  slot: string;
  /** For "label" columns: which kind of item they label. */
  labels?: "email" | "phone" | "address" | "url";
}

const ADDRESS_PARTS: Partial<Record<string, Field>> = {
  street: "street",
  city: "city",
  "po box": "poBox",
  region: "region",
  "postal code": "postalCode",
  country: "country",
  "extended address": "extended",
  formatted: "street",
};

function labelFromWords(header: string): string {
  if (/\b(mobile|cell|cellular|portable|handy)\b/.test(header)) return "mobile";
  if (/\bfax\b/.test(header)) return /\bhome\b/.test(header) ? "home fax" : "work fax";
  if (/\b(work|business|office|company)\b/.test(header)) return "work";
  if (/\b(home|personal|private)\b/.test(header)) return "home";
  if (/\bother\b/.test(header)) return "other";
  if (/\bpager\b/.test(header)) return "pager";
  return "";
}

/** Guesses the vCard field of a CSV column from its header (Google, Outlook or free-form). */
export function guessMapping(rawHeader: string): ColumnMapping {
  const header = rawHeader
    .replace(/^﻿/, "")
    .trim()
    .toLowerCase()
    .replace(/[_]+/g, " ")
    .replace(/\s+/g, " ");
  const none = (field: Field, label = "", slot = ""): ColumnMapping => ({ field, label, slot });

  // Google Contacts: "E-mail 1 - Value", "Phone 2 - Label", "Address 1 - City", "Website 1 - Value".
  const google = /^(e-?mail|phone|address|website) (\d+) - (.+)$/.exec(header);
  if (google) {
    const [, kind, slot, part] = google as unknown as [string, string, string, string];
    const items = {
      "e-mail": "email",
      email: "email",
      phone: "phone",
      address: "address",
      website: "url",
    } as const;
    const item = items[kind as keyof typeof items];
    if (part === "label") return { field: "label", label: "", slot, labels: item };
    if (item === "address") {
      const field = ADDRESS_PARTS[part];
      return field && part !== "formatted" ? none(field, "", slot) : none("ignore");
    }
    if (part === "value") return none(item === "url" ? "url" : item, "", slot);
    return none("ignore");
  }

  const label = labelFromWords(header);
  const exact: Record<string, Field> = {
    name: "fullName",
    "full name": "fullName",
    "display name": "fullName",
    "contact name": "fullName",
    "first name": "given",
    "given name": "given",
    firstname: "given",
    first: "given",
    prénom: "given",
    prenom: "given",
    "middle name": "middle",
    "additional name": "middle",
    "last name": "family",
    "family name": "family",
    lastname: "family",
    surname: "family",
    last: "family",
    nom: "family",
    title: "title",
    "name prefix": "prefix",
    prefix: "prefix",
    salutation: "prefix",
    "name suffix": "suffix",
    suffix: "suffix",
    nickname: "nickname",
    company: "organization",
    organization: "organization",
    organisation: "organization",
    "organization name": "organization",
    "company name": "organization",
    "organization title": "title",
    "job title": "title",
    position: "title",
    role: "title",
    department: "department",
    "organization department": "department",
    birthday: "birthday",
    "date of birth": "birthday",
    dob: "birthday",
    notes: "note",
    note: "note",
    comments: "note",
    labels: "categories",
    "group membership": "categories",
    categories: "categories",
    groups: "categories",
  };
  const direct = exact[header];
  // "Title" alone means a job title in most exports, except Outlook where it is the name prefix.
  if (direct) return none(direct);

  const number = /\b(\d+)\b/.exec(header)?.[1] ?? "";
  if (/e-?mail|courriel/.test(header)) return none("email", label, number || label || "1");
  if (/phone|tel\b|telephone|téléphone|mobile|cell|fax|pager/.test(header)) {
    return none("phone", label, number || label || "1");
  }
  if (/web ?site|web page|url|homepage/.test(header))
    return none("url", label, number || label || "1");

  const addressPart: [RegExp, Field][] = [
    [/street|address line 1|address 1$|^address$|adresse/, "street"],
    [/address line 2|address 2$|extended/, "extended"],
    [/p\.?o\.? box/, "poBox"],
    [/city|town|locality|ville/, "city"],
    [/state|province|region|county/, "region"],
    [/postal|zip|post code|postcode|code postal/, "postalCode"],
    [/country|pays/, "country"],
  ];
  for (const [pattern, field] of addressPart) {
    if (pattern.test(header)) return none(field, label, label || number || "1");
  }
  return none("ignore");
}

function splitMulti(value: string): string[] {
  // Google joins several values of one field with " ::: ".
  return value
    .split(" ::: ")
    .map((v) => v.trim())
    .filter(Boolean);
}

/** Builds one contact from a CSV row; returns null when the row holds nothing usable. */
export function rowToContact(row: string[], mappings: ColumnMapping[]): Contact | null {
  const contact = emptyContact();
  const items = {
    email: new Map<string, Labeled[]>(),
    phone: new Map<string, Labeled[]>(),
    url: new Map<string, Labeled[]>(),
    address: new Map<string, Address>(),
  };
  const labels = new Map<string, string>();

  mappings.forEach((mapping, i) => {
    const value = (row[i] ?? "").trim();
    if (!value || mapping.field === "ignore") return;
    switch (mapping.field) {
      case "label":
        labels.set(`${mapping.labels}:${mapping.slot}`, value.replace(/^\*\s*/, "").toLowerCase());
        break;
      case "email":
      case "phone":
      case "url": {
        const list = items[mapping.field].get(mapping.slot) ?? [];
        for (const v of splitMulti(value)) list.push({ label: mapping.label, value: v });
        items[mapping.field].set(mapping.slot, list);
        break;
      }
      case "street":
      case "city":
      case "region":
      case "postalCode":
      case "country":
      case "poBox":
      case "extended": {
        const address = items.address.get(mapping.slot) ?? {
          label: mapping.label,
          poBox: "",
          extended: "",
          street: "",
          city: "",
          region: "",
          postalCode: "",
          country: "",
        };
        address[mapping.field] = address[mapping.field]
          ? `${address[mapping.field]} ${value}`
          : value;
        items.address.set(mapping.slot, address);
        break;
      }
      default:
        contact[mapping.field] = contact[mapping.field]
          ? `${contact[mapping.field]} ${value}`
          : value;
    }
  });

  const labelled = (kind: "email" | "phone" | "url" | "address", slot: string, label: string) =>
    labels.get(`${kind}:${slot}`) ?? label;
  for (const kind of ["email", "phone", "url"] as const) {
    contact[kind === "email" ? "emails" : kind === "phone" ? "phones" : "urls"] = [
      ...items[kind],
    ].flatMap(([slot, list]) =>
      list.map((item) => ({ ...item, label: labelled(kind, slot, item.label) })),
    );
  }
  contact.addresses = [...items.address].map(([slot, address]) => ({
    ...address,
    label: labelled("address", slot, address.label),
  }));
  contact.categories = contact.categories
    .split(" ::: ")
    .map((c) => c.replace(/^\*\s*/, "").trim())
    .filter((c) => c && c.toLowerCase() !== "mycontacts")
    .join(", ");

  const hasContent =
    contact.fullName ||
    contact.given ||
    contact.family ||
    contact.organization ||
    contact.emails.length > 0 ||
    contact.phones.length > 0;
  return hasContent ? contact : null;
}
