/**
 * QuickBooks Desktop IIF (Intuit Interchange Format): tab-separated, a "!" header line per record
 * type, transactions as TRNS / SPL... / ENDTRNS blocks.
 */
import { formatCents, usDate, type Transaction } from "./transactions";

export interface IifOptions {
  /** QuickBooks account the statement belongs to (bank or credit card). */
  account: string;
  accountKind: "bank" | "creditCard";
  /** Offset account for money out and money in when the row has no category. */
  expenseAccount: string;
  incomeAccount: string;
  /** Put the description in NAME (QuickBooks adds unknown names to its lists) instead of MEMO only. */
  payeeAsName: boolean;
}

const clean = (text: string) =>
  text
    .replace(/[\t\r\n]+/g, " ")
    .replace(/"/g, "'")
    .trim();

function iifType(t: Transaction, kind: IifOptions["accountKind"]): string {
  if (kind === "creditCard") return t.cents < 0 ? "CREDIT CARD" : "CCARD REFUND";
  return t.cents < 0 ? "CHECK" : "DEPOSIT";
}

/** Text of the IIF file. Encode it with Windows-1252. */
export function writeIif(transactions: Transaction[], options: IifOptions): string {
  const header = ["TRNSTYPE", "DATE", "ACCNT", "NAME", "AMOUNT", "DOCNUM", "MEMO"];
  const lines = [["!TRNS", ...header].join("\t"), ["!SPL", ...header].join("\t"), "!ENDTRNS"];
  for (const t of transactions) {
    const type = iifType(t, options.accountKind);
    const date = usDate(t.date);
    const description = clean(t.description);
    const memo = clean(
      options.payeeAsName ? t.memo : [description, t.memo].filter(Boolean).join(" - "),
    );
    const name = options.payeeAsName ? description : "";
    const offset =
      clean(t.category) || (t.cents < 0 ? options.expenseAccount : options.incomeAccount);
    const docnum = clean(t.checkNumber);
    lines.push(
      ["TRNS", type, date, clean(options.account), name, formatCents(t.cents), docnum, memo].join(
        "\t",
      ),
      ["SPL", type, date, clean(offset), name, formatCents(-t.cents), docnum, memo].join("\t"),
      "ENDTRNS",
    );
  }
  return lines.join("\r\n") + "\r\n";
}

// ---------------------------------------------------------------------------------------------
// Reading

export interface IifTable {
  /** Header row then one row per record line. */
  rows: string[][];
  transactions: number;
  recordTypes: string[];
}

function unquote(value: string): string {
  const trimmed = value.trim();
  return /^".*"$/.test(trimmed) ? trimmed.slice(1, -1).replace(/""/g, '"') : trimmed;
}

/**
 * Flattens an IIF file into one table: "Record" (TRNS, SPL, ACCNT...), "Transaction" (number of
 * the TRNS block a line belongs to), then the union of every field, in order of appearance.
 */
export function parseIif(text: string, transactionsOnly: boolean): IifTable {
  const headers = new Map<string, string[]>();
  const columns: string[] = [];
  const records: { type: string; transaction: number | null; values: Map<string, string> }[] = [];
  let transaction = 0;
  let inTransaction = false;

  for (const raw of text.split(/\r?\n/)) {
    if (!raw.trim()) continue;
    const fields = raw.split("\t");
    const first = unquote(fields[0]!).toUpperCase();
    if (first.startsWith("!")) {
      const names = fields
        .slice(1)
        .map((f) => unquote(f).toUpperCase())
        .filter(Boolean);
      headers.set(first.slice(1), names);
      continue;
    }
    if (first === "ENDTRNS") {
      inTransaction = false;
      continue;
    }
    if (first === "TRNS") {
      transaction++;
      inTransaction = true;
    }
    const isLine = first === "TRNS" || first === "SPL";
    if (transactionsOnly && !isLine) continue;
    const names = headers.get(first);
    if (!names) continue;
    const values = new Map<string, string>();
    names.forEach((name, i) => {
      const value = unquote(fields[i + 1] ?? "");
      if (!columns.includes(name)) columns.push(name);
      values.set(name, value);
    });
    records.push({
      type: first,
      transaction: isLine && inTransaction ? transaction : null,
      values,
    });
  }

  if (headers.size === 0)
    throw new Error("This is not an IIF file: no header line starting with ! was found.");
  const rows = [
    ["Record", "Transaction", ...columns],
    ...records.map((r) => [
      r.type,
      r.transaction === null ? "" : String(r.transaction),
      ...columns.map((name) => r.values.get(name) ?? ""),
    ]),
  ];
  return {
    rows,
    transactions: transaction,
    recordTypes: [...new Set(records.map((r) => r.type))],
  };
}
