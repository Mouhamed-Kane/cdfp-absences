/*
 * edt-word.js — lecture d'un emploi du temps Word (.docx) dans le navigateur, avec JSZip.
 *
 * Format (docs/extensions.md §2, fichiers du chef de travaux) :
 *  - chaque tableau est précédé d'une mention « Du JJ/MM[/AAAA] au JJ/MM/AAAA » : un tableau = une période ;
 *  - en-tête : « Horaires » puis une colonne par jour (lundi à samedi) ;
 *  - chaque ligne commence par un horaire « 08h-10h » ; les autres lignes (« Après-midi »…) sont ignorées ;
 *  - une cellule = matière, code facultatif (EL-507-01-OS1), puis le ou les formateurs (« M. DANFA / M. NDONG ») ;
 *  - une cellule fusionnée verticalement (vMerge) prolonge le cours jusqu'à la fin de la dernière ligne fusionnée.
 * Rien n'est envoyé ici : le résultat sert à l'aperçu (importEdt.analyser).
 */
(function (racine) {
  'use strict';

  var W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  var JOURS = [['lun', 'lundi'], ['mar', 'mardi'], ['mer', 'mercredi'], ['jeu', 'jeudi'], ['ven', 'vendredi'], ['sam', 'samedi']];

  function sansAccents(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  function propre(s) { return String(s || '').replace(/[\u00a0\s]+/g, ' ').trim(); }

  function enfants(el, nom) {
    var out = [];
    for (var n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 1 && n.localName === nom) out.push(n);
    return out;
  }
  function premier(el, nom) { return enfants(el, nom)[0] || null; }
  function attr(el, nom) { return el ? (el.getAttributeNS(W, nom) || el.getAttribute('w:' + nom)) : null; }

  /** Texte d'un paragraphe Word : w:t, tabulations et retours à la ligne. */
  function texteParagraphe(p) {
    var out = '';
    (function parcourir(n) {
      for (var c = n.firstChild; c; c = c.nextSibling) {
        if (c.nodeType !== 1) continue;
        if (c.localName === 't') out += c.textContent;
        else if (c.localName === 'tab') out += ' ';
        else if (c.localName === 'br' || c.localName === 'cr') out += '\n';
        else if (c.localName !== 'rPr' && c.localName !== 'pPr' && c.localName !== 'del') parcourir(c);
      }
    })(p);
    return out;
  }

  /** Paragraphes non vides d'une cellule (les tableaux imbriqués sont lus aussi). */
  function texteCellule(tc) {
    var lignes = [];
    (function parcourir(n) {
      for (var c = n.firstChild; c; c = c.nextSibling) {
        if (c.nodeType !== 1) continue;
        if (c.localName === 'p') texteParagraphe(c).split('\n').forEach(function (l) { l = propre(l); if (l) lignes.push(l); });
        else if (c.localName === 'tbl' || c.localName === 'tr' || c.localName === 'tc' || c.localName === 'sdt' || c.localName === 'sdtContent') parcourir(c);
      }
    })(tc);
    return lignes;
  }

  /** « 08h-10h », « 8h30 - 12h » -> { debut: '08:00', fin: '10:00' } */
  function lireHoraire(s) {
    var m = sansAccents(s).replace(/\s+/g, '').match(/^(\d{1,2})[hH:](\d{2})?[-–àa]+(\d{1,2})[hH:](\d{2})?$/);
    if (!m) return null;
    function hm(h, mi) { h = +h; mi = mi ? +mi : 0; return (h < 10 ? '0' : '') + h + ':' + (mi < 10 ? '0' : '') + mi; }
    if (+m[1] > 23 || +m[3] > 23) return null;
    return { debut: hm(m[1], m[2]), fin: hm(m[3], m[4]) };
  }

  /** « Du 02/11/2026 au 07/11/2026 », « Du 23/11 au 28/11/2026 » -> { du: '2026-11-02', au: '2026-11-07', texte } */
  function lirePeriode(s) {
    var m = sansAccents(s).replace(/\s+/g, ' ').match(/du\s*(\d{1,2})\s*\/\s*(\d{1,2})(?:\s*\/\s*(\d{2,4}))?\s*au\s*(\d{1,2})\s*\/\s*(\d{1,2})\s*\/\s*(\d{2,4})/i);
    if (!m) return null;
    function an(a) { a = +a; return a < 100 ? 2000 + a : a; }
    function iso(a, mo, j) { return a + '-' + (mo < 10 ? '0' : '') + mo + '-' + (j < 10 ? '0' : '') + j; }
    var a2 = an(m[6]);
    var a1 = m[3] ? an(m[3]) : (+m[2] > +m[5] ? a2 - 1 : a2);
    return { du: iso(a1, +m[2], +m[1]), au: iso(a2, +m[5], +m[4]), texte: propre(m[0]) };
  }

  var CIVILITE = /(^|[\s\/])(m\.|mr\.?\s|mr$|mme\.?\s|mme$|melle\.?\s|mlle\.?\s)/i;
  var CODE = /\b([A-Z]{1,4})\s*-?\s*(\d{2,3})(?:\s*-\s*\d{1,2})?(?:\s*-\s*O\s*S\s*\d+)?\b/;

  /**
   * Découpe le texte d'une cellule : { module_texte, code, formateurs: [] }.
   * Les formateurs commencent à la première civilité (M., Mr, Mme, Melle), séparés par « / ».
   */
  function lireCellule(lignes) {
    var texte = lignes.join(' ').replace(/\s+/g, ' ').trim();
    var reste = texte, formateurs = [];
    var m = reste.match(CIVILITE);
    if (m) {
      var i = m.index + m[1].length;
      formateurs = reste.substr(i).split('/').map(propre).filter(Boolean);
      reste = reste.substr(0, i);
    }
    var code = '';
    var c = reste.match(CODE);
    if (c && /\d/.test(c[0])) { code = propre(c[0]); reste = reste.replace(c[0], ' '); }
    return { texte: texte, module_texte: propre(reste.replace(/\s*[-–]\s*$/, '')), code: code, formateurs: formateurs };
  }

  /** Grille d'un tableau : lignes de cellules { col, span, vmerge: 'restart'|'continue'|null, lignes } */
  function grille(tbl) {
    return enfants(tbl, 'tr').map(function (tr) {
      var col = 0, cellules = [];
      enfants(tr, 'tc').forEach(function (tc) {
        var pr = premier(tc, 'tcPr');
        var span = pr && premier(pr, 'gridSpan') ? +attr(premier(pr, 'gridSpan'), 'val') || 1 : 1;
        var vm = pr ? premier(pr, 'vMerge') : null;
        var v = vm ? (attr(vm, 'val') === 'restart' ? 'restart' : 'continue') : null;
        cellules.push({ col: col, span: span, vmerge: v, lignes: texteCellule(tc) });
        col += span;
      });
      return cellules;
    });
  }

  /** Un tableau -> { jours trouvés, creneaux, lignes ignorées } ; null si ce n'est pas un emploi du temps. */
  function lireTableau(tbl) {
    var g = grille(tbl);
    var entete = -1, colonnes = {};
    for (var r = 0; r < g.length && entete === -1; r++) {
      var trouves = {};
      g[r].forEach(function (c) {
        var t = sansAccents(c.lignes.join(' ')).toLowerCase().trim();
        JOURS.forEach(function (j) { if (t.indexOf(j[0]) === 0) trouves[c.col] = j[1]; });
      });
      if (Object.keys(trouves).length >= 2) { entete = r; colonnes = trouves; }
    }
    if (entete === -1) return null;
    var ouverts = {}; // col -> créneau en cours (fusion verticale)
    var creneaux = [], ignorees = 0;
    for (r = entete + 1; r < g.length; r++) {
      var ligne = g[r];
      var premiere = ligne.filter(function (c) { return c.col === 0; })[0];
      var h = premiere ? lireHoraire(premiere.lignes.join(' ')) : null;
      if (!h) { ignorees++; } // ligne décorative : les fusions qui la traversent restent ouvertes
      ligne.forEach(function (c) {
        var jour = colonnes[c.col];
        if (!jour) return;
        if (c.vmerge === 'continue') {
          if (h && ouverts[c.col]) ouverts[c.col].heure_fin = h.fin;
          return;
        }
        if (!h) { if (c.lignes.length) delete ouverts[c.col]; return; }
        delete ouverts[c.col];
        if (!c.lignes.length) return;
        var cel = lireCellule(c.lignes);
        var cr = { jour: jour, heure_debut: h.debut, heure_fin: h.fin, texte: cel.texte, module_texte: cel.module_texte, code: cel.code, formateurs: cel.formateurs };
        creneaux.push(cr);
        if (c.vmerge === 'restart') ouverts[c.col] = cr;
      });
    }
    var ordre = JOURS.map(function (j) { return j[1]; });
    creneaux.sort(function (a, b) { return ordre.indexOf(a.jour) - ordre.indexOf(b.jour) || a.heure_debut.localeCompare(b.heure_debut); });
    return { jours: Object.keys(colonnes).map(function (k) { return colonnes[k]; }), creneaux: creneaux, lignes_ignorees: ignorees };
  }

  /**
   * Lit word/document.xml. Retourne { periodes: [{ titre, du, au, du_texte, lignes: [créneaux] }], tableaux_ignores }.
   * La mention « Du … au … » et le titre (« EMPLOI DU TEMPS … ») qui précèdent un tableau lui sont rattachés.
   */
  function lireDocumentXml(xml, ParseurDom) {
    var P = ParseurDom || (typeof DOMParser !== 'undefined' ? DOMParser : null);
    var doc = new P().parseFromString(xml, 'application/xml');
    var body = doc.getElementsByTagNameNS(W, 'body')[0] || doc.getElementsByTagName('w:body')[0];
    if (!body) throw new Error('Ce fichier Word ne contient pas de texte lisible.');
    var periodes = [], ignores = 0, periode = null, titre = '';
    (function parcourir(n) {
      for (var c = n.firstChild; c; c = c.nextSibling) {
        if (c.nodeType !== 1) continue;
        if (c.localName === 'p') {
          var t = propre(texteParagraphe(c));
          if (!t) continue;
          var p = lirePeriode(t);
          if (p) periode = p;
          else if (/emploi\s+du\s+temps/i.test(sansAccents(t))) { titre = t; periode = null; }
        } else if (c.localName === 'tbl') {
          var tab = lireTableau(c);
          if (!tab) { ignores++; continue; }
          periodes.push({ titre: titre, du: periode ? periode.du : '', au: periode ? periode.au : '', du_texte: periode ? periode.texte : '',
            jours: tab.jours, lignes: tab.creneaux });
          periode = null;
        } else if (c.localName === 'sdt' || c.localName === 'sdtContent') parcourir(c);
      }
    })(body);
    return { periodes: periodes, tableaux_ignores: ignores };
  }

  /** Lit un fichier .docx (ArrayBuffer ou Blob) avec JSZip. */
  function lireDocx(donnees, JSZipImpl) {
    var Z = JSZipImpl || racine.JSZip;
    return Z.loadAsync(donnees).then(function (zip) {
      var f = zip.file('word/document.xml');
      if (!f) throw new Error('Ce fichier n’est pas un document Word (.docx).');
      return f.async('string');
    }).then(function (xml) { return lireDocumentXml(xml); });
  }

  var EdtWord = { lireDocx: lireDocx, lireDocumentXml: lireDocumentXml, lireCellule: lireCellule, lireHoraire: lireHoraire, lirePeriode: lirePeriode };
  racine.EdtWord = EdtWord;
  if (typeof module !== 'undefined' && module.exports) module.exports = EdtWord;
})(typeof window !== 'undefined' ? window : globalThis);
