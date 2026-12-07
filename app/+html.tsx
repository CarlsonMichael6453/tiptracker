import { ScrollViewStyleReset } from "expo-router/html";
import type { PropsWithChildren } from "react";

const theme = "#0E0E0E";
/** First-paint colors match the app's own light and dark palettes, so "system" never flashes the wrong one. */
const LIGHT_BG = "#F3EEE4";
const LIGHT_TEXT = "#1C1E17";
const DARK_BG = "#12140F";
const DARK_TEXT = "#F4F1E6";

/** Document shell for the GitHub Pages build, including Add to Home Screen tags. */
export default function Root({ children }: PropsWithChildren) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no, viewport-fit=cover" />
        <title>Apron Pocket</title>
        <meta name="description" content="A personal record of restaurant shifts, tips, and tip-out. It stays in this browser." />
        <meta name="theme-color" content={theme} />
        <meta name="application-name" content="Apron Pocket" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="apple-mobile-web-app-title" content="Apron Pocket" />
        <link rel="manifest" href="/apron-pocket/manifest.webmanifest" />
        <link rel="icon" type="image/x-icon" href="/apron-pocket/favicon.ico" />
        <link rel="icon" type="image/png" sizes="48x48" href="/apron-pocket/favicon.png" />
        <link rel="apple-touch-icon" href="/apron-pocket/apple-touch-icon.png" />
        <script
          dangerouslySetInnerHTML={{
            __html: `(function () {
              var build = "tiptracker-build-id";
              // Same as public/index.html: only a deployed build registers the offline worker.
              var deployed = build.indexOf("tiptracker-") !== 0;
              try {
                if ("serviceWorker" in navigator) {
                  if (deployed) {
                    navigator.serviceWorker.register("/apron-pocket/sw.js", { scope: "/apron-pocket/" }).catch(function () {});
                  } else {
                    navigator.serviceWorker.getRegistrations().then(function (regs) {
                      regs.forEach(function (reg) { reg.unregister(); });
                    });
                    if (window.caches && caches.keys) {
                      caches.keys().then(function (keys) {
                        keys.forEach(function (key) { caches.delete(key); });
                      });
                    }
                  }
                }
                var seen = localStorage.getItem("tiptracker.build");
                if (seen !== build) {
                  localStorage.setItem("tiptracker.build", build);
                  var url = new URL(window.location.href);
                  if (url.searchParams.get("b") !== build) {
                    url.searchParams.set("b", build);
                    window.location.replace(url.toString());
                  }
                }
                fetch("/apron-pocket/version.json?t=" + Date.now(), { cache: "no-store" }).then(function (res) {
                  return res.json();
                }).then(function (data) {
                  if (!data || data.build === build) return;
                  var next = new URL(window.location.href);
                  next.searchParams.set("b", data.build);
                  window.location.replace(next.toString());
                }).catch(function () {});
              } catch (e) {}
            })();`,
          }}
        />
        <ScrollViewStyleReset />
        <style
          dangerouslySetInnerHTML={{
            __html: `body { background-color: ${LIGHT_BG}; }
#root:empty::after {
  content: "Opening your shifts…";
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100vh;
  color: ${LIGHT_TEXT};
  font-family: system-ui, -apple-system, sans-serif;
  font-size: 18px;
}
@media (prefers-color-scheme: dark) {
  body { background-color: ${DARK_BG}; }
  #root:empty::after { color: ${DARK_TEXT}; }
}`,
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
