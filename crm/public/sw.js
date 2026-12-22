const CACHE_NAME = "ciu-crm-shell-v1";
const APP_SHELL = ["/manifest.webmanifest", "/ciu-crm-app-icon.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
    ).then(() => self.clients.claim())
  );
});

// Do not cache authenticated CRM pages or API responses; always let the server
// and Supabase enforce current authentication and permissions.
self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/_next/")) return;
  if (url.pathname === "/manifest.webmanifest" || url.pathname === "/ciu-crm-app-icon.svg") {
    event.respondWith(
      caches.match(request).then((cached) => cached || fetch(request))
    );
  }
});