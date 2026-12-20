/*
 * xlsx-ecriture.js — écrit un classeur Excel (.xlsx) d'une feuille, dans le navigateur, avec JSZip (sprint 5).
 * Pas de SheetJS : un .xlsx est un zip de quelques fichiers XML. Cellules texte en ligne (inlineStr), nombres en nombres.
 * Lignes de titre en gras, en-têtes du tableau en gras sur fond bleu clair, ligne de total en gras.
 */
(function () {
  'use strict';

  function xml(s) { return String(s === null || s === undefined ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ''); }

  function colonne(i) { var s = ''; i++; while (i > 0) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }

  /** style : 0 normal, 1 gras, 2 en-tête (gras, fond), 3 titre (gras, 14) */
  function cellule(ref, v, style) {
    var s = style ? ' s="' + style + '"' : '';
    if (typeof v === 'number' && isFinite(v)) return '<c r="' + ref + '"' + s + '><v>' + v + '</v></c>';
    if (v === null || v === undefined || v === '') return style ? '<c r="' + ref + '"' + s + '/>' : '';
    return '<c r="' + ref + '"' + s + ' t="inlineStr"><is><t xml:space="preserve">' + xml(v) + '</t></is></c>';
  }

  var STYLES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font></fonts>' +
    '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFDCE7FB"/><bgColor indexed="64"/></patternFill></fill></fills>' +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>' +
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

  /**
   * etat : { titre, sujet, periode, colonnes: [{ titre }], lignes: [[…]], total: […] | null, notes: [] }
   * Retourne une promesse d'un Blob .xlsx.
   */
  function classeur(etat, nomFeuille) {
    var lignes = [];
    lignes.push([[etat.titre, 3]]);
    if (etat.sujet) lignes.push([[etat.sujet, 1]]);
    if (etat.periode) lignes.push([[etat.periode, 0]]);
    lignes.push([]);
    lignes.push(etat.colonnes.map(function (c) { return [c.titre, 2]; }));
    etat.lignes.forEach(function (l) { lignes.push(l.map(function (v) { return [v, 0]; })); });
    if (etat.total) lignes.push(etat.total.map(function (v) { return [v, 1]; }));
    (etat.notes || []).forEach(function (n) { lignes.push([]); lignes.push([[n, 0]]); });
    var corps = lignes.map(function (l, i) {
      return '<row r="' + (i + 1) + '">' + l.map(function (c, j) { return cellule(colonne(j) + (i + 1), c[0], c[1]); }).join('') + '</row>';
    }).join('');
    var largeurs = etat.colonnes.map(function (c, j) {
      var max = String(c.titre).length;
      etat.lignes.forEach(function (l) { max = Math.max(max, String(l[j] === undefined ? '' : l[j]).length); });
      return '<col min="' + (j + 1) + '" max="' + (j + 1) + '" width="' + Math.min(60, Math.max(10, max + 2)) + '" customWidth="1"/>';
    }).join('');
    var feuille = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols>' + largeurs + '</cols><sheetData>' + corps + '</sheetData></worksheet>';
    var nom = xml(String(nomFeuille || 'État').replace(/[\\/?*\[\]:]/g, ' ').substr(0, 31));
    var zip = new JSZip();
    zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>');
    zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
    zip.file('xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
      'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="' + nom + '" sheetId="1" r:id="rId1"/></sheets></workbook>');
    zip.file('xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
    zip.file('xl/styles.xml', STYLES);
    zip.file('xl/worksheets/sheet1.xml', feuille);
    return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' }).then(function (o) {
      return new Blob([o], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    });
  }

  window.XlsxEcriture = { classeur: classeur, colonne: colonne };
})();
