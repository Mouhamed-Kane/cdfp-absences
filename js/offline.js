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

  /**
   * Copie « à plat » : les objets venant de l'interface sont des proxys Alpine, qu'IndexedDB refuse
   * (DataCloneError). Sans cette copie, l'écriture partait dans localStorage alors que la lecture
   * ne regardait qu'IndexedDB : la session était perdue à chaque actualisation (bug du 20 déc.).
   */
  function brut(v) { return v === undefined ? v : JSON.parse(JSON.stringify(v)); }

  window.Hors = {
    lire: function (cle) {
      return operation('cles', 'readonly', function (s) { return s.get(cle); }).then(function (v) {
        if (v !== undefined && v !== null) return v;
        // une ancienne écriture a pu atterrir dans localStorage : on la reprend et on la range dans IndexedDB
        return repli.lire(cle).then(function (r) {
          if (r === null || r === undefined) return null;
          return operation('cles', 'readwrite', function (s) { return s.put(r, cle); })
            .then(function () { return repli.effacer(cle); }, function () { }).then(function () { return r; });
        });
      }, function () { return repli.lire(cle); });
    },
    ecrire: function (cle, valeur) {
      var v = brut(valeur);
      return operation('cles', 'readwrite', function (s) { return s.put(v, cle); })
        .then(function () { return repli.effacer(cle); }, function () { return repli.ecrire(cle, v); });
    },
    effacer: function (cle) {
      return operation('cles', 'readwrite', function (s) { return s.delete(cle); }).catch(function () { })
        .then(function () { return repli.effacer(cle); });
    },
    /** Nombre d'appels en attente d'envoi (sans compter ceux que le serveur a refusés). */
    nombreEnAttente: function () {
      return this.envois().then(function (l) { return l.filter(function (e) { return e.etat !== 'refuse'; }).length; });
    },

    // ---------- File des appels à envoyer (clé : uuid_client) ----------
    envois: function () {
      var deRepli = function () { return repli.lire('file_envois').then(function (o) { return Object.keys(o || {}).map(function (k) { return o[k]; }); }); };
      return operation('file_envois', 'readonly', function (s) { return s.getAll(); }).then(function (l) {
        l = l || [];
        // appels gardés dans localStorage par une ancienne version : on les ajoute à la liste et on les range dans IndexedDB
        return deRepli().then(function (anciens) {
          if (!anciens.length) return l;
          var vus = {}; l.forEach(function (e) { vus[e.uuid_client] = true; });
          var neufs = anciens.filter(function (e) { return e && e.uuid_client && !vus[e.uuid_client]; });
          return operation('file_envois', 'readwrite', function (s) { neufs.forEach(function (e) { s.put(e); }); })
            .then(function () { return repli.effacer('file_envois'); }, function () { })
            .then(function () { return l.concat(neufs); });
        });
      }, deRepli);
    },
    mettreEnvoi: function (envoi) {
      var e = brut(envoi);
      return operation('file_envois', 'readwrite', function (s) { return s.put(e); }).catch(function () {
        return repli.lire('file_envois').then(function (o) { o = o || {}; o[e.uuid_client] = e; return repli.ecrire('file_envois', o); });
      });
    },
    retirerEnvoi: function (uuid) {
      var duRepli = function () { return repli.lire('file_envois').then(function (o) { if (!o || !o[uuid]) return; delete o[uuid]; return repli.ecrire('file_envois', o); }); };
      return operation('file_envois', 'readwrite', function (s) { return s.delete(uuid); }).catch(function () { }).then(duRepli);
    }
  };
})();
