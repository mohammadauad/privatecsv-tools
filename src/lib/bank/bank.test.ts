import { describe, expect, it } from "vitest";
import { encodeWindows1252 } from "./cp1252";
import { parseIif, writeIif } from "./iif";
import { parseOfx, writeOfx, type OfxOptions } from "./ofx";
import { ofxToRows } from "./to-csv";
import {
  detectDateOrder,
  detectDecimalMark,
  guessBankColumns,
  missingColumns,
  parseAmount,
  parseDate,
  readTransactions,
  transactionIds,
  type Transaction,
} from "./transactions";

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

const qbo: OfxOptions = {
  format: "qbo",
  accountType: "CHECKING",
  bankId: "123456789",
  accountId: "0001234",
  intuBid: "3000",
  currency: "USD",
  now: new Date(Date.UTC(2026, 10, 25, 9, 30, 0)),
};

describe("bank columns", () => {
  it("recognizes common bank exports", () => {
    expect(guessBankColumns(["Date", "Description", "Amount", "Balance"])).toEqual([
      "date",
      "description",
      "amount",
      "balance",
    ]);
    expect(
      guessBankColumns([
        "Posting Date",
        "Transaction Description",
        "Check Number",
        "Debit",
        "Credit",
        "Running Balance",
      ]),
    ).toEqual(["date", "description", "checkNumber", "debit", "credit", "balance"]);
    // Chase checking
    expect(
      guessBankColumns([
        "Details",
        "Posting Date",
        "Description",
        "Amount",
        "Type",
        "Balance",
        "Check or Slip #",
      ]),
    ).toEqual(["description", "date", "ignore", "amount", "direction", "balance", "checkNumber"]);
    // A value date column is not taken when a booking date exists.
    expect(guessBankColumns(["Value Date", "Booking Date", "Payee", "Amount"])).toEqual([
      "ignore",
      "date",
      "description",
      "amount",
    ]);
    expect(guessBankColumns(["Date", "Libellé", "Débit", "Crédit"])).toEqual([
      "date",
      "description",
      "debit",
      "credit",
    ]);
  });

  it("recognizes Dutch exports with an Af/Bij indicator", () => {
    const columns = guessBankColumns(["Datum", "Naam / Omschrijving", "Af Bij", "Bedrag (EUR)"]);
    expect(columns).toEqual(["date", "description", "direction", "amount"]);
    const { transactions } = readTransactions(
      [["20261128", "Albert Heijn", "Af", "23,45"]],
      columns,
      { dateOrder: "dmy", decimal: ",", reverseSigns: false },
    );
    expect(transactions[0]!.cents).toBe(-2345);
  });

  it("names the columns a statement still needs", () => {
    expect(missingColumns(["date", "description", "amount"])).toEqual([]);
    expect(missingColumns(["date", "debit", "credit"])).toEqual([]);
    expect(missingColumns(["description", "ignore"])).toHaveLength(2);
  });
});

describe("dates", () => {
  it("reads numeric, compact and named dates", () => {
    expect(parseDate("11/03/2026", "mdy")).toEqual({ year: 2026, month: 11, day: 3 });
    expect(parseDate("03/11/2026", "dmy")).toEqual({ year: 2026, month: 11, day: 3 });
    expect(parseDate("2026-11-03", "dmy")).toEqual({ year: 2026, month: 11, day: 3 });
    expect(parseDate("2026-11-03T10:00:00Z", "mdy")).toEqual({ year: 2026, month: 11, day: 3 });
    expect(parseDate("20261103", "mdy")).toEqual({ year: 2026, month: 11, day: 3 });
    expect(parseDate("3.11.26", "dmy")).toEqual({ year: 2026, month: 11, day: 3 });
    expect(parseDate("Nov 3, 2026", "dmy")).toEqual({ year: 2026, month: 11, day: 3 });
    expect(parseDate("03-Nov-2026", "mdy")).toEqual({ year: 2026, month: 11, day: 3 });
    expect(parseDate("3 déc. 2026", "mdy")).toEqual({ year: 2026, month: 12, day: 3 });
    expect(parseDate("02/30/2026", "mdy")).toBeNull();
    expect(parseDate("pending", "mdy")).toBeNull();
  });

  it("detects day-first and month-first columns", () => {
    expect(detectDateOrder(["11/03/2026", "11/28/2026"])).toEqual({ order: "mdy", certain: true });
    expect(detectDateOrder(["03/11/2026", "28/11/2026"])).toEqual({ order: "dmy", certain: true });
    expect(detectDateOrder(["03/04/2026"])).toEqual({ order: "mdy", certain: false });
  });
});

describe("amounts", () => {
  it("reads signs, currencies and thousands separators", () => {
    expect(parseAmount("$1,234.56", ".")).toBe(123456);
    expect(parseAmount("-12.50", ".")).toBe(-1250);
    expect(parseAmount("-$12.50", ".")).toBe(-1250);
    expect(parseAmount("(12.50)", ".")).toBe(-1250);
    expect(parseAmount("12.50-", ".")).toBe(-1250);
    expect(parseAmount("12.50 DR", ".")).toBe(-1250);
    expect(parseAmount("12.50 CR", ".")).toBe(1250);
    expect(parseAmount("1.234,56 €", ",")).toBe(123456);
    expect(parseAmount("-12,5", ",")).toBe(-1250);
    expect(parseAmount("+7", ".")).toBe(700);
    expect(parseAmount("", ".")).toBeNull();
    expect(parseAmount("n/a", ".")).toBeNull();
  });

  it("detects the decimal mark", () => {
    expect(detectDecimalMark(["1,234.56", "12.50"])).toBe(".");
    expect(detectDecimalMark(["1.234,56", "-12,50"])).toBe(",");
    expect(detectDecimalMark(["12", "40"])).toBe(".");
  });
});

describe("readTransactions", () => {
  it("combines debit and credit columns and reports skipped rows", () => {
    const columns = guessBankColumns(["Date", "Description", "Debit", "Credit", "Balance"]);
    const { transactions, skipped } = readTransactions(
      [
        ["11/03/2026", "Coffee  shop", "4.50", "", "995.50"],
        ["11/04/2026", "Salary", "", "2,000.00", "2,995.50"],
        ["", "Opening balance", "", "", "1,000.00"],
        ["pending", "Card hold", "10.00", "", ""],
        ["", "", "", "", ""],
      ],
      columns,
      { dateOrder: "mdy", decimal: ".", reverseSigns: false },
    );
    expect(transactions.map((t) => [t.cents, t.description, t.balanceCents])).toEqual([
      [-450, "Coffee shop", 99550],
      [200000, "Salary", 299550],
    ]);
    expect(skipped).toEqual([
      { row: 4, reason: "no date" },
      { row: 5, reason: "date “pending” not recognized" },
    ]);
  });

  it("applies a debit/credit indicator and reversed signs", () => {
    const columns = guessBankColumns(["Date", "Description", "Amount", "Type"]);
    const rows = [
      ["2026-11-03", "Grocery", "52.10", "DEBIT"],
      ["2026-11-04", "Refund", "5.00", "CREDIT"],
    ];
    const read = (reverseSigns: boolean) =>
      readTransactions(rows, columns, {
        dateOrder: "mdy",
        decimal: ".",
        reverseSigns,
      }).transactions.map((t) => t.cents);
    expect(read(false)).toEqual([-5210, 500]);
    expect(read(true)).toEqual([5210, -500]);
  });

  it("gives identical transactions distinct, stable ids", () => {
    const ids = transactionIds([tx({}), tx({}), tx({ cents: -1 })]);
    expect(new Set(ids).size).toBe(3);
    expect(transactionIds([tx({}), tx({})])).toEqual(ids.slice(0, 2));
    expect(ids[0]).toMatch(/^20261103[0-9A-F]{8}$/);
  });
});

describe("QBO / OFX", () => {
  it("writes a QuickBooks Web Connect statement", () => {
    const text = writeOfx(
      [
        tx({
          date: { year: 2026, month: 11, day: 4 },
          cents: 200000,
          description: "Salary & bonus",
          balanceCents: 299550,
        }),
        tx({ cents: -450, description: "Café Olé", checkNumber: "1042", balanceCents: 99550 }),
      ],
      qbo,
    );
    expect(text.startsWith("OFXHEADER:100\r\nDATA:OFXSGML\r\nVERSION:102")).toBe(true);
    expect(text).toContain("<INTU.BID>3000");
    expect(text).toContain("<DTSERVER>20261125093000");
    expect(text).toContain("<BANKID>123456789\r\n<ACCTID>0001234\r\n<ACCTTYPE>CHECKING");
    expect(text).toContain("<DTSTART>20261103120000\r\n<DTEND>20261104120000");
    // Sorted by date, check number kept, & escaped, balance of the latest transaction.
    expect(text.indexOf("Café Olé")).toBeLessThan(text.indexOf("Salary"));
    expect(text).toContain("<TRNTYPE>CHECK\r\n<DTPOSTED>20261103120000\r\n<TRNAMT>-4.50");
    expect(text).toContain("<CHECKNUM>1042");
    expect(text).toContain("<NAME>Salary &amp; bonus");
    expect(text).toContain("<BALAMT>2995.50");
  });

  it("writes credit card statements and plain OFX without INTU.BID", () => {
    const text = writeOfx([tx({})], { ...qbo, format: "ofx", accountType: "CREDITCARD" });
    expect(text).not.toContain("INTU.BID");
    expect(text).toContain("<CREDITCARDMSGSRSV1>");
    expect(text).toContain("<CCACCTFROM>\r\n<ACCTID>0001234\r\n</CCACCTFROM>");
    expect(text).not.toContain("<BANKID>");
  });

  it("keeps long payees whole in the memo", () => {
    const long = "AMAZON MARKETPLACE PMTS AMZN.COM/BILL WA 98109";
    const text = writeOfx([tx({ description: long, memo: "Order 1" })], qbo);
    expect(text).toContain(`<NAME>${long.slice(0, 32).trim()}\r\n`);
    expect(text).toContain(`<MEMO>${long} - Order 1`);
  });

  it("reads back what it writes", () => {
    const text = writeOfx([tx({ description: "A <b> & c", memo: "m", checkNumber: "7" })], qbo);
    const statement = parseOfx(text);
    expect(statement.charset).toBe("1252");
    expect(statement.currency).toBe("USD");
    expect(statement.accounts).toEqual(["0001234"]);
    expect(statement.transactions).toEqual([
      {
        date: "2026-11-03",
        type: "CHECK",
        amount: "-12.50",
        name: "A <b> & c",
        memo: "m",
        checkNumber: "7",
        id: expect.stringMatching(/^20261103/),
        account: "0001234",
      },
    ]);
  });

  it("reads OFX 2 XML with closing tags, payee blocks and several accounts", () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?><?OFX OFXHEADER="200"?>
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>EUR</CURDEF>
<BANKACCTFROM><BANKID>1</BANKID><ACCTID>111</ACCTID></BANKACCTFROM><BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>20261101000000.000[-5:EST]</DTPOSTED><TRNAMT>-3.20</TRNAMT><FITID>a1</FITID><PAYEE><NAME>Bakery</NAME></PAYEE></STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS><STMTTRNRS><STMTRS>
<BANKACCTFROM><BANKID>1</BANKID><ACCTID>222</ACCTID></BANKACCTFROM><BANKTRANLIST>
<STMTTRN><TRNTYPE>CREDIT</TRNTYPE><DTPOSTED>20261102</DTPOSTED><TRNAMT>10,00</TRNAMT><FITID>b1</FITID><NAME>Refund</NAME></STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
    const statement = parseOfx(xml);
    expect(statement.charset).toBe("UTF-8");
    expect(statement.accounts).toEqual(["111", "222"]);
    const rows = ofxToRows(statement, { dateFormat: "mdy", splitAmounts: true });
    expect(rows).toEqual([
      [
        "Date",
        "Description",
        "Debit",
        "Credit",
        "Memo",
        "Type",
        "Check Number",
        "Transaction ID",
        "Account",
      ],
      ["11/01/2026", "Bakery", "3.20", "", "", "DEBIT", "", "a1", "111"],
      ["11/02/2026", "Refund", "", "10.00", "", "CREDIT", "", "b1", "222"],
    ]);
  });

  it("rejects a file without an OFX element", () => {
    expect(() => parseOfx("Date,Amount")).toThrow(/not an OFX/);
  });
});

describe("IIF", () => {
  it("writes balanced TRNS/SPL blocks", () => {
    const text = writeIif(
      [
        tx({ cents: -450, description: "Coffee", checkNumber: "1042" }),
        tx({ cents: 200000, description: "Client\tpayment", category: "Sales" }),
      ],
      {
        account: "Checking",
        accountKind: "bank",
        expenseAccount: "Uncategorized Expenses",
        incomeAccount: "Uncategorized Income",
        payeeAsName: false,
      },
    );
    expect(text.split("\r\n")).toEqual([
      "!TRNS\tTRNSTYPE\tDATE\tACCNT\tNAME\tAMOUNT\tDOCNUM\tMEMO",
      "!SPL\tTRNSTYPE\tDATE\tACCNT\tNAME\tAMOUNT\tDOCNUM\tMEMO",
      "!ENDTRNS",
      "TRNS\tCHECK\t11/03/2026\tChecking\t\t-4.50\t1042\tCoffee",
      "SPL\tCHECK\t11/03/2026\tUncategorized Expenses\t\t4.50\t1042\tCoffee",
      "ENDTRNS",
      "TRNS\tDEPOSIT\t11/03/2026\tChecking\t\t2000.00\t\tClient payment",
      "SPL\tDEPOSIT\t11/03/2026\tSales\t\t-2000.00\t\tClient payment",
      "ENDTRNS",
      "",
    ]);
  });

  it("uses credit card types and payee names on request", () => {
    const text = writeIif([tx({ memo: "latte" })], {
      account: "Visa",
      accountKind: "creditCard",
      expenseAccount: "Meals",
      incomeAccount: "Refunds",
      payeeAsName: true,
    });
    expect(text).toContain("TRNS\tCREDIT CARD\t11/03/2026\tVisa\tCoffee\t-12.50\t\tlatte");
  });

  it("flattens an IIF file into a table", () => {
    const text = [
      "!ACCNT\tNAME\tACCNTTYPE",
      "ACCNT\tChecking\tBANK",
      "!TRNS\tTRNSTYPE\tDATE\tACCNT\tAMOUNT\tMEMO",
      "!SPL\tTRNSTYPE\tDATE\tACCNT\tAMOUNT\tMEMO",
      "!ENDTRNS",
      'TRNS\tDEPOSIT\t11/04/2026\tChecking\t100.00\t"Client, Inc."',
      "SPL\tDEPOSIT\t11/04/2026\tSales\t-60.00\t",
      "SPL\tDEPOSIT\t11/04/2026\tServices\t-40.00\t",
      "ENDTRNS",
    ].join("\r\n");
    const all = parseIif(text, false);
    expect(all.transactions).toBe(1);
    expect(all.recordTypes).toEqual(["ACCNT", "TRNS", "SPL"]);
    expect(all.rows[0]).toEqual([
      "Record",
      "Transaction",
      "NAME",
      "ACCNTTYPE",
      "TRNSTYPE",
      "DATE",
      "ACCNT",
      "AMOUNT",
      "MEMO",
    ]);
    expect(all.rows[1]).toEqual(["ACCNT", "", "Checking", "BANK", "", "", "", "", ""]);
    expect(all.rows[2]).toEqual([
      "TRNS",
      "1",
      "",
      "",
      "DEPOSIT",
      "11/04/2026",
      "Checking",
      "100.00",
      "Client, Inc.",
    ]);
    const lines = parseIif(text, true);
    expect(lines.rows.map((r) => r[0])).toEqual(["Record", "TRNS", "SPL", "SPL"]);
    expect(() => parseIif("hello", false)).toThrow(/not an IIF/);
  });
});

describe("Windows-1252", () => {
  it("encodes accents and symbols as single bytes", () => {
    expect([...encodeWindows1252("Café €5 “ok”")]).toEqual([
      0x43, 0x61, 0x66, 0xe9, 0x20, 0x80, 0x35, 0x20, 0x93, 0x6f, 0x6b, 0x94,
    ]);
    expect([...encodeWindows1252("Łódź 東")]).toEqual([0x4c, 0xf3, 0x64, 0x7a, 0x20, 0x3f]);
  });
});
