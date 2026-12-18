// Keep this check in sync across scanning and restore. File pickers can return
// unsupported formats or a blank MIME type even with an image filter.
export function isStubPhoto(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const header = /^data:image\/(?:png|jpe?g|webp|gif|heic|heif|avif|bmp|tiff);base64,/i.exec(value);
  if (!header) return false;
  const bytes = value.slice(header[0].length);
  return bytes.length % 4 === 0 && /^[a-z0-9+/]+={0,2}$/i.test(bytes);
}
