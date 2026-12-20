/*
 * offline.js — stockage local (IndexedDB) : session, dernières données reçues,
 * séances de la semaine avec les listes des classes (sprint 4), et file des appels à envoyer.
 * Si IndexedDB n'est pas disponible, repli sur localStorage.
 */
(function () {
  'use strict';
  var NOM_BASE = 'cdfp-absences';
  var VERSION = 1;
  var STORES = ['cles', 'file_envois'];
  var basePromesse = null;

  function ouvrir() {
    if (basePromesse) return basePromesse;
    basePromesse = new Promise(function (ok, ko) {
      if (!('indexedDB' in window)) return ko(new Error('IndexedDB indisponible'));
      var req;
      try { req = indexedDB.open(NOM_BASE, VERSION); } catch (e) { return ko(e); }
      req.onupgradeneeded = function () {
        var db = req.result;
        STORES.forEach(function (s) { if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, s === 'file_envois' ? { keyPath: 'uuid_client' } : undefined); });
      };
      req.onsuccess = function () { ok(req.result); };
      req.onerror = function () { ko(req.error); };
    });
    return basePromesse;
  }

  function operation(store, mode, fn) {
    return ouvrir().then(function (db) {
      return new Promise(function (ok, ko) {
        var tx = db.transaction(store, mode);
        var r = fn(tx.objectStore(store));
        tx.oncomplete = function () { ok(r && 'result' in r ? r.result : undefined); };
        tx.onerror = function () { ko(tx.error); };
      });
    });
  }

  var repli = {
    lire: function (cle) { try { var v = localStorage.getItem('cdfp:' + cle); return Promise.resolve(v ? JSON.parse(v) : null); } catch (e) { return Promise.resolve(null); } },
    ecrire: function (cle, valeur) { try { localStorage.setItem('cdfp:' + cle, JSON.stringify(valeur)); } catch (e) { } return Promise.resolve(); },
    effacer: function (cle) { try { localStorage.removeItem('cdfp:' + cle); } catch (e) { } return Promise.resolve(); }
  };

  window.Hors = {
    lire: function (cle) {
      return operation('cles', 'readonly', function (s) { return s.get(cle); }).then(function (v) { return v === undefined ? null : v; }, function () { return repli.lire(cle); });
    },
    ecrire: function (cle, valeur) {
      return operation('cles', 'readwrite', function (s) { return s.put(valeur, cle); }).catch(function () { return repli.ecrire(cle, valeur); });
    },
    effacer: function (cle) {
      return operation('cles', 'readwrite', function (s) { return s.delete(cle); }).catch(function () { return repli.effacer(cle); });
    },
    /** Nombre d'appels en attente d'envoi (sans compter ceux que le serveur a refusés). */
    nombreEnAttente: function () {
      return this.envois().then(function (l) { return l.filter(function (e) { return e.etat !== 'refuse'; }).length; });
    },

    // ---------- File des appels à envoyer (clé : uuid_client) ----------
    envois: function () {
      return operation('file_envois', 'readonly', function (s) { return s.getAll(); }).then(function (l) { return l || []; }, function () {
        return repli.lire('file_envois').then(function (o) { return Object.keys(o || {}).map(function (k) { return o[k]; }); });
      });
    },
    mettreEnvoi: function (envoi) {
      return operation('file_envois', 'readwrite', function (s) { return s.put(envoi); }).catch(function () {
        return repli.lire('file_envois').then(function (o) { o = o || {}; o[envoi.uuid_client] = envoi; return repli.ecrire('file_envois', o); });
      });
    },
    retirerEnvoi: function (uuid) {
      return operation('file_envois', 'readwrite', function (s) { return s.delete(uuid); }).catch(function () {
        return repli.lire('file_envois').then(function (o) { o = o || {}; delete o[uuid]; return repli.ecrire('file_envois', o); });
      });
    }
  };
})();
