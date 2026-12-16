import { describe, expect, it } from "vitest";
import { CsvRepairer, repairHeader } from "./repair";

describe("repairHeader", () => {
  it("trims, names empty columns and makes duplicates unique", () => {
    const { names, fixes } = repairHeader(["\uFEFF id ", "", "Email", "email"]);
    expect(names).toEqual(["id", "column_2", "Email", "email_2"]);
    expect(fixes).toHaveLength(3);
  });
});

describe("CsvRepairer", () => {
  it("drops blank rows, pads short rows and trims empty extra cells", () => {
    const repairer = new CsvRepairer(true);
    const rows = [
      ...repairer.push([["id", "name", "city"], ["1", "Ana"], [""], ["2", "Ben", "Lyon", "", " "]]),
      ...repairer.push([["3", "Cara", "Oslo", "extra"], [""]]),
    ];
    expect(rows).toEqual([
      ["id", "name", "city"],
      ["1", "Ana", ""],
      ["2", "Ben", "Lyon"],
      ["3", "Cara", "Oslo", "extra"],
    ]);
    expect(repairer.result()).toMatchObject({
      blankRowsRemoved: 1,
      paddedRows: 1,
      trimmedRows: 1,
      longRows: 1,
      longRowNumbers: [5],
    });
  });

  it("leaves a row with an unclosed quote as it is and reports it", () => {
    const repairer = new CsvRepairer(true);
    const merged = ["Ana", "2,Ben,Lyon"].join(String.fromCharCode(10));
    const rows = repairer.push(
      [
        ["id", "name", "city"],
        ["1", merged],
      ],
      new Set([1]),
    );
    expect(rows[1]).toEqual(["1", merged]);
    expect(repairer.result()).toMatchObject({ paddedRows: 0, quoteRowNumbers: [2] });
  });

  it("uses the first row as the width when there is no header", () => {
    const repairer = new CsvRepairer(false);
    expect(repairer.push([["a", "b"], ["c"]])).toEqual([
      ["a", "b"],
      ["c", ""],
    ]);
  });
});
