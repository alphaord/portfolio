// js/chapitres/delta.js — Chapitre Δ « DEPTH BLITZ » (lot B).
// Sous la surface d'une mer d'orage. Le héros : le vrai sous-marin Classic du jeu (couleur franche comme
// dans le jeu, visage LED, hélice arrière qui tourne, lampe rouge du périscope qui balaie la mer d'un
// faisceau d'analyse), cerclé d'une lunette de plongée en céramique noire graduée d'or. Derrière lui, la
// vitrine : le logo Depth Blitz en grand et trois écrans au format téléphone (captures du jeu, ou
// emplacements cadrés « CAPTURE À VENIR » tant que contenu.depthBlitz.captures est vide).
// Autour : la surface vue d'en dessous (fenêtre de Snell, impacts de pluie), les rayons divins, un fond
// gravé parcouru de caustiques, la neige marine, les lucioles, des colonnes de bulles et le colosse des
// abysses que seul l'éclair révèle. Le Trait y subit LA TREMPE : il siffle, lâche sa vapeur et passe au bleu glace.
// Contrat : SPEC_V2 §3.4 (fiche), §6.6 (exports, ctx, update), §6.7 (utilitaires), §6.12 (budget).
// Les utilitaires sont importés dynamiquement : si l'un d'eux manque ou casse, le chapitre se construit
// quand même avec un repli plus simple (avertissement en console), jamais une page noire.

import * as THREE from 'three';

// ================================================================ meta (6.6.1)
export const meta = {
  id: 'delta',
  lettre: 'Δ',
  index: 3,
  nom: 'Depth Blitz',
  libelle: 'DEPTH BLITZ',
  hauteurVh: 190,
  stations: [0.5],
  // fin du bloc HTML à 0,72 (fiche : 0,8) : le sous-marin part à 0,72 et frôle la caméra vers 0,77 ; le texte
  // blanc ne doit plus être là quand la coque jaune remplit l'image (retour de direction artistique)
  contenu: [0.22, 0.72],
  raccord: 'ligne-eau',
  decalageCadre: 0.17,
};

// ================================================================ constantes de la scène (coordonnées locales)
const DEG = Math.PI / 180;
const CENTRE_SM = [0, -24, 0];          // centre du sous-marin au repos
// Nez tourné à +88° de +X vers +Z (fiche : 35°). Retour client : il faut VOIR l'hélice tourner. À 35°, le
// sous-marin faisait face à la caméra pendant toute l'orbite et la poupe restait cachée ; à 88°, il regarde
// vers la gauche de l'image (vers le texte) : trois quarts avant à p = 0,3, profil, hélice visible, à p = 0,7.
const LACET_SM = -88 * DEG;
const LONGUEUR_SM = 3.2;
const FOND_Y = -32;
const ROUGE_SCAN = new THREE.Color('#FF2A1F');   // lampe du périscope (demande du client : le scan rouge)
// Portée du faisceau d'analyse (fraction des 8,5 m de sousmarin.js) : 3,4 m. À pleine longueur, il traversait
// toute la moitié gauche de l'image (logo 3D, libellé du bloc, jauge de profondeur, puis le chrome pendant le
// départ). Raccourci, il s'éteint dans l'eau avant le bloc HTML et se perd derrière le logo (retour de DA).
const PORTEE_SCAN = 0.4;
// coucher de soleil (23/11) : eau turquoise claire, plus de bleu nuit
const BROUILLARD_EAU = new THREE.Color('#1B6478'), BROUILLARD_ROUTE = new THREE.Color('#2A7A8C');
const RAYCAST_MESH = THREE.Mesh.prototype.raycast;
const RAYCAST_NUL = () => {};

// Trait de Δ (état eau). Un point est ajouté entre (−0,8 ; −21 ; −1,5) et (−1,5 ; −30 ; 2) : sans lui,
// le filament traverserait la poupe du sous-marin. Il passe désormais derrière la queue (vu de la caméra).
const POINTS_TRAIT = [
  [1.5, 0, -2],                                     // 0 entrée dans la mer
  [-0.5, -8, -3], [1.2, -15, -2.5], [-0.8, -21, -1.5], // 1..3 descente jusqu'au sous-marin
  [-1.9, -25.2, -2.0],                              // 4 contournement de la poupe
  [-1.5, -30, 2], [8, -31, 4], [20, -30, 2],        // 5..7 le long du fond
  [34, -16, 0], [40, -2, -2],                       // 8..9 remontée vers la surface
];
const I_SOUS_MARIN = 3;
const I_VENTS = [1, 2, 3, 6, 7];                    // points d'où montent les colonnes de bulles

// Plans de caméra (p local). Plans ajoutés à la spec :
// - p = 0,76 : entre 0,70 et 0,82, la cible traversait la caméra (demi-tour complet) ; le regard suit
//   maintenant le sous-marin qui passe à sa gauche ;
// - p = 0,88 et 0,94 : la caméra longe la colonnade engloutie en suivant le Trait au ras du fond, puis
//   remonte avec lui vers le rectangle clair (sans eux, elle regardait la surface dès 0,84 et perdait le Trait).
// En plus, entre 0,82 et 0,97, la cible est attirée vers la pointe du Trait (voir camera()).
const PLANS = [
  { p: 0.00, position: [0, -1.2, 6],        cible: [0, 4, 3],         fov: 35 },
  { p: 0.10, position: [0.5, -3.5, 7],      cible: [0, -10, -2],      fov: 38 },
  { p: 0.22, position: [3.5, -18, 8],       cible: [0, -24, 0],       fov: 40 },
  { p: 0.30, position: [6.68, -22.56, 6.96], cible: [0.2, -24, 0],     fov: 35 },
  { p: 0.50, position: [7.52, -23.28, 3.84], cible: [0.2, -24, 0],     fov: 35 },
  { p: 0.70, position: [8.46, -23.34, 0.48], cible: [0.3, -24.0, 0],   fov: 35 },   // reculée : sous-marin vu de profil
  { p: 0.76, position: [6.6, -23.8, -0.8],  cible: [5.6, -22.9, 4.4], fov: 35.5 },
  { p: 0.82, position: [6.5, -24, -2],      cible: [14, -22, 0],      fov: 36 },
  { p: 0.88, position: [6, -26.5, -2.5],    cible: [24, -27, 0.5],    fov: 38 },
  { p: 0.94, position: [21, -19, -1.5],     cible: [33, -14, 0],      fov: 39 },
  { p: 1.00, position: [30, -8, 2],         cible: [40, 2, -2],       fov: 40 },
];

// Portrait : recul relatif de la caméra et regard baissé (fraction de la distance) pendant les plans du sous-marin
const PORTRAIT_SM = { recul: 0.12, regard: 0.18 };

// Paysage : la colonne HTML a une largeur fixe en px (boutons du jeu : 480 px). De 1280 à 1440 px de large,
// le décalage de cadre fixe laissait la coque passer sous les boutons. Pendant les plans du sous-marin, la
// coque au repos est projetée à chaque image : la caméra recule si elle ne tient pas entre le bloc (+ marge)
// et la zone du rail, puis le décalage de cadre la pose à `marge` px à droite du bloc (jamais moins que `base`).
// marge et rail en px CSS ; reculMax : distance caméra × 1,18 au plus ; dMax : décalage de cadre maximal.
// railEcrans : bord droit permis aux écrans de la vitrine (W − 130 px ; ils sont au-dessus du libellé du rail).
const CADRE = { base: 0.17, marge: 56, rail: 150, reculMax: 1.18, dMax: 0.3, railEcrans: 130 };

// Branche d'or : point de passage au-dessus de la lampe [hauteur (m), avance vers le nez (m)], et durée (s)
// pendant laquelle elle reste posée sur la lampe avant de se retirer
const PASSAGE_BRANCHE = [0.8, 0.4];
const TENUE_BRANCHE = 1.4;

// Départ du sous-marin : il frôle la caméra, se fait rattraper par le regard à 0,82, puis sort par la droite.
const DEPART = [
  { p: 0.72, v: [0, -24, 0] },
  { p: 0.77, v: [6, -22.6, 3.6] },
  { p: 0.82, v: [14, -22, 0.6] },
  { p: 0.90, v: [26, -19, 7] },
  { p: 1.00, v: [44, -12, 17] },
];

// Lunette : céramique noire, graduations d'or, texte gravé (bande du texte sous les longues graduations)
const LUNETTE = { rInt: 2.45, rExt: 2.95, epaisseur: 0.12, biseau: 0.02, inclinaison: 18 * DEG,
  texteInt: 2.47, texteExt: 2.62, cranDeg: 3, pasCran: 0.02,
  // abaissée de 0,7 m (fiche : centrée) : elle cerne la quille comme un socle et ne coupe plus ni le visage
  // ni l’hélice (retour client : on doit voir le sous-marin et ses hélices)
  decalageY: -0.7 };

// Colonnade engloutie (transition vers Ε) : [x, z, hauteur hors sol, brisée, inclinaison x (°), inclinaison z (°)].
// Rangée gauche à z ≈ −7, deux fûts brisés à droite, loin de la trajectoire du sous-marin qui repart.
const COLONNES = [
  [12, -7.0, 15.5, 0, 1.5, -2.0],
  [18, -7.6, 10.5, 1, -2.5, 1.0],
  [24, -7.2, 16.5, 0, 0.8, 1.6],
  [30, -7.8, 9.0, 1, 3.5, -1.2],
  [36, -6.8, 14.5, 0, -1.2, 2.4],
  [15, 12.5, 8.0, 1, -3.0, 2.0],
  [23, 15.5, 12.0, 1, 2.2, -2.8],
];
// La nef d'Ε au-dessus : rectangle clair sur la surface, vers lequel la caméra remonte (centre xz, demi-côtés)
const RECT_NEF = [41, -2, 6, 3.5];

// ================================================================ petits outils (sans dépendance)
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const fini = (x, d = 0) => (typeof x === 'number' && Number.isFinite(x) ? x : d);
function lisse(a, b, x) {
  if (a === b) return x < a ? 0 : 1;
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
function remap(x, a, b) { return a === b ? (x < a ? 0 : 1) : clamp((x - a) / (b - a), 0, 1); }
function amortir(a, b, lambda, dt) { return b + (a - b) * Math.exp(-lambda * dt); }
function easeInOutCubic(t) { t = clamp(t); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
function easeOutCubic(t) { t = clamp(t); return 1 - Math.pow(1 - t, 3); }
function angleCourt(a) { a %= Math.PI * 2; if (a > Math.PI) a -= Math.PI * 2; if (a < -Math.PI) a += Math.PI * 2; return a; }
function lerpAngle(a, b, t) { return a + angleCourt(b - a) * t; }
const v3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);

// mulberry32 (repli si ctx.aleatoire manque)
function mulberry32(graine = 1) {
  let a = (graine >>> 0) || 0x9e3779b9;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// PCHIP : interpolation cubique monotone (Fritsch-Carlson), bornée aux extrémités
function pchip(xs, ys) {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) { const y0 = n ? ys[0] : 0; return () => y0; }
  const h = [], d = [], m = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) { h[i] = xs[i + 1] - xs[i]; d[i] = h[i] > 1e-12 ? (ys[i + 1] - ys[i]) / h[i] : 0; }
  if (n === 2) { m[0] = m[1] = d[0]; } else {
    for (let i = 1; i < n - 1; i++) {
      if (d[i - 1] * d[i] <= 0) m[i] = 0;
      else { const w1 = 2 * h[i] + h[i - 1], w2 = h[i] + 2 * h[i - 1]; m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]); }
    }
    const bord = (h0, h1, d0, d1) => {
      let mm = ((2 * h0 + h1) * d0 - h0 * d1) / (h0 + h1);
      if (Math.sign(mm) !== Math.sign(d0)) mm = 0;
      else if (Math.sign(d0) !== Math.sign(d1) && Math.abs(mm) > Math.abs(3 * d0)) mm = 3 * d0;
      return mm;
    };
    m[0] = bord(h[0], h[1], d[0], d[1]);
    m[n - 1] = bord(h[n - 2], h[n - 3], d[n - 2], d[n - 3]);
  }
  return (x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let k = 0;
    while (k < n - 2 && x > xs[k + 1]) k++;
    const hk = h[k];
    if (hk <= 1e-12) return ys[k + 1];
    const t = (x - xs[k]) / hk, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[k] + (t3 - 2 * t2 + t) * hk * m[k] + (-2 * t3 + 3 * t2) * ys[k + 1] + (t3 - t2) * hk * m[k + 1];
  };
}

// Courbe paramétrée par p : Catmull-Rom centripète sur l'indice, remappé par PCHIP (comme le moteur, 6.5)
function courbeEnP(points, cleP, cleV) {
  const items = points.slice().sort((a, b) => a[cleP] - b[cleP]);
  const n = items.length;
  return {
    courbe: new THREE.CatmullRomCurve3(items.map((x) => v3(x[cleV])), false, 'centripetal'),
    versT: pchip(items.map((x) => x[cleP]), items.map((_, k) => k / (n - 1))),
    p0: items[0][cleP],
    p1: items[n - 1][cleP],
  };
}

// Distance (xz) d'un point à une polyligne
function distancePolyligne2D(x, z, pts) {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const ax = pts[i][0], az = pts[i][2], ex = pts[i + 1][0] - ax, ez = pts[i + 1][2] - az;
    const l2 = ex * ex + ez * ez;
    const t = l2 > 1e-9 ? clamp(((x - ax) * ex + (z - az) * ez) / l2) : 0;
    const dx = x - (ax + ex * t), dz = z - (az + ez * t);
    best = Math.min(best, dx * dx + dz * dz);
  }
  return Math.sqrt(best);
}

async function importer(chemin) {
  try { return await import(chemin); } catch (e) { console.warn('[delta] module indisponible : ' + chemin + ' (repli)', e); return null; }
}

function avertir(quoi, e) { console.warn('[delta] ' + quoi, e); }

// ================================================================ shaders propres au chapitre

// Dôme d'abysse : remplace le ciel sous l'eau. Horizon = couleur du brouillard (raccord parfait avec
// les objets lointains), plus sombre vers le fond, plus clair vers la surface.
const DOME_VERT = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
}`;
// uBrume : couleur du brouillard de la scène en espace de travail (linéaire), recopiée avant chaque rendu
// (le fogColor de three est fourni dans l'espace de sortie quand on rend directement à l'écran).
const DOME_FRAG = /* glsl */`
uniform vec3 uBrume;
uniform vec3 uHaut;
uniform vec3 uFlashCouleur;
uniform float uFlash;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 c = uBrume;
  c *= mix(0.22, 1.0, smoothstep(-0.75, 0.02, h));
  c += uHaut * pow(max(h, 0.0), 1.6);
  // l'éclair traverse la surface : toute la colonne d'eau s'éclaire en bleu, le colosse s'y découpe
  c += uFlashCouleur * (uFlash * 0.45 * smoothstep(-0.8, 0.9, h));
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// Surface vue d'en dessous : fenêtre de Snell (48,6°), ondes, impacts de pluie, réflexion totale au-delà.
const SURFACE_VERT = /* glsl */`
uniform float uTemps;
varying vec3 vLocal;
varying vec3 vMonde;
#include <fog_pars_vertex>
float dlVague(vec2 p, float t) {
  return sin(dot(p, vec2(0.23, 0.11)) + t * 1.05) * 0.09
       + sin(dot(p, vec2(-0.13, 0.29)) + t * 1.55) * 0.05
       + sin(dot(p, vec2(0.47, -0.33)) + t * 2.35) * 0.025;
}
void main() {
  vec3 p = position;
  p.y += dlVague(p.xz, uTemps);
  vLocal = p;
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vMonde = wp.xyz;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const SURFACE_FRAG = /* glsl */`
uniform float uTemps;
uniform sampler2D uBruit2D;
uniform float uBruitPret;
uniform vec3 uFenetre;
uniform vec3 uReflet;
uniform vec3 uGlace;
uniform float uFlashS;
uniform float uImpacts;
uniform vec4 uTrempe;
uniform vec4 uRect;
uniform float uRectForce;
uniform float uPres;
varying vec3 vLocal;
varying vec3 vMonde;
#include <fog_pars_fragment>
float dlHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
// impact de pluie : pente de l'onde annulaire de la cellule (une goutte toutes les 0,8 s par cellule)
vec2 dlAnneau(vec2 p, float cellule, float t, float graine) {
  vec2 q = p / cellule;
  vec2 id = floor(q);
  vec2 f = fract(q) - 0.5;
  float r1 = dlHash(id + graine);
  float r2 = dlHash(id + graine + 19.7);
  vec2 c = (vec2(r1, r2) - 0.5) * 0.36;
  float age = fract(t * 1.25 + r1 * 7.31 + r2 * 3.17);
  vec2 d = f - c;
  float l = length(d);
  float x = (l - age * 0.44) * 24.0;
  float a = 1.0 - age;
  a *= a;
  float onde = sin(x * 3.14159) * exp(-x * x * 0.5) * a;
  return l > 1e-4 ? (d / l) * onde : vec2(0.0);
}
void main() {
  float t = uTemps;
  vec2 xz = vLocal.xz;
  // pente des vagues (mêmes ondes que le vertex)
  vec2 g = vec2(0.23, 0.11) * cos(dot(xz, vec2(0.23, 0.11)) + t * 1.05) * 0.09
         + vec2(-0.13, 0.29) * cos(dot(xz, vec2(-0.13, 0.29)) + t * 1.55) * 0.05
         + vec2(0.47, -0.33) * cos(dot(xz, vec2(0.47, -0.33)) + t * 2.35) * 0.025;
  if (uBruitPret > 0.5) {
    vec4 b1 = texture2D(uBruit2D, xz * 0.045 + vec2(t * 0.011, t * 0.007));
    vec4 b2 = texture2D(uBruit2D, xz * 0.11 - vec2(t * 0.009, -t * 0.013));
    g += (vec2(b1.r, b1.a) - 0.5) * 0.2 + (vec2(b2.g, b2.r) - 0.5) * 0.09;
  }
  // l'orage continue au-dessus : anneaux d'impacts sur deux grilles décalées
  vec2 an = dlAnneau(xz, 0.6, t, 0.0) + dlAnneau(xz + vec2(0.31, 0.17), 0.37, t * 1.13, 7.0);
  g += an * 0.2 * uImpacts;
  vec3 nHaut = normalize(vec3(-g.x, 1.0, -g.y));
  vec3 V = normalize(vMonde - cameraPosition);
  float cosI = dot(V, nHaut);
  // fenêtre de Snell : réfraction tant que sin(i) < 1 / 1,333
  float fen = smoothstep(0.625, 0.70, cosI);
  float centre = smoothstep(0.66, 1.0, cosI);
  // le ciel d'orage à travers la fenêtre : sombre et nuageux vu de près (uPres = 1 juste sous la surface),
  // disque lumineux vu des profondeurs (uPres = 0)
  vec3 ciel = uFenetre * (0.55 + 0.45 * centre);
  float nu = 0.5;
  if (uBruitPret > 0.5) {
    vec2 r = (V.xz / max(cosI, 0.2)) * 0.35 + g * 0.6;
    nu = texture2D(uBruit2D, r * 0.6 + vec2(t * 0.004, 0.0)).r;
  }
  ciel *= mix(0.78 + 0.44 * nu, (0.3 + 1.2 * nu * nu) * 0.24, uPres);
  ciel += uFenetre * (clamp(dot(an, an) * 6.0, 0.0, 1.0) * mix(0.6, 0.45, uPres));
  // liseré du cercle de Snell : horizon comprimé, plus clair
  float qB = (cosI - 0.663) / 0.016;
  float bordF = exp(-qB * qB);
  ciel += vec3(0.75, 0.9, 1.0) * (bordF * 0.35);
  // réflexion totale : l'abysse renvoyé, rides à peine visibles
  float ride = clamp(0.5 + (g.x + g.y) * 0.9, 0.0, 1.0);
  vec3 c = mix(uReflet * (0.7 + 0.6 * ride), ciel, fen);
  // la nef d'Ε au-dessus : un rectangle clair aux bords ondulés, vers lequel la caméra remonte
  if (uRectForce > 0.001) {
    vec2 qR = abs(xz + g * 1.2 - uRect.xy) - uRect.zw;
    float dR = max(qR.x, qR.y);
    float rect = 1.0 - smoothstep(-1.2, 1.2, dR);
    float halo = exp(-max(dR, 0.0) * 0.35);
    c += uFenetre * (uRectForce * (rect * 1.05 + halo * 0.25));
  }
  // la trempe : le point d'entrée grésille
  if (uTrempe.w > 0.001) {
    float dT = length(xz - uTrempe.xz);
    c += uGlace * (uTrempe.w * (exp(-dT * dT * 0.35) * 1.6 + exp(-dT * 1.2) * 0.4));
  }
  // éclair : toute la surface s'illumine en bleu glace
  c += uGlace * (uFlashS * (0.35 + 0.9 * fen));
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

// Rayons divins : rubans additifs face caméra autour de leur axe, bruit qui défile vers le bas.
const RAYONS_VERT = /* glsl */`
attribute vec3 aHaut;
attribute vec3 aBas;
attribute vec2 aCoin;
attribute vec2 aLarg;
attribute float aGraine;
varying vec2 vCoin;
varying float vGraine;
varying float vDist;
varying float vAxe;
#include <fog_pars_vertex>
void main() {
  vec3 hautM = (modelMatrix * vec4(aHaut, 1.0)).xyz;
  vec3 basM = (modelMatrix * vec4(aBas, 1.0)).xyz;
  vec3 axe = normalize(basM - hautM);
  vec3 p = mix(hautM, basM, aCoin.y);
  vec3 versCam = normalize(cameraPosition - p);
  vec3 cote = cross(axe, versCam);
  float lc = length(cote);
  cote = lc > 1e-4 ? cote / lc : vec3(1.0, 0.0, 0.0);
  p += cote * (aCoin.x * 0.5 * mix(aLarg.x, aLarg.y, aCoin.y));
  vCoin = aCoin;
  vGraine = aGraine;
  vAxe = abs(dot(axe, versCam));   // proche de 1 : rayon vu dans son axe (ruban dégénéré)
  vec4 mvPosition = viewMatrix * vec4(p, 1.0);
  vDist = -mvPosition.z;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const RAYONS_FRAG = /* glsl */`
uniform float uTemps;
uniform float uOpacite;
uniform vec3 uCouleur;
uniform sampler2D uBruit2D;
uniform float uBruitPret;
varying vec2 vCoin;
varying float vGraine;
varying float vDist;
varying float vAxe;
#include <fog_pars_fragment>
void main() {
  float x = vCoin.x;
  float v = vCoin.y;
  float trav = 1.0 - x * x;
  trav *= trav;
  float lon = smoothstep(0.0, 0.06, v) * (1.0 - smoothstep(0.35, 1.0, v));
  float n = 1.0;
  if (uBruitPret > 0.5) {
    // bruit de moyenne ≈ 1 : l'opacité reste celle de la spec (0,05 au repos)
    n = 0.55 + 0.9 * texture2D(uBruit2D, vec2(x * 0.18 + vGraine, v * 1.6 - uTemps * 0.045)).r;
    n *= 0.75 + 0.5 * texture2D(uBruit2D, vec2(x * 0.07 + vGraine * 1.7, v * 0.5 - uTemps * 0.02)).a;
  }
  // effacés tout près de la caméra et quand on les regarde dans leur axe (rubans superposés)
  float pres = smoothstep(2.0, 10.0, vDist) * (1.0 - smoothstep(0.7, 0.97, vAxe));
  vec3 c = uCouleur * (trav * lon * n * pres * uOpacite);
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      float brouille = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
    #else
      float brouille = smoothstep(fogNear, fogFar, vFogDepth);
    #endif
    c *= 1.0 - brouille * 0.85;
  #endif
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// Bulles (anneau lumineux, reflet) et vapeur de la trempe (bouffée douce) : un seul programme.
const BULLES_VERT = /* glsl */`
attribute vec3 aPos;
attribute vec4 aInfo;
uniform float uProjEchelle;
varying vec2 vCoin;
varying float vAlpha;
varying float vType;
#include <fog_pars_vertex>
void main() {
  vCoin = position.xy;
  vType = aInfo.z;
  vec4 mvPosition = modelViewMatrix * vec4(aPos, 1.0);
  float d = max(-mvPosition.z, 0.01);
  float s = max(aInfo.x, d * 1.1 / max(uProjEchelle, 1.0));
  float pres = aInfo.z < 0.5 ? smoothstep(0.15, 0.6, d) : smoothstep(0.8, 3.0, d);   // vapeur : fondu plus large
  vAlpha = aInfo.y * clamp(aInfo.x / s, 0.25, 1.0) * pres;
  mvPosition.xy += position.xy * s;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const BULLES_FRAG = /* glsl */`
uniform vec3 uTeinteBulle;
uniform vec3 uTeinteVapeur;
uniform float uFlash;
varying vec2 vCoin;
varying float vAlpha;
varying float vType;
#include <fog_pars_fragment>
void main() {
  float r = length(vCoin);
  if (r > 1.0 || vAlpha < 0.002) discard;
  vec3 c;
  if (vType < 0.5) {
    float bord = smoothstep(0.58, 0.88, r) * (1.0 - smoothstep(0.9, 1.0, r));
    float voile = 0.10 * (1.0 - r * r);
    vec2 s1 = vCoin - vec2(-0.32, 0.36);
    vec2 s2 = vCoin - vec2(0.3, -0.42);
    float eclat = exp(-dot(s1, s1) * 38.0) + exp(-dot(s2, s2) * 90.0) * 0.4;
    c = uTeinteBulle * (bord * 0.85 + voile) + vec3(eclat * 0.8);
  } else {
    float gv = exp(-r * r * 3.2) * (1.0 - smoothstep(0.8, 1.0, r));
    c = uTeinteVapeur * gv;
  }
  c *= vAlpha * (1.0 + uFlash * 1.5);
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      float brouille = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
    #else
      float brouille = smoothstep(fogNear, fogFar, vFogDepth);
    #endif
    c *= 1.0 - brouille;
  #endif
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// Lunette : texte SDF gravé et rempli d'or sur la face supérieure (normale objet +Y)
// Zone d'écran où la lunette s'efface (anneau, lettres, graduations) : derrière le bloc HTML (en bas à gauche)
// et dans la zone du rail (bord droit). uZoneLun = (x max du bloc, y max du bloc depuis le bas, x min du rail,
// force), en fraction de l'image ; réglée par update(). Elle passait derrière les boutons du jeu.
const ZONE_DECL = /* glsl */`
uniform vec4 uZoneLun;
uniform vec2 uDlResolution;
float dlZoneLun() {
  vec2 dlF = gl_FragCoord.xy / max(uDlResolution, vec2(1.0));
  float dlB = (1.0 - smoothstep(uZoneLun.x - 0.04, uZoneLun.x + 0.03, dlF.x)) * (1.0 - smoothstep(uZoneLun.y - 0.04, uZoneLun.y + 0.03, dlF.y));
  float dlR = smoothstep(uZoneLun.z - 0.03, uZoneLun.z + 0.03, dlF.x);
  return clamp(max(dlB, dlR), 0.0, 1.0) * uZoneLun.w;
}
`;
const ZONE_CODE = '#include <opaque_fragment>\n\tgl_FragColor.rgb *= 1.0 - 0.92 * dlZoneLun();';

const LUNETTE_DECL = /* glsl */`
uniform sampler2D uSdfLettres;
uniform float uLettresActives;
uniform vec3 uOrLettres;
uniform float uLueurLettres;
varying vec3 vDlNormObj;
varying vec2 vDlUv;
` + ZONE_DECL;
const LUNETTE_LETTRES = /* glsl */`
float dlLettre = 0.0;
{
  float dlCapot = smoothstep(0.8, 0.95, normalize(vDlNormObj + vec3(0.0, 1e-5, 0.0)).y);
  float dlS = texture2D(uSdfLettres, vDlUv).r;
  float dlAa = max(fwidth(dlS) * 0.8, 1e-4);
  dlLettre = smoothstep(0.5 - dlAa, 0.5 + dlAa, dlS) * dlCapot * uLettresActives;
}
`;

// Caustiques injectées dans le matériau pierre du fond (Voronoï animé sur deux couches)
const CAUS_DECL = /* glsl */`
uniform float uCausForce;
uniform float uCausPret;
uniform vec3 uCausTeinte;
`;
const CAUS_CODE = /* glsl */`
#include <emissivemap_fragment>
if (uCausPret > 0.5) {
  vec2 dlq1 = vGPosMonde.xz * 0.22 + vec2(uTemps * 0.030, uTemps * 0.021);
  vec2 dlq2 = vGPosMonde.xz * 0.35 + vec2(-uTemps * 0.026, uTemps * 0.034) + vec2(0.37, 0.71);
  // filaments fins (arêtes du Voronoï F2 − F1), antialiasés, éteints au loin où ils scintilleraient
  float dlB1 = texture(uBruit2D, dlq1).b;
  float dlB2 = texture(uBruit2D, dlq2).b;
  float dle1 = 1.0 - smoothstep(0.0, 0.075 + fwidth(dlB1) * 1.5, dlB1);
  float dle2 = 1.0 - smoothstep(0.0, 0.075 + fwidth(dlB2) * 1.5, dlB2);
  float dlCaus = (dle1 * dle1 + dle2 * dle2) * 0.6 + dle1 * dle2 * 1.4;
  float dlProf = clamp(exp((vGPosMonde.y + 30.0) * 0.16), 0.3, 1.6);
  float dlHaut = clamp(vGNormMonde.y * 1.2 - 0.1, 0.0, 1.0);
  float dlLoin = 1.0 - smoothstep(22.0, 55.0, length(vViewPosition));
  totalEmissiveRadiance += uCausTeinte * (dlCaus * uCausForce * dlProf * dlHaut * dlLoin);
}
`;

// Vitrine (logo Depth Blitz et écrans de captures) : un seul programme pour les quatre panneaux.
// Texture canvas prémultipliée (lueur du logo, cadre et contenu des écrans cuits dedans), reflet de verre
// qui glisse sur les écrans, éclair, brouillard atténué (le logo doit rester lisible dans la brume).
const VITRINE_VERT = /* glsl */`
varying vec2 vUv;
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const VITRINE_FRAG = /* glsl */`
uniform sampler2D uImage;
uniform float uOpacite;
uniform float uGain;
uniform float uSat;
uniform float uBrume;
uniform float uReflet;
uniform float uPhase;
uniform float uSurvol;
uniform float uTemps;
uniform float uFlash;
uniform vec3 uFlashCouleur;
varying vec2 vUv;
#include <fog_pars_fragment>
void main() {
  vec4 t = texture2D(uImage, vUv);          // prémultipliée
  float a = t.a;
  vec3 c = t.rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = max(mix(vec3(l), c, uSat), 0.0) * (uGain * (1.0 + 0.2 * uSurvol));
  // reflet de verre en diagonale qui glisse lentement (écrans seulement)
  float diag = vUv.x * 0.8 + vUv.y * 0.45 - (fract(uTemps * 0.04 + uPhase) * 2.6 - 0.8);
  float lustre = smoothstep(0.0, 0.05, diag) * (1.0 - smoothstep(0.05, 0.22, diag));
  c += vec3(0.75, 0.88, 1.0) * (lustre * 0.08 * uReflet * a);
  c += uFlashCouleur * (uFlash * 0.3 * l);
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      float brouille = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
    #else
      float brouille = smoothstep(fogNear, fogFar, vFogDepth);
    #endif
    c = mix(c, fogColor * a, brouille * uBrume);
  #endif
  a *= uOpacite;
  if (a < 0.004) discard;
  gl_FragColor = vec4(c * uOpacite, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// ================================================================ fabriques de la scène

// Hauteur du fond : fbm de ±2 m, abaissé le long du Trait (le filament flotte au-dessus)
function fabriqueHauteur(bruit) {
  const fbm2 = bruit && bruit.fbm2 ? bruit.fbm2 : (x, y) => 0.5 + 0.25 * Math.sin(x * 6.1 + Math.cos(y * 4.3)) * Math.cos(y * 5.7);
  const ridged2 = bruit && bruit.ridged2 ? bruit.ridged2 : (x, y) => 0.45 + 0.2 * Math.sin(x * 9.3 + y * 7.1);
  const couloir = POINTS_TRAIT.slice(3, 8);
  return (x, z) => {
    let h = FOND_Y + (fbm2(x * 0.035 + 3.1, z * 0.035 - 1.7, 4, 17) - 0.5) * 4.0;
    h += (ridged2(x * 0.07 + 11.3, z * 0.07 - 4.2, 3, 23) - 0.45) * 0.9;
    const k = 1 - lisse(2.5, 7.5, distancePolyligne2D(x, z, couloir));
    if (k > 0) h += (Math.min(h, -32.8) - h) * k;
    return h;
  };
}

// Terrain de repli (si geometrie.js manque)
function terrainRepli(taille, seg, hauteur) {
  const geo = new THREE.PlaneGeometry(taille, taille, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, hauteur(pos.getX(i), pos.getZ(i)));
  geo.computeVertexNormals();
  return geo;
}

// Coraux-cierges argentés : tuyaux d'orgue cannelés, courbés, groupés en massifs
function geometriesCoraux(rng, nombre, hauteur) {
  const geos = [];
  const massifs = [[-7.5, -5.5], [5.5, -7.5], [-11, 3.5], [9.5, 5], [-3.5, -12], [13, -3], [-15, -9], [2.5, -15]];
  for (let i = 0; i < nombre; i++) {
    const m = massifs[i % massifs.length];
    const a = rng() * Math.PI * 2, r = 0.25 + rng() * 1.6;
    const x = m[0] + Math.cos(a) * r, z = m[1] + Math.sin(a) * r;
    const h = 0.8 + rng() * 2.6, r0 = 0.06 + rng() * 0.08;
    const prof = [[r0 * 1.35, -0.3], [r0 * 1.12, 0], [r0, h * 0.3], [r0 * 0.96, h * 0.68], [r0 * 0.9, h * 0.9],
      [r0 * 0.72, h * 0.975], [r0 * 0.38, h * 1.008], [0.001, h * 1.018]];
    const g = new THREE.LatheGeometry(prof.map(([pr, py]) => new THREE.Vector2(pr, py)), 10);
    const pos = g.attributes.position;
    const bx = (rng() - 0.5) * 0.7, bz = (rng() - 0.5) * 0.7, ph = rng() * 6.28;
    const y0 = hauteur(x, z) - 0.05;      // pied enfoncé de 5 cm dans le fond
    for (let k = 0; k < pos.count; k++) {
      let px = pos.getX(k), py = pos.getY(k), pz = pos.getZ(k);
      const ang = Math.atan2(pz, px);
      const cannelure = 1 + 0.12 * Math.sin(ang * 6 + py * 0.8 + ph);
      px *= cannelure; pz *= cannelure;
      const u = clamp(py / h, 0, 1);
      px += bx * u * u; pz += bz * u * u;
      pos.setXYZ(k, px + x, py + y0, pz + z);
    }
    g.computeVertexNormals();
    geos.push(g);
  }
  return geos;
}

// Arche de roche torsadée (bonus) : tube déformé (bourrelets en hélice, pieds plus épais).
// Reculée dans la brume (≈ 33 m de la caméra au repos) : une silhouette lointaine, jamais un fond chargé
// juste derrière le héros.
function geometrieArche(hauteur, segL, segR) {
  const DX = -12, DZ = -10;
  const pieds = [[-15 + DX, -12 + DZ], [-3 + DX, -7.5 + DZ]];
  const y0 = hauteur(pieds[0][0], pieds[0][1]) - 1.6;
  const y1 = hauteur(pieds[1][0], pieds[1][1]) - 1.6;
  const pts = [[pieds[0][0], y0, pieds[0][1]], [-14.2 + DX, -26.5, -12.6 + DZ], [-11.5 + DX, -20.2, -11.2 + DZ],
    [-7.4 + DX, -19.2, -9.6 + DZ], [-4.2 + DX, -24.4, -8.1 + DZ], [pieds[1][0], y1, pieds[1][1]]];
  const courbe = new THREE.CatmullRomCurve3(pts.map(v3), false, 'centripetal');
  const geo = new THREE.TubeGeometry(courbe, segL, 1.0, segR, false);
  const pos = geo.attributes.position;
  const c = new THREE.Vector3(), p = new THREE.Vector3();
  for (let i = 0; i <= segL; i++) {
    const s = i / segL;
    courbe.getPointAt(s, c);
    const pied = Math.max(lisse(0.28, 0, s), lisse(0.72, 1, s));
    for (let j = 0; j <= segR; j++) {
      const k = i * (segR + 1) + j;
      p.fromBufferAttribute(pos, k).sub(c);
      const ang = (j / segR) * Math.PI * 2;
      const torsade = 1 + 0.2 * Math.sin(ang * 3 + s * 26) + 0.08 * Math.sin(ang * 7 - s * 61);
      const f = (0.72 + 0.75 * pied) * torsade;
      p.multiplyScalar(f).add(c);
      pos.setXYZ(k, p.x, p.y, p.z);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

// Colonnade engloutie : fûts cannelés à galbe, plinthes, chapiteaux (échine + abaque), cassures dentelées
// au sommet des fûts brisés, un tambour couché. Renvoie une liste de géométries à fusionner.
function geometriesColonnade(hauteur, rng, basse) {
  const radial = basse ? 12 : 24, rangs = basse ? 4 : 8;
  const geos = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const un = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
  // fût de y = 0 à y = h : cannelures en zigzag (un sommet sur deux en retrait), galbe, cassure
  const fut = (r0, r1, h, brise, ph) => {
    const g = new THREE.CylinderGeometry(r1, r0, h, radial, rangs, false);
    g.translate(0, h / 2, 0);
    const pos = g.attributes.position;
    for (let k = 0; k < pos.count; k++) {
      let x = pos.getX(k), y = pos.getY(k), z = pos.getZ(k);
      const sommet = y > h - 1e-4;
      if (Math.hypot(x, z) > 1e-5) {
        const a = Math.atan2(z, x);
        const f = (1 - 0.055 * (0.5 + 0.5 * Math.cos(a * radial / 2))) * (1 + 0.035 * Math.sin(Math.PI * clamp(y / h)));
        x *= f; z *= f;
        if (brise && sommet) y += 0.32 * Math.sin(a * 3 + ph) + 0.18 * Math.sin(a * 7 + ph * 2.3) - 0.25;
      } else if (brise && sommet) y -= 0.35;
      pos.setXYZ(k, x, y, z);
    }
    g.computeVertexNormals();
    return g;
  };
  const nb = basse ? 6 : COLONNES.length;
  for (let i = 0; i < nb; i++) {
    const [x, z, H, brise, ix, iz] = COLONNES[i];
    const yG = hauteur(x, z);
    const enfoui = 0.9, rB = 0.78, rH = 0.68;
    const pieces = [];
    const gF = fut(rB, rH, H + enfoui, !!brise, rng() * 6.28);
    gF.translate(0, -enfoui, 0);
    pieces.push(gF);
    const plinthe = new THREE.BoxGeometry(2.0, 0.55, 2.0);
    plinthe.translate(0, 0.02, 0);
    pieces.push(plinthe);
    if (!brise) {
      const echine = new THREE.CylinderGeometry(1.0, rH * 0.98, 0.5, radial, 1, false);
      echine.translate(0, H + 0.25, 0);
      const abaque = new THREE.BoxGeometry(2.25, 0.34, 2.25);
      abaque.translate(0, H + 0.67, 0);
      pieces.push(echine, abaque);
    }
    e.set(ix * DEG, rng() * Math.PI * 2, iz * DEG, 'YXZ');
    q.setFromEuler(e);
    m.compose(p.set(x, yG, z), q, un);
    for (const g of pieces) { g.applyMatrix4(m); geos.push(g); }
  }
  // tambour couché, à demi enfoui
  {
    const x = 27.5, z = -11, L = 5.2;
    const g = fut(0.74, 0.72, L, false, 0);
    g.translate(0, -L / 2, 0);
    e.set(0, 0.55, Math.PI / 2 - 0.05, 'YXZ');
    q.setFromEuler(e);
    m.compose(p.set(x, hauteur(x, z) + 0.35, z), q, un);
    g.applyMatrix4(m);
    geos.push(g);
  }
  return geos;
}

// Lunette : anneau de révolution (profil rectangle arrondi), axe Y, midi vers −Z
function geometrieLunette(segments, finesse) {
  const { rInt, rExt, epaisseur, biseau } = LUNETTE;
  const e = epaisseur / 2, b = biseau;
  const pts = [];
  const arc = (cx, cy, a0, a1, n) => {
    for (let k = 1; k <= n; k++) {
      const a = a0 + (a1 - a0) * (k / n);
      pts.push(new THREE.Vector2(cx + Math.cos(a) * b, cy + Math.sin(a) * b));
    }
  };
  const ligne = (r0, y0, r1, y1, n) => {
    for (let k = 0; k <= n; k++) pts.push(new THREE.Vector2(lerp(r0, r1, k / n), lerp(y0, y1, k / n)));
  };
  // parcours antihoraire dans le plan (r, y) : normales vers l'extérieur
  ligne(rInt + b, -e, rExt - b, -e, finesse);
  arc(rExt - b, -e + b, -Math.PI / 2, 0, 3);
  ligne(rExt, -e + b, rExt, e - b, 1);
  arc(rExt - b, e - b, 0, Math.PI / 2, 3);
  ligne(rExt - b, e, rInt + b, e, finesse + 3);
  arc(rInt + b, e - b, Math.PI / 2, Math.PI, 3);
  ligne(rInt, e - b, rInt, -e + b, 1);
  arc(rInt + b, -e + b, Math.PI, Math.PI * 1.5, 3);
  // retire les doublons consécutifs (le profil reste fermé)
  const propre = pts.filter((q, i) => i === 0 || q.distanceTo(pts[i - 1]) > 1e-6);
  return new THREE.LatheGeometry(propre, segments);
}

// Texte du rehaut gravé : faits du jeu et studio tiré de contenu.depthBlitz.role
function texteLunette(contenu) {
  const role = contenu && contenu.depthBlitz && typeof contenu.depthBlitz.role === 'string' ? contenu.depthBlitz.role.trim() : '';
  let studio = '';
  if (role) {
    const morceaux = role.split(/[·—–|]/).map((s) => s.trim()).filter(Boolean);
    if (morceaux.length > 1) studio = morceaux[morceaux.length - 1];
  }
  let t = '3 BIOMES · 15 BOSS · 7 SOUS-MARINS' + (studio ? ' · STUDIO ' + studio : '') + ' · ';
  try { t = t.toLocaleUpperCase('fr-FR'); } catch (e) { t = t.toUpperCase(); }
  return t + t;
}

// ================================================================ vitrine : canvas du logo et des écrans
const VITRINE = {
  // repère de la vitrine : origine au centre du sous-marin, +Z vers la caméra, +X à droite de l'image
  logo: { position: [-3.5, 1.55, -5.1], largeur: 4.1, lacet: 0.16 },
  logoPortrait: { position: [0, 2.75, -4.4], largeur: 3.3 },
  ecrans: [[1.35, 1.38, -3.7], [2.3, 1.45, -3.45], [3.25, 1.52, -3.1]],
  ecran: [0.8, 1.73],            // format téléphone (0,9 × 1,95 de la fiche, réduit pour tenir dans le cadre)
};
const ECRAN_PX = [400, 866];

// chemin d'un rectangle arrondi (canvas 2D)
function cheminArrondi(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

async function attendrePolices() {
  try {
    if (typeof document === 'undefined' || !document.fonts || !document.fonts.load) return;
    await Promise.race([
      Promise.all([
        document.fonts.load('900 80px "Arial Black"', 'CAPTURE 0123'),
        document.fonts.load('900 80px "Archivo Black"', 'CAPTURE 0123'),
        document.fonts.load('500 30px "JetBrains Mono"', 'À VENIR'),
      ]),
      new Promise((ok) => setTimeout(ok, 1500)),
    ]);
  } catch (e) { /* polices système */ }
}

// Logo : l'image avec une lueur bleu glace cuite autour (marge transparente)
function canvasLogo(img) {
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  if (!w || !h) return null;
  const k = Math.min(1, 1100 / w);
  const pad = 64;
  const cv = document.createElement('canvas');
  cv.width = Math.round(w * k) + pad * 2;
  cv.height = Math.round(h * k) + pad * 2;
  const g = cv.getContext('2d');
  g.shadowColor = 'rgba(110, 196, 255, 0.55)';
  g.shadowBlur = 44;
  g.drawImage(img, pad, pad, w * k, h * k);
  return { canvas: cv, ratioLogo: (w * k) / cv.width, ratio: cv.height / cv.width };
}

// Écran : verre noir, biseau d'or, coins de cadrage ; soit la capture (« cover »), soit l'emplacement vide
function dessinerEcran(cv, numero, img) {
  const g = cv.getContext('2d');
  const [W, H] = ECRAN_PX;
  const R = 42;
  g.clearRect(0, 0, W, H);
  cheminArrondi(g, 3, 3, W - 6, H - 6, R);
  const fond = g.createLinearGradient(0, 0, W * 0.4, H);
  fond.addColorStop(0, 'rgba(18, 24, 33, 0.95)');
  fond.addColorStop(1, 'rgba(6, 8, 12, 0.95)');
  g.fillStyle = fond;
  g.fill();
  const ivoire = '#F2F0EA', or = '#D8B66A', argent = '#A9AFB7';
  const espace = (px) => { try { g.letterSpacing = px; } catch (e) { /* ancien navigateur */ } };
  if (img && (img.naturalWidth || img.width)) {
    // capture du jeu, recadrée en « cover » dans l'écran
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    const x0 = 16, y0 = 16, w0 = W - 32, h0 = H - 32;
    const s = Math.max(w0 / iw, h0 / ih);
    g.save();
    cheminArrondi(g, x0, y0, w0, h0, R - 12);
    g.clip();
    g.drawImage(img, x0 + (w0 - iw * s) / 2, y0 + (h0 - ih * s) / 2, iw * s, ih * s);
    g.restore();
  } else {
    // emplacement vide, clairement cadré : numéro, cadre pointillé, pictogramme image, « CAPTURE À VENIR »
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.fillStyle = ivoire;
    espace('2px');
    g.font = '900 96px "Arial Black", "Archivo Black", sans-serif';
    g.fillText(String(numero).padStart(2, '0'), W / 2, 156);
    g.fillStyle = or;
    g.fillRect(W / 2 - 34, 184, 68, 3);
    // cadre pointillé
    g.save();
    g.setLineDash([16, 11]);
    g.lineWidth = 3;
    g.strokeStyle = 'rgba(242, 240, 234, 0.42)';
    cheminArrondi(g, 62, 236, W - 124, 330, 22);
    g.stroke();
    g.restore();
    // pictogramme « image » : cadre, montagnes, soleil
    const cx = W / 2, cy = 401;
    g.lineWidth = 6;
    g.lineJoin = 'round';
    g.strokeStyle = or;
    cheminArrondi(g, cx - 84, cy - 62, 168, 124, 14);
    g.stroke();
    g.beginPath();
    g.moveTo(cx - 70, cy + 46); g.lineTo(cx - 22, cy - 4); g.lineTo(cx + 8, cy + 24);
    g.lineTo(cx + 34, cy + 2); g.lineTo(cx + 70, cy + 46);
    g.stroke();
    g.beginPath();
    g.arc(cx + 38, cy - 28, 13, 0, Math.PI * 2);
    g.stroke();
    // libellés
    g.fillStyle = or;
    espace('3px');
    g.font = '900 56px "Arial Black", "Archivo Black", sans-serif';
    g.fillText('CAPTURE', W / 2, 664);
    g.fillStyle = argent;
    espace('8px');
    g.font = '500 36px "JetBrains Mono", ui-monospace, monospace';
    g.fillText('À VENIR', W / 2, 726);
    espace('0px');
  }
  // biseau d'or, filet intérieur et coins de cadrage
  cheminArrondi(g, 3, 3, W - 6, H - 6, R);
  g.lineWidth = 4;
  g.strokeStyle = or;
  g.stroke();
  cheminArrondi(g, 15, 15, W - 30, H - 30, R - 12);
  g.lineWidth = 1.5;
  g.strokeStyle = 'rgba(216, 182, 106, 0.38)';
  g.stroke();
  g.strokeStyle = 'rgba(242, 240, 234, 0.85)';
  g.lineWidth = 4;
  g.lineCap = 'round';
  const m = 34, b = 40;
  for (const [x, y, sx, sy] of [[m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]]) {
    g.beginPath();
    g.moveTo(x, y + sy * b); g.lineTo(x, y); g.lineTo(x + sx * b, y);
    g.stroke();
  }
}

// Charge une image même origine. Pas de ctx.charger.image ici : il attend img.decode(), qui ne se résout
// jamais dans un onglet en arrière-plan (mesuré) ; onload suffit pour dessiner dans un canvas.
function chargerImage(ctx, url) {
  return new Promise((ok, ko) => {
    const im = new Image();
    im.decoding = 'async';
    im.onload = () => ok(im);
    im.onerror = () => ko(new Error('image ' + url));
    im.src = url;
  });
}

// ================================================================ bulles et vapeur (pool CPU, un appel de dessin)
// Catégories : 0 colonnes du Trait, 1 traînée de l'hélice, 2 rafales (tonneau, départ), 3 vapeur de la trempe.
function creerBulles(U, caps, rng) {
  const capsTab = [caps.colonne, caps.trainee, caps.rafale, caps.vapeur];
  const N = capsTab.reduce((a, b) => a + b, 0);
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3));
  geo.setIndex([0, 1, 2, 2, 1, 3]);
  const aPos = new Float32Array(N * 3), aInfo = new Float32Array(N * 4);
  const attPos = new THREE.InstancedBufferAttribute(aPos, 3);
  const attInfo = new THREE.InstancedBufferAttribute(aInfo, 4);
  attPos.setUsage(THREE.DynamicDrawUsage);
  attInfo.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aPos', attPos);
  geo.setAttribute('aInfo', attInfo);
  geo.instanceCount = 0;
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -20, 0), 1e4);

  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    uTeinteBulle: { value: new THREE.Color('#BFE6FF') },
    uTeinteVapeur: { value: new THREE.Color('#EAF6FF') },
    uFlash: { value: 0 },
    uProjEchelle: { value: 1000 },
  }]);
  if (U.uProjEchelle) uniforms.uProjEchelle = U.uProjEchelle;
  const mat = new THREE.ShaderMaterial({
    uniforms, vertexShader: BULLES_VERT, fragmentShader: BULLES_FRAG,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: true,
  });
  mat.customProgramCacheKey = () => 'delta-bulles-v1';
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'delta-bulles';
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  mesh.raycast = () => {};

  // état CPU
  const px = new Float32Array(N), py = new Float32Array(N), pz = new Float32Array(N);
  const vx = new Float32Array(N), vy = new Float32Array(N), vz = new Float32Array(N);
  const age = new Float32Array(N), vie = new Float32Array(N), t0 = new Float32Array(N);
  const mont = new Float32Array(N), gr = new Float32Array(N);
  const typ = new Uint8Array(N), cat = new Uint8Array(N);
  const libres = [];
  for (let i = N - 1; i >= 0; i--) libres.push(i);
  const actifs = new Int32Array(N);
  let nActifs = 0;
  const parCat = [0, 0, 0, 0];

  function emettre(c, x, y, z, ivx, ivy, ivz, taille, duree, type = 0) {
    if (parCat[c] >= capsTab[c] || !libres.length) return false;
    const i = libres.pop();
    px[i] = x; py[i] = y; pz[i] = z;
    vx[i] = ivx; vy[i] = ivy; vz[i] = ivz;
    age[i] = 0; vie[i] = Math.max(0.1, duree); t0[i] = taille;
    mont[i] = 0.75 + rng() * 0.65;
    gr[i] = rng();
    typ[i] = type; cat[i] = c;
    actifs[nActifs++] = i;
    parCat[c]++;
    return true;
  }

  function update(dt) {
    let n = 0;
    const kv = 1 - Math.exp(-1.6 * dt), kh = Math.exp(-1.3 * dt), kvap = Math.exp(-2.2 * dt);
    for (let k = 0; k < nActifs;) {
      const i = actifs[k];
      age[i] += dt;
      if (age[i] >= vie[i] || py[i] > -0.12) {
        libres.push(i);
        parCat[cat[i]]--;
        actifs[k] = actifs[--nActifs];
        continue;
      }
      const a = age[i], g = gr[i];
      let taille, alpha;
      if (typ[i] === 0) {
        vy[i] += (mont[i] - vy[i]) * kv;
        vx[i] *= kh; vz[i] *= kh;
        px[i] += (vx[i] + Math.sin(a * (5 + g * 4) + g * 20) * 0.22) * dt;
        pz[i] += (vz[i] + Math.cos(a * (4.3 + g * 3) + g * 13) * 0.22) * dt;
        py[i] += vy[i] * dt;
        taille = t0[i] * (1 + a * 0.03);
        alpha = Math.min(1, a / 0.15) * (1 - lisse(0.75, 1, a / vie[i])) * 0.9;
      } else {
        vx[i] *= kvap; vz[i] *= kvap;
        vy[i] = vy[i] * kvap + 0.35 * dt;
        px[i] += vx[i] * dt; py[i] += vy[i] * dt; pz[i] += vz[i] * dt;
        const f = a / vie[i];
        taille = t0[i] * (1 + 1.6 * easeOutCubic(f));
        alpha = 0.18 * Math.min(1, a / 0.08) * Math.pow(1 - f, 1.5);
      }
      aPos[n * 3] = px[i]; aPos[n * 3 + 1] = py[i]; aPos[n * 3 + 2] = pz[i];
      aInfo[n * 4] = taille; aInfo[n * 4 + 1] = alpha; aInfo[n * 4 + 2] = typ[i]; aInfo[n * 4 + 3] = g;
      n++; k++;
    }
    geo.instanceCount = n;
    attPos.needsUpdate = true;
    attInfo.needsUpdate = true;
  }

  function vider() {
    for (let k = 0; k < nActifs; k++) libres.push(actifs[k]);
    nActifs = 0;
    parCat[0] = parCat[1] = parCat[2] = parCat[3] = 0;
    geo.instanceCount = 0;
  }

  return {
    mesh, emettre, update, vider, uniforms,
    dispose() { if (mesh.parent) mesh.parent.remove(mesh); geo.dispose(); mat.dispose(); },
  };
}

// ================================================================ creer (6.6.1)
export async function creer(ctx) {
  ctx = ctx || {};
  const basse = ctx.qualite === 'basse';
  const origine = ctx.origine && ctx.origine.isVector3 ? ctx.origine : new THREE.Vector3(0, 0, -3000);
  const contenu = ctx.contenu && typeof ctx.contenu === 'object' ? ctx.contenu : {};
  let reduit = !!ctx.reduit;
  try { if (!reduit && typeof matchMedia === 'function') reduit = matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { /* rien */ }
  const alea = (g) => {
    try { if (typeof ctx.aleatoire === 'function') { const r = ctx.aleatoire(g); if (typeof r === 'function') return r; } } catch (e) { /* repli */ }
    return mulberry32(g);
  };
  const ceder = async () => { try { if (typeof ctx.ceder === 'function') await ctx.ceder(); } catch (e) { /* rien */ } };
  const jouer = (nom, params) => { try { if (ctx.son && typeof ctx.son.jouer === 'function') ctx.son.jouer(nom, params); } catch (e) { /* son absent */ } };
  const rig = ctx.rig || null;

  const groupe = new THREE.Group();
  groupe.name = 'chapitre-delta';
  const aLiberer = [];    // géométries, matériaux et textures propres au chapitre
  const retraits = [];    // fonctions de retrait des objets interactifs

  // ---------------------------------------------------------------- utilitaires (imports dynamiques)
  const [mUni, mMat, mTrait, mGeo, mSil, mTexte, mSm, mPart, mBruit, mBGU] = await Promise.all([
    importer('../util/uniformes.js'), importer('../util/materiaux.js'), importer('../util/trait.js'),
    importer('../util/geometrie.js'), importer('../util/silhouettes.js'), importer('../util/texte3d.js'),
    importer('../util/sousmarin.js'), importer('../util/particules.js'), importer('../util/bruit.js'),
    importer('three/addons/utils/BufferGeometryUtils.js'),
  ]);
  const U = ctx.U || (mUni && mUni.U) || {
    uTemps: { value: 0 }, uFlash: { value: 0 }, uFlashLent: { value: 0 }, uFlashCouleur: { value: new THREE.Color('#DDF3FF') },
    uProjEchelle: { value: 1000 }, uBruit2D: { value: null }, uBruit3D: { value: null },
  };
  const bruitPret = () => !!(U.uBruit2D && U.uBruit2D.value);
  const hauteurFond = fabriqueHauteur(mBruit);
  await ceder();

  // ================================================================ dôme d'abysse (suit la caméra)
  const uniDome = {
    uBrume: { value: new THREE.Color('#1B6478') },
    uHaut: { value: new THREE.Color('#A8DCD2').multiplyScalar(0.8) },     // vers la surface : clair, un peu doré
    uFlashCouleur: { value: new THREE.Color('#9FD8FF') },
    uFlash: { value: 0 },
  };
  const matDome = new THREE.ShaderMaterial({
    uniforms: uniDome, vertexShader: DOME_VERT, fragmentShader: DOME_FRAG,
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
  });
  matDome.customProgramCacheKey = () => 'delta-dome-v2';
  const geoDome = basse ? new THREE.SphereGeometry(140, 20, 10) : new THREE.SphereGeometry(140, 32, 16);
  aLiberer.push(matDome, geoDome);
  const dome = new THREE.Mesh(geoDome, matDome);
  dome.name = 'delta-dome';
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  dome.raycast = () => {};
  const _camDome = new THREE.Vector3();
  dome.onBeforeRender = function (renderer, scene, camera) {
    if (scene && scene.fog && scene.fog.color) uniDome.uBrume.value.copy(scene.fog.color);   // suit l'éclair
    if (!camera || !camera.matrixWorld) return;
    _camDome.setFromMatrixPosition(camera.matrixWorld).sub(origine);
    dome.position.copy(_camDome);
    dome.updateMatrixWorld();      // avant le calcul de modelViewMatrix par le renderer
  };
  groupe.add(dome);

  // ================================================================ surface vue d'en dessous
  const segS = basse ? 64 : 128;
  const geoSurface = new THREE.PlaneGeometry(200, 200, segS, segS);
  geoSurface.rotateX(Math.PI / 2);          // normale vers le bas : face visible depuis l'eau
  const uniSurface = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    uFenetre: { value: new THREE.Color('#FFC690').multiplyScalar(1.3) },    // le ciel couchant à travers la fenêtre de Snell
    uReflet: { value: new THREE.Color('#1B6478').multiplyScalar(1.1) },
    uGlace: { value: new THREE.Color('#9FD8FF') },
    uFlashS: { value: 0 },
    uImpacts: { value: 0 },          // plus de pluie au-dessus (coucher de soleil)
    uTrempe: { value: new THREE.Vector4(POINTS_TRAIT[0][0], 0, POINTS_TRAIT[0][2], 0) },
    uRect: { value: new THREE.Vector4(RECT_NEF[0], RECT_NEF[1], RECT_NEF[2], RECT_NEF[3]) },
    uRectForce: { value: 0 },
    uPres: { value: 1 },
    uBruitPret: { value: 0 },
    uTemps: { value: 0 },
    uBruit2D: { value: null },
  }]);
  if (U.uTemps) uniSurface.uTemps = U.uTemps;
  if (U.uBruit2D) uniSurface.uBruit2D = U.uBruit2D;
  const matSurface = new THREE.ShaderMaterial({
    uniforms: uniSurface, vertexShader: SURFACE_VERT, fragmentShader: SURFACE_FRAG, fog: true, side: THREE.FrontSide,
  });
  matSurface.customProgramCacheKey = () => 'delta-surface-v1';
  matSurface.userData.gravure = false;
  aLiberer.push(geoSurface, matSurface);
  const surface = new THREE.Mesh(geoSurface, matSurface);
  surface.name = 'delta-surface';
  surface.raycast = () => {};
  groupe.add(surface);

  // ================================================================ rayons divins (éventail depuis la surface)
  const uniRayons = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    uOpacite: { value: 0.09 },
    uCouleur: { value: new THREE.Color('#FFE2B4') },                         // rayons dorés du soleil couchant
    uBruitPret: { value: 0 },
    uTemps: { value: 0 },
    uBruit2D: { value: null },
  }]);
  if (U.uTemps) uniRayons.uTemps = U.uTemps;
  if (U.uBruit2D) uniRayons.uBruit2D = U.uBruit2D;
  let rayons = null;
  {
    const rngR = alea(3301);
    const n = basse ? 6 : 10, nv = n * 4;
    const aHaut = new Float32Array(nv * 3), aBas = new Float32Array(nv * 3), aCoin = new Float32Array(nv * 2);
    const aLarg = new Float32Array(nv * 2), aGraine = new Float32Array(nv), pos = new Float32Array(nv * 3);
    const idx = [];
    const coins = [[-1, 0], [1, 0], [-1, 1], [1, 1]];
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + rngR() * 0.5;
      const rH = 0.8 + rngR() * 3.2;
      const hx = -1 + Math.cos(a) * rH, hz = -1 + Math.sin(a) * rH * 0.8;
      const ecart = 0.08 + rngR() * 0.22;
      const d = new THREE.Vector3(0.12 + Math.cos(a) * ecart, -1, 0.06 + Math.sin(a) * ecart).normalize();
      const H = [hx, -0.2, hz], B = [hx + d.x * 40, -0.2 + d.y * 40, hz + d.z * 40];
      const wH = 1.2 + rngR() * 0.8, wB = 2.4 + rngR() * 1.8, gR = rngR() * 10;
      for (let c = 0; c < 4; c++) {
        const v = k * 4 + c;
        aHaut.set(H, v * 3); aBas.set(B, v * 3);
        aCoin[v * 2] = coins[c][0]; aCoin[v * 2 + 1] = coins[c][1];
        aLarg[v * 2] = wH; aLarg[v * 2 + 1] = wB;
        aGraine[v] = gR;
        const t = coins[c][1];
        pos[v * 3] = lerp(H[0], B[0], t); pos[v * 3 + 1] = lerp(H[1], B[1], t); pos[v * 3 + 2] = lerp(H[2], B[2], t);
      }
      const b0 = k * 4;
      idx.push(b0, b0 + 1, b0 + 2, b0 + 2, b0 + 1, b0 + 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aHaut', new THREE.BufferAttribute(aHaut, 3));
    geo.setAttribute('aBas', new THREE.BufferAttribute(aBas, 3));
    geo.setAttribute('aCoin', new THREE.BufferAttribute(aCoin, 2));
    geo.setAttribute('aLarg', new THREE.BufferAttribute(aLarg, 2));
    geo.setAttribute('aGraine', new THREE.BufferAttribute(aGraine, 1));
    geo.setIndex(idx);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(-1, -20, -1), 48);
    const mat = new THREE.ShaderMaterial({
      uniforms: uniRayons, vertexShader: RAYONS_VERT, fragmentShader: RAYONS_FRAG,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: true,
      forceSinglePass: true,   // additif : l'ordre des faces n'importe pas, une seule passe
    });
    mat.customProgramCacheKey = () => 'delta-rayons-v1';
    aLiberer.push(geo, mat);
    rayons = new THREE.Mesh(geo, mat);
    rayons.name = 'delta-rayons';
    rayons.frustumCulled = false;
    rayons.renderOrder = 4;
    rayons.raycast = () => {};
    groupe.add(rayons);
  }
  await ceder();

  // ================================================================ le fond : terrain gravé, caustiques
  const uniCaus = {
    uCausForce: { value: 0.45 },   // 0,6 → 0,45 (luminance) : les caustiques restent lisibles sur le gravier
    uCausPret: { value: 0 },
    uCausTeinte: { value: new THREE.Color('#FFE8C4') },
  };
  const etendreCaustiques = (shader) => {
    Object.assign(shader.uniforms, uniCaus);
    shader.fragmentShader = CAUS_DECL + shader.fragmentShader.replace('#include <emissivemap_fragment>', CAUS_CODE);
  };
  let matFond = null;
  try {
    if (mMat && typeof mMat.pierre === 'function') {
      matFond = mMat.pierre({ couleur: '#8A7A66', rugosite: 0.9, gravure: 0.7, envMapIntensity: 0.2, cle: 'delta-fond-caustiques', etendre: etendreCaustiques });
    }
  } catch (e) { avertir('matériau pierre indisponible', e); matFond = null; }
  if (!matFond) {
    matFond = new THREE.MeshStandardMaterial({ color: new THREE.Color('#8A7A66'), roughness: 0.9, metalness: 0, envMapIntensity: 0.2 });
  }
  aLiberer.push(matFond);

  const segF = basse ? 48 : 96;
  let geoFond = null;
  try {
    if (mGeo && typeof mGeo.terrain === 'function') geoFond = mGeo.terrain({ taille: [120, 120], segments: [segF, segF], hauteur: hauteurFond, ao: true });
  } catch (e) { avertir('terrain', e); geoFond = null; }
  if (!geoFond) geoFond = terrainRepli(120, segF, hauteurFond);
  aLiberer.push(geoFond);
  const fond = new THREE.Mesh(geoFond, matFond);
  fond.name = 'delta-fond';
  fond.receiveShadow = true;
  fond.raycast = () => {};
  groupe.add(fond);
  await ceder();

  // Rochers instanciés (70, 34 en basse)
  {
    const rngC = alea(3302);
    const nb = basse ? 34 : 70;
    let geos = null;
    try { if (mGeo && typeof mGeo.rochers === 'function') geos = mGeo.rochers(3, { graine: 3303 }); } catch (e) { geos = null; }
    if (!geos || !geos.length) geos = [new THREE.IcosahedronGeometry(0.5, 1)];
    const listes = geos.map(() => []);
    const zones = [[-27, -22, 5], [-3, -7.5, 3.5], [8, 6, 5], [-9, 8, 6], [14, -10, 6], [0, -18, 7], [22, 2, 6]];
    for (let i = 0; i < nb; i++) {
      const z0 = zones[i % zones.length];
      const g1 = rngC() + rngC() - 1, g2 = rngC() + rngC() - 1;
      const x = z0[0] + g1 * z0[2] * 1.6, z = z0[1] + g2 * z0[2] * 1.6;
      const s = 0.3 + Math.pow(rngC(), 2.2) * 2.3;
      listes[i % geos.length].push({
        position: [x, hauteurFond(x, z) + 0.04, z],
        rotation: [(rngC() - 0.5) * 0.4, rngC() * Math.PI * 2, (rngC() - 0.5) * 0.4],
        scale: [s * (0.85 + rngC() * 0.4), s * (0.7 + rngC() * 0.5), s * (0.85 + rngC() * 0.4)],
      });
    }
    geos.forEach((g, k) => {
      if (!listes[k].length) { g.dispose(); return; }
      let mesh = null;
      try {
        if (mGeo && typeof mGeo.instancier === 'function') mesh = mGeo.instancier(g, matFond, listes[k]);
      } catch (e) { mesh = null; }
      if (!mesh) {
        mesh = new THREE.InstancedMesh(g, matFond, listes[k].length);
        const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
        listes[k].forEach((tr, i) => {
          e.set(tr.rotation[0], tr.rotation[1], tr.rotation[2], 'YXZ');
          q.setFromEuler(e);
          m.compose(v3(tr.position), q, v3(tr.scale));
          mesh.setMatrixAt(i, m);
        });
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
      }
      mesh.name = 'delta-rochers-' + k;
      mesh.receiveShadow = true;
      mesh.raycast = () => {};
      aLiberer.push(g);
      groupe.add(mesh);
    });
  }
  await ceder();

  // Coraux-cierges argentés (30, 16 en basse) : fusionnés en un seul appel
  {
    let matCoraux = null;
    try {
      if (mMat && typeof mMat.gravure === 'function') matCoraux = mMat.gravure({ couleur: '#8E949C', rugosite: 0.5, metal: 0.25, gravure: 0.5, envMapIntensity: 0.45 });
    } catch (e) { matCoraux = null; }
    if (!matCoraux) matCoraux = new THREE.MeshStandardMaterial({ color: new THREE.Color('#8E949C'), roughness: 0.5, metalness: 0.25 });
    aLiberer.push(matCoraux);
    const geos = geometriesCoraux(alea(3304), basse ? 16 : 30, hauteurFond);
    let fus = null;
    try { if (mBGU && typeof mBGU.mergeGeometries === 'function') fus = mBGU.mergeGeometries(geos, false); } catch (e) { fus = null; }
    if (fus) {
      for (const g of geos) g.dispose();
      fus.computeBoundingSphere();
      aLiberer.push(fus);
      const coraux = new THREE.Mesh(fus, matCoraux);
      coraux.name = 'delta-coraux';
      coraux.receiveShadow = true;
      coraux.raycast = () => {};
      groupe.add(coraux);
    } else {
      for (const g of geos) {
        aLiberer.push(g);
        const m = new THREE.Mesh(g, matCoraux);
        m.raycast = () => {};
        groupe.add(m);
      }
    }
  }

  // Arche de roche torsadée (bonus, haute uniquement)
  if (!basse) {
    try {
      const geoArche = geometrieArche(hauteurFond, 72, 10);
      aLiberer.push(geoArche);
      const arche = new THREE.Mesh(geoArche, matFond);
      arche.name = 'delta-arche';
      arche.receiveShadow = true;
      arche.raycast = () => {};
      groupe.add(arche);
    } catch (e) { avertir('arche', e); }
  }
  await ceder();

  // Colonnade engloutie (la caméra la longe en suivant le Trait vers Ε) : un seul appel de dessin
  try {
    const geos = geometriesColonnade(hauteurFond, alea(3309), basse);
    let fus = null;
    try { if (mBGU && typeof mBGU.mergeGeometries === 'function') fus = mBGU.mergeGeometries(geos, false); } catch (e) { fus = null; }
    if (fus) {
      for (const g of geos) g.dispose();
      fus.computeBoundingSphere();
      aLiberer.push(fus);
      const colonnade = new THREE.Mesh(fus, matFond);
      colonnade.name = 'delta-colonnade';
      colonnade.receiveShadow = true;
      colonnade.raycast = () => {};
      groupe.add(colonnade);
    } else {
      for (const g of geos) {
        aLiberer.push(g);
        const m = new THREE.Mesh(g, matFond);
        m.raycast = () => {};
        groupe.add(m);
      }
    }
  } catch (e) { avertir('colonnade', e); }
  await ceder();

  // ================================================================ le héros : le sous-marin Classic
  const pivotSM = new THREE.Group();
  pivotSM.name = 'delta-pivot-sous-marin';
  pivotSM.position.set(CENTRE_SM[0], CENTRE_SM[1], CENTRE_SM[2]);
  pivotSM.rotation.set(0, LACET_SM, 0, 'YZX');
  groupe.add(pivotSM);
  let sm = null;
  try {
    if (mSm && typeof mSm.charger === 'function') sm = await mSm.charger(ctx, { longueur: LONGUEUR_SM });
  } catch (e) { avertir('sous-marin', e); sm = null; }
  // Le rendu de la coque (jaune franc, lumière douce, reflets discrets, comme dans le jeu) est réglé par
  // sousmarin.js : le chapitre n'y touche plus (l'ancienne env map à 0,35 faisait le reflet sur toute la coque).
  if (!sm || !sm.groupe) {
    // repli ultime : une capsule jaune (le module sousmarin.js est absent)
    const g = new THREE.CapsuleGeometry(0.55, LONGUEUR_SM - 1.1, 6, 16);
    g.rotateZ(Math.PI / 2);
    const m = new THREE.MeshStandardMaterial({ color: new THREE.Color('#F2C230'), roughness: 0.45, envMapIntensity: 0.35 });
    m.userData.oeuvre = true;
    aLiberer.push(g, m);
    const gr = new THREE.Group();
    gr.add(new THREE.Mesh(g, m));
    sm = {
      groupe: gr, nez: new THREE.Vector3(LONGUEUR_SM / 2, 0, 0), sommet: new THREE.Vector3(0, 0.6, 0),
      setHumeur() {}, regarder() {}, setPhare() {}, setHelice() {}, update() {}, dispose() {}, repli: true,
    };
  }
  pivotSM.add(sm.groupe);
  // compensation de l'exposition du chapitre (0,95) : la coque et l'hélice gardent leur éclat d'origine
  try {
    const uLook = sm.coque && sm.coque.material && sm.coque.material.uniforms;
    if (uLook && uLook.uSmGain) uLook.uSmGain.value *= 1.05;
  } catch (e) { /* rien */ }
  const nezSM = sm.nez && sm.nez.isVector3 ? sm.nez.clone() : new THREE.Vector3(LONGUEUR_SM / 2, 0, 0);
  const sommetSM = sm.sommet && sm.sommet.isVector3 ? sm.sommet.clone() : new THREE.Vector3(0, 0.6, 0);
  // lampe rouge du périscope : la branche du Trait vient l'embraser, elle lance le faisceau d'analyse
  const lampeSM = sm.lampe && sm.lampe.isVector3 ? sm.lampe.clone() : sommetSM.clone().add(new THREE.Vector3(0.12, -0.15, 0));
  pivotSM.updateMatrix();
  const lampeRepos = lampeSM.clone().applyMatrix4(pivotSM.matrix);
  // Silhouette de la coque au repos (coordonnées du chapitre), pour le cadrage paysage (voir CADRE, camera()) :
  // environ 360 sommets de la coque et de l'hélice, sans le visage ni le faisceau (additifs)
  const ptsCoque = (() => {
    const out = [];
    try {
      const v = new THREE.Vector3(), m = new THREE.Matrix4();
      sm.groupe.updateMatrix();
      sm.groupe.traverse((o) => {
        if (!o.isMesh || o === sm.scan || !o.geometry || !o.geometry.attributes.position) return;
        if (o.material && o.material.blending === THREE.AdditiveBlending) return;
        // matrice locale jusqu'au sous-marin, puis la pose de repos du pivot
        m.identity();
        for (let n = o; n && n !== pivotSM; n = n.parent) { if (n.matrixAutoUpdate) n.updateMatrix(); m.premultiply(n.matrix); }
        m.premultiply(pivotSM.matrix);
        const pos = o.geometry.attributes.position;
        const pas = Math.max(1, Math.ceil(pos.count / (o === sm.coque ? 300 : 30)));
        for (let i = 0; i < pos.count; i += pas) {
          v.fromBufferAttribute(pos, i).applyMatrix4(m);
          out.push(v.x, v.y, v.z);
        }
      });
    } catch (e) { avertir('silhouette de la coque', e); }
    return new Float32Array(out);
  })();
  // Silhouette du périscope au repos (coordonnées du chapitre) : tous les sommets à moins de 0,62 m sous son
  // sommet (coude, lampe, tuyau et sa bague, sans le kiosque), 240 au plus. La rangée d'écrans se pose à sa
  // droite (voir majRangeeEcrans) : le tuyau passait devant la première carte et coupait « CAPTURE ».
  const ptsPeriscope = (() => {
    const out = [];
    try {
      const v = new THREE.Vector3(), m = new THREE.Matrix4();
      sm.groupe.traverse((o) => {
        if (!o.isMesh || o === sm.scan || !o.geometry || !o.geometry.attributes.position) return;
        if (o.material && o.material.blending === THREE.AdditiveBlending) return;
        m.identity();
        for (let n = o; n && n !== pivotSM; n = n.parent) { if (n.matrixAutoUpdate) n.updateMatrix(); m.premultiply(n.matrix); }
        m.premultiply(pivotSM.matrix);
        const pos = o.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(m);
          if (v.y > lampeRepos.y - 1.2) out.push(v.x, v.y, v.z);
        }
      });
    } catch (e) { avertir('silhouette du périscope', e); }
    let yMax = -Infinity;
    for (let i = 1; i < out.length; i += 3) yMax = Math.max(yMax, out[i]);
    const res = [];
    for (let i = 0; i < out.length; i += 3) if (out[i + 1] > yMax - 0.62) res.push(out[i], out[i + 1], out[i + 2]);
    const n = res.length / 3, pas = Math.max(1, Math.ceil(n / 240)), sel = [];
    for (let i = 0; i < n; i += pas) sel.push(res[i * 3], res[i * 3 + 1], res[i * 3 + 2]);
    return new Float32Array(sel);
  })();
  await ceder();

  // Proxy de survol / glisser / clic (capsule invisible : rayon bon marché)
  const geoProxy = new THREE.CapsuleGeometry(0.7, LONGUEUR_SM - 1.4, 4, 12);
  geoProxy.rotateZ(Math.PI / 2);
  const matProxy = new THREE.MeshBasicMaterial({ visible: false });
  aLiberer.push(geoProxy, matProxy);
  const proxySM = new THREE.Mesh(geoProxy, matProxy);
  proxySM.name = 'delta-proxy-sous-marin';
  pivotSM.add(proxySM);

  // ================================================================ la lunette de plongée
  const baseLunette = new THREE.Group();
  baseLunette.name = 'delta-lunette';
  baseLunette.position.set(CENTRE_SM[0], CENTRE_SM[1] + LUNETTE.decalageY, CENTRE_SM[2]);
  const inclinaisonLunette = new THREE.Group();
  inclinaisonLunette.rotation.x = LUNETTE.inclinaison;   // équivaut à −72° autour de X pour un anneau dans XY
  const rotLunette = new THREE.Group();
  baseLunette.add(inclinaisonLunette);
  inclinaisonLunette.add(rotLunette);
  groupe.add(baseLunette);

  let anneau = null;
  // zone d'effacement de la lunette (voir ZONE_DECL) : partagée par l'anneau et ses graduations
  const uZoneLun = { value: new THREE.Vector4(0, 0, 2, 0) };
  const uDlResolution = U.uResolution && U.uResolution.value ? U.uResolution : { value: new THREE.Vector2(1, 1) };
  {
    const geo = geometrieLunette(basse ? 64 : 96, basse ? 1 : 3);
    // texte circulaire SDF (canvas polaire)
    let sdf = null;
    try {
      if (mTexte && typeof mTexte.texteCirculaire === 'function') {
        if (typeof mTexte.chargerPolices === 'function') { try { await mTexte.chargerPolices(); } catch (e) { /* repli Georgia / mono système */ } }
        await ceder();
        const r = mTexte.texteCirculaire({
          texte: texteLunette(contenu), police: '500 64px "JetBrains Mono"',
          rayonInt: LUNETTE.texteInt, rayonExt: LUNETTE.texteExt,
          taille: basse ? 1024 : 2048, budget: basse ? 1.0e6 : 3.0e6, espacement: 0.16,
        });
        if (r && r.texture && !r.vide) sdf = r.texture;   // texture du cache partagé : jamais libérée ici
        if (typeof mTexte.uvRadiaux === 'function') mTexte.uvRadiaux(geo, LUNETTE.texteExt, 'xz');
      }
    } catch (e) { avertir('texte de la lunette', e); sdf = null; }
    if (!sdf) {
      sdf = new THREE.DataTexture(new Uint8Array([0]), 1, 1, THREE.RedFormat, THREE.UnsignedByteType);
      sdf.needsUpdate = true;
      aLiberer.push(sdf);
    }
    const uniLun = {
      uSdfLettres: { value: sdf },
      uLettresActives: { value: sdf.image && sdf.image.width > 1 ? 1 : 0 },
      uOrLettres: { value: new THREE.Color('#F7C66B') },
      uLueurLettres: { value: 0.22 },
    };
    const mat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#060607'), roughness: 0.12, metalness: 0,
      clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.1,
    });
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uniLun);
      sh.uniforms.uZoneLun = uZoneLun;
      sh.uniforms.uDlResolution = uDlResolution;
      sh.vertexShader = 'varying vec3 vDlNormObj;\nvarying vec2 vDlUv;\n' + sh.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\n\tvDlNormObj = normal;\n\tvDlUv = uv;');
      // reflets plafonnés (vernis de la céramique) : au plan de trois quarts avant, le reflet de l'environnement
      // sur le vernis faisait une tache blanche brûlée par le bloom (≈ 30 px) ; à 0,6 (2 sur les lettres d’or) l’éclat reste net
      sh.fragmentShader = LUNETTE_DECL + sh.fragmentShader
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>'
          + '\n\treflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(mix(0.6, 2.0, dlLettre)));'
          + '\n\treflectedLight.indirectSpecular = min(reflectedLight.indirectSpecular, vec3(mix(0.6, 2.0, dlLettre)));'
          + '\n#ifdef USE_CLEARCOAT\n\tclearcoatSpecularDirect = min(clearcoatSpecularDirect, vec3(mix(0.6, 2.0, dlLettre)));'
          + '\n\tclearcoatSpecularIndirect = min(clearcoatSpecularIndirect, vec3(mix(0.6, 2.0, dlLettre)));\n#endif')
        .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + LUNETTE_LETTRES)
        .replace('#include <color_fragment>', '#include <color_fragment>\n\tdiffuseColor.rgb = mix(diffuseColor.rgb, uOrLettres, dlLettre);')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n\troughnessFactor = mix(roughnessFactor, 0.24, dlLettre);')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n\tmetalnessFactor = mix(metalnessFactor, 1.0, dlLettre);')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += uOrLettres * (dlLettre * uLueurLettres);')
        .replace('#include <opaque_fragment>', ZONE_CODE);
    };
    mat.customProgramCacheKey = () => 'delta-lunette-v3';
    mat.userData.oeuvre = true;     // céramique et or : jamais gravés
    mat.userData.gravure = false;
    aLiberer.push(geo, mat);
    anneau = new THREE.Mesh(geo, mat);
    anneau.name = 'delta-lunette-anneau';
    anneau.castShadow = true;
    rotLunette.add(anneau);

    // Graduations d'or poli (59 boîtes) + repère lumineux à midi
    const yFace = LUNETTE.epaisseur / 2;
    // Plafond du spéculaire direct (mesuré au banc) : à 0,5 m de la lumière d'or du nez, l'or poli
    // (clearcoat 0,04) montait à 200–2 400 en HDR ; quelques dizaines de pixels voilaient tout l'écran
    // par le bloom (+0,04 de luminance). À 4, l'éclat reste au-dessus du seuil : il brille sans voiler.
    const plafonnerSpeculaire = (shader) => {
      const ancre = '#include <lights_fragment_end>';
      if (!shader.fragmentShader.includes(ancre)) return;
      shader.fragmentShader = shader.fragmentShader.replace(ancre, ancre
        + '\n\treflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(4.0));'
        + '\n#ifdef USE_CLEARCOAT\n\tclearcoatSpecularDirect = min(clearcoatSpecularDirect, vec3(4.0));\n#endif');
      // les graduations s'effacent avec l'anneau (derrière le bloc HTML, dans la zone du rail)
      if (shader.fragmentShader.includes('#include <opaque_fragment>') && !shader.fragmentShader.includes('dlZoneLun')) {
        shader.uniforms.uZoneLun = uZoneLun;
        shader.uniforms.uDlResolution = uDlResolution;
        shader.fragmentShader = ZONE_DECL + shader.fragmentShader.replace('#include <opaque_fragment>', ZONE_CODE);
      }
    };
    let matGrad = null;
    try {
      if (mMat && typeof mMat.orPoli === 'function') matGrad = mMat.orPoli({ rugosite: 0.2, cle: 'delta-graduations-v2', etendre: plafonnerSpeculaire });
    } catch (e) { matGrad = null; }
    if (!matGrad) {
      matGrad = new THREE.MeshStandardMaterial({ color: new THREE.Color('#F7C66B'), metalness: 1, roughness: 0.22 });
      matGrad.onBeforeCompile = plafonnerSpeculaire;
      matGrad.customProgramCacheKey = () => 'delta-graduations-repli-v2';
    }
    const geoBoite = new THREE.BoxGeometry(1, 1, 1);
    aLiberer.push(matGrad, geoBoite);
    if (matGrad.roughnessMap) aLiberer.push(matGrad.roughnessMap);   // clone propre au matériau (l'image reste partagée)
    const marques = new THREE.InstancedMesh(geoBoite, matGrad, 59);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3();
    const axeY = new THREE.Vector3(0, 1, 0);
    let k = 0;
    for (let i = 1; i < 60; i++) {
      const th = i * 6 * DEG;
      const L = i % 5 === 0 ? 0.32 : 0.18;
      const rc = LUNETTE.rExt - 0.02 - L / 2;
      ps.set(Math.sin(th) * rc, yFace + 0.01, -Math.cos(th) * rc);
      q.setFromAxisAngle(axeY, -th);
      sc.set(0.025, 0.02, L);
      m4.compose(ps, q, sc);
      marques.setMatrixAt(k++, m4);
    }
    marques.instanceMatrix.needsUpdate = true;
    marques.computeBoundingSphere();
    marques.name = 'delta-lunette-graduations';
    marques.raycast = () => {};
    rotLunette.add(marques);
    // ×3 : le bloom en faisait un trait blanc brûlé sur l'anneau ; ×1,6 : il luit en bleu clair
    const matRepere = new THREE.MeshBasicMaterial({ color: new THREE.Color('#9FD8FF').multiplyScalar(1.6) });
    matRepere.userData.oeuvre = true;
    aLiberer.push(matRepere);
    const repere = new THREE.Mesh(geoBoite, matRepere);
    repere.scale.set(0.07, 0.03, 0.34);
    repere.position.set(0, yFace + 0.015, -(LUNETTE.rExt - 0.02 - 0.17));
    repere.name = 'delta-lunette-repere';
    repere.raycast = () => {};
    rotLunette.add(repere);
  }
  await ceder();

  // ================================================================ le Trait (la trempe) et sa branche
  let trait = null, branche = null, uSM = 0.3;
  let brancheDepart = null, brancheArrivee = null;   // extrémités de repos de la branche (lampe au repos)
  const ptsVents = [];
  try {
    if (mTrait && typeof mTrait.creerTrait === 'function') {
      trait = mTrait.creerTrait(ctx, {
        points: POINTS_TRAIT,
        anguleux: false,
        eclair: { niveaux: 2, amplitude: 0.06, segMin: 2, segMax: 4 },
        rayon: [0.06, 0.18],
        etat: 'roche',          // il arrive en or depuis Γ ; la trempe le fait passer à 'eau'
        etincelles: true,
        autoPlat: false,        // filament flottant : jamais de fissure couchée
        graine: 404,
      });
      groupe.add(trait.mesh);
      trait.setProgression(0);
      uSM = trait.uDe(I_SOUS_MARIN);
      const depart = trait.pointA(uSM, new THREE.Vector3());
      const arrivee = lampeRepos.clone().add(new THREE.Vector3(0, 0.02, 0));
      // Point de passage au-dessus de la lampe, côté nez : la branche venait en droite ligne du haut à droite
      // et barrait l'étiquette « CLASSIC — LE PREMIER SOUS-MARIN » (posée à droite du sommet du périscope).
      // Elle passe maintenant au-dessus de l'étiquette, puis plonge sur la lampe par la gauche.
      const passage = arrivee.clone().add(new THREE.Vector3(Math.cos(LACET_SM) * PASSAGE_BRANCHE[1], PASSAGE_BRANCHE[0], -Math.sin(LACET_SM) * PASSAGE_BRANCHE[1]));
      if (typeof mTrait.creerBranche === 'function') {
        // Branche vers la lampe : un filet d'or rallumé (état « veine »), fin, sans étoile à la pointe.
        // En bleu glace à pleine chaleur, le bloom en faisait une traînée blanche (+0,04 de luminance).
        branche = mTrait.creerBranche(ctx, depart, [passage, arrivee], {
          etat: 'veine', rayon: [0.012, 0.034], rayonMinPx: 1.0, graine: 405, autoPlat: false,
          etincellesMax: basse ? 16 : 36, eclatPointe: false,
        });
        try {
          const ub = branche.mesh.material && branche.mesh.material.uniforms;
          if (ub) {
            if (ub.uCoulFusion) ub.uCoulFusion.value.multiplyScalar(0.8);
            if (ub.uCoulChaud) ub.uCoulChaud.value.multiplyScalar(0.5);
            if (ub.uCoulPointe) ub.uCoulPointe.value.multiplyScalar(0.45);
          }
          for (const enfant of branche.mesh.children) {
            const uh = enfant.material && enfant.material.uniforms;
            if (uh && uh.uHaloIntensite) { uh.uHaloIntensite.value *= 0.6; uh.uHaloLargeur.value = Math.min(uh.uHaloLargeur.value, 0.5); }
            if (uh && uh.uCoulA) { uh.uCoulA.value.multiplyScalar(0.6); uh.uCoulB.value.multiplyScalar(0.7); }
          }
        } catch (e) { /* réglages facultatifs */ }
        groupe.add(branche.mesh);
        branche.setProgression(0);
        brancheDepart = depart.clone();
        brancheArrivee = arrivee.clone();
      }
      for (const i of I_VENTS) {
        const u = trait.uDe(i);
        ptsVents.push({ u, p: trait.pointA(u, new THREE.Vector3()), accu: 0 });
      }
    }
  } catch (e) {
    avertir('Trait indisponible', e);
    if (trait) { try { trait.dispose(); } catch (e2) { /* rien */ } }
    trait = null; branche = null;
  }
  if (!ptsVents.length) for (const i of I_VENTS) ptsVents.push({ u: i / (POINTS_TRAIT.length - 1), p: v3(POINTS_TRAIT[i]), accu: 0 });
  // Trait trempé (bleu glace) : sa chaleur presque blanche (chaud #DDF3FF × 5, pointe × 7) et son halo large
  // (0,7 m) faisaient une traînée blanche brûlée par le bloom au-dessus du sous-marin (portrait surtout) et le long
  // de la colonnade. Dans Δ, une fois l'état « eau » atteint (fin de transition : couleurs exactement celles de
  // trait.js), on le recolore en bleu glace saturé, plus sobre, et on resserre son halo : un filament net.
  const REF_EAU = {
    fusion: new THREE.Color('#9FD8FF').multiplyScalar(2.5),
    chaud: new THREE.Color('#DDF3FF').multiplyScalar(5.0),
    pointe: new THREE.Color('#F2FAFF').multiplyScalar(7.0),
    etinA: new THREE.Color('#F2FAFF').multiplyScalar(4.0),
    etinB: new THREE.Color('#9FD8FF').multiplyScalar(2.2),
    halo: [0.24, 0.7],      // intensité, largeur (m) de l'état « eau »
  };
  // bleu clair saturé : composante max ≈ 1,2–1,8 en HDR, la teinte survit au tone mapping (au lieu de virer au blanc)
  const GLACE = {
    fusion: new THREE.Color('#6CC4FF').multiplyScalar(1.15),
    chaud: new THREE.Color('#8AD2FF').multiplyScalar(1.4),
    pointe: new THREE.Color('#BDE6FF').multiplyScalar(1.8),
    etinA: new THREE.Color('#CFEFFF').multiplyScalar(2.2),
    etinB: new THREE.Color('#7CC8FF').multiplyScalar(1.4),
    halo: [0.12, 0.35],
  };
  const memeCouleur = (a, b) => Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b) < 1e-3;
  const enfantTrait = (nom) => (trait && trait.mesh ? trait.mesh.children.find((o) => o.name === nom) : null);
  const haloTrait = enfantTrait('trait-halo'), etinTrait = enfantTrait('trait-etincelles');
  function recolorer(u, ref, cible) { if (u && memeCouleur(u.value, ref)) u.value.copy(cible); }
  function modererTrait() {
    const ut = trait && trait.mesh && trait.mesh.material && trait.mesh.material.uniforms;
    if (!ut) return;
    recolorer(ut.uCoulFusion, REF_EAU.fusion, GLACE.fusion);
    recolorer(ut.uCoulChaud, REF_EAU.chaud, GLACE.chaud);
    recolorer(ut.uCoulPointe, REF_EAU.pointe, GLACE.pointe);
    const ue = etinTrait && etinTrait.material && etinTrait.material.uniforms;
    if (ue) { recolorer(ue.uCoulA, REF_EAU.etinA, GLACE.etinA); recolorer(ue.uCoulB, REF_EAU.etinB, GLACE.etinB); }
    const uh = haloTrait && haloTrait.material && haloTrait.material.uniforms;
    if (uh && uh.uHaloIntensite && uh.uHaloLargeur
        && Math.abs(uh.uHaloIntensite.value - REF_EAU.halo[0]) < 1e-3 && Math.abs(uh.uHaloLargeur.value - REF_EAU.halo[1]) < 1e-3) {
      uh.uHaloIntensite.value = GLACE.halo[0];
      uh.uHaloLargeur.value = GLACE.halo[1];
    }
  }
  await ceder();

  // ================================================================ particules : neige marine, lucioles
  let neige = null, lucioles = null;
  try {
    if (mPart && typeof mPart.creerParticules === 'function') {
      neige = mPart.creerParticules(ctx, {
        nombre: basse ? 800 : 3000, mode: 'wrap', suitCamera: true, boite: [30, 30, 30],
        couleurs: ['#AFC4D4', '#DDE8F0', '#7F93A6'], taille: [1.2, 2.6], opacite: 0.55, additif: true,
        vitesse: 0.15, scintillement: 0.15, bokeh: { net: 5, force: 1.2 }, intensite: 0.6, graine: 3305,
      });
      groupe.add(neige.points);
      lucioles = mPart.creerParticules(ctx, {
        nombre: basse ? 92 : 250, mode: 'orbite', centre: v3(CENTRE_SM), rayon: [3, 7],
        couleurs: [{ couleur: '#9FD8FF', poids: basse ? 80 : 220 }, { couleur: '#FF6FD8', poids: basse ? 12 : 30 }],
        taille: [2.5, 5], opacite: 0.9, additif: true, vitesse: 0.35, scintillement: 0.7,
        bokeh: { net: 8, force: 1 }, intensite: 2.2, flash: 0.3, graine: 3306,
      });
      groupe.add(lucioles.points);
    }
  } catch (e) { avertir('particules', e); }

  // Bulles et vapeur (pool)
  const capsBulles = basse ? { colonne: 100, trainee: 30, rafale: 30, vapeur: 24 } : { colonne: 300, trainee: 80, rafale: 60, vapeur: 40 };
  const rngB = alea(3307);
  const bulles = creerBulles(U, capsBulles, rngB);
  groupe.add(bulles.mesh);
  await ceder();

  // ================================================================ le colosse des abysses (carte silhouette)
  let colosse = null;
  const uLentColosse = { value: 0 }, uFlashColosse = { value: 0 };
  try {
    if (mSil && typeof mSil.carte === 'function') {
      // Écart assumé à (−20, −60, −90), hors champ depuis les plans de repos : placé à 100 m, 17° à gauche
      // de l'axe du regard à la station p = 0,5, dans l'eau vide à gauche du héros (jamais caché derrière lui)
      colosse = mSil.carte(ctx, 'colosse', { hauteur: 60, position: [-92, -60, -15], opaciteRepos: 0.05, pied: 0.2 });
      const u = colosse.material && colosse.material.uniforms;
      if (u) { u.uFlashLent = uLentColosse; u.uFlash = uFlashColosse; }   // sous l'eau, l'éclair est atténué : on le relève
      colosse.raycast = () => {};
      groupe.add(colosse);
    }
  } catch (e) { avertir('colosse', e); colosse = null; }

  // ================================================================ vitrine : logo Depth Blitz + trois écrans
  // Repère qui suit (avec retard) l'azimut de la caméra autour du sous-marin : la composition reste lisible
  // pendant l'orbite (logo en haut à gauche, écrans en haut à droite, au-dessus de la poupe), avec une vraie
  // profondeur (brouillard, parallaxe, le périscope passe devant). En portrait : logo centré, écrans masqués.
  const vitrine = new THREE.Group();
  vitrine.name = 'delta-vitrine';
  vitrine.position.set(CENTRE_SM[0], CENTRE_SM[1], CENTRE_SM[2]);
  groupe.add(vitrine);
  const panneaux = [];       // { mesh, uni, tex, canvas, k, type, base: Vector3, largeur, hauteur }
  const db = contenu.depthBlitz && typeof contenu.depthBlitz === 'object' ? contenu.depthBlitz : {};
  const lienSiteJeu = (() => {
    const l = (db.liens && typeof db.liens.site === 'string' && db.liens.site.trim())
      || (contenu.liens && typeof contenu.liens.siteJeu === 'string' && contenu.liens.siteJeu.trim()) || '';
    return /^https?:\/\//i.test(l) ? l : '';
  })();
  const creerPanneau = (canvas, largeur, hauteur, opts) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.premultiplyAlpha = true;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    const uni = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uImage: { value: null }, uOpacite: { value: 0 }, uGain: { value: opts.gain }, uSat: { value: opts.sat },
      uBrume: { value: opts.brume }, uReflet: { value: opts.reflet }, uPhase: { value: opts.phase || 0 },
      uSurvol: { value: 0 }, uTemps: { value: 0 }, uFlash: { value: 0 }, uFlashCouleur: { value: new THREE.Color('#9FD8FF') },
    }]);
    uni.uImage.value = tex;
    if (U.uTemps) uni.uTemps = U.uTemps;
    const mat = new THREE.ShaderMaterial({
      uniforms: uni, vertexShader: VITRINE_VERT, fragmentShader: VITRINE_FRAG, fog: true,
      transparent: true, premultipliedAlpha: true, depthWrite: false, side: THREE.DoubleSide,
    });
    mat.customProgramCacheKey = () => 'delta-vitrine-v1';
    mat.userData.oeuvre = true;
    mat.userData.gravure = false;
    const geo = new THREE.PlaneGeometry(largeur, hauteur);
    aLiberer.push(tex, mat, geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 5;
    mesh.visible = false;
    mesh.raycast = RAYCAST_NUL;          // activé par majVitrine quand le panneau est visible
    vitrine.add(mesh);
    return { mesh, uni, tex, canvas };
  };
  await attendrePolices();
  // le logo (couleur pleine : c'est une œuvre de Paul)
  try {
    const img = await chargerImage(ctx, new URL('../../assets/depth-blitz-logo.webp', import.meta.url).href)
      .catch(() => chargerImage(ctx, new URL('../../assets/depth-blitz-logo.png', import.meta.url).href));
    const cl = img ? canvasLogo(img) : null;
    if (cl) {
      const larg = VITRINE.logo.largeur / cl.ratioLogo;
      const p = creerPanneau(cl.canvas, larg, larg * cl.ratio, { gain: 1.3, sat: 1.18, brume: 0.35, reflet: 0 });
      p.mesh.name = 'delta-vitrine-logo';
      panneaux.push(Object.assign(p, { type: 'logo', k: -1, base: v3(VITRINE.logo.position), lacet: VITRINE.logo.lacet }));
    }
  } catch (e) { avertir('logo Depth Blitz indisponible', e); }
  // trois écrans au format téléphone : captures du jeu, ou emplacements vides cadrés
  {
    const captures = (Array.isArray(db.captures) ? db.captures : []).slice(0, 3);
    for (let k = 0; k < 3; k++) {
      try {
        const cv = document.createElement('canvas');
        cv.width = ECRAN_PX[0]; cv.height = ECRAN_PX[1];
        dessinerEcran(cv, k + 1, null);
        const p = creerPanneau(cv, VITRINE.ecran[0], VITRINE.ecran[1], { gain: 1.0, sat: 1.0, brume: 0.6, reflet: 1, phase: k * 0.21 });
        p.mesh.name = 'delta-vitrine-ecran-' + k;
        const entree = Object.assign(p, { type: 'ecran', k, base: v3(VITRINE.ecrans[k]), lacet: -0.1 - 0.06 * k });
        panneaux.push(entree);
        const chemin = typeof captures[k] === 'string' ? captures[k].trim() : '';
        if (chemin) {
          chargerImage(ctx, chemin).then((im) => {
            if (!im || !entree.canvas) return;
            dessinerEcran(entree.canvas, k + 1, im);
            entree.tex.needsUpdate = true;
          }).catch((err) => avertir('capture ' + chemin + ' illisible : emplacement vide conservé', err));
        }
      } catch (e) { avertir('écran ' + k, e); }
    }
  }
  await ceder();

  // ================================================================ zone de ciel cliquable (au-dessus du sous-marin)
  const geoCiel = new THREE.PlaneGeometry(70, 70);
  geoCiel.rotateX(-Math.PI / 2);
  const matCiel = new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide });
  aLiberer.push(geoCiel, matCiel);
  const proxyCiel = new THREE.Mesh(geoCiel, matCiel);
  proxyCiel.position.set(CENTRE_SM[0], -16, CENTRE_SM[2]);
  proxyCiel.name = 'delta-proxy-ciel';
  groupe.add(proxyCiel);

  // ================================================================ état de l'animation
  const plansCam = courbeEnP(PLANS, 'p', 'position');
  const ciblesCam = courbeEnP(PLANS, 'p', 'cible');
  const fovCam = pchip(PLANS.map((x) => x.p), PLANS.map((x) => x.fov));
  const depart = courbeEnP(DEPART, 'p', 'v');

  let temps = 0;
  let sensEntree = 1, trempeFaite = false, lueurTrempe = 0;
  let brancheEtat = 0, brancheT = 0;     // 0 rentrée, 1 pousse, 2 arrivée
  let eclatTrait = 1;                    // étoile de la pointe du Trait (s'efface quand la branche prend le relais)
  let phareNiveau = 0, phareAllume = false;   // « phare » = faisceau d'analyse du périscope (plus de phare avant)
  let azVitrine = 0, vitrineInit = false, opaciteVitrine = 0, panneauSurvole = null;
  let lacetCourant = LACET_SM;           // lacet affiché (l'ancre suit le kiosque sans le roulis)
  let pPrec = 0, departFait = false;
  let ancreVisible = false;
  let actif = false;
  // lunette : crans
  let cransPrec = 0, cransInit = false;
  const lunette = { x: 0, v: 0 };
  let lunetteCible = 0, dernierCran = -1;
  // interactions avec le sous-marin
  const glisse = { actif: false, yaw0: 0, pitch0: 0, cibleYaw: 0, ciblePitch: 0, repos: 99 };
  let yawDrag = 0, pitchDrag = 0, vYaw = 0, yawPrec = 0;
  let tonneauT = -1, tonneauSens = 1, dernierSurvolSM = -9;
  let accuTrainee = 0;

  const ambiance = {
    brouillard: { couleur: new THREE.Color('#1B6478'), densite: 0.028 },   // Color modifiée en place (update)
    hemi: { ciel: '#8FD0D8', sol: '#2A4A48', intensite: 0.9 },
    lune: { couleur: '#FFD2A0', intensite: 1.6, direction: [0.35, 1, 0.15] },   // soleil couchant filtré par la surface
    // or[1] : la lumière rouge du faisceau d'analyse (suit le balayage, voir update) ; plus de lumière devant le nez
    or: [
      { position: null, suitTrait: true, couleur: '#9FD8FF', intensite: 100, distance: 22 },
      { position: [lampeRepos.x + 2.5, lampeRepos.y - 0.6, lampeRepos.z + 1.5], suitTrait: false, couleur: '#FF2A1F', intensite: 0, distance: 10 },
    ],
    // lumière de surface adoucie : la coque garde son éclairage doux « comme dans le jeu », sans tache brûlée
    spot: { intensite: 420, couleur: '#FFF2D6', position: [0, -8, 2], cible: [0, -24, 0], angle: 24, penombre: 0.85, distance: 40 },
    ciel: { visible: false, haut: '#0B0E13', horizon: '#1E2631', lueurInterne: 0 },   // le dôme d'abysse le remplace
    pluie: { mode: 'off', intensite: 0, vent: 0, vitesse: 18 },
    eclairs: { actifs: true, intervalle: [9, 15], azimut: [-180, 180], distance: [80, 260], clic: false, sousEau: true, visibles: false },
    ombre: { centre: [0, -27, 0], taille: 22 },
    parallaxe: 0.85,
    decalageCadre: 0.17,   // OMEGA : sous-marin poussé à droite, hors des boutons
    couleurTrait: '#9FD8FF',
    // Bloom de la table 4.3 (post.js applique ses facteurs globaux : force × 0,65, seuil × 1,5, soit
    // un seuil effectif de 1,2 : le Trait et les lucioles bleues passent). Exposition 1,0 (fiche 1,1).
    // Le spéculaire des graduations d'or reste plafonné (sinon le bloom voile l'image). Depuis le retour
    // client, plus de lumière devant le nez : or[1] est la lumière rouge du faisceau d'analyse du périscope.
    // Exposition 0,95 (luminance 0,24 → ~0,17) ; la coque est compensée (uSmGain ×1,05, voir plus haut) :
    // le décor s'assombrit un peu, le sous-marin jaune garde exactement son éclat.
    post: {
      exposition: 0.95, bloom: { force: 0.8, rayon: 0.65, seuil: 0.85 }, contraste: 1.08, saturation: 1.08,
      lift: [0.0, 0.0, 0.0], vignette: 0.25, grain: 0.012, hachures: 0.0,   // pas de hachures d'écran sur l'œuvre
    },
    son: { accord: 'E', pluie: 0, vent: 0, passeBas: 650, reverb: 'eau', couches: { bulles: true, sonar: true, choeur: false } },
  };

  // temporaires (aucune allocation par image)
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();
  const _t = new THREE.Vector3(), _ancre = new THREE.Vector3();
  // bulles de la traînée : juste derrière l'hélice (moyeu fourni par sousmarin.js)
  const helice = sm.helice && sm.helice.isVector3 ? sm.helice.clone().add(new THREE.Vector3(-0.25, 0, 0)) : new THREE.Vector3(-LONGUEUR_SM * 0.62, -0.45, 0);
  const offsetAncre = new THREE.Vector3(0, 0.38, 0);
  const _suivi = new THREE.Vector3(), _scan = new THREE.Vector3(), _camL = new THREE.Vector3();
  const _camS = new THREE.Vector3(), _m4 = new THREE.Matrix4();
  const _bL = new THREE.Vector3(), _bV0 = new THREE.Vector3(), _bV1 = new THREE.Vector3(), _bQ = new THREE.Quaternion();

  // La branche d'or est construite vers la lampe AU REPOS ; le sous-marin flotte (±7,5 cm), tangue et roule :
  // sa pointe flottait au-dessus de la lentille ou s'y enfonçait. Similitude autour de son départ (pointe du
  // Trait, fixe) : la forme reste la même, son extrémité suit la lampe et s'y pose proprement.
  // poids du suivi : nul pendant le tonneau (la lampe fait le tour de la coque), amorti pour éviter tout saut
  let suiviBranche = 1;
  function recalerBranche(dt) {
    if (!branche || !brancheDepart || !brancheArrivee) return;
    suiviBranche = amortir(suiviBranche, tonneauT >= 0 ? 0 : 1, 6, dt);
    _bL.copy(lampeSM).applyMatrix4(pivotSM.matrix);
    _bL.y += 0.02;
    _bL.lerp(brancheArrivee, 1 - suiviBranche);
    _bV0.copy(brancheArrivee).sub(brancheDepart);
    _bV1.copy(_bL).sub(brancheDepart);
    const l0 = _bV0.length(), l1 = _bV1.length();
    if (l0 < 1e-4 || l1 < 1e-4) return;
    _bQ.setFromUnitVectors(_bV0.divideScalar(l0), _bV1.divideScalar(l1));
    const k = l1 / l0;
    const m = branche.mesh;
    m.quaternion.copy(_bQ);
    m.scale.setScalar(k);
    m.position.copy(brancheDepart).sub(_bV1.copy(brancheDepart).multiplyScalar(k).applyQuaternion(_bQ));
  }

  // ================================================================ effets
  function rafale(n, centre, force = 1) {
    for (let i = 0; i < n; i++) {
      const a = rngB() * Math.PI * 2, r = rngB() * 0.9;
      bulles.emettre(2,
        centre.x + Math.cos(a) * r, centre.y + (rngB() - 0.5) * 0.8, centre.z + Math.sin(a) * r,
        Math.cos(a) * (0.4 + rngB()) * force, 0.2 + rngB() * 0.6, Math.sin(a) * (0.4 + rngB()) * force,
        0.02 + rngB() * 0.05, 2.2 + rngB() * 2.0, 0);
    }
  }

  // couleur du point du curseur et de la pointe du rail (hors contrat strict : ui.couleurTrait est facultatif)
  function couleurInterface(hex) {
    try { if (ctx.ui && typeof ctx.ui.couleurTrait === 'function') ctx.ui.couleurTrait(hex); } catch (e) { /* rien */ }
  }

  function declencherTrempe(effets) {
    trempeFaite = true;
    if (trait) trait.setEtat('eau', effets ? 0.6 : 0);
    couleurInterface('#9FD8FF');
    if (!effets) return;
    jouer('trempe');
    lueurTrempe = 1;
    // la vapeur se forme tout le long du premier tronçon (là où la caméra regarde en basculant)
    const E = POINTS_TRAIT[0], P1 = POINTS_TRAIT[1];
    const nV = capsBulles.vapeur;
    for (let i = 0; i < nV; i++) {
      const f = i < nV * 0.3 ? rngB() * 0.08 : 0.05 + rngB() * 0.7;
      bulles.emettre(3,
        lerp(E[0], P1[0], f) + (rngB() - 0.5) * 1.2, Math.min(-0.45, lerp(E[1], P1[1], f)) + (rngB() - 0.5) * 0.6,
        lerp(E[2], P1[2], f) + (rngB() - 0.5) * 1.2,
        (rngB() - 0.5) * 1.6, -0.5 + rngB() * 0.5, (rngB() - 0.5) * 1.6,
        0.22 + rngB() * 0.33, 1.8 + rngB() * 1.0, 1);
    }
    _a.set(lerp(E[0], P1[0], 0.3), -2.4, lerp(E[2], P1[2], 0.3));
    rafale(Math.min(30, capsBulles.rafale), _a, 0.8);
  }

  function frapperSurface() {
    if (!ctx.eclairs || typeof ctx.eclairs.frapper !== 'function') return;
    _a.copy(pivotSM.position);
    _a.x += (rngB() - 0.5) * 12; _a.y = 26 + rngB() * 10; _a.z += (rngB() - 0.5) * 12;
    _a.add(origine);
    try { ctx.eclairs.frapper({ point: _a.clone(), proche: false }); } catch (e) { /* limité */ }
  }

  function cranLunette(n) {
    lunetteCible += n * LUNETTE.cranDeg * DEG;
    if (temps - dernierCran > 0.035) { jouer('cran'); dernierCran = temps; }
  }

  // ================================================================ interactions (6.8.3)
  function enregistrer(objet, opts) {
    if (typeof ctx.interactif !== 'function') return;
    try { const r = ctx.interactif(objet, opts); if (typeof r === 'function') retraits.push(r); } catch (e) { avertir('interactif', e); }
  }
  enregistrer(proxySM, {
    libelle: 'TOURNER',
    survol(on) {
      if (on && temps - dernierSurvolSM > 1.5 && tonneauT < 0) {
        dernierSurvolSM = temps;
        try { sm.setHumeur('surprised', 0.9); } catch (e) { /* rien */ }
      }
    },
    clic() {
      if (tonneauT >= 0 || pPrec > 0.72) return;
      tonneauT = 0;
      tonneauSens = -tonneauSens;
      try { sm.setHumeur('dizzy', 1.1); } catch (e) { /* rien */ }
      jouer('tonneau');
      rafale(Math.min(40, capsBulles.rafale), pivotSM.position, 1.2);
    },
    glisser({ dx = 0, dy = 0, fin = false } = {}) {
      if (!glisse.actif) { glisse.actif = true; glisse.yaw0 = yawDrag; glisse.pitch0 = pitchDrag; }
      glisse.cibleYaw = glisse.yaw0 + dx * 2.4;
      glisse.ciblePitch = clamp(glisse.pitch0 + dy * 0.9, -0.4, 0.4);
      if (fin) { glisse.actif = false; glisse.repos = 0; }
    },
  });
  if (anneau) {
    enregistrer(anneau, { libelle: null, survol(on) { if (on) cranLunette(1); } });
  }
  enregistrer(proxyCiel, { libelle: 'FOUDRE', sonSurvol: false, clic() { frapperSurface(); } });
  // vitrine : un écran ouvre la fiche du jeu ; le logo mène au site du jeu s'il existe, sinon à la fiche
  const ouvrirFicheJeu = (index) => {
    try {
      if (ctx.bus && typeof ctx.bus.dispatchEvent === 'function') {
        ctx.bus.dispatchEvent(new CustomEvent('fiche:ouvrir', { detail: { chapitre: 'delta', index } }));
      } else if (ctx.ui && typeof ctx.ui.ouvrirFiche === 'function') ctx.ui.ouvrirFiche({ chapitre: 'delta', index });
    } catch (err) { avertir('fiche', err); }
  };
  for (const pn of panneaux) {
    enregistrer(pn.mesh, {
      libelle: pn.type === 'logo' && lienSiteJeu ? 'OUVRIR' : 'VOIR',
      survol(on) { pn.uni.uSurvol.value = on ? 1 : 0; panneauSurvole = on ? pn : (panneauSurvole === pn ? null : panneauSurvole); },
      clic() {
        if (opaciteVitrine < 0.3) return;
        if (pn.type === 'logo' && lienSiteJeu) {
          try { window.open(lienSiteJeu, '_blank', 'noopener'); } catch (err) { avertir('site du jeu', err); }
          return;
        }
        ouvrirFicheJeu(pn.k >= 0 ? pn.k : 0);
      },
    });
  }

  // ================================================================ ancre HTML « delta-sous-marin »
  // au-dessus du kiosque : suit la position et le lacet du sous-marin, pas son roulis (le tonneau ne la fait pas tourner)
  const cibleAncre = () => {
    const c = Math.cos(lacetCourant), s = Math.sin(lacetCourant);
    return _ancre.set(
      pivotSM.position.x + sommetSM.x * c + sommetSM.z * s,
      pivotSM.position.y + sommetSM.y + offsetAncre.y,
      pivotSM.position.z - sommetSM.x * s + sommetSM.z * c,
    ).add(origine);
  };
  function majAncre(p, masque) {
    const veut = actif && p > 0.25 && p < 0.72 && masque < 0.5;
    if (veut === ancreVisible || !ctx.ui) return;
    ancreVisible = veut;
    try {
      if (veut && typeof ctx.ui.ancre === 'function') ctx.ui.ancre('delta-sous-marin', cibleAncre);
      else if (!veut && typeof ctx.ui.retirerAncre === 'function') ctx.ui.retirerAncre('delta-sous-marin');
    } catch (e) { avertir('ancre', e); }
  }

  // ================================================================ vitrine : suivi de l'azimut, mise en page, fondu
  const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3();
  // Rangée d'écrans : la dernière carte doit finir avant la zone du rail (W − CADRE.railEcrans px) ; en 16:10 et
  // 16:9 elle passait sous les lettres du rail ou sortait de l'image. La première carte commence à
  // 22 px à droite du périscope (le tuyau passait devant elle et coupait « CAPTURE »). Bords mesurés sur la
  // pose de base (sans décalage, donc sans boucle). La rangée garde sa place si elle tient ; sinon elle se
  // resserre (cartes jusqu'à × 0,62, écarts compris, bord gauche fixe) puis glisse. Le rail a la priorité.
  // (1280 × 720 : × 0,62 ; 1440 × 900 : × 0,70 ; 1920 × 1080 : × 1.)
  // Sans périscope mesuré, elle glisse d'abord de 0,6 m vers la gauche avant de se resserrer.
  let echelleEcrans = 1, glisseEcrans = 0;
  const _e1 = new THREE.Vector3(), _e2 = new THREE.Vector3(), _e3 = new THREE.Vector3(), _q1 = new THREE.Quaternion();
  const _bc = { x: 0, pxM: 0 };
  // bord gauche (cote −1) ou droit (+1) d'une carte en px, et px par mètre le long de l'axe X de la vitrine
  function bordCarte(pn, cote, cam, W) {
    const m = pn.mesh;
    m.position.copy(pn.base);
    m.scale.setScalar(1);
    m.lookAt(cam.position);
    m.rotateY(pn.lacet);
    m.updateMatrixWorld();
    vitrine.getWorldQuaternion(_q1);
    _e3.set(1, 0, 0).applyQuaternion(_q1);              // axe X de la vitrine (droite de l'image)
    let x = cote > 0 ? -Infinity : Infinity, pxM = 0;
    for (const sy of [-0.5, 0.5]) {
      m.localToWorld(_e1.set(VITRINE.ecran[0] * 0.5 * cote, VITRINE.ecran[1] * sy, 0));
      _e2.copy(_e1).sub(_e3);
      _e1.project(cam); _e2.project(cam);
      const x1 = ((_e1.x + 1) / 2) * W, x2 = ((_e2.x + 1) / 2) * W;
      if (Number.isFinite(x1) && (cote > 0 ? x1 > x : x1 < x)) { x = x1; pxM = x1 - x2; }
    }
    _bc.x = x; _bc.pxM = pxM;
    return Number.isFinite(x) && pxM > 1;
  }
  // bord droit du périscope à l'écran (px), pose courante du sous-marin ; −Infinity s'il n'est pas mesurable
  function bordPeriscope(cam, W) {
    let x = -Infinity;
    for (let i = 0; i < ptsPeriscope.length; i += 3) {
      _e1.set(ptsPeriscope[i], ptsPeriscope[i + 1], ptsPeriscope[i + 2]).add(origine).project(cam);
      if (_e1.z > -1 && _e1.z < 1) x = Math.max(x, ((_e1.x + 1) / 2) * W);
    }
    return x;
  }
  // Étiquette « CLASSIC — LE PREMIER SOUS-MARIN » (HTML, posée par l'interface au-dessus du kiosque), relue
  // 5 fois par seconde : la rangée descend pour rester 10 px sous elle (à 1280 × 720, vers p = 0,3, l'étiquette
  // passait sur le haut des cartes 02 et 03 ; l'interface évite le HTML, pas les panneaux 3D)
  let etiq = null, etiqT = -9;
  function boiteEtiquette() {
    if (Math.abs(temps - etiqT) < 0.2) return etiq;
    etiqT = temps;
    etiq = null;
    try {
      const a = ancreVisible && typeof document !== 'undefined' ? document.querySelector('#ancres .ancre[data-ancre="delta-sous-marin"]') : null;
      if (a && !a.classList.contains('cachee')) {
        const r = (a.querySelector('.ancre-libelle') || a).getBoundingClientRect();
        if (r.width > 2 && r.height > 2) etiq = { g: r.left, d: r.right, b: r.bottom };
      }
    } catch (e) { etiq = null; }
    return etiq;
  }
  // descente (m) qui pose le haut des trois cartes (échelle s, pose de base) à 10 px sous l'étiquette
  function descenteSousEtiquette(cam, H, s, gauche, droite) {
    const e = boiteEtiquette();
    if (!e || e.d < gauche || e.g > droite || !(H > 0)) return 0;
    let besoin = 0;
    for (const pn of panneaux) {
      if (pn.type !== 'ecran') continue;
      const m = pn.mesh;
      m.position.copy(pn.base);
      m.scale.setScalar(1);
      m.lookAt(cam.position);
      m.rotateY(pn.lacet);
      m.updateMatrixWorld();
      m.localToWorld(_e1.set(0, VITRINE.ecran[1] * 0.5, 0));
      m.localToWorld(_e2.set(0, 0, 0));
      _e3.copy(_e2); _e3.y -= 1;
      _e1.project(cam); _e2.project(cam); _e3.project(cam);
      const yH = ((1 - _e1.y) / 2) * H, yC = ((1 - _e2.y) / 2) * H, pxMv = ((1 - _e3.y) / 2) * H - yC;
      if (!(pxMv > 1) || !Number.isFinite(yH)) continue;
      const haut = yC - s * (yC - yH);
      besoin = Math.max(besoin, (e.b + 10 - haut) / pxMv);
    }
    return clamp(besoin, 0, 0.5);
  }
  let baisseEcrans = 0;
  function majRangeeEcrans(cam, dt, kPay) {
    let cibleE = 1, cibleG = 0, cibleB = 0;
    const prem = panneaux.find((x) => x.type === 'ecran' && x.k === 0);
    const der = panneaux.find((x) => x.type === 'ecran' && x.k === 2);
    const el = ctx.renderer && ctx.renderer.domElement;
    const W = (el && el.clientWidth) || (typeof window !== 'undefined' ? window.innerWidth : 0);
    if (prem && der && cam && cam.isCamera && kPay > 0.01 && W > 0 && opaciteVitrine > 0.01) {
      let xG = NaN, xD = NaN, pxM = 0;
      if (bordCarte(der, 1, cam, W)) { xD = _bc.x; pxM = _bc.pxM; }
      if (bordCarte(prem, -1, cam, W)) { xG = _bc.x; pxM = pxM > 0 ? (pxM + _bc.pxM) / 2 : _bc.pxM; }
      if (Number.isFinite(xG) && Number.isFinite(xD) && xD > xG && pxM > 1) {
        const R = W - CADRE.railEcrans;
        const xP = bordPeriscope(cam, W);
        const gMin = Number.isFinite(xP) ? xP + 22 : xG - 0.6 * pxM;   // 22 px : marge et flottement du sous-marin
        const largeur = xD - xG;
        cibleE = clamp((R - gMin) / largeur, 0.62, 1);
        const gauche = Math.min(Math.max(xG, gMin), R - cibleE * largeur);
        cibleG = clamp((xG - gauche) / pxM, -1.2, 1.6);   // en mètres, positif vers la gauche
        cibleB = descenteSousEtiquette(cam, (el && el.clientHeight) || 0, cibleE, gauche, gauche + cibleE * largeur);
      }
    } else if (opaciteVitrine <= 0.01) return;           // vitrine effacée : la rangée garde sa mise en page
    echelleEcrans = amortir(echelleEcrans, cibleE, 5, dt);
    glisseEcrans = amortir(glisseEcrans, cibleG, 5, dt);
    baisseEcrans = amortir(baisseEcrans, cibleB, 5, dt);
  }
  const X_RANGEE = VITRINE.ecrans[0][0] - VITRINE.ecran[0] / 2;   // bord gauche de la 1re carte
  // Logo (paysage) : le bas de ses lettres reste à 22 px au-dessus du bloc HTML. Quand l'image est basse
  // (1280 × 720 : le bloc, en px fixes, monte à 40 % de la hauteur), le logo touchait le libellé « Δ · 04/07 ».
  // Il monte d'abord (jusqu'à 76 px du haut, sous le chrome), puis rétrécit (× 0,8 au plus), le haut fixe.
  // Mesure sur la pose de base (sans boucle), amortie.
  let logoMonte = 0, logoEchelle = 1;
  function ajusterLogo(pn, cam, dt, kPay) {
    let cM = 0, cE = 1;
    const el = ctx.renderer && ctx.renderer.domElement;
    const H = (el && el.clientHeight) || (typeof window !== 'undefined' ? window.innerHeight : 0);
    if (cam && cam.isCamera && kPay > 0.5 && hautBloc > 0 && H > 0) {
      const m = pn.mesh, g = m.geometry.parameters || {};
      const ly = fini(g.height, 1) * 0.5 * 0.84;          // lettres, sans la marge de lueur
      m.position.copy(pn.base);
      m.scale.setScalar(1);
      m.lookAt(cam.position);
      m.rotateY(pn.lacet);
      m.updateMatrixWorld();
      m.localToWorld(_e1.set(0, ly, 0));
      _e2.copy(_e1); _e2.y += 1;
      m.localToWorld(_e3.set(0, -ly, 0));
      _e1.project(cam); _e2.project(cam); _e3.project(cam);
      const yH = ((1 - _e1.y) / 2) * H, yH1 = ((1 - _e2.y) / 2) * H, yB = ((1 - _e3.y) / 2) * H;
      const pxM = yH - yH1, h = yB - yH;
      const besoin = yB - (hautBloc - 22);
      if (besoin > 0 && pxM > 1 && h > 1) {
        const monte = Math.min(besoin, Math.max(0, yH - 76));
        cE = clamp(1 - (besoin - monte) / h, 0.8, 1);
        cM = (monte + ((1 - cE) * h) / 2) / pxM;
      }
    }
    logoMonte = amortir(logoMonte, cM, 5, dt);
    logoEchelle = amortir(logoEchelle, cE, 5, dt);
  }
  function majVitrine(p, dt, cam) {
    if (!panneaux.length) return;
    let aspect = 1.6;
    if (cam && cam.position) {
      _camL.copy(cam.position).sub(origine);
      const az = Math.atan2(_camL.x - CENTRE_SM[0], _camL.z - CENTRE_SM[2]);
      if (!vitrineInit) { azVitrine = az; vitrineInit = true; } else azVitrine = lerpAngle(azVitrine, az, 1 - Math.exp(-2.6 * dt));
      if (Number.isFinite(cam.aspect) && cam.aspect > 0) aspect = cam.aspect;
    }
    vitrine.rotation.y = azVitrine;
    vitrine.updateMatrixWorld();
    const kPay = lisse(0.95, 1.35, aspect);              // 0 en portrait, 1 en paysage
    // fondu de sortie dès 0,58 (fiche : 0,7) : en quittant la station, la caméra tourne et la vitrine, qui la
    // suit avec retard, glissait vers la gauche (logo coupé par le bord, sous les chiffres HTML)
    const cible = lisse(0.24, 0.31, p) * (1 - lisse(0.58, 0.67, p));
    opaciteVitrine = amortir(opaciteVitrine, cible, 7, dt);
    const flash = clamp(fini(U.uFlash && U.uFlash.value, 0) * 2.0);
    majRangeeEcrans(cam, dt, kPay);
    for (const pn of panneaux) {
      let op = opaciteVitrine;
      if (pn.type === 'logo') {
        ajusterLogo(pn, cam, dt, kPay);
        _v1.copy(pn.base).lerp(_v2.fromArray(VITRINE.logoPortrait.position), 1 - kPay);
        pn.mesh.scale.setScalar(lerp(VITRINE.logoPortrait.largeur / VITRINE.logo.largeur, 1, kPay) * logoEchelle);
        _v1.y += 0.07 * Math.sin(temps * 0.42) + logoMonte;
        pn.mesh.position.copy(_v1);
      } else {
        op *= kPay;                                      // en portrait, les écrans laissent la place au logo
        pn.mesh.position.set(X_RANGEE + (pn.base.x - X_RANGEE) * echelleEcrans - glisseEcrans,
          pn.base.y - baisseEcrans + 0.06 * Math.sin(temps * 0.5 + pn.k * 1.7), pn.base.z);
        pn.mesh.scale.setScalar(echelleEcrans);
      }
      if (cam && cam.position && op > 0.01) {
        pn.mesh.lookAt(cam.position);                    // face à la caméra, puis légère rotation propre
        pn.mesh.rotateY(pn.lacet);
      }
      pn.uni.uOpacite.value = op;
      pn.uni.uFlash.value = flash;
      pn.mesh.visible = op > 0.01;
      // le Raycaster de three ignore `visible` : un panneau effacé ne doit ni capter le survol ni masquer le ciel
      pn.mesh.raycast = op > 0.3 ? RAYCAST_MESH : RAYCAST_NUL;
    }
  }

  // ================================================================ cadrage paysage : la coque à droite du bloc HTML
  // Bord droit du contenu du bloc Δ (px CSS), relu toutes les 0,5 s ; repli : la mise en page d'interface.css
  // (bloc à --g + 156 px, boutons de 480 px au plus, 42vw)
  let bordBloc = 0, bordBlocT = -9, hautBloc = 0;   // bord droit et haut du contenu (px CSS)
  function bordDuBloc(W) {
    if (bordBloc > 0 && Math.abs(temps - bordBlocT) < 0.5) return bordBloc;
    bordBlocT = temps;
    let b = 0, h = Infinity;
    try {
      const bloc = typeof document !== 'undefined' ? document.querySelector('#delta .bloc') : null;
      if (bloc) {
        const r = document.createRange();
        for (const el of bloc.querySelectorAll('.libelle, .ligne, .donnees, .chiffres-cles > li, .boutons-jeu, .actions > *')) {
          let rc;
          if (el.tagName === 'P') { r.selectNodeContents(el); rc = r.getBoundingClientRect(); }   // texte, pas la boîte
          else rc = el.getBoundingClientRect();
          if (!(rc.width > 0 && rc.height > 0)) continue;
          if (rc.right > b && rc.right < W) b = rc.right;
          if (rc.top < h) h = rc.top;
        }
      }
    } catch (e) { b = 0; }
    if (!(b > 0)) b = clamp(0.022 * W, 16, 32) + 156 + Math.min(480, 0.42 * W);
    hautBloc = Number.isFinite(h) ? h : 0;
    bordBloc = b;
    return b;
  }
  // Étendue horizontale (NDC, sans décalage de cadre) de la coque au repos vue depuis (pos → cible)
  const _pv = new THREE.Vector3();
  const _cf = new THREE.Vector3(), _cr = new THREE.Vector3(), _haut = new THREE.Vector3(0, 1, 0);
  const _etendue = { g: 0, d: 0 };
  function etendueCoque(pos, cible, fov, asp) {
    _cf.copy(cible).sub(pos).normalize();
    _cr.crossVectors(_cf, _haut).normalize();          // droite de l'image (comme lookAt)
    const k = 1 / (Math.tan((fov * DEG) / 2) * asp);
    let g = Infinity, d = -Infinity;
    for (let i = 0; i < ptsCoque.length; i += 3) {
      const dx = ptsCoque[i] - pos.x, dy = ptsCoque[i + 1] - pos.y, dz = ptsCoque[i + 2] - pos.z;
      const z = dx * _cf.x + dy * _cf.y + dz * _cf.z;
      if (z < 0.2) continue;
      const x = ((dx * _cr.x + dy * _cr.y + dz * _cr.z) / z) * k;
      if (x < g) g = x;
      if (x > d) d = x;
    }
    _etendue.g = g; _etendue.d = d;
    return g <= d;
  }
  // Recul de la caméra puis décalage de cadre pour la pose `out` ; renvoie le décalage voulu
  function cadrerPaysage(p, out, asp, fov) {
    const w = lisse(1.15, 1.25, asp) * lisse(0.2, 0.28, p) * (1 - lisse(0.68, 0.78, p));
    if (w < 0.001 || !ptsCoque.length) return CADRE.base;
    const el = ctx.renderer && ctx.renderer.domElement;
    const W = (el && el.clientWidth) || (typeof window !== 'undefined' ? window.innerWidth : 0);
    if (!(W > 0)) return CADRE.base;
    const L = bordDuBloc(W) + CADRE.marge, R = W - CADRE.rail;
    if (!etendueCoque(out.position, out.cible, fov, asp)) return CADRE.base;
    const largeur = ((_etendue.d - _etendue.g) * W) / 2;
    const libre = R - L;
    if (largeur > libre && libre > 0) {
      const recul = Math.min(CADRE.reculMax, largeur / libre);
      _pv.copy(out.position).sub(out.cible);
      out.position.copy(out.cible).addScaledVector(_pv, 1 + (recul - 1) * w);
      if (!etendueCoque(out.position, out.cible, fov, asp)) return CADRE.base;
    }
    const gauche = ((_etendue.g + 1) / 2) * W;          // bord gauche de la coque, sans décalage (px)
    return lerp(CADRE.base, clamp((L - gauche) / W, CADRE.base, CADRE.dMax), w);
  }

  // ================================================================ caméra : plans + flottement (6.5)
  function camera(p, out, etat) {
    p = clamp(fini(p, 0));
    const t = clamp(plansCam.versT(p));
    plansCam.courbe.getPoint(t, out.position);
    ciblesCam.courbe.getPoint(clamp(ciblesCam.versT(p)), out.cible);
    // la caméra suit le Trait vers la colonnade : cible attirée vers sa pointe (continu, la pointe suit p)
    const wSuivi = 0.35 * lisse(0.82, 0.87, p) * (1 - lisse(0.92, 0.97, p));
    if (trait && wSuivi > 0) out.cible.lerp(trait.pointe(_suivi), wSuivi);
    // Portrait (mobile) : le bloc HTML occupe le bas de l'écran. Pendant les plans du sous-marin, la caméra
    // recule un peu et baisse le regard : le sous-marin et son périscope tiennent au-dessus du texte.
    const asp = ctx.camera && ctx.camera.aspect > 0 ? ctx.camera.aspect : 1.6;
    const kP = (1 - lisse(0.7, 1.0, asp)) * lisse(0.18, 0.26, p) * (1 - lisse(0.74, 0.84, p));
    if (kP > 0.001) {
      _pv.copy(out.position).sub(out.cible);
      const D = _pv.length();
      out.position.addScaledVector(_pv, PORTRAIT_SM.recul * kP);
      out.cible.y -= PORTRAIT_SM.regard * D * kP;
    }
    out.fov = fovCam(p);
    // Paysage : la coque se pose à droite du bloc HTML (relu par le moteur à chaque image, amorti)
    try { ambiance.decalageCadre = cadrerPaysage(p, out, asp, out.fov); } catch (e) { ambiance.decalageCadre = CADRE.base; }
    out.roulis = 0;
    if (!reduit) {
      const tt = etat && Number.isFinite(etat.t) ? etat.t : temps;
      out.position.x += (Math.sin(tt * 0.63) * 0.6 + Math.sin(tt * 1.37 + 1.3) * 0.4) * 0.04;
      out.position.y += (Math.sin(tt * 0.51 + 2.1) * 0.6 + Math.sin(tt * 1.13 + 0.4) * 0.4) * 0.04;
      out.position.z += (Math.sin(tt * 0.71 + 4.2) * 0.6 + Math.sin(tt * 1.29 + 2.7) * 0.4) * 0.04;
      out.roulis = 0.6 * DEG * (Math.sin(tt * 0.43 + 0.7) * 0.7 + Math.sin(tt * 0.97 + 2.2) * 0.3);
    }
  }

  // ================================================================ update (6.6.4)
  function update(etat) {
    etat = etat || {};
    const dt = clamp(fini(etat.dt, 1 / 60), 0, 0.05);
    const t = fini(etat.t, temps + dt);
    const p = clamp(fini(etat.p, 0));
    const masque = clamp(fini(etat.masque, 0));
    temps += dt;
    actif = true;     // update n'est appelé que pour le chapitre actif (et si activer a manqué)
    const flash = clamp(fini(U.uFlash && U.uFlash.value, 0) * 2.86);
    const cache = masque > 0.98;

    // ---------------------------------------------------------------- Trait : progression et trempe
    // La trempe se joue quand la caméra bascule vers le point d'entrée (p ≈ 0,035, encore sous l'écume
    // du plongeon) : les premiers mètres du Trait se dessinent pendant qu'il passe de l'or au bleu glace.
    if (!trempeFaite) {
      if (sensEntree > 0 && p < 0.2) { if (p >= 0.035 || masque < 0.2) declencherTrempe(true); }
      else declencherTrempe(false);   // arrivée directe (saut, remontée) : déjà trempé
    }
    let u = 0;
    if (p < 0.8) u = uSM * remap(p, 0.04, 0.28);
    else u = uSM + (1 - uSM) * remap(p, 0.80, 0.98);
    if (trait) { trait.setProgression(u); trait.update(t, dt); modererTrait(); }

    // ---------------------------------------------------------------- branche → phare
    // La branche jaillit en 0,6 s vers le nez (p ≥ 0,26) et embrase le phare ; elle se rétracte quand le
    // nez s'écarte de son point d'arrivée (glisser), puis repousse quand le sous-marin revient à sa pose.
    // Comme un éclair, elle ne reste pas : après TENUE_BRANCHE s posée, elle se retire (état 3) et la lampe
    // reste allumée. Posée en permanence, elle barrait le haut de l'image (lien « ÉCRIRE », étiquette du sous-marin).
    const nezEcarte = Math.abs(angleCourt(yawDrag)) > 0.3 || Math.abs(pitchDrag) > 0.2;
    if (p >= 0.26 && p < 0.74 && !nezEcarte && brancheEtat === 0) {
      brancheEtat = 1; brancheT = 0;
      if (branche) branche.pousser(0.6, 1, { gerbe: phareAllume ? 10 : 24 });
    } else if (brancheEtat !== 0 && (p < 0.24 || p > 0.75 || nezEcarte)) {
      brancheEtat = 0;
      if (branche) branche.pousser(0.35, 0, { gerbe: 0 });
    }
    if (brancheEtat === 1) {
      brancheT += dt;
      if (brancheT >= 0.6) {
        brancheEtat = 2;
        if (!phareAllume) {
          phareAllume = true;
          try { sm.setHumeur('happy', 1.6); } catch (e) { /* rien */ }
        }
      }
    } else if (brancheEtat === 2) {
      brancheT += dt;
      if (brancheT >= 0.6 + TENUE_BRANCHE) {
        brancheEtat = 3;
        if (branche) branche.pousser(0.55, 0, { gerbe: 0 });
      }
    }
    if (p < 0.24) phareAllume = false;
    if (branche) branche.update(t, dt);
    // la pointe du Trait attend au-dessus du sous-marin pendant que la branche d'or file vers la lampe :
    // son étoile blanche s'efface (l'énergie passe dans la branche), sinon elle brûle en haut de l'image
    eclatTrait = amortir(eclatTrait, brancheEtat !== 0 ? 0.12 : 1, 4, dt);
    if (trait && typeof trait.setEclat === 'function') trait.setEclat(eclatTrait);
    const phareVeut = phareAllume || p >= 0.74;
    phareNiveau = clamp(phareNiveau + (phareVeut ? dt / 1.0 : -dt / 0.5));

    // ---------------------------------------------------------------- sous-marin : vol stationnaire, glisser, tonneau, départ
    const w = (Math.PI * 2) / 4;
    const flotte = 0.075 * Math.sin(temps * w);                 // 0,15 m crête à crête sur 4 s
    const tangage = 3 * DEG * Math.sin(temps * w + 0.9);
    const roulis = 2 * DEG * Math.sin(temps * ((Math.PI * 2) / 5.3) + 1.7);

    // glisser avec inertie, retour à la pose après 3 s
    if (glisse.actif) {
      yawDrag = amortir(yawDrag, glisse.cibleYaw, 18, dt);
      pitchDrag = amortir(pitchDrag, glisse.ciblePitch, 14, dt);
      if (dt > 0) vYaw = amortir(vYaw, (yawDrag - yawPrec) / dt, 10, dt);
    } else {
      glisse.repos += dt;
      yawDrag += vYaw * dt;
      vYaw *= Math.exp(-2.4 * dt);
      pitchDrag = amortir(pitchDrag, 0, glisse.repos > 3 ? 2.5 : 0.6, dt);
      if (glisse.repos > 3) {
        if (Math.abs(yawDrag) > Math.PI) yawDrag = angleCourt(yawDrag);
        yawDrag = amortir(yawDrag, 0, 2.2, dt);
        vYaw *= Math.exp(-4 * dt);
      }
    }
    yawPrec = yawDrag;

    // tonneau (0,9 s)
    let roulisTonneau = 0;
    if (tonneauT >= 0) {
      tonneauT += dt;
      roulisTonneau = tonneauSens * Math.PI * 2 * easeInOutCubic(tonneauT / 0.9);
      if (tonneauT >= 0.9) tonneauT = -1;
    }

    let x = CENTRE_SM[0], y = CENTRE_SM[1] + flotte, z = CENTRE_SM[2];
    let lacet = LACET_SM + yawDrag, assiette = tangage + pitchDrag, gite = roulis + roulisTonneau;
    let elan = 0;
    if (p > depart.p0) {
      const td = clamp(depart.versT(p));
      depart.courbe.getPoint(td, _a);
      depart.courbe.getTangent(td, _t);
      depart.courbe.getTangent(Math.min(1, td + 0.03), _b);
      const kd = lisse(depart.p0, depart.p0 + 0.04, p);
      elan = kd;
      x = _a.x; y = _a.y + flotte * (1 - kd); z = _a.z;
      const lacetT = Math.atan2(-_t.z, _t.x);
      const lacetT2 = Math.atan2(-_b.z, _b.x);
      lacet = lerpAngle(lacet, lacetT, kd);
      assiette = lerp(assiette, clamp(Math.asin(clamp(_t.y, -1, 1)), -0.45, 0.45), kd);
      gite += clamp(-angleCourt(lacetT2 - lacetT) * 2.5, -0.5, 0.5) * kd;
      yawDrag *= Math.exp(-3 * dt);
    }
    pivotSM.position.set(x, y, z);
    pivotSM.rotation.set(gite, lacet, assiette, 'YZX');
    pivotSM.updateMatrix();
    lacetCourant = lacet;
    // la branche suit la lampe tant qu'elle y est posée (avant le départ) ; rétractée, elle reste figée
    if (brancheEtat !== 0 && p <= 0.74) recalerBranche(dt);

    // faisceau d'analyse du périscope : se déploie en 1 s quand la branche embrase la lampe ; pendant le départ
    // (le sous-marin frôle la caméra), il se replie presque entièrement : il barrait le haut de l'image
    const replieDepart = 1 - 0.85 * lisse(0.7, 0.76, p);
    try { sm.setPhare(easeInOutCubic(phareNiveau) * replieDepart); } catch (e) { /* rien */ }
    // en quittant la station (0,55 → 0,68), la caméra tourne : vu plus en enfilade, le faisceau s'allonge à
    // l'écran et pointait vers le libellé du bloc ; il se raccourcit encore (3,4 m → 2,2 m). En portrait, le
    // sous-marin remplit la largeur : 2,7 m, pour qu'il s'éteigne avant le bord gauche au lieu d'en sortir.
    {
      const camP = etat.camera || ctx.camera;
      const kPortrait = camP && camP.aspect > 0 && camP.aspect < 1 ? 0.8 : 1;
      try { if (typeof sm.setPorteeScan === 'function') sm.setPorteeScan(PORTEE_SCAN * kPortrait * (1 - 0.35 * lisse(0.55, 0.68, p))); } catch (e) { /* rien */ }
    }
    // balayage écarté de l'objectif : centré sur la perpendiculaire au regard, côté nez. Pointé vers la
    // caméra (plan de trois quarts avant), le faisceau barrait la coque et le visage.
    const camB = etat.camera || ctx.camera;
    if (camB && camB.position && typeof sm.setCentreScan === 'function') {
      _m4.copy(pivotSM.matrix).invert();
      _camS.copy(camB.position).sub(origine).applyMatrix4(_m4).sub(lampeSM);
      const psiCam = Math.atan2(-_camS.z, _camS.x);
      const centre = psiCam >= 0 ? psiCam - Math.PI / 2 : psiCam + Math.PI / 2;
      try { sm.setCentreScan(clamp(centre, -1.0, 1.0)); } catch (e) { /* rien */ }
    }
    // hélice : croisière, puis à fond pendant le départ
    try { if (typeof sm.setHelice === 'function') sm.setHelice(Math.max(elan, tonneauT >= 0 ? 0.6 : 0)); } catch (e) { /* rien */ }

    // départ : ping de sonar et rafale de bulles, une fois par passage
    if (p > 0.73 && pPrec <= 0.73 && !departFait) {
      departFait = true;
      jouer('sonar');
      jouer('bulles');
      rafale(Math.min(30, capsBulles.rafale), pivotSM.position, 1.4);
    }
    if (p < 0.7) departFait = false;

    // ---------------------------------------------------------------- lunette : crans (3° tous les 0,02 de p, toujours le même sens)
    const crans = Math.floor(p / LUNETTE.pasCran);
    if (!cransInit) { cransInit = true; cransPrec = crans; }
    if (crans !== cransPrec) {
      const n = Math.min(3, Math.abs(crans - cransPrec));
      cransPrec = crans;
      cranLunette(n);
    }
    ressort(lunette, lunetteCible, 260, 0.6, dt);
    baseLunette.position.set(CENTRE_SM[0], CENTRE_SM[1] + LUNETTE.decalageY + flotte, CENTRE_SM[2]);
    baseLunette.rotation.y = 0.06 * Math.sin(temps * 0.21);
    inclinaisonLunette.rotation.x = LUNETTE.inclinaison + 0.025 * Math.sin(temps * 0.37 + 1.1);
    rotLunette.rotation.y = lunette.x;

    // ---------------------------------------------------------------- bulles : traînée, colonnes, physique
    if (!cache) {
      // traînée de l'hélice (à fond pendant le départ)
      const dash = elan * (1 - remap(p, 0.93, 1.0));
      const debit = (basse ? 10 : 26) * (1 + 4 * dash);
      accuTrainee += debit * dt;
      let nb = Math.min(12, Math.floor(accuTrainee));
      accuTrainee -= nb;
      if (nb > 0) {
        _b.copy(helice).applyMatrix4(pivotSM.matrix);
        _c.set(-1, 0, 0).transformDirection(pivotSM.matrix);
        while (nb-- > 0) {
          const recul = 0.3 + 1.6 * dash + rngB() * 0.3;
          bulles.emettre(1,
            _b.x + (rngB() - 0.5) * 0.18, _b.y + (rngB() - 0.5) * 0.18, _b.z + (rngB() - 0.5) * 0.18,
            _c.x * recul + (rngB() - 0.5) * 0.3, _c.y * recul + 0.1, _c.z * recul + (rngB() - 0.5) * 0.3,
            0.012 + rngB() * 0.03, 2.4 + rngB() * 1.2, 0);
        }
      }
      // colonnes de bulles qui montent du Trait
      const prog = trait ? trait.progression : u;
      const debitVent = capsBulles.colonne / (ptsVents.length * 11);
      for (const v of ptsVents) {
        if (prog < v.u) { v.accu = 0; continue; }
        v.accu += debitVent * dt;
        let nv = Math.min(4, Math.floor(v.accu));
        v.accu -= nv;
        while (nv-- > 0) {
          bulles.emettre(0,
            v.p.x + (rngB() - 0.5) * 0.3, v.p.y + (rngB() - 0.5) * 0.3, v.p.z + (rngB() - 0.5) * 0.3,
            (rngB() - 0.5) * 0.1, 0.3, (rngB() - 0.5) * 0.1,
            0.012 + rngB() * 0.04, 9 + rngB() * 5, 0);
        }
      }
      bulles.update(dt);
      if (neige) neige.update(t, dt);
      if (lucioles) {
        if (lucioles.centre && lucioles.centre.isVector3) lucioles.centre.set(CENTRE_SM[0], CENTRE_SM[1] + flotte, CENTRE_SM[2]);
        lucioles.update(t, dt);
      }
      // visage : regard vers le pointeur, humeurs
      const s = etat.souris;
      if (s && Number.isFinite(s.x) && Number.isFinite(s.y)) { try { sm.regarder(s.x, s.y); } catch (e) { /* rien */ } }
      try { sm.update(t, dt); } catch (e) { /* rien */ }
    }
    majVitrine(p, dt, etat.camera || ctx.camera);

    // ---------------------------------------------------------------- uniforms
    const pret = bruitPret() ? 1 : 0;
    uniSurface.uBruitPret.value = pret;
    uniRayons.uBruitPret.value = pret;
    uniCaus.uCausPret.value = pret;
    // portrait : le regard baissé montre surtout le fond, sous le bloc de texte ; caustiques adoucies
    // (texte lisible ; à 0,2 la luminance restait à 0,18–0,19 sur mobile, à 0,12 elle tombe vers 0,16)
    // Raccord vers Ε (0,8 → 0,95) : la caméra longe la colonnade dans l'eau sombre et l'image tombait vers
    // 0,04 de luminance. Le Trait éclaire sa route (lumière × 2,6), les caustiques du fond et les rayons
    // divins se ravivent, l'exposition monte un peu ; tout revient à la normale avant la ligne d'eau.
    const kRoute = lisse(0.79, 0.84, p) * (1 - lisse(0.94, 0.98, p));
    {
      const camC = etat.camera || ctx.camera;
      const aspC = camC && camC.aspect > 0 ? camC.aspect : 1.6;
      uniCaus.uCausForce.value = lerp(0.45, 0.12, 1 - lisse(0.7, 1.0, aspC)) + 0.35 * kRoute;
    }
    ambiance.post.exposition = 0.95 + 0.2 * kRoute;
    uniSurface.uFlashS.value = flash;
    lueurTrempe *= Math.exp(-1.4 * dt);
    uniSurface.uTrempe.value.w = lueurTrempe;
    uniSurface.uRectForce.value = lisse(0.8, 0.97, p);
    uniRayons.uOpacite.value = 0.05 + 0.25 * flash + 0.1 * kRoute;
    uniDome.uFlash.value = flash;
    bulles.uniforms.uFlash.value = flash * 0.6;
    uLentColosse.value = clamp(fini(U.uFlashLent && U.uFlashLent.value, 0) * 2.4);
    uFlashColosse.value = clamp(fini(U.uFlash && U.uFlash.value, 0) * 2.5);

    // ---------------------------------------------------------------- lumières du rig (coordonnées monde)
    if (rig && actif) {
      try {
        if (rig.or && rig.or[0]) {
          const L0 = rig.or[0];
          if (trait) { trait.pointe(_d); trait.couleurLumiere(L0.color); } else _d.set(POINTS_TRAIT[0][0], -1, POINTS_TRAIT[0][2]);
          L0.position.copy(_d).add(origine);
          L0.intensity = (u > 0.002 ? 100 : 30) * (0.85 + 0.15 * Math.sin(temps * Math.PI * 2 * 0.8))   // intégration : /2 (coque brûlée dans le vrai post)
            * (1 + 1.6 * kRoute);                                                                         // le Trait éclaire la colonnade
        }
        if (rig.or && rig.or[1]) {
          // lumière rouge portée par le faisceau, à 4,5 m de la lentille : elle balaie avec lui (gardée à 4,5 m même
          // avec le faisceau raccourci : plus près, elle allumait une tache rouge sur le vernis de la lunette)
          const L1 = rig.or[1];
          if (typeof sm.pointFaisceau === 'function') sm.pointFaisceau(4.5, _scan);
          else _scan.copy(lampeSM).add(new THREE.Vector3(3, -0.6, 0));
          L1.position.copy(_scan).applyMatrix4(pivotSM.matrix).add(origine);
          L1.color.copy(ROUGE_SCAN);
          L1.intensity = 28 * easeInOutCubic(phareNiveau) * replieDepart;   // plus fort, le vernis de la lunette faisait une tache
        }
        if (rig.spot && rig.spot.target) {
          rig.spot.target.position.set(x, y, z).add(origine);
          rig.spot.target.updateMatrixWorld();
        }
      } catch (e) { /* rig incomplet */ }
    }

    // ---------------------------------------------------------------- brouillard selon la profondeur de la caméra
    const cam = etat.camera || ctx.camera;
    if (cam && cam.position) {
      const camY = cam.position.y - origine.y;
      // raccord vers Ε : brouillard moins dense et bleu nuit plus clair (au lieu d'un noir bouché)
      ambiance.brouillard.densite = (0.028 + 0.010 * (1 - lisse(-30, -26, camY))) * (1 - 0.35 * kRoute);
      ambiance.brouillard.couleur.copy(BROUILLARD_EAU).lerp(BROUILLARD_ROUTE, kRoute);
      uniSurface.uPres.value = 1 - lisse(3, 18, -camY);
      proxyCiel.visible = camY < -17;     // « vers la surface » : seulement quand la caméra est dessous
      if (trait && ctx.son && typeof ctx.son.setProximiteTrait === 'function') {
        trait.pointe(_d).add(origine);
        try { ctx.son.setProximiteTrait(clamp(1 - _d.distanceTo(cam.position) / 14)); } catch (e) { /* rien */ }
      }
    }

    // faisceau du périscope : il s'éteint doucement sur le bloc de texte HTML (colonne gauche en paysage,
    // bas de l'écran en portrait) au lieu de barrer le titre et les lignes
    const uScan = sm.scan && sm.scan.material && sm.scan.material.uniforms;
    if (uScan && uScan.uZoneTexte) {
      const asp = cam && cam.aspect > 0 ? cam.aspect : 1.6;
      // 0,95 : le balayage en tangage descend jusqu'au bloc de texte, il ne doit plus y laisser de trait (0,85 en laissait un)
      const force = 0.95 * lisse(0.18, 0.24, p) * (1 - lisse(0.78, 0.84, p));
      const el = ctx.renderer && ctx.renderer.domElement;
      const W = (el && el.clientWidth) || 0, H = (el && el.clientHeight) || 0;
      const b = asp >= 1.2 && W > 0 ? bordDuBloc(W) : 0;
      if (asp >= 1.2 && H > 0 && hautBloc > 0) {
        // paysage : zone calée sur le bloc mesuré, éteinte dès le haut du libellé « Δ · 04/07 » et fondue sur
        // ~0,12 H au-dessus (à 1280 × 720, le faisceau courait juste au-dessus du libellé, sous le logo)
        const z = 0.06;
        uScan.uZoneTexte.value.set((b + 10) / W + z, (H - hautBloc + 6) / H + z, z, force);
      } else if (asp >= 1.2) uScan.uZoneTexte.value.set(0.5, 0.6, 0.08, force);
      else if (asp < 1) uScan.uZoneTexte.value.set(1.5, 0.42, 0.06, force);
      else uScan.uZoneTexte.value.set(0.55, 0.5, 0.08, force);
    }
    // ... et il passe derrière le logo 3D de la vitrine au lieu de le barrer (rectangle projeté du logo, sans
    // la marge de lueur du canvas, reculé de 2 % vers l'intérieur)
    if (uScan && uScan.uZoneLogo && uScan.uZoneLogoForce) {
      const logo = panneaux.length && panneaux[0].type === 'logo' ? panneaux[0] : null;
      let f = 0;
      if (logo && logo.mesh.visible && cam && cam.isCamera) {
        const g = logo.mesh.geometry.parameters || {};
        const lx = (fini(g.width, 1) * 0.5) * 0.94, ly = (fini(g.height, 1) * 0.5) * 0.9;
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        logo.mesh.updateMatrixWorld();
        for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          logo.mesh.localToWorld(_e1.set(sx * lx, sy * ly, 0)).project(cam);
          const fx = (_e1.x + 1) / 2, fy = (_e1.y + 1) / 2;
          if (fx < x0) x0 = fx; if (fx > x1) x1 = fx;
          if (fy < y0) y0 = fy; if (fy > y1) y1 = fy;
        }
        if (Number.isFinite(x0) && Number.isFinite(y1)) {
          uScan.uZoneLogo.value.set(x0, y0, x1, y1);
          // masque plein tant que le logo se lit encore (fondu de sortie 0,58 → 0,67) : le faisceau ne le barre jamais
          f = clamp(logo.uni.uOpacite.value * 12) * 0.97;
        }
      }
      uScan.uZoneLogoForce.value = f;
    }
    // lunette : elle s'efface derrière le bloc HTML (colonne gauche en paysage, bas de l'écran en portrait) et
    // dans la zone du rail, au lieu de passer sous les boutons du jeu et sous le compteur
    {
      const el = ctx.renderer && ctx.renderer.domElement;
      const W = (el && el.clientWidth) || (typeof window !== 'undefined' ? window.innerWidth : 0);
      const H = (el && el.clientHeight) || (typeof window !== 'undefined' ? window.innerHeight : 0);
      const asp = cam && cam.aspect > 0 ? cam.aspect : 1.6;
      const force = lisse(0.18, 0.24, p) * (1 - lisse(0.72, 0.78, p));
      if (W > 0 && H > 0 && force > 0.001) {
        const b = bordDuBloc(W);
        const yHaut = hautBloc > 0 ? clamp((H - hautBloc + 12) / H, 0, 1) : 0.55;
        if (asp >= 1) uZoneLun.value.set((b + 12) / W, yHaut, (W - 112) / W, force);
        else uZoneLun.value.set(1.5, yHaut, 2, force);
      } else uZoneLun.value.w = 0;
    }

    majAncre(p, masque);
    pPrec = p;
  }

  // Ressort amorti (sous-pas à 240 Hz), état { x, v }
  function ressort(etatR, cible, raideur, amort, dt) {
    if (!(dt > 0)) return;
    const n = Math.min(32, Math.max(1, Math.ceil(dt * 240)));
    const h = dt / n, c = 2 * amort * Math.sqrt(raideur);
    for (let i = 0; i < n; i++) {
      etatR.v += (raideur * (cible - etatR.x) - c * etatR.v) * h;
      etatR.x += etatR.v * h;
    }
  }

  // ================================================================ activation / désactivation
  function activer(sens) {
    actif = true;
    sensEntree = sens < 0 ? -1 : 1;
    const remonte = sensEntree < 0;     // arrivée depuis Ε : déjà trempé, phare allumé, sous-marin parti
    trempeFaite = remonte;
    lueurTrempe = 0;
    if (trait) trait.setEtat(remonte ? 'eau' : 'roche', 0);
    couleurInterface(remonte ? '#9FD8FF' : '#D8B66A');
    phareAllume = remonte;
    phareNiveau = remonte ? 1 : 0;
    brancheEtat = 0; brancheT = 0;
    if (branche) branche.setProgression(0);
    pPrec = remonte ? 1 : 0;
    departFait = remonte;               // pas de ping de sonar à l'arrivée par le bas
    cransInit = false;
    glisse.actif = false; glisse.repos = 99;
    yawDrag = 0; pitchDrag = 0; vYaw = 0;
    tonneauT = -1;
    bulles.vider();
    ancreVisible = false;
    vitrineInit = false;                // la vitrine se recale sur la caméra, puis apparaît en fondu
    opaciteVitrine = 0;
  }

  function desactiver() {
    actif = false;
    if (ancreVisible && ctx.ui && typeof ctx.ui.retirerAncre === 'function') {
      try { ctx.ui.retirerAncre('delta-sous-marin'); } catch (e) { /* rien */ }
    }
    ancreVisible = false;
    glisse.actif = false;
  }

  function surFiche(index) {
    if (index !== null && index !== undefined) { try { sm.setHumeur('love', 1.8); } catch (e) { /* rien */ } }
  }

  function dispose() {
    desactiver();
    for (const r of retraits) { try { r(); } catch (e) { /* rien */ } }
    retraits.length = 0;
    try { if (trait) trait.dispose(); } catch (e) { /* rien */ }
    try { if (branche) branche.dispose(); } catch (e) { /* rien */ }
    try { if (sm && typeof sm.dispose === 'function') sm.dispose(); } catch (e) { /* rien */ }
    try { if (neige) neige.dispose(); } catch (e) { /* rien */ }
    try { if (lucioles) lucioles.dispose(); } catch (e) { /* rien */ }
    try { bulles.dispose(); } catch (e) { /* rien */ }
    for (const pn of panneaux) pn.canvas = null;   // une capture qui arrive après coup ne redessine plus rien
    try { if (colosse && colosse.userData && typeof colosse.userData.dispose === 'function') colosse.userData.dispose(); } catch (e) { /* rien */ }
    for (const o of aLiberer) { try { if (o && typeof o.dispose === 'function') o.dispose(); } catch (e) { /* déjà libéré */ } }
    aLiberer.length = 0;
    groupe.clear();
  }

  // pose initiale cohérente (avant la première image)
  pivotSM.updateMatrix();

  return {
    groupe,
    ambiance,
    plans: PLANS,       // informatif : camera() a la priorité (flottement de la caméra)
    camera,
    update,
    activer,
    desactiver,
    surFiche,
    // pointe du Trait (la trempe) pour le passage par la ligne du moteur
    pointeTrait(out) { return trait ? trait.pointe(out || new THREE.Vector3()) : null; },
    // vol entre deux mondes (moteur) : extrémités du Trait, le pont d'or relie la fin de l'un au début du suivant
    debutTrait(out, d = 0) { return trait ? trait.pointA(d, out || new THREE.Vector3()) : null; },
    finTrait(out, d = 0) { return trait ? trait.pointA(1 - d, out || new THREE.Vector3()) : null; },
    dispose,
  };
}

export default { meta, creer };
