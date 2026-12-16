import { describe, expect, it } from "vitest";
import { detectQifDateOrder, normalizeQifDate, parseQif, qifToRows, writeQif } from "./qif";
import type { Transaction } from "./transactions";

const tx = (over: Partial<Transaction>): Transaction => ({
  date: { year: 2026, month: 11, day: 3 },
  cents: -1250,
  description: "Coffee",
  memo: "",
  checkNumber: "",
  category: "",
  balanceCents: null,
  ...over,
});

describe("writeQif", () => {
  it("writes a bank register in US date order", () => {
    const text = writeQif(
      [
        tx({ checkNumber: "1042", memo: "latte", category: "Food:Coffee" }),
        tx({ date: { year: 2026, month: 11, day: 4 }, cents: 200000, description: "Salary" }),
      ],
      { accountType: "Bank", dateFormat: "mdy" },
    );
    expect(text.split("\r\n")).toEqual([
      "!Type:Bank",
      "D11/03/2026",
      "T-12.50",
      "N1042",
      "PCoffee",
      "Mlatte",
      "LFood:Coffee",
      "^",
      "D11/04/2026",
      "T2000.00",
      "PSalary",
      "^",
      "",
    ]);
  });

  it("writes day-first dates and credit card registers", () => {
    const text = writeQif([tx({})], { accountType: "CCard", dateFormat: "dmy" });
    expect(text).toContain("!Type:CCard\r\nD03/11/2026\r\n");
  });
});

describe("parseQif", () => {
  it("reads Quicken dates with apostrophes", () => {
    expect(normalizeQifDate(" 1/ 2'26")).toBe("1/2/2026");
    expect(normalizeQifDate("12/31/1999")).toBe("12/31/1999");
  });

  it("reads accounts, splits, addresses and investment sections", () => {
    const qif = [
      "!Option:AutoSwitch",
      "!Account",
      "NEveryday Checking",
      "TBank",
      "^",
      "!Clear:AutoSwitch",
      "!Type:Bank",
      "D11/ 3'26",
      "U-1,234.50",
      "T-1,234.50",
      "CX",
      "N1042",
      "PAcme Rent",
      "A12 Main St",
      "ABoston",
      "LHousing:Rent",
      "SHousing:Rent",
      "$-1,200.00",
      "SBank fees",
      "EWire fee",
      "$-34.50",
      "^",
      "!Account",
      "NVisa",
      "TCCard",
      "^",
      "!Type:CCard",
      "D11/28/2026",
      "T-52.10",
      "PGrocery & Co",
      "^",
      "!Type:Invst",
      "D11/29/2026",
      "NBuy",
      "YACME",
      "^",
    ].join("\n");
    const file = parseQif(qif);
    expect(file.accounts).toEqual(["Everyday Checking", "Visa"]);
    expect(file.types).toEqual(["Bank", "CCard", "Invst"]);
    expect(file.skippedInvestments).toBe(1);
    expect(file.transactions).toHaveLength(2);
    expect(file.transactions[0]).toMatchObject({
      rawDate: "11/ 3'26",
      amount: "-1,234.50",
      cleared: "X",
      number: "1042",
      address: "12 Main St, Boston",
      account: "Everyday Checking",
    });

    const rows = qifToRows(file, { dateOrder: "mdy", dateFormat: "iso", splitAmounts: false });
    expect(rows[0]).toEqual([
      "Date",
      "Payee",
      "Amount",
      "Category",
      "Memo",
      "Check Number",
      "Cleared",
      "Splits",
      "Account",
    ]);
    expect(rows[1]).toEqual([
      "2026-11-03",
      "Acme Rent",
      "-1234.50",
      "Housing:Rent",
      "",
      "1042",
      "X",
      "Housing:Rent: -1200.00; Bank fees: -34.50 (Wire fee)",
      "Everyday Checking",
    ]);
    expect(rows[2]!.slice(0, 3)).toEqual(["2026-11-28", "Grocery & Co", "-52.10"]);
  });

  it("detects day-first files and splits debits and credits", () => {
    const file = parseQif(
      "!Type:Bank\nD28/11/2026\nT-5,50\nPBakery\n^\nD30/11/2026\nT100\nPRefund\n^",
    );
    const order = detectQifDateOrder(file);
    expect(order).toEqual({ order: "dmy", certain: true });
    expect(
      qifToRows(file, { dateOrder: order.order, dateFormat: "mdy", splitAmounts: true }),
    ).toEqual([
      ["Date", "Payee", "Debit", "Credit", "Category", "Memo", "Check Number", "Cleared"],
      ["11/28/2026", "Bakery", "5.50", "", "", "", "", ""],
      ["11/30/2026", "Refund", "", "100.00", "", "", "", ""],
    ]);
  });

  it("reads back what it writes", () => {
    const text = writeQif([tx({ description: "Café", category: "Food" })], {
      accountType: "Bank",
      dateFormat: "mdy",
    });
    const rows = qifToRows(parseQif(text), {
      dateOrder: "mdy",
      dateFormat: "iso",
      splitAmounts: false,
    });
    expect(rows[1]).toEqual(["2026-11-03", "Café", "-12.50", "Food", "", "", ""]);
  });

  it("rejects files that are not QIF", () => {
    expect(() => parseQif("Date,Amount\n1,2")).toThrow(/not a QIF/);
  });
});
