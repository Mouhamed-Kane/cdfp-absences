/* Changer mon mot de passe (obligatoire après un mot de passe provisoire). Écran sans maquette, dans le style de la connexion. */
document.addEventListener('alpine:init', function () {
  Alpine.data('ecranMotDePasse', function () {
    return {
      ancien: '', nouveau: '', confirmation: '', erreur: '', envoi: false, voir: false,
      get provisoire() { var u = Alpine.store('app').utilisateur; return u && u.doit_changer_mot_de_passe; },
      soumettre: function () {
        var self = this, app = Alpine.store('app');
        this.erreur = '';
        if (!this.ancien || !this.nouveau) { this.erreur = 'Remplissez les trois champs.'; return; }
        if (this.nouveau.length < 8) { this.erreur = 'Le nouveau mot de passe doit faire au moins 8 caractères.'; return; }
        if (this.nouveau !== this.confirmation) { this.erreur = 'Les deux saisies du nouveau mot de passe sont différentes.'; return; }
        this.envoi = true;
        Api.appeler('motDePasse.changer', { ancien: this.ancien, nouveau: this.nouveau })
          .then(function (d) {
            var etaitProvisoire = self.provisoire;
            self.ancien = self.nouveau = self.confirmation = '';
            return app.mettreAJourUtilisateur(d.utilisateur).then(function () {
              app.notifier('Mot de passe changé.');
              if (etaitProvisoire) return app.rafraichir().then(function () { app.aller(''); });
              app.aller('profil');
            });
          })
          .catch(function (e) { self.erreur = e.message; })
          .then(function () { self.envoi = false; });
      }
    };
  });
});
