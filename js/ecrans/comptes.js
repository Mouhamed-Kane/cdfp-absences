/*
 * Comptes et rôles (maquette Comptes.dc.html).
 * Super-admin : tout. Chef de travaux : voit, crée (formateur, surveillant, chef de travaux), modifie, régénère, supprime,
 * sauf les super-admins ; il ne change pas les rôles.
 * Les droits affichés viennent de l'API (peut_modifier, peut_supprimer…), qui les vérifie aussi.
 */
document.addEventListener('alpine:init', function () {
  var LIMITE = 7;

  function formulaireVide() {
    return { id: '', prenom: '', nom: '', identifiant: '', telephone: '', email: '', role: 'formateur', modules: [], provisoire: true };
  }

  Alpine.data('ecranComptes', function () {
    return {
      charge: false, erreurChargement: '', comptes: [], peutCreer: false, rolesCreables: [], peutSupprimerEnMasse: false,
      filtre: 'tous', toutAfficher: false, selection: [],
      panneau: 'nouveau', form: formulaireVide(), erreur: '', envoi: false, modulesOuvert: false, filiereChoix: '',
      dialogue: null, // { type: 'mdp' | 'supprimer' | 'masse' | 'regenerer', ... }

      init: function () { this.charger(); },

      charger: function () {
        var self = this;
        this.erreurChargement = '';
        // dernières données connues tout de suite, puis la réponse du serveur
        return Api.lire('comptes.lister', {}, function (d) {
          self.comptes = d.comptes; self.peutCreer = d.peut_creer; self.rolesCreables = d.roles_creables || []; self.peutSupprimerEnMasse = d.peut_supprimer_en_masse;
          if (!self.peutCreer && self.panneau === 'nouveau') self.panneau = '';
          self.selection = self.selection.filter(function (id) { return self.comptes.some(function (c) { return c.id === id; }); });
          self.charge = true;
        }).catch(function (e) { self.erreurChargement = e.message; self.charge = true; });
      },

      get modules() { var r = Alpine.store('app').referentiels; return r ? r.modules : []; },
      nomModule: function (id) { var m = this.modules.filter(function (x) { return x.id === id; })[0]; return m ? this.libelleModule(m) : ''; },
      libelleModule: function (m) { return (m.code ? m.code + ' · ' : '') + m.nom + (m.filiere ? ' (' + m.filiere + ')' : ''); },
      // Modules enseignés : on choisit une filière, puis ses modules (113 modules, liste trop longue sinon).
      // Un formateur peut avoir des modules dans plusieurs filières : changer de filière garde les modules déjà cochés.
      get filieresModules() {
        var vues = [];
        this.modules.forEach(function (m) { var f = m.filiere || 'Sans filière'; if (vues.indexOf(f) === -1) vues.push(f); });
        return vues.sort(function (a, b) { return a.localeCompare(b, 'fr'); });
      },
      get modulesFiliere() {
        var f = this.filiereChoix;
        if (!f) return [];
        return this.modules.filter(function (m) { return (m.filiere || 'Sans filière') === f; });
      },
      nbChoisis: function (f) {
        var ids = this.form.modules;
        var n = this.modules.filter(function (m) { return (m.filiere || 'Sans filière') === f && ids.indexOf(m.id) !== -1; }).length;
        return n ? ' (' + n + ')' : '';
      },
      ouvrirModules: function () {
        if (!this.modulesOuvert && !this.filiereChoix) {
          var premier = this.modules.filter(function (m) { return this.form.modules.indexOf(m.id) !== -1; }, this)[0];
          if (premier) this.filiereChoix = premier.filiere || 'Sans filière';
        }
        this.modulesOuvert = !this.modulesOuvert;
      },
      modulesDe: function (c) { return (c.modules || []).map(this.nomModule, this).filter(Boolean).join(', '); },

      compte: function (role) { return this.comptes.filter(function (c) { return role === 'tous' || c.role === role; }).length; },
      get filtres() {
        return [['tous', 'Tous'], ['formateur', 'Formateurs'], ['surveillant', 'Surveillants'], ['chef_travaux', 'Chef de travaux'], ['super_admin', 'Super-admin']];
      },
      get liste() { var f = this.filtre; return this.comptes.filter(function (c) { return f === 'tous' || c.role === f; }); },
      get visibles() { return this.toutAfficher ? this.liste : this.liste.slice(0, LIMITE); },
      get reste() { return this.liste.length - this.visibles.length; },
      get texteReste() {
        var restants = this.liste.slice(LIMITE);
        var roles = restants.map(function (c) { return c.role; }).filter(function (r, i, a) { return a.indexOf(r) === i; });
        var nom = roles.length === 1 ? { formateur: 'formateur', surveillant: 'surveillant', chef_travaux: 'compte', super_admin: 'compte' }[roles[0]] : 'compte';
        return restants.length + ' autre' + (restants.length > 1 ? 's ' : ' ') + nom + (restants.length > 1 ? 's' : '');
      },
      get selectionnables() { return this.visibles.filter(function (c) { return c.peut_supprimer; }); },
      get toutSelectionne() { var s = this.selection; return this.selectionnables.length > 0 && this.selectionnables.every(function (c) { return s.indexOf(c.id) !== -1; }); },
      basculerTout: function () {
        if (this.toutSelectionne) this.selection = [];
        else this.selection = this.selectionnables.map(function (c) { return c.id; });
      },

      // ----- Formulaires -----
      nouveau: function () { this.form = formulaireVide(); this.erreur = ''; this.panneau = 'nouveau'; this.modulesOuvert = false; this.filiereChoix = ''; },
      modifier: function (c) {
        this.form = { id: c.id, prenom: c.prenom, nom: c.nom, telephone: F.telephone(c.telephone), email: c.email, role: c.role, roleInitial: c.role, peutChangerRole: !!c.peut_changer_role, modules: (c.modules || []).slice() };
        this.erreur = ''; this.panneau = 'modifier'; this.modulesOuvert = false; this.filiereChoix = '';
        var el = document.getElementById('panneau-compte'); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      },
      fermerPanneau: function () { this.panneau = this.peutCreer ? 'nouveau' : ''; this.form = formulaireVide(); this.erreur = ''; },
      /** Tous les modules choisis, toutes filières confondues, rangés par filière. */
      get modulesChoisis() {
        var ids = this.form.modules;
        return this.modules.filter(function (m) { return ids.indexOf(m.id) !== -1; }).sort(function (a, b) {
          return (a.filiere || '').localeCompare(b.filiere || '', 'fr') || (a.code || a.nom).localeCompare(b.code || b.nom, 'fr', { numeric: true });
        });
      },
      get libelleModules() {
        var choisis = this.modulesChoisis;
        if (!choisis.length) return 'Choisir un ou plusieurs modules';
        var f = choisis.map(function (m) { return m.filiere || 'Sans filière'; }).filter(function (x, i, a) { return a.indexOf(x) === i; }).length;
        return choisis.length + ' module' + (choisis.length > 1 ? 's' : '') + (f > 1 ? ' dans ' + f + ' filières' : '') + ' · ajouter ou retirer';
      },
      basculerModule: function (id) {
        var i = this.form.modules.indexOf(id);
        if (i === -1) this.form.modules.push(id); else this.form.modules.splice(i, 1);
      },

      creer: function () {
        var self = this, app = Alpine.store('app');
        this.erreur = '';
        if (!this.form.nom.trim()) { this.erreur = 'Le nom est obligatoire.'; return; }
        if (!this.form.identifiant.trim()) { this.erreur = 'Saisissez un téléphone ou un e-mail : il sert d’identifiant.'; return; }
        this.envoi = true;
        Api.appeler('comptes.creer', {
          prenom: this.form.prenom, nom: this.form.nom, identifiant: this.form.identifiant, role: this.form.role,
          modules: this.form.role === 'formateur' ? this.form.modules : [], provisoire: this.form.provisoire
        }).then(function (d) {
          self.dialogue = { type: 'mdp', compte: d.compte, mdp: d.mot_de_passe_provisoire, titre: 'Compte créé', provisoire: self.form.provisoire };
          self.nouveau();
          return self.charger();
        }).catch(function (e) { self.erreur = e.message; }).then(function () { self.envoi = false; });
      },

      enregistrer: function () {
        var self = this, app = Alpine.store('app');
        this.erreur = '';
        this.envoi = true;
        Api.appeler('comptes.modifier', {
          id: this.form.id, prenom: this.form.prenom, nom: this.form.nom, telephone: this.form.telephone, email: this.form.email,
          role: this.form.peutChangerRole && this.form.role !== this.form.roleInitial ? this.form.role : undefined,
          modules: this.form.role === 'formateur' ? this.form.modules : undefined
        }).then(function (d) {
          app.notifier('Compte de ' + F.nomComplet(d.compte) + ' enregistré.');
          if (app.utilisateur && d.compte.id === app.utilisateur.id) app.rafraichir();
          self.fermerPanneau();
          return self.charger();
        }).catch(function (e) { self.erreur = e.message; }).then(function () { self.envoi = false; });
      },

      // ----- Actions avec confirmation -----
      demanderRegeneration: function (c) { this.dialogue = { type: 'regenerer', compte: c }; },
      regenerer: function () {
        var self = this, c = this.dialogue.compte;
        this.envoi = true;
        Api.appeler('comptes.regenererMotDePasse', { id: c.id }).then(function (d) {
          self.dialogue = { type: 'mdp', compte: d.compte, mdp: d.mot_de_passe_provisoire, titre: 'Nouveau mot de passe provisoire', provisoire: true };
          if (self.panneau === 'modifier') self.fermerPanneau();
          return self.charger();
        }).catch(function (e) { self.dialogue.erreur = e.message; }).then(function () { self.envoi = false; });
      },
      demanderSuppression: function (c) { this.dialogue = { type: 'supprimer', compte: c }; },
      supprimer: function () {
        var self = this, c = this.dialogue.compte, app = Alpine.store('app');
        this.envoi = true;
        Api.appeler('comptes.supprimer', { id: c.id }).then(function () {
          self.dialogue = null; self.fermerPanneau();
          app.notifier('Compte de ' + F.nomComplet(c) + ' supprimé.');
          return self.charger();
        }).catch(function (e) { self.dialogue.erreur = e.message; }).then(function () { self.envoi = false; });
      },
      demanderSuppressionMasse: function () { this.dialogue = { type: 'masse', nombre: this.selection.length }; },
      supprimerMasse: function () {
        var self = this, app = Alpine.store('app');
        this.envoi = true;
        Api.appeler('comptes.supprimerEnMasse', { ids: this.selection }).then(function (d) {
          self.dialogue = null; self.selection = [];
          app.notifier(d.supprimes + ' compte' + (d.supprimes > 1 ? 's supprimés.' : ' supprimé.'));
          return self.charger();
        }).catch(function (e) { self.dialogue.erreur = e.message; }).then(function () { self.envoi = false; });
      },
      copier: function (texte) {
        var app = Alpine.store('app');
        if (navigator.clipboard) navigator.clipboard.writeText(texte).then(function () { app.notifier('Mot de passe copié.'); }, function () { });
      }
    };
  });
});
