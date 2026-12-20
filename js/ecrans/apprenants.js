/*
 * Apprenants (sprint 2) : liste d'une classe (ListeApprenants.dc.html), suivi d'un apprenant (FicheApprenant.dc.html),
 * formulaire d'ajout et de modification (FormulaireApprenant.dc.html), import du classeur du CDFP (ImportExcel.dc.html,
 * adapté au format réel) et réinscription annuelle (écran sans maquette, dessiné dans le même style).
 * Les droits sont toujours vérifiés par l'API ; l'interface masque seulement ce qui n'est pas permis.
 */
(function () {
  'use strict';

  var LIMITE = 10;
  var MOTIFS = [['abandon', 'Abandon'], ['transfert', 'Transfert'], ['fin_formation', 'Fin de formation'], ['autre', 'Autre']];
  var ACTIONS_JOURNAL = {
    apprenant_cree: 'Apprenant ajouté', apprenant_modifie: 'Informations modifiées', changement_classe: 'Changement de classe',
    sortie: 'Sortie de l’établissement', apprenant_supprime: 'Supprimé', presence_corrigee: 'Appel corrigé', justificatif_ajoute: 'Justificatif ajouté', convocation: 'Convocation notée'
  };

  function ref() { return Alpine.store('app').referentiels || { annees: [], classes: [], filieres: [] }; }
  function annee(id) { return ref().annees.filter(function (a) { return a.id === id; })[0]; }
  function anneeActiveId() { return ref().annee_active_id || ''; }

  /** Classes avec l'année entre parenthèses ; l'année active d'abord. */
  function toutesLesClasses() {
    var active = anneeActiveId();
    return ref().classes.map(function (c) {
      var a = annee(c.annee_id);
      return { id: c.id, nom: c.nom, annee_id: c.annee_id, annee: a ? a.libelle : '', active: c.annee_id === active, libelle: c.nom + (a ? ' (' + a.libelle + ')' : '') };
    }).sort(function (x, y) { return (y.active - x.active) || y.annee.localeCompare(x.annee) || x.nom.localeCompare(y.nom, 'fr', { numeric: true }); });
  }

  /** Classes où l'on peut inscrire : celles de l'année active (toutes s'il n'y a pas d'année active). */
  function classesInscription() {
    var active = anneeActiveId();
    return toutesLesClasses().filter(function (c) { return !active || c.annee_id === active; });
  }

  function memoriserClasse(id) { try { localStorage.setItem('cdfp.classeApprenants', id || ''); } catch (e) { } }
  function classeMemorisee() { try { return localStorage.getItem('cdfp.classeApprenants') || ''; } catch (e) { return ''; } }

  function initiales(a) {
    var mots = [a.prenom, a.nom].filter(Boolean).join(' ').split(/\s+/).filter(Boolean);
    return ((mots[0] || '').charAt(0) + (mots.length > 1 ? mots[mots.length - 1].charAt(0) : '')).toUpperCase();
  }

  function nomComplet(a) { return a ? [a.prenom, a.nom].filter(Boolean).join(' ') : ''; }

  /** Statut d'une absence pour l'affichage : « Retard 1 h 20 · absent », « Départ 30 min avant »… */
  function libelleStatut(s) {
    function duree(min) { min = Number(min) || 0; var h = Math.floor(min / 60), m = min % 60; return h ? h + ' h' + (m ? ' ' + (m < 10 ? '0' : '') + m : '') : m + ' min'; }
    if (s.statut === 'absent') return { texte: 'Absent', classe: 'statut-absent' };
    if (s.statut === 'retard') return { texte: 'Retard ' + duree(s.minutes_manquees) + (s.compte_absent ? ' · absent' : ''), classe: s.compte_absent ? 'statut-absent' : 'statut-retard' };
    if (s.statut === 'depart_anticipe') return { texte: 'Départ ' + duree(s.minutes_manquees) + ' avant' + (s.compte_absent ? ' · absent' : ''), classe: s.compte_absent ? 'statut-absent' : 'statut-depart' };
    return { texte: s.statut, classe: '' };
  }

  document.addEventListener('alpine:init', function () {

    // =====================================================================
    // Liste des apprenants d'une classe
    // =====================================================================
    Alpine.data('ecranApprenants', function () {
      return {
        classeId: '', periode: 'rentree', recherche: '', donnees: null, chargement: false, erreur: '',
        toutAfficher: false, selection: [], confirmer: false, envoi: false,

        init: function () {
          var self = this;
          var app = Alpine.store('app');
          this.choisirClasseInitiale();
          this.$watch('$store.app.referentiels', function () { if (!self.classeId) { self.choisirClasseInitiale(); self.charger(); } });
          this.$watch('$store.app.params', function (p) { if (app.route === 'apprenants' && p.classe && p.classe !== self.classeId) { self.classeId = p.classe; self.charger(); } });
          this.charger();
        },
        get classes() { return toutesLesClasses(); },
        choisirClasseInitiale: function () {
          var p = Alpine.store('app').params || {};
          var ids = this.classes.map(function (c) { return c.id; });
          var voulue = [p.classe, classeMemorisee()].filter(function (id) { return id && ids.indexOf(id) !== -1; })[0];
          if (!voulue) { var act = this.classes.filter(function (c) { return c.active; })[0]; voulue = act ? act.id : (ids[0] || ''); }
          this.classeId = voulue || '';
        },
        changerClasse: function () { memoriserClasse(this.classeId); this.toutAfficher = false; this.selection = []; this.charger(); },
        charger: function () {
          var self = this;
          if (!this.classeId) { this.donnees = null; return; }
          this.chargement = true; this.erreur = '';
          var cle = this.classeId + '|' + this.periode; this.cleCharge = cle; // seule la dernière demande compte
          return Api.lire('apprenants.lister', { classe_id: this.classeId, periode: this.periode }, function (d) {
            if (self.cleCharge !== cle) return;
            self.donnees = d; self.chargement = false; memoriserClasse(self.classeId);
          }).catch(function (e) { if (self.cleCharge === cle) self.erreur = e.message; }).then(function () { if (self.cleCharge === cle) self.chargement = false; });
        },
        get droits() { return this.donnees ? this.donnees.droits : {}; },
        get seuil() { return this.donnees ? this.donnees.seuil : 20; },
        get filtres() {
          var q = this.recherche.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
          var l = this.donnees ? this.donnees.apprenants : [];
          if (!q) return l;
          return l.filter(function (a) { return (a.prenom + ' ' + a.nom + ' ' + a.nom + ' ' + a.prenom + ' ' + (a.matricule || '')).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').indexOf(q) !== -1; });
        },
        get visibles() { return this.toutAfficher || this.recherche ? this.filtres : this.filtres.slice(0, LIMITE); },
        get reste() { return this.filtres.length - this.visibles.length; },
        get texteReste() {
          var r = this.filtres.slice(this.visibles.length);
          var sansAbsence = r.every(function (a) { return a.en_cours && !a.heures; });
          return r.length + (r.length > 1 ? ' autres apprenants' : ' autre apprenant') + (sansAbsence ? ' sans absence' : '');
        },
        get resume() {
          var d = this.donnees;
          if (!d) return '';
          return d.classe.nom + ' · ' + F.pluriel(d.effectif, 'apprenant') + ' · ' + F.heures(d.total_heures) + ' d’absence ' + (this.periode === 'mois' ? 'ce mois-ci' : 'depuis la rentrée');
        },
        largeur: function (a) { return Math.min(100, Math.round((a.heures / (this.seuil || 1)) * 100)) + '%'; },
        couleur: function (a) { return a.statut === 'seuil_depasse' ? 'var(--danger-vif)' : (a.statut === 'a_surveiller' ? 'var(--attention-vif)' : 'var(--bleu)'); },
        nom: nomComplet,
        sortie: function (a) { return a.sortie + ' · ' + F.dateSaisie(a.date_sortie); },

        // ----- suppression en masse (super-admin) -----
        get selectionnables() { return this.visibles; },
        get toutSelectionne() { var s = this.selection; return this.visibles.length > 0 && this.visibles.every(function (a) { return s.indexOf(a.id) !== -1; }); },
        basculer: function (id) { var i = this.selection.indexOf(id); if (i === -1) this.selection.push(id); else this.selection.splice(i, 1); },
        basculerTout: function () { this.selection = this.toutSelectionne ? [] : this.visibles.map(function (a) { return a.id; }); },
        supprimerSelection: function () {
          var self = this, app = Alpine.store('app');
          this.envoi = true;
          Api.appeler('apprenants.supprimerEnMasse', { ids: this.selection }).then(function (r) {
            app.notifier(F.pluriel(r.supprimes, 'apprenant supprimé', 'apprenants supprimés') + ' définitivement.');
            self.selection = []; self.confirmer = false;
            app.rafraichir().catch(function () { });
            return self.charger();
          }).catch(function (e) { app.notifier(e.message, 'erreur'); }).then(function () { self.envoi = false; });
        }
      };
    });

    // =====================================================================
    // Suivi d'un apprenant (fiche)
    // =====================================================================
    Alpine.data('ecranFicheApprenant', function () {
      return Object.assign({
        f: null, periode: 'rentree', erreur: '', chargement: true, toutAfficher: false, suppression: false, envoi: false, exportEnCours: false,
        init: function () {
          var self = this, app = Alpine.store('app');
          this.$watch('$store.app.params', function () { if (app.route === 'apprenants/fiche') self.charger(); });
          this.charger();
        },
        charger: function () {
          var self = this, id = (Alpine.store('app').params || {}).id;
          if (!id) { this.erreur = 'Apprenant introuvable.'; this.chargement = false; return; }
          this.chargement = true;
          var cle = id + '|' + this.periode; this.cleCharge = cle;
          return Api.lire('apprenants.fiche', { id: id, periode: this.periode }, function (d) {
            if (self.cleCharge !== cle) return;
            self.f = d; self.erreur = ''; self.chargement = false;
          }).catch(function (e) { if (self.cleCharge === cle) self.erreur = e.message; }).then(function () { if (self.cleCharge === cle) self.chargement = false; });
        },
        get a() { return this.f ? this.f.apprenant : {}; },
        get nom() { return nomComplet(this.a); },
        get initiales() { return initiales(this.a); },
        get sousTitre() {
          var f = this.f, a = this.a;
          if (!f) return '';
          var p = [];
          p.push(f.classe ? f.classe.classe : (f.classes[0] ? 'Sorti(e) le ' + F.dateSaisie(f.classes[0].date_sortie) + ' · ' + f.classes[0].sortie : 'Sans classe'));
          if (a.matricule) p.push('Matricule ' + a.matricule);
          if (a.tuteur || a.telephone_tuteur) p.push('Tuteur : ' + [a.tuteur, F.telephone(a.telephone_tuteur)].filter(Boolean).join(', '));
          return p.join(' · ');
        },
        get classeRetour() { var f = this.f; return f && f.classe ? f.classe : (f && f.classes[0]) || null; },
        get seances() { return this.toutAfficher ? this.f.seances : this.f.seances.slice(0, 8); },
        statut: libelleStatut,
        jour: function (s) { return F.jourCourt(s.date) + ' · ' + F.heure(s.heure_debut) + '–' + F.heure(s.heure_fin); },
        libelleAction: function (h) { return ACTIONS_JOURNAL[h.action] || h.action; },
        get infos() {
          var a = this.a, l = [];
          if (a.date_naissance) l.push(['Naissance', F.dateSaisie(a.date_naissance) + (a.lieu_naissance ? ' à ' + a.lieu_naissance : '')]);
          if (a.telephone) l.push(['Téléphone', F.telephone(a.telephone)]);
          if (a.email) l.push(['E-mail', a.email]);
          if (a.adresse) l.push(['Adresse', a.adresse]);
          [['sexe', 'Sexe'], ['nationalite', 'Nationalité'], ['commune', 'Commune'], ['situation_matrimoniale', 'Situation matrimoniale']].forEach(function (c) { if (a[c[0]]) l.push([c[1], a[c[0]]]); });
          var pere = [a.prenom_pere, a.nom_pere].filter(Boolean).join(' '), mere = [a.prenom_mere, a.nom_mere].filter(Boolean).join(' ');
          if (pere) l.push(['Père', pere]);
          if (mere) l.push(['Mère', mere]);
          if (a.date_insertion_professionnelle) l.push(['Insertion professionnelle', F.dateSaisie(a.date_insertion_professionnelle)]);
          if (a.autoemploi === true || a.autoemploi === false) l.push(['Auto-emploi', a.autoemploi ? 'Oui' : 'Non']);
          if (a.emploi_salarie === true || a.emploi_salarie === false) l.push(['Emploi salarié', a.emploi_salarie ? 'Oui' : 'Non']);
          return l;
        },
        periodeClasse: function (c) {
          return 'Du ' + F.dateSaisie(c.date_entree) + (c.date_sortie ? ' au ' + F.dateSaisie(c.date_sortie) + ' · ' + c.sortie : ' · en cours');
        },
        supprimer: function () {
          var self = this, app = Alpine.store('app'), retour = this.classeRetour;
          this.envoi = true;
          Api.appeler('apprenants.supprimer', { id: this.a.id }).then(function () {
            app.notifier(self.nom + ' a été supprimé(e) définitivement.');
            app.rafraichir().catch(function () { });
            app.allerA('apprenants', { classe: retour ? retour.classe_id : '' });
          }).catch(function (e) { app.notifier(e.message, 'erreur'); self.envoi = false; });
        },
        // Sprint 5 : justifier, convoquer, exporter la fiche en PDF, voir une pièce jointe
        lienJustifier: function (s) { return '#/justificatifs?apprenant=' + encodeURIComponent(this.a.id) + '&du=' + s.date + '&au=' + s.date; },
        get lienJustificatif() { return '#/justificatifs?apprenant=' + encodeURIComponent(this.a.id); },
        exporterPdf: function () {
          var self = this, app = Alpine.store('app');
          this.exportEnCours = true;
          Api.appeler('exports.pdf', { type: 'fiche', apprenant_id: this.a.id, periode: this.periode }, { delai: 120000 }).then(function (f) {
            if (atob(f.contenu.substr(0, 16)).indexOf('%PDF-FAUX') === 0) { app.allerA('exports', { type: 'fiche', apprenant: self.a.id, periode: self.periode }); app.notifier('Démo : le PDF n’est pas produit ici. Voici son aperçu.'); return; }
            SuiviOutils.telecharger(SuiviOutils.base64VersBlob(f.contenu, f.type), f.nom);
          }).catch(function (e) { app.notifier(e.message, 'erreur'); }).then(function () { self.exportEnCours = false; });
        },
        voirPiece: function (j) {
          Api.appeler('justificatifs.piece', { id: j.id }, { delai: 120000 }).then(function (f) { SuiviOutils.telecharger(SuiviOutils.base64VersBlob(f.contenu, f.type), f.nom); })
            .catch(function (e) { Alpine.store('app').notifier(e.message, 'erreur'); });
        }
      }, window.SuiviOutils.convocation());
    });

    // =====================================================================
    // Formulaire : ajouter ou modifier un apprenant, changer de classe, sortie
    // =====================================================================
    Alpine.data('ecranFormulaireApprenant', function () {
      function vide() {
        return { prenom: '', nom: '', date_naissance: '', lieu_naissance: '', matricule: '', telephone: '', email: '', adresse: '', tuteur: '', telephone_tuteur: '',
          sexe: '', nationalite: '', commune: '', situation_matrimoniale: '', prenom_pere: '', nom_pere: '', prenom_mere: '', nom_mere: '',
          date_insertion_professionnelle: '', autoemploi: '', emploi_salarie: '' };
      }
      return {
        mode: 'nouveau', form: vide(), fiche: null, classeId: '', dateEntree: F.aujourdhuiSaisie(),
        nouvelleClasse: '', dateEffet: '', sortieDate: '', sortieMotif: 'abandon', confirmerSortie: false,
        erreur: '', erreurSortie: '', envoi: false, chargement: false, autresOuvert: false,

        init: function () {
          var self = this, app = Alpine.store('app');
          this.$watch('$store.app.params', function () { if (app.route === 'apprenants/nouveau' || app.route === 'apprenants/modifier') self.preparer(); });
          this.preparer();
        },
        preparer: function () {
          var self = this, app = Alpine.store('app'), p = app.params || {};
          this.erreur = ''; this.erreurSortie = ''; this.confirmerSortie = false;
          this.mode = app.route === 'apprenants/modifier' ? 'modifier' : 'nouveau';
          if (this.mode === 'nouveau') {
            this.form = vide(); this.fiche = null;
            var ids = this.classes.map(function (c) { return c.id; });
            this.classeId = ids.indexOf(p.classe) !== -1 ? p.classe : (ids.indexOf(classeMemorisee()) !== -1 ? classeMemorisee() : '');
            return;
          }
          this.chargement = true;
          Api.appeler('apprenants.fiche', { id: p.id }).then(function (d) {
            self.fiche = d;
            var a = d.apprenant, f = vide();
            Object.keys(f).forEach(function (k) { f[k] = a[k] === null || a[k] === undefined ? '' : a[k]; });
            f.date_naissance = F.dateSaisie(a.date_naissance);
            f.date_insertion_professionnelle = F.dateSaisie(a.date_insertion_professionnelle);
            f.telephone = F.telephone(a.telephone); f.telephone_tuteur = F.telephone(a.telephone_tuteur);
            f.autoemploi = a.autoemploi === true ? 'oui' : (a.autoemploi === false ? 'non' : '');
            f.emploi_salarie = a.emploi_salarie === true ? 'oui' : (a.emploi_salarie === false ? 'non' : '');
            self.form = f;
            self.autresOuvert = ['sexe', 'nationalite', 'commune', 'situation_matrimoniale', 'prenom_pere', 'nom_pere', 'prenom_mere', 'nom_mere', 'date_insertion_professionnelle', 'autoemploi', 'emploi_salarie'].some(function (k) { return f[k]; });
            self.nouvelleClasse = ''; self.dateEffet = ''; self.sortieDate = ''; self.sortieMotif = 'abandon';
          }).catch(function (e) { self.erreur = e.message; }).then(function () { self.chargement = false; });
        },
        get classes() { return classesInscription(); },
        get autresClasses() { var actuelle = this.fiche && this.fiche.classe ? this.fiche.classe.classe_id : ''; return this.classes.filter(function (c) { return c.id !== actuelle; }); },
        get nom() { return this.fiche ? nomComplet(this.fiche.apprenant) : ''; },
        get motifs() { return MOTIFS; },
        get anneeActive() { var a = annee(anneeActiveId()); return a ? a.libelle : ''; },
        donnees: function () {
          var f = this.form, d = {};
          Object.keys(f).forEach(function (k) { d[k] = f[k]; });
          d.autoemploi = f.autoemploi === 'oui' ? true : (f.autoemploi === 'non' ? false : null);
          d.emploi_salarie = f.emploi_salarie === 'oui' ? true : (f.emploi_salarie === 'non' ? false : null);
          return d;
        },
        enregistrer: function () {
          var self = this, app = Alpine.store('app');
          this.erreur = '';
          var d = this.donnees();
          if (this.mode === 'nouveau') {
            if (!this.classeId) { this.erreur = 'Choisissez la classe.'; return; }
            d.classe_id = this.classeId; d.date_entree = this.dateEntree;
          } else {
            d.id = this.fiche.apprenant.id;
            if (this.nouvelleClasse) {
              if (!this.dateEffet.trim()) { this.erreur = 'Indiquez à partir de quelle date l’apprenant change de classe.'; return; }
              d.nouvelle_classe_id = this.nouvelleClasse; d.date_effet = this.dateEffet;
            }
          }
          this.envoi = true;
          Api.appeler('apprenants.enregistrer', d).then(function (r) {
            app.notifier(self.mode === 'nouveau' ? nomComplet(r.apprenant) + ' a été ajouté(e).' : 'Modifications enregistrées.');
            app.rafraichir().catch(function () { });
            app.allerA('apprenants/fiche', { id: r.apprenant.id });
          }).catch(function (e) { self.erreur = e.message; }).then(function () { self.envoi = false; });
        },
        enregistrerSortie: function () {
          var self = this, app = Alpine.store('app');
          this.erreurSortie = '';
          if (!this.sortieDate.trim()) { this.erreurSortie = 'Indiquez la date de sortie.'; return; }
          if (!this.confirmerSortie) { this.confirmerSortie = true; return; }
          this.envoi = true;
          Api.appeler('apprenants.sortir', { id: this.fiche.apprenant.id, date: this.sortieDate, motif: this.sortieMotif }).then(function () {
            app.notifier('Sortie enregistrée.');
            app.rafraichir().catch(function () { });
            app.allerA('apprenants/fiche', { id: self.fiche.apprenant.id });
          }).catch(function (e) { self.erreurSortie = e.message; self.confirmerSortie = false; }).then(function () { self.envoi = false; });
        },
        annuler: function () {
          var app = Alpine.store('app');
          if (this.mode === 'modifier' && this.fiche) app.allerA('apprenants/fiche', { id: this.fiche.apprenant.id });
          else app.allerA('apprenants', { classe: this.classeId });
        }
      };
    });

    // =====================================================================
    // Import du classeur du CDFP (un onglet = une classe)
    // =====================================================================
    Alpine.data('ecranImport', function () {
      return {
        fichier: null, feuilles: [], onglet: '', classeId: '', extrait: null, analyse: null, lecture: false, analyseEnCours: false,
        erreur: '', envoi: false, resultat: null, toutAfficher: false,

        get classes() { return classesInscription(); },
        get etape() { return this.resultat ? 4 : (this.analyse ? 3 : (this.fichier ? 2 : 1)); },
        get ongletsApprenants() { return this.feuilles.filter(function (f) { return f.extrait.ligne_entete; }); },
        get ongletsAutres() { return this.feuilles.filter(function (f) { return !f.extrait.ligne_entete; }); },
        get suggestion() {
          var c = LectureXlsx.cleClasse(this.onglet);
          return this.classes.filter(function (x) { return LectureXlsx.cleClasse(x.nom) === c; })[0] || null;
        },
        choisirFichier: function (ev) {
          var self = this, f = ev.target.files && ev.target.files[0];
          ev.target.value = '';
          if (!f) return;
          this.erreur = ''; this.analyse = null; this.resultat = null; this.feuilles = []; this.onglet = ''; this.extrait = null;
          if (!/\.xlsx$/i.test(f.name)) { this.erreur = 'Choisissez un fichier .xlsx. Dans Google Sheets : Fichier › Télécharger › Microsoft Excel (.xlsx).'; return; }
          this.lecture = true;
          f.arrayBuffer().then(function (buf) { return LectureXlsx.lireClasseur(buf); }).then(function (c) {
            self.fichier = { nom: f.name, taille: f.size };
            self.feuilles = c.feuilles.filter(function (x) { return !x.masquee; }).map(function (x) {
              var e = LectureXlsx.extraireApprenants(x);
              return { nom: x.nom, extrait: e, nombre: e.lignes.length };
            });
            var premier = self.ongletsApprenants.filter(function (x) { return x.nombre; })[0] || self.ongletsApprenants[0];
            if (!premier) { self.erreur = 'Aucun onglet de ce fichier n’a la ligne d’en-tête attendue (PRÉNOMS, NOM, DATE DE NAISSANCE…).'; return; }
            self.choisirOnglet(premier.nom);
          }).catch(function (e) { self.erreur = e.message; self.fichier = null; }).then(function () { self.lecture = false; });
        },
        choisirOnglet: function (nom) {
          this.onglet = nom; this.analyse = null; this.resultat = null; this.toutAfficher = false; this.erreur = '';
          var f = this.feuilles.filter(function (x) { return x.nom === nom; })[0];
          this.extrait = f ? f.extrait : null;
          var s = this.suggestion;
          this.classeId = s ? s.id : '';
          this.analyser();
        },
        analyser: function () {
          var self = this;
          this.analyse = null; this.resultat = null;
          if (!this.extrait || !this.classeId) return;
          if (this.extrait.manquantes.length) { this.erreur = 'Colonnes introuvables dans cet onglet : ' + this.extrait.manquantes.join(', ') + '.'; return; }
          if (!this.extrait.lignes.length) { this.erreur = 'Cet onglet ne contient aucun apprenant.'; return; }
          this.erreur = ''; this.analyseEnCours = true;
          Api.appeler('import.analyser', { classe_id: this.classeId, lignes: this.extrait.lignes }).then(function (a) { self.analyse = a; })
            .catch(function (e) { self.erreur = e.message; }).then(function () { self.analyseEnCours = false; });
        },
        get lignesAffichees() {
          if (!this.analyse) return [];
          var l = this.analyse.lignes;
          if (this.toutAfficher) return l;
          var aVoir = l.filter(function (x) { return x.etat !== 'valide'; });
          var valides = l.filter(function (x) { return x.etat === 'valide'; }).slice(0, Math.max(3, 12 - aVoir.length));
          return l.filter(function (x) { return x.etat !== 'valide' || valides.indexOf(x) !== -1; });
        },
        get resteValides() { return this.analyse ? this.analyse.lignes.length - this.lignesAffichees.length : 0; },
        enErreur: function (l, champ) { return l.erreurs.some(function (e) { return e.champ === champ; }); },
        brut: function (l, champ) {
          var b = this.extrait.lignes.filter(function (x) { return x.ligne === l.ligne; })[0] || {};
          var v = b[champ];
          return v === '' || v === undefined || v === null ? 'vide' : (v === '#ERREUR' ? '#ERREUR' : String(v));
        },
        affiche: function (l, champ) {
          if (this.enErreur(l, champ)) return this.brut(l, champ);
          var v = l.valeurs[champ];
          if (champ === 'date_naissance') return F.dateSaisie(v);
          if (champ === 'telephone') return F.telephone(v);
          return v;
        },
        rapport: function () {
          var a = this.analyse;
          var lignes = [['Ligne', 'Prénom', 'Nom', 'État', 'Détail']].concat(a.lignes.filter(function (l) { return l.etat !== 'valide'; }).map(function (l) {
            return [l.ligne, l.valeurs.prenom, l.valeurs.nom, l.etat === 'doublon' ? 'Doublon' : 'Erreur', l.message];
          }));
          var csv = '\ufeff' + lignes.map(function (r) { return r.map(function (c) { return '"' + String(c === undefined ? '' : c).replace(/"/g, '""') + '"'; }).join(';'); }).join('\r\n');
          var lien = document.createElement('a');
          lien.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
          lien.download = 'erreurs-import-' + this.onglet.replace(/[^\w\-]+/g, '-') + '.csv';
          document.body.appendChild(lien); lien.click(); lien.remove();
        },
        importer: function () {
          var self = this, app = Alpine.store('app');
          this.envoi = true; this.erreur = '';
          Api.appeler('import.importer', { classe_id: this.classeId, lignes: this.extrait.lignes, fichier: this.fichier.nom, onglet: this.onglet }).then(function (r) {
            self.resultat = r;
            app.notifier(F.pluriel(r.importes, 'apprenant importé', 'apprenants importés') + ' dans ' + r.classe.nom + '.');
            app.rafraichir().catch(function () { });
          }).catch(function (e) { self.erreur = e.message; }).then(function () { self.envoi = false; });
        },
        recommencer: function () { this.choisirOnglet(this.onglet); }
      };
    });

    // =====================================================================
    // Réinscription annuelle (sans maquette)
    // =====================================================================
    Alpine.data('ecranReinscription', function () {
      return {
        p: null, classeId: '', decisions: {}, erreur: '', chargement: true, envoi: false, confirmer: false, fait: null,
        init: function () { this.charger(); },
        charger: function () {
          var self = this;
          this.chargement = true; this.erreur = '';
          return Api.appeler('reinscription.preparer', { classe_id: this.classeId }).then(function (d) {
            self.p = d;
            if (!self.classeId && d.classes_sources.length) { self.classeId = d.classes_sources[0].id; return self.charger(); }
            var dec = {};
            (d.apprenants || []).forEach(function (a) { dec[a.id] = { decision: 'passe', classe_id: d.classe_suggeree_id || '' }; });
            self.decisions = dec;
          }).catch(function (e) { self.erreur = e.message; }).then(function () { self.chargement = false; });
        },
        changerClasse: function () { this.fait = null; this.confirmer = false; this.charger(); },
        get source() { var id = this.classeId; return this.p ? this.p.classes_sources.filter(function (c) { return c.id === id; })[0] : null; },
        get anneeSource() { var s = this.source; return s ? ref().annees.filter(function (a) { return a.id === s.annee_id; })[0] : null; },
        get cible() { return this.p ? this.p.annee_cible : null; },
        get classesCibles() { return this.p ? this.p.classes_cibles : []; },
        nomClasse: function (id) { var c = this.classesCibles.filter(function (x) { return x.id === id; })[0]; return c ? c.nom : ''; },
        choisir: function (a, decision) {
          var d = this.decisions[a.id];
          d.decision = decision;
          if (decision === 'passe' && !d.classe_id) d.classe_id = this.p.classe_suggeree_id || '';
          if (decision === 'redouble') d.classe_id = '';
          if (decision === 'abandon') d.classe_id = '';
          this.confirmer = false;
        },
        tous: function (decision) { var self = this; this.p.apprenants.forEach(function (a) { self.choisir(a, decision); }); },
        manque: function (a) { var d = this.decisions[a.id]; return d && d.decision !== 'abandon' && !d.classe_id; },
        get compte() {
          var c = { passe: 0, redouble: 0, abandon: 0, manque: 0 }, self = this;
          (this.p ? this.p.apprenants : []).forEach(function (a) { var d = self.decisions[a.id]; if (d) { c[d.decision]++; if (self.manque(a)) c.manque++; } });
          return c;
        },
        get resumeCompte() {
          var c = this.compte, l = [];
          if (c.passe) l.push(c.passe + ' passe' + (c.passe > 1 ? 'nt' : ''));
          if (c.redouble) l.push(c.redouble + ' redouble' + (c.redouble > 1 ? 'nt' : ''));
          if (c.abandon) l.push(F.pluriel(c.abandon, 'abandon'));
          return l.join(' · ');
        },
        valider: function () {
          var self = this, app = Alpine.store('app');
          this.erreur = '';
          if (this.compte.manque) { this.erreur = 'Choisissez la classe de destination de chaque apprenant qui passe ou redouble (' + F.pluriel(this.compte.manque, 'ligne') + ' en rouge).'; return; }
          if (!this.confirmer) { this.confirmer = true; return; }
          this.envoi = true;
          var decisions = this.p.apprenants.map(function (a) { var d = self.decisions[a.id]; return { apprenant_id: a.id, decision: d.decision, classe_id: d.classe_id }; });
          Api.appeler('reinscription.valider', { classe_id: this.classeId, decisions: decisions }).then(function (r) {
            self.fait = { classe: self.source.nom, compte: r };
            app.notifier('Réinscription de ' + self.source.nom + ' enregistrée.');
            app.rafraichir().catch(function () { });
            self.classeId = ''; self.confirmer = false;
            return self.charger();
          }).catch(function (e) { self.erreur = e.message; self.confirmer = false; }).then(function () { self.envoi = false; });
        }
      };
    });
  });
})();
