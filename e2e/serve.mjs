// A tiny static server that behaves like GitHub Pages for the built site:
// files are served as-is, and any unknown path gets 404.html (a copy of the app page)
// with status 404, which is how deep links and refreshes work on Pages.
// Pages pages are only fresh for 10 minutes; here they always check, as if that had run out.
//
// Two switches for tests, set per browser with cookies:
// - gone=<name>: everything under /<name>/ answers like an address with no Pages site.
// - next=<name>: /<name>/ stands in for the site's new address (a page and its version.json).
// Usage: node e2e/serve.mjs <site-folder> <port>
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const root = path.resolve(process.argv[2] ?? "site");
const port = Number(process.argv[3] ?? 4173);
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".wasm": "application/wasm",
};

const GONE_PAGE = "<!doctype html><title>Site not found · GitHub Pages</title><h1>404</h1><p>There isn't a GitHub Pages site here.</p>";
const NEXT_PAGE = "<!doctype html><title>New address</title><p>Apron Pocket at its new address</p>";

function cookies(req) {
  const jar = {};
  for (const pair of (req.headers.cookie ?? "").split(/;\s*/)) {
    const at = pair.indexOf("=");
    if (at > 0) jar[pair.slice(0, at)] = decodeURIComponent(pair.slice(at + 1));
  }
  return jar;
}

http
  .createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url ?? "/", "http://localhost").pathname);
    const jar = cookies(req);
    if (jar.gone && pathname.startsWith(`/${jar.gone}/`)) {
      res.writeHead(404, { "content-type": types[".html"] }).end(GONE_PAGE);
      return;
    }
    if (jar.next && pathname.startsWith(`/${jar.next}/`)) {
      if (pathname === `/${jar.next}/version.json`) {
        res.writeHead(200, { "content-type": types[".json"], "cache-control": "no-cache" }).end('{"build":"next"}');
      } else {
        res.writeHead(200, { "content-type": types[".html"], "cache-control": "no-cache" }).end(NEXT_PAGE);
      }
      return;
    }
    let file = path.join(root, pathname);
    if (!file.startsWith(root)) {
      res.writeHead(403).end();
      return;
    }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
    if (fs.existsSync(file) && fs.statSync(file).isFile()) {
      const html = path.extname(file) === ".html";
      res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream", "cache-control": html ? "no-cache" : "max-age=600" });
      fs.createReadStream(file).pipe(res);
      return;
    }
    res.writeHead(404, { "content-type": types[".html"] });
    fs.createReadStream(path.join(root, "apron-pocket", "404.html")).pipe(res);
  })
  .listen(port, "127.0.0.1", () => console.log(`serving ${root} on http://127.0.0.1:${port}/apron-pocket/`));
