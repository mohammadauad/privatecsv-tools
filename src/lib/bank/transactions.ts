/**
 * Bank statement CSV -> transactions: column detection, dates and amounts as banks write them.
 * Shared by the CSV to QBO/OFX and CSV to IIF converters.
 */

export interface DateParts {
  year: number;
  month: number;
  day: number;
}

export interface Transaction {
  date: DateParts;
  /** Signed amount in cents: negative = money out of the account. */
  cents: number;
  description: string;
  memo: string;
  checkNumber: string;
  /** Offset account (IIF) from a "Category" column, if any. */
  category: string;
  /** Running balance in cents from a "Balance" column, if any. */
  balanceCents: number | null;
}

export const BANK_FIELDS = {
  date: "Date",
  description: "Description / payee",
  amount: "Amount (+ in, - out)",
  debit: "Money out (debit)",
  credit: "Money in (credit)",
  direction: "Debit/credit indicator",
  memo: "Memo",
  checkNumber: "Check number",
  category: "Category / account",
  balance: "Balance",
  ignore: "Do not import",
} as const;

export type BankField = keyof typeof BANK_FIELDS;

export type DateOrder = "mdy" | "dmy" | "ymd";
export type DecimalMark = "." | ",";

const MONTHS: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  sept: 9,
  oct: 10,
  nov: 11,
  dec: 12,
  // French, Spanish, German, Portuguese and Italian short forms that differ from English.
  janv: 1,
  fev: 2,
  fevr: 2,
  mars: 3,
  avr: 4,
  mai: 5,
  juin: 6,
  juil: 7,
  aout: 8,
  déc: 12,
  ene: 1,
  abr: 4,
  ago: 8,
  dic: 12,
  mär: 3,
  mrz: 3,
  okt: 10,
  dez: 12,
  fevereiro: 2,
  set: 9,
  out: 10,
  gen: 1,
  mag: 5,
  giu: 6,
  lug: 7,
  ott: 10,
};

function normalizeHeader(header: string): string {
  return header
    .replace(/^﻿/, "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[_\-.]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Guesses what each column of a bank export holds, from its header. Each field is used once. */
export function guessBankColumns(headers: string[]): BankField[] {
  const names = headers.map(normalizeHeader);
  const result: BankField[] = names.map(() => "ignore");
  const taken = new Set<BankField>();
  const rules: [BankField, RegExp][] = [
    ["balance", /\b(balance|solde|saldo|kontostand)\b/],
    [
      "direction",
      /^(type|transaction type|dr ?\/ ?cr|cr ?\/ ?dr|debit ?\/ ?credit|credit ?\/ ?debit|d ?\/ ?c|c ?\/ ?d|sens|af ?\/? ?bij)$/,
    ],
    [
      "checkNumber",
      /\b(check|cheque|chk|check no|check number|cheque number|num|no)\b|^(ref|reference) ?(no|number|#)$|^#$/,
    ],
    [
      "debit",
      /\b(debit|debits|withdrawals?|money out|paid out|outflow|outgoing|payments?|charges?|spent|debito|retrait|ausgang|soll)\b/,
    ],
    [
      "credit",
      /\b(credit|credits|deposits?|money in|paid in|inflow|incoming|received|credito|depot|eingang|haben)\b/,
    ],
    ["amount", /\b(amount|amt|montant|importe|betrag|bedrag|valor|importo|sum|total)\b|^value$/],
    [
      "date",
      /\b(posted|posting|transaction|trans|booking|operation|buchungs) ?date\b|^date$|\bdate\b|\b(fecha|datum|data)\b/,
    ],
    [
      "description",
      /\b(description|payee|merchant|details?|narrative|libelle|concepto|beschreibung|verwendungszweck|omschrijving|naam|descricao|descrizione|name|counterparty|beneficiary)\b/,
    ],
    ["memo", /\b(memo|notes?|comment|additional|reference|ref)\b/],
    ["category", /\b(category|categorie|categoria|kategorie|account|class|split)\b/],
  ];
  // Preferred "date" column: the posting/transaction date over a value date.
  for (const [field, pattern] of rules) {
    for (let i = 0; i < names.length; i++) {
      if (taken.has(field)) break;
      if (result[i] !== "ignore") continue;
      const name = names[i]!;
      if (field === "date" && /value date|valuta|fecha valor|date de valeur/.test(name)) continue;
      if (pattern.test(name)) {
        result[i] = field;
        taken.add(field);
      }
    }
  }
  // A value date is still better than no date at all.
  if (!taken.has("date")) {
    const i = names.findIndex(
      (name, j) => result[j] === "ignore" && /date|valuta|fecha/.test(name),
    );
    if (i >= 0) result[i] = "date";
  }
  // Debit and credit without an amount column work together; an amount column wins otherwise.
  return result;
}

// ---------------------------------------------------------------------------------------------
// Dates

const NUMERIC_DATE = /^(\d{1,4})[/.\-\s](\d{1,2})[/.\-\s](\d{1,4})(?:[T\s].*)?$/;
const COMPACT_DATE = /^(\d{4})(\d{2})(\d{2})(?:\d{0,6})?$/;
const NAMED_DATE_DMY =
  /^(\d{1,2})[\s\-./]*([a-zA-Zéèûôäà]{3,9})\.?[\s\-./,]*(\d{2,4})(?:[T\s].*)?$/;
const NAMED_DATE_MDY =
  /^([a-zA-Zéèûôäà]{3,9})\.?[\s\-./]*(\d{1,2})(?:st|nd|rd|th)?,?[\s\-./]*(\d{2,4})(?:[T\s].*)?$/;

function fullYear(year: number, digits: number): number {
  if (digits > 2) return year;
  return year >= 70 ? 1900 + year : 2000 + year;
}

function monthFromName(name: string): number | undefined {
  const key = name.toLowerCase().normalize("NFC").replace(/\.$/, "");
  return MONTHS[key] ?? MONTHS[key.slice(0, 4)] ?? MONTHS[key.slice(0, 3)];
}

function valid(parts: DateParts): DateParts | null {
  const { year, month, day } = parts;
  if (month < 1 || month > 12 || day < 1 || year < 1900 || year > 2200) return null;
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return day <= days ? parts : null;
}

/** Reads a date written as the bank wrote it. `order` resolves 03/04/2026. */
export function parseDate(raw: string, order: DateOrder): DateParts | null {
  const text = raw.trim();
  if (!text) return null;
  let match = COMPACT_DATE.exec(text);
  if (match) return valid({ year: +match[1]!, month: +match[2]!, day: +match[3]! });
  match = NUMERIC_DATE.exec(text);
  if (match) {
    const [a, b, c] = [match[1]!, match[2]!, match[3]!];
    if (a.length === 4) return valid({ year: +a, month: +b, day: +c });
    const year = fullYear(+c, c.length);
    if (order === "dmy") return valid({ year, month: +b, day: +a });
    if (order === "ymd") return valid({ year: fullYear(+a, a.length), month: +b, day: +c });
    return valid({ year, month: +a, day: +b });
  }
  match = NAMED_DATE_DMY.exec(text);
  if (match) {
    const month = monthFromName(match[2]!);
    if (month)
      return valid({ year: fullYear(+match[3]!, match[3]!.length), month, day: +match[1]! });
  }
  match = NAMED_DATE_MDY.exec(text);
  if (match) {
    const month = monthFromName(match[1]!);
    if (month)
      return valid({ year: fullYear(+match[3]!, match[3]!.length), month, day: +match[2]! });
  }
  return null;
}

/**
 * Day-first or month-first, from the values of a date column: a first number above 12 means
 * day first, a second number above 12 means month first. US order when nothing tells.
 */
export function detectDateOrder(values: string[]): { order: DateOrder; certain: boolean } {
  let dayFirst = 0;
  let monthFirst = 0;
  let yearFirst = 0;
  for (const value of values) {
    const match = NUMERIC_DATE.exec(value.trim());
    if (!match) continue;
    const [a, b, c] = [match[1]!, match[2]!, match[3]!];
    if (a.length === 4) continue;
    if (c.length === 2 && a.length === 2 && +a > 31) yearFirst++;
    if (+a > 12 && +a <= 31) dayFirst++;
    else if (+b > 12 && +b <= 31) monthFirst++;
  }
  if (yearFirst > 0 && dayFirst === 0 && monthFirst === 0) return { order: "ymd", certain: true };
  if (dayFirst > 0 && monthFirst === 0) return { order: "dmy", certain: true };
  if (monthFirst > 0 && dayFirst === 0) return { order: "mdy", certain: true };
  return { order: "mdy", certain: false };
}

export function compareDates(a: DateParts, b: DateParts): number {
  return a.year - b.year || a.month - b.month || a.day - b.day;
}

const pad = (n: number, width = 2) => String(n).padStart(width, "0");

export function isoDate(date: DateParts): string {
  return `${pad(date.year, 4)}-${pad(date.month)}-${pad(date.day)}`;
}

export function usDate(date: DateParts): string {
  return `${pad(date.month)}/${pad(date.day)}/${pad(date.year, 4)}`;
}

// ---------------------------------------------------------------------------------------------
// Amounts

/**
 * Decimal mark of an amount column: "1.234,56" and "12,50" are comma-decimal; "1,234.56" and
 * "12.50" are dot-decimal. A dot wins when nothing tells.
 */
export function detectDecimalMark(values: string[]): DecimalMark {
  let comma = 0;
  let dot = 0;
  for (const raw of values) {
    const value = raw.replace(/[^\d.,]/g, "");
    const lastComma = value.lastIndexOf(",");
    const lastDot = value.lastIndexOf(".");
    if (lastComma > lastDot && /,\d{1,2}$/.test(value)) comma++;
    else if (lastDot > lastComma && /\.\d{1,2}$/.test(value)) dot++;
    else if (lastDot > lastComma && /\.\d{3}$/.test(value) && lastComma >= 0) dot++;
    else if (lastComma > lastDot && /,\d{3}$/.test(value) && lastDot >= 0) comma++;
  }
  return comma > dot ? "," : ".";
}

/**
 * Reads "$1,234.56", "-12.50", "(12.50)", "12.50-", "12.50 CR", "1.234,56 €" as cents.
 * Returns null for an empty or unreadable cell.
 */
export function parseAmount(raw: string, decimal: DecimalMark): number | null {
  let text = raw.trim();
  if (!text) return null;
  let negative = false;
  if (/^\(.*\)$/.test(text)) {
    negative = true;
    text = text.slice(1, -1);
  }
  if (/\b(dr|debit)\.?$/i.test(text)) negative = !negative;
  text = text.replace(/\b(cr|dr|credit|debit)\.?$/i, "").trim();
  if (/-$/.test(text) || /^-|^[^\d]*-/.test(text) || /^−/.test(text)) negative = !negative;
  if (/^\+/.test(text)) text = text.slice(1);
  const thousands = decimal === "." ? /[,'\s  ]/g : /[.'\s  ]/g;
  let digits = text.replace(/[^\d.,'\s  ]/g, "").replace(thousands, "");
  if (decimal === ",") digits = digits.replace(",", ".");
  if (!/^\d*\.?\d*$/.test(digits) || !/\d/.test(digits)) return null;
  const cents = Math.round(Number(digits) * 100);
  if (!Number.isFinite(cents)) return null;
  return negative ? -cents : cents;
}

export function formatCents(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}${Math.floor(abs / 100)}.${pad(abs % 100)}`;
}

// ---------------------------------------------------------------------------------------------
// Rows -> transactions

export interface ReadOptions {
  dateOrder: DateOrder;
  decimal: DecimalMark;
  /** Flip every sign: for card exports where purchases are positive. */
  reverseSigns: boolean;
}

export interface ReadResult {
  transactions: Transaction[];
  /** Rows left out, with the reason, numbered as in the file (header = row 1). */
  skipped: { row: number; reason: string }[];
}

const DEBIT_WORDS = /^(d|dr|debit|debito|débit|withdrawal|out|soll|s|af|-)$/i;

export function readTransactions(
  body: string[][],
  columns: BankField[],
  options: ReadOptions,
  firstRowNumber = 2,
): ReadResult {
  const index = (field: BankField) => columns.indexOf(field);
  const at = {
    date: index("date"),
    description: index("description"),
    amount: index("amount"),
    debit: index("debit"),
    credit: index("credit"),
    direction: index("direction"),
    memo: index("memo"),
    checkNumber: index("checkNumber"),
    category: index("category"),
    balance: index("balance"),
  };
  const cell = (row: string[], i: number) => (i >= 0 ? (row[i] ?? "").trim() : "");
  const transactions: Transaction[] = [];
  const skipped: ReadResult["skipped"] = [];

  body.forEach((row, n) => {
    const rowNumber = firstRowNumber + n;
    if (row.every((value) => value.trim() === "")) return;
    const date = parseDate(cell(row, at.date), options.dateOrder);
    let cents: number | null = null;
    if (at.amount >= 0) {
      cents = parseAmount(cell(row, at.amount), options.decimal);
      if (cents !== null && at.direction >= 0 && DEBIT_WORDS.test(cell(row, at.direction)))
        cents = -Math.abs(cents);
      else if (cents !== null && at.direction >= 0 && cell(row, at.direction))
        cents = Math.abs(cents);
    } else {
      const debit = parseAmount(cell(row, at.debit), options.decimal);
      const credit = parseAmount(cell(row, at.credit), options.decimal);
      if (debit !== null || credit !== null) cents = Math.abs(credit ?? 0) - Math.abs(debit ?? 0);
    }
    if (!date) {
      skipped.push({
        row: rowNumber,
        reason: cell(row, at.date) ? `date “${cell(row, at.date)}” not recognized` : "no date",
      });
      return;
    }
    if (cents === null) {
      skipped.push({ row: rowNumber, reason: "no amount" });
      return;
    }
    if (options.reverseSigns) cents = -cents;
    const balance = at.balance >= 0 ? parseAmount(cell(row, at.balance), options.decimal) : null;
    transactions.push({
      date,
      cents,
      description: cell(row, at.description).replace(/\s+/g, " "),
      memo: cell(row, at.memo).replace(/\s+/g, " "),
      checkNumber: cell(row, at.checkNumber).replace(/^#/, ""),
      category: cell(row, at.category),
      balanceCents: balance,
    });
  });
  return { transactions, skipped };
}

/** What a statement needs: a date and an amount (or money in/out columns). */
export function missingColumns(columns: BankField[]): string[] {
  const missing: string[] = [];
  if (!columns.includes("date")) missing.push("a Date column");
  if (!columns.includes("amount") && !columns.includes("debit") && !columns.includes("credit"))
    missing.push("an Amount column (or Money in / Money out columns)");
  return missing;
}

export function summarize(transactions: Transaction[]) {
  let moneyIn = 0;
  let moneyOut = 0;
  let first: DateParts | null = null;
  let last: DateParts | null = null;
  for (const t of transactions) {
    if (t.cents >= 0) moneyIn += t.cents;
    else moneyOut += t.cents;
    if (!first || compareDates(t.date, first) < 0) first = t.date;
    if (!last || compareDates(t.date, last) > 0) last = t.date;
  }
  return { moneyIn, moneyOut, first, last };
}

/** Stable, unique id for a transaction (OFX FITID), so re-importing the same file does not duplicate it. */
export function transactionIds(transactions: Transaction[]): string[] {
  const seen = new Map<string, number>();
  return transactions.map((t) => {
    const key = `${isoDate(t.date)}|${t.cents}|${t.description}|${t.memo}|${t.checkNumber}`;
    const occurrence = (seen.get(key) ?? 0) + 1;
    seen.set(key, occurrence);
    let hash = 0x811c9dc5;
    const text = `${key}|${occurrence}`;
    for (let i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return `${isoDate(t.date).replace(/-/g, "")}${hash.toString(16).padStart(8, "0").toUpperCase()}`;
  });
}
