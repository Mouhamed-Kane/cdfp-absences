/*
 * app.js — état de l'application (Alpine.store('app')), navigation par #route, menus par rôle, utilitaires.
 */
(function () {
  'use strict';

  var LIBELLES_ROLES = { super_admin: 'Super-admin', chef_travaux: 'Chef de travaux', surveillant: 'Surveillant', formateur: 'Formateur' };

  /** Écrans par route : rôles autorisés, sprint de livraison si l'écran n'est pas encore construit. */
  var ROUTES = {
    'comptes': { roles: ['super_admin', 'chef_travaux'], titre: 'Comptes et rôles' },
    'referentiels': { roles: ['super_admin', 'chef_travaux'], titre: 'Filières et classes' },
    'referentiels/annees': { roles: ['super_admin', 'chef_travaux'], titre: 'Années scolaires' },
    'referentiels/modules': { roles: ['super_admin', 'chef_travaux'], titre: 'Modules' },
    'referentiels/salles': { roles: ['super_admin', 'chef_travaux'], titre: 'Salles' },
    'parametres': { roles: ['super_admin'], titre: 'Paramètres' },
    'profil': { roles: ['super_admin', 'chef_travaux', 'surveillant', 'formateur'], titre: 'Mon profil' },
    'profil/modifier': { roles: ['formateur'], titre: 'Mes informations' },
    'mot-de-passe': { roles: ['super_admin', 'chef_travaux', 'surveillant', 'formateur'], titre: 'Changer mon mot de passe' },
    'tableau-de-bord': { roles: ['super_admin', 'chef_travaux', 'surveillant'], titre: 'Tableau de bord' },
    // Apprenants (sprint 2). Le chef de travaux y vient pour la suppression définitive et la réinscription.
    'apprenants': { roles: ['super_admin', 'chef_travaux', 'surveillant'], titre: 'Apprenants' },
    'apprenants/fiche': { roles: ['super_admin', 'chef_travaux', 'surveillant'], titre: 'Suivi de l’apprenant' },
    'apprenants/nouveau': { roles: ['super_admin', 'surveillant'], titre: 'Ajouter un apprenant' },
    'apprenants/modifier': { roles: ['super_admin', 'surveillant'], titre: 'Modifier l’apprenant' },
    'apprenants/reinscription': { roles: ['super_admin', 'chef_travaux', 'surveillant'], titre: 'Réinscription annuelle' },
    'import-excel': { roles: ['super_admin', 'surveillant'], titre: 'Import Excel' },
    // Emploi du temps (sprint 3) : lecture pour le surveillant ; import Word : super-admin et chef de travaux
    'emploi-du-temps': { roles: ['super_admin', 'chef_travaux', 'surveillant'], titre: 'Emploi du temps' },
    'formateurs': { roles: ['super_admin', 'chef_travaux', 'surveillant'], titre: 'Emploi du temps par formateur' },
    'emploi-du-temps/import': { roles: ['super_admin', 'chef_travaux'], titre: 'Importer un emploi du temps' },
    'justificatifs': { roles: ['super_admin', 'surveillant'], titre: 'Justificatifs' },
    'exports': { roles: ['super_admin', 'chef_travaux', 'surveillant'], titre: 'Exports' },
    'suivi-appels': { roles: ['super_admin', 'chef_travaux'], titre: 'Suivi des appels' },
    'journal': { roles: ['super_admin'], titre: 'Journal des modifications' },
    // Appel (sprint 4) : le chef de travaux et le super-admin font aussi l'appel de leurs propres cours
    'mes-cours': { roles: ['formateur', 'chef_travaux', 'super_admin'], titre: 'Mes cours' },
    'appel': { roles: ['formateur', 'chef_travaux', 'super_admin'], titre: 'Faire l’appel' },
    'mes-apprenants': { roles: ['formateur'], titre: 'Mes apprenants' },
    'appel-web': { roles: ['super_admin', 'chef_travaux', 'surveillant'], titre: 'Appel de la séance' },
    // La cloche (après le sprint 5) : tous les rôles
    'notifications': { roles: ['super_admin', 'chef_travaux', 'surveillant', 'formateur'], titre: 'Notifications' }
  };

  /** Menus latéraux, repris des maquettes (validé le 19 déc. : « Années, filières et classes » puis « Modules et salles »). */
  var MENUS = {
    // Maquettes + entrées ajoutées à la demande de Mohamed le 19 déc. (le super-admin peut tout faire)
    super_admin: [
      ['tableau-de-bord', 'Tableau de bord'], ['apprenants', 'Apprenants'], ['emploi-du-temps', 'Emploi du temps'], ['mes-cours', 'Mes cours'],
      ['import-excel', 'Import Excel'], ['justificatifs', 'Justificatifs'], ['exports', 'Exports'], ['suivi-appels', 'Suivi des appels'],
      ['comptes', 'Comptes et rôles'], ['referentiels', 'Années, filières et classes'],
      ['referentiels/modules', 'Modules et salles'], ['parametres', 'Paramètres'], ['journal', 'Journal des modifications']
    ],
    chef_travaux: [
      ['tableau-de-bord', 'Tableau de bord'], ['emploi-du-temps', 'Emploi du temps'], ['mes-cours', 'Mes cours'], ['referentiels', 'Classes et modules'], ['formateurs', 'Formateurs'],
      ['suivi-appels', 'Suivi des appels'], ['exports', 'Exports'], ['apprenants', 'Apprenants'], ['comptes', 'Comptes et rôles']
    ],
    surveillant: [
      ['tableau-de-bord', 'Tableau de bord'], ['apprenants', 'Apprenants'], ['emploi-du-temps', 'Emploi du temps'],
      ['import-excel', 'Import Excel'], ['justificatifs', 'Justificatifs'], ['exports', 'Exports']
    ],
    formateur: [['mes-cours', 'Mes cours'], ['mes-apprenants', 'Mes apprenants'], ['profil', 'Profil']]
  };

  /** Écran d'arrivée après connexion (sprint 1 : premier écran construit pour le rôle). */
  var ACCUEIL = { super_admin: 'comptes', chef_travaux: 'comptes', surveillant: 'tableau-de-bord', formateur: 'mes-cours' };

  // ---------- Utilitaires de format ----------
  var MOIS_COURTS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  var MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

  function partiesDate(iso) {
    var m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/);
    if (!m) return null;
    return { a: +m[1], m: +m[2], j: +m[3], h: m[4], mi: m[5] };
  }

  var F = {
    roles: LIBELLES_ROLES,
    role: function (r) { return LIBELLES_ROLES[r] || r; },
    /** "770000020" -> "77 000 00 20" */
    telephone: function (t) {
      var s = String(t || '');
      return /^\d{9}$/.test(s) ? s.substr(0, 2) + ' ' + s.substr(2, 3) + ' ' + s.substr(5, 2) + ' ' + s.substr(7, 2) : s;
    },
    identifiant: function (u) { return u ? (u.telephone ? F.telephone(u.telephone) : (u.email || '')) : ''; },
    nomComplet: function (u) { return u ? [u.prenom, u.nom].filter(Boolean).join(' ') : ''; },
    initiales: function (u) {
      if (!u) return '';
      if (u.role === 'super_admin' && !u.prenom) return 'SA';
      var mots = [u.prenom, u.nom].filter(Boolean).join(' ').split(/\s+/).filter(Boolean);
      return ((mots[0] || '').charAt(0) + (mots.length > 1 ? mots[mots.length - 1].charAt(0) : (mots[0] || '').charAt(1))).toUpperCase();
    },
    /** Dernière connexion : "Aujourd’hui, 07h50", "Hier, 16h40", "20 nov" */
    derniereConnexion: function (iso) {
      var p = partiesDate(iso);
      if (!p) return '';
      var d = new Date(Date.UTC(p.a, p.m - 1, p.j));
      var auj = new Date(); var aujUTC = Date.UTC(auj.getUTCFullYear(), auj.getUTCMonth(), auj.getUTCDate());
      var ecart = Math.round((aujUTC - d.getTime()) / 86400000);
      var heure = p.h ? p.h + 'h' + p.mi : '';
      if (ecart === 0) return 'Aujourd’hui' + (heure ? ', ' + heure : '');
      if (ecart === 1) return 'Hier' + (heure ? ', ' + heure : '');
      return p.j + ' ' + MOIS_COURTS[p.m - 1].replace('.', '') + (p.a !== auj.getUTCFullYear() ? ' ' + p.a : '');
    },
    /** "2027-04-04" -> "4 avril" ; avec l'année si demandée */
    date: function (iso, avecAnnee) {
      var p = partiesDate(iso);
      if (!p) return '';
      return p.j + ' ' + MOIS[p.m - 1] + (avecAnnee ? ' ' + p.a : '');
    },
    /** "2026-10-04" -> "04/10/2026" (champs de saisie) */
    dateSaisie: function (iso) {
      var p = partiesDate(iso);
      if (!p) return '';
      return (p.j < 10 ? '0' : '') + p.j + '/' + (p.m < 10 ? '0' : '') + p.m + '/' + p.a;
    },
    /** "2026-11-23" -> "lun. 23 nov." */
    jourCourt: function (iso) {
      var p = partiesDate(iso);
      if (!p) return '';
      var j = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'][new Date(Date.UTC(p.a, p.m - 1, p.j)).getUTCDay()];
      return j + ' ' + p.j + ' ' + MOIS_COURTS[p.m - 1].replace('.', '');
    },
    /** Heures : 4 -> "4 h", 1.5 -> "1 h 30" */
    heures: function (h) {
      h = Number(h) || 0;
      var e = Math.floor(h), m = Math.round((h - e) * 60);
      return e + ' h' + (m ? ' ' + (m < 10 ? '0' : '') + m : '');
    },
    /** "08:00" -> "08h" ; "08:30" -> "08h30" */
    heure: function (hm) {
      var m = String(hm || '').match(/^(\d{1,2}):(\d{2})/);
      return m ? (m[1].length < 2 ? '0' : '') + m[1] + 'h' + (m[2] === '00' ? '' : m[2]) : '';
    },
    /** Date du jour à Dakar (UTC+0) au format JJ/MM/AAAA */
    aujourdhuiSaisie: function () {
      var d = new Date();
      return F.dateSaisie(d.toISOString().substr(0, 10));
    },
    pluriel: function (n, mot, motPluriel) { return n + ' ' + (n > 1 ? (motPluriel || mot + 's') : mot); },
    /** Période de fermeture : "4 avril" ou "24 déc. → 2 janv." */
    periode: function (du, au) {
      if (!au || du === au) return F.date(du);
      var a = partiesDate(du), b = partiesDate(au);
      if (!a || !b) return '';
      return a.j + ' ' + MOIS_COURTS[a.m - 1] + ' → ' + b.j + ' ' + MOIS_COURTS[b.m - 1];
    }
  };
  window.F = F;

  function lireRoute() {
    var h = (location.hash || '').replace(/^#\/?/, '');
    return h.split('?')[0];
  }

  /** Paramètres de la route : #/apprenants/fiche?id=… -> { id: '…' } */
  function lireParams() {
    var h = (location.hash || '').split('?')[1] || '';
    var p = {};
    h.split('&').forEach(function (x) { if (!x) return; var kv = x.split('='); p[decodeURIComponent(kv[0])] = decodeURIComponent(kv.slice(1).join('=') || ''); });
    return p;
  }

  document.addEventListener('alpine:init', function () {
    Alpine.store('app', {
      pret: false,
      utilisateur: null,
      parametres: null,
      referentiels: null,
      modulesEnseignes: [],
      route: lireRoute(),
      params: lireParams(),
      enLigne: navigator.onLine !== false,
      menuOuvert: false,
      toasts: [],
      demo: !!window.CDFP_DEMO,
      notifications: [],      // calculées par l'API (notifications.lister)
      notifLues: [],          // identifiants déjà lus, gardés dans ce navigateur
      notifChargees: false,
      majEnCours: 0,          // dernières données connues affichées, mise à jour en cours

      get role() { return this.utilisateur ? this.utilisateur.role : ''; },
      get menu() { return this.utilisateur ? (MENUS[this.utilisateur.role] || []) : []; },
      get definition() { return ROUTES[this.route] || null; },
      get estFormateur() { return this.role === 'formateur'; },
      get notifNonLues() { var lues = this.notifLues; return this.notifications.filter(function (n) { return lues.indexOf(n.id) === -1; }).length; },

      // ---------- La cloche ----------
      cleNotif: function (quoi) { return 'cdfp-notif-' + quoi + ':' + (this.utilisateur ? this.utilisateur.id : ''); },
      lireLocal: function (cle, defaut) { try { var v = localStorage.getItem(cle); return v ? JSON.parse(v) : defaut; } catch (e) { return defaut; } },
      ecrireLocal: function (cle, v) { try { localStorage.setItem(cle, JSON.stringify(v)); } catch (e) { /* stockage plein ou interdit */ } },
      /** Charge la liste (au démarrage, puis toutes les 5 minutes). Hors connexion : la dernière liste reçue. */
      chargerNotifications: function (sansReseau) {
        var self = this;
        if (!this.utilisateur) return Promise.resolve();
        this.notifLues = this.lireLocal(this.cleNotif('lues'), []);
        if (!this.notifChargees) this.notifications = this.lireLocal(this.cleNotif('liste'), []);
        if (!this.enLigne || sansReseau) return Promise.resolve();
        return Api.appeler('notifications.lister', {}).then(function (d) { self.recevoirNotifications(d.notifications); })
          .catch(function () { /* on garde la dernière liste */ });
      },
      /** Liste reçue du serveur (notifications.lister, ou demarrage qui l'apporte dans la même réponse). */
      recevoirNotifications: function (liste) {
        this.notifications = liste || [];
        this.notifChargees = true;
        var ids = this.notifications.map(function (n) { return n.id; });
        this.notifLues = this.lireLocal(this.cleNotif('lues'), []).filter(function (id) { return ids.indexOf(id) !== -1; });
        this.ecrireLocal(this.cleNotif('liste'), this.notifications);
        this.ecrireLocal(this.cleNotif('lues'), this.notifLues);
      },
      marquerLue: function (id) {
        if (this.notifLues.indexOf(id) === -1) { this.notifLues = this.notifLues.concat([id]); this.ecrireLocal(this.cleNotif('lues'), this.notifLues); }
      },
      toutMarquerLu: function () {
        this.notifLues = this.notifications.map(function (n) { return n.id; });
        this.ecrireLocal(this.cleNotif('lues'), this.notifLues);
      },
      ouvrirNotification: function (n) {
        this.marquerLue(n.id);
        if (n.lien && n.lien.route) this.allerA(n.lien.route, n.lien.id ? { id: n.lien.id } : {});
      },
      surveillerNotifications: function () {
        var self = this;
        if (this._minuteurNotif) return;
        this._minuteurNotif = setInterval(function () { if (self.utilisateur) self.chargerNotifications(); }, 5 * 60 * 1000);
      },

      /** Route du menu à surligner (ex. referentiels/annees -> referentiels) */
      estActif: function (cible) {
        if (this.route === cible) return true;
        if (cible === 'referentiels' && (this.route === 'referentiels/annees')) return true;
        if (cible === 'referentiels/modules' && this.route === 'referentiels/salles') return true;
        if (this.role === 'chef_travaux' && cible === 'referentiels' && this.route.indexOf('referentiels') === 0) return true;
        if (cible === 'profil' && this.route === 'profil/modifier') return true;
        if (cible === 'mes-cours' && this.route === 'appel') return true;
        if (cible === 'emploi-du-temps' && this.route === 'appel-web' && (this.params || {}).retour !== 'tableau-de-bord') return true;
        if (cible === 'apprenants' && this.route.indexOf('apprenants/') === 0) return true;
        if (cible === 'tableau-de-bord' && this.route === 'appel-web' && (this.params || {}).retour === 'tableau-de-bord') return true;
        if (cible === 'emploi-du-temps' && (this.route === 'emploi-du-temps/import' || (this.route === 'formateurs' && this.role !== 'chef_travaux'))) return true;
        return false;
      },

      /** Va vers une route avec des paramètres : allerA('apprenants/fiche', { id: x }) */
      allerA: function (route, params) {
        var q = Object.keys(params || {}).filter(function (k) { return params[k] !== '' && params[k] !== undefined && params[k] !== null; })
          .map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]); }).join('&');
        this.aller(route + (q ? '?' + q : ''));
      },

      aller: function (route) {
        this.menuOuvert = false;
        if ((location.hash || '').replace(/^#\/?/, '') === route) this.appliquerRoute();
        else location.hash = '#/' + route;
      },

      appliquerRoute: function () {
        var r = lireRoute();
        if (!this.utilisateur) { this.route = 'connexion'; if (r !== 'connexion') history.replaceState(null, '', '#/connexion'); return; }
        if (this.utilisateur.doit_changer_mot_de_passe) { this.route = 'mot-de-passe'; if (r !== 'mot-de-passe') history.replaceState(null, '', '#/mot-de-passe'); return; }
        var def = ROUTES[r];
        if (!def || def.roles.indexOf(this.role) === -1) {
          r = ACCUEIL[this.role];
          history.replaceState(null, '', '#/' + r);
        }
        this.params = lireParams();
        this.route = r;
        window.scrollTo(0, 0);
      },

      notifier: function (texte, type) {
        var t = { id: Date.now() + Math.random(), texte: texte, type: type || 'info' };
        this.toasts.push(t);
        var self = this;
        setTimeout(function () { self.toasts = self.toasts.filter(function (x) { return x.id !== t.id; }); }, type === 'erreur' ? 6000 : 3500);
      },

      /** Enregistre la session et les données reçues (pour ouvrir l'appli hors ligne). */
      memoriser: function () {
        return Hors.ecrire('session', { token: Api.jeton, utilisateur: this.utilisateur, parametres: this.parametres, referentiels: this.referentiels, modulesEnseignes: this.modulesEnseignes });
      },

      ouvrirSession: function (token, utilisateur) {
        Api.jeton = token;
        Api.Memoire.compte = utilisateur ? utilisateur.id : '';
        this.utilisateur = utilisateur;
        var self = this;
        this.notifications = []; this.notifChargees = false;
        return this.memoriser().then(function () { return self.rafraichir(); }).then(function () { self.appliquerRoute(); self.synchroniser(); self.chargerNotifications(true); self.surveillerNotifications(); });
      },

      /** Envoie les appels gardés sur le téléphone (sprint 4). */
      synchroniser: function () {
        if (window.AppelHorsLigne && this.utilisateur) window.AppelHorsLigne.Synchro.demarrer();
      },

      /** Recharge utilisateur, paramètres et référentiels depuis l'API. */
      rafraichir: function () {
        var self = this;
        // la cloche arrive dans la même réponse : une demande de moins à l'ouverture
        return Api.appeler('demarrage', { avec_notifications: true }).then(function (d) {
          self.utilisateur = d.utilisateur;
          Api.Memoire.compte = d.utilisateur ? d.utilisateur.id : '';
          if (d.notifications) self.recevoirNotifications(d.notifications);
          if (d.parametres) self.parametres = d.parametres;
          if (d.referentiels) self.referentiels = d.referentiels;
          if (d.modules_enseignes) self.modulesEnseignes = d.modules_enseignes;
          return self.memoriser();
        });
      },

      mettreAJourUtilisateur: function (u) {
        this.utilisateur = u;
        return this.memoriser();
      },

      fermerSession: function () {
        this.utilisateur = null; this.parametres = null; this.referentiels = null; this.modulesEnseignes = []; Api.jeton = '';
        this.notifications = []; this.notifLues = []; this.notifChargees = false;
        Api.Memoire.effacer(); Api.Memoire.compte = '';
        return Hors.effacer('session');
      },

      deconnecter: function () {
        var self = this;
        var p = this.enLigne ? Api.appeler('deconnexion').catch(function () { }) : Promise.resolve();
        return p.then(function () { return self.fermerSession(); }).then(function () { self.aller('connexion'); });
      },

      demarrer: function () {
        var self = this;
        window.addEventListener('hashchange', function () { self.appliquerRoute(); });
        window.addEventListener('online', function () { self.enLigne = true; if (self.utilisateur) self.chargerNotifications(); });
        window.addEventListener('offline', function () { self.enLigne = false; });
        Api.surMaj = function (n) { self.majEnCours = n; };
        var dernierAvis = 0;
        Api.surDonneesAnciennes = function () {
          if (Date.now() - dernierAvis < 60000) return;
          dernierAvis = Date.now();
          self.notifier(self.enLigne ? 'Le serveur ne répond pas : dernières données connues affichées.' : 'Hors connexion : dernières données connues affichées.');
        };
        Api.surErreur = function (e) {
          if (e.code === 'SESSION' && self.utilisateur) {
            self.fermerSession().then(function () { self.notifier(e.message, 'erreur'); self.aller('connexion'); });
          } else if (e.code === 'MOT_DE_PASSE_A_CHANGER' && self.utilisateur) {
            self.utilisateur.doit_changer_mot_de_passe = true;
            self.appliquerRoute();
          }
        };
        return Hors.lire('session').then(function (s) {
          if (s && s.token) {
            Api.jeton = s.token;
            Api.Memoire.compte = s.utilisateur ? s.utilisateur.id : '';
            self.utilisateur = s.utilisateur; self.parametres = s.parametres; self.referentiels = s.referentiels; self.modulesEnseignes = s.modulesEnseignes || [];
          }
          self.appliquerRoute();
          self.pret = true;
          // en ligne, la cloche arrive avec demarrage (rafraichir) ; ici seulement la dernière liste gardée
          if (s && s.token) { self.synchroniser(); self.chargerNotifications(self.enLigne); self.surveillerNotifications(); }
          if (s && s.token && self.enLigne) {
            return self.rafraichir().then(function () { self.appliquerRoute(); }).catch(function () { /* hors ligne : on garde les données en mémoire */ });
          }
        });
      }
    });
  });

  document.addEventListener('alpine:initialized', function () {
    Alpine.store('app').demarrer();
  });

  // Service worker : l'appli s'ouvre sans réseau.
  if ('serviceWorker' in navigator && location.protocol !== 'file:' && !window.CDFP_DEMO_SANS_SW) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () { /* navigateur sans service worker */ });
    });
  }
})();
