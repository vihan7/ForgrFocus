"use strict";

const CACHE_NAME = "focusforger-pwa-v12";
const APP_SHELL = [
  "/offline.html",
  "/favicon.ico",
  "/pwa-icon.svg",
  "/pwa-icon-512.png",
  "/manifest.webmanifest",
  "/focusforge.css",
  "/focusforge-rpg.css",
  "/focusforger-student-tools.css",
  "/puzzle-engine.js",
  "/game.js",
  "/focusforge-arcade.js",
  "/focusforge-profiles.js",
  "/focusforge-rpg.js",
  "/focusforge-dashboard-shell.js",
  "/focusforger-accessibility.js",
  "/focusforger-student-tools.js",
  "/pwa.js"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key.startsWith("focusforger-pwa-") && key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(() => caches.match("/offline.html"))
    );
    return;
  }

  if (APP_SHELL.includes(url.pathname)) {
    event.respondWith(
      caches.match(request).then(cached => {
        const network = fetch(request).then(response => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
          }
          return response;
        }).catch(() => cached);
        return cached || network;
      })
    );
  }
});
