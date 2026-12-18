// Ship only the English recognition files. Expo copies public/ during web
// export. No CDN or request carrying the pay stub is needed at scan time.
const { copyFileSync, mkdirSync } = require("node:fs");
const { join } = require("node:path");
const root = join(__dirname, "..");
const dest = join(root, "public", "stub-reader");
mkdirSync(dest, { recursive: true });
function stage(pkg, from, to = from) {
  copyFileSync(join(root, "node_modules", pkg, from), join(dest, to));
}
stage("tesseract.js", "dist/worker.min.js", "worker.min.js");
stage("tesseract.js", "dist/worker.min.js.LICENSE.txt", "worker.min.js.LICENSE.txt");
stage("tesseract.js", "LICENSE.md", "tesseract-license.txt");
stage("tesseract.js-core", "LICENSE", "core-license.txt");
for (const variant of ["", "-simd", "-relaxedsimd"]) {
  stage("tesseract.js-core", "tesseract-core" + variant + "-lstm.wasm.js");
}
stage("@tesseract.js-data/eng", "4.0.0_best_int/eng.traineddata.gz", "eng.traineddata.gz");
