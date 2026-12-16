/** Test-data CSV generator: seeded, so the same settings always give the same file. */

export type FieldType =
  | "rowNumber"
  | "uuid"
  | "firstName"
  | "lastName"
  | "fullName"
  | "email"
  | "phone"
  | "company"
  | "street"
  | "city"
  | "country"
  | "zip"
  | "date"
  | "datetime"
  | "integer"
  | "decimal"
  | "price"
  | "boolean"
  | "product"
  | "status"
  | "list"
  | "text"
  | "empty";

export interface FieldSpec {
  name: string;
  type: FieldType;
  /** Values for "list" (comma-separated) or the fixed value for "text". */
  value?: string;
}

export const FIELD_TYPES: { type: FieldType; label: string; example: string }[] = [
  { type: "rowNumber", label: "Row number", example: "1" },
  { type: "uuid", label: "UUID", example: "3f2a…" },
  { type: "firstName", label: "First name", example: "Ana" },
  { type: "lastName", label: "Last name", example: "Garcia" },
  { type: "fullName", label: "Full name", example: "Ana Garcia" },
  { type: "email", label: "Email", example: "ana.garcia@example.com" },
  { type: "phone", label: "Phone", example: "+1 555 013 2841" },
  { type: "company", label: "Company", example: "Northwind Labs" },
  { type: "street", label: "Street address", example: "42 Oak Street" },
  { type: "city", label: "City", example: "Boston" },
  { type: "country", label: "Country", example: "Spain" },
  { type: "zip", label: "ZIP code", example: "02139" },
  { type: "date", label: "Date (YYYY-MM-DD)", example: "2026-03-14" },
  { type: "datetime", label: "Date and time (ISO)", example: "2026-03-14T09:26:53Z" },
  { type: "integer", label: "Whole number (1-1000)", example: "417" },
  { type: "decimal", label: "Decimal (0-100)", example: "63.27" },
  { type: "price", label: "Price", example: "24.90" },
  { type: "boolean", label: "true / false", example: "true" },
  { type: "product", label: "Product", example: "Desk lamp" },
  { type: "status", label: "Status", example: "shipped" },
  { type: "list", label: "Pick from my list", example: "a, b, c" },
  { type: "text", label: "Same text in every row", example: "EUR" },
  { type: "empty", label: "Empty", example: "" },
];

const FIRST =
  "Ana Liam Sofia Noah Emma Lucas Mia Ethan Olivia Mateo Yuki Kenji Amara Omar Chloe Leo Priya Arjun Fatima Hugo Ines Jonas Lea Marco Nina Pablo Sara Tom Zoe Ivan".split(
    " ",
  );
const LAST =
  "Garcia Smith Muller Rossi Martin Silva Kim Tanaka Novak Johnson Brown Dubois Lopez Nguyen Patel Khan Costa Weber Moreau Jensen Kowalski Hansen Ortiz Reyes Walker Young Ali Sato Fischer Bianchi".split(
    " ",
  );
const COMPANY_A =
  "Northwind Blue Summit Bright Silver Green Polar Red Atlas Pioneer Harbor Cedar Nova Apex Quantum".split(
    " ",
  );
const COMPANY_B =
  "Labs Traders Systems Foods Logistics Studio Partners Health Energy Analytics Works Media".split(
    " ",
  );
const STREETS =
  "Oak Maple Pine Cedar Elm Lake Hill Park River Main Church Market Mill Station Garden".split(" ");
const STREET_TYPES = "Street Avenue Road Lane Drive Way".split(" ");
const CITIES =
  "Boston Madrid Osaka Berlin Lyon Toronto Austin Lisbon Milan Dublin Seattle Denver Porto Vienna Oslo Sydney Chicago Krakow Ghent Leeds".split(
    " ",
  );
const COUNTRIES = [
  "United States",
  "Spain",
  "Japan",
  "Germany",
  "France",
  "Canada",
  "Portugal",
  "Italy",
  "Ireland",
  "Austria",
  "Norway",
  "Australia",
  "Poland",
  "Belgium",
  "United Kingdom",
];
const PRODUCTS = [
  "Desk lamp",
  "Notebook",
  "Coffee mug",
  "Backpack",
  "USB-C cable",
  "Wireless mouse",
  "Water bottle",
  "Office chair",
  "Monitor stand",
  "Headphones",
  "Keyboard",
  "Plant pot",
  "Phone case",
  "Sticky notes",
  "Travel adapter",
];
const STATUSES = ["pending", "paid", "shipped", "delivered", "cancelled", "refunded"];

/** mulberry32: small, fast, good enough for test data. */
export function createRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DATE_START = Date.UTC(2020, 0, 1);
const DATE_SPAN = Date.UTC(2027, 0, 1) - DATE_START;

export class RowGenerator {
  private readonly random: () => number;
  private row = 0;
  private readonly lists: (string[] | null)[];

  constructor(
    private readonly fields: readonly FieldSpec[],
    seed: number,
  ) {
    this.random = createRandom(seed);
    this.lists = fields.map((f) =>
      f.type === "list"
        ? (f.value ?? "")
            .split(",")
            .map((v) => v.trim())
            .filter(Boolean)
        : null,
    );
  }

  private pick<T>(list: readonly T[]): T {
    return list[Math.floor(this.random() * list.length)]!;
  }

  private int(min: number, max: number): number {
    return min + Math.floor(this.random() * (max - min + 1));
  }

  private digits(count: number): string {
    let out = "";
    for (let i = 0; i < count; i++) out += this.int(0, 9);
    return out;
  }

  private uuid(): string {
    const hex = (n: number) => {
      let s = "";
      for (let i = 0; i < n; i++) s += this.int(0, 15).toString(16);
      return s;
    };
    return `${hex(8)}-${hex(4)}-4${hex(3)}-${"89ab"[this.int(0, 3)]}${hex(3)}-${hex(12)}`;
  }

  /** One row; first and last names are shared by the name and email columns of that row. */
  next(): string[] {
    this.row++;
    const first = this.pick(FIRST);
    const last = this.pick(LAST);
    return this.fields.map((field, i) => {
      switch (field.type) {
        case "rowNumber":
          return String(this.row);
        case "uuid":
          return this.uuid();
        case "firstName":
          return first;
        case "lastName":
          return last;
        case "fullName":
          return `${first} ${last}`;
        case "email":
          return `${first}.${last}${this.int(1, 99)}@example.com`.toLowerCase();
        case "phone":
          return `+1 555 ${this.digits(3)} ${this.digits(4)}`;
        case "company":
          return `${this.pick(COMPANY_A)} ${this.pick(COMPANY_B)}`;
        case "street":
          return `${this.int(1, 999)} ${this.pick(STREETS)} ${this.pick(STREET_TYPES)}`;
        case "city":
          return this.pick(CITIES);
        case "country":
          return this.pick(COUNTRIES);
        case "zip":
          return this.digits(5);
        case "date":
          return new Date(DATE_START + Math.floor(this.random() * DATE_SPAN))
            .toISOString()
            .slice(0, 10);
        case "datetime":
          return (
            new Date(DATE_START + Math.floor(this.random() * DATE_SPAN))
              .toISOString()
              .slice(0, 19) + "Z"
          );
        case "integer":
          return String(this.int(1, 1000));
        case "decimal":
          return (this.random() * 100).toFixed(2);
        case "price":
          return (this.int(100, 50_000) / 100).toFixed(2);
        case "boolean":
          return this.random() < 0.5 ? "true" : "false";
        case "product":
          return this.pick(PRODUCTS);
        case "status":
          return this.pick(STATUSES);
        case "list": {
          const list = this.lists[i]!;
          return list.length > 0 ? this.pick(list) : "";
        }
        case "text":
          return field.value ?? "";
        default:
          return "";
      }
    });
  }
}

export const DEFAULT_FIELDS: FieldSpec[] = [
  { name: "id", type: "rowNumber" },
  { name: "name", type: "fullName" },
  { name: "email", type: "email" },
  { name: "city", type: "city" },
  { name: "signup_date", type: "date" },
  { name: "amount", type: "price" },
];

export const MAX_GENERATED_ROWS = 1_000_000;
