// =====================================================================================
//  js/chapitres/video.js — Chapitre 03 « Vidéo & chaîne » : « La salle de montage » (lot VID, SPEC_MONDES §3).
//  OMEGA (sombre) : monde rouge foncé saturé (fond et brouillard #7A0B12, zones profondes #4A060B, panneaux #2A0407),
//  accents et tête de lecture #FF3B30, textes et chiffres blancs, police Outfit partout. Aucun sol, des ombres douces.
//  Trois stations, texte à gauche / droite / gauche (comme Code) :
//   - k0 : deux cartes de format (YouTube 16:9, TikTok 9:16) avec leurs chiffres vrais posés en « bas de cadre »,
//     repères de zone titre, lignes de cote, et un prisme ▶ rouge qui flotte au-dessus ;
//   - k1 : une frise de montage à trois pistes (V2 HABILLAGE, V1 MONTAGE, A1 RYTHME) qui s'assemble au
//     défilement ; la ligne d'or devient sa règle et la tête de lecture rouge se tient sur la pointe ;
//   - k2 : un banc de trois moniteurs 16:9 (1 + 2) aux emplacements vides « Miniature à venir », barres de
//     progression rouges qui se remplissent au défilement ;
//   puis le seuil de sortie vers 04 Design & 3D.
//  Contrat figé : SPEC_V3 §9.0 / SPEC_MONDES §0.3 (meta, creer(ctx) → membres du §3.13). Tout est construit en
//  coordonnées locales dans `groupe` (mètres, y vers le haut, le visiteur avance vers −z).
//  Programmes : aucun nouveau (MeshStandard instancié du kit, MeshBasic + carte TOUJOURS transparent, LineBasic
//  transparent, ombres du kit, seuil, Trait). Jamais de chiffre calculé ni de capture inventée.
// =====================================================================================

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp, damp, smoothstep, easeOutCubic, ressort } from '../util/anim.js';
import { creerTrait } from '../util/trait.js';
import { MONDES, ambianceStudio, creerMateriaux, creerOmbres, creerEmplacement } from '../util/studio.js';
import { creerPortail } from '../util/portail.js';

// ================================================================ constantes générales

const DEUX_PI = Math.PI * 2;
// OMEGA (sombre) : charte « mode sombre » du 02/12. Jamais de rouge-brun boueux : les rouges restent saturés,
// les textes sont blancs (ou rose très clair pour les libellés), les filets blancs translucides.
const ACCENT = '#FF3B30';                 // rouge vif Vidéo : tête de lecture, aplats, repères, éclair
const ROUGE_TEXTE = '#FF9C94';            // libellés en capitales (texte du monde, lisible sur panneau sombre)
const TEXTE = '#FFFFFF';                  // textes et chiffres
const TEXTE_2 = '#F2CDC9';                // texte secondaire (noms de pistes, règle), rose très clair
const FOND_VIDEO = '#7A0B12';             // fond, brouillard et arrière-plan (= MONDES.video.fond)
const PROFOND = '#4A060B';                // zones plus profondes : couloirs, boîtes, tranches des panneaux
const PANNEAU = '#2A0407';                // panneaux (faces des cartes, de la frise et des moniteurs)
const FOND_EMPLACEMENT = '#1A0306';       // cadre sombre des vignettes « Miniature à venir »
const FILET_EMPLACEMENT = '#FFD9D6';      // filet clair (tireté) des vignettes vides
const TEINTE_OMBRE = '#1A0205';           // ombres : rouge très sombre (jamais de brun)
const ROSE_CROIX = '#FF8A80';             // croix centrale et halo d'éclair (= MONDES.video.clair)
const FILET_CLAIR = 'rgba(255,255,255,0.16)';
const COULOIR = PROFOND;
const PISTE_LECTURE = 'rgba(255,255,255,0.18)';
const TIC_REGLE = 'rgba(255,255,255,0.40)';
const BORD_ROUGE = 'rgba(255,59,48,0.55)';
const LIGNE_COTE = '#FFFFFF';             // lignes de cote : elles flottent sur le fond rouge, donc blanches
const ACCENT_SUIVANT = '#8A1552';         // Design & 3D : champ de sortie (repli si MONDES manque, §0.5 f)
const ROSE_SORTIE = '#FF5FB0';            // OMEGA (sombre) : reflet au survol de la sortie = rose vif de Design
                                          // (l'accent #8A1552, très sombre, n'éclairerait presque pas)
const DECALAGE = 0.10;                    // décalage de cadre aux stations (§3.1)
const STATIONS = [0.22, 0.46, 0.69];
const COTES = ['gauche', 'droite', 'gauche'];   // côté du texte par station (§1)
const CADRE_TEXTE = [0.145, 0.765];       // hors de cette plage, décalage nul (§3.1)
const Z_SORTIE = -60;                     // plan du seuil de sortie (§3.7)
const DUREE_ALLUMAGE = 0.6;               // s (§3.6)
const DUREE_ECLAT = 0.4;                  // s : décroissance de l'éclat après une frappe (§3.7)
const SEUIL_ANCRE = 0.86;                 // légende « Suivant · 04 Design & 3D » posée à partir de p 0,86 (§3.7)
// Vus depuis k0, le banc et la sortie sont derrière la carte A (§3.12). Le moteur ne lance le rayon que contre les
// objets inscrits : une carte sans lien ne les arrêterait pas (survol « Voir la sélection » ou « Entrer · Design &
// 3D » sur la carte, clic qui saute ailleurs). Balayage Python des plans (paysage et portrait ; seule la position de
// la caméra en décide) : banc couvert de p 0 à 0,288, sortie de 0,107 à 0,270. Ils ne sont inscrits qu'en dehors.
const FIN_CARTE_A = 0.30;

// Relations du pli (§0.5 e) : H = 1,35 · hauteurVh ; les valeurs de p sont calculées, jamais écrites en dur
const H_VH = 270 * 1.35;
const P_ARR = 27 / H_VH;                  // pose d'arrivée du pli (u = 1), tenue à plat
const P_BL0 = 45 / H_VH;                  // fin du fondu d'arrivée
const P_BL1 = 1 - 45 / H_VH;              // début du fondu de sortie
const P_EXI = 1 - 27 / H_VH;              // pose de départ du pli (u = 0)

// Reflet d'accent or[1] (§3.1) : par station, devant le sujet ; survol de la sortie : rose Design
const SPILL = { intensite: 2.0, distance: 7, fenetre: 0.06, lambda: 6, sortie: 3.0, lambdaSortie: 8, retour: 0.002 };
const SPILL_STATIONS = [[3.400, 4.400, 10.990], [-7.586, 2.800, -10.586], [6.586, 4.700, -32.586]];
const SPILL_SORTIE = [0, 3.45, -58];

// ================================================================ meta (§3.1, §1)
export const meta = {
  id: 'video', index: 3, numero: '03', nom: 'Vidéo & chaîne', libelle: 'VIDÉO & CHAÎNE', lettre: '',
  hauteurVh: 270, stations: [0.22, 0.46, 0.69], contenu: [0.145, 0.745], raccord: null, decalageCadre: 0.10,
  accent: '#7A0B12', fond: '#7A0B12',     // OMEGA (sombre) : signature du monde = MONDES.video (masques, portail)
};

// ================================================================ scène (coordonnées locales)

// Ligne d'or (§3.6) : segments à 0°, 45° et 90° en plan ; 1 = début, 14 = fin, 15 = caché derrière le champ
const POINTS_TRAIT = [
  [0, 2.25, 30], [0, 2.25, 22], [0, 2.25, 19], [0, 1.0, 16], [0, 1.0, 6],
  [-13.429, 1.0, -7.429], [-10.541, 1.0, -10.317], [-6.596, 1.0, -14.263], [10.005, 1.0, -30.864],
  [9.061, 1.0, -31.808], [5.808, 1.0, -35.061], [0, 1.0, -40.869], [0, 1.0, -50],
  [0, 2.25, -53], [0, 2.25, -56], [0, 2.25, -64],
];
const I_DEBUT = 1, I_FIN = 14;
const I_ALLUMAGE = 4;                     // cible de l'allumage (0, 1, 6)
const I_REGLE = [6, 7];                   // R0 → R1 : la règle de la frise
const IMPACT = [0, 1.0, 14];              // point d'impact de l'éclair d'arrivée (§3.7)
const ANCRE_SORTIE = [-1.98, 0.475, Z_SORTIE];
// U(p) (§3.6) : linéaire par morceaux en s = U·L ; les s sont relus sur le Trait (uDe · longueur)
const P_U = [P_ARR, P_BL0, 0.22, 0.39, 0.46, 0.53, 0.63, 0.69, 0.75, P_BL1, P_EXI];

// Repères des trois groupes (§3.2) : rotation.y = r ; x′ = (cos r, 0, −sin r), normale = (sin r, 0, cos r)
const G0 = { origine: [3.6, 3.6, 9.0], ry: -0.10 };            // cartes de format (k0)
const G1 = { origine: [-9.0, 2.45, -12.0], ry: Math.PI / 4 };  // frise de montage (k1)
const G2 = { origine: [8.0, 4.2, -34.0], ry: -Math.PI / 4 };   // banc de moniteurs (k2)

// ---------------------------------------------------------------- k0 : cartes de format (§3.3)
const EPAISSEUR_CARTE = 0.06;             // face avant à z′ +0,03
const Z_FACE_CARTE = 0.031;
const CARTES = [
  { nom: 'YouTube', largeur: 3.84, hauteur: 2.16, x: -1.02, toile: [1024, 576], croix: [1.92, 1.08],
    tiers: [{ gauche: 0.22, cle: 'youtubeAbonnes', libelle: 'ABONNÉS YOUTUBE' }, { gauche: 1.62, cle: 'youtubeVues', libelle: 'VUES YOUTUBE' }],
    haut: 1.30, lien: 'youtube', libelleLien: 'Ouvrir la chaîne YouTube' },
  { nom: 'TikTok', largeur: 1.62, hauteur: 2.88, x: 2.13, toile: [576, 1024], croix: [0.81, 1.44],
    tiers: [{ gauche: 0.16, cle: 'tiktokAbonnes', libelle: 'ABONNÉS TIKTOK' }],
    haut: 2.00, lien: 'tiktok', libelleLien: 'Ouvrir le compte TikTok' },
];
// Bas de cadre (« habillage ») : boîte, bande, chiffre et libellé (mètres depuis le coin haut-gauche de la boîte)
const TIERS = { l: 1.30, h: 0.62, r: 0.04, bande: 0.035, retrait: 0.115, ligneChiffre: 0.38, ligneLibelle: 0.53,
  pxLibelle: 0.075, chiffreMax: 0.32, largeurChiffre: 1.125 };
const REPERES = { retrait: 0.10, bras: 0.12, trait: 0.012, croix: 0.06, traitCroix: 0.008 };
const NOM_SECOURS = { px: 0.30, ligne: 0.58 };
// Prisme ▶ (primitive du monde) : flotte, ne tourne pas
const PRISME = { rayon: 0.42, epaisseur: 0.22, position: [1.11, 2.05, 0.30], bob: 0.10, periode: 6 };
const OMBRE_CARTES = { x: 3.6, z: 9.0, h: 2.16, rx: 6.2, rz: 1.0, k: 0.18 };
const OMBRE_PRISME = { x: 4.675, z: 9.409, h: 5.286, rx: 0.9, rz: 0.5, k: 0.22 };

// Lignes de cote (repère du groupe) et libellés de l'atlas (une rangée par libellé)
const TIC = 0.08;
const QUAD_COTE = [3.84, 0.24];
const RANGEES_COTES = 4;
const TEXTES_COTES = ['16:9', '9:16', '16:9 · À LA UNE', ''];
const COTES_K0 = [
  { x0: -2.94, x1: 0.90, y: 1.38, rappel: [1.14, 1.48], rangee: 0, libelle: [-1.02, 1.62] },
  { x0: 1.32, x1: 2.94, y: 1.74, rappel: [1.50, 1.84], rangee: 1, libelle: [2.13, 1.98] },
];
const COTE_K2 = { x0: -2.50, x1: 2.50, y: 2.8625, rappel: [2.6225, 2.9625], rangee: 2, libelle: [0, 3.1025] };

// ---------------------------------------------------------------- k1 : la frise (§3.4)
// G1 → F (pivot au milieu du bord gauche, échelle uniforme) → C (mêmes coordonnées que G1)
const FRISE = { l: 6.84, h: 3.10, y: -0.15, gauche: -3.42, haut: 1.40, bas: -1.70, toile: [1024, 464],
  pivot: [-3.42, -0.15, 0], ombre: [0.12, -0.37, -0.25] };
const X_PISTE = [-2.28, 3.30];            // début et fin des pistes (règle : 1 m = 1 s)
const CLIP = { h: 0.46, r: 0.06, ep: 0.06, z: 0.010 };
const PISTES = [
  { code: 'V2', nom: 'HABILLAGE', y: 0.75, debut: 0.39, rouge: true, clips: [[-2.10, -1.18], [1.20, 2.10]] },
  { code: 'V1', nom: 'MONTAGE', y: 0.09, debut: 0.35, rouge: false,
    clips: [[-2.28, -1.18], [-1.12, -0.50], [-0.44, 0.51], [0.57, 1.05], [1.11, 2.29], [2.35, 3.30]] },
  { code: 'A1', nom: 'RYTHME', y: -0.57, debut: 0.37, rouge: false, onde: true,
    clips: [[-2.28, -0.50], [-0.44, 1.05], [1.11, 3.30]] },
];
const DUREE_PISTE = 0.04;                 // chaque étape s'assemble sur 0,04 de p
const CADRE_ASSEMBLAGE = [0.33, 0.37];
// Forme d'onde (A1) : barres sur les clips, pics sur les coupes de V1 (repère décoratif, pas une mesure)
const ONDE = { x0: -2.22, pas: 0.07, pasBasse: 0.14, marge: 0.06, largeur: 0.03, profondeur: 0.012, z: 0.076,
  coupes: [-1.15, -0.47, 0.54, 1.08, 2.32] };
// Tête de lecture : polygone (repère propre, y vers le haut depuis la ligne), extrudé
const TETE = {
  polygone: [[-0.0175, 0], [0.0175, 0], [0.0175, 2.963], [0.12, 3.04], [0.12, 3.21], [-0.12, 3.21], [-0.12, 3.04], [-0.0175, 2.963]],
  ep: 0.035, y: -1.45, z: 0.10,
};
const TIMECODE = { l: 0.88, h: 0.22, position: [-2.86, 1.26, 0.010], toile: [512, 128] };
const RESSORT_TETE = { raideur: 120, zeta: 0.8 };
const DUREE_TAP = 1.5;                    // s : le doigt tient la tête de lecture
const OMBRES_FRISE = [[-10.697, -10.303], [-9.0, -12.0], [-7.303, -13.697]];
const OMBRE_FRISE = { h: 0.75, rx: 2.6, rz: 2.6, k: 0.16 };

// ---------------------------------------------------------------- k2 : moniteurs « à la une » (§3.5)
const EPAISSEUR_MONITEUR = 0.08;          // face avant à z′ +0,04
const Z_CHROME = 0.041, Z_EMPLACEMENT = 0.046, Z_REMPLISSAGE = 0.045;
const PX_M = 204.8;                       // px/m des faces de moniteur (pleine résolution)
const M_GRAND = {
  l: 5.00, h: 3.26, toile: [1024, 668], slot: { l: 4.80, h: 2.70, y: 0.18 },
  remplissage: { x: -2.34, y: -1.32, longueur: 4.68, h: 0.022 }, piste: { x0: -2.34, x1: 2.34, y: -1.32, h: 0.014 },
  rangee: { y: -1.52, tri: 0.10, xTri: -2.36, pxIndex: 0.085, xIndex: -2.16, pxTitre: 0.12, xTitre: -1.86, xFin: 2.40 },
};
const M_PETIT = {
  l: 2.50, h: 1.665, toile: [512, 341], slot: { l: 2.32, h: 1.305, y: 0.10 },
  remplissage: { x: -1.10, y: -0.68, longueur: 2.20, h: 0.016 }, piste: { x0: -1.10, x1: 1.10, y: -0.68, h: 0.012 },
  rangee: { y: -0.79, tri: 0.06, xTri: -1.13, pxIndex: 0.055, xIndex: -1.01, pxTitre: 0.075, xTitre: -0.82, xFin: 1.16 },
};
const MONITEURS = [
  { position: [0, 0.9325, 0], def: M_GRAND },
  { position: [-1.28, -1.73, 0], def: M_PETIT },
  { position: [1.28, -1.73, 0], def: M_PETIT },
];
const BANC = { l: 5.06, h: 5.125 };       // emprise du banc (ombre de carte)
const OMBRES_BANC = [[6.869, -35.131], [8.0, -34.0], [9.131, -32.869]];
const OMBRE_BANC = { h: 1.64, rx: 2.4, rz: 2.4, k: 0.16 };
const REMPLISSAGE = { debut: 0.60, ecart: 0.02, duree: 0.14 };

// ================================================================ caméra (§3.8)

const PLANS = [
  { p: 0.000, position: [0, 3.45, 26], cible: [0, 3.45, 2], fov: 34 },
  { p: P_ARR, position: [0, 3.45, 26], cible: [0, 3.45, 2], fov: 34 },                 // pose d'arrivée du pli
  { p: P_BL0, position: [0.6, 3.6, 24.8], cible: [1.4, 3.45, 4.0], fov: 34 },          // fin du fondu d'arrivée
  { p: 0.22, position: [2.302, 3.65, 21.935], cible: [3.6, 3.75, 9.0], fov: 34 },      // k0 · texte à gauche
  { p: 0.34, position: [-2.6, 3.6, 8.0], cible: [-8.5, 2.9, -8.0], fov: 34 },
  { p: 0.46, position: [1.253, 3.2, -3.161], cible: [-8.293, 2.3, -12.707], fov: 34 }, // k1 · texte à droite
  { p: 0.575, position: [-2.2, 3.7, -13.5], cible: [-4.3, 3.6, -37.5], fov: 34 },
  { p: 0.625, position: [-2.3, 4.2, -19.5], cible: [8.0, 4.3, -33.0], fov: 34 },
  { p: 0.69, position: [-1.899, 4.6, -24.808], cible: [7.646, 4.47, -34.354], fov: 34 }, // k2 · texte à gauche
  { p: 0.75, position: [0.5, 4.2, -31.0], cible: [8.5, 4.0, -40.0], fov: 34 },
  { p: P_BL1, position: [0, 3.45, -48], cible: [0, 3.45, -72], fov: 34 },              // 12 m avant le seuil
  { p: P_EXI, position: [0, 3.45, -52], cible: [0, 3.45, -76], fov: 34 },              // pose de départ du pli
  { p: 1.000, position: [0, 3.45, -52.5], cible: [0, 3.45, -76.5], fov: 34 },
];
// Portrait : texte dans une feuille basse d'environ 40vh, sujets dans les 55 % du haut ; le reste comme en paysage
const RETOUCHES_PORTRAIT = [
  { p: 0.22, position: [2.252, 4.3, 22.433], cible: [3.6, 1.35, 9.0] },
  { p: 0.46, position: [1.607, 3.4, -1.393], cible: [-9.0, -0.675, -12.0] },
  { p: 0.625, position: [-2.3, 4.2, -19.5], cible: [8.0, 3.0, -33.0] },
  { p: 0.69, position: [-1.192, 4.8, -24.808], cible: [8.0, 2.045, -34.0] },
  { p: 0.75, position: [0.5, 4.2, -31.0], cible: [8.5, 2.6, -40.0] },
];
const PLANS_PORTRAIT = PLANS.map((k) => {
  const r = RETOUCHES_PORTRAIT.find((x) => Math.abs(x.p - k.p) < 1e-6);
  return r ? { p: k.p, position: r.position, cible: r.cible, fov: k.fov } : k;
});
const copierPlan = (k) => ({ p: k.p, position: k.position.slice(), cible: k.cible.slice(), fov: k.fov });

// ================================================================ petits outils

const estFn = (f) => typeof f === 'function';
const rien = () => {};
const AXE_Y = new THREE.Vector3(0, 1, 0);
const UN = new THREE.Vector3(1, 1, 1);

// Données (§3.2) : jamais de chiffre calculé, arrondi ou animé ; jamais le nom de la chaîne
const txt = (v) => String(v ?? '').trim();
const fig = (v) => txt(v).replace(/\s+/g, '\u00a0');
const lienOk = (u) => /^https?:\/\//i.test(txt(u));
const ouvrir = (u) => window.open(u, '_blank', 'noopener,noreferrer');

function accentDe(id, defaut) {
  const m = MONDES && typeof MONDES === 'object' ? MONDES[id] : null;
  return m && typeof m.accent === 'string' && m.accent ? m.accent : defaut;
}

function matriceDe(origine, ry) {
  return new THREE.Matrix4().compose(
    new THREE.Vector3().fromArray(origine), new THREE.Quaternion().setFromAxisAngle(AXE_Y, ry), UN);
}

function stationProche(p) {
  let k = 0, d = Infinity;
  for (let i = 0; i < STATIONS.length; i++) {
    const e = Math.abs(p - STATIONS[i]);
    if (e < d) { d = e; k = i; }
  }
  return k;
}

// OMEGA (sombre) : Outfit partout (règle du propriétaire), y compris les chiffres et les timecodes.
// Libellés, codes de piste, timecode : Outfit 500 ; chiffres et titres : Outfit 600.
function police(px) {
  return `500 ${Math.max(6, px).toFixed(1)}px "Outfit", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
}

function policeTitre(px) {
  return '600 ' + px + 'px "Outfit", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
}

// Polices des textures : Outfit 500 et 600 (feuille Google Fonts de la page), 2,5 s au plus
const SPECS_POLICES = ['500 26px "Outfit"', '600 32px "Outfit"'];
let promessePolice = null;
function chargerPolice() {
  if (promessePolice) return promessePolice;
  promessePolice = (async () => {
    try {
      if (typeof document !== 'undefined' && document.fonts && estFn(document.fonts.load)) {
        await Promise.race([
          Promise.all([
            document.fonts.load(SPECS_POLICES[0], 'ABONNÉS YOUTUBE TIKTOK V1 V2 A1 MONTAGE 00:00:05:14 16:9 · À LA UNE').catch(() => null),
            document.fonts.load(SPECS_POLICES[1], 'YouTube TikTok 0123456789,k … Miniature').catch(() => null),
          ]),
          new Promise((ok) => setTimeout(ok, 2500)),
        ]);
      }
    } catch (e) { /* repli : polices du système */ }
  })();
  return promessePolice;
}

// Redessine les textures texte quand une police arrive après la construction (filet, comme studio.js)
function apresPolice(spec, fn) {
  try {
    const f = typeof document !== 'undefined' ? document.fonts : null;
    if (!f || typeof f.check !== 'function' || typeof f.load !== 'function' || f.check(spec)) return;
    f.load(spec).then(() => { try { fn(); } catch (e) { /* rien */ } }, () => {});
  } catch (e) { /* rien */ }
}

// Toile en unités « logiques » à pixels carrés sur la surface 3D : W × H logiques → l × h pixels réels.
// La transformation compense le rapport de la toile et la demi-résolution en basse.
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

// Forme de dalle arrondie centrée sur l'origine (coins quadratiques), comme le cadre de portail.js
function formeArrondie(l, h, r) {
  const forme = new THREE.Shape();
  const x = l / 2, y = h / 2;
  forme.moveTo(-x + r, -y);
  forme.lineTo(x - r, -y);
  forme.quadraticCurveTo(x, -y, x, -y + r);
  forme.lineTo(x, y - r);
  forme.quadraticCurveTo(x, y, x - r, y);
  forme.lineTo(-x + r, y);
  forme.quadraticCurveTo(-x, y, -x, y - r);
  forme.lineTo(-x, -y + r);
  forme.quadraticCurveTo(-x, -y, -x + r, -y);
  return forme;
}

// Police ajustée pour tenir dans une largeur (renvoie la taille retenue)
function ajusterPolice(g, txt, pxMax, largeurMax) {
  let px = pxMax;
  g.font = police(px);
  const w = g.measureText(txt).width;
  if (w > largeurMax && w > 0) { px = Math.max(8, px * largeurMax / w); g.font = police(px); }
  return px;
}

// Texte espacé (libellés en capitales, interlettrage comme l'interface). OMEGA (sombre) : Outfit est une police
// proportionnelle : chaque lettre avance de sa propre largeur mesurée (cw ne sert plus que de repli).
function texteEspace(g, txt, x, y, cw, esp) {
  let cx = x;
  for (let k = 0; k < txt.length; k++) {
    g.fillText(txt[k], cx, y);
    cx += (g.measureText(txt[k]).width || cw) + esp;
  }
}

// Largeur d'un texte espacé tel que texteEspace le dessine (police déjà posée)
function largeurEspacee(g, txt, cw, esp) {
  let w = 0;
  for (let k = 0; k < txt.length; k++) w += (g.measureText(txt[k]).width || cw) + esp;
  return txt.length ? w - esp : 0;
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

// Atlas des cotes (logique W × H, une rangée par libellé) : capitales mono interlettrées, centrées
function dessinerAtlasCotes(g, textes, { W = 1024, H = 256, rangees = 3, couleur, px = 40 } = {}) {
  const hR = H / rangees;
  g.clearRect(0, 0, W, H);
  g.fillStyle = couleur || TEXTE;
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  textes.forEach((t, i) => {
    const txt = String(t || '').toUpperCase();
    if (!txt) return;
    let taille = px;
    g.font = police(taille);
    let cw = g.measureText('0').width || taille * 0.6;
    let larg = largeurEspacee(g, txt, cw, taille * 0.08);
    if (larg > W - 40) {
      taille *= (W - 40) / larg;
      g.font = police(taille);
      cw = g.measureText('0').width || taille * 0.6;
      larg = largeurEspacee(g, txt, cw, taille * 0.08);
    }
    texteEspace(g, txt, (W - larg) / 2, hR * (i + 0.5), cw, taille * 0.08);
  });
}

// Ombre de carte : rectangle arrondi flou, teinte chaude, alpha seul ; 256 × 128 (basse : moitié).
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

// Texte coupé avec « … » pour tenir dans une largeur (police déjà posée)
function couperTexte(g, t, largeurMax) {
  if (!t || g.measureText(t).width <= largeurMax) return t;
  let s = t;
  while (s.length > 1 && g.measureText(s + '…').width > largeurMax) s = s.slice(0, -1);
  return s.trimEnd() + '…';
}

function interlettrage(g, valeur) {
  if ('letterSpacing' in g) g.letterSpacing = valeur;
}

// Hauteur de la forme d'onde (§3.4) : pics sur les coupes de V1
function hauteurOnde(x) {
  let s = 0;
  for (const c of ONDE.coupes) s += 0.18 * Math.exp(-(((x - c) / 0.12) ** 2));
  return Math.min(0.40, 0.05 + 0.22 * Math.abs(Math.sin(1.7 * x + 0.6) * Math.sin(4.3 * x + 1.1)) + s);
}

// Positions x′ des barres : dans un clip de A1, à 0,06 au moins de ses bouts (tolérance de flottant)
function barresOnde(pas) {
  const clips = PISTES.find((pi) => pi.onde).clips;
  const out = [];
  for (let j = 0; ; j++) {
    const x = ONDE.x0 + pas * j;
    if (x > X_PISTE[1] + 1e-6) break;
    if (clips.some(([a, b]) => x >= a + ONDE.marge - 1e-6 && x <= b - ONDE.marge + 1e-6)) out.push(x);
  }
  return out;
}

// Timecode hh:mm:ss:ff à 25 images/s ; T = x + 2,28 s (règle : 1 m = 1 s)
const deux = (n) => String(n).padStart(2, '0');
function timecode(x) {
  const T = clamp(x - X_PISTE[0], 0, X_PISTE[1] - X_PISTE[0]);
  const total = Math.floor(T);
  const ff = Math.floor((T - total) * 25);
  return deux(Math.floor(total / 3600)) + ':' + deux(Math.floor(total / 60) % 60) + ':' + deux(total % 60) + ':' + deux(ff);
}

// ================================================================ dessins des textures

// Face d'une carte de format (logique : mètres × K) : filet, repères de zone titre, croix, bas de cadre
function dessinerCarte(g, carte, K, boites, s) {
  const M = (m) => m * K;
  const W = M(carte.largeur), H = M(carte.hauteur);
  g.clearRect(0, 0, W, H);
  g.fillStyle = PANNEAU;                      // OMEGA (sombre) : carte sombre, filet rouge vif
  g.fillRect(0, 0, W, H);
  g.strokeStyle = BORD_ROUGE;
  g.lineWidth = 2;
  g.strokeRect(1, 1, W - 2, H - 2);

  // repères de zone titre : quatre équerres à 0,10 du bord
  const r = REPERES;
  g.strokeStyle = ACCENT;
  g.lineWidth = M(r.trait);
  g.lineCap = 'butt';
  g.lineJoin = 'miter';
  const x0 = r.retrait, x1 = carte.largeur - r.retrait, y0 = r.retrait, y1 = carte.hauteur - r.retrait;
  g.beginPath();
  for (const [cx, cy, dx, dy] of [[x0, y0, 1, 1], [x1, y0, -1, 1], [x1, y1, -1, -1], [x0, y1, 1, -1]]) {
    g.moveTo(M(cx + dx * r.bras), M(cy));
    g.lineTo(M(cx), M(cy));
    g.lineTo(M(cx), M(cy + dy * r.bras));
  }
  g.stroke();
  // croix centrale
  const [ccx, ccy] = carte.croix;
  g.strokeStyle = ROSE_CROIX;
  g.lineWidth = M(r.traitCroix);
  g.beginPath();
  g.moveTo(M(ccx - r.croix), M(ccy)); g.lineTo(M(ccx + r.croix), M(ccy));
  g.moveTo(M(ccx), M(ccy - r.croix)); g.lineTo(M(ccx), M(ccy + r.croix));
  g.stroke();

  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  if (!boites.length) {
    // aucun chiffre : le nom de la plateforme, jamais un nombre de remplacement
    g.fillStyle = TEXTE;
    g.textAlign = 'center';
    g.font = policeTitre(M(NOM_SECOURS.px));
    g.fillText(carte.nom, W / 2, M(carte.hauteur * NOM_SECOURS.ligne));
    g.textAlign = 'left';
    return;
  }
  const T = TIERS;
  for (const b of boites) {
    const bx = M(b.gauche), by = M(carte.haut), bw = M(T.l), bh = M(T.h);
    rectArrondi(g, bx, by, bw, bh, M(T.r));
    g.fillStyle = PROFOND;                    // OMEGA (sombre) : boîte du bas de cadre un ton au-dessus du panneau
    g.fill();
    g.save();
    rectArrondi(g, bx, by, bw, bh, M(T.r));
    g.clip();
    g.fillStyle = ACCENT;
    g.fillRect(bx, by, M(T.bande), bh);
    g.restore();
    // chiffre (Outfit 600 blanc, interlettrage −0,02em)
    const pxC = M(s);
    g.fillStyle = TEXTE;
    g.font = policeTitre(pxC);
    interlettrage(g, (-0.02 * pxC).toFixed(3) + 'px');
    g.fillText(b.figure, bx + M(T.retrait), by + M(T.ligneChiffre));
    interlettrage(g, '0px');
    // libellé en capitales (Outfit 500 rose clair, interlettrage 0,08em)
    const pxL = M(T.pxLibelle);
    g.fillStyle = ROUGE_TEXTE;
    g.font = police(pxL);
    const cw = g.measureText('0').width || pxL * 0.6;
    texteEspace(g, b.libelle, bx + M(T.retrait), by + M(T.ligneLibelle), cw, pxL * 0.08);
  }
}

// Face de la frise (logique : mètres × K ; origine haut-gauche = (−3,42 ; 1,40))
function dessinerFrise(g, K) {
  const X = (x) => (x - FRISE.gauche) * K, Y = (y) => (FRISE.haut - y) * K, M = (m) => m * K;
  const W = M(FRISE.l), H = M(FRISE.h);
  g.clearRect(0, 0, W, H);
  g.fillStyle = PANNEAU;                      // OMEGA (sombre) : table de montage sombre, couloirs un ton au-dessus
  g.fillRect(0, 0, W, H);
  g.strokeStyle = BORD_ROUGE;
  g.lineWidth = 2;
  g.strokeRect(1, 1, W - 2, H - 2);
  // barre du haut et séparateur des en-têtes (1 px)
  g.fillStyle = FILET_CLAIR;
  g.fillRect(0, Y(1.12) - 0.5, W, 1);
  g.fillRect(X(-2.34) - 0.5, Y(1.12), 1, Y(-1.00) - Y(1.12));
  // couloirs des pistes
  g.fillStyle = COULOIR;
  for (const pi of PISTES) {
    rectArrondi(g, X(-2.31), Y(pi.y + 0.29), M(3.33 - (-2.31)), M(0.58), M(0.06));
    g.fill();
  }
  // en-têtes : code (0,15 m) au-dessus du centre, nom (0,085 m, interlettrage 0,06em) en dessous
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  const pxNom = M(0.085);
  for (const pi of PISTES) {
    g.fillStyle = TEXTE;
    g.font = police(M(0.15));
    g.fillText(pi.code, X(-3.30), Y(pi.y + 0.03));
    g.fillStyle = TEXTE_2;
    g.font = police(pxNom);
    const cw = g.measureText('0').width || pxNom * 0.6;
    texteEspace(g, pi.nom, X(-3.30), Y(pi.y - 0.15), cw, pxNom * 0.06);
  }
  // règle (décorative, 1 m = 1 s), juste au-dessus de la ligne d'or (y′ −1,45)
  g.fillStyle = TIC_REGLE;
  for (let i = 0; i <= 27; i++) {
    const x = X(X_PISTE[0] + 0.2 * i);
    g.fillRect(x - 1, Y(-1.32), 2, Y(-1.37) - Y(-1.32));
  }
  g.fillStyle = TEXTE_2;
  g.textAlign = 'center';
  g.font = police(M(0.085));
  for (let sec = 0; sec <= 5; sec++) {
    const x = X(X_PISTE[0] + sec);
    g.fillRect(x - 1.5, Y(-1.22), 3, Y(-1.37) - Y(-1.22));
    g.fillText('00:' + deux(sec), x, Y(-1.12));
  }
  g.textAlign = 'left';
}

// Timecode (logique 512 × 128) : cartouche sombre cerclé de rouge vif, hh:mm:ss:ff blanc centré (Outfit 500)
function dessinerTimecode(g, chaine) {
  g.clearRect(0, 0, 512, 128);
  rectArrondi(g, 4, 4, 504, 120, 20);
  g.fillStyle = PROFOND;
  g.fill();
  g.lineWidth = 3;
  g.strokeStyle = ACCENT;
  g.stroke();
  g.fillStyle = TEXTE;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  ajusterPolice(g, chaine, 64, 470);
  g.fillText(chaine, 256, 66);
}

// Chrome d'un moniteur (logique : mètres × PX_M ; repère centré sur le corps) : fond de l'emplacement, piste de
// progression, rangée « ▶ 0n Titre ». avecSlot : l'emplacement complet n'est dessiné que si creerEmplacement a échoué.
function dessinerChrome(g, d, index, titre, avecSlot) {
  const K = PX_M;
  const X = (x) => (x + d.l / 2) * K, Y = (y) => (d.h / 2 - y) * K, M = (m) => m * K;
  const W = M(d.l), H = M(d.h);
  g.clearRect(0, 0, W, H);
  g.fillStyle = PANNEAU;                      // OMEGA (sombre) : moniteur sombre, filet clair
  g.fillRect(0, 0, W, H);
  g.strokeStyle = FILET_CLAIR;
  g.lineWidth = 2;
  g.strokeRect(1, 1, W - 2, H - 2);
  // fond de l'emplacement (recouvert par creerEmplacement)
  const sx = X(-d.slot.l / 2), sy = Y(d.slot.y + d.slot.h / 2), sw = M(d.slot.l), sh = M(d.slot.h);
  g.fillStyle = FOND_EMPLACEMENT;
  g.fillRect(sx, sy, sw, sh);
  if (avecSlot) {
    g.save();
    g.strokeStyle = 'rgba(255, 217, 214, 0.55)';
    g.lineWidth = 2;
    g.setLineDash([14, 10]);
    g.strokeRect(sx + 24, sy + 24, sw - 48, sh - 48);
    g.restore();
    g.fillStyle = TEXTE_2;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = police(Math.min(44, sh * 0.12));
    g.fillText('Miniature à venir', sx + sw / 2, sy + sh / 2);
  }
  // piste de progression (bouts arrondis)
  const pr = d.piste;
  rectArrondi(g, X(pr.x0), Y(pr.y + pr.h / 2), M(pr.x1 - pr.x0), M(pr.h), M(pr.h / 2));
  g.fillStyle = PISTE_LECTURE;
  g.fill();
  // rangée : triangle de lecture blanc, index rose clair, titre blanc (coupé par « … »)
  const rg = d.rangee, yb = Y(rg.y), xt = X(rg.xTri);
  g.fillStyle = TEXTE;
  g.beginPath();
  g.moveTo(xt, yb);
  g.lineTo(xt, yb - M(rg.tri));
  g.lineTo(xt + M(rg.tri * 0.866), yb - M(rg.tri / 2));
  g.closePath();
  g.fill();
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  g.fillStyle = ROUGE_TEXTE;
  g.font = police(M(rg.pxIndex));
  g.fillText(deux(index + 1), X(rg.xIndex), yb);
  if (titre) {
    g.fillStyle = TEXTE;
    g.font = policeTitre(M(rg.pxTitre));
    g.fillText(couperTexte(g, titre, M(rg.xFin - rg.xTitre)), X(rg.xTitre), yb);
  }
}

// ================================================================ creer
export async function creer(ctx) {
  const basse = ctx.qualite === 'basse';
  const reduit = !!ctx.reduit;
  const tactile = !!ctx.tactile;
  const groupe = new THREE.Group();
  groupe.name = 'chapitre-video';
  const jetables = [];                       // géométries, matériaux et textures propres (libérés dans dispose)
  const garder = (x) => { jetables.push(x); return x; };
  const retraits = [];                       // fonctions de retrait renvoyées par ctx.interactif
  // inscriptions masquables (banc, sortie) : { objet, o, cachee(p), retirer } ; update les pose ou les retire
  const masquables = [];
  function inscrire(x, oui) {
    if (oui === !!x.retirer) return;
    if (oui) {
      const r = ctx.interactif(x.objet, x.o);
      x.retirer = estFn(r) ? r : rien;
    } else {
      const r = x.retirer;
      x.retirer = null;
      try { r(); } catch (e) { /* rien */ }
    }
  }
  const ceder = () => (estFn(ctx.ceder) ? ctx.ceder() : Promise.resolve());
  let detruit = false;

  const accentVideo = accentDe('video', meta.accent);
  const C = ctx.contenu || {};
  const CH = C.chiffres && typeof C.chiffres === 'object' ? C.chiffres : {};
  const L = C.liens && typeof C.liens === 'object' ? C.liens : {};
  const VID = Array.isArray(C.videos) ? C.videos.slice(0, 3) : [];
  const video = (i) => (VID[i] && typeof VID[i] === 'object' ? VID[i] : {});
  const aller = (detail) => {
    if (ctx.bus && estFn(ctx.bus.dispatchEvent)) ctx.bus.dispatchEvent(new CustomEvent('aller', { detail }));
  };
  const _v = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();

  // ============================================================ 0. ambiance, matériaux, ombres (§3.1)
  // decalageCadre est réécrit à chaque image (côté du texte de la station la plus proche)
  // OMEGA (sombre) : clé blanche par le haut + rebond rouge du monde par en dessous : les objets clairs (clips,
  // prisme) restent propres et modelés, les panneaux sombres gardent un volume ; aucun gris chaud (jamais de brun).
  // La lumière qui suit la pointe prend le jaune du Trait étincelant.
  const ambiance = ambianceStudio('video', {
    brouillard: { couleur: FOND_VIDEO, densite: 0.0050 },
    hemi: { ciel: '#FFFFFF', sol: FOND_VIDEO, intensite: 1.5 },
    lune: { couleur: '#FFFFFF', intensite: 1.4, direction: [0.35, 0.90, 0.25] },
    or: [
      { position: null, suitTrait: true, couleur: '#FFD60A', intensite: 2.2, distance: 5 },
      { position: null, suitTrait: true, couleur: ACCENT, intensite: 0, distance: SPILL.distance },
    ],
    couleurTrait: '#FFD60A',                 // curseur et pointe du rail : jaune du Trait (charte)
    parallaxe: 0.5,
    decalageCadre: DECALAGE,
    eclairs: { couleurCoeur: ACCENT, couleurHalo: ROSE_CROIX, brouillardFlash: null },
  });
  ambiance.decalageCadre = DECALAGE;

  const mats = creerMateriaux(ctx);
  const matRouge = mats.accent(ACCENT);
  // OMEGA (sombre) : tranches et dos des cartes, de la frise et des moniteurs en rouge profond (même programme
  // MeshStandard, simple instance de couleur) : un bord clair autour des faces sombres ferait liseré.
  const matCorps = mats.accent(PROFOND);
  // forme d'onde posée sur les clips clairs de A1 : barres rouge très sombre (encre de la famille du monde)
  const matOnde = mats.accent(PANNEAU);
  const ombres = creerOmbres(ctx, { max: 12, teinte: TEINTE_OMBRE, fond: FOND_VIDEO });
  groupe.add(ombres.mesh);

  await chargerPolice();

  // matériaux partagés du chapitre
  const matLigne = garder(new THREE.LineBasicMaterial({ color: LIGNE_COTE, transparent: true, opacity: 0.55 }));
  const texOmbre = garder(textureOmbreCarte(ctx, basse, TEINTE_OMBRE));
  // OMEGA (sombre) : ombre de carte un peu plus dense (0,16 → 0,28) pour détacher les panneaux du fond rouge
  const matOmbreCarte = garder(new THREE.MeshBasicMaterial({
    map: texOmbre, transparent: true, opacity: 0.28, depthWrite: false, fog: true,
  }));
  // aplat rouge : carte blanche 4 × 4 teintée (un MeshBasic sans carte serait un programme de plus)
  const cvBlanc = document.createElement('canvas');
  cvBlanc.width = 4;
  cvBlanc.height = 4;
  { const gb = cvBlanc.getContext('2d'); gb.fillStyle = '#FFFFFF'; gb.fillRect(0, 0, 4, 4); }
  const matRemplissage = garder(new THREE.MeshBasicMaterial({
    map: garder(texCanvas(cvBlanc, ctx)), color: ACCENT, transparent: true, fog: true,
  }));
  const geoQuad = garder(new THREE.PlaneGeometry(1, 1));
  // face texte : MeshBasic + carte, toujours transparent ; les quads de libellés seuls sans écriture de profondeur
  // (§3.2). Le timecode garde la sienne : trié avant la face de la frise (vue oblique), il resterait devant elle.
  const faceTexte = (tex, sansProfondeur) => {
    const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, fog: true });
    if (sansProfondeur) m.depthWrite = false;
    return garder(m);
  };
  // dalle arrondie extrudée (clips) : z de 0 à ep, 2 segments de courbe en basse
  const dalle = (l, h, r, ep) => new THREE.ExtrudeGeometry(formeArrondie(l, h, r), { depth: ep, bevelEnabled: false, curveSegments: basse ? 2 : 4 });
  // une seule géométrie par lot de dalles (mergeGeometries) ; repli : un maillage par dalle
  function fusionnerDalles(geos, mat, parent, nom) {
    let fusion = null;
    try { fusion = geos.length > 1 ? mergeGeometries(geos, false) : null; } catch (e) { fusion = null; }
    const liste = fusion ? [fusion] : geos;
    if (fusion) for (const g of geos) g.dispose();
    const meshes = liste.map((g) => {
      const m = new THREE.Mesh(garder(g), mat);
      m.name = nom;
      parent.add(m);
      return m;
    });
    return meshes;
  }

  const segCotes = [];                        // lignes de cote (repère du chapitre)
  const quadsOmbres = [];                     // ombres de carte statiques (cartes A, B, banc)
  const quadsCotes = [];                      // libellés des cotes (atlas)
  const eUv = 1 / 256;
  function ajouterCote(mG, c) {
    const t = TIC;
    const segments = [
      [c.x0, c.y, c.x1, c.y],
      [c.x0, c.rappel[0], c.x0, c.rappel[1]],
      [c.x1, c.rappel[0], c.x1, c.rappel[1]],
      [c.x0 - t, c.y - t, c.x0 + t, c.y + t],
      [c.x1 - t, c.y - t, c.x1 + t, c.y + t],
    ];
    for (const [x0, y0, x1, y1] of segments) {
      segCotes.push(new THREE.Vector3(x0, y0, 0).applyMatrix4(mG), new THREE.Vector3(x1, y1, 0).applyMatrix4(mG));
    }
    const v1 = 1 - c.rangee / RANGEES_COTES - eUv, v0 = 1 - (c.rangee + 1) / RANGEES_COTES + eUv;
    quadsCotes.push({
      matrice: mG.clone().multiply(new THREE.Matrix4().makeTranslation(c.libelle[0], c.libelle[1], 0)),
      largeur: QUAD_COTE[0], hauteur: QUAD_COTE[1], uv: [0, v0, 1, v1],
    });
  }

  // ============================================================ 1. ligne d'or : le fil devient la règle (§3.6)
  const trait = creerTrait(ctx, {
    points: POINTS_TRAIT.map((v) => v.slice()),
    anguleux: true, eclair: null, rayon: [0.06, 0.15], rayonMinPx: 1.6,
    etat: 'etincelant', etincelles: true, graine: 14,   // OMEGA (sombre) : jaune étincelant, ressort sur le rouge foncé
  });
  trait.mesh.name = 'video-trait';
  // OMEGA (sombre) : le halo additif reste visible (charte : halo nettement visible). Il n'était masqué (§0.5 d, E4)
  // que parce que l'état studio l'éteignait sur fond blanc ; un appel de dessin de plus (39, budget ≤ 60).
  trait.setProgression(0);
  if (estFn(trait.setEclat)) trait.setEclat(0);   // éclat de pointe : seulement après une frappe
  trait.mesh.raycast = rien;
  groupe.add(trait.mesh);
  // abscisses relues sur le Trait (jamais celles imprimées dans la spec)
  const L_TRAIT = trait.longueur;
  const sDe = (i) => trait.uDe(i) * L_TRAIT;
  const S_U = [0, sDe(4), sDe(4), sDe(6), (sDe(6) + sDe(7)) / 2, sDe(7), sDe(9), (sDe(9) + sDe(10)) / 2,
    sDe(10), sDe(14), L_TRAIT];
  const S_REGLE = [sDe(I_REGLE[0]), sDe(I_REGLE[1])];
  const uAllumage = trait.uDe(I_ALLUMAGE);
  function progressionDe(p) {
    if (p <= P_U[0]) return S_U[0];
    const n = P_U.length;
    if (p >= P_U[n - 1]) return S_U[n - 1];
    let k = 0;
    while (k < n - 2 && p >= P_U[k + 1]) k++;
    const f = clamp((p - P_U[k]) / (P_U[k + 1] - P_U[k]), 0, 1);
    return lerp(S_U[k], S_U[k + 1], f);
  }
  await ceder();

  // ============================================================ 2. k0 : cartes de format (§3.3)
  const gCartes = new THREE.Group();
  gCartes.name = 'video-cartes';
  gCartes.position.fromArray(G0.origine);
  gCartes.rotation.y = G0.ry;
  groupe.add(gCartes);
  const mG0 = matriceDe(G0.origine, G0.ry);

  // bas de cadre : chiffres vrais (chaînes de contenu.chiffres, jamais calculées). Le premier (abonnés) décide :
  // vide, la carte n'a aucun bas de cadre et montre le nom de la plateforme ; la seconde boîte (vues YouTube)
  // n'apparaît que si elle est remplie.
  const boitesCartes = CARTES.map((c) => {
    const liste = c.tiers.map((b) => ({ gauche: b.gauche, figure: fig(CH[b.cle]), libelle: b.libelle }));
    return liste[0].figure ? liste.filter((b) => b.figure) : [];
  });
  const mesure = document.createElement('canvas').getContext('2d');
  // taille commune des chiffres : s = min(0,32 ; 1,125 / w) sur tous les chiffres (w : largeur à 1 m)
  function tailleChiffres() {
    let s = TIERS.chiffreMax;
    mesure.font = policeTitre(100);
    interlettrage(mesure, '-2px');
    for (const liste of boitesCartes) {
      for (const b of liste) {
        const w = mesure.measureText(b.figure).width / 100;
        if (w > 0) s = Math.min(s, TIERS.largeurChiffre / w);
      }
    }
    interlettrage(mesure, '0px');
    return s;
  }
  const cartes = [];
  CARTES.forEach((c, i) => {
    const gC = new THREE.Group();
    gC.name = 'video-carte-' + c.nom;
    gC.position.set(c.x, 0, 0);
    gCartes.add(gC);
    const corps = new THREE.Mesh(garder(new THREE.BoxGeometry(c.largeur, c.hauteur, EPAISSEUR_CARTE)), matCorps);
    corps.name = 'video-carte-corps-' + i;
    gC.add(corps);
    const K = c.toile[0] / c.largeur;
    const tl = creerToile(basse ? c.toile[0] / 2 : c.toile[0], basse ? c.toile[1] / 2 : c.toile[1], c.largeur * K, c.hauteur * K);
    const tex = garder(texCanvas(tl.canvas, ctx));
    const face = new THREE.Mesh(garder(new THREE.PlaneGeometry(c.largeur, c.hauteur)), faceTexte(tex, false));
    face.name = 'video-carte-face-' + i;
    face.position.z = Z_FACE_CARTE;
    gC.add(face);
    // ombre de carte (fusionnée plus bas)
    quadsOmbres.push({
      matrice: mG0.clone().multiply(new THREE.Matrix4().makeTranslation(c.x + 0.12, -0.22, -0.25)),
      largeur: (c.largeur * 1.08) / OMBRE_FX, hauteur: (c.hauteur * 1.08) / OMBRE_FY,
    });
    // clic : seulement si le lien est valide (sinon : aucune inscription, aucune affordance)
    const url = txt(L[c.lien]);
    if (lienOk(url)) {
      const retirer = ctx.interactif(gC, { libelle: c.libelleLien, clic: () => ouvrir(url) });
      if (estFn(retirer)) retraits.push(retirer);
    } else {
      corps.raycast = rien;
      face.raycast = rien;
    }
    cartes.push({ def: c, toile: tl, tex, K, boites: boitesCartes[i] });
  });
  function dessinerCartes() {
    const s = tailleChiffres();
    for (const ca of cartes) {
      dessinerCarte(ca.toile.g, ca.def, ca.K, ca.boites, s);
      ca.tex.needsUpdate = true;
    }
  }
  dessinerCartes();
  COTES_K0.forEach((c) => ajouterCote(mG0, c));

  // prisme ▶ (faces planes par la géométrie non indexée, sans variante de matériau)
  const geoP0 = new THREE.CylinderGeometry(PRISME.rayon, PRISME.rayon, PRISME.epaisseur, 3, 1);
  geoP0.rotateX(Math.PI / 2);
  geoP0.rotateZ(Math.PI / 2);
  const geoPrisme = garder(geoP0.toNonIndexed());
  geoP0.dispose();
  geoPrisme.computeVertexNormals();
  // OMEGA (sombre) : prisme ▶ clair (triangle blanc sur rouge, comme le logo) : rouge, il se noierait dans le fond
  const prisme = new THREE.Mesh(geoPrisme, mats.blanc);
  prisme.name = 'video-prisme';
  prisme.position.fromArray(PRISME.position);
  prisme.raycast = rien;
  gCartes.add(prisme);
  ombres.ajouter(OMBRE_CARTES);
  const iOmbrePrisme = ombres.ajouter(OMBRE_PRISME);
  const posePrisme = Object.assign({}, OMBRE_PRISME);   // réutilisé à chaque image (aucune allocation)
  await ceder();

  // ============================================================ 3. k1 : la frise de montage (§3.4)
  const gFrise = new THREE.Group();
  gFrise.name = 'video-frise';
  gFrise.position.fromArray(G1.origine);
  gFrise.rotation.y = G1.ry;
  groupe.add(gFrise);
  const gCadre = new THREE.Group();          // F : pivot au milieu du bord gauche, échelle uniforme
  gCadre.name = 'video-frise-cadre';
  gCadre.position.fromArray(FRISE.pivot);
  gFrise.add(gCadre);
  const gContenu = new THREE.Group();        // C : mêmes coordonnées que G1
  gContenu.name = 'video-frise-contenu';
  gContenu.position.set(-FRISE.pivot[0], -FRISE.pivot[1], -FRISE.pivot[2]);
  gCadre.add(gContenu);

  const corpsFrise = new THREE.Mesh(garder(new THREE.BoxGeometry(FRISE.l, FRISE.h, 0.06)), matCorps);
  corpsFrise.name = 'video-frise-corps';
  corpsFrise.position.set(0, FRISE.y, -0.03);
  gContenu.add(corpsFrise);
  const K_FRISE = FRISE.toile[0] / FRISE.l;
  const tlFrise = creerToile(basse ? FRISE.toile[0] / 2 : FRISE.toile[0], basse ? FRISE.toile[1] / 2 : FRISE.toile[1],
    FRISE.l * K_FRISE, FRISE.h * K_FRISE);
  const texFrise = garder(texCanvas(tlFrise.canvas, ctx));
  dessinerFrise(tlFrise.g, K_FRISE);
  const faceFrise = new THREE.Mesh(garder(new THREE.PlaneGeometry(FRISE.l, FRISE.h)), faceTexte(texFrise, false));
  faceFrise.name = 'video-frise-face';
  faceFrise.position.set(0, FRISE.y, 0.002);
  gContenu.add(faceFrise);
  const ombreFrise = new THREE.Mesh(geoQuad, matOmbreCarte);
  ombreFrise.name = 'video-frise-ombre';
  ombreFrise.position.fromArray(FRISE.ombre);
  ombreFrise.scale.set((FRISE.l * 1.08) / OMBRE_FX, (FRISE.h * 1.08) / OMBRE_FY, 1);
  ombreFrise.raycast = rien;
  gContenu.add(ombreFrise);

  // timecode (texture dynamique, redessinée seulement quand la chaîne change)
  const tlTc = creerToile(basse ? TIMECODE.toile[0] / 2 : TIMECODE.toile[0], basse ? TIMECODE.toile[1] / 2 : TIMECODE.toile[1],
    TIMECODE.toile[0], TIMECODE.toile[1]);
  const texTc = garder(texCanvas(tlTc.canvas, ctx));
  let tcChaine = timecode(X_PISTE[0]);
  dessinerTimecode(tlTc.g, tcChaine);
  const plaqueTc = new THREE.Mesh(garder(new THREE.PlaneGeometry(TIMECODE.l, TIMECODE.h)), faceTexte(texTc, false));
  plaqueTc.name = 'video-timecode';
  plaqueTc.position.fromArray(TIMECODE.position);
  gContenu.add(plaqueTc);

  // pistes : groupes à x′ −2,28 (échelle en x), clips en dalles arrondies fusionnées par piste
  const pistes = PISTES.map((pi) => {
    const gP = new THREE.Group();
    gP.name = 'video-piste-' + pi.code;
    gP.position.set(X_PISTE[0], pi.y, 0);
    gContenu.add(gP);
    const geos = pi.clips.map(([a, b]) => dalle(b - a, CLIP.h, CLIP.r, CLIP.ep).translate((a + b) / 2 - X_PISTE[0], 0, CLIP.z));
    fusionnerDalles(geos, pi.rouge ? matRouge : mats.blanc, gP, 'video-clips-' + pi.code);
    return { def: pi, groupe: gP };
  });
  // forme d'onde : un InstancedMesh (rouge très sombre sur les clips clairs, sans instanceColor), enfant de A1
  const xsOnde = barresOnde(basse ? ONDE.pasBasse : ONDE.pas);
  const onde = new THREE.InstancedMesh(garder(new THREE.BoxGeometry(1, 1, 1)), matOnde, xsOnde.length);
  onde.name = 'video-onde';
  _q.identity();
  xsOnde.forEach((x, j) => {
    _v.set(x - X_PISTE[0], 0, ONDE.z);
    _s.set(ONDE.largeur, hauteurOnde(x), ONDE.profondeur);
    _m.compose(_v, _q, _s);
    onde.setMatrixAt(j, _m);
  });
  onde.instanceMatrix.needsUpdate = true;
  onde.computeBoundingSphere();
  pistes.find((x) => x.def.onde).groupe.add(onde);

  // tête de lecture : un polygone extrudé, origine sur la ligne d'or
  const formeTete = new THREE.Shape();
  TETE.polygone.forEach(([x, y], k) => (k ? formeTete.lineTo(x, y) : formeTete.moveTo(x, y)));
  formeTete.closePath();
  const geoTete = garder(new THREE.ExtrudeGeometry(formeTete, { depth: TETE.ep, bevelEnabled: false, curveSegments: 1 }));
  geoTete.translate(0, 0, -TETE.ep / 2);
  const teteLecture = new THREE.Mesh(geoTete, matRouge);
  teteLecture.name = 'video-tete-lecture';
  teteLecture.position.set(X_PISTE[0], TETE.y, TETE.z);
  gContenu.add(teteLecture);

  // ombres douces de la frise (k suivant l'assemblage)
  const iOmbresFrise = OMBRES_FRISE.map(([x, z]) => ombres.ajouter({ x, z, h: OMBRE_FRISE.h, rx: OMBRE_FRISE.rx, rz: OMBRE_FRISE.rz, k: 0 }));
  // assemblage au repos : rien n'existe avant p 0,33
  gCadre.scale.setScalar(1e-4);
  gCadre.visible = false;
  for (const pi of pistes) { pi.groupe.scale.x = 1e-4; pi.groupe.visible = false; }
  await ceder();

  // ============================================================ 4. k2 : moniteurs « à la une » (§3.5)
  const gBanc = new THREE.Group();
  gBanc.name = 'video-banc';
  gBanc.position.fromArray(G2.origine);
  gBanc.rotation.y = G2.ry;
  groupe.add(gBanc);
  const mG2 = matriceDe(G2.origine, G2.ry);
  const geoRemplissage = new Map();          // une géométrie par hauteur de remplissage
  const moniteurs = [];
  for (let i = 0; i < MONITEURS.length; i++) {
    const mo = MONITEURS[i];
    const d = mo.def;
    const v = video(i);
    const gM = new THREE.Group();
    gM.name = 'video-moniteur-' + (i + 1);
    gM.position.fromArray(mo.position);
    gBanc.add(gM);
    const corps = new THREE.Mesh(garder(new THREE.BoxGeometry(d.l, d.h, EPAISSEUR_MONITEUR)), matCorps);
    corps.name = 'video-moniteur-corps-' + (i + 1);
    gM.add(corps);

    // emplacement vide « Miniature à venir » (kit studio) ; repli : dessiné dans le chrome
    let emp = null;
    try {
      // OMEGA (sombre) : vignette vide = cadre sombre, filet clair, libellé clair (texte Outfit posé par studio.js) ;
      // la carte qui entoure la face prend le rouge profond des corps (copie de la palette, blanc remplacé : la
      // palette d'origine n'est pas touchée et reste libérée par mats.dispose)
      emp = creerEmplacement(ctx, {
        largeur: d.slot.l, hauteur: d.slot.h, texte: 'Miniature à venir', accent: FILET_EMPLACEMENT, fond: FOND_EMPLACEMENT,
        materiaux: Object.assign({}, mats, { blanc: matCorps }),
      });
      if (!emp || !emp.groupe || !emp.groupe.isObject3D) throw new Error('emplacement invalide');
      const o = emp.groupe.getObjectByName('emplacement-ombre'); if (o) o.visible = false;   // le corps la cache déjà
      emp.groupe.position.set(0, d.slot.y, Z_EMPLACEMENT);
      gM.add(emp.groupe);
      const image = txt(v.miniature);
      if (image && estFn(emp.setImage)) {
        Promise.resolve(emp.setImage(image)).catch((err) => console.warn('[video] miniature introuvable : emplacement conservé.', err));
      }
    } catch (err) {
      console.warn('[video] creerEmplacement indisponible : emplacement dessiné dans le chrome.', err);
      if (emp && estFn(emp.dispose)) { try { emp.dispose(); } catch (e) { /* rien */ } }
      emp = null;
    }

    // chrome : face texte (fond de l'emplacement, piste de progression, rangée « ▶ 0n Titre »)
    const tl = creerToile(basse ? d.toile[0] / 2 : d.toile[0], basse ? Math.round(d.toile[1] / 2) : d.toile[1], d.l * PX_M, d.h * PX_M);
    const tex = garder(texCanvas(tl.canvas, ctx));
    const titre = txt(v.titre);
    dessinerChrome(tl.g, d, i, titre, !emp);
    const face = new THREE.Mesh(garder(new THREE.PlaneGeometry(d.l, d.h)), faceTexte(tex, false));
    face.name = 'video-moniteur-chrome-' + (i + 1);
    face.position.z = Z_CHROME;
    gM.add(face);

    // remplissage rouge : grandit depuis son bout gauche
    let geoR = geoRemplissage.get(d.remplissage.h);
    if (!geoR) {
      geoR = garder(new THREE.PlaneGeometry(1, d.remplissage.h));
      geoR.translate(0.5, 0, 0);
      geoRemplissage.set(d.remplissage.h, geoR);
    }
    const remplissage = new THREE.Mesh(geoR, matRemplissage);
    remplissage.name = 'video-remplissage-' + (i + 1);
    remplissage.position.set(d.remplissage.x, d.remplissage.y, Z_REMPLISSAGE);
    remplissage.scale.x = 1e-4;
    remplissage.visible = false;
    remplissage.raycast = rien;
    gM.add(remplissage);

    // clic : la vidéo si son lien est valide, sinon la station k2 (inscrit par update hors de la carte A)
    const lien = txt(v.lien);
    masquables.push({
      objet: gM, retirer: null, cachee: (p) => p < FIN_CARTE_A,
      o: {
        libelle: lienOk(lien) ? 'Voir la vidéo' : 'Voir la sélection',
        clic: () => {
          if (lienOk(lien)) ouvrir(lien);
          else aller({ chapitre: 'video', station: 2 });
        },
      },
    });
    moniteurs.push({ def: d, groupe: gM, emp, toile: tl, tex, titre, remplissage });
    await ceder();
  }
  quadsOmbres.push({
    matrice: mG2.clone().multiply(new THREE.Matrix4().makeTranslation(0.12, -0.22, -0.25)),
    largeur: (BANC.l * 1.08) / OMBRE_FX, hauteur: (BANC.h * 1.08) / OMBRE_FY,
  });
  ajouterCote(mG2, COTE_K2);
  for (const [x, z] of OMBRES_BANC) ombres.ajouter({ x, z, h: OMBRE_BANC.h, rx: OMBRE_BANC.rx, rz: OMBRE_BANC.rz, k: OMBRE_BANC.k });

  // ombres de carte statiques (cartes A, B et banc) : un seul appel de dessin
  const ombresCartes = new THREE.Mesh(garder(quadsFusionnes(quadsOmbres)), matOmbreCarte);
  ombresCartes.name = 'video-ombres-cartes';
  ombresCartes.raycast = rien;
  groupe.add(ombresCartes);
  // lignes de cote (une LineSegments) et libellés (un atlas 1024 × 256, un appel de dessin)
  const lignesCotes = new THREE.LineSegments(garder(new THREE.BufferGeometry().setFromPoints(segCotes)), matLigne);
  lignesCotes.name = 'video-lignes-cotes';
  lignesCotes.raycast = rien;
  groupe.add(lignesCotes);
  const tlCotes = creerToile(basse ? 512 : 1024, basse ? 128 : 256, 1024, 256);
  const texCotes = garder(texCanvas(tlCotes.canvas, ctx));
  const dessinerCotes = () => {
    // OMEGA (sombre) : libellés de cote blancs (ils flottent sur le fond rouge foncé)
    dessinerAtlasCotes(tlCotes.g, TEXTES_COTES, { rangees: RANGEES_COTES, couleur: TEXTE, px: 40 });
    texCotes.needsUpdate = true;
  };
  dessinerCotes();
  const libellesCotes = new THREE.Mesh(garder(quadsFusionnes(quadsCotes)), faceTexte(texCotes, true));
  libellesCotes.name = 'video-libelles-cotes';
  libellesCotes.raycast = rien;
  groupe.add(libellesCotes);
  await ceder();

  // ============================================================ 5. seuil de sortie → Design & 3D (§3.7)
  let portail = null;
  let survolSortie = false;
  try {
    portail = creerPortail(ctx, { monde: 'design', position: [0, 3.45, Z_SORTIE], materiaux: mats, ombres });
    if (!portail || !portail.groupe || !portail.groupe.isObject3D) throw new Error('portail invalide');
    if (portail.groupe.position.lengthSq() < 1e-8) portail.groupe.position.set(0, 3.45, Z_SORTIE);
    if (!portail.groupe.name) portail.groupe.name = 'video-seuil-design';
    groupe.add(portail.groupe);
    // cliquable (§0.5 f), sauf pendant que la carte A le cache (inscrit par update)
    masquables.push({
      objet: portail.groupe, retirer: null, cachee: (p) => p > P_ARR && p < FIN_CARTE_A,
      o: {
        libelle: 'Entrer · Design & 3D',
        survol(on) { survolSortie = !!on; if (portail) portail.setSurvol(!!on); },
        clic() { aller({ chapitre: 'design' }); },
      },
    });
  } catch (err) {
    console.error('[video] seuil de sortie impossible : la traversée garde son aplat de couleur.', err);
    if (portail && estFn(portail.dispose)) { try { portail.dispose(); } catch (e) { /* rien */ } }
    portail = null;
  }
  // l'accent de sortie est celui du champ du seuil (le masque de traversée doit avoir le même hex)
  const accentSortie = (portail && typeof portail.accent === 'string' && portail.accent) || accentDe('design', ACCENT_SUIVANT);

  const ancreSortie = new THREE.Object3D();
  ancreSortie.name = 'video-ancre-sortie';
  ancreSortie.position.fromArray(ANCRE_SORTIE);
  groupe.add(ancreSortie);

  // redessin des textures texte si une police arrive après la construction
  function redessinerTextes() {
    if (detruit) return;
    dessinerCartes();
    dessinerFrise(tlFrise.g, K_FRISE);
    texFrise.needsUpdate = true;
    dessinerTimecode(tlTc.g, tcChaine);
    texTc.needsUpdate = true;
    for (let i = 0; i < moniteurs.length; i++) {
      const mo = moniteurs[i];
      dessinerChrome(mo.toile.g, mo.def, i, mo.titre, !mo.emp);
      mo.tex.needsUpdate = true;
    }
    dessinerCotes();
  }
  for (const spec of SPECS_POLICES) apresPolice(spec, redessinerTextes);

  // ============================================================ 6. état et comportements
  let actif = false;
  let allumage = 0, attenteAllumage = false, enAllumage = false;
  let eclat = 0;
  let spill = 0, proprio = -1;               // propriétaire du reflet or[1] : −1 aucun, 0-2 station, 3 sortie
  let pressePrec = true;
  let ecoute = false, ancrePosee = false;
  let sCadrePose = -1;
  const tete = { x: X_PISTE[0], v: 0 };      // x_aff (ressort, amortissement 0,8)
  let reinitTete = true, tapX = X_PISTE[0], tapRestant = 0, tcAttente = 0, xTipPrec = X_PISTE[0];
  const _w = new THREE.Vector3(), _inv = new THREE.Matrix4(), _ray = new THREE.Ray();

  function surEclair() {
    if (!actif) return;
    eclat = 1;
    if (estFn(trait.setEclat)) trait.setEclat(1);
  }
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
    ctx.ui.ancre('video-sortie', ancreSortie);
    ancrePosee = true;
  }
  function retirerAncre() {
    if (!ancrePosee) return;
    if (ctx.ui && estFn(ctx.ui.retirerAncre)) ctx.ui.retirerAncre('video-sortie');
    ancrePosee = false;
  }

  // x′ visé sur la carte de la frise (plan z′ = 0 du repère G1), null hors de la carte
  function xSurFrise(rayon) {
    gFrise.updateWorldMatrix(true, false);
    _inv.copy(gFrise.matrixWorld).invert();
    _ray.copy(rayon).applyMatrix4(_inv);
    const dz = _ray.direction.z;
    if (Math.abs(dz) < 1e-6) return null;
    const k = -_ray.origin.z / dz;
    if (!(k > 0)) return null;
    const x = _ray.origin.x + _ray.direction.x * k;
    const y = _ray.origin.y + _ray.direction.y * k;
    if (Math.abs(x) > FRISE.l / 2 || y < FRISE.bas || y > FRISE.haut) return null;
    return x;
  }

  // étape d'assemblage de la frise : fondu lissé, ou palier franc en mouvement réduit (§3.4)
  function etape(a, b, p) {
    return reduit ? (p >= a ? 1 : 0) : smoothstep(a, b, p);
  }

  // ============================================================ update (§3.9, dans cet ordre)
  function update(etat) {
    if (!etat || detruit) return;
    // 1. état
    const dt = clamp(Number(etat.dt) || 0, 0, 0.05);
    const t = Number(etat.t) || 0;
    const p = clamp(Number(etat.p) || 0, 0, 1);
    const masque = Number.isFinite(+etat.masque) ? +etat.masque : 0;
    const souris = etat.souris || null;
    const presse = !!(souris && souris.presse);
    const frontAppui = presse && !pressePrec;
    pressePrec = presse;
    const kProche = stationProche(p);

    // 2. légende de sortie : seulement une fois la caméra recentrée sur le seuil ; banc et sortie inscrits hors de
    // la plage où la carte A les cache
    if (actif && p >= SEUIL_ANCRE) poserAncre(); else retirerAncre();
    for (let i = 0; i < masquables.length; i++) inscrire(masquables[i], !masquables[i].cachee(p));

    // 3. côté du texte → décalage de cadre (relu par le moteur, qui l'amortit)
    ambiance.decalageCadre = (p < CADRE_TEXTE[0] || p > CADRE_TEXTE[1]) ? 0 : (COTES[kProche] === 'gauche' ? DECALAGE : -DECALAGE);

    // 4. ligne : allumage 0,6 s dès que le masque passe sous 0,6 après activer(+1), puis U(p)
    if (attenteAllumage && masque < 0.6) { attenteAllumage = false; enAllumage = true; }
    if (enAllumage) {
      allumage = Math.min(1, allumage + dt / DUREE_ALLUMAGE);
      if (allumage >= 1) enAllumage = false;
    }
    const u = Math.max(uAllumage * easeOutCubic(allumage), progressionDe(p) / L_TRAIT);
    trait.setProgression(u);
    if (eclat > 0) {
      eclat = Math.max(0, eclat - dt / DUREE_ECLAT);
      if (estFn(trait.setEclat)) trait.setEclat(eclat);
    }
    trait.update(t, dt);

    // 5. assemblage de la frise (V1, puis A1, puis V2) ; mouvement réduit : par paliers
    const sCadre = etape(CADRE_ASSEMBLAGE[0], CADRE_ASSEMBLAGE[1], p);
    gCadre.scale.setScalar(Math.max(1e-4, sCadre));
    gCadre.visible = sCadre >= 1e-3;
    for (const pi of pistes) {
      const s = etape(pi.def.debut, pi.def.debut + DUREE_PISTE, p);
      pi.groupe.scale.x = Math.max(1e-4, s);
      pi.groupe.visible = s >= 1e-3;
    }
    if (sCadre !== sCadrePose) {
      sCadrePose = sCadre;
      OMBRES_FRISE.forEach(([x, z], j) => ombres.poser(iOmbresFrise[j], {
        x, z, h: OMBRE_FRISE.h, rx: OMBRE_FRISE.rx, rz: OMBRE_FRISE.rz, k: OMBRE_FRISE.k * sCadre,
      }));
    }

    // 6. tête de lecture : sur la pointe (x_tip), ou glissée au survol / au doigt ; timecode
    const sPointe = u * L_TRAIT;
    const xTip = X_PISTE[0] + (X_PISTE[1] - X_PISTE[0]) * clamp((sPointe - S_REGLE[0]) / (S_REGLE[1] - S_REGLE[0]), 0, 1);
    const rayonOk = !!(souris && souris.rayon && souris.rayon.origin && souris.rayon.direction);
    if (reinitTete) { tete.x = xTip; tete.v = 0; xTipPrec = xTip; reinitTete = false; }
    if (reduit || basse || !rayonOk) {
      // sans glissement : exactement sur la pointe
      tete.x = xTip;
      tete.v = 0;
      tapRestant = 0;
    } else {
      let cible = xTip;
      const prete = masque < 0.5 && sCadre >= 0.999;
      if (tapRestant > 0) tapRestant = Math.max(0, tapRestant - dt);
      if (!prete) tapRestant = 0;
      else if (!tactile) {
        const x = xSurFrise(souris.rayon);
        if (x !== null) cible = clamp(x, X_PISTE[0], X_PISTE[1]);
      } else if (frontAppui) {
        const x = xSurFrise(souris.rayon);
        if (x !== null) { tapX = clamp(x, X_PISTE[0], X_PISTE[1]); tapRestant = DUREE_TAP; }
      }
      if (tapRestant > 0) cible = tapX;
      // hors glissement, la tête reste exactement sur la pointe (§3.6) : elle reçoit le pas de la pointe, et le
      // ressort ne résorbe que l'écart laissé par un glissement fini (sinon elle traînerait derrière au défilement)
      if (cible === xTip) tete.x += xTip - xTipPrec;
      ressort(tete, cible, RESSORT_TETE.raideur, RESSORT_TETE.zeta, dt);
    }
    xTipPrec = xTip;
    const xAff = clamp(tete.x, X_PISTE[0], X_PISTE[1]);
    teteLecture.position.x = xAff;
    tcAttente += dt;
    const chaine = timecode(xAff);
    if (chaine !== tcChaine && (!basse || tcAttente >= 0.1)) {
      tcChaine = chaine;
      tcAttente = 0;
      dessinerTimecode(tlTc.g, chaine);
      texTc.needsUpdate = true;
    }

    // 7. barres de progression des moniteurs (64 %, 50 %, 36 % à k2)
    for (let i = 0; i < moniteurs.length; i++) {
      const mo = moniteurs[i];
      const f = clamp((p - REMPLISSAGE.debut - REMPLISSAGE.ecart * i) / REMPLISSAGE.duree, 0, 1);
      mo.remplissage.scale.x = Math.max(1e-4, mo.def.remplissage.longueur * f);
      mo.remplissage.visible = f > 0.001;
    }

    // 8. prisme : flottement (pas en mouvement réduit) et son ombre
    if (!reduit) {
      const bob = PRISME.bob * Math.sin((t * DEUX_PI) / PRISME.periode);
      prisme.position.y = PRISME.position[1] + bob;
      posePrisme.h = OMBRE_PRISME.h + bob;
      ombres.poser(iOmbrePrisme, posePrisme);
    }

    // 9. lumières : or[0] suit la pointe ; or[1] = reflet rouge sur la station, rose Design au survol de la sortie
    const rig = ctx.rig;
    if (rig && Array.isArray(rig.or)) {
      if (rig.or[0]) ctx.versMonde(trait.pointe(_w), rig.or[0].position);
      const lum = rig.or[1];
      if (lum) {
        let cible = 0, lambda = SPILL.lambda;
        if (survolSortie) {
          if (proprio !== 3) {
            proprio = 3;
            lum.color.set(ROSE_SORTIE);
            ctx.versMonde(SPILL_SORTIE, lum.position);
          }
          cible = SPILL.sortie;
          lambda = SPILL.lambdaSortie;
        } else if (proprio === 3) {
          // fin du survol : le rose s'éteint avant de rendre la main au rouge
          lambda = SPILL.lambdaSortie;
          if (spill < SPILL.retour) {
            proprio = -1;
            lum.color.set(ACCENT);
          }
        }
        if (proprio !== 3 && Math.abs(p - STATIONS[kProche]) < SPILL.fenetre) {
          if (proprio !== kProche) {
            proprio = kProche;
            ctx.versMonde(SPILL_STATIONS[kProche], lum.position);
          }
          cible = SPILL.intensite;
        }
        spill = damp(spill, cible, lambda, dt);
        lum.intensity = spill < 1e-3 ? 0 : spill;
      }
    }

    // 10. seuil de sortie (proximité : champ plat en accent de près) ; ombres douces en dernier
    if (portail && estFn(portail.update)) portail.update(etat);
    if (estFn(ombres.update)) ombres.update();
  }

  // ============================================================ activer / desactiver (§3.9)
  function activer(sens) {
    actif = true;
    const enAvant = !(Number(sens) < 0);
    eclat = 0;
    if (estFn(trait.setEclat)) trait.setEclat(0);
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
    proprio = -1;
    // or[1] : appliquerAmbiance vient de passer (couleur, distance) ; remis à zéro par sûreté
    const lum = ctx.rig && Array.isArray(ctx.rig.or) ? ctx.rig.or[1] : null;
    if (lum) {
      lum.color.set(ACCENT);
      lum.distance = SPILL.distance;
      lum.intensity = 0;
    }
    pressePrec = true;                       // l'appui en cours (clic d'un saut) ne compte pas comme un tap
    ecouter();
    reinitTete = true;                       // la tête de lecture repart de la pointe
    tapRestant = 0;
    // la légende de sortie est posée par update() (p ≥ 0,86)
  }

  function desactiver() {
    actif = false;
    taire();
    retirerAncre();
    attenteAllumage = false;
    enAllumage = false;
    survolSortie = false;
    if (portail) portail.setSurvol(false);
    spill = 0;
    proprio = -1;
    tapRestant = 0;
    reinitTete = true;
    // les lumières du rig appartiennent déjà au chapitre suivant (son activer passe avant) : on n'y touche pas
  }

  // ============================================================ crochets lus par le moteur (local, §3.6)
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
  function impactEclair(out) {
    return (out && out.isVector3 ? out : new THREE.Vector3()).fromArray(IMPACT);
  }

  // ============================================================ dispose (§3.13)
  function dispose() {
    if (detruit) return;
    detruit = true;
    actif = false;
    taire();
    retirerAncre();
    for (const r of retraits) { try { r(); } catch (e) { /* rien */ } }
    retraits.length = 0;
    for (const x of masquables) inscrire(x, false);
    masquables.length = 0;
    try { trait.dispose(); } catch (e) { /* rien */ }
    if (portail) { try { portail.dispose(); } catch (e) { /* rien */ } portail = null; }
    for (const mo of moniteurs) if (mo.emp && estFn(mo.emp.dispose)) { try { mo.emp.dispose(); } catch (e) { /* rien */ } }
    try { ombres.dispose(); } catch (e) { /* rien */ }
    try { onde.dispose(); } catch (e) { /* rien */ }
    for (const x of jetables) { try { x.dispose(); } catch (e) { /* rien */ } }
    jetables.length = 0;
    try { mats.dispose(); } catch (e) { /* rien */ }
    if (groupe.parent) groupe.parent.remove(groupe);
    groupe.clear();
  }

  if (estFn(ombres.update)) ombres.update();

  // ============================================================ API du chapitre (§3.13)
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
    impactEclair,
    portailEntree: { centre: [0, 3.45, 30], normale: [0, 0, -1], accent: accentVideo },
    portailSortie: { centre: [0, 3.45, Z_SORTIE], normale: [0, 0, -1], accent: accentSortie },
  };
}

export default { meta, creer };
