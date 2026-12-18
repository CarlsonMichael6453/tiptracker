// Native builds offer manual entry. Web uses extract.web.ts.
export function pickStub(_kind: "photo" | "camera" | "pdf", _read: (file: File) => void): void {}

export async function extractImageText(_file: Blob, _signal: AbortSignal): Promise<string> {
  throw new Error("Enter your pay stub by hand on this device.");
}

export async function extractPdfText(_data: ArrayBuffer, _signal: AbortSignal): Promise<string> {
  throw new Error("Enter your pay stub by hand on this device.");
}
