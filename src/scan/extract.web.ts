/** Browser-only readers. File bytes never leave the tab. */
import { SITE_BASE } from "../web/address";

export function pickStub(kind: "photo" | "camera" | "pdf", read: (file: File) => void): void {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = kind === "pdf" ? "application/pdf" : "image/*";
  if (kind === "camera") input.setAttribute("capture", "environment");
  input.onchange = () => {
    const file = input.files?.[0];
    if (file) read(file);
  };
  input.click();
}

export async function extractImageText(file: Blob, signal: AbortSignal): Promise<string> {
  const { createWorker, OEM } = await import("tesseract.js");
  if (signal.aborted) return "";
  const reader = SITE_BASE + "stub-reader";
  const worker = await createWorker("eng", OEM.LSTM_ONLY, {
    workerPath: reader + "/worker.min.js",
    workerBlobURL: false,
    corePath: reader,
    langPath: reader,
    // Report failures through the rejected scan. Avoid a second uncaught error in the tab.
    errorHandler: () => undefined,
  });
  const stop = () => { void worker.terminate(); };
  signal.addEventListener("abort", stop);
  try {
    if (signal.aborted) return "";
    const result = await worker.recognize(file);
    return result.data.text;
  } finally {
    signal.removeEventListener("abort", stop);
    await worker.terminate();
  }
}

export async function extractPdfText(data: ArrayBuffer, signal: AbortSignal): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  if (signal.aborted) return "";
  pdfjs.GlobalWorkerOptions.workerSrc = SITE_BASE + "pdf.worker.min.mjs";
  const task = pdfjs.getDocument({ data: new Uint8Array(data) });
  const stop = () => { void task.destroy().catch(() => undefined); };
  signal.addEventListener("abort", stop);
  try {
    const doc = await task.promise;
    const pages: string[] = [];
    for (let index = 1; index <= doc.numPages; index += 1) {
      if (signal.aborted) return "";
      const page = await doc.getPage(index);
      const content = await page.getTextContent();
      // parsePayStub matches fields by line. Joining a page with spaces
      // can assign the last amount on the page to every label above it.
      pages.push(content.items.map((item) =>
        "str" in item ? item.str + (item.hasEOL ? "\n" : " ") : "",
      ).join(""));
      page.cleanup();
    }
    return pages.join("\n");
  } finally {
    signal.removeEventListener("abort", stop);
    if (!signal.aborted) await task.destroy();
  }
}
