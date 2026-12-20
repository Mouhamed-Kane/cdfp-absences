/*
 * Suivi (sprint 5) : tableau de bord du surveillant (TableauDeBord.dc.html), justificatifs (Justificatifs.dc.html),
 * exports PDF et Excel (Exports.dc.html), suivi des appels par formateur (SuiviAppels.dc.html), journal (Journal.dc.html).
 * Les droits sont toujours vérifiés par l'API ; l'interface masque seulement ce qui n'est pas permis.
 */
(function () {
  'use strict';

  function app() { return Alpine.store('app'); }
  function nomComplet(a) { return a ? [a.prenom, a.nom].filter(Boolean).join(' ') : ''; }
  function cle(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
  var JOURS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
  var MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

  // ---------- Fichiers : téléchargement, photo réduite ----------
  function base64VersBlob(b64, type) {
    var s = atob(b64), o = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) o[i] = s.charCodeAt(i);
    return new Blob([o], { type: type || 'application/octet-stream' });
  }
  function telecharger(blob, nom) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = nom || 'fichier'; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  }
  function lireBase64(blob) {
    return new Promise(function (ok, ko) {
      var r = new FileReader();
      r.onload = function () { ok(String(r.result).replace(/^data:[^,]*,/, '')); };
      r.onerror = function () { ko(new Error('Fichier illisible.')); };
      r.readAsDataURL(blob);
    });
  }
  /** Photo réduite à 1 600 px au plus (JPEG) ; un PDF est envoyé tel quel. */
  function preparerPiece(fichier) {
    var type = fichier.type;
    if (type === 'application/pdf') return lireBase64(fichier).then(function (b) { return { nom: fichier.name, type: type, contenu: b, taille: fichier.size }; });
    if (type !== 'image/jpeg' && type !== 'image/png') return Promise.reject(new Error('Choisissez une photo (JPG ou PNG) ou un PDF.'));
    return new Promise(function (ok, ko) {
      var url = URL.createObjectURL(fichier), img = new Image();
      img.onload = function () {
        var r = Math.min(1, 1600 / Math.max(img.width, img.height));
        var c = document.createElement('canvas');
        c.width = Math.round(img.width * r); c.height = Math.round(img.height * r);
        var g = c.getContext('2d'); g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob(function (b) {
          if (!b) { ko(new Error('Photo illisible.')); return; }
          lireBase64(b).then(function (x) { ok({ nom: fichier.name.replace(/\.[^.]+$/, '') + '.jpg', type: 'image/jpeg', contenu: x, taille: b.size, apercu: c.toDataURL('image/jpeg', 0.5) }); });
        }, 'image/jpeg', 0.85);
      };
      img.onerror = function () { URL.revokeObjectURL(url); ko(new Error('Photo illisible.')); };
      img.src = url;
    });
  }
  function taille(o) { return o < 1024 * 1024 ? Math.max(1, Math.round(o / 1024)) + ' Ko' : (Math.round(o / 104857.6) / 10) + ' Mo'; }

  /** « dans 5 h », « dans 2 j », « verrouillé » */
  function avantVerrouillage(iso, maintenant) {
    var ms = new Date(iso + 'Z').getTime() - new Date(String(maintenant).substr(0, 19) + 'Z').getTime();
    if (ms <= 0) return 'verrouillé';
    var h = Math.floor(ms / 3600000);
    if (h < 1) return 'dans ' + Math.max(1, Math.round(ms / 60000)) + ' min';
    if (h < 24) return 'dans ' + h + ' h';
    return 'dans ' + Math.floor(h / 24) + ' j';
  }
  function cleCours(c) { return c.seance_id || (c.creneau_id + '|' + c.date_prevue); }
  function horaire(c) { return F.heure(c.heure_debut) + '–' + F.heure(c.heure_fin); }
  function seance(c) { var j = F.jourCourt(c.date); return j.charAt(0).toUpperCase() + j.slice(1) + ' · ' + horaire(c); }
  function aujourdhuiIso() { return new Date().toISOString().substr(0, 10); }

  /** Recherche d'un apprenant dans l'index { id, prenom, nom, matricule, classe } : 8 résultats au plus. */
  function chercher(liste, texte) {
    var t = cle(texte).trim();
    if (!t) return [];
    var mots = t.split(/\s+/);
    return (liste || []).filter(function (a) {
      var k = cle([a.prenom, a.nom, a.matricule, a.classe].join(' '));
      return mots.every(function (m) { return k.indexOf(m) !== -1; });
    }).slice(0, 8);
  }

  /** Fenêtre « Convoquer » (tableau de bord et fiche) : date et motif, notés sur la fiche et au journal. */
  function convocation() {
    return {
      conv: null,
      ouvrirConvocation: function (a, heures, seuil) {
        this.conv = { apprenant_id: a.id, nom: nomComplet(a), date: aujourdhuiIso(), motif: 'Seuil d’alerte dépassé : ' + F.heures(heures) + ' d’absence pour un seuil de ' + seuil + ' h', envoi: false, erreur: '' };
      },
      enregistrerConvocation: function () {
        var self = this, c = this.conv;
        c.envoi = true; c.erreur = '';
        return Api.appeler('convocations.enregistrer', { apprenant_id: c.apprenant_id, date: c.date, motif: c.motif }).then(function () {
          app().notifier('Convocation notée pour ' + c.nom + ' (' + F.dateSaisie(c.date) + ').');
          self.conv = null;
          if (self.charger) self.charger();
        }).catch(function (e) { c.erreur = e.message; c.envoi = false; });
      }
    };
  }
  window.SuiviOutils = { telecharger: telecharger, base64VersBlob: base64VersBlob, convocation: convocation, chercher: chercher };

  document.addEventListener('alpine:init', function () {

    // =====================================================================
    // Tableau de bord du surveillant
    // =====================================================================
    Alpine.data('ecranTableauDeBord', function () {
      return Object.assign({
        d: null, erreur: '', chargement: true, recherche: '', toutLeSeuil: false, toutesSansAppel: false, nonTenue: null,
        init: function () { this.charger(); },
        charger: function () {
          var self = this;
          this.chargement = true;
          return Api.lire('suivi.tableauDeBord', {}, function (d) { self.d = d; self.erreur = ''; self.chargement = false; })
            .catch(function (e) { self.erreur = e.message; }).then(function () { self.chargement = false; });
        },
        get sousTitre() {
          if (!this.d) return '';
          var dt = new Date(this.d.date + 'T00:00:00Z'), m = this.d.maintenant;
          return JOURS[dt.getUTCDay()] + ' ' + dt.getUTCDate() + ' ' + MOIS[dt.getUTCMonth()] + ' ' + dt.getUTCFullYear() + ' · mis à jour à ' + m.substr(11, 2) + 'h' + m.substr(14, 2);
        },
        get resultats() { return chercher(this.d && this.d.apprenants, this.recherche); },
        get seuil() { return this.d ? (this.toutLeSeuil ? this.d.au_dessus_du_seuil : this.d.au_dessus_du_seuil.slice(0, 6)) : []; },
        get sansAppel() { return this.d ? (this.toutesSansAppel ? this.d.sans_appel : this.d.sans_appel.slice(0, 8)) : []; },
        get maxAbsents() { return this.d && this.d.absents_par_classe.length ? this.d.absents_par_classe[0].absents : 1; },
        seance: seance, horaire: horaire,
        verrouillage: function (c) { return avantVerrouillage(c.verrouillage_le, this.d.maintenant); },
        proche: function (c) { var ms = new Date(c.verrouillage_le + 'Z') - new Date(this.d.maintenant.substr(0, 19) + 'Z'); return ms < 12 * 3600000; },
        etat: function (c) {
          return { fait: ['Fait', 'statut-present'], en_cours: ['En cours', 'pastille-cours-c'], a_venir: ['À venir', 'pastille-archivee'], sans_appel: ['Sans appel', 'statut-absent'], non_tenue: ['Non tenue', 'pastille-archivee'] }[c.etat] || [c.etat, ''];
        },
        faireAppel: function (c) { app().allerA('appel-web', { cle: cleCours(c), retour: 'tableau-de-bord' }); },
        ouvrirNonTenue: function (c) { this.nonTenue = { cours: c, motif: 'formateur_absent', commentaire: '', envoi: false, erreur: '' }; },
        enregistrerNonTenue: function () {
          var self = this, n = this.nonTenue, c = n.cours;
          n.envoi = true; n.erreur = '';
          var d = c.seance_id ? { seance_id: c.seance_id } : { creneau_id: c.creneau_id, date_prevue: c.date_prevue };
          d.action = 'non_tenue'; d.motif = n.motif; d.commentaire = n.commentaire;
          Api.appeler('seances.modifier', d).then(function () {
            app().notifier('Séance marquée non tenue : ' + c.module + ', ' + c.classes.join(' + ') + '.');
            self.nonTenue = null; self.charger();
          }).catch(function (e) { n.erreur = e.message; n.envoi = false; });
        },
        get motifsNonTenue() { var m = this.d ? this.d.motifs_non_tenue : {}; return Object.keys(m).map(function (k) { return [k, m[k]]; }); }
      }, convocation());
    });

    // =====================================================================
    // Justificatifs
    // =====================================================================
    Alpine.data('ecranJustificatifs', function () {
      return {
        index: [], recherche: '', apprenant: null, du: '', au: '', absences: null, coches: {}, motif: 'maladie', commentaire: '', piece: null, lecturePiece: false,
        envoi: false, erreur: '', erreurListe: '', liste: null, classeFiltre: '', chargeAbsences: false,
        // Modification d'un justificatif existant (surveillant, super-admin) : raison notée au journal
        edition: '', raison: '', pieceActuelle: false, pieceInitiale: false, presencesInitiales: [], heuresInitiales: 0, suppression: null,
        motifs: [['maladie', 'Maladie'], ['evenement_familial', 'Événement familial'], ['convocation_officielle', 'Convocation officielle'], ['autre', 'Autre']],
        init: function () {
          var self = this, p = app().params || {};
          this.du = p.du || aujourdhuiIso(); this.au = p.au || this.du;
          // liste de recherche : dernière liste connue tout de suite ; le choix venu du lien attend la liste fraîche
          var premiere = true;
          Api.lire('suivi.apprenants', {}, function (d, depuisMemoire) {
            self.index = d.apprenants;
            if (depuisMemoire || !premiere) return;
            premiere = false;
            if (p.apprenant) { var a = d.apprenants.filter(function (x) { return x.id === p.apprenant; })[0]; if (a) self.choisir(a); }
            if (p.modifier) self.ouvrirEdition(p.modifier);
          }).catch(function (e) { self.erreur = e.message; });
          this.chargerListe();
        },
        get classes() {
          var vus = {}, out = [];
          this.index.forEach(function (a) { if (!vus[a.classe_id]) { vus[a.classe_id] = true; out.push({ id: a.classe_id, nom: a.classe }); } });
          return out.sort(function (x, y) { return x.nom.localeCompare(y.nom, 'fr', { numeric: true }); });
        },
        get resultats() { return this.apprenant ? [] : chercher(this.index, this.recherche); },
        choisir: function (a) { this.apprenant = a; this.recherche = nomComplet(a) + ' · ' + a.classe; this.chargerAbsences(); },
        changerApprenant: function () { this.apprenant = null; this.absences = null; this.coches = {}; this.recherche = ''; },
        chargerAbsences: function () {
          var self = this;
          if (!this.apprenant || !this.du || !this.au) return;
          if (this.au < this.du) { this.erreur = 'La date « Au » doit être après la date « Du ».'; this.absences = null; return; }
          this.erreur = ''; this.chargeAbsences = true;
          var edition = this.edition, avant = this.coches, premier = edition && !this._absencesEdition;
          Api.appeler('justificatifs.absences', { apprenant_id: this.apprenant.id, du: this.du, au: this.au, justificatif_id: edition }).then(function (d) {
            self.absences = d.absences;
            var c = {};
            d.absences.forEach(function (a) {
              if (!edition) { if (!a.justifiee) c[a.presence_id] = true; }
              else if (premier ? a.de_ce_justificatif : avant[a.presence_id]) c[a.presence_id] = true;
            });
            if (edition) self._absencesEdition = true;
            self.coches = c;
          }).catch(function (e) { self.erreur = e.message; self.absences = null; }).then(function () { self.chargeAbsences = false; });
        },
        libelle: function (a) { return seance(a) + ' · ' + a.module; },
        /** Déjà justifiée par un autre justificatif : non cochable. */
        bloquee: function (a) { return a.justifiee && !a.de_ce_justificatif; },
        nomComplet: nomComplet,
        get retirees() { var c = this.coches; return this.presencesInitiales.filter(function (id) { return !c[id]; }).length; },
        ouvrirEdition: function (id) {
          var self = this;
          this.erreur = '';
          Api.appeler('justificatifs.detail', { id: id }).then(function (d) {
            var j = d.justificatif, a = self.index.filter(function (x) { return x.id === j.apprenant_id; })[0] || (j.apprenant ? { id: j.apprenant.id, prenom: j.apprenant.prenom, nom: j.apprenant.nom, classe: j.apprenant.classe || '' } : null);
            if (!a) throw new Error('Apprenant introuvable.');
            self.edition = j.id; self._absencesEdition = false;
            self.apprenant = a; self.recherche = nomComplet(a) + (a.classe ? ' · ' + a.classe : '');
            self.du = j.du; self.au = j.au; self.motif = j.motif; self.commentaire = j.commentaire || '';
            self.piece = null; self.pieceActuelle = j.piece; self.pieceInitiale = j.piece; self.raison = '';
            self.presencesInitiales = j.presences; self.heuresInitiales = j.heures; self.coches = {};
            self.chargerAbsences();
            window.scrollTo(0, 0);
          }).catch(function (e) { self.erreur = e.message; });
        },
        ouvrirSuppression: function () {
          this.suppression = { absences: this.presencesInitiales.length, heures: this.heuresInitiales, piece: this.pieceInitiale, raison: '', erreur: '', envoi: false };
        },
        supprimer: function () {
          var self = this, s = this.suppression;
          s.envoi = true; s.erreur = '';
          Api.appeler('justificatifs.supprimer', { id: this.edition, raison: s.raison }).then(function (r) {
            app().notifier('Justificatif supprimé : ' + F.heures(r.heures) + ' redevien' + (r.absences > 1 ? 'nent' : 't') + ' non justifiée' + (r.absences > 1 ? 's' : '') + '.');
            self.annuler(); self.chargerListe();
          }).catch(function (e) { s.erreur = e.message; s.envoi = false; });
        },
        statut: function (a) { return a.statut === 'absent' ? '' : (a.statut === 'retard' ? 'retard ' : 'départ ') + (Math.round(a.minutes_manquees / 6) / 10).toString().replace('.', ',') + ' h'; },
        get heuresCochees() { var c = this.coches; return (this.absences || []).reduce(function (s, a) { return s + (c[a.presence_id] ? a.heures : 0); }, 0); },
        get nbCochees() { var c = this.coches; return (this.absences || []).filter(function (a) { return c[a.presence_id]; }).length; },
        choisirFichier: function (ev) {
          var self = this, f = ev.target.files && ev.target.files[0];
          ev.target.value = '';
          if (!f) return;
          this.lecturePiece = true; this.erreur = '';
          preparerPiece(f).then(function (p) {
            if (p.taille > 10 * 1024 * 1024) throw new Error('Pièce jointe trop lourde (10 Mo au plus).');
            self.piece = p;
          }).catch(function (e) { self.erreur = e.message; }).then(function () { self.lecturePiece = false; });
        },
        taille: taille,
        annuler: function () {
          var etaitEdition = !!this.edition;
          this.changerApprenant(); this.piece = null; this.commentaire = ''; this.motif = 'maladie'; this.erreur = '';
          this.edition = ''; this.raison = ''; this.pieceActuelle = false; this.pieceInitiale = false; this.presencesInitiales = []; this.heuresInitiales = 0; this.suppression = null;
          if (etaitEdition) { this.du = aujourdhuiIso(); this.au = this.du; if (/modifier=/.test(location.hash)) history.replaceState(null, '', '#/justificatifs'); }
        },
        enregistrer: function () {
          var self = this, c = this.coches;
          var ids = (this.absences || []).filter(function (a) { return c[a.presence_id]; }).map(function (a) { return a.presence_id; });
          this.envoi = true; this.erreur = '';
          var d = { apprenant_id: this.apprenant.id, du: this.du, au: this.au, motif: this.motif, commentaire: this.commentaire, presences: ids };
          if (this.piece) d.fichier = { nom: this.piece.nom, type: this.piece.type, contenu: this.piece.contenu };
          if (this.edition) {
            d.id = this.edition; d.raison = this.raison; d.retirer_piece = this.pieceInitiale && !this.pieceActuelle && !this.piece;
            Api.appeler('justificatifs.modifier', d, { delai: 120000 }).then(function () {
              app().notifier('Justificatif modifié. La raison est notée au journal.');
              self.annuler(); self.chargerListe();
            }).catch(function (e) { self.erreur = e.message; }).then(function () { self.envoi = false; });
            return;
          }
          Api.appeler('justificatifs.enregistrer', d, { delai: 120000 }).then(function (r) {
            app().notifier('Justificatif enregistré : ' + F.heures(r.justificatif.heures) + ' marquée' + (r.justificatif.heures > 1 ? 's' : '') + ' justifiée' + (r.justificatif.heures > 1 ? 's' : '') + ' pour ' + nomComplet(self.apprenant) + '.');
            self.annuler(); self.chargerListe();
          }).catch(function (e) { self.erreur = e.message; }).then(function () { self.envoi = false; });
        },
        chargerListe: function () {
          var self = this;
          var filtre = this.classeFiltre;
          Api.lire('justificatifs.lister', { classe_id: filtre }, function (d) { if (self.classeFiltre === filtre) { self.liste = d.justificatifs; self.erreurListe = ''; } })
            .catch(function (e) { self.erreurListe = e.message; });
        },
        couvertes: function (j) { return F.pluriel(j.absences, 'séance') + ' · ' + F.heures(j.heures); },
        voirPiece: function (j) {
          Api.appeler('justificatifs.piece', { id: j.id }, { delai: 120000 }).then(function (f) { telecharger(base64VersBlob(f.contenu, f.type), f.nom); })
            .catch(function (e) { app().notifier(e.message, 'erreur'); });
        }
      };
    });

    // =====================================================================
    // Exports PDF et Excel
    // =====================================================================
    var TYPES = [['fiche', 'Fiche individuelle d’un apprenant'], ['classe', 'État d’une classe'], ['seuil', 'Apprenants au-dessus du seuil'],
      ['seances', 'Séances sans appel ou non tenues'], ['mensuel', 'Récapitulatif mensuel du centre']];
    Alpine.data('ecranExports', function () {
      return {
        types: TYPES, type: 'classe', classeId: '', periode: 'rentree', du: '', au: '', mois: '', format: 'pdf',
        index: [], recherche: '', apprenant: null, apercu: null, erreur: '', envoi: false, recents: [], minuteur: null, chargeApercu: false,
        init: function () {
          var self = this, p = app().params || {};
          if (p.type) this.type = p.type;
          if (p.periode) this.periode = p.periode;
          this.mois = aujourdhuiIso().substr(0, 7);
          this.du = aujourdhuiIso().substr(0, 8) + '01'; this.au = aujourdhuiIso();
          var premiere = true;
          Api.lire('suivi.apprenants', {}, function (d) {
            self.index = d.apprenants;
            if (!premiere) return; // l'aperçu est demandé une seule fois (mémoire ou serveur, le premier arrivé)
            premiere = false;
            if (!self.classeId && self.classes.length) self.classeId = self.classes[0].id;
            if (p.apprenant) { var a = d.apprenants.filter(function (x) { return x.id === p.apprenant; })[0]; if (a) { self.apprenant = a; self.recherche = nomComplet(a) + ' · ' + a.classe; } }
            self.actualiser();
          }).catch(function (e) { self.erreur = e.message; });
          this.chargerRecents();
        },
        get classes() {
          var ref = app().referentiels || { classes: [] }, active = ref.annee_active_id;
          return ref.classes.filter(function (c) { return !active || c.annee_id === active; }).map(function (c) { return { id: c.id, nom: c.nom }; })
            .sort(function (x, y) { return x.nom.localeCompare(y.nom, 'fr', { numeric: true }); });
        },
        get moisDisponibles() {
          var ref = app().referentiels || { annees: [] };
          var a = (ref.annees || []).filter(function (x) { return x.id === ref.annee_active_id; })[0];
          var debut = a ? a.date_debut.substr(0, 7) : aujourdhuiIso().substr(0, 7), fin = aujourdhuiIso().substr(0, 7);
          var out = [], y = +debut.substr(0, 4), m = +debut.substr(5, 2);
          for (var i = 0; i < 24; i++) {
            var k = y + '-' + (m < 10 ? '0' : '') + m;
            if (k > fin) break;
            out.unshift([k, MOIS[m - 1].charAt(0).toUpperCase() + MOIS[m - 1].slice(1) + ' ' + y]);
            m++; if (m > 12) { m = 1; y++; }
          }
          return out;
        },
        get avecClasse() { return this.type === 'classe' || this.type === 'seuil' || this.type === 'seances'; },
        get classeObligatoire() { return this.type === 'classe'; },
        get resultats() { return this.apprenant ? [] : chercher(this.index, this.recherche); },
        choisir: function (a) { this.apprenant = a; this.recherche = nomComplet(a) + ' · ' + a.classe; this.actualiser(); },
        changerApprenant: function () { this.apprenant = null; this.recherche = ''; this.apercu = null; },
        changerType: function () {
          if (this.type === 'classe' && !this.classeId && this.classes.length) this.classeId = this.classes[0].id;
          this.actualiser();
        },
        parametres: function () {
          var d = { type: this.type, periode: this.type === 'mensuel' ? 'mois_choisi' : this.periode };
          if (this.type === 'mensuel') d.mois = this.mois;
          if (this.avecClasse && this.classeId) d.classe_id = this.classeId;
          if (this.type === 'fiche' && this.apprenant) d.apprenant_id = this.apprenant.id;
          if (d.periode === 'dates') { d.du = this.du; d.au = this.au; }
          return d;
        },
        actualiser: function () {
          var self = this;
          clearTimeout(this.minuteur);
          this.minuteur = setTimeout(function () {
            if (self.type === 'fiche' && !self.apprenant) { self.apercu = null; self.erreur = ''; return; }
            if (self.type === 'classe' && !self.classeId) { self.apercu = null; return; }
            if (self.periode === 'dates' && self.type !== 'mensuel' && (!self.du || !self.au)) return;
            self.chargeApercu = true;
            Api.appeler('exports.preparer', self.parametres()).then(function (r) { self.apercu = r; self.erreur = ''; })
              .catch(function (e) { self.erreur = e.message; self.apercu = null; }).then(function () { self.chargeApercu = false; });
          }, 250);
        },
        get libelleBouton() { return this.envoi ? 'Préparation…' : (this.format === 'pdf' ? 'Générer le PDF' : 'Télécharger le fichier Excel'); },
        nomFichier: function (r) { return (r.nom_fichier || r.titre).replace(/[\\/:*?"<>|]/g, ' ') + ' — ' + F.dateSaisie(r.edite_le).replace(/\//g, '-'); },
        generer: function () {
          var self = this, r = this.apercu;
          if (!r) return;
          this.envoi = true; this.erreur = '';
          var p = this.format === 'pdf'
            ? Api.appeler('exports.pdf', this.parametres(), { delai: 120000 }).then(function (f) { self.livrerPdf(f); })
            : XlsxEcriture.classeur(r, r.titre).then(function (blob) {
              telecharger(blob, self.nomFichier(r) + '.xlsx');
              return Api.appeler('exports.noterExcel', self.parametres());
            });
          p.then(function () { self.chargerRecents(); }).catch(function (e) { self.erreur = e.message; }).then(function () { self.envoi = false; });
        },
        livrerPdf: function (f) {
          if (atob(f.contenu.substr(0, 16)).indexOf('%PDF-FAUX') === 0) {
            app().notifier('Démo : le PDF n’est pas produit ici. L’aperçu montre son contenu ; en ligne, le fichier se télécharge.');
            return;
          }
          telecharger(base64VersBlob(f.contenu, f.type), f.nom);
          app().notifier('PDF prêt : ' + f.nom);
        },
        chargerRecents: function () {
          var self = this;
          Api.lire('exports.recents', {}, function (d) { self.recents = d.exports; }).catch(function () { });
        },
        telechargerRecent: function (e) {
          var self = this;
          Api.appeler('exports.telecharger', { id: e.id }, { delai: 120000 }).then(function (f) {
            if (f.format === 'pdf') { self.livrerPdf(f); return; }
            return Api.appeler('exports.preparer', f.parametres).then(function (r) {
              return XlsxEcriture.classeur(r, r.titre).then(function (blob) { telecharger(blob, self.nomFichier(r) + '.xlsx'); });
            });
          }).catch(function (x) { app().notifier(x.message, 'erreur'); });
        }
      };
    });

    // =====================================================================
    // Suivi des appels par formateur
    // =====================================================================
    Alpine.data('ecranSuiviAppels', function () {
      return {
        periode: 'semaine', d: null, erreur: '', chargement: true,
        init: function () { this.charger(); },
        charger: function () {
          var self = this;
          this.chargement = true;
          var periode = this.periode;
          Api.lire('suivi.appels', { periode: periode }, function (d) { if (self.periode === periode) { self.d = d; self.erreur = ''; self.chargement = false; } })
            .catch(function (e) { self.erreur = e.message; }).then(function () { self.chargement = false; });
        },
        seance: seance,
        couleur: function (t) { return t >= 90 ? 'var(--present-texte)' : t >= 75 ? '#B26B00' : 'var(--danger)'; },
        get libelleSemaine() { return this.d && this.periode === 'semaine' ? this.d.periode.libelle : 'Cette semaine'; },
        faireAppel: function (c) { app().allerA('appel-web', { cle: cleCours(c) }); },
        exporter: function () {
          var d = this.d;
          if (!d) return;
          var etat = { titre: 'Suivi des appels par formateur', sujet: '', periode: d.periode.libelle,
            colonnes: [{ titre: 'Formateur' }, { titre: 'Séances' }, { titre: 'À temps' }, { titre: 'Par le surveillant' }, { titre: 'Sans appel' }, { titre: 'Taux à temps (%)' }],
            lignes: d.formateurs.map(function (f) { return [f.nom, f.seances, f.a_temps, f.surveillant, f.sans_appel, f.taux]; }),
            total: ['Total', d.total.seances, d.total.a_temps, d.total.surveillant, d.total.sans_appel, d.total.taux],
            notes: ['Le taux à temps compte les appels faits par le formateur avant le verrouillage.'] };
          XlsxEcriture.classeur(etat, 'Suivi des appels').then(function (b) { telecharger(b, 'Suivi des appels — ' + d.periode.libelle + '.xlsx'); });
        }
      };
    });

    // =====================================================================
    // Notifications (la cloche)
    // =====================================================================
    Alpine.data('ecranNotifications', function () {
      var MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
      return {
        chargement: false,
        init: function () { this.actualiser(); },
        actualiser: function () {
          var self = this;
          this.chargement = true;
          return Alpine.store('app').chargerNotifications().then(function () { self.chargement = false; });
        },
        /** « à l’instant », « il y a 25 min », « aujourd’hui à 08h15 », « hier à 16h40 », « 12 janv. » */
        quand: function (iso) {
          if (!iso) return '';
          var maintenant = new Date(), t = Date.parse(String(iso).substr(0, 19) + 'Z');
          var local = Date.UTC(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate(), maintenant.getHours(), maintenant.getMinutes());
          var min = Math.round((local - t) / 60000);
          var h = iso.substr(11, 2) + 'h' + iso.substr(14, 2);
          var jour = iso.substr(0, 10), aujourdhui = new Date(local).toISOString().substr(0, 10), hier = new Date(local - 86400000).toISOString().substr(0, 10);
          if (min >= 0 && min < 2) return 'à l’instant';
          if (min >= 0 && min < 60) return 'il y a ' + min + ' min';
          if (jour === aujourdhui) return 'aujourd’hui à ' + h;
          if (jour === hier) return 'hier à ' + h;
          return (+iso.substr(8, 2)) + ' ' + MOIS[+iso.substr(5, 2) - 1];
        }
      };
    });

    // =====================================================================
    // Journal des modifications (lecture seule)
    // =====================================================================
    Alpine.data('ecranJournal', function () {
      return {
        userId: '', type: '', periode: '7j', recherche: '', lignes: [], total: 0, page: 0, utilisateurs: [], erreur: '', chargement: true, minuteur: null, exportEnCours: false,
        types: [['', 'Toutes les actions'], ['appels', 'Appels'], ['justificatifs', 'Justificatifs et convocations'], ['emploi_du_temps', 'Emploi du temps'], ['apprenants', 'Apprenants'],
          ['parametres', 'Paramètres'], ['comptes', 'Comptes'], ['referentiels', 'Années, filières, classes, modules'], ['exports', 'Exports'], ['connexions', 'Connexions'], ['systeme', 'Système']],
        init: function () { this.charger(true); },
        filtres: function (page) { return { user_id: this.userId, type: this.type, periode: this.periode, recherche: this.recherche, page: page }; },
        charger: function (debut) {
          var self = this, page = debut ? 0 : this.page + 1;
          this.chargement = true;
          var filtres = this.filtres(page), cle = JSON.stringify(filtres); this.cleCharge = cle;
          function recevoir(d) {
            if (self.cleCharge !== cle) return;
            self.lignes = debut ? d.lignes : self.lignes.concat(d.lignes);
            self.total = d.total; self.page = d.page; self.utilisateurs = d.utilisateurs; self.erreur = ''; self.chargement = false;
          }
          // première page : dernières lignes connues tout de suite ; pages suivantes : serveur seulement
          var envoi = debut ? Api.lire('journal.lister', filtres, recevoir) : Api.appeler('journal.lister', filtres).then(recevoir);
          return envoi.catch(function (e) { if (self.cleCharge === cle) self.erreur = e.message; }).then(function () { if (self.cleCharge === cle) self.chargement = false; });
        },
        chercherPlusTard: function () { var self = this; clearTimeout(this.minuteur); this.minuteur = setTimeout(function () { self.charger(true); }, 350); },
        quand: function (iso) { return (+iso.substr(8, 2)) + ' ' + ['janv', 'févr', 'mars', 'avr', 'mai', 'juin', 'juil', 'août', 'sept', 'oct', 'nov', 'déc'][+iso.substr(5, 2) - 1] + (iso.substr(0, 4) !== aujourdhuiIso().substr(0, 4) ? ' ' + iso.substr(0, 4) : '') + ', ' + iso.substr(11, 2) + 'h' + iso.substr(14, 2); },
        get reste() { return this.total - this.lignes.length; },
        ouvrir: function (l) { if (l.lien) app().allerA(l.lien.route, { id: l.lien.id }); },
        exporter: function () {
          var self = this;
          this.exportEnCours = true;
          var toutes = [];
          function suite(p) {
            return Api.appeler('journal.lister', self.filtres(p)).then(function (d) {
              toutes = toutes.concat(d.lignes);
              if (toutes.length < d.total && d.lignes.length) return suite(p + 1);
              return d;
            });
          }
          suite(0).then(function (d) {
            var etat = { titre: 'Journal des modifications', sujet: '', periode: d.periode.libelle,
              colonnes: [{ titre: 'Date' }, { titre: 'Utilisateur' }, { titre: 'Action' }, { titre: 'Élément' }, { titre: 'Avant → après' }, { titre: 'Motif' }],
              lignes: toutes.map(function (l) { return [l.date.replace('T', ' '), l.utilisateur, l.libelle, l.element, l.avant_apres, l.motif]; }), total: null, notes: [] };
            return XlsxEcriture.classeur(etat, 'Journal').then(function (b) { telecharger(b, 'Journal des modifications — ' + aujourdhuiIso() + '.xlsx'); });
          }).catch(function (e) { app().notifier(e.message, 'erreur'); }).then(function () { self.exportEnCours = false; });
        }
      };
    });
  });
})();
