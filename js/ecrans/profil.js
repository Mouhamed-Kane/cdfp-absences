/*
 * Profil.
 *  - « Modifier mon profil » (super-admin, chef de travaux, surveillant) : écran web sans maquette.
 *  - Profil du formateur (maquette Profil.dc.html) + « Mes informations » (même formulaire, style mobile).
 * Règles (docs/extensions.md §6) : prénom, nom, téléphone (9 chiffres), e-mail ; au moins un contact ; uniques.
 * Le rôle et le mot de passe ne se modifient pas ici.
 */
document.addEventListener('alpine:init', function () {
  Alpine.data('ecranProfil', function () {
    return {
      form: { prenom: '', nom: '', telephone: '', email: '' }, erreur: '', envoi: false, enAttente: 0, derniereSynchro: '',

      init: function () {
        var self = this;
        this.remplir();
        Hors.nombreEnAttente().then(function (n) { self.enAttente = n; });
        Hors.lire('derniere_synchro').then(function (d) { self.derniereSynchro = d || ''; });
      },
      get u() { return Alpine.store('app').utilisateur || {}; },
      remplir: function () {
        var u = this.u;
        this.form = { prenom: u.prenom || '', nom: u.nom || '', telephone: F.telephone(u.telephone), email: u.email || '' };
        this.erreur = '';
      },
      get modifie() {
        var u = this.u, f = this.form;
        return f.prenom !== (u.prenom || '') || f.nom !== (u.nom || '') || f.telephone.replace(/\s/g, '') !== (u.telephone || '') || f.email.trim().toLowerCase() !== (u.email || '');
      },
      enregistrer: function (retour) {
        var self = this, app = Alpine.store('app');
        this.erreur = '';
        var tel = this.form.telephone.replace(/[\s.\-]/g, '').replace(/^(\+221|00221)/, '');
        if (!this.form.nom.trim()) { this.erreur = 'Le nom est obligatoire.'; return; }
        if (!tel && !this.form.email.trim()) { this.erreur = 'Gardez au moins un téléphone ou un e-mail : il sert à vous connecter.'; return; }
        if (tel && !/^\d{9}$/.test(tel)) { this.erreur = 'Le téléphone doit avoir 9 chiffres (avec ou sans +221).'; return; }
        if (!app.enLigne) { this.erreur = 'Pas de connexion internet : réessayez quand le réseau revient.'; return; }
        this.envoi = true;
        Api.appeler('profil.modifier', this.form).then(function (d) {
          return app.mettreAJourUtilisateur(d.utilisateur).then(function () {
            self.remplir();
            app.notifier('Vos informations sont enregistrées.');
            if (retour) app.aller(retour);
          });
        }).catch(function (e) { self.erreur = e.message; }).then(function () { self.envoi = false; });
      },

      // ----- Profil du formateur -----
      get classes() { return []; }, // ses classes viennent de l'emploi du temps (sprint 3-4)
      basculerRappel: function (ev) {
        var self = this, app = Alpine.store('app'), u = this.u, valeur = ev.target.checked;
        if (!app.enLigne) { ev.target.checked = !valeur; app.notifier('Pas de connexion internet : réessayez quand le réseau revient.', 'erreur'); return; }
        Api.appeler('profil.modifier', { prenom: u.prenom, nom: u.nom, telephone: u.telephone, email: u.email, rappel_appel_actif: valeur })
          .then(function (d) { return app.mettreAJourUtilisateur(d.utilisateur); })
          .then(function () { app.notifier(valeur ? 'Rappel d’appel activé.' : 'Rappel d’appel désactivé.'); })
          .catch(function (e) { ev.target.checked = !valeur; app.notifier(e.message, 'erreur'); });
      },
      synchroniser: function () {
        var self = this, app = Alpine.store('app');
        if (!app.enLigne) { app.notifier('Pas de connexion internet.', 'erreur'); return; }
        this.envoi = true;
        app.rafraichir().then(function () {
          self.derniereSynchro = new Date().toISOString();
          return Hors.ecrire('derniere_synchro', self.derniereSynchro);
        }).then(function () { app.notifier('Synchronisé.'); }, function (e) { app.notifier(e.message, 'erreur'); })
          .then(function () { self.envoi = false; });
      },
      get texteSynchro() {
        var d = this.derniereSynchro;
        var quand = 'pas encore faite';
        if (d) {
          var dt = new Date(d), h = ('0' + dt.getHours()).slice(-2) + 'h' + ('0' + dt.getMinutes()).slice(-2);
          quand = (new Date().toDateString() === dt.toDateString() ? 'aujourd’hui' : F.date(d.substr(0, 10))) + ' à ' + h;
        }
        return 'Dernière synchronisation : ' + quand + ' · ' + this.enAttente + ' appel' + (this.enAttente > 1 ? 's' : '') + ' en attente';
      },
      get sousTitre() {
        var m = Alpine.store('app').modulesEnseignes || [];
        return F.role(this.u.role) + (m.length ? ' · ' + m.join(', ') : '');
      }
    };
  });
});
