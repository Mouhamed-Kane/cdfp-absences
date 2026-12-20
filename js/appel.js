/*
 * appel.js — l'appel hors ligne (sprint 4).
 *
 *  - Cours : séances de la semaine et listes d'appel gardées sur le téléphone (IndexedDB, par utilisateur),
 *    pour ouvrir Mes cours et faire l'appel sans réseau.
 *  - Synchro : file des appels validés. Chaque appel porte un uuid_client : un renvoi ne crée rien côté serveur.
 *    Envoi dès la validation, au retour du réseau (événement online) et toutes les 30 s, avec un délai croissant
 *    si le serveur est lent, occupé ou injoignable. Un appel refusé (verrouillé, déjà fait…) reste affiché avec
 *    la raison jusqu'à ce que le formateur le retire.
 *  - Saisie : règles d'affichage de l'écran d'appel (statuts P/A/R/D, retards 15/30/45 min ou 1 h et plus),
 *    calcul immédiat des heures avec calcul.js (le serveur recalcule et fait foi).
 */
(function () {
  'use strict';

  // Erreurs qui ne disent rien de l'appel lui-même : on réessaie plus tard.
  var A_REESSAYER = ['RESEAU', 'HTTP', 'OCCUPE', 'SERVEUR', 'REPONSE', 'CONFIG', 'SESSION', 'MOT_DE_PASSE_A_CHANGER'];
  var DELAIS_MS = [15000, 30000, 60000, 120000, 300000];
  var PERIODE_MS = 30000;

  function app() { return window.Alpine ? Alpine.store('app') : null; }
  function userId() { var a = app(); return a && a.utilisateur ? a.utilisateur.id : ''; }

  // ---------- Heures (Dakar = UTC+0 toute l'année) ----------
  function maintenantIso() { return new Date().toISOString().substr(0, 19); }
  function isoPlus(date, hm, minutes) {
    var p = String(date).split('-').map(Number), h = String(hm || '00:00').split(':').map(Number);
    return new Date(Date.UTC(p[0], p[1] - 1, p[2], h[0], h[1] || 0) + (minutes || 0) * 60000).toISOString().substr(0, 19);
  }
  function minutes(hm) { var p = String(hm || '').split(':'); return (+p[0]) * 60 + (+p[1] || 0); }
  function enHeure(m) { var h = Math.floor(m / 60), mi = m % 60; return (h < 10 ? '0' : '') + h + ':' + (mi < 10 ? '0' : '') + mi; }
  function plusJours(iso, n) { var p = iso.split('-').map(Number); return new Date(Date.UTC(p[0], p[1] - 1, p[2] + n)).toISOString().substr(0, 10); }
  function lundiDe(iso) { var p = iso.split('-').map(Number); var j = new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay(); return plusJours(iso, j === 0 ? -6 : 1 - j); }

  function nouvelUuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    var o = new Uint8Array(16);
    if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(o); else for (var i = 0; i < 16; i++) o[i] = Math.floor(Math.random() * 256);
    o[6] = (o[6] & 0x0f) | 0x40; o[8] = (o[8] & 0x3f) | 0x80;
    var h = Array.prototype.map.call(o, function (b) { return (b < 16 ? '0' : '') + b.toString(16); }).join('');
    return h.substr(0, 8) + '-' + h.substr(8, 4) + '-' + h.substr(12, 4) + '-' + h.substr(16, 4) + '-' + h.substr(20);
  }

  // ---------- Cours gardés sur le téléphone ----------
  function cle(k) { return 'u:' + userId() + ':' + k; }

  var Cours = {
    /** Garde la semaine reçue de l'API et chaque cours (pour ouvrir l'appel sans réseau). */
    garder: function (semaine) {
      var ecritures = [Hors.ecrire(cle('semaine:' + semaine.lundi), semaine), Hors.ecrire(cle('parametres_appel'), semaine.parametres)];
      if (semaine.mes_classes) ecritures.push(Hors.ecrire(cle('mes_classes'), semaine.mes_classes));
      semaine.cours.concat(semaine.a_rattraper.filter(function (c) { return c.date; })).forEach(function (c) {
        ecritures.push(Hors.ecrire(cle('cours:' + c.cle), c));
      });
      return Promise.all(ecritures);
    },
    semaine: function (lundi) { return Hors.lire(cle('semaine:' + lundi)); },
    cours: function (k) { return Hors.lire(cle('cours:' + k)); },
    parametres: function () { return Hors.lire(cle('parametres_appel')); },
    mesClasses: function () { return Hors.lire(cle('mes_classes')).then(function (l) { return l || []; }); },
    garderApprenants: function (d) { return Hors.ecrire(cle('mes_apprenants'), d); },
    apprenants: function () { return Hors.lire(cle('mes_apprenants')); },

    /** Charge la semaine depuis l'API et la garde ; repli sur la copie du téléphone. */
    charger: function (lundi) {
      var a = app();
      if (a && !a.enLigne) return this.semaine(lundi).then(function (s) { return { semaine: s, horsLigne: true }; });
      var self = this;
      return Api.appeler('appels.mesSeances', { lundi: lundi }).then(function (s) {
        return self.garder(s).then(function () { return { semaine: s, horsLigne: false }; });
      }, function (e) {
        if (A_REESSAYER.indexOf(e.code) === -1) throw e;
        return self.semaine(lundi).then(function (s) { if (!s) throw e; return { semaine: s, horsLigne: true, erreur: e }; });
      });
    },

    /** Après un envoi réussi : l'appel du serveur remplace l'état gardé (cours et semaine). */
    appliquer: function (envoi, resultat) {
      var k = envoi.cle;
      var self = this;
      return this.cours(k).then(function (c) {
        if (!c) return;
        c.appel = resultat.appel; c.seance_id = resultat.seance_id || c.seance_id;
        var maj = [Hors.ecrire(cle('cours:' + k), c)];
        var lundi = lundiDe(c.date);
        maj.push(self.semaine(lundi).then(function (s) {
          if (!s) return;
          s.cours.forEach(function (x) { if (x.cle === k) { x.appel = resultat.appel; x.seance_id = c.seance_id; } });
          return Hors.ecrire(cle('semaine:' + lundi), s);
        }));
        return Promise.all(maj);
      });
    }
  };

  // ---------- File des envois ----------
  var ecouteurs = [];
  var enCours = null;

  var Synchro = {
    etat: { enAttente: 0, refuses: [], dernierEnvoi: '' },

    surChangement: function (fn) { ecouteurs.push(fn); return function () { ecouteurs = ecouteurs.filter(function (x) { return x !== fn; }); }; },

    /** Envois de l'utilisateur connecté. */
    mesEnvois: function () {
      var id = userId();
      return Hors.envois().then(function (l) {
        return l.filter(function (e) { return e.user_id === id; }).sort(function (a, b) { return a.cree_le.localeCompare(b.cree_le); });
      });
    },

    rafraichirEtat: function () {
      var self = this;
      return this.mesEnvois().then(function (l) {
        self.etat.enAttente = l.filter(function (e) { return e.etat !== 'refuse'; }).length;
        self.etat.refuses = l.filter(function (e) { return e.etat === 'refuse'; });
        ecouteurs.forEach(function (fn) { try { fn(self.etat, l); } catch (e) { } });
        return l;
      });
    },

    /**
     * Garde un appel validé, remplace un envoi pas encore parti pour la même séance, puis l'envoie si le réseau est là.
     * Résout { etat: 'envoye' | 'attente' | 'refuse', resultat?, erreur? }.
     */
    ajouter: function (cours, donnees, libelle) {
      var self = this, id = userId();
      return this.mesEnvois().then(function (l) {
        var precedents = l.filter(function (e) { return e.cle === cours.cle; });
        // Un envoi pas encore reçu pour la même séance est remplacé ; son type (premier appel ou modification) est gardé.
        var modification = !!donnees.modification;
        precedents.forEach(function (e) { if (e.etat !== 'refuse') modification = modification && !!e.donnees.modification; });
        var envoi = {
          uuid_client: nouvelUuid(), user_id: id, cle: cours.cle, libelle: libelle, date: cours.date, cree_le: maintenantIso(),
          etat: 'attente', essais: 0, prochain_essai: 0, erreur: '', code: '',
          donnees: Object.assign({}, donnees, { modification: modification, seance_id: cours.seance_id || '', creneau_id: cours.creneau_id || '', date_prevue: cours.date_prevue || '' })
        };
        envoi.donnees.uuid_client = envoi.uuid_client;
        return Promise.all(precedents.map(function (e) { return Hors.retirerEnvoi(e.uuid_client); }))
          .then(function () { return Hors.mettreEnvoi(envoi); })
          .then(function () { return self.rafraichirEtat(); })
          .then(function () {
            var a = app();
            if (a && !a.enLigne) return { etat: 'attente' };
            return self.envoyer(envoi);
          });
      });
    },

    /** Envoie un appel de la file. */
    envoyer: function (envoi) {
      var self = this;
      return Api.appeler('appels.enregistrer', envoi.donnees).then(function (r) {
        return Hors.retirerEnvoi(envoi.uuid_client)
          .then(function () { return Cours.appliquer(envoi, r); })
          .then(function () { self.etat.dernierEnvoi = new Date().toISOString(); return Hors.ecrire('derniere_synchro', self.etat.dernierEnvoi); })
          .then(function () { return self.rafraichirEtat(); })
          .then(function () { return { etat: 'envoye', resultat: r }; });
      }, function (e) {
        if (A_REESSAYER.indexOf(e.code) !== -1) {
          envoi.essais = (envoi.essais || 0) + 1;
          envoi.prochain_essai = Date.now() + DELAIS_MS[Math.min(envoi.essais - 1, DELAIS_MS.length - 1)];
          envoi.erreur = e.message; envoi.code = e.code;
          return Hors.mettreEnvoi(envoi).then(function () { return self.rafraichirEtat(); }).then(function () { return { etat: 'attente', erreur: e }; });
        }
        envoi.etat = 'refuse'; envoi.erreur = e.message; envoi.code = e.code;
        return Hors.mettreEnvoi(envoi).then(function () { return self.rafraichirEtat(); }).then(function () { return { etat: 'refuse', erreur: e }; });
      });
    },

    /** Envoie la file, un appel après l'autre. force : sans attendre le délai entre deux essais. */
    envoyerTout: function (force) {
      if (enCours) return enCours;
      var a = app(), self = this;
      if (!a || !a.utilisateur || !a.enLigne || a.utilisateur.doit_changer_mot_de_passe) return this.rafraichirEtat().then(function () { return 0; });
      var envoyes = 0;
      enCours = this.mesEnvois().then(function (l) {
        var aEnvoyer = l.filter(function (e) { return e.etat !== 'refuse' && (force || !e.prochain_essai || e.prochain_essai <= Date.now()); });
        return aEnvoyer.reduce(function (p, e) {
          return p.then(function (stop) {
            if (stop) return true;
            return self.envoyer(e).then(function (r) { if (r.etat === 'envoye') envoyes++; return r.etat === 'attente'; }); // réseau coupé : on s'arrête
          });
        }, Promise.resolve(false));
      }).then(function () { enCours = null; return envoyes; }, function () { enCours = null; return envoyes; });
      return enCours;
    },

    /** Retire un appel refusé (le formateur a lu la raison). */
    oublier: function (uuid) { var self = this; return Hors.retirerEnvoi(uuid).then(function () { return self.rafraichirEtat(); }); },

    demarrer: function () {
      var self = this;
      if (this.demarre) { this.envoyerTout(true); return; }
      this.demarre = true;
      window.addEventListener('online', function () { setTimeout(function () { self.envoyerTout(true); }, 500); });
      setInterval(function () { self.envoyerTout(false); }, PERIODE_MS);
      this.envoyerTout(true);
    }
  };

  // ---------- Règles de l'écran d'appel ----------
  var DELAIS = [{ v: 15, libelle: '15 min' }, { v: 30, libelle: '30 min' }, { v: 45, libelle: '45 min' }, { v: 60, libelle: '1 h ou +' }];

  var Saisie = {
    DELAIS: DELAIS,
    CODES: [
      { statut: 'present', code: 'P', libelle: 'Présent' }, { statut: 'absent', code: 'A', libelle: 'Absent' },
      { statut: 'retard', code: 'R', libelle: 'Retard' }, { statut: 'depart_anticipe', code: 'D', libelle: 'Départ anticipé' }
    ],

    duree: function (c) { return minutes(c.heure_fin) - minutes(c.heure_debut); },

    /** État de saisie { apprenant_id: { statut, minutes, heure } } depuis un envoi en attente ou l'appel déjà fait. */
    etatInitial: function (cours, envoi) {
      var marques = {};
      var source = envoi ? envoi.donnees.presences : (cours.appel ? cours.appel.presences : []);
      (source || []).forEach(function (p) {
        if (p.statut === 'present') return;
        var m = { statut: p.statut, minutes: Number(p.minutes_manquees) || 0, heure: '' };
        if (p.statut === 'retard' && p.heure_arrivee) { m.heure = p.heure_arrivee; m.minutes = minutes(p.heure_arrivee) - minutes(cours.heure_debut); }
        if (p.statut === 'depart_anticipe' && p.heure_depart) { m.heure = p.heure_depart; m.minutes = minutes(cours.heure_fin) - minutes(p.heure_depart); }
        if ((p.statut === 'retard' || p.statut === 'depart_anticipe') && !m.minutes) m.minutes = 15;
        marques[p.apprenant_id] = m;
      });
      return marques;
    },

    /** Bouton de délai sélectionné : 15, 30, 45 ou 60 (« 1 h ou + »). */
    delaiChoisi: function (m) {
      if (!m || !m.minutes) return 0;
      if (m.minutes >= 60) return 60;
      return [15, 30, 45].indexOf(m.minutes) !== -1 ? m.minutes : 0;
    },

    /** « 1 h ou + » sur une séance de plus de 2 h : l'heure exacte est demandée (seul le temps manqué compte, R6). */
    heureDemandee: function (cours, m) {
      return !!m && (m.statut === 'retard' || m.statut === 'depart_anticipe') && m.minutes >= 60 && this.duree(cours) > 120;
    },

    /** Ligne envoyée au serveur pour un apprenant non présent (null si présent). Lève une erreur lisible si incomplète. */
    ligne: function (cours, apprenantId, m) {
      if (!m || m.statut === 'present') return null;
      var l = { apprenant_id: apprenantId, statut: m.statut };
      if (m.statut === 'absent') return l;
      if (this.heureDemandee(cours, m)) {
        var h = String(m.heure || '');
        if (!/^\d{1,2}:\d{2}$/.test(h)) throw new Error(m.statut === 'retard' ? 'heure d’arrivée à indiquer' : 'heure de départ à indiquer');
        if (m.statut === 'retard') l.heure_arrivee = h; else l.heure_depart = h;
      } else {
        l.minutes_manquees = m.minutes || 15;
      }
      return l;
    },

    /** Calcul immédiat (calcul.js) pour la note sous le nom : null si la saisie est incomplète. */
    calcul: function (cours, m, parametres) {
      var l;
      try { l = this.ligne(cours, 'x', m); } catch (e) { return null; }
      if (!l) return { statut: 'present', compte_absent: false, heures_comptees: 0, minutes_manquees: 0 };
      try { return Calcul.calculerPresence({ heure_debut: cours.heure_debut, heure_fin: cours.heure_fin }, l, parametres || {}); } catch (e) { return null; }
    },

    /** Note sous le nom, comme la maquette : « Absent · 2 h comptées », « Retard · 15 min », « Retard ≥ 1 h · absent ». */
    note: function (cours, m, parametres) {
      if (!m || m.statut === 'present') return null;
      var r = this.calcul(cours, m, parametres);
      if (m.statut === 'absent') return { texte: 'Absent · ' + F.heures(this.duree(cours) / 60) + ' comptées', genre: 'absent' };
      var retard = m.statut === 'retard';
      if (r && r.compte_absent) return { texte: (retard ? 'Retard' : 'Départ') + ' ≥ 1 h · absent', genre: retard ? 'retard' : 'depart' };
      if (!r) return { texte: (retard ? 'Retard' : 'Départ') + ' ≥ 1 h · heure à indiquer', genre: retard ? 'retard' : 'depart' };
      return { texte: retard ? 'Retard · ' + m.minutes + ' min' : 'Départ · ' + m.minutes + ' min avant', genre: retard ? 'retard' : 'depart' };
    },

    /** Règle affichée sous les délais quand plus d'1 h est manquée. */
    regle: function (cours, m, parametres) {
      if (!m || (m.statut !== 'retard' && m.statut !== 'depart_anticipe') || m.minutes < 60) return '';
      var d = this.duree(cours);
      if (d <= 120) return 'Plus d’1 h manquée : compté absent, ' + F.heures(d / 60) + ' (séance de ' + F.heures(d / 60) + ').';
      var r = this.calcul(cours, m, parametres);
      if (!r) return 'Séance de ' + F.heures(d / 60) + ' : indiquez l’heure ' + (m.statut === 'retard' ? 'd’arrivée' : 'de départ') + ', seul le temps manqué est compté.';
      if (!r.compte_absent) return 'Moins d’1 h manquée avec cette heure : compté comme un ' + (m.statut === 'retard' ? 'retard' : 'départ anticipé') + '.';
      return 'Plus d’1 h manquée : compté absent, ' + F.heures(r.heures_comptees) + ' (temps manqué arrondi à l’heure supérieure).';
    },

    /** Compteur présents / absents / retards / départs. */
    compteur: function (cours, marques, parametres) {
      var r = { presents: 0, absents: 0, retards: 0, departs: 0, total: 0 };
      var self = this;
      cours.classes.forEach(function (k) {
        k.apprenants.forEach(function (a) {
          r.total++;
          var m = marques[a.id];
          if (!m || m.statut === 'present') { r.presents++; return; }
          if (m.statut === 'absent') { r.absents++; return; }
          var c = self.calcul(cours, m, parametres);
          if ((c && c.compte_absent) || (!c && m.minutes >= 60)) r.absents++;
          else if (m.statut === 'retard') r.retards++;
          else r.departs++;
        });
      });
      return r;
    },

    /** Liste envoyée au serveur (non présents seulement) ; erreurs lisibles par apprenant. */
    presences: function (cours, marques) {
      var out = [], erreurs = [], self = this;
      cours.classes.forEach(function (k) {
        k.apprenants.forEach(function (a) {
          try { var l = self.ligne(cours, a.id, marques[a.id]); if (l) out.push(l); }
          catch (e) { erreurs.push(a.prenom + ' ' + a.nom + ' : ' + e.message); }
        });
      });
      return { presences: out, erreurs: erreurs };
    },

    /** Ce que le formateur assigné peut faire sans réseau (le serveur vérifie de nouveau à l'envoi). */
    modeLocal: function (cours, parametres, envoi) {
      var p = parametres || {}, now = maintenantIso();
      if (cours.statut === 'non_tenue') return { mode: 'lecture', message: 'Séance marquée non tenue' + (cours.motif_non_tenue ? ' (' + cours.motif_non_tenue.toLowerCase() + ')' : '') + ' : pas d’appel.' };
      if (now < isoPlus(cours.date, cours.heure_debut, 0)) return { mode: 'lecture', message: 'L’appel sera possible à partir de ' + F.heure(cours.heure_debut) + ', au début de la séance.' };
      var verrou = cours.verrouillee_le || isoPlus(cours.date, cours.heure_fin, (Number(p.delai_verrouillage_heures) || 48) * 60);
      if (now >= verrou) {
        return { mode: 'lecture', message: (cours.appel ? 'Appel verrouillé : seul le surveillant peut le corriger.' : 'L’appel de cette séance est verrouillé : le surveillant peut faire l’appel de remplacement.') };
      }
      return { mode: cours.appel || (envoi && envoi.donnees.modification) ? 'modification' : 'appel', verrouillage_le: verrou };
    },

    /** État d'un cours dans Mes cours. */
    etatCours: function (cours, envoi, parametres) {
      var p = parametres || {}, now = maintenantIso();
      var debut = isoPlus(cours.date, cours.heure_debut, 0), fin = isoPlus(cours.date, cours.heure_fin, 0);
      var verrou = cours.verrouillee_le || isoPlus(cours.date, cours.heure_fin, (Number(p.delai_verrouillage_heures) || 48) * 60);
      if (cours.statut === 'non_tenue') return { cle: 'non_tenue', libelle: 'Non tenue' };
      if (envoi && envoi.etat === 'refuse') return { cle: 'refuse', libelle: 'Appel refusé' };
      if (envoi) return { cle: 'attente', libelle: 'En attente d’envoi', modifiable: now < verrou };
      if (cours.appel) return { cle: 'fait', libelle: 'Appel fait', modifiable: now < verrou };
      if (now < debut) return { cle: 'a_venir', libelle: 'À venir' };
      if (now >= verrou) return { cle: 'verrouille', libelle: 'Non fait · verrouillé' };
      if (now < fin) return { cle: 'en_cours', libelle: 'En cours', appel: true, rappel: now >= isoPlus(cours.date, cours.heure_debut, Number(p.delai_rappel_minutes) || 15) };
      return { cle: 'non_fait', libelle: 'Appel non fait', appel: true, rappel: true };
    }
  };

  window.AppelHorsLigne = { Cours: Cours, Synchro: Synchro, Saisie: Saisie, maintenantIso: maintenantIso, isoPlus: isoPlus, lundiDe: lundiDe, plusJours: plusJours, minutes: minutes, enHeure: enHeure, nouvelUuid: nouvelUuid };
})();
