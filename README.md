# Suivi des absences — CDFP de Podor

Interface (PWA) de l'application de suivi des absences des apprenants du CDFP de Podor.
HTML, CSS et JavaScript statiques, sans étape de compilation. Hébergée sur GitHub Pages ; l'API est un projet Google Apps Script (non publié ici).

- `index.html` : coquille de l'appli, navigation par `#/route`
- `css/app.css` : charte et composants
- `js/config.js` : adresse de l'API
- `js/api.js`, `js/offline.js` : appels à l'API, stockage local (IndexedDB)
- `js/calcul.js` : calcul des heures d'absence (même fichier que `Calcul.gs` côté API)
- `js/ecrans/` : un fichier par écran
- `js/vendor/` : Alpine.js et JSZip, copiés pour fonctionner hors ligne
- `sw.js`, `manifest.webmanifest` : installation et ouverture sans réseau
- `tests.html` : tests du calcul des heures dans le navigateur

Police Inter (licence SIL Open Font License), Alpine.js (MIT), JSZip (MIT).
