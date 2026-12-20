/*
 * api.js — appels à l'API Apps Script.
 * Un seul point d'entrée : POST { action, token, donnees } en text/plain (pas de requête CORS préalable).
 * Réponse { ok, donnees } ou { ok:false, code, erreur }. Toute erreur devient une ErreurApi.
 * La file d'attente des appels et les nouveaux essais sont dans js/appel.js (sprint 4).
 */
(function () {
  'use strict';
  var DELAI_MAX_MS = 30000;

  function ErreurApi(code, message) { this.code = code; this.message = message; }
  ErreurApi.prototype = Object.create(Error.prototype);

  function envoyer(corps, delaiMs) {
    // Mode démo local : l'API tourne dans la page avec un faux classeur (dev/serveur-demo.js).
    if (window.CDFP_DEMO) {
      return new Promise(function (ok) { setTimeout(function () { ok(JSON.parse(window.CDFP_DEMO.appeler(corps))); }, 120); });
    }
    var url = window.CDFP_CONFIG && window.CDFP_CONFIG.API_URL;
    if (!url) return Promise.reject(new ErreurApi('CONFIG', 'L’adresse de l’API n’est pas encore renseignée (js/config.js).'));
    var controle = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var minuteur = setTimeout(function () { if (controle) controle.abort(); }, delaiMs || DELAI_MAX_MS);
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: corps,
      redirect: 'follow',
      signal: controle ? controle.signal : undefined
    }).then(function (rep) {
      clearTimeout(minuteur);
      if (!rep.ok) throw new ErreurApi('HTTP', 'Le serveur a répondu ' + rep.status + '. Réessayez dans un instant.');
      return rep.json();
    }, function () {
      clearTimeout(minuteur);
      throw new ErreurApi('RESEAU', navigator.onLine === false ? 'Pas de connexion internet.' : 'Le serveur ne répond pas. Vérifiez la connexion et réessayez.');
    });
  }

  // ---------- Dernières données connues (affichées tout de suite, puis mises à jour) ----------
  // Gardées dans ce navigateur, par compte, effacées à la déconnexion. Lectures seulement.
  var PREFIXE = 'cdfp-memo:';
  var MAX_ENTREES = 60, MAX_TAILLE = 400000;
  function cleMemo(action, donnees) { return PREFIXE + (Memoire.compte || '') + ':' + action + ':' + JSON.stringify(donnees || {}); }
  function indexMemo() { try { return JSON.parse(localStorage.getItem(PREFIXE + 'index') || '[]'); } catch (e) { return []; } }
  var Memoire = {
    compte: '',
    lire: function (action, donnees) {
      try { var v = localStorage.getItem(cleMemo(action, donnees)); return v ? JSON.parse(v) : null; } catch (e) { return null; }
    },
    ecrire: function (action, donnees, valeur) {
      try {
        var cle = cleMemo(action, donnees), json = JSON.stringify(valeur);
        var idx = indexMemo().filter(function (k) { return k !== cle; });
        if (json.length > MAX_TAILLE) { localStorage.removeItem(cle); localStorage.setItem(PREFIXE + 'index', JSON.stringify(idx)); return; }
        idx.push(cle);
        while (idx.length > MAX_ENTREES) localStorage.removeItem(idx.shift());
        localStorage.setItem(cle, json);
        localStorage.setItem(PREFIXE + 'index', JSON.stringify(idx));
      } catch (e) { /* stockage plein ou interdit : sans gravité */ }
    },
    /** À la déconnexion : plus rien des données de l'utilisateur dans ce navigateur. */
    effacer: function () {
      try {
        var cles = [];
        for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k && k.indexOf(PREFIXE) === 0) cles.push(k); }
        cles.forEach(function (k) { localStorage.removeItem(k); });
      } catch (e) { /* rien */ }
    }
  };

  window.Api = {
    ErreurApi: ErreurApi,
    jeton: '',
    Memoire: Memoire,
    /** Nombre de mises à jour en cours après un affichage depuis la mémoire (petit bandeau « Mise à jour… »). */
    majEnCours: 0,
    /**
     * Lecture avec les dernières données connues : surDonnees(d, true) tout de suite si ce navigateur en a,
     * puis surDonnees(d, false) avec la réponse du serveur. La promesse rend la réponse du serveur.
     * Si le serveur ne répond pas alors que des données connues sont affichées, la promesse rend null
     * (l'écran garde ce qu'il montre) au lieu d'échouer.
     */
    lire: function (action, donnees, surDonnees, cleMemoire) {
      // cleMemoire : données qui identifient la réponse en mémoire, si l'envoi contient en plus des options
      var cle = cleMemoire || donnees;
      var self = this, connu = Memoire.lire(action, cle);
      if (connu !== null) { try { surDonnees(connu, true); } catch (e) { connu = null; } }
      if (connu !== null) { self.majEnCours++; self.signaler(); }
      return this.appeler(action, donnees).then(function (d) {
        Memoire.ecrire(action, cle, d);
        surDonnees(d, false);
        return d;
      }, function (e) {
        if (connu === null || e.code === 'SESSION' || e.code === 'INTERDIT') throw e;
        if (self.surDonneesAnciennes) self.surDonneesAnciennes(e);
        return null;
      }).then(function (r) { if (connu !== null) { self.majEnCours--; self.signaler(); } return r; },
        function (e) { if (connu !== null) { self.majEnCours--; self.signaler(); } throw e; });
    },
    signaler: function () { if (this.surMaj) this.surMaj(this.majEnCours); },
    /** Retourne une promesse des données, ou rejette avec une ErreurApi {code, message}. options.delai : délai maximal en ms (envoi de fichiers, PDF). */
    appeler: function (action, donnees, options) {
      var corps = JSON.stringify({ action: action, token: this.jeton || '', donnees: donnees || {} });
      return envoyer(corps, options && options.delai).then(function (rep) {
        if (!rep || typeof rep !== 'object') throw new ErreurApi('REPONSE', 'Réponse du serveur illisible.');
        if (!rep.ok) {
          var e = new ErreurApi(rep.code || 'ERREUR', rep.erreur || 'Erreur inconnue.');
          if (window.Api.surErreur) window.Api.surErreur(e);
          throw e;
        }
        return rep.donnees;
      });
    }
  };
})();
