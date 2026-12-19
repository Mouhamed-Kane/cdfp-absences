/*
 * Référentiels (maquette Referentiels.dc.html) : années scolaires, filières et classes, modules, salles.
 * Années : super-admin. Filières, classes, modules, salles : super-admin et chef de travaux.
 */
function lireFiliereModules() { try { return localStorage.getItem('cdfp.filiereModules') || ''; } catch (e) { return ''; } }

document.addEventListener('alpine:init', function () {
  Alpine.data('ecranReferentiels', function () {
    return {
      anneeVue: '', dialogue: null, erreur: '', envoi: false, filiereModules: lireFiliereModules(),

      init: function () {
        var app = Alpine.store('app');
        var self = this;
        this.$watch('$store.app.referentiels', function () { self.choisirAnnee(); });
        this.choisirAnnee();
        this.$watch('$store.app.referentiels', function () { self.verifierFiliereModules(); });
        this.verifierFiliereModules();
        if (app.enLigne) app.rafraichir().catch(function () { });
      },

      get r() { return Alpine.store('app').referentiels || { annees: [], filieres: [], classes: [], modules: [], salles: [], droits: {} }; },
      get onglet() {
        var route = Alpine.store('app').route;
        return { 'referentiels/annees': 'annees', 'referentiels/modules': 'modules', 'referentiels/salles': 'salles' }[route] || 'filieres';
      },
      get droits() { return this.r.droits || {}; },
      choisirAnnee: function () {
        var r = this.r;
        if (!this.anneeVue || !r.annees.some(function (a) { return a.id === this.anneeVue; }, this)) this.anneeVue = r.annee_active_id || (r.annees[0] ? r.annees[0].id : '');
      },
      annee: function (id) { return this.r.annees.filter(function (a) { return a.id === id; })[0]; },
      get anneeAffichee() { return this.annee(this.anneeVue); },
      get classesAnnee() { var a = this.anneeVue; return this.r.classes.filter(function (c) { return c.annee_id === a; }); },
      classesDe: function (filiereId) { return this.classesAnnee.filter(function (c) { return c.filiere_id === filiereId; }); },
      get nbFilieresAnnee() { var ids = this.classesAnnee.map(function (c) { return c.filiere_id; }); return ids.filter(function (x, i) { return ids.indexOf(x) === i; }).length; },
      get effectifTotal() { return this.classesAnnee.reduce(function (s, c) { return s + (c.effectif || 0); }, 0); },
      get resume() {
        var a = this.anneeAffichee;
        var n = this.nbFilieresAnnee, c = this.classesAnnee.length, e = this.effectifTotal;
        return (a ? 'Année scolaire ' + a.libelle + ' · ' : '') + n + ' filière' + (n > 1 ? 's' : '') + ' · ' + c + ' classe' + (c > 1 ? 's' : '') + ' · ' + e + ' apprenant' + (e > 1 ? 's' : '');
      },
      pluriel: function (n, mot) { return n + ' ' + mot + (n > 1 ? 's' : ''); },
      filiere: function (id) { return this.r.filieres.filter(function (f) { return f.id === id; })[0]; },

      // ----- Modules : un module = un code du référentiel, rattaché à sa filière (diplôme et métier) -----
      get filieresModules() {
        var vues = {};
        this.r.modules.forEach(function (m) { var f = m.filiere || ''; vues[f] = (vues[f] || 0) + 1; });
        return Object.keys(vues).sort(function (a, b) { return a.localeCompare(b, 'fr'); }).map(function (f) { return { nom: f, nombre: vues[f] }; });
      },
      verifierFiliereModules: function () {
        var f = this.filiereModules;
        if (f && !this.filieresModules.some(function (x) { return (x.nom || '(sans filière)') === f; })) this.filiereModules = '';
      },
      choisirFiliereModules: function (f) { this.filiereModules = f; this.memoriserFiliereModules(); },
      memoriserFiliereModules: function () { try { localStorage.setItem('cdfp.filiereModules', this.filiereModules || ''); } catch (e) { } },
      get modulesAffiches() {
        var f = this.filiereModules;
        if (!f) return [];
        return this.r.modules.filter(function (m) { return (m.filiere || '') === (f === '(sans filière)' ? '' : f); });
      },

      // ----- Fenêtres d'ajout et de modification -----
      ouvrir: function (type, objet) {
        this.erreur = '';
        var o = objet || {};
        var vals;
        if (type === 'annee') vals = { id: o.id || '', libelle: o.libelle || '', date_debut: o.date_debut || '', date_fin: o.date_fin || '' };
        if (type === 'filiere') vals = { id: o.id || '', nom: o.nom || '', code: o.code || '' };
        if (type === 'classe') vals = { id: o.id || '', filiere_id: o.filiere_id || (this.r.filieres[0] ? this.r.filieres[0].id : ''), annee_id: o.annee_id || this.anneeVue, niveau: o.niveau || '', nom: o.nom || '' };
        if (type === 'module') vals = { id: o.id || '', nom: o.nom || '', code: o.code || '', filiere: objet ? (o.filiere || '') : this.filiereModules };
        if (type === 'salle') vals = { id: o.id || '', nom: o.nom || '' };
        this.dialogue = { type: type, vals: vals };
      },
      get titreDialogue() {
        if (!this.dialogue) return '';
        var nouv = !this.dialogue.vals.id;
        return {
          annee: nouv ? 'Nouvelle année scolaire' : 'Modifier l’année scolaire',
          filiere: nouv ? 'Ajouter une filière' : 'Modifier la filière',
          classe: nouv ? 'Ajouter une classe' : 'Modifier la classe',
          module: nouv ? 'Ajouter un module' : 'Modifier le module',
          salle: nouv ? 'Ajouter une salle' : 'Modifier la salle'
        }[this.dialogue.type];
      },
      enregistrer: function () {
        var self = this, app = Alpine.store('app'), d = this.dialogue;
        var action = { annee: 'annees.enregistrer', filiere: 'filieres.enregistrer', classe: 'classes.enregistrer', module: 'modules.enregistrer', salle: 'salles.enregistrer' }[d.type];
        this.erreur = ''; this.envoi = true;
        Api.appeler(action, d.vals).then(function () {
          if (d.type === 'module') self.choisirFiliereModules(d.vals.filiere || '(sans filière)');
          self.dialogue = null;
          app.notifier('Enregistré.');
          return app.rafraichir();
        }).catch(function (e) { self.erreur = e.message; }).then(function () { self.envoi = false; });
      },
      supprimer: function () {
        var self = this, app = Alpine.store('app'), d = this.dialogue;
        var action = { annee: 'annees.supprimer', filiere: 'filieres.supprimer', classe: 'classes.supprimer', module: 'modules.supprimer', salle: 'salles.supprimer' }[d.type];
        if (!d.confirmer) { d.confirmer = true; return; }
        this.erreur = ''; this.envoi = true;
        Api.appeler(action, { id: d.vals.id }).then(function () {
          self.dialogue = null;
          app.notifier('Supprimé.');
          return app.rafraichir();
        }).catch(function (e) { self.erreur = e.message; d.confirmer = false; }).then(function () { self.envoi = false; });
      },
      activer: function (a) {
        var self = this, app = Alpine.store('app');
        Api.appeler('annees.activer', { id: a.id }).then(function () {
          app.notifier('Année ' + a.libelle + ' active.');
          self.anneeVue = a.id;
          return app.rafraichir();
        }).catch(function (e) { app.notifier(e.message, 'erreur'); });
      }
    };
  });
});
