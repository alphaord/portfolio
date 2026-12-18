// =====================================================================================
//  js/chapitres/design.js — Chapitre 04 « Design & 3D » : « L’atelier », sombre rose foncé (lot DES, SPEC_MONDES §4).
//  OMEGA (sombre) : fond et brouillard #8A1552, profondeur #5E0E38, panneaux #2C0619, accents #FF5FB0,
//  textes blancs en Outfit ; le Trait est jaune étincelant (état « etincelant », étincelles et halo).
//  Aucun sol. Derrière la porte rose, la ligne d’or devient un tracé de plume : une arche dessinée comme
//  une vraie Bézier cubique, avec ses poignées et ses carrés d’ancrage. Ensuite une planche d’impression
//  de Trip Ice (format A, traits de coupe, mire de repérage, gamme de contrôle, cartouche, cote) qui porte
//  la seule vraie image ; puis (OMEGA, 18/12) une planche de logos (Ordness 2025 → 2026, BAE e-sport) et
//  deux rendus Blender encadrés (3 h 42, 2 h 03). Un disque de trame au loin, et la porte blanche vers Contact.
//  Contrat figé : SPEC_V3 §9.0 et SPEC_MONDES §0.3 (meta, creer(ctx) → membres du §4.14). Tout est
//  construit en coordonnées locales dans `groupe` (mètres, y vers le haut, le visiteur avance vers −z).
//  Programmes : aucun nouveau (§4.12). MeshStandard instancié, MeshBasic + map TOUJOURS transparent,
//  LineBasic transparent, ombres du kit, portail-vue-v1, Trait.
// =====================================================================================

import * as THREE from 'three';
import { clamp, damp, smoothstep, easeOutCubic, ressort, pchip } from '../util/anim.js';
import { creerTrait } from '../util/trait.js';
import { MONDES, ambianceStudio, creerMateriaux, creerOmbres, creerEmplacement, creerSelection } from '../util/studio.js';
import { creerPortail } from '../util/portail.js';
import { avatarDuMonde } from '../util/avatar.js?v=1912a';

// ================================================================ meta (§4.1, §1)
export const meta = {
  id: 'design', index: 4, numero: '04', nom: 'Design & 3D', libelle: 'DESIGN & 3D', lettre: '',
  hauteurVh: 360, stations: [0.156, 0.351, 0.546, 0.741], contenu: [0.10, 0.87], raccord: null, decalageCadre: 0.12,
  accent: '#8A1552', fond: '#8A1552',
  // OMEGA (06/12) : sujets de chaque station (noms de maillages) ; le moteur les garde hors du texte et dans l'écran.
  // k0 : aucun (titre du monde ; la planche y est la station suivante, vue de loin)
  // OMEGA (18/12) : k2 = planche des logos ; k3 = boîte fixe des deux rendus Blender (design-rendus-zone)
  sujetsStations: [null, ['design-planche-carton'], ['design-logos-carton'], ['design-rendus-zone']],
};

// ================================================================ constantes générales

const DEUX_PI = Math.PI * 2;
// OMEGA (sombre) : l'accent « signature » (MONDES.design.accent) est le rose foncé du fond : il sert au masque de
// traversée et au champ de la porte (même hex que la porte de Vidéo), plus aux aplats (ils disparaîtraient dans
// le fond). Les aplats vifs passent à ROSE_VIF, les traits fins et cotes à ROSE_CLAIR.
const ACCENT = '#8A1552';                 // rose foncé Design : masque, portail d'entrée (§1.5)
const ROSE_VIF = '#FF5FB0';               // MONDES.design.second : ancres choisies, poignées, bande, trame, éclair
const ROSE_CLAIR = '#FFB3D9';             // MONDES.design.clair : halo d'éclair, fil de fer, cotes, filets tiretés
const ACCENT_TEXTE = '#FFA8D3';           // MONDES.design.texte : type de la planche (texte rose lisible)
const TEXTE_BLANC = '#FFFFFF';            // titres et libellés dessinés
const REPERE = '#FFFFFF';                 // traits de coupe et mire : blancs sur le rose foncé
const FOND_DESIGN = '#8A1552';            // brouillard = fond
const PROFONDEUR = '#5E0E38';             // rose profond : cadre de la carte image, puits de la planche
const PANNEAU = '#2C0619';                // panneaux : carton et face de la planche, fond de l'emplacement
const TEINTE_OMBRE = '#2C0619';           // ombres lie-de-vin (jamais de mauve-gris boueux sur le rose foncé)
const FOND_EMPLACEMENT = PANNEAU;
const OR_POINTE = '#FFD60A';              // jaune du Trait : lumière qui suit la pointe, point du curseur
// OMEGA (sombre) : éclat de la pointe au repos (0 avant : il n'apparaissait qu'après un éclair). Une étoile
// discrète en permanence rend la ligne « étincelante » ; l'éclair la pousse toujours à 1.
const ECLAT_REPOS = 0.6;
const DECALAGE = 0.12;                    // décalage de cadre aux stations (§4.1)
const STATIONS = meta.stations.slice();
const CONTENU = meta.contenu.slice();
const COTES = ['gauche', 'droite', 'gauche', 'droite'];   // côté du texte par station (§4.1)
// Hauteur et poses du pli (§0.5 e) : calculées depuis H, jamais écrites en dur
const H_VH = 1.35 * meta.hauteurVh;       // 486 vh
const P_ARRIVEE = 27 / H_VH;              // 0,055556 : pose d'arrivée tenue jusqu'ici
const P_ARRIVEE_VOL = 45 / H_VH;          // 0,092593 : fin du vol d'arrivée
const P_SORTIE_VOL = 1 - 45 / H_VH;       // 0,907407 : début du vol de sortie
const P_SORTIE = 1 - 27 / H_VH;           // 0,944444 : pose de départ du pli
const Z_SORTIE = -84;                     // plan de la porte de sortie (§4.8) ; OMEGA (18/12) : −58 → −84
const DUREE_ALLUMAGE = 0.6;               // s (§0.5 d)
const DUREE_ECLAT = 0.4;                  // s
// Ressort de la carte image au survol : « k 60, c 11 » ; anim.ressort prend le rapport d'amortissement
// c / (2√k), comme le ressort des panneaux de code.js (§0.5 b)
const AMORTISSEMENT_PLANCHE = 11 / (2 * Math.sqrt(60));

// ================================================================ ligne d'or : le tracé de plume (§4.3)

// Polyligne dense : départ A0, puis pour chaque segment n échantillons à t = k/n, k = 1..n
// (L : interpolation linéaire, C : Bézier cubique P0·P1·P2·P3). 570 points, longueur 136,28 m.
// OMEGA (18/12) : après A5, la plume passe sous la planche des logos (A6), sous les rendus (A7), puis rejoint l'axe
// de la porte (A8), repoussée de −58 à −84.
const SEGMENTS = [
  { type: 'L', p: [[0, 2.25, 30], [0, 2.25, 22]], n: 32 },                                // → 32 début
  { type: 'C', p: [[0, 2.25, 22], [0, 2.25, 19], [0, 1, 18], [0, 1, 15]], n: 29 },        // → 61 A2
  { type: 'C', p: [[0, 1, 15], [0, 1, 11.5], [0.1, 1, 5], [0, 2.2, 5]], n: 42 },          // → 103 F1
  { type: 'C', p: [[0, 2.2, 5], [-0.4, 7.0, 5], [4.0, 7.0, 5], [3.6, 2.2, 5]], n: 36 },   // → 139 F2 (l'arche)
  { type: 'C', p: [[3.6, 2.2, 5], [3.5, 1, 5], [3.6, 1, 0], [3.6, 1, -3]], n: 34 },       // → 173 A4
  { type: 'C', p: [[3.6, 1, -3], [3.6, 1, -9], [-4.2, 1, -18], [-4.2, 1, -24]], n: 91 },  // → 264 A5
  { type: 'C', p: [[-4.2, 1, -24], [-4.2, 1, -28], [4.58, 1, -29.39], [4.58, 1, -32.39]], n: 54 },        // → 318 A6 (logos)
  { type: 'C', p: [[4.58, 1, -32.39], [4.58, 1, -36.39], [-4.58, 1, -54.39], [-4.58, 1, -58.39]], n: 122 },// → 440 A7 (rendus)
  { type: 'C', p: [[-4.58, 1, -58.39], [-4.58, 1, -62.39], [0, 1, -70], [0, 1, -74]], n: 72 },             // → 512 A8
  { type: 'C', p: [[0, 1, -74], [0, 1, -75.6], [0, 2.25, -76.4], [0, 2.25, -78]], n: 17 },                 // → 529
  { type: 'L', p: [[0, 2.25, -78], [0, 2.25, -80]], n: 8 },                                                // → 537 fin
  { type: 'L', p: [[0, 2.25, -80], [0, 2.25, -88]], n: 32 },                                               // → 569 (derrière le champ)
];
const I_DEBUT = 32, I_FIN = 537;
const I_A2 = 61, I_F1 = 103, I_A4 = 173;
const IMPACT = [0, 1.0, 14];              // point d'impact de l'éclair d'arrivée (§4.3)

function construirePoints() {
  const pts = [SEGMENTS[0].p[0].slice()];
  for (const s of SEGMENTS) {
    const [P0, P1, P2, P3] = s.p;
    for (let k = 1; k <= s.n; k++) {
      const t = k / s.n;
      if (s.type === 'L') {
        pts.push([0, 1, 2].map((c) => P0[c] + (P1[c] - P0[c]) * t));
      } else {
        const u = 1 - t;
        const a = u * u * u, b = 3 * u * u * t, c3 = 3 * u * t * t, d = t * t * t;
        pts.push([0, 1, 2].map((c) => a * P0[c] + b * P1[c] + c3 * P2[c] + d * P3[c]));
      }
    }
  }
  return pts;
}

// Décor de plume (§4.4) : ancres (cubes alignés sur les axes), poignées de l'arche
const ANCRES = [
  { nom: 'A2', i: 61, position: [0, 1.0, 15], choisie: false },
  { nom: 'F1', i: 103, position: [0, 2.2, 5], choisie: true },
  { nom: 'F2', i: 139, position: [3.6, 2.2, 5], choisie: true },
  { nom: 'A4', i: 173, position: [3.6, 1.0, -3], choisie: false },
  { nom: 'A5', i: 264, position: [-4.2, 1.0, -24], choisie: false },
  { nom: 'A6', i: 318, position: [4.58, 1.0, -32.39], choisie: false },
  { nom: 'A7', i: 440, position: [-4.58, 1.0, -58.39], choisie: false },
  { nom: 'A8', i: 512, position: [0, 1.0, -74], choisie: false },
];
const POIGNEES = [
  { de: [0, 2.2, 5], vers: [-0.4, 7.0, 5] },     // F1 → H1
  { de: [3.6, 2.2, 5], vers: [4.0, 7.0, 5] },    // F2 → H2
];
const PLUME = { arete: 0.34, demiContour: 0.177, bouton: 0.10, avant: 0.003, apres: 0.006, poignees: 0.015 };
const ARCHE = { centre: [1.8, 3.5, 5.0], taille: [4.0, 5.0, 0.4] };   // crochets : boîte x −0,2..3,8, y 1..6, z 4,8..5,2

// ================================================================ planche d'impression (§4.5)

const PLANCHE = { centre: [-9.2, 3.75, -8.5], ry: 0.52, largeur: 5.6, hauteur: 3.9598, epaisseur: 0.05, zFace: 0.026 };
const IMAGE = { largeur: 4.70, hauteur: 2.6477, y: 0.4162, z: 0.06, zLevee: 0.16 };   // 1200:676 exactement
const OMBRE_CARTE_PLANCHE = { x: 0.12, y: -0.22, z: -0.25, echelle: 1.08 };
const OMBRE_PLANCHE = { x: -9.2, z: -8.5, h: 1.77, rx: 3.4, rz: 1.0, k: 0.18 };
// Face imprimée (mètres, repère de la planche) : toile 1024 × 724 (basse 512 × 362)
const FACE = {
  l: 1024, h: 724,
  puits: { x: 2.41, y0: -0.9677, y1: 1.80 },
  filet: { x: 2.35, y: -1.12 },
  titre: { x: -2.35, y: -1.44, px: 52, xMax: 0.45 },
  type: { x: -2.35, y: -1.66, px: 19, largeur: 2.8 },
  gamme: {
    x0: 0.655, cote: 0.19, ecart: 0.025, y: -1.40,
    // OMEGA (sombre) : gamme lisible sur le panneau sombre (roses, jaune du Trait, blancs ; plus de noir ni de gris sale)
    couleurs: ['#FF5FB0', '#FF8CC6', '#FFB3D9', '#FFD9EC', '#FFD60A', '#FFFFFF', '#C4C9D4', '#8D94A3'],
  },
};
// Lignes autour de la planche (repère de la planche)
const REPERES = { x0: 2.90, x1: 3.22, y: 1.9799, xv: 2.80, y0: 2.0799, y1: 2.3999 };   // traits de coupe
const MIRE = { y: 2.3999, rayon: 0.12, segments: 32, bras: 0.24 };                     // mire de repérage
const COTE_PLANCHE = { y: -2.2799, x: 2.8, tic: 0.08 };
const LIBELLE_PLANCHE = { largeur: 4.8, hauteur: 0.30, y: -2.5199, z: 0.002 };

// ================================================================ logos (k2) et rendus Blender (k3) — OMEGA (18/12)

// Planche des logos, tournée vers la caméra de k2 : Ordness 2025 → 2026 (serveur Minecraft devenu studio), BAE
const LOGOS = { centre: [6.4, 3.4, -33.0], ry: -0.5705, largeur: 4.8, hauteur: 3.0, epaisseur: 0.05, zFace: 0.026 };
const TOILE_LOGOS = { l: 1024, h: 640 };
const OMBRE_LOGOS = { x: 6.4, z: -33.0, h: 1.9, rx: 2.4, rz: 1.5, k: 0.18 };
const OMBRE_CARTE_LOGOS = { x: 0.12, y: -0.2, z: -0.22, echelle: 1.06 };
// Deux cadres 16:9 en quinconce, tournés vers la caméra de k3 (repère du groupe : x à droite, y en haut)
const RENDUS = {
  centre: [-6.4, 3.4, -59.0], ry: 0.5705, largeur: 3.2, hauteur: 1.8, cadre: 0.07, epaisseur: 0.04,
  places: [[-0.4, 1.0], [0.4, -1.0]], zone: [4.2, 4.2, 0.12],
};
const TOILE_RENDU = { l: 1024, h: 576 };
const OMBRE_RENDUS = { x: -6.4, z: -59.0, h: 1.33, rx: 2.2, rz: 1.5, k: 0.18 };
const OMBRE_CARTE_RENDU = { x: 0.1, y: -0.16, z: -0.2, echelle: 1.06 };
// Textes de repli (contenu.design absent) : mêmes faits que contenu.js
const LOGOS_DEFAUT = {
  evolution: [
    { image: 'assets/design/logo-ordness-2025.webp', annee: '2025', legende: 'Serveur Minecraft' },
    { image: 'assets/design/logo-ordness-2026.webp', annee: '2026', legende: 'Studio indépendant', nom: 'Ordness Studio' },
  ],
  esport: { image: 'assets/design/logo-bae.webp', nom: 'BAE', periode: '2020 – 2021', legende: 'Structure e-sport · tournois à cash prize' },
};
const RENDUS_DEFAUT = [
  { image: 'assets/design/rendu-wither.webp', duree: '3 h 42' },
  { image: 'assets/design/rendu-nuit.webp', duree: '2 h 03' },
];

// ================================================================ disque de trame, sortie, lumière

const TRAME = { taille: 100, position: [0, 26, -210], opacite: 0.45, pas: 9, toile: 512 };
const ANCRE_SORTIE = [-1.98, 0.475, Z_SORTIE];
// Lumière d'accent or[1] (§4.10) : la sortie survolée d'abord, puis la station proche
const SPILLS = {
  sortie: { couleur: '#DDE3EA', intensite: 3.0, distance: 6, position: [0, 3.45, Z_SORTIE + 2], lambda: 8 },
  planche: { couleur: ROSE_VIF, intensite: 1.6, distance: 7, position: [-8.2062, 4.25, -6.7644], lambda: 6 },
  logos: { couleur: ROSE_VIF, intensite: 1.6, distance: 7, position: [5.54, 3.6, -31.65], lambda: 6 },
  rendus: { couleur: ROSE_VIF, intensite: 1.6, distance: 7, position: [-5.54, 3.6, -57.65], lambda: 6 },
};
const SPILL_STATION = [null, 'planche', 'logos', 'rendus'];
const FENETRE_SPILL = 0.047;

// ================================================================ caméra (§4.9)

// OMEGA (18/12) : 4 stations (k2 logos, k3 rendus) ; k0 et k1 inchangés (p ramenés à la nouvelle hauteur)
const PLANS = [
  { p: 0, position: [0, 3.45, 26], cible: [0, 3.45, 2], fov: 34 },
  { p: P_ARRIVEE, position: [0, 3.45, 26], cible: [0, 3.45, 2], fov: 34 },                   // pose d'arrivée du pli
  { p: P_ARRIVEE_VOL, position: [0.1, 3.55, 24.5], cible: [0.3, 3.3, 3.0], fov: 34 },
  { p: 0.156, position: [0.3, 4.0, 20.0], cible: [1.3, 3.4, 4.0], fov: 34 },                 // k0 · texte à gauche
  { p: 0.2535, position: [-1.2, 3.6, 8.0], cible: [-7.0, 3.2, -8.0], fov: 34 },
  { p: 0.351, position: [-3.2318, 3.72, 1.2192], cible: [-8.8963, 3.72, -8.6739], fov: 34 }, // k1 · texte à droite
  { p: 0.4485, position: [-0.6, 3.7, -9.0], cible: [4.0, 3.3, -27.0], fov: 34 },
  { p: 0.546, position: [-1.3, 3.9, -21.0], cible: [3.248, 3.365, -29.89], fov: 34 },         // k2 · texte à gauche
  { p: 0.6435, position: [0.6, 3.7, -34.0], cible: [-2.5, 3.3, -52.0], fov: 34 },
  { p: 0.741, position: [1.3, 3.9, -47.0], cible: [-3.25, 3.426, -55.892], fov: 34 },         // k3 · texte à droite
  { p: 0.825, position: [0.4, 3.45, Z_SORTIE + 20], cible: [0, 3.45, Z_SORTIE - 4], fov: 34 },
  { p: P_SORTIE_VOL, position: [0, 3.45, Z_SORTIE + 12], cible: [0, 3.45, Z_SORTIE - 12], fov: 34 }, // 12 m avant la sortie
  { p: P_SORTIE, position: [0, 3.45, Z_SORTIE + 8], cible: [0, 3.45, Z_SORTIE - 16], fov: 34 },     // pose de départ du pli
  { p: 1, position: [0, 3.45, Z_SORTIE + 7.5], cible: [0, 3.45, Z_SORTIE - 16.5], fov: 34 },
];
// Paysage, après k0 : p → mètres le long du tracé (A4 à 42,77 ; A6 sous les logos à 78,04 ; A7 sous les rendus à
// 105,69 ; null : fin du tracé). Aux stations, la pointe est sous le sujet, dans l'image.
const RYTHME_PAYSAGE = [[0.156, 42.77], [0.2535, 47.9], [0.351, 60.6], [0.4485, 70.0], [0.546, 79.0], [0.6435, 92.0],
  [0.741, 106.2], [0.825, 119.0], [0.915, null]];
// Portrait : texte dans une feuille basse de 40vh, sujets dans les 55 % du haut ; le reste comme en paysage
// OMEGA (04/12) : k1 recule face à la planche (la pointe, au loin à droite, file derrière elle).
// OMEGA (18/12) : k2 et k3 de près et en surplomb (le moteur ouvre le champ à ~59° en portrait) : la planche
// occupe la largeur en haut, la pointe passe juste au-dessus de la feuille de texte.
const RETOUCHES_PORTRAIT = [
  { p: 0.156, position: [1.6, 4.9, 20.5], cible: [1.7, 0.6, 5.0] },
  { p: 0.2535, position: [-3.0, 4.5, 14.0], cible: [-5.8, 2.2, -8.0] },   // en route : la planche à gauche, la pointe à droite
  { p: 0.351, position: [-8.0, 4.5, 7.0], cible: [-8.33, 1.25, -9.0] },
  { p: 0.546, position: [-0.11, 6.5, -24.7], cible: [5.11, 1.16, -31.35] },
  { p: 0.741, position: [-0.16, 6.5, -51.12], cible: [-5.54, 1.5, -57.91] },
];
// Portrait, après k0 : p → mètres le long du tracé (null : fin du tracé)
const RYTHME_PORTRAIT = [[0.156, 42.8], [0.2535, 56.0], [0.351, 64.0], [0.4485, 70.0], [0.546, 77.5], [0.6435, 91.0],
  [0.741, 106.0], [0.825, 122.0], [0.915, null]];
const PLANS_PORTRAIT = PLANS.map((k) => {
  const r = RETOUCHES_PORTRAIT.find((x) => Math.abs(x.p - k.p) < 1e-6);
  return r ? { p: k.p, position: r.position, cible: r.cible, fov: k.fov } : k;
});
const copierPlan = (k) => ({ p: k.p, position: k.position.slice(), cible: k.cible.slice(), fov: k.fov });

// ================================================================ petits outils (copies de code.js, §0.5 c)

const estFn = (f) => typeof f === 'function';
const rien = () => {};
const AXE_Y = new THREE.Vector3(0, 1, 0);
const UN = new THREE.Vector3(1, 1, 1);
const chaine = (v) => (typeof v === 'string' ? v.trim() : '');

function stationProche(p) {
  let k = 0, d = Infinity;
  for (let i = 0; i < STATIONS.length; i++) {
    const e = Math.abs(p - STATIONS[i]);
    if (e < d) { d = e; k = i; }
  }
  return k;
}

// OMEGA (sombre) : Outfit partout (règle du propriétaire) ; libellés 500, titres 600
function police(px) {
  return `500 ${Math.max(6, px).toFixed(1)}px "Outfit", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
}

function policeTitre(px) {
  return `600 ${Math.max(6, px).toFixed(1)}px "Outfit", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
}

const SPEC_MONO = '500 26px "Outfit"';
const SPEC_TITRE = '600 32px "Outfit"';

// Polices des textures : Outfit 500 et 600 (feuille Google Fonts de la page), 2,5 s au plus
let promessePolice = null;
function chargerPolice() {
  if (promessePolice) return promessePolice;
  promessePolice = (async () => {
    try {
      if (typeof document !== 'undefined' && document.fonts && estFn(document.fonts.load)) {
        await Promise.race([
          Promise.all([
            document.fonts.load(SPEC_MONO, 'IDENTITÉ GRAPHIQUE · SAE 0123456789').catch(() => null),
            document.fonts.load(SPEC_TITRE, 'Trip Ice').catch(() => null),
          ]),
          new Promise((ok) => setTimeout(ok, 2500)),
        ]);
      }
    } catch (e) { /* repli : polices du système */ }
  })();
  return promessePolice;
}

// Redessine une texture quand une police arrive après l'attente (motif apresPolice du kit studio)
function apresPolice(spec, fn) {
  try {
    const f = typeof document !== 'undefined' ? document.fonts : null;
    if (!f || !estFn(f.check) || !estFn(f.load) || f.check(spec)) return;
    f.load(spec).then(() => { try { fn(); } catch (e) { /* rien */ } }, () => {});
  } catch (e) { /* rien */ }
}

// Toile en unités « logiques » à pixels carrés sur la surface 3D : W × H logiques → l × h pixels réels.
// La transformation compense la demi-résolution en basse.
function creerToile(lPx, hPx, W, H) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(2, Math.round(lPx));
  canvas.height = Math.max(2, Math.round(hPx));
  const g = canvas.getContext('2d');
  g.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
  return { canvas, g, W, H };
}

function texCanvas(canvas, ctx) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  try {
    const max = ctx.renderer && ctx.renderer.capabilities ? ctx.renderer.capabilities.getMaxAnisotropy() : 1;
    t.anisotropy = Math.max(1, Math.min(ctx.qualite === 'basse' ? 4 : 8, max));
  } catch (e) { /* anisotropie par défaut */ }
  return t;
}

function rectArrondi(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
  g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
  g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y);
  g.closePath();
}

// Police ajustée pour tenir dans une largeur (renvoie la taille retenue) ; fnPolice : police du titre au besoin
function ajusterPolice(g, txt, pxMax, largeurMax, fnPolice = police) {
  let px = pxMax;
  g.font = fnPolice(px);
  const w = g.measureText(txt).width;
  if (w > largeurMax && w > 0) { px = Math.max(8, px * largeurMax / w); g.font = fnPolice(px); }
  return px;
}

// OMEGA (sombre) : Outfit est proportionnelle (l'ancienne chasse fixe venait de JetBrains Mono) : chaque glyphe
// est mesuré, l'avance vaut sa largeur + l'interlettrage.
// Largeur d'un texte espacé avec la police courante de g
function largeurEspacee(g, txt, esp) {
  let l = 0;
  for (let k = 0; k < txt.length; k++) l += g.measureText(txt[k]).width;
  return l + Math.max(0, txt.length - 1) * esp;
}

// Texte espacé (libellés en capitales, interlettrage .08em comme l'interface), aligné à gauche en x
function texteEspace(g, txt, x, y, esp) {
  let cx = x;
  for (let k = 0; k < txt.length; k++) {
    g.fillText(txt[k], cx, y);
    cx += g.measureText(txt[k]).width + esp;
  }
}

// Quadrilatères fusionnés (un appel de dessin) : { matrice, largeur, hauteur, uv: [u0, v0, u1, v1] }
function quadsFusionnes(liste) {
  const n = liste.length;
  const pos = new Float32Array(n * 12), uv = new Float32Array(n * 8), idx = [];
  const v = new THREE.Vector3();
  liste.forEach((q, i) => {
    const [u0, v0, u1, v1] = q.uv || [0, 0, 1, 1];
    const coins = [[-0.5, -0.5, u0, v0], [0.5, -0.5, u1, v0], [-0.5, 0.5, u0, v1], [0.5, 0.5, u1, v1]];
    coins.forEach(([x, y, cu, cv], k) => {
      v.set(x * q.largeur, y * q.hauteur, 0).applyMatrix4(q.matrice);
      pos.set([v.x, v.y, v.z], (i * 4 + k) * 3);
      uv.set([cu, cv], (i * 4 + k) * 2);
    });
    const o = i * 4;
    idx.push(o, o + 1, o + 3, o, o + 3, o + 2);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  return geo;
}

// Atlas des libellés (logique W × H, une rangée par libellé) : capitales Outfit 500, interlettrées
function dessinerAtlasCotes(g, textes, { W = 1024, H = 256, rangees = 3, couleur = TEXTE_BLANC, px = 40 } = {}) {
  const hR = H / rangees;
  g.clearRect(0, 0, W, H);
  g.fillStyle = couleur;
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  textes.forEach((t, i) => {
    const txt = String(t || '').toUpperCase();
    if (!txt) return;
    let taille = px;
    g.font = police(taille);
    let larg = largeurEspacee(g, txt, taille * 0.08);
    if (larg > W - 40 && larg > 0) {
      taille *= (W - 40) / larg;
      g.font = police(taille);
      larg = largeurEspacee(g, txt, taille * 0.08);
    }
    texteEspace(g, txt, (W - larg) / 2, hR * (i + 0.5), taille * 0.08);
  });
}

// Ombre de carte : rectangle arrondi flou, teinte lie-de-vin (TEINTE_OMBRE), alpha seul ; 256 × 128 (basse : moitié).
// Le rectangle occupe OMBRE_FX × OMBRE_FY de la toile, le flou remplit la marge.
const OMBRE_FX = 0.84, OMBRE_FY = 0.68;
function textureOmbreCarte(ctx, basse, teinte) {
  const W = basse ? 128 : 256, H = basse ? 64 : 128;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d');
  const px = (W * (1 - OMBRE_FX)) / 2, py = (H * (1 - OMBRE_FY)) / 2;
  // la forme est dessinée hors toile : seule son ombre portée (floue) y tombe
  g.shadowColor = teinte;
  g.shadowBlur = H * 0.12;
  g.shadowOffsetX = W * 2;
  g.fillStyle = teinte;
  rectArrondi(g, px - W * 2, py, W - 2 * px, H - 2 * py, H * 0.06);
  g.fill();
  return texCanvas(canvas, ctx);
}

// ================================================================ dessins des textures

// Face imprimée de la planche (logique 1024 × 724) : panneau sombre, puits de l'emplacement, filet, cartouche
// (titre, type) et gamme de contrôle. repli : l'emplacement est dessiné ici si creerEmplacement a échoué.
// OMEGA (sombre) : planche « inversée » (panneau #2C0619, filets clairs, titre blanc, type rose clair) ;
// l'image Trip Ice (fond clair) ressort d'autant mieux.
function dessinerFace(g, projet, repli, imageRepli) {
  const W = FACE.l, H = FACE.h;
  const k = W / PLANCHE.largeur;
  const X = (x) => (x + PLANCHE.largeur / 2) * k;
  const Y = (y) => (PLANCHE.hauteur / 2 - y) * k;
  g.save();
  g.clearRect(0, 0, W, H);
  // 1. fond du panneau et cadre fin clair
  g.fillStyle = PANNEAU;
  g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  g.lineWidth = 2;
  g.strokeRect(1, 1, W - 2, H - 2);
  // 2. puits de l'emplacement (sûreté sous la carte)
  const pu = FACE.puits;
  g.fillStyle = PROFONDEUR;
  g.fillRect(X(-pu.x), Y(pu.y1), 2 * pu.x * k, (pu.y1 - pu.y0) * k);
  // 3. filet du cartouche
  g.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(X(-FACE.filet.x), Y(FACE.filet.y));
  g.lineTo(X(FACE.filet.x), Y(FACE.filet.y));
  g.stroke();
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  // 4. titre (Outfit 600, blanc), réduit pour tenir avant x 0,45
  const titre = projet ? chaine(projet.titre) : '';
  if (titre) {
    g.fillStyle = TEXTE_BLANC;
    ajusterPolice(g, titre, FACE.titre.px, (FACE.titre.xMax - FACE.titre.x) * k, policeTitre);
    g.fillText(titre, X(FACE.titre.x), Y(FACE.titre.y));
  }
  // 5. type en capitales (Outfit 500, rose clair, interlettrage 0,08 em), réduit pour tenir dans 2,8 m
  const type = projet ? chaine(projet.type).toUpperCase() : '';
  if (type) {
    g.fillStyle = ACCENT_TEXTE;
    let px = FACE.type.px;
    g.font = police(px);
    const larg = largeurEspacee(g, type, px * 0.08);
    const max = FACE.type.largeur * k;
    if (larg > max && larg > 0) {
      px *= max / larg;
      g.font = police(px);
    }
    texteEspace(g, type, X(FACE.type.x), Y(FACE.type.y), px * 0.08);
  }
  // 6. gamme de contrôle (décor seul : aucun libellé, aucune affirmation)
  const ga = FACE.gamme;
  ga.couleurs.forEach((c, i) => {
    const x = ga.x0 + i * (ga.cote + ga.ecart);
    g.fillStyle = c;
    g.fillRect(X(x), Y(ga.y + ga.cote / 2), ga.cote * k, ga.cote * k);
    g.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    g.lineWidth = 1;
    g.strokeRect(X(x) + 0.5, Y(ga.y + ga.cote / 2) + 0.5, ga.cote * k - 1, ga.cote * k - 1);
  });
  // repli sans emplacement du kit : la face elle-même montre « Visuel à venir » (ou l'image, sans recadrage)
  if (repli) {
    const sx = X(-IMAGE.largeur / 2), sy = Y(IMAGE.y + IMAGE.hauteur / 2);
    const sw = IMAGE.largeur * k, sh = IMAGE.hauteur * k;
    if (imageRepli) {
      const iw = imageRepli.naturalWidth || imageRepli.width, ih = imageRepli.naturalHeight || imageRepli.height;
      const e = Math.max(sw / iw, sh / ih);
      g.save();
      g.beginPath();
      g.rect(sx, sy, sw, sh);
      g.clip();
      g.drawImage(imageRepli, sx + (sw - iw * e) / 2, sy + (sh - ih * e) / 2, iw * e, ih * e);
      g.restore();
    } else {
      g.save();
      g.globalAlpha = 0.7;
      g.strokeStyle = ROSE_CLAIR;                // filet clair sur le puits sombre
      g.lineWidth = 2;
      g.setLineDash([14, 10]);
      g.strokeRect(sx + 24, sy + 24, sw - 48, sh - 48);
      g.restore();
      g.fillStyle = TEXTE_BLANC;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = police(30);
      g.fillText('Visuel à venir', sx + sw / 2, sy + sh / 2);
    }
  }
  g.restore();
}

// Disque de trame (§4.7) : réseau tourné de 45°, pas 9 px (basse 4,5), couverture décroissante vers le bord
function dessinerTrame(canvas) {
  const S = canvas.width;
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, S, S);
  const P = (TRAME.pas * S) / TRAME.toile;
  const c0 = S / 2, R = S / 2, k = P / Math.SQRT2;
  g.fillStyle = ROSE_VIF;                      // OMEGA (sombre) : points rose vif (le rose foncé disparaîtrait dans le fond)
  g.beginPath();
  for (let i = -40; i <= 40; i++) {
    for (let j = -40; j <= 40; j++) {
      const x = c0 + (i - j) * k, y = c0 + (i + j) * k;
      const r = Math.hypot(x - c0, y - c0) / R;
      if (r >= 1) continue;
      const couverture = 0.45 * Math.pow(1 - r, 1.3);
      const rd = P * Math.sqrt(couverture / Math.PI);
      if (rd < 0.35) continue;
      g.moveTo(x + rd, y);
      g.arc(x, y, rd, 0, DEUX_PI);
    }
  }
  g.fill();
}

// OMEGA (18/12) : image posée « contenue » (jamais rognée) dans une case, centrée
function poserContenu(g, img, x, y, l, h) {
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  if (!(iw > 0 && ih > 0)) return;
  const e = Math.min(l / iw, h / ih);
  g.drawImage(img, x + (l - iw * e) / 2, y + (h - ih * e) / 2, iw * e, ih * e);
}
// Légende en capitales espacées (rose clair), réduite pour tenir dans largeurMax
function legende(g, txt, x, y, px, largeurMax, couleur = ACCENT_TEXTE) {
  const t = String(txt || '').toUpperCase();
  if (!t) return;
  g.font = police(px);
  let l = largeurEspacee(g, t, px * 0.08);
  if (l > largeurMax && l > 0) { px *= largeurMax / l; g.font = police(px); }
  g.fillStyle = couleur;
  texteEspace(g, t, x, y, px * 0.08);
}
// Tuile arrondie en dégradé (haut gauche → bas droite) avec un filet clair
function tuile(g, x, y, l, h, clair, fonce) {
  const gr = g.createLinearGradient(x, y, x + l, y + h);
  gr.addColorStop(0, clair); gr.addColorStop(1, fonce);
  g.fillStyle = gr;
  rectArrondi(g, x, y, l, h, 22);
  g.fill();
  g.strokeStyle = 'rgba(255, 255, 255, 0.18)';
  g.lineWidth = 2;
  rectArrondi(g, x + 1, y + 1, l - 2, h - 2, 21);
  g.stroke();
}

// Face de la planche des logos (logique 1024 × 640) : à gauche l'évolution du logo Ordness (2025 → 2026), à droite
// la structure e-sport. imgs : { a, b, c } (null tant que l'image n'est pas arrivée : tuile vide).
function dessinerLogos(g, D, imgs) {
  const W = TOILE_LOGOS.l, H = TOILE_LOGOS.h;
  const [A, B] = D.evolution, E = D.esport;
  g.save();
  g.clearRect(0, 0, W, H);
  g.fillStyle = PANNEAU;
  g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  g.lineWidth = 2;
  g.strokeRect(1, 1, W - 2, H - 2);
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  // titres des deux colonnes et filets
  legende(g, 'Ordness', 48, 62, 26, 600, TEXTE_BLANC);
  legende(g, chaine(E.nom) || 'BAE', 724, 62, 26, 252, TEXTE_BLANC);
  g.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(48, 92); g.lineTo(680, 92);
  g.moveTo(724, 92); g.lineTo(976, 92);
  g.moveTo(702, 44); g.lineTo(702, 596);
  g.stroke();
  // tuiles : 2025 sur un rose moyen (la fumée du logo s'y voit), 2026 et BAE sur un fond profond
  const Y0 = 112, HT = 312;
  tuile(g, 48, Y0, 340, HT, '#A01C62', '#4A0A2C');
  tuile(g, 448, Y0, 232, HT, '#3A0A24', '#14030C');
  tuile(g, 724, Y0, 252, HT, '#3A0A24', '#14030C');
  if (imgs.a) poserContenu(g, imgs.a, 62, Y0 + 14, 312, HT - 28);
  if (imgs.b) poserContenu(g, imgs.b, 448 + 46, Y0 + 30, 140, 140);
  const nomB = chaine(B.nom);
  if (nomB) {
    g.fillStyle = TEXTE_BLANC;
    g.textAlign = 'center';
    ajusterPolice(g, nomB, 34, 200, policeTitre);
    g.fillText(nomB, 448 + 116, Y0 + 230);
    g.textAlign = 'left';
  }
  if (imgs.c) poserContenu(g, imgs.c, 744, Y0 + 16, 212, HT - 32);
  // flèche 2025 → 2026
  g.strokeStyle = ROSE_VIF;
  g.fillStyle = ROSE_VIF;
  g.lineWidth = 5;
  g.lineCap = 'round';
  g.beginPath(); g.moveTo(398, Y0 + HT / 2); g.lineTo(428, Y0 + HT / 2); g.stroke();
  g.beginPath(); g.moveTo(440, Y0 + HT / 2); g.lineTo(424, Y0 + HT / 2 - 11); g.lineTo(424, Y0 + HT / 2 + 11); g.closePath(); g.fill();
  // légendes : année (blanc, gras) puis rôle (capitales rose clair)
  const annee = (txt, x, largeurMax) => {
    if (!txt) return;
    g.fillStyle = TEXTE_BLANC;
    ajusterPolice(g, txt, 44, largeurMax, policeTitre);
    g.fillText(txt, x, 470);
  };
  annee(chaine(A.annee), 48, 340);
  annee(chaine(B.annee), 448, 232);
  annee(chaine(E.periode), 724, 252);
  legende(g, A.legende, 48, 512, 19, 340);
  legende(g, B.legende, 448, 512, 19, 232);
  const lE = chaine(E.legende).split('·').map((x) => x.trim()).filter(Boolean);
  lE.slice(0, 2).forEach((t, i) => legende(g, t, 724, 512 + i * 32, 19, 252));
  g.restore();
}

// Image d'un rendu (logique 1024 × 576) : l'image en entier (16:9), pastille « RÉALISÉ EN · 3 h 42 » en haut à gauche
function dessinerRendu(g, img, duree) {
  const W = TOILE_RENDU.l, H = TOILE_RENDU.h;
  g.save();
  g.clearRect(0, 0, W, H);
  g.fillStyle = PANNEAU;
  g.fillRect(0, 0, W, H);
  if (img) {
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    if (iw > 0 && ih > 0) {
      const e = Math.max(W / iw, H / ih);
      g.drawImage(img, (W - iw * e) / 2, (H - ih * e) / 2, iw * e, ih * e);
    }
  }
  const d = chaine(duree);
  if (d) {
    g.font = policeTitre(46);
    const lD = g.measureText(d).width;
    g.font = police(15);
    const lE = largeurEspacee(g, 'RÉALISÉ EN', 15 * 0.08);
    const l = Math.max(lD, lE) + 48, x = 26, y = 26, h = 104;
    g.fillStyle = 'rgba(20, 3, 12, 0.84)';
    rectArrondi(g, x, y, l, h, 20);
    g.fill();
    g.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    g.lineWidth = 2;
    rectArrondi(g, x + 1, y + 1, l - 2, h - 2, 19);
    g.stroke();
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillStyle = ACCENT_TEXTE;
    texteEspace(g, 'RÉALISÉ EN', x + 24, y + 30, 15 * 0.08);
    g.fillStyle = TEXTE_BLANC;
    g.font = policeTitre(46);
    g.fillText(d, x + 24, y + 70);
  }
  g.restore();
}

// Les 12 arêtes d'un cube de demi-côté h autour de c, écrites dans arr à partir du sommet v (24 sommets)
function ecrireContour(arr, v, c, h) {
  const [cx, cy, cz] = c;
  const s = [-h, h];
  let o = v * 3;
  const pousser = (x, y, z) => { arr[o++] = cx + x; arr[o++] = cy + y; arr[o++] = cz + z; };
  for (const a of s) for (const b of s) { pousser(-h, a, b); pousser(h, a, b); }   // 4 arêtes selon x
  for (const a of s) for (const b of s) { pousser(a, -h, b); pousser(a, h, b); }   // 4 arêtes selon y
  for (const a of s) for (const b of s) { pousser(a, b, -h); pousser(a, b, h); }   // 4 arêtes selon z
  return v + 24;
}

// ================================================================ creer
export async function creer(ctx) {
  const basse = ctx.qualite === 'basse';
  const reduit = !!ctx.reduit;
  const tactile = !!ctx.tactile;
  const groupe = new THREE.Group();
  groupe.name = 'chapitre-design';
  const jetables = [];                       // géométries, matériaux et textures propres (libérés dans dispose)
  const garder = (x) => { jetables.push(x); return x; };
  const retraits = [];                       // fonctions de retrait renvoyées par ctx.interactif
  const ceder = () => (estFn(ctx.ceder) ? ctx.ceder() : Promise.resolve());
  let detruit = false;
  const _m = new THREE.Matrix4();

  function aller(detail) {
    try { ctx.bus.dispatchEvent(new CustomEvent('aller', { detail })); }
    catch (e) { console.warn('[design] aller', e); }
  }
  function enregistrer(objet, o) {
    if (!estFn(ctx.interactif)) return;
    const r = ctx.interactif(objet, o);
    if (estFn(r)) retraits.push(r);
  }

  // ============================================================ 0. ambiance, matériaux, ombres (§4.1)
  // decalageCadre est réécrit à chaque image (côté du texte de la station la plus proche)
  // OMEGA (sombre) : rebond rose franc par en dessous (les flancs des objets blancs virent au rose pâle, jamais
  // au gris) ; or[0] jaune comme le Trait ; reflet d'accent et éclair en rose vif / rose clair (le rose foncé de
  // l'accent signature serait invisible sur le fond).
  const ambiance = ambianceStudio('design', {
    brouillard: { couleur: FOND_DESIGN, densite: 0.005 },
    hemi: { ciel: '#FFFFFF', sol: '#D9649F', intensite: 1.5 },          // rebond rosé par en dessous
    lune: { couleur: '#FFFFFF', intensite: 1.3, direction: [0.35, 0.90, 0.25] },
    or: [
      { position: null, suitTrait: true, couleur: OR_POINTE, intensite: 2.0, distance: 5 },
      { position: null, suitTrait: true, couleur: ROSE_VIF, intensite: 0, distance: 7 },
    ],
    couleurTrait: OR_POINTE,
    parallaxe: 0.5,
    decalageCadre: DECALAGE,
    eclairs: { couleurCoeur: ROSE_VIF, couleurHalo: ROSE_CLAIR, brouillardFlash: null },
  });   // post : réglages du kit
  ambiance.decalageCadre = DECALAGE;

  const mats = creerMateriaux(ctx);
  const matAccent = mats.accent(ROSE_VIF);
  // OMEGA (sombre) : panneaux de la planche (même programme MeshStandard que la palette, couleur par uniform)
  const matPanneau = mats.accent(PANNEAU);
  const matCadreImage = mats.accent(PROFONDEUR);
  // carton mat : reflets de l'env map atténués (uniforms seulement), sinon un voile gris désature le lie-de-vin
  for (const m of [matPanneau, matCadreImage]) { m.roughness = 0.8; m.envMapIntensity = 0.2; }
  const ombres = creerOmbres(ctx, { max: 8, teinte: TEINTE_OMBRE, fond: FOND_DESIGN });
  groupe.add(ombres.mesh);

  // matériaux propres du chapitre (§4.1) : les seuls qu'il crée
  // OMEGA (sombre) : matEncre garde son nom mais trace en blanc (repères d'impression sur le rose foncé)
  const matEncre = garder(new THREE.LineBasicMaterial({ color: REPERE, transparent: true, opacity: 0.8 }));
  const matCote = garder(new THREE.LineBasicMaterial({ color: ROSE_CLAIR, transparent: true, opacity: 0.95 }));
  const texOmbreCarte = garder(textureOmbreCarte(ctx, basse, TEINTE_OMBRE));
  // OMEGA (sombre) : ombre de carte un peu plus dense (sombre sur sombre : 0,16 ne se voyait plus)
  const matOmbreCarte = garder(new THREE.MeshBasicMaterial({
    map: texOmbreCarte, transparent: true, opacity: 0.26, depthWrite: false, fog: true,
  }));
  // mandataires de survol et de crochets : jamais dessinés (mêmes clés de programme s'ils l'étaient)
  const matInvisible = garder(new THREE.MeshBasicMaterial({ map: texOmbreCarte, transparent: true, visible: false }));
  const geoQuad = garder(new THREE.PlaneGeometry(1, 1));
  await ceder();

  // ============================================================ 1. polices
  await chargerPolice();

  // ============================================================ 2. ligne d'or et décor de plume (§4.3, §4.4)
  const POINTS = construirePoints();
  const trait = creerTrait(ctx, {
    points: POINTS, anguleux: true, eclair: null, rayon: [0.06, 0.15], rayonMinPx: 1.6,
    etat: 'etincelant', etincelles: true, graine: 13,
  });
  trait.mesh.name = 'design-trait';
  trait.mesh.raycast = rien;                 // décor : jamais visé
  // OMEGA (sombre) : le halo additif n'est plus masqué (l'état « etincelant » en a un, nettement visible)
  trait.setProgression(0);
  if (estFn(trait.setEclat)) trait.setEclat(ECLAT_REPOS);
  groupe.add(trait.mesh);
  const uA2 = trait.uDe(I_A2), uA4 = trait.uDe(I_A4), uF1 = trait.uDe(I_F1);
  // départ exactement sur A4 (raccord avec la montée de k0), fin du tracé pour null
  const rythme = (R) => pchip(R.map((k) => k[0]),
    R.map((k, i) => (i === 0 ? uA4 * trait.longueur : k[1] == null ? trait.longueur : k[1])));
  const sPortrait = rythme(RYTHME_PORTRAIT), sPaysage = rythme(RYTHME_PAYSAGE);
  // progression de la ligne pilotée par p (hors allumage) : jusqu'à A2, puis l'arche jusqu'à k0, puis le défilement
  function uLigne(p, portrait) {
    if (p < P_ARRIVEE_VOL) return 0;
    if (p <= STATIONS[0]) return uA2 + (uA4 - uA2) * smoothstep(P_ARRIVEE_VOL, STATIONS[0], p);
    const s = portrait ? sPortrait : sPaysage;
    return uA4 + (clamp(s(p) / trait.longueur, uA4, 1) - uA4) * (portrait ? smoothstep(STATIONS[0], STATIONS[0] + 0.04, p) : 1);
  }
  const uAncres = ANCRES.map((a) => trait.uDe(a.i));

  // ancres : cubes blancs (A2, A4 à A8) et cubes rose vif « sélectionnés » (F1, F2), sans instanceColor
  const geoAncre = garder(new THREE.BoxGeometry(PLUME.arete, PLUME.arete, PLUME.arete));
  const nBlanches = ANCRES.filter((a) => !a.choisie).length;
  const ancresBlanches = new THREE.InstancedMesh(geoAncre, mats.blanc, nBlanches);
  const ancresChoisies = new THREE.InstancedMesh(geoAncre, matAccent, ANCRES.length - nBlanches);
  ancresBlanches.name = 'design-ancres';
  ancresChoisies.name = 'design-ancres-choisies';
  // indice d'instance de chaque ancre dans son InstancedMesh
  const instanceAncre = [];
  {
    let ib = 0, ic = 0;
    for (const a of ANCRES) instanceAncre.push(a.choisie ? ic++ : ib++);
  }
  // boutons des poignées (sphères rose vif)
  const boutons = new THREE.InstancedMesh(
    garder(new THREE.SphereGeometry(PLUME.bouton, basse ? 8 : 12, basse ? 6 : 8)), matAccent, POIGNEES.length,
  );
  boutons.name = 'design-boutons';
  for (const m of [ancresBlanches, ancresChoisies, boutons]) {
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false;
    m.raycast = rien;
    groupe.add(m);
  }
  // lignes de plume : un contour par ancre (12 arêtes, 24 sommets) + 2 poignées (2 sommets chacune)
  const posPlume = new Float32Array((ANCRES.length * 24 + POIGNEES.length * 2) * 3);
  const attrPlume = new THREE.BufferAttribute(posPlume, 3);
  attrPlume.setUsage(THREE.DynamicDrawUsage);
  const geoPlume = garder(new THREE.BufferGeometry());
  geoPlume.setAttribute('position', attrPlume);
  const lignesPlume = new THREE.LineSegments(geoPlume, matCote);
  lignesPlume.name = 'design-lignes-plume';
  lignesPlume.frustumCulled = false;
  lignesPlume.raycast = rien;
  groupe.add(lignesPlume);

  let progPlume = -1;
  function poserPlume(prog) {
    if (Math.abs(prog - progPlume) <= 1e-5) return;
    progPlume = prog;
    let v = 0;
    for (let a = 0; a < ANCRES.length; a++) {
      const an = ANCRES[a];
      const s = Math.max(1e-4, smoothstep(uAncres[a] - PLUME.avant, uAncres[a] + PLUME.apres, prog));
      _m.makeScale(s, s, s).setPosition(an.position[0], an.position[1], an.position[2]);
      (an.choisie ? ancresChoisies : ancresBlanches).setMatrixAt(instanceAncre[a], _m);
      v = ecrireContour(posPlume, v, an.position, PLUME.demiContour * s);
    }
    // poignées : elles sortent de F1 et F2 dès que la plume atteint F1 (aperçu de la courbe à venir)
    const g = smoothstep(uF1, uF1 + PLUME.poignees, prog);
    for (let h = 0; h < POIGNEES.length; h++) {
      const P = POIGNEES[h];
      const ex = P.de[0] + (P.vers[0] - P.de[0]) * g;
      const ey = P.de[1] + (P.vers[1] - P.de[1]) * g;
      const ez = P.de[2] + (P.vers[2] - P.de[2]) * g;
      let o = v * 3;
      posPlume[o++] = P.de[0]; posPlume[o++] = P.de[1]; posPlume[o++] = P.de[2];
      posPlume[o++] = ex; posPlume[o++] = ey; posPlume[o++] = ez;
      v += 2;
      const sb = Math.max(1e-4, g);
      _m.makeScale(sb, sb, sb).setPosition(ex, ey, ez);
      boutons.setMatrixAt(h, _m);
    }
    attrPlume.needsUpdate = true;
    ancresBlanches.instanceMatrix.needsUpdate = true;
    ancresChoisies.instanceMatrix.needsUpdate = true;
    boutons.instanceMatrix.needsUpdate = true;
  }
  poserPlume(0);

  // mandataire des crochets de l'arche (jamais dessiné, jamais touché par le moteur)
  const proxyArche = new THREE.Mesh(garder(new THREE.BoxGeometry(ARCHE.taille[0], ARCHE.taille[1], ARCHE.taille[2])), matInvisible);
  proxyArche.name = 'design-arche-mandataire';
  proxyArche.position.fromArray(ARCHE.centre);
  proxyArche.raycast = rien;
  groupe.add(proxyArche);
  const boiteArche = new THREE.Box3().setFromCenterAndSize(
    new THREE.Vector3().fromArray(ARCHE.centre), new THREE.Vector3().fromArray(ARCHE.taille),
  );
  await ceder();

  // ============================================================ 3. la planche (k1) : Trip Ice (§4.5)
  const C = ctx.contenu && typeof ctx.contenu === 'object' ? ctx.contenu : {};
  const projet = (Array.isArray(C.projets) ? C.projets : [])
    .find((pr) => pr && typeof pr === 'object' && pr.monde === 'design') || null;
  const image = projet ? chaine(projet.image) : '';

  const gP = new THREE.Group();
  gP.name = 'design-planche';
  gP.position.fromArray(PLANCHE.centre);
  gP.rotation.y = PLANCHE.ry;
  groupe.add(gP);
  const mP = new THREE.Matrix4().compose(gP.position.clone(), new THREE.Quaternion().setFromAxisAngle(AXE_Y, PLANCHE.ry), UN);

  // carton (format A paysage, 1:√2)
  // OMEGA (sombre) : carton sombre (#2C0619) : à k0, la face est encore transparente et le carton passe derrière
  // le titre HTML blanc ; blanc, il l'aurait rendu illisible.
  const carton = new THREE.Mesh(garder(new THREE.BoxGeometry(PLANCHE.largeur, PLANCHE.hauteur, PLANCHE.epaisseur)), matPanneau);
  carton.name = 'design-planche-carton';
  gP.add(carton);

  // emplacement de l'image (kit studio) : face 1200:676 exacte, carte 4,82 × 2,7677
  let emp = null;
  try {
    emp = creerEmplacement(ctx, {
      largeur: IMAGE.largeur, hauteur: IMAGE.hauteur, texte: 'Visuel à venir', accent: ROSE_CLAIR,
      fond: FOND_EMPLACEMENT, materiaux: mats,
    });
    if (!emp || !emp.groupe || !emp.groupe.isObject3D) throw new Error('emplacement invalide');
    emp.groupe.position.set(0, IMAGE.y, IMAGE.z);
    // OMEGA (sombre) : cadre de la carte en rose profond, quel que soit le matériau du kit (une carte claire
    // ferait une tache blanche derrière le titre à k0, quand l'image est encore en fondu). Le matériau
    // d'origine reste géré (et libéré) par le kit ; matCadreImage l'est par mats.dispose().
    const carteEmp = emp.groupe.getObjectByName('emplacement-carte');
    if (carteEmp && carteEmp.isMesh) carteEmp.material = matCadreImage;
    // l'ombre de carte du kit tomberait derrière le carton : masquée
    const ombreEmp = emp.groupe.getObjectByName('emplacement-ombre');
    if (ombreEmp) ombreEmp.visible = false;
    gP.add(emp.groupe);
  } catch (err) {
    console.warn('[design] creerEmplacement indisponible : emplacement dessiné dans la face.', err);
    if (emp && estFn(emp.dispose)) { try { emp.dispose(); } catch (e) { /* rien */ } }
    emp = null;
  }

  // OMEGA (test navigateur) : à k0 la planche se trouve derrière le titre, et l'image colorée gênait la lecture.
  // La face imprimée et l'image apparaissent en fondu entre p 0,26 et 0,34 (le carton sombre reste, comme le
  // panneau de Code k0). Opacité seulement : matériaux déjà transparents, aucun programme en plus.
  const matImage = emp ? ((emp.groupe.getObjectByName('emplacement-face') || {}).material || null) : null;

  // face imprimée (cartouche, gamme, puits)
  const tlFace = creerToile(basse ? FACE.l / 2 : FACE.l, basse ? FACE.h / 2 : FACE.h, FACE.l, FACE.h);
  let imageRepli = null;
  dessinerFace(tlFace.g, projet, !emp, imageRepli);
  const texFace = garder(texCanvas(tlFace.canvas, ctx));
  const matFace = garder(new THREE.MeshBasicMaterial({ map: texFace, transparent: true, fog: true }));
  const face = new THREE.Mesh(garder(new THREE.PlaneGeometry(PLANCHE.largeur, PLANCHE.hauteur)), matFace);
  face.name = 'design-planche-face';
  face.position.z = PLANCHE.zFace;
  gP.add(face);
  function redessinerFace() {
    if (detruit) return;
    dessinerFace(tlFace.g, projet, !emp, imageRepli);
    texFace.needsUpdate = true;
  }

  // la seule vraie image : projet.image (jamais rien d'autre dans l'emplacement)
  if (image) {
    if (emp && estFn(emp.setImage)) {
      Promise.resolve(emp.setImage(image)).catch((err) => console.warn('[design] image introuvable : emplacement conservé.', err));
    } else if (!emp && ctx.charger && estFn(ctx.charger.image)) {
      ctx.charger.image(image).then((img) => {
        if (detruit || !img) return;
        const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
        if (!(iw > 0 && ih > 0)) return;
        imageRepli = img;
        redessinerFace();
      }).catch((err) => console.warn('[design] image introuvable : emplacement conservé.', err));
    }
  }

  // ombre de carte du carton (0,25 m derrière) et ombre douce au sol
  const ombreCarte = new THREE.Mesh(geoQuad, matOmbreCarte);
  ombreCarte.name = 'design-planche-ombre';
  ombreCarte.position.set(OMBRE_CARTE_PLANCHE.x, OMBRE_CARTE_PLANCHE.y, OMBRE_CARTE_PLANCHE.z);
  ombreCarte.scale.set(
    (PLANCHE.largeur * OMBRE_CARTE_PLANCHE.echelle) / OMBRE_FX,
    (PLANCHE.hauteur * OMBRE_CARTE_PLANCHE.echelle) / OMBRE_FY, 1,
  );
  ombreCarte.raycast = rien;
  gP.add(ombreCarte);
  ombres.ajouter(OMBRE_PLANCHE);

  // lignes autour de la planche (repère de la planche → repère du chapitre, fusionnées plus bas)
  const segEncre = [], segCotes = [], quadsLibelles = [];
  const dansPlanche = (x, y) => new THREE.Vector3(x, y, 0).applyMatrix4(mP);
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      segEncre.push(dansPlanche(sx * REPERES.x0, sy * REPERES.y), dansPlanche(sx * REPERES.x1, sy * REPERES.y));
      segEncre.push(dansPlanche(sx * REPERES.xv, sy * REPERES.y0), dansPlanche(sx * REPERES.xv, sy * REPERES.y1));
    }
  }
  for (let s = 0; s < MIRE.segments; s++) {
    const a0 = (s / MIRE.segments) * DEUX_PI, a1 = ((s + 1) / MIRE.segments) * DEUX_PI;
    segEncre.push(
      dansPlanche(MIRE.rayon * Math.cos(a0), MIRE.y + MIRE.rayon * Math.sin(a0)),
      dansPlanche(MIRE.rayon * Math.cos(a1), MIRE.y + MIRE.rayon * Math.sin(a1)),
    );
  }
  segEncre.push(dansPlanche(-MIRE.bras, MIRE.y), dansPlanche(MIRE.bras, MIRE.y));
  segEncre.push(dansPlanche(0, MIRE.y - MIRE.bras), dansPlanche(0, MIRE.y + MIRE.bras));

  // atlas des libellés : une rangée, celle de la planche
  // tags : « Logo · Déclinaisons · … » (chaîne) ; une liste est jointe par « · » ; repli : le type
  const tagsPlanche = projet && Array.isArray(projet.tags)
    ? projet.tags.map(chaine).filter(Boolean).join(' · ')
    : (projet ? chaine(projet.tags) : '');
  const libellePlanche = projet ? (tagsPlanche || chaine(projet.type)).toUpperCase() : '';
  const RANGEES_ATLAS = [''];
  if (projet) {
    // cote : la largeur de la planche ; les bras bas des traits de coupe servent de lignes de rappel
    const cy = COTE_PLANCHE.y, cx = COTE_PLANCHE.x, t = COTE_PLANCHE.tic;
    segCotes.push(dansPlanche(-cx, cy), dansPlanche(cx, cy));
    segCotes.push(dansPlanche(-cx - t, cy - t), dansPlanche(-cx + t, cy + t));
    segCotes.push(dansPlanche(cx - t, cy - t), dansPlanche(cx + t, cy + t));
    if (libellePlanche) {
      RANGEES_ATLAS[0] = libellePlanche;
      const e = 1 / 64;
      quadsLibelles.push({
        matrice: mP.clone().multiply(new THREE.Matrix4().makeTranslation(0, LIBELLE_PLANCHE.y, LIBELLE_PLANCHE.z)),
        largeur: LIBELLE_PLANCHE.largeur, hauteur: LIBELLE_PLANCHE.hauteur, uv: [0, e, 1, 1 - e],
      });
    }
  }

  // clic : la page défile jusqu'à k1 ; survol : la carte image se soulève (bureau)
  let survolPlanche = false;
  enregistrer(gP, {
    libelle: 'Voir le projet',
    survol(on) { survolPlanche = !!on; },
    clic: () => aller({ chapitre: 'design', station: 1 }),
  });
  await ceder();

  // ============================================================ 4. logos (k2) et rendus Blender (k3) — OMEGA (18/12)
  const objet = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? o : {});
  const D_DESIGN = objet(C.design);
  const DL = objet(D_DESIGN.logos);
  const evol = Array.isArray(DL.evolution) && DL.evolution.length >= 2 ? DL.evolution.map(objet) : LOGOS_DEFAUT.evolution;
  const D_LOGOS = { evolution: evol, esport: DL.esport ? objet(DL.esport) : LOGOS_DEFAUT.esport };
  const DR = objet(D_DESIGN.rendus);
  const listeRendus = (Array.isArray(DR.images) && DR.images.length ? DR.images.map(objet) : RENDUS_DEFAUT).slice(0, 2);
  const chargerImage = (url) => (url && ctx.charger && estFn(ctx.charger.image) ? ctx.charger.image(url) : Promise.reject(new Error('sans image')));

  // 4 a. planche des logos : carton sombre, face dessinée (une toile), ombre de carte
  const gL = new THREE.Group();
  gL.name = 'design-logos';
  gL.position.fromArray(LOGOS.centre);
  gL.rotation.y = LOGOS.ry;
  groupe.add(gL);
  const cartonLogos = new THREE.Mesh(garder(new THREE.BoxGeometry(LOGOS.largeur, LOGOS.hauteur, LOGOS.epaisseur)), matPanneau);
  cartonLogos.name = 'design-logos-carton';
  gL.add(cartonLogos);
  const imgsLogos = { a: null, b: null, c: null };
  const tlLogos = creerToile(basse ? TOILE_LOGOS.l / 2 : TOILE_LOGOS.l, basse ? TOILE_LOGOS.h / 2 : TOILE_LOGOS.h, TOILE_LOGOS.l, TOILE_LOGOS.h);
  dessinerLogos(tlLogos.g, D_LOGOS, imgsLogos);
  const texLogos = garder(texCanvas(tlLogos.canvas, ctx));
  const faceLogos = new THREE.Mesh(garder(new THREE.PlaneGeometry(LOGOS.largeur, LOGOS.hauteur)),
    garder(new THREE.MeshBasicMaterial({ map: texLogos, transparent: true, fog: true })));
  faceLogos.name = 'design-logos-face';
  faceLogos.position.z = LOGOS.zFace;
  faceLogos.raycast = rien;
  gL.add(faceLogos);
  function redessinerLogos() {
    if (detruit) return;
    dessinerLogos(tlLogos.g, D_LOGOS, imgsLogos);
    texLogos.needsUpdate = true;
  }
  [['a', D_LOGOS.evolution[0].image], ['b', D_LOGOS.evolution[1].image], ['c', D_LOGOS.esport.image]].forEach(([k, url]) => {
    chargerImage(chaine(url)).then((img) => { if (!detruit && img) { imgsLogos[k] = img; redessinerLogos(); } })
      .catch(() => { /* tuile vide */ });
  });
  const ombreLogos = new THREE.Mesh(geoQuad, matOmbreCarte);
  ombreLogos.name = 'design-logos-ombre';
  ombreLogos.position.set(OMBRE_CARTE_LOGOS.x, OMBRE_CARTE_LOGOS.y, OMBRE_CARTE_LOGOS.z);
  ombreLogos.scale.set((LOGOS.largeur * OMBRE_CARTE_LOGOS.echelle) / OMBRE_FX, (LOGOS.hauteur * OMBRE_CARTE_LOGOS.echelle) / OMBRE_FY, 1);
  ombreLogos.raycast = rien;
  gL.add(ombreLogos);
  ombres.ajouter(OMBRE_LOGOS);
  let survolLogos = false;
  enregistrer(gL, {
    libelle: 'Voir les logos',
    survol(on) { survolLogos = !!on; },
    clic: () => aller({ chapitre: 'design', station: 2 }),
  });

  // 4 b. rendus Blender : deux cadres rose profond, l'image et sa durée dessinées sur une toile chacune
  const gR = new THREE.Group();
  gR.name = 'design-rendus';
  gR.position.fromArray(RENDUS.centre);
  gR.rotation.y = RENDUS.ry;
  groupe.add(gR);
  const geoRendu = garder(new THREE.PlaneGeometry(RENDUS.largeur, RENDUS.hauteur));
  const geoCadre = garder(new THREE.BoxGeometry(RENDUS.largeur + 2 * RENDUS.cadre, RENDUS.hauteur + 2 * RENDUS.cadre, RENDUS.epaisseur));
  listeRendus.forEach((r, i) => {
    const [x, y] = RENDUS.places[i];
    const cadre = new THREE.Mesh(geoCadre, matCadreImage);
    cadre.name = 'design-rendu-cadre-' + i;
    cadre.position.set(x, y, 0);
    cadre.raycast = rien;
    gR.add(cadre);
    const tl = creerToile(basse ? TOILE_RENDU.l / 2 : TOILE_RENDU.l, basse ? TOILE_RENDU.h / 2 : TOILE_RENDU.h, TOILE_RENDU.l, TOILE_RENDU.h);
    let img = null;
    dessinerRendu(tl.g, img, r.duree);
    const tex = garder(texCanvas(tl.canvas, ctx));
    const face = new THREE.Mesh(geoRendu, garder(new THREE.MeshBasicMaterial({ map: tex, transparent: true, fog: true })));
    face.name = 'design-rendu-' + i;
    face.position.set(x, y, RENDUS.epaisseur / 2 + 0.004);
    face.raycast = rien;
    gR.add(face);
    const ombre = new THREE.Mesh(geoQuad, matOmbreCarte);
    ombre.name = 'design-rendu-ombre-' + i;
    ombre.position.set(x + OMBRE_CARTE_RENDU.x, y + OMBRE_CARTE_RENDU.y, OMBRE_CARTE_RENDU.z);
    ombre.scale.set((RENDUS.largeur * OMBRE_CARTE_RENDU.echelle) / OMBRE_FX, (RENDUS.hauteur * OMBRE_CARTE_RENDU.echelle) / OMBRE_FY, 1);
    ombre.raycast = rien;
    gR.add(ombre);
    const redessiner = () => { if (!detruit) { dessinerRendu(tl.g, img, r.duree); tex.needsUpdate = true; } };
    chargerImage(chaine(r.image)).then((im) => { if (!detruit && im) { img = im; redessiner(); } })
      .catch((err) => console.warn('[design] rendu introuvable : cadre vide.', err));
    apresPolice(SPEC_TITRE, redessiner);
  });
  // mandataire de survol et de clic (jamais dessiné) et zone du moteur (sujet de k3, jamais dessinée ni visée)
  const proxyRendus = new THREE.Mesh(garder(new THREE.BoxGeometry(RENDUS.zone[0], RENDUS.zone[1], RENDUS.zone[2])), matInvisible);
  proxyRendus.name = 'design-rendus-mandataire';
  gR.add(proxyRendus);
  const zoneRendus = new THREE.Mesh(garder(new THREE.BoxGeometry(RENDUS.zone[0], RENDUS.zone[1], RENDUS.zone[2])), matInvisible);
  zoneRendus.name = 'design-rendus-zone';
  zoneRendus.visible = false;
  zoneRendus.raycast = rien;
  zoneRendus.userData.sansInstance = true;
  // hors de gR : gR grandit au défilement (update, 9 bis), la zone du moteur garde sa taille
  zoneRendus.position.fromArray(RENDUS.centre);
  zoneRendus.rotation.y = RENDUS.ry;
  groupe.add(zoneRendus);
  ombres.ajouter(OMBRE_RENDUS);
  let survolRendus = false;
  enregistrer(proxyRendus, {
    libelle: 'Voir les rendus',
    survol(on) { survolRendus = !!on; },
    clic: () => aller({ chapitre: 'design', station: 3 }),
  });
  await ceder();

  // ============================================================ 5. disque de trame, libellés, lignes fusionnées (§4.7)
  const cvTrame = document.createElement('canvas');
  cvTrame.width = cvTrame.height = basse ? TRAME.toile / 2 : TRAME.toile;
  dessinerTrame(cvTrame);
  const matTrame = garder(new THREE.MeshBasicMaterial({
    map: garder(texCanvas(cvTrame, ctx)), transparent: true, opacity: TRAME.opacite, depthWrite: false, fog: true,
  }));
  const disque = new THREE.Mesh(garder(new THREE.PlaneGeometry(TRAME.taille, TRAME.taille)), matTrame);
  disque.name = 'design-trame';
  disque.position.fromArray(TRAME.position);
  disque.renderOrder = -2;
  disque.raycast = rien;
  groupe.add(disque);

  // libellés (un atlas 1024 × 64, un appel de dessin)
  const tlAtlas = creerToile(basse ? 512 : 1024, basse ? 32 : 64, 1024, 64);
  const OPTS_ATLAS = { W: 1024, H: 64, rangees: 1, couleur: TEXTE_BLANC, px: 40 };   // OMEGA (sombre) : libellés blancs
  dessinerAtlasCotes(tlAtlas.g, RANGEES_ATLAS, OPTS_ATLAS);
  const texAtlas = garder(texCanvas(tlAtlas.canvas, ctx));
  const matLibelles = garder(new THREE.MeshBasicMaterial({ map: texAtlas, transparent: true, depthWrite: false, fog: true }));
  const libelles = new THREE.Mesh(garder(quadsFusionnes(quadsLibelles)), matLibelles);
  libelles.name = 'design-libelles';
  libelles.raycast = rien;
  groupe.add(libelles);
  function redessinerAtlas() {
    if (detruit) return;
    dessinerAtlasCotes(tlAtlas.g, RANGEES_ATLAS, OPTS_ATLAS);
    texAtlas.needsUpdate = true;
  }
  // une police arrivée après l'attente : on redessine
  apresPolice(SPEC_TITRE, () => { redessinerFace(); redessinerLogos(); });
  apresPolice(SPEC_MONO, () => { redessinerFace(); redessinerAtlas(); redessinerLogos(); });

  // traits de coupe et mire (blancs), cotes (rose clair)
  const lignesEncre = new THREE.LineSegments(garder(new THREE.BufferGeometry().setFromPoints(segEncre)), matEncre);
  lignesEncre.name = 'design-lignes-encre';
  lignesEncre.raycast = rien;
  groupe.add(lignesEncre);
  const lignesCotes = new THREE.LineSegments(garder(new THREE.BufferGeometry().setFromPoints(segCotes)), matCote);
  lignesCotes.name = 'design-lignes-cotes';
  lignesCotes.raycast = rien;
  groupe.add(lignesCotes);

  // crochets « éditeur » (survol des logos, des rendus ou de l'arche, bureau seulement)
  const selection = creerSelection(ctx);
  groupe.add(selection.groupe);
  // OMEGA (sombre) : crochets du kit tracés à l'encre (pensés pour le studio blanc) : blancs ici, sinon
  // invisibles sur le rose foncé. Instance propre au chapitre : aucun autre monde n'est touché (l'opacité reste
  // pilotée par le fondu du kit).
  {
    const crochets = selection.groupe && estFn(selection.groupe.getObjectByName)
      ? selection.groupe.getObjectByName('studio-crochets') : null;
    if (crochets && crochets.material && crochets.material.color) crochets.material.color.set(TEXTE_BLANC);
  }
  await ceder();

  // ============================================================ 6. porte de sortie → Contact (§4.8)
  let portail = null;
  try {
    portail = creerPortail(ctx, { monde: 'contact', position: [0, 3.45, Z_SORTIE], materiaux: mats, ombres });
    if (!portail || !portail.groupe || !portail.groupe.isObject3D) throw new Error('portail invalide');
    if (portail.groupe.position.lengthSq() < 1e-8) portail.groupe.position.set(0, 3.45, Z_SORTIE);
    if (!portail.groupe.name) portail.groupe.name = 'design-seuil-contact';
    groupe.add(portail.groupe);
  } catch (err) {
    console.error('[design] porte de sortie impossible : la traversée garde son aplat de couleur.', err);
    if (portail && estFn(portail.dispose)) { try { portail.dispose(); } catch (e) { /* rien */ } }
    portail = null;
  }
  // l'accent de sortie est celui du champ de la porte (le masque de traversée doit avoir le même hex)
  const accentSortie = (portail && typeof portail.accent === 'string' && portail.accent) || MONDES.contact.accent;

  let survolSortie = false;
  if (portail) {
    enregistrer(portail.groupe, {
      libelle: 'Entrer · Contact',
      sonSurvol: 'affiche',
      survol(on) {
        survolSortie = !!on;
        if (portail) portail.setSurvol(!!on);
      },
      clic: () => aller({ chapitre: 'contact' }),
    });
  }

  const ancreSortie = new THREE.Object3D();
  ancreSortie.name = 'design-ancre-sortie';
  ancreSortie.position.fromArray(ANCRE_SORTIE);
  groupe.add(ancreSortie);

  // ============================================================ 7. état et comportements
  let actif = false;
  let allumage = 0, attenteAllumage = false, enAllumage = false;
  let eclat = 0;
  let spill = 0, proprioSpill = null;
  let pressePrec = true;
  let ecoute = false, ancrePosee = false;
  const levee = { x: IMAGE.z, v: 0 };
  const _v = new THREE.Vector3(), _w = new THREE.Vector3();
  const _inv = new THREE.Matrix4(), _ray = new THREE.Ray();

  function surEclair() {
    if (!actif) return;
    eclat = 1;
    if (estFn(trait.setEclat)) trait.setEclat(1);
  }
  // éclat de la pointe : repos ECLAT_REPOS, poussé à 1 par l'éclair puis retombant (eclat 1 → 0)
  const gainEclat = (e) => ECLAT_REPOS + (1 - ECLAT_REPOS) * e;
  function ecouter() {
    if (ecoute || !ctx.bus || !estFn(ctx.bus.addEventListener)) return;
    ctx.bus.addEventListener('eclair', surEclair);
    ecoute = true;
  }
  function taire() {
    if (!ecoute) return;
    try { ctx.bus.removeEventListener('eclair', surEclair); } catch (e) { /* rien */ }
    ecoute = false;
  }
  function poserAncre() {
    if (ancrePosee || !ctx.ui || !estFn(ctx.ui.ancre)) return;
    ctx.ui.ancre('design-sortie', ancreSortie);
    ancrePosee = true;
  }
  function retirerAncre() {
    if (!ancrePosee) return;
    if (ctx.ui && estFn(ctx.ui.retirerAncre)) ctx.ui.retirerAncre('design-sortie');
    ancrePosee = false;
  }

  // Rayon monde contre la boîte de l'arche (repère du chapitre)
  function rayonSurArche(rayon) {
    groupe.updateWorldMatrix(true, false);
    _inv.copy(groupe.matrixWorld).invert();
    _ray.copy(rayon).applyMatrix4(_inv);
    return _ray.intersectsBox(boiteArche);
  }

  function poserLevee(z) {
    levee.x = z;
    levee.v = 0;
    if (emp) emp.groupe.position.z = z;
  }

  // ============================================================ update (ordre du §4.10)
  // OMEGA (18/12) : l'avatar de Paul, une animation par monde (place donnée à l'écran, à la station)
  const avatarMonde = avatarDuMonde(ctx, groupe, {
    suite: ['dessine'], fige: 1, plans: PLANS, plansPortrait: PLANS_PORTRAIT, station: STATIONS[0], decalage: 0, visible: [-1, STATIONS[0] + 0.032],
    rideau: { fond: '#4A0A33', halo: '#FF5DB1' }, bureau: { gauche: 0.035, pieds: 0.955, haut: 0.88, large: 0.36, dist: 6, lacet: 0.16 }, telephone: { cx: 0.60, pieds: 0.865, haut: 0.50, large: 0.85, dist: 6, lacet: 0.1 }, lisereG: '#FF8FC8',
  });

  function update(etat) {
    if (!etat) return;
    const dt = clamp(Number(etat.dt) || 0, 0, 0.05);
    const t = Number(etat.t) || 0;
    const p = clamp(Number(etat.p) || 0, 0, 1);
    const masque = Number.isFinite(+etat.masque) ? +etat.masque : 0;
    const souris = etat.souris || null;
    pressePrec = !!(souris && souris.presse);  // aucun appui propre au chapitre : clics et taps passent par ctx.interactif

    // 1. légende « Suivant · 05 Contact » : seulement une fois la caméra face à la sortie
    const seuilAncre = typeof window !== 'undefined' && window.innerWidth < window.innerHeight ? 0.89 : 0.87;
    if (actif && p >= seuilAncre) poserAncre(); else retirerAncre();

    // 2. côté du texte → décalage de cadre (relu par le moteur)
    ambiance.decalageCadre = (p < 0.2535 || p > CONTENU[1]) ? 0 : (COTES[stationProche(p)] === 'gauche' ? DECALAGE : -DECALAGE);

    // 3. ligne : allumage jusqu'à A2, puis l'arche se dessine à l'approche de k0, puis le défilement
    if (attenteAllumage && masque < 0.6) { attenteAllumage = false; enAllumage = true; }
    if (enAllumage) {
      allumage = Math.min(1, allumage + dt / DUREE_ALLUMAGE);
      if (allumage >= 1) enAllumage = false;
    }
    const portrait = !!(etat.camera && etat.camera.aspect < 1);
    const prog = Math.max(uA2 * easeOutCubic(allumage), uLigne(p, portrait));
    trait.setProgression(prog);
    if (eclat > 0) {
      eclat = Math.max(0, eclat - dt / DUREE_ECLAT);
      if (estFn(trait.setEclat)) trait.setEclat(gainEclat(eclat));
    }
    trait.update(t, dt);
    avatarMonde.update(p, dt);

    // 4. décor de plume (réécrit seulement si la pointe a bougé)
    poserPlume(prog);

    // 5. lumières : or[0] suit la pointe ; or[1] = reflet d'accent (sortie survolée, puis station proche)
    const rig = ctx.rig;
    if (rig && Array.isArray(rig.or)) {
      if (rig.or[0]) ctx.versMonde(trait.pointe(_v), rig.or[0].position);
      const L = rig.or[1];
      if (L) {
        // survol de la sortie : bureau seulement (au toucher, l'appui sur la porte lance déjà la traversée)
        let voulu = null;
        if (survolSortie && !tactile && masque < 0.5) voulu = 'sortie';
        else {
          const k = stationProche(p);
          if (SPILL_STATION[k] && Math.abs(p - STATIONS[k]) < FENETRE_SPILL) voulu = SPILL_STATION[k];
        }
        // couleur, portée et position ne changent que lumière presque éteinte (sinon on l'éteint d'abord)
        if (voulu !== proprioSpill && spill < 0.02) {
          proprioSpill = voulu;
          if (voulu) {
            const d = SPILLS[voulu];
            L.color.set(d.couleur);
            L.distance = d.distance;
            ctx.versMonde(_w.fromArray(d.position), L.position);
          }
        }
        const dP = proprioSpill ? SPILLS[proprioSpill] : null;
        const cible = dP && voulu === proprioSpill ? dP.intensite : 0;
        const lambda = voulu === 'sortie' || proprioSpill === 'sortie' ? SPILLS.sortie.lambda : SPILLS.planche.lambda;
        spill = damp(spill, cible, lambda, dt);
        L.intensity = spill < 1e-3 ? 0 : spill;
      }
    }

    // 6. survol (bureau seulement) et crochets « éditeur » ; étiquette vide : celle du kit tomberait sur le rail.
    // L'arche n'est encadrée qu'une fois la plume arrivée en F1 (rien à encadrer avant), et jamais quand le
    // curseur est déjà sur la porte ou la planche (le moteur les signale comme survolées).
    const survolPermis = !tactile && masque < 0.5;
    const rayonOk = !!(souris && souris.rayon && souris.rayon.origin && souris.rayon.direction);
    if (survolPermis && survolLogos) selection.montrer(cartonLogos, '');
    else if (survolPermis && survolRendus) selection.montrer(proxyRendus, '');
    else if (survolPermis && rayonOk && prog >= uF1 && !survolSortie && !survolPlanche && rayonSurArche(souris.rayon)) {
      selection.montrer(proxyArche, '');
    } else selection.montrer(null);
    selection.update(dt);

    // 7. carte image : levée au survol (bureau, haute, mouvement non réduit), ressort « k 60, c 11 »
    if (emp) {
      const leve = survolPlanche && survolPermis && !basse && !reduit;
      const cibleZ = leve ? IMAGE.zLevee : IMAGE.z;
      if (leve || Math.abs(levee.x - IMAGE.z) > 1e-4 || Math.abs(levee.v) > 1e-4) {
        ressort(levee, cibleZ, 60, AMORTISSEMENT_PLANCHE, dt);
        emp.groupe.position.z = levee.x;
      } else if (emp.groupe.position.z !== IMAGE.z) {
        poserLevee(IMAGE.z);
      }
    }

    // 7 bis. planche : la face et l'image apparaissent après k0 (voir matImage)
    const apparition = smoothstep(0.2028, 0.2652, p);
    if (Math.abs(matFace.opacity - apparition) > 1e-3) {
      matFace.opacity = apparition;
      if (matImage) matImage.opacity = apparition;
    }

    // 9. disque de trame : effacé de k1 à k3 (il passerait derrière les colonnes de texte), revu face à la porte
    const op = TRAME.opacite * (1 - smoothstep(0.234, 0.281, p) + smoothstep(0.80, 0.86, p));
    matTrame.opacity = op;
    disque.visible = op > 0.002;

    // 9 bis. OMEGA (18/12) : les rendus et la porte grandissent quand ils ne passent plus derrière une colonne de texte
    // (vus de k1 et k2, ils tombaient sous le texte) : rendus entre k2 et k3, porte une fois la caméra tournée vers elle
    const sRendus = Math.max(1e-4, easeOutCubic(smoothstep(0.565, 0.625, p)));
    if (Math.abs(gR.scale.x - sRendus) > 1e-6) gR.scale.setScalar(sRendus);
    if (portail) {
      const sPorte = Math.max(1e-4, easeOutCubic(smoothstep(0.775, 0.815, p)));
      if (Math.abs(portail.groupe.scale.x - sPorte) > 1e-6) portail.groupe.scale.setScalar(sPorte);
    }

    // 10. porte de sortie (proximité : champ plat en accent de près) ; ombres douces en dernier
    if (portail && estFn(portail.update)) portail.update(etat);
    if (estFn(ombres.update)) ombres.update();
  }

  // ============================================================ activer / desactiver (§4.10)
  function activer(sens) {
    actif = true;
    const enAvant = !(Number(sens) < 0);
    eclat = 0;
    if (estFn(trait.setEclat)) trait.setEclat(ECLAT_REPOS);
    if (!enAvant || reduit) {
      // retour par l'arrière, ou mouvement réduit : allumage acquis d'emblée
      allumage = 1;
      attenteAllumage = false;
      enAllumage = false;
    } else {
      allumage = 0;
      attenteAllumage = true;
      enAllumage = false;
      trait.setProgression(0);
    }
    spill = 0;
    proprioSpill = null;
    // or[1] : appliquerAmbiance vient de passer ; remis à zéro par sûreté (§0.5 g)
    const L = ctx.rig && Array.isArray(ctx.rig.or) ? ctx.rig.or[1] : null;
    if (L) {
      L.color.set(ROSE_VIF);
      L.distance = 7;
      L.intensity = 0;
    }
    pressePrec = true;                       // l'appui en cours (clic d'un saut) ne compte pas comme un tap
    ecouter();
    // la légende de sortie est posée par update() (p ≥ 0,87 ; 0,89 en portrait)
  }

  function desactiver() {
    actif = false;
    taire();
    retirerAncre();
    selection.montrer(null);
    attenteAllumage = false;
    enAllumage = false;
    spill = 0;
    proprioSpill = null;
    survolPlanche = survolLogos = survolRendus = survolSortie = false;
    if (portail) portail.setSurvol(false);
    poserLevee(IMAGE.z);
    // les lumières du rig appartiennent déjà au chapitre suivant (son activer passe avant) : on n'y touche pas
  }

  // ============================================================ crochets lus par le moteur (local, §0.5 d)
  function debutTrait(out, d = 0) {
    const o = out && out.isVector3 ? out : new THREE.Vector3();
    return trait.pointA(trait.uDe(I_DEBUT) + (+d || 0), o);
  }
  function finTrait(out, d = 0) {
    const o = out && out.isVector3 ? out : new THREE.Vector3();
    return trait.pointA(trait.uDe(I_FIN) - (+d || 0), o);
  }
  function pointeTrait(out) {
    return trait.pointe(out && out.isVector3 ? out : new THREE.Vector3());
  }
  // pointe de la ligne une fois allumée, à la progression p (paysage) : le moteur cadre chaque station avant même le
  // premier passage (zone libre) ; même formule que update(), allumage terminé
  function pointeTraitA(p, out) {
    return trait.pointA(Math.max(uA2, uLigne(p, false)), out && out.isVector3 ? out : new THREE.Vector3());
  }
  function impactEclair(out) {
    return (out && out.isVector3 ? out : new THREE.Vector3()).fromArray(IMPACT);
  }

  // ============================================================ dispose (§4.14)
  function dispose() {
    avatarMonde.dispose();
    if (detruit) return;
    detruit = true;
    actif = false;
    taire();
    retirerAncre();
    for (const r of retraits) { try { r(); } catch (e) { /* rien */ } }
    retraits.length = 0;
    // tampons d'instance : InstancedMesh du chapitre et maillages simples passés en instance unique par le
    // moteur (instancierUniques) ; dispose() n'y émet que l'événement 'dispose', sans toucher aux géométries
    const instances = [];
    groupe.traverse((o) => { if (o.isInstancedMesh && estFn(o.dispose)) instances.push(o); });
    for (const o of instances) { try { o.dispose(); } catch (e) { /* rien */ } }
    try { trait.dispose(); } catch (e) { /* rien */ }
    if (portail) { try { portail.dispose(); } catch (e) { /* rien */ } portail = null; }
    if (emp && estFn(emp.dispose)) { try { emp.dispose(); } catch (e) { /* rien */ } }
    try { selection.dispose(); } catch (e) { /* rien */ }
    try { ombres.dispose(); } catch (e) { /* rien */ }
    for (const m of [ancresBlanches, ancresChoisies, boutons]) { try { m.dispose(); } catch (e) { /* rien */ } }
    for (const x of jetables) { try { x.dispose(); } catch (e) { /* rien */ } }
    jetables.length = 0;
    try { mats.dispose(); } catch (e) { /* rien */ }
    if (groupe.parent) groupe.parent.remove(groupe);
    groupe.clear();
  }

  if (estFn(ombres.update)) ombres.update();

  // ============================================================ API du chapitre (§4.14)
  return {
    groupe,
    ambiance,
    plans: PLANS.map(copierPlan),
    plansPortrait: PLANS_PORTRAIT.map(copierPlan),
    update,
    activer,
    desactiver,
    dispose,
    debutTrait,
    finTrait,
    get ligne() { return trait; },      // OMEGA (18/12) : la flèche du moteur se pose dessus
    pointeTrait,
    pointeTraitA,
    impactEclair,
    portailEntree: { centre: [0, 3.45, 30], normale: [0, 0, -1], accent: ACCENT },
    portailSortie: { centre: [0, 3.45, Z_SORTIE], normale: [0, 0, -1], accent: accentSortie },
  };
}

export default { meta, creer };
