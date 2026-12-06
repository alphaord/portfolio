// =====================================================================================
//  js/chapitres/design.js — Chapitre 04 « Design & 3D » : « L’atelier », sombre rose foncé (lot DES, SPEC_MONDES §4).
//  OMEGA (sombre) : fond et brouillard #8A1552, profondeur #5E0E38, panneaux #2C0619, accents #FF5FB0,
//  textes blancs en Outfit ; le Trait est jaune étincelant (état « etincelant », étincelles et halo).
//  Aucun sol. Derrière la porte rose, la ligne d’or devient un tracé de plume : une arche dessinée comme
//  une vraie Bézier cubique, avec ses poignées et ses carrés d’ancrage. Ensuite une planche d’impression
//  de Trip Ice (format A, traits de coupe, mire de repérage, gamme de contrôle, cartouche, cote) qui porte
//  la seule vraie image ; puis une tournette avec une forme de tour neutre, fil de fer au-dessus de la
//  coupe et pleine en dessous ; la coupe monte au défilement. Un disque de trame au loin, et la porte
//  blanche vers Contact.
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

// ================================================================ meta (§4.1, §1)
export const meta = {
  id: 'design', index: 4, numero: '04', nom: 'Design & 3D', libelle: 'DESIGN & 3D', lettre: '',
  hauteurVh: 280, stations: [0.20, 0.45, 0.70], contenu: [0.13, 0.86], raccord: null, decalageCadre: 0.12,
  accent: '#8A1552', fond: '#8A1552',
  // OMEGA (06/12) : sujets de chaque station (noms de maillages) ; le moteur les garde hors du texte et dans l'écran.
  // k0 : aucun (titre du monde ; la planche y est la station suivante, vue de loin)
  // k2 : une boîte fixe de la tournette (design-tournette-zone), pas le vase ni le plateau qui tournent
  sujetsStations: [null, ['design-planche-carton'], ['design-tournette-zone']],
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
const ENCRE = '#121418';                  // encre sombre : seulement sur surface claire (graduations du plateau)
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
const COTES = ['gauche', 'droite', 'gauche'];   // côté du texte par station (§4.1)
// Hauteur et poses du pli (§0.5 e) : calculées depuis H, jamais écrites en dur
const H_VH = 1.35 * meta.hauteurVh;       // 378 vh
const P_ARRIVEE = 27 / H_VH;              // 0,071429 : pose d'arrivée tenue jusqu'ici
const P_ARRIVEE_VOL = 45 / H_VH;          // 0,119048 : fin du vol d'arrivée
const P_SORTIE_VOL = 1 - 45 / H_VH;       // 0,880952 : début du vol de sortie
const P_SORTIE = 1 - 27 / H_VH;           // 0,928571 : pose de départ du pli
const Z_SORTIE = -58;                     // plan de la porte de sortie (§4.8)
const DUREE_ALLUMAGE = 0.6;               // s (§0.5 d)
const DUREE_ECLAT = 0.4;                  // s
// Ressort de la carte image au survol : « k 60, c 11 » ; anim.ressort prend le rapport d'amortissement
// c / (2√k), comme le ressort des panneaux de code.js (§0.5 b)
const AMORTISSEMENT_PLANCHE = 11 / (2 * Math.sqrt(60));

// ================================================================ ligne d'or : le tracé de plume (§4.3)

// Polyligne dense : départ A0, puis pour chaque segment n échantillons à t = k/n, k = 1..n
// (L : interpolation linéaire, C : Bézier cubique P0·P1·P2·P3). 420 points, longueur 104,04 m.
const SEGMENTS = [
  { type: 'L', p: [[0, 2.25, 30], [0, 2.25, 22]], n: 32 },                                // → 32 début
  { type: 'C', p: [[0, 2.25, 22], [0, 2.25, 19], [0, 1, 18], [0, 1, 15]], n: 29 },        // → 61 A2
  { type: 'C', p: [[0, 1, 15], [0, 1, 11.5], [0.1, 1, 5], [0, 2.2, 5]], n: 42 },          // → 103 F1
  { type: 'C', p: [[0, 2.2, 5], [-0.4, 7.0, 5], [4.0, 7.0, 5], [3.6, 2.2, 5]], n: 36 },   // → 139 F2 (l'arche)
  { type: 'C', p: [[3.6, 2.2, 5], [3.5, 1, 5], [3.6, 1, 0], [3.6, 1, -3]], n: 34 },       // → 173 A4
  { type: 'C', p: [[3.6, 1, -3], [3.6, 1, -9], [-4.2, 1, -18], [-4.2, 1, -24]], n: 91 },  // → 264 A5
  { type: 'C', p: [[-4.2, 1, -24], [-4.2, 1, -32], [0, 1, -40], [0, 1, -48]], n: 98 },    // → 362 A6
  { type: 'C', p: [[0, 1, -48], [0, 1, -49.6], [0, 2.25, -50.4], [0, 2.25, -52]], n: 17 },// → 379 A7
  { type: 'L', p: [[0, 2.25, -52], [0, 2.25, -54]], n: 8 },                               // → 387 fin
  { type: 'L', p: [[0, 2.25, -54], [0, 2.25, -62]], n: 32 },                              // → 419 (derrière le champ)
];
const I_DEBUT = 32, I_FIN = 387;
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
  { nom: 'A6', i: 362, position: [0, 1.0, -48], choisie: false },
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

// ================================================================ tournette (§4.6)

const TOUR = {
  centre: [6.4, 0, -33.0],
  plateau: { rayon: 1.6, hauteur: 0.08, y: 0.96 },
  bande: { rayon: 1.605, hauteur: 0.03, y: 0.985 },
  graduations: { y: 1.003, r0: 1.42, r0Long: 1.30, r1: 1.54 },
  vaseY: 1.0,
  boucle: { tube: 0.02 },
  proxy: { rayon: 1.65, hauteur: 3.1, y: 2.46 },
};
const OMBRE_TOUR = { x: 6.4, z: -33.0, h: 0.92, rx: 3.6, rz: 3.6, k: 0.22 };
// Profil de tour neutre (13 points, 12 rangées, 3,0 m) : forme de démonstration, attribuée à personne
const PROFIL = [[0, 0], [0.60, 0], [0.70, 0.075], [0.85, 0.40], [1.00, 0.85], [1.025, 1.20], [0.95, 1.50],
  [0.75, 1.85], [0.55, 2.15], [0.43, 2.40], [0.41, 2.62], [0.48, 2.86], [0.575, 3.00]];
const RANGEES = PROFIL.length - 1;        // 12
// Annotation fixe, tournée vers la caméra de k2 : d (vers la caméra), rt (à droite)
const D_TOUR = [-0.72500, 0, 0.68875], RT_TOUR = [0.68875, 0, 0.72500];
const COTE_TOUR = { base: [5.0225, 0.62, -31.6914], demi: 1.6, tic: 0.08 };
const LIBELLE_TOUR = { largeur: 3.2, hauteur: 0.20, position: [5.0225, 0.36, -31.6914], ry: -0.8110 };
const ROTATION = { lente: 0.30, survol: 1.2, lambda: 3, lambdaTactile: 1.2, coup: 1.4, max: 2.0 };

// ================================================================ disque de trame, sortie, lumière

const TRAME = { taille: 100, position: [0, 26, -210], opacite: 0.45, pas: 9, toile: 512 };
const ANCRE_SORTIE = [-1.98, 0.475, Z_SORTIE];
// Lumière d'accent or[1] (§4.10) : la sortie survolée d'abord, puis la station proche
const SPILLS = {
  sortie: { couleur: '#DDE3EA', intensite: 3.0, distance: 6, position: [0, 3.45, -56], lambda: 8 },
  planche: { couleur: ROSE_VIF, intensite: 1.6, distance: 7, position: [-8.2062, 4.25, -6.7644], lambda: 6 },
  tour: { couleur: ROSE_VIF, intensite: 2.0, distance: 6, position: [4.805, 2.6, -31.4848], lambda: 6 },
};
const FENETRE_SPILL = 0.06;

// ================================================================ caméra (§4.9)

const PLANS = [
  { p: 0, position: [0, 3.45, 26], cible: [0, 3.45, 2], fov: 34 },
  { p: P_ARRIVEE, position: [0, 3.45, 26], cible: [0, 3.45, 2], fov: 34 },                   // pose d'arrivée du pli
  { p: P_ARRIVEE_VOL, position: [0.1, 3.55, 24.5], cible: [0.3, 3.3, 3.0], fov: 34 },
  { p: 0.20, position: [0.3, 4.0, 20.0], cible: [1.3, 3.4, 4.0], fov: 34 },                  // k0 · texte à gauche
  { p: 0.325, position: [-1.2, 3.6, 8.0], cible: [-7.0, 3.2, -8.0], fov: 34 },
  { p: 0.45, position: [-3.2318, 3.72, 1.2192], cible: [-8.8963, 3.72, -8.6739], fov: 34 },  // k1 · texte à droite
  { p: 0.575, position: [1.0, 3.5, -16.0], cible: [6.0, 2.6, -30.0], fov: 34 },
  { p: 0.70, position: [-1.6, 3.4, -25.4], cible: [6.4, 2.0, -33.0], fov: 34 },              // k2 · texte à gauche
  { p: 0.80, position: [0.4, 3.45, -38.0], cible: [0, 3.45, -62.0], fov: 34 },
  { p: P_SORTIE_VOL, position: [0, 3.45, -46], cible: [0, 3.45, -70], fov: 34 },             // 12 m avant la sortie
  { p: P_SORTIE, position: [0, 3.45, -50], cible: [0, 3.45, -74], fov: 34 },                 // pose de départ du pli
  { p: 1, position: [0, 3.45, -50.5], cible: [0, 3.45, -74.5], fov: 34 },
];
// Portrait : texte dans une feuille basse de 40vh, sujets dans les 55 % du haut ; le reste comme en paysage
// OMEGA (04/12) : k1 et k2 recomposés pour que la ligne jaune entre dans l'image étroite sans sacrifier le sujet :
// k1 recule face à la planche (la pointe, au loin à droite, file derrière elle) ; k2 se place devant la tournette,
// dans l'axe de la sortie (la pointe au loin en haut à gauche). Pointe tenue par RYTHME_PORTRAIT.
const RETOUCHES_PORTRAIT = [
  { p: 0.20, position: [1.6, 4.9, 20.5], cible: [1.7, 0.6, 5.0] },
  { p: 0.325, position: [-3.0, 4.5, 14.0], cible: [-5.8, 2.2, -8.0] },   // en route : la planche à gauche, la pointe à droite
  { p: 0.45, position: [-8.0, 4.5, 7.0], cible: [-8.33, 1.25, -9.0] },
  { p: 0.70, position: [6.0, 2.5, -25.0], cible: [6.06, 0.7, -33.36] },
];
// Portrait, après k0 : p → mètres le long du tracé (L = 104,04 ; A4 à 42,8 ; null : fin du tracé)
const RYTHME_PORTRAIT = [[0.20, 42.8], [0.325, 56.0], [0.45, 64.0], [0.575, 80.0], [0.70, 97.5], [0.80, 100.6], [0.90, null]];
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
  // OMEGA (sombre) : matEncre garde son nom mais trace en blanc (repères d'impression sur le rose foncé) ;
  // seules les graduations, posées sur le plateau blanc, restent à l'encre sombre.
  const matEncre = garder(new THREE.LineBasicMaterial({ color: REPERE, transparent: true, opacity: 0.8 }));
  const matCote = garder(new THREE.LineBasicMaterial({ color: ROSE_CLAIR, transparent: true, opacity: 0.95 }));
  const matFil = garder(new THREE.LineBasicMaterial({ color: ROSE_CLAIR, transparent: true, opacity: 0.85, depthWrite: false }));
  const matGrad = garder(new THREE.LineBasicMaterial({ color: ENCRE, transparent: true, opacity: 0.5 }));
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
  // portrait : départ exactement sur A4 (raccord avec la montée de k0), fin du tracé pour null
  const sPortrait = pchip(RYTHME_PORTRAIT.map((k) => k[0]),
    RYTHME_PORTRAIT.map((k, i) => (i === 0 ? uA4 * trait.longueur : k[1] == null ? trait.longueur : k[1])));
  // progression de la ligne pilotée par p (hors allumage) : jusqu'à A2, puis l'arche jusqu'à k0, puis le défilement
  function uLigne(p, portrait) {
    return p < P_ARRIVEE_VOL ? 0
      : p <= STATIONS[0] ? uA2 + (uA4 - uA2) * smoothstep(P_ARRIVEE_VOL, STATIONS[0], p)
        : portrait ? uA4 + (clamp(sPortrait(p) / trait.longueur, uA4, 1) - uA4) * smoothstep(STATIONS[0], STATIONS[0] + 0.04, p)
          : uA4 + (1 - uA4) * smoothstep(STATIONS[0], 0.90, p);
  }
  const uAncres = ANCRES.map((a) => trait.uDe(a.i));

  // ancres : cubes blancs (A2, A4, A5, A6) et cubes rose vif « sélectionnés » (F1, F2), sans instanceColor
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
  // lignes de plume : 6 contours d'ancre (12 arêtes) + 2 poignées = 74 segments, 148 sommets
  const posPlume = new Float32Array(148 * 3);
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

  // atlas des libellés : rangée 0 = planche, rangée 1 = tournette
  // tags : « Logo · Déclinaisons · … » (chaîne) ; une liste est jointe par « · » ; repli : le type
  const tagsPlanche = projet && Array.isArray(projet.tags)
    ? projet.tags.map(chaine).filter(Boolean).join(' · ')
    : (projet ? chaine(projet.tags) : '');
  const libellePlanche = projet ? (tagsPlanche || chaine(projet.type)).toUpperCase() : '';
  const RANGEES_ATLAS = ['', 'FIL DE FER · SOLIDE'];
  if (projet) {
    // cote : la largeur de la planche ; les bras bas des traits de coupe servent de lignes de rappel
    const cy = COTE_PLANCHE.y, cx = COTE_PLANCHE.x, t = COTE_PLANCHE.tic;
    segCotes.push(dansPlanche(-cx, cy), dansPlanche(cx, cy));
    segCotes.push(dansPlanche(-cx - t, cy - t), dansPlanche(-cx + t, cy + t));
    segCotes.push(dansPlanche(cx - t, cy - t), dansPlanche(cx + t, cy + t));
    if (libellePlanche) {
      RANGEES_ATLAS[0] = libellePlanche;
      const e = 1 / 128;
      quadsLibelles.push({
        matrice: mP.clone().multiply(new THREE.Matrix4().makeTranslation(0, LIBELLE_PLANCHE.y, LIBELLE_PLANCHE.z)),
        largeur: LIBELLE_PLANCHE.largeur, hauteur: LIBELLE_PLANCHE.hauteur, uv: [0, 0.5 + e, 1, 1 - e],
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

  // ============================================================ 4. la tournette (k2) : « fil de fer · solide » (§4.6)
  const S = basse ? 20 : 32;
  const gT = new THREE.Group();
  gT.name = 'design-tournette';
  gT.position.fromArray(TOUR.centre);
  groupe.add(gT);
  const tour = new THREE.Group();
  tour.name = 'design-tournette-tour';
  gT.add(tour);
  const vase = new THREE.Group();
  vase.name = 'design-tournette-forme';
  vase.position.y = TOUR.vaseY;
  tour.add(vase);

  // plateau blanc et bande rose vif (objets clairs : ils se détachent du rose foncé)
  const nPlateau = basse ? 40 : 64;
  const plateau = new THREE.Mesh(garder(new THREE.CylinderGeometry(TOUR.plateau.rayon, TOUR.plateau.rayon, TOUR.plateau.hauteur, nPlateau)), mats.blanc);
  plateau.name = 'design-plateau';
  plateau.position.y = TOUR.plateau.y;
  plateau.raycast = rien;
  tour.add(plateau);
  const bande = new THREE.Mesh(garder(new THREE.CylinderGeometry(TOUR.bande.rayon, TOUR.bande.rayon, TOUR.bande.hauteur, nPlateau, 1, true)), matAccent);
  bande.name = 'design-plateau-bande';
  bande.position.y = TOUR.bande.y;
  bande.raycast = rien;
  tour.add(bande);

  // graduations : tous les 5° (basse 10°), plus longues tous les 45°
  {
    const n = basse ? 36 : 72, pas = 360 / n, gr = TOUR.graduations;
    const pts = [];
    for (let k = 0; k < n; k++) {
      const deg = k * pas, a = (deg * Math.PI) / 180;
      const r0 = deg % 45 === 0 ? gr.r0Long : gr.r0;
      pts.push(new THREE.Vector3(r0 * Math.sin(a), gr.y, r0 * Math.cos(a)), new THREE.Vector3(gr.r1 * Math.sin(a), gr.y, gr.r1 * Math.cos(a)));
    }
    const graduations = new THREE.LineSegments(garder(new THREE.BufferGeometry().setFromPoints(pts)), matGrad);
    graduations.name = 'design-graduations';
    graduations.raycast = rien;
    tour.add(graduations);
  }

  // moitié pleine : LatheGeometry, index réordonné par rangées (drawRange = toutes les rangées sous la coupe)
  const geoArgile = garder(new THREE.LatheGeometry(PROFIL.map(([r, y]) => new THREE.Vector2(r, y)), S));
  {
    const src = geoArgile.index ? geoArgile.index.array : null;
    if (src && src.length === S * RANGEES * 6) {
      // r160 : la cellule (segment i, rangée j) est à ((i·12) + j)·6 ; la rangée j prend les 6·S indices des S segments
      const dst = new Uint16Array(src.length);
      for (let j = 0; j < RANGEES; j++) {
        for (let i = 0; i < S; i++) {
          const a = ((i * RANGEES) + j) * 6, b = ((j * S) + i) * 6;
          for (let q = 0; q < 6; q++) dst[b + q] = src[a + q];
        }
      }
      geoArgile.setIndex(new THREE.BufferAttribute(dst, 1));
    } else {
      console.warn('[design] tour : index inattendu, coupe approximative.');
    }
  }
  const argile = new THREE.Mesh(geoArgile, mats.blanc);
  argile.name = 'design-forme-pleine';
  argile.raycast = rien;
  vase.add(argile);

  // couvercle de coupe et boucle rose vif (posés à r_c, y_c)
  const couvercle = new THREE.Mesh(garder(new THREE.CircleGeometry(1, S)), mats.blanc);
  couvercle.name = 'design-coupe';
  couvercle.rotation.x = -Math.PI / 2;
  couvercle.raycast = rien;
  vase.add(couvercle);
  const boucle = new THREE.Mesh(garder(new THREE.TorusGeometry(1, TOUR.boucle.tube, 6, basse ? 40 : 64)), matAccent);
  boucle.name = 'design-coupe-boucle';
  boucle.rotation.x = Math.PI / 2;
  boucle.raycast = rien;
  vase.add(boucle);

  // moitié fil de fer : non indexée, bloc j = S méridiens du point j au point j+1, puis l'anneau j+1
  const geoFil = garder(new THREE.BufferGeometry());
  {
    const pos = new Float32Array(RANGEES * 4 * S * 3);
    let o = 0;
    const pousser = (r, y, a) => { pos[o++] = r * Math.sin(a); pos[o++] = y; pos[o++] = r * Math.cos(a); };
    for (let j = 0; j < RANGEES; j++) {
      const [r0, y0] = PROFIL[j], [r1, y1] = PROFIL[j + 1];
      for (let i = 0; i < S; i++) {
        const a = (i / S) * DEUX_PI;
        pousser(r0, y0, a); pousser(r1, y1, a);
      }
      for (let i = 0; i < S; i++) {
        pousser(r1, y1, (i / S) * DEUX_PI); pousser(r1, y1, ((i + 1) / S) * DEUX_PI);
      }
    }
    geoFil.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geoFil.computeBoundingSphere();
  }
  const fil = new THREE.LineSegments(geoFil, matFil);
  fil.name = 'design-forme-fil';
  fil.raycast = rien;
  vase.add(fil);

  // coupe pilotée par le défilement (gardée en mouvement réduit)
  let iCPrec = -1;
  function poserCoupe(iC) {
    if (iC === iCPrec) return;
    iCPrec = iC;
    geoArgile.setDrawRange(0, 6 * S * iC);
    geoFil.setDrawRange(4 * S * iC, 4 * S * (RANGEES - iC));
    argile.visible = iC > 0;
    fil.visible = iC < RANGEES;
    const [rc, yc] = PROFIL[iC];
    couvercle.visible = boucle.visible = iC > 0 && iC < RANGEES;
    couvercle.position.y = yc + 0.002;
    couvercle.scale.set(Math.max(1e-4, rc), Math.max(1e-4, rc), 1);
    boucle.position.y = yc;
    boucle.scale.set(Math.max(1e-4, rc), Math.max(1e-4, rc), 1);
  }
  poserCoupe(0);

  // mandataire de survol et de clic (dans gT : il ne tourne pas)
  const proxyTour = new THREE.Mesh(garder(new THREE.CylinderGeometry(TOUR.proxy.rayon, TOUR.proxy.rayon, TOUR.proxy.hauteur, 12)), matInvisible);
  proxyTour.name = 'design-tournette-mandataire';
  proxyTour.position.y = TOUR.proxy.y;
  gT.add(proxyTour);
  // zone du moteur (sujet de k2) : boîte fixe de la tournette, tournée face à la caméra de k2 comme son libellé (vue
  // par la diagonale, la boîte d'un cylindre paraît 40 % plus large) ; jamais dessinée ni visée
  const zoneTour = new THREE.Mesh(garder(new THREE.BoxGeometry(2 * TOUR.proxy.rayon, TOUR.proxy.hauteur, 2 * TOUR.proxy.rayon)), matInvisible);
  zoneTour.name = 'design-tournette-zone';
  zoneTour.position.y = TOUR.proxy.y;
  zoneTour.rotation.y = LIBELLE_TOUR.ry;
  zoneTour.visible = false;
  zoneTour.raycast = rien;
  zoneTour.userData.sansInstance = true;
  gT.add(zoneTour);
  ombres.ajouter(OMBRE_TOUR);

  // annotation fixe : cote du diamètre du plateau, tics à 45°, libellé « FIL DE FER · SOLIDE »
  {
    const B = COTE_TOUR.base, h = COTE_TOUR.demi, t = COTE_TOUR.tic;
    const E0 = [B[0] - RT_TOUR[0] * h, B[1], B[2] - RT_TOUR[2] * h];
    const E1 = [B[0] + RT_TOUR[0] * h, B[1], B[2] + RT_TOUR[2] * h];
    segCotes.push(new THREE.Vector3().fromArray(E0), new THREE.Vector3().fromArray(E1));
    for (const E of [E0, E1]) {
      segCotes.push(
        new THREE.Vector3(E[0] - RT_TOUR[0] * t, E[1] - t, E[2] - RT_TOUR[2] * t),
        new THREE.Vector3(E[0] + RT_TOUR[0] * t, E[1] + t, E[2] + RT_TOUR[2] * t),
      );
    }
    const e = 1 / 128;
    quadsLibelles.push({
      matrice: new THREE.Matrix4().compose(
        new THREE.Vector3().fromArray(LIBELLE_TOUR.position),
        new THREE.Quaternion().setFromAxisAngle(AXE_Y, LIBELLE_TOUR.ry), UN,
      ),
      largeur: LIBELLE_TOUR.largeur, hauteur: LIBELLE_TOUR.hauteur, uv: [0, e, 1, 0.5 - e],
    });
  }

  // rotation : lente en continu, plus vive au survol, glisser au bureau, coup de pouce au toucher
  // vitesseTour (rad/s) ; angle = angleAuto (rotation continue) + angleGlisse (glisser au bureau)
  let survolTour = false;
  let vitesseTour = reduit ? 0 : ROTATION.lente, angleAuto = 0, angleBase = 0, angleGlisse = 0;
  const optsTour = {
    libelle: 'Faire tourner',
    survol(on) { survolTour = !!on; },
    clic: () => {
      if (tactile && !reduit) vitesseTour = Math.min(ROTATION.max, vitesseTour + ROTATION.coup);
      aller({ chapitre: 'design', station: 2 });
    },
  };
  if (!tactile) {
    // glisser (bureau seulement) : dx en coordonnées normalisées de l'écran, un écran entier = un tour
    optsTour.glisser = ({ dx, fin } = {}) => {
      const a = (Number(dx) || 0) * Math.PI;
      if (fin) { angleBase += a; angleGlisse = angleBase; } else angleGlisse = angleBase + a;
    };
  }
  enregistrer(proxyTour, optsTour);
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

  // libellés (un atlas 1024 × 128, un appel de dessin)
  const tlAtlas = creerToile(basse ? 512 : 1024, basse ? 64 : 128, 1024, 128);
  const OPTS_ATLAS = { W: 1024, H: 128, rangees: 2, couleur: TEXTE_BLANC, px: 40 };   // OMEGA (sombre) : libellés blancs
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
  apresPolice(SPEC_TITRE, redessinerFace);
  apresPolice(SPEC_MONO, () => { redessinerFace(); redessinerAtlas(); });

  // traits de coupe et mire (blancs), cotes (rose clair)
  const lignesEncre = new THREE.LineSegments(garder(new THREE.BufferGeometry().setFromPoints(segEncre)), matEncre);
  lignesEncre.name = 'design-lignes-encre';
  lignesEncre.raycast = rien;
  groupe.add(lignesEncre);
  const lignesCotes = new THREE.LineSegments(garder(new THREE.BufferGeometry().setFromPoints(segCotes)), matCote);
  lignesCotes.name = 'design-lignes-cotes';
  lignesCotes.raycast = rien;
  groupe.add(lignesCotes);

  // crochets « éditeur » (survol de la tournette ou de l'arche, bureau seulement)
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
  function update(etat) {
    if (!etat) return;
    const dt = clamp(Number(etat.dt) || 0, 0, 0.05);
    const t = Number(etat.t) || 0;
    const p = clamp(Number(etat.p) || 0, 0, 1);
    const masque = Number.isFinite(+etat.masque) ? +etat.masque : 0;
    const souris = etat.souris || null;
    pressePrec = !!(souris && souris.presse);  // aucun appui propre au chapitre : clics et taps passent par ctx.interactif

    // 1. légende « Suivant · 05 Contact » : seulement une fois la caméra face à la sortie
    const seuilAncre = typeof window !== 'undefined' && window.innerWidth < window.innerHeight ? 0.88 : 0.86;
    if (actif && p >= seuilAncre) poserAncre(); else retirerAncre();

    // 2. côté du texte → décalage de cadre (relu par le moteur)
    ambiance.decalageCadre = (p < CONTENU[0] || p > CONTENU[1]) ? 0 : (COTES[stationProche(p)] === 'gauche' ? DECALAGE : -DECALAGE);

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
        else if (Math.abs(p - STATIONS[1]) < FENETRE_SPILL) voulu = 'planche';
        else if (Math.abs(p - STATIONS[2]) < FENETRE_SPILL) voulu = 'tour';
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
    if (survolPermis && survolTour) selection.montrer(proxyTour, '');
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
    const apparition = smoothstep(0.26, 0.34, p);
    if (Math.abs(matFace.opacity - apparition) > 1e-3) {
      matFace.opacity = apparition;
      if (matImage) matImage.opacity = apparition;
    }

    // 8. tournette : rotation, glisser, coupe
    if (reduit) {
      vitesseTour = 0;
      angleAuto = 0;
    } else {
      const cibleVitesse = survolPermis && survolTour ? ROTATION.survol : ROTATION.lente;
      vitesseTour = damp(vitesseTour, cibleVitesse, tactile ? ROTATION.lambdaTactile : ROTATION.lambda, dt);
      angleAuto = (angleAuto + vitesseTour * dt) % DEUX_PI;
    }
    tour.rotation.y = angleAuto + angleGlisse;
    poserCoupe(Math.round(RANGEES * smoothstep(0.60, 0.80, p)));   // 6 à k2 : coupe à mi-hauteur

    // 9. disque de trame : effacé autour de k1 (il serait derrière la colonne de texte de droite)
    const op = TRAME.opacite * (1 - smoothstep(0.30, 0.36, p) + smoothstep(0.56, 0.66, p));
    matTrame.opacity = op;
    disque.visible = op > 0.002;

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
    // la légende de sortie est posée par update() (p ≥ 0,86 ; 0,88 en portrait)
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
    survolPlanche = survolTour = survolSortie = false;
    if (portail) portail.setSurvol(false);
    poserLevee(IMAGE.z);
    vitesseTour = reduit ? 0 : ROTATION.lente;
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
    pointeTrait,
    pointeTraitA,
    impactEclair,
    portailEntree: { centre: [0, 3.45, 30], normale: [0, 0, -1], accent: ACCENT },
    portailSortie: { centre: [0, 3.45, Z_SORTIE], normale: [0, 0, -1], accent: accentSortie },
  };
}

export default { meta, creer };
