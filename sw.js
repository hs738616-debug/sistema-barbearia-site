const CACHE_NAME = "barbearia-pwa-v23";
const STATIC_ASSETS = [
  "./",
  "./planos.html",
  "./index.html",
  "./cadastro.html",
  "./admin.html",
  "./master.html",
  "./privacidade.html",
  "./preview.html",
  "./css/style.css",
  "./js/config.js",
  "./js/utils.js",
  "./js/master-guard.js",
  "./js/app.js",
  "./js/api.js",
  "./js/qrcode.js",
  "./js/index.js",
  "./js/planos.js",
  "./js/cadastro.js",
  "./js/admin-pix.js",
  "./js/admin-caixa.js",
  "./js/admin-recursos.js",
  "./js/admin.js",
  "./js/master-inspecao.js",
  "./js/master.js",
  "./js/preview.js",
  "./manifest.webmanifest",
  "./icons/icon.svg",
  "./icons/pwa-192x192.png",
  "./icons/pwa-512x512.png",
  "./icons/apple-touch-icon.png"
];

function isViteInternalPath(pathname) {
  return (
    pathname.startsWith("/@") ||
    pathname.startsWith("/node_modules/") ||
    pathname.startsWith("/src/")
  );
}

function isScriptOrStyleRequest(req, pathname) {
  return (
    req.destination === "script" ||
    req.destination === "style" ||
    /\.(?:js|mjs|css)(?:$|\?)/i.test(pathname)
  );
}

function isValidAssetResponse(req, pathname, res) {
  if (!res || !res.ok) return false;
  const ct = (res.headers.get("content-type") || "").toLowerCase();
  if (isScriptOrStyleRequest(req, pathname) && ct.includes("text/html")) {
    return false;
  }
  return true;
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.all(
        STATIC_ASSETS.map(async (asset) => {
          try {
            const res = await fetch(asset, { cache: "no-cache" });
            const ct = (res.headers.get("content-type") || "").toLowerCase();
            const isAssetScriptOrCss = /\.(?:js|css)$/i.test(asset);
            if (res.ok && !(isAssetScriptOrCss && ct.includes("text/html"))) {
              await cache.put(asset, res);
            }
          } catch (_) {}
        })
      );
    }).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (
    url.origin !== self.location.origin ||
    url.hostname.includes("supabase.co") ||
    isViteInternalPath(url.pathname)
  ) {
    return;
  }

  // Network-first para páginas HTML (mantém dados e ?loja= sempre atualizados)
  if (req.mode === "navigate" || (req.headers.get("accept") || "").includes("text/html")) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req).then((cached) => cached || caches.match("./planos.html")))
    );
    return;
  }

  // Stale-while-revalidate seguro para CSS, JS e ícones locais (nunca retorna/cacheia HTML em script/CSS)
  event.respondWith(
    caches.match(req).then((cached) => {
      const validCached = cached && isValidAssetResponse(req, url.pathname, cached) ? cached : null;
      if (cached && !validCached) {
        caches.open(CACHE_NAME).then((cache) => cache.delete(req)).catch(() => {});
      }

      const networkFetch = fetch(req)
        .then((res) => {
          if (isValidAssetResponse(req, url.pathname, res)) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => validCached || Response.error());

      return validCached || networkFetch;
    })
  );
});
