/**
 * ============================================================================
 * AUTOMATIC EXPENSE TRACKER BY SUBIN KHULLAR
 * File: service-worker.js
 * Purpose: Offline-First Progressive Web App (PWA) Service Worker.
 *          Manages versioned Cache Storage for all HTML, CSS, Vanilla JS
 *          modules, Manifest, and pinned Chart.js / jsPDF libraries so the
 *          entire personal finance suite functions 100% without internet access.
 * (C) Copyright 2026 Subin Khullar. All rights reserved.
 * ============================================================================
 */

'use strict';

const CACHE_VERSION = 'v1.0.0-2026';
const CORE_CACHE_NAME = `aet-subinkhullar-core-${CACHE_VERSION}`;
const RUNTIME_CACHE_NAME = `aet-subinkhullar-runtime-${CACHE_VERSION}`;

/**
 * Complete list of local application assets required for 100% offline use.
 */
const CORE_ASSETS = [
  './',
  './index.html',
  './profile.html',
  './privacy.html',
  './help.html',
  './styles.css',
  './manifest.json',
  './db.js',
  './charts.js',
  './categories.js',
  './accounts.js',
  './transactions.js',
  './budgets.js',
  './subscriptions.js',
  './goals.js',
  './networth.js',
  './financial-health.js',
  './forecast.js',
  './analytics.js',
  './reports.js',
  './dashboard.js',
  './settings.js',
  './app.js',
  './profile.js',
  './privacy.js',
  './help.js'
];

/**
 * Pinned visualization and local PDF libraries cached for offline execution.
 * Cached gracefully so offline/intranet installs never fail if CDN is unreachable.
 */
const VENDOR_ASSETS = [
  'https://cdn.jsdelivr.net/npm/chart.js@4.4.4/dist/chart.umd.min.js',
  'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js'
];

/* ----------------------------------------------------------------------------
   INSTALL EVENT: Pre-cache all core app assets & optional vendor libraries
   ------------------------------------------------------------------------- */
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const coreCache = await caches.open(CORE_CACHE_NAME);
      await coreCache.addAll(CORE_ASSETS);

      const runtimeCache = await caches.open(RUNTIME_CACHE_NAME);
      await Promise.allSettled(
        VENDOR_ASSETS.map(async (url) => {
          const response = await fetch(url, { mode: 'cors' });
          if (response && response.ok) {
            await runtimeCache.put(url, response);
          }
        })
      );

      await self.skipWaiting();
    })()
  );
});

/* ----------------------------------------------------------------------------
   ACTIVATE EVENT: Clean up superseded caches & claim active clients
   ------------------------------------------------------------------------- */
self.addEventListener('activate', (event) => {
  const validCaches = new Set([CORE_CACHE_NAME, RUNTIME_CACHE_NAME]);
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.map((key) => {
          if (!validCaches.has(key)) {
            return caches.delete(key);
          }
          return Promise.resolve();
        })
      );
      await self.clients.claim();
    })()
  );
});

/* ----------------------------------------------------------------------------
   FETCH EVENT: Offline-First Stale-While-Revalidate + Navigation Fallback
   ------------------------------------------------------------------------- */
self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Only cache safe GET requests over HTTP/HTTPS
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // Handle pinned external CDN assets with Cache-First strategy
  if (url.origin !== self.location.origin) {
    if (VENDOR_ASSETS.includes(request.url)) {
      event.respondWith(
        (async () => {
          const cached = await caches.match(request);
          if (cached) return cached;
          try {
            const networkResp = await fetch(request);
            if (networkResp && networkResp.ok) {
              const cache = await caches.open(RUNTIME_CACHE_NAME);
              cache.put(request, networkResp.clone());
            }
            return networkResp;
          } catch (_) {
            return new Response('', { status: 503, statusText: 'Offline' });
          }
        })()
      );
    }
    return;
  }

  // Same-Origin Assets & HTML Pages: Cache-First with Background Revalidation
  event.respondWith(
    (async () => {
      const cache = await caches.open(CORE_CACHE_NAME);
      const cached = await cache.match(request, { ignoreSearch: true });

      const networkFetch = fetch(request)
        .then((networkResp) => {
          if (networkResp && networkResp.ok && networkResp.type === 'basic') {
            cache.put(request, networkResp.clone());
          }
          return networkResp;
        })
        .catch(() => null);

      if (cached) {
        event.waitUntil(networkFetch);
        return cached;
      }

      const fresh = await networkFetch;
      if (fresh) return fresh;

      // Offline navigation fallback to index.html
      if (request.mode === 'navigate') {
        const fallback = await cache.match('./index.html');
        if (fallback) return fallback;
      }

      return new Response('Offline — Resource not cached yet.', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      });
    })()
  );
});

/* ----------------------------------------------------------------------------
   MESSAGE HANDLER: Supports explicit cache refresh or skipWaiting triggers
   ------------------------------------------------------------------------- */
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
