/*
 * xlsx-lecture.js — lecture d'un fichier Excel (.xlsx) dans le navigateur, sans dépendance réseau.
 *
 * Pourquoi pas SheetJS : la version publiée sur npm (0.18.5) a des failles connues et la version
 * officielle à jour n'est distribuée que par cdn.sheetjs.com. Un .xlsx est un zip de fichiers XML :
 * on l'ouvre avec JSZip (déjà dans js/vendor) et on lit les valeurs des cellules avec DOMParser.
 * Seules les valeurs sont lues (pas les formules ni la mise en forme). Les dates au format Date
 * arrivent en numéro de série Excel ; le serveur les convertit.
 *
 * Fonctionne dans le navigateur (window.LectureXlsx) et dans Node pour les tests (module.exports),
 * à condition de fournir JSZip et un DOMParser.
 */
(function (racine) {
  'use strict';

  function colonneVersIndex(ref) {
    var lettres = String(ref).replace(/\d+$/, '').toUpperCase();
    var n = 0;
    for (var i = 0; i < lettres.length; i++) n = n * 26 + (lettres.charCodeAt(i) - 64);
    return n - 1;
  }

  function enfants(el, nom) {
    var r = [];
    for (var n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 1 && (n.localName || n.nodeName.replace(/^.*:/, '')) === nom) r.push(n);
    return r;
  }

  function tous(doc, nom) {
    var l = doc.getElementsByTagName(nom);
    if (!l.length) l = doc.getElementsByTagNameNS('*', nom);
    return Array.prototype.slice.call(l);
  }

  /** Texte d'un <si> ou d'un <is> : les <t> directs et ceux des <r>, sans la prononciation (<rPh>). */
  function texteRiche(el) {
    var s = '';
    enfants(el, 't').forEach(function (t) { s += t.textContent; });
    enfants(el, 'r').forEach(function (r) { enfants(r, 't').forEach(function (t) { s += t.textContent; }); });
    return s;
  }

  function chemin(base, cible) {
    if (cible.charAt(0) === '/') return cible.substr(1);
    var parties = base.split('/'); parties.pop();
    cible.split('/').forEach(function (p) { if (p === '..') parties.pop(); else if (p !== '.') parties.push(p); });
    return parties.join('/');
  }

  /**
   * Lit un classeur. donnees : ArrayBuffer, Uint8Array ou Buffer.
   * Retourne une promesse de { feuilles: [{ nom, lignes: [[valeur, ...], ...] }] } ;
   * lignes[0] est la ligne 1 d'Excel. Valeurs : texte, nombre, booléen, ou '#ERREUR' pour une cellule en erreur.
   */
  function lireClasseur(donnees, options) {
    options = options || {};
    var JSZip = options.JSZip || racine.JSZip;
    var Parser = options.DOMParser || racine.DOMParser;
    if (!JSZip || !Parser) return Promise.reject(new Error('Lecture Excel indisponible dans ce navigateur.'));
    var parser = new Parser();
    function xml(zip, nom) {
      var f = zip.file(nom);
      return f ? f.async('string').then(function (s) { return parser.parseFromString(s, 'application/xml'); }) : Promise.resolve(null);
    }
    var zip;
    return JSZip.loadAsync(donnees).catch(function () {
      throw new Error('Ce fichier n’est pas un classeur Excel (.xlsx) lisible. Dans Google Sheets : Fichier › Télécharger › Microsoft Excel (.xlsx).');
    }).then(function (z) {
      zip = z;
      return Promise.all([xml(zip, 'xl/workbook.xml'), xml(zip, 'xl/_rels/workbook.xml.rels'), xml(zip, 'xl/sharedStrings.xml')]);
    }).then(function (docs) {
      var classeur = docs[0], rels = docs[1], partages = docs[2];
      if (!classeur || !rels) throw new Error('Ce fichier n’est pas un classeur Excel (.xlsx) lisible.');
      var chaines = partages ? tous(partages, 'si').map(texteRiche) : [];
      var cibles = {};
      tous(rels, 'Relationship').forEach(function (r) { cibles[r.getAttribute('Id')] = chemin('xl/workbook.xml', r.getAttribute('Target')); });
      var feuilles = tous(classeur, 'sheet').map(function (s) {
        var rid = s.getAttribute('r:id') || s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
        return { nom: s.getAttribute('name'), fichier: cibles[rid], masquee: s.getAttribute('state') === 'hidden' || s.getAttribute('state') === 'veryHidden' };
      });
      return Promise.all(feuilles.map(function (f) {
        return xml(zip, f.fichier).then(function (doc) {
          var lignes = [];
          if (doc) tous(doc, 'row').forEach(function (r, idx) {
            var num = Number(r.getAttribute('r')) || (idx + 1);
            var ligne = [];
            enfants(r, 'c').forEach(function (c, j) {
              var ref = c.getAttribute('r');
              var col = ref ? colonneVersIndex(ref) : j;
              var t = c.getAttribute('t') || 'n';
              var v = enfants(c, 'v')[0];
              var brut = v ? v.textContent : '';
              var valeur;
              if (t === 's') valeur = chaines[Number(brut)] !== undefined ? chaines[Number(brut)] : '';
              else if (t === 'inlineStr') { var is = enfants(c, 'is')[0]; valeur = is ? texteRiche(is) : ''; }
              else if (t === 'b') valeur = brut === '1';
              else if (t === 'e') valeur = '#ERREUR';
              else if (t === 'str' || t === 'd') valeur = brut;
              else valeur = brut === '' ? '' : Number(brut);
              ligne[col] = valeur;
            });
            for (var k = 0; k < ligne.length; k++) if (ligne[k] === undefined) ligne[k] = '';
            lignes[num - 1] = ligne;
          });
          for (var i = 0; i < lignes.length; i++) if (!lignes[i]) lignes[i] = [];
          return { nom: f.nom, masquee: f.masquee, lignes: lignes };
        });
      })).then(function (liste) { return { feuilles: liste }; });
    });
  }

  // ---------------------------------------------------------------
  // Format du CDFP : un onglet par classe, titre en haut, en-tête « N°, PRÉNOMS, NOM, … »
  // ---------------------------------------------------------------

  function normaliser(s) {
    return String(s === null || s === undefined ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  }

  /** En-têtes reconnus (normalisés) -> champ. null = colonne lue mais ignorée. */
  var ENTETES = {
    N: null, NO: null, NUMERO: null, FILIERE: null, FILIERECHOISIE: null,
    PRENOMS: 'prenom', PRENOM: 'prenom',
    NOM: 'nom', NOMS: 'nom',
    DATEDENAISSANCE: 'date_naissance', DATENAISSANCE: 'date_naissance',
    LIEUDENAISSANCE: 'lieu_naissance', LIEUNAISSANCE: 'lieu_naissance',
    TELEPHONE: 'telephone', TEL: 'telephone',
    EMAIL: 'email', MAIL: 'email', ADRESSEEMAIL: 'email',
    PRENOMDUTUTEUR: 'prenom_tuteur', PRENOMTUTEUR: 'prenom_tuteur',
    NOMDUTUTEUR: 'nom_tuteur', NOMTUTEUR: 'nom_tuteur',
    TELEPHONETUTEUR: 'telephone_tuteur', TELEPHONEDUTUTEUR: 'telephone_tuteur', TELTUTEUR: 'telephone_tuteur', NUMERODUTUTEUR: 'telephone_tuteur',
    ADRESSE: 'adresse',
    MATRICULE: 'matricule',
    NWHATSAPP: null, WHATSAPP: null, NUMEROWHATSAPP: null, // ignoré (choix de Mohamed, 19 déc.)
    AMIEFPT: null // non gardé (choix de Mohamed, 19 déc.)
  };
  // Colonnes qui doivent exister dans l'onglet (le téléphone de l'apprenant est facultatif, mais sa colonne est attendue).
  var OBLIGATOIRES = ['prenom', 'nom', 'date_naissance', 'lieu_naissance', 'telephone'];
  var LIBELLES = { prenom: 'PRÉNOMS', nom: 'NOM', date_naissance: 'DATE DE NAISSANCE', lieu_naissance: 'LIEU DE NAISSANCE', telephone: 'TÉLÉPHONE' };

  /** Cherche la ligne d'en-tête (celle qui contient PRÉNOMS et NOM) dans les 15 premières lignes. */
  function trouverEntete(lignes) {
    for (var i = 0; i < Math.min(15, lignes.length); i++) {
      var n = (lignes[i] || []).map(normaliser);
      if ((n.indexOf('PRENOMS') !== -1 || n.indexOf('PRENOM') !== -1) && (n.indexOf('NOM') !== -1 || n.indexOf('NOMS') !== -1)) return i;
    }
    return -1;
  }

  /**
   * Lit les apprenants d'un onglet au format du CDFP. Les colonnes sont repérées par leur en-tête,
   * pas par leur position. Les lignes sans prénom ni nom sont ignorées (lignes vides du modèle).
   * Retourne { ligne_entete, manquantes: [libellés], inconnues: [en-têtes], lignes: [{ ligne, prenom, ... }] }.
   */
  function extraireApprenants(feuille) {
    var lignes = feuille.lignes || [];
    var h = trouverEntete(lignes);
    if (h === -1) return { ligne_entete: 0, manquantes: OBLIGATOIRES.map(function (c) { return LIBELLES[c]; }), inconnues: [], lignes: [] };
    var colonnes = {};
    var inconnues = [];
    (lignes[h] || []).forEach(function (titre, j) {
      var n = normaliser(titre);
      if (!n) return;
      if (Object.prototype.hasOwnProperty.call(ENTETES, n)) { var champ = ENTETES[n]; if (champ && colonnes[champ] === undefined) colonnes[champ] = j; }
      else inconnues.push(String(titre).trim());
    });
    var manquantes = OBLIGATOIRES.filter(function (c) { return colonnes[c] === undefined; }).map(function (c) { return LIBELLES[c]; });
    var resultat = [];
    for (var i = h + 1; i < lignes.length; i++) {
      var l = lignes[i] || [];
      var o = { ligne: i + 1 };
      for (var champ in colonnes) {
        var v = l[colonnes[champ]];
        o[champ] = v === undefined || v === null ? '' : (typeof v === 'string' ? v.trim() : v);
      }
      if (String(o.prenom || '').trim() === '' && String(o.nom || '').trim() === '') continue;
      resultat.push(o);
    }
    return { ligne_entete: h + 1, manquantes: manquantes, inconnues: inconnues, lignes: resultat };
  }

  /** Clé pour rapprocher un nom d'onglet et un nom de classe : « CAP 2 Electricité » = « CAP2 Électricité ». */
  function cleClasse(s) {
    return normaliser(s);
  }

  var api = { lireClasseur: lireClasseur, extraireApprenants: extraireApprenants, trouverEntete: trouverEntete, cleClasse: cleClasse, normaliser: normaliser };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else racine.LectureXlsx = api;
})(typeof window !== 'undefined' ? window : this);
