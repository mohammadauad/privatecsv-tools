/** QBO / OFX transactions -> CSV rows. */
import type { OfxStatement } from "./ofx";

export type CsvDateFormat = "iso" | "mdy" | "dmy";

export interface OfxToCsvOptions {
  dateFormat: CsvDateFormat;
  /** Two columns, Debit (money out, positive) and Credit (money in), instead of one signed Amount. */
  splitAmounts: boolean;
}

function formatDate(iso: string, format: CsvDateFormat): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match || format === "iso") return iso;
  const [, y, m, d] = match;
  return format === "mdy" ? `${m}/${d}/${y}` : `${d}/${m}/${y}`;
}

function normalizeAmount(amount: string): string {
  const value = Number(amount);
  return Number.isFinite(value) && amount !== "" ? value.toFixed(2) : amount;
}

export function ofxToRows(statement: OfxStatement, options: OfxToCsvOptions): string[][] {
  const multipleAccounts = statement.accounts.length > 1;
  const header = [
    "Date",
    "Description",
    ...(options.splitAmounts ? ["Debit", "Credit"] : ["Amount"]),
    "Memo",
    "Type",
    "Check Number",
    "Transaction ID",
    ...(multipleAccounts ? ["Account"] : []),
  ];
  const rows = statement.transactions.map((t) => {
    const amount = normalizeAmount(t.amount);
    const negative = amount.startsWith("-");
    const amounts = options.splitAmounts
      ? negative
        ? [amount.slice(1), ""]
        : ["", amount]
      : [amount];
    return [
      formatDate(t.date, options.dateFormat),
      t.name,
      ...amounts,
      t.memo,
      t.type,
      t.checkNumber,
      t.id,
      ...(multipleAccounts ? [t.account] : []),
    ];
  });
  return [header, ...rows];
}
