// js/chapitres/alpha.js — Chapitre Α « L'ORIGINE » (lot A, tranche verticale).
// Un promontoire de basalte au-dessus d'une mer d'orage, la nuit. Le héros : la porte Λ (deux monolithes
// et une pierre de faîte) fermée par une barre d'or que le Trait frappe pendant l'intro.
// Contrat : SPEC_V2 §3.1 (fiche), §6.6 (exports, ctx, update), §6.7 (utilitaires), §6.12 (budget).
// Les utilitaires sont importés dynamiquement : si l'un d'eux manque ou casse, le chapitre se construit
// quand même avec un repli plus simple (avertissement en console), jamais une page noire.

import * as THREE from 'three';

// ================================================================ meta (6.6.1)
export const meta = {
  id: 'alpha',
  lettre: 'Α',
  index: 0,
  nom: "L'origine",
  libelle: "L'ORIGINE",
  hauteurVh: 150,
  stations: [0],
  contenu: [0, 0.6],
  raccord: 'brume',
  decalageCadre: 0.10,
};

// ================================================================ constantes de la scène (coordonnées locales)
const BARRE_Y = 6.2;
const BARRE_DEMI = 2.9;                 // la barre fait 5,8 m
const BARRE_RAYON = 0.28;
// La figure se tient dans l'axe de la porte, en contre-jour sur la lueur d'or (écart à la fiche : voir rapport).
const FIGURE = { x: 1.2, z: 12.5, pied: 0.85, lacet: 0.096 };
const DUREE_INTRO = { longue: 3.8, courte: 1.2, reduite: 0.6 };
const T_IMPACT = { longue: 2.2, courte: 0.2, reduite: 0 };
const DUREE_REMPLISSAGE = 0.6;

// Plans de caméra (p local). Les positions des deux derniers plans sont réajustées pour franchir l'arête
// de la falaise sans entrer dans la roche et garder la fissure d'or dans le cadre.
const PLANS = [
  { p: 0.00, pos: [3.0, 1.7, 33.0],    cible: [0, 7.2, 0],       fov: 35 },
  { p: 0.45, pos: [2.2, 1.75, 27.0],   cible: [0, 7.0, 0],       fov: 35 },
  { p: 0.60, pos: [0.5, 2.0, 21.0],    cible: [-1.0, 6.0, 0],    fov: 35 },
  { p: 0.74, pos: [-9.0, 2.6, 6.0],    cible: [-6.5, 3.0, -20],  fov: 36 },
  { p: 0.86, pos: [-8.5, 3.6, -32.0],  cible: [-4.6, -12, -52],  fov: 38 },   // 3 m à gauche : la fissure au sol ne passe plus sous l'objectif
  // retour de Paul (23/11) : à 6 m de la falaise, la paroi remplissait l'écran et la ligne d'or n'était plus
  // qu'une tache floue devant l'objectif. La descente se fait maintenant au large (≈ 15 m) : paroi vue de face,
  // la fissure d'or la descend, lisible.
  { p: 0.93, pos: [-7.5, 1.0, -53],    cible: [-4.0, -10, -40],  fov: 39 },
  { p: 1.00, pos: [-7.0, -11, -56],    cible: [-3.5, -24, -42],  fov: 40 },
];
// Plans d'intro (t en secondes)
const PLANS_INTRO = [
  { t: 0.0, pos: [0, 95, 34],    cible: [0, 60, -10] },
  { t: 1.0, pos: [1, 48, 33],    cible: [0, 20, 0] },
  { t: 2.2, pos: [2.8, 4.0, 33], cible: [0, 7.0, 0] },
  { t: 3.8, pos: [3.0, 1.7, 33], cible: [0, 7.2, 0] },
];
// Paysage (aspect ≥ 1) : au repos, le faîte du Α était à 28 px du haut en 1440 × 900 (coupé avec la
// parallaxe, caché par la pastille du chrome). Recul horizontal de 6 %, cible relevée de 1,1 m, fov + 2° :
// le faîte passe vers 110 px, le socle de la figure reste au-dessus du bas de l'écran. Fondu vers le rail
// jusqu'à p 0,45 (la poussée dans l'arche reste celle des plans). Le portrait garde son propre cadrage.
const CADRE_PAYSAGE = { recul: 0.06, cibleY: 1.1, fov: 2 };
function corrigerPaysage(out, k) {
  if (!(k > 0)) return;
  const r = 1 + CADRE_PAYSAGE.recul * k;
  out.position.x = out.cible.x + (out.position.x - out.cible.x) * r;
  out.position.z = out.cible.z + (out.position.z - out.cible.z) * r;
  out.cible.y += CADRE_PAYSAGE.cibleY * k;
  out.fov = (Number.isFinite(out.fov) ? out.fov : 35) + CADRE_PAYSAGE.fov * k;
}

// Le Trait de Α : partie aérienne (angles vifs), impact, fissure au sol, puis descente de la paroi.
const TRAIT_AIR = [[0, 92, -34], [4, 70, -26], [-3, 50, -18], [5, 31, -9], [-1, 16, -3], [0, BARRE_Y, 0]];
const TRAIT_SOL = [[0.3, 0.02, -0.5], [-1.5, 0, -10], [-2.5, 0, -22], [-4, 0, -31], [-3.5, 0, -38]];
// Paroi : (x, y) visés, z trouvé sur la falaise réelle (lancer de rayon sur le terrain)
const TRAIT_PAROI = [[-3.7, -1.6], [-4.2, -4.5], [-4.5, -8], [-3.9, -12.5], [-3.0, -17], [-3.4, -21.5], [-4.0, -26]];
const I_IMPACT = 5;
const I_SOL = [6, 10];
const TEINTE_TRAIT = 0.82;              // gain du tube du Trait de Α (uTeinte via material.color)

// ================================================================ outils (sans allocation dans les boucles)
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
function lisse(a, b, x) {
  const t = clamp((x - a) / ((b - a) || 1e-9));
  return t * t * (3 - 2 * t);
}
const remap = (x, a, b) => clamp((x - a) / ((b - a) || 1e-9));
const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t), 3);
const easeInOutSine = (t) => -(Math.cos(Math.PI * clamp(t)) - 1) / 2;
function power2InOut(t) {
  t = clamp(t);
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}
const C = (hex, k = 1) => new THREE.Color(hex).multiplyScalar(k);   // couleur linéaire (ColorManagement r160)
const v3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);

function mulberry32(graine) {
  let a = (graine >>> 0) || 0x9e3779b9;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// PCHIP (Fritsch-Carlson) : interpolation monotone, bornée aux extrémités
function pchip(xs, ys) {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) return () => (n ? ys[0] : 0);
  const h = [], d = [], m = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) {
    h[i] = xs[i + 1] - xs[i];
    d[i] = h[i] > 1e-12 ? (ys[i + 1] - ys[i]) / h[i] : 0;
  }
  const bord = (h0, h1, d0, d1) => {
    let v = ((2 * h0 + h1) * d0 - h0 * d1) / ((h0 + h1) || 1e-9);
    if (Math.sign(v) !== Math.sign(d0)) v = 0;
    else if (Math.sign(d0) !== Math.sign(d1) && Math.abs(v) > Math.abs(3 * d0)) v = 3 * d0;
    return v;
  };
  if (n === 2) { m[0] = m[1] = d[0]; }
  else {
    for (let i = 1; i < n - 1; i++) {
      if (d[i - 1] * d[i] <= 0) m[i] = 0;
      else {
        const w1 = 2 * h[i] + h[i - 1], w2 = h[i] + 2 * h[i - 1];
        m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
      }
    }
    m[0] = bord(h[0], h[1], d[0], d[1]);
    m[n - 1] = bord(h[n - 2], h[n - 3], d[n - 2], d[n - 3]);
  }
  return (x) => {
    if (!(x > xs[0])) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let k = 0;
    while (k < n - 2 && x > xs[k + 1]) k++;
    const hk = h[k] || 1e-9;
    const t = (x - xs[k]) / hk, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[k] + (t3 - 2 * t2 + t) * hk * m[k]
         + (-2 * t3 + 3 * t2) * ys[k + 1] + (t3 - t2) * hk * m[k + 1];
  };
}

// Distance (plan xz) d'un point à une polyligne [x0, z0, x1, z1, ...]
function distPoly(x, z, P) {
  let best = Infinity;
  for (let i = 0; i + 3 < P.length; i += 2) {
    const ax = P[i], az = P[i + 1];
    const ex = P[i + 2] - ax, ez = P[i + 3] - az;
    const l2 = ex * ex + ez * ez;
    let t = l2 > 1e-9 ? ((x - ax) * ex + (z - az) * ez) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = ax + ex * t - x, dz = az + ez * t - z;
    const d2 = dx * dx + dz * dz;
    if (d2 < best) best = d2;
  }
  return Math.sqrt(best);
}

// Tirage gaussien (Box-Muller)
function gauss2(rng) {
  const r = Math.sqrt(-2 * Math.log(Math.max(1e-6, rng())));
  const a = rng() * Math.PI * 2;
  return [r * Math.cos(a), r * Math.sin(a)];
}

// Bruit CPU de repli (si util/bruit.js est indisponible) : même convention [0, 1]
function bruitRepli() {
  const h = (x, y, s) => {
    let n = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1274126177);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const v = (x, y, s) => {
    const ix = Math.floor(x), iy = Math.floor(y);
    let fx = x - ix, fy = y - iy;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    return lerp(lerp(h(ix, iy, s), h(ix + 1, iy, s), fx), lerp(h(ix, iy + 1, s), h(ix + 1, iy + 1, s), fx), fy);
  };
  const fbm2 = (x, y, oct = 5, s = 0) => {
    let t = 0, a = 0.5, n = 0;
    for (let o = 0; o < oct; o++) { t += a * v(x, y, s + o * 31); n += a; x *= 2.03; y *= 2.03; a *= 0.5; }
    return t / n;
  };
  const ridged2 = (x, y, oct = 5, s = 0) => {
    let t = 0, a = 0.5, n = 0;
    for (let o = 0; o < oct; o++) { const r = 1 - Math.abs(v(x, y, s + o * 17) * 2 - 1); t += a * r * r; n += a; x *= 2.1; y *= 2.1; a *= 0.5; }
    return t / n;
  };
  return { fbm2, ridged2 };
}

// Import tolérant d'un utilitaire (chemin relatif à ce module)
async function importer(chemin) {
  try { return await import(chemin); }
  catch (e) { console.warn('[alpha] module indisponible : ' + chemin, e); return null; }
}

function mouvementReduit() {
  try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
  catch (e) { return false; }
}
function introDejaVue() {
  try {
    const v = window.localStorage ? window.localStorage.getItem('alpha.intro.vue') : null;
    return !!v && v !== '0' && v !== 'false';
  } catch (e) { return false; }
}

// Uniforms de repli (banc sans moteur)
const U_REPLI = {
  uTemps: { value: 0 }, uFlash: { value: 0 }, uFlashLent: { value: 0 },
  uFlashDir: { value: new THREE.Vector3(0, 1, 0) }, uFlashCouleur: { value: new THREE.Color('#DDF3FF') },
  uLuneDir: { value: new THREE.Vector3(-0.25, 0.55, -0.8).normalize() }, uLuneCouleur: { value: new THREE.Color('#A9BCD0') },
  uProjEchelle: { value: 1000 }, uVent: { value: new THREE.Vector2(0.24, 0) }, uBruit2D: { value: null },
  uResolution: { value: new THREE.Vector2(1600, 900) },
};

// ================================================================ courbes de caméra (construites une fois)
const COURBE = {
  pos: new THREE.CatmullRomCurve3(PLANS.map((k) => v3(k.pos)), false, 'centripetal'),
  cible: new THREE.CatmullRomCurve3(PLANS.map((k) => v3(k.cible)), false, 'centripetal'),
  indice: pchip(PLANS.map((k) => k.p), PLANS.map((k, i) => i)),
  fov: pchip(PLANS.map((k) => k.p), PLANS.map((k) => k.fov)),
  n: PLANS.length,
};
const COURBE_INTRO = {
  pos: new THREE.CatmullRomCurve3(PLANS_INTRO.map((k) => v3(k.pos)), false, 'centripetal'),
  cible: new THREE.CatmullRomCurve3(PLANS_INTRO.map((k) => v3(k.cible)), false, 'centripetal'),
  indice: pchip(PLANS_INTRO.map((k) => k.t), PLANS_INTRO.map((k, i) => i)),
  n: PLANS_INTRO.length,
};

// Pose « brute » sur le rail (sans suivi du Trait ni correction portrait)
function poseRail(p, outPos, outCible) {
  const t = COURBE.indice(clamp(p)) / (COURBE.n - 1);
  COURBE.pos.getPoint(t, outPos);
  COURBE.cible.getPoint(t, outCible);
  return COURBE.fov(clamp(p));
}

// Polyligne xz du rail de caméra entre p0 et p1
function echantillonnerRail(p0, p1, n) {
  const P = new Float32Array((n + 1) * 2);
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let i = 0; i <= n; i++) {
    poseRail(lerp(p0, p1, i / n), a, b);
    P[i * 2] = a.x; P[i * 2 + 1] = a.z;
  }
  return P;
}

// ================================================================ relief du promontoire
// Ligne du bord de la falaise : droite au centre, elle recule sur les côtés (le plateau est une avancée).
function zFalaise(x) {
  const a = Math.max(0, Math.abs(x) - 14);
  return -38 + 0.010 * a * a;
}
// Chute au-delà du bord (dz > 0 : côté mer) : 26 m de falaise, puis le haut-fond qui s'enfonce
function chute(dz) {
  return dz > 0 ? 26 * lisse(0, 6, dz) + 8 * lisse(6, 30, dz) : 0;
}
// z de la paroi pour une altitude y (repli si le lancer de rayon échoue)
function zParoiAnalytique(x, y) {
  const cible = clamp(-y, 0, 26);
  let lo = 0, hi = 6;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (26 * lisse(0, 6, mid) < cible) lo = mid; else hi = mid;
  }
  return zFalaise(x) - (lo + hi) / 2;
}

function creerRelief(B, polyCam, polyTrait) {
  function hauteur(x, z) {
    const dz = zFalaise(x) - z;
    const r = Math.hypot(x, z);
    // aplatissements : autour de la porte (18 m + 6 m), couloir de caméra (|x| < 5, z de 0 à 36), rail de caméra
    const platPorte = 1 - lisse(18, 24, r);
    const dxC = Math.max(0, Math.abs(x) - 5), dzC = Math.max(0, -z, z - 36);
    const platCouloir = 1 - lisse(0, 6, Math.hypot(dxC, dzC));
    const platCam = 1 - lisse(3, 9, distPoly(x, z, polyCam));
    const plat = Math.max(platPorte, platCouloir, platCam);
    // le long de la fissure d'or : relief adouci (la projection du Trait reste propre)
    const dTr = distPoly(x, z, polyTrait);
    const surTrait = 1 - lisse(1.0, 4.0, dTr);
    // relief : fbm « ridged » 4 octaves × 2,2 m, fréquence 0,03, recentré
    let h = (B.ridged2(x * 0.03, z * 0.03, 4, 17) - 0.32) * 2.2;
    h *= 1 - 0.55 * surTrait;
    h += (B.fbm2(x * 0.21 + 3.1, z * 0.21 - 1.7, 3, 29) - 0.5) * 0.36 * (1 - surTrait);
    // collines douces sur les côtés du plateau (jamais côté mer)
    const ax = Math.max(0, Math.abs(x) - 16);
    h += 0.0012 * ax * ax * (1 - lisse(0, 8, dz));
    h *= 1 - 0.92 * plat;
    h -= 0.06 * (1 - lisse(0, 0.9, dTr));      // le sillon de la fissure
    return h - chute(dz);
  }
  // Paroi striée : colonnes de basalte verticales là où la pente dépasse 60°, jamais sur l'arête du haut
  function deformer(v, n) {
    if (n.y > 0.5) return;
    const lh = Math.hypot(n.x, n.z);
    if (lh < 1e-4) return;
    const nx = n.x / lh, nz = n.z / lh;
    const w = lisse(0.5, 0.2, n.y) * (1 - lisse(-4, -0.5, v.y));
    if (w <= 0) return;
    const s = -v.x * nz + v.z * nx;            // abscisse le long de la paroi
    const c = B.fbm2(s * 0.22, v.y * 0.045, 3, 41);
    const d = (c - 0.5) * 2.6 * w;
    v.x += nx * d;
    v.z += nz * d;
  }
  return { hauteur, deformer };
}

// ================================================================ GLSL : la mer (Gerstner), greffée sur MeshStandardMaterial
const MER_VERT_PARS = /* glsl */`
uniform float uMerTemps;
uniform float uMerAmp;
varying vec3 vMerPos;
varying float vMerCrete;
void merVague( vec2 D, float k, float w, float A, vec3 p0, inout vec3 P, inout vec3 N, inout float cr ) {
	float f = k * dot( D, p0.xz ) - w * uMerTemps;
	float c = cos( f );
	float s = sin( f );
	float a = A * uMerAmp;
	P.x += D.x * a * c;
	P.z += D.y * a * c;
	P.y += a * s;
	float wa = k * a;
	N.x -= D.x * wa * c;
	N.z -= D.y * wa * c;
	N.y -= wa * s;
	cr += wa * s;
}
// trois vagues : λ 60, 31, 17 m ; cambrures 0,25, 0,2, 0,18 ; directions 20°, −35°, 70° ; c = sqrt(9,8·λ/2π)
void merGerstner( vec3 p0, out vec3 P, out vec3 N, out float cr ) {
	P = p0;
	N = vec3( 0.0, 1.0, 0.0 );
	cr = 0.0;
	merVague( vec2( 0.93969, 0.34202 ), 0.10472, 1.01304, 2.38732, p0, P, N, cr );
	merVague( vec2( 0.81915, -0.57358 ), 0.20268, 1.40936, 0.98676, p0, P, N, cr );
	merVague( vec2( 0.34202, 0.93969 ), 0.36960, 1.90317, 0.48701, p0, P, N, cr );
}
`;
const MER_BEGINNORMAL = /* glsl */`
vec3 merP;
vec3 merN;
float merCr;
merGerstner( position, merP, merN, merCr );
vec3 objectNormal = normalize( merN );
#ifdef USE_TANGENT
	vec3 objectTangent = vec3( tangent.xyz );
#endif
`;
const MER_BEGIN = /* glsl */`
vec3 transformed = merP;
vMerPos = merP;
vMerCrete = merCr;
`;
const MER_FRAG_PARS = /* glsl */`
uniform float uMerTemps;
uniform sampler2D uMerBruit;
uniform float uMerBruitOk;
uniform float uMerFlash;
uniform vec3 uMerFlashDir;
uniform vec3 uMerFlashCouleur;
uniform vec3 uMerCielHaut;
uniform vec3 uMerCielHorizon;
uniform vec3 uMerEcume;
varying vec3 vMerPos;
varying float vMerCrete;
float merZf( float x ) { float a = max( abs( x ) - 14.0, 0.0 ); return -38.0 + 0.010 * a * a; }
`;
// écume : bande au pied de la falaise (bruit × 0,3) et crêtes des vagues
const MER_COULEUR = /* glsl */`
	float merDist = length( vViewPosition );
	float merE = 0.0;
	{
		float pente = 0.020 * max( abs( vMerPos.x ) - 14.0, 0.0 );
		float d = ( merZf( vMerPos.x ) - 6.0 - vMerPos.z ) / sqrt( 1.0 + pente * pente );
		float bande = smoothstep( -2.0, 0.6, d ) * ( 1.0 - smoothstep( 1.5, 10.0, d ) );
		vec2 q = vMerPos.xz * 0.11 + vec2( uMerTemps * 0.021, - uMerTemps * 0.034 );
		float n1 = mix( 0.5, texture( uMerBruit, q ).r, uMerBruitOk );
		float n2 = mix( 0.5, texture( uMerBruit, vMerPos.xz * 0.43 - vec2( uMerTemps * 0.05, uMerTemps * 0.031 ) ).g, uMerBruitOk );
		float ecumeCote = bande * smoothstep( 0.30, 0.62, n1 * 0.7 + n2 * 0.3 + ( 1.0 - d / 10.0 ) * 0.3 );
		float crete = smoothstep( 0.30, 0.52, vMerCrete ) * smoothstep( 0.48, 0.72, n1 );
		merE = clamp( ecumeCote + crete * 0.55, 0.0, 1.0 ) * ( 1.0 - 0.7 * smoothstep( 120.0, 280.0, merDist ) );
	}
	diffuseColor.rgb = mix( diffuseColor.rgb, uMerEcume, merE );
`;
// rugosité qui monte avec la distance : anti-crénelage spéculaire (sinon des reflets d'un pixel
// font fleurir des carrés de bloom sur la mer)
const MER_RUGOSITE = /* glsl */`
	roughnessFactor = mix( roughnessFactor, 0.34, smoothstep( 22.0, 150.0, merDist ) );
	roughnessFactor = mix( roughnessFactor, 0.75, merE );
`;
// détail fin : pente de deux lectures de bruit qui défilent, estompée au loin (aucun scintillement)
const MER_NORMALE = /* glsl */`
	{
		vec2 q1 = vMerPos.xz * 0.06 + vec2( uMerTemps * 0.011, uMerTemps * 0.007 );
		vec2 q2 = vMerPos.xz * 0.23 + vec2( - uMerTemps * 0.019, uMerTemps * 0.013 );
		float e = 1.0 / 512.0;
		float a0 = texture( uMerBruit, q1 ).r;
		float ax = texture( uMerBruit, q1 + vec2( e, 0.0 ) ).r;
		float az = texture( uMerBruit, q1 + vec2( 0.0, e ) ).r;
		float b0 = texture( uMerBruit, q2 ).r;
		float bx = texture( uMerBruit, q2 + vec2( e, 0.0 ) ).r;
		float bz = texture( uMerBruit, q2 + vec2( 0.0, e ) ).r;
		vec2 g = vec2( ax - a0, az - a0 ) * ( 512.0 * 0.06 * 0.4 ) + vec2( bx - b0, bz - b0 ) * ( 512.0 * 0.23 * 0.15 );
		g *= uMerBruitOk * ( 1.0 - smoothstep( 45.0, 190.0, merDist ) ) * ( 1.0 - 0.6 * merE );
		vec3 merNw = normalize( ( vec4( normal, 0.0 ) * viewMatrix ).xyz );
		merNw = normalize( merNw + vec3( - g.x, 0.0, - g.y ) );
		normal = normalize( ( viewMatrix * vec4( merNw, 0.0 ) ).xyz );
	}
`;
// reflet du ciel d'orage (et du flash) au lieu de l'env map de studio, pondéré par Fresnel
const MER_EMISSIF = /* glsl */`
	{
		vec3 merV = normalize( vViewPosition );
		vec3 merR = normalize( ( vec4( reflect( - merV, normal ), 0.0 ) * viewMatrix ).xyz );
		float merFr = 0.02 + 0.98 * pow( 1.0 - clamp( dot( normal, merV ), 0.0, 1.0 ), 5.0 );
		vec3 merCiel = mix( uMerCielHorizon, uMerCielHaut, smoothstep( 0.0, 0.45, merR.y ) );
		merCiel += uMerFlashCouleur * uMerFlash * ( 0.2 + 1.8 * pow( max( dot( merR, uMerFlashDir ), 0.0 ), 6.0 ) );
		totalEmissiveRadiance += merCiel * merFr * ( 1.0 - merE );
	}
`;

// ================================================================ GLSL : la porte (cannelures et frise de chevrons)
// Greffé sur materiaux.pierre par opts.etendre. Relief en mètres, normale par dérivées écran (gPerturbe).
const PORTE_FRAG_PARS = /* glsl */`
varying vec4 vPorte;
float porteSillon( float d, float l ) {
	return - ( 1.0 - smoothstep( l * 0.3, l, abs( d ) ) );
}
float porteRelief( float dist ) {
	if ( vPorte.w > 1.5 ) return 0.0;                         // faîte et socle : pierre brute
	float face = smoothstep( 0.78, 0.94, abs( vPorte.z ) );    // faces avant et arrière des jambes
	if ( face <= 0.0 ) return 0.0;
	float x = vPorte.x;
	float y = vPorte.y;
	float bord = smoothstep( 0.04, 0.16, 1.2 - abs( x ) );
	float hauteurs = smoothstep( 0.8, 1.6, y ) * ( 1.0 - smoothstep( 15.2, 15.9, y ) );
	float loin = 1.0 - smoothstep( 34.0, 80.0, dist );
	// cannelures : sin(u · 2π · 5), adoucies (0,012 m : sous la lumière d'or, 0,03 m zébrait la pierre)
	float u = ( x + 1.2 ) / 2.4;
	float h = sin( u * 31.415927 ) * 0.012;
	// frise de chevrons sur la bande centrale de 0,6 m, bordée de deux filets incisés
	float bande = 1.0 - smoothstep( 0.27, 0.32, abs( x ) );
	float s = ( y + abs( x ) * 0.9 ) / 0.34;
	float chev = porteSillon( fract( s ) - 0.5, 0.12 ) * 0.016;
	float filet = porteSillon( abs( x ) - 0.31, 0.03 ) * 0.014 * ( 1.0 - smoothstep( 22.0, 46.0, dist ) );
	h = mix( h, chev, bande * hauteurs ) + filet * hauteurs;
	return h * face * bord * loin;
}
`;
const PORTE_FRAG = /* glsl */`
	{
		float hP = porteRelief( length( vViewPosition ) );
		normal = gPerturbe( - vViewPosition, normal, vec2( dFdx( hP ), dFdy( hP ) ), faceDirection );
		diffuseColor.rgb *= 1.0 + min( hP, 0.0 ) * 9.0;
	}
`;

// ================================================================ GLSL : nuages bas et brume (quads instanciés face caméra)
const NAPPE_V = /* glsl */`
#include <common>
#include <fog_pars_vertex>
attribute vec4 aNappe;       // x : largeur (m), y : opacité, z : type (0 nuage, 1 brume), w : graine
uniform float uNTemps;
varying vec2 vNUv;
varying vec4 vNParams;
varying float vNCam;
void main() {
	vNUv = uv;
	vNParams = aNappe;
	mat4 nInst = mat4( 1.0 );
	#ifdef USE_INSTANCING
		nInst = instanceMatrix;
	#endif
	vec3 centre = ( modelMatrix * nInst * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz;
	float ph = aNappe.w * 6.2831853;
	centre.x += sin( uNTemps * 0.023 + ph ) * mix( 6.0, 3.0, aNappe.z );
	centre.z += cos( uNTemps * 0.017 + ph * 1.3 ) * mix( 4.0, 2.0, aNappe.z );
	vec3 droite = vec3( viewMatrix[ 0 ][ 0 ], viewMatrix[ 1 ][ 0 ], viewMatrix[ 2 ][ 0 ] );
	vec3 haut = vec3( viewMatrix[ 0 ][ 1 ], viewMatrix[ 1 ][ 1 ], viewMatrix[ 2 ][ 1 ] );
	if ( aNappe.z > 0.5 ) {
		droite = normalize( vec3( droite.x, 0.0, droite.z ) + vec3( 1e-5, 0.0, 0.0 ) );
		haut = vec3( 0.0, 1.0, 0.0 );
	}
	float l = aNappe.x;
	float h = l * mix( 0.6, 0.24, aNappe.z );
	vec3 p = centre + droite * ( position.x * l ) + haut * ( position.y * h );
	vec4 mvPosition = viewMatrix * vec4( p, 1.0 );
	gl_Position = projectionMatrix * mvPosition;
	vNCam = length( mvPosition.xyz );
	#include <fog_vertex>
}
`;
const NAPPE_F = /* glsl */`
#include <common>
#include <fog_pars_fragment>
uniform sampler2D uNBruit;
uniform float uNBruitOk;
uniform float uNTemps;
uniform float uNFlash;
uniform float uNFlashLent;
uniform float uNOpacite;
uniform float uNLueur;
uniform vec3 uNNuage;
uniform vec3 uNBrume;
uniform vec3 uNFlashCouleur;
uniform vec3 uNLune;
varying vec2 vNUv;
varying vec4 vNParams;
varying float vNCam;
void main() {
	float type = vNParams.z;
	vec2 c = vNUv - 0.5;
	float r = length( c * vec2( 1.0, mix( 1.0, 0.55, type ) ) ) * 2.0;
	float bord = 1.0 - smoothstep( 0.35, 1.0, r );
	vec2 q = vNUv * vec2( 0.6, mix( 0.4, 0.18, type ) ) + vNParams.w * 7.31 + vec2( uNTemps * 0.006, uNTemps * 0.002 );
	float n = texture( uNBruit, q ).r * 0.62 + texture( uNBruit, q * 2.3 + 0.37 ).r * 0.38;
	n = mix( 0.6, n, uNBruitOk );
	float dens = smoothstep( 0.18, 0.72, n * 0.9 + bord * 0.55 - 0.35 ) * bord;
	if ( type > 0.5 ) dens *= smoothstep( 0.02, 0.32, vNUv.y ) * ( 1.0 - smoothstep( 0.5, 1.0, vNUv.y ) );
	float proche = smoothstep( mix( 5.0, 3.0, type ), mix( 30.0, 16.0, type ), vNCam );
	float a = dens * vNParams.y * uNOpacite * proche;
	if ( a < 0.004 ) discard;
	vec3 col = mix( uNNuage, uNBrume, type ) * ( 0.75 + 0.5 * vNUv.y );
	col += uNLune * ( 0.035 + 0.09 * smoothstep( 0.45, 1.0, vNUv.y ) * ( 1.0 - dens * 0.5 ) );
	col += uNFlashCouleur * ( uNFlash * ( 0.35 + 0.9 * dens ) + uNFlashLent * 0.05 );
	col += uNFlashCouleur * uNLueur * ( 0.2 + 1.1 * dens ) * ( 1.0 - type );   // éclairs internes de l'intro
	gl_FragColor = vec4( col, a );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
}
`;

// ================================================================ GLSL : particules (braises, gouttes d'or, vapeur, éclat)
const PART_V = /* glsl */`
attribute float aTaille;     // diamètre en mètres
attribute vec4 aCouleur;     // rgb HDR, a
uniform float uPProj;        // px physiques par mètre à 1 m
uniform float uPPxMin;
varying vec4 vPCouleur;
varying float vPProf;
void main() {
	vec4 mv = modelViewMatrix * vec4( position, 1.0 );
	gl_Position = projectionMatrix * mv;
	float prof = max( - mv.z, 0.05 );
	float px = aTaille * uPProj / prof;
	float k = clamp( px / uPPxMin, 0.0, 1.0 );   // sous le minimum : taille plancher, énergie conservée
	gl_PointSize = clamp( max( px, uPPxMin ), 1.0, 160.0 );
	vPCouleur = vec4( aCouleur.rgb, aCouleur.a * k * k );
	vPProf = prof;
}
`;
const PART_F = /* glsl */`
varying vec4 vPCouleur;
varying float vPProf;
#ifdef USE_FOG
uniform float fogDensity;
#endif
void main() {
	vec2 c = gl_PointCoord * 2.0 - 1.0;
	float r2 = dot( c, c );
	if ( r2 > 1.0 ) discard;
	float a = clamp( ( exp( - r2 * 3.0 ) - 0.0498 ) / 0.9502, 0.0, 1.0 );
	vec3 col = vPCouleur.rgb * ( a * vPCouleur.a );
	#ifdef USE_FOG
		float ff = 1.0 - exp( - fogDensity * fogDensity * vPProf * vPProf );
		col *= 1.0 - ff;
	#endif
	gl_FragColor = vec4( col, 1.0 );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}
`;

// ================================================================ géométries maison
// Mer : grille resserrée au centre (pied de la falaise), large au loin. Plan xz, normale +y.
function geometrieMer(n, demi, cx, cz) {
  const nv = (n + 1) * (n + 1);
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
  const f = (s) => demi * (0.22 * s + 0.78 * s * s * s);
  let k = 0;
  for (let j = 0; j <= n; j++) {
    const sz = (j / n) * 2 - 1;
    for (let i = 0; i <= n; i++) {
      const sx = (i / n) * 2 - 1;
      pos[k * 3] = cx + f(sx); pos[k * 3 + 1] = 0; pos[k * 3 + 2] = cz + f(sz);
      nor[k * 3 + 1] = 1;
      uv[k * 2] = i / n; uv[k * 2 + 1] = j / n;
      k++;
    }
  }
  const idx = new Uint32Array(n * n * 6);
  let o = 0;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1;
      idx[o++] = a; idx[o++] = c; idx[o++] = b;
      idx[o++] = b; idx[o++] = c; idx[o++] = d;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  if (g.boundingSphere) g.boundingSphere.radius += 6;     // marge des vagues
  return g;
}

// Barre d'or : cylindre couché sur X, surface légèrement irrégulière (métal coulé, jamais une primitive nue)
function geometrieBarre(B, basse) {
  const g = new THREE.CylinderGeometry(BARRE_RAYON, BARRE_RAYON, BARRE_DEMI * 2, basse ? 20 : 32, basse ? 8 : 24, false);
  g.rotateZ(-Math.PI / 2);                                  // l'axe Y devient X
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const r = Math.hypot(y, z);
    if (r < 1e-4) continue;                                 // centres des bouchons
    const a = Math.atan2(z, y);
    const n = (B.fbm2(x * 1.7 + 4.3, a * 1.2 + 9.1, 3, 61) - 0.5) * 0.09
            + Math.sin(x * 2.3 + 1.1) * 0.012;
    const k = 1 + n;
    p.setXYZ(i, x, y * k, z * k);
  }
  g.computeVertexNormals();
  return g;
}

// Coulures : tubes effilés (tour) avec une goutte au bout, en repère « y vers le bas » (le maillage est
// retourné par scale.y négatif). Renvoie la géométrie fusionnée et la position des pointes.
function geometrieCoulures(rng, basse, fusionner) {
  const geos = [];
  const pointes = [];
  const n = 10;
  const radial = basse ? 6 : 10;
  for (let i = 0; i < n; i++) {
    const x = -2.2 + 4.4 * (i + 0.15 + 0.7 * rng()) / n;
    const L = 0.4 + 1.8 * Math.pow(rng(), 1.3);
    const r0 = 0.03 + 0.05 * rng();
    const z = (rng() - 0.35) * 0.16;                        // plus souvent côté caméra
    const y0 = 0.14;                                        // racine noyée dans la barre
    const pts = [new THREE.Vector2(r0 * 1.9, y0)];
    const N = basse ? 7 : 12;
    const yCol = y0 + 0.16;
    for (let k = 0; k <= N; k++) {
      const s = k / N;
      const r = lerp(r0, 0.005, Math.pow(s, 0.85)) * (1 + 0.5 * (1 - lisse(0, 0.12, s)));
      pts.push(new THREE.Vector2(Math.max(0.004, r), yCol + L * s));
    }
    const R = 1.6 * r0;
    const cy = yCol + L + R * 0.92;
    const M = basse ? 5 : 8;
    for (let k = 1; k <= M; k++) {
      const phi = Math.PI * (0.12 + 0.88 * (k / M));
      pts.push(new THREE.Vector2(Math.max(0, R * Math.sin(phi)), cy - R * Math.cos(phi)));
    }
    const g = new THREE.LatheGeometry(pts, radial);
    // ondulation : la coulure n'est jamais droite
    const p = g.attributes.position;
    const ph1 = rng() * 6.28, ph2 = rng() * 6.28;
    for (let k = 0; k < p.count; k++) {
      const yy = p.getY(k);
      const s = clamp((yy - y0) / (L + 0.3));
      p.setX(k, p.getX(k) + 0.025 * Math.sin(yy * 4.2 + ph1) * s);
      p.setZ(k, p.getZ(k) + 0.018 * Math.sin(yy * 3.1 + ph2) * s);
    }
    g.computeVertexNormals();
    g.translate(x, 0, z);
    geos.push(g);
    const yBout = cy + R;
    const sB = clamp((yBout - y0) / (L + 0.3));
    pointes.push({
      x: x + 0.025 * Math.sin(yBout * 4.2 + ph1) * sB,
      z: z + 0.018 * Math.sin(yBout * 3.1 + ph2) * sB,
      y: yBout,
    });
  }
  let fus = null;
  try { fus = fusionner ? fusionner(geos) : null; } catch (e) { fus = null; }
  if (!fus || fus === geos[0]) {
    if (!fus) fus = geos[0];
    for (let i = 1; i < geos.length; i++) geos[i].dispose();
  } else {
    for (const g of geos) if (g !== fus) g.dispose();
  }
  return { geo: fus, pointes };
}

// Repli : terrain sans util/geometrie.js
function terrainRepli(n, relief) {
  const g = new THREE.PlaneGeometry(220, 220, n, n);
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, relief.hauteur(p.getX(i), p.getZ(i)));
  g.computeVertexNormals();
  const ao = new Float32Array(p.count).fill(1);
  g.setAttribute('ao', new THREE.BufferAttribute(ao, 1));
  g.userData.hauteurA = relief.hauteur;
  return g;
}

// Repli : instanciation sans util/geometrie.js
function instancierRepli(geo, mat, transforms) {
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, transforms.length));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
  transforms.forEach((t, i) => {
    p.set(t.position[0], t.position[1], t.position[2]);
    e.set(t.rotation[0], t.rotation[1], t.rotation[2], 'YXZ');
    q.setFromEuler(e);
    s.set(t.scale[0], t.scale[1], t.scale[2]);
    mesh.setMatrixAt(i, m.compose(p, q, s));
  });
  mesh.count = transforms.length;
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  return mesh;
}

// Repli : silhouette d'ALPHA sans util/figure.js (cape et capuche arrondie, encre)
function figureRepli() {
  const groupe = new THREE.Group();
  const profil = [[0.55, 0.05], [0.42, 0.6], [0.24, 1.45], [0.13, 1.58], [0, 1.62]].map(([r, y]) => new THREE.Vector2(r, y));
  const cape = new THREE.LatheGeometry(profil, 24);
  const tete = new THREE.SphereGeometry(0.14, 16, 12);
  tete.scale(1, 1.15, 1.1);
  tete.translate(0, 1.68, 0.03);
  const mat = new THREE.MeshBasicMaterial({ color: 0x050506 });
  const m1 = new THREE.Mesh(cape, mat), m2 = new THREE.Mesh(tete, mat);
  m1.castShadow = true;
  groupe.add(m1, m2);
  return {
    groupe, proxy: m1, mesh: m1,
    setVent() {}, update() {},
    dispose() { cape.dispose(); tete.dispose(); mat.dispose(); groupe.clear(); },
  };
}

// ================================================================ fabrique du chapitre (6.6.1)
export async function creer(ctx) {
  ctx = ctx || {};
  const basse = ctx.qualite === 'basse';
  const groupe = new THREE.Group();
  groupe.name = 'chapitre-alpha';
  const ceder = typeof ctx.ceder === 'function' ? () => ctx.ceder() : () => Promise.resolve();
  const alea = (graine) => (typeof ctx.aleatoire === 'function' ? ctx.aleatoire(graine) : mulberry32(graine));
  const origine = ctx.origine && ctx.origine.isVector3 ? ctx.origine : new THREE.Vector3();
  const versMonde = (v, out = new THREE.Vector3()) =>
    (typeof ctx.versMonde === 'function' ? ctx.versMonde(v, out) : out.copy(v).add(origine));
  const versLocal = (v, out = new THREE.Vector3()) =>
    (typeof ctx.versLocal === 'function' ? ctx.versLocal(v, out) : out.copy(v).sub(origine));
  const son = (nom, params) => {
    try { if (ctx.son && typeof ctx.son.jouer === 'function') ctx.son.jouer(nom, params); } catch (e) { /* son indisponible */ }
  };
  const reduit = mouvementReduit();

  // tout ce que le chapitre crée et doit libérer
  const jetables = [];
  const garder = (o) => { if (o && typeof o.dispose === 'function') jetables.push(o); return o; };
  const liberations = [];

  // --- utilitaires (import tolérant)
  const [modU, modBruit, modGeo, modMat, modTrait, modSil, modFig, modBGU] = await Promise.all([
    ctx.U ? Promise.resolve(null) : importer('../util/uniformes.js'),
    importer('../util/bruit.js'),
    importer('../util/geometrie.js'),
    importer('../util/materiaux.js'),
    importer('../util/trait.js'),
    importer('../util/silhouettes.js'),
    importer('../util/figure.js'),
    importer('three/addons/utils/BufferGeometryUtils.js'),
  ]);
  const U = Object.assign({}, U_REPLI, ctx.U || (modU && modU.U) || {});
  const B = modBruit && typeof modBruit.fbm2 === 'function' && typeof modBruit.ridged2 === 'function' ? modBruit : bruitRepli();
  const G = modGeo || {};
  const M = modMat || {};
  const fusionner = typeof G.fusionner === 'function' ? G.fusionner
    : (modBGU && modBGU.mergeGeometries ? (gs) => modBGU.mergeGeometries(gs, false) : null);
  const instancier = typeof G.instancier === 'function' ? G.instancier : instancierRepli;

  // ============================================================ relief
  const polyCam = echantillonnerRail(0.5, 0.95, 48);
  const polyCamTout = echantillonnerRail(0, 1, 64);
  const polyTrait = new Float32Array(TRAIT_SOL.flatMap((p) => [p[0], p[2]]));
  const relief = creerRelief(B, polyCam, polyTrait);
  await ceder();

  // ============================================================ 1. terrain
  const nT = basse ? 96 : 176;           // 176² : le budget de 160 k triangles reste tenu avec le Trait (≈ 23 k)
  let geoTerrain = null;
  try {
    if (typeof G.terrain === 'function') {
      geoTerrain = G.terrain({ taille: [220, 220], segments: [nT, nT], hauteur: relief.hauteur, ao: true, deformer: relief.deformer });
    }
  } catch (e) { console.warn('[alpha] terrain : repli', e); geoTerrain = null; }
  if (!geoTerrain) geoTerrain = terrainRepli(nT, relief);
  garder(geoTerrain);
  const matSol = garder(typeof M.pierre === 'function'
    // le monde est gravé (1.2) ; contre le scintillement en vue rasante, on élargit d'abord l'espacement
    // (6.7.5) : densité 0,75 → 8 / 0,75 ≈ 10,7 px en haute ; la basse est déjà à 16 px (× 2), on n'y touche pas.
    // Si des bandes persistent au test en mouvement, redescendre la gravure, jamais sous 0,5.
    ? M.pierre({ couleur: '#1A1E24', rugosite: 0.92, flaques: true, gravure: 0.7, densite: basse ? 1 : 0.75, relief: 1.3 })
    : new THREE.MeshStandardMaterial({ color: '#1A1E24', roughness: 0.92 }));
  const terrain = new THREE.Mesh(geoTerrain, matSol);
  terrain.name = 'alpha-terrain';
  terrain.receiveShadow = true;
  groupe.add(terrain);
  const solTrait = geoTerrain.userData && typeof geoTerrain.userData.hauteurA === 'function'
    ? geoTerrain.userData.hauteurA : relief.hauteur;
  await ceder();

  // Points de la fissure sur la paroi : posés sur la vraie surface (lancer de rayon depuis la mer).
  // On ne teste que les triangles de la paroi concernée (quelques centaines au lieu de 65 000).
  const paroi = [];
  {
    let cibleRayon = terrain, sousGeo = null;
    const matRayon = new THREE.MeshBasicMaterial();
    try {
      const pos = geoTerrain.attributes.position, idx = geoTerrain.index;
      if (idx) {
        const sel = [];
        for (let k = 0; k + 2 < idx.count; k += 3) {
          const a = idx.getX(k);
          const x = pos.getX(a), z = pos.getZ(a);
          if (x > -10 && x < 2 && z > -50 && z < -33) sel.push(a, idx.getX(k + 1), idx.getX(k + 2));
        }
        if (sel.length >= 3) {
          sousGeo = new THREE.BufferGeometry();
          sousGeo.setAttribute('position', pos);
          sousGeo.setIndex(sel);
          cibleRayon = new THREE.Mesh(sousGeo, matRayon);
        }
      }
    } catch (e) { cibleRayon = terrain; }
    const ray = new THREE.Raycaster();
    const o = new THREE.Vector3(), d = new THREE.Vector3(0, 0, 1);
    const hits = [];
    cibleRayon.updateMatrixWorld(true);
    // Retour de Paul (23/11) : la ligne rentrait dans la falaise. Le tube a un rayon de 0,22 m et ses points
    // étaient posés à 0,07 m de la roche (tube à moitié dans la paroi) ; entre deux points, la corde traversait
    // les bosses du relief. Points décollés de DECOL_PAROI, puis chaque corde (passage du bord compris) est
    // vérifiée tous les 0,5 m : là où elle frôle ou traverse la roche, un point est ajouté devant la paroi.
    const DECOL_PAROI = 0.4;
    const rocheEn = (x, y) => {          // premier point de roche vu depuis la mer en (x, y), ou null
      try {
        o.set(x, y, zFalaise(x) - 40);
        ray.set(o, d);
        ray.near = 0;
        ray.far = 60;
        hits.length = 0;
        cibleRayon.raycast(ray, hits);
        if (!hits.length) return null;
        hits.sort((a, b) => a.distance - b.distance);
        return hits[0];
      } catch (e) { return null; }
    };
    for (const [x, y] of TRAIT_PAROI) {
      const pt = new THREE.Vector3(x, y, zParoiAnalytique(x, y) - DECOL_PAROI);
      const h = rocheEn(x, y);
      if (h) {
        pt.copy(h.point);
        // normale tournée vers la mer : on s'en écarte le long d'elle ; sinon, droit vers la mer
        if (h.face && h.face.normal && h.face.normal.z < -0.3) pt.addScaledVector(h.face.normal, DECOL_PAROI / -h.face.normal.z);
        else pt.z -= DECOL_PAROI;
      }
      paroi.push([pt.x, pt.y, pt.z]);
    }
    for (let passe = 0; passe < 2; passe++) {
      const brut = paroi.splice(0, paroi.length);
      let prec = TRAIT_SOL[TRAIT_SOL.length - 1];
      for (const p of brut) {
        const L = Math.hypot(p[0] - prec[0], p[1] - prec[1], p[2] - prec[2]);
        const n = Math.max(1, Math.ceil(L / 0.5));
        let dernier = -9;
        for (let k = 1; k < n; k++) {
          const t = k / n;
          const x = prec[0] + (p[0] - prec[0]) * t, y = prec[1] + (p[1] - prec[1]) * t, z = prec[2] + (p[2] - prec[2]) * t;
          if (y > -0.05) continue;                 // encore sur le plateau : le sol drapé s'en charge
          const h = rocheEn(x, y);
          if (!h) continue;
          // la corde passe à moins de 0,26 m de la roche (rayon du tube + marge) : point posé devant la paroi
          if (z > h.point.z - 0.26 && k - dernier >= 2) { paroi.push([x, y, h.point.z - DECOL_PAROI]); dernier = k; }
        }
        paroi.push(p);
        prec = p;
      }
    }
    if (sousGeo) { sousGeo.setIndex(null); sousGeo.deleteAttribute('position'); sousGeo.dispose(); }
    matRayon.dispose();
  }
  await ceder();

  // ============================================================ 2. la porte Λ (héros) : jambes, faîte, socle de la figure
  const matPorte = garder(typeof M.pierre === 'function'
    ? M.pierre({
      // traits plus fins et un peu moins couvrants : de près, la gravure pleine sous l'or tissait une grille
      couleur: '#22262D', rugosite: 0.88, gravure: 0.82, densite: 1.4, envMapIntensity: 0.15, cle: 'alpha-porte-v1',
      etendre(shader) {
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nattribute vec4 aPorte;\nvarying vec4 vPorte;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvPorte = aPorte;');
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\n' + PORTE_FRAG_PARS)
          .replace('#include <emissivemap_fragment>', PORTE_FRAG + '\n#include <emissivemap_fragment>')
          // basse (téléphone, rendu sous-échantillonné) : les trous de la hachure sous l'or faisaient des
          // paillettes en blocs ; la couverture se rapproche de sa moyenne (le grain reste, plus doux)
          .replace('couv = max( couv, gAplat );', 'couv = mix( couv, moy, uQualite < 0.5 ? 0.55 : 0.0 );\n\t\t\tcouv = max( couv, gAplat );');
      },
    })
    : new THREE.MeshStandardMaterial({ color: '#22262D', roughness: 0.88 }));

  const geoPorte = (() => {
    const esp = basse ? 0.42 : 0.24;
    const parties = [];
    const ecorner = typeof G.ecorner === 'function' ? G.ecorner : null;
    const ajouterPorte = (g, id, dy) => {
      const p = g.attributes.position;
      const a = new Float32Array(p.count * 4);
      for (let i = 0; i < p.count; i++) {
        a[i * 4] = p.getX(i); a[i * 4 + 1] = p.getY(i) + dy; a[i * 4 + 2] = p.getZ(i); a[i * 4 + 3] = id;
      }
      g.setAttribute('aPorte', new THREE.BufferAttribute(a, 4));
      if (!g.attributes.ao) g.setAttribute('ao', new THREE.BufferAttribute(new Float32Array(p.count).fill(1), 1));
    };
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s1 = new THREE.Vector3(1, 1, 1);
    // jambes : pied enfoncé de 0,6 m, base en (±5,2, 0, 0), inclinées de 15° vers l'intérieur
    for (const cote of [-1, 1]) {
      const g = new THREE.BoxGeometry(2.4, 17, 2.0, 6, 34, 5);
      try {
        if (ecorner) ecorner(g, { amplitude: 0.18, largeurArete: 0.35, espacement: esp, graine: cote < 0 ? 11 : 23, fissures: { nombre: 2, profondeur: 0.06 }, cannelures: false });
      } catch (err) { console.warn('[alpha] écornage des jambes', err); }
      ajouterPorte(g, cote < 0 ? 0 : 1, 8.5);
      g.translate(0, 8.5, 0);
      e.set(0, 0, cote * THREE.MathUtils.degToRad(15));
      g.applyMatrix4(m.compose(new THREE.Vector3(cote * 5.2, -0.6, 0), q.setFromEuler(e), s1));
      parties.push(g);
    }
    // pierre de faîte : cache la jonction des jambes
    {
      const g = new THREE.BoxGeometry(3.8, 1.9, 2.5, 8, 4, 5);
      try { if (ecorner) ecorner(g, { amplitude: 0.18, largeurArete: 0.35, espacement: esp, graine: 37 }); } catch (err) { /* pierre lisse */ }
      ajouterPorte(g, 2, 0);
      e.set(0, THREE.MathUtils.degToRad(2), THREE.MathUtils.degToRad(-1.5));
      g.applyMatrix4(m.compose(new THREE.Vector3(0, 16.7, 0), q.setFromEuler(e), s1));
      parties.push(g);
    }
    // socle de la figure : rocher de 1,6 × 0,9 × 1,4 m, sommet à y = 0,85. Rocher facetté dont le dessus
    // est taillé en plan (les pieds de la figure y reposent) ; repli : bloc écorné évasé.
    let socle = null;
    try {
      if (typeof G.rochers === 'function') {
        const g = G.rochers(1, { detail: basse ? 1 : 2, amplitude: 0.4, aplatir: [0.75, 0.85], graine: 77 })[0];
        g.computeBoundingBox();
        const bb = g.boundingBox;
        g.translate(-(bb.min.x + bb.max.x) / 2, -bb.max.y, -(bb.min.z + bb.max.z) / 2);   // sommet à y = 0
        const h0 = Math.max(0.2, bb.max.y - bb.min.y);
        g.scale(1.6 / Math.max(0.2, bb.max.x - bb.min.x), 1.15 / h0, 1.4 / Math.max(0.2, bb.max.z - bb.min.z));
        const p = g.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const y = p.getY(i);
          if (y > -0.14) p.setY(i, -0.14 + (y + 0.14) * 0.06);            // plan de taille, à peine bosselé
        }
        g.computeVertexNormals();
        g.translate(0, 0.85 + 0.14, 0);                                      // le plan de taille arrive à 0,85
        ajouterPorte(g, 3, 0);
        e.set(0, 0.32, 0);
        g.applyMatrix4(m.compose(new THREE.Vector3(FIGURE.x, 0, FIGURE.z), q.setFromEuler(e), s1));
        socle = g;
      }
    } catch (err) { socle = null; }
    if (socle) parties.push(socle);
    else {
      const g = new THREE.BoxGeometry(1.6, 0.9, 1.4, 4, 2, 4);
      try { if (ecorner) ecorner(g, { amplitude: 0.24, largeurArete: 0.5, bruitFaces: 0.55, espacement: basse ? 0.3 : 0.16, graine: 53, fissures: { nombre: 2, profondeur: 0.05 } }); } catch (err) { /* bloc lisse */ }
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i);
        const k = 1 + 0.16 * (0.45 - y) / 0.9 + 0.05 * Math.sin(Math.atan2(p.getZ(i), p.getX(i)) * 3 + 1.7);
        const yy = y + (0.45 - y) * 0.65 * lisse(0.3, 0.45, y);  // le dessus s'aplatit (continu)
        p.setXYZ(i, p.getX(i) * k, yy, p.getZ(i) * k);
      }
      g.computeVertexNormals();
      ajouterPorte(g, 3, 0);
      e.set(0.04, 0.32, -0.03);
      g.applyMatrix4(m.compose(new THREE.Vector3(FIGURE.x, 0.4, FIGURE.z), q.setFromEuler(e), s1));
      parties.push(g);
    }
    let fus = null;
    try { fus = fusionner ? fusionner(parties) : null; } catch (err) { fus = null; }
    if (fus && fus !== parties[0]) { for (const g of parties) if (g !== fus) g.dispose(); return fus; }
    // sans fusion possible : un groupe de maillages (même matériau)
    return parties;
  })();
  const porte = new THREE.Group();
  porte.name = 'alpha-porte';
  for (const g of (Array.isArray(geoPorte) ? geoPorte : [geoPorte])) {
    garder(g);
    const mesh = new THREE.Mesh(g, matPorte);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    porte.add(mesh);
  }
  groupe.add(porte);
  await ceder();

  // ============================================================ 3. la barre d'or et 4. les coulures
  const matBarre = garder(typeof M.orEnFusion === 'function'
    ? M.orEnFusion({ remplissage: 'centre', demiLongueur: BARRE_DEMI })
    : Object.assign(new THREE.MeshBasicMaterial({ color: C('#FFB21E', 3) }), { uniforms: { uRemplissage: { value: 1 }, uChaleur: { value: 1 } } }));
  const geoBarre = garder(geometrieBarre(B, basse));
  const barre = new THREE.Mesh(geoBarre, matBarre);
  barre.name = 'alpha-barre';
  barre.position.set(0, BARRE_Y, 0);
  groupe.add(barre);

  const rngCoul = alea(2207);
  const coul = geometrieCoulures(rngCoul, basse, fusionner);
  garder(coul.geo);
  const matCoulures = garder(typeof M.orEnFusion === 'function'
    ? M.orEnFusion({ remplissage: 'bas', demiLongueur: 1.25, centre: 1.25 })
    : Object.assign(new THREE.MeshBasicMaterial({ color: C('#FFB21E', 3) }), { uniforms: { uRemplissage: { value: 1 }, uChaleur: { value: 1 } } }));
  const coulures = new THREE.Mesh(coul.geo, matCoulures);
  coulures.name = 'alpha-coulures';
  coulures.position.set(0, BARRE_Y, 0);
  coulures.scale.set(1, -1, 1);                             // repère « y vers le bas » : la coulure pend
  groupe.add(coulures);

  // proxy de survol de la barre (plus large que la barre : facile à viser)
  const geoProxyBarre = garder(new THREE.CylinderGeometry(0.75, 0.75, 5.2, 10, 1));
  geoProxyBarre.rotateZ(-Math.PI / 2);
  const matProxy = garder(new THREE.MeshBasicMaterial({ visible: false }));
  const proxyBarre = new THREE.Mesh(geoProxyBarre, matProxy);
  proxyBarre.position.set(0, BARRE_Y, 0);
  proxyBarre.name = 'alpha-barre-proxy';
  groupe.add(proxyBarre);
  await ceder();

  // ============================================================ 6. éboulis et dalles brisées
  const matRoche = garder(typeof M.pierre === 'function'
    ? M.pierre({ couleur: '#1C2026', rugosite: 0.9, gravure: 0.85, densite: 1.3 })
    : new THREE.MeshStandardMaterial({ color: '#1C2026', roughness: 0.9 }));
  const libre = (x, z, s) => {
    if (z < zFalaise(x) + 1.0 + s * 0.5) return false;                    // ni sur l'arête ni dans le vide
    if (Math.abs(x) < 3.2 && Math.abs(z) < 3.2) return false;              // l'ouverture de la porte reste dégagée
    if (Math.abs(Math.abs(x) - 5.2) < 1.1 && Math.abs(z) < 1.0) return false;
    if (distPoly(x, z, polyCamTout) < 1.8 + 0.6 * s) return false;         // rail de caméra
    if (distPoly(x, z, polyTrait) < 0.8 + 0.55 * s) return false;          // la fissure d'or reste visible
    if (Math.hypot(x - FIGURE.x, z - FIGURE.z) < 1.8 + 0.5 * s) return false;
    if (z > 16 && Math.abs(x - 2) < 7 && s > 0.7) return false;            // pas de gros bloc devant l'objectif
    return true;
  };
  {
    const rng = alea(3301);
    const nR = basse ? 50 : 120;
    const gros = [], petits = [];
    let essais = 0;
    while (gros.length + petits.length < nR && essais < nR * 10) {
      essais++;
      const auPied = (gros.length + petits.length) < nR * 0.75;
      let x, z;
      if (auPied) {
        const cote = rng() < 0.5 ? -1 : 1;
        const [gx, gz] = gauss2(rng);
        x = cote * 5.2 + gx * 4; z = gz * 4;
      } else {
        x = (rng() * 2 - 1) * 60; z = -36 + rng() * 62;
      }
      const s = 0.3 + 2.3 * Math.pow(rng(), 2.4);
      if (!libre(x, z, s)) continue;
      const t = {
        position: [x, relief.hauteur(x, z) - 0.05 * s, z],
        rotation: [(rng() - 0.5) * 0.45, rng() * Math.PI * 2, (rng() - 0.5) * 0.45],
        scale: [s * (0.8 + rng() * 0.4), s * (0.55 + rng() * 0.45), s * (0.8 + rng() * 0.4)],
      };
      (s >= 0.9 && !basse ? gros : petits).push(t);
    }
    const lots = [];
    try {
      if (typeof G.rochers === 'function') {
        const gG = basse ? [] : G.rochers(2, { detail: 2, graine: 5 });
        const gP = G.rochers(2, { detail: 1, graine: 9 });
        gG.forEach((g, i) => lots.push([g, gros.filter((_, k) => k % gG.length === i)]));
        gP.forEach((g, i) => lots.push([g, petits.filter((_, k) => k % gP.length === i)]));
      }
    } catch (e) { console.warn('[alpha] rochers : repli', e); lots.length = 0; }
    if (!lots.length) {
      const g = new THREE.IcosahedronGeometry(0.5, 1);
      g.setAttribute('ao', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(1), 1));
      lots.push([g, gros.concat(petits)]);
    }
    for (const [g, liste] of lots) {
      garder(g);
      if (!liste.length) continue;
      const inst = instancier(g, matRoche, liste);
      inst.name = 'alpha-eboulis';
      inst.castShadow = false;
      inst.receiveShadow = true;
      groupe.add(inst);
    }
    // 12 dalles brisées de 1,8 × 0,25 × 1,2 m, inclinées de 5 à 25°
    const geoDalle = garder(new THREE.BoxGeometry(1.8, 0.25, 1.2, 4, 1, 3));
    try { if (typeof G.ecorner === 'function') G.ecorner(geoDalle, { amplitude: 0.06, largeurArete: 0.2, espacement: basse ? null : 0.3, graine: 71, fissures: { nombre: 1, profondeur: 0.03 } }); } catch (e) { /* dalle lisse */ }
    if (!geoDalle.attributes.ao) geoDalle.setAttribute('ao', new THREE.BufferAttribute(new Float32Array(geoDalle.attributes.position.count).fill(1), 1));
    const dalles = [];
    essais = 0;
    while (dalles.length < 12 && essais < 200) {
      essais++;
      let x, z;
      if (dalles.length < 7) {
        const cote = rng() < 0.5 ? -1 : 1;
        const a = rng() * Math.PI * 2, r = 2.5 + rng() * 6.5;
        x = cote * 5.2 + Math.cos(a) * r; z = Math.sin(a) * r;
      } else {
        x = (rng() * 2 - 1) * 26; z = -30 + rng() * 44;
      }
      if (!libre(x, z, 1.1)) continue;
      const incl = THREE.MathUtils.degToRad(5 + rng() * 20), axe = rng() * Math.PI * 2;
      dalles.push({
        position: [x, relief.hauteur(x, z) + 0.04, z],
        rotation: [incl * Math.cos(axe), rng() * Math.PI * 2, incl * Math.sin(axe)],
        scale: [0.8 + rng() * 0.45, 1, 0.8 + rng() * 0.45],
      });
    }
    if (dalles.length) {
      const inst = instancier(geoDalle, matRoche, dalles);
      inst.name = 'alpha-dalles';
      inst.receiveShadow = true;
      groupe.add(inst);
    }
  }
  await ceder();

  // ============================================================ 8. la mer d'orage
  const nMer = basse ? 64 : 128;
  const geoMer = garder(geometrieMer(nMer, 450, -4, -60));
  const uniMer = {
    uMerTemps: U.uTemps, uMerAmp: { value: 0.85 }, uMerBruit: U.uBruit2D, uMerBruitOk: { value: U.uBruit2D.value ? 1 : 0 },
    uMerFlash: U.uFlash, uMerFlashDir: U.uFlashDir, uMerFlashCouleur: U.uFlashCouleur,
    uMerCielHaut: { value: C('#0B0E13') }, uMerCielHorizon: { value: C('#1E2631') }, uMerEcume: { value: C('#8A939C') },
  };
  const matMer = garder(new THREE.MeshStandardMaterial({ color: '#07090C', roughness: 0.14, metalness: 0, envMapIntensity: 0 }));
  matMer.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniMer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + MER_VERT_PARS)
      .replace('#include <beginnormal_vertex>', MER_BEGINNORMAL)
      .replace('#include <begin_vertex>', MER_BEGIN);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + MER_FRAG_PARS)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + MER_COULEUR)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + MER_RUGOSITE)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + MER_NORMALE)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + MER_EMISSIF);
  };
  matMer.customProgramCacheKey = () => 'alpha-mer-v1';
  try { if (typeof M.ajouterGravure === 'function') M.ajouterGravure(matMer, { gravure: 0.8, cle: 'alpha-mer-v1' }); }
  catch (e) { console.warn('[alpha] gravure de la mer indisponible', e); }
  const mer = new THREE.Mesh(geoMer, matMer);
  mer.name = 'alpha-mer';
  mer.position.y = -26;
  mer.receiveShadow = false;
  groupe.add(mer);
  await ceder();

  // ============================================================ 9. silhouettes monumentales (révélées par le flash)
  if (modSil && typeof modSil.carte === 'function') {
    const defs = [
      ['veilleur', 200, [-260, -26, -420]],
      ['fleche', 240, [180, -26, -520]],
      ['arche', 160, [-40, -26, -640]],
    ];
    for (const [nom, hauteur, position] of defs) {
      try {
        const m = modSil.carte(ctx, nom, { hauteur, position });
        groupe.add(m);
        if (m.userData && typeof m.userData.dispose === 'function') liberations.push(m.userData.dispose);
      } catch (e) { console.warn('[alpha] silhouette ' + nom, e); }
    }
  }

  // ============================================================ 7. la silhouette d'ALPHA
  let figure = null;
  try {
    if (modFig && typeof modFig.creer === 'function') figure = modFig.creer(ctx, { hauteur: 1.8, vent: 1 });
  } catch (e) { console.warn('[alpha] figure : repli', e); figure = null; }
  if (!figure || !figure.groupe) figure = figureRepli();
  figure.groupe.position.set(FIGURE.x, FIGURE.pied, FIGURE.z);
  figure.groupe.rotation.y = FIGURE.lacet;                  // de dos, face à la porte
  groupe.add(figure.groupe);
  await ceder();

  // ============================================================ le Trait de Α
  let trait = null;
  let uImpact = 0.55, u4 = 0.5, u3 = 0.45;
  if (modTrait && typeof modTrait.creerTrait === 'function') {
    try {
      const points = TRAIT_AIR.concat(TRAIT_SOL, paroi).map(v3);
      trait = modTrait.creerTrait(ctx, {
        points,
        anguleux: true,
        eclair: { niveaux: 3, amplitude: 0.15, segMin: 3, segMax: 6, plan: new THREE.Vector3(1, 0, 0) },
        plagesSol: [I_SOL],
        sol: (x, z) => solTrait(x, z),
        rayon: [0.08, 0.22],
        rayonMinPx: 1.2,
        etat: 'air',
        etincelles: true,
        etincellesMax: basse ? 170 : 420,
        graine: 7,
      });
      groupe.add(trait.mesh);
      // cœur de l'éclair (tube) baissé de 18 %, même teinte d'or : il brûlait au blanc dans l'arche.
      // Le halo et les étincelles gardent leur intensité.
      try { if (trait.mesh.material && trait.mesh.material.color) trait.mesh.material.color.setScalar(TEINTE_TRAIT); } catch (e) { /* rien */ }
      uImpact = trait.uDe(I_IMPACT);
      u4 = trait.uDe(4);
      u3 = trait.uDe(3);
      trait.setProgression(uImpact);
    } catch (e) { console.warn('[alpha] Trait indisponible', e); trait = null; }
  }
  await ceder();

  // ============================================================ 5. gouttes, braises, vapeur, éclat : un seul appel de dessin
  const PMAX = basse ? 90 : 200;
  const part = (() => {
    const geo = new THREE.BufferGeometry();
    const P = new Float32Array(PMAX * 3), Cc = new Float32Array(PMAX * 4), S = new Float32Array(PMAX);
    const aP = new THREE.BufferAttribute(P, 3).setUsage(THREE.DynamicDrawUsage);
    const aC = new THREE.BufferAttribute(Cc, 4).setUsage(THREE.DynamicDrawUsage);
    const aS = new THREE.BufferAttribute(S, 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', aP);
    geo.setAttribute('aCouleur', aC);
    geo.setAttribute('aTaille', aS);
    geo.setDrawRange(0, 0);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 4, 0), 30);
    const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uPPxMin: { value: 1.6 } }]);
    uniforms.uPProj = U.uProjEchelle;
    const mat = new THREE.ShaderMaterial({
      uniforms, vertexShader: PART_V, fragmentShader: PART_F,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: true,
    });
    mat.customProgramCacheKey = () => 'alpha-particules-v1';
    const points = new THREE.Points(geo, mat);
    points.name = 'alpha-particules';
    points.frustumCulled = false;
    points.renderOrder = 3;
    points.raycast = () => {};
    return {
      points, geo, mat, aP, aC, aS, P, Cc, S, n: 0,
      pos: new Float32Array(PMAX * 3), vel: new Float32Array(PMAX * 3),
      age: new Float32Array(PMAX), vie: new Float32Array(PMAX), type: new Uint8Array(PMAX),
      taille: new Float32Array(PMAX), graine: new Float32Array(PMAX), aux: new Float32Array(PMAX), aux2: new Float32Array(PMAX),
    };
  })();
  garder(part.geo); garder(part.mat);
  groupe.add(part.points);
  const BRAISE = 0, GOUTTE_FORME = 1, GOUTTE = 2, VAPEUR = 3, ECLAT = 4;
  const rngP = alea(4409);
  function emettre(type, x, y, z, vx, vy, vz, vie, taille, aux = 0, aux2 = 0) {
    if (part.n >= PMAX) return -1;
    const i = part.n++;
    const j = i * 3;
    part.pos[j] = x; part.pos[j + 1] = y; part.pos[j + 2] = z;
    part.vel[j] = vx; part.vel[j + 1] = vy; part.vel[j + 2] = vz;
    part.age[i] = 0; part.vie[i] = Math.max(0.01, vie); part.type[i] = type;
    part.taille[i] = taille; part.graine[i] = rngP(); part.aux[i] = aux; part.aux2[i] = aux2;
    return i;
  }
  function tuer(i) {
    const n = --part.n;
    if (i === n) return;
    const a = i * 3, b = n * 3;
    part.pos[a] = part.pos[b]; part.pos[a + 1] = part.pos[b + 1]; part.pos[a + 2] = part.pos[b + 2];
    part.vel[a] = part.vel[b]; part.vel[a + 1] = part.vel[b + 1]; part.vel[a + 2] = part.vel[b + 2];
    part.age[i] = part.age[n]; part.vie[i] = part.vie[n]; part.type[i] = part.type[n];
    part.taille[i] = part.taille[n]; part.graine[i] = part.graine[n]; part.aux[i] = part.aux[n]; part.aux2[i] = part.aux2[n];
  }
  const COUL = {
    blanc: C('#FFE7A3'), fusion: C('#FFB21E'), braise: C('#FF8A2A'), vapeur: C('#B8AE9F'),
  };

  // ============================================================ BONUS : nuages bas (intro) et brume au sol
  const nappes = (() => {
    const rng = alea(5501);
    const liste = [];
    const nNuages = basse ? 14 : 30;
    for (let i = 0; i < nNuages; i++) {
      const loin = i >= nNuages * 0.73;
      const x = loin ? (rng() * 2 - 1) * 160 : (rng() * 2 - 1) * 45;
      const z = loin ? -110 - rng() * 120 : -50 + rng() * 90;
      const y = loin ? 58 + rng() * 26 : 55 + rng() * 35;
      const l = loin ? 80 + rng() * 50 : 28 + rng() * 32;
      liste.push([x, y, z, l, (loin ? 0.45 : 0.35) + rng() * 0.3, 0, rng()]);
    }
    const nBrume = basse ? 6 : 12;
    let essais = 0;
    while (liste.length < nNuages + nBrume && essais < 200) {
      essais++;
      const k = liste.length - nNuages;
      let x, z;
      if (k < 2) { x = k === 0 ? -9 : 7; z = k === 0 ? -40.5 : -41.5; }   // brume qui monte de la falaise (raccord)
      else { x = (rng() * 2 - 1) * 46; z = -34 + rng() * 54; }
      if (k >= 2 && Math.hypot(x - 3, z - 31) < 10) continue;          // jamais sur l'objectif au repos
      const y = (k < 2 ? -2.5 : relief.hauteur(x, z)) + 1.6;
      liste.push([x, y, z, 25 * (0.85 + rng() * 0.3), 0.16, 1, rng()]);
    }
    const geo = new THREE.PlaneGeometry(1, 1);
    const attr = new Float32Array(liste.length * 4);
    liste.forEach((l, i) => { attr[i * 4] = l[3]; attr[i * 4 + 1] = l[4]; attr[i * 4 + 2] = l[5]; attr[i * 4 + 3] = l[6]; });
    geo.setAttribute('aNappe', new THREE.InstancedBufferAttribute(attr, 4));
    const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uNOpacite: { value: 1 }, uNLueur: { value: 0 }, uNBruitOk: { value: U.uBruit2D.value ? 1 : 0 },
      uNNuage: { value: C('#0E1218', 1.2) }, uNBrume: { value: C('#2A3442', 0.9) },
      uNFlashCouleur: { value: C('#9FD8FF') }, uNLune: { value: C('#A9BCD0') },
    }]);
    Object.assign(uniforms, { uNBruit: U.uBruit2D, uNTemps: U.uTemps, uNFlash: U.uFlash, uNFlashLent: U.uFlashLent });
    const mat = new THREE.ShaderMaterial({
      uniforms, vertexShader: NAPPE_V, fragmentShader: NAPPE_F,
      transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide,
      forceSinglePass: true,   // transparent + DoubleSide : une seule passe (sinon dos puis face)
    });
    mat.customProgramCacheKey = () => 'alpha-nappes-v1';
    const mesh = new THREE.InstancedMesh(geo, mat, liste.length);
    const m = new THREE.Matrix4();
    liste.forEach((l, i) => mesh.setMatrixAt(i, m.makeTranslation(l[0], l[1], l[2])));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    mesh.renderOrder = 1;
    mesh.name = 'alpha-nappes';
    mesh.raycast = () => {};
    return { mesh, geo, mat };
  })();
  garder(nappes.geo); garder(nappes.mat);
  groupe.add(nappes.mesh);

  // ============================================================ ambiance (6.6.3)
  const ambiance = {
    // coucher de soleil (retour de Paul, 23/11) : « lune » = soleil bas, devant à droite (liseré doré)
    brouillard: { couleur: '#D29470', densite: 0.005 },
    hemi: { ciel: '#B4C2E0', sol: '#6E4C3C', intensite: 1.0 },
    lune: { couleur: '#FFC48A', intensite: 2.2, direction: [0.75, 0.1, -0.65] },
    or: [
      { position: [0, BARRE_Y, 0.4], suitTrait: false, couleur: '#FFB21E', intensite: 260, distance: 40 },
      { position: null, suitTrait: true, couleur: '#FFB21E', intensite: 140, distance: 25 },
    ],
    spot: { intensite: 0 },
    ciel: { visible: true, lueurInterne: 0.05 },
    pluie: { mode: 'off', intensite: 0, vent: 14, vitesse: 18 },
    eclairs: { actifs: true, intervalle: [6, 12], azimut: [-60, 60], distance: [150, 450], clic: true },
    ombre: { centre: [0, 6, 0], taille: 46 },
    parallaxe: 1,
    decalageCadre: 0.10,
    post: {
      // seuil 0,93 (au lieu de 0,88) : le cœur de l'éclair dans l'arche ne voile plus le héros de blanc
      exposition: 0.95, bloom: { force: 0.6, rayon: 0.55, seuil: 0.95 },
      contraste: 1.1, saturation: 1.12, vignette: 0.28, grain: 0.015, hachures: 0.02,
    },
    son: { accord: 'Am', pluie: 0, vent: 0.5, passeBas: 18000, reverb: 'exterieur', couches: { bulles: false, sonar: false, choeur: false } },
  };

  // ============================================================ état et animation
  const modeIntroDefaut = reduit ? 'reduite' : (introDejaVue() ? 'courte' : 'longue');
  let modeIntro = modeIntroDefaut;
  let introEnCours = false;
  let introFinie = false;
  let dernierAppelIntro = -10;     // horloge du dernier appel de intro()
  let horloge = 0;                 // horloge propre (s), avancée par update
  let phase = 'frappee';           // 'avant' (barre noire, intro) | 'frappee'
  let tImpact = -1e6;              // horloge de l'impact (très ancien : état final)
  let actif = false;
  let survolBarre = 0, survolBarreCible = 0;
  let eclatClic = 0;
  let ventFin = 0;
  let accuBraises = 0, accuContact = 0;
  let dernierGresillement = -10;
  let debitPose = undefined;
  const prochaineGoutte = coul.pointes.map((_, i) => 1.2 + i * 0.37 + rngP() * 1.5);
  const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpM = new THREE.Vector3();
  const vContact = new THREE.Vector3(0, BARRE_Y, 0);
  const intensiteOr = [ambiance.or[0].intensite, ambiance.or[1].intensite];
  const POST_REPOS = { exposition: ambiance.post.exposition, vignette: ambiance.post.vignette };
  const POST_PORTRAIT = { exposition: 0.10, vignette: 0.18 };     // écarts appliqués en portrait

  const ageImpact = () => (phase === 'avant' ? -1 : horloge - tImpact);
  const remplissage = () => (phase === 'avant' ? 0 : clamp(ageImpact() / DUREE_REMPLISSAGE));
  const pousseCoulures = () => (phase === 'avant' ? 0 : easeOutCubic((ageImpact() - 0.45) / 0.8));

  function poserDebit(v) {
    if (!trait || debitPose === v) return;
    debitPose = v;
    try { trait.setDebit(v); } catch (e) { /* ancienne version du Trait */ }
  }

  // Barre noire, coulures rentrées, lumière d'or éteinte : l'état avant la frappe
  function preparerAvant() {
    phase = 'avant';
    tImpact = 1e9;
    if (trait) {
      try { trait.setEtat('air', 0); trait.setEclat(1); } catch (e) { /* rien */ }
      trait.setProgression(0);
    }
    poserDebit(null);
    part.n = 0;
  }

  // L'impact : la barre s'embrase du centre vers les extrémités, gerbe d'étincelles, éclat, son
  function declencherImpact(rapide) {
    phase = 'frappee';
    tImpact = horloge - (rapide ? 0.35 : 0);
    if (trait) {
      trait.setProgression(uImpact);
      try { trait.setEtat('roche', 0.6); trait.setEclat(1); } catch (e) { /* rien */ }
      if (!rapide) {
        try { trait.gerbe(basse ? 150 : 300, vContact, { force: 2.2, plancher: 0.02 }); } catch (e) { /* rien */ }
      }
    }
    if (!rapide) {
      emettre(ECLAT, 0, BARRE_Y, 0.05, 0, 0, 0, 0.3, 1.5);
      son('etincelles');
      if (!reduit && ctx.post) {
        try {
          if (typeof ctx.post.impact === 'function') ctx.post.impact();
          else if (typeof ctx.post.moduler === 'function') ctx.post.moduler({ bloom: 0.5, exposition: 1.32, ca: 0.005 }, { bloom: 0.2, exposition: 0.08, ca: 0.06 });
        } catch (e) { /* post indisponible */ }
      }
    }
  }

  // État final (remontée depuis Β, saut direct, mouvement réduit)
  function etatFinal() {
    phase = 'frappee';
    tImpact = -1e6;
    if (trait) { try { trait.setEtat('roche', 0); } catch (e) { /* rien */ } }
  }

  // Progression du Trait pendant l'intro
  function uIntro(t) {
    if (modeIntro === 'courte') {
      if (t < 0.12) return lerp(u3, u4, t / 0.12);
      if (t < 0.2) return lerp(u4, uImpact, (t - 0.12) / 0.08);
      return uImpact;
    }
    if (t < 0.2) return 0;
    if (t < 1.95) return u4 * (1 - Math.pow(1 - (t - 0.2) / 1.75, 2.2));
    if (t < 2.12) return u4;                                // la pointe crépite au-dessus du faîte
    if (t < 2.2) return lerp(u4, uImpact, (t - 2.12) / 0.08);   // la frappe
    return uImpact;
  }

  function majIntro(t) {
    if (introFinie) return;
    introEnCours = true;
    const D = DUREE_INTRO[modeIntro], tI = T_IMPACT[modeIntro];
    if (modeIntro === 'reduite') {
      if (phase === 'avant') etatFinal();
    } else if (t < tI) {
      if (phase !== 'avant') preparerAvant();
      if (trait) trait.setProgression(uIntro(t));
      const tension = modeIntro === 'longue' && t > 1.95;
      poserDebit(tension ? 90 : null);
      if (trait) { try { trait.setEclat(tension ? 1.8 : 1); } catch (e) { /* rien */ } }
    } else if (phase === 'avant') {
      declencherImpact(false);
    }
    // deux éclairs internes allument les nuages bas (intro longue, lumière de scène seulement)
    const bosse = (c, l) => Math.exp(-((t - c) / l) * ((t - c) / l));
    // (amplitude modeste : la lueur couvre beaucoup d'écran, elle ne doit jamais valoir un flash, cf. D12)
    nappes.mat.uniforms.uNLueur.value = modeIntro === 'longue' ? 0.3 * bosse(0.24, 0.06) + 0.22 * bosse(0.6, 0.08) : 0;
    if (t >= D) { introFinie = true; introEnCours = false; nappes.mat.uniforms.uNLueur.value = 0; }
  }

  // Secousse de l'impact (s'ajoute à celle du moteur, sans flash)
  function secousse(out) {
    const a = ageImpact();
    if (reduit || a < 0 || a > 0.6) return;
    const k = 0.06 * Math.exp(-a / 0.16);
    out.position.x += Math.sin(a * 61.0) * k;
    out.position.y += Math.sin(a * 47.0 + 1.3) * k * 0.7;
  }

  // ---- caméra sur le rail (6.5) : le moteur reçoit une pose locale
  function camera(p, out, etat) {
    out = out || {};
    if (!out.position) out.position = new THREE.Vector3();
    if (!out.cible) out.cible = new THREE.Vector3();
    p = clamp(Number.isFinite(+p) ? +p : 0);
    out.fov = poseRail(p, out.position, out.cible);
    out.roulis = 0;
    // portrait : sujet recentré (la figure et la porte restent dans le cadre)
    const cam = (etat && etat.camera) || ctx.camera;
    const aspect = cam && cam.aspect ? cam.aspect : 1.6;
    if (aspect < 1) {
      const k = lisse(1.0, 0.62, aspect) * (1 - lisse(0.5, 0.66, p));
      out.position.x -= 2.2 * k;
      out.cible.x -= 0.9 * k;
    }
    // paysage : le faîte du Α passe sous la bande du chrome au repos
    corrigerPaysage(out, lisse(0.9, 1.05, aspect) * (1 - lisse(0, 0.45, p)));
    // la caméra suit la pointe du Trait dans sa descente (plus franchement sur la paroi)
    const w = lerp(0.55, 0.8, lisse(0.84, 0.92, p)) * lisse(0.64, 0.80, p);
    if (w > 0 && trait) out.cible.lerp(trait.pointe(tmpA), w);
    return out;
  }

  // ---- pose de l'intro (Α seulement) ; renvoie true quand l'intro est finie
  function intro(t, out, opts) {
    out = out || {};
    if (!out.position) out.position = new THREE.Vector3();
    if (!out.cible) out.cible = new THREE.Vector3();
    t = Math.max(0, Number.isFinite(+t) ? +t : 0);
    dernierAppelIntro = horloge;
    // option (hors contrat) : { courte: bool } impose la durée ; prise en compte au tout début de l'intro
    if (opts && typeof opts.courte === 'boolean' && !introFinie && t < 0.1) {
      const voulu = reduit ? 'reduite' : (opts.courte ? 'courte' : 'longue');
      if (voulu !== modeIntro) modeIntro = voulu;
    }
    majIntro(t);
    if (modeIntro === 'reduite') {
      camera(0, out, null);
    } else if (modeIntro === 'courte') {
      camera(0, out, null);
      const k = 1 - easeOutCubic(t / DUREE_INTRO.courte);
      out.position.y += 0.9 * k;
      out.position.z += 1.4 * k;
      out.cible.y += 0.4 * k;
    } else {
      const te = t <= 2.2 ? 2.2 * power2InOut(t / 2.2) : 2.2 + 1.6 * easeInOutSine((t - 2.2) / 1.6);
      const u = COURBE_INTRO.indice(te) / (COURBE_INTRO.n - 1);
      COURBE_INTRO.pos.getPoint(u, out.position);
      COURBE_INTRO.cible.getPoint(u, out.cible);
      out.fov = 35;
      out.roulis = 0;
      // la caméra suit la pointe du Trait qui descend (sans cela, il naît hors du cadre), puis revient
      // sur la barre pour la frappe
      if (trait) {
        const w = 0.75 * (1 - lisse(1.9, 2.45, t));
        if (w > 0) out.cible.lerp(trait.pointe(tmpA), w);
      }
      // portrait : rejoint en douceur le cadrage recentré du repos
      const aspect = ctx.camera && ctx.camera.aspect ? ctx.camera.aspect : 1.6;
      if (aspect < 1) {
        const k = lisse(1.0, 0.62, aspect) * lisse(2.2, 3.8, t);
        out.position.x -= 2.2 * k;
        out.cible.x -= 0.9 * k;
      }
      // paysage : rejoint le cadrage du repos (faîte sous la bande du chrome)
      corrigerPaysage(out, lisse(0.9, 1.05, aspect) * lisse(2.2, 3.8, t));
    }
    secousse(out);
    return t >= DUREE_INTRO[modeIntro];
  }

  // ---- particules : simulation et écriture des attributs
  function majParticules(dt, etat) {
    const vent = U.uVent && U.uVent.value ? U.uVent.value : null;
    const vx = vent ? vent.x * 1.6 : 0.3, vz = vent ? vent.y * 1.6 : 0;
    const g = pousseCoulures();
    const tps = horloge;
    let i = 0;
    while (i < part.n) {
      const j = i * 3;
      const ty = part.type[i];
      part.age[i] += dt;
      const a = part.age[i] / part.vie[i];
      if (ty === GOUTTE_FORME) {
        // la goutte gonfle au bout de sa coulure, puis se détache
        const pt = coul.pointes[part.aux[i] | 0];
        part.pos[j] = pt.x; part.pos[j + 1] = BARRE_Y - pt.y * g; part.pos[j + 2] = pt.z;
        if (a >= 1) {
          part.type[i] = GOUTTE; part.age[i] = 0; part.vie[i] = 3;
          part.vel[j] = 0; part.vel[j + 1] = -0.25; part.vel[j + 2] = 0;
        }
      } else if (ty === GOUTTE) {
        part.vel[j + 1] -= 9.8 * dt;
        part.pos[j] += part.vel[j] * dt; part.pos[j + 1] += part.vel[j + 1] * dt; part.pos[j + 2] += part.vel[j + 2] * dt;
        if (part.pos[j + 1] <= part.aux2[i]) {
          const x = part.pos[j], y = part.aux2[i] + 0.04, z = part.pos[j + 2];
          tuer(i);
          emettre(VAPEUR, x, y, z, vx * 0.2, 0.35, vz * 0.2, 0.6, 0.12);
          if (tps - dernierGresillement > 0.5) { dernierGresillement = tps; son('gresillement'); }
          continue;
        }
      } else if (ty === BRAISE) {
        const gr = part.graine[i];
        const kv = 1 - Math.exp(-0.9 * dt), ku = 1 - Math.exp(-1.2 * dt);
        part.vel[j] += (vx - part.vel[j]) * kv + Math.sin(tps * 1.3 + gr * 17 + part.pos[j + 1] * 0.8) * 0.9 * dt;
        part.vel[j + 2] += (vz - part.vel[j + 2]) * kv + Math.cos(tps * 1.1 + gr * 11 + part.pos[j] * 0.7) * 0.9 * dt;
        part.vel[j + 1] += (0.85 + gr * 0.55 - part.vel[j + 1]) * ku;
        part.pos[j] += part.vel[j] * dt; part.pos[j + 1] += part.vel[j + 1] * dt; part.pos[j + 2] += part.vel[j + 2] * dt;
      } else if (ty === VAPEUR) {
        part.pos[j] += part.vel[j] * dt; part.pos[j + 1] += part.vel[j + 1] * dt; part.pos[j + 2] += part.vel[j + 2] * dt;
      }
      if (part.age[i] >= part.vie[i] && part.type[i] !== GOUTTE_FORME) { tuer(i); continue; }
      i++;
    }
    // écriture des attributs (taille et couleur HDR selon le type)
    for (let k = 0; k < part.n; k++) {
      const j = k * 3, c4 = k * 4;
      part.P[j] = part.pos[j]; part.P[j + 1] = part.pos[j + 1]; part.P[j + 2] = part.pos[j + 2];
      const ty = part.type[k];
      const a = clamp(part.age[k] / part.vie[k]);
      let r = 0, gg = 0, b = 0, al = 1, s = part.taille[k];
      if (ty === BRAISE) {
        const fl = 0.72 + 0.28 * Math.sin(tps * (9 + part.graine[k] * 7) + part.graine[k] * 30);
        const kb = lisse(0.0, 0.45, a), kr = lisse(0.45, 1.0, a);
        r = lerp(lerp(COUL.blanc.r * 3.2, COUL.fusion.r * 2.6, kb), COUL.braise.r * 1.1, kr);
        gg = lerp(lerp(COUL.blanc.g * 3.2, COUL.fusion.g * 2.6, kb), COUL.braise.g * 1.1, kr);
        b = lerp(lerp(COUL.blanc.b * 3.2, COUL.fusion.b * 2.6, kb), COUL.braise.b * 1.1, kr);
        al = lisse(0, 0.12, a) * (1 - lisse(0.55, 1, a)) * fl;
        s *= 1 - 0.5 * a;
      } else if (ty === GOUTTE_FORME || ty === GOUTTE) {
        r = COUL.fusion.r * 4; gg = COUL.fusion.g * 4; b = COUL.fusion.b * 4;
        if (ty === GOUTTE_FORME) s *= 0.35 + 0.65 * lisse(0, 1, a);
      } else if (ty === VAPEUR) {
        r = COUL.vapeur.r * 0.55; gg = COUL.vapeur.g * 0.55; b = COUL.vapeur.b * 0.55;
        al = 0.3 * (1 - a) * (1 - a);
        s = lerp(part.taille[k], 0.7, lisse(0, 1, a));
      } else if (ty === ECLAT) {
        r = COUL.blanc.r * 3.5; gg = COUL.blanc.g * 3.5; b = COUL.blanc.b * 3.5;
        al = (1 - a) * (1 - a) * (1 - a);
        s = lerp(part.taille[k], part.taille[k] * 2, easeOutCubic(a));
      }
      part.Cc[c4] = r; part.Cc[c4 + 1] = gg; part.Cc[c4 + 2] = b; part.Cc[c4 + 3] = al;
      part.S[k] = s;
    }
    part.geo.setDrawRange(0, part.n);
    part.aP.needsUpdate = true;
    part.aC.needsUpdate = true;
    part.aS.needsUpdate = true;
  }

  // ---- émissions continues (braises, contact, gouttes)
  function emissions(dt) {
    if (phase === 'avant') return;
    const rem = remplissage();
    // braises qui montent de la barre (80, 30 en basse)
    if (rem > 0.3) {
      const cible = basse ? 30 : 80;
      const taux = (cible / 3.3) * (0.4 + 0.6 * rem) * (1 + 0.8 * survolBarre);
      accuBraises += taux * dt;
      while (accuBraises >= 1) {
        accuBraises -= 1;
        emettre(BRAISE,
          (rngP() * 2 - 1) * 2.6, BARRE_Y + 0.22 + rngP() * 0.1, (rngP() - 0.5) * 0.3,
          (rngP() - 0.5) * 0.4, 0.6 + rngP() * 0.8, (rngP() - 0.5) * 0.4,
          2.4 + rngP() * 1.8, 0.035 + rngP() * 0.03);
      }
    } else accuBraises = 0;
    // étincelles au contact entre le Trait et la barre (40/s, 15/s en basse)
    const debit = (basse ? 15 : 40) * (1 + 1.5 * survolBarre);
    if (trait) {
      const auContact = trait.progression !== undefined ? Math.abs(trait.progression - uImpact) < 0.002 : true;
      if (auContact) { poserDebit(Math.round(debit)); accuContact = 0; }
      else {
        poserDebit(null);
        accuContact += debit * dt;
        const nb = Math.floor(accuContact);
        if (nb > 0) {
          accuContact -= nb;
          try { trait.gerbe(nb, vContact, { force: 0.7, plancher: 0.02 }); } catch (e) { /* rien */ }
        }
      }
    }
    // gouttes qui se détachent des coulures toutes les 0,8 à 2,5 s
    if (pousseCoulures() > 0.95) {
      for (let k = 0; k < coul.pointes.length; k++) {
        if (horloge < prochaineGoutte[k]) continue;
        prochaineGoutte[k] = horloge + 0.8 + 1.7 * rngP();
        const pt = coul.pointes[k];
        emettre(GOUTTE_FORME, pt.x, BARRE_Y - pt.y, pt.z, 0, 0, 0, 0.35 + rngP() * 0.3, 0.05, k, relief.hauteur(pt.x, pt.z));
      }
    }
  }

  // ---- lumières d'or (coordonnées monde)
  function majLumieres(dt) {
    const rig = ctx.rig;
    if (!rig || !rig.or) return;
    const o0 = rig.or[0], o1 = rig.or[1];
    const a = ageImpact();
    if (o0) {
      if (phase === 'avant') o0.intensity = 0;
      else {
        const vie = 1 + 0.045 * Math.sin(horloge * 11.3) * Math.sin(horloge * 6.7 + 1.1) + 0.03 * Math.sin(horloge * 23.1);
        const flare = a >= 0 && a < 2 ? 1.5 * Math.exp(-a / 0.2) : 0;
        o0.intensity = intensiteOr[0] * ((0.25 + 0.75 * remplissage()) * vie * (1 + 0.35 * survolBarre) + flare + eclatClic * 1.5);
      }
    }
    if (o1 && trait) {
      trait.pointe(tmpA);
      const u = trait.progression !== undefined ? trait.progression : uImpact;
      const loin = clamp(tmpA.distanceTo(vContact) / 4);
      // au sol, la lumière flotte 1,2 m au-dessus de la fissure : pas de point brûlé (1/d²) sur la pierre
      const auSol = u > uImpact + 0.003 ? 1 : 0;
      tmpA.y += 1.6 * auSol;
      versMonde(tmpA, tmpM);
      o1.position.copy(tmpM);
      o1.intensity = u > 1e-4 ? intensiteOr[1] * (phase === 'avant' ? 1 : (0.3 + 0.7 * loin) * (1 - 0.55 * auSol)) : 0;
    }
  }

  // ---- update (6.6.4)
  function update(etat) {
    etat = etat || {};
    const dt = clamp(Number.isFinite(etat.dt) ? etat.dt : 1 / 60, 0, 0.05);
    const t = Number.isFinite(etat.t) ? etat.t : horloge;
    horloge += dt;
    const p = clamp(Number.isFinite(etat.p) ? etat.p : 0);
    const enIntro = etat.intro !== null && etat.intro !== undefined && Number.isFinite(+etat.intro);
    // l'intro est « pilotée » si le moteur la signale dans etat, ou s'il vient d'appeler intro()
    const introPilotee = enIntro || (introEnCours && !introFinie && horloge - dernierAppelIntro < 0.25);
    if (enIntro) majIntro(+etat.intro);
    else if (phase === 'avant' && !introPilotee) {          // intro interrompue : état final en 0,35 s
      declencherImpact(true);
      introFinie = true;
      introEnCours = false;
    }
    if (!introPilotee) nappes.mat.uniforms.uNLueur.value = 0;
    // portrait (téléphone, fov 60) : le ciel d'orage remplit la moitié du cadre et montait la moyenne à
    // 0,21 ; on baisse doucement l'exposition et on resserre la vignette sur le héros (relu à chaque image
    // par le moteur, amorti par post.js). Le paysage garde ses valeurs.
    {
      const camA = etat.camera && etat.camera.aspect ? etat.camera.aspect : (ctx.camera && ctx.camera.aspect ? ctx.camera.aspect : 1.6);
      const kP = lisse(1.0, 0.62, camA);
      ambiance.post.exposition = POST_REPOS.exposition - POST_PORTRAIT.exposition * kP;
      ambiance.post.vignette = POST_REPOS.vignette + POST_PORTRAIT.vignette * kP;
    }

    // le Trait : suspendu à la barre jusqu'à p = 0,62, puis il dévale le plateau et la falaise
    if (trait) {
      if (!introPilotee || introFinie) trait.setProgression(uImpact + (1 - uImpact) * remap(p, 0.62, 1.0));
      trait.update(t, dt);
    }
    const masque = Number.isFinite(etat.masque) ? etat.masque : 0;
    if (masque > 0.98 && p > 0.5) return;                   // écran couvert en sortie : le strict minimum

    // barre et coulures
    survolBarre = lerp(survolBarre, survolBarreCible, 1 - Math.exp(-6 * dt));
    eclatClic = Math.max(0, eclatClic - dt * 2.2);
    const rem = remplissage();
    const uB = matBarre.uniforms;
    if (uB) {
      if (uB.uRemplissage) uB.uRemplissage.value = rem;
      if (uB.uChaleur) uB.uChaleur.value = 1 + 0.3 * survolBarre + 0.4 * eclatClic;
    }
    const gC = pousseCoulures();
    coulures.scale.y = -Math.max(0.0005, gC);
    const uC = matCoulures.uniforms;
    if (uC) {
      if (uC.uRemplissage) uC.uRemplissage.value = phase === 'avant' ? 0 : clamp((ageImpact() - 0.4) / 0.9);
      if (uC.uChaleur) uC.uChaleur.value = 0.9 + 0.2 * survolBarre;
    }

    // la figure : cape au vent, claque plus fort au survol
    if (ventFin && horloge > ventFin) { ventFin = 0; try { figure.setVent(1); } catch (e) { /* rien */ } }
    try { figure.update(t, dt); } catch (e) { /* rien */ }

    emissions(dt);
    majParticules(dt, etat);
    majLumieres(dt);
    uniMer.uMerBruitOk.value = U.uBruit2D.value ? 1 : 0;
    nappes.mat.uniforms.uNBruitOk.value = uniMer.uMerBruitOk.value;
    // les nuages bas s'effacent un peu une fois la caméra posée sur le plateau
    const camY = etat.camera && etat.camera.position ? etat.camera.position.y - origine.y : (enIntro ? 60 : 2);
    nappes.mat.uniforms.uNOpacite.value = lerp(nappes.mat.uniforms.uNOpacite.value, camY > 30 ? 1 : 0.7, 1 - Math.exp(-2 * dt));

    // bourdonnement : proximité de la pointe (0..1) ; le son ignore les appels sans valeur
    if (trait && ctx.son && typeof ctx.son.setProximiteTrait === 'function' && etat.camera && etat.camera.position) {
      versMonde(trait.pointe(tmpA), tmpB);
      try { ctx.son.setProximiteTrait(1 - lisse(3, 45, tmpB.distanceTo(etat.camera.position))); } catch (e) { /* rien */ }
    }
  }

  // ============================================================ interactions (6.8.3)
  const retirers = [];
  if (typeof ctx.interactif === 'function') {
    try {
      retirers.push(ctx.interactif(proxyBarre, {
        libelle: 'FOUDRE',
        survol(actifSurvol, hit) {
          survolBarreCible = actifSurvol ? 1 : 0;
          if (!actifSurvol || phase === 'avant') return;
          const pt = hit && hit.point ? versLocal(hit.point, tmpB) : tmpB.copy(vContact);
          pt.y = BARRE_Y;
          pt.x = clamp(pt.x, -BARRE_DEMI + 0.5, BARRE_DEMI - 0.5);
          pt.z = clamp(pt.z, -0.3, 0.3);
          if (trait) { try { trait.gerbe(basse ? 24 : 50, pt, { force: 1.2, plancher: 0.02 }); } catch (e) { /* rien */ } }
          son('bourdon', { db: 6, duree: 1.5 });
          son('etincelles');
        },
        clic() {
          if (phase === 'avant') return;
          eclatClic = 1;
          try { if (ctx.eclairs && typeof ctx.eclairs.frapper === 'function') ctx.eclairs.frapper({ point: versMonde(vContact, new THREE.Vector3()), proche: true }); }
          catch (e) { /* éclairs indisponibles */ }
          if (trait) { try { trait.gerbe(basse ? 40 : 90, vContact, { force: 1.8, plancher: 0.02 }); } catch (e) { /* rien */ } }
          emettre(ECLAT, 0, BARRE_Y, 0.05, 0, 0, 0, 0.25, 1.4);
          son('etincelles');
        },
      }));
    } catch (e) { console.warn('[alpha] interactif barre', e); }
    try {
      retirers.push(ctx.interactif(figure.proxy || figure.mesh || figure.groupe, {
        libelle: 'ALPHA',
        survol(actifSurvol) {
          if (!actifSurvol) return;
          try { figure.setVent(2); } catch (e) { /* rien */ }
          ventFin = horloge + 1.5;
          son('tissu', { force: 0.5 });
        },
      }));
    } catch (e) { console.warn('[alpha] interactif figure', e); }
  }

  // ============================================================ API du chapitre
  return {
    groupe,
    ambiance,
    camera,
    update,
    intro,
    activer(sens) {
      actif = true;
      if (sens < 0 || (phase === 'avant' && !introEnCours)) etatFinal();
      try { if (ctx.ui && typeof ctx.ui.couleurTrait === 'function') ctx.ui.couleurTrait('#D8B66A'); } catch (e) { /* rien */ }
    },
    desactiver() {
      actif = false;
      survolBarre = survolBarreCible = 0;
      ventFin = 0;
      try { figure.setVent(1); } catch (e) { /* rien */ }
      poserDebit(null);
      part.n = 0;
      part.geo.setDrawRange(0, 0);
    },
    // extra (hors contrat) : position monde de la pointe du Trait, pour le moteur ou le son
    pointeTrait(out = new THREE.Vector3()) {
      return trait ? versMonde(trait.pointe(tmpA), out) : versMonde(vContact, out);
    },
    // vol entre deux mondes (moteur) : extrémités du Trait, le pont d'or relie la fin de l'un au début du suivant
    debutTrait(out = new THREE.Vector3(), d = 0) { return trait ? versMonde(trait.pointA(d, tmpA), out) : versMonde(vContact, out); },
    finTrait(out = new THREE.Vector3(), d = 0) { return trait ? versMonde(trait.pointA(1 - d, tmpA), out) : versMonde(vContact, out); },
    // extra (hors contrat, bancs et ?debug) : permet de rejouer l'intro
    reinitialiserIntro() {
      introFinie = false;
      introEnCours = false;
      modeIntro = modeIntroDefaut;
    },
    get actif() { return actif; },
    dispose() {
      for (const r of retirers) { try { if (typeof r === 'function') r(); } catch (e) { /* rien */ } }
      retirers.length = 0;
      if (trait) { try { trait.dispose(); } catch (e) { /* rien */ } trait = null; }
      try { figure.dispose(); } catch (e) { /* rien */ }
      for (const f of liberations) { try { f(); } catch (e) { /* rien */ } }
      liberations.length = 0;
      for (const o of jetables) { try { o.dispose(); } catch (e) { /* rien */ } }
      jetables.length = 0;
      groupe.clear();
    },
  };
}

export default { meta, creer };
