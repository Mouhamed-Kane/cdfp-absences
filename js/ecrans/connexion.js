/* Écran de connexion (maquette Main.dc.html). */
document.addEventListener('alpine:init', function () {
  Alpine.data('ecranConnexion', function () {
    return {
      identifiant: '', motDePasse: '', erreur: '', envoi: false,
      soumettre: function () {
        var self = this, app = Alpine.store('app');
        this.erreur = '';
        if (!this.identifiant.trim() || !this.motDePasse) { this.erreur = 'Saisissez votre téléphone ou e-mail et votre mot de passe.'; return; }
        if (!app.enLigne) { this.erreur = 'La première connexion demande internet. Ensuite, l’appel fonctionne aussi sans connexion.'; return; }
        this.envoi = true;
        Api.appeler('connexion', { identifiant: this.identifiant.trim(), mot_de_passe: this.motDePasse, appareil: navigator.userAgent.substr(0, 120) })
          .then(function (d) { self.motDePasse = ''; return app.ouvrirSession(d.token, d.utilisateur); })
          .catch(function (e) { self.erreur = e.message; })
          .then(function () { self.envoi = false; });
      }
    };
  });
});
