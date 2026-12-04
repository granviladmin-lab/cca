/* Caches the app and all its sounds so Shout Pads works with no internet. */
var CACHE = 'shout-pads-v3';
var SHELL = ['./', 'index.html', 'app.js', 'app.css', 'icon.png', 'sounds/index.json'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return c.addAll(SHELL).then(function () {
      return fetch('sounds/index.json').then(function (r) { return r.json(); }).then(function (idx) {
        var files = Object.keys(idx.drums).map(function (id) { return 'sounds/drum-' + id + '.mp3'; })
          .concat(Object.keys(idx.organ).map(function (id) { return 'sounds/organ-' + id + '.mp3'; }));
        Object.keys(idx.layers || {}).forEach(function (id) {
          for (var i = 0; i < idx.layers[id]; i++) files.push('sounds/drum-' + id + '-' + i + '.mp3');
        });
        return c.addAll(files);
      });
    });
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(function (hit) {
    return hit || fetch(e.request);
  }));
});
