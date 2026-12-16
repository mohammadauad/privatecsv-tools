import Papa from "papaparse";
import { describe, expect, it } from "vitest";
import { getTool, type ToolDefinition } from "@/lib/tools/registry";
import { parseIif, writeIif } from "./iif";
import { parseOfx, writeOfx } from "./ofx";
import { parseQif, qifToRows, writeQif } from "./qif";
import { ofxToRows } from "./to-csv";
import { guessBankColumns, readTransactions } from "./transactions";

// The examples shown on the QuickBooks tool pages must match what the code produces.

function example(slug: string): ToolDefinition["example"] {
  const tool = getTool(slug);
  if (!tool) throw new Error(`Unknown tool ${slug}`);
  return tool.example;
}

const lf = (text: string) => text.replace(/\r\n/g, "\n");

function statement(csv: string) {
  const [header, ...body] = Papa.parse<string[]>(csv, { skipEmptyLines: "greedy" }).data;
  return readTransactions(body, guessBankColumns(header!), {
    dateOrder: "mdy",
    decimal: ".",
    reverseSigns: false,
  }).transactions;
}

describe("QuickBooks tool examples", () => {
  it("csv-to-qbo", () => {
    const { input, output } = example("csv-to-qbo");
    const text = lf(
      writeOfx(statement(input.code), {
        format: "qbo",
        accountType: "CHECKING",
        bankId: "000000000",
        accountId: "1234",
        intuBid: "3000",
        currency: "USD",
      }),
    );
    const transactions = text.slice(text.indexOf("<STMTTRN>"), text.lastIndexOf("</STMTTRN>") + 10);
    expect(transactions).toBe(output.code);
  });

  it("qbo-to-csv", () => {
    const { input, output } = example("qbo-to-csv");
    const rows = ofxToRows(parseOfx(`<OFX>${input.code}</OFX>`), {
      dateFormat: "iso",
      splitAmounts: false,
    });
    expect(lf(Papa.unparse(rows))).toBe(output.code);
  });

  it("csv-to-iif", () => {
    const { input, output } = example("csv-to-iif");
    const text = writeIif(statement(input.code), {
      account: "Checking",
      accountKind: "bank",
      expenseAccount: "Uncategorized Expenses",
      incomeAccount: "Uncategorized Income",
      payeeAsName: false,
    });
    expect(lf(text).trimEnd()).toBe(output.code);
  });

  it("iif-to-csv", () => {
    const { input, output } = example("iif-to-csv");
    expect(lf(Papa.unparse(parseIif(input.code, true).rows))).toBe(output.code);
  });
});

describe("Quicken tool examples", () => {
  it("csv-to-qif", () => {
    const { input, output } = example("csv-to-qif");
    const text = writeQif(statement(input.code), { accountType: "Bank", dateFormat: "mdy" });
    expect(lf(text).trimEnd()).toBe(output.code);
  });

  it("qif-to-csv", () => {
    const { input, output } = example("qif-to-csv");
    const rows = qifToRows(parseQif(input.code), {
      dateOrder: "mdy",
      dateFormat: "iso",
      splitAmounts: false,
    });
    expect(lf(Papa.unparse(rows))).toBe(output.code);
  });
});
