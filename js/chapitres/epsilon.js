// =====================================================================================
//  js/chapitres/epsilon.js : Ε · LA CHAÎNE (SPEC_V2 §3.5)
//  La nef d'une cathédrale en ruine, inondée et ouverte sur l'orage. Axe de la nef : −Z.
//  Eau à y = 0, sol à y = −0,5.
//
//  HÉROS : le bas-relief du logo d'ALPHA (abside, z = −33,6).
//   - déplacement CPU (144² en haute, 80² en basse) tiré du logo : le clair ressort, les
//     hachures sombres forment des sillons ; normal map Sobel 1 024² (force 2,2) ;
//   - matériau maison : pierre éclaircie selon la hauteur, cavités humides, filets d'eau,
//     bords fondus dans le panneau par un masque radial (superellipse) ;
//   - l'or s'infiltre dans les sillons (yeux et contours d'abord), front chauffé à blanc ;
//   - halo du curseur (les hachures claires s'allument), lumière rasante qui balaie le
//     visage ligne par ligne (spot du rig), éclair rasant au clic et frappe automatique.
//  AUTOUR : lumières votives (une par abonné YouTube, vague réversible + reflet), piliers
//  fasciculés, arcades, voûte crevée, abside, caméra REC, eau miroir, colonnes de lune,
//  brume, poussières, braises.
//  RETOUR CLIENT (plus visuel, plus gros, plus concis) — la nef se lit comme sa page de chaîne :
//   - la BANNIÈRE ALPHA (sa bannière YouTube) tendue sous le grand arc, au-dessus du visage ;
//   - la BANNIÈRE DES RÉSEAUX, suspendue à gauche : logos YouTube et TikTok redessinés
//     (émail sur or), GROS chiffres d'abonnés en capitales grasses, libellé court « ABONNÉS » ;
//   - le TRIPTYQUE à droite : 3 cadres dorés 16:9 qui reçoivent les miniatures de
//     contenu.videos, « VIDÉO À VENIR » tant qu'elles manquent (remplace les vitraux) ;
//   - disposition recalculée selon le format d'écran (côtés en paysage, au-dessus en portrait),
//     pour rester dans le cadre de la station sans toucher au texte HTML.
// =====================================================================================
import * as THREE from 'three';
import { U as U_PARTAGES } from '../util/uniformes.js';
import { clamp, damp, remap, smoothstep, parseNombre, pchip } from '../util/anim.js';
import * as MAT from '../util/materiaux.js';
import { GLSL as GLSL_BRUIT } from '../util/bruit.js';
import { creerTrait } from '../util/trait.js';
import { arcBrise, lathe, fusionner, rochers, instancier } from '../util/geometrie.js';
import { refletGeometrique } from '../util/miroir.js';
import { creerParticules, brume } from '../util/particules.js';

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;

// ------------------------------------------------------------------------------- contrat (6.6.1)

export const meta = {
  id: 'epsilon', lettre: 'Ε', index: 4, nom: 'La chaîne', libelle: 'LA CHAÎNE',
  hauteurVh: 190,
  stations: [0.55],
  contenu: [0.12, 0.8],
  raccord: 'eclair',
  decalageCadre: 0.06,
};

// Caméra de Ε (3.5). Deux plans sont ajoutés (0,91 et 0,95) : après la frappe, le regard monte
// le long du relief jusqu'à la voûte crevée, où la foudre de sortie file vers le portail ouest ;
// le pivot de 180° se fait la tête levée, par la droite (jamais à la verticale exacte, où lookAt
// basculerait), et se termine sous le masque.
export const plans = [
  { p: 0.00, position: [0, 0.25, 14], cible: [0, 1.0, 0], fov: 38 },
  { p: 0.12, position: [0, 1.7, 12], cible: [0, 6.0, -34], fov: 38 },
  { p: 0.55, position: [0.4, 1.75, 2], cible: [0, 8.5, -34], fov: 38 },
  { p: 0.78, position: [0.2, 1.8, -10], cible: [0, 9.0, -34], fov: 36 },
  { p: 0.86, position: [0, 1.8, -12], cible: [2, 9, -34], fov: 36 },
  { p: 0.91, position: [0, 1.8, -12.3], cible: [1.5, 17, -32], fov: 38 },
  { p: 0.95, position: [0, 1.8, -12.6], cible: [7, 24, -14], fov: 42 },
  { p: 1.00, position: [0, 1.8, -13], cible: [0, 6, 20], fov: 40 },
];

// ------------------------------------------------------------------------------- géométrie de la scène

const RELIEF = { y: 9, z: -33.6, taille: 12, depl: 0.5 };
const PIL_INTACTS = [[7, 0], [-7, -8], [7, -8], [-7, -16], [7, -16], [-7, -24]];
const PIL_BRISES = [[-7, 0], [7, -24]];
const PIL_TOUS = PIL_INTACTS.concat(PIL_BRISES);
const Y_PLINTHE = 1.12;       // dessus du socle octogonal (les bougies s'y posent à y = 1,2)
const Y_CHAPITEAU = 16.0;     // fût de 16 m, chapiteau de 1,4 m : les arcs naissent à 17,4
const Y_ARCS = 17.4;
const REC = { x: 3.6, y: 1.0, z: -30.45 };
const SPOT_POS = [-9, 9, -31];
const SPOT_I = 1200;                // 600 cd dans la spec, × 2 : le visage doit se lire sans éclair, devant un fond calmé
const OR0_POS = [0, 4.6, -29.2];    // (0, 2, −30) dans la spec : relevé, sinon les marches proches saturent
const OR1_NEF = [0, 5.5, -13];      // (0, 2,5, −12) dans la spec : relevé, sinon tache spéculaire sur l'eau

// Marche k (0 à 4) : contremarche avant et dessus. 0 = dalle immergée, 4 = palier haut.
const zAvant = (k) => -29.175 - 0.85 * k;
const yDessus = (k) => -0.05 + 0.3 * k;

// Profils des tores et scoties (14 points, rayon ≤ 1,05 m)
const PROFIL_BASE = [[1.05, 0], [1.05, 0.28], [0.98, 0.34], [0.96, 0.42], [1.0, 0.5], [0.98, 0.6], [0.92, 0.64],
  [0.89, 0.72], [0.91, 0.8], [0.96, 0.86], [0.94, 0.95], [0.91, 1.0], [0.9, 1.1], [0.89, 1.2]];
const PROFIL_CHAPITEAU = [[0.89, 0], [0.94, 0.06], [0.97, 0.12], [0.92, 0.18], [0.9, 0.3], [0.92, 0.5], [0.95, 0.7],
  [0.99, 0.9], [1.02, 1.04], [1.05, 1.12], [1.05, 1.22], [1.0, 1.26], [1.05, 1.31], [1.05, 1.4]];

// Trait de Ε (état « veine ») : sous l'eau, puis les marches, le devant de l'autel, le relief
const POINTS_TRAIT = [
  [0, -0.25, 12], [0.6, -0.25, 4], [-0.5, -0.25, -6], [0.4, -0.25, -16], [-0.3, -0.25, -26],
  [0, -0.25, zAvant(0) + 0.02], [0, yDessus(0) + 0.02, zAvant(0) + 0.02],
  [0.02, yDessus(0) + 0.02, zAvant(1) + 0.02], [0.02, yDessus(1) + 0.02, zAvant(1) + 0.02],
  [0.05, yDessus(1) + 0.02, zAvant(2) + 0.02], [0.05, yDessus(2) + 0.02, zAvant(2) + 0.02],
  [-0.04, yDessus(2) + 0.02, zAvant(3) + 0.02], [-0.04, yDessus(3) + 0.02, zAvant(3) + 0.02],
  [0.03, yDessus(3) + 0.02, zAvant(4) + 0.02], [0.03, yDessus(4) + 0.02, zAvant(4) + 0.02],
  [0, yDessus(4) + 0.02, -33.4], [0, 3.0, -33.4], [0, 3.1, -33.5],
];
// La foudre qui ressort par le portail ouest (transition vers Ζ). Elle passe DEVANT la
// bannière ALPHA (plan z = −32,25) avant de filer sous la voûte.
const POINTS_SORTIE = [
  [0, 14.5, -33.0], [0.3, 15.9, -31.3], [0.5, 18.9, -30.2], [-0.8, 21, -22], [0.7, 20.6, -10],
  [-0.4, 18.4, 2], [0.2, 11, 12.5], [0, 7.4, 15.4], [0, 6.6, 24],
];

// Bannière ALPHA (abside) : 14,4 m × 2,46 m (bande utile de 5,85:1), tringle à 18,15 m, devant
// l'arc : son bord bas (15,64 m) reste au-dessus du visage vu de toute la trajectoire
const BANNIERE = { largeur: 14.4, hauteur: 14.4 / 5.85, yTringle: 18.15, z: -32.25 };
// Plan des pièces suspendues dans la nef (bannière des réseaux, triptyque) : devant les piliers
// de z = −16, à 16,8 m de la caméra de la station
const Z_PENDUS = -14.8;
// Tailles de référence (échelle 1) : bannière des réseaux et triptyque
const RESEAUX = { largeur: 5.4, hauteur: 4.5 };
const ECRAN = { l: 2.4, h: 1.35, bord: 0.14, ecart: 0.42 };
const CADRE_L = ECRAN.l + 2 * ECRAN.bord;
const CADRE_H = ECRAN.h + 2 * ECRAN.bord;
const TRIPTYQUE = { largeur: CADRE_L, hauteur: 3 * CADRE_H + 2 * ECRAN.ecart };

// Cadrage de la station quand le grand titre HTML touche la tablette du visage (fenêtres de 16:9 et
// plus étroites : le titre y couvre 46 % de la largeur). Écart visé entre l'encre du titre et la
// tablette, recul optique maximal (tangente du demi-champ × k), décalage de cadre maximal, et
// échelle minimale que doit garder le triptyque à droite de la tablette (correction « côté »).
const CADRAGE_ECART = 34;
const CADRAGE_K_MAX = 1.2;
const CADRAGE_DEC_MAX = 0.2;
const CADRAGE_S_TRIPTYQUE = 0.8;
// Poids de la correction le long du chapitre : pleine autour de la station (0,55), nulle à l'entrée
// sous l'eau et pendant la montée finale vers la voûte
const poidsStation = (p) => smoothstep(0.14, 0.36, p) * (1 - smoothstep(0.64, 0.76, p));
// Incline la visée vers le bas de a radians (même azimut, même distance) : l'image monte d'environ f·tan(a)
const _visee = new THREE.Vector3();
function inclinerCible(P, C, a) {
  _visee.subVectors(C, P);
  const h = Math.hypot(_visee.x, _visee.z), L = _visee.length();
  if (!(h > 1e-6) || !a) return C;
  const el = Math.atan2(_visee.y, h) - a;
  const kh = (Math.cos(el) * L) / h;
  return C.set(P.x + _visee.x * kh, P.y + Math.sin(el) * L, P.z + _visee.z * kh);
}

// ------------------------------------------------------------------------------- petits outils

function rngSecours(graine) {
  let a = (Math.floor(Number(graine) || 1) * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function boite(w, h, d, x, y, z) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return g;
}

// Gravure de la pierre calmée par la distance (extension de materiaux.pierre, clé constante) :
// au-delà de 7 m, les familles croisées s'effacent (densité) et l'écart des traits à leur
// couverture moyenne baisse (contraste), sans toucher au ton moyen. Le mur ne grésille plus
// derrière le panneau des chiffres, l'écran central et le triptyque, qui s'en détachent.
// Pendant un flash, les traits s'éclaircissent deux fois moins au loin : l'éclair découpe les
// piliers proches au lieu de poser un voile blanc sur toute la nef.
const GRAV_LH = 'float gLh = clamp( gL + uFlash * 0.3, 0.0, 1.0 );';
const GRAV_W3 = 'float w3 = clamp( ( 0.24 - gLh ) * 1.3, 0.0, 0.92 );';
const GRAV_MOY = 'couv = mix( couv, moy, smoothstep( 40.0, 70.0, length( vViewPosition ) ) );';
function calmerGravure(sh) {
  const fs = sh.fragmentShader;
  if (!fs.includes(GRAV_LH) || !fs.includes(GRAV_W3) || !fs.includes(GRAV_MOY)) return;   // chunk changé : gravure d'origine
  sh.fragmentShader = fs
    .replace(GRAV_LH, `float eLoin = smoothstep( 7.0, 26.0, length( vViewPosition ) );
			float gLh = clamp( gL + uFlash * 0.3 * ( 1.0 - 0.5 * eLoin ), 0.0, 1.0 );`)
    .replace(GRAV_W3, GRAV_W3 + `
			float eMoy0 = 1.0 - ( 1.0 - w1 ) * ( 1.0 - w2 ) * ( 1.0 - w3 );
			w2 *= 1.0 - 0.75 * eLoin;
			w3 *= 1.0 - 0.9 * eLoin;`)
    .replace(GRAV_MOY, GRAV_MOY + `
			couv = clamp( eMoy0 + ( couv - moy ) * ( 1.0 - 0.6 * eLoin ), 0.0, 1.0 );`);
}

// ------------------------------------------------------------------------------- traitement d'image

// Rayon d'un flou boîte appliqué deux fois pour approcher une gaussienne d'écart type sigma
function rayonBoite(sigma) { return Math.max(1, Math.round((Math.sqrt(6 * sigma * sigma + 1) - 1) / 2)); }

// Flou boîte 1D (somme glissante, bords répétés)
function boite1D(src, dst, w, h, r, horiz) {
  const n = horiz ? w : h;
  const m = horiz ? h : w;
  const pas = horiz ? 1 : w;
  const inv = 1 / (2 * r + 1);
  for (let j = 0; j < m; j++) {
    const base = horiz ? j * w : j;
    let s = 0;
    for (let k = -r; k <= r; k++) s += src[base + Math.min(n - 1, Math.max(0, k)) * pas];
    for (let i = 0; i < n; i++) {
      dst[base + i * pas] = s * inv;
      s += src[base + Math.min(n - 1, i + r + 1) * pas] - src[base + Math.max(0, i - r) * pas];
    }
  }
}

function flou(src, w, h, sigma) {
  const r = rayonBoite(sigma);
  const a = new Float32Array(src.length);
  const b = new Float32Array(src.length);
  boite1D(src, a, w, h, r, true);
  boite1D(a, b, w, h, r, false);
  boite1D(b, a, w, h, r, true);
  boite1D(a, b, w, h, r, false);
  return b;
}

// Lecture bilinéaire (x, y dans [0, 1], rangée 0 = haut de l'image)
function echantillon(arr, n, x, y) {
  const fx = clamp(x, 0, 1) * (n - 1);
  const fy = clamp(y, 0, 1) * (n - 1);
  const x0 = Math.floor(fx), y0 = Math.floor(fy);
  const x1 = Math.min(n - 1, x0 + 1), y1 = Math.min(n - 1, y0 + 1);
  const tx = fx - x0, ty = fy - y0;
  const haut = arr[y0 * n + x0] + (arr[y0 * n + x1] - arr[y0 * n + x0]) * tx;
  const bas = arr[y1 * n + x0] + (arr[y1 * n + x1] - arr[y1 * n + x0]) * tx;
  return haut + (bas - haut) * ty;
}

// Masque de fondu du relief dans le panneau (superellipse, u et v dans [0, 1])
function masqueRelief(u, v) {
  const du = Math.abs(u - 0.5), dv = Math.abs(v - 0.5);
  return 1 - smoothstep(0.38, 0.48, Math.cbrt(du * du * du + dv * dv * dv));
}

// Luminance d'une image recadrée au carré dans un canvas n × n (null si impossible)
function luminanceImage(img, n) {
  try {
    if (!img || typeof document === 'undefined') return null;
    const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    if (!w || !h) return null;
    const c = document.createElement('canvas');
    c.width = c.height = n;
    const g = c.getContext('2d', { willReadFrequently: true });
    if (!g) return null;
    const cote = Math.min(w, h);
    g.drawImage(img, (w - cote) / 2, (h - cote) / 2, cote, cote, 0, 0, n, n);
    const d = g.getImageData(0, 0, n, n).data;
    const L = new Float32Array(n * n);
    for (let i = 0, j = 0; i < n * n; i++, j += 4) L[i] = (0.2126 * d[j] + 0.7152 * d[j + 1] + 0.0722 * d[j + 2]) / 255;
    return L;
  } catch (e) {
    return null;
  }
}

// Repli si le logo ne charge pas : un visage abstrait gravé, jamais un panneau vide
function luminanceSecours(n) {
  const L = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const u = x / n - 0.5, v = y / n - 0.42;
      const visage = Math.exp(-(u * u * 9 + v * v * 6));
      const traits = 0.5 + 0.5 * Math.sin((u * 0.8 + v) * 140) * Math.sin(u * 37 + v * 11);
      L[y * n + x] = clamp(visage * 0.72 * (0.7 + 0.3 * traits) + 0.05, 0, 1);
    }
  }
  return L;
}

// Données du relief à partir de la luminance (n × n, rangée 0 = haut) :
// h (hauteur), hm (hauteur masquée, pour le déplacement), cav (sillons), g (ordre d'infiltration
// de l'or : 1 = s'emplit d'abord), m (masque de fondu).
async function donneesRelief(L, n, ceder) {
  const L2 = flou(L, n, n, 2);
  await ceder();
  const L6 = flou(L, n, n, 6);
  await ceder();
  const L20 = flou(L, n, n, 20);
  await ceder();
  const N2 = n * n;
  const h = new Float32Array(N2), hm = new Float32Array(N2), cav = new Float32Array(N2);
  const g = new Float32Array(N2), m = new Float32Array(N2);
  const echant = [];
  for (let y = 0; y < n; y++) {
    const v = 1 - y / (n - 1);
    const ya = Math.max(0, y - 1) * n, yb = Math.min(n - 1, y + 1) * n;
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const u = x / (n - 1);
      // hauteur : grandes masses (forme) + détail des hachures
      const forme = smoothstep(0.05, 0.42, L20[i]);
      const detail = smoothstep(0.03, 0.66, L2[i]);   // le logo dépasse rarement 0,7 de luminance
      const hh = clamp(0.5 * forme + 0.5 * detail, 0, 1);
      const mm = masqueRelief(u, v);
      h[i] = hh;
      m[i] = mm;
      hm[i] = hh * mm;
      // sillons : plus sombres que leur voisinage
      const c = smoothstep(0.015, 0.16, L6[i] - L2[i]);
      cav[i] = c;
      // priorité : contours (pente des masses) et creux sombres dans le clair (yeux, plis)
      const xa = Math.max(0, x - 1), xb = Math.min(n - 1, x + 1);
      const gx = L20[y * n + xb] - L20[y * n + xa];
      const gy = L20[yb + x] - L20[ya + x];
      const contour = smoothstep(0.004, 0.03, Math.hypot(gx, gy));
      const creux = smoothstep(0.03, 0.16, L20[i] - L6[i]) * smoothstep(0.1, 0.3, L20[i]);
      const prio = clamp(contour * 0.9 + creux * 1.3, 0, 1);
      const fig = smoothstep(0.07, 0.28, L20[i]);
      // l'or entre par le bas du relief : léger biais depuis le point d'entrée du Trait
      const entree = clamp(Math.hypot(u - 0.5, v) / 1.1, 0, 1);
      const gg = c * fig * (0.3 + 0.7 * prio) * (1 - 0.22 * entree) * mm;
      g[i] = gg;
      if (fig * mm > 0.25 && i % 3 === 0) echant.push(gg);
    }
    if ((y & 63) === 63) await ceder();
  }
  // Calibrage : à pleine infiltration (niveau 0,14), environ 10 % de la figure est dorée :
  // les sillons, les yeux et les contours, jamais tout le visage, quelle que soit l'image.
  const tri = Float32Array.from(echant).sort();
  let qBas = 0, qHaut = 1;
  if (tri.length > 16) {
    qBas = tri[Math.floor(tri.length * 0.9)];
    qHaut = tri[Math.min(tri.length - 1, Math.floor(tri.length * 0.995))];
  }
  if (!(qHaut > qBas + 1e-4)) qHaut = qBas + 1e-3;
  for (let i = 0; i < N2; i++) {
    const x = g[i];
    g[i] = x <= qBas
      ? (qBas > 1e-6 ? 0.14 * (x / qBas) : 0)
      : 0.14 + 0.86 * Math.min(1, (x - qBas) / (qHaut - qBas));
  }
  return { h, hm, cav, g, m };
}

// Texture RGBA 8 bits (rangée 0 = bas, v = 0)
function texData(px, n, haute, nom) {
  const t = new THREE.DataTexture(px, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.flipY = false;
  t.anisotropy = haute ? 8 : 4;
  t.name = nom;
  t.needsUpdate = true;
  return t;
}

// R = hauteur, G = ordre de l'or, B = sillons, A = masque
function textureDonnees(d, n, haute) {
  const px = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    const yt = n - 1 - y;
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const o = (yt * n + x) * 4;
      px[o] = d.h[i] * 255;
      px[o + 1] = d.g[i] * 255;
      px[o + 2] = d.cav[i] * 255;
      px[o + 3] = d.m[i] * 255;
    }
  }
  return texData(px, n, haute, 'epsilon-relief-donnees');
}

// Normal map Sobel sur la luminance nette (RGB = normale tangente, A = luminance nette)
async function normaleSobel(L, n, force, ceder) {
  const px = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    const ya = Math.max(0, y - 1) * n, yb = Math.min(n - 1, y + 1) * n, y0 = y * n;
    const v = 1 - y / (n - 1);
    const yt = n - 1 - y;
    for (let x = 0; x < n; x++) {
      const xa = Math.max(0, x - 1), xb = Math.min(n - 1, x + 1);
      const gx = (L[ya + xb] + 2 * L[y0 + xb] + L[yb + xb]) - (L[ya + xa] + 2 * L[y0 + xa] + L[yb + xa]);
      const gyBas = (L[yb + xa] + 2 * L[yb + x] + L[yb + xb]) - (L[ya + xa] + 2 * L[ya + x] + L[ya + xb]);
      // n = (−∂h/∂u, −∂h/∂v, 1) ; v monte quand la rangée descend : −∂h/∂v = +gyBas
      const k = force * 0.25 * masqueRelief(x / (n - 1), v);
      const nx = -gx * k, ny = gyBas * k;
      const l = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      const o = (yt * n + x) * 4;
      px[o] = (nx * l * 0.5 + 0.5) * 255;
      px[o + 1] = (ny * l * 0.5 + 0.5) * 255;
      px[o + 2] = (l * 0.5 + 0.5) * 255;
      px[o + 3] = L[y0 + x] * 255;
    }
    if ((y & 127) === 127) await ceder();
  }
  return px;
}

// Plan du relief déplacé sur le CPU (ombres, rayons et reflets justes sans shader de profondeur)
function geometrieRelief(seg, hm, n) {
  const g = new THREE.PlaneGeometry(RELIEF.taille, RELIEF.taille, seg, seg);
  const pos = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    pos.setZ(i, echantillon(hm, n, uv.getX(i), 1 - uv.getY(i)) * RELIEF.depl);
  }
  g.computeVertexNormals();
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

// ------------------------------------------------------------------------------- matériau du relief

const RELIEF_FPARS = GLSL_BRUIT + /* glsl */`
uniform sampler2D uDonnees;
uniform float uSeuil;
uniform float uEmbrase;
uniform float uHalo;
uniform vec2 uCurseurUv;
uniform float uRayonCurseur;
uniform vec3 uCouleurBas;
uniform vec3 uCouleurHaut;
uniform vec3 uCouleurMur;
uniform vec3 uOrFusion;
uniform vec3 uOrBlanc;
uniform vec3 uIvoire;
uniform float uTemps;
uniform float uDesat;
uniform float uGainRelief;
uniform float uLueurRelief;
`;

const RELIEF_COULEUR = /* glsl */`
	vec4 eD = texture2D( uDonnees, vUv );
	float eM = eD.a;
	float eLum = texture2D( normalMap, vNormalMapUv ).a;
	vec4 eB1 = texture2D( uBruit2D, vUv * 2.7 + vec2( 0.31, 0.17 ) );
	vec4 eB2 = texture2D( uBruit2D, vUv * 9.3 + vec2( 0.71, 0.43 ) );
	// pierre : éclaircie selon la hauteur ; les traits clairs du logo (luminance ≤ 0,7) restent
	// lisibles dans l'albédo, avec toute la plage #2A2E35 → #8F949B
	float eL = smoothstep( 0.05, 0.6, eLum );
	float eTon = clamp( eD.r * 0.4 + eL * 0.6, 0.0, 1.0 );
	vec3 eRelief = mix( uCouleurBas, uCouleurHaut, eTon ) * ( 0.9 + 0.2 * eB2.r );
	vec3 eMur = uCouleurMur * ( 0.82 + 0.34 * ( eB1.r * 0.55 + eB2.r * 0.45 ) );
	vec3 eAlb = mix( eMur, eRelief, eM );
	eAlb *= mix( 1.0, 0.5, eD.b * eM );
	// filets d'eau de pluie qui descendent le visage
	float eFil = texture2D( uBruit2D, vec2( vUv.x * 7.0 + 0.13, vUv.y * 0.35 + uTemps * 0.045 ) ).r;
	float eRuis = smoothstep( 0.64, 0.74, eFil ) * smoothstep( 0.25, 0.85, eB1.g );
	eAlb *= 1.0 - 0.22 * eRuis;
	// l'or monte dans les sillons : niveau de 1 (rien) à 0,14 (pleine infiltration)
	float eS = clamp( uSeuil / 0.35, 0.0, 1.0 );
	float eFlot = ( texture2D( uBruit2D, vUv * 3.0 + vec2( 0.0, - uTemps * 0.02 ) ).r - 0.5 ) * 0.05;
	float eDist = eD.g + eFlot - ( 1.0 - 0.86 * eS );
	float eAA = fwidth( eD.g ) * 1.5 + 0.004;
	float eOr = smoothstep( - eAA, eAA, eDist ) * step( 0.0005, uSeuil ) * eM;
	float eFront = ( 1.0 - smoothstep( 0.0, 0.06, eDist ) ) * eOr * ( 1.0 - step( 0.999, eS ) );
	diffuseColor.rgb *= mix( eAlb, vec3( 0.035 ), eOr );
`;

const RELIEF_RUGOSITE = /* glsl */`
	roughnessFactor = mix( roughnessFactor, 0.3, clamp( eD.b * eM * 0.85 + eRuis * 0.8, 0.0, 1.0 ) );
	roughnessFactor = mix( roughnessFactor, 0.2, eOr );
`;

const RELIEF_EMISSIF = /* glsl */`
	{
		float eCoul = texture2D( uBruit2D, vUv * 5.0 + vec2( uTemps * 0.015, - uTemps * 0.04 ) ).r;
		vec3 eOrCol = uOrFusion * ( 2.5 * ( 0.78 + 0.44 * eCoul ) * ( 1.0 + 0.45 * uEmbrase ) );
		eOrCol = mix( eOrCol, uOrBlanc * 5.0, eFront );
		// le reflet (couleur assombrie) émet moins
		float eGainEmis = diffuse.g;
		totalEmissiveRadiance += eOrCol * ( eOr * eGainEmis );
		// halo du curseur : les hachures claires s'allument
		float eDc = length( vUv - uCurseurUv );
		float eHalo = ( 1.0 - smoothstep( uRayonCurseur * 0.3, uRayonCurseur, eDc ) ) * uHalo;
		totalEmissiveRadiance += uIvoire * ( 0.6 * eHalo * smoothstep( 0.3, 0.6, eLum ) * eM * eGainEmis );
	}
`;

// Finitions (retour DA) : le visage se lisait sépia-brun et sous-exposé, la zone la plus boueuse de
// l'image. La lumière REÇUE par la figure (bougies et or[0], très chauds) passe en noir et blanc,
// relevée d'environ 25 % ; une lueur propre neutre, proportionnelle à la pierre, relève les noirs.
// L'émissif (or des sillons, halo du curseur) garde sa couleur ; la marge (eM → 0) et la nef ne
// changent pas. Le reflet (diffuse.g = 0,5) reçoit une lueur moitié moindre.
const RELIEF_SORTIE = /* glsl */`
	{
		vec3 eRecu = outgoingLight - totalEmissiveRadiance;
		float eFig = eM * ( 1.0 - eOr );
		eRecu = mix( eRecu, vec3( dot( eRecu, vec3( 0.2126, 0.7152, 0.0722 ) ) ), uDesat * eFig );
		float eGris = dot( eAlb, vec3( 0.2126, 0.7152, 0.0722 ) );
		eRecu = eRecu * ( 1.0 + ( uGainRelief - 1.0 ) * eFig ) + vec3( eGris * uLueurRelief * eFig * diffuse.g );
		outgoingLight = eRecu + totalEmissiveRadiance;
	}
	#include <opaque_fragment>
`;

function materiauRelief(uniforms, normale, couleur) {
  const m = new THREE.MeshStandardMaterial({
    color: new THREE.Color(couleur),
    roughness: 0.85,
    metalness: 0,
    normalMap: normale,
    normalScale: new THREE.Vector2(1, 1),
    envMapIntensity: 0.25,
  });
  m.defines = Object.assign({}, m.defines, { USE_UV: '' });
  m.uniforms = uniforms;
  m.userData.gravure = false;
  m.userData.relief = true;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + RELIEF_FPARS)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + RELIEF_COULEUR)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + RELIEF_RUGOSITE)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + RELIEF_EMISSIF)
      .replace('#include <opaque_fragment>', RELIEF_SORTIE);
  };
  m.customProgramCacheKey = () => 'epsilon-relief-v2';
  return m;
}

// ------------------------------------------------------------------------------- lumières votives

const VOTIVE_VS = /* glsl */`
#include <common>
#include <fog_pars_vertex>
uniform float uTemps;
uniform float uVague;
uniform float uReflet;
uniform float uDpr;
uniform float uIntensite;
uniform vec2 uResolution;
uniform vec3 uCoulA;
uniform vec3 uCoulB;
attribute vec4 aPos;
attribute vec4 aAlea;
varying vec2 vQuad;
varying vec3 vCouleur;
varying float vAlpha;
void main() {
	vec3 p = aPos.xyz;
	float ph = aAlea.y * 6.2831853;
	// les lumières posées sur l'eau dansent un peu
	float flotte = 1.0 - step( 0.1, p.y );
	p.y += flotte * sin( uTemps * 1.1 + ph ) * 0.012;
	p.xz += flotte * vec2( sin( uTemps * 0.13 + ph * 3.0 ), cos( uTemps * 0.11 + ph * 2.0 ) ) * 0.05;
	if ( uReflet > 0.5 ) p.y = - p.y - 0.01;
	vec4 mv = modelViewMatrix * vec4( p, 1.0 );
	// vague réversible : allumée quand uVague dépasse son ordre, crête plus vive
	float o = aAlea.x;
	float allume = smoothstep( o, o + 0.018, uVague );
	float ecart = ( uVague - o - 0.022 ) / 0.02;      // pow() à base négative est indéfini en GLSL
	float front = exp( - ecart * ecart ) * allume;
	// scintillement individuel de 5 à 9 Hz, ±25 %
	float fr = 5.0 + 4.0 * aAlea.z;
	float sc = 0.6 * sin( uTemps * fr * 6.2831853 + ph ) + 0.4 * sin( uTemps * fr * 10.87 + ph * 1.7 );
	float dist = max( - mv.z, 0.05 );
	// 2 à 5 px à l'écran ; tout près, un petit disque doux (bokeh par particule)
	float proche = clamp( 3.2 / dist, 1.0, 2.4 );
	float px = mix( 2.0, 5.0, aAlea.w ) * ( 0.93 + 0.07 * sc ) * proche * uDpr;
	vec2 taille = vec2( px );
	if ( uReflet > 0.5 ) {
		taille.y *= 2.0 + 1.4 * aAlea.z;   // traînées de longueurs variées
		taille.x *= 0.8 + 0.3 * sin( uTemps * 2.3 + ph * 5.0 );
	}
	vec4 clip = projectionMatrix * mv;
	clip.xy += position.xy * ( taille / uResolution ) * clip.w;
	gl_Position = clip;
	vQuad = position.xy;
	float flamme = 1.0 + 0.25 * sc;
	// au loin, les flammes se serrent à l'écran : on les atténue pour qu'elles restent des points
	// distincts au lieu de fondre en une nappe blanche sous le bloom
	float loin = clamp( 10.0 / dist, 0.3, 1.0 );
	vCouleur = mix( uCoulA, uCoulB, aPos.w ) * ( uIntensite * flamme * loin * ( 1.0 + 1.3 * front ) / ( proche * proche ) );
	vAlpha = allume;
	#ifdef USE_FOG
		vFogDepth = dist;
	#endif
}
`;

const VOTIVE_FS = /* glsl */`
#include <common>
#include <fog_pars_fragment>
uniform float uReflet;
varying vec2 vQuad;
varying vec3 vCouleur;
varying float vAlpha;
void main() {
	float r2 = dot( vQuad, vQuad );
	if ( r2 > 1.0 || vAlpha < 0.003 ) discard;
	float coeur = exp( - r2 * mix( 6.0, 3.5, uReflet ) );
	vec3 c = vCouleur * ( coeur * vAlpha );
	#ifdef USE_FOG
		#ifdef FOG_EXP2
			float ff = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
		#else
			float ff = smoothstep( fogNear, fogFar, vFogDepth );
		#endif
		c *= 1.0 - 0.8 * ff;
	#endif
	gl_FragColor = vec4( c, 1.0 );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}
`;

// Positions des N lumières : piliers 25 %, marches 25 %, eau 40 %, corniches 10 %
function positionsVotives(N, rng) {
  const nPil = Math.round(N * 0.25), nMar = Math.round(N * 0.25), nEau = Math.round(N * 0.4);
  const nCor = Math.max(0, N - nPil - nMar - nEau);
  const pos = new Float32Array(N * 4);
  const alea = new Float32Array(N * 4);
  let k = 0;
  const poser = (x, y, z) => {
    if (k >= N) return;
    pos[k * 4] = x; pos[k * 4 + 1] = y; pos[k * 4 + 2] = z; pos[k * 4 + 3] = rng();
    k++;
  };
  // hauteur de cierge (flamme au-dessus du support) : beaucoup de petits, quelques grands
  const cierge = (max) => Math.pow(rng(), 1.7) * max;
  // 1. couronnes au pied des 8 piliers (anneaux de 1,1 à 1,6 m, y = 1,2)
  for (let i = 0; i < nPil; i++) {
    const pil = PIL_TOUS[i % PIL_TOUS.length];
    const a = rng() * TAU, r = 1.1 + rng() * 0.5;
    poser(pil[0] + Math.cos(a) * r, 1.2 + cierge(0.12), pil[1] + Math.sin(a) * r);
  }
  // 2. les marches 1 à 4 de l'abside (la dalle 0 est sous l'eau), en grappes séparées par des
  //    vides : de loin, des massifs de cierges et non des lignes continues. Le chemin du Trait,
  //    le trépied de la caméra et les pieds de l'arc restent libres.
  const grappes = [];
  const nGrappes = Math.max(6, Math.min(40, Math.round(nMar / 150)));
  for (let gI = 0; gI < nGrappes; gI++) {
    let gx = 0, mch = 1;
    for (let essai = 0; essai < 24; essai++) {
      mch = 1 + Math.floor(rng() * 4);
      gx = (rng() * 2 - 1) * 7.3;
      if (Math.abs(gx) < 0.95) continue;
      if (Math.abs(gx - REC.x) < 0.95 && mch <= 2) continue;
      if (mch === 4 && Math.abs(gx) > 6.2) continue;
      break;
    }
    grappes.push({ x: gx, m: mch, r: 0.22 + rng() * 0.42 });
  }
  for (let i = 0; i < nMar; i++) {
    let x = 0, y = 0, z = 0;
    for (let essai = 0; essai < 14; essai++) {
      const gr = grappes[Math.floor(rng() * grappes.length) % grappes.length];
      const mch = gr.m;
      const zf = zAvant(mch), zb = mch < 4 ? zAvant(mch + 1) : -33.38;
      const gauss = (rng() + rng() + rng() - 1.5) * 1.15;   // ≈ gaussienne, écart type 0,58
      x = gr.x + gauss * gr.r;
      z = zf - 0.07 - rng() * (zf - zb - 0.14);
      y = yDessus(mch) + 0.02 + cierge(0.18);
      if (Math.abs(x) < 0.5 || Math.abs(x) > 7.8) continue;
      if (Math.hypot(x - REC.x, z - REC.z) < 0.75) continue;
      if (mch === 4 && Math.abs(x) > 6.65) continue;
      break;
    }
    poser(x, y, z);
  }
  // 3. flottant sur l'eau, bandes |x| de 2,5 à 6,5 m (hors socles des piliers)
  for (let i = 0; i < nEau; i++) {
    let x = 0, z = 0;
    for (let essai = 0; essai < 14; essai++) {
      const cote = rng() < 0.5 ? -1 : 1;
      x = cote * (2.5 + rng() * 4);
      z = 11.5 - rng() * 40.3;
      let libre = true;
      for (const pil of PIL_TOUS) {
        if (Math.hypot(x - pil[0], z - pil[1]) < 1.95) { libre = false; break; }
      }
      if (libre) break;
    }
    poser(x, 0.02, z);
  }
  // 4. corniches des murs (y = 2,2)
  for (let i = 0; i < nCor; i++) {
    const cote = rng() < 0.5 ? -1 : 1;
    poser(cote * (9.74 + rng() * 0.24), 2.22, 6 - rng() * 37);
  }
  // ordre de la vague : distance normalisée à l'abside, plus un bruit de 0,08
  let dMax = 1e-3;
  for (let i = 0; i < N; i++) dMax = Math.max(dMax, Math.hypot(pos[i * 4], pos[i * 4 + 2] + 33));
  for (let i = 0; i < N; i++) {
    const d = Math.hypot(pos[i * 4], pos[i * 4 + 2] + 33) / dMax;
    alea[i * 4] = clamp(d * 0.9 + rng() * 0.08, 0, 0.985);
    alea[i * 4 + 1] = rng();
    alea[i * 4 + 2] = rng();
    alea[i * 4 + 3] = Math.pow(rng(), 1.5);
  }
  return { pos, alea };
}

// ------------------------------------------------------------------------------- lumière additive
// Un seul programme pour les colonnes de lune (mode 0) ; le mode 1 (rayon couché sur l'eau) reste disponible

const LUMIERE_VS = /* glsl */`
varying vec3 vNv;
varying vec3 vVv;
varying vec2 vUv;
varying vec3 vLoc;
void main() {
	vUv = uv;
	vLoc = position;
	vec4 mv = modelViewMatrix * vec4( position, 1.0 );
	vNv = normalize( normalMatrix * normal );
	vVv = - mv.xyz;
	gl_Position = projectionMatrix * mv;
}
`;

const LUMIERE_FS = /* glsl */`
#include <common>
uniform vec3 uCouleur;
uniform float uIntensite;
uniform float uMode;
uniform float uFlash;
uniform float uSurvol;
uniform vec3 uFlashCouleur;
uniform float uTemps;
varying vec3 vNv;
varying vec3 vVv;
varying vec2 vUv;
varying vec3 vLoc;
` + GLSL_BRUIT + /* glsl */`
void main() {
	float a;
	if ( uMode < 0.5 ) {
		// colonne : bords adoucis par l'angle de vue, fondu en haut et en bas
		float f = clamp( abs( dot( normalize( vNv + vec3( 0.0, 1e-6, 0.0 ) ), normalize( vVv + vec3( 0.0, 0.0, 1e-6 ) ) ) ), 0.0, 1.0 );
		a = pow( f, 3.0 ) * smoothstep( 0.0, 0.2, vUv.y ) * ( 1.0 - smoothstep( 0.62, 1.0, vUv.y ) );
		float n = texture2D( uBruit2D, vec2( vUv.x * 3.0 + uTemps * 0.004, vUv.y * 1.6 - uTemps * 0.03 ) ).r;
		a *= 0.5 + n;
	} else {
		// rayon couché sur l'eau : vif au pied de la fenêtre, bords doux. La base du pow est bornée :
		// le MSAA extrapole les varyings au bord des triangles (vUv.y < 0 → NaN → écran noir sous le bloom)
		float bord = smoothstep( 0.0, 0.3, vUv.x ) * ( 1.0 - smoothstep( 0.7, 1.0, vUv.x ) );
		a = bord * pow( clamp( vUv.y, 0.0, 1.0 ), 1.6 );
		float n = texture2D( uBruit2D, vLoc.xz * 0.35 + vec2( uTemps * 0.01, 0.0 ) ).r;
		a *= 0.6 + 0.8 * n;
	}
	float d = length( vVv );
	a *= smoothstep( 1.2, 6.0, d ) * exp( - d * 0.012 );
	vec3 c = ( uCouleur * ( 1.0 + 0.5 * uSurvol ) + uFlashCouleur * ( uFlash * 2.5 ) ) * ( a * uIntensite );
	gl_FragColor = vec4( c, 1.0 );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}
`;

// ------------------------------------------------------------------------------- tapisserie

// varying propre (vTissuUv) : ne dépend pas de la define USE_UV, que le clone du reflet perd
const TAP_VPARS = /* glsl */`
uniform float uTemps;
uniform float uForceVent;
uniform float uHauteurTissu;
uniform float uPhaseVent;
varying vec2 vTissuUv;
`;

// vent léger : tenue par le haut, normale recalculée analytiquement (uHauteurTissu = hauteur du
// tissu en mètres, pour la dérivée verticale ; uPhaseVent décale les deux pièces de tissu)
const TAP_NORMALE = /* glsl */`
	vTissuUv = uv;
	float tH = 1.0 - uv.y;
	float tW = tH * tH;
	float tA = position.x * 0.62 - uTemps * 1.35 + uPhaseVent;
	float tB = position.x * 1.7 - uTemps * 2.2 + 1.3 + uPhaseVent * 1.7;
	float tSomme = sin( tA ) * 0.07 + sin( tB ) * 0.028 + sin( uTemps * 0.55 + uPhaseVent ) * 0.05;
	float tDep = tSomme * tW * uForceVent;
	float tDx = ( cos( tA ) * 0.0434 + cos( tB ) * 0.0476 ) * tW * uForceVent;
	float tDy = tSomme * uForceVent * ( -2.0 * tH / max( uHauteurTissu, 0.1 ) );
	vec3 objectNormal = normalize( vec3( - tDx, - tDy, 1.0 ) );
	#ifdef USE_TANGENT
		vec3 objectTangent = vec3( tangent.xyz );
	#endif
`;

const TAP_DEPL = /* glsl */`
	transformed.z += tDep;
	transformed.y -= abs( tDep ) * 0.12;
`;

const TAP_FPARS = /* glsl */`
uniform float uFrange;
uniform float uFils;
varying vec2 vTissuUv;
`;

// ourlet déchiré et franges qui pendent (uFrange : hauteur relative, uFils : fils par largeur)
const TAP_FRANGE = /* glsl */`
	{
		float tN = texture2D( uBruit2D, vec2( vTissuUv.x * 2.3, 0.37 ) ).r;
		float tBord = uFrange * ( 1.0 + tN );
		if ( vTissuUv.y < tBord ) {
			float tFil = step( 0.5, fract( vTissuUv.x * uFils + tN * 3.0 ) );
			float tLong = tBord - uFrange * ( 1.15 + 0.85 * texture2D( uBruit2D, vec2( vTissuUv.x * 41.0, 0.71 ) ).r );
			if ( tFil < 0.5 || vTissuUv.y < tLong ) discard;
			diffuseColor.rgb *= 0.6;
		}
	}
`;

// Bande utile de la bannière (x 0 à 1 745, y 356 à 654 sur 1 800 × 1 012), tissée, galonnée d'or
function textureTapisserie(img, haute) {
  if (typeof document === 'undefined') return null;
  const W = haute ? 2048 : 1024;
  const H = Math.round(W / 5.85);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  if (!g) return null;
  g.fillStyle = '#15171B';
  g.fillRect(0, 0, W, H);
  const galon = Math.max(4, Math.round(H * 0.07));
  const bandeH = H - 2 * galon;
  try {
    if (img) {
      const iw = img.naturalWidth || img.width || 1800, ih = img.naturalHeight || img.height || 1012;
      const sx = 0, sy = (356 / 1012) * ih, sw = (1745 / 1800) * iw, sh = (298 / 1012) * ih;
      g.drawImage(img, sx, sy, sw, sh, 0, galon, W, bandeH);
      // niveaux : le ciel gris de la bannière s'assombrit, les lettres « ALPHA » restent blanches
      // (sinon la bande lue de loin n'est qu'un aplat gris, sans contraste)
      const d = g.getImageData(0, galon, W, bandeH);
      const px = d.data;
      const lut = new Uint8ClampedArray(256);
      for (let i = 0; i < 256; i++) lut[i] = 255 * Math.pow(clamp((i / 255 - 0.3) / 0.62, 0, 1), 1.25);
      for (let i = 0; i < px.length; i += 4) { px[i] = lut[px[i]]; px[i + 1] = lut[px[i + 1]]; px[i + 2] = lut[px[i + 2]]; }
      g.putImageData(d, 0, galon);
    }
  } catch (e) { /* image illisible : tissu nu */ }
  // galons brodés d'or (fils clairs sur fond sombre)
  for (const y0 of [0, H - galon]) {
    g.fillStyle = '#2A2721';
    g.fillRect(0, y0, W, galon);
    g.fillStyle = 'rgba(214,178,104,0.85)';
    g.fillRect(0, y0 + galon * 0.22, W, Math.max(1, galon * 0.12));
    g.fillRect(0, y0 + galon * 0.66, W, Math.max(1, galon * 0.12));
    g.fillStyle = 'rgba(240,210,140,0.7)';
    const pas = Math.max(4, galon * 0.9);
    for (let x = 0; x < W; x += pas) {
      g.beginPath();
      g.moveTo(x, y0 + galon * 0.5);
      g.lineTo(x + pas * 0.5, y0 + galon * 0.36);
      g.lineTo(x + pas, y0 + galon * 0.5);
      g.lineTo(x + pas * 0.5, y0 + galon * 0.64);
      g.closePath();
      g.fill();
    }
  }
  // trame : fils horizontaux et verticaux
  g.fillStyle = 'rgba(0,0,0,0.07)';
  for (let y = 0; y < H; y += 2) g.fillRect(0, y, W, 1);
  g.fillStyle = 'rgba(0,0,0,0.045)';
  for (let x = 0; x < W; x += 3) g.fillRect(x, 0, 1, H);
  // usure : vignettage et taches légères
  const vg = g.createRadialGradient(W / 2, H / 2, H * 0.4, W / 2, H / 2, W * 0.56);
  vg.addColorStop(0, 'rgba(5,5,6,0)');
  vg.addColorStop(1, 'rgba(5,5,6,0.42)');
  g.fillStyle = vg;
  g.fillRect(0, 0, W, H);
  const r = rngSecours(4021);
  for (let i = 0; i < 14; i++) {
    const x = r() * W, y = r() * H, rr = H * (0.2 + r() * 0.6);
    const t = g.createRadialGradient(x, y, 0, x, y, rr);
    t.addColorStop(0, 'rgba(8,9,11,0.12)');
    t.addColorStop(1, 'rgba(8,9,11,0)');
    g.fillStyle = t;
    g.fillRect(x - rr, y - rr, rr * 2, rr * 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = haute ? 8 : 4;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.name = 'epsilon-tapisserie';
  return tex;
}

// Tissu suspendu (bannière ALPHA, bannière des réseaux). La texture sert aussi de carte
// émissive : le fond sombre n'émet presque rien, les fils clairs (lettres, chiffres, logos)
// gardent leur lecture dans la pénombre de la nef. o : { lueur, vent, hauteur, phase, frange,
// fils, rugosite }. Un seul programme pour les deux tissus (même code, uniforms propres).
function materiauTissu(U, tex, o = {}) {
  const nb = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  const m = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#FFFFFF'),
    map: tex || null,
    roughness: nb(o.rugosite, 0.85),
    metalness: 0,
    side: THREE.DoubleSide,
    envMapIntensity: 0.6,
  });
  if (tex) {
    m.emissive = new THREE.Color('#FFFFFF');
    m.emissiveMap = tex;
    m.emissiveIntensity = nb(o.lueur, 0.06);
  }
  m.userData.oeuvre = true;
  m.userData.gravure = false;
  const uniforms = {
    uTemps: U.uTemps,
    uForceVent: { value: nb(o.vent, 1) },
    uHauteurTissu: { value: nb(o.hauteur, 1.88) },
    uPhaseVent: { value: nb(o.phase, 0) },
    uFrange: { value: nb(o.frange, 0.03) },
    uFils: { value: nb(o.fils, 140) },
    uBruit2D: U.uBruit2D,
    uBruit3D: U.uBruit3D,
  };
  m.uniforms = uniforms;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + TAP_VPARS)
      .replace('#include <beginnormal_vertex>', TAP_NORMALE)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + TAP_DEPL);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + GLSL_BRUIT + TAP_FPARS)
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + TAP_FRANGE);
  };
  m.customProgramCacheKey = () => 'epsilon-tissu-v3';
  return m;
}

// ------------------------------------------------------------------------------- police, logos, peinture
// Police de ses Shorts (retour client) : Arial Black (Windows, macOS), sinon Archivo Black (lien
// Google Fonts de la page), sinon la graisse 900 du système. Renvoie une fonction px → police canvas.
let promessePolice = null;
function policeGrasse() {
  if (promessePolice) return promessePolice;
  promessePolice = (async () => {
    const secours = (px) => `900 ${Math.max(1, Math.round(px))}px "Arial Black", "Archivo Black", system-ui, "Segoe UI", Roboto, Arial, sans-serif`;
    if (typeof document === 'undefined') return secours;
    try {
      if (document.fonts && typeof document.fonts.load === 'function') {
        await Promise.race([
          document.fonts.load('400 80px "Archivo Black"', 'ABCDEFGHIJKLMNOPQRSTUVWXYZÉÀ0123456789,').catch(() => null),
          new Promise((ok) => setTimeout(ok, 2500)),
        ]);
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
    return secours;
  })();
  return promessePolice;
}

// Logos des plateformes, redessinés en tracés vectoriels fidèles (proportions d'origine) :
// ils disent d'où viennent les chiffres. Bouton « lecture » de YouTube (28,57 × 20) et note de
// TikTok (boîte 1,58..22,4 × 0..24).
const LOGO_YT = {
  l: 28.5701, h: 20,
  pilule: 'M27.9727 3.12324C27.6435 1.89323 26.6768 0.926623 25.4468 0.597366C23.2197 0 14.285 0 14.285 0C14.285 0 5.35042 0 3.12323 0.597366C1.89323 0.926623 0.926623 1.89323 0.597366 3.12324C0 5.35042 0 10 0 10C0 10 0 14.6496 0.597366 16.8768C0.926623 18.1068 1.89323 19.0734 3.12323 19.4026C5.35042 20 14.285 20 14.285 20C14.285 20 23.2197 20 25.4468 19.4026C26.6768 19.0734 27.6435 18.1068 27.9727 16.8768C28.5701 14.6496 28.5701 10 28.5701 10C28.5701 10 28.5677 5.35042 27.9727 3.12324Z',
  triangle: 'M11.4253 14.2854L18.8477 10.0004L11.4253 5.71533V14.2854Z',
};
const LOGO_TT = {
  x0: 1.58, x1: 22.4, h: 24,
  note: 'M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z',
};

// Logo centré en (cx, cy). YouTube : largeur = taille ; TikTok : hauteur = taille.
// Couleurs officielles en émail serti d'or (petites surfaces : elles servent la reconnaissance).
function dessinerLogo(g, cle, cx, cy, taille) {
  if (typeof Path2D === 'undefined') return;
  try {
    g.save();
    if (cle === 'youtube') {
      const k = taille / LOGO_YT.l;
      g.translate(cx - (LOGO_YT.l * k) / 2, cy - (LOGO_YT.h * k) / 2);
      g.scale(k, k);
      const pilule = new Path2D(LOGO_YT.pilule);
      const email = g.createLinearGradient(0, 0, 0, LOGO_YT.h);
      email.addColorStop(0, '#FF2B46');
      email.addColorStop(1, '#D4001D');
      g.fillStyle = email;
      g.fill(pilule);
      g.lineWidth = 0.5;
      g.strokeStyle = '#E8C77E';
      g.stroke(pilule);
      g.fillStyle = '#FFFFFF';
      g.fill(new Path2D(LOGO_YT.triangle));
    } else {
      const k = taille / LOGO_TT.h;
      g.translate(cx - ((LOGO_TT.x0 + LOGO_TT.x1) / 2) * k, cy - (LOGO_TT.h / 2) * k);
      g.scale(k, k);
      const note = new Path2D(LOGO_TT.note);
      const d = 0.62;
      g.save(); g.translate(-d, -d); g.fillStyle = '#25F4EE'; g.fill(note); g.restore();
      g.save(); g.translate(d, d); g.fillStyle = '#FE2C55'; g.fill(note); g.restore();
      g.fillStyle = '#FFFFFF';
      g.fill(note);
    }
  } catch (e) { /* tracé illisible : pas de logo */ }
  g.restore();
}

// Rectangle arrondi (chemin courant)
function cheminArrondi(g, x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  g.beginPath();
  g.moveTo(x + rr, y);
  g.lineTo(x + w - rr, y);
  g.quadraticCurveTo(x + w, y, x + w, y + rr);
  g.lineTo(x + w, y + h - rr);
  g.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  g.lineTo(x + rr, y + h);
  g.quadraticCurveTo(x, y + h, x, y + h - rr);
  g.lineTo(x, y + rr);
  g.quadraticCurveTo(x, y, x + rr, y);
  g.closePath();
}

// Largeur d'un texte espacé lettre par lettre (letterSpacing n'existe pas partout)
function largeurEspacee(g, txt, esp) {
  const ch = Array.from(txt);
  let w = 0;
  for (const c of ch) w += g.measureText(c).width;
  return w + esp * Math.max(0, ch.length - 1);
}

function texteEspace(g, txt, x, y, esp, align) {
  const ch = Array.from(txt);
  const total = largeurEspacee(g, txt, esp);
  let cx = align === 'center' ? x - total / 2 : (align === 'right' ? x - total : x);
  g.textAlign = 'left';
  for (const c of ch) {
    g.fillText(c, cx, y);
    cx += g.measureText(c).width + esp;
  }
  return total;
}

// Plus grande taille (px) qui tient dans largeurMax, plafonnée à tailleMax (esp en fraction de la taille)
function tailleAjustee(g, police, txt, largeurMax, tailleMax, esp = 0, marge = 0) {
  g.font = police(100);
  const w100 = largeurEspacee(g, txt, esp * 100) + marge * 100;
  if (!(w100 > 0)) return tailleMax;
  return Math.max(8, Math.min(tailleMax, (largeurMax / w100) * 100));
}

function canvasNeuf(w, h) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = Math.max(2, Math.round(w));
  c.height = Math.max(2, Math.round(h));
  const g = c.getContext('2d');
  return g ? { c, g } : null;
}

function texCanvas(c, haute, nom) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = haute ? 8 : 4;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.name = nom;
  return t;
}

// Cartouche doré d'un logo : carré arrondi d'encre, double filet d'or
function cartouche(g, x, y, S) {
  const r = S * 0.17;
  cheminArrondi(g, x, y, S, S, r);
  const fond = g.createLinearGradient(x, y, x, y + S);
  fond.addColorStop(0, '#1C2028');
  fond.addColorStop(1, '#0E1116');
  g.fillStyle = fond;
  g.fill();
  g.lineWidth = Math.max(3, S * 0.018);
  g.strokeStyle = '#D8B66A';
  g.stroke();
  const m = S * 0.045;
  cheminArrondi(g, x + m, y + m, S - 2 * m, S - 2 * m, r * 0.78);
  g.lineWidth = Math.max(1, S * 0.006);
  g.strokeStyle = 'rgba(216,182,106,0.45)';
  g.stroke();
}

// Losange d'or (ornement)
function losange(g, x, y, r) {
  g.beginPath();
  g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y);
  g.closePath();
  g.fill();
}

// Bannière des réseaux : velours de nuit, galon d'or, une rangée par plateforme (logo dans un
// cartouche doré, GROS chiffre ivoire cerné d'or, libellé court « ABONNÉS »). Unités logiques :
// largeur 1 000. lignes : [{ cle: 'youtube' | 'tiktok', chiffre }] ; renvoie { canvas, rangees }
// (rangees : plages v de chaque plateforme, v = 0 en bas, pour le clic).
function peindreReseaux(lignes, police, CW) {
  if (!lignes.length) return null;
  const H0 = Math.round(CW * RESEAUX.hauteur / RESEAUX.largeur);
  const cv = canvasNeuf(CW, H0);
  if (!cv) return null;
  const { c, g } = cv;
  const k = c.width / 1000;
  const HL = c.height / k;
  g.scale(k, k);
  // fond : velours sombre, centre à peine plus clair, sergé diagonal
  const fond = g.createRadialGradient(500, HL * 0.45, 60, 500, HL * 0.5, 760);
  fond.addColorStop(0, '#181C24');
  fond.addColorStop(1, '#0A0C10');
  g.fillStyle = fond;
  g.fillRect(0, 0, 1000, HL);
  g.strokeStyle = 'rgba(242,240,234,0.025)';
  g.lineWidth = 1.3;
  g.beginPath();
  for (let x = -HL; x < 1000; x += 7) { g.moveTo(x, HL); g.lineTo(x + HL, 0); }
  g.stroke();
  // plis verticaux du tissu suspendu (lumière douce qui accroche le velours)
  for (let i = 0; i < 7; i++) {
    const xp = 70 + i * 143, lp = 120;
    const pli = g.createLinearGradient(xp - lp / 2, 0, xp + lp / 2, 0);
    pli.addColorStop(0, 'rgba(255,255,255,0)');
    pli.addColorStop(0.5, i % 2 ? 'rgba(0,0,0,0.16)' : 'rgba(255,244,226,0.035)');
    pli.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = pli;
    g.fillRect(xp - lp / 2, 0, lp, HL);
  }
  // fourreau de la tringle et franges d'or (découpées par le shader)
  g.fillStyle = '#13161C';
  g.fillRect(0, 0, 1000, 54);
  g.fillStyle = 'rgba(216,182,106,0.9)';
  g.fillRect(0, 52, 1000, 3.5);
  g.fillStyle = '#B48F48';
  g.fillRect(0, HL - 46, 1000, 46);
  // galon double et losanges aux coins
  const gx0 = 28, gy0 = 74, gx1 = 972, gy1 = HL - 70;
  g.strokeStyle = '#D8B66A';
  g.lineWidth = 6;
  g.strokeRect(gx0, gy0, gx1 - gx0, gy1 - gy0);
  g.strokeStyle = 'rgba(216,182,106,0.55)';
  g.lineWidth = 2;
  g.strokeRect(gx0 + 16, gy0 + 16, gx1 - gx0 - 32, gy1 - gy0 - 32);
  g.fillStyle = '#E8CB86';
  for (const [x, y] of [[gx0, gy0], [gx1, gy0], [gx0, gy1], [gx1, gy1]]) losange(g, x, y, 13);

  const n = lignes.length;
  const haut = gy0 + 34, bas = gy1 - 34;
  const hR = (bas - haut) / n;
  const rangees = [];
  lignes.forEach((ligne, i) => {
    const y0 = haut + i * hR, y1 = y0 + hR, cy = (y0 + y1) / 2;
    const S = Math.min(hR * 0.76, n === 1 ? 330 : 286);
    const xL = 84;
    cartouche(g, xL, cy - S / 2, S);
    dessinerLogo(g, ligne.cle, xL + S / 2, cy, ligne.cle === 'youtube' ? S * 0.76 : S * 0.72);
    // gros chiffre : ivoire cerné d'or, ombre portée (fil brodé en relief)
    const x0 = xL + S + 52, x1 = 1000 - 80;
    const txt = ligne.chiffre;
    const tN = tailleAjustee(g, police, txt, x1 - x0, S * 0.84, 0, 0.06);
    const capN = tN * 0.72;
    const lib = 'ABONNÉS';
    let tL = Math.max(34, Math.min(76, tN * 0.4));
    tL = tailleAjustee(g, police, lib, x1 - x0, tL, 0.16);
    const capL = tL * 0.72;
    const ecart = Math.max(18, tN * 0.2);
    const yb = cy - (capN + ecart + capL) / 2 + capN;
    g.font = police(tN);
    g.textBaseline = 'alphabetic';
    g.textAlign = 'left';
    g.lineJoin = 'round';
    g.fillStyle = 'rgba(0,0,0,0.6)';
    g.fillText(txt, x0 + tN * 0.025, yb + tN * 0.035);
    g.lineWidth = Math.max(3, tN * 0.05);
    g.strokeStyle = '#C9A257';
    g.strokeText(txt, x0, yb);
    g.fillStyle = '#F4F2EC';
    g.fillText(txt, x0, yb);
    // libellé court, en or
    g.font = police(tL);
    g.fillStyle = '#D8B66A';
    texteEspace(g, lib, x0 + 2, yb + ecart + capL, tL * 0.16, 'left');
    rangees.push({ cle: ligne.cle, v0: 1 - y1 / HL, v1: 1 - y0 / HL });
  });
  if (n === 2) {
    // séparateur : filet d'or et losange
    const ys = haut + hR;
    g.fillStyle = 'rgba(216,182,106,0.75)';
    g.fillRect(84, ys - 1.2, 832, 2.4);
    g.fillStyle = '#E8CB86';
    losange(g, 500, ys, 11);
  }
  // usure légère : vignettage
  const vg = g.createRadialGradient(500, HL / 2, HL * 0.45, 500, HL / 2, 820);
  vg.addColorStop(0, 'rgba(5,5,6,0)');
  vg.addColorStop(1, 'rgba(5,5,6,0.35)');
  g.fillStyle = vg;
  g.fillRect(0, 0, 1000, HL - 46);
  return { canvas: c, rangees };
}

// Emplacement vide d'un cadre vidéo : écran d'encre gravé, repères de coin (signature du
// site), icône lecture dorée, « VIDÉO À VENIR » en capitales grasses. Texture partagée.
function peindreEcranVide(police, CW) {
  const cv = canvasNeuf(CW, CW * 9 / 16);
  if (!cv) return null;
  const { c, g } = cv;
  const k = c.width / 1000;
  const HL = c.height / k;
  g.scale(k, k);
  const fond = g.createRadialGradient(500, HL * 0.42, 40, 500, HL * 0.5, 640);
  fond.addColorStop(0, '#1B1F27');
  fond.addColorStop(1, '#07080B');
  g.fillStyle = fond;
  g.fillRect(0, 0, 1000, HL);
  // hachures gravées
  g.strokeStyle = 'rgba(242,240,234,0.045)';
  g.lineWidth = 1.4;
  g.beginPath();
  for (let x = -HL; x < 1000; x += 9) { g.moveTo(x, HL); g.lineTo(x + HL, 0); }
  g.stroke();
  // filet intérieur et repères de coin « + »
  g.strokeStyle = 'rgba(216,182,106,0.4)';
  g.lineWidth = 2.2;
  g.strokeRect(22, 22, 956, HL - 44);
  g.fillStyle = 'rgba(242,240,234,0.5)';
  for (const [x, y] of [[50, 50], [950, 50], [50, HL - 50], [950, HL - 50]]) {
    g.fillRect(x - 14, y - 1.4, 28, 2.8);
    g.fillRect(x - 1.4, y - 14, 2.8, 28);
  }
  // icône lecture : cercle d'or, triangle ivoire
  const cx = 500, cy = HL * 0.37, R = HL * 0.17;
  g.beginPath();
  g.arc(cx, cy, R, 0, Math.PI * 2);
  g.fillStyle = 'rgba(216,182,106,0.12)';
  g.fill();
  g.lineWidth = R * 0.11;
  g.strokeStyle = '#D8B66A';
  g.stroke();
  g.beginPath();
  g.moveTo(cx - R * 0.3, cy - R * 0.46);
  g.lineTo(cx + R * 0.52, cy);
  g.lineTo(cx - R * 0.3, cy + R * 0.46);
  g.closePath();
  g.fillStyle = '#F2F0EA';
  g.fill();
  // texte
  const txt = 'VIDÉO À VENIR';
  const t = tailleAjustee(g, police, txt, 860, HL * 0.17, 0.06);
  g.font = police(t);
  g.textBaseline = 'alphabetic';
  g.fillStyle = 'rgba(0,0,0,0.55)';
  texteEspace(g, txt, 500 + t * 0.03, HL * 0.8 + t * 0.04, t * 0.06, 'center');
  g.fillStyle = '#F2F0EA';
  texteEspace(g, txt, 500, HL * 0.8, t * 0.06, 'center');
  return c;
}

// ------------------------------------------------------------------------------- écrans du triptyque
// Écran d'un cadre : miniature (cadrée « cover » en 16:9) ou emplacement vide. Non éclairé
// (il luit comme un écran), reflet lent qui balaie la vitre, survol et éclair l'avivent.
const ECRAN_VS = /* glsl */`
#include <common>
#include <fog_pars_vertex>
varying vec2 vUv;
void main() {
	vUv = uv;
	vec4 mv = modelViewMatrix * vec4( position, 1.0 );
	gl_Position = projectionMatrix * mv;
	#ifdef USE_FOG
		vFogDepth = - mv.z;
	#endif
}
`;

const ECRAN_FS = /* glsl */`
#include <common>
#include <fog_pars_fragment>
uniform sampler2D uImage;
uniform vec4 uCadrage;
uniform float uGain;
uniform float uSurvol;
uniform float uFlash;
uniform float uTemps;
uniform float uPhase;
uniform float uVide;
varying vec2 vUv;
void main() {
	vec2 uvI = uCadrage.xy + clamp( vUv, 0.0, 1.0 ) * uCadrage.zw;
	vec3 c = texture2D( uImage, uvI ).rgb;
	// vignette d'écran
	vec2 q = ( vUv - 0.5 ) * vec2( 1.0, 1.6 );
	float vig = 1.0 - 0.55 * dot( q, q );
	// reflet lent qui balaie la vitre (toutes les 11 s environ)
	float s = fract( uTemps * 0.09 + uPhase );
	float bande = vUv.x * 0.8 + vUv.y * 0.35 - ( s * 2.8 - 0.7 );
	float reflet = exp( - bande * bande * 70.0 ) * ( 0.035 + 0.05 * uVide );
	vec3 col = c * uGain * vig * ( 1.0 + 0.5 * uSurvol + 0.7 * clamp( uFlash, 0.0, 1.0 ) ) + vec3( reflet * ( 1.0 + uSurvol ) );
	gl_FragColor = vec4( col, 1.0 );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
}
`;

// Cadrage « cover » d'une image dans un écran 16:9 : (décalage u, décalage v, échelle u, échelle v)
function cadrageCover(img) {
  const w = img && (img.naturalWidth || img.videoWidth || img.width);
  const h = img && (img.naturalHeight || img.videoHeight || img.height);
  if (!w || !h) return new THREE.Vector4(0, 0, 1, 1);
  const a = w / h, cible = 16 / 9;
  if (a > cible) { const e = cible / a; return new THREE.Vector4((1 - e) / 2, 0, e, 1); }
  const e = a / cible;
  return new THREE.Vector4(0, (1 - e) / 2, 1, e);
}

// Moulure dorée d'un cadre : anneau rectangulaire extrudé, biseau doux. Centré en (0, 0),
// face avant vers +z (de −0,03 à 0,09).
function geometrieMoulure() {
  const L = CADRE_L / 2, H = CADRE_H / 2;
  const l = ECRAN.l / 2 + 0.012, h = ECRAN.h / 2 + 0.012;
  const s = new THREE.Shape([new THREE.Vector2(-L, -H), new THREE.Vector2(L, -H), new THREE.Vector2(L, H), new THREE.Vector2(-L, H)]);
  s.holes.push(new THREE.Path([new THREE.Vector2(-l, -h), new THREE.Vector2(-l, h), new THREE.Vector2(l, h), new THREE.Vector2(l, -h)]));
  return new THREE.ExtrudeGeometry(s, {
    depth: 0.06, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.028, bevelSegments: 2, curveSegments: 1, steps: 1,
  });
}

// Chaînette verticale de maillons ovales, de yHaut à yBas (x, z fixes)
function chainette(x, yHaut, yBas, z, maillons) {
  const geos = [];
  const n = Math.max(1, maillons | 0);
  const pas = (yHaut - yBas) / n;
  for (let i = 0; i < n; i++) {
    const m = new THREE.TorusGeometry(0.04, 0.0105, 5, 10);
    m.scale(1, Math.max(1, (pas * 0.62) / 0.04), 1);
    if (i % 2) m.rotateY(Math.PI / 2);
    m.translate(x, yHaut - pas * (i + 0.5), z);
    geos.push(m);
  }
  return geos;
}

// Normales nulles ou NaN (triangles dégénérés) remplacées : un seul NaN suffit à noircir l'écran
function assainirNormales(geo) {
  const n = geo && geo.attributes && geo.attributes.normal;
  if (!n || !n.array) return;
  const a = n.array;
  let change = false;
  for (let i = 0; i + 2 < a.length; i += 3) {
    const l = a[i] * a[i] + a[i + 1] * a[i + 1] + a[i + 2] * a[i + 2];
    if (!(l > 1e-12)) { a[i] = 0; a[i + 1] = 1; a[i + 2] = 0; change = true; }
  }
  if (change) n.needsUpdate = true;
}

// ------------------------------------------------------------------------------- architecture

function sectionPilier(n) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * TAU;
    const r = 0.7 + 0.18 * Math.pow(Math.abs(Math.cos(4 * t)), 0.6);
    pts.push([Math.cos(t) * r, Math.sin(t) * r]);
  }
  return pts;
}

// Fût extrudé verticalement ; hautFn(i) (optionnelle) donne la hauteur du dernier anneau
function fut(section, y0, y1, anneaux, hautFn) {
  const n = section.length;
  const pos = new Float32Array((anneaux + 1) * n * 3);
  const uv = new Float32Array((anneaux + 1) * n * 2);
  let k = 0, q = 0;
  for (let j = 0; j <= anneaux; j++) {
    for (let i = 0; i < n; i++) {
      const yLin = y0 + (y1 - y0) * (j / anneaux);
      const y = j === anneaux && hautFn ? hautFn(i) : (hautFn ? y0 + (hautFn(i) - y0) * (j / anneaux) : yLin);
      pos[k++] = section[i][0];
      pos[k++] = y;
      pos[k++] = section[i][1];
      uv[q++] = i / n;
      uv[q++] = y * 0.25;
    }
  }
  const idx = [];
  for (let j = 0; j < anneaux; j++) {
    for (let i = 0; i < n; i++) {
      const a = j * n + i, b = j * n + ((i + 1) % n), c = a + n, d = b + n;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Cassure : anneau extérieur (hauteurs du fût), anneau intérieur, centre ; facettes vives.
// sens = +1 : face vers le haut ; −1 : vers le bas (bout inférieur d'un tambour couché)
function cassure(section, hautFn, rng, sens = 1) {
  const n = section.length;
  const pos = [];
  let somme = 0;
  for (let i = 0; i < n; i++) { const y = hautFn(i); somme += y; pos.push(section[i][0], y, section[i][1]); }
  const moy = somme / n;
  for (let i = 0; i < n; i++) {
    const y = hautFn(i) - sens * (0.12 + rng() * 0.32);
    pos.push(section[i][0] * 0.55, y, section[i][1] * 0.55);
  }
  pos.push(0, moy - sens * 0.28, 0);
  const C = 2 * n;
  const idx = [];
  for (let i = 0; i < n; i++) {
    const i1 = (i + 1) % n;
    const O0 = i, O1 = i1, I0 = n + i, I1 = n + i1;
    if (sens > 0) idx.push(I0, O1, O0, I0, I1, O1, C, I1, I0);
    else idx.push(I0, O0, O1, I0, O1, I1, C, I0, I1);
  }
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g = g.toNonIndexed();
  g.computeVertexNormals();
  const p = g.attributes.position;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i); uv[i * 2 + 1] = p.getZ(i); }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

// Socle octogonal à facettes (les couronnes de bougies s'y posent)
function plinthe() {
  let g = new THREE.CylinderGeometry(1.7, 1.78, Y_PLINTHE + 0.02, 8, 1);
  g.rotateY(Math.PI / 8);
  g.translate(0, (Y_PLINTHE - 0.02) / 2, 0);
  g = g.toNonIndexed();
  g.computeVertexNormals();
  return g;
}

// Pilier complet (socle, base, fût, chapiteau) ; lod = true pour les reflets
function geometriePilier(haute, lod) {
  // reflet : section et tours allégés en basse (vus brouillés sous la pluie)
  const sec = sectionPilier(lod ? (haute ? 24 : 16) : 64);
  // 32 segments : écart à la corde de 5 mm sur un rayon de 1 m, invisible à 7 m et plus
  const seg = lod ? (haute ? 14 : 10) : (haute ? 32 : 24);
  const base = lathe(PROFIL_BASE, seg);
  base.translate(0, Y_PLINTHE, 0);
  const chap = lathe(PROFIL_CHAPITEAU, seg);
  chap.translate(0, Y_CHAPITEAU, 0);
  // fût droit : un seul anneau suffit en basse (la section ne varie pas en hauteur)
  return fusionner([plinthe(), base, fut(sec, Y_PLINTHE, Y_CHAPITEAU, lod || !haute ? 1 : 5), chap]);
}

// Bord haut déchiré, de x1 vers x0 (x décroissant)
function bordDechire(x0, x1, base, ampl, rng, yMin, phase) {
  const pts = [];
  let x = x1;
  while (x > x0) {
    let y = base + ampl * Math.sin(x * 0.21 + phase) + (rng() - 0.5) * ampl * 0.65;
    if (rng() < 0.12) y -= ampl * (0.8 + rng());
    pts.push([x, Math.max(yMin, y)]);
    x -= 0.6 + rng() * 1.3;
  }
  pts.push([x0, Math.max(yMin, base + (rng() - 0.5) * ampl)]);
  return pts;
}

// Mur latéral (x de la forme = −z monde), face intérieure en x = ±10,05
function murLateral(rng, cote) {
  const s = new THREE.Shape();
  const x0 = -15.2, x1 = 34.0;
  s.moveTo(x0, -0.02);
  s.lineTo(x1, -0.02);
  for (const [px, py] of bordDechire(x0, x1, 12, 2.8, rng, 6.5, cote * 1.7)) s.lineTo(px, py);
  s.lineTo(x0, -0.02);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.9, bevelEnabled: false, curveSegments: 1, steps: 1 });
  g.rotateY(Math.PI / 2);
  g.translate(cote > 0 ? 10.05 : -10.95, 0, 0);
  return g;
}

// Façade ouest (z = 15,2) : portail en ogive et rose ouverte sur l'orage
function facadeOuest(rng) {
  const X = 10.95, B = -0.02, r = 4.4;
  const s = new THREE.Shape();
  s.moveTo(-X, B);
  s.lineTo(-2.6, B);
  s.lineTo(-2.6, 5.0);
  const cxG = -2.6 + r, cxD = 2.6 - r;
  s.absarc(cxG, 5.0, r, Math.PI, Math.acos((0 - cxG) / r), true);
  s.absarc(cxD, 5.0, r, Math.acos((0 - cxD) / r), 0, true);
  s.lineTo(2.6, B);
  s.lineTo(X, B);
  // bord haut, de droite à gauche
  let x = X;
  while (x > -X) {
    s.lineTo(x, Math.max(14, 19 + 1.6 * Math.sin(x * 0.4) + (rng() - 0.5) * 2.4));
    x -= 0.8 + rng() * 1.4;
  }
  s.lineTo(-X, 18.5);
  s.lineTo(-X, B);
  const rose = new THREE.Path();
  rose.absarc(0, 13.6, 2.1, 0, TAU, false);
  s.holes.push(rose);
  const g = new THREE.ExtrudeGeometry(s, { depth: 1.0, bevelEnabled: false, curveSegments: 18, steps: 1 });
  g.translate(0, 0, 15.2);
  return g;
}

// Mur de l'abside (face en z = −34), sommet déchiré
function murAbside(rng) {
  const s = new THREE.Shape();
  s.moveTo(-12, -0.02);
  s.lineTo(12, -0.02);
  for (const [px, py] of bordDechire(-12, 12, 25.5, 3.0, rng, 21, 0.6)) s.lineTo(px, py);
  s.lineTo(-12, -0.02);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.6, bevelEnabled: false, curveSegments: 1, steps: 1 });
  g.translate(0, 0, -34.6);
  return g;
}

// Demi-nervure : arc de cercle vertical, tangente verticale à la naissance S, jusqu'à la clé B
class ArcNervure extends THREE.Curve {
  constructor(S, B, f = 1) {
    super();
    this.S = S.clone();
    const dx = B.x - S.x, dz = B.z - S.z;
    const d = Math.max(1e-3, Math.hypot(dx, dz));
    const montee = B.y - S.y;
    this.dx = dx / d;
    this.dz = dz / d;
    this.R = (d * d + montee * montee) / (2 * d);
    this.phiB = Math.atan2(montee, d - this.R);
    this.f = f;
  }
  getPoint(t, out = new THREE.Vector3()) {
    const phi = Math.PI + (this.phiB - Math.PI) * (t * this.f);
    const hz = this.R + Math.cos(phi) * this.R;
    return out.set(this.S.x + this.dx * hz, this.S.y + Math.sin(phi) * this.R, this.S.z + this.dz * hz);
  }
}

// Voûte crevée : nervures diagonales des 3 travées (50 % manquent, bouts cassés) et deux doubleaux
function nervures(rng, haute) {
  const geos = [];
  const tubSeg = haute ? 18 : 10, radSeg = haute ? 7 : 5;
  const brise = (x, z) => PIL_BRISES.some((p) => p[0] === x && p[1] === z);
  const demi = (S, B, r) => {
    const tir = rng();
    if (tir < 0.48) return;                          // manquante
    const f = tir < 0.68 ? 0.35 + rng() * 0.45 : 1;  // cassée en route
    const courbe = new ArcNervure(S, B, f);
    geos.push(new THREE.TubeGeometry(courbe, Math.max(4, Math.round(tubSeg * f)), r, radSeg, false));
    if (f < 1) {
      const bout = new THREE.IcosahedronGeometry(r * 1.4, 0);
      bout.scale(1, 0.7 + rng() * 0.6, 1);
      const p = courbe.getPoint(1);
      bout.translate(p.x, p.y, p.z);
      geos.push(bout);
    }
  };
  for (let b = 0; b < 3; b++) {
    const z0 = -8 * b, z1 = -8 * (b + 1);
    const B = new THREE.Vector3(0, 24.6, (z0 + z1) / 2);
    for (const [x, z] of [[-7, z0], [7, z0], [-7, z1], [7, z1]]) {
      if (brise(x, z)) continue;
      demi(new THREE.Vector3(x, Y_ARCS, z), B, 0.16);
    }
  }
  for (const z of [-8, -16]) {
    const B = new THREE.Vector3(0, 23.8, z);
    demi(new THREE.Vector3(-7, Y_ARCS, z), B, 0.2);
    demi(new THREE.Vector3(7, Y_ARCS, z), B, 0.2);
  }
  return geos;
}

// Cylindre de P à Q, effilé (rayon r0 en P, r1 en Q)
function jambe(P, Q, r0, r1, seg = 6) {
  const d = new THREE.Vector3().subVectors(Q, P);
  const L = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, L, seg, 1);
  g.translate(0, L / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  g.translate(P.x, P.y, P.z);
  return g;
}

// Caméra de cinéma (tête orientable) : corps noirci, laiton, voyant rouge
function teteCamera() {
  const corps = [], laiton = [];
  corps.push(boite(0.22, 0.3, 0.42, 0, 0, 0));
  for (const [y, z] of [[0.26, 0.06], [0.25, -0.15]]) {
    const b = new THREE.CylinderGeometry(0.12, 0.12, 0.05, 20);
    b.rotateZ(Math.PI / 2);
    b.translate(0, y, z);
    corps.push(b);
    const m = new THREE.CylinderGeometry(0.032, 0.032, 0.064, 12);
    m.rotateZ(Math.PI / 2);
    m.translate(0, y, z);
    laiton.push(m);
  }
  corps.push(boite(0.06, 0.1, 0.3, 0, 0.17, -0.04));
  const obj = new THREE.CylinderGeometry(0.05, 0.05, 0.12, 18);
  obj.rotateX(Math.PI / 2);
  obj.translate(0, -0.03, 0.27);
  corps.push(obj);
  const pare = new THREE.CylinderGeometry(0.085, 0.058, 0.09, 4, 1, true);
  pare.rotateY(Math.PI / 4);
  pare.rotateX(Math.PI / 2);
  pare.translate(0, -0.03, 0.375);
  corps.push(pare);
  const verre = new THREE.CircleGeometry(0.044, 18);
  verre.translate(0, -0.03, 0.331);
  corps.push(verre);
  corps.push(boite(0.04, 0.05, 0.16, -0.135, 0.07, -0.02));
  const manivelle = new THREE.CylinderGeometry(0.01, 0.01, 0.07, 8);
  manivelle.rotateZ(Math.PI / 2);
  manivelle.translate(0.145, -0.04, -0.06);
  corps.push(manivelle);
  const poignee = new THREE.CylinderGeometry(0.008, 0.008, 0.05, 6);
  poignee.translate(0.18, -0.065, -0.06);
  corps.push(poignee);
  corps.push(boite(0.14, 0.05, 0.18, 0, -0.175, 0));
  const cou = new THREE.CylinderGeometry(0.035, 0.04, 0.14, 12);
  cou.translate(0, -0.27, 0);
  corps.push(cou);
  const bague = new THREE.CylinderGeometry(0.056, 0.056, 0.02, 18);
  bague.rotateX(Math.PI / 2);
  bague.translate(0, -0.03, 0.31);
  laiton.push(bague);
  const bouton = new THREE.SphereGeometry(0.014, 8, 6);
  bouton.translate(0.18, -0.092, -0.06);
  laiton.push(bouton);
  return { corps: fusionner(corps), laiton: fusionner(laiton) };
}

// ------------------------------------------------------------------------------- creer(ctx)

export async function creer(ctx) {
  const haute = ctx.qualite !== 'basse';
  const U = ctx.U || U_PARTAGES;
  const contenu = ctx.contenu || {};
  const ceder = () => (typeof ctx.ceder === 'function' ? ctx.ceder() : Promise.resolve());
  const alea = (g) => {
    try { if (typeof ctx.aleatoire === 'function') { const r = ctx.aleatoire(g); if (typeof r === 'function') return r; } } catch (e) { /* repli */ }
    return rngSecours(g);
  };
  const origine = ctx.origine && ctx.origine.isVector3 ? ctx.origine.clone() : new THREE.Vector3(0, 0, -4000);
  const son = ctx.son || {};
  const jouer = (nom, p) => { try { if (typeof son.jouer === 'function') son.jouer(nom, p); } catch (e) { /* son absent */ } };
  const ui = ctx.ui || {};
  // police des textes peints (chargée pendant la construction du relief)
  const promPolice = policeGrasse().catch(() => null);
  const texte = (v) => (typeof v === 'string' ? v.trim() : (typeof v === 'number' && Number.isFinite(v) ? String(v) : ''));
  const lienSur = (u) => { const s = texte(u); return /^https?:\/\//i.test(s) ? s : ''; };
  const ouvrir = (url) => { if (!url) return; try { window.open(url, '_blank', 'noopener'); } catch (e) { /* bloqué */ } };

  const groupe = new THREE.Group();
  groupe.name = 'chapitre-epsilon';
  const jetables = [];
  const garder = (o) => { if (o) jetables.push(o); return o; };
  const retraits = [];
  const ancresPosees = new Set();
  const essayer = (nom, fn) => {
    try { return fn(); } catch (e) { console.warn('[epsilon] ' + nom + ' indisponible :', e); return null; }
  };

  // Matériaux du monde (materiaux.js), avec repli neutre
  const materiau = (nom, opts) => {
    try {
      const f = MAT[nom];
      if (typeof f === 'function') { const m = f(opts); if (m) return garder(m); }
    } catch (e) { console.warn('[epsilon] matériau « ' + nom + ' » indisponible, repli.', e); }
    return garder(new THREE.MeshStandardMaterial({
      color: new THREE.Color((opts && opts.couleur) || '#262A31'), roughness: (opts && opts.rugosite) || 0.85,
    }));
  };
  const assombri = (m, k) => {
    let c = null;
    try { c = m.clone(); } catch (e) { c = null; }
    if (!c) return m;
    if (c.color && c.color.isColor) c.color.multiplyScalar(k);
    return garder(c);
  };

  // gravure calmée au loin : un seul programme pour la pierre et le sol (même clé, même extension)
  const calme = { cle: 'epsilon-pierre-calme', etendre: calmerGravure };
  const matPierre = materiau('pierre', Object.assign({ couleur: '#262A31', rugosite: 0.85, flaques: true }, calme));
  const matSol = materiau('pierre', Object.assign({ couleur: '#14171C', rugosite: 0.9 }, calme));
  const matPierreReflet = assombri(matPierre, 0.5);
  const matMetal = materiau('metalNoirci', {});
  const matLaiton = materiau('orPoli', { rugosite: 0.32 });
  // Eau miroir. Son spéculaire DIRECT (lumières ponctuelles) est réduit à 20 % : sinon or[0], au-dessus
  // des marches, allume sur l'eau une tache sans source visible et un voile de bloom sur toute la nef.
  // Les reflets géométriques, l'env map et les anneaux de pluie restent intacts.
  const matEau = materiau('eauMiroir', {
    couleur: '#4A5258',       // coucher de soleil : eau grise et claire (le noir faisait un trou dans la nef)
    opacite: 0.6,
    cle: 'epsilon-eau',
    etendre(sh) {
      sh.fragmentShader = sh.fragmentShader.replace('#include <aomap_fragment>',
        'reflectedLight.directSpecular *= 0.2;\n#include <aomap_fragment>');
    },
  });

  // ============================================================================ 1. le bas-relief (héros)
  const nRel = 512;
  const nNorm = haute ? 1024 : 512;
  let imgLogo = null;
  try { if (ctx.charger && ctx.charger.image) imgLogo = await ctx.charger.image('assets/alpha-logo.jpg'); }
  catch (e) { console.warn('[epsilon] logo introuvable : relief de secours.', e); }
  await ceder();
  let L = luminanceImage(imgLogo, nRel);
  if (!L) L = luminanceSecours(nRel);
  const donnees = await donneesRelief(L, nRel, ceder);
  const texDonnees = garder(textureDonnees(donnees, nRel, haute));
  await ceder();
  let Lnet = nNorm === nRel ? L : luminanceImage(imgLogo, nNorm);
  let nN = nNorm;
  if (!Lnet) { Lnet = L; nN = nRel; }
  const texNormale = garder(texData(await normaleSobel(Lnet, nN, 2.2, ceder), nN, haute, 'epsilon-relief-normale'));
  await ceder();

  const uRelief = {
    uDonnees: { value: texDonnees },
    uSeuil: { value: 0 },
    uEmbrase: { value: 0 },
    uHalo: { value: 0 },
    uCurseurUv: { value: new THREE.Vector2(-10, -10) },
    uRayonCurseur: { value: 0.12 },
    uCouleurBas: { value: new THREE.Color('#4A4A50') },
    uCouleurHaut: { value: new THREE.Color('#9A9FA6') },   // #8F949B dans la spec : le héros se détache du fond
    uCouleurMur: { value: new THREE.Color('#46474D') },
    uOrFusion: { value: new THREE.Color('#FFB21E') },
    uOrBlanc: { value: new THREE.Color('#FFE7A3') },
    uIvoire: { value: new THREE.Color('#F2F0EA') },
    // noir et blanc contrasté (RELIEF_SORTIE) : 85 % de désaturation de la lumière reçue, + 22 %,
    // lueur propre de 0,2 × la pierre (1440 × 900, figure : 10e centile 0,020 → 0,037, moyenne
    // 0,145 → 0,180, saturation 0,32 → 0,17 ; moyenne de l'image inchangée, 0,121)
    uDesat: { value: 0.85 },
    uGainRelief: { value: 1.22 },
    uLueurRelief: { value: 0.2 },
    uTemps: U.uTemps,
    uBruit2D: U.uBruit2D,
    uBruit3D: U.uBruit3D,
  };
  const matRelief = garder(materiauRelief(uRelief, texNormale, '#FFFFFF'));
  // 144² en haute (192² dans la spec) : 41 k triangles au lieu de 74 k pour le budget de 3.5 ; à
  // 23 m (plan le plus proche, p = 0,78) une maille fait encore 5 px, le détail fin vient de la
  // normal map Sobel 1 024² ; la carte de hauteur floutée de 2 px ne porte rien de plus fin
  const geoRelief = garder(geometrieRelief(haute ? 144 : 80, donnees.hm, nRel));
  const relief = new THREE.Mesh(geoRelief, matRelief);
  relief.name = 'epsilon-relief';
  relief.position.set(0, RELIEF.y, RELIEF.z);
  relief.castShadow = true;
  relief.receiveShadow = true;
  groupe.add(relief);
  // reflet géométrique du relief (maillage allégé, matériau assombri, même programme)
  const geoReliefReflet = garder(geometrieRelief(haute ? 64 : 40, donnees.hm, nRel));
  const matReliefReflet = garder(materiauRelief(uRelief, texNormale, '#7F7F7F'));
  const reliefReflet = new THREE.Mesh(geoReliefReflet, matReliefReflet);
  reliefReflet.name = 'epsilon-relief-reflet';
  reliefReflet.position.set(0, -RELIEF.y, RELIEF.z);
  reliefReflet.scale.set(1, -1, 1);
  reliefReflet.raycast = () => {};
  groupe.add(reliefReflet);
  await ceder();

  // ============================================================================ 2. architecture
  const rng = alea(5501);
  const sec64 = sectionPilier(64);

  // les trois vidéos à la une (contenu.videos) vont dans le triptyque ; les murs gardent leurs arcatures
  const videos = Array.isArray(contenu.videos) ? contenu.videos.slice(0, 3) : [];
  const zArcatures = [-4, -12, -20];

  // piliers intacts (instanciés) et leur reflet allégé
  const geoPilier = garder(geometriePilier(haute, false));
  const piliers = instancier(geoPilier, matPierre, PIL_INTACTS.map(([x, z]) => ({ position: [x, 0, z] })));
  piliers.name = 'epsilon-piliers';
  piliers.castShadow = true;
  piliers.receiveShadow = true;
  groupe.add(piliers);
  const geoPilierLod = garder(geometriePilier(haute, true));
  // symétrie portée par l'objet (pas par les instances) : three inverse alors frontFace
  const piliersReflet = instancier(geoPilierLod, matPierreReflet,
    PIL_TOUS.map(([x, z]) => ({ position: [x, 0, z] })));
  piliersReflet.scale.set(1, -1, 1);
  piliersReflet.name = 'epsilon-piliers-reflet';
  piliersReflet.raycast = () => {};
  groupe.add(piliersReflet);
  await ceder();

  // piliers brisés à 9 m, débris et tambours tombés dans l'eau
  const geosBrises = [];
  PIL_BRISES.forEach(([px, pz], k) => {
    const ph = rng() * TAU, ph2 = rng() * TAU;
    const hauts = sec64.map((_, i) => {
      const t = (i / sec64.length) * TAU;
      return 9 + 0.55 * Math.sin(t + ph) + 0.25 * Math.sin(t * 3 + ph2) + (rng() - 0.5) * 0.3;
    });
    const hf = (i) => hauts[i];
    const base = lathe(PROFIL_BASE, haute ? 32 : 24);
    base.translate(0, Y_PLINTHE, 0);
    const morceaux = fusionner([plinthe(), base, fut(sec64, Y_PLINTHE, 9, haute ? 6 : 2, hf), cassure(sec64, hf, rng, 1)]);
    morceaux.translate(px, 0, pz);
    geosBrises.push(morceaux);
    // rochers et éclats autour du pied, à demi immergés
    const pierres = rochers(3, { detail: 2, amplitude: 0.35, graine: 71 + k * 13 });
    const nb = haute ? 8 : 5;
    for (let i = 0; i < nb; i++) {
      const g = pierres[i % pierres.length].clone();
      const a = rng() * TAU, d = 1.9 + rng() * 2.2, s = 0.5 + rng() * 0.9;
      g.scale(s, s * (0.7 + rng() * 0.5), s);
      g.rotateY(rng() * TAU);
      g.translate(px + Math.cos(a) * d, -0.08 - rng() * 0.15, pz + Math.sin(a) * d);
      geosBrises.push(g);
    }
    for (const p of pierres) p.dispose();
  });
  // tambours de colonne couchés
  [[-5.4, 0.12, 2.3, 0.6, 0.08], [5.3, 0.05, -21.0, -0.4, -0.12]].forEach(([x, y, z, lacet, inc]) => {
    const L1 = 1.5;
    const hfH = (i) => L1 + Math.sin(i * 0.9) * 0.12 + (rng() - 0.5) * 0.08;
    const hfB = (i) => Math.sin(i * 0.7 + 1.3) * 0.08 + (rng() - 0.5) * 0.06;
    const hautsT = sec64.map((_, i) => hfH(i));
    const basT = sec64.map((_, i) => hfB(i));
    const tronc = fusionner([
      fut(sec64, 0, L1, 2, (i) => hautsT[i]),
      cassure(sec64, (i) => hautsT[i], rng, 1),
      cassure(sec64, (i) => basT[i], rng, -1),
    ]);
    tronc.translate(0, -L1 / 2, 0);
    tronc.rotateZ(Math.PI / 2 + inc);
    tronc.rotateY(lacet);
    tronc.translate(x, y, z);
    geosBrises.push(tronc);
  });
  const geoBrises = garder(fusionner(geosBrises));
  const brises = new THREE.Mesh(geoBrises, matPierre);
  brises.name = 'epsilon-piliers-brises';
  brises.castShadow = true;
  brises.receiveShadow = true;
  groupe.add(brises);
  await ceder();

  // arcades : arcs brisés de 8 m sur les chapiteaux (ceux des piliers brisés sont tombés)
  const geoArc = garder(arcBrise(8, 0.8, 1.1, { segments: haute ? 20 : 12 }));
  const arcsT = [];
  for (const x of [-7, 7]) {
    for (const zc of [-4, -12, -20]) {
      const appuis = [[x, zc + 4], [x, zc - 4]];
      if (appuis.some(([ax, az]) => PIL_BRISES.some((p) => p[0] === ax && p[1] === az))) continue;
      arcsT.push({ position: [x, Y_ARCS, zc], rotation: Math.PI / 2 });
    }
  }
  const arcades = instancier(geoArc, matPierre, arcsT);
  arcades.name = 'epsilon-arcades';
  arcades.receiveShadow = true;
  groupe.add(arcades);

  // statique fusionné : murs, façade, abside, arc, tablette, autel, marches, corniches, niches, voûte
  const statique = [];
  statique.push(murLateral(rng, 1), murLateral(rng, -1), facadeOuest(rng), murAbside(rng));
  const grandArc = arcBrise(16, 1.2, 1.5, { segments: haute ? 24 : 14, pied: 9.35 });
  grandArc.translate(0, 10.5, -33.25);
  statique.push(grandArc);
  // tablette dans laquelle le visage est taillé, avec son cadre mouluré
  statique.push(boite(12.4, 12.4, 0.38, 0, RELIEF.y, -33.81));
  statique.push(boite(12.84, 0.22, 0.16, 0, RELIEF.y + 6.31, -33.54));
  statique.push(boite(12.84, 0.22, 0.16, 0, RELIEF.y - 6.31, -33.54));
  statique.push(boite(0.22, 12.4, 0.16, -6.31, RELIEF.y, -33.54));
  statique.push(boite(0.22, 12.4, 0.16, 6.31, RELIEF.y, -33.54));
  // autel (le Trait grimpe sa face avant)
  statique.push(boite(12.8, 2.78 - yDessus(4), 0.58, 0, (2.78 + yDessus(4)) / 2, -33.71));
  // 5 marches : dalle immergée, puis 4 marches jusqu'au palier
  statique.push(boite(16, 0.07, 0.85, 0, -0.085, (zAvant(0) + zAvant(1)) / 2));
  for (let k = 1; k <= 4; k++) {
    const zf = zAvant(k), zb = k < 4 ? zAvant(k + 1) : -34;
    const haut = yDessus(k) + 0.02;
    statique.push(boite(16, haut, zf - zb, 0, -0.02 + haut / 2, (zf + zb) / 2));
  }
  // corniches (les bougies des murs s'y posent)
  for (const c of [-1, 1]) statique.push(boite(0.36, 0.16, 37, c * 9.87, 2.12, -12.5));
  // arcatures aveugles sur les murs
  for (const c of [-1, 1]) {
    for (let k = 0; k < zArcatures.length; k++) {
      const zc = zArcatures[k];
      const n = arcBrise(5.0, 0.26, 0.2, { segments: haute ? 10 : 6, pied: 2.3 });
      n.rotateY(Math.PI / 2);
      n.translate(c * 9.95, 4.5, zc);
      statique.push(n);
    }
  }
  statique.push(...nervures(rng, haute));
  const geoStatique = garder(fusionner(statique));
  const murs = new THREE.Mesh(geoStatique, matPierre);
  murs.name = 'epsilon-nef';
  murs.receiveShadow = true;
  groupe.add(murs);
  await ceder();

  // sol immergé (dessiné en premier, sans écrire la profondeur : les reflets passent devant)
  const geoSol = garder(new THREE.PlaneGeometry(21.9, 49.6));
  geoSol.rotateX(-Math.PI / 2);
  geoSol.translate(0, -0.5, -9.4);
  const matSolFond = matSol;
  matSolFond.depthWrite = false;
  const sol = new THREE.Mesh(geoSol, matSolFond);
  sol.name = 'epsilon-sol';
  sol.renderOrder = -2;
  sol.receiveShadow = true;
  sol.raycast = () => {};
  groupe.add(sol);

  // eau miroir
  const geoEau = garder(new THREE.PlaneGeometry(21.9, 49.6));
  geoEau.rotateX(-Math.PI / 2);
  geoEau.translate(0, 0, -9.4);
  const eau = new THREE.Mesh(geoEau, matEau);
  eau.name = 'epsilon-eau';
  eau.renderOrder = 2;
  eau.receiveShadow = true;
  eau.raycast = () => {};
  groupe.add(eau);

  // ============================================================================ 3. la bannière ALPHA (abside)
  // Sa bannière de chaîne, tendue sous le grand arc, au-dessus du visage : la nef se lit comme sa
  // page de chaîne (bannière, avatar, abonnés, vidéos). Une œuvre en couleur, jamais gravée, qui
  // garde une lueur propre pour rester lisible dans la pénombre.
  let imgBanniere = null;
  try { if (ctx.charger && ctx.charger.image) imgBanniere = await ctx.charger.image('assets/alpha-banniere.jpg'); }
  catch (e) { console.warn('[epsilon] bannière introuvable : tissu nu.', e); }
  const texTapis = garder(essayer('tapisserie', () => textureTapisserie(imgBanniere, haute)));
  const LUEUR_BANNIERE = 0.8;
  const matTapis = garder(materiauTissu(U, texTapis, {
    lueur: LUEUR_BANNIERE, vent: 0.5, hauteur: BANNIERE.hauteur, phase: 0, frange: 0.03, fils: 140,
  }));
  const geoTapis = garder(new THREE.PlaneGeometry(BANNIERE.largeur, BANNIERE.hauteur, 52, 8));
  geoTapis.translate(0, BANNIERE.yTringle - 0.05 - BANNIERE.hauteur / 2, BANNIERE.z);
  const tapis = new THREE.Mesh(geoTapis, matTapis);
  tapis.name = 'epsilon-banniere-alpha';
  tapis.receiveShadow = true;
  groupe.add(tapis);
  // tringle dorée et pommeaux (les consoles, en métal noirci, rejoignent le trépied plus bas)
  const geosTringle = [];
  const barre = new THREE.CylinderGeometry(0.04, 0.04, BANNIERE.largeur + 0.5, 12);
  barre.rotateZ(Math.PI / 2);
  barre.translate(0, BANNIERE.yTringle, BANNIERE.z);
  geosTringle.push(barre);
  for (const s of [-1, 1]) {
    const pommeau = new THREE.SphereGeometry(0.085, 14, 10);
    pommeau.translate(s * (BANNIERE.largeur / 2 + 0.3), BANNIERE.yTringle, BANNIERE.z);
    geosTringle.push(pommeau);
    const pointe = new THREE.ConeGeometry(0.05, 0.16, 10);
    pointe.rotateZ(-s * Math.PI / 2);
    pointe.translate(s * (BANNIERE.largeur / 2 + 0.44), BANNIERE.yTringle, BANNIERE.z);
    geosTringle.push(pointe);
  }
  const tringleOr = new THREE.Mesh(garder(fusionner(geosTringle)), matLaiton);
  tringleOr.name = 'epsilon-banniere-tringle';
  tringleOr.raycast = () => {};
  groupe.add(tringleOr);
  await ceder();

  // ============================================================================ 3 bis. bannière des réseaux
  // Suspendue dans la nef, à gauche du visage (au-dessus du visage en portrait) : logos YouTube et
  // TikTok, GROS chiffres d'abonnés, libellé court. Masquée si aucun chiffre n'est renseigné.
  const police = (await promPolice) || ((px) => `900 ${Math.max(1, Math.round(px))}px "Arial Black", sans-serif`);
  const chiffres = contenu.chiffres || {};
  const liens = contenu.liens || {};
  const formatChiffre = (s) => texte(s).toUpperCase().replace(/\s+/g, ' ');
  const lignesReseaux = [['youtube', chiffres.youtubeAbonnes], ['tiktok', chiffres.tiktokAbonnes]]
    .filter(([, v]) => texte(v))
    .map(([cle, v]) => ({ cle, chiffre: formatChiffre(v), lien: lienSur(liens[cle]) }));
  // 0,42 (0,34 avant) : le panneau se détache du fond calmé sans brûler les chiffres ivoire
  const LUEUR_RESEAUX = 0.42;
  let reseaux = null;
  if (lignesReseaux.length) {
    const peint = essayer('bannière des réseaux', () => peindreReseaux(lignesReseaux, police, haute ? 1600 : 1024));
    if (peint && peint.canvas) {
      const tex = garder(texCanvas(peint.canvas, haute, 'epsilon-reseaux'));
      const mat = garder(materiauTissu(U, tex, {
        lueur: LUEUR_RESEAUX, vent: 0.32, hauteur: RESEAUX.hauteur, phase: 2.1, frange: 0.022, fils: 60, rugosite: 0.8,
      }));
      const geo = garder(new THREE.PlaneGeometry(RESEAUX.largeur, RESEAUX.hauteur, 36, 30));
      geo.translate(0, -0.06 - RESEAUX.hauteur / 2, 0);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = 'epsilon-reseaux';
      mesh.receiveShadow = true;
      const pendu = new THREE.Group();
      pendu.name = 'epsilon-reseaux-pendu';
      pendu.add(mesh);
      // tringle dorée, pommeaux, cordons qui montent se perdre sous la voûte
      const geosOr = [], geosNoir = [];
      const t = new THREE.CylinderGeometry(0.035, 0.035, RESEAUX.largeur + 0.36, 10);
      t.rotateZ(Math.PI / 2);
      geosOr.push(t);
      for (const s of [-1, 1]) {
        const p = new THREE.SphereGeometry(0.07, 12, 8);
        p.translate(s * (RESEAUX.largeur / 2 + 0.22), 0, 0);
        geosOr.push(p);
        const cordon = new THREE.CylinderGeometry(0.012, 0.012, 26, 5, 1, true);
        cordon.translate(s * (RESEAUX.largeur / 2 + 0.08), 13.0, 0);
        geosNoir.push(cordon);
      }
      const mOr = new THREE.Mesh(garder(fusionner(geosOr)), matLaiton);
      mOr.name = 'epsilon-reseaux-tringle';
      const mNoir = new THREE.Mesh(garder(fusionner(geosNoir)), matMetal);
      mNoir.name = 'epsilon-reseaux-cordons';
      mOr.raycast = () => {};
      mNoir.raycast = () => {};
      pendu.add(mOr, mNoir);
      pendu.position.set(-6.2, 10, Z_PENDUS);
      groupe.add(pendu);
      reseaux = { pendu, mesh, mat, rangees: peint.rangees || [], lignes: lignesReseaux, survol: 0, actif: false };
    }
  }
  await ceder();

  // ============================================================================ 3 ter. triptyque des vidéos
  // Trois cadres dorés 16:9 suspendus en chaîne, à droite du visage : les miniatures de
  // contenu.videos, ou un emplacement vide « VIDÉO À VENIR » bien cadré en attendant.
  const triptyque = { pendu: new THREE.Group(), ecrans: [] };
  triptyque.pendu.name = 'epsilon-triptyque';
  {
    const canvasVide = essayer('écran vide', () => peindreEcranVide(police, haute ? 1024 : 640));
    const texVide = canvasVide ? garder(texCanvas(canvasVide, haute, 'epsilon-ecran-vide')) : null;
    const modeleMoulure = geometrieMoulure();
    const geoEcran = garder(new THREE.PlaneGeometry(ECRAN.l, ECRAN.h));
    const geosOr = [], geosNoir = [];
    for (let i = 0; i < 3; i++) {
      const yC = -(CADRE_H / 2 + i * (CADRE_H + ECRAN.ecart));
      const mo = modeleMoulure.clone();
      mo.translate(0, yC, 0);
      geosOr.push(mo);
      geosNoir.push(boite(CADRE_L - 0.05, CADRE_H - 0.05, 0.03, 0, yC, -0.045));
      if (i < 2) {
        const yH = yC - CADRE_H / 2 + 0.02, yB = yC - CADRE_H / 2 - ECRAN.ecart - 0.02;
        for (const x of [-0.95, 0.95]) geosOr.push(...chainette(x, yH, yB, 0.02, 4));
      }
      // écran : miniature (si elle charge) ou emplacement vide
      const v = videos[i] || {};
      const mini = texte(v.miniature);
      let tex = null, cadrage = new THREE.Vector4(0, 0, 1, 1), vide = 1;
      if (mini) {
        try { if (ctx.charger && ctx.charger.texture) tex = await ctx.charger.texture(mini, { srgb: true }); } catch (e) { tex = null; }
        if (tex && tex.image) { cadrage = cadrageCover(tex.image); vide = 0; }
        else { tex = null; console.info('[epsilon] miniature introuvable, emplacement vide ' + (i + 1) + ' : ' + mini); }
      }
      const uni = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
        uCadrage: { value: cadrage },
        uGain: { value: vide ? 0.72 : 0.9 },
        uSurvol: { value: 0 },
        uPhase: { value: i * 0.27 },
        uVide: { value: vide },
      }]);
      Object.assign(uni, { uImage: { value: tex || texVide }, uFlash: U.uFlash, uTemps: U.uTemps });
      const mat = garder(new THREE.ShaderMaterial({ uniforms: uni, vertexShader: ECRAN_VS, fragmentShader: ECRAN_FS, fog: true }));
      mat.customProgramCacheKey = () => 'epsilon-ecran-v1';
      mat.userData.oeuvre = true;
      mat.userData.gravure = false;
      const mesh = new THREE.Mesh(geoEcran, mat);
      mesh.name = 'epsilon-ecran-' + i;
      mesh.position.set(0, yC, 0);
      triptyque.pendu.add(mesh);
      // point d'ancrage de l'étiquette HTML (titre et « Regarder ↗ », au survol) : centre du cadre
      const ancre = new THREE.Object3D();
      ancre.position.set(0, yC, 0.12);
      triptyque.pendu.add(ancre);
      triptyque.ecrans.push({ i, mesh, uni, ancre, survol: 0, actif: false, lien: lienSur(v.lien), vide: !!vide });
    }
    modeleMoulure.dispose();
    // anneaux et cordons du cadre du haut
    for (const x of [-0.95, 0.95]) {
      const an = new THREE.TorusGeometry(0.05, 0.012, 6, 12);
      an.translate(x, 0.08, 0.02);
      geosOr.push(an);
      const cordon = new THREE.CylinderGeometry(0.012, 0.012, 26, 5, 1, true);
      cordon.translate(x, 13.13, 0.02);
      geosNoir.push(cordon);
    }
    const mOr = new THREE.Mesh(garder(fusionner(geosOr)), matLaiton);
    mOr.name = 'epsilon-triptyque-cadres';
    const mNoir = new THREE.Mesh(garder(fusionner(geosNoir)), matMetal);
    mNoir.name = 'epsilon-triptyque-fonds';
    mNoir.raycast = () => {};
    triptyque.pendu.add(mOr, mNoir);
    triptyque.pendu.position.set(5, 10, Z_PENDUS);
    groupe.add(triptyque.pendu);
  }
  await ceder();

  // ============================================================================ 4. caméra REC
  const tetes = teteCamera();
  garder(tetes.corps);
  garder(tetes.laiton);
  const camRec = new THREE.Group();
  camRec.name = 'epsilon-rec';
  camRec.position.set(REC.x, REC.y, REC.z);
  camRec.rotation.order = 'YXZ';
  const recCorps = new THREE.Mesh(tetes.corps, matMetal);
  const recLaiton = new THREE.Mesh(tetes.laiton, matLaiton);
  const rouge = new THREE.Color('#E10600');
  const matLed = garder(new THREE.MeshBasicMaterial({ color: rouge.clone().multiplyScalar(6) }));
  const geoLed = garder(new THREE.SphereGeometry(0.035, 12, 8));
  const led = new THREE.Mesh(geoLed, matLed);
  led.name = 'epsilon-rec-voyant';
  led.position.set(-0.07, 0.11, 0.212);
  camRec.add(recCorps, recLaiton, led);
  groupe.add(camRec);
  // trépied sur les marches 1 et 2, consoles de la tringle de la bannière : un seul maillage métal
  const attache = new THREE.Vector3(REC.x, REC.y - 0.33, REC.z);
  const metalStatique = [
    jambe(attache, new THREE.Vector3(REC.x - 0.36, yDessus(1), REC.z + 0.3), 0.016, 0.011),
    jambe(attache, new THREE.Vector3(REC.x + 0.36, yDessus(1), REC.z + 0.3), 0.016, 0.011),
    jambe(attache, new THREE.Vector3(REC.x + 0.02, yDessus(2), REC.z - 0.52), 0.016, 0.011),
  ];
  for (const s of [-1, 1]) metalStatique.push(boite(0.08, 0.12, 0.3, s * 5.5, BANNIERE.yTringle, BANNIERE.z - 0.14));
  const geoMetal = garder(fusionner(metalStatique));
  const metal = new THREE.Mesh(geoMetal, matMetal);
  metal.name = 'epsilon-metal';
  metal.receiveShadow = true;
  groupe.add(metal);

  // ============================================================================ 5. reflets géométriques
  let reflet = null;
  const aRefleter = [arcades, brises, camRec];
  if (haute) {
    aRefleter.push(murs, tapis, tringleOr, triptyque.pendu);
    if (reseaux) aRefleter.push(reseaux.pendu);
  }
  reflet = essayer('reflet', () => refletGeometrique(aRefleter, 0, { assombrir: 0.5 }));
  if (reflet && reflet.groupe) {
    reflet.groupe.traverse((o) => { o.raycast = () => {}; o.castShadow = false; o.receiveShadow = false; });
    groupe.add(reflet.groupe);
  }
  await ceder();

  // ============================================================================ 6. lumières votives
  const abonnes = parseNombre(contenu.chiffres && contenu.chiffres.youtubeAbonnes !== undefined ? contenu.chiffres.youtubeAbonnes : '');
  const avecCompteur = abonnes > 0;
  const N = avecCompteur ? Math.max(1, Math.min(30000, Math.round(abonnes))) : 400;
  const pv = positionsVotives(N, alea(7703));
  // Une flamme = UN triangle équilatéral circonscrit au disque unité (cercle inscrit de rayon 1) :
  // le fragment rejette déjà tout ce qui sort du disque, l'image est identique au quad, pour deux
  // fois moins de triangles (25,8 k par jeu au lieu de 51,6 k : budget « 25 k quads » de 3.5)
  const geoVotives = garder(new THREE.InstancedBufferGeometry());
  geoVotives.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 2, 0, -Math.sqrt(3), -1, 0, Math.sqrt(3), -1, 0]), 3));
  geoVotives.setIndex([0, 1, 2]);
  geoVotives.setAttribute('aPos', new THREE.InstancedBufferAttribute(pv.pos, 4));
  geoVotives.setAttribute('aAlea', new THREE.InstancedBufferAttribute(pv.alea, 4));
  geoVotives.instanceCount = N;
  geoVotives.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, -11), 42);
  const uVague = { value: avecCompteur ? 0 : 1 };
  const uDpr = { value: 1 };
  const uniVot = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    uReflet: { value: 0 },
    uIntensite: { value: 1.15 },   // la teinte doit survivre au tone mapping
    uCoulA: { value: new THREE.Color('#FFD7A0') },
    uCoulB: { value: new THREE.Color('#FFB25C') },
  }]);
  Object.assign(uniVot, { uVague, uDpr, uTemps: U.uTemps, uResolution: U.uResolution });
  // additif : l'ordre des faces est indifférent, une seule passe (sinon three dessine dos puis face)
  const optVot = {
    vertexShader: VOTIVE_VS, fragmentShader: VOTIVE_FS, fog: true, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true,
  };
  const matVotives = garder(new THREE.ShaderMaterial(Object.assign({ uniforms: uniVot }, optVot)));
  matVotives.customProgramCacheKey = () => 'epsilon-votives-v1';
  const votives = new THREE.Mesh(geoVotives, matVotives);
  votives.name = 'epsilon-votives';
  votives.frustumCulled = false;
  votives.renderOrder = 3;
  votives.raycast = () => {};
  votives.visible = false;          // coucher de soleil (23/11) : plus de lumières votives (détail de nuit)
  groupe.add(votives);
  let votivesReflet = null;
  if (haute) {
    const uniRef = Object.assign({}, uniVot, { uReflet: { value: 1 }, uIntensite: { value: 0.5 } });
    const matRef = garder(new THREE.ShaderMaterial(Object.assign({ uniforms: uniRef }, optVot)));
    matRef.customProgramCacheKey = () => 'epsilon-votives-v1';
    votivesReflet = new THREE.Mesh(geoVotives, matRef);
    votivesReflet.name = 'epsilon-votives-reflet';
    votivesReflet.frustumCulled = false;
    votivesReflet.renderOrder = 1;
    votivesReflet.raycast = () => {};
    votivesReflet.visible = false;
    groupe.add(votivesReflet);
  }
  await ceder();

  // ============================================================================ 7. le Trait (veine) et la sortie
  const trait = essayer('trait', () => creerTrait(ctx, {
    points: POINTS_TRAIT.map((p) => new THREE.Vector3(p[0], p[1], p[2])),
    anguleux: true,
    eclair: { niveaux: 3, amplitude: 0.15, segMin: 2, segMax: 5, plan: new THREE.Vector3(1, 0, 0) },
    rayon: [0.06, 0.17],
    etat: 'veine',
    etincelles: true,
    graine: 5,
  }));
  if (trait && trait.mesh) groupe.add(trait.mesh);
  const sortie = essayer('sortie', () => creerTrait(ctx, {
    points: POINTS_SORTIE.map((p) => new THREE.Vector3(p[0], p[1], p[2])),
    anguleux: true,
    eclair: { niveaux: haute ? 3 : 2, amplitude: 0.18, segMin: 3, segMax: 6 },   // basse : budget 3.5
    rayon: [0.05, 0.14],
    etat: 'air',
    etincelles: true,
    etincellesMax: haute ? 120 : 40,
    graine: 9,
  }));
  if (sortie && sortie.mesh) groupe.add(sortie.mesh);
  await ceder();

  // ============================================================================ 8. lumière, brume, poussières
  // rayons de soleil qui tombent des trous de la voûte (anciennes colonnes de lune)
  const dirLune = new THREE.Vector3(0.2, 1, 0.3).normalize();
  const geosCol = [];
  const pieds = haute ? [[-3, -6], [2.5, -14], [-1.5, -22], [4.6, -28.4]] : [[-3, -6], [2.5, -14], [-1.5, -22]];
  for (const [x, z] of pieds) {
    const Lc = 26 / dirLune.y;
    const g = new THREE.CylinderGeometry(1.3, 2.4, Lc, 24, 1, true);
    g.translate(0, Lc / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dirLune));
    g.translate(x, 0, z);
    geosCol.push(g);
  }
  const geoColonnes = garder(fusionner(geosCol));
  const uniLum = {
    uCouleur: { value: new THREE.Color('#FFD6A0') },
    uIntensite: { value: 0.05 },   // OMEGA : 0,1 délavait toute la nef (colonnes additives)
    uMode: { value: 0 },
    uSurvol: { value: 0 },
    uFlash: U.uFlash,
    uFlashCouleur: U.uFlashCouleur,
    uTemps: U.uTemps,
    uBruit2D: U.uBruit2D,
    uBruit3D: U.uBruit3D,
  };
  const optLum = {
    vertexShader: LUMIERE_VS, fragmentShader: LUMIERE_FS, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true, fog: false,
  };
  const matColonnes = garder(new THREE.ShaderMaterial(Object.assign({ uniforms: uniLum }, optLum)));
  matColonnes.customProgramCacheKey = () => 'epsilon-lumiere-v1';
  const colonnes = new THREE.Mesh(geoColonnes, matColonnes);
  colonnes.name = 'epsilon-colonnes-lune';
  colonnes.renderOrder = 4;
  colonnes.raycast = () => {};
  groupe.add(colonnes);

  const nappe = essayer('brume', () => brume(ctx, {
    nombre: haute ? 18 : 8, taille: [7, 12], y: [0.15, 0.8], opacite: 0.09,
    zone: { x: [-10, 10], z: [-30, 12] }, sol: 0, graine: 47,
  }));
  if (nappe && nappe.mesh) { nappe.mesh.renderOrder = 3; groupe.add(nappe.mesh); }
  const poussiere = essayer('poussiere', () => creerParticules(ctx, {
    nombre: haute ? 600 : 180, mode: 'flotte', boite: [19, 16, 46], centre: new THREE.Vector3(0, 8, -10),
    couleurs: ['#FFDDB0', '#FFF0D8'], taille: [1.2, 2.6], opacite: 0.22, additif: true, vitesse: 0.12,
    scintillement: 0.3, bokeh: { net: 10, force: 1 }, graine: 41,
  }));
  if (poussiere && poussiere.mesh) groupe.add(poussiere.mesh);
  const braises = essayer('braises', () => creerParticules(ctx, {
    nombre: haute ? 140 : 50, mode: 'monte', boite: [11, 12, 0.8], centre: new THREE.Vector3(0, 2.6, -33.1),
    couleurs: ['#FFE7A3', '#FFB21E'], taille: [1.5, 3.2], opacite: 0, additif: true, vitesse: 0.35,
    scintillement: 0.6, intensite: 2.2, graine: 43,
  }));
  if (braises && braises.mesh) groupe.add(braises.mesh);
  await ceder();

  // filet de sécurité : aucune normale nulle ou NaN dans les géométries construites ici
  for (const o of jetables) { if (o && o.isBufferGeometry) assainirNormales(o); }

  // ============================================================================ 11. interactions
  let survolRelief = false, survolRec = false;
  const cibleUv = new THREE.Vector2(-10, -10);
  const balayage = { actif: false, t: 0, duree: 0.8, sens: 1, force: 1 };
  let embrase = 0;
  const dirRasanteG = new THREE.Vector3(-0.92, 0.26, 0.28).normalize();
  const dirRasanteD = new THREE.Vector3(0.9, 0.3, 0.3).normalize();
  const pointRelief = new THREE.Vector3();

  const geoProxyRelief = garder(new THREE.PlaneGeometry(RELIEF.taille, RELIEF.taille));
  const matProxy = garder(new THREE.MeshBasicMaterial({ visible: false }));
  const proxyRelief = new THREE.Mesh(geoProxyRelief, matProxy);
  proxyRelief.name = 'epsilon-relief-proxy';
  proxyRelief.position.set(0, RELIEF.y, RELIEF.z + 0.25);
  groupe.add(proxyRelief);
  const geoProxyRec = garder(new THREE.BoxGeometry(0.9, 1.3, 0.9));
  const proxyRec = new THREE.Mesh(geoProxyRec, matProxy);
  proxyRec.name = 'epsilon-rec-proxy';
  proxyRec.position.set(REC.x, 0.75, REC.z);
  groupe.add(proxyRec);

  function frapperRelief(pointLocal, direction, sens) {
    pointRelief.copy(pointLocal).add(origine);
    let ok = false;
    try {
      if (ctx.eclairs && typeof ctx.eclairs.frapper === 'function') {
        ok = !!ctx.eclairs.frapper({ point: pointRelief, proche: true, rasant: true, direction });
      }
    } catch (e) { ok = false; }
    const attenue = !!(ctx.eclairs && ctx.eclairs.attenue);
    balayage.actif = true;
    balayage.t = 0;
    balayage.sens = sens;
    balayage.duree = ctx.reduit ? 1.4 : 0.8;
    balayage.force = (ok ? 1 : 0.45) * (attenue ? 0.5 : 1);
    embrase = 1;
  }

  if (typeof ctx.interactif === 'function') {
    retraits.push(ctx.interactif(proxyRelief, {
      libelle: 'FOUDRE',
      survol(actif, hit) {
        survolRelief = !!actif;
        if (actif && hit && hit.uv) cibleUv.copy(hit.uv);
      },
      clic(hit) {
        const p = hit && hit.point ? new THREE.Vector3().copy(hit.point).sub(origine) : new THREE.Vector3(0, RELIEF.y, RELIEF.z + 0.3);
        frapperRelief(p, dirRasanteG, 1);
      },
    }));
    retraits.push(ctx.interactif(proxyRec, {
      libelle: 'REC',
      survol(actif) { survolRec = !!actif; },
    }));
    // bannière des réseaux : un clic ouvre la plateforme visée (seulement si son lien est renseigné)
    if (reseaux && reseaux.lignes.some((l) => l.lien)) {
      retraits.push(ctx.interactif(reseaux.mesh, {
        libelle: 'VOIR',
        survol(actif) { reseaux.actif = !!actif; },
        clic(hit) {
          const v = hit && hit.uv ? hit.uv.y : -1;
          const r = reseaux.rangees.find((x) => v >= x.v0 && v <= x.v1);
          const l = r ? reseaux.lignes.find((x) => x.cle === r.cle) : null;
          if (l && l.lien) ouvrir(l.lien);
        },
      }));
    }
    // écrans du triptyque : « REGARDER » quand la vidéo a un lien
    for (const e of triptyque.ecrans) {
      if (!e.lien) continue;
      retraits.push(ctx.interactif(e.mesh, {
        libelle: 'REGARDER',
        survol(actif) {
          e.actif = !!actif;
          if (actif) jouer('choeur-note', { i: e.i });
        },
        clic() { ouvrir(e.lien); },
      }));
    }
  }

  // ============================================================================ 11 bis. disposition selon l'écran
  // Les pièces suspendues doivent tenir dans le cadre de la STATION (p = 0,55) sans recouvrir le
  // texte HTML : on projette les zones libres de l'écran sur leur plan (z = −14,8) avec une
  // caméra qui reproduit celle du moteur (fov, compensation portrait, décalage de cadre §6.5).
  // Paysage : réseaux à gauche du visage, triptyque à droite. Portrait : réseaux au-dessus de la
  // bannière ALPHA, triptyque replié (pas de place : le HTML liste alors les vidéos).
  const planStation = plans.find((q) => Math.abs(q.p - meta.stations[0]) < 1e-6) || plans[2];
  const camStation = new THREE.PerspectiveCamera(planStation.fov, 1, 0.1, 400);
  const _ndc = new THREE.Vector3(), _dirS = new THREE.Vector3(), _pS = new THREE.Vector3(), _qS = new THREE.Vector3();
  const dispo = { cle: '', t: 0, verifie: false, sig: '', tSig: 0 };
  let recLibre = true;   // voyant REC hors des blocs HTML : son étiquette peut s'afficher
  const cibles = {
    reseaux: { x: -6.2, y: 10, s: 1, visible: !!reseaux },
    triptyque: { x: 5, y: 10, s: 1, visible: true },
  };

  // Cadrage corrigé de la station (calculerCadrage) : k = recul optique (tangente du demi-champ × k),
  // tangage = visée abaissée (rad), dec = décalage de cadre. Appliqué par poseCamera() et par la
  // disposition (même caméra), avec le poids poidsStation(p).
  const cadrage = { k: 1, tangage: 0, dec: meta.decalageCadre, mode: 'neutre' };
  const _cS = new THREE.Vector3();
  function reglerCamStation(aspect, W, H, cad) {
    const P = planStation.position, C = planStation.cible;
    camStation.position.set(P[0], P[1], P[2]);
    camStation.up.set(0, 1, 0);
    _cS.set(C[0], C[1], C[2]);
    if (cad && cad.tangage) inclinerCible(camStation.position, _cS, cad.tangage);
    camStation.lookAt(_cS);
    let fov = planStation.fov;
    if (cad && cad.k !== 1) fov = (2 * Math.atan(Math.tan((fov * DEG) / 2) * cad.k)) / DEG;
    if (aspect < 1) fov = Math.min(60, (2 * Math.atan(Math.tan((fov * DEG) / 2) * Math.sqrt(1.6 / aspect))) / DEG);
    camStation.fov = fov;
    camStation.aspect = aspect;
    const dec = cad ? cad.dec : meta.decalageCadre;
    if (aspect >= 1.2) camStation.setViewOffset(W, H, -dec * W, 0, W, H);
    else camStation.clearViewOffset();
    camStation.updateProjectionMatrix();
    camStation.updateMatrixWorld(true);
  }
  // fraction d'écran (0..1, origine en haut à gauche) → point du plan z = zP (repère local)
  function surPlan(fx, fy, zP, out) {
    _ndc.set(fx * 2 - 1, 1 - fy * 2, 0.5).unproject(camStation);
    _dirS.copy(_ndc).sub(camStation.position);
    const t = Math.abs(_dirS.z) > 1e-6 ? (zP - camStation.position.z) / _dirS.z : 0;
    return out.copy(camStation.position).addScaledVector(_dirS, t);
  }
  // point local → fraction d'écran
  function versEcran(x, y, z) {
    _qS.set(x, y, z).project(camStation);
    return { x: (_qS.x + 1) / 2, y: (1 - _qS.y) / 2 };
  }
  // rectangle d'un élément HTML (contrat §6.2) en fractions d'écran ; null s'il est absent ou vide
  function rectHtml(sel, W, H) {
    try {
      if (typeof document === 'undefined') return null;
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      if (!(r.width > 20 && r.height > 20)) return null;
      return { g: r.left / W, d: r.right / W, h: r.top / H, b: r.bottom / H };
    } catch (e) { return null; }
  }
  // case un élément (l0 × h0 à l'échelle 1, accroché par le haut au centre) dans la zone
  // d'écran [fx0, fx1] × [fy0, fy1] ; null si son échelle tombe sous sMin. cote : −1 calé à
  // gauche de la zone, +1 à droite, 0 centré (on cale contre le visage : composition serrée)
  function caser(fx0, fx1, fy0, fy1, l0, h0, sMin, sMax, cote = 0) {
    if (!(fx1 > fx0 && fy1 > fy0)) return null;
    const fxM = (fx0 + fx1) / 2, fyM = (fy0 + fy1) / 2;
    const xG = surPlan(fx0, fyM, Z_PENDUS, _pS).x;
    const xD = surPlan(fx1, fyM, Z_PENDUS, _pS).x;
    const yH = surPlan(fxM, fy0, Z_PENDUS, _pS).y;
    const yB = surPlan(fxM, fy1, Z_PENDUS, _pS).y;
    const L = xD - xG, Hz = yH - yB;
    if (!(L > 0 && Hz > 0)) return null;
    const s = Math.min(sMax, L / l0, Hz / h0);
    if (!(s >= sMin)) return null;
    const demi = (l0 * s) / 2;
    const x = cote < 0 ? xG + demi : (cote > 0 ? xD - demi : (xG + xD) / 2);
    return { x, y: (yH + yB) / 2 + (h0 * s) / 2, s };
  }
  // Encre des lettres du libellé et du grand titre (px, une boîte par caractère) : boîte de la
  // lettre (Range), haut et bas de l'encre réelle (measureText : accents compris), contour noir du
  // titre (0,13 em centré sur le tracé). Les translations des animations d'entrée sont retirées :
  // on mesure la mise en page posée, même avant la révélation. [] si le bloc est absent.
  let _ctxEncre = null;
  // empreinte de la mise en page du bloc (valeurs de mise en page, insensibles aux animations)
  function signatureBloc() {
    try {
      if (typeof document === 'undefined') return '';
      const b = document.querySelector('#contenu [data-chapitre="epsilon"] .bloc');
      const t = b && b.querySelector('.titre');
      return b && t ? [b.offsetLeft, b.offsetTop, b.offsetWidth, b.offsetHeight, t.offsetTop, t.offsetWidth, t.offsetHeight].join(',') : '';
    } catch (e) { return ''; }
  }
  function encreTitre() {
    const out = [];
    try {
      if (typeof document === 'undefined') return out;
      const sec = document.querySelector('#contenu [data-chapitre="epsilon"]');
      if (!sec) return out;
      if (!_ctxEncre) _ctxEncre = document.createElement('canvas').getContext('2d');
      const rg = document.createRange();
      const decalageDe = (n, borne) => {
        let dx = 0, dy = 0;
        for (let el = n.parentElement; el && el !== borne; el = el.parentElement) {
          const tr = getComputedStyle(el).transform;
          if (tr && tr !== 'none' && typeof DOMMatrixReadOnly === 'function') {
            const m = new DOMMatrixReadOnly(tr);
            dx += m.m41; dy += m.m42;
          }
        }
        return { dx, dy };
      };
      for (const el of sec.querySelectorAll('.bloc > .libelle, .bloc > .titre')) {
        const cs = getComputedStyle(el);
        if (cs.display === 'none') continue;
        const fs = parseFloat(cs.fontSize) || 16;
        const bord = el.classList.contains('titre') ? 0.07 * fs : 1;
        if (_ctxEncre) _ctxEncre.font = `${cs.fontStyle} ${cs.fontWeight} ${fs}px ${cs.fontFamily}`;
        const parcours = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let n = parcours.nextNode(); n; n = parcours.nextNode()) {
          const s = n.textContent || '';
          if (!s.trim()) continue;
          const d = decalageDe(n, sec);
          for (let i = 0; i < s.length; i++) {
            if (!s[i].trim()) continue;
            rg.setStart(n, i);
            rg.setEnd(n, i + 1);
            const r = rg.getBoundingClientRect();
            if (!(r.width > 0 && r.height > 0)) continue;
            let haut = r.top, bas = r.bottom;
            const m = _ctxEncre ? _ctxEncre.measureText(s[i].toUpperCase()) : null;
            if (m && m.fontBoundingBoxAscent > 0 && Number.isFinite(m.actualBoundingBoxAscent)) {
              const ligne = r.top + m.fontBoundingBoxAscent;
              haut = ligne - m.actualBoundingBoxAscent;
              bas = ligne + Math.max(0, m.actualBoundingBoxDescent || 0);
            }
            out.push({ l: r.left - d.dx - bord, r: r.right - d.dx + bord, t: haut - d.dy - bord, b: bas - d.dy + bord });
          }
        }
      }
    } catch (e) { return []; }
    return out;
  }
  // Cadrage de la station (paysage seulement) : si l'encre du titre passe à moins de CADRAGE_ECART px
  // de la tablette du visage (cadre mouluré compris), on cherche le plus petit recul optique k qui
  // dégage le titre, de deux façons :
  //  - « haut » : la visée s'abaisse (tangage), la tablette passe au-dessus du titre ; la bannière
  //    ALPHA doit rester sous le bandeau du haut ;
  //  - « cote » : le décalage de cadre augmente, la tablette passe à droite du titre ; le triptyque
  //    doit tenir entre elle et le rail à l'échelle CADRAGE_S_TRIPTYQUE au moins.
  // La plus légère l'emporte (« haut » à égalité : la composition latérale ne bouge pas).
  function calculerCadrage(W, H) {
    cadrage.k = 1; cadrage.tangage = 0; cadrage.dec = meta.decalageCadre; cadrage.mode = 'neutre';
    const aspect = W / H;
    if (aspect < 1.2) return;
    const lettres = encreTitre();
    if (!lettres.length) return;
    reglerCamStation(aspect, W, H, cadrage);
    const px = (x, y, z) => { const e = versEcran(x, y, z); return { x: e.x * W, y: e.y * H }; };
    // tablette : cadre mouluré (± 6,42 m), du dessus de l'autel (2,7 m) au haut du cadre (15,42 m)
    const bg = px(-6.42, 2.7, -33.46), bd = px(6.42, 2.7, -33.46);
    const hg = px(-6.42, 15.42, -33.46), hd = px(6.42, 15.42, -33.46);
    const T0 = { l: Math.min(bg.x, hg.x), r: Math.max(bd.x, hd.x), t: Math.min(hg.y, hd.y), b: Math.max(bg.y, bd.y) };
    const yBanniere0 = px(0, BANNIERE.yTringle + 0.12, BANNIERE.z).y;
    const mPendus = Math.abs(px(6, 9, Z_PENDUS).x - px(5, 9, Z_PENDUS).x);   // px par mètre au plan du triptyque
    const cx = W / 2 + meta.decalageCadre * W, cy = H / 2;
    const E = CADRAGE_ECART;
    const zoom = (k) => ({ l: cx + (T0.l - cx) / k, r: cx + (T0.r - cx) / k, t: cy + (T0.t - cy) / k, b: cy + (T0.b - cy) / k });
    if (!lettres.some((q) => q.r + E > T0.l && q.l - E < T0.r && q.b + E > T0.t && q.t - E < T0.b)) return;
    const hautMin = Math.min(0.16, Math.max(0.06, 76 / H)) * H + 2;    // sous le chrome du haut
    const railG = W >= 768 ? W - 190 : 0.97 * W;
    let solH = null, solC = null;
    for (let i = 0; i <= Math.round((CADRAGE_K_MAX - 1) / 0.005) && !(solH && solC); i++) {
      const k = 1 + i * 0.005;
      const T = zoom(k);
      if (!solH) {
        let yMax = Infinity;
        for (const q of lettres) if (q.r + E > T.l && q.l - E < T.r) yMax = Math.min(yMax, q.t - E);
        const v = Math.max(0, T.b - yMax);
        if (cy + (yBanniere0 - cy) / k - v >= hautMin) solH = { k, v, b: T.b };
      }
      if (!solC) {
        let xMin = -Infinity;
        for (const q of lettres) if (q.b + E > T.t && q.t - E < T.b) xMin = Math.max(xMin, q.r + E);
        const dx = Math.max(0, xMin - T.l);
        const dec = meta.decalageCadre + dx / W;
        if (dec <= CADRAGE_DEC_MAX && T.r + dx + 0.015 * W + (CADRE_L * CADRAGE_S_TRIPTYQUE * mPendus) / k <= railG) solC = { k, dec };
      }
    }
    if (!solH && !solC) {
      // aucune ne suffit (fenêtre très étroite) : le plus haut possible au recul maximal
      const k = CADRAGE_K_MAX, T = zoom(k);
      solH = { k, v: Math.max(0, cy + (yBanniere0 - cy) / k - hautMin), b: T.b };
    }
    if (solH && (!solC || solH.k <= solC.k + 0.02)) {
      cadrage.k = solH.k;
      cadrage.mode = 'haut';
      if (solH.v > 0.5) {
        // tangage qui monte le bas de la tablette de v px (exact sur l'axe vertical), puis deux
        // retouches sur la projection réelle (le coin est hors axe)
        const f = (H / 2) / (Math.tan((planStation.fov * DEG) / 2) * solH.k);
        const cible = solH.b - solH.v;
        cadrage.tangage = Math.atan((solH.b - cy) / f) - Math.atan((cible - cy) / f);
        for (let j = 0; j < 2; j++) {
          reglerCamStation(aspect, W, H, cadrage);
          const bas = Math.max(px(-6.42, 2.7, -33.46).y, px(6.42, 2.7, -33.46).y);
          cadrage.tangage += Math.atan((bas - cy) / f) - Math.atan((cible - cy) / f);
        }
        cadrage.tangage = clamp(cadrage.tangage, 0, 0.12);
      }
    } else {
      cadrage.k = solC.k;
      cadrage.dec = solC.dec;
      cadrage.mode = 'cote';
    }
  }
  function calculerDisposition() {
    const W = Math.max(1, (typeof window !== 'undefined' && window.innerWidth) || 1440);
    const H = Math.max(1, (typeof window !== 'undefined' && window.innerHeight) || 900);
    dispo.sig = signatureBloc();
    try { calculerCadrage(W, H); } catch (e) { cadrage.k = 1; cadrage.tangage = 0; cadrage.dec = meta.decalageCadre; cadrage.mode = 'neutre'; }
    reglerCamStation(W / H, W, H, cadrage);
    // bords de la tablette (cadre mouluré compris : les pièces suspendues ne le touchent plus), puis
    // du visage proprement dit (la marge fondue peut être recouverte si l'écran est étroit, en 4:3)
    const rg = versEcran(-RELIEF.taille / 2 - 0.42, RELIEF.y, RELIEF.z);
    const rd = versEcran(RELIEF.taille / 2 + 0.42, RELIEF.y, RELIEF.z);
    const vg = versEcran(-RELIEF.taille * 0.37, RELIEF.y, RELIEF.z);
    const vd = versEcran(RELIEF.taille * 0.37, RELIEF.y, RELIEF.z);
    const haut = Math.min(0.16, Math.max(0.06, 76 / H));            // sous le chrome du haut
    const bloc = rectHtml('#contenu [data-chapitre="epsilon"] .bloc', W, H);
    const droite = rectHtml('#contenu [data-chapitre="epsilon"] .droite', W, H);
    const railG = W >= 768 ? 1 - 190 / W : 0.97;                      // libellés du rail des chapitres
    const portrait = W / H < 1;
    if (reseaux) {
      const basG = Math.min(0.62, bloc ? bloc.h - 0.025 : 0.47);
      const lR = RESEAUX.largeur, hR = RESEAUX.hauteur + 0.06;
      let c = portrait ? null : (caser(0.03, rg.x - 0.015, haut, basG, lR, hR, 0.62, 1.15, 1)
        || caser(0.03, vg.x - 0.01, haut, basG, lR, hR, 0.62, 1.15, 1));
      if (!c) {
        // portrait (ou paysage trop étroit) : centrée au-dessus de la bannière ALPHA
        const hautBanniere = versEcran(0, BANNIERE.yTringle + 0.1, BANNIERE.z).y;
        c = caser(0.05, 0.95, haut, hautBanniere - 0.015, lR, hR, 0.45, 1.0);
      }
      cibles.reseaux.visible = !!c;
      if (c) Object.assign(cibles.reseaux, c);
    }
    // triptyque : à droite du visage, avant le rail, au-dessus des blocs HTML qui passent dessous.
    // En portrait : contre le bord droit (sans toucher au visage), sous la bannière des réseaux,
    // ou replié s'il n'y a pas la place (le HTML liste alors les vidéos).
    let basD = 0.8;
    if (droite && droite.d > vd.x) basD = Math.min(basD, droite.h - 0.03);
    if (bloc && bloc.d > vd.x) basD = Math.min(basD, bloc.h - 0.02);
    const fxD = Math.min(railG, 0.97), hT = TRIPTYQUE.hauteur + 0.12;
    let hautD = haut;
    if (portrait && reseaux && cibles.reseaux.visible) {
      const r = cibles.reseaux;
      hautD = Math.max(haut, versEcran(r.x, r.y - (RESEAUX.hauteur + 0.06) * r.s, Z_PENDUS).y + 0.02);
    }
    // la bannière ALPHA déborde du relief (14,4 m contre 12) : le triptyque reste sous son bord bas
    // dès que sa colonne croise la bannière (portrait surtout : sinon il en masque le bout droit)
    const finBanniere = versEcran(BANNIERE.largeur / 2 + 0.5, BANNIERE.yTringle, BANNIERE.z).x;
    const sousBanniere = versEcran(0, BANNIERE.yTringle - 0.05 - BANNIERE.hauteur, BANNIERE.z).y + 0.012;
    const colonne = (fx0) => (finBanniere > fx0 ? Math.max(hautD, sousBanniere) : hautD);
    const c = (portrait ? null : caser(rd.x + 0.015, fxD, colonne(rd.x + 0.015), basD, CADRE_L, hT, 0.62, 1.1, -1))
      || caser(vd.x + 0.01, fxD, colonne(vd.x + 0.01), basD, CADRE_L, hT, 0.62, 1.1, portrait ? 1 : -1);
    cibles.triptyque.visible = !!c;
    if (c) Object.assign(cibles.triptyque, c);
    // l'étiquette « REC » se retire quand le voyant passe sous un bloc de texte HTML (portrait)
    const rec = versEcran(REC.x, REC.y + 0.11, REC.z);
    const sous = (r) => !!r && rec.x > r.g - 0.02 && rec.x < r.d + 0.1 && rec.y > r.h - 0.03 && rec.y < r.b + 0.03;
    recLibre = !sous(bloc) && !sous(droite);
  }
  function placer(pendu, c, k) {
    pendu.visible = c.visible;
    pendu.position.x += (c.x - pendu.position.x) * k;
    pendu.position.y += (c.y - pendu.position.y) * k;
    pendu.position.z = Z_PENDUS;
    pendu.scale.setScalar(pendu.scale.x + (c.s - pendu.scale.x) * k);
  }
  function appliquerDisposition(dt, instantane) {
    const k = instantane ? 1 : 1 - Math.exp(-5 * Math.max(0, dt));
    if (reseaux) placer(reseaux.pendu, cibles.reseaux, k);
    const avant = triptyque.pendu.visible;
    placer(triptyque.pendu, cibles.triptyque, k);
    if (avant !== triptyque.pendu.visible) poserAncresEcrans();
    if (recLibre !== ancresPosees.has('epsilon-rec') && actifRec) poserAncreRec();
  }
  // étiquette « REC » : posée seulement quand le voyant est libre (et le chapitre actif)
  let actifRec = false;
  function poserAncreRec() {
    try {
      if (recLibre) {
        if (typeof ui.ancre === 'function') { ui.ancre('epsilon-rec', led); ancresPosees.add('epsilon-rec'); }
      } else if (ancresPosees.has('epsilon-rec') && typeof ui.retirerAncre === 'function') {
        ui.retirerAncre('epsilon-rec');
        ancresPosees.delete('epsilon-rec');
      }
    } catch (e) { /* interface absente */ }
  }
  function poserAncresEcrans() {
    for (const e of triptyque.ecrans) {
      const id = 'epsilon-vitrail-' + e.i;
      try {
        if (triptyque.pendu.visible) {
          if (typeof ui.ancre === 'function') { ui.ancre(id, e.ancre); ancresPosees.add(id); }
        } else if (ancresPosees.has(id) && typeof ui.retirerAncre === 'function') {
          ui.retirerAncre(id);
          ancresPosees.delete(id);
        }
      } catch (err) { /* interface absente */ }
    }
  }
  try { calculerDisposition(); appliquerDisposition(0, true); } catch (e) { console.warn('[epsilon] disposition', e); }

  // ============================================================================ 12. ambiance (6.6.3)
  const ambiance = {
    brouillard: { couleur: '#C99272', densite: 0.009 },
    // valeurs de la fiche 3.5 : un remplissage plus fort aplatit la nef (le spot rasant porte le visage)
    hemi: { ciel: '#B4C2E0', sol: '#6E4C3C', intensite: 0.9 },
    lune: { couleur: '#FFC48A', intensite: 1.8, direction: [0.3, 0.2, 0.93] },   // soleil couchant par le portail ouest
    // or[0] : au-dessus des marches, assez haut pour ne pas brûler les contremarches ;
    // or[1] : suit d'abord la pointe du Trait sous la surface, puis rejoint la nef (update)
    or: [
      { position: OR0_POS.slice(), suitTrait: false, couleur: '#FFB25C', intensite: 150, distance: 26 },
      { position: OR1_NEF.slice(), suitTrait: false, couleur: '#FFB25C', intensite: 120, distance: 26 },
    ],
    spot: { intensite: SPOT_I, couleur: '#EDE6DA', position: SPOT_POS.slice(), cible: [0, RELIEF.y, RELIEF.z], angle: 24, penombre: 0.7, distance: 42 },
    ciel: { visible: true, lueurInterne: 0.05 },
    pluie: { mode: 'off', intensite: 0, vent: 5, vitesse: 18 },
    // force et voile réduits : à pleine force, le flash (lumière, brouillard bleui, voile, papier de la
    // gravure) blanchissait toute la nef (luminance 0,53 au pic) ; la frappe rasante du relief garde
    // son éclat grâce à la lame du spot (majSpot), indépendante de la force
    eclairs: { actifs: true, intervalle: [10, 16], azimut: [[-90, -70], [70, 90]], distance: [150, 450], clic: true, sousEau: false, force: 0.45, voile: 0.35 },
    ombre: { centre: [0, 8, -17], taille: 52 },
    parallaxe: 0.8,
    decalageCadre: meta.decalageCadre,
    post: {
      exposition: 0.95, bloom: { force: 0.6, rayon: 0.5, seuil: 0.92 }, contraste: 1.1, saturation: 1.1,
      vignette: 0.3, grain: 0.015, hachures: 0.02,
    },
    son: { accord: 'Am', pluie: 0, vent: 0.3, passeBas: 18000, reverb: 'cathedrale', couches: { bulles: false, sonar: false, choeur: true } },
  };

  // ============================================================================ 13. animation
  const rig = ctx.rig || null;
  const camera = ctx.camera || null;
  const coulSpot = new THREE.Color('#EDE6DA');
  const coulFoudre = new THREE.Color('#DDF3FF');
  const coulBougie = new THREE.Color('#FFB25C');
  const coulOr = new THREE.Color('#FFB21E');
  const coulVeine = new THREE.Color('#FF8A2A');
  const posNef = new THREE.Vector3(OR1_NEF[0], OR1_NEF[1], OR1_NEF[2]);
  const spotPos = new THREE.Vector3(SPOT_POS[0], SPOT_POS[1], SPOT_POS[2]);
  const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _o = new THREE.Vector3(), _d = new THREE.Vector3();
  let derniereVague = -1, densite = 0, tSon = 0, uTPrec = 0;
  let frappeAuto = false, premiere = true;

  function poserAncres() {
    if (typeof ui.ancre !== 'function') return;
    actifRec = true;
    poserAncreRec();
    // les cadres du triptyque reprennent les ancres des anciens vitraux (epsilon-vitrail-0 à 2)
    poserAncresEcrans();
  }

  function majSpot(t, dt) {
    if (!rig || !rig.spot) return;
    // balayage lent de ±40° en 9 s (aller-retour sinusoïdal), en tangage autour du spot : la
    // bande de lumière rasante monte et descend sur le visage, qui se lit ligne par ligne
    let a = 40 * DEG * Math.sin((TAU * t) / 9);
    let I = SPOT_I * (1 + 0.12 * uRelief.uHalo.value);
    let teinte = 0;
    if (balayage.actif) {
      balayage.t += dt;
      const x = clamp(balayage.t / balayage.duree, 0, 1);
      const env = Math.sin(Math.PI * x);
      a = (-48 + 96 * easeInOut(x)) * DEG * balayage.sens;
      I += 1300 * env * balayage.force;   // l'éclair du rig éclaire déjà : la lame rasante reste lisible
      teinte = env * 0.7 * balayage.force;
      if (x >= 1) balayage.actif = false;
    }
    // cible sur le plan du relief : y = 9 ± 6,6 m (le relief couvre 3 à 15 m)
    _d.set(9, clamp(Math.tan(a), -1.1, 1.1) * 6.0, -2.6);
    _v.copy(spotPos).add(_d).add(origine);
    rig.spot.target.position.copy(_v);
    rig.spot.target.updateMatrixWorld();
    rig.spot.intensity = I;
    rig.spot.color.copy(coulSpot).lerp(coulFoudre, teinte);
  }

  function majOrs(t, p, uT, vague, eS) {
    if (!rig || !rig.or) return;
    const fl = 1 + 0.05 * Math.sin(t * 7.3) + 0.04 * Math.sin(t * 11.9 + 1.3);
    const L0 = rig.or[0], L1 = rig.or[1];
    if (L0) {
      L0.intensity = (40 + 70 * smoothstep(0, 0.3, vague) + 35 * eS + 60 * embrase) * fl;
      L0.color.copy(coulBougie).lerp(coulOr, eS * 0.5);
    }
    if (L1) {
      // suit la pointe du Trait SOUS la surface (le fond et les socles s'éclairent, sans tache
      // spéculaire sur l'eau), puis rejoint la nef quand les bougies s'allument
      // fondu croisé plutôt qu'un trajet : une lumière qui traverserait la surface allumerait
      // une traînée spéculaire sans source visible sur l'eau
      const k = smoothstep(0.38, 0.55, p);
      const fl2 = 1 + 0.06 * Math.sin(t * 6.1 + 2.0) + 0.03 * Math.sin(t * 13.7);
      if (k < 0.5) {
        if (trait) trait.pointe(_w); else _w.set(0, -0.25, -12);
        _w.y = -0.1;
        L1.position.copy(_w).add(origine);
        L1.intensity = 70 * smoothstep(0, 0.03, uT) * (1 - 2 * k);
        L1.color.copy(coulVeine);
      } else {
        L1.position.copy(posNef).add(origine);
        L1.intensity = (20 + 55 * smoothstep(0.25, 0.65, vague)) * fl2 * (2 * k - 1);
        L1.color.copy(coulBougie);
      }
    }
  }

  function majHalo(etat, dt) {
    const s = etat && etat.souris;
    if (survolRelief && s && s.rayon && s.rayon.direction) {
      // intersection du rayon avec le plan du relief (repère local)
      _o.copy(s.rayon.origin).sub(origine);
      const dz = s.rayon.direction.z;
      if (Math.abs(dz) > 1e-5) {
        const tt = (RELIEF.z + 0.25 - _o.z) / dz;
        if (tt > 0) {
          const x = _o.x + s.rayon.direction.x * tt;
          const y = _o.y + s.rayon.direction.y * tt;
          cibleUv.set((x + RELIEF.taille / 2) / RELIEF.taille, (y - RELIEF.y + RELIEF.taille / 2) / RELIEF.taille);
        }
      }
    }
    const cur = uRelief.uCurseurUv.value;
    if (cur.x < -5) cur.copy(cibleUv);
    else {
      cur.x = damp(cur.x, cibleUv.x, 16, dt);
      cur.y = damp(cur.y, cibleUv.y, 16, dt);
    }
    uRelief.uHalo.value = damp(uRelief.uHalo.value, survolRelief ? 1 : 0, 7, dt);
  }

  function majRec(t, dt) {
    const f = survolRec ? 4 : 1;
    const k = 0.12 + 0.88 * smoothstep(-0.2, 0.2, Math.sin(TAU * f * t));
    matLed.color.copy(rouge).multiplyScalar(6 * k);
    if (camera) {
      // la caméra REC suit le spectateur (lacet et tangage limités)
      _v.copy(camera.position).sub(origine);
      const dx = _v.x - REC.x, dz = _v.z - REC.z, dy = _v.y - REC.y;
      const lacet = clamp(Math.atan2(dx, dz), -0.7, 0.7);
      const tangage = clamp(-Math.atan2(dy, Math.max(0.5, Math.hypot(dx, dz))), -0.25, 0.25);
      camRec.rotation.y = damp(camRec.rotation.y, lacet, 2.5, dt);
      camRec.rotation.x = damp(camRec.rotation.x, tangage, 2.5, dt);
    }
  }

  function majVague(vague, dt) {
    uVague.value = vague;
    if (!avecCompteur) return;
    if (derniereVague < 0 || Math.abs(vague - derniereVague) > 1e-4) {
      try { if (typeof ui.compteur === 'function') ui.compteur('epsilon-lumieres', vague); } catch (e) { /* interface absente */ }
    }
    const vit = dt > 0 && derniereVague >= 0 ? Math.abs(vague - derniereVague) / dt : 0;
    densite = damp(densite, clamp(vit * 3, 0, 1), 4, dt);
    derniereVague = vague;
    tSon -= dt;
    if (tSon <= 0) {
      tSon = 0.1;
      const d = Math.max(densite, vague > 0.01 && vague < 0.99 ? 0.08 : 0);
      try {
        if (typeof son.vague === 'function') son.vague(d);
        else jouer('vague', { densite: d });
      } catch (e) { /* son absent */ }
    }
  }

  // Caméra (6.5, variante camera(p, out, etat)) : les plans exportés, échantillonnés exactement comme
  // preparerPlans du moteur (Catmull-Rom centripète paramétrée par PCHIP sur p), plus le cadrage
  // corrigé de la station (recul optique et tangage) pondéré par poidsStation(p).
  const courbesCam = (() => {
    const tri = plans.slice().sort((a, b) => a.p - b.p);
    const ps = tri.map((x) => x.p), n = tri.length;
    const v3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
    return {
      pos: new THREE.CatmullRomCurve3(tri.map((x) => v3(x.position)), false, 'centripetal'),
      cib: new THREE.CatmullRomCurve3(tri.map((x) => v3(x.cible)), false, 'centripetal'),
      versT: pchip(ps, tri.map((_, k) => k / (n - 1))),
      fov: pchip(ps, tri.map((x) => x.fov)),
    };
  })();
  function poseCamera(p, out) {
    if (!out) return;
    if (!(out.position && out.position.isVector3)) out.position = new THREE.Vector3();
    if (!(out.cible && out.cible.isVector3)) out.cible = new THREE.Vector3();
    const pp = clamp(Number.isFinite(+p) ? +p : 0, 0, 1);
    const t = clamp(courbesCam.versT(pp), 0, 1);
    courbesCam.pos.getPoint(t, out.position);
    courbesCam.cib.getPoint(t, out.cible);
    let fov = courbesCam.fov(pp);
    const w = poidsStation(pp);
    if (w > 0) {
      const k = 1 + (cadrage.k - 1) * w;
      if (k !== 1) fov = (2 * Math.atan(Math.tan((fov * DEG) / 2) * k)) / DEG;
      if (cadrage.tangage) inclinerCible(out.position, out.cible, cadrage.tangage * w);
    }
    out.fov = fov;
    out.roulis = 0;
  }

  function update(etat) {
    if (!etat) return;
    const dt = Math.max(0, Math.min(0.05, +etat.dt || 0));
    const t = Number.isFinite(etat.t) ? etat.t : (U.uTemps ? U.uTemps.value : 0);
    const p = clamp(+etat.p || 0, 0, 1);
    const masque = +etat.masque || 0;
    // décalage de cadre du cadrage corrigé (calculerCadrage), relu par le moteur à chaque image (6.5, point 8)
    ambiance.decalageCadre = meta.decalageCadre + (cadrage.dec - meta.decalageCadre) * poidsStation(p);
    if (premiere) {
      premiere = false;
      frappeAuto = p >= 0.8;
      uTPrec = remap(p, 0.05, 0.45);
      derniereVague = -1;
    }

    // Trait : progression remap(p, 0,05, 0,45)
    const uT = remap(p, 0.05, 0.45);
    if (trait) {
      // avant son départ, le Trait n'existe pas (sinon un éclat de pointe reste allumé)
      trait.mesh.visible = uT > 0.0005;
      trait.setProgression(uT);
      trait.update(t, dt);
      if (uT >= 0.999 && uTPrec < 0.999 && (+etat.vitesse || 0) >= 0) {
        trait.gerbe(haute ? 60 : 25);
        jouer('etincelles');
        embrase = Math.max(embrase, 0.6);
      }
      try { if (typeof son.setProximiteTrait === 'function' && camera) {
        trait.pointe(_v);
        _v.add(origine);
        son.setProximiteTrait(1 - smoothstep(4, 45, camera.position.distanceTo(_v)));
      } } catch (e) { /* son absent */ }
    }
    uTPrec = uT;

    // l'or s'infiltre à l'arrivée du Trait : uSeuil de 0 à 0,35 selon remap(p, 0,45, 0,75)
    const eS = remap(p, 0.45, 0.75);
    uRelief.uSeuil.value = 0.35 * eS;
    embrase = damp(embrase, 0, 2.6, dt);
    uRelief.uEmbrase.value = embrase;

    // vague des lumières votives, réversible. Fin ramenée de 0,62 (spec) à la station 0,55 : sinon, au repos,
    // le compteur affichait ~78 % des abonnés (« 20 153 lumières ») à côté de « 25,8 K abonnés YouTube »
    majVague(avecCompteur ? remap(p, 0.3, 0.55) : 1, dt);
    uDpr.value = clamp((U.uResolution ? U.uResolution.value.y : 900) / Math.max(1, window.innerHeight || 900), 0.5, 3);

    // sortie sous le masque : on ne garde que ce qui reste visible (6.6.5, règle 11)
    const cache = masque > 0.98 && p > 0.9;

    majHalo(etat, dt);
    majSpot(t, dt);
    majOrs(t, p, uT, uVague.value, eS);
    if (!cache) majRec(t, dt);

    // frappe automatique sur le relief en p = 0,86
    if (!frappeAuto && p >= 0.86 && masque < 0.9 && (+etat.vitesse || 0) >= 0) {
      frappeAuto = true;
      frapperRelief(_o.set(2, RELIEF.y, RELIEF.z + 0.3), dirRasanteD, -1);
    }
    if (p < 0.8) frappeAuto = false;

    // la foudre ressort par le portail ouest
    if (sortie) {
      const uS = remap(p, 0.86, 0.97);
      sortie.mesh.visible = uS > 0.0005;
      sortie.setProgression(uS);
      if (sortie.mesh.visible) sortie.update(t, dt);
    }

    // disposition des pièces suspendues : recalculée quand la fenêtre change, puis une fois le
    // bloc HTML posé (1,2 s après l'activation) ; glisse en douceur vers la cible
    dispo.t += dt;
    const cleFenetre = typeof window !== 'undefined' ? window.innerWidth + 'x' + window.innerHeight : '';
    if (cleFenetre !== dispo.cle) {
      dispo.cle = cleFenetre;
      try { calculerDisposition(); } catch (e) { /* disposition inchangée */ }
    } else if (!dispo.verifie && dispo.t > 1.2) {
      dispo.verifie = true;
      try { calculerDisposition(); } catch (e) { /* idem */ }
    } else if (dispo.t - dispo.tSig > 1) {
      // le bloc HTML peut encore changer de hauteur (compteur qui passe sur une ligne, police
      // chargée) : le titre monte ou descend, le cadrage suit
      dispo.tSig = dispo.t;
      if (signatureBloc() !== dispo.sig) { try { calculerDisposition(); } catch (e) { /* idem */ } }
    }
    appliquerDisposition(dt, masque > 0.98);

    // bannière des réseaux : s'avive au survol (si un lien est renseigné)
    if (reseaux) {
      reseaux.survol = damp(reseaux.survol, reseaux.actif ? 1 : 0, 8, dt);
      reseaux.mat.emissiveIntensity = LUEUR_RESEAUX * (1 + 0.5 * reseaux.survol);
    }
    // triptyque : léger balancement de pendule, écrans qui s'avivent au survol
    triptyque.pendu.rotation.z = 0.0032 * Math.sin(t * 0.83) + 0.0018 * Math.sin(t * 1.61 + 1.1);
    for (const e of triptyque.ecrans) {
      e.survol = damp(e.survol, e.actif ? 1 : 0, 8, dt);
      e.uni.uSurvol.value = e.survol;
    }

    if (!cache) {
      if (poussiere) poussiere.update(t, dt);
      if (braises) {
        braises.update(t, dt);
        if (typeof braises.setOpacite === 'function') braises.setOpacite(0.85 * eS + 0.35 * embrase);
      }
      if (nappe) nappe.update(t, dt);
      if (reflet && typeof reflet.update === 'function') reflet.update();
    }
  }

  function activer() {
    premiere = true;
    // disposition calculée sous le masque du raccord, puis revérifiée une fois le bloc HTML posé
    dispo.t = 0;
    dispo.tSig = 0;
    dispo.verifie = false;
    try {
      dispo.cle = typeof window !== 'undefined' ? window.innerWidth + 'x' + window.innerHeight : '';
      calculerDisposition();
      appliquerDisposition(0, true);
    } catch (e) { /* disposition par défaut */ }
    poserAncres();
    survolRelief = false;
    survolRec = false;
  }

  function desactiver() {
    survolRelief = false;
    survolRec = false;
    balayage.actif = false;
    uRelief.uHalo.value = 0;
    if (reseaux) { reseaux.actif = false; reseaux.survol = 0; reseaux.mat.emissiveIntensity = LUEUR_RESEAUX; }
    for (const e of triptyque.ecrans) { e.actif = false; e.survol = 0; e.uni.uSurvol.value = 0; }
  }

  function dispose() {
    for (const r of retraits) { try { if (typeof r === 'function') r(); } catch (e) { /* déjà retiré */ } }
    retraits.length = 0;
    if (typeof ui.retirerAncre === 'function') {
      for (const id of ancresPosees) { try { ui.retirerAncre(id); } catch (e) { /* interface absente */ } }
    }
    ancresPosees.clear();
    for (const o of [trait, sortie, poussiere, braises, nappe]) {
      try { if (o && typeof o.dispose === 'function') o.dispose(); } catch (e) { /* rien */ }
    }
    // tampons d'instances (InstancedMesh) : libérés à part de leur géométrie
    groupe.traverse((o) => { if (o.isInstancedMesh) { try { o.dispose(); } catch (e) { /* rien */ } } });
    try { if (reflet && typeof reflet.dispose === 'function') reflet.dispose(); } catch (e) { /* rien */ }
    for (const o of jetables) { try { if (o && typeof o.dispose === 'function') o.dispose(); } catch (e) { /* rien */ } }
    jetables.length = 0;
    if (groupe.parent) groupe.parent.remove(groupe);
    groupe.clear();
  }

  return {
    groupe,
    ambiance,
    plans,
    camera: poseCamera,
    update,
    activer,
    desactiver,
    dispose,
    // hors contrat : position locale de la pointe du Trait (repli du moteur pour le son)
    pointeTrait(out) { return trait ? trait.pointe(out || new THREE.Vector3()) : null; },
    // vol entre deux mondes (moteur) : extrémités du Trait, le pont d'or relie la fin de l'un au début du suivant
    debutTrait(out, d = 0) { return trait ? trait.pointA(d, out || new THREE.Vector3()) : null; },
    // sortie : la foudre qui ressort par le portail ouest (POINTS_SORTIE), pas le Trait qui finit au relief du fond
    finTrait(out, d = 0) { const t = sortie || trait; return t ? t.pointA(1 - d, out || new THREE.Vector3()) : null; },
  };
}

export default { meta, plans, creer };
