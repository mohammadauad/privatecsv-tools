/**
 * QIF (Quicken Interchange Format): one line per field, a letter code first (D date, T amount,
 * P payee, M memo, N number, L category, C cleared, S/E/$ split lines), "^" ends a transaction.
 * Read by Quicken, GnuCash, Moneydance, Banktivity, YNAB 4, HomeBank and many banks' exports.
 */
import {
  detectDateOrder,
  formatCents,
  isoDate,
  parseAmount,
  parseDate,
  type DateOrder,
  type DateParts,
  type Transaction,
} from "./transactions";

export type QifAccountType = "Bank" | "CCard" | "Cash" | "Oth A" | "Oth L";

export interface QifOptions {
  accountType: QifAccountType;
  /** "mdy" writes 11/03/2026 (US Quicken), "dmy" writes 03/11/2026 (UK, Europe, Australia). */
  dateFormat: "mdy" | "dmy";
}

const pad = (n: number, width = 2) => String(n).padStart(width, "0");
const clean = (text: string) => text.replace(/[\r\n]+/g, " ").trim();

function qifDate(date: DateParts, format: QifOptions["dateFormat"]): string {
  const [first, second] = format === "dmy" ? [date.day, date.month] : [date.month, date.day];
  return `${pad(first)}/${pad(second)}/${pad(date.year, 4)}`;
}

/** Text of the QIF file. Encode it with Windows-1252, which Quicken expects. */
export function writeQif(transactions: Transaction[], options: QifOptions): string {
  const lines = [`!Type:${options.accountType}`];
  for (const t of transactions) {
    lines.push(`D${qifDate(t.date, options.dateFormat)}`, `T${formatCents(t.cents)}`);
    if (t.checkNumber) lines.push(`N${clean(t.checkNumber)}`);
    if (t.description) lines.push(`P${clean(t.description)}`);
    if (t.memo) lines.push(`M${clean(t.memo)}`);
    if (t.category) lines.push(`L${clean(t.category)}`);
    lines.push("^");
  }
  return lines.join("\r\n") + "\r\n";
}

// ---------------------------------------------------------------------------------------------
// Reading

export interface QifSplit {
  category: string;
  memo: string;
  amount: string;
}

export interface QifTransaction {
  /** Raw date as written in the file (1/ 2'26, 01/02/2026...). */
  rawDate: string;
  amount: string;
  payee: string;
  memo: string;
  number: string;
  category: string;
  cleared: string;
  address: string;
  splits: QifSplit[];
  account: string;
  type: string;
}

export interface QifFile {
  transactions: QifTransaction[];
  accounts: string[];
  /** Section types found (Bank, CCard, Invst...). */
  types: string[];
  /** Investment transactions, not converted. */
  skippedInvestments: number;
}

/** Turns Quicken's 1/ 2'26 or 12/31'99 into 1/2/2026 and 12/31/1999. */
export function normalizeQifDate(raw: string): string {
  const text = raw.replace(/\s+/g, "");
  const match = /^(\d{1,2})[/.-](\d{1,2})'(\d{1,2})$/.exec(text);
  if (match) return `${match[1]}/${match[2]}/${2000 + Number(match[3])}`;
  return text;
}

export function parseQif(text: string): QifFile {
  const transactions: QifTransaction[] = [];
  const accounts: string[] = [];
  const types: string[] = [];
  let skippedInvestments = 0;
  let type = "";
  let account = "";
  let inAccountBlock = false;
  let pendingAccount = "";
  let current: QifTransaction | null = null;
  let sawHeader = false;

  const start = (): QifTransaction => ({
    rawDate: "",
    amount: "",
    payee: "",
    memo: "",
    number: "",
    category: "",
    cleared: "",
    address: "",
    splits: [],
    account,
    type,
  });

  for (const rawLine of text.split(/\r\n|\r|\n/)) {
    const line = rawLine.replace(/^﻿/, "");
    if (line.trim() === "") continue;
    if (line.startsWith("!")) {
      sawHeader = true;
      const header = line.slice(1).trim();
      if (/^account$/i.test(header)) {
        inAccountBlock = true;
        pendingAccount = "";
      } else if (/^type:/i.test(header)) {
        type = header.slice(5).trim();
        inAccountBlock = false;
        if (!types.includes(type)) types.push(type);
      } else if (/^(option|clear):/i.test(header)) {
        // !Option:AutoSwitch and !Clear:AutoSwitch only change how Quicken reads the file.
      }
      current = null;
      continue;
    }
    const code = line[0]!;
    const value = line.slice(1).trim();
    if (inAccountBlock) {
      if (code === "N") pendingAccount = value;
      if (code === "^") {
        account = pendingAccount;
        if (account && !accounts.includes(account)) accounts.push(account);
        inAccountBlock = false;
      }
      continue;
    }
    if (/^(type:)?(cat|class|memorized|invitem|prices|security)/i.test(type)) continue;
    if (code === "^") {
      if (current) {
        if (/^invst$/i.test(type)) skippedInvestments++;
        else transactions.push(current);
      }
      current = null;
      continue;
    }
    current ??= start();
    switch (code) {
      case "D":
        current.rawDate = value;
        break;
      case "T":
      case "U":
        if (!current.amount || code === "T") current.amount = value;
        break;
      case "P":
        current.payee = value;
        break;
      case "M":
        current.memo = value;
        break;
      case "N":
        current.number = value;
        break;
      case "L":
        current.category = value;
        break;
      case "C":
        current.cleared = value;
        break;
      case "A":
        current.address = current.address ? `${current.address}, ${value}` : value;
        break;
      case "S":
        current.splits.push({ category: value, memo: "", amount: "" });
        break;
      case "E":
        if (current.splits.length) current.splits.at(-1)!.memo = value;
        break;
      case "$":
        if (current.splits.length) current.splits.at(-1)!.amount = value;
        break;
    }
  }
  // A last transaction without its closing ^.
  if (current && (current.rawDate || current.amount)) transactions.push(current);
  if (!sawHeader)
    throw new Error("This is not a QIF file: it has no header line such as !Type:Bank.");
  return { transactions, accounts, types, skippedInvestments };
}

/** Day-first or month-first, from the dates of the file. */
export function detectQifDateOrder(file: QifFile): { order: DateOrder; certain: boolean } {
  return detectDateOrder(file.transactions.map((t) => normalizeQifDate(t.rawDate)));
}

export type CsvDateStyle = "iso" | "mdy" | "dmy";

export interface QifToCsvOptions {
  dateOrder: DateOrder;
  dateFormat: CsvDateStyle;
  splitAmounts: boolean;
}

function formatDate(parts: DateParts | null, raw: string, style: CsvDateStyle): string {
  if (!parts) return raw;
  if (style === "iso") return isoDate(parts);
  const [a, b] = style === "mdy" ? [parts.month, parts.day] : [parts.day, parts.month];
  return `${pad(a)}/${pad(b)}/${pad(parts.year, 4)}`;
}

function normalizeAmount(raw: string): string {
  if (raw === "") return "";
  const decimal = /,\d{1,2}$/.test(raw) && !/\.\d{1,2}$/.test(raw) ? "," : ".";
  const cents = parseAmount(raw, decimal);
  return cents === null ? raw : formatCents(cents);
}

export function qifToRows(file: QifFile, options: QifToCsvOptions): string[][] {
  const multipleAccounts = file.accounts.length > 1;
  const anySplits = file.transactions.some((t) => t.splits.length > 0);
  const header = [
    "Date",
    "Payee",
    ...(options.splitAmounts ? ["Debit", "Credit"] : ["Amount"]),
    "Category",
    "Memo",
    "Check Number",
    "Cleared",
    ...(anySplits ? ["Splits"] : []),
    ...(multipleAccounts ? ["Account"] : []),
  ];
  const rows = file.transactions.map((t) => {
    const date = parseDate(normalizeQifDate(t.rawDate), options.dateOrder);
    const amount = normalizeAmount(t.amount);
    const amounts = options.splitAmounts
      ? amount.startsWith("-")
        ? [amount.slice(1), ""]
        : ["", amount]
      : [amount];
    const splits = t.splits
      .map(
        (s) => `${s.category || "?"}: ${normalizeAmount(s.amount)}${s.memo ? ` (${s.memo})` : ""}`,
      )
      .join("; ");
    return [
      formatDate(date, t.rawDate, options.dateFormat),
      t.payee,
      ...amounts,
      t.category,
      t.memo,
      t.number,
      t.cleared,
      ...(anySplits ? [splits] : []),
      ...(multipleAccounts ? [t.account] : []),
    ];
  });
  return [header, ...rows];
}
