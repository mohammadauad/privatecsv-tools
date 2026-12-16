/// <reference lib="webworker" />
import { errorMessage } from "@/lib/format";
import { runsFromItems, type PageText, type PdfTextItem } from "@/lib/pdf/pdf-to-csv";

export type PdfReadRequest = { file: File };

export type PdfReadResponse =
  | { type: "progress"; fraction: number }
  | { type: "done"; pages: PageText[]; pageCount: number; truncated: boolean }
  | { type: "error"; message: string };

/** Pages read from one PDF; longer documents are cut, with a note. */
export const PDF_MAX_PAGES = 1000;

const ctx = self as unknown as DedicatedWorkerGlobalScope;

function post(message: PdfReadResponse): void {
  ctx.postMessage(message);
}

async function read({ file }: PdfReadRequest): Promise<void> {
  // pdf.js runs its parser in this worker ("fake worker"), so no second worker file is needed.
  const parser = await import("pdfjs-dist/legacy/build/pdf.worker.mjs");
  (globalThis as { pdfjsWorker?: unknown }).pdfjsWorker = parser;
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");

  const data = new Uint8Array(await file.arrayBuffer());
  const task = getDocument({
    data,
    useSystemFonts: false,
    disableFontFace: true,
    stopAtErrors: false,
  });
  let doc;
  try {
    doc = await task.promise;
  } catch (e) {
    const name = (e as { name?: string }).name;
    if (name === "PasswordException")
      throw new Error(
        "This PDF is protected by a password. Open it in your PDF reader, print it to a new PDF without the password, then convert that file.",
      );
    if (name === "InvalidPDFException")
      throw new Error("This file is not a valid PDF, or it is damaged.");
    throw e;
  }
  const pageCount = doc.numPages;
  const count = Math.min(pageCount, PDF_MAX_PAGES);
  const pages: PageText[] = [];
  for (let n = 1; n <= count; n++) {
    const page = await doc.getPage(n);
    const viewport = page.getViewport({ scale: 1, rotation: 0 });
    const content = await page.getTextContent();
    const items = content.items.filter((item): item is PdfTextItem & typeof item => "str" in item);
    pages.push({ runs: runsFromItems(items, viewport.transform) });
    page.cleanup();
    post({ type: "progress", fraction: n / count });
  }
  await task.destroy();
  post({ type: "done", pages, pageCount, truncated: pageCount > count });
}

ctx.onmessage = (event: MessageEvent<PdfReadRequest>) => {
  read(event.data).catch((e: unknown) => post({ type: "error", message: errorMessage(e) }));
};
