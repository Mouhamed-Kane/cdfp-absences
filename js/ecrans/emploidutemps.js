/*
 * Emploi du temps (sprint 3) : grille par classe et nouveau créneau (EmploiDuTemps.dc.html), grille par formateur
 * (EmploiFormateur.dc.html), modifier une séance (ModifierSeance.dc.html), import Word (écran sans maquette,
 * dessiné dans le même style). Lundi au samedi. Le surveillant lit sans modifier.
 * Les droits et les conflits (R12) sont toujours vérifiés par l'API.
 */
(function () {
  'use strict';

  var JOURS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  var JOURS_COURTS = ['Lun.', 'Mar.', 'Mer.', 'Jeu.', 'Ven.', 'Sam.'];
  var HAUTEUR_HEURE = 48;

  function ref() { return Alpine.store('app').referentiels || { annees: [], classes: [], filieres: [], modules: [], salles: [] }; }
  function app() { return Alpine.store('app'); }

  /** Classes de l'année active, dans l'ordre des niveaux. */
  function classesActives() {
    var a = ref().annee_active_id;
    return ref().classes.filter(function (c) { return !a || c.annee_id === a; })
      .slice().sort(function (x, y) { return x.niveau.localeCompare(y.niveau, 'fr') || x.nom.localeCompare(y.nom, 'fr'); });
  }
  function anneeActive() { return ref().annees.filter(function (a) { return a.id === ref().annee_active_id; })[0] || null; }

  function minutes(hm) { var p = String(hm || '').split(':'); return (+p[0]) * 60 + (+p[1] || 0); }
  function plusJours(iso, n) { var p = iso.split('-').map(Number); var d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + n)); return d.toISOString().substr(0, 10); }
  function lundiDe(iso) { var p = iso.split('-').map(Number); var j = new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay(); return plusJours(iso, j === 0 ? -6 : 1 - j); }
  function aujourdhui() { return new Date().toISOString().substr(0, 10); }
  function jourNum(iso) { return +iso.substr(8, 2); }
  /** "08:00" -> "08h00" pour les champs ; l'API accepte aussi « 8h » */
  function saisieHeure(hm) { return hm ? hm.replace(':', 'h') : ''; }

  function nomFormateur(f) { return [f.prenom, f.nom].filter(Boolean).join(' '); }
  function nomCourt(f) { return (f.prenom ? f.prenom.charAt(0) + '. ' : '') + f.nom; }

  /**
   * Comptes enseignants, motifs et référentiel des classes (« aide »), chargés une fois par session.
   * Les dernières données connues servent tout de suite ; la première semaine demandée rapporte
   * les données fraîches dans la même réponse (edt.semaine avec avec_donnees).
   */
  var Donnees = { promesse: null, valeur: null, frais: false };
  function recevoirDonnees(d) { Donnees.valeur = d; Donnees.frais = true; Donnees.promesse = Promise.resolve(d); Api.Memoire.ecrire('edt.donnees', {}, d); return d; }
  function donnees(force) {
    if (!Donnees.promesse || force) Donnees.promesse = Api.appeler('edt.donnees').then(recevoirDonnees).catch(function (e) { Donnees.promesse = null; throw e; });
    return Donnees.promesse;
  }
  /** L'aide déjà là (session ou mémoire du navigateur), ou null. */
  function donneesConnues() {
    if (!Donnees.valeur) Donnees.valeur = Api.Memoire.lire('edt.donnees', {});
    return Donnees.valeur;
  }

  function memo(cle, v) { try { if (v === undefined) return localStorage.getItem(cle) || ''; localStorage.setItem(cle, v || ''); } catch (e) { return ''; } }

  document.addEventListener('alpine:init', function () {

    // =====================================================================
    // Grille de la semaine : par classe (#/emploi-du-temps) ou par formateur (#/formateurs)
    // =====================================================================
    Alpine.data('ecranEdt', function (vue) {
      return {
        vue: vue,
        id: '',
        lundi: lundiDe(aujourdhui()),
        semaine: null,
        requete: 0,
        chargement: false,
        erreur: '',
        aide: null,          // enseignants, motifs, référentiel des classes
        form: null,          // créneau en cours d'ajout ou de modification (vue classe)
        erreurForm: '',
        envoi: false,
        seance: null,        // dialogue « Modifier la séance »
        erreurSeance: '',
        copie: null,         // dialogue « Copier vers une autre période »
        F: window.F,

        init: function () {
          var self = this;
          this.ouvrir();
          // même écran pour #/emploi-du-temps et #/formateurs : on recharge quand la route change
          this.$watch('$store.app.route', function (r) {
            if (r === 'emploi-du-temps' || r === 'formateurs') { self.vue = r === 'formateurs' ? 'formateur' : 'classe'; self.ouvrir(); }
          });
        },
        ouvrir: function () {
          var p = app().params || {};
          var self = this, vue = this.vue;
          this.form = null; this.seance = null; this.copie = null; this.semaine = null;
          this.id = p.id || memo(vue === 'classe' ? 'cdfp.edtClasse' : 'cdfp.edtFormateur');
          if (p.semaine) this.lundi = lundiDe(p.semaine);
          var connu = donneesConnues();
          if (connu || vue === 'classe') {
            // une seule demande : la semaine, qui rapporte l'aide si elle n'est pas encore fraîche
            if (connu) this.aide = connu;
            this.choisirId();
            this.charger();
            return;
          }
          // vue formateur, première fois sur ce navigateur : il faut la liste des enseignants avant la semaine
          donnees().then(function (d) { self.aide = d; self.choisirId(); self.charger(); }).catch(function (e) { self.erreur = e.message; });
        },
        choisirId: function () {
          var self = this;
          if (this.vue === 'classe' && !classesActives().some(function (c) { return c.id === self.id; })) this.id = (classesActives()[0] || {}).id || '';
          if (this.vue === 'formateur' && this.aide && !this.aide.enseignants.some(function (u) { return u.id === self.id; })) this.id = (this.aide.enseignants[0] || {}).id || '';
        },

        get classes() { return classesActives(); },
        get enseignants() { return this.aide ? this.aide.enseignants : []; },
        get peutModifier() { return !!(this.semaine && this.semaine.droits.modifier); },
        get titreSemaine() {
          if (!this.semaine) return '';
          var a = this.semaine.lundi, b = this.semaine.samedi;
          var mois = F.date(b).split(' ').slice(1).join(' ');
          return 'Semaine du ' + jourNum(a) + (a.substr(5, 2) !== b.substr(5, 2) ? ' ' + F.date(a).split(' ').slice(1).join(' ') : '') + ' au ' + jourNum(b) + ' ' + mois;
        },
        /** « Valable du 23 au 28 novembre » : périodes des créneaux de la semaine */
        get sousTitre() {
          if (!this.semaine) return '';
          if (this.vue === 'formateur') return this.peutModifier ? 'Cliquez sur une séance pour la modifier cette semaine seulement.' : 'Emploi du temps de la semaine, en lecture.';
          var p = {};
          this.semaine.creneaux.forEach(function (c) { p[c.valable_du + '|' + c.valable_au] = c; });
          var l = Object.keys(p).map(function (k) { var c = p[k]; return 'du ' + F.date(c.valable_du) + ' au ' + F.date(c.valable_au, true); });
          if (!l.length) return this.semaine.cours.length ? '' : 'Aucun cours cette semaine.';
          return 'Valable ' + l.join(' ; ');
        },
        get formateurChoisi() { var self = this; return this.enseignants.filter(function (u) { return u.id === self.id; })[0] || null; },

        // ---- grille ----
        get bornes() {
          var debut = 8 * 60, fin = 20 * 60; // les cours vont de 8 h à 20 h
          (this.semaine ? this.semaine.cours : []).forEach(function (c) { debut = Math.min(debut, minutes(c.heure_debut)); fin = Math.max(fin, minutes(c.heure_fin)); });
          return { debut: Math.floor(debut / 60) * 60, fin: Math.ceil(fin / 60) * 60 };
        },
        get heures() { var h = [], b = this.bornes; for (var m = b.debut; m < b.fin; m += 60) h.push((m / 60 < 10 ? '0' : '') + m / 60 + 'h'); return h; },
        get hauteurGrille() { return (this.bornes.fin - this.bornes.debut) / 60 * HAUTEUR_HEURE; },
        get jours() {
          var s = this.semaine;
          return s ? s.jours.map(function (j, i) { return { date: j.date, jour: j.jour, fermeture: j.fermeture, titre: JOURS_COURTS[i] + ' ' + jourNum(j.date) }; }) : [];
        },
        coursDuJour: function (date) { return this.semaine ? this.semaine.cours.filter(function (c) { return c.date === date; }) : []; },
        style: function (c) {
          var b = this.bornes;
          return 'top: ' + ((minutes(c.heure_debut) - b.debut) / 60 * HAUTEUR_HEURE + 3) + 'px; height: ' + ((minutes(c.heure_fin) - minutes(c.heure_debut)) / 60 * HAUTEUR_HEURE - 6) + 'px';
        },
        genre: function (c) {
          if (c.statut === 'non_tenue') return 'cours-annule';
          if (c.modifiee) return 'cours-modifie';
          if (c.classes.length > 1) return 'cours-groupe';
          return '';
        },
        ligne1: function (c) { return this.vue === 'classe' ? c.module.nom : c.classes.map(function (k) { return k.nom; })[0]; },
        ligne2: function (c) {
          var salle = c.salle ? c.salle.nom : '';
          if (this.vue === 'classe') return [c.formateurs.map(nomCourt).join(' / '), salle].filter(Boolean).join(' · ');
          return [(c.module.code ? c.module.code + ' ' : '') + c.module.nom, salle].filter(Boolean).join(' · ');
        },
        ligne3: function (c) {
          var self = this;
          if (c.statut === 'non_tenue') return 'Non tenue · ' + c.motif_non_tenue;
          if (c.appel_fait) return 'Appel fait';
          if (c.deplacee) return 'Déplacé cette semaine';
          if (c.modifiee) return 'Modifié pour une seule semaine';
          if (c.classes.length > 1) {
            var autres = c.classes.filter(function (k) { return self.vue === 'formateur' || k.id !== self.id; }).map(function (k) { return k.nom; });
            return self.vue === 'classe' ? 'Groupé · + ' + autres.join(', ') : '+ ' + autres.slice(1).join(', ') + ' · Cours groupé';
          }
          return c.duree_minutes >= 180 ? F.heures(c.duree_minutes / 60) : '';
        },
        libelleCours: function (c) {
          return F.jourCourt(c.date) + ', ' + F.heure(c.heure_debut) + ' à ' + F.heure(c.heure_fin) + ', ' + c.module.nom + ', ' + c.classes.map(function (k) { return k.nom; }).join(' et ')
            + (c.formateurs.length ? ', ' + c.formateurs.map(nomFormateur).join(' et ') : '') + (c.statut === 'non_tenue' ? ', non tenue' : '');
        },

        // ---- chargement ----
        choisir: function (id) { this.id = id; memo(this.vue === 'classe' ? 'cdfp.edtClasse' : 'cdfp.edtFormateur', id); this.form = null; this.charger(); },
        semaineSuivante: function (n) { this.lundi = plusJours(this.lundi, 7 * n); this.charger(); },
        cetteSemaine: function () { this.lundi = lundiDe(aujourdhui()); this.charger(); },
        allerA: function (iso) { if (iso) { this.lundi = lundiDe(iso); this.charger(); } },
        charger: function () {
          var self = this;
          if (!this.id) { this.semaine = null; return Promise.resolve(); }
          this.chargement = true; this.erreur = '';
          var n = this.requete = (this.requete || 0) + 1; // seule la dernière demande compte
          var cle = { vue: this.vue, id: this.id, lundi: this.lundi };
          var envoi = Object.assign({}, cle, Donnees.frais ? {} : { avec_donnees: true });
          return Api.lire('edt.semaine', envoi, function (s, depuisMemoire) {
            if (s.aide) {
              if (!depuisMemoire) { recevoirDonnees(s.aide); self.aide = s.aide; self.choisirIdApres(); }
              s = Object.assign({}, s); delete s.aide;
            }
            if (n !== self.requete) return;
            self.semaine = s; self.lundi = s.lundi; self.chargement = false;
          }, cle).catch(function (e) { if (n === self.requete) self.erreur = e.message; }).then(function () { if (n === self.requete) self.chargement = false; });
        },
        /** L'aide fraîche est arrivée : en vue formateur, le formateur choisi peut ne plus exister. */
        choisirIdApres: function () {
          var avant = this.id; this.choisirId();
          if (this.id !== avant) this.charger();
        },

        // ---- créneau (vue classe) ----
        get modulesForm() {
          if (!this.form) return [];
          var refs = {}, aide = this.aide;
          this.form.classes.forEach(function (k) { var r = aide && aide.referentiels_classes[k]; if (r) refs[r] = true; });
          var liste = ref().modules.filter(function (m) { return refs[m.filiere]; });
          if (!liste.length || this.form.tousModules) liste = ref().modules;
          return liste;
        },
        nouveauCreneau: function () {
          var a = anneeActive();
          var periode = this.semaine && this.semaine.creneaux[0];
          this.form = { id: '', jour: 'lundi', heure_debut: '08h00', heure_fin: '10h00', module_id: '', formateurs: [''], classes: this.id ? [this.id] : [],
            salle_id: '', valable_du: periode ? periode.valable_du : (this.lundi > (a ? a.date_debut : '') ? this.lundi : (a ? a.date_debut : '')),
            valable_au: periode ? periode.valable_au : (a ? a.date_fin : ''), tousModules: false };
          this.erreurForm = '';
        },
        /** Le cours s'ouvre au clic : pour le modifier (super-admin, chef de travaux), ou pour son appel (surveillant, cours commencé). */
        ouvrable: function (c) { return this.peutModifier || (c.date <= aujourdhui() && c.statut !== 'non_tenue'); },
        /** Appel de la séance : voir, appel de remplacement ou correction (droits vérifiés par l'API). */
        ouvrirAppel: function (c) { app().allerA('appel-web', { cle: c.seance_id || (c.creneau_id + '|' + c.date_prevue) }); },
        ouvrirCours: function (c) {
          if (!this.peutModifier) { if (this.ouvrable(c)) this.ouvrirAppel(c); return; }
          if (this.vue === 'formateur' || !c.creneau_id) { this.ouvrirSeance(c); return; }
          var cr = this.semaine.creneaux.filter(function (x) { return x.id === c.creneau_id; })[0];
          if (!cr) { this.ouvrirSeance(c); return; }
          this.form = { id: cr.id, jour: cr.jour, heure_debut: saisieHeure(cr.heure_debut), heure_fin: saisieHeure(cr.heure_fin), module_id: cr.module_id,
            formateurs: cr.formateurs.slice(), classes: cr.classes.slice(), salle_id: cr.salle_id || '', valable_du: cr.valable_du, valable_au: cr.valable_au,
            tousModules: false, cours: c, confirmerSuppression: false };
          if (!this.modulesForm.some(function (m) { return m.id === cr.module_id; })) this.form.tousModules = true;
          this.erreurForm = '';
        },
        basculerClasse: function (id) {
          var i = this.form.classes.indexOf(id);
          if (i === -1) this.form.classes.push(id); else this.form.classes.splice(i, 1);
        },
        ajouterFormateur: function () { this.form.formateurs.push(''); },
        retirerFormateur: function (i) { this.form.formateurs.splice(i, 1); if (!this.form.formateurs.length) this.form.formateurs.push(''); },
        enregistrerCreneau: function () {
          var self = this, f = this.form;
          this.envoi = true; this.erreurForm = '';
          Api.appeler('creneaux.enregistrer', { id: f.id, jour: f.jour, heure_debut: f.heure_debut, heure_fin: f.heure_fin, module_id: f.module_id,
            formateurs: f.formateurs.filter(Boolean), classes: f.classes, salle_id: f.salle_id, valable_du: f.valable_du, valable_au: f.valable_au })
            .then(function () { app().notifier(f.id ? 'Créneau modifié.' : 'Créneau ajouté.'); self.form = null; return self.charger(); })
            .catch(function (e) { self.erreurForm = (e.code === 'CONFLIT' ? 'Conflit : ' : '') + e.message; })
            .then(function () { self.envoi = false; });
        },
        supprimerCreneau: function () {
          var self = this;
          if (!this.form.confirmerSuppression) { this.form.confirmerSuppression = true; return; }
          this.envoi = true;
          Api.appeler('creneaux.supprimer', { id: this.form.id }).then(function () {
            app().notifier('Créneau supprimé. Les séances passées ou déjà appelées sont gardées.'); self.form = null; return self.charger();
          }).catch(function (e) { self.erreurForm = e.message; }).then(function () { self.envoi = false; });
        },

        // ---- séance (une semaine seulement) ----
        ouvrirSeance: function (c) {
          if (!this.peutModifier) return;
          if (c.appel_fait) { this.ouvrirAppel(c); return; } // appel fait : la séance ne se modifie plus, on ouvre son appel
          this.form = null;
          this.seance = { cours: c, action: c.statut === 'non_tenue' ? 'retablir' : 'non_tenue', date: c.date, heure_debut: saisieHeure(c.heure_debut), heure_fin: saisieHeure(c.heure_fin),
            formateurs: c.formateurs.map(function (f) { return f.id; }).concat(c.formateurs.length ? [] : ['']), motif: 'formateur_absent', commentaire: '' };
          this.erreurSeance = '';
        },
        get motifs() { var m = this.aide ? this.aide.motifs_non_tenue : {}; return Object.keys(m).map(function (k) { return { cle: k, libelle: m[k] }; }); },
        confirmerSeance: function () {
          var self = this, s = this.seance, c = s.cours;
          this.envoi = true; this.erreurSeance = '';
          Api.appeler('seances.modifier', { seance_id: c.seance_id, creneau_id: c.creneau_id, date_prevue: c.date_prevue, action: s.action,
            nouvelle_date: s.date, heure_debut: s.heure_debut, heure_fin: s.heure_fin, formateurs: s.formateurs.filter(Boolean), motif: s.motif, commentaire: s.commentaire })
            .then(function () { app().notifier('Séance modifiée pour cette semaine seulement.'); self.seance = null; return self.charger(); })
            .catch(function (e) { self.erreurSeance = (e.code === 'CONFLIT' ? 'Conflit : ' : '') + e.message; })
            .then(function () { self.envoi = false; });
        },

        // ---- copier vers une autre période ----
        ouvrirCopie: function () {
          var p = this.semaine && this.semaine.periodes.length ? this.semaine.periodes[this.semaine.periodes.length - 1] : null;
          this.copie = { source: p ? p.du + '|' + p.au : '', cible_du: p ? plusJours(p.au, 3) : '', cible_au: '', resultat: null, erreur: '' };
        },
        libellePeriode: function (p) { return 'Du ' + F.date(p.du) + ' au ' + F.date(p.au, true) + ' · ' + F.pluriel(p.creneaux, 'créneau', 'créneaux'); },
        copier: function () {
          var self = this, c = this.copie, s = c.source.split('|');
          this.envoi = true; c.erreur = '';
          Api.appeler('creneaux.copier', { classe_id: this.id, du: s[0], au: s[1], cible_du: c.cible_du, cible_au: c.cible_au }).then(function (r) {
            c.resultat = r;
            app().notifier(F.pluriel(r.crees, 'créneau copié', 'créneaux copiés') + '.');
            return self.charger();
          }).catch(function (e) { c.erreur = e.message; }).then(function () { self.envoi = false; });
        },

        nomFormateur: nomFormateur
      };
    });

    // =====================================================================
    // Import d'un emploi du temps Word (sans maquette, même style que l'import Excel)
    // =====================================================================
    Alpine.data('ecranImportEdt', function () {
      return {
        fichier: null,      // { nom }
        lu: null,           // résultat de EdtWord.lireDocx
        periodes: [],       // périodes envoyées (dates modifiables)
        classeId: '',
        suggestion: null,
        analyse: null,
        choix: {},
        lecture: false,
        analyseEnCours: false,
        envoi: false,
        erreur: '',
        resultat: null,
        F: window.F,

        get classes() { return classesActives(); },
        get etape() { return this.resultat ? 4 : (this.analyse ? 3 : (this.fichier ? 2 : 1)); },
        get lignesPretes() {
          var n = 0;
          (this.analyse ? this.analyse.periodes : []).forEach(function (p) { p.lignes.forEach(function (l) { if (l.inclure && (l.statut === 'pret' || l.statut === 'a_verifier')) n++; }); });
          return n;
        },
        get comptesACreer() { return this.analyse ? this.analyse.comptes_a_creer : []; },

        choisirFichier: function (ev) {
          var f = ev.target.files && ev.target.files[0];
          ev.target.value = '';
          if (!f) return;
          var self = this;
          this.erreur = ''; this.analyse = null; this.resultat = null; this.choix = {}; this.lecture = true;
          f.arrayBuffer().then(function (buf) { return EdtWord.lireDocx(buf); }).then(function (r) {
            if (!r.periodes.length) throw new Error('Aucun tableau d’emploi du temps trouvé dans ce fichier (une colonne « Horaires » puis les jours).');
            self.fichier = { nom: f.name };
            self.lu = r;
            self.periodes = r.periodes.map(function (p) { return { titre: p.titre, du: p.du, au: p.au, du_texte: p.du_texte, lignes: p.lignes }; });
            self.suggestion = self.suggererClasse(r.periodes[0].titre + ' ' + f.name);
            if (self.suggestion && !self.classeId) self.classeId = self.suggestion.id;
            if (self.classeId) self.analyser();
          }).catch(function (e) { self.erreur = e.message || 'Fichier illisible.'; })
            .then(function () { self.lecture = false; });
        },

        /** « EMPLOI DU TEMPS BEP2 COMPTABILITE (N°1) » -> BEP 2 Assistant Comptable */
        suggererClasse: function (titre) {
          function cle(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
          var t = cle(titre).replace(/[_\-]/g, ' ');
          var niv = t.match(/\b(bep|cap)\s*(\d)/) || t.match(/\b(bep|cap)\b[^\d]*(\d)/);
          if (!niv) return null;
          var niveau = (niv[1] + niv[2]).toUpperCase();
          var mots = { mecanique: /meca|\bm a\b|\bma\b/, electricite: /elec/, comptable: /compta|\bac\b/, dessin: /dessin|\bdb\b/, macon: /macon|\bmc\b/, structure: /structure|\bsm\b/ };
          var cands = classesActives().filter(function (c) {
            if (c.niveau !== niveau) return false;
            var n = cle(c.nom);
            return Object.keys(mots).some(function (k) { return n.indexOf(k) !== -1 && mots[k].test(t); });
          });
          return cands.length === 1 ? cands[0] : null;
        },

        changerClasse: function () { this.choix = {}; this.analyser(); },
        changerPeriode: function () { this.analyser(); },

        donneesEnvoi: function () {
          return { classe_id: this.classeId, fichier: this.fichier ? this.fichier.nom : '', choix: this.choix,
            periodes: this.periodes.map(function (p) { return { titre: p.titre, du: p.du, au: p.au, du_texte: p.du_texte, lignes: p.lignes }; }) };
        },

        analyser: function () {
          var self = this;
          if (!this.classeId || !this.periodes.length) return;
          this.analyseEnCours = true; this.erreur = '';
          return Api.appeler('importEdt.analyser', this.donneesEnvoi()).then(function (a) { self.analyse = a; })
            .catch(function (e) { self.erreur = e.message; }).then(function () { self.analyseEnCours = false; });
        },

        choixDe: function (l) { if (!this.choix[l.ref]) this.choix[l.ref] = {}; return this.choix[l.ref]; },
        choisirModule: function (l, id) { this.choixDe(l).module_id = id; this.analyser(); },
        choisirFormateur: function (l, i, valeur) {
          var c = this.choixDe(l);
          c.formateurs = l.formateurs.map(function (f) { return f.valeur; });
          if (!c.formateurs.length) c.formateurs = [''];
          c.formateurs[i] = valeur;
          this.analyser();
        },
        inclure: function (l, oui) { this.choixDe(l).inclure = oui; this.analyser(); },
        grouper: function (l, oui) { this.choixDe(l).grouper = oui; this.analyser(); },
        listeFormateurs: function (l) { return l.formateurs.length ? l.formateurs : [{ valeur: '', libelle: '', etat: 'a_choisir', texte: '' }]; },
        afficheJour: function (j) { return j ? j.charAt(0).toUpperCase() + j.slice(1) : ''; },
        messageEtat: function (l) {
          if (l.statut === 'deja') return 'Ce cours est déjà dans l’emploi du temps : il ne sera pas recréé.';
          if (l.statut === 'bloque') return l.problemes[0] || l.conflits[0] || '';
          if (l.grouper && l.groupement) return 'Rattachée au cours de ' + l.groupement.classes + '.';
          return l.avertissements.concat(l.infos).join(' ');
        },
        etiquetteEtat: function (l) { return { pret: 'Prête', a_verifier: 'À vérifier', bloque: 'Bloquée', deja: 'Déjà importée' }[l.statut]; },
        classeEtat: function (l) { return { pret: 'statut-present', a_verifier: 'statut-retard', bloque: 'statut-absent', deja: 'pastille-archivee' }[l.statut]; },
        libelleEtatFormateur: function (f) {
          return { existant: '', a_creer: 'compte à créer', temporaire: 'compte à créer, contacts temporaires', a_choisir: 'à choisir', verifier: 'à vérifier' }[f.etat] || '';
        },
        resteBloquees: function (p) { return p.lignes.filter(function (l) { return l.statut === 'bloque'; }).length; },

        importer: function () {
          var self = this;
          this.envoi = true; this.erreur = '';
          Api.appeler('importEdt.importer', this.donneesEnvoi()).then(function (r) {
            self.resultat = r;
            donnees(true).catch(function () {});
            app().rafraichir().catch(function () {});
          }).catch(function (e) { self.erreur = e.message; }).then(function () { self.envoi = false; });
        },
        voirEmploiDuTemps: function () {
          var p = this.periodes.filter(function (x) { return x.du; })[0];
          app().allerA('emploi-du-temps', { id: this.classeId, semaine: p ? p.du : '' });
        },
        recommencer: function () { this.fichier = null; this.lu = null; this.periodes = []; this.analyse = null; this.resultat = null; this.choix = {}; this.erreur = ''; }
      };
    });
  });
})();
