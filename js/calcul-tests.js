/*
 * calcul-tests.js — cas de test du calcul des heures.
 * Le même fichier sert dans Node (tests/calcul.test.js), dans le navigateur (tests.html)
 * et dans Apps Script (Tests.gs, fonction testsCalcul()).
 */
var CalculTests = (function () {
  'use strict';

  var S2 = { heure_debut: '08:00', heure_fin: '10:00' }; // 2 h
  var S3 = { heure_debut: '08:00', heure_fin: '11:00' }; // 3 h
  var S4 = { heure_debut: '08:00', heure_fin: '12:00' }; // 4 h

  // attendu : heures comptées, compte_absent, retard (compté en nombre), depart (compté en nombre), justifiees
  var CAS = [
    // 11 cas obligatoires (INSTRUCTIONS-AGENT.md et cahier des charges)
    { nom: 'Absent, séance 8h-10h', seance: S2, presence: { statut: 'absent' }, attendu: { heures: 2, absent: true, retard: 0, depart: 0 } },
    { nom: 'Retard de 20 min, séance 8h-10h (arrive 8h20)', seance: S2, presence: { statut: 'retard', heure_arrivee: '08:20' }, attendu: { heures: 0, absent: false, retard: 1, depart: 0 } },
    { nom: 'Retard de 1 h 10, séance 8h-10h (arrive 9h10)', seance: S2, presence: { statut: 'retard', heure_arrivee: '09:10' }, attendu: { heures: 2, absent: true, retard: 0, depart: 0 } },
    { nom: 'Retard de 1 h 20, séance 8h-12h (arrive 9h20)', seance: S4, presence: { statut: 'retard', heure_arrivee: '09:20' }, attendu: { heures: 2, absent: true, retard: 0, depart: 0 } },
    { nom: 'Retard de 2 h 30, séance 8h-12h (arrive 10h30)', seance: S4, presence: { statut: 'retard', heure_arrivee: '10:30' }, attendu: { heures: 3, absent: true, retard: 0, depart: 0 } },
    { nom: 'Départ 15 min avant, séance 8h-10h (part 9h45)', seance: S2, presence: { statut: 'depart_anticipe', heure_depart: '09:45' }, attendu: { heures: 0, absent: false, retard: 0, depart: 1 } },
    { nom: 'Départ 1 h 10 avant, séance 8h-10h (part 8h50)', seance: S2, presence: { statut: 'depart_anticipe', heure_depart: '08:50' }, attendu: { heures: 2, absent: true, retard: 0, depart: 0 } },
    { nom: 'Départ 20 min avant, séance 8h-12h (part 11h40)', seance: S4, presence: { statut: 'depart_anticipe', heure_depart: '11:40' }, attendu: { heures: 0, absent: false, retard: 0, depart: 1 } },
    { nom: 'Départ 1 h 20 avant, séance 8h-12h (part 10h40)', seance: S4, presence: { statut: 'depart_anticipe', heure_depart: '10:40' }, attendu: { heures: 2, absent: true, retard: 0, depart: 0 } },
    { nom: 'Absence justifiée, séance 8h-12h', seance: S4, presence: { statut: 'absent', justifiee: true }, attendu: { heures: 4, absent: true, retard: 0, depart: 0, justifiees: 4, texte: '4 h, dont 4 h justifiées' } },
    { nom: 'Séance de 3 h, retard de 1 h 05 (arrive 9h05)', seance: S3, presence: { statut: 'retard', heure_arrivee: '09:05' }, attendu: { heures: 2, absent: true, retard: 0, depart: 0 } },

    // Cas ajoutés : seuil modifié (45 min)
    { nom: 'Seuil 45 min : retard de 50 min, séance 8h-10h => absent, 2 h', seance: S2, presence: { statut: 'retard', heure_arrivee: '08:50' }, parametres: { seuil_retard_minutes: 45 }, attendu: { heures: 2, absent: true, retard: 0, depart: 0 } },
    { nom: 'Seuil 45 min : retard de 40 min, séance 8h-10h => 1 retard', seance: S2, presence: { statut: 'retard', heure_arrivee: '08:40' }, parametres: { seuil_retard_minutes: 45 }, attendu: { heures: 0, absent: false, retard: 1, depart: 0 } },
    { nom: 'Seuil 45 min : départ 50 min avant, séance 8h-12h => absent, 1 h', seance: S4, presence: { statut: 'depart_anticipe', heure_depart: '11:10' }, parametres: { seuil_retard_minutes: 45 }, attendu: { heures: 1, absent: true, retard: 0, depart: 0 } },
    { nom: 'Seuil 60 min par défaut : retard de 50 min, séance 8h-10h => 1 retard', seance: S2, presence: { statut: 'retard', heure_arrivee: '08:50' }, attendu: { heures: 0, absent: false, retard: 1, depart: 0 } },
    { nom: 'Retard de 1 h pile (seuil atteint), séance 8h-12h => absent, 1 h', seance: S4, presence: { statut: 'retard', heure_arrivee: '09:00' }, attendu: { heures: 1, absent: true, retard: 0, depart: 0 } },

    // Cas ajoutés : plafond à la durée de la séance
    { nom: 'Plafond : séance 8h-10h30, retard de 2 h 10 => 2 h 30 (pas 3 h)', seance: { heure_debut: '08:00', heure_fin: '10:30' }, presence: { statut: 'retard', heure_arrivee: '10:10' }, attendu: { heures: 2.5, absent: true, retard: 0, depart: 0 } },
    { nom: 'Plafond : séance 8h-11h, retard donné en minutes (200 min) => 3 h', seance: S3, presence: { statut: 'retard', minutes_manquees: 200 }, attendu: { heures: 3, absent: true, retard: 0, depart: 0 } },
    { nom: 'Plafond : séance 8h-12h, départ 3 h 50 avant => 4 h', seance: S4, presence: { statut: 'depart_anticipe', heure_depart: '08:10' }, attendu: { heures: 4, absent: true, retard: 0, depart: 0 } },

    // Autres
    { nom: 'Présent', seance: S4, presence: { statut: 'present' }, attendu: { heures: 0, absent: false, retard: 0, depart: 0 } },
    { nom: 'Retard donné en minutes (bouton 30 min), séance 8h-10h => 1 retard', seance: S2, presence: { statut: 'retard', minutes_manquees: 30 }, attendu: { heures: 0, absent: false, retard: 1, depart: 0 } }
  ];

  function presque(a, b) { return Math.abs(a - b) < 1e-9; }

  function executer(Calcul) {
    var resultats = [];

    function verifier(nom, fn) {
      try {
        var msg = fn();
        resultats.push({ nom: nom, ok: !msg, message: msg || '' });
      } catch (e) {
        resultats.push({ nom: nom, ok: false, message: 'Erreur : ' + (e && e.message) });
      }
    }

    CAS.forEach(function (c) {
      verifier(c.nom, function () {
        var r = Calcul.calculerPresence(c.seance, c.presence, c.parametres);
        var t = Calcul.totaliser([r]);
        var a = c.attendu;
        var erreurs = [];
        if (!presque(r.heures_comptees, a.heures)) erreurs.push('heures ' + r.heures_comptees + ' au lieu de ' + a.heures);
        if (r.compte_absent !== a.absent) erreurs.push('compte_absent ' + r.compte_absent + ' au lieu de ' + a.absent);
        if (t.nb_retards !== a.retard) erreurs.push('retards ' + t.nb_retards + ' au lieu de ' + a.retard);
        if (t.nb_departs !== a.depart) erreurs.push('départs ' + t.nb_departs + ' au lieu de ' + a.depart);
        if (a.justifiees !== undefined && !presque(t.heures_justifiees, a.justifiees)) erreurs.push('justifiées ' + t.heures_justifiees + ' au lieu de ' + a.justifiees);
        if (a.texte !== undefined && Calcul.formaterTotal(t) !== a.texte) erreurs.push('texte « ' + Calcul.formaterTotal(t) + ' » au lieu de « ' + a.texte + ' »');
        return erreurs.join(' ; ');
      });
    });

    verifier('Séance non tenue : rien n\'est compté', function () {
      var lignes = Calcul.calculerSeance({ heure_debut: '08:00', heure_fin: '10:00', statut: 'non_tenue' },
        [{ statut: 'absent' }, { statut: 'retard', heure_arrivee: '09:30' }]);
      var t = Calcul.totaliser(lignes);
      if (lignes.length !== 0) return lignes.length + ' présence(s) créée(s) au lieu de 0';
      if (t.heures_total !== 0) return 'total ' + t.heures_total + ' au lieu de 0';
      return '';
    });

    verifier('Séance non tenue : calculerPresence refuse', function () {
      try { Calcul.calculerPresence({ heure_debut: '08:00', heure_fin: '10:00', statut: 'non_tenue' }, { statut: 'absent' }); }
      catch (e) { return ''; }
      return 'aucune erreur levée';
    });

    verifier('Séance tenue : calculerSeance additionne les présences', function () {
      var lignes = Calcul.calculerSeance(S4, [
        { statut: 'absent', justifiee: true }, { statut: 'retard', heure_arrivee: '08:20' },
        { statut: 'retard', heure_arrivee: '09:20' }, { statut: 'depart_anticipe', heure_depart: '11:40' }, { statut: 'present' }
      ]);
      var t = Calcul.totaliser(lignes);
      var e = [];
      if (t.heures_total !== 6) e.push('total ' + t.heures_total + ' au lieu de 6');
      if (t.heures_justifiees !== 4) e.push('justifiées ' + t.heures_justifiees + ' au lieu de 4');
      if (t.nb_retards !== 1) e.push('retards ' + t.nb_retards + ' au lieu de 1');
      if (t.nb_departs !== 1) e.push('départs ' + t.nb_departs + ' au lieu de 1');
      if (Calcul.formaterTotal(t) !== '6 h, dont 4 h justifiées') e.push('texte « ' + Calcul.formaterTotal(t) + ' »');
      return e.join(' ; ');
    });

    verifier('Entrées invalides refusées (statut inconnu, arrivée avant le début, départ après la fin)', function () {
      var refus = 0;
      try { Calcul.calculerPresence(S2, { statut: 'malade' }); } catch (e) { refus++; }
      try { Calcul.calculerPresence(S2, { statut: 'retard', heure_arrivee: '07:50' }); } catch (e) { refus++; }
      try { Calcul.calculerPresence(S2, { statut: 'depart_anticipe', heure_depart: '10:00' }); } catch (e) { refus++; }
      try { Calcul.calculerPresence(S2, { statut: 'retard' }); } catch (e) { refus++; }
      return refus === 4 ? '' : (4 - refus) + ' entrée(s) invalide(s) acceptée(s)';
    });

    verifier('Formats d\'heure acceptés (8h20, 08:20, 8h)', function () {
      if (Calcul.enMinutes('8h20') !== 500 || Calcul.enMinutes('08:20') !== 500 || Calcul.enMinutes('8h') !== 480) return 'conversion incorrecte';
      if (Calcul.formaterHeures(1.5) !== '1 h 30' || Calcul.formaterHeures(2) !== '2 h') return 'formatage incorrect';
      return '';
    });

    return resultats;
  }

  return { CAS: CAS, executer: executer };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = CalculTests;
