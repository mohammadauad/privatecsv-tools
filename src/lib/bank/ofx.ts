/**
 * OFX 1.02 (SGML) writer for QuickBooks Web Connect (.qbo) and other finance apps (.ofx), and a
 * reader for .qbo / .ofx / .qfx files, SGML (1.x) or XML (2.x).
 */
import {
  compareDates,
  formatCents,
  transactionIds,
  type DateParts,
  type Transaction,
} from "./transactions";

export type AccountType = "CHECKING" | "SAVINGS" | "MONEYMRKT" | "CREDITLINE" | "CREDITCARD";

export interface OfxOptions {
  /** "qbo" adds the INTU.BID tag QuickBooks needs. */
  format: "qbo" | "ofx";
  accountType: AccountType;
  /** Routing number (bank accounts only). */
  bankId: string;
  accountId: string;
  /** QuickBooks financial institution id (INTU.BID). */
  intuBid: string;
  currency: string;
  /** Server time written in the file; fixed in tests. */
  now?: Date;
}

/** NAME is limited to 32 characters by the OFX 1.02 specification (QuickBooks enforces it). */
export const OFX_NAME_LENGTH = 32;

function escape(text: string): string {
  return text
    .replace(/[\r\n\t]+/g, " ")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .trim();
}

const pad = (n: number, width = 2) => String(n).padStart(width, "0");
const ofxDate = (d: DateParts) => `${pad(d.year, 4)}${pad(d.month)}${pad(d.day)}120000`;
const ofxNow = (d: Date) =>
  `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}`;

function transactionType(t: Transaction): string {
  if (t.checkNumber && t.cents < 0) return "CHECK";
  return t.cents < 0 ? "DEBIT" : "CREDIT";
}

/** Text of the statement file. Encode it with Windows-1252 (CHARSET:1252). */
export function writeOfx(transactions: Transaction[], options: OfxOptions): string {
  const now = ofxNow(options.now ?? new Date());
  const ids = transactionIds(transactions);
  const sorted = transactions
    .map((t, i) => ({ t, id: ids[i]! }))
    .sort((a, b) => compareDates(a.t.date, b.t.date));
  const first = sorted[0]?.t.date;
  const last = sorted.at(-1)?.t.date;
  const card = options.accountType === "CREDITCARD";
  const balance = [...sorted].reverse().find((entry) => entry.t.balanceCents !== null);

  const lines: string[] = [
    "OFXHEADER:100",
    "DATA:OFXSGML",
    "VERSION:102",
    "SECURITY:NONE",
    "ENCODING:USASCII",
    "CHARSET:1252",
    "COMPRESSION:NONE",
    "OLDFILEUID:NONE",
    "NEWFILEUID:NONE",
    "",
    "<OFX>",
    "<SIGNONMSGSRSV1>",
    "<SONRS>",
    "<STATUS>",
    "<CODE>0",
    "<SEVERITY>INFO",
    "</STATUS>",
    `<DTSERVER>${now}`,
    "<LANGUAGE>ENG",
  ];
  if (options.format === "qbo") {
    lines.push("<FI>", "<ORG>PrivateCSV", `<FID>${escape(options.intuBid)}`, "</FI>");
    lines.push(`<INTU.BID>${escape(options.intuBid)}`);
  }
  lines.push("</SONRS>", "</SIGNONMSGSRSV1>");
  lines.push(card ? "<CREDITCARDMSGSRSV1>" : "<BANKMSGSRSV1>");
  lines.push(card ? "<CCSTMTTRNRS>" : "<STMTTRNRS>");
  lines.push("<TRNUID>1", "<STATUS>", "<CODE>0", "<SEVERITY>INFO", "</STATUS>");
  lines.push(card ? "<CCSTMTRS>" : "<STMTRS>");
  lines.push(`<CURDEF>${escape(options.currency.toUpperCase())}`);
  if (card) {
    lines.push("<CCACCTFROM>", `<ACCTID>${escape(options.accountId)}`, "</CCACCTFROM>");
  } else {
    lines.push(
      "<BANKACCTFROM>",
      `<BANKID>${escape(options.bankId)}`,
      `<ACCTID>${escape(options.accountId)}`,
      `<ACCTTYPE>${options.accountType}`,
      "</BANKACCTFROM>",
    );
  }
  lines.push("<BANKTRANLIST>");
  if (first && last) lines.push(`<DTSTART>${ofxDate(first)}`, `<DTEND>${ofxDate(last)}`);
  for (const { t, id } of sorted) {
    const name = escape(t.description || t.memo || (t.cents < 0 ? "Payment" : "Deposit"));
    const shortName = name.length > OFX_NAME_LENGTH ? name.slice(0, OFX_NAME_LENGTH).trim() : name;
    // A truncated payee keeps its full text in the memo.
    const memo = [name.length > OFX_NAME_LENGTH ? name : "", escape(t.memo)]
      .filter(Boolean)
      .join(" - ");
    lines.push(
      "<STMTTRN>",
      `<TRNTYPE>${transactionType(t)}`,
      `<DTPOSTED>${ofxDate(t.date)}`,
      `<TRNAMT>${formatCents(t.cents)}`,
      `<FITID>${id}`,
    );
    if (t.checkNumber) lines.push(`<CHECKNUM>${escape(t.checkNumber)}`);
    lines.push(`<NAME>${shortName}`);
    if (memo) lines.push(`<MEMO>${memo}`);
    lines.push("</STMTTRN>");
  }
  lines.push("</BANKTRANLIST>");
  lines.push(
    "<LEDGERBAL>",
    `<BALAMT>${formatCents(balance?.t.balanceCents ?? 0)}`,
    `<DTASOF>${last ? ofxDate(last) : now}`,
    "</LEDGERBAL>",
  );
  lines.push(card ? "</CCSTMTRS>" : "</STMTRS>");
  lines.push(card ? "</CCSTMTTRNRS>" : "</STMTTRNRS>");
  lines.push(card ? "</CREDITCARDMSGSRSV1>" : "</BANKMSGSRSV1>");
  lines.push("</OFX>", "");
  return lines.join("\r\n");
}

// ---------------------------------------------------------------------------------------------
// Reading

export interface OfxTransaction {
  date: string;
  type: string;
  amount: string;
  name: string;
  memo: string;
  checkNumber: string;
  id: string;
  account: string;
}

export interface OfxStatement {
  transactions: OfxTransaction[];
  accounts: string[];
  currency: string;
  /** "1252" or "UTF-8" from the header, if any. */
  charset: string | null;
}

function decodeEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

/** 20261103120000.000[-5:EST] -> 2026-11-03 */
export function parseOfxDate(value: string): string {
  const match = /^(\d{4})(\d{2})(\d{2})/.exec(value.trim());
  return match ? `${match[1]}-${match[2]}-${match[3]}` : value.trim();
}

/** Charset declared in an OFX 1.x header or an XML declaration. */
export function ofxCharset(head: string): string | null {
  const sgml = /CHARSET:\s*([\w-]+)/i.exec(head);
  if (sgml) return sgml[1]!.toUpperCase();
  const xml = /encoding="([\w-]+)"/i.exec(head);
  return xml ? xml[1]!.toUpperCase() : null;
}

export function parseOfx(text: string): OfxStatement {
  const start = text.search(/<OFX>/i);
  if (start < 0) throw new Error("This is not an OFX, QBO or QFX file: no <OFX> element found.");
  const charset = ofxCharset(text.slice(0, start));
  const body = text.slice(start);
  const tag = /<(\/?)([A-Za-z0-9.:_]+)[^>]*>([^<]*)/g;
  const transactions: OfxTransaction[] = [];
  const accounts: string[] = [];
  let currency = "";
  let account = "";
  let current: Record<string, string> | null = null;
  let inAccount = false;

  for (const match of body.matchAll(tag)) {
    const closing = match[1] === "/";
    const name = match[2]!.toUpperCase();
    const value = decodeEntities(match[3]!.trim());
    if (name === "BANKACCTFROM" || name === "CCACCTFROM") {
      inAccount = !closing;
      continue;
    }
    if (name === "STMTTRN") {
      if (!closing) current = {};
      else if (current) {
        transactions.push({
          date: parseOfxDate(current.DTPOSTED ?? current.DTUSER ?? ""),
          type: current.TRNTYPE ?? "",
          amount: (current.TRNAMT ?? "").replace(",", "."),
          name: current.NAME ?? current.PAYEE_NAME ?? "",
          memo: current.MEMO ?? "",
          checkNumber: current.CHECKNUM ?? "",
          id: current.FITID ?? "",
          account,
        });
        current = null;
      }
      continue;
    }
    if (closing || !value) continue;
    if (inAccount && name === "ACCTID") {
      account = value;
      if (!accounts.includes(value)) accounts.push(value);
    } else if (name === "CURDEF" && !currency) {
      currency = value;
    } else if (current) {
      // <PAYEE><NAME> inside a transaction is the payee name.
      if (name === "NAME" && current.NAME) current.PAYEE_NAME = value;
      else current[name] = value;
    }
  }
  return { transactions, accounts, currency, charset };
}
