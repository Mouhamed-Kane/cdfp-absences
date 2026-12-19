/*
 * calcul.js — calcul des heures d'absence (CDFP de Podor)
 *
 * Fonctions pures, sans dépendance. Le même fichier sert :
 *  - dans le navigateur (affichage immédiat, hors ligne) : objet global « Calcul » ;
 *  - dans Apps Script (Calcul.gs, copie exacte, fait foi) : objet global « Calcul » ;
 *  - dans Node pour les tests : module.exports.
 *
 * Règles R1 à R8 du cahier des charges. Ne pas modifier sans accord.
 */
var Calcul = (function () {
  'use strict';

  var STATUTS = ['present', 'absent', 'retard', 'depart_anticipe'];

  var PARAMETRES_PAR_DEFAUT = {
    seuil_retard_minutes: 60,
    arrondi: 'heure_superieure'
  };

  /** "08:20", "8h20", "8h", "08:20:00" -> minutes depuis minuit. */
  function enMinutes(heure) {
    if (typeof heure === 'number' && isFinite(heure)) return heure;
    if (heure instanceof Date) return heure.getHours() * 60 + heure.getMinutes();
    var m = String(heure == null ? '' : heure).trim().match(/^(\d{1,2})\s*[:hH]\s*(\d{2})?(?::\d{2})?$/);
    if (!m) throw new Error('Heure invalide : « ' + heure + ' »');
    var h = parseInt(m[1], 10);
    var mi = m[2] ? parseInt(m[2], 10) : 0;
    if (h > 23 || mi > 59) throw new Error('Heure invalide : « ' + heure + ' »');
    return h * 60 + mi;
  }

  /** minutes -> "08:20" */
  function enHeure(minutes) {
    var h = Math.floor(minutes / 60);
    var m = minutes % 60;
    return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
  }

  function lireParametres(parametres) {
    var p = parametres || {};
    var seuil = p.seuil_retard_minutes;
    seuil = (seuil === undefined || seuil === null || seuil === '') ? PARAMETRES_PAR_DEFAUT.seuil_retard_minutes : Number(seuil);
    if (!isFinite(seuil) || seuil <= 0) throw new Error('Paramètre seuil_retard_minutes invalide : ' + p.seuil_retard_minutes);
    var arrondi = p.arrondi || PARAMETRES_PAR_DEFAUT.arrondi;
    if (arrondi !== 'heure_superieure') throw new Error('Arrondi non pris en charge : ' + arrondi);
    return { seuil_retard_minutes: seuil, arrondi: arrondi };
  }

  /** Durée d'une séance en minutes. */
  function dureeSeance(seance) {
    var debut = enMinutes(seance.heure_debut);
    var fin = enMinutes(seance.heure_fin);
    if (fin <= debut) throw new Error('Séance invalide : la fin (' + seance.heure_fin + ') doit être après le début (' + seance.heure_debut + ')');
    return fin - debut;
  }

  function estVrai(v) {
    return v === true || v === 'vrai' || v === 'TRUE' || v === 'true' || v === 1;
  }

  /**
   * Calcule une ligne de présence.
   *
   * seance   : { heure_debut, heure_fin, statut }  (statut 'non_tenue' => erreur : on ne crée pas de présences)
   * presence : { statut, heure_arrivee?, heure_depart?, minutes_manquees?, justifiee? }
   *            Pour un retard : heure_arrivee, ou à défaut minutes_manquees.
   *            Pour un départ anticipé : heure_depart, ou à défaut minutes_manquees.
   * parametres : { seuil_retard_minutes, arrondi }
   *
   * Retourne { statut, minutes_manquees, compte_absent, heures_comptees, justifiee }
   * heures_comptees est en heures (nombre, ex. 2 ou 1.5).
   */
  function calculerPresence(seance, presence, parametres) {
    if (!seance) throw new Error('Séance manquante');
    if (seance.statut === 'non_tenue') throw new Error('Séance non tenue : aucune présence ne doit être calculée');
    if (!presence) throw new Error('Présence manquante');
    var p = lireParametres(parametres);
    var statut = presence.statut;
    if (STATUTS.indexOf(statut) === -1) throw new Error('Statut inconnu : « ' + statut + ' »');

    var debut = enMinutes(seance.heure_debut);
    var fin = enMinutes(seance.heure_fin);
    var duree = dureeSeance(seance);
    var justifiee = estVrai(presence.justifiee);

    var resultat = { statut: statut, minutes_manquees: 0, compte_absent: false, heures_comptees: 0, justifiee: justifiee };

    if (statut === 'present') return resultat;

    if (statut === 'absent') {
      resultat.minutes_manquees = duree;
      resultat.compte_absent = true;
      resultat.heures_comptees = duree / 60;
      return resultat;
    }

    // retard ou depart_anticipe
    var manque;
    if (statut === 'retard') {
      if (presence.heure_arrivee !== undefined && presence.heure_arrivee !== null && presence.heure_arrivee !== '') {
        var arrivee = enMinutes(presence.heure_arrivee);
        if (arrivee <= debut) throw new Error('Retard : l\'heure d\'arrivée (' + presence.heure_arrivee + ') doit être après le début de la séance');
        manque = arrivee - debut;
      } else {
        manque = Number(presence.minutes_manquees);
      }
    } else {
      if (presence.heure_depart !== undefined && presence.heure_depart !== null && presence.heure_depart !== '') {
        var depart = enMinutes(presence.heure_depart);
        if (depart >= fin) throw new Error('Départ anticipé : l\'heure de départ (' + presence.heure_depart + ') doit être avant la fin de la séance');
        manque = fin - depart;
      } else {
        manque = Number(presence.minutes_manquees);
      }
    }
    if (!isFinite(manque) || manque <= 0) throw new Error('Temps manqué invalide pour le statut ' + statut);
    if (manque > duree) manque = duree;

    resultat.minutes_manquees = manque;

    if (manque < p.seuil_retard_minutes) {
      // R3 / R7 : compté en nombre de retards ou de départs, pas en heures
      return resultat;
    }

    // R4 / R7 : compté absent
    resultat.compte_absent = true;
    var minutes;
    if (duree <= 120) {
      minutes = duree; // R5 : séance de 2 h (ou moins) => toute la séance
    } else {
      minutes = Math.min(duree, Math.ceil(manque / 60) * 60); // R6 : arrondi à l'heure supérieure, plafond = durée
    }
    resultat.heures_comptees = minutes / 60;
    return resultat;
  }

  /**
   * Calcule toutes les présences d'une séance.
   * Séance non tenue (R8) : retourne [] (aucune heure, aucune présence).
   */
  function calculerSeance(seance, presences, parametres) {
    if (seance && seance.statut === 'non_tenue') return [];
    var liste = presences || [];
    var out = [];
    for (var i = 0; i < liste.length; i++) {
      var r = calculerPresence(seance, liste[i], parametres);
      var ligne = {};
      for (var k in liste[i]) if (Object.prototype.hasOwnProperty.call(liste[i], k)) ligne[k] = liste[i][k];
      ligne.minutes_manquees = r.minutes_manquees;
      ligne.compte_absent = r.compte_absent;
      ligne.heures_comptees = r.heures_comptees;
      ligne.justifiee = r.justifiee;
      out.push(ligne);
    }
    return out;
  }

  /**
   * Totaux d'un apprenant à partir de ses lignes de présence déjà calculées.
   * nb_retards = retards avec compte_absent faux ; idem pour les départs.
   */
  function totaliser(presences) {
    var t = { heures_total: 0, heures_justifiees: 0, nb_retards: 0, nb_departs: 0, nb_absences: 0 };
    var liste = presences || [];
    for (var i = 0; i < liste.length; i++) {
      var p = liste[i];
      var h = Number(p.heures_comptees) || 0;
      var absent = estVrai(p.compte_absent);
      t.heures_total += h;
      if (estVrai(p.justifiee)) t.heures_justifiees += h;
      if (absent) t.nb_absences += 1;
      if (p.statut === 'retard' && !absent) t.nb_retards += 1;
      if (p.statut === 'depart_anticipe' && !absent) t.nb_departs += 1;
    }
    return t;
  }

  /** 2 -> "2 h", 1.5 -> "1 h 30", 0 -> "0 h" */
  function formaterHeures(heures) {
    var total = Math.round((Number(heures) || 0) * 60);
    var h = Math.floor(total / 60);
    var m = total % 60;
    return m ? h + ' h ' + (m < 10 ? '0' : '') + m : h + ' h';
  }

  /** "12 h, dont 4 h justifiées" (R2) */
  function formaterTotal(totaux) {
    var s = formaterHeures(totaux.heures_total);
    if (totaux.heures_justifiees > 0) s += ', dont ' + formaterHeures(totaux.heures_justifiees) + ' justifiée' + (totaux.heures_justifiees > 1 ? 's' : '');
    return s;
  }

  return {
    STATUTS: STATUTS,
    PARAMETRES_PAR_DEFAUT: PARAMETRES_PAR_DEFAUT,
    enMinutes: enMinutes,
    enHeure: enHeure,
    dureeSeance: dureeSeance,
    calculerPresence: calculerPresence,
    calculerSeance: calculerSeance,
    totaliser: totaliser,
    formaterHeures: formaterHeures,
    formaterTotal: formaterTotal
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Calcul;
