/* Paramètres (maquette Parametres.dc.html). Super-admin seulement. Chaque modification est inscrite au journal par l'API. */
document.addEventListener('alpine:init', function () {
  Alpine.data('ecranParametres', function () {
    return {
      p: null, anneeActive: '', erreur: '', envoi: false, dialogue: null, erreurDialogue: '',

      init: function () {
        var self = this, app = Alpine.store('app');
        this.remplir();
        if (app.enLigne) app.rafraichir().then(function () { self.remplir(); }).catch(function () { });
      },
      remplir: function () {
        var app = Alpine.store('app');
        var s = app.parametres || {};
        this.p = {
          seuil_retard_minutes: s.seuil_retard_minutes, arrondi: s.arrondi || 'heure_superieure',
          seuil_alerte_heures: s.seuil_alerte_heures, seuil_surveillance_heures: s.seuil_surveillance_heures, action_seuil: s.action_seuil || 'convocation',
          delai_rappel_minutes: s.delai_rappel_minutes, delai_verrouillage_heures: s.delai_verrouillage_heures,
          motif_obligatoire_correction: s.motif_obligatoire_correction !== false
        };
        this.anneeActive = (app.referentiels && app.referentiels.annee_active_id) || '';
      },
      get annees() { var r = Alpine.store('app').referentiels; return r ? r.annees : []; },
      get fermetures() { var s = Alpine.store('app').parametres; return s && s.fermetures ? s.fermetures : []; },

      enregistrer: function () {
        var self = this, app = Alpine.store('app');
        this.erreur = ''; this.envoi = true;
        var envoi = {};
        for (var k in this.p) envoi[k] = this.p[k];
        var actuelle = app.referentiels && app.referentiels.annee_active_id;
        var etape = (this.anneeActive && this.anneeActive !== actuelle) ? Api.appeler('annees.activer', { id: this.anneeActive }) : Promise.resolve();
        etape.then(function () { return Api.appeler('parametres.enregistrer', envoi); })
          .then(function (d) {
            app.notifier(d.modifies || self.anneeActive !== actuelle ? 'Paramètres enregistrés.' : 'Aucun changement.');
            return app.rafraichir().then(function () { self.remplir(); });
          })
          .catch(function (e) { self.erreur = e.message; })
          .then(function () { self.envoi = false; });
      },

      ouvrirFermeture: function (f) {
        this.erreurDialogue = '';
        this.dialogue = f ? { id: f.id, libelle: f.libelle, du: f.du, au: f.au } : { id: '', libelle: '', du: '', au: '' };
      },
      enregistrerFermeture: function () {
        var self = this, app = Alpine.store('app');
        this.erreurDialogue = ''; this.envoi = true;
        Api.appeler('fermetures.enregistrer', this.dialogue).then(function () {
          self.dialogue = null; app.notifier('Fermeture enregistrée.');
          return app.rafraichir();
        }).catch(function (e) { self.erreurDialogue = e.message; }).then(function () { self.envoi = false; });
      },
      supprimerFermeture: function () {
        var self = this, app = Alpine.store('app');
        if (!this.dialogue.confirmer) { this.dialogue.confirmer = true; return; }
        this.envoi = true;
        Api.appeler('fermetures.supprimer', { id: this.dialogue.id }).then(function () {
          self.dialogue = null; app.notifier('Fermeture supprimée.');
          return app.rafraichir();
        }).catch(function (e) { self.erreurDialogue = e.message; }).then(function () { self.envoi = false; });
      }
    };
  });
});
