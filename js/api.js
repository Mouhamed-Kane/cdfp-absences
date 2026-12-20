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

  window.Api = {
    ErreurApi: ErreurApi,
    jeton: '',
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
