/// <reference lib="webworker" />
import * as XLSX from "xlsx";
import {
  MERGE_READ_OPTIONS,
  mergeWorkbooks,
  type MergeExcelOptions,
  type MergeInput,
} from "@/lib/excel/merge";
import { isTextTable } from "@/lib/excel/sheet";
import { errorMessage } from "@/lib/format";
import { readWorkbook, XLSX_TYPE } from "./workbook";

export type MergeExcelRequest = { files: File[] } & MergeExcelOptions;

export type MergeExcelResponse =
  | { type: "progress"; fraction: number }
  | { type: "done"; blob: Blob; rows: number; sheetNames: string[]; notes: string[] }
  | { type: "error"; message: string };

const ctx = self as unknown as DedicatedWorkerGlobalScope;

function post(message: MergeExcelResponse): void {
  ctx.postMessage(message);
}

async function merge({ files, ...options }: MergeExcelRequest): Promise<void> {
  const inputs: MergeInput[] = [];
  for (const [i, file] of files.entries()) {
    try {
      const data = await file.arrayBuffer();
      inputs.push({
        fileName: file.name,
        workbook: readWorkbook(data, MERGE_READ_OPTIONS),
        textTable: isTextTable(data),
      });
    } catch (error) {
      throw new Error(`${file.name}: ${errorMessage(error)}`);
    }
    post({ type: "progress", fraction: ((i + 1) / files.length) * 0.8 });
  }
  const result = mergeWorkbooks(inputs, options);
  const data = XLSX.write(result.workbook, {
    type: "array",
    bookType: "xlsx",
    compression: true,
  }) as ArrayBuffer;
  post({
    type: "done",
    blob: new Blob([data], { type: XLSX_TYPE }),
    rows: result.rows,
    sheetNames: result.sheetNames,
    notes: result.notes,
  });
}

ctx.onmessage = (event: MessageEvent<MergeExcelRequest>) => {
  merge(event.data).catch((error: unknown) =>
    post({ type: "error", message: errorMessage(error) }),
  );
};
