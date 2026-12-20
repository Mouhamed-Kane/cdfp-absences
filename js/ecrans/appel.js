/*
 * Écrans de l'appel (sprint 4).
 *  - Mes cours / Ma semaine (MesCours.dc.html, Semaine.dc.html) : formateur, et chef de travaux ou super-admin pour leurs cours.
 *  - Faire l'appel (Appel.dc.html) : marche sans réseau ; l'appel validé part dès que la connexion revient.
 *  - Mes apprenants (MesApprenants.dc.html).
 *  - Appel de remplacement / correction (AppelWeb.dc.html) : surveillant et super-admin, sur ordinateur, avec motif.
 * Les droits (formateur assigné, rappel, verrouillage) sont toujours vérifiés par l'API.
 */
(function () {
  'use strict';
  var H = function () { return window.AppelHorsLigne; };
  function app() { return Alpine.store('app'); }
  var JOURS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
  var MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  var MOIS_C = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

  function jourSemaine(iso) { var p = iso.split('-').map(Number); return JOURS[(new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay() + 6) % 7]; }
  function maj(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  /** "Lundi 23 novembre" */
  function dateLongue(iso) { return maj(jourSemaine(iso)) + ' ' + (+iso.substr(8, 2)) + ' ' + MOIS[+iso.substr(5, 2) - 1]; }
  /** "Ven. 20 nov." */
  function dateCourte(iso) { return maj(jourSemaine(iso).substr(0, 3)) + '. ' + (+iso.substr(8, 2)) + ' ' + MOIS_C[+iso.substr(5, 2) - 1]; }
  /** "10h – 12h" */
  function horaire(c) { return F.heure(c.heure_debut) + ' – ' + F.heure(c.heure_fin); }
  function nomsClasses(c) { return c.classes.map(function (k) { return k.nom; }).join(', '); }
  function effectif(c) { return c.classes.reduce(function (s, k) { return s + k.apprenants.length; }, 0); }
  function aujourdhui() { return H().maintenantIso().substr(0, 10); }
  /** "lundi 4 janvier à 10h15" */
  function quand(iso) { return jourSemaine(iso.substr(0, 10)) + ' ' + (+iso.substr(8, 2)) + ' ' + MOIS[+iso.substr(5, 2) - 1] + ' à ' + F.heure(iso.substr(11, 5)); }
  function lienAppel(c) { return '#/appel?cle=' + encodeURIComponent(c.cle); }

  window.EcranAppelOutils = { dateLongue: dateLongue, dateCourte: dateCourte, horaire: horaire, quand: quand };

  document.addEventListener('alpine:init', function () {

    // ================= Mes cours (aujourd'hui) et Ma semaine =================
    Alpine.data('ecranMesCours', function () {
      return {
        semaine: null, semaineCourante: null, lundi: '', chargement: false, erreur: '', horsLigne: false,
        envois: [], parametres: null, tic: 0, minuteur: null, arret: null,

        get vue() { return app().params.vue === 'semaine' ? 'semaine' : 'jour'; },
        get u() { return app().utilisateur || {}; },

        init: function () {
          var self = this;
          this.lundi = app().params.lundi || H().lundiDe(aujourdhui());
          this.charger();
          this.arret = H().Synchro.surChangement(function (etat, l) { self.envois = l; });
          H().Synchro.mesEnvois().then(function (l) { self.envois = l; });
          this.minuteur = setInterval(function () { self.tic++; }, 30000);
          this.$watch('$store.app.params', function () {
            var l = app().params.lundi || H().lundiDe(aujourdhui());
            if (app().route === 'mes-cours' && l !== self.lundi) { self.lundi = l; self.charger(); }
          });
          this.$watch('$store.app.enLigne', function (v) { if (v && app().route === 'mes-cours') self.charger(); });
        },
        destroy: function () { clearInterval(this.minuteur); if (this.arret) this.arret(); },

        charger: function () {
          var self = this, lundi = this.lundi, courant = H().lundiDe(aujourdhui());
          this.chargement = true; this.erreur = '';
          // copie du téléphone d'abord (affichage immédiat, hors ligne), puis l'API
          H().Cours.semaine(lundi).then(function (s) { if (s && !self.semaine) self.semaine = s; });
          if (lundi !== courant) H().Cours.semaine(courant).then(function (s) { if (s) self.semaineCourante = s; });
          return H().Cours.charger(lundi).then(function (r) {
            if (self.lundi !== lundi) return;
            self.semaine = r.semaine; self.horsLigne = r.horsLigne;
            if (lundi === courant) self.semaineCourante = r.semaine;
            if (r.semaine) self.parametres = r.semaine.parametres;
            if (!r.semaine) self.erreur = 'Pas de connexion : cette semaine n’est pas encore gardée sur le téléphone.';
          }).catch(function (e) { self.erreur = e.message; })
            .then(function () { self.chargement = false; return H().Synchro.envoyerTout(false); });
        },

        // ----- données -----
        get courante() { return this.lundi === H().lundiDe(aujourdhui()) ? this.semaine : this.semaineCourante; },
        get param() { return (this.semaine && this.semaine.parametres) || this.parametres || app().parametres || {}; },
        envoiDe: function (c) { return this.envois.filter(function (e) { return e.cle === c.cle; })[0] || null; },
        etat: function (c) { this.tic; return H().Saisie.etatCours(c, this.envoiDe(c), this.param); },
        get coursDuJour() {
          var s = this.courante, j = aujourdhui();
          return s ? s.cours.filter(function (c) { return c.date === j; }) : [];
        },
        /** Bandeaux « Appel non fait » : séances dont le rappel est passé, sans appel ni envoi en attente. */
        get rappels() {
          this.tic;
          if (this.u.rappel_appel_actif === false) return [];
          var s = this.courante, self = this;
          if (!s) return [];
          var vus = {};
          return s.cours.concat(s.a_rattraper.filter(function (c) { return c.date; })).filter(function (c) {
            if (vus[c.cle]) return false; vus[c.cle] = true;
            var e = self.etat(c);
            return e.appel && e.rappel;
          }).sort(function (a, b) { return a.date.localeCompare(b.date) || a.heure_debut.localeCompare(b.heure_debut); });
        },
        get refuses() { return this.envois.filter(function (e) { return e.etat === 'refuse'; }); },
        get enAttente() { return this.envois.filter(function (e) { return e.etat !== 'refuse'; }).length; },
        get jours() {
          var s = this.semaine, self = this, auj = aujourdhui();
          if (!s) return [];
          return s.jours.map(function (j) {
            var cours = s.cours.filter(function (c) { return c.date === j.date; });
            return { date: j.date, fermeture: j.fermeture, cours: cours, aujourdhui: j.date === auj,
              titre: maj(j.jour) + ' ' + (+j.date.substr(8, 2)) + (j.date === auj ? ' · aujourd’hui' : '') };
          }).filter(function (j) { return j.cours.length || j.fermeture; });
        },
        get titreSemaine() {
          var s = this.semaine;
          if (!s) return '';
          var dern = s.jours.filter(function (j) { return s.cours.some(function (c) { return c.date === j.date; }); }).map(function (j) { return j.date; });
          var du = s.lundi, au = s.samedi;
          var minutesTot = s.cours.filter(function (c) { return c.statut !== 'non_tenue'; }).reduce(function (t, c) { return t + c.duree_minutes; }, 0);
          var memeMois = du.substr(5, 2) === au.substr(5, 2);
          var libelle = 'Du ' + (+du.substr(8, 2)) + (memeMois ? '' : ' ' + MOIS[+du.substr(5, 2) - 1]) + ' au ' + (+au.substr(8, 2)) + ' ' + MOIS[+au.substr(5, 2) - 1];
          return libelle + (dern.length ? ' · ' + F.heures(minutesTot / 60) : '');
        },
        get bonjour() { var u = this.u; return 'Bonjour ' + [u.prenom, u.nom].filter(Boolean).join(' '); },
        get sousTitre() {
          var n = this.coursDuJour.filter(function (c) { return c.statut !== 'non_tenue'; }).length;
          return dateLongue(aujourdhui()) + ' · ' + (n ? F.pluriel(n, 'cours', 'cours') + ' aujourd’hui' : 'pas de cours aujourd’hui');
        },

        // ----- affichage -----
        dateCourte: dateCourte, horaire: horaire, nomsClasses: nomsClasses, lienAppel: lienAppel,
        horaireCarte: function (c) { return F.heure(c.heure_debut).replace(/h$/, 'h00') + ' – ' + F.heure(c.heure_fin).replace(/h$/, 'h00') + ' · ' + F.heures(c.duree_minutes / 60); },
        resume: function (c) {
          var r = c.appel && c.appel.resume;
          if (!r) return '';
          return F.pluriel(r.presents, 'présent') + ' · ' + F.pluriel(r.absents, 'absent') + ' · ' + F.pluriel(r.retards, 'retard') + (r.departs ? ' · ' + F.pluriel(r.departs, 'départ') : '');
        },
        infoCarte: function (c) {
          var e = this.etat(c), envoi = this.envoiDe(c);
          if (e.cle === 'non_tenue') return 'Séance non tenue' + (c.motif_non_tenue ? ' · ' + c.motif_non_tenue : '');
          if (e.cle === 'refuse') return envoi.erreur;
          if (e.cle === 'attente') return 'Appel gardé sur le téléphone : il partira dès le retour du réseau.';
          if (e.cle === 'fait') return this.resume(c) + (c.appel.remplacement ? ' · fait par le surveillant' : '');
          if (c.classes.length > 1) return 'Cours groupé · ' + F.pluriel(effectif(c), 'apprenant');
          return '';
        },
        noteModif: function (c) {
          if (c.deplacee) return 'Séance déplacée (prévue le ' + dateCourte(c.date_prevue) + ')';
          if (c.modifiee && c.statut !== 'non_tenue') return 'Séance modifiée par le chef de travaux';
          return '';
        },
        ligneSemaine: function (c) {
          if (c.classes.length > 1) return c.classes.map(function (k) { return k.nom; }).join(' + ');
          return c.classes[0] ? c.classes[0].nom : '';
        },
        sousLigneSemaine: function (c) {
          var t = [c.module.nom];
          if (c.classes.length > 1) t.push('cours groupé');
          if (c.duree_minutes > 120) t.push('séance de ' + F.heures(c.duree_minutes / 60));
          if (c.deplacee) t.push('déplacée');
          if (c.statut === 'non_tenue' && c.motif_non_tenue) t.push(c.motif_non_tenue.toLowerCase());
          return t.join(' · ');
        },
        pastilleSemaine: function (c, jourEstAujourdhui) {
          var e = this.etat(c);
          var court = { fait: 'Fait', attente: 'En attente', refuse: 'Refusé', non_fait: 'Non fait', verrouille: 'Non fait', non_tenue: 'Non tenue', en_cours: 'En cours', a_venir: 'À venir' }[e.cle];
          if (e.cle === 'a_venir' && !jourEstAujourdhui) return null;
          return { texte: court, cle: e.cle };
        },
        cliquable: function (c) { var e = this.etat(c); return !!(e.appel || e.modifiable || e.cle === 'refuse'); },
        changerSemaine: function (n) { app().allerA('mes-cours', { vue: 'semaine', lundi: H().plusJours(this.lundi, 7 * n) }); },
        oublier: function (e) { H().Synchro.oublier(e.uuid_client); },
        resultatRefus: function (e) { return e.libelle + ' : ' + e.erreur; }
      };
    });

    // ================= Faire l'appel (téléphone) =================
    Alpine.data('ecranAppel', function () {
      return {
        cours: null, envoi: null, marques: {}, droits: null, parametres: null, chargement: true, erreur: '', envoiEnCours: false,
        resultat: null, horsLigne: false, touche: false,

        init: function () {
          var self = this, k = app().params.cle || '';
          Promise.all([H().Cours.cours(k), H().Cours.parametres(), H().Synchro.mesEnvois()]).then(function (r) {
            self.parametres = r[1] || app().parametres || {};
            self.envoi = r[2].filter(function (e) { return e.cle === k && e.etat !== 'refuse'; })[0] || null;
            if (r[0]) self.installer(r[0]);
            if (!app().enLigne) { self.horsLigne = true; if (!r[0]) self.erreur = 'Pas de connexion, et ce cours n’est pas gardé sur le téléphone. Ouvrez Mes cours une fois avec du réseau.'; return; }
            return Api.appeler('appels.lire', k.indexOf('|') === -1 ? { seance_id: k } : { creneau_id: k.split('|')[0], date_prevue: k.split('|')[1] }).then(function (c) {
              self.parametres = c.parametres;
              self.droits = c.droits;
              self.installer(c);
            }, function (e) {
              if (!self.cours) self.erreur = e.message; else self.horsLigne = true;
            });
          }).catch(function (e) { self.erreur = e.message; }).then(function () { self.chargement = false; });
        },
        /** Cours gardé sur le téléphone puis cours du serveur : la saisie n'est remplacée que si rien n'a été touché. */
        installer: function (c) {
          this.cours = c;
          if (!this.touche) this.marques = H().Saisie.etatInitial(c, this.envoi);
        },
        get mode() {
          if (!this.cours) return { mode: 'lecture', message: '' };
          if (this.droits && !this.horsLigne && !this.envoi) return this.droits;
          return H().Saisie.modeLocal(this.cours, this.parametres, this.envoi);
        },
        get modifiable() { return this.mode.mode === 'appel' || this.mode.mode === 'modification'; },
        get titre() { return this.cours && (this.cours.appel || this.envoi) ? 'Modifier l’appel' : 'Faire l’appel'; },
        get sousTitre() {
          var c = this.cours;
          if (!c) return '';
          return c.module.nom + ' · ' + horaire(c) + (c.classes.length > 1 ? ' · cours groupé' : (c.classes[0] ? ' · ' + c.classes[0].nom : '')) + (c.date !== aujourdhui() ? ' · ' + dateCourte(c.date) : '');
        },
        get compteur() { return this.cours ? H().Saisie.compteur(this.cours, this.marques, this.parametres) : { presents: 0, absents: 0, retards: 0, departs: 0, total: 0 }; },
        CODES: (window.AppelHorsLigne ? window.AppelHorsLigne.Saisie.CODES : []),
        DELAIS: (window.AppelHorsLigne ? window.AppelHorsLigne.Saisie.DELAIS : []),
        marque: function (id) { return this.marques[id] || { statut: 'present', minutes: 0, heure: '' }; },
        choisir: function (id, statut) {
          if (!this.modifiable) return;
          var m = Object.assign({}, this.marque(id));
          m.statut = statut;
          if ((statut === 'retard' || statut === 'depart_anticipe') && !m.minutes) m.minutes = 15;
          if (statut === 'present') delete this.marques[id];
          var n = Object.assign({}, this.marques);
          if (statut === 'present') delete n[id]; else n[id] = m;
          this.marques = n; this.resultat = null; this.touche = true;
        },
        choisirDelai: function (id, v) {
          if (!this.modifiable) return;
          this.touche = true;
          var m = Object.assign({}, this.marque(id)); m.minutes = v; if (v < 60) m.heure = '';
          var n = Object.assign({}, this.marques); n[id] = m; this.marques = n; this.resultat = null;
        },
        choisirHeure: function (id, h) {
          this.touche = true;
          var m = Object.assign({}, this.marque(id)); m.heure = h;
          var n = Object.assign({}, this.marques); n[id] = m; this.marques = n; this.resultat = null;
        },
        note: function (id) { return H().Saisie.note(this.cours, this.marques[id], this.parametres); },
        regle: function (id) { return H().Saisie.regle(this.cours, this.marques[id], this.parametres); },
        heureDemandee: function (id) { return H().Saisie.heureDemandee(this.cours, this.marques[id]); },
        delaiChoisi: function (id) { return H().Saisie.delaiChoisi(this.marques[id]); },
        libelleHeure: function (id) { return this.marque(id).statut === 'retard' ? 'Heure d’arrivée' : 'Heure de départ'; },
        nom: function (a) { return [a.prenom, a.nom].filter(Boolean).join(' '); },

        valider: function () {
          var self = this, c = this.cours;
          this.erreur = ''; this.resultat = null;
          var r = H().Saisie.presences(c, this.marques);
          if (r.erreurs.length) { this.erreur = 'À compléter : ' + r.erreurs.join(' ; ') + '.'; return; }
          var libelle = c.module.nom + ' · ' + dateCourte(c.date) + ' ' + horaire(c) + ' · ' + nomsClasses(c);
          this.envoiEnCours = true;
          H().Synchro.ajouter(c, { presences: r.presences, modification: !!(c.appel || (this.envoi && this.envoi.donnees.modification)) }, libelle).then(function (res) {
            self.resultat = res;
            if (res.etat === 'envoye') {
              self.envoi = null; c.appel = res.resultat.appel; c.seance_id = res.resultat.seance_id; self.droits = null;
            } else if (res.etat === 'attente') {
              return H().Synchro.mesEnvois().then(function (l) { self.envoi = l.filter(function (e) { return e.cle === c.cle && e.etat !== 'refuse'; })[0] || null; });
            } else {
              self.envoi = null;
            }
          }).catch(function (e) { self.erreur = e.message; }).then(function () { self.envoiEnCours = false; });
        },
        get messageResultat() {
          var r = this.resultat;
          if (!r) return this.envoi ? { genre: 'attente', texte: 'Appel gardé sur le téléphone : il partira dès le retour du réseau.' } : null;
          if (r.etat === 'envoye') return { genre: 'ok', texte: r.resultat.deja_recu ? 'Cet appel était déjà enregistré.' : 'Appel enregistré. Modifiable jusqu’au verrouillage.' };
          if (r.etat === 'attente') return { genre: 'attente', texte: 'Appel gardé sur le téléphone : il partira dès le retour du réseau.' };
          return { genre: 'erreur', texte: 'Appel refusé : ' + r.erreur.message };
        }
      };
    });

    // ================= Mes apprenants =================
    Alpine.data('ecranMesApprenants', function () {
      return {
        donnees: null, classeId: '', recherche: '', chargement: true, erreur: '', horsLigne: false,
        init: function () {
          var self = this;
          H().Cours.apprenants().then(function (d) { if (d && !self.donnees) self.installer(d); });
          if (!app().enLigne) { this.horsLigne = true; this.chargement = false; return; }
          Api.appeler('appels.mesApprenants').then(function (d) { self.installer(d); return H().Cours.garderApprenants(d); })
            .catch(function (e) { if (!self.donnees) self.erreur = e.message; else self.horsLigne = true; })
            .then(function () { self.chargement = false; });
        },
        installer: function (d) {
          this.donnees = d;
          if (!d.classes.some(function (c) { return c.id === this.classeId; }, this)) this.classeId = d.classes.length ? d.classes[0].id : '';
        },
        get classe() { var id = this.classeId; return this.donnees ? this.donnees.classes.filter(function (c) { return c.id === id; })[0] : null; },
        get liste() {
          var c = this.classe, q = this.recherche.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
          if (!c) return [];
          return c.apprenants.filter(function (a) {
            return !q || (a.prenom + ' ' + a.nom).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').indexOf(q) !== -1;
          });
        },
        get seuil() { return this.donnees ? this.donnees.seuil : 20; },
        largeur: function (a) { return Math.min(100, Math.round(100 * a.heures / (this.seuil || 20))) + '%'; },
        detail: function (a) {
          var t = [a.justifiees ? 'dont ' + F.heures(a.justifiees) + ' justifiées' : 'aucune justifiée', F.pluriel(a.retards, 'retard')];
          if (a.departs) t.push(F.pluriel(a.departs, 'départ'));
          return t.join(' · ');
        },
        nom: function (a) { return [a.prenom, a.nom].filter(Boolean).join(' '); }
      };
    });

    // ================= Appel de remplacement / correction (ordinateur) =================
    Alpine.data('ecranAppelWeb', function () {
      return {
        cours: null, droits: null, parametres: null, marques: {}, motifRemplacement: 'appel_oublie', commentaire: '', motif: '',
        chargement: true, erreur: '', envoi: false, resultat: null,
        init: function () {
          var self = this, k = app().params.cle || '';
          Api.appeler('appels.lire', k.indexOf('|') === -1 ? { seance_id: k } : { creneau_id: k.split('|')[0], date_prevue: k.split('|')[1] }).then(function (c) {
            self.cours = c; self.droits = c.droits; self.parametres = c.parametres;
            self.marques = H().Saisie.etatInitial(c, null);
          }).catch(function (e) { self.erreur = e.message; }).then(function () { self.chargement = false; });
        },
        get titre() {
          var m = this.droits ? this.droits.mode : '';
          return { remplacement: 'Appel de remplacement', correction: 'Corriger l’appel', modification: 'Modifier l’appel', appel: 'Faire l’appel' }[m] || 'Appel de la séance';
        },
        get sousTitre() {
          var c = this.cours;
          if (!c) return '';
          return dateCourte(c.date).replace('.', '') + ' · ' + horaire(c) + ' (' + F.heures(c.duree_minutes / 60) + ') · ' + c.module.nom + ' · ' + nomsClasses(c) + ' · ' + c.formateurs.map(function (f) { return f.nom; }).join(' / ');
        },
        get modifiable() { return this.droits && this.droits.mode !== 'lecture'; },
        get compteur() { return this.cours ? H().Saisie.compteur(this.cours, this.marques, this.parametres) : { presents: 0, absents: 0, retards: 0, departs: 0, total: 0 }; },
        get infoAppel() {
          var a = this.cours && this.cours.appel;
          if (!a) return '';
          return 'Appel fait par ' + a.fait_par + (a.fait_le ? ' le ' + quand(a.fait_le) : '') + (a.remplacement ? ' (appel de remplacement' + (a.motif_remplacement ? ' : ' + a.motif_remplacement.toLowerCase() : '') + ')' : '') + '.';
        },
        get infoVerrou() {
          var d = this.droits;
          if (!d || !d.verrouillage_le) return '';
          return (d.verrouille ? 'Verrouillé depuis le ' : 'Verrouillage le ') + quand(d.verrouillage_le) + '.';
        },
        DELAIS: (window.AppelHorsLigne ? window.AppelHorsLigne.Saisie.DELAIS : []),
        statut: function (id) { return (this.marques[id] || {}).statut || 'present'; },
        choisir: function (id, statut) {
          var n = Object.assign({}, this.marques);
          if (statut === 'present') delete n[id];
          else n[id] = { statut: statut, minutes: statut === 'absent' ? 0 : ((n[id] && n[id].minutes) || 15), heure: (n[id] && n[id].heure) || '' };
          this.marques = n; this.resultat = null;
        },
        choisirDelai: function (id, v) { var n = Object.assign({}, this.marques); n[id] = Object.assign({}, n[id], { minutes: +v }); if (+v < 60) n[id].heure = ''; this.marques = n; },
        choisirHeure: function (id, h) { var n = Object.assign({}, this.marques); n[id] = Object.assign({}, n[id], { heure: h }); this.marques = n; },
        delaiChoisi: function (id) { return H().Saisie.delaiChoisi(this.marques[id]); },
        heureDemandee: function (id) { return H().Saisie.heureDemandee(this.cours, this.marques[id]); },
        tempsManque: function (id) {
          var m = this.marques[id];
          if (!m || m.statut === 'present') return '';
          var r = H().Saisie.calcul(this.cours, m, this.parametres);
          if (!r) return '';
          if (m.statut === 'absent' || r.compte_absent) return F.heures(r.heures_comptees) + ' comptées';
          return m.statut === 'retard' ? 'Compté en retard' : 'Compté en départ';
        },
        nom: function (a) { return [a.prenom, a.nom].filter(Boolean).join(' '); },
        valider: function () {
          var self = this, c = this.cours;
          this.erreur = ''; this.resultat = null;
          var r = H().Saisie.presences(c, this.marques);
          if (r.erreurs.length) { this.erreur = 'À compléter : ' + r.erreurs.join(' ; ') + '.'; return; }
          if (this.droits.motif === 'correction' && !this.motif.trim()) { this.erreur = 'Indiquez le motif de la correction.'; return; }
          if (this.droits.motif === 'remplacement' && this.motifRemplacement === 'autre' && !this.commentaire.trim()) { this.erreur = 'Précisez le motif de l’appel de remplacement.'; return; }
          this.envoi = true;
          Api.appeler('appels.enregistrer', {
            seance_id: c.seance_id, creneau_id: c.creneau_id, date_prevue: c.date_prevue, uuid_client: H().nouvelUuid(),
            modification: !!c.appel, presences: r.presences, motif_remplacement: this.motifRemplacement, commentaire: this.commentaire, motif: this.motif
          }).then(function (res) {
            self.resultat = res;
            app().notifier(res.mode === 'remplacement' ? 'Appel de remplacement enregistré.' : 'Appel enregistré.');
            return Api.appeler('appels.lire', { seance_id: res.seance_id }).then(function (x) { self.cours = x; self.droits = x.droits; self.motif = ''; });
          }).catch(function (e) { self.erreur = e.message; }).then(function () { self.envoi = false; });
        },
        retour: function () { history.length > 1 ? history.back() : app().aller('emploi-du-temps'); }
      };
    });
  });
})();
