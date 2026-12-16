/// <reference lib="webworker" />
import { EXCEL_MAX_ROWS, toSheetName } from "@/lib/excel/cells";
import { baseName, errorMessage } from "@/lib/format";
import type { Scalar } from "@/lib/json/flatten";
import { inferValue } from "@/lib/values";
import type { ConvertRequest, ConvertResponse } from "./protocol";
import { throttleProgress } from "./read-text";
import { writeXlsx } from "./workbook";
import { planXmlTable, streamXmlRecords } from "./xml-table";

export interface XmlToExcelOptions {
  /** Element name of one row. Empty string means auto-detect. */
  recordTag: string;
  /** Store plain numbers and true/false as Excel numbers and booleans instead of text. */
  inferTypes: boolean;
}

const ctx = self as unknown as DedicatedWorkerGlobalScope;

function post(message: ConvertResponse): void {
  ctx.postMessage(message);
}

async function convert({
  file,
  recordTag,
  inferTypes,
}: ConvertRequest<XmlToExcelOptions>): Promise<void> {
  const progress = throttleProgress((fraction) => post({ type: "progress", fraction }));
  const { matcher, recordLabel, columns, rowCount } = await planXmlTable(
    file,
    recordTag,
    (fraction) => progress(fraction / 2),
  );
  if (rowCount + 1 > EXCEL_MAX_ROWS) {
    throw new Error(
      `This file has ${rowCount.toLocaleString("en-US")} ${recordLabel} elements, more than an Excel sheet can hold (${(EXCEL_MAX_ROWS - 1).toLocaleString("en-US")} rows below the header). Convert it to CSV instead.`,
    );
  }

  const rows: Scalar[][] = [columns];
  await streamXmlRecords(
    file,
    matcher,
    (record) => {
      rows.push(
        columns.map((column) => {
          const value = record.get(column);
          if (value === undefined || value === "") return null;
          return inferTypes ? inferValue(value) : value;
        }),
      );
    },
    (fraction) => progress(0.5 + fraction / 2),
  );

  const { blob, notes } = writeXlsx(rows, toSheetName(baseName(file.name)));
  post({
    type: "done",
    blob,
    rowCount,
    columns,
    notes: [`Each ${recordLabel} element became one row.`, ...notes],
  });
}

ctx.onmessage = (event: MessageEvent<ConvertRequest<XmlToExcelOptions>>) => {
  convert(event.data).catch((error: unknown) =>
    post({ type: "error", message: `Could not convert this XML file: ${errorMessage(error)}` }),
  );
};
