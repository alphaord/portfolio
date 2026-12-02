// =====================================================================================
//  js/chapitres/zeta.js — Ζ · PROJETS : « Les étendards » (SPEC_V2 §3.6).
//  Héros : les étendards. Hampe de bois noirci (bagues de fer, manchon de cuir), traverse
//  de fer, fer de lance d'or qui s'embrase, tissu brodé (couverture canvas) qui ondule au
//  vent, encoche en queue d'aronde, bords effilochés, galon d'or, translucide au flash.
//  Autour : crête de cendre noire, champ de bataille instancié (lances, épées, hampes
//  brisées), pierres pâles, herbes sèches, cendres au vent, armées silhouettes à l'horizon.
//  Le Trait (état « roche ») coud la crête, monte dans chaque hampe, puis file au ciel.
//  Couvertures (retour client) : grand visuel net et cadré, ou emplacement vide bien cadré
//  (« VISUEL À VENIR ») en attendant ses captures ; titre en capitales grasses (Arial Black,
//  repli Archivo Black) lisible de loin ; concis : visuel, titre, type, « Ζ.n ».
//  Contrat : §6.6 (meta, creer(ctx) → { groupe, ambiance, camera, update, activer,
//  desactiver, surFiche, dispose }). Tout est construit en coordonnées locales.
// =====================================================================================

import * as THREE from 'three';
import { U as U_PARTAGES } from '../util/uniformes.js';
import { clamp, lerp, damp, dampV3, smoothstep, remap, easeInOutCubic, pchip } from '../util/anim.js';
import { GLSL as GLSL_BRUIT, fbm2, ridged2 } from '../util/bruit.js';
import { pierre, gravure, metalNoirci, orPoli } from '../util/materiaux.js';
import { terrain, rochers, instancier, herbe, fusionner } from '../util/geometrie.js';

// ------------------------------------------------------------------------------ constantes

const MAX_ETENDARDS = 7;
const ECART = 7.5;                 // m entre deux étendards
const DEG = Math.PI / 180;
// étendard, en coordonnées de la hampe : pied en (0, 0, 0), face vers +Z
const HAMPE_R = 0.07;
const HAMPE_HAUT = 7.2;            // sommet du bois (7,6 m de hampe, dont 0,4 m enfoncé)
const TRAVERSE_Y = 7.0;
const TRAVERSE_L = 2.7;
const TISSU_L = 2.4;
const TISSU_H = 3.9;
const TISSU_HAUT = 6.95;           // bord haut du tissu
const TISSU_Z = 0.16;              // le tissu pend devant la hampe (jamais traversé par elle)
const FER_BAS = 7.2;
const FER_POINTE = 7.3;            // arrivée de la branche du Trait
const AMP_VENT = 0.35;
const AMP_CALME = 0.05;
const TERRAIN_L = 220, TERRAIN_P = 120;
// Lumière d'or devant l'étendard actif (repère de la hampe : x latéral, z vers la caméra).
// Reculée et adoucie : à 1,5 m et 200 cd, l'ivoire du titre brodé recevrait ~25 en HDR
// (couverture brûlée, bloom). Ici ~3 d'éclairement : l'œuvre reste lisible et nette.
const OR0_X = -0.9, OR0_Y = 4.4, OR0_Z = 4.2, OR0_I = 70, OR0_COULEUR = '#FFE7A3';
// Lumière qui suit la pointe du Trait : surélevée au sol (flaque d'or sans point brûlé),
// derrière la hampe quand une branche grimpe (le bois et le tissu ne brûlent pas).
const OR1_I = 120, OR1_I_BRANCHE = 80;
// Portrait (téléphone) : la caméra, descendue presque au ras du sol pour libérer le bloc de titre,
// voit la crête en lumière rasante ; gravée, elle remplissait le tiers bas d'un sol pâle (0,22 de
// luminance moyenne, sous le texte). Le sol seul baisse : or[0] monte un peu et se rapproche
// (même éclairement au centre du visuel : 55 cd à 3,95 m au lieu de 70 à 4,4 m ; le bas du tissu
// en garde 74 %), la flaque d'or du Trait au sol passe à 55 %, la gravure du sol à 75 %.
const OR0_P = [-0.9, 5.0, 3.9], OR0_I_P = 55;
const OR1_K_PORTRAIT = 0.55, SOL_GRAVURE_PORTRAIT = 0.75;
const BRANCHE_PROCHE = 12.5;       // m : au-delà, les branches finies ne sont plus dessinées
// Mise en valeur du visuel et du titre (part émissive de la couleur du tissu, zone uZone)
// (fiche : 0,14 au lieu de 0,2 ; de près, avec l'or[0] renforcé, le visuel blanchissait)
const LIFT_ACTIF = 0.16, LIFT_FICHE = 0.14, LIFT_REPOS = 0.04;
// Visuel réel (fond blanc d'une planche, comme Trip Ice) : déjà clair, il n'a besoin que de la
// moitié de la mise en valeur (Ζ.1 à 0,20 de luminance moyenne, le blanc frôlait le bloom)
const LIFT_K_IMAGE = 0.5;
// Glands d'or aux deux pointes de la queue d'aronde : ancre dans le repère du tissu (bord haut
// en y = 0), 3,5 cm du bord et 6 cm de la pointe, là où le tissu n'est jamais effiloché
const GLAND_X = TISSU_L / 2 - 0.035, GLAND_Y = -TISSU_H + 0.06;
// Caméra aux stations (paysage), repère de l'étendard : reculée de 25 % sur l'axe de visée
// (même cible) pour que l'étendard tienne dans la zone libre entre le bloc de titre HTML et la
// colonne de droite (le titre « Les étendards. » mordait sur le tissu). Position (−2,65 ; 1,85 ; 10).
// Sur les écrans où la zone libre est plus étroite, le cadrage adaptatif recule encore (creer, 6).
// Caméra montée de 0,6 m (même cible) : la contre-plongée passe de 14,7° à 11,6°, l'étendard
// reste à sa place dans le cadre et la ligne d'horizon (crête lointaine, armées) monte de ~3° au
// bas de l'image (le ciel noir occupait tout le fond). Position (−2,65 ; 2,45 ; 10).
const CAM_CIBLE = [0.6, 4.6, 0];
const CAM_RECUL = 1.25;
const CAM_HAUSSE = 0.6;
const CAM_POS = [0.6 - 2.6 * CAM_RECUL, 4.6 - 2.2 * CAM_RECUL + CAM_HAUSSE, 8.0 * CAM_RECUL];
const DECALAGE = 0.10;             // décalage de cadre de base (entrée, sortie, repli sans DOM)
// Caméra aux stations (portrait), même repère : un peu à gauche, en contre-plongée douce. Le
// cadrage adaptatif portrait (creer, 6) la recule et la descend pour libérer le bloc de titre.
const CAM_POS_P = [-0.7, 2.3, 10.5];
const CAM_CIBLE_P = [0, 4.9, 0];
const EXPO_PAYSAGE = 0.95, EXPO_PORTRAIT = 0.88;   // exposition du chapitre (ambiance.post)

// silhouettes de l'horizon : [x, y, z, hauteur] (armées entre 500 et 650 m vers −Z)
const ARMEES = [
  [-440, -112, -615, 160],
  [-205, -112, -548, 128],
  [35, -112, -648, 200],
  [255, -112, -525, 122],
  [480, -112, -590, 176],
];

// ------------------------------------------------------------------------------ petits outils

const texte = (v) => (typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '');
const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const fract = (x) => x - Math.floor(x);
const V2 = (x, y) => new THREE.Vector2(x, y);
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

function ecartAngle(a, b) {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// Rapproche linéairement x de c, d'au plus `pas`
function approcher(x, c, pas) {
  if (x < c) return Math.min(c, x + pas);
  if (x > c) return Math.max(c, x - pas);
  return x;
}

// Interpolation linéaire par morceaux (xs croissants), bornée
function interpLin(xs, ys, x) {
  const n = xs.length;
  if (!n) return 0;
  if (x <= xs[0]) return ys[0];
  if (x >= xs[n - 1]) return ys[n - 1];
  for (let k = 0; k < n - 1; k++) {
    if (x <= xs[k + 1]) {
      const h = xs[k + 1] - xs[k];
      const t = h > 1e-9 ? (x - xs[k]) / h : 1;
      return ys[k] + (ys[k + 1] - ys[k]) * t;
    }
  }
  return ys[n - 1];
}

// rng de repli (mulberry32), si ctx.aleatoire manque (banc d'essai)
function mulberry32(graine) {
  let a = (Math.floor(Number(graine) || 1) >>> 0) || 0x9e3779b9;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Promesse bornée dans le temps : null si elle n'aboutit pas à temps (ou échoue)
function avecDelai(promesse, ms) {
  return new Promise((ok) => {
    let fini = false;
    const id = setTimeout(() => { if (!fini) { fini = true; ok(null); } }, ms);
    Promise.resolve(promesse).then(
      (v) => { if (!fini) { fini = true; clearTimeout(id); ok(v); } },
      () => { if (!fini) { fini = true; clearTimeout(id); ok(null); } },
    );
  });
}

// Import facultatif d'un utilitaire : le chapitre se construit même s'il manque
async function importer(chemin) {
  try {
    return await import(new URL(chemin, import.meta.url).href);
  } catch (e) {
    console.warn('[zeta] module « ' + chemin + ' » indisponible : repli.', e);
    return null;
  }
}

// Fusionne des géométries et libère les morceaux
function fusion(geos) {
  const r = fusionner(geos);
  for (const g of geos) if (g && g !== r) g.dispose();
  return r;
}

// Attribut par sommet aFer (part émissive de la pièce d'or)
function marquer(g, v) {
  const a = new Float32Array(g.attributes.position.count);
  a.fill(v);
  g.setAttribute('aFer', new THREE.BufferAttribute(a, 1));
  return g;
}

// ------------------------------------------------------------------------------ données

function projetsDe(contenu) {
  const liste = contenu && Array.isArray(contenu.projets) ? contenu.projets : [];
  return liste.filter((p) => p && typeof p === 'object' && texte(p.titre)).slice(0, MAX_ETENDARDS - 1);
}

// Une station par étendard : 0,18 + i · (0,6 / (n − 1))
function stationsPour(n) {
  if (n <= 1) return [0.18];
  const s = [];
  for (let i = 0; i < n; i++) s.push(0.18 + i * (0.6 / (n - 1)));
  return s;
}

function stationsDe(contenu) {
  const c = contenu || (typeof window !== 'undefined' ? window.PORTFOLIO : null) || {};
  return stationsPour(Math.min(MAX_ETENDARDS, projetsDe(c).length + 1));
}

// ------------------------------------------------------------------------------ meta (§3.6)

export const meta = {
  id: 'zeta', lettre: 'Ζ', index: 5, nom: 'Projets', libelle: 'PROJETS',
  hauteurVh: 280,
  stations: (contenu) => stationsDe(contenu),   // calculées : une par étendard
  contenu: [0.1, 0.84],
  raccord: 'nuages',
  decalageCadre: DECALAGE,
};

// ------------------------------------------------------------------------------ la crête

// Ligne de crête : arc des étendards (z = −x²/80), qui s'adoucit au-delà de |x| = 32 m
function zCrete(x) {
  const t = Math.max(0, Math.abs(x) - 32) / 30;
  return -(x * x / 80) / (1 + t * t);
}

// Relief : plateau de crête bombé, flanc avant doux (la caméra y passe), flanc arrière
// qui plonge vers l'horizon, plafonné en douceur à −40 m ; cendre ondulée et rides.
function hauteurSol(x, z) {
  const dz = z - zCrete(x);
  const ad = Math.abs(dz);
  const W = 4.5;
  const e = Math.max(0, ad - W);
  let y = dz >= 0 ? -(0.11 * e + 0.012 * e * e) : -(0.26 * e + 0.032 * e * e);
  y = -40 * (1 - Math.exp(y / 40));
  const m = Math.min(ad, W);
  y -= 0.012 * m * m;
  y += (fbm2(x * 0.016 + 3.1, z * 0.016 - 1.7, 4, 61) - 0.5) * 7 * smoothstep(3, 16, ad);
  y += (ridged2(x * 0.045, z * 0.045, 3, 17) - 0.45) * 2.2 * smoothstep(6, 20, ad);
  y += (fbm2(x * 0.09, z * 0.09, 3, 29) - 0.5) * 0.55;
  return y;
}

// ------------------------------------------------------------------------------ géométries

// Hampe : bois noirci, légèrement effilé, enfoncé de 0,4 m, manchon de cuir
function geometrieHampe(basse) {
  const rad = basse ? 7 : 10;
  const fut = new THREE.CylinderGeometry(HAMPE_R * 0.86, HAMPE_R, HAMPE_HAUT + 0.4, rad, 1, true);
  fut.translate(0, (HAMPE_HAUT - 0.4) / 2, 0);
  const cuir = new THREE.CylinderGeometry(0.077, 0.078, 0.46, rad, 1, true);
  cuir.translate(0, 1.22, 0);
  return fusion([fut, cuir]);
}

// Fer noirci d'un étendard : 6 bagues (tous les 1,2 m), collier, traverse, patte, anneaux du tissu
function geometrieFerrures(basse) {
  const parts = [];
  const tr = basse ? 4 : 5, tt = basse ? 10 : 14;
  for (let k = 0; k < 6; k++) {
    const y = 0.6 + 1.2 * k;
    const r = HAMPE_R * (1 - 0.14 * (y + 0.4) / (HAMPE_HAUT + 0.4)) + 0.006;
    const g = new THREE.TorusGeometry(r, 0.015, tr, tt);
    g.rotateX(Math.PI / 2);
    g.translate(0, y, 0);
    parts.push(g);
  }
  const collier = new THREE.CylinderGeometry(0.074, 0.077, 0.14, basse ? 8 : 12, 1, true);
  collier.translate(0, 7.13, 0);
  parts.push(collier);
  const barre = new THREE.CylinderGeometry(0.03, 0.03, TRAVERSE_L, basse ? 6 : 8, 1, false);
  barre.rotateZ(Math.PI / 2);
  barre.translate(0, TRAVERSE_Y, TISSU_Z);
  parts.push(barre);
  const patte = new THREE.BoxGeometry(0.06, 0.07, TISSU_Z + 0.02);
  patte.translate(0, TRAVERSE_Y, TISSU_Z / 2);
  parts.push(patte);
  for (let k = 0; k < 5; k++) {
    const g = new THREE.TorusGeometry(0.045, 0.0075, basse ? 3 : 4, basse ? 8 : 10);
    g.rotateY(Math.PI / 2);
    g.translate(-1.1 + k * 0.55, TRAVERSE_Y - 0.004, TISSU_Z);
    parts.push(g);
  }
  return fusion(parts);
}

// Or : fer de lance en losange (0,16 × 0,55 m, extrudé, biseauté), douille, pommeaux de la traverse
function geometrieOr(basse) {
  const forme = new THREE.Shape();
  forme.moveTo(0, 0);
  forme.lineTo(0.08, 0.2);
  forme.quadraticCurveTo(0.036, 0.37, 0.0, 0.55);
  forme.quadraticCurveTo(-0.036, 0.37, -0.08, 0.2);
  forme.closePath();
  const fer = new THREE.ExtrudeGeometry(forme, {
    depth: 0.02, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.011,
    bevelSegments: basse ? 1 : 2, curveSegments: basse ? 4 : 8, steps: 1,
  });
  fer.translate(0, FER_BAS + 0.012, -0.01);
  marquer(fer, 1);
  const douille = new THREE.LatheGeometry([
    V2(0.044, 7.15), V2(0.041, 7.19), V2(0.026, 7.225), V2(0.012, 7.245), V2(0.0, 7.25),
  ], basse ? 8 : 12);
  marquer(douille, 0.45);
  const parts = [fer, douille];
  for (const sx of [-1, 1]) {
    const b = new THREE.SphereGeometry(0.043, basse ? 8 : 12, basse ? 6 : 8);
    b.translate(sx * (TRAVERSE_L / 2 + 0.03), TRAVERSE_Y, TISSU_Z);
    marquer(b, 0.3);
    parts.push(b);
  }
  for (const g of geometriesGlands(basse)) parts.push(g);
  return fusion(parts);
}

// Glands d'or (0,49 m) : cordon, tête tournée à collet, jupe de fils en côtes (facettes plates :
// chaque fil accroche la lumière). En repère de la hampe, pendus aux pointes du tissu. Attribut
// aGland = (ancre x, ancre y dans le repère du tissu, 1, profondeur sous l'ancre) : le shader de
// l'or les accroche au vent du tissu (même fonction zetaVent). Les autres pièces ont aGland = 0.
function geometriesGlands(basse) {
  const seg = basse ? 10 : 20;
  const parts = [];
  for (const sx of [-1, 1]) {
    const cordon = new THREE.CylinderGeometry(0.0075, 0.0075, 0.08, basse ? 4 : 6, 1, true);
    cordon.translate(0, -0.04, 0);
    const tete = new THREE.LatheGeometry([
      V2(0.0, -0.198), V2(0.03, -0.194), V2(0.041, -0.186), V2(0.041, -0.171), V2(0.025, -0.163),
      V2(0.02, -0.153), V2(0.036, -0.138), V2(0.042, -0.113), V2(0.034, -0.088), V2(0.017, -0.068), V2(0.0, -0.062),
    ], basse ? 8 : 14);
    const jupe = new THREE.LatheGeometry([
      V2(0.0, -0.49), V2(0.056, -0.484), V2(0.07, -0.468), V2(0.064, -0.42), V2(0.052, -0.32),
      V2(0.04, -0.235), V2(0.031, -0.19),
    ], seg);
    // côtes : le rayon alterne d'un méridien à l'autre, de plus en plus vers le bas
    const pj = jupe.attributes.position;
    for (let k = 0; k < pj.count; k++) {
      const x = pj.getX(k), y = pj.getY(k), z = pj.getZ(k);
      const r = Math.hypot(x, z);
      if (r < 1e-6) continue;
      const t = clamp((-0.2 - y) / 0.26, 0, 1);
      const f = 1 + 0.15 * t * Math.cos(Math.atan2(x, z) * seg / 2);
      pj.setXYZ(k, x * f, y, z * f);
    }
    const jupeFacettes = jupe.toNonIndexed();
    jupe.dispose();
    jupeFacettes.computeVertexNormals();
    for (const g of [cordon, tete, jupeFacettes]) {
      const p = g.attributes.position;
      const a = new Float32Array(p.count * 4);
      for (let k = 0; k < p.count; k++) {
        a[k * 4] = sx * GLAND_X;
        a[k * 4 + 1] = GLAND_Y;
        a[k * 4 + 2] = 1;
        a[k * 4 + 3] = Math.max(0, -p.getY(k));
      }
      g.setAttribute('aGland', new THREE.BufferAttribute(a, 4));
      marquer(g, 0);
      g.translate(sx * GLAND_X, TISSU_HAUT + GLAND_Y, TISSU_Z);
      parts.push(g);
    }
  }
  return parts;
}

// Lance plantée (2,2 m hors sol) : fût, douille, fer foliacé aplati
function geometrieLance(basse) {
  const g = new THREE.LatheGeometry([
    V2(0.0, -0.34), V2(0.019, -0.3), V2(0.02, 1.9), V2(0.027, 1.92), V2(0.027, 1.98), V2(0.014, 2.0),
    V2(0.052, 2.07), V2(0.046, 2.13), V2(0.0, 2.25),
  ], basse ? 5 : 6);
  const pos = g.attributes.position;
  for (let k = 0; k < pos.count; k++) if (pos.getY(k) > 1.995) pos.setZ(k, pos.getZ(k) * 0.2);
  g.computeVertexNormals();
  return g;
}

// Épée plantée pointe en bas (1,2 m) : lame en losange, garde, fusée, pommeau
function geometrieEpee(basse) {
  const lame = new THREE.LatheGeometry([V2(0.0, -0.36), V2(0.03, -0.2), V2(0.034, 0.84), V2(0.0, 0.845)], 4);
  lame.scale(1, 1, 0.24);
  lame.computeVertexNormals();
  const garde = new THREE.BoxGeometry(0.28, 0.032, 0.05);
  garde.translate(0, 0.86, 0);
  const fusee = new THREE.CylinderGeometry(0.015, 0.018, 0.2, basse ? 5 : 6);
  fusee.translate(0, 0.976, 0);
  const pommeau = new THREE.SphereGeometry(0.032, basse ? 5 : 6, 4);
  pommeau.translate(0, 1.1, 0);
  return fusion([lame, garde, fusee, pommeau]);
}

// Hampe brisée (1,3 m, mise à l'échelle par instance de 0,8 à 1,6 m) : sommet en éclats
function geometrieBrisee(basse) {
  const s = basse ? 5 : 7;
  const g = new THREE.CylinderGeometry(0.024, 0.027, 1.3, s, 2, false);
  g.translate(0, 0.35, 0);
  const pos = g.attributes.position;
  for (let k = 0; k < pos.count; k++) {
    if (pos.getY(k) < 0.999) continue;
    const x = pos.getX(k), z = pos.getZ(k);
    if (x * x + z * z < 1e-8) { pos.setY(k, 1.06); continue; }
    const a = Math.atan2(x, z);
    const c = ((Math.round(((a + Math.PI) / (Math.PI * 2)) * s) % s) + s) % s;
    const h = fract(Math.sin(c * 127.1 + 3.7) * 43758.5453);
    pos.setY(k, 1.02 + 0.2 * h);
  }
  g.computeVertexNormals();
  return g;
}

// ------------------------------------------------------------------------------ textures

// Texture d'attente (tissu noir) tant que la couverture n'est pas prête : la carte reste
// toujours définie, le programme ne change donc jamais.
function textureAttente() {
  const t = new THREE.DataTexture(new Uint8Array([11, 11, 13, 255]), 1, 1);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

// ---- Couvertures « concises » (retour client) : un GRAND visuel cadré, ou un emplacement vide
// bien cadré en attendant ses captures ; le titre en capitales grasses (Arial Black, repli
// Archivo Black) lisible de loin ; le type en or ; « Ζ.n » brodé. Tissu noir sergé, broderies
// d'or. Le tissu reste une œuvre (jamais gravé). Mesures en px pour une largeur de 1 024.

const C_OR = '#D8B66A', C_OR_CLAIR = '#F6DE9C', C_OR_FONCE = '#9C7432', C_IVOIRE = '#F2F0EA';
const ENCOCHE = 0.5 / TISSU_H;                       // encoche en V / hauteur du tissu
const CADRE = { x: 66, y: 118, w: 892, h: 616 };     // emplacement du visuel, identique partout
const BLOC_TITRE = [772, 1196];                      // bande verticale du titre et du type
const MARGES_BORD = [[30, 2.4], [38, 1.1]];          // bordure brodée double [marge, épaisseur]
const MOTIFS = ['motdepasse', 'tuiles', '360', 'initiale'];

// Pile de la police grasse : Arial Black (Windows, macOS), sinon Archivo Black (lien Google
// Fonts de la page), sinon la graisse 900 du système. Renvoie une fonction px → police canvas.
let promessePoliceGrasse = null;
function chargerPoliceGrasse() {
  if (promessePoliceGrasse) return promessePoliceGrasse;
  promessePoliceGrasse = (async () => {
    try {
      if (typeof document !== 'undefined' && document.fonts && typeof document.fonts.load === 'function') {
        await avecDelai(Promise.all([
          document.fonts.load('400 80px "Archivo Black"', 'ABCDEFGHIJKLMNOPQRSTUVWXYZÉÈÀÇ0123456789 ?·').catch(() => null),
          document.fonts.load('500 40px "JetBrains Mono"', 'ABCabc0123#$%&*+?@!').catch(() => null),
        ]), 2500);
      }
    } catch (e) { /* repli */ }
    const dispo = (famille) => {
      try {
        const g = document.createElement('canvas').getContext('2d');
        g.font = '400 80px monospace';
        const ref = g.measureText('WMBQ ÉRA 0123').width;
        g.font = '400 80px ' + famille + ', monospace';
        return Math.abs(g.measureText('WMBQ ÉRA 0123').width - ref) > 0.5;
      } catch (e) { return false; }
    };
    if (dispo('"Arial Black"')) return (px) => `400 ${Math.max(1, Math.round(px))}px "Arial Black", "Archivo Black", sans-serif`;
    if (dispo('"Archivo Black"')) return (px) => `400 ${Math.max(1, Math.round(px))}px "Archivo Black", "Arial Black", sans-serif`;
    return (px) => `900 ${Math.max(1, Math.round(px))}px "Arial Black", "Archivo Black", system-ui, "Segoe UI", Roboto, Arial, sans-serif`;
  })();
  return promessePoliceGrasse;
}

function graineTitre(projet, i) {
  const t = texte(projet && projet.titre) + '|' + i;
  let h = 2166136261;
  for (let k = 0; k < t.length; k++) { h ^= t.charCodeAt(k); h = Math.imul(h, 16777619); }
  return (h >>> 0) || 1;
}

function motifDeRepli(projet) {
  const m = texte(projet && projet.motif);
  if (MOTIFS.includes(m)) return m;
  const t = texte(projet && projet.titre);
  if (/mots? de passe/i.test(t)) return 'motdepasse';
  if (/tiled|carte/i.test(t)) return 'tuiles';
  if (/360|commer/i.test(t)) return '360';
  return 'initiale';
}

// Les chemins de contenu.js sont relatifs à la racine du site (v2/) : on les résout depuis ce
// module (js/chapitres/), pour qu'ils marchent aussi depuis un banc dans tests/. Même origine.
function urlSite(src) {
  const s = typeof src === 'string' ? src.trim() : '';
  if (!s || /^(?:[a-z][a-z0-9+.-]*:|\/)/i.test(s)) return s;
  try { return new URL(s, new URL('../../', import.meta.url)).href; } catch (e) { return s; }
}
function avecImageResolue(projet) {
  const src = projet && typeof projet.image === 'string' ? projet.image.trim() : '';
  return src ? Object.assign({}, projet, { image: urlSite(src) }) : projet;
}

// Image d'un projet (cache partagé du moteur si présent) ; null si elle manque
async function chargerVisuel(src, outils) {
  const url = urlSite(src);
  if (!url) return null;
  const valide = (im) => (im && (im.naturalWidth || im.width) > 0 ? im : null);
  try {
    if (outils.charger && typeof outils.charger.image === 'function') {
      const im = valide(await avecDelai(outils.charger.image(url), 8000));
      if (im) return im;
    }
  } catch (e) { /* repli */ }
  const im = await avecDelai(new Promise((ok, ko) => {
    const x = new Image();
    x.decoding = 'async';
    x.onload = () => ok(x);
    x.onerror = () => ko(new Error('image introuvable : ' + url));
    x.src = url;
  }), 8000);
  if (!valide(im)) console.warn('[zeta] visuel introuvable : ' + url + ' (emplacement vide).');
  return valide(im);
}

// Tuile de tissu (192 px, sergé 2/2 de 12 px) : fils arrondis de 3 px et grain fin ; calculée une fois
let TUILE_TISSU = null;
function tuileTissu() {
  if (TUILE_TISSU) return TUILE_TISSU;
  const n = 192;
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d');
  const img = g.createImageData(n, n);
  const d = img.data;
  for (let y = 0; y < n; y++) {
    const filY = Math.sin(Math.PI * ((y % 3) + 0.5) / 3);
    for (let x = 0; x < n; x++) {
      const dessus = (((x / 3) | 0) + ((y / 3) | 0)) & 3;
      const fil = dessus < 2 ? Math.sin(Math.PI * ((x % 3) + 0.5) / 3) : filY;
      const h = fract(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453);
      const v = 0.7 + 0.36 * fil + 0.14 * (h - 0.5);
      const k = (y * n + x) * 4;
      d[k] = 11 * v; d[k + 1] = 11 * v; d[k + 2] = 13 * v; d[k + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  TUILE_TISSU = c;
  return c;
}

// Tissu noir #0B0B0D : sergé, marbrure lente, vignettage doux
function tisser(g, L, H, r) {
  g.fillStyle = g.createPattern(tuileTissu(), 'repeat') || '#0B0B0D';
  g.fillRect(0, 0, L, H);
  const m = document.createElement('canvas');
  m.width = 10; m.height = 16;
  const mg = m.getContext('2d');
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) {
    const v = r();
    mg.fillStyle = v > 0.5 ? `rgba(255,255,255,${((v - 0.5) * 0.05).toFixed(4)})` : `rgba(0,0,0,${((0.5 - v) * 0.3).toFixed(4)})`;
    mg.fillRect(x, y, 1, 1);
  }
  g.save();
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.drawImage(m, 0, 0, L, H);
  g.restore();
  const vg = g.createRadialGradient(L / 2, H * 0.42, Math.min(L, H) * 0.25, L / 2, H * 0.5, Math.max(L, H) * 0.75);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.36)');
  g.fillStyle = vg;
  g.fillRect(0, 0, L, H);
}

// Trait brodé : ombre du fil, fil d'or, points de satin (pas de satin sur un trait en tirets)
function broder(g, chemin, largeur, couleur, tirets) {
  g.save();
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.setLineDash(tirets || []);
  g.strokeStyle = 'rgba(0,0,0,0.78)';
  g.lineWidth = largeur * 1.5 + 1;
  g.translate(0, largeur * 0.5 + 0.6);
  g.stroke(chemin);
  g.translate(0, -(largeur * 0.5 + 0.6));
  g.strokeStyle = couleur || C_OR;
  g.lineWidth = largeur;
  g.stroke(chemin);
  if (!tirets) {
    g.setLineDash([Math.max(1.5, largeur * 1.6), Math.max(1, largeur * 1.1)]);
    g.strokeStyle = 'rgba(246,222,156,0.8)';
    g.lineWidth = Math.max(0.6, largeur * 0.4);
    g.stroke(chemin);
  }
  g.restore();
}

function rectArrondi(x, y, w, h, rr) {
  const p = new Path2D();
  if (typeof p.roundRect === 'function') p.roundRect(x, y, w, h, rr);
  else p.rect(x, y, w, h);
  return p;
}

// Texte avec interlettrage manuel (indépendant du support de ctx.letterSpacing)
function largeurTexte(g, t, esp) {
  if (!esp) return g.measureText(t).width;
  let l = 0;
  for (const ch of Array.from(t)) l += g.measureText(ch).width + esp;
  return Math.max(0, l - esp);
}
function ecrire(g, t, x, y, esp, contour) {
  if (!esp) { if (contour) g.strokeText(t, x, y); else g.fillText(t, x, y); return; }
  let cx = x;
  for (const ch of Array.from(t)) {
    if (contour) g.strokeText(ch, cx, y); else g.fillText(ch, cx, y);
    cx += g.measureText(ch).width + esp;
  }
}

// Texte cousu : fil dégradé (soie), satin oblique, contour noir façon sous-titres, ombre portée.
// (x, y) : point d'ancrage sur la ligne de base ; taille : corps en px ; maxL : compression horizontale.
function texteCousu(g, t, x, y, police, taille, o) {
  if (!t) return 0;
  const opt = o || {};
  const couleurs = opt.couleurs || ['#FFFFFF', C_IVOIRE, '#D6D2C9'];
  const align = opt.align || 'center';
  const esp = opt.esp || 0;
  const satin = typeof opt.satin === 'number' ? opt.satin : 0.1;
  const contour = typeof opt.contour === 'number' ? opt.contour : 0.07;
  g.save();
  g.font = police;
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  const larg = largeurTexte(g, t, esp);
  const k = opt.maxL > 0 && larg > opt.maxL ? opt.maxL / larg : 1;
  const asc = taille * 0.8, desc = taille * 0.26;
  const pad = Math.ceil(taille * 0.14) + 4;
  const W = Math.max(1, Math.ceil(larg + pad * 2)), Hh = Math.max(1, Math.ceil(asc + desc + pad * 2));
  const off = document.createElement('canvas');
  off.width = W; off.height = Hh;
  const og = off.getContext('2d');
  og.font = police;
  og.textAlign = 'left';
  og.textBaseline = 'alphabetic';
  og.fillStyle = '#fff';
  ecrire(og, t, pad, pad + asc, esp, false);
  og.globalCompositeOperation = 'source-in';
  const dg = og.createLinearGradient(0, pad + asc * 0.1, 0, pad + asc);
  dg.addColorStop(0, couleurs[0]); dg.addColorStop(0.55, couleurs[1]); dg.addColorStop(1, couleurs[2]);
  og.fillStyle = dg;
  og.fillRect(0, 0, W, Hh);
  if (satin > 0) {
    og.globalCompositeOperation = 'source-atop';
    og.lineWidth = 1;
    let n = 0;
    for (let s = -Hh; s < W; s += 3, n++) {
      og.strokeStyle = n % 2 ? `rgba(255,248,226,${satin})` : `rgba(40,26,8,${satin * 1.1})`;
      og.beginPath(); og.moveTo(s, Hh); og.lineTo(s + Hh * 0.6, 0); og.stroke();
    }
  }
  const lk = larg * k;
  const x0 = align === 'center' ? x - lk / 2 : align === 'right' ? x - lk : x;
  g.translate(x0, y);
  g.scale(k, 1);
  g.shadowColor = 'rgba(0,0,0,0.85)';
  g.shadowBlur = Math.max(2, taille * 0.07);
  g.shadowOffsetY = Math.max(1, taille * 0.035);
  if (contour > 0) {
    g.lineJoin = 'round';
    g.miterLimit = 2;
    g.lineWidth = taille * contour;
    g.strokeStyle = 'rgba(4,4,5,0.95)';
    ecrire(g, t, 0, 0, esp, true);
    g.shadowColor = 'transparent';
  }
  g.drawImage(off, -pad, -asc - pad);
  g.restore();
  return lk;
}

// Meilleure coupe d'un titre en au plus `n` lignes : la plus étroite (lignes équilibrées)
function meilleureCoupe(g, mots, n) {
  let meilleur = null, lMin = Infinity;
  const essayer = (debut, lignes) => {
    if (debut >= mots.length) {
      let l = 0;
      for (const s of lignes) l = Math.max(l, g.measureText(s).width);
      if (l < lMin - 0.5) { lMin = l; meilleur = lignes.slice(); }
      return;
    }
    if (lignes.length >= n) return;
    for (let fin = debut + 1; fin <= mots.length; fin++) {
      lignes.push(mots.slice(debut, fin).join(' '));
      essayer(fin, lignes);
      lignes.pop();
    }
  };
  essayer(0, []);
  return { lignes: meilleur || [mots.join(' ')], largeur: meilleur ? lMin : g.measureText(mots.join(' ')).width };
}

// Bordure double qui suit l'encoche en V du bas (décalée parallèlement au bord)
function bordure(g, L, H, e) {
  const apex = H * (1 - ENCOCHE);
  const k = (H - apex) / (L / 2);
  const s = Math.sqrt(1 + k * k);
  for (const [m0, w] of MARGES_BORD) {
    const m = m0 * e, dv = m * s;
    const p = new Path2D();
    p.moveTo(m, m); p.lineTo(L - m, m); p.lineTo(L - m, H - k * m - dv);
    p.lineTo(L / 2, apex - dv); p.lineTo(m, H - k * m - dv); p.closePath();
    broder(g, p, w * e);
  }
}

// Lettre grecque de glyphes.js brodée (même dessin que l'interface) ; 0 si indisponible
function largeurGlyphe(lettre, hauteur, gm) {
  const gl = gm && gm.GLYPHES ? gm.GLYPHES[lettre] : null;
  return gl && gl.boite ? (gl.boite.maxX - gl.boite.minX) * hauteur / 100 : 0;
}
function glypheBrode(g, lettre, x, yHaut, hauteur, gm) {
  if (!gm || typeof gm.cheminSVG !== 'function' || !gm.GLYPHES) return 0;
  const gl = gm.GLYPHES[lettre];
  let d = null, p = null;
  try { d = gm.cheminSVG(lettre); p = d ? new Path2D(d) : null; } catch (e) { p = null; }
  if (!p || !gl || !gl.boite) return 0;
  const k = hauteur / 100;
  g.save();
  g.translate(x - gl.boite.minX * k, yHaut);
  g.scale(k, k);
  g.fillStyle = 'rgba(0,0,0,0.8)';
  g.translate(0, 3 / k);
  g.fill(p);
  g.translate(0, -3 / k);
  g.clip(p);
  const dg = g.createLinearGradient(0, 0, 0, 100);
  dg.addColorStop(0, C_OR_CLAIR); dg.addColorStop(0.5, C_OR); dg.addColorStop(1, C_OR_FONCE);
  g.fillStyle = dg;
  g.fillRect(-5, -5, 110, 110);
  g.lineWidth = 1 / k;
  let n = 0;
  for (let s = -110; s < 110; s += 3 / k, n++) {
    g.strokeStyle = n % 2 ? 'rgba(255,244,214,0.2)' : 'rgba(40,24,4,0.24)';
    g.beginPath(); g.moveTo(s, 105); g.lineTo(s + 63, -5); g.stroke();
  }
  g.restore();
  return largeurGlyphe(lettre, hauteur, gm) || 1;
}

// Visuel du projet en « contain », net, sur son propre fond flouté et assombri (le flou passe par
// une réduction : ctx.filter n'existe pas partout)
function dessinerVisuel(g, image, z, e) {
  const iw = image.naturalWidth || image.width, ih = image.naturalHeight || image.height;
  g.save();
  g.beginPath(); g.rect(z.x, z.y, z.w, z.h); g.clip();
  try {
    const sc = Math.max(z.w / iw, z.h / ih);
    const sw = z.w / sc, sh = z.h / sc;
    const pet = document.createElement('canvas');
    pet.width = 28; pet.height = Math.max(8, Math.round(28 * z.h / z.w));
    const pg = pet.getContext('2d');
    pg.imageSmoothingEnabled = true;
    pg.imageSmoothingQuality = 'high';
    pg.drawImage(image, (iw - sw) / 2, (ih - sh) / 2, sw, sh, 0, 0, pet.width, pet.height);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(pet, z.x - 20 * e, z.y - 20 * e, z.w + 40 * e, z.h + 40 * e);
  } catch (err) { /* fond uni */ }
  g.fillStyle = 'rgba(5,5,6,0.7)';
  g.fillRect(z.x, z.y, z.w, z.h);
  const s = Math.min(z.w / iw, z.h / ih);
  const w = iw * s, h = ih * s;
  g.shadowColor = 'rgba(0,0,0,0.65)';
  g.shadowBlur = 22 * e;
  g.shadowOffsetY = 6 * e;
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.drawImage(image, z.x + (z.w - w) / 2, z.y + (z.h - h) / 2, w, h);
  // papier ivoire : le blanc pur d'une planche (Trip Ice) devient l'ivoire du monde gravé, un peu
  // moins lumineux (il ne frôle plus le bloom) ; les couleurs du visuel restent celles de l'œuvre
  g.shadowColor = 'transparent';
  g.globalCompositeOperation = 'multiply';
  g.fillStyle = '#E9E3D7';
  g.fillRect(z.x + (z.w - w) / 2, z.y + (z.h - h) / 2, w, h);
  g.restore();
}

// Cadre de l'emplacement : filet d'or, fil fin au ras du visuel, équerres de cadrage en or clair
// (un viseur) aux quatre coins. En tirets pour « Votre projet ? » : la place est libre.
function cadreVisuel(g, z, e, libre) {
  const d = 10 * e;
  const p = new Path2D();
  p.rect(z.x - d, z.y - d, z.w + 2 * d, z.h + 2 * d);
  broder(g, p, 2.2 * e, C_OR, libre ? [18 * e, 12 * e] : null);
  if (!libre) {
    const q = new Path2D();
    q.rect(z.x - 2 * e, z.y - 2 * e, z.w + 4 * e, z.h + 4 * e);
    broder(g, q, 0.9 * e, 'rgba(216,182,106,0.7)');
  }
  const l = 66 * e;
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const x = sx < 0 ? z.x - d : z.x + z.w + d;
    const y = sy < 0 ? z.y - d : z.y + z.h + d;
    const c = new Path2D();
    c.moveTo(x, y - sy * l); c.lineTo(x, y); c.lineTo(x - sx * l, y);
    broder(g, c, 6 * e, C_OR_CLAIR);
  }
}

// Pictogramme « image » brodé : cadre arrondi, montagnes, soleil
function pictoImage(g, cx, cy, l, e) {
  const w = l, h = l * 0.74, x0 = cx - w / 2, y0 = cy - h / 2;
  broder(g, rectArrondi(x0, y0, w, h, 14 * e), 5 * e, C_OR_CLAIR);
  const m = new Path2D();
  m.moveTo(x0 + w * 0.14, y0 + h * 0.8);
  m.lineTo(x0 + w * 0.4, y0 + h * 0.42);
  m.lineTo(x0 + w * 0.57, y0 + h * 0.64);
  m.lineTo(x0 + w * 0.69, y0 + h * 0.52);
  m.lineTo(x0 + w * 0.86, y0 + h * 0.8);
  broder(g, m, 5 * e, C_OR_CLAIR);
  const s = new Path2D();
  s.arc(x0 + w * 0.73, y0 + h * 0.28, h * 0.1, 0, Math.PI * 2);
  broder(g, s, 4.5 * e, C_OR_CLAIR);
}

// Motif propre au projet, en filigrane dans l'emplacement vide (opacité opa)
function motifFantome(g, z, motif, projet, r, e, fontG, opa) {
  const cx = z.x + z.w / 2, cy = z.y + z.h / 2;
  g.save();
  g.beginPath(); g.rect(z.x, z.y, z.w, z.h); g.clip();
  g.lineCap = 'round';
  g.lineJoin = 'round';
  if (motif === 'motdepasse') {
    // colonnes de caractères, trois lignes surlignées
    const jeu = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789#$%&*+?@!';
    const cols = 16, lignes = 9;
    const cw = z.w / cols, ch = z.h / lignes;
    const fortes = [1, 4, 7];
    g.font = `500 ${Math.round(ch * 0.46)}px "JetBrains Mono", ui-monospace, Consolas, monospace`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (let j = 0; j < lignes; j++) {
      const fort = fortes.includes(j);
      g.fillStyle = fort ? C_OR_CLAIR : C_OR;
      for (let k = 0; k < cols; k++) {
        g.globalAlpha = opa * (fort ? 1 : 0.3 + r() * 0.35);
        g.fillText(jeu[Math.floor(r() * jeu.length)], z.x + (k + 0.5) * cw, z.y + (j + 0.5) * ch);
      }
    }
    g.globalAlpha = opa;
    g.strokeStyle = C_OR;
    g.lineWidth = 2.2 * e;
    for (const j of fortes) g.stroke(rectArrondi(z.x + 12 * e, z.y + j * ch + 6 * e, z.w - 24 * e, ch - 12 * e, 10 * e));
  } else if (motif === 'tuiles') {
    // damier de tuiles traversé par un chemin, arbres et rochers
    const nY = 8, t = z.h / nY, nX = Math.max(2, Math.floor(z.w / t));
    const x0 = z.x + (z.w - nX * t) / 2, y0 = z.y;
    g.fillStyle = C_OR;
    g.globalAlpha = opa * 0.14;
    for (let a = 0; a < nX; a++) for (let b = 0; b < nY; b++) if ((a + b) % 2) g.fillRect(x0 + a * t, y0 + b * t, t, t);
    g.globalAlpha = opa * 0.5;
    g.strokeStyle = C_OR;
    g.lineWidth = 1.2 * e;
    g.beginPath();
    for (let a = 0; a <= nX; a++) { g.moveTo(x0 + a * t, y0); g.lineTo(x0 + a * t, y0 + nY * t); }
    for (let b = 0; b <= nY; b++) { g.moveTo(x0, y0 + b * t); g.lineTo(x0 + nX * t, y0 + b * t); }
    g.stroke();
    const chemin = [];
    let a = 0, b = 1 + Math.floor(r() * (nY - 2)), dernier = 0;
    chemin.push([a, b]);
    while (a < nX - 1 && chemin.length < 80) {
      const c = r();
      if (c < 0.55) { a++; dernier = 0; }
      else if (c < 0.78 && b > 1 && dernier !== 1) { b--; dernier = -1; }
      else if (b < nY - 2 && dernier !== -1) { b++; dernier = 1; }
      else { a++; dernier = 0; }
      const der = chemin[chemin.length - 1];
      if (der[0] !== a || der[1] !== b) chemin.push([a, b]);
    }
    const surChemin = new Set(chemin.map(([u, v]) => u + ',' + v));
    g.globalAlpha = opa * 0.75;
    g.lineWidth = 2.4 * e;
    for (let k = 0, poses = 0; k < 300 && poses < 16; k++) {
      const u = Math.floor(r() * nX), v = Math.floor(r() * nY);
      if (surChemin.has(u + ',' + v)) continue;
      const px = x0 + (u + 0.5) * t, py = y0 + (v + 0.5) * t;
      g.beginPath();
      if (r() < 0.6) { g.moveTo(px, py - t * 0.3); g.lineTo(px + t * 0.26, py + t * 0.24); g.lineTo(px - t * 0.26, py + t * 0.24); g.closePath(); }
      else g.arc(px, py, t * 0.22, 0, Math.PI * 2);
      g.stroke();
      poses++;
    }
    g.globalAlpha = opa;
    g.strokeStyle = C_OR_CLAIR;
    g.lineWidth = 7 * e;
    g.beginPath();
    chemin.forEach(([u, v], k) => {
      const px = x0 + (u + 0.5) * t, py = y0 + (v + 0.5) * t;
      if (k) g.lineTo(px, py); else g.moveTo(px, py);
    });
    g.stroke();
  } else if (motif === '360') {
    // cercle gradué à 360°, flèche de rotation
    const R = z.h * 0.4;
    g.globalAlpha = opa;
    g.strokeStyle = C_OR;
    g.lineWidth = 2.6 * e;
    g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 1.2 * e;
    g.beginPath(); g.arc(cx, cy, R - 12 * e, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 1.6 * e;
    g.beginPath();
    for (let d = 0; d < 360; d += 5) {
      const an = (d - 90) * DEG;
      const l = d % 45 === 0 ? 30 * e : d % 15 === 0 ? 19 * e : 10 * e;
      const r0 = R - 16 * e, r1 = r0 - l;
      g.moveTo(cx + Math.cos(an) * r0, cy + Math.sin(an) * r0);
      g.lineTo(cx + Math.cos(an) * r1, cy + Math.sin(an) * r1);
    }
    g.stroke();
    g.font = `500 ${Math.round(24 * e)}px "JetBrains Mono", ui-monospace, Consolas, monospace`;
    g.fillStyle = C_OR;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const d of [0, 90, 180, 270]) {
      const an = (d - 90) * DEG, rr = R + 30 * e;
      g.fillText(d + '°', cx + Math.cos(an) * rr, cy + Math.sin(an) * rr);
    }
    const fr = R * 0.66;
    g.strokeStyle = C_OR_CLAIR;
    g.lineWidth = 3 * e;
    g.beginPath(); g.arc(cx, cy, fr, -Math.PI * 0.35, Math.PI * 1.25); g.stroke();
    const af = Math.PI * 1.25, ax = cx + Math.cos(af) * fr, ay = cy + Math.sin(af) * fr;
    g.beginPath(); g.moveTo(ax + 18 * e, ay - 4 * e); g.lineTo(ax, ay); g.lineTo(ax + 6 * e, ay + 18 * e); g.stroke();
  } else {
    // grande initiale en contour
    const lettre = (Array.from(texte(projet && projet.titre) || '?')[0] || '?').toUpperCase();
    const taille = z.h * 0.92;
    g.font = fontG(taille);
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    const m = g.measureText(lettre);
    const asc = m.actualBoundingBoxAscent || taille * 0.72, desc = m.actualBoundingBoxDescent || 0;
    const y = cy + (asc - desc) / 2;
    g.globalAlpha = opa;
    g.strokeStyle = C_OR;
    g.lineWidth = 6 * e;
    g.strokeText(lettre, cx, y);
    g.setLineDash([3 * e, 2.4 * e]);
    g.strokeStyle = C_OR_CLAIR;
    g.lineWidth = 1.4 * e;
    g.strokeText(lettre, cx, y);
  }
  g.restore();
}

// Ombre intérieure : le panneau de l'emplacement paraît en creux dans le tissu
function creux(g, z, force) {
  const cx = z.x + z.w / 2, cy = z.y + z.h / 2;
  g.save();
  g.beginPath(); g.rect(z.x, z.y, z.w, z.h); g.clip();
  const ig = g.createRadialGradient(cx, cy, Math.min(z.w, z.h) * 0.32, cx, cy, Math.hypot(z.w, z.h) * 0.56);
  ig.addColorStop(0, 'rgba(0,0,0,0)');
  ig.addColorStop(1, `rgba(0,0,0,${force})`);
  g.fillStyle = ig;
  g.fillRect(z.x, z.y, z.w, z.h);
  g.restore();
}

// Emplacement vide d'un projet sans image : motif en filigrane, pictogramme, « VISUEL À VENIR »
function emplacementVide(g, z, projet, motif, r, e, fontG) {
  const cx = z.x + z.w / 2, cy = z.y + z.h / 2;
  g.save();
  g.fillStyle = 'rgba(0,0,0,0.3)';
  g.fillRect(z.x, z.y, z.w, z.h);
  g.restore();
  motifFantome(g, z, motif, projet, r, e, fontG, 0.44);
  creux(g, z, 0.55);
  // le centre se calme sous le libellé
  g.save();
  g.beginPath(); g.rect(z.x, z.y, z.w, z.h); g.clip();
  g.translate(cx, cy + 20 * e);
  g.scale(1.55, 1);
  const hg = g.createRadialGradient(0, 0, 0, 0, 0, z.h * 0.4);
  hg.addColorStop(0, 'rgba(6,6,8,0.94)');
  hg.addColorStop(0.62, 'rgba(6,6,8,0.78)');
  hg.addColorStop(1, 'rgba(6,6,8,0)');
  g.fillStyle = hg;
  g.fillRect(-z.w, -z.h, z.w * 2, z.h * 2);
  g.restore();
  pictoImage(g, cx, cy - 40 * e, 152 * e, e);
  const t = 40 * e;
  texteCousu(g, 'VISUEL À VENIR', cx, cy + 100 * e, fontG(t), t, {
    esp: t * 0.12, couleurs: [C_OR_CLAIR, C_OR, C_OR_FONCE], contour: 0.05, satin: 0.12, maxL: z.w - 80 * e,
  });
}

// Emplacement libre de « Votre projet ? » : grand « + » brodé dans un cercle en tirets
function emplacementLibre(g, z, e) {
  const cx = z.x + z.w / 2, cy = z.y + z.h / 2;
  g.save();
  g.fillStyle = 'rgba(0,0,0,0.22)';
  g.fillRect(z.x, z.y, z.w, z.h);
  g.restore();
  creux(g, z, 0.45);
  const c = new Path2D();
  c.arc(cx, cy, 150 * e, 0, Math.PI * 2);
  broder(g, c, 2.2 * e, C_OR, [14 * e, 11 * e]);
  const l = 74 * e;
  const p = new Path2D();
  p.moveTo(cx - l, cy); p.lineTo(cx + l, cy);
  p.moveTo(cx, cy - l); p.lineTo(cx, cy + l);
  broder(g, p, 10 * e, C_OR_CLAIR);
}

// « Ζ.n » brodé en or (lettre de glyphes.js, chiffre en capitales grasses)
function numeroBrode(g, i, cx, yBase, hCap, fontG, gm) {
  const num = '.' + (i + 1);
  const corps = hCap / 0.72;
  const pNum = fontG(corps);
  g.save();
  g.font = pNum;
  const lNum = g.measureText(num).width;
  g.restore();
  const lZ = largeurGlyphe('Ζ', hCap, gm) || hCap * 0.86;
  const ecart = hCap * 0.1;
  const x0 = cx - (lZ + ecart + lNum) / 2;
  if (!glypheBrode(g, 'Ζ', x0, yBase - hCap, hCap, gm)) {
    texteCousu(g, 'Ζ', x0, yBase, `400 ${Math.round(hCap * 1.36)}px "Noto Serif Display", Georgia, serif`, hCap * 1.36,
      { align: 'left', couleurs: [C_OR_CLAIR, C_OR, C_OR_FONCE], contour: 0, satin: 0.18 });
  }
  texteCousu(g, num, x0 + lZ + ecart, yBase, pNum, corps, { align: 'left', couleurs: [C_OR_CLAIR, C_OR, C_OR_FONCE], contour: 0.05, satin: 0.18 });
}

// « → Ω » brodé (flèche tracée, Ω de glyphes.js)
function flecheOmega(g, cx, yBase, hCap, e, gm) {
  const lF = hCap * 1.15, ecart = hCap * 0.38;
  const lO = largeurGlyphe('Ω', hCap, gm) || hCap;
  const x0 = cx - (lF + ecart + lO) / 2, ym = yBase - hCap / 2, b = hCap * 0.34;
  const p = new Path2D();
  p.moveTo(x0, ym); p.lineTo(x0 + lF, ym);
  p.moveTo(x0 + lF - b, ym - b); p.lineTo(x0 + lF, ym); p.lineTo(x0 + lF - b, ym + b);
  broder(g, p, Math.max(2, hCap * 0.1), C_OR_CLAIR);
  if (!glypheBrode(g, 'Ω', x0 + lF + ecart, yBase - hCap, hCap, gm)) {
    texteCousu(g, 'Ω', x0 + lF + ecart, yBase, `400 ${Math.round(hCap * 1.36)}px "Noto Serif Display", Georgia, serif`, hCap * 1.36,
      { align: 'left', couleurs: [C_OR_CLAIR, C_OR, C_OR_FONCE], contour: 0, satin: 0.18 });
  }
}

// Petit losange d'or brodé (bout de filet, joyau du médaillon)
function losangeBrode(g, x, y, dx, dy, e) {
  const p = new Path2D();
  p.moveTo(x, y - dy); p.lineTo(x + dx, y); p.lineTo(x, y + dy); p.lineTo(x - dx, y); p.closePath();
  g.save();
  g.fillStyle = 'rgba(0,0,0,0.75)';
  g.translate(0, 1.5 * e);
  g.fill(p);
  g.translate(0, -1.5 * e);
  const dg = g.createLinearGradient(x, y - dy, x, y + dy);
  dg.addColorStop(0, C_OR_CLAIR); dg.addColorStop(0.55, C_OR); dg.addColorStop(1, C_OR_FONCE);
  g.fillStyle = dg;
  g.fill(p);
  g.restore();
}

// Feuille de laurier brodée : pointe vers ang (rad), base en (x, y) ; ombre du fil portée vers le bas
function feuilleBrodee(g, x, y, ang, len, lar, e) {
  const p = new Path2D();
  p.moveTo(0, 0);
  p.quadraticCurveTo(len * 0.42, -lar, len, 0);
  p.quadraticCurveTo(len * 0.42, lar, 0, 0);
  p.closePath();
  g.save();
  g.translate(x, y + 1.8 * e);
  g.rotate(ang);
  g.fillStyle = 'rgba(0,0,0,0.72)';
  g.fill(p);
  g.restore();
  g.save();
  g.translate(x, y);
  g.rotate(ang);
  const dg = g.createLinearGradient(0, -lar, 0, lar);
  dg.addColorStop(0, C_OR_CLAIR); dg.addColorStop(0.5, C_OR); dg.addColorStop(1, C_OR_FONCE);
  g.fillStyle = dg;
  g.fill(p);
  g.strokeStyle = 'rgba(52,34,8,0.6)';
  g.lineWidth = Math.max(1, 1.3 * e);
  g.beginPath(); g.moveTo(len * 0.08, 0); g.lineTo(len * 0.86, 0); g.stroke();
  g.restore();
}

// Rameau de laurier brodé sur l'arc de rayon rb (angles du canvas, y vers le bas : 90° = bas),
// de a0 (pied, près du nœud) à a1 (pointe). Paires de feuilles tournées vers la pointe, baies d'or.
function rameauLaurier(g, cx, cy, rb, a0, a1, n, tF, e) {
  const sens = Math.sign(a1 - a0) || 1;
  const tige = new Path2D();
  for (let s = 0; s <= 28; s++) {
    const a = a0 + (a1 - a0) * s / 28;
    const x = cx + Math.cos(a) * rb, y = cy + Math.sin(a) * rb;
    if (s) tige.lineTo(x, y); else tige.moveTo(x, y);
  }
  broder(g, tige, Math.max(2, tF * 0.13), C_OR);
  for (let k = 0; k < n; k++) {
    const u = 0.16 + 0.8 * (k / Math.max(1, n - 1));
    const a = a0 + (a1 - a0) * u;
    const x = cx + Math.cos(a) * rb, y = cy + Math.sin(a) * rb;
    const tan = Math.atan2(Math.cos(a) * sens, -Math.sin(a) * sens);
    const len = tF * (1 - 0.38 * u), lar = tF * (0.36 - 0.1 * u);
    feuilleBrodee(g, x, y, tan - 0.64, len, lar, e);     // feuille extérieure / intérieure
    feuilleBrodee(g, x, y, tan + 0.64, len, lar, e);
    if (k % 2 === 1 && k < n - 1) {
      const bx = cx + Math.cos(a) * (rb + tF * 0.5), by = cy + Math.sin(a) * (rb + tF * 0.5);
      g.save();
      g.fillStyle = 'rgba(0,0,0,0.7)';
      g.beginPath(); g.arc(bx, by + 1.5 * e, tF * 0.15, 0, Math.PI * 2); g.fill();
      g.fillStyle = C_OR_CLAIR;
      g.beginPath(); g.arc(bx, by, tF * 0.13, 0, Math.PI * 2); g.fill();
      g.restore();
    }
  }
  // feuille terminale, dans l'axe de la tige
  const x1 = cx + Math.cos(a1) * rb, y1 = cy + Math.sin(a1) * rb;
  feuilleBrodee(g, x1, y1, Math.atan2(Math.cos(a1) * sens, -Math.sin(a1) * sens), tF * 0.7, tF * 0.24, e);
}

// Chevron brodé parallèle à l'encoche en V (galon double et chaîne de losanges), interrompu autour
// du médaillon : ses deux bras montent des pointes de la queue d'aronde vers l'emblème.
function chevronBrode(g, L, H, e, mA, mB, xBord, cx, yC, rExclu) {
  const apex = H * (1 - ENCOCHE);
  const k = (H - apex) / (L / 2);
  const s = Math.sqrt(1 + k * k);
  const yA = (x, m) => H - k * Math.min(x, L - x) - m * s;     // ligne parallèle au bord, à m
  g.save();
  const clip = new Path2D();
  clip.rect(0, 0, L, H);
  clip.arc(cx, yC, rExclu, 0, Math.PI * 2);
  g.clip(clip, 'evenodd');
  for (const m of [mA, mB]) {
    const p = new Path2D();
    p.moveTo(xBord, yA(xBord, m)); p.lineTo(L / 2, apex - m * s); p.lineTo(L - xBord, yA(L - xBord, m));
    broder(g, p, 3.4 * e, C_OR);
  }
  // chaîne de losanges au milieu du galon, alignés sur la pente
  const mM = (mA + mB) / 2, demi = (mB - mA) / 2;
  const pas = 2.3 * demi;
  const ang = Math.atan2(-k, 1);
  const longueur = (L / 2 - xBord) * s;
  for (const sx of [-1, 1]) {
    for (let d = pas * 0.6; d < longueur - pas * 0.3; d += pas) {
      const xg = xBord + d / s;
      const x = sx < 0 ? xg : L - xg;
      const y = yA(xg, mM);
      if (Math.hypot(x - cx, y - yC) < rExclu + demi) continue;
      const a = demi * 0.78, b = demi * 0.46;
      const pl = new Path2D();
      pl.moveTo(-a, 0); pl.lineTo(0, -b); pl.lineTo(a, 0); pl.lineTo(0, b); pl.closePath();
      g.save();
      g.translate(x, y + 1.4 * e);
      g.rotate(sx < 0 ? ang : -ang);
      g.fillStyle = 'rgba(0,0,0,0.7)';
      g.fill(pl);
      g.restore();
      g.save();
      g.translate(x, y);
      g.rotate(sx < 0 ? ang : -ang);
      const dg = g.createLinearGradient(0, -b, 0, b);
      dg.addColorStop(0, C_OR_CLAIR); dg.addColorStop(0.55, C_OR); dg.addColorStop(1, C_OR_FONCE);
      g.fillStyle = dg;
      g.fill(pl);
      g.restore();
    }
  }
  g.restore();
}

// Pointe brodée (moitié basse de l'étendard, retour client : plus de vide sous le titre).
// Champ damassé ton sur ton qui suit l'encoche en V, chevron d'or (galon double, chaîne de
// losanges) qui monte des pointes vers l'emblème, médaillon central « Ζ.n » (« → Ω » pour
// « Votre projet ? ») ceint d'une couronne de laurier. Rien d'inventé : seulement le numéro.
// Traits épais (≥ 3 px pour 1 024) : la pointe se lit encore de loin, à la station.
function pointeBrodee(g, L, H, e, yFin, i, projet, fontG, gm) {
  const cx = L / 2;
  const apex = H * (1 - ENCOCHE);
  const k = (H - apex) / (L / 2);
  const s = Math.sqrt(1 + k * k);
  const m2 = (MARGES_BORD[1][0] + 16) * e, dv2 = m2 * s;
  // médaillon : même centre et même taille sur tous les étendards, réduits si la place manque
  // (haut de la couronne de points sous le type, nœud du laurier au-dessus de l'encoche)
  const yHaut = yFin + 34 * e, yBas = apex - (MARGES_BORD[1][0] + 8) * e * s;
  // hauteur utile : 1,17 R au-dessus du centre (couronne de points), 1,6 R en dessous (laurier)
  let R = 108 * e;
  if (2.77 * R > yBas - yHaut) R = Math.max(66 * e, (yBas - yHaut) / 2.77);
  const Rt = R * 1.17;                     // couronne de points comprise
  const rb = R * 1.42;                     // tige du laurier
  const yMin = yHaut + Rt, yMax = yBas - R * 1.6;
  const yC = yMin <= yMax ? clamp(1215 * e, yMin, yMax) : (yMin + yMax) / 2;

  // 1. champ damassé, dans la bordure intérieure, fondu sous le type (discret : il habille le
  // fond sans concurrencer le chevron et le médaillon)
  const yD = yFin + 34 * e;
  const hD = Math.max(1, Math.ceil(H - yD));
  const off = document.createElement('canvas');
  off.width = L; off.height = hD;
  const og = off.getContext('2d');
  if (og) {
    og.translate(0, -yD);
    const zone = new Path2D();
    zone.moveTo(m2, yD); zone.lineTo(L - m2, yD); zone.lineTo(L - m2, H - k * m2 - dv2);
    zone.lineTo(cx, apex - dv2); zone.lineTo(m2, H - k * m2 - dv2); zone.closePath();
    og.clip(zone);
    const w = 88 * e, h = 120 * e, pente = h / w;
    og.lineCap = 'round';
    og.strokeStyle = 'rgba(216,182,106,0.15)';
    og.lineWidth = 2.6 * e;
    og.beginPath();
    for (let nn = -40; nn <= 40; nn++) {
      for (const sg of [-1, 1]) {
        const ya = yC + sg * pente * (0 - cx) + nn * h, yb = yC + sg * pente * (L - cx) + nn * h;
        if (Math.max(ya, yb) < yD || Math.min(ya, yb) > H) continue;
        og.moveTo(0, ya); og.lineTo(L, yb);
      }
    }
    og.stroke();
    const na = Math.ceil(L / w) + 1, nb = Math.ceil((H - yD) / (h / 2)) + 2;
    const b0 = Math.floor((yD - yC) / (h / 2)) - 1;
    for (let a = -na; a <= na; a++) {
      const x = cx + a * w / 2;
      if (x < m2 - 10 * e || x > L - m2 + 10 * e) continue;
      for (let b = b0; b <= b0 + nb; b++) {
        const y = yC + b * h / 2;
        if (y < yD - 10 * e || y > H) continue;
        if (((a + b) % 2 + 2) % 2 === 0) {
          // nœud : point d'or (ombre du fil dessous)
          og.fillStyle = 'rgba(0,0,0,0.6)';
          og.beginPath(); og.arc(x, y + 1.2 * e, 4.4 * e, 0, Math.PI * 2); og.fill();
          og.fillStyle = 'rgba(216,182,106,0.42)';
          og.beginPath(); og.arc(x, y, 4 * e, 0, Math.PI * 2); og.fill();
        } else {
          // centre de maille : fleuron (petit losange étoilé)
          og.fillStyle = 'rgba(216,182,106,0.22)';
          og.beginPath();
          og.moveTo(x, y - 13 * e);
          og.quadraticCurveTo(x + 2 * e, y - 2 * e, x + 9 * e, y);
          og.quadraticCurveTo(x + 2 * e, y + 2 * e, x, y + 13 * e);
          og.quadraticCurveTo(x - 2 * e, y + 2 * e, x - 9 * e, y);
          og.quadraticCurveTo(x - 2 * e, y - 2 * e, x, y - 13 * e);
          og.fill();
        }
      }
    }
    // fondu en haut (le titre et le type restent seuls sur le noir)
    og.setTransform(1, 0, 0, 1, 0, 0);
    og.globalCompositeOperation = 'destination-in';
    const fd = og.createLinearGradient(0, 0, 0, 130 * e);
    fd.addColorStop(0, 'rgba(0,0,0,0)');
    fd.addColorStop(1, 'rgba(0,0,0,1)');
    og.fillStyle = fd;
    og.fillRect(0, 0, L, hD);
    g.drawImage(off, 0, yD);
  }

  // 2. chevron d'or : galon double parallèle à l'encoche, interrompu autour de l'emblème
  const rExclu = rb + R * 0.42;
  chevronBrode(g, L, H, e, 70 * e, 104 * e, m2 + 6 * e, cx, yC, rExclu);

  // 3. médaillon : halo sombre (il détache l'emblème du damassé), couronne de laurier
  g.save();
  const hg = g.createRadialGradient(cx, yC, R * 0.9, cx, yC, rExclu);
  hg.addColorStop(0, 'rgba(9,9,11,0.97)');
  hg.addColorStop(0.55, 'rgba(9,9,11,0.88)');
  hg.addColorStop(1, 'rgba(9,9,11,0)');
  g.fillStyle = hg;
  g.beginPath(); g.arc(cx, yC, rExclu, 0, Math.PI * 2); g.fill();
  g.restore();
  // filet d'or double à hauteur du médaillon, de la bordure au laurier, sur une bande sombre
  const xA = m2 + 10 * e, xB = cx - rb - R * 0.32;
  if (xB - xA > 40 * e) {
    g.save();
    const bd = g.createLinearGradient(0, yC - 18 * e, 0, yC + 18 * e);
    bd.addColorStop(0, 'rgba(9,9,11,0)'); bd.addColorStop(0.5, 'rgba(9,9,11,0.9)'); bd.addColorStop(1, 'rgba(9,9,11,0)');
    g.fillStyle = bd;
    for (const sx of [-1, 1]) g.fillRect(sx < 0 ? xA - 12 * e : L - xB, yC - 18 * e, xB - xA + 12 * e, 36 * e);
    g.restore();
    const f = new Path2D();
    for (const sx of [-1, 1]) {
      const x0 = cx + sx * (cx - xA), x1 = cx + sx * (cx - xB);
      for (const dy of [-5.5 * e, 5.5 * e]) { f.moveTo(x0, yC + dy); f.lineTo(x1, yC + dy); }
    }
    broder(g, f, 2.4 * e, C_OR);
    for (const sx of [-1, 1]) {
      losangeBrode(g, cx + sx * (cx - xA), yC, 10 * e, 14 * e, e);
      losangeBrode(g, cx + sx * (cx - xB - 12 * e), yC, 6 * e, 8.5 * e, e);
    }
  }
  // deux rameaux qui partent d'un nœud sous le médaillon et remontent jusqu'à mi-hauteur
  const tF = R * 0.33;
  rameauLaurier(g, cx, yC, rb, 78 * DEG, 216 * DEG, 8, tF, e);
  rameauLaurier(g, cx, yC, rb, 102 * DEG, -36 * DEG, 8, tF, e);
  losangeBrode(g, cx, yC + rb + 2 * e, R * 0.1, R * 0.13, e);
  // couronne de points, anneau double, joyaux, numéro au centre
  g.save();
  const nPoints = 36, rP = R * 1.12;
  for (let kk = 0; kk < nPoints; kk++) {
    if (kk % 9 === 0) continue;                       // les quatre joyaux prennent ces places
    const a = (kk / nPoints) * Math.PI * 2;
    const px = cx + Math.cos(a) * rP, py = yC + Math.sin(a) * rP;
    g.fillStyle = 'rgba(0,0,0,0.7)';
    g.beginPath(); g.arc(px, py + 1.4 * e, R * 0.04, 0, Math.PI * 2); g.fill();
    g.fillStyle = kk % 3 === 0 ? C_OR_CLAIR : C_OR;
    g.beginPath(); g.arc(px, py, R * (kk % 3 === 0 ? 0.042 : 0.032), 0, Math.PI * 2); g.fill();
  }
  g.restore();
  const c1 = new Path2D();
  c1.arc(cx, yC, R, 0, Math.PI * 2);
  broder(g, c1, Math.max(2.4 * e, R * 0.04), C_OR);
  const c2 = new Path2D();
  c2.arc(cx, yC, R * 0.88, 0, Math.PI * 2);
  broder(g, c2, 1.4 * e, 'rgba(216,182,106,0.8)');
  for (let kk = 0; kk < 4; kk++) {
    const a = kk * Math.PI / 2;
    losangeBrode(g, cx + Math.cos(a) * rP, yC + Math.sin(a) * rP, R * 0.065, R * 0.09, e);
  }
  const hN = R * 0.6;
  if (projet) numeroBrode(g, i, cx, yC + hN / 2, hN, fontG, gm);
  else flecheOmega(g, cx, yC + hN * 0.45, hN * 0.86, e, gm);
}

/**
 * Couverture d'un étendard (canvas L × H, au rapport du tissu 2,4 × 3,9).
 * projet null : « Votre projet ? ». Rejette en cas d'échec (le chapitre passe alors au repli).
 * texture.userData.zone = [u0, v0, u1, v1] : zone du visuel et du titre (mise en valeur douce).
 */
async function couvertureZeta(projet, i, L, H, outils) {
  if (typeof document === 'undefined') throw new Error('document indisponible');
  const o = outils || {};
  const fontG = await chargerPoliceGrasse();
  const e = L / 1024;
  const c = document.createElement('canvas');
  c.width = L; c.height = H;
  const g = c.getContext('2d');
  if (!g) throw new Error('canvas 2D indisponible');
  const r = mulberry32(graineTitre(projet, i));
  const cx = L / 2;
  const z = { x: CADRE.x * e, y: CADRE.y * e, w: CADRE.w * e, h: CADRE.h * e };

  tisser(g, L, H, r);
  bordure(g, L, H, e);

  // 1. le visuel, grand et net, ou son emplacement vide bien cadré
  const image = projet && texte(projet.image) ? await chargerVisuel(projet.image, o) : null;
  if (image) dessinerVisuel(g, image, z, e);
  else if (projet) {
    let motif = '';
    try { if (typeof o.motifDe === 'function') motif = o.motifDe(projet); } catch (err) { motif = ''; }
    if (!MOTIFS.includes(motif)) motif = motifDeRepli(projet);
    emplacementVide(g, z, projet, motif, r, e, fontG);
  } else emplacementLibre(g, z, e);
  cadreVisuel(g, z, e, !projet);

  // 2. le titre en capitales grasses (le plus grand possible, 3 lignes au plus) et le type en or
  const titre = (projet ? texte(projet.titre) : 'Votre projet ?').toUpperCase()
    .replace(/[   ]+([?!:;])/g, ' $1');
  const mots = titre.split(/[ \t\r\n]+/).filter(Boolean).slice(0, 12);
  const type = projet ? texte(projet.type).toUpperCase() : 'CONTACT';
  const maxL = 860 * e;
  const b0 = BLOC_TITRE[0] * e, b1 = BLOC_TITRE[1] * e;
  let tType = 38 * e, espType = tType * 0.12;
  if (type) {
    for (let k = 0; k < 12; k++) {
      g.font = fontG(tType);
      espType = tType * 0.12;
      if (largeurTexte(g, type, espType) <= maxL || tType <= 24 * e) break;
      tType -= 2 * e;
    }
  }
  const ecartType = (t) => Math.max(26 * e, 0.3 * t);
  const hauteurBloc = (t, n) => 0.72 * t + (n - 1) * t + (type ? ecartType(t) + 0.72 * tType : 0);
  let t = 56 * e, coupe = null;
  for (let tt = 150; tt >= 56 && !coupe; tt -= 4) {
    t = tt * e;
    g.font = fontG(t);
    const nMax = tt > 128 ? 1 : tt > 104 ? 2 : 3;
    for (let k = 1; k <= nMax && !coupe; k++) {
      const cp = meilleureCoupe(g, mots, k);
      if (cp.largeur <= maxL && hauteurBloc(t, cp.lignes.length) <= b1 - b0) coupe = cp;
    }
  }
  if (!coupe) { g.font = fontG(t); coupe = meilleureCoupe(g, mots, 3); }
  const n = coupe.lignes.length;
  // le bloc titre se serre sous le visuel (0,22 de la marge au-dessus) : la pointe garde sa place
  let y = b0 + Math.max(0, (b1 - b0 - hauteurBloc(t, n)) * 0.22) + 0.72 * t;
  const policeT = fontG(t);
  for (const ligne of coupe.lignes) {
    texteCousu(g, ligne, cx, y, policeT, t, { maxL, contour: 0.075 });
    y += t;
  }
  let yFin = y - t;
  if (type) {
    yFin += ecartType(t) + 0.72 * tType;
    texteCousu(g, type, cx, yFin, fontG(tType), tType, {
      esp: espType, couleurs: [C_OR_CLAIR, C_OR, C_OR_FONCE], contour: 0.06, satin: 0.12, maxL,
    });
  }

  // 3. la pointe (moitié basse) : champ damassé, filet d'or, médaillon « Ζ.n » (ou « → Ω »)
  pointeBrodee(g, L, H, e, yFin, i, projet, fontG, o.glyphes);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = o.anisotropie || 8;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.name = 'zeta-etendard-' + (i + 1);
  tex.userData = {
    zone: [(z.x - 16 * e) / L, 1 - (yFin + 24 * e) / H, (z.x + z.w + 16 * e) / L, 1 - (z.y - 16 * e) / H],
    visuel: image ? 'image' : projet ? 'emplacement' : 'votreProjet',
  };
  tex.needsUpdate = true;
  return tex;
}

// Couverture de repli (si tout le reste échoue) : sobre mais propre, mêmes capitales grasses
function couvertureRepli(projet, i, L, H) {
  const c = document.createElement('canvas');
  c.width = L; c.height = H;
  const g = c.getContext('2d');
  const e = L / 1024;
  const gras = (px) => `900 ${Math.round(px)}px "Arial Black", "Archivo Black", Arial, sans-serif`;
  g.fillStyle = '#0B0B0D';
  g.fillRect(0, 0, L, H);
  g.strokeStyle = C_OR;
  g.lineWidth = 2.4 * e;
  g.strokeRect(30 * e, 30 * e, L - 60 * e, H * 0.8);
  g.lineWidth = 2.2 * e;
  g.strokeRect(CADRE.x * e, CADRE.y * e, CADRE.w * e, CADRE.h * e);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = C_IVOIRE;
  g.font = gras(84 * e);
  g.fillText((projet ? texte(projet.titre) : 'Votre projet ?').toUpperCase(), L / 2, H * 0.53, L - 160 * e);
  if (projet && texte(projet.type)) {
    g.fillStyle = C_OR;
    g.font = gras(34 * e);
    g.fillText(texte(projet.type).toUpperCase(), L / 2, H * 0.53 + 80 * e, L - 160 * e);
  }
  g.fillStyle = C_OR;
  g.font = gras(64 * e);
  g.fillText(projet ? 'Ζ.' + (i + 1) : '→ Ω', L / 2, H * 0.78);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

// Couverture : la nôtre d'abord ; sinon util/couvertures.js ; sinon le repli sobre
async function creerCouverture(mod, projet, i, L, H, outils) {
  try {
    const t = await couvertureZeta(projet, i, L, H, outils);
    if (t && t.isTexture) return t;
  } catch (e) {
    console.warn('[zeta] couverture ' + (i + 1) + ' : passage au module partagé.', e);
  }
  if (mod && typeof mod.etendard === 'function') {
    try {
      const t = await mod.etendard(avecImageResolue(projet), i, { largeur: L, hauteur: H });
      if (t && t.isTexture) return t;
    } catch (e) {
      console.warn('[zeta] couverture ' + (i + 1) + ' : repli.', e);
    }
  }
  try { return couvertureRepli(projet, i, L, H); } catch (e) { return null; }
}

// ------------------------------------------------------------------------------ le tissu (shader maison)

// Vent dans le vertex shader (§3.6) : dz = A · (x / w) · (0,5 · sin(x · 3 − t · 2,6 + y · 0,8)
// + 0,5 · bruit3), plus rafales. Adaptation : le bord haut reste fixé à la traverse (facteur
// de suspension), x est compté depuis le bord amont, le bas file dans le sens du vent.
const TISSU_V_PARS = /* glsl */`
uniform float uTemps;
uniform float uAmp;
uniform float uRafale;
uniform float uGraine;
uniform float uVentLocal;
varying vec2 vZUv;
vec3 zetaVent( vec3 p ) {
	float pend = clamp( -p.y / 3.9, 0.0, 1.0 );
	float susp = pow( pend, 0.85 );
	float sens = uVentLocal < 0.0 ? -1.0 : 1.0;
	float force = clamp( abs( uVentLocal ) / 0.38, 0.3, 1.5 );
	float xs = p.x * sens;
	float xl = ( xs + 1.2 ) / 2.4;
	float A = uAmp * ( 0.8 + 0.55 * uRafale ) * ( 0.7 + 0.3 * force );
	float t = uTemps;
	float onde = 0.5 * sin( xs * 3.0 - t * 2.6 + p.y * 0.8 + uGraine );
	float br = b3( vec3( xs * 0.23 + uGraine * 0.13, p.y * 0.21, t * 0.07 ) ) * 2.0 - 1.0;
	float dz = A * susp * ( 0.4 + 0.6 * xl ) * ( onde + 0.5 * br );
	dz += A * 0.1 * susp * sin( xs * 8.5 - t * 7.1 + p.y * 2.3 + uGraine * 3.0 );
	dz += A * 0.3 * susp * ( 0.55 + 0.45 * sin( t * 0.63 + uGraine ) );
	// la hampe est juste derrière : le tissu ne recule jamais jusqu'à elle (max adouci)
	float lim = -0.07 - 4.0 * smoothstep( 0.12, 0.42, abs( p.x ) );
	dz = 0.5 * ( dz + lim + sqrt( ( dz - lim ) * ( dz - lim ) + 0.0004 ) );
	float dx = A * 0.5 * force * sens * pend * pend * ( 0.75 + 0.25 * sin( t * 1.13 + uGraine * 2.0 ) );
	float L = max( 0.35, -p.y );
	float dy = ( dx * dx + 0.3 * dz * dz ) / ( 2.0 * L );
	return vec3( dx, dy, dz );
}
`;

// Même vent pour les glands d'or (maillage instancié des fers) : les réglages propres à chaque
// étendard (amplitude, graine, vent local) arrivent par l'attribut d'instance aVentI.
const GLAND_V_PARS = TISSU_V_PARS
  .replace(/uniform float uAmp;\s*/, '')
  .replace(/uniform float uGraine;\s*/, '')
  .replace(/uniform float uVentLocal;\s*/, '')
  .replace('varying vec2 vZUv;', 'attribute vec4 aGland;\nattribute vec3 aVentI;')
  .replace('vec3 zetaVent(', 'vec3 zetaVentGland(')
  .replace(/uAmp/g, 'aVentI.x')
  .replace(/uGraine/g, 'aVentI.y')
  .replace(/uVentLocal/g, 'aVentI.z');

// Le gland suit la pointe du tissu (déplacement du vent à son ancre), plus un léger balancier
const GLAND_V_DEPL = /* glsl */`
	if ( aGland.z > 0.5 ) {
		transformed += zetaVentGland( vec3( aGland.xy, 0.0 ) );
		float zBal = aGland.w * aVentI.x;
		transformed.x += zBal * 0.2 * sin( uTemps * 1.9 + aVentI.y * 2.0 );
		transformed.z += zBal * 0.16 * sin( uTemps * 1.37 + aVentI.y );
	}
`;

const TISSU_V_NORMALE = /* glsl */`
	vec3 zD0 = zetaVent( position );
	vec3 zDx = zetaVent( position + vec3( 0.05, 0.0, 0.0 ) );
	vec3 zDy = zetaVent( position + vec3( 0.0, 0.05, 0.0 ) );
	vec3 objectNormal = normalize( cross( vec3( 0.05, 0.0, 0.0 ) + zDx - zD0, vec3( 0.0, 0.05, 0.0 ) + zDy - zD0 ) );
	#ifdef USE_TANGENT
		vec3 objectTangent = vec3( tangent.xyz );
	#endif
	vZUv = uv;
`;

// Masque : encoche en V de 0,5 m (queue d'aronde) et bords effilochés (fils qui dépassent,
// effacés dès qu'ils deviennent plus fins qu'un pixel : aucun scintillement).
const TISSU_F_PARS = /* glsl */`
uniform float uSeuilAlpha;
uniform float uImage;
uniform vec3 uFil;
uniform float uGraine;
uniform float uFlash;
uniform vec3 uFlashDir;
uniform vec3 uFlashCouleur;
uniform vec3 uLuneDir;
uniform vec3 uLuneCouleur;
uniform vec4 uZone;
uniform float uLift;
varying vec2 vZUv;
float zHash( vec2 p ) {
	vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
	p3 += dot( p3, p3.yzx + 33.33 );
	return fract( ( p3.x + p3.y ) * p3.z );
}
float zBruit1( float x, float g ) {
	float i = floor( x );
	float f = fract( x );
	f = f * f * ( 3.0 - 2.0 * f );
	return mix( zHash( vec2( i, g ) ), zHash( vec2( i + 1.0, g ) ), f );
}
// d : distance intérieure au bord (m) ; s : abscisse le long du bord (m)
float zBord( float d, float s, float g, float force ) {
	float e = ( zBruit1( s * 9.0, g ) * 0.6 + zBruit1( s * 33.0, g + 7.0 ) * 0.4 ) * 0.022 * force;
	float u = s / 0.0045;
	float h = zHash( vec2( floor( u ), g + 3.1 ) );
	float lon = ( 0.003 + 0.032 * h * h * h ) * force;
	float fil = 1.0 - smoothstep( 0.22, 0.42, abs( fract( u ) - 0.5 ) );
	float net = 1.0 - smoothstep( 0.35, 0.8, fwidth( u ) );
	float dd = d - e + lon * fil * net;
	float aa = max( fwidth( d ), 1e-5 ) * 0.75;
	return smoothstep( -aa, aa, dd );
}
float zMasque( vec2 uv, out float dBord ) {
	vec2 p = vec2( uv.x * 2.4, uv.y * 3.9 );
	float d1 = dot( p, vec2( -0.5, 1.2 ) ) / 1.3;
	float d2 = dot( p - vec2( 2.4, 0.0 ), vec2( 0.5, 1.2 ) ) / 1.3;
	float dV = max( d1, d2 );
	float sV = p.x < 1.2 ? dot( p, vec2( 1.2, 0.5 ) ) / 1.3 : 2.6 - dot( p - vec2( 2.4, 0.0 ), vec2( -1.2, 0.5 ) ) / 1.3;
	float a = zBord( dV, sV, uGraine, 1.0 );
	a *= zBord( p.x, p.y + 11.0, uGraine + 5.0, 0.22 );
	a *= zBord( 2.4 - p.x, p.y + 23.0, uGraine + 9.0, 0.22 );
	dBord = min( dV, min( p.x, 2.4 - p.x ) );
	return a;
}
`;

const TISSU_F_MASQUE = /* glsl */`
	float zBordD = 1.0;
	float zAlpha = zMasque( vZUv, zBordD );
	if ( zAlpha < uSeuilAlpha ) discard;
	diffuseColor.a *= zAlpha;
	float zLum0 = dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
	float zRg = diffuseColor.g / max( diffuseColor.r, 1e-3 );
	// fils d'or de la broderie : un peu de lustre (sans changer la couleur de l'œuvre)
	float zOrBrin = smoothstep( 0.04, 0.12, diffuseColor.r - diffuseColor.b ) * smoothstep( 0.35, 0.6, zRg )
		* ( 1.0 - smoothstep( 0.86, 1.0, zRg ) ) * smoothstep( 0.04, 0.16, zLum0 );
	if ( uImage > 0.5 ) {
		// galon d'or tressé le long des bords (étendards à image)
		float zBande = smoothstep( 0.010, 0.013, zBordD ) * ( 1.0 - smoothstep( 0.027, 0.031, zBordD ) );
		float zq = ( vZUv.x * 2.4 + vZUv.y * 3.9 ) * 230.0;
		float zTr = 0.5 + 0.5 * sin( zq );
		zTr = mix( zTr, 0.5, smoothstep( 0.4, 1.2, fwidth( zq ) ) );
		diffuseColor.rgb = mix( diffuseColor.rgb, mix( vec3( 0.254, 0.084, 0.003 ), vec3( 0.92, 0.73, 0.33 ), zTr ), zBande );
		zOrBrin = max( zOrBrin, zBande );
	}
`;

// Ombre portée : encoche en V de 0,5 m (même géométrie que zMasque, sans effilochage,
// invisible à la résolution de la carte d'ombre)
const TISSU_OMBRE_F_ENCOCHE = /* glsl */`
	{
		vec2 zP = vec2( vZUv.x * 2.4, vZUv.y * 3.9 );
		float zV = max( dot( zP, vec2( -0.5, 1.2 ) ), dot( zP - vec2( 2.4, 0.0 ), vec2( 0.5, 1.2 ) ) );
		if ( zV < 0.0 ) discard;
	}
`;

// Translucidité (§3.6) : un flash venu de derrière ajoute couleurFlash · (1 − NdotL) · 0,5 ;
// contre-jour de lune discret ; couture d'or de la hampe vue par transparence.
const TISSU_F_EMISSIF = /* glsl */`
	{
		vec3 zLf = normalize( ( viewMatrix * vec4( uFlashDir, 0.0 ) ).xyz );
		vec3 zLl = normalize( ( viewMatrix * vec4( uLuneDir, 0.0 ) ).xyz );
		float zTrame = mix( 1.0, 0.22, smoothstep( 0.05, 0.35, zLum0 ) );
		float zNf = dot( normal, zLf );
		totalEmissiveRadiance += uFlashCouleur * ( clamp( uFlash, 0.0, 1.0 ) * ( 1.0 - zNf ) * 0.5 * 0.6 * zTrame );
		totalEmissiveRadiance += uLuneCouleur * ( max( 0.0, -dot( normal, zLl ) ) * 0.05 * zTrame );
		float zx = ( vZUv.x - 0.5 ) * 2.4;
		float zSous = 1.0 - smoothstep( uFil.x - 0.006, uFil.x + 0.002, vZUv.y );
		float zLigne = exp( -zx * zx / 0.0016 ) + 0.22 * exp( -zx * zx / 0.035 );
		float zdy = ( vZUv.y - uFil.x ) * 3.9;
		float zPointe = exp( -( zdy * zdy ) / 0.012 - zx * zx / 0.01 );
		totalEmissiveRadiance += vec3( 1.0, 0.445, 0.013 ) * ( ( zLigne * zSous * uFil.y + zPointe * uFil.z ) * mix( 1.0, 0.2, smoothstep( 0.05, 0.35, zLum0 ) ) );
		// mise en valeur douce du visuel et du titre (étendard actif) : l'œuvre reste nette et lisible
		vec2 zIn = step( uZone.xy, vZUv ) * step( vZUv, uZone.zw );
		totalEmissiveRadiance += diffuseColor.rgb * ( uLift * zIn.x * zIn.y );
	}
`;

function materiauTissu(texture, uPropres, uPartages, haute) {
  const mat = new THREE.MeshStandardMaterial({
    map: texture, side: THREE.DoubleSide, roughness: 0.88, metalness: 0, envMapIntensity: 0.4,
  });
  mat.name = 'zeta-tissu';
  mat.alphaToCoverage = !!haute;          // bords nets et doux avec le MSAA du palier haute
  mat.userData.oeuvre = true;             // le tissu est une œuvre : jamais gravé
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uPartages, uPropres);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + GLSL_BRUIT + TISSU_V_PARS)
      .replace('#include <beginnormal_vertex>', TISSU_V_NORMALE)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n\ttransformed += zD0;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + TISSU_F_PARS)
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + TISSU_F_MASQUE)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n\troughnessFactor = mix( roughnessFactor, 0.42, zOrBrin );')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + TISSU_F_EMISSIF)
      // r160 force l'alpha à 1 (OPAQUE) : on rend la couverture du masque à l'alpha-to-coverage
      // (bords effilochés adoucis par le MSAA). Sans mélange, la couleur n'en dépend pas.
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n\tgl_FragColor.a = clamp( zAlpha, 0.0, 1.0 );');
  };
  mat.customProgramCacheKey = () => 'zeta-tissu-v2';
  return mat;
}

// Extension de orPoli : embrasement par instance (aEmbrase) × part émissive de la pièce (aFer),
// glands au vent (uVent : uTemps, uRafale et textures de bruit partagés)
function etendreOr(shader, uCouleur, uVent) {
  shader.uniforms.uZetaOr = uCouleur;
  if (uVent) Object.assign(shader.uniforms, uVent);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float aEmbrase;\nattribute float aFer;\nvarying float vZEmbrase;\nvarying float vZGland;\n' + GLSL_BRUIT + GLAND_V_PARS)
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvZEmbrase = aEmbrase * aFer;\n\tvZGland = aGland.z;\n' + GLAND_V_DEPL);
  // glands : fil d'or (satiné, sans vernis), pas un miroir qui brûle sous les lumières d'or
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform vec3 uZetaOr;\nvarying float vZEmbrase;\nvarying float vZGland;')
    .replace('#include <color_fragment>', '#include <color_fragment>\n\tdiffuseColor.rgb *= mix( 1.0, 0.8, vZGland );')
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n\troughnessFactor = mix( roughnessFactor, 0.52, vZGland );')
    .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n\t#ifdef USE_CLEARCOAT\n\t\tmaterial.clearcoat *= 1.0 - vZGland;\n\t#endif')
    // fer embrasé : 2,4 (au lieu de 3) — la flamme reste vive, sans tache blanche sous le bloom
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += uZetaOr * ( 2.4 * vZEmbrase );');
}

// ------------------------------------------------------------------------------ creer

export async function creer(ctx) {
  ctx = ctx || {};
  const U = ctx.U || U_PARTAGES;
  const basse = ctx.qualite === 'basse';
  const reduit = !!ctx.reduit;
  const contenu = ctx.contenu || (typeof window !== 'undefined' ? window.PORTFOLIO : null) || {};
  const projets = projetsDe(contenu);
  const n = Math.min(MAX_ETENDARDS, projets.length + 1);   // + « Votre projet ? »
  const stations = stationsPour(n);
  const origine = ctx.origine && ctx.origine.isVector3 ? ctx.origine : V3(0, 0, -5000);
  const ceder = typeof ctx.ceder === 'function' ? () => ctx.ceder() : () => Promise.resolve();
  const alea = (g) => {
    try { if (typeof ctx.aleatoire === 'function') { const r = ctx.aleatoire(g); if (typeof r === 'function') return r; } } catch (e) { /* repli */ }
    return mulberry32(g);
  };
  const ui = ctx.ui || {};
  const son = ctx.son || {};
  const jouer = (nom, p) => { try { if (typeof son.jouer === 'function') son.jouer(nom, p); } catch (e) { /* rien */ } };
  const emettre = (nom, detail) => {
    try { if (ctx.bus && typeof ctx.bus.dispatchEvent === 'function') ctx.bus.dispatchEvent(new CustomEvent(nom, { detail: detail || {} })); } catch (e) { /* rien */ }
  };

  const groupe = new THREE.Group();
  groupe.name = 'chapitre-zeta';
  const jetables = [];        // géométries, matériaux, textures propres au chapitre
  const nettoyages = [];      // fonctions de libération (utilitaires, interactifs)
  const garder = (o) => { if (o) jetables.push(o); return o; };
  let detruit = false;

  // ---- modules facultatifs, puis couvertures lancées tout de suite (polices, images, canvas)
  const [modTrait, modSil, modCouv, modPart, modGlyphes] = await Promise.all([
    importer('../util/trait.js'), importer('../util/silhouettes.js'),
    importer('../util/couvertures.js'), importer('../util/particules.js'),
    importer('../util/glyphes.js'),
  ]);
  // Une couverture coûte quelques dizaines de ms de canvas : on les dessine une par une, en
  // rendant la main entre deux, pendant que le reste du chapitre se construit. En haute, un
  // étendard à image monte à 1 536 px de large : le visuel reste net, même de près (fiche).
  let maxTex = 4096, maxAniso = 8;
  try {
    const cap = ctx.renderer && ctx.renderer.capabilities;
    if (cap) {
      maxTex = num(cap.maxTextureSize, 4096);
      if (typeof cap.getMaxAnisotropy === 'function') maxAniso = clamp(num(cap.getMaxAnisotropy(), 8), 1, 16);
    }
  } catch (e) { /* valeurs par défaut */ }
  const outilsCouv = {
    charger: ctx.charger || null,
    glyphes: modGlyphes,
    motifDe: modCouv && typeof modCouv.motifDe === 'function' ? modCouv.motifDe : null,
    anisotropie: maxAniso,
  };
  const tailleCouv = (projet) => {
    const image = !!(projet && texte(projet.image));
    const L = basse ? (image ? 768 : 512) : image && maxTex >= 2560 ? 1536 : 1024;
    return [L, Math.round(L * TISSU_H / TISSU_L)];
  };
  const couvPretes = new Array(n).fill(null);
  let surCouv = null;                     // (i, texture) : branchement d'une couverture prête
  const chaineCouv = (async () => {
    for (let i = 0; i < n; i++) {
      if (detruit) return;
      await ceder();
      const projetI = i < projets.length ? projets[i] : null;
      const [largeurCouv, hauteurCouv] = tailleCouv(projetI);
      const tex = await creerCouverture(modCouv, projetI, i, largeurCouv, hauteurCouv, outilsCouv);
      if (detruit) { try { if (tex) tex.dispose(); } catch (e) { /* rien */ } return; }
      if (!tex) continue;
      couvPretes[i] = tex;
      if (surCouv) { try { surCouv(i, tex); } catch (e) { /* rien */ } }
    }
  })();

  // ================================================================ 1. la crête (220 × 120 m)
  const segX = basse ? 80 : 160, segZ = basse ? 48 : 96;
  const vx = segX + 1, vz = segZ + 1;
  const pasX = TERRAIN_L / segX, pasZ = TERRAIN_P / segZ;
  const grille = new Float32Array(vx * vz);
  for (let j = 0; j < vz; j++) {
    const z = -TERRAIN_P / 2 + j * pasZ;
    for (let i = 0; i < vx; i++) grille[j * vx + i] = hauteurSol(-TERRAIN_L / 2 + i * pasX, z);
    if ((j & 7) === 7) await ceder();
  }
  const hauteurGrille = (x, z) => {
    const i = Math.min(segX, Math.max(0, Math.round((x + TERRAIN_L / 2) / pasX)));
    const j = Math.min(segZ, Math.max(0, Math.round((z + TERRAIN_P / 2) / pasZ)));
    return grille[j * vx + i];
  };
  const geoSol = garder(terrain({ taille: [TERRAIN_L, TERRAIN_P], segments: [segX, segZ], hauteur: hauteurGrille, ao: true }));
  const solBrut = geoSol.userData && typeof geoSol.userData.hauteurA === 'function' ? geoSol.userData.hauteurA : hauteurSol;
  const sol = (x, z) => { const y = solBrut(x, z); return Number.isFinite(y) ? y : 0; };
  const matSol = garder(pierre({ couleur: '#16181C', rugosite: 0.94, relief: 1.15 }));
  const solGravure = matSol.uniforms && matSol.uniforms.uGravure ? matSol.uniforms.uGravure : null;
  const meshSol = new THREE.Mesh(geoSol, matSol);
  meshSol.name = 'zeta-crete';
  meshSol.receiveShadow = true;          // l'ombre du tissu actif s'y couche pendant un flash
  meshSol.castShadow = false;
  groupe.add(meshSol);
  await ceder();

  // ================================================================ 2. les étendards (le héros)
  const bases = [];
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * ECART;
    const z = -(x * x) / 80;
    const y = sol(x, z);
    // tourné vers le rail de la caméra (lacet d'origine, −14° ; la caméra reculée vise à −15°)
    const lacet = Math.atan2(-2.0, 8.0);
    bases.push({ x, y, z, lacet, cos: Math.cos(lacet), sin: Math.sin(lacet) });
  }
  const b0 = bases[0], bL = bases[n - 1];
  // repère de la hampe (sans le pivot de survol) → repère du chapitre
  function versChapitre(b, x, y, z, out) {
    const o = out || new THREE.Vector3();
    return o.set(b.x + x * b.cos + z * b.sin, b.y + y, b.z - x * b.sin + z * b.cos);
  }

  // uniforms partagés par les tissus (et, pour le vent, par les glands d'or)
  const uRafale = { value: 0 };
  const uPartages = {
    uTemps: U.uTemps || { value: 0 },
    uBruit2D: U.uBruit2D || { value: null },
    uBruit3D: U.uBruit3D || { value: null },
    uFlash: U.uFlash || { value: 0 },
    uFlashDir: U.uFlashDir || { value: V3(0, 1, 0) },
    uFlashCouleur: U.uFlashCouleur || { value: new THREE.Color('#DDF3FF') },
    uLuneDir: U.uLuneDir || { value: V3(-0.25, 0.55, -0.8).normalize() },
    uLuneCouleur: U.uLuneCouleur || { value: new THREE.Color('#A9BCD0') },
    uRafale,
    uSeuilAlpha: { value: basse ? 0.5 : 0.04 },
  };

  const matBois = garder(gravure({ couleur: '#22252A', rugosite: 0.68, metal: 0.18, envMapIntensity: 0.45 }));
  const matFer = garder(metalNoirci({}));
  const uOrCouleur = { value: new THREE.Color('#FFB21E') };
  const uVentOr = { uTemps: uPartages.uTemps, uRafale, uBruit2D: uPartages.uBruit2D, uBruit3D: uPartages.uBruit3D };
  const matOr = garder(orPoli({ cle: 'zeta-fer-v2', etendre: (sh) => etendreOr(sh, uOrCouleur, uVentOr) }));
  if (matOr.roughnessMap) jetables.push(matOr.roughnessMap);   // clone propre au matériau

  const geoHampe = garder(geometrieHampe(basse));
  const geoFerrures = garder(geometrieFerrures(basse));
  const geoOr = garder(geometrieOr(basse));
  const aEmbrase = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
  aEmbrase.setUsage(THREE.DynamicDrawUsage);
  geoOr.setAttribute('aEmbrase', aEmbrase);
  // vent propre à chaque étendard pour ses glands : (amplitude, graine, vent local)
  const aVentI = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
  aVentI.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < n; i++) aVentI.setXYZ(i, AMP_VENT, 0.4 + i * 1.37, 0.36);
  geoOr.setAttribute('aVentI', aVentI);

  const meshHampes = new THREE.InstancedMesh(geoHampe, matBois, n);
  const meshFerrures = new THREE.InstancedMesh(geoFerrures, matFer, n);
  const meshOr = new THREE.InstancedMesh(geoOr, matOr, n);
  meshHampes.name = 'zeta-hampes';
  meshFerrures.name = 'zeta-ferrures';
  meshOr.name = 'zeta-fers-or';
  for (const m of [meshHampes, meshFerrures, meshOr]) {
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.castShadow = false;
    m.receiveShadow = false;
    groupe.add(m);
  }

  // tissus : géométrie partagée, un matériau par étendard (même programme, uniforms propres)
  const geoTissu = garder(new THREE.PlaneGeometry(TISSU_L, TISSU_H, basse ? 16 : 24, basse ? 26 : 39));
  geoTissu.translate(0, -TISSU_H / 2, 0);
  geoTissu.computeBoundingSphere();
  if (geoTissu.boundingSphere) geoTissu.boundingSphere.radius += 0.7;    // marge du vent
  const texAttente = garder(textureAttente());
  // Ombre du tissu : vent et encoche en V calculés dans le shader (voir brancherOmbre). three
  // r160 recopie alphaMap, alphaTest et map du matériau visible sur le customDepthMaterial à
  // chaque passe d'ombre : une alphaMap posée ici serait perdue.
  const matOmbreTissu = garder(new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide,
  }));
  matOmbreTissu.name = 'zeta-tissu-ombre';
  // proxy de survol : une boîte englobe tissu et hampe (le raycast ignore le vent)
  const geoProxy = garder(new THREE.BoxGeometry(2.7, 7.9, 0.8));
  geoProxy.translate(0, -3.05, 0.05);
  const matProxy = garder(new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));

  const etendards = bases.map((b, i) => {
    const projet = i < projets.length ? projets[i] : null;
    const pivot = new THREE.Group();
    pivot.name = 'zeta-etendard-' + i;
    pivot.position.set(b.x, b.y, b.z);
    pivot.rotation.y = b.lacet;
    groupe.add(pivot);
    pivot.updateMatrix();
    const u = {
      uAmp: { value: AMP_VENT },
      uGraine: { value: 0.4 + i * 1.37 },
      uVentLocal: { value: 0.36 },
      uFil: { value: V3(-1, 0, 0) },
      uImage: { value: projet ? 1 : 0 },                 // galon d'or : tous les projets
      uZone: { value: new THREE.Vector4(0, 0, 0, 0) },   // zone visuel + titre (posée avec la couverture)
      uLift: { value: 0 },
    };
    const mat = garder(materiauTissu(texAttente, u, uPartages, !basse));
    const tissu = new THREE.Mesh(geoTissu, mat);
    tissu.name = 'zeta-tissu-' + i;
    tissu.position.set(0, TISSU_HAUT, TISSU_Z);
    tissu.customDepthMaterial = matOmbreTissu;
    tissu.castShadow = i === 0;
    tissu.receiveShadow = false;
    const proxy = new THREE.Mesh(geoProxy, matProxy);
    tissu.raycast = function (raycaster, intersects) {
      const k0 = intersects.length;
      proxy.matrixWorld.copy(this.matrixWorld);
      THREE.Mesh.prototype.raycast.call(proxy, raycaster, intersects);
      for (let k = k0; k < intersects.length; k++) intersects[k].object = this;
    };
    pivot.add(tissu);
    // point d'ancrage de l'étiquette HTML : bas du gland droit (coin bas droit du tissu). Plus bas
    // que le coin, l'étiquette passe à droite sous la colonne de détail au lieu de mordre le tissu.
    const ancre = new THREE.Object3D();
    ancre.name = 'zeta-ancre-' + i;
    ancre.position.set(GLAND_X + 0.01, TISSU_HAUT + GLAND_Y - 0.46, TISSU_Z + 0.04);
    pivot.add(ancre);
    return {
      i, projet, base: b, pivot, tissu, mat, u, ancre,
      branche: null, couv: null,
      amp: AMP_VENT, lacetSurvol: 0, lacetApplique: 0,
      emb: 0, eclat: 0, fil: 0, lift: 0, atteint: false, croit: false,
    };
  });

  // Ombre portée : même vent que le tissu visible (sinon, à chaque flash, c'est un plan plat
  // immobile qui se projette sur la crête) et même encoche en V. Un seul tissu porte l'ombre
  // (changerActif) : ses uniforms propres sont rebranchés sur le programme d'ombre, dont les
  // uniforms sont relus à chaque envoi par three.
  let uOmbre = null;                        // uniforms du programme d'ombre (après compilation)
  let eOmbre = etendards[0] || null;        // étendard qui porte l'ombre
  function brancherOmbre(e) {
    if (e) eOmbre = e;
    if (!uOmbre || !eOmbre) return;
    uOmbre.uAmp = eOmbre.u.uAmp;
    uOmbre.uGraine = eOmbre.u.uGraine;
    uOmbre.uVentLocal = eOmbre.u.uVentLocal;
  }
  matOmbreTissu.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uPartages);
    // clés présentes dès la compilation : three fige ensuite la liste des uniforms envoyés
    shader.uniforms.uAmp = { value: AMP_VENT };
    shader.uniforms.uGraine = { value: 0.4 };
    shader.uniforms.uVentLocal = { value: 0.36 };
    uOmbre = shader.uniforms;
    brancherOmbre(null);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + GLSL_BRUIT + TISSU_V_PARS)
      // depth.glsl n'inclut beginnormal_vertex que sous USE_DISPLACEMENTMAP : seul begin_vertex sert
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n\ttransformed += zetaVent( position );\n\tvZUv = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vZUv;')
      // la map recopiée (couverture) ne sert à rien dans la passe d'ombre
      .replace('#include <map_fragment>', '')
      .replace('#include <alphatest_fragment>', '#include <alphatest_fragment>\n' + TISSU_OMBRE_F_ENCOCHE);
  };
  matOmbreTissu.customProgramCacheKey = () => 'zeta-tissu-ombre-v1';

  function majInstances() {
    for (const e of etendards) {
      meshHampes.setMatrixAt(e.i, e.pivot.matrix);
      meshFerrures.setMatrixAt(e.i, e.pivot.matrix);
      meshOr.setMatrixAt(e.i, e.pivot.matrix);
    }
    meshHampes.instanceMatrix.needsUpdate = true;
    meshFerrures.instanceMatrix.needsUpdate = true;
    meshOr.instanceMatrix.needsUpdate = true;
  }
  majInstances();
  for (const m of [meshHampes, meshFerrures, meshOr]) {
    m.computeBoundingSphere();
    if (m.boundingSphere) m.boundingSphere.radius += 0.5;
  }
  await ceder();

  // ---- zones à garder libres : pied des hampes, rail de la caméra, lignes de vue vers le héros
  const rail = [[b0.x - 12, 14]];
  for (const b of bases) rail.push([b.x + CAM_POS[0], b.z + CAM_POS[2]]);
  rail.push([bL.x + 4, 6]);
  const vues = bases.map((b) => [b.x + CAM_POS[0], b.z + CAM_POS[2], b.x, b.z]);
  function distSegment(x, z, ax, az, bx, bz) {
    const ex = bx - ax, ez = bz - az;
    const l2 = ex * ex + ez * ez || 1e-9;
    const t = clamp(((x - ax) * ex + (z - az) * ez) / l2, 0, 1);
    return Math.hypot(ax + ex * t - x, az + ez * t - z);
  }
  function distRail(x, z) {
    let m = Infinity;
    for (let k = 0; k < rail.length - 1; k++) m = Math.min(m, distSegment(x, z, rail[k][0], rail[k][1], rail[k + 1][0], rail[k + 1][1]));
    return m;
  }
  function distVues(x, z) {
    let m = Infinity;
    for (const v of vues) m = Math.min(m, distSegment(x, z, v[0], v[1], v[2], v[3]));
    return m;
  }
  function presHampe(x, z, r) {
    for (const b of bases) if (Math.hypot(x - b.x, z - b.z) < r) return true;
    return false;
  }
  const xMin = b0.x - 26, xMax = bL.x + 18;

  // ================================================================ 3. le champ de bataille
  const matArmes = garder(gravure({ couleur: '#2A2D33', rugosite: 0.5, metal: 0.45, envMapIntensity: 0.6 }));
  const geoLance = garder(geometrieLance(basse));
  const geoEpee = garder(geometrieEpee(basse));
  const geoBrisee = garder(geometrieBrisee(basse));
  {
    const r = alea(5603);
    const total = basse ? 60 : 180;
    const listes = [[], [], []];
    const qY = new THREE.Quaternion(), qI = new THREE.Quaternion(), axe = V3(0, 1, 0), axeI = V3(1, 0, 0);
    let pose = 0, essais = 0;
    while (pose < total && essais < total * 40) {
      essais++;
      const x = xMin + r() * (xMax - xMin);
      const dz = -9 + r() * 16;
      const z = zCrete(x) + dz;
      if (Math.abs(dz) < 0.9 && x > b0.x - 11 && x < bL.x + 7) continue;      // couture du Trait
      if (presHampe(x, z, 2.3) || distRail(x, z) < 2.6 || distVues(x, z) < 1.4) continue;
      const t = r();
      const type = t < 0.4 ? 0 : t < 0.73 ? 1 : 2;
      const incl = Math.pow(r(), 1.4) * 28 * DEG;
      const dir = r() * Math.PI * 2;
      qY.setFromAxisAngle(axe, r() * Math.PI * 2);
      axeI.set(Math.cos(dir), 0, Math.sin(dir));
      qI.setFromAxisAngle(axeI, incl);
      const q = new THREE.Quaternion().multiplyQuaternions(qI, qY);
      const y = sol(x, z) - 0.04 - r() * 0.06;
      let scale;
      if (type === 0) scale = 0.9 + r() * 0.2;
      else if (type === 1) scale = 0.9 + r() * 0.25;
      else { const h = 0.8 + r() * 0.8; scale = [1, h / 1.3, 1]; }
      listes[type].push({ position: [x, y, z], quaternion: q, scale });
      pose++;
    }
    const noms = ['zeta-lances', 'zeta-epees', 'zeta-hampes-brisees'];
    [geoLance, geoEpee, geoBrisee].forEach((g, k) => {
      if (!listes[k].length) return;
      const m = instancier(g, matArmes, listes[k]);
      m.name = noms[k];
      m.castShadow = false;
      m.receiveShadow = false;
      groupe.add(m);
    });
  }
  await ceder();

  // ---- pierres pâles (#8E939A) : un petit cairn au pied de chaque hampe, le reste semé
  const matPierres = garder(pierre({ couleur: '#8E939A', rugosite: 0.82 }));
  const geosPierres = rochers(2, { detail: basse ? 1 : 2, amplitude: 0.35, aplatir: [0.45, 0.8], graine: 5609 });
  for (const g of geosPierres) garder(g);
  {
    const r = alea(5611);
    const total = basse ? 40 : 80;
    const listes = [[], []];
    let pose = 0;
    // cairns : jamais devant la hampe (la couture y passe)
    for (const b of bases) {
      for (const a0 of [1.05, 2.6, 3.7, 5.2]) {
        if (pose >= total) break;
        const a = a0 + (r() - 0.5) * 0.5;
        const d = 0.2 + r() * 0.12;
        const lx = Math.sin(a) * d, lz = Math.cos(a) * d;
        const p = versChapitre(b, lx, 0, lz);
        const s = 0.2 + r() * 0.2;
        listes[pose & 1].push({ position: [p.x, sol(p.x, p.z) + 0.02, p.z], rotation: [0, r() * Math.PI * 2, 0], scale: [s, s * (0.8 + r() * 0.4), s] });
        pose++;
      }
    }
    let essais = 0;
    while (pose < total && essais < total * 30) {
      essais++;
      const x = xMin + r() * (xMax - xMin);
      const dz = -10 + r() * 18;
      const z = zCrete(x) + dz;
      if (presHampe(x, z, 1.2) || distRail(x, z) < 1.8 || distVues(x, z) < 1.0) continue;
      if (Math.abs(dz) < 0.7 && x > b0.x - 11 && x < bL.x + 7) continue;
      const s = 0.15 + Math.pow(r(), 2.2) * 0.6;
      listes[pose & 1].push({ position: [x, sol(x, z), z], rotation: [(r() - 0.5) * 0.4, r() * Math.PI * 2, (r() - 0.5) * 0.4], scale: [s, s * (0.7 + r() * 0.5), s * (0.8 + r() * 0.4)] });
      pose++;
    }
    geosPierres.forEach((g, k) => {
      if (!listes[k].length) return;
      const m = instancier(g, matPierres, listes[k]);
      m.name = 'zeta-pierres-' + k;
      m.castShadow = false;
      m.receiveShadow = false;
      groupe.add(m);
    });
  }
  await ceder();

  // ---- herbes sèches (gris argent, jamais vertes), plus denses sur la crête
  let meshHerbe = null;
  try {
    meshHerbe = herbe(ctx, {
      nombre: basse ? 700 : 2500,
      zone: (r) => {
        let x = 0, z = 0;
        for (let k = 0; k < 6; k++) {
          x = xMin + r() * (xMax - xMin);
          const s = r() * 2 - 1;
          z = zCrete(x) + Math.sign(s) * Math.pow(Math.abs(s), 1.6) * 11;
          if (!presHampe(x, z, 0.45)) break;
        }
        return { x, z };
      },
      sol,
      hauteur: [0.22, 0.62],
      couleurs: ['#3E434A', '#A9AFB7'],
      graine: 5651,
    });
    if (meshHerbe) groupe.add(meshHerbe);
  } catch (e) {
    console.warn('[zeta] herbes indisponibles.', e);
    meshHerbe = null;
  }
  await ceder();

  // ================================================================ 4. le Trait (état « roche »)
  let trait = null;
  const pieds = [];
  let uFinCouture = 0.6;
  const kpTrait = [], kuTrait = [];
  const solTrait = (x, z) => sol(x, z) + 0.012;
  if (modTrait && typeof modTrait.creerTrait === 'function') {
    try {
      const pts = [V3(b0.x - 10, 0, 0)];
      const idxPieds = [];
      for (let i = 0; i < n; i++) {
        const b = bases[i];
        const s = i % 2 ? 1 : -1;
        const xa = b.x - 3.2, xb = b.x - 1.3, xc = b.x + 1.6;
        pts.push(V3(xa, 0, zCrete(xa) + 0.7 * s));
        pts.push(V3(xb, 0, zCrete(xb) - 0.45 * s));
        idxPieds.push(pts.length);
        pts.push(versChapitre(b, 0, 0, 0.22));                // au pied de la hampe, devant le bois
        pts.push(V3(xc, 0, zCrete(xc) + 0.5 * s));
      }
      pts.push(V3(bL.x + 3.8, 0, zCrete(bL.x + 3.8) - 0.4));
      const iFin = pts.length;
      pts.push(V3(bL.x + 6, 0, -4));
      // sortie verticale en zigzag, jusqu'à (x_dernier + 7, 70, −8)
      for (const [dx, y, z] of [[5.5, 5, -4.5], [6.8, 11, -5.1], [6.0, 18, -5.6], [7.4, 27, -6.3], [6.4, 37, -6.8], [7.5, 49, -7.3], [6.8, 60, -7.7], [7.0, 70, -8.0]]) {
        pts.push(V3(bL.x + dx, y, z));
      }
      trait = modTrait.creerTrait(ctx, {
        points: pts,
        anguleux: true,
        eclair: { niveaux: 3, amplitude: 0.12, segMin: 2, segMax: 5 },
        plagesSol: [[0, iFin]],
        sol: solTrait,
        rayon: [0.07, 0.2],
        rayonMinPx: 1.3,
        etat: 'roche',
        etincelles: true,
        graine: 6061,
      });
      groupe.add(trait.mesh);
      for (const k of idxPieds) pieds.push(trait.uDe(k));
      uFinCouture = trait.uDe(iFin);
      // la pointe passe au pied de la hampe i à station_i − 0,06, quand sa branche démarre
      kpTrait.push(0.02); kuTrait.push(0);
      for (let i = 0; i < n; i++) { kpTrait.push(stations[i] - 0.06); kuTrait.push(pieds[i]); }
      kpTrait.push(0.8, 0.84, 1.0); kuTrait.push(uFinCouture, uFinCouture, 1);
      for (let k = 1; k < kuTrait.length; k++) kuTrait[k] = Math.max(kuTrait[k], kuTrait[k - 1]);
      trait.setProgression(0);
    } catch (e) {
      console.warn('[zeta] Trait indisponible.', e);
      if (trait) { try { trait.dispose(); } catch (e2) { /* rien */ } }
      trait = null;
    }
    // branches : du pied de chaque hampe jusqu'au fer (7,3 m), incrustées en spirale dans le bois
    if (trait) {
      for (const e of etendards) {
        try {
          const r = alea(7100 + e.i * 13);
          const b = e.base;
          const rDe = (y) => HAMPE_R * (1 - 0.14 * (y + 0.4) / (HAMPE_HAUT + 0.4)) + 0.012;
          const pts = [versChapitre(b, 0, 0, 0.22)];
          const poser = (a, h) => pts.push(versChapitre(b, rDe(h) * Math.sin(a), h, rDe(h) * Math.cos(a)));
          let a = 0, h = 0.12;
          poser(a, h);
          while (h < 6.7) {
            const dh = 0.38 + r() * 0.3;
            const da = (r() < 0.72 ? 1 : -0.5) * (0.6 + r() * 0.7);
            const pas = Math.max(1, Math.ceil(Math.abs(da) / 0.42));
            for (let k = 1; k <= pas; k++) poser(a + (da * k) / pas, h + (dh * k) / pas);
            a += da;
            h += dh;
          }
          // retour sur la face avant, puis le collier et le fer
          const aF = Math.round(a / (Math.PI * 2)) * Math.PI * 2;
          const pasF = Math.max(1, Math.ceil(Math.abs(aF - a) / 0.42));
          for (let k = 1; k <= pasF; k++) poser(a + ((aF - a) * k) / pasF, h + ((6.95 - h) * k) / pasF);
          pts.push(versChapitre(b, 0, 7.14, 0.088));
          pts.push(versChapitre(b, 0, FER_POINTE, 0.026));
          const br = modTrait.creerTrait(ctx, {
            points: pts,
            anguleux: true,
            eclair: { niveaux: 1, amplitude: 0.05, segMin: 1, segMax: 2 },
            rayon: [0.02, 0.042],
            rayonMinPx: 1.0,
            etat: 'roche',
            etincelles: true,
            etincellesMax: basse ? 16 : 48,
            autoPlat: false,
            branche: true,
            graine: 7100 + e.i,
          });
          br.setProgression(0);
          br.mesh.visible = false;
          // halo resserré : celui de l'état « roche » (≈ 1 m) noierait une hampe de 14 cm,
          // d'autant que la branche s'enroule et se superpose à elle-même
          const halo = br.mesh.children.find((c) => c && c.name === 'trait-halo');
          const uh = halo && halo.material && halo.material.uniforms;
          if (uh && uh.uHaloLargeur) uh.uHaloLargeur.value = 0.13;
          if (uh && uh.uHaloIntensite) uh.uHaloIntensite.value *= 0.7;
          // lueur de base plus sourde : seule la partie fraîche reste incandescente (couture fine)
          const ut = br.mesh.material && br.mesh.material.uniforms;
          if (ut && ut.uLueur) ut.uLueur.value = 0.26;
          groupe.add(br.mesh);
          e.branche = br;
        } catch (err) {
          console.warn('[zeta] branche ' + (e.i + 1) + ' indisponible.', err);
          e.branche = null;
        }
      }
    }
  }
  await ceder();

  // ================================================================ 5. silhouettes et cendres
  const silhouettes = [];
  if (modSil && typeof modSil.carte === 'function') {
    for (const [x, y, z, h] of ARMEES) {
      try {
        const m = modSil.carte(ctx, 'armee', { hauteur: h, position: [x, y, z], opaciteRepos: 0.11, pied: 0.22 });
        groupe.add(m);
        silhouettes.push(m);
      } catch (e) { console.warn('[zeta] silhouette armée indisponible.', e); }
    }
    try {
      const m = modSil.carte(ctx, 'fleche', { hauteur: 240, position: [300, -40, -560], opaciteRepos: 0.12, pied: 0.28 });
      groupe.add(m);
      silhouettes.push(m);
    } catch (e) { console.warn('[zeta] silhouette flèche indisponible.', e); }
  }

  let cendres = null;
  if (modPart && typeof modPart.creerParticules === 'function') {
    try {
      cendres = modPart.creerParticules(ctx, {
        nombre: basse ? 200 : 600,
        mode: 'wrap',
        suitCamera: true,
        boite: [34, 12, 34],
        couleurs: [{ couleur: '#9AA0A8', poids: 6 }, { couleur: '#7E848C', poids: 3 }, { couleur: '#C4C8CE', poids: 1 }],
        taille: [1.3, 3.2],
        opacite: 0.55,
        additif: false,
        vitesse: 0.28,
        direction: [0.2, -1, 0.08],
        vent: 1.5,
        errance: 0.9,
        scintillement: 0.15,
        bokeh: { net: 7, force: 0.9 },
        flash: 0.8,
        graine: 5605,
      });
      if (cendres && cendres.points) groupe.add(cendres.points);
    } catch (e) {
      console.warn('[zeta] cendres indisponibles.', e);
      cendres = null;
    }
  }
  await ceder();

  // ================================================================ 6. caméra (§3.6) : stations + Catmull-Rom
  function construirePlans(portrait) {
    const kp = [], P = [], C = [], F = [], R = [];
    kp.push(0); P.push(V3(b0.x - 12, 3.2, 14)); C.push(V3(b0.x, 4, 0)); F.push(38); R.push(-1.2 * DEG);
    for (let i = 0; i < n; i++) {
      const b = bases[i];
      kp.push(stations[i]);
      if (portrait) { P.push(V3(b.x + CAM_POS_P[0], CAM_POS_P[1] + b.y, b.z + CAM_POS_P[2])); C.push(V3(b.x + CAM_CIBLE_P[0], CAM_CIBLE_P[1] + b.y, b.z + CAM_CIBLE_P[2])); }
      else { P.push(V3(b.x + CAM_POS[0], CAM_POS[1] + b.y, b.z + CAM_POS[2])); C.push(V3(b.x + CAM_CIBLE[0], CAM_CIBLE[1] + b.y, b.z + CAM_CIBLE[2])); }
      F.push(35); R.push(0);
    }
    // sortie : bascule vers le haut (+75°), puis montée à travers les nuages
    kp.push(0.84); P.push(V3(bL.x + 4, 2.2, 6)); C.push(V3(bL.x + 7, 30, -8)); F.push(40); R.push(1.5 * DEG);
    kp.push(1.0); P.push(V3(bL.x + 6, 30, -2)); C.push(V3(bL.x + 7, 80, -8)); F.push(46); R.push(0);
    return {
      K: kp.length,
      indice: pchip(kp, kp.map((_, k) => k)),
      pos: new THREE.CatmullRomCurve3(P, false, 'centripetal'),
      cib: new THREE.CatmullRomCurve3(C, false, 'centripetal'),
      fov: pchip(kp, F),
      roulis: pchip(kp, R),
    };
  }
  const plansPaysage = construirePlans(false);
  const plansPortrait = construirePlans(true);

  // ---- cadrage adaptatif (paysage) : la zone libre entre le bloc de titre HTML (à gauche) et la
  // colonne de détail (à droite) dépend de la taille de l'écran (titre en vw, colonne en ch). On
  // la mesure dans le DOM (lecture seule : lignes de texte du bloc, boîtes de la colonne), au plus
  // une fois par seconde ou à chaque changement de taille, et on en tire un recul supplémentaire
  // (k ≥ 1, sur l'axe de visée) et le décalage de cadre qui centrent l'étendard dans cette zone,
  // avec une marge. Une ligne du bloc ne compte que si elle est à la hauteur de l'étendard (la
  // liste des projets, en bas à gauche, ne gêne que les glands).
  // Boîtes de l'étendard vu de sa station, projetées sur la pose exacte pour chaque recul essayé
  // (les anciennes boîtes figées, relevées avant le dernier changement de lacet, laissaient
  // l'étendard à 20 px de la colonne de droite) : traverse, pommeaux et fer ; tissu et glands.
  // Petites marges pour le vent calmé (AMP_CALME), le rayon des glands et la flamme du fer.
  const PTS_HAUT = [[0, FER_BAS + 0.62, 0]];
  const PTS_CORPS = [];
  for (const sx of [-1, 1]) {
    for (const dy of [-0.05, 0.05]) PTS_HAUT.push([sx * (TRAVERSE_L / 2 + 0.08), TRAVERSE_Y + dy, TISSU_Z]);
    PTS_CORPS.push([sx * (TISSU_L / 2 + 0.05), TISSU_HAUT, TISSU_Z + 0.1]);
    PTS_CORPS.push([sx * (TISSU_L / 2 + 0.05), TISSU_HAUT - TISSU_H, TISSU_Z + 0.1]);
    PTS_CORPS.push([sx * (GLAND_X + 0.08), TISSU_HAUT + GLAND_Y - 0.5, TISSU_Z + 0.1]);
  }
  const camEssai = new THREE.PerspectiveCamera(35, 16 / 9, 0.05, 200);
  const _pe = V3(0, 0, 0), _pp = V3(0, 0, 0), _pc = V3(0, 0, 0);
  // champ vertical du moteur en portrait (compensation de moteur.js, 7)
  const fovPortrait = (aspect) => Math.min(60, (2 * Math.atan(Math.tan((35 * DEG) / 2) * Math.sqrt(1.6 / aspect))) / DEG);
  // axe horizontal « droite » de la caméra portrait (translation latérale du cadrage portrait)
  const DROITE_P = V3(-(CAM_CIBLE_P[2] - CAM_POS_P[2]), 0, CAM_CIBLE_P[0] - CAM_POS_P[0]).normalize();
  // [x0, y0, x1, y1] de chaque boîte, en hauteurs d'écran par rapport au centre de l'image ;
  // portrait : pose CAM_POS_P / CAM_CIBLE_P, caméra et cible déplacées de dy (m, vertical) et
  // de dx (m, le long de DROITE_P)
  function boitesStation(k, aspect, portrait, dy, dx) {
    const b = bases[0];                   // même pose relative à chaque station
    const cp = portrait ? CAM_POS_P : CAM_POS, cc = portrait ? CAM_CIBLE_P : CAM_CIBLE;
    const d = portrait ? num(dy, 0) : 0, l = portrait ? num(dx, 0) : 0;
    _pc.set(b.x + cc[0] + DROITE_P.x * l, cc[1] + b.y + d, b.z + cc[2] + DROITE_P.z * l);
    _pp.set(b.x + cp[0] + DROITE_P.x * l, cp[1] + b.y + d, b.z + cp[2] + DROITE_P.z * l).sub(_pc).multiplyScalar(k).add(_pc);
    camEssai.position.copy(_pp);
    camEssai.up.set(0, 1, 0);
    camEssai.aspect = aspect;
    camEssai.fov = portrait ? fovPortrait(aspect) : 35;
    camEssai.lookAt(_pc);
    camEssai.updateProjectionMatrix();
    camEssai.updateMatrixWorld(true);
    return [PTS_HAUT, PTS_CORPS].map((pts) => {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const [x, y, z] of pts) {
        versChapitre(b, x, y, z, _pe).project(camEssai);
        const sx = (_pe.x * aspect) / 2, sy = -_pe.y / 2;
        x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
      }
      return [x0, y0, x1, y1];
    });
  }
  const cadrage = { k: 1, kCible: 1, dec: DECALAGE, W: 0, H: 0, t: -10, snap: true };
  function resoudreCadrage(W, H) {
    const G = [], D = [];
    try {
      const sec = typeof document !== 'undefined' ? document.getElementById('zeta') : null;
      const bloc = sec && sec.querySelector('.bloc');
      const droite = sec && sec.querySelector('.droite');
      if (bloc) {
        // lignes de texte (les boutons de l'index occupent toute la largeur du bloc : seul leur
        // texte compte) ; les vrais boutons (fond, bordure) des actions comptent en entier
        const tw = document.createTreeWalker(bloc, NodeFilter.SHOW_TEXT);
        const rg = document.createRange();
        for (let nd = tw.nextNode(); nd; nd = tw.nextNode()) {
          if (!nd.nodeValue || !nd.nodeValue.trim()) continue;
          rg.selectNodeContents(nd);
          for (const r of rg.getClientRects()) if (r.width > 1 && r.height > 1) G.push([r.left, r.top, r.right, r.bottom]);
        }
        for (const b of bloc.querySelectorAll('.actions a, .actions button')) {
          const r = b.getBoundingClientRect();
          if (r.width > 1 && r.height > 1) G.push([r.left, r.top, r.right, r.bottom]);
        }
      }
      if (droite) {
        for (const el of droite.children) {
          const r = el.getBoundingClientRect();
          if (r.width > 1 && r.height > 1) D.push([r.left, r.top, r.right, r.bottom]);
        }
      }
    } catch (e) { /* mesure impossible : cadrage de base */ }
    if (!G.length && !D.length) return { k: 1, dec: DECALAGE };
    // marge franche de part et d'autre (≈ 50 px en 1 440) : l'étendard respire entre le titre et
    // la colonne, le halo du fer embrasé ne touche ni l'un ni l'autre
    const marge = Math.max(36, 0.034 * W);
    const xMaxDroite = W - 90;                    // le rail des chapitres, au bord droit
    const centre = W / H < 1.2;                   // le moteur n'applique pas de décalage : étendard au centre
    for (let k = 1; k <= 1.8001; k += 0.02) {
      let lo = -Infinity, hi = Infinity;
      for (const [bx0, by0, bx1, by1] of boitesStation(k, W / H)) {
        const y0 = H / 2 + by0 * H - marge, y1 = H / 2 + by1 * H + marge;
        let xg = 0, xd = xMaxDroite;
        for (const r of G) if (r[1] < y1 && r[3] > y0) xg = Math.max(xg, r[2]);
        for (const r of D) if (r[1] < y1 && r[3] > y0) xd = Math.min(xd, r[0]);
        lo = Math.max(lo, xg + marge - bx0 * H);
        hi = Math.min(hi, xd - marge - bx1 * H);
      }
      if (centre) { if (lo <= W / 2 && W / 2 <= hi) return { k, dec: 0 }; continue; }
      if (lo <= hi) return { k, dec: clamp(((lo + hi) / 2 - W / 2) / W, 0, 0.22) };
    }
    return { k: 1.8, dec: centre ? 0 : DECALAGE };
  }

  // ---- cadrage adaptatif (portrait) : sur téléphone, le bloc HTML (libellé, titre « Les
  // étendards. », index, détail) occupe le bas de l'écran ; sur tablette en hauteur, il garde la
  // mise en page large (bloc en bas à gauche, colonne en haut à droite). Dans les deux cas, le
  // titre mordait sur le chevron et les glands. On relève les obstacles (lignes de texte du bloc,
  // boîtes de la colonne, barre du haut ; lecture seule), puis on cherche le plus grand étendard
  // (recul k) et la translation de la caméra et de sa cible (dx le long de DROITE_P, dy vertical,
  // en m : même angle de vue) qui le posent entier, fer et glands compris, dans la zone libre.
  // L'étiquette HTML de l'étendard actif (ui.ancre) ne trouve pas de place à côté de lui sur un
  // téléphone : en portrait, son point d'ancrage descend sur la hampe, ETIQUETTE_P px sous les
  // glands, et la recherche réserve cette bande sous l'étendard (jamais d'étiquette sur le tissu).
  const ETIQUETTE_P = 58;
  const cadrageP = { k: 1, kCible: 1, dy: 0, dyCible: 0, dx: 0, dxCible: 0, mpp: 0, W: 0, H: 0, t: -10, snap: true, ancres: false };
  const NEUTRE_P = { k: 1, dy: 0, dx: 0, mpp: 0 };
  function resoudrePortrait(W, H) {
    const O = [];                           // obstacles [x0, y0, x1, y1] en px CSS
    let yHaut = 0.07 * H;
    try {
      for (const id of ['identite', 'statut', 'actions-haut', 'compteur-mobile']) {
        const el = document.getElementById(id);
        if (!el) continue;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.05) continue;
        const r = el.getBoundingClientRect();
        if (r.height > 1 && r.bottom < H * 0.25) yHaut = Math.max(yHaut, r.bottom);
      }
      const sec = document.getElementById('zeta');
      const bloc = sec && sec.querySelector('.bloc');
      const droite = sec && sec.querySelector('.droite');
      const rg = document.createRange();
      for (const zone of [bloc, droite]) {
        if (!zone) continue;
        const tw = document.createTreeWalker(zone, NodeFilter.SHOW_TEXT);
        for (let nd = tw.nextNode(); nd; nd = tw.nextNode()) {
          if (!nd.nodeValue || !nd.nodeValue.trim()) continue;
          rg.selectNodeContents(nd);
          for (const r of rg.getClientRects()) if (r.width > 1 && r.height > 1 && r.bottom > 0 && r.top < H) O.push([r.left, r.top, r.right, r.bottom]);
        }
      }
      // colonne : ses boîtes entières (vignette du visuel comprise), comme en paysage
      if (droite) {
        for (const el of droite.children) {
          const r = el.getBoundingClientRect();
          if (r.width > 1 && r.height > 1 && r.bottom > 0 && r.top < H) O.push([r.left, r.top, r.right, r.bottom]);
        }
      }
      if (bloc) {
        for (const b of bloc.querySelectorAll('.actions a, .actions button')) {
          const r = b.getBoundingClientRect();
          if (r.width > 1 && r.height > 1) O.push([r.left, r.top, r.right, r.bottom]);
        }
      }
    } catch (e) { /* mesure impossible : pose de base */ }
    if (!O.length) return NEUTRE_P;
    // même écran, mêmes obstacles : même réponse (la recherche ne tourne qu'au changement)
    let sig = W + 'x' + H + ':' + Math.round(yHaut);
    for (const o of O) sig += ',' + Math.round(o[0]) + ' ' + Math.round(o[1]) + ' ' + Math.round(o[2]) + ' ' + Math.round(o[3]);
    if (sig === resoudrePortrait.sig) return resoudrePortrait.res;
    resoudrePortrait.sig = sig;
    resoudrePortrait.res = chercherPortrait(W, H, O, yHaut);
    return resoudrePortrait.res;
  }
  function chercherPortrait(W, H, O, yHaut) {
    const marge = Math.max(14, 0.025 * H);
    const xMin = marge, xMax = W - marge - (W >= 700 ? 90 : 0);   // rail des chapitres (grands écrans)
    const yMin = yHaut + marge, yMax = H - marge;
    const aspect = W / H;
    const tanF = Math.tan((fovPortrait(aspect) * DEG) / 2);
    const dist0 = Math.hypot(CAM_POS_P[0] - CAM_CIBLE_P[0], CAM_POS_P[1] - CAM_CIBLE_P[1], CAM_POS_P[2] - CAM_CIBLE_P[2]);
    const libre = (x0, y0, x1, y1) => {
      if (x0 < xMin || x1 > xMax || y0 < yMin || y1 > yMax) return false;
      for (const o of O) if (o[0] < x1 + marge && o[2] > x0 - marge && o[1] < y1 + marge && o[3] > y0 - marge) return false;
      return true;
    };
    // boîtes en px (centre de l'image en 0) : traverse et fer ; tissu, glands et bande d'étiquette
    const enPx = (bx) => [bx[0].map((v) => v * H), bx[1].map((v) => v * H)];
    // le plus grand étendard qui tienne (jamais plus près que 0,9 × la pose de base), centré en
    // largeur autant que possible et calé en haut, sous la barre : même cadrage d'une station à
    // l'autre (seule la taille suit la hauteur de la colonne). 1re passe : haut de l'étendard à
    // moins de 0,1 H de la barre et décalage latéral sous 0,15 W ; 2e passe : partout.
    for (let passe = 0; passe < 2; passe++) for (let k = 0.9; k <= 1.8001; k += 0.02) {
      const [h, c] = enPx(boitesStation(k, aspect, true, 0, 0));
      let meilleur = null, score = Infinity;
      const sy0 = yMin - H / 2 - h[1] + 0.5;    // haut de l'étendard (fer) pile sous la barre
      for (let ix = -10; ix <= 10; ix++) {
        const sx = (ix * W) / 32;
        if (passe === 0 && Math.abs(sx) > 0.15 * W) continue;
        for (let sy = sy0; sy <= 0.25 * H; sy += H / 96) {
          if (passe === 0 && sy - sy0 > 0.1 * H) break;
          const ox = W / 2 + sx, oy = H / 2 + sy;
          if (!libre(ox + h[0], oy + h[1], ox + h[2], oy + h[3])) continue;
          if (!libre(ox + c[0], oy + c[1], ox + c[2], oy + c[3] + ETIQUETTE_P)) continue;
          const s = Math.abs(sx) / W + 0.5 * (sy - sy0) / H;
          if (s < score) { score = s; meilleur = [sx, sy]; }
          break;                                 // plus bas, le score ne fait que croître
        }
      }
      if (!meilleur) continue;
      // décalage voulu à l'écran (px) → translation de la caméra (m) ; deux passes de correction
      const mpp = (2 * tanF * dist0 * k) / H;
      let dx = -meilleur[0] * mpp, dy = meilleur[1] * mpp;
      for (let it = 0; it < 2; it++) {
        const [h2, c2] = enPx(boitesStation(k, aspect, true, dy, dx));
        const ex = meilleur[0] - ((Math.min(h2[0], c2[0]) + Math.max(h2[2], c2[2])) / 2 - (Math.min(h[0], c[0]) + Math.max(h[2], c[2])) / 2);
        const ey = meilleur[1] - ((h2[1] + c2[3]) / 2 - (h[1] + c[3]) / 2);
        dx -= ex * mpp;
        dy += ey * mpp;
      }
      return { k, dy: clamp(dy, -3, 2), dx: clamp(dx, -4, 4), mpp };
    }
    return NEUTRE_P;
  }
  // Poids du cadrage adaptatif le long du chapitre : plein entre la première et la dernière
  // station, nul à l'entrée (plan large) et pendant la montée finale
  function poidsStations(p) {
    return smoothstep(stations[0] - 0.12, stations[0], p) * (1 - smoothstep(stations[n - 1], stations[n - 1] + 0.05, p));
  }

  // fiche ouverte : à 4,2 m de l'étendard, recentré (0,9 s). Visée sur le milieu du bloc visuel +
  // titre + type (5,56 m) : le haut du visuel reste sous la barre du haut, le type au-dessus du bas
  // (à 3,8 m et 5,40 m, le bord haut du visuel passait sous l'identité et le statut).
  const FICHE_D = 4.2, FICHE_D_PORTRAIT = 4.9, FICHE_FOV = 36;
  const fPos = V3(0, 0, 0), fCib = V3(0, 0, 0);
  const _fp = V3(0, 0, 0), _fc = V3(0, 0, 0);
  let fiche = null, ficheNeuve = false, kFiche = 0, portraitCourant = false;
  function poseFiche(i, portrait, outP, outC) {
    const e = etendards[i];
    const b = e.base;
    const th = b.lacet + e.lacetSurvol;
    const sx = Math.sin(th), cz = Math.cos(th);
    const cx = b.x + sx * TISSU_Z, cy = b.y + 5.45, cc = b.z + cz * TISSU_Z;
    const d = portrait ? FICHE_D_PORTRAIT : cadreFiche.d;
    outP.set(cx + sx * d, cy + (portrait ? 0.2 : 0.36), cc + cz * d);
    outC.set(cx, cy + (portrait ? -1.25 : 0.11), cc);
  }
  // Cadre fiche ouverte (paysage) : la colonne de texte de #fiche (.fiche-corps, x ≈ 0,58 W en
  // 1 440) et son dégradé couvrent la droite de l'écran. On mesure son bord gauche (lecture
  // seule, au plus deux fois par seconde) et on pose le tissu entier dans la zone libre à gauche,
  // avec une marge : décalage de cadre qui le centre dans cette zone, distance qui l'y fait tenir
  // (jamais plus près que FICHE_D). Avant : centre forcé à 0,30 W à 4,2 m, le bord droit du tissu
  // touchait le texte (835 px pour 830 px en 1 440) et mordait sur le dégradé. En portrait
  // (aspect < 1,2), le moteur ignore le décalage : la pose portrait ne change pas.
  const cadreFiche = { d: FICHE_D, dec: -0.2, W: 0, H: 0, t: -10 };
  function mesurerFiche(W, H) {
    const tanF = Math.tan((FICHE_FOV * DEG) / 2);
    let bord = 0.575 * W;                             // repli : bord gauche du texte en 1 440
    try {
      const corps = document.querySelector('#fiche .fiche-corps, #fiche .fiche-defile');
      const r = corps && corps.getBoundingClientRect();
      if (r && r.width > 40 && r.left > 0.25 * W && r.left < W) bord = r.left;
    } catch (e) { /* mesure impossible : repli */ }
    const xL = Math.max(24, 0.03 * W);                // marge au bord gauche de l'écran
    const xR = Math.max(xL + 0.3 * W, bord - Math.max(40, 0.045 * W));   // marge avant le texte (dégradé)
    // largeur du tissu à l'écran à la distance d : TISSU_L · H / (2 · d · tan(fov/2)) px
    // (+ 0,1 m : galon, franges et reste de vent calmé)
    const dTient = ((TISSU_L + 0.1) * H) / (2 * tanF * (xR - xL));
    cadreFiche.d = clamp(dTient, FICHE_D, 6.2);
    cadreFiche.dec = clamp((xL + xR) / 2 / W - 0.5, -0.32, 0);
  }

  // ================================================================ 7. ambiance (§3.6)
  const posOr0 = versChapitre(b0, OR0_X, OR0_Y, OR0_Z);
  const ambiance = {
    brouillard: { couleur: '#D29470', densite: 0.004 },
    hemi: { ciel: '#B4C2E0', sol: '#6E4C3C', intensite: 1.0 },
    // derrière : tissus en contre-jour. 0,58 (au lieu de 0,7) : le halo de lune dans les nuages, à
    // gauche du cadre, pesait ~0,04 de luminance moyenne (Ζ.1 à 0,20) ; la scène n'y perd presque rien
    lune: { couleur: '#FFC48A', intensite: 2.2, direction: [0.8, 0.1, -0.6] },   // soleil couchant à droite (hors cadre : pas d'éblouissement)
    or: [
      { position: [posOr0.x, posOr0.y, posOr0.z], suitTrait: false, couleur: OR0_COULEUR, intensite: OR0_I, distance: 26 },
      { position: null, suitTrait: true, couleur: '#FFB21E', intensite: OR1_I, distance: 22 },
    ],
    spot: { intensite: 0, couleur: '#FFF1D6', position: [0, 20, 10], cible: [0, 0, 0], angle: 18, penombre: 0.6, distance: 60 },
    ciel: { visible: true, lueurInterne: 0.05 },
    pluie: { mode: 'off', intensite: 0, vent: 22, vitesse: 18 },
    eclairs: { actifs: true, intervalle: [5, 9], azimut: [-40, 40], distance: [160, 420], clic: true },
    ombre: { centre: [b0.x, b0.y + 3.6, b0.z], taille: 22 },
    parallaxe: 1,
    decalageCadre: DECALAGE,
    // exposition 1,0 (au lieu de 1,05) : Ζ.1 et sa planche blanche montaient à 0,19–0,21 quand la
    // lune perce les nuages ; −5 % partout, le héros reste lumineux, aucun élément n'est retiré
    // (portrait : EXPO_PORTRAIT, posée par update)
    post: {
      exposition: EXPO_PAYSAGE, bloom: { force: 0.55, rayon: 0.5, seuil: 0.95 },
      contraste: 1.1, saturation: 1.12, vignette: 0.28, grain: 0.015, hachures: 0.02,
    },
    son: { accord: 'G', pluie: 0, vent: 1.0, passeBas: 18000, reverb: 'exterieur', couches: { bulles: false, sonar: false, choeur: false } },
    couleurTrait: '#D8B66A',
  };

  // ================================================================ 8. couvertures (attente bornée)
  // La carte change, le programme non (une carte est toujours définie). Envoi au GPU tout de
  // suite (mipmaps comprises) : pas d'à-coup à la première image du chapitre.
  function brancherCouv(i, tex) {
    const e = etendards[i];
    if (!e || !tex || e.couv === tex) return;
    if (detruit) { try { tex.dispose(); } catch (err) { /* rien */ } return; }
    e.couv = tex;
    e.mat.map = tex;
    const zone = tex.userData && tex.userData.zone;
    if (Array.isArray(zone) && zone.length === 4 && zone.every((v) => Number.isFinite(v))) e.u.uZone.value.set(zone[0], zone[1], zone[2], zone[3]);
    else e.u.uZone.value.set(0, 0, 0, 0);
    try { if (ctx.renderer && typeof ctx.renderer.initTexture === 'function') ctx.renderer.initTexture(tex); } catch (err) { /* rien */ }
  }
  await avecDelai(chaineCouv, 6000);
  surCouv = brancherCouv;                 // une couverture en retard se branchera seule
  for (let i = 0; i < n; i++) {
    if (couvPretes[i] && etendards[i].couv !== couvPretes[i]) { brancherCouv(i, couvPretes[i]); await ceder(); }
  }

  // ================================================================ 9. interactions (§3.6)
  let survol = null;
  function cliquer(i) {
    if (i >= projets.length) {                 // « Votre projet ? » : saut au chapitre Ω
      jouer('clic');
      emettre('aller', { chapitre: 'omega' });
      return;
    }
    if (i !== actif) emettre('aller', { chapitre: 'zeta', station: i });
    emettre('fiche:ouvrir', { chapitre: 'zeta', index: i });
  }
  if (typeof ctx.interactif === 'function') {
    for (const e of etendards) {
      try {
        const retirer = ctx.interactif(e.tissu, {
          libelle: 'OUVRIR',
          survol(actifSurvol) {
            if (actifSurvol) survol = e.i;
            else if (survol === e.i) survol = null;
          },
          clic() { cliquer(e.i); },
        });
        if (typeof retirer === 'function') nettoyages.push(retirer);
      } catch (err) { /* moteur absent (banc) */ }
    }
  }

  // ================================================================ 10. animation
  const _v = V3(0, 0, 0), _w = V3(0, 0, 0), _camL = V3(0, 0, 0), _o = V3(0, 0, 0), _tipCam = V3(0, 0, 0);
  const lum0 = V3(0, 0, 0), lum1 = V3(0, 0, 0);
  let actif = 0, pPrec = 0, premiere = true, lumSnap = true;
  let rafalePrec = 0, dernierTissu = -10, ancresPosees = false;

  function indiceStation(p) {
    let k = 0;
    for (let i = 1; i < n; i++) if (Math.abs(p - stations[i]) < Math.abs(p - stations[k])) k = i;
    return k;
  }

  function poserOmbre(i) {
    const b = bases[i];
    if (!b) return;
    ambiance.ombre.centre = [b.x, b.y + 3.6, b.z];
    const f = ctx.eclairs && ctx.eclairs.setOmbre;
    if (typeof f === 'function') {
      _o.set(b.x, b.y + 3.6, b.z).add(origine);
      try { f(_o, 22); } catch (e) { /* rien */ }
    }
  }

  function changerActif(a) {
    actif = a;
    for (const e of etendards) e.tissu.castShadow = e.i === a;    // un seul maillage avec ombre
    brancherOmbre(etendards[a]);                                  // son vent passe à l'ombre
    try { if (typeof ui.sousEtape === 'function') ui.sousEtape(a); } catch (e) { /* rien */ }
    poserOmbre(a);
  }

  // La branche atteint le fer : il s'embrase, gerbe d'étincelles
  function allumer(e) {
    e.eclat = 1;
    if (e.branche && typeof e.branche.gerbe === 'function') {
      try { e.branche.gerbe(basse ? 14 : 34, versChapitre(e.base, 0, FER_POINTE + 0.2, 0, _o)); } catch (err) { /* rien */ }
    }
    jouer('etincelles', { force: 0.6 });
    try { if (ctx.post && typeof ctx.post.moduler === 'function') ctx.post.moduler({ bloom: 0.12 }, 0.25); } catch (err) { /* rien */ }
  }

  function ventLocal(lacet) {
    const v = U.uVent && U.uVent.value;
    if (!v) return 0.36;
    // axe x local de l'étendard, dans le plan xz du monde : (cos θ, −sin θ)
    return v.x * Math.cos(lacet) - v.y * Math.sin(lacet);
  }

  function poserAncres() {
    if (ancresPosees || typeof ui.ancre !== 'function') return;
    for (const e of etendards) { try { ui.ancre('zeta-etendard-' + e.i, e.ancre); } catch (err) { /* rien */ } }
    ancresPosees = true;
  }
  function retirerAncres() {
    if (!ancresPosees) return;
    if (typeof ui.retirerAncre === 'function') {
      for (const e of etendards) { try { ui.retirerAncre('zeta-etendard-' + e.i); } catch (err) { /* rien */ } }
    }
    ancresPosees = false;
  }

  function update(etat) {
    if (!etat || detruit) return;
    const t = num(etat.t, 0);
    const dt = clamp(num(etat.dt, 1 / 60), 0, 0.05);
    const p = clamp(num(etat.p, 0), 0, 1);
    const masque = num(etat.masque, 0);
    const cam = etat.camera || ctx.camera;
    if (cam && cam.position) _camL.copy(cam.position).sub(origine);
    portraitCourant = !!(cam && cam.aspect < 1);
    // le moteur relit ambiance.post à chaque image : en portrait, l'étendard monte au-dessus du
    // bloc de titre et la crête gravée (ivoire) remplit le bas de l'image ; −10 % d'exposition
    ambiance.post.exposition = portraitCourant ? EXPO_PORTRAIT : EXPO_PAYSAGE;
    // sous un masque plein, à l'entrée ou à la sortie : seulement l'indispensable
    const cache = masque > 0.98 && (p < 0.08 || p > 0.92);

    // fiche fermée sans notification (sécurité)
    if (fiche !== null && (etat.ficheOuverte === null || etat.ficheOuverte === undefined)) fiche = null;

    // étendard actif (la fiche l'impose)
    const a = fiche !== null ? fiche : indiceStation(p);
    if (a !== actif) changerActif(a);

    // fiche : approche en 0,9 s, glisse d'un étendard à l'autre
    kFiche = approcher(kFiche, fiche !== null ? 1 : 0, dt / 0.9);
    // cadre fiche (paysage) : bord gauche de la colonne de texte relu au plus deux fois par seconde
    if (fiche !== null && !portraitCourant && typeof window !== 'undefined') {
      const W = window.innerWidth || 0, H = window.innerHeight || 0;
      if (W > 0 && H > 0 && (W !== cadreFiche.W || H !== cadreFiche.H || t - cadreFiche.t > 0.5 || t < cadreFiche.t)) {
        mesurerFiche(W, H);
        cadreFiche.W = W; cadreFiche.H = H; cadreFiche.t = t;
      }
    }
    if (fiche !== null) {
      poseFiche(fiche, portraitCourant, _fp, _fc);
      if (ficheNeuve) { fPos.copy(_fp); fCib.copy(_fc); ficheNeuve = false; }
      else { dampV3(fPos, _fp, 5, dt); dampV3(fCib, _fc, 5, dt); }
    }
    // cadrage adaptatif : zone libre mesurée au plus une fois par seconde (ou au redimensionnement)
    if (!portraitCourant && typeof window !== 'undefined' && !cache) {
      const W = window.innerWidth || 0, H = window.innerHeight || 0;
      if (W > 0 && H > 0 && (W !== cadrage.W || H !== cadrage.H || t - cadrage.t > 1 || t < cadrage.t)) {
        const r = resoudreCadrage(W, H);
        cadrage.kCible = r.k;
        cadrage.dec = r.dec;
        cadrage.W = W; cadrage.H = H; cadrage.t = t;
      }
    } else if (portraitCourant) {
      cadrage.kCible = 1;
      if (typeof window !== 'undefined' && !cache) {
        const W = window.innerWidth || 0, H = window.innerHeight || 0;
        if (W > 0 && H > 0 && (W !== cadrageP.W || H !== cadrageP.H || t - cadrageP.t > 1 || t < cadrageP.t)) {
          const r = resoudrePortrait(W, H);
          cadrageP.kCible = r.k;
          cadrageP.dyCible = r.dy;
          cadrageP.dxCible = r.dx;
          cadrageP.mpp = r.mpp;
          cadrageP.W = W; cadrageP.H = H; cadrageP.t = t;
        }
      }
    }
    // point d'ancrage des étiquettes : coin du gland droit (paysage) ; sur la hampe, sous les
    // glands (portrait, voir ETIQUETTE_P). Réécrit seulement quand il change.
    const yAncreP = TISSU_HAUT + GLAND_Y - 0.5 - (ETIQUETTE_P + 2) * cadrageP.mpp;
    if (portraitCourant && cadrageP.mpp > 0) {
      if (cadrageP.ancres !== yAncreP) {
        for (const e of etendards) e.ancre.position.set(0, yAncreP, TISSU_Z + 0.04);
        cadrageP.ancres = yAncreP;
      }
    } else if (cadrageP.ancres !== false) {
      for (const e of etendards) e.ancre.position.set(GLAND_X + 0.01, TISSU_HAUT + GLAND_Y - 0.46, TISSU_Z + 0.04);
      cadrageP.ancres = false;
    }
    cadrage.k = cadrage.snap ? cadrage.kCible : damp(cadrage.k, cadrage.kCible, 4, dt);
    cadrage.snap = false;
    cadrageP.k = cadrageP.snap ? cadrageP.kCible : damp(cadrageP.k, cadrageP.kCible, 4, dt);
    cadrageP.dy = cadrageP.snap ? cadrageP.dyCible : damp(cadrageP.dy, cadrageP.dyCible, 4, dt);
    cadrageP.dx = cadrageP.snap ? cadrageP.dxCible : damp(cadrageP.dx, cadrageP.dxCible, 4, dt);
    cadrageP.snap = false;
    // le moteur relit ce décalage à chaque image (amorti λ = 6). Il mène l'approche (sortie
    // cubique, l'approche est en entrée-sortie) : l'étendard glisse à gauche, hors de la colonne
    // qui apparaît, avant de grandir ; à la fermeture, il ne revient qu'à la fin du recul
    const decStation = lerp(DECALAGE, cadrage.dec, poidsStations(p));
    const kDec = 1 - Math.pow(1 - kFiche, 3);
    ambiance.decalageCadre = lerp(decStation, cadreFiche.dec, kDec);

    // rafales (partagées par tous les tissus) et claquements synchronisés
    const rr = 0.5 + 0.32 * Math.sin(t * 0.37 + 1.3) + 0.18 * Math.sin(t * 0.83 + 4.1) + 0.1 * Math.sin(t * 2.1);
    const raf = smoothstep(0.62, 0.98, rr);
    uRafale.value = reduit ? raf * 0.5 : raf;
    if (raf > 0.35 && rafalePrec <= 0.35 && t - dernierTissu > 2.6 && masque < 0.5 && p > 0.06 && p < 0.86) {
      jouer('tissu', { force: 0.45 + 0.5 * raf });
      dernierTissu = t;
    }
    rafalePrec = raf;

    // le Trait : couture le long de la crête, puis sortie verticale
    if (trait) {
      trait.setProgression(interpLin(kpTrait, kuTrait, p));
      trait.mesh.visible = p > 0.015;
      if (!cache) trait.update(t, dt);
    }

    // étendards : branches, fers, tissus, pivot de survol
    let sales = false;
    let brancheVive = null, brancheBase = null;
    for (const e of etendards) {
      const i = e.i;
      const b = remap(p, stations[i] - 0.06, stations[i]);
      if (e.branche) {
        e.branche.setProgression(b);
        // seules les branches proches du cadre sont dessinées (3 appels de dessin chacune)
        const proche = Math.abs(e.base.x - _camL.x) < BRANCHE_PROCHE || i === actif;
        const vis = b > 0.002 && proche && !cache;
        e.branche.mesh.visible = vis;
        if (vis) {
          // éclat vif tant qu'elle grimpe, braise discrète sur le fer une fois arrivée
          if (typeof e.branche.setEclat === 'function') e.branche.setEclat(b < 0.985 ? 1 : 0.35);
          e.branche.update(t, dt);
        }
      }
      const atteint = b >= 0.985;
      e.croit = b > 0.002 && !atteint;
      if (e.croit && e.branche && e.branche.mesh.visible && !brancheVive) { brancheVive = e.branche; brancheBase = e.base; }
      if (atteint && !e.atteint && !premiere && Math.abs(p - pPrec) < 0.03 && masque < 0.6) allumer(e);
      e.atteint = atteint;

      // embrasement du fer (pulsation émissive), plus vif sur l'étendard actif
      e.emb = damp(e.emb, atteint ? (i === actif ? 1 : 0.42) : 0, 4, dt);
      e.eclat = Math.max(0, e.eclat - dt / 0.7);
      const puls = reduit ? 1 : 0.8 + 0.2 * Math.sin(t * 5.65 + i * 1.7);
      aEmbrase.array[i] = e.emb * puls + e.eclat * 1.4;

      // couture lumineuse derrière le tissu (vue par transparence)
      const tipY = e.branche ? e.branche.pointe(_v).y - e.base.y : FER_POINTE * b;
      e.u.uFil.value.x = (tipY - (TISSU_HAUT - TISSU_H)) / TISSU_H;
      // au repos, la couture n'est plus qu'un souvenir (0,015 au lieu de 0,1) : la ligne d'or
      // verticale ne raye plus le visuel ni le titre de l'étendard immobile (fiche comprise)
      e.fil = damp(e.fil, e.croit ? 1 : atteint ? 0.015 : 0, e.croit ? 10 : 1.6, dt);
      e.u.uFil.value.y = e.fil * 1.1;
      e.u.uFil.value.z = e.croit ? 2.4 : 0;

      // le vent se calme sur l'étendard actif ou survolé (0,5 s)
      const calme = i === actif || i === survol || i === fiche;
      e.amp = damp(e.amp, (calme ? AMP_CALME : AMP_VENT) * (reduit ? 0.6 : 1), 6, dt);
      e.u.uAmp.value = e.amp;

      // mise en valeur douce du visuel et du titre : l'étendard actif (ou la fiche) s'éclaire
      const lift = i === fiche ? LIFT_FICHE : i === actif ? LIFT_ACTIF : i === survol ? LIFT_ACTIF * 0.75 : LIFT_REPOS;
      const kImage = e.couv && e.couv.userData && e.couv.userData.visuel === 'image' ? LIFT_K_IMAGE : 1;
      e.lift = damp(e.lift, lift * kImage * (1 - remap(p, 0.84, 0.95)), 3, dt);
      e.u.uLift.value = e.lift;

      // survol : pivote de 12° vers la caméra
      let cible = 0;
      if (i === survol || i === fiche) {
        const vise = Math.atan2(_camL.x - e.base.x, _camL.z - e.base.z);
        cible = clamp(ecartAngle(vise, e.base.lacet), -12 * DEG, 12 * DEG);
      }
      e.lacetSurvol = damp(e.lacetSurvol, cible, 5, dt);
      if (Math.abs(e.lacetSurvol - e.lacetApplique) > 1e-4) {
        e.pivot.rotation.y = e.base.lacet + e.lacetSurvol;
        e.pivot.updateMatrix();
        e.lacetApplique = e.lacetSurvol;
        sales = true;
      }
      e.u.uVentLocal.value = ventLocal(e.pivot.rotation.y);
      aVentI.setXYZ(i, e.amp, e.u.uGraine.value, e.u.uVentLocal.value);   // ses glands suivent
    }
    aEmbrase.needsUpdate = true;
    aVentI.needsUpdate = true;
    if (sales) majInstances();

    // portrait : gravure du sol adoucie (voir OR0_P) ; réécrite seulement au changement
    if (solGravure && solGravure.value !== (portraitCourant ? SOL_GRAVURE_PORTRAIT : 1)) solGravure.value = portraitCourant ? SOL_GRAVURE_PORTRAIT : 1;

    // lumières : or[0] devant l'étendard actif, or[1] sur la pointe du Trait (§3.6)
    const rig = ctx.rig;
    if (rig && Array.isArray(rig.or) && rig.or.length >= 2) {
      if (portraitCourant) versChapitre(bases[actif], OR0_P[0], OR0_P[1], OR0_P[2], _w);
      else versChapitre(bases[actif], OR0_X, OR0_Y, OR0_Z, _w);
      if (lumSnap) lum0.copy(_w); else dampV3(lum0, _w, 4, dt);
      rig.or[0].position.copy(lum0).add(origine);
      rig.or[0].intensity = (portraitCourant ? OR0_I_P : OR0_I) * (1 - remap(p, 0.84, 0.95)) * (fiche !== null ? 1.1 : 1);
      const src = brancheVive || trait;
      if (src) {
        src.pointe(_v);
        let iOr1 = OR1_I;
        if (brancheVive && brancheBase) {
          // derrière la hampe (repère de l'étendard) : lueur sur les arêtes et le sol, jamais un point brûlé
          _v.x -= 0.5 * brancheBase.sin;
          _v.y += 0.15;
          _v.z -= 0.5 * brancheBase.cos;
          iOr1 = OR1_I_BRANCHE;
        } else {
          _v.y += 0.7;
          if (portraitCourant) iOr1 = OR1_I * OR1_K_PORTRAIT;   // flaque d'or au sol, sous le texte
        }
        if (lumSnap) lum1.copy(_v); else dampV3(lum1, _v, 10, dt);
        rig.or[1].position.copy(lum1).add(origine);
        rig.or[1].intensity = trait && p > 0.015 ? iOr1 * (1 - 0.6 * remap(p, 0.9, 1.0)) : 0;
      } else {
        rig.or[1].intensity = 0;
      }
      lumSnap = false;
    }

    if (cendres && !cache) cendres.update(t, dt);
    pPrec = p;
    premiere = false;
  }

  // ================================================================ 11. caméra personnalisée
  function camera(p, out, etat) {
    if (!out || !out.position || !out.cible) return out;
    const cam = (etat && etat.camera) || ctx.camera;
    const portrait = !!(cam && cam.aspect < 1);
    const plans = portrait ? plansPortrait : plansPaysage;
    const pp = clamp(num(p, 0), 0, 1);
    const u = plans.K > 1 ? clamp(plans.indice(pp) / (plans.K - 1), 0, 1) : 0;
    plans.pos.getPoint(u, out.position);
    plans.cib.getPoint(u, out.cible);
    out.fov = plans.fov(pp);
    out.roulis = plans.roulis(pp);
    // cadrage adaptatif : recul supplémentaire sur l'axe de visée (zone libre étroite)
    if (!portrait && cadrage.k > 1.0005) {
      const f = 1 + (cadrage.k - 1) * poidsStations(pp);
      if (f > 1.0005) out.position.sub(out.cible).multiplyScalar(f).add(out.cible);
    }
    // portrait : recul et translation (zone libre hors du bloc de titre et de la colonne HTML)
    if (portrait && (Math.abs(cadrageP.k - 1) > 5e-4 || Math.abs(cadrageP.dy) > 1e-3 || Math.abs(cadrageP.dx) > 1e-3)) {
      const w = poidsStations(pp);
      if (w > 1e-3) {
        out.position.sub(out.cible).multiplyScalar(1 + (cadrageP.k - 1) * w).add(out.cible);
        const lx = DROITE_P.x * cadrageP.dx * w, lz = DROITE_P.z * cadrageP.dx * w, ly = cadrageP.dy * w;
        out.position.x += lx; out.position.y += ly; out.position.z += lz;
        out.cible.x += lx; out.cible.y += ly; out.cible.z += lz;
      }
    }
    // sortie : la visée accompagne la pointe du Trait (calculée depuis p, sans retard) ; sans
    // cela, la bascule vers le ciel précède la montée et le Trait sort du cadre par le bas
    if (trait && pp > 0.78) {
      const k = smoothstep(0.785, 0.835, pp) * (1 - smoothstep(0.95, 1.0, pp));
      if (k > 1e-3) {
        trait.pointA(interpLin(kpTrait, kuTrait, pp), _tipCam);
        _tipCam.y += 1.5;                 // pointe au tiers inférieur : elle file vers le haut du cadre
        out.cible.lerp(_tipCam, k);
      }
    }
    if (kFiche > 1e-3) {
      const k = easeInOutCubic(kFiche);
      out.position.lerp(fPos, k);
      out.cible.lerp(fCib, k);
      out.fov = lerp(out.fov, FICHE_FOV, k);
      out.roulis *= 1 - k;
    }
    return out;
  }

  // ================================================================ 12. instance du chapitre
  // état initial : un premier passage pose les uniforms (rien n'est dessiné de travers)
  changerActif(0);

  return {
    groupe,
    ambiance,
    camera,
    update,

    activer(sens) {
      premiere = true;
      lumSnap = true;
      survol = null;
      cadrage.snap = true;
      cadrage.t = -10;                    // nouvelle mesure de la zone libre dès la première image
      cadrageP.snap = true;
      cadrageP.t = -10;
      poserAncres();
      const a = sens < 0 ? n - 1 : 0;
      actif = -1;
      changerActif(a);
    },

    desactiver() {
      retirerAncres();
      survol = null;
      fiche = null;
      kFiche = 0;
      ambiance.decalageCadre = DECALAGE;
    },

    // index du projet dont la fiche est ouverte, ou null
    surFiche(index) {
      if (index === null || index === undefined || !Number.isFinite(+index)) { fiche = null; return; }
      const k = Math.round(+index);
      if (k < 0 || k >= projets.length) { fiche = null; return; }
      if (fiche === null) ficheNeuve = true;
      fiche = k;
    },

    // pointe du Trait (locale) pour la proximité sonore ; null s'il n'est pas encore tracé
    pointeTrait(out) {
      if (!trait || !trait.mesh.visible) return null;
      return trait.pointe(out || new THREE.Vector3());
    },
    // vol entre deux mondes (moteur) : extrémités du Trait, le pont d'or relie la fin de l'un au début du suivant
    debutTrait(out, d = 0) { return trait ? trait.pointA(d, out || new THREE.Vector3()) : null; },
    finTrait(out, d = 0) { return trait ? trait.pointA(1 - d, out || new THREE.Vector3()) : null; },

    dispose() {
      if (detruit) return;
      detruit = true;
      retirerAncres();
      for (const f of nettoyages) { try { f(); } catch (e) { /* rien */ } }
      nettoyages.length = 0;
      if (trait) { try { trait.dispose(); } catch (e) { /* rien */ } }
      for (const e of etendards) {
        if (e.branche) { try { e.branche.dispose(); } catch (err) { /* rien */ } }
        if (e.couv) { try { e.couv.dispose(); } catch (err) { /* rien */ } }
        e.branche = null;
        e.couv = null;
      }
      for (const m of silhouettes) { try { if (m.userData && typeof m.userData.dispose === 'function') m.userData.dispose(); } catch (e) { /* rien */ } }
      if (meshHerbe && meshHerbe.userData && typeof meshHerbe.userData.dispose === 'function') { try { meshHerbe.userData.dispose(); } catch (e) { /* rien */ } }
      if (cendres) { try { cendres.dispose(); } catch (e) { /* rien */ } }
      for (const m of [meshHampes, meshFerrures, meshOr]) { try { m.dispose(); } catch (e) { /* rien */ } }
      groupe.traverse((o) => { if (o.isInstancedMesh && o !== meshHampes && o !== meshFerrures && o !== meshOr) { try { o.dispose(); } catch (e) { /* rien */ } } });
      for (const o of jetables) { try { o.dispose(); } catch (e) { /* rien */ } }
      jetables.length = 0;
      if (groupe.parent) groupe.parent.remove(groupe);
      groupe.clear();
    },
  };
}

export default { meta, creer };
