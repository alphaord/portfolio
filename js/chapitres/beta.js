// js/chapitres/beta.js — Chapitre Β « LE CRÉATEUR » (lot B).
// Une plaine inondée au pied de la falaise de Α : un miroir noir sous la pluie.
// Héros : trois stèles de basalte. Le Trait glisse sur l'eau depuis la falaise, se partage en trois
// branches qui gravissent les stèles, et l'or en fusion remplit les chiffres gravés (bande
// incandescente, bulles sur le ménisque), puis le Trait repart vers la droite (raccord « éclair »).
// Retour client : chaque panneau grave le LOGO de la plateforme (YouTube, TikTok ; manette pour le
// jeu), un gros chiffre et un libellé court ; la caméra se rapproche des stèles aux stations.
// Contrat : SPEC_V2 §3.2 (fiche), §6.6 (exports, ctx, update), §6.7 (utilitaires), §6.12 (budget).
//
// Appels de dessin (haute, hors pluie / ciel / éclairs partagés) : 26 au plus
//   sol immergé, terres (îlots + falaise + porte), barre de la porte, rochers, stèles (fusionnées),
//   3 panneaux gravés, eau, voiles (brume, vapeur, rides, gouttes d'or, cartes silhouettes),
//   Trait (tube, halo, étincelles), 3 branches (tube, halo), reflets : stèles, 3 panneaux, 3 branches.
//   En basse : pas de branches reflétées (23).
// Programme de shader propre au chapitre : 1 (les voiles). Tout le reste réutilise les fabriques
// partagées (pierre, panneauGrave, eauMiroir, Trait, MeshBasic).

import * as THREE from 'three';
import { U as U_PARTAGE } from '../util/uniformes.js';
import { pierre, panneauGrave, eauMiroir } from '../util/materiaux.js';
import { creerTrait } from '../util/trait.js';
import { terrain, ecorner, rochers, instancier, fusionner } from '../util/geometrie.js';
import { canvasSilhouette } from '../util/silhouettes.js';
import { chargerPolices, policeCanvas } from '../util/texte3d.js';
import { fbm2, ridged2 } from '../util/bruit.js';
import { clamp, lerp, damp, remap, smoothstep, easeOutCubic, easeInOutSine, mulberry32 } from '../util/anim.js';

// ================================================================ meta (6.6.1)
export const meta = {
  id: 'beta',
  lettre: 'Β',               // Β (bêta majuscule grecque)
  index: 1,
  nom: 'Le créateur',
  libelle: 'LE CRÉATEUR',
  hauteurVh: 170,
  stations: [0.24, 0.47, 0.70],
  contenu: [0.12, 0.76],
  raccord: 'eclair',
  decalageCadre: 0.08,
};

// ================================================================ caméra (3.2, coordonnées locales)
// Retour client (« plus gros, plus visuel ») : aux stations, la caméra se rapproche à 13,5 m de la
// stèle (17 m avant), de face à 4° près, en légère contre-plongée. La cible est décalée de 1,3 m à
// droite du panneau : avec le décalage de cadre (8 %), le panneau tombe vers 46-50 % de la largeur,
// entre le bloc de titre (bas gauche) et la colonne de la bio (60vw), sans passer dessous.
// Finitions : cibles des trois stations poussées de 0,35 m vers la droite de la caméra (1,5°) : le
// bord droit de la stèle touchait la colonne de la bio (60vw) en 1440 × 900 ; elle garde 2 % d'air.
// Second tour : S2 décalée de 1,2 m vers +x (STELES) ; les plans 0,70 et 0,80 suivent de la même
// translation (cadrage de S2 inchangé) ; à la station 0,47, S2 ne passe plus sous la fin de la bio.
export const plans = [
  { p: 0.00, position: [-4.0, 7.5, 38.0], cible: [0.0, 2.5, 0.0], fov: 35 },
  { p: 0.12, position: [-5.4, 2.6, 21.0], cible: [-6.3, 3.4, -1.4], fov: 35 },
  { p: 0.24, position: [-6.29, 1.7, 12.11], cible: [-6.6, 3.45, -1.57], fov: 35 },
  { p: 0.47, position: [-0.71, 1.7, 14.0], cible: [1.835, 3.45, 0.556], fov: 35 },
  { p: 0.70, position: [5.36, 1.7, 11.66], cible: [10.646, 3.45, -0.963], fov: 35 },
  { p: 0.80, position: [11.2, 1.6, 12.0], cible: [21.2, 2.5, -6.0], fov: 36 },
  { p: 1.00, position: [22.0, 1.2, -2.0], cible: [42.0, 2.0, -16.0], fov: 40 },
];
// Portrait (mobile) : le moteur élargit le fov ; la stèle est cadrée de face, centrée, dans la
// moitié haute de l'écran (le bloc du chapitre occupe le bas).
const plansPortrait = [
  { p: 0.00, position: [-4.0, 8.5, 44.0], cible: [0.0, 2.5, 0.0], fov: 35 },
  { p: 0.12, position: [-6.0, 2.8, 16.5], cible: [-7.4, 2.0, -1.4], fov: 35 },
  { p: 0.24, position: [-6.24, 2.3, 8.01], cible: [-8.22, 1.53, -1.28], fov: 35 },
  { p: 0.47, position: [0.19, 2.3, 10.0], cible: [0.19, 1.53, 0.5], fov: 35 },
  { p: 0.70, position: [7.07, 2.3, 7.93], cible: [9.05, 1.53, -1.36], fov: 35 },
  { p: 0.80, position: [11.2, 1.8, 11.0], cible: [21.2, 2.5, -6.0], fov: 36 },
  { p: 1.00, position: [22.0, 1.2, -2.0], cible: [42.0, 2.0, -16.0], fov: 40 },
];

// ================================================================ constantes de la scène
const DEG = Math.PI / 180;
const ST = meta.stations;

// Chorégraphie (p local). Le tracé principal atteint le point de partage AVANT que la branche 0
// ne parte et que la stèle 0 ne se remplisse (la fiche faisait se chevaucher les trois plages).
const P_TRAIT = [0.035, 0.1];                     // falaise → point de partage
const P_SORTIE = [0.76, 0.95];                    // point de partage → sortie
const P_BRANCHE = [[0.097, 0.121], [ST[1] - 0.18, ST[1] - 0.12], [ST[2] - 0.18, ST[2] - 0.12]];
// Fin du remplissage juste AVANT la station (spec : st + 0,02) : le snap s'arrête sur la station,
// le chiffre doit y être plein (sinon « 21 k » s'affiche au repos au lieu de « 25 k »).
const P_REMPLI = ST.map((s) => [s - 0.12, s - 0.01]);   // identique à interface.js (compteurs HTML)

// Les trois stèles. sens : côté haut de la cassure (+1 = côté +x local). cote : côté où grimpe la
// branche (vers le centre). Les éclats tombés gisent du côté bas de la cassure (−sens).
// S2 à x 9,4 (8,2 avant) : à la station 0,47 (1440 × 900), son bord gauche commençait à 0,79 W,
// sous la fin des lignes de la bio ; il commence désormais vers 0,86 W.
const STELES = [
  { pos: [-8.2, 0, -1.8], rotY: 12, incl: 2, cassure: 14, sens: 1, cote: 1, graine: 101 },
  { pos: [0, 0, 0], rotY: 0, incl: -3, cassure: 18, sens: 1, cote: 1, graine: 202 },
  { pos: [9.4, 0, -1.8], rotY: -12, incl: 4, cassure: 12, sens: -1, cote: -1, graine: 303 },
];
const PANNEAU = { l: 2.4, h: 5.0, y: 3.6, z: 0.505 };
const Y_BAS_PANNEAU = PANNEAU.y - PANNEAU.h / 2;           // 1,1 m

// Gravure : proportions de la texture = proportions du panneau (2,4 × 5,0 m)
const TEX_L = 1024;
const TEX_H = 2133;
// Retour client : on doit lire d'un coup d'œil D'OÙ vient le chiffre (logo de la plateforme),
// COMBIEN (gros chiffre) et un libellé court. Tout le bloc est dans la zone d'or : il se remplit
// de bas en haut (libellé, chiffre, puis logo), le compteur HTML suit le même remplissage.
const P_NOMBRE = '400 400px "Noto Serif Display"';
const P_SUFFIXE = 'italic 300 400px "Noto Serif Display"';
// Libellés : grotesque noire (la voix des Shorts d'ALPHA, reprise par l'interface), bien plus
// lisible gravée en petit qu'une Didone aux déliés fins. Choisie au chargement (choisirLibelle).
let P_LIBELLE = '500 200px "Inter Tight"';
const COMPOS = [
  { logo: 'youtube', lignes: ['ABONNÉS', 'YOUTUBE'] },
  { logo: 'tiktok', lignes: ['ABONNÉS', 'TIKTOK'] },
  { logo: 'manette', lignes: ['JEU VIDÉO', 'CRÉÉ SEUL'] },
];
// Mise en page du panneau (m) : largeur utile, bloc réservé au logo, écarts, corps maximaux
// (hauteur de capitale), interlettrage des libellés (em), suffixe « k » (part du corps).
const MISE = {
  utile: 2.1, logo: 1.0, eLogo: 0.32, eFilet: 0.26, filet: [0.5, 0.045], eLib: 0.22, eLib2: 0.12,
  capNombre: 0.86, capLib: 0.21, capLib2: 0.145, espLib: 0.12, espLib2: 0.3, ks: 0.52, ecart: 0.07,
};
// Logos redessinés en tracés vectoriels simples, aux proportions officielles, gravés puis remplis
// d'or comme le chiffre. boite : emprise du tracé ; h : hauteur gravée (m), équilibrée à l'œil ;
// creux : parties évidées (restent en pierre) ; fantome : [décalage, jour] des deux échos décalés
// de TikTok (sa signature), gravés en fins croissants séparés de la note par un jour de pierre.
const LOGOS = {
  youtube: {                              // bouton lecture : flancs à peine bombés, triangle évidé
    boite: [0, 0, 100, 70], h: 0.86,
    plein: 'M97.9 10.93C96.75 6.63 93.37 3.24 89.06 2.09C81.27 0 50 0 50 0C50 0 18.73 0 10.93 2.09'
      + 'C6.63 3.24 3.24 6.63 2.09 10.93C0 18.73 0 35 0 35C0 35 0 51.27 2.09 59.07C3.24 63.37 6.63 66.76 10.93 67.91'
      + 'C18.73 70 50 70 50 70C50 70 81.27 70 89.06 67.91C93.37 66.76 96.75 63.37 97.9 59.07'
      + 'C100 51.27 100 35 100 35C100 35 100 18.73 97.9 10.93Z',
    creux: ['M40 50L66 35L40 20Z'],
  },
  tiktok: {                               // note : hampe, drapeau creusé, tête ouverte vers la hampe
    boite: [1.57, 0, 22.43, 24], h: 1.04, fantome: [1.2, 0.38],
    plein: 'M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03'
      + 'c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94'
      + '-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49'
      + '.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37'
      + '-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61'
      + '.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z',
    creux: [],
  },
  manette: {                              // manette générique : croix directionnelle et 4 boutons
    boite: [0.4, 2, 99.6, 60.2], h: 0.76,
    plein: 'M27 2H73C85 2 92 9 95 22L99 44C101 55 95 61 88 59C84 58 81 55 78 51L74 46C72 43.5 69.5 42 66 42'
      + 'H34C30.5 42 28 43.5 26 46L22 51C19 55 16 58 12 59C5 61-1 55 1 44L5 22C8 9 15 2 27 2Z',
    creux: ['M21.5 10.5H28.5V17.5H35.5V24.5H28.5V31.5H21.5V24.5H14.5V17.5H21.5Z']
      .concat([[75, 13.5], [82.5, 21], [67.5, 21], [75, 28.5]].map(([x, y]) =>
        `M${x + 3.6} ${y}A3.6 3.6 0 1 0 ${x - 3.6} ${y}A3.6 3.6 0 1 0 ${x + 3.6} ${y}Z`)),
  },
};

// Deuxième plan : arbres morts sur des îlots (x, z, hauteur). Coucher de soleil : silhouettes retirées, îlots gardés
const AVEC_SILHOUETTES = false;
const ARBRES = [[-34, -30, 13], [-23, -47, 10.5], [-38, -12, 9], [26, -36, 14], [37, -21, 11]];
const ILOTS = ARBRES.map((a) => [a[0], a[1], 6.5]).concat([
  [-52, -64, 9], [48, -58, 8], [-27, -74, 6], [62, -24, 6], [-60, -34, 7], [20, -70, 7],
]);
const DECALAGE_SOL = -30;        // le sol (160 × 160 m) couvre z de −110 à +50

// Trait principal : 0-3 sur la paroi, 4 au pied, 9 = point de partage, 13 = sortie
const I_PIED = 4;
const I_PARTAGE = 9;
const POINT_PARTAGE = [0, 0.02, -4];
const TRAIT_PAROI = [[-20.0, 25.4], [-18.9, 17.2], [-20.7, 9.4], [-19.7, 2.6]];
const TRAIT_EAU = [[-19.6, -99.5], [-14, -80], [-9, -55], [-4, -30], [-1.5, -12], [0, -4],
  [4, -2], [12, -5], [24, -10], [40, -14]];

// ================================================================ outils
const texte = (v) => (v === null || v === undefined ? '' : String(v).trim());

// Lien sûr (http/https) ; '' si vide ou d'un autre protocole
function lienSur(v) {
  const t = texte(v);
  if (!t) return '';
  if (/^https?:\/\//i.test(t)) return t;
  if (/^\/\//.test(t)) return 'https:' + t;
  if (/^[a-z][a-z0-9+.-]*:/i.test(t)) return '';
  return 'https://' + t.replace(/^\/+/, '');
}

// Sol de basalte (y local) : fond à −0,3 m, îlots qui affleurent jusqu'à +0,15 m, éboulis au pied
// de la falaise. Les îlots sont tenus loin des stèles et du tracé du Trait.
function hauteurSol(x, z) {
  let h = -0.3 + (fbm2(x * 0.06 + 7.3, z * 0.06 - 2.1, 3, 5) - 0.5) * 0.14;
  let ilot = 0;
  let r = -1;
  for (let k = 0; k < ILOTS.length; k++) {
    const I = ILOTS[k];
    const dx = x - I[0], dz = z - I[1];
    const lim = I[2] * 1.6;
    const d2 = dx * dx + dz * dz;
    if (d2 > lim * lim) continue;
    if (r < 0) r = ridged2(x * 0.22, z * 0.22, 3, 9);
    const d = Math.sqrt(d2) / I[2] + (r - 0.5) * 0.55;
    ilot = Math.max(ilot, 1 - smoothstep(0.6, 1.25, d));
  }
  if (z < -86) {
    if (r < 0) r = ridged2(x * 0.22, z * 0.22, 3, 9);
    ilot = Math.max(ilot, Math.min(1, smoothstep(-90, -104, z) * (0.6 + 0.7 * r)));
  }
  if (ilot > 0) {
    const plateau = 0.04 + 0.11 * ridged2(x * 0.7 + 3.3, z * 0.7, 2, 13);
    h += (plateau - h) * smoothstep(0, 1, ilot);
  }
  return Math.min(h, 0.15);
}

// Falaise de Α vue depuis la plaine : crête à 26 m (plate sous la porte), relief en bruit ridged
function creteFalaise(x) {
  const loin = smoothstep(7, 26, Math.abs(x + 20));
  return 26 + (fbm2(x * 0.028 + 1.7, 3.9, 3, 41) - 0.5) * 7 * loin;
}
function surfFalaise(x, y) {
  const crete = creteFalaise(x);
  const r = ridged2(x * 0.045 + 3.1, y * 0.07 + 0.4, 4, 31);
  const strie = fbm2(x * 0.55 + 0.3, y * 0.05, 2, 37);
  const talus = 1 - smoothstep(0, 9, y);
  const recul = smoothstep(crete * 0.86, crete, y) * 3.2;
  return -110 + (r - 0.5) * 7 + (strie - 0.5) * 1.3 + talus * 5.5 - recul;
}

function geoFalaise(nx, ny) {
  const vx = nx + 1, vy = ny + 1, n = vx * vy;
  const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), ao = new Float32Array(n);
  for (let j = 0; j < vy; j++) {
    for (let i = 0; i < vx; i++) {
      const k = j * vx + i;
      const x = -150 + (300 * i) / nx;
      const v = j / ny;
      const y = Math.pow(v, 1.15) * creteFalaise(x);
      pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = surfFalaise(x, y);
      uv[k * 2] = i / nx; uv[k * 2 + 1] = v;
      ao[k] = 0.5 + 0.5 * ridged2(x * 0.045 + 3.1, y * 0.07 + 0.4, 2, 31);
    }
  }
  const idx = [];
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * vx + i, b = a + 1, c = a + vx, d = c + 1;
      idx.push(a, b, c, b, d, c);          // face tournée vers +z (la plaine)
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('ao', new THREE.BufferAttribute(ao, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Porte Λ simplifiée sur la crête (deux jambes inclinées et une pierre de faîte)
function geosPorte(o) {
  const liste = [];
  for (const s of [-1, 1]) {
    const g = new THREE.BoxGeometry(2.4, 17, 2.0, 1, 4, 1);
    g.translate(0, 8.5 - 0.6, 0);            // pied enfoncé de 0,6 m
    g.rotateZ(s * 15 * DEG);                 // inclinée de 15° vers l'intérieur
    g.translate(o[0] + s * 5.2, o[1], o[2]);
    liste.push(g);
  }
  const faite = new THREE.BoxGeometry(3.8, 1.9, 2.5, 1, 1, 1);
  faite.translate(o[0], o[1] + 16.7, o[2]);
  liste.push(faite);
  return liste;
}

function matriceStele(d) {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, d.rotY * DEG, d.incl * DEG, 'YXZ'));
  return new THREE.Matrix4().compose(new THREE.Vector3(d.pos[0], d.pos[1], d.pos[2]), q, new THREE.Vector3(1, 1, 1));
}

// Une stèle : bloc écorné, sommet cassé en biais, face avant dressée sous le panneau.
// Construite centrée (y de −4 à 4) puis remontée : pied enfoncé de 0,4 m (y de −0,4 à 7,6).
function geoStele(d, haute) {
  const g = new THREE.BoxGeometry(3.2, 8, 1, 8, 24, 3);
  ecorner(g, { amplitude: 0.12, largeurArete: 0.3, graine: d.graine, espacement: haute ? 0.2 : 0.32 });
  const pos = g.attributes.position;
  const tanA = Math.tan(d.cassure * DEG);
  for (let k = 0; k < pos.count; k++) {
    const x = pos.getX(k);
    let y = pos.getY(k);
    let z = pos.getZ(k);
    if (y > 3.0) {
      // la bande y ∈ [3, 4] est ramenée sous un plan incliné, plus une cassure bruitée de 0,12 m
      const cote = clamp((d.sens * x + 1.6) / 3.2, 0, 1);
      let hp = 4.0 - (1 - cote) * 3.2 * tanA;
      hp += (fbm2(x * 1.6 + d.graine * 0.13, z * 1.6, 3, d.graine) - 0.5) * 0.24;
      hp += (ridged2(x * 0.8 + 1.7, z * 2.3 + d.graine * 0.07, 2, d.graine + 3) - 0.5) * 0.14;
      hp = clamp(hp, 3.12, 4.05);
      y = 3.0 + clamp(y - 3.0, 0, 1) * (hp - 3.0);
    }
    if (z > 0.28) {
      // face dressée derrière le panneau (fondu de 0,14 m autour)
      const e = Math.max(Math.abs(x) - PANNEAU.l / 2, Math.abs(y) - PANNEAU.h / 2);
      const w = 1 - smoothstep(0.0, 0.14, e);
      if (w > 0) z += (0.497 - z) * w;
    }
    pos.setXYZ(k, x, y, z);
  }
  pos.needsUpdate = true;
  g.computeVertexNormals();
  g.translate(0, PANNEAU.y, 0);
  return g;
}

// Copie compacte d'une géométrie indexée, réduite à une liste de triangles
function compacter(geo, tri) {
  if (!tri.length) return null;
  const nouvel = new Int32Array(geo.attributes.position.count).fill(-1);
  const ordre = [];
  for (let k = 0; k < tri.length; k++) {
    const v = tri[k];
    if (nouvel[v] < 0) { nouvel[v] = ordre.length; ordre.push(v); }
  }
  const n = ordre.length;
  const g = new THREE.BufferGeometry();
  for (const nom of Object.keys(geo.attributes)) {
    const a = geo.attributes[nom];
    const s = a.itemSize;
    const arr = new Float32Array(n * s);
    for (let i = 0; i < n; i++) for (let c = 0; c < s; c++) arr[i * s + c] = a.array[ordre[i] * s + c];
    g.setAttribute(nom, new THREE.BufferAttribute(arr, s));
  }
  const ind = n > 65535 ? new Uint32Array(tri.length) : new Uint16Array(tri.length);
  for (let k = 0; k < tri.length; k++) ind[k] = nouvel[tri[k]];
  g.setIndex(new THREE.BufferAttribute(ind, 1));
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

// Sépare le sol : ce qui affleure (écrit la profondeur) et le fond immergé (n'écrit pas la
// profondeur, pour que les reflets géométriques passent par-dessus, sous l'eau semi-transparente)
function scinderSol(geo, seuil) {
  const pos = geo.attributes.position;
  const idx = geo.index.array;
  const haut = [], bas = [];
  for (let k = 0; k + 2 < idx.length; k += 3) {
    const a = idx[k], b = idx[k + 1], c = idx[k + 2];
    const ymax = Math.max(pos.getY(a), pos.getY(b), pos.getY(c));
    if (ymax > seuil) haut.push(a, b, c); else bas.push(a, b, c);
  }
  return [compacter(geo, haut), compacter(geo, bas)];
}

// Symétrique d'une géométrie par rapport au plan y = 0 (reflet géométrique, 6.7.11).
// plancher : y minimal avant symétrie (rien ne remonte au-dessus de l'eau) ;
// coupeU : pour un tube de Trait, les sommets posés sur l'eau sont rejetés (aU = 2 → discard).
function geoMiroir(src, o = {}) {
  const g = src.clone();
  const pos = g.getAttribute('position');
  if (o.plancher !== undefined && pos) {
    for (let k = 0; k < pos.count; k++) if (pos.getY(k) < o.plancher) pos.setY(k, o.plancher);
  }
  if (o.coupeU !== undefined) {
    const c = g.getAttribute('aCentre'), u = g.getAttribute('aU');
    if (c && u) for (let k = 0; k < c.count; k++) if (c.getY(k) < o.coupeU) u.setX(k, 2.0);
  }
  for (const nom of ['position', 'normal', 'aCentre', 'aDir', 'tangent']) {
    const a = g.getAttribute(nom);
    if (!a || a.itemSize < 2 || !a.array) continue;
    for (let k = 0; k < a.count; k++) a.array[k * a.itemSize + 1] = -a.array[k * a.itemSize + 1];
    a.needsUpdate = true;
  }
  const idx = g.getIndex();
  if (idx) {
    const a = idx.array;
    for (let k = 0; k + 2 < a.length; k += 3) { const t = a[k + 1]; a[k + 1] = a[k + 2]; a[k + 2] = t; }
    idx.needsUpdate = true;
  } else {
    for (const nom of Object.keys(g.attributes)) {
      const at = g.attributes[nom], s = at.itemSize, arr = at.array;
      for (let v = 0; v + 2 < at.count; v += 3) {
        for (let c = 0; c < s; c++) {
          const i1 = (v + 1) * s + c, i2 = (v + 2) * s + c;
          const t = arr[i1]; arr[i1] = arr[i2]; arr[i2] = t;
        }
      }
      at.needsUpdate = true;
    }
  }
  g.computeBoundingBox();
  g.computeBoundingSphere();
  if (o.marge && g.boundingSphere) { g.boundingSphere.radius += o.marge; g.boundingBox.expandByScalar(o.marge); }
  return g;
}

// ---------------------------------------------------------------- gravure des panneaux (SDF maison)
// texte3d.gravureSDF ne grave que du texte : les logos demandent des tracés vectoriels, d'où ce
// petit graveur local. Même encodage : valeur = 0,5 + 0,5 · clamp(dSignée / rayon, −1, 1),
// distance positive à l'intérieur (0,5 = bord), texture RedFormat, v = 1 en haut.

// « 25,8 k » → nombre « 25,8 » (Didone) + suffixe « k » (italique, plus petit, même ligne de base)
function decouper(valeur) {
  const s = texte(valeur);
  const m = s.match(/^([+\-−]?\d[\d\s  .,]*)\s*(.*)$/);
  if (!m) return { nombre: s, suffixe: '' };
  return { nombre: m[1].trim(), suffixe: texte(m[2]) };
}

const INF = 1e20;
// Transformée de distance euclidienne de Felzenszwalb (passe 1D, enveloppe de paraboles)
function edt1d(grille, depart, pas, n, f, v, z) {
  v[0] = 0;
  z[0] = -INF;
  z[1] = INF;
  f[0] = grille[depart];
  for (let q = 1, k = 0, s = 0; q < n; q++) {
    f[q] = grille[depart + q * pas];
    const q2 = q * q;
    do {
      const r = v[k];
      s = (f[q] - f[r] + q2 - r * r) / (q - r) / 2;
    } while (s <= z[k] && --k > -1);
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = INF;
  }
  for (let q = 0, k = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const r = v[k];
    const qr = q - r;
    grille[depart + q * pas] = f[r] + qr * qr;
  }
}
function edt2d(grille, w, h, f, v, z) {
  for (let x = 0; x < w; x++) edt1d(grille, x, w, h, f, v, z);
  for (let y = 0; y < h; y++) edt1d(grille, y * w, 1, w, f, v, z);
}
// Distances signées (px, positives à l'intérieur) d'une zone du canvas ; bord sous-pixel par l'alpha
function distancesSignees(g, x0, y0, w, h) {
  const img = g.getImageData(x0, y0, w, h).data;
  const n = w * h;
  const ext = new Float32Array(n);
  const int = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = img[i * 4 + 3] / 255;
    if (a >= 0.999) { ext[i] = 0; int[i] = INF; }
    else if (a <= 0.001) { ext[i] = INF; int[i] = 0; }
    else {
      const d = 0.5 - a;
      ext[i] = d > 0 ? d * d : 0;
      int[i] = d < 0 ? d * d : 0;
    }
  }
  const L = Math.max(w, h);
  const f = new Float32Array(L);
  const v = new Int32Array(L);
  const z = new Float32Array(L + 1);
  edt2d(ext, w, h, f, v, z);
  edt2d(int, w, h, f, v, z);
  for (let i = 0; i < n; i++) ext[i] = Math.sqrt(int[i]) - Math.sqrt(ext[i]);
  return ext;
}
const encoder = (d, R) => Math.round(255 * (0.5 + 0.5 * Math.max(-1, Math.min(1, d / R))));

// Une famille est-elle réellement disponible (système ou police web chargée) ? Test de chasse.
function familleDispo(nom) {
  try {
    const g = document.createElement('canvas').getContext('2d');
    const t = 'ABONNÉS JEU VIDÉO 0123456789';
    for (const repli of ['monospace', 'serif']) {
      g.font = '100px ' + repli;
      const a = g.measureText(t).width;
      g.font = `100px "${nom}", ${repli}`;
      if (Math.abs(g.measureText(t).width - a) > 0.5) return true;
    }
  } catch (e) { /* indisponible */ }
  return false;
}
// Arial Black (système) ; sinon Archivo Black (si la page le charge via Google Fonts) ;
// sinon Inter Tight 500 (toujours chargée).
async function choisirLibelle() {
  if (familleDispo('Arial Black')) { P_LIBELLE = '400 200px "Arial Black"'; return; }
  try {
    if (document.fonts && document.fonts.load) {
      await Promise.race([
        document.fonts.load('400 200px "Archivo Black"', 'ABONNÉSYOUTUBETIKTOKJEUVIDÉOCRÉÉSEUL'),
        new Promise((ok) => setTimeout(ok, 1500)),
      ]);
    }
  } catch (e) { /* repli ci-dessous */ }
  if (familleDispo('Archivo Black')) P_LIBELLE = '400 200px "Archivo Black"';
}

// Police canvas réglée pour une hauteur de capitale donnée (px) ; renvoie le corps
function regler(g, police, capPx) {
  const base = policeCanvas(police);
  const avec = (t) => base.replace(/(\d+(?:\.\d+)?)px/, t.toFixed(2) + 'px');
  g.font = avec(200);
  const cap = g.measureText('H').actualBoundingBoxAscent || 140;
  const t = (200 * Math.max(1, capPx)) / cap;
  g.font = avec(t);
  return t;
}
// Encre réelle d'une ligne ; espPx > 0 : interlettrage, lettre par lettre (sans crénage)
function mesurerLigne(g, t, espPx) {
  if (!espPx) {
    const m = g.measureText(t);
    const gauche = m.actualBoundingBoxLeft || 0;
    return {
      largeur: gauche + (m.actualBoundingBoxRight || m.width), gauche,
      asc: m.actualBoundingBoxAscent || 0, desc: m.actualBoundingBoxDescent || 0, pos: null, car: null,
    };
  }
  const car = Array.from(t);
  const pos = [];
  let x = 0, min = Infinity, max = -Infinity, asc = 0, desc = 0;
  for (const c of car) {
    const m = g.measureText(c);
    pos.push(x);
    min = Math.min(min, x - (m.actualBoundingBoxLeft || 0));
    max = Math.max(max, x + (m.actualBoundingBoxRight || m.width));
    asc = Math.max(asc, m.actualBoundingBoxAscent || 0);
    desc = Math.max(desc, m.actualBoundingBoxDescent || 0);
    x += m.width + espPx;
  }
  if (!car.length) { min = 0; max = 0; }
  return { largeur: max - min, gauche: -min, asc, desc, pos, car };
}
function ecrireLigne(g, t, x, y, mes) {
  if (!mes.pos) { g.fillText(t, x, y); return; }
  mes.car.forEach((c, k) => g.fillText(c, x + mes.pos[k], y));
}

// Largeurs d'encre rapportées à la capitale (indépendantes du corps)
function ratioNombre(g, c) {
  regler(g, P_NOMBRE, 100);
  let w = mesurerLigne(g, c.nombre, 0).largeur;
  if (c.suffixe) {
    regler(g, P_SUFFIXE, 100 * MISE.ks);
    w += 100 * MISE.ecart + mesurerLigne(g, c.suffixe, 0).largeur;
  }
  return w / 100;
}
function ratioLigne(g, t, esp) {
  if (!t) return 0;
  const corps = regler(g, P_LIBELLE, 100);
  return mesurerLigne(g, t, esp * corps).largeur / 100;
}
// Même corps sur les trois stèles (chiffre, libellés), borné par la largeur utile
function taillesPartagees(compos) {
  const g = document.createElement('canvas').getContext('2d');
  let capN = MISE.capNombre, capL1 = MISE.capLib, capL2 = MISE.capLib2;
  for (const c of compos) {
    if (!c) continue;
    capN = Math.min(capN, MISE.utile / Math.max(0.1, ratioNombre(g, c)));
    capL1 = Math.min(capL1, MISE.utile / Math.max(0.1, ratioLigne(g, c.lignes[0], MISE.espLib)));
    capL2 = Math.min(capL2, MISE.utile / Math.max(0.1, ratioLigne(g, c.lignes[1], MISE.espLib2)));
  }
  return { capN: Math.max(0.2, capN), capL1: Math.max(0.07, capL1), capL2: Math.max(0.05, capL2) };
}

// Logo centré en (cx, cy), haut de hPx ; renvoie sa boîte (px)
function dessinerLogo(g, def, cx, cy, hPx) {
  const b = def.boite;
  const d = def.fantome ? def.fantome[0] : 0;
  const bw = b[2] - b[0] + 2 * d, bh = b[3] - b[1] + 2 * d;
  const s = hPx / bh;
  const ox = cx - (bw * s) / 2 - (b[0] - d) * s;
  const oy = cy - (bh * s) / 2 - (b[1] - d) * s;
  const plein = new Path2D(def.plein);
  const creux = (def.creux || []).map((t) => new Path2D(t));
  const placer = (dx, dy) => g.setTransform(s, 0, 0, s, ox + dx * s, oy + dy * s);
  g.save();
  if (def.fantome) {
    // échos décalés (haut-gauche, bas-droite), puis jour de pierre autour de la note
    placer(-d, -d); g.fill(plein);
    placer(d, d); g.fill(plein);
    placer(0, 0);
    g.globalCompositeOperation = 'destination-out';
    g.fill(plein);
    g.lineWidth = 2 * def.fantome[1];
    g.lineJoin = 'round';
    g.stroke(plein);
    g.globalCompositeOperation = 'source-over';
  }
  placer(0, 0);
  g.fill(plein);
  if (creux.length) {
    g.globalCompositeOperation = 'destination-out';
    for (const c of creux) g.fill(c);
  }
  g.restore();
  return { x0: cx - (bw * s) / 2, x1: cx + (bw * s) / 2, y0: cy - (bh * s) / 2, y1: cy + (bh * s) / 2 };
}

// Chiffre (et suffixe) centré, ligne de base yBase ; renvoie sa boîte (px)
function dessinerNombre(g, c, cx, yBase, capPx) {
  regler(g, P_NOMBRE, capPx);
  const mN = mesurerLigne(g, c.nombre, 0);
  let mS = null;
  if (c.suffixe) { regler(g, P_SUFFIXE, capPx * MISE.ks); mS = mesurerLigne(g, c.suffixe, 0); }
  const ecart = mS ? capPx * MISE.ecart : 0;
  const total = mN.largeur + ecart + (mS ? mS.largeur : 0);
  const x0 = cx - total / 2;
  regler(g, P_NOMBRE, capPx);
  ecrireLigne(g, c.nombre, x0 + mN.gauche, yBase, mN);
  let asc = mN.asc, desc = mN.desc;
  if (mS) {
    regler(g, P_SUFFIXE, capPx * MISE.ks);
    ecrireLigne(g, c.suffixe, x0 + mN.largeur + ecart + mS.gauche, yBase, mS);
    asc = Math.max(asc, mS.asc);
    desc = Math.max(desc, mS.desc);
  }
  return { x0, x1: x0 + total, y0: yBase - asc, y1: yBase + desc };
}

// Libellé centré en capitales espacées ; renvoie sa boîte (px), ou null s'il est vide
function dessinerLigne(g, t, cx, yBase, capPx, esp) {
  if (!t) return null;
  const corps = regler(g, P_LIBELLE, capPx);
  const m = mesurerLigne(g, t, esp * corps);
  const x0 = cx - m.largeur / 2;
  ecrireLigne(g, t, x0 + m.gauche, yBase, m);
  return { x0, x1: x0 + m.largeur, y0: yBase - m.asc, y1: yBase + m.desc };
}

// Compose le panneau : logo, chiffre, filet en losange, libellé, sous-libellé (bloc centré)
function composer(g, W, pxm, c, t) {
  const boites = [];
  const cx = W / 2;
  const hBloc = MISE.logo + MISE.eLogo + t.capN + MISE.eFilet + MISE.filet[1] + MISE.eLib + t.capL1 + MISE.eLib2 + t.capL2;
  let y = Math.max(0.2, (PANNEAU.h - hBloc) / 2);          // en mètres depuis le haut du panneau
  const def = LOGOS[c.logo];
  if (def) {
    try { boites.push(dessinerLogo(g, def, cx, (y + MISE.logo / 2) * pxm, def.h * pxm)); } catch (e) { console.warn('[beta] logo', c.logo, e); }
  }
  y += MISE.logo + MISE.eLogo + t.capN;
  boites.push(dessinerNombre(g, c, cx, y * pxm, t.capN * pxm));
  y += MISE.eFilet;
  {
    const fw = MISE.filet[0] * pxm, fh = MISE.filet[1] * pxm, yc = y * pxm + fh / 2;
    g.beginPath();
    g.moveTo(cx - fw / 2, yc);
    g.lineTo(cx, yc - fh / 2);
    g.lineTo(cx + fw / 2, yc);
    g.lineTo(cx, yc + fh / 2);
    g.closePath();
    g.fill();
    boites.push({ x0: cx - fw / 2, x1: cx + fw / 2, y0: yc - fh / 2, y1: yc + fh / 2 });
  }
  y += MISE.filet[1] + MISE.eLib + t.capL1;
  const l1 = dessinerLigne(g, c.lignes[0], cx, y * pxm, t.capL1 * pxm, MISE.espLib);
  y += MISE.eLib2 + t.capL2;
  const l2 = dessinerLigne(g, c.lignes[1], cx, y * pxm, t.capL2 * pxm, MISE.espLib2);
  if (l1) boites.push(l1);
  if (l2) boites.push(l2);
  return { boites, bas: l2 || l1 || boites[boites.length - 1] };
}

// Grave un panneau : canvas → SDF par boîte d'encre → DataTexture. Zones en UV (v vers le haut).
function graverPanneau(c, t, haute) {
  const f = Math.min(1, Math.sqrt((haute ? 0.9e6 : 0.45e6) / (TEX_L * TEX_H)));
  const W = Math.max(16, Math.round(TEX_L * f));
  const H = Math.max(16, Math.round(TEX_H * f));
  const R = Math.max(1.5, 16 * f);
  const pxm = H / PANNEAU.h;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d', { willReadFrequently: true });
  if (!g) return null;
  g.fillStyle = '#ffffff';
  g.strokeStyle = '#ffffff';
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  const { boites, bas } = composer(g, W, pxm, c, t);
  const out = new Uint8Array(W * H);
  const pad = Math.ceil(R) + 2;
  let xMin = Infinity, xMax = -Infinity, yMin = Infinity, yMax = -Infinity;
  for (const b of boites) {
    if (!b) continue;
    xMin = Math.min(xMin, b.x0); xMax = Math.max(xMax, b.x1);
    yMin = Math.min(yMin, b.y0); yMax = Math.max(yMax, b.y1);
    const x0 = Math.max(0, Math.floor(b.x0) - pad), x1 = Math.min(W, Math.ceil(b.x1) + pad);
    const y0 = Math.max(0, Math.floor(b.y0) - pad), y1 = Math.min(H, Math.ceil(b.y1) + pad);
    const w = x1 - x0, h = y1 - y0;
    if (w <= 1 || h <= 1) continue;
    const sd = distancesSignees(g, x0, y0, w, h);
    for (let y = 0; y < h; y++) {
      const ligne = (H - 1 - (y0 + y)) * W + x0;            // retournée : v = 1 en haut
      for (let x = 0; x < w; x++) {
        const val = encoder(sd[y * w + x], R);
        if (val > out[ligne + x]) out[ligne + x] = val;
      }
    }
  }
  if (!Number.isFinite(yMin)) return null;
  const tex = new THREE.DataTexture(out, W, H, THREE.RedFormat, THREE.UnsignedByteType);
  tex.unpackAlignment = 1;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.flipY = false;
  tex.name = 'beta-panneau-' + c.logo;
  tex.needsUpdate = true;
  return {
    texture: tex,
    zone: [Math.max(0, 1 - yMax / H - 0.006), Math.min(1, 1 - yMin / H + 0.006)],
    bloc: [xMin / W, xMax / W],
    bas: bas ? { u0: bas.x0 / W, u1: bas.x1 / W, v: 1 - (bas.y0 + bas.y1) / 2 / H } : null,
  };
}

// ---------------------------------------------------------------- atlas des silhouettes
// Les cartes (arbres morts, colosses) sont dessinées une fois par silhouettes.js ; on les recopie
// dans un atlas pour les rendre toutes dans l'unique appel de dessin des voiles.
function creerAtlas() {
  if (typeof document === 'undefined') return null;
  const W = 1024, H = 512, M = 8;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d');
  if (!g) return null;
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  const rects = {};
  ['arbreMort', 'colosses'].forEach((nom, k) => {
    let src = null;
    try { src = canvasSilhouette(nom); } catch (e) { src = null; }
    if (!src || !src.width || !src.height) return;
    const cell = W / 2;
    const s = Math.min((cell - 2 * M) / src.width, (H - M) / src.height);
    const w = src.width * s, h = src.height * s;
    const ox = k * cell + (cell - w) / 2, oy = H - h;    // base posée en bas de la case
    g.drawImage(src, ox, oy, w, h);
    rects[nom] = { u0: ox / W, v0: 0, u1: (ox + w) / W, v1: h / H, ratio: src.width / src.height };
  });
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 4;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.name = 'beta-atlas-silhouettes';
  tex.needsUpdate = true;
  return { texture: tex, rects };
}

// ================================================================ les voiles (un seul appel de dessin)
// Types : 0 brume basse, 1 vapeur, 2 ride lumineuse (couchée sur l'eau), 3 goutte d'or,
// 4 carte silhouette (atlas). Alpha prémultiplié : le mélange normal (brume) et l'additif
// (rides, gouttes, liseré du flash) cohabitent dans le même appel.
const VOILES_VS = /* glsl */`
#include <common>
#include <fog_pars_vertex>
attribute vec3 iCentre;
attribute vec2 iTaille;
attribute float iType;
attribute vec4 iP;
attribute vec4 iAtlas;
uniform float uProjEchelle;
varying vec2 vUv;
varying vec2 vUvA;
varying float vType;
varying vec4 vP;
varying float vY;
varying float vDist;
void main() {
	vUv = uv;
	vType = iType;
	vP = iP;
	vUvA = mix( iAtlas.xy, iAtlas.zw, uv );
	vec3 c = ( modelMatrix * vec4( iCentre, 1.0 ) ).xyz;
	vec3 w;
	if ( iType > 3.5 ) {
		// carte : face caméra autour de Y, base au centre
		vec3 v = cameraPosition - c;
		v.y = 0.0;
		float l = length( v );
		vec3 f = l > 1e-4 ? v / l : vec3( 0.0, 0.0, 1.0 );
		vec3 droite = vec3( f.z, 0.0, - f.x );
		w = c + droite * ( position.x * iTaille.x ) + vec3( 0.0, ( position.y + 0.5 ) * iTaille.y, 0.0 );
	} else if ( iType > 1.5 && iType < 2.5 ) {
		// ride : couchée sur l'eau
		w = c + vec3( position.x * iTaille.x, 0.0, - position.y * iTaille.y );
	} else {
		// sprite face caméra
		vec3 droite = vec3( viewMatrix[ 0 ][ 0 ], viewMatrix[ 1 ][ 0 ], viewMatrix[ 2 ][ 0 ] );
		vec3 haut = vec3( viewMatrix[ 0 ][ 1 ], viewMatrix[ 1 ][ 1 ], viewMatrix[ 2 ][ 1 ] );
		vec2 t = iTaille;
		if ( iType > 2.5 && iTaille.x > 0.0 ) {
			// goutte : jamais moins de 3 px à l'écran
			float d = distance( cameraPosition, c );
			t = max( t, vec2( d * 3.0 / max( uProjEchelle, 1.0 ) ) );
		}
		w = c + droite * ( position.x * t.x ) + haut * ( position.y * t.y );
	}
	vY = w.y - modelMatrix[ 3 ].y;
	vec4 mvPosition = viewMatrix * vec4( w, 1.0 );
	vDist = - mvPosition.z;
	gl_Position = projectionMatrix * mvPosition;
	#include <fog_vertex>
}
`;

const VOILES_FS = /* glsl */`
#include <common>
#include <fog_pars_fragment>
uniform sampler2D uAtlas;
uniform sampler2D uBruit2D;
uniform float uBruitPret;
uniform float uTemps;
uniform float uFlash;
uniform float uFlashLent;
uniform vec3 uFlashCouleur;
uniform vec3 uCouleurBrume;
uniform vec3 uCouleurVapeur;
uniform vec3 uOrChaud;
uniform vec3 uOrBlanc;
uniform vec3 uLisere;
varying vec2 vUv;
varying vec2 vUvA;
varying float vType;
varying vec4 vP;
varying float vY;
varying float vDist;
void main() {
	float fogF = 0.0;
	vec3 fogC = vec3( 0.0 );
	#ifdef USE_FOG
		#ifdef FOG_EXP2
			fogF = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
		#else
			fogF = smoothstep( fogNear, fogFar, vFogDepth );
		#endif
		fogC = fogColor;
	#endif
	// lectures de texture hors des branches (dérivées toujours valides)
	vec4 carte = texture2D( uAtlas, vUvA );
	float gm = length( vec2( dFdx( carte.r ), dFdy( carte.r ) ) );
	vec2 bq = vUv * 0.62 + vec2( vP.y * 7.31, vP.y * 3.17 ) + vec2( uTemps * 0.006, - uTemps * 0.011 );
	float n1 = texture2D( uBruit2D, bq ).r;
	float n2 = texture2D( uBruit2D, bq * 2.37 + 0.41 ).r;
	float nb = mix( 0.62, n1 * 0.65 + n2 * 0.35, uBruitPret );
	vec2 q = vUv - 0.5;
	float r = length( q ) * 2.0;
	float fl = clamp( uFlash, 0.0, 1.0 );
	vec3 col = vec3( 0.0 );
	vec3 add = vec3( 0.0 );
	float a = 0.0;
	if ( vType < 0.5 ) {
		// brume basse : nappe douce, jamais coupée par l'eau, effacée près de la caméra
		float forme = exp( - r * r * 3.2 ) * smoothstep( 0.28, 0.78, nb + 0.22 * ( 1.0 - r ) );
		a = vP.x * forme * smoothstep( 0.0, 0.7, vY ) * smoothstep( 2.5, 11.0, vDist );
		col = uCouleurBrume + uFlashCouleur * ( fl * 0.55 );
		col = mix( col, fogC, fogF * 0.7 );
	} else if ( vType < 1.5 ) {
		// vapeur : bouffée qui monte, dorée par en dessous tant qu'elle est chaude
		float forme = exp( - r * r * 3.0 ) * smoothstep( 0.18, 0.72, nb + 0.3 * ( 1.0 - r ) );
		a = vP.x * forme * smoothstep( 0.0, 0.22, vY ) * smoothstep( 0.6, 2.6, vDist );
		float chaud = vP.z * ( 1.0 - smoothstep( 0.05, 0.75, vUv.y ) );
		col = mix( uCouleurVapeur, uOrChaud * 1.1, chaud ) + uFlashCouleur * ( fl * 0.5 );
		col = mix( col, fogC, fogF * 0.6 );
	} else if ( vType < 2.5 ) {
		// ride lumineuse : reflet d'or qui s'élargit sur l'eau
		float age = clamp( vP.x, 0.0, 1.0 );
		float R = 0.08 + age * 0.86;
		float d1 = ( r - R ) / 0.04;
		float d2 = ( r - R * 0.6 ) / 0.035;
		float an = exp( - d1 * d1 ) + 0.45 * exp( - d2 * d2 ) * step( 0.18, age );
		add = uOrBlanc * ( an * vP.y * ( 1.0 - age ) * ( 1.0 - age ) * ( 1.0 - fogF ) );
	} else if ( vType < 3.5 ) {
		// goutte d'or : cœur chauffé à blanc, halo d'or
		float coeur = exp( - r * r * 20.0 );
		float halo = exp( - r * r * 4.5 ) * 0.4;
		add = ( uOrBlanc * ( coeur * 5.0 ) + uOrChaud * ( halo * 2.0 ) ) * ( vP.x * ( 1.0 - fogF ) );
	} else {
		// carte silhouette : encre, révélée par l'éclair, liseré bleu glace tiré du masque
		float m = carte.r;
		float bord = smoothstep( 0.03, 0.25, gm );
		a = m * clamp( vP.x + 0.88 * uFlashLent, 0.0, 1.0 ) * smoothstep( 0.0, 0.12, vUv.y );
		col = mix( vec3( 0.0196, 0.0196, 0.0235 ), fogC, fogF * vP.y );
		col += uFlashCouleur * ( carte.g * uFlashLent * 0.16 );
		add = uLisere * ( bord * fl * 1.4 * m );
	}
	if ( a < 0.002 && dot( add, add ) < 1e-7 ) discard;
	gl_FragColor = vec4( col * a + add, a );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}
`;

function creerVoiles(U, o) {
  const cartes = o.cartes || [];
  const rng = o.rng;
  const nC = cartes.length, nB = o.nBrume, nV = o.nVapeur, nA = o.nAnneaux, nP = o.nPerles;
  const iB = nC, iV = iB + nB, iA = iV + nV, iP = iA + nA;
  const N = Math.max(1, iP + nP);
  const C = new Float32Array(N * 3), T = new Float32Array(N * 2), TY = new Float32Array(N);
  const P = new Float32Array(N * 4), A = new Float32Array(N * 4);
  for (let k = 0; k < N; k++) TY[k] = k < iB ? 4 : k < iV ? 0 : k < iA ? 1 : k < iP ? 2 : 3;

  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0], 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
  geo.setIndex([0, 1, 2, 2, 1, 3]);
  const aC = new THREE.InstancedBufferAttribute(C, 3); aC.setUsage(THREE.DynamicDrawUsage);
  const aT = new THREE.InstancedBufferAttribute(T, 2); aT.setUsage(THREE.DynamicDrawUsage);
  const aP = new THREE.InstancedBufferAttribute(P, 4); aP.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('iCentre', aC);
  geo.setAttribute('iTaille', aT);
  geo.setAttribute('iType', new THREE.InstancedBufferAttribute(TY, 1));
  geo.setAttribute('iP', aP);
  geo.setAttribute('iAtlas', new THREE.InstancedBufferAttribute(A, 4));
  geo.instanceCount = N;

  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    uBruitPret: { value: 0 },
    uCouleurBrume: { value: new THREE.Color('#4B5664') },
    uCouleurVapeur: { value: new THREE.Color('#9AA5B1') },
    uOrChaud: { value: new THREE.Color('#FFB21E') },
    uOrBlanc: { value: new THREE.Color('#FFE7A3') },
    uLisere: { value: new THREE.Color('#9FD8FF') },
  }]);
  const repli = (nom, v) => (U && U[nom] && 'value' in U[nom] ? U[nom] : { value: v });
  Object.assign(uniforms, {
    uAtlas: { value: o.atlas || null },                  // après merge : la texture n'est pas clonée
    uTemps: repli('uTemps', 0),
    uFlash: repli('uFlash', 0),
    uFlashLent: repli('uFlashLent', 0),
    uFlashCouleur: repli('uFlashCouleur', new THREE.Color('#DDF3FF')),
    uBruit2D: repli('uBruit2D', null),
    uProjEchelle: repli('uProjEchelle', 1000),
  });
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VOILES_VS,
    fragmentShader: VOILES_FS,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    fog: true,
    side: THREE.DoubleSide,
    forceSinglePass: true,                                // plans simples : une passe, un programme
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  mat.customProgramCacheKey = () => 'beta-voiles-v1';
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'beta-voiles';
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;                                   // après l'eau et les halos du Trait

  function ecrire(k, x, y, z, w, h, p0, p1, p2, p3) {
    C[k * 3] = x; C[k * 3 + 1] = y; C[k * 3 + 2] = z;
    T[k * 2] = w; T[k * 2 + 1] = h;
    P[k * 4] = p0; P[k * 4 + 1] = p1; P[k * 4 + 2] = p2; P[k * 4 + 3] = p3;
  }
  const cacher = (k) => ecrire(k, 0, -50, 0, 0, 0, 0, 0, 0, 0);

  // cartes : statiques
  cartes.forEach((c, k) => {
    ecrire(k, c.x, c.y, c.z, c.w, c.h, c.op, c.fog, 0, 0);
    const r = c.rect;
    const flip = !!c.miroir;
    A[k * 4] = flip ? r.u1 : r.u0; A[k * 4 + 1] = r.v0; A[k * 4 + 2] = flip ? r.u0 : r.u1; A[k * 4 + 3] = r.v1;
  });

  // brume basse : 20 à 30 m, y de 0,3 à 1,5 m, opacité 0,16, dérive de 0,4 m/s
  const brume = [];
  for (let k = 0; k < nB; k++) {
    let x = 0, z = 0, essai = 0;
    do { x = lerp(-66, 66, rng()); z = lerp(-72, 26, rng()); essai++; } while (essai < 16 && o.exclure && o.exclure(x, z));
    const ang = 0.25 + (rng() - 0.5) * 0.6;
    const v = 0.4 * (0.7 + rng() * 0.6);
    brume.push({ x, y: lerp(0.3, 1.5, rng()), z, s: lerp(20, 30, rng()), vx: Math.cos(ang) * v, vz: Math.sin(ang) * v,
      op: 0.16 * (0.8 + rng() * 0.4), g: rng() });
  }
  const vap = [];
  for (let k = 0; k < nV; k++) vap.push({ on: false, x: 0, y: 0, z: 0, age: 0, vie: 1, s0: 0.5, s1: 2, ch: 0, vy: 0.5, g: 0 });
  const ann = [];
  for (let k = 0; k < nA; k++) ann.push({ on: false, x: 0, z: 0, age: 0, I: 1 });
  const per = [];
  for (let k = 0; k < nP; k++) per.push({ on: false, x: 0, y: 0, z: 0, I: 0 });
  let iVap = 0, iAnn = 0;
  for (let k = iB; k < N; k++) cacher(k);

  return {
    mesh,
    vapeur(x, y, z, chaleur = 0.8, echelle = 1) {
      if (!nV) return;
      const v = vap[iVap];
      iVap = (iVap + 1) % nV;
      v.on = true;
      v.x = x + (rng() - 0.5) * 0.3; v.y = y; v.z = z + (rng() - 0.5) * 0.3;
      v.age = 0; v.vie = 2.2 + rng() * 1.2;
      v.s0 = 0.45 * echelle; v.s1 = (1.8 + rng() * 0.9) * echelle;
      v.ch = clamp(chaleur, 0, 1); v.vy = 0.45 + rng() * 0.3; v.g = rng();
    },
    anneau(x, z, I = 1) {
      if (!nA) return;
      const a = ann[iAnn];
      iAnn = (iAnn + 1) % nA;
      a.on = true; a.x = x; a.z = z; a.age = 0; a.I = I;
    },
    perle(k, v, I = 1) {
      const p = per[k];
      if (!p) return;
      if (!v) { p.on = false; return; }
      p.on = true; p.x = v.x; p.y = v.y; p.z = v.z; p.I = I;
    },
    update(t, dt) {
      const vent = U && U.uVent && U.uVent.value ? U.uVent.value : null;
      const wx = vent ? vent.x * 2.0 : 0.4, wz = vent ? vent.y * 2.0 : 0;
      for (let k = 0; k < nB; k++) {
        const b = brume[k];
        b.x += b.vx * dt; b.z += b.vz * dt;
        if (b.x > 70) b.x -= 140; else if (b.x < -70) b.x += 140;
        if (b.z > 30) b.z -= 106; else if (b.z < -76) b.z += 106;
        ecrire(iB + k, b.x, b.y, b.z, b.s, b.s * 0.42, b.op, b.g, 0, 0);
      }
      for (let k = 0; k < nV; k++) {
        const v = vap[k];
        if (!v.on) { cacher(iV + k); continue; }
        v.age += dt;
        if (v.age >= v.vie) { v.on = false; cacher(iV + k); continue; }
        const a = v.age / v.vie;
        v.y += v.vy * dt * (1 - a * 0.6);
        v.x += wx * dt * 0.5; v.z += wz * dt * 0.5;
        const s = lerp(v.s0, v.s1, Math.sqrt(a));
        const op = 0.34 * smoothstep(0, 0.12, a) * Math.pow(1 - a, 1.6);
        ecrire(iV + k, v.x, v.y, v.z, s, s, op, v.g, v.ch * (1 - a), 0);
      }
      for (let k = 0; k < nA; k++) {
        const r = ann[k];
        if (!r.on) { cacher(iA + k); continue; }
        r.age += dt / 0.9;
        if (r.age >= 1) { r.on = false; cacher(iA + k); continue; }
        ecrire(iA + k, r.x, 0.015, r.z, 1.3, 1.3, r.age, r.I, 0, 0);
      }
      for (let k = 0; k < nP; k++) {
        const p = per[k];
        if (!p.on) { cacher(iP + k); continue; }
        ecrire(iP + k, p.x, p.y, p.z, 0.065, 0.065, p.I, 0, 0, 0);
      }
      aC.needsUpdate = true;
      aT.needsUpdate = true;
      aP.needsUpdate = true;
      uniforms.uBruitPret.value = uniforms.uBruit2D.value ? 1 : 0;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}

// ================================================================ creer (6.6.1)
export async function creer(ctx) {
  ctx = ctx || {};
  const U = ctx.U || U_PARTAGE;
  const haute = ctx.qualite !== 'basse';
  const ceder = typeof ctx.ceder === 'function' ? () => ctx.ceder() : () => Promise.resolve();
  const aleatoire = (g) => (typeof ctx.aleatoire === 'function' ? ctx.aleatoire(g) : mulberry32(g));
  const rng = aleatoire(2207);
  const rngFx = aleatoire(911);                    // tirages des effets (vapeur, gouttes)
  const origine = ctx.origine && ctx.origine.isVector3 ? ctx.origine.clone() : new THREE.Vector3(0, 0, -1000);
  const contenu = ctx.contenu || (typeof window !== 'undefined' ? window.PORTFOLIO : null) || {};
  const chiffres = contenu.chiffres || {};
  const liens = contenu.liens || {};

  const groupe = new THREE.Group();
  groupe.name = 'chapitre-beta';
  const jetables = [];
  const garder = (o) => { if (o) jetables.push(o); return o; };
  const retraits = [];

  const jouer = (nom, prm) => { try { if (ctx.son && typeof ctx.son.jouer === 'function') ctx.son.jouer(nom, prm); } catch (e) { /* rien */ } };

  // Données (D13) : une valeur vide donne un panneau lisse, sans gravure ni étiquette
  const valeurs = [texte(chiffres.youtubeAbonnes), texte(chiffres.tiktokAbonnes), '1'];
  const urls = [lienSur(liens.youtube), lienSur(liens.tiktok), ''];

  // ------------------------------------------------------------ 1. gravures SDF des panneaux
  try { await chargerPolices(); } catch (e) { /* repli Georgia géré par texte3d */ }
  // logo + chiffre + libellé court, gravés et remplis d'or ensemble (retour client)
  try { await choisirLibelle(); } catch (e) { /* Inter Tight par défaut */ }
  const compos = valeurs.map((v, i) => (v ? Object.assign({ logo: COMPOS[i].logo, lignes: COMPOS[i].lignes }, decouper(v)) : null));
  let tailles = null;
  try { tailles = taillesPartagees(compos); } catch (e) { console.warn('[beta] mesure des gravures', e); tailles = null; }
  const sdfs = [], zones = [], blocs = [], bas = [];
  for (let i = 0; i < 3; i++) {
    let sdf = null, zone = [0.2, 0.8], bloc = [0.25, 0.75], b = null;
    if (compos[i] && tailles) {
      try {
        const r = graverPanneau(compos[i], tailles, haute);
        if (r && r.texture) { sdf = r.texture; zone = r.zone; bloc = r.bloc; b = r.bas; }
      } catch (e) {
        console.warn('[beta] gravure du panneau', i, e);
        sdf = null;
      }
      await ceder();
    }
    if (sdf) garder(sdf);
    sdfs.push(sdf);
    zones.push(zone);
    blocs.push(bloc);
    bas.push(b);
  }

  // ------------------------------------------------------------ 2. les trois stèles (héros)
  const matrices = STELES.map(matriceStele);
  const normales = matrices.map((M) => new THREE.Vector3(0, 0, 1).transformDirection(M));
  const enMonde = (i, x, y, z, out = new THREE.Vector3()) => out.set(x, y, z).applyMatrix4(matrices[i]);
  const geosSteles = [];
  for (let i = 0; i < 3; i++) {
    const g = geoStele(STELES[i], haute);
    g.applyMatrix4(matrices[i]);
    geosSteles.push(g);
    await ceder();
  }
  const geoSteles = garder(fusionner(geosSteles));
  for (const g of geosSteles) if (g !== geoSteles) g.dispose();
  {
    // sous la surface, c'est le reflet qu'on voit : la pierre s'arrête juste sous l'eau, ce qui évite
    // tout chevauchement (scintillement) entre la base réelle et son reflet
    const pS = geoSteles.attributes.position;
    for (let k = 0; k < pS.count; k++) if (pS.getY(k) < -0.02) pS.setY(k, -0.02);
    pS.needsUpdate = true;
    geoSteles.computeBoundingBox();
    geoSteles.computeBoundingSphere();
  }
  // gravure 0,72 (1 par défaut) : sous la clé rasante et l'or, la pierre brute grésillait autour du
  // panneau et lui disputait le regard ; le basalte reste gravé, plus calme (même programme)
  const matStele = garder(pierre({ couleur: '#262A31', rugosite: 0.76, flaques: true, gravure: 0.72 }));
  const steles = new THREE.Mesh(geoSteles, matStele);
  steles.name = 'beta-steles';
  steles.castShadow = true;                              // seul héros avec ombre (1 maillage)
  steles.receiveShadow = true;
  groupe.add(steles);

  // Panneaux gravés (creux de 4 cm, or de bas en haut, ménisque incandescent)
  const geosPanneaux = [], matsPanneaux = [];
  for (let i = 0; i < 3; i++) {
    const g = garder(new THREE.PlaneGeometry(PANNEAU.l, PANNEAU.h, 1, 1));
    g.translate(0, PANNEAU.y, PANNEAU.z);
    g.applyMatrix4(matrices[i]);
    const m = garder(panneauGrave({
      sdf: sdfs[i], couleurPierre: '#2B2F37', uRemplissage: 0, zoneOr: zones[i], metalRemplissage: 'or',
      profondeur: 0.04, largeur: PANNEAU.l, hauteur: PANNEAU.h, rugosite: 0.6,
      // face dressée plus calme que la pierre brute : l'or se lit mieux (en basse, traits plus épais)
      gravure: haute ? 0.34 : 0.26,
    }));
    const mesh = new THREE.Mesh(g, m);
    mesh.name = 'beta-panneau-' + i;
    mesh.receiveShadow = true;
    groupe.add(mesh);
    geosPanneaux.push(g);
    matsPanneaux.push(m);
  }

  // ------------------------------------------------------------ 3. sol, falaise, porte, eau
  const nSol = haute ? 96 : 64;                          // 96² (fiche 3.2) ; 64² en basse
  const geoSol = terrain({ taille: [160, 160], segments: [nSol, nSol], hauteur: (x, z) => hauteurSol(x, z + DECALAGE_SOL), ao: true });
  geoSol.translate(0, 0, DECALAGE_SOL);
  const hA = geoSol.userData && geoSol.userData.hauteurA;
  const solA = (x, z) => {
    if (typeof hA === 'function') { const y = hA(x, z - DECALAGE_SOL); if (Number.isFinite(y)) return y; }
    return hauteurSol(x, z);
  };
  const solTrait = (x, z) => Math.max(0, solA(x, z));
  const [geoIlots, geoFond] = scinderSol(geoSol, -0.06);
  geoSol.dispose();
  await ceder();

  // fond immergé : n'écrit pas la profondeur, dessiné juste après le ciel
  if (geoFond) {
    garder(geoFond);
    const matFond = garder(pierre({ couleur: '#14171C', rugosite: 0.9, flaques: false, gravure: 0.6, depthWrite: false }));
    const fond = new THREE.Mesh(geoFond, matFond);
    fond.name = 'beta-fond';
    fond.renderOrder = -10;
    fond.receiveShadow = true;
    groupe.add(fond);
  }

  // terres : îlots + falaise de Α + porte simplifiée (une seule géométrie, un seul matériau)
  const geoParoi = geoFalaise(haute ? 120 : 60, haute ? 16 : 8);
  const zPorte = surfFalaise(-20, 26) - 0.6;
  const piedPorte = [-20, 26, zPorte];
  const geoTerres = garder(fusionner([geoIlots, geoParoi, ...geosPorte(piedPorte)].filter(Boolean)));
  const matTerres = garder(pierre({ couleur: '#1C2026', rugosite: 0.9, flaques: true }));
  const terres = new THREE.Mesh(geoTerres, matTerres);
  terres.name = 'beta-terres';
  terres.receiveShadow = true;
  groupe.add(terres);
  // la barre d'or de la porte : continuité du récit, visible malgré la distance
  const geoBarre = garder(new THREE.CylinderGeometry(0.28, 0.28, 5.8, 10, 1));
  geoBarre.rotateZ(Math.PI / 2);
  geoBarre.translate(piedPorte[0], piedPorte[1] + 6.2, piedPorte[2]);
  const matBarre = garder(new THREE.MeshBasicMaterial({ color: new THREE.Color('#FFB21E').multiplyScalar(3), fog: false }));
  const barre = new THREE.Mesh(geoBarre, matBarre);
  barre.name = 'beta-barre-porte';
  groupe.add(barre);
  await ceder();

  // l'eau : miroir noir semi-transparent, anneaux d'impacts de pluie
  const geoEau = garder(new THREE.PlaneGeometry(260, 260, 8, 8));
  geoEau.rotateX(-Math.PI / 2);
  geoEau.translate(0, 0, -20);
  const matEau = garder(eauMiroir({ couleur: '#050608', opacite: 0.62, rugosite: 0.05 }));
  const eau = new THREE.Mesh(geoEau, matEau);
  eau.name = 'beta-eau';
  eau.receiveShadow = true;
  groupe.add(eau);

  // rochers : éclats des sommets cassés tombés dans l'eau, pierres des îlots, éboulis
  {
    const geoR = garder(rochers(1, { detail: haute ? 2 : 1, graine: 77 })[0]);
    const tr = [];
    STELES.forEach((d, i) => {
      const nb = haute ? 3 : 1;
      for (let k = 0; k < nb; k++) {
        const v = enMonde(i, -d.sens * (2.0 + rng() * 1.3), 0, 0.2 + (rng() - 0.35) * 2.2);
        const s = 0.55 + rng() * 0.6;
        tr.push({ position: [v.x, -0.12 + rng() * 0.07, v.z], rotation: [rng() * 0.7, rng() * 6.28, rng() * 0.7], scale: [s * 1.35, s * 0.55, s] });
      }
    });
    ARBRES.forEach(([x, z]) => {
      const nb = haute ? 2 : 1;
      for (let k = 0; k < nb; k++) {
        const a = rng() * 6.28, d = 1.5 + rng() * 3;
        const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
        const s = 0.4 + rng() * 0.7;
        tr.push({ position: [px, solA(px, pz), pz], rotation: [0, rng() * 6.28, 0], scale: [s, s * 0.7, s * 0.9] });
      }
    });
    const nbE = haute ? 6 : 2;
    for (let k = 0; k < nbE; k++) {
      let px = -34 + rng() * 30;
      const pz = -96 - rng() * 7;
      if (Math.abs(px + 19.6) < 3.5) px += px < -19.6 ? -4 : 4;   // le pied du Trait reste dégagé
      const s = 0.9 + rng() * 1.6;
      tr.push({ position: [px, solA(px, pz), pz], rotation: [rng() * 0.4, rng() * 6.28, rng() * 0.4], scale: [s, s * 0.7, s] });
    }
    const matR = garder(pierre({ couleur: '#22262D', rugosite: 0.8, flaques: true }));
    const roches = instancier(geoR, matR, tr);
    roches.name = 'beta-rochers';
    roches.receiveShadow = true;
    groupe.add(roches);
    jetables.push({ dispose: () => { try { roches.dispose(); } catch (e) { /* rien */ } } });
  }
  await ceder();

  // ------------------------------------------------------------ 4. le Trait (état roche, sur l'eau)
  const ptsTrait = [];
  for (const [x, y] of TRAIT_PAROI) ptsTrait.push(new THREE.Vector3(x, y, surfFalaise(x, y) + 0.22));
  for (const [x, z] of TRAIT_EAU) ptsTrait.push(new THREE.Vector3(x, 0.02, z));
  const trait = creerTrait(ctx, {
    points: ptsTrait,
    anguleux: true,
    eclair: { niveaux: 3, amplitude: 0.12, segMin: 3, segMax: 6, plan: new THREE.Vector3(1, 0, 0) },
    plagesSol: [[I_PIED, ptsTrait.length - 1]],
    sol: solTrait,
    rayon: [0.09, 0.24],
    rayonMinPx: 1.2,
    etat: 'roche',
    etincelles: true,
    graine: 7,
  });
  groupe.add(trait.mesh);
  const uPied = trait.uDe(I_PIED);
  const uPartage = trait.uDe(I_PARTAGE);
  await ceder();

  // les trois branches : du point de partage vers le pied de chaque stèle, puis le long de
  // l'arête latérale (côté cote) jusque sous le coin du panneau.
  // Second tour (DA) : la branche grimpait sur la face jusqu'au bout du libellé ; son cœur, le point
  // le plus lumineux de l'image, tombait sur l'étiquette (« YOUTUBE », « ABONNÉS ») au lieu du
  // chiffre. Elle longe désormais l'arête (x 1,42 : l'arête à 1,6 moins l'écornure et les coudes
  // de l'éclair, la veine reste sur la pierre au lieu de déborder sur l'eau) et s'arrête sous le panneau (y < 1,1), à 0,9 m sous
  // le libellé (y ≈ 2) : l'or entre par le coin bas du panneau, l'étiquette n'est plus croisée.
  const branches = [], pieds = [];
  for (let i = 0; i < 3; i++) {
    const d = STELES[i], c = d.cote;
    const pts = [new THREE.Vector3(POINT_PARTAGE[0], POINT_PARTAGE[1], POINT_PARTAGE[2])];
    if (i === 1) pts.push(new THREE.Vector3(2.4, 0.02, -2.3));          // contourne S1 par la droite
    pts.push(enMonde(i, c * 2.1, 0.02, 1.35));
    const pied = enMonde(i, c * 1.5, 0.02, 0.64);
    pts.push(pied);
    const nbEau = pts.length;
    if (valeurs[i]) {
      // un seul segment montant (≈ 1 m) : les subdivisions de l'éclair le brisent en petits coudes
      pts.push(enMonde(i, c * 1.42, Y_BAS_PANNEAU - 0.1, 0.54));
      pts.push(enMonde(i, c * PANNEAU.l / 2, Y_BAS_PANNEAU - 0.13, 0.525));   // sous le coin du panneau
    }
    const axe = new THREE.Vector3(1, 0, 0).transformDirection(matrices[i]);   // zigzags dans le plan de la face
    const br = creerTrait(ctx, {
      points: pts,
      anguleux: true,
      eclair: { niveaux: 2, amplitude: 0.1, segMin: 2, segMax: 4, plan: axe },
      plagesSol: [[0, nbEau - 1]],
      sol: solTrait,
      rayon: [0.03, 0.09],
      rayonMinPx: 1.0,
      etat: 'roche',
      etincelles: false,                 // les étincelles des branches passent par le pool du Trait
      eclatPointe: false,
      graine: 41 + i * 17,
      branche: true,
    });
    // Second tour (DA) : cœur blanc brûlé et halo orange sur la stèle. Propre aux branches (le Trait
    // principal garde sa palette) : cœur et pointe repris dans l'or (#FFE7A3 × 6 et #FFF8EA × 8
    // sortaient blancs de l'ACES), halo −20 %. Les branches ne changent jamais d'état : rien ne
    // réapplique la palette par défaut.
    try {
      const uB = br.mesh.material.uniforms;
      uB.uCoulChaud.value.set('#FFCF66').multiplyScalar(4.0);
      uB.uCoulPointe.value.set('#FFDB94').multiplyScalar(4.4);
      const haloB = br.mesh.children.find((o) => o.name === 'trait-halo');
      if (haloB && haloB.material.uniforms.uHaloIntensite) haloB.material.uniforms.uHaloIntensite.value *= 0.8;
    } catch (e) { /* palette par défaut */ }
    groupe.add(br.mesh);
    branches.push(br);
    pieds.push(pied.clone());
  }
  await ceder();

  // ------------------------------------------------------------ 5. le reflet géométrique
  // Clones symétriques (y → −y), assombris de 45 %, dessinés avant tout le reste du monde ;
  // l'eau semi-transparente passe par-dessus. Le Trait principal est couché sur l'eau : seule
  // la partie montante des branches est reflétée.
  {
    const gS = garder(geoMiroir(geoSteles, { plancher: 0.025 }));
    const mS = garder(matStele.clone());
    mS.color.multiplyScalar(0.55);
    const rS = new THREE.Mesh(gS, mS);
    rS.name = 'beta-reflet-steles';
    rS.renderOrder = -5;
    groupe.add(rS);
    for (let i = 0; i < 3; i++) {
      const gP = garder(geoMiroir(geosPanneaux[i]));
      const mP = garder(matsPanneaux[i].clone());
      mP.color.multiplyScalar(0.55);
      if (mP.uniforms && matsPanneaux[i].uniforms) {
        mP.uniforms.uRemplissage = matsPanneaux[i].uniforms.uRemplissage;   // suit le remplissage
        if (mP.uniforms.uCouleurMenisque) mP.uniforms.uCouleurMenisque.value.multiplyScalar(0.8);
      }
      const rP = new THREE.Mesh(gP, mP);
      rP.name = 'beta-reflet-panneau-' + i;
      rP.renderOrder = -5;
      groupe.add(rP);
    }
    if (haute) {
      for (let i = 0; i < 3; i++) {
        const src = branches[i].mesh;
        if (!src || !src.geometry || !src.material) continue;
        const gB = garder(geoMiroir(src.geometry, { coupeU: 0.12, marge: 1.5 }));
        const mB = garder(src.material.clone());               // partage la progression du Trait
        if (mB.color) mB.color.multiplyScalar(0.55);
        const rB = new THREE.Mesh(gB, mB);
        rB.name = 'beta-reflet-branche-' + i;
        rB.renderOrder = -5;
        rB.raycast = () => {};
        groupe.add(rB);
      }
    }
  }
  await ceder();

  // ------------------------------------------------------------ 6. voiles : brume, vapeur, cartes
  let atlas = null;
  try { atlas = creerAtlas(); } catch (e) { console.warn('[beta] atlas des silhouettes', e); atlas = null; }
  if (atlas) garder(atlas.texture);
  const cartes = [];
  // coucher de soleil (retour de Paul, 23/11) : arbres morts et colosses lointains retirés (détails de nuit)
  const rA = atlas && atlas.rects.arbreMort;
  if (rA && AVEC_SILHOUETTES) {
    ARBRES.forEach(([x, z, h], k) => {
      cartes.push({ x, y: solA(x, z) - 0.05, z, w: h * rA.ratio, h, op: 0.78, fog: 0.75, rect: rA, miroir: k % 2 === 1 });
    });
  }
  const rC = atlas && atlas.rects.colosses;
  if (rC && AVEC_SILHOUETTES) {
    cartes.push({ x: -300, y: 0, z: -520, w: 150 * rC.ratio, h: 150, op: 0.12, fog: 0, rect: rC, miroir: false });
    cartes.push({ x: 260, y: 0, z: -600, w: 150 * rC.ratio, h: 150, op: 0.12, fog: 0, rect: rC, miroir: true });
  }
  const voiles = creerVoiles(U, {
    atlas: atlas ? atlas.texture : null,
    cartes,
    nBrume: haute ? 24 : 10,
    nVapeur: haute ? 16 : 8,
    nAnneaux: haute ? 6 : 4,
    nPerles: 3,
    rng,
    exclure: (x, z) => {
      if (z > 4 && Math.abs(x) < 16) return true;
      for (const d of STELES) if (Math.hypot(x - d.pos[0], z - d.pos[2]) < 9) return true;
      return false;
    },
  });
  groupe.add(voiles.mesh);
  jetables.push(voiles);

  // ------------------------------------------------------------ 7. interactions et ancres
  const geoProxy = garder(new THREE.BoxGeometry(3.5, 8.6, 1.6));
  geoProxy.translate(0, PANNEAU.y, 0);
  const matProxy = garder(new THREE.MeshBasicMaterial({ visible: false }));
  const S = {
    premiere: true, pPrec: 0, uPrec: 0, tGresille: -10,
    prog: [0, 0, 0], progPrec: [0, 0, 0], accEtin: [0, 0, 0],
    rempli: [0, 0, 0], rempliPrec: [0, 0, 0], affiche: [0, 0, 0],
    survol: [false, false, false], survolK: [0, 0, 0], accSurvol: [0, 0, 0],
    accVap: 0, accPied: [0, 0, 0], panA: -1, panB: -1,
  };
  function ouvrir(i) {
    if (i === 2) {
      try { if (ctx.bus) ctx.bus.dispatchEvent(new CustomEvent('aller', { detail: { chapitre: 'delta', station: 0 } })); } catch (e) { /* rien */ }
      return;
    }
    const url = urls[i];
    if (!url) return;                                     // lien vide : rien ne se passe
    try { window.open(url, '_blank', 'noopener,noreferrer'); } catch (e) { /* rien */ }
  }
  for (let i = 0; i < 3; i++) {
    const px = new THREE.Mesh(geoProxy, matProxy);
    px.name = 'beta-stele-proxy-' + i;
    px.matrixAutoUpdate = false;
    px.matrix.copy(matrices[i]);
    px.matrixWorldNeedsUpdate = true;
    groupe.add(px);
    const actif = i === 2 || !!urls[i];
    if (typeof ctx.interactif === 'function') {
      retraits.push(ctx.interactif(px, {
        libelle: actif ? 'VOIR' : null,
        survol(oui) {
          S.survol[i] = !!oui;
          if (oui && valeurs[i] && S.rempli[i] > 0.05) jouer('metal-fusion');
        },
        clic() { if (actif) ouvrir(i); },
      }));
    }
  }
  // ancres HTML : coin supérieur gauche de chaque panneau (coordonnées monde)
  const ancresLoc = [0, 1, 2].map((i) => enMonde(i, -PANNEAU.l / 2, PANNEAU.y + PANNEAU.h / 2, PANNEAU.z + 0.005));
  const ancresMonde = ancresLoc.map(() => new THREE.Vector3());
  const fnAncres = ancresLoc.map((v, i) => () => ancresMonde[i].copy(v).add(origine));

  // ------------------------------------------------------------ 8. ambiance (6.6.3, 3.2)
  const ambiance = {
    brouillard: { couleur: '#D29470', densite: 0.005 },
    hemi: { ciel: '#B4C2E0', sol: '#6E4C3C', intensite: 1.0 },
    lune: { couleur: '#FFC48A', intensite: 2.2, direction: [0.8, 0.1, -0.6] },   // soleil couchant, à droite (hors cadre : pas d'éblouissement)
    or: [
      { position: [-14, 0.6, -80], suitTrait: true, couleur: '#FFB21E', intensite: 0, distance: 22 },
      { position: [0, 3.6, 2.0], suitTrait: false, couleur: '#FFB21E', intensite: 0, distance: 18 },
    ],
    // clé froide RASANTE depuis la gauche (≈ 66 à 80° d'incidence sur les faces) : les creux du
    // panneau gravé ressortent, les arêtes gauches s'allument ; la face active reste éclairée par l'or
    spot: { intensite: 1200, couleur: '#FFE2C4', position: [-26, 9, 6], cible: [0, 3.4, -1], angle: 22, penombre: 0.8, distance: 75 },
    ciel: { visible: true, lueurInterne: 0.05 },
    pluie: { mode: 'off', intensite: 0, vent: 10, vitesse: 18 },
    eclairs: { actifs: true, intervalle: [8, 14], azimut: [-70, 70], distance: [160, 480], clic: true },
    ombre: { centre: [0, 3.5, -1], taille: 30 },
    parallaxe: 1,
    decalageCadre: 0.08,
    post: {
      exposition: 0.95,
      bloom: { force: 0.6, rayon: 0.5, seuil: 0.95 },
      contraste: 1.1,
      lift: [0.0, 0.0, 0.0],
      gain: [1.03, 1.0, 0.97],
      saturation: 1.12,
      vignette: 0.28,
      grain: 0.015,
      ca: 0.0010,
      hachures: 0.02,
    },
    son: { accord: 'F', pluie: 0, vent: 0.45, passeBas: 18000, reverb: 'exterieur', couches: { bulles: false, sonar: false, choeur: false } },
  };

  // ------------------------------------------------------------ 9. animation
  const lum = [0, 1].map(() => ({ pos: new THREE.Vector3(), I: 0, cible: new THREE.Vector3(), Ic: 0 }));
  const gouttes = [0, 1, 2].map(() => ({ on: false, y: 0, v: 0, x0: 0 }));
  const tmpA = new THREE.Vector3();
  const tmpB = new THREE.Vector3();

  function progressionTrait(p) {
    if (p < P_SORTIE[0]) return lerp(uPied, uPartage, easeOutCubic(remap(p, P_TRAIT[0], P_TRAIT[1])));
    return lerp(uPartage, 1, easeInOutSine(remap(p, P_SORTIE[0], P_SORTIE[1])));
  }
  function niveauOr(i) {
    return Y_BAS_PANNEAU + PANNEAU.h * lerp(zones[i][0], zones[i][1], clamp(S.affiche[i], 0, 1));
  }
  // lumière d'or devant le panneau, à hauteur du niveau de l'or. Intégration : 3,5 m au lieu de 1,5 m
  // (et 50 cd au lieu de 120) : de trop près, la tache de lumière noyait le chiffre gravé.
  // Retour client : elle passe sur le côté de la branche (2,6 m), sinon son reflet spéculaire
  // tombait pile sur le logo d'or poli et le brûlait au bloom.
  // Second tour (DA) : la lumière suit le ménisque, puis s'arrête à hauteur du chiffre (centre du
  // chiffre ≈ 45 % du bloc gravé, depuis le bas) au lieu de monter jusqu'au haut du logo : la lumière
  // la plus forte du panneau tombe sur le chiffre.
  function posLumierePanneau(i, out) {
    const yChiffre = Y_BAS_PANNEAU + PANNEAU.h * lerp(zones[i][0], zones[i][1], 0.45);
    return enMonde(i, STELES[i].cote * 2.6, Math.max(1.8, Math.min(niveauOr(i), yChiffre)), PANNEAU.z + 2.0, out);
  }
  function posMenisque(i, out) {
    const xc = (blocs[i][0] + blocs[i][1] - 1) * 0.5 * PANNEAU.l;
    const lb = (blocs[i][1] - blocs[i][0]) * PANNEAU.l;
    return enMonde(i, xc + (rngFx() - 0.5) * lb * 0.8, niveauOr(i), PANNEAU.z + 0.03, out);
  }

  // or[0] suit le point chaud (pointe en course, branche qui grimpe, panneau qui se remplit) ;
  // or[1] garde allumé le panneau rempli le plus récent.
  function cibleLumieres(p, uM, t) {
    const A = lum[0], B = lum[1];
    A.Ic = 0; B.Ic = 0;
    S.panA = -1; S.panB = -1;
    let fait = false;
    if (p >= P_SORTIE[0] && uM > uPartage + 1e-4) {
      trait.pointe(A.cible); A.cible.y += 0.45;
      A.Ic = uM < 0.9999 ? 85 : 55;
      fait = true;
    }
    if (!fait) {
      for (let i = 2; i >= 0; i--) {
        if (S.prog[i] > 0.002 && S.prog[i] < 0.998) {
          branches[i].pointe(A.cible);
          A.cible.y += 0.25;
          A.cible.addScaledVector(normales[i], 0.6);
          A.Ic = 70;
          fait = true;
          break;
        }
      }
    }
    if (!fait) {
      for (let i = 2; i >= 0; i--) {
        if (sdfs[i] && S.rempli[i] > 0.001) {
          posLumierePanneau(i, A.cible);
          A.Ic = 50 * S.rempli[i];
          S.panA = i;
          fait = true;
          break;
        }
      }
    }
    if (!fait) {
      trait.pointe(A.cible); A.cible.y += 0.45;
      A.Ic = uM > uPied + 1e-4 && uM < uPartage - 1e-4 ? 85 : 30;
    }
    for (let i = 2; i >= 0; i--) {
      if (i !== S.panA && sdfs[i] && S.rempli[i] > 0.001) {
        posLumierePanneau(i, B.cible);
        B.Ic = 50 * S.rempli[i] * 0.8;
        S.panB = i;
        break;
      }
    }
    if (S.panB < 0) B.cible.copy(A.cible);
    // survol : l'or bouillonne, la lumière vacille
    for (let i = 0; i < 3; i++) {
      const h = S.survolK[i];
      if (h < 0.01) continue;
      const vac = 1 + h * (0.35 + 0.12 * Math.sin(t * 23 + i) + 0.08 * Math.sin(t * 37.7 + i * 2));
      if (S.panA === i) A.Ic *= vac;
      else if (S.panB === i) B.Ic *= vac;
    }
  }

  function arrivee(i) {
    branches[i].pointe(tmpA);
    trait.gerbe(32, tmpA, { force: 1.7 });
    jouer('etincelles');
    try { if (ctx.post && typeof ctx.post.moduler === 'function') ctx.post.moduler({ bloom: 0.12 }, 0.35); } catch (e) { /* rien */ }
  }
  function gresiller(t) {
    if (t - S.tGresille < 0.5) return;                    // au plus 2 fois par seconde
    S.tGresille = t;
    jouer('gresillement');
  }

  function update(etat) {
    if (!etat) return;
    const dt = clamp(Number(etat.dt) || 0, 0, 0.05);
    const t = Number(etat.t) || 0;
    const p = clamp(Number(etat.p) || 0, 0, 1);
    const lourd = !(Number(etat.masque) > 0.98);          // sous le masque opaque : l'essentiel seulement
    const premiere = S.premiere;
    S.premiere = false;

    // Trait principal
    const uM = progressionTrait(p);
    const bouge = Math.abs(uM - S.uPrec) > 1e-6;
    const enCourse = bouge && ((uM > uPied + 1e-4 && uM < uPartage - 1e-4) || (uM > uPartage + 1e-4 && uM < 0.9999));
    S.uPrec = uM;
    trait.setProgression(uM);
    trait.setDebit(enCourse ? null : 2.5);
    trait.setEclat(enCourse ? 1 : 0.55);

    // branches, remplissages, survol
    for (let i = 0; i < 3; i++) {
      S.prog[i] = remap(p, P_BRANCHE[i][0], P_BRANCHE[i][1]);
      branches[i].setProgression(S.prog[i]);
      S.rempli[i] = sdfs[i] ? remap(p, P_REMPLI[i][0], P_REMPLI[i][1]) : 0;
      S.survolK[i] = damp(S.survolK[i], S.survol[i] ? 1 : 0, S.survol[i] ? 7 : 3, dt);
      let f = S.rempli[i];
      const h = S.survolK[i];
      if (h > 0.002 && f > 0.02) {
        // l'or bouillonne : le ménisque remonte et redescend près du sommet du chiffre
        const osc = 0.04 + 0.022 * Math.sin(t * 7.3 + i * 1.7) + 0.014 * Math.sin(t * 12.9 + i * 2.3);
        f = clamp(f - h * osc * smoothstep(0.25, 0.95, f), 0, 1);
      }
      S.affiche[i] = f;
      if (matsPanneaux[i].uniforms && matsPanneaux[i].uniforms.uRemplissage) matsPanneaux[i].uniforms.uRemplissage.value = f;
    }
    if (premiere) {
      // première image après activation : pas d'événement rétroactif (gerbes, gouttes)
      for (let i = 0; i < 3; i++) { S.progPrec[i] = S.prog[i]; S.rempliPrec[i] = S.rempli[i]; }
      S.pPrec = p;
    }
    trait.update(t, dt);
    for (const b of branches) b.update(t, dt);

    // étincelles à la pointe des branches, gerbe à l'arrivée
    for (let i = 0; i < 3; i++) {
      const pr = S.prog[i], av = S.progPrec[i];
      if (lourd && pr > 0.002 && pr < 0.998 && Math.abs(pr - av) > 1e-5) {
        S.accEtin[i] += 40 * dt;
        const n = Math.min(6, Math.floor(S.accEtin[i]));
        S.accEtin[i] -= n;
        if (n > 0) { branches[i].pointe(tmpA); trait.gerbe(n, tmpA, { force: 0.9, poussee: 0 }); }
      }
      if (lourd && valeurs[i] && pr >= 0.995 && av < 0.995 && p > S.pPrec) arrivee(i);
      S.progPrec[i] = pr;
    }

    // gouttes d'or qui débordent du chiffre et sifflent dans l'eau (BONUS)
    for (let i = 0; i < 3; i++) {
      const g = gouttes[i];
      if (!g.on && lourd && sdfs[i] && S.rempli[i] >= 0.985 && S.rempliPrec[i] < 0.985 && p > S.pPrec) {
        g.on = true;
        g.y = Y_BAS_PANNEAU + PANNEAU.h * zones[i][0] - 0.01;
        g.v = 0.05;
        g.x0 = (blocs[i][0] + blocs[i][1] - 1) * 0.5 * PANNEAU.l + (rngFx() - 0.5) * 0.3;
      }
      if (g.on) {
        g.v = Math.min(1.15, g.v + 2.3 * dt);
        g.y -= g.v * dt;
        const zl = g.y > Y_BAS_PANNEAU ? PANNEAU.z + 0.035 : 0.565;
        enMonde(i, g.x0 + 0.03 * Math.sin(g.y * 8.0 + i), Math.max(0.02, g.y), zl, tmpA);
        voiles.perle(i, tmpA, 1);
        if (g.y <= 0.03) {
          g.on = false;
          voiles.perle(i, null, 0);
          voiles.anneau(tmpA.x, tmpA.z, 1.2);
          voiles.vapeur(tmpA.x, 0.3, tmpA.z, 1, 0.9);
          voiles.vapeur(tmpA.x, 0.45, tmpA.z, 0.8, 1.2);
          trait.gerbe(8, tmpA, { force: 0.8 });
          gresiller(t);
        }
      }
      S.rempliPrec[i] = S.rempli[i];
    }

    // panaches de vapeur là où l'or touche l'eau (BONUS) et bouillonnement au survol
    if (lourd) {
      if (enCourse) {
        S.accVap += (haute ? 7 : 3.5) * dt;
        while (S.accVap >= 1) {
          S.accVap -= 1;
          trait.pointe(tmpA);
          voiles.vapeur(tmpA.x, Math.max(0.25, tmpA.y + 0.2), tmpA.z, 1, 0.9);
        }
      } else {
        S.accVap = 0;
      }
      for (let i = 0; i < 3; i++) {
        if (S.prog[i] > 0.3) {
          S.accPied[i] += (haute ? 0.75 : 0.3) * dt * (1 + 2 * S.survolK[i]);
          if (S.accPied[i] >= 1) { S.accPied[i] -= 1; voiles.vapeur(pieds[i].x, 0.28, pieds[i].z, 0.9, 0.8); }
        }
        if (S.survolK[i] > 0.3 && sdfs[i] && S.rempli[i] > 0.2) {
          S.accSurvol[i] += 12 * S.survolK[i] * dt;
          const n = Math.min(4, Math.floor(S.accSurvol[i]));
          S.accSurvol[i] -= n;
          if (n > 0) { posMenisque(i, tmpA); trait.gerbe(n, tmpA, { force: 0.7, poussee: 0 }); }
        }
      }
    }

    // lumières d'or (rig partagé, coordonnées monde)
    cibleLumieres(p, uM, t);
    const kP = premiere ? 1 : 1 - Math.exp(-9 * dt);
    const kI = premiere ? 1 : 1 - Math.exp(-8 * dt);
    const rig = ctx.rig;
    for (let s = 0; s < 2; s++) {
      const L = lum[s];
      L.pos.lerp(L.cible, kP);
      L.I += (L.Ic - L.I) * kI;
      const R = rig && rig.or ? rig.or[s] : null;
      if (R) {
        R.position.copy(L.pos).add(origine);
        R.intensity = Math.max(0, L.I);
      }
    }
    // Portrait : la caméra plonge vers l'eau et le reflet spéculaire de la lune (dans le dos des
    // stèles) s'étalait en nappe claire sous le texte HTML (luminance 0,23 à la station 3, contre
    // 0,01 de part lunaire en paysage) : la lune s'adoucit tant que l'écran est plus haut que large.
    const camL = etat.camera || ctx.camera;
    if (rig && rig.lune) {
      const cibleLune = camL && camL.aspect < 1 ? 0.2 : ambiance.lune.intensite;
      rig.lune.intensity = premiere ? cibleLune : damp(rig.lune.intensity, cibleLune, 4, dt);
    }

    voiles.update(t, dt);

    // bourdonnement de la foudre d'or : proximité du point chaud
    const cam = etat.camera || ctx.camera;
    if (cam && cam.position && ctx.son && typeof ctx.son.setProximiteTrait === 'function') {
      tmpB.copy(lum[0].pos).add(origine);
      try { ctx.son.setProximiteTrait(1 - smoothstep(4, 45, tmpB.distanceTo(cam.position))); } catch (e) { /* rien */ }
    }
    S.pPrec = p;
  }

  function activer() {
    S.premiere = true;
    if (ctx.ui && typeof ctx.ui.ancre === 'function') {
      for (let i = 0; i < 3; i++) {
        if (!valeurs[i]) continue;                         // valeur vide : pas d'étiquette
        try { ctx.ui.ancre('beta-stele-' + i, fnAncres[i]); } catch (e) { /* rien */ }
      }
    }
  }
  function desactiver() {
    for (let i = 0; i < 3; i++) {
      S.survol[i] = false;
      S.survolK[i] = 0;
      gouttes[i].on = false;
      voiles.perle(i, null, 0);
    }
    if (ctx.ui && typeof ctx.ui.retirerAncre === 'function') {
      for (let i = 0; i < 3; i++) { try { ctx.ui.retirerAncre('beta-stele-' + i); } catch (e) { /* rien */ } }
    }
  }
  function dispose() {
    for (const r of retraits) { try { if (typeof r === 'function') r(); } catch (e) { /* rien */ } }
    retraits.length = 0;
    if (ctx.ui && typeof ctx.ui.retirerAncre === 'function') {
      for (let i = 0; i < 3; i++) { try { ctx.ui.retirerAncre('beta-stele-' + i); } catch (e) { /* rien */ } }
    }
    try { trait.dispose(); } catch (e) { /* rien */ }
    for (const b of branches) { try { b.dispose(); } catch (e) { /* rien */ } }
    for (const o of jetables) { try { if (o && typeof o.dispose === 'function') o.dispose(); } catch (e) { /* rien */ } }
    jetables.length = 0;
    groupe.clear();
  }

  // état initial : rien de tracé au-delà du pied de la falaise, panneaux vides
  trait.setProgression(uPied);
  for (const b of branches) b.setProgression(0);

  return {
    groupe,
    ambiance,
    plans,
    plansPortrait,                       // hors contrat, lu par le moteur quand largeur < hauteur
    update,
    activer,
    desactiver,
    dispose,
    // hors contrat, facultatif : point chaud du Trait (local) pour le moteur
    pointeTrait(out) { return (out || new THREE.Vector3()).copy(lum[0].pos); },
    // passage par la ligne (moteur) : la vraie pointe du Trait, pas la lumière qui la suit
    pointePassage(out) { return trait ? trait.pointe(out || new THREE.Vector3()) : (out || new THREE.Vector3()).copy(lum[0].pos); },
    // vol entre deux mondes (moteur) : extrémités du Trait, le pont d'or relie la fin de l'un au début du suivant
    debutTrait(out, d = 0) { return trait ? trait.pointA(d, out || new THREE.Vector3()) : null; },
    finTrait(out, d = 0) { return trait ? trait.pointA(1 - d, out || new THREE.Vector3()) : null; },
  };
}

export default { meta, plans, creer };
