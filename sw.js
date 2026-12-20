/*
 * sw.js — service worker : met en cache toute l'interface pour qu'elle s'ouvre sans réseau.
 * Les appels à l'API (script.google.com) ne passent jamais par le cache.
 * Changer VERSION à chaque mise en ligne pour que les téléphones récupèrent la nouvelle interface.
 */
var VERSION = 'cdfp-v0.7.5';
var FICHIERS = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/config.js', 'js/offline.js', 'js/api.js', 'js/calcul.js', 'js/calcul-tests.js', 'js/app.js', 'js/appel.js', 'tests.html',
  'js/ecrans/connexion.js', 'js/ecrans/motdepasse.js', 'js/ecrans/comptes.js', 'js/ecrans/referentiels.js', 'js/ecrans/parametres.js', 'js/ecrans/profil.js', 'js/ecrans/apprenants.js', 'js/xlsx-lecture.js', 'js/edt-word.js', 'js/ecrans/emploidutemps.js', 'js/ecrans/appel.js', 'js/xlsx-ecriture.js', 'js/ecrans/suivi.js',
  'js/vendor/alpine.min.js', 'js/vendor/jszip.min.js',
  'fonts/inter-latin-400-normal.woff2', 'fonts/inter-latin-500-normal.woff2', 'fonts/inter-latin-600-normal.woff2', 'fonts/inter-latin-700-normal.woff2',
  'images/logo-cdfp.png', 'images/favicon.png', 'images/icone-192.png', 'images/icone-512.png', 'images/apple-touch-icon.png'
];

self.addEventListener('install', function (e) {
  // cache: 'reload' : on va chercher chaque fichier sur le serveur, pas dans le cache HTTP du navigateur
  // (sinon la nouvelle version pouvait garder les anciens fichiers pendant 10 min, bug du 20 déc.).
  e.waitUntil(caches.open(VERSION).then(function (c) {
    return c.addAll(FICHIERS.map(function (f) { return new Request(f, { cache: 'reload' }); }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (cles) {
    return Promise.all(cles.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // API et autres sites : réseau direct
  if (req.mode === 'navigate') {
    // Page : réseau d'abord (pour les mises à jour), cache si hors ligne
    e.respondWith(fetch(req).then(function (rep) {
      var copie = rep.clone();
      caches.open(VERSION).then(function (c) { c.put('index.html', copie); });
      return rep;
    }).catch(function () { return caches.match('index.html'); }));
    return;
  }
  // Fichiers de l'interface : cache d'abord
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(function (trouve) {
    return trouve || fetch(req).then(function (rep) {
      if (rep.ok) { var copie = rep.clone(); caches.open(VERSION).then(function (c) { c.put(req, copie); }); }
      return rep;
    });
  }));
});
