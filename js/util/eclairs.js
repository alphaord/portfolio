// util/eclairs.js — éclairs, flash, frappes (événements). Section 6.7.7 ; SPEC_V3 §1.8 (studio sombre).
// Lot moteur-monde. Coordonnées MONDE partout.
//
// v3, studio sombre (02/12) : l'éclair reste peint en mélange NORMAL : un trait CLAIR sur la nuit (cœur blanc,
// halo = MONDES.clair du monde, posés par studio.ambianceStudio). Le cœur est porté à 1,6 en HDR pour que le
// bloom (seuil effectif 1,2) l'accroche ; opacité = intensité. Le flash de traversée est un bref éclaircissement
// (lumière rig.eclair, voile post), jamais un assombrissement.
// Couleurs par chapitre : configurer({ couleurCoeur, couleurHalo, brouillardFlash }).
// brouillardFlash: null n'éclaircit plus le brouillard pendant le flash.
//
// Photosensibilité (D12, WCAG 2.3.1) :
//  - au plus 2 pics de lumière par frappe (motif 1 → 0,3 → 0,8 → 0) ;
//  - au moins 1,2 s entre deux frappes (6 s en mode atténué), clics compris ;
//  - voile plein écran = UNE impulsion plafonnée à 0,22, et 0 en mode atténué ;
//  - mode atténué par défaut si prefers-reduced-motion : intensité × 0,5, un seul pic, pas de voile.
//
// configurer(ambiance.eclairs [, { ombre: ambiance.ombre, origine }]) accepte, en plus des champs de 6.6.3 :
//   force (0..2, défaut 1), voile (0..1), visibles (false : flash sans éclair visible), sol (y monde du sol
//   des frappes automatiques), relatifCamera (azimut compté depuis la direction de la caméra),
//   symetrique, sousEau (true / false ; défaut : automatique si le brouillard dépasse 0,026), ombre { centre, taille },
//   ombreAnimee (true / false ; défaut : automatique, héros skinné, à morphs ou à customDepthMaterial),
//   couleurCoeur (hex, défaut '#FFFFFF'), couleurHalo (hex, défaut '#9FD8FF'),
//   brouillardFlash (hex, ou null pour ne pas teinter le brouillard ; défaut '#D2E2F2').
// Ombre : une passe à la 1re image du flash, puis toutes les 3 images seulement si un héros animé porte une ombre.
// Extras exposés : voile, secousse (Vector3 monde à ajouter à la caméra), attenue, clic, actifs,
//   setAttenue(bool), setOmbre(centreMonde, taille), groupe.

import * as THREE from 'three';
import { U } from './uniformes.js';

// Couleurs par défaut des clés de configurer (SPEC_V3 §1.8)
const COUL_COEUR = '#FFFFFF';                                // OMEGA (sombre) : cœur blanc pur sur la nuit
const COUL_HALO = '#9FD8FF';
const COUL_BROUILLARD_FLASH = '#D2E2F2';                     // le flash éclaircit la brume (null : aucune teinte)
const COUL_FLASH = new THREE.Color('#DDF3FF');               // lumière rig.eclair

// Couleur lisible : hex '#RGB' / '#RRGGBB', nombre 0xRRGGBB ou THREE.Color ; sinon le défaut
const RE_HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
function poserCouleur(out, v, defaut) {
  if (v && v.isColor) return out.copy(v);
  if (typeof v === 'number' && Number.isFinite(v)) return out.setHex(v);
  if (typeof v === 'string' && RE_HEX.test(v.trim())) return out.set(v.trim());
  return out.set(defaut);
}

const DEFAUTS = { actifs: true, intervalle: [6, 12], azimut: [-60, 60], distance: [150, 450], clic: true };

const POOL = 3;               // éclairs visibles simultanés
const VIE = 0.32;             // durée de vie d'un éclair (s)
const MAX_SOMMETS = 720;      // par éclair (2 par point de polyligne)
const MAX_INDICES = 2100;
const ECART_MIN = 1.2;        // s entre deux frappes
const ECART_MIN_ATTENUE = 6;  // s entre deux frappes en mode atténué
const VOILE_MAX = 0.22;
const LUMIERE_MAX = 6;        // intensité de rig.eclair au pic
const DUREE_LENT = 1.5;       // rémanence de U.uFlashLent

// Motifs de lumière (temps en s → 0..1). Deux pics au plus.
const MOTIF_PLEIN = [[0, 0], [0.04, 1], [0.11, 0.3], [0.17, 0.8], [0.30, 0]];
const MOTIF_ATTENUE = [[0, 0], [0.04, 1], [0.30, 0]];

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lisse = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const DEG = Math.PI / 180;
const rien = () => {};

function motif(t, cles) {
  if (t <= 0 || t >= cles[cles.length - 1][0]) return 0;
  for (let i = 0; i < cles.length - 1; i++) {
    const a = cles[i], b = cles[i + 1];
    if (t <= b[0]) {
      const u = (t - a[0]) / (b[0] - a[0]);
      const s = u * u * (3 - 2 * u);
      return a[1] + (b[1] - a[1]) * s;
    }
  }
  return 0;
}

// Impulsion unique du voile : montée en 30 ms, descente sans rebond jusqu'à 220 ms.
function impulsionVoile(t) {
  if (t <= 0 || t >= 0.22) return 0;
  if (t < 0.03) return lisse(0, 0.03, t);
  const u = 1 - (t - 0.03) / 0.19;
  return u * u;
}

// rng déterministe (mulberry32) : chaque frappe tire sa graine
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function versVecteur(v, out) {
  if (!v) return null;
  if (v.isVector3) return out.copy(v);
  if (Array.isArray(v) && v.length >= 3) return out.set(+v[0] || 0, +v[1] || 0, +v[2] || 0);
  if (typeof v.x === 'number') return out.set(v.x, v.y || 0, v.z || 0);
  return null;
}

// ---------------------------------------------------------------------------------------------
// Shader du ruban face caméra. v3 (studio sombre) : mélange normal, couleur = mix(halo, cœur × 1,6, cœur),
// opacité = intensité (cœur opaque, halo doux). Une épaisseur minimale en pixels garde l'éclair lisible au loin.
// ---------------------------------------------------------------------------------------------
const VERTEX = /* glsl */`
uniform float uProjEchelle;
uniform float uAvance;
uniform float uIntensite;
uniform float uBranches;
uniform float uFondu;   // 1 : le pied de l'éclair se perd dans le rideau de pluie (frappe lointaine)
attribute vec3 aTan;
attribute float aCote;
attribute vec3 aInfo;   // x : abscisse de révélation (0 en haut), y : niveau, z : effilement
varying float vCote;
varying float vCoeur;
varying float vEclat;
void main() {
	vec3 P = position;
	vec3 versCam = cameraPosition - P;
	float dist = max(length(versCam), 0.001);
	vec3 cote = cross(aTan, versCam / dist);
	float lc = length(cote);
	cote = lc > 1e-4 ? cote / lc : vec3(1.0, 0.0, 0.0);
	float mParPx = dist / max(uProjEchelle, 1.0);
	float niv = aInfo.y;
	float eff = aInfo.z;
	float minCoeur = (niv < 0.5 ? 1.7 : (niv < 1.5 ? 1.15 : 0.9)) * mParPx;
	float wCoeur = max(0.15 * eff, minCoeur);
	float wHalo = max(max(1.2 * eff, (niv < 0.5 ? 13.0 : 7.0) * mParPx), wCoeur * 3.0);
	P += cote * aCote * wHalo * 0.5;
	vCote = aCote;
	vCoeur = wCoeur / wHalo;
	// traceur : la tête descend, tout ce qui est derrière elle est allumé
	float tete = 1.0 - smoothstep(uAvance - 0.035, uAvance, aInfo.x);
	float br = niv < 0.5 ? 1.0 : uBranches * (niv < 1.5 ? 1.0 : 0.75);
	// le haut du canal se perd dans la base des nuages
	float nuage = mix(0.3, 1.0, smoothstep(0.0, 0.12, aInfo.x));
	// atmosphère : l'éclair n'est pas soumis au brouillard de scène, il s'adoucit seul au loin
	float atm = mix(0.55, 1.0, exp(-dist / 900.0));
	// frappe lointaine : pas de pied qui flotte au-dessus d'un sol invisible
	float pied = mix(1.0, 1.0 - 0.85 * smoothstep(0.82, 1.0, aInfo.x), uFondu);
	vEclat = uIntensite * tete * br * nuage * atm * pied;
	gl_Position = projectionMatrix * viewMatrix * vec4(P, 1.0);
}
`;

const FRAGMENT = /* glsl */`
uniform vec3 uCouleurCoeur;
uniform vec3 uCouleurHalo;
uniform float uIntensite;
varying float vCote;
varying float vCoeur;
varying float vEclat;
void main() {
	if (uIntensite <= 0.0001) discard;
	float d = abs(vCote);
	float aa = fwidth(d) * 1.2;
	float coeur = 1.0 - smoothstep(max(vCoeur * 0.5 - aa, 0.0), vCoeur + aa, d);
	float halo = exp(-d * d * 6.5) * (1.0 - smoothstep(0.7, 1.0, d));
	// cœur opaque même à force 0,5 (vEclat ≈ 0,5 au pic) ; halo voilé autour
	float I = vEclat * (3.0 * coeur + 0.6 * halo);
	vec3 col = mix(uCouleurHalo, uCouleurCoeur * 1.6, coeur);
	gl_FragColor = vec4(col, clamp(I, 0.0, 1.0));
}
`;

// ---------------------------------------------------------------------------------------------
// Génération : déplacement récursif du point milieu (6 niveaux, décalage 0,4 × longueur),
// branches avec une probabilité de 0,3, longues de 0,4 à 0,7 × leur segment parent.
// ---------------------------------------------------------------------------------------------
const _dir = new THREE.Vector3();
const _perp = new THREE.Vector3();

function perpAleatoire(dir, rng, out) {
  for (let k = 0; k < 4; k++) {
    out.set(rng() * 2 - 1, rng() * 2 - 1, rng() * 2 - 1);
    out.addScaledVector(dir, -out.dot(dir));
    const l = out.length();
    if (l > 1e-3) return out.multiplyScalar(1 / l);
  }
  out.set(1, 0, 0).addScaledVector(dir, -dir.x);
  if (out.lengthSq() < 1e-6) out.set(0, 0, 1);
  return out.normalize();
}

function probaBranche(niveau, prof) {
  if (prof >= 2) return niveau < 2 ? 0.14 : 0.06;
  return [0.3, 0.3, 0.22, 0.12][niveau] || 0;
}

// points : Vector3[] ; renvoie la polyligne subdivisée. Les graines de branches vont dans `graines`.
function subdiviser(points, niveaux, rng, rugosite, graines, prof, maxGraines) {
  let pts = points;
  for (let n = 0; n < niveaux; n++) {
    const suite = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const len = a.distanceTo(b) || 1e-3;
      _dir.subVectors(b, a).multiplyScalar(1 / len);
      perpAleatoire(_dir, rng, _perp);
      const m = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5)
        .addScaledVector(_perp, (rng() + rng() - 1) * rugosite * len);
      suite.push(m, b);
      if (graines && graines.length < maxGraines && n < 4 && rng() < probaBranche(n, prof)) {
        graines.push({ depart: m, dirParent: _dir.clone(), longueur: len * (0.4 + 0.3 * rng()), niveau: n });
      }
    }
    pts = suite;
  }
  return pts;
}

// Fabrique les polylignes d'un éclair de A (nuage) vers B (sol)
function genererEclair(A, B, rng) {
  const graines = [];
  const canal = subdiviser([A.clone(), B.clone()], 6, rng, 0.4, graines, 1, 6);
  // abscisse de révélation du canal principal (0 en haut → 1 au sol)
  let total = 0;
  for (let i = 1; i < canal.length; i++) total += canal[i].distanceTo(canal[i - 1]);
  total = Math.max(total, 1e-3);
  let cumul = 0;
  canal[0].t = 0;
  for (let i = 1; i < canal.length; i++) { cumul += canal[i].distanceTo(canal[i - 1]); canal[i].t = cumul / total; }
  const lignes = [{ pts: canal, niveau: 0 }];

  const sousGraines = [];
  const fabriquerBranche = (g, prof, cible) => {
    const dir = g.dirParent.clone();
    perpAleatoire(dir, rng, _perp);
    dir.addScaledVector(_perp, 0.55 + 0.6 * rng()).normalize();
    if (dir.y > -0.12) { dir.y = -0.12 - rng() * 0.35; dir.normalize(); }
    const fin = g.depart.clone().addScaledVector(dir, g.longueur);
    const niv = Math.max(2, 5 - g.niveau - prof);
    const pts = subdiviser([g.depart, fin], niv, rng, 0.42, cible, prof + 1, cible ? 6 : 0);
    const t0 = typeof g.depart.t === 'number' ? g.depart.t : 0.5;
    let c = 0;
    pts[0].t = t0;
    for (let i = 1; i < pts.length; i++) {
      c += pts[i].distanceTo(pts[i - 1]);
      // on ne réécrit pas l'abscisse d'un point partagé avec le parent
      if (typeof pts[i].t !== 'number') pts[i].t = t0 + c / total;
    }
    lignes.push({ pts, niveau: prof });
  };
  for (const g of graines) fabriquerBranche(g, 1, sousGraines);
  for (const g of sousGraines) fabriquerBranche(g, 2, null);
  return lignes;
}

// Remplit la géométrie d'un éclair ; renvoie le nombre d'indices écrits.
function remplirGeometrie(geo, lignes) {
  const pos = geo.attributes.position.array;
  const tan = geo.attributes.aTan.array;
  const cote = geo.attributes.aCote.array;
  const info = geo.attributes.aInfo.array;
  const idx = geo.index.array;
  let v = 0, k = 0;
  for (const ligne of lignes) {
    const pts = ligne.pts;
    const n = pts.length;
    if (n < 2) continue;
    if ((v + n * 2) > MAX_SOMMETS || (k + (n - 1) * 6) > MAX_INDICES) break;
    const v0 = v;
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
      _dir.subVectors(b, a);
      if (_dir.lengthSq() < 1e-10) _dir.set(0, -1, 0); else _dir.normalize();
      const u = i / (n - 1);
      let eff;
      if (ligne.niveau === 0) eff = 0.8 + 0.2 * u;                     // le canal s'épaissit vers le sol
      else if (ligne.niveau === 1) eff = 0.55 * (1 - 0.75 * u) + 0.05;
      else eff = 0.34 * (1 - 0.8 * u) + 0.04;
      for (let s = 0; s < 2; s++) {
        const o = v * 3;
        pos[o] = p.x; pos[o + 1] = p.y; pos[o + 2] = p.z;
        tan[o] = _dir.x; tan[o + 1] = _dir.y; tan[o + 2] = _dir.z;
        cote[v] = s === 0 ? -1 : 1;
        info[o] = p.t || 0; info[o + 1] = ligne.niveau; info[o + 2] = eff;
        v++;
      }
    }
    for (let i = 0; i < n - 1; i++) {
      const a = v0 + i * 2;
      idx[k++] = a; idx[k++] = a + 1; idx[k++] = a + 2;
      idx[k++] = a + 1; idx[k++] = a + 3; idx[k++] = a + 2;
    }
  }
  geo.attributes.position.needsUpdate = true;
  geo.attributes.aTan.needsUpdate = true;
  geo.attributes.aCote.needsUpdate = true;
  geo.attributes.aInfo.needsUpdate = true;
  geo.index.needsUpdate = true;
  geo.setDrawRange(0, k);
  return k;
}

function creerGeometrieVide() {
  const geo = new THREE.BufferGeometry();
  const mk = (n, c) => new THREE.BufferAttribute(new Float32Array(n * c), c).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', mk(MAX_SOMMETS, 3));
  geo.setAttribute('aTan', mk(MAX_SOMMETS, 3));
  geo.setAttribute('aCote', mk(MAX_SOMMETS, 1));
  geo.setAttribute('aInfo', mk(MAX_SOMMETS, 3));
  geo.setIndex(new THREE.BufferAttribute(new Uint16Array(MAX_INDICES), 1).setUsage(THREE.DynamicDrawUsage));
  // un premier triangle minuscule : le programme est compilé dès la première image
  const p = geo.attributes.position.array;
  p[3] = 0.001; p[7] = 0.001;
  const t = geo.attributes.aTan.array;
  for (let i = 0; i < 3; i++) t[i * 3 + 1] = -1;
  const ix = geo.index.array; ix[0] = 0; ix[1] = 1; ix[2] = 2;
  geo.setDrawRange(0, 3);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
  return geo;
}

// ---------------------------------------------------------------------------------------------
// creerEclairs(ctx) → { configurer, frapper, update, flash, dispose } (+ extras documentés)
// ---------------------------------------------------------------------------------------------
export function creerEclairs(ctx = {}) {
  const scene = ctx.scene || null;
  const groupe = new THREE.Group();
  groupe.name = 'eclairs';
  groupe.matrixAutoUpdate = false;
  if (scene) scene.add(groupe);

  // --- pool d'éclairs visibles (un seul programme pour les trois) ---
  const pool = [];
  for (let i = 0; i < POOL; i++) {
    const materiau = new THREE.ShaderMaterial({
      name: 'eclair-visible',
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: {
        uProjEchelle: U.uProjEchelle,
        uAvance: { value: 0 },
        uIntensite: { value: 0 },
        uBranches: { value: 1 },
        uFondu: { value: 0 },
        uCouleurCoeur: { value: new THREE.Color(COUL_COEUR) },
        uCouleurHalo: { value: new THREE.Color(COUL_HALO) },
      },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.NormalBlending,      // état GL : aucun programme de plus (SPEC_V3 §1.8)
      fog: false,
    });
    const mesh = new THREE.Mesh(creerGeometrieVide(), materiau);
    mesh.name = 'eclair-' + i;
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.renderOrder = 6;
    groupe.add(mesh);
    // visible à la création (programme compilé et tampons envoyés dès la 1re image dessinée),
    // puis masqué au repos : 0 appel de dessin hors frappe
    const entree = { mesh, materiau, actif: false, age: 0, poids: 1, attenue: false, vu: false };
    mesh.onAfterRender = () => { entree.vu = true; mesh.onAfterRender = rien; };
    pool.push(entree);
  }

  // --- état ---
  let cfg = { ...DEFAUTS };
  let temps = 0;
  let minuteur = 4;
  let derniereFrappe = -1e9;
  let attenue = false;
  let force = 1;            // facteur global (ex. Δ : 0,35 sous la surface)
  let facteurVoile = 1;
  let visibles = true;
  let solY = 0;
  let relatifCamera = false;
  let forceDonnee = false;   // force explicite dans la config du chapitre
  let sousEau = null;        // null : automatique (brouillard très dense), true / false : forcé
  const couleurBrouillardFlash = new THREE.Color(COUL_BROUILLARD_FLASH);
  let teinteBrouillard = true;   // false (brouillardFlash: null) : le flash ne touche pas au brouillard
  const rngCadence = mulberry32(0xA1F4A);
  let graineFrappe = 1337;

  // frappe courante : pilote la lumière, U.uFlash et le voile
  const courant = { actif: false, t0: 0, poidsLum: 0, poidsVoile: 0, cles: MOTIF_PLEIN };
  let lentT0 = -1e9, lentPoids = 0;
  let flash = 0, voile = 0;

  // boîte d'ombre (monde)
  const ombreCentre = new THREE.Vector3();
  let ombreConnue = false;
  let ombreTaille = 46;
  // passes d'ombre : une seule par frappe (lumière et boîte figées à la frappe),
  // puis une toutes les 3 images si un héros animé porte une ombre
  let ombreFaite = false;
  let ombreAnimee = false;
  let compteurOmbre = 0;

  // secousse de caméra, synchronisée sur le tonnerre
  const secousse = new THREE.Vector3();
  const secousses = [];

  // brouillard : on garde la base pour ne jamais dériver
  const brouillardBase = new THREE.Color();
  const brouillardEcrit = new THREE.Color();
  let brouillardModifie = false;

  // temporaires (pas de new dans update)
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
  const _cam = new THREE.Vector3(), _p = new THREE.Vector3(), _d = new THREE.Vector3();

  // --- accessibilité : atténué par défaut si mouvement réduit, sinon le choix mémorisé (6.9.2) ---
  let reduit = false;
  try { reduit = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { reduit = false; }
  attenue = reduit;
  try {
    const v = window.localStorage ? window.localStorage.getItem('pp3.eclairs') : null;   // préfixe v3 (SPEC_V3 §5.4)
    if (v === 'attenues') attenue = true;
    else if (v === 'pleins') attenue = false;
  } catch (e) { /* stockage bloqué : on garde le défaut */ }
  const surMode = (e) => { attenue = !!(e && e.detail && e.detail.attenue); };
  try { if (ctx.bus && ctx.bus.addEventListener) ctx.bus.addEventListener('eclairs:mode', surMode); } catch (e) { /* bus absent */ }

  const positionCamera = (out) => {
    const cam = ctx.camera;
    if (cam && cam.position) return out.copy(cam.position);
    return out.copy(U.uCamPos.value);
  };

  // sous l'eau : forcé par la config, sinon déduit d'un brouillard très dense (Δ : 0,035 ; Ε : 0,02)
  const sousEauActif = () => {
    if (sousEau !== null) return sousEau;
    const fog = scene && scene.fog;
    return !!(fog && typeof fog.density === 'number' && fog.density >= 0.026);
  };

  // écart entre deux couleurs (linéaires)
  const ecartCouleur = (a, b) => Math.max(Math.abs(a.r - b.r), Math.abs(a.g - b.g), Math.abs(a.b - b.b));

  const tirer = (plage, defaut) => {
    const p = Array.isArray(plage) && plage.length >= 2 ? plage : defaut;
    return +p[0] + (p[1] - p[0]) * rngCadence();
  };

  // azimut : [a, b] en degrés, ou liste de plages [[−90, −70], [70, 90]] ; 0 = −Z, positif vers +X
  const tirerAzimut = () => {
    const az = cfg.azimut;
    if (Array.isArray(az) && az.length && Array.isArray(az[0])) {
      const plage = az[Math.floor(rngCadence() * az.length) % az.length];
      return tirer(plage, [-60, 60]);
    }
    let a = tirer(az, [-60, 60]);
    if (cfg.symetrique && rngCadence() < 0.5) a = -a;
    return a;
  };

  const tirerIntervalle = () => {
    const v = tirer(cfg.intervalle, DEFAUTS.intervalle);
    return Math.max(v, attenue ? ECART_MIN_ATTENUE : ECART_MIN + 0.3);
  };

  // --- configuration d'un chapitre (à l'activation) ---
  function configurer(c = {}, extra = null) {
    c = c || {};
    cfg = { ...DEFAUTS, ...c };
    forceDonnee = typeof c.force === 'number';
    force = clamp(forceDonnee ? c.force : 1, 0, 2);
    facteurVoile = clamp(typeof c.voile === 'number' ? c.voile : 1, 0, 1);
    visibles = c.visibles !== false;
    sousEau = typeof c.sousEau === 'boolean' ? c.sousEau : null;
    solY = typeof c.sol === 'number' ? c.sol : 0;
    relatifCamera = !!c.relatifCamera;
    // couleurs de l'éclair (SPEC_V3 §1.8) : uniformes des trois éclairs du pool (un seul programme)
    for (const e of pool) {
      poserCouleur(e.materiau.uniforms.uCouleurCoeur.value, c.couleurCoeur, COUL_COEUR);
      poserCouleur(e.materiau.uniforms.uCouleurHalo.value, c.couleurHalo, COUL_HALO);
    }
    // teinte du brouillard pendant le flash : null la coupe ; clé absente : défaut
    teinteBrouillard = c.brouillardFlash !== null;
    if (teinteBrouillard) poserCouleur(couleurBrouillardFlash, c.brouillardFlash, COUL_BROUILLARD_FLASH);
    // boîte d'ombre : cfg.ombre ou extra.ombre ({ centre local, taille }) + origine du chapitre
    const ombre = c.ombre || (extra && extra.ombre) || null;
    const origine = (extra && extra.origine) || c.origine || (ctx.origine && ctx.origine.isVector3 ? ctx.origine : null);
    ombreConnue = false;
    if (ombre && ombre.centre && versVecteur(ombre.centre, ombreCentre)) {
      if (origine && versVecteur(origine, _a)) ombreCentre.add(_a);
      ombreConnue = true;
      ombreTaille = Math.max(8, +ombre.taille || 46);
    }
    // première frappe assez tôt : chaque chapitre a vite son éclair
    const i0 = Array.isArray(cfg.intervalle) && cfg.intervalle.length >= 2 ? cfg.intervalle : DEFAUTS.intervalle;
    minuteur = Math.max(1.5, i0[0] * 0.35 + rngCadence() * Math.max(0, i0[1] * 0.6 - i0[0] * 0.35));
  }

  function setOmbre(centreMonde, taille) {
    if (versVecteur(centreMonde, ombreCentre)) ombreConnue = true;
    if (typeof taille === 'number') ombreTaille = Math.max(8, taille);
  }

  function setAttenue(v) { attenue = !!v; }

  // héros animé avec ombre : maillage skinné, morphs, matériau d'ombre animé (tissu de Ζ),
  // ou marqué userData.ombreAnimee ; la config du chapitre peut le forcer (ombreAnimee: true)
  function detecterOmbreAnimee() {
    if (cfg.ombreAnimee === true) return true;
    if (cfg.ombreAnimee === false || !scene) return false;
    let anime = false;
    try {
      scene.traverseVisible((o) => {
        if (anime || !o.castShadow || !(o.isMesh || o.isSkinnedMesh)) return;
        if (o.isSkinnedMesh || o.customDepthMaterial
          || (o.morphTargetInfluences && o.morphTargetInfluences.length)
          || (o.userData && o.userData.ombreAnimee)) anime = true;
      });
    } catch (e) { anime = false; }
    return anime;
  }

  // --- lumière de l'éclair : direction depuis l'azimut de la frappe, boîte d'ombre ---
  function placerLumiere(pointSol, rasant, direction, rng) {
    const L = ctx.rig && ctx.rig.eclair;
    if (!L) return;
    // nouvelle frappe : la carte d'ombre est à refaire (une passe à la 1re image du flash)
    ombreFaite = false;
    compteurOmbre = 0;
    ombreAnimee = L.castShadow ? detecterOmbreAnimee() : false;
    const centre = _c;
    if (ombreConnue) centre.copy(ombreCentre);
    else {
      // repli : une boîte posée devant la caméra
      positionCamera(centre);
      const cam = ctx.camera;
      if (cam && cam.getWorldDirection) {
        cam.getWorldDirection(_d); _d.y = 0;
        if (_d.lengthSq() < 1e-6) _d.set(0, 0, -1);
        _d.normalize();
      } else _d.set(0, 0, -1);
      centre.addScaledVector(_d, ombreTaille * 0.45);
      centre.y -= 1.5;
    }
    const dirL = _d;
    if (direction && versVecteur(direction, dirL) && dirL.lengthSq() > 1e-6) {
      dirL.normalize();
    } else {
      dirL.subVectors(pointSol, centre); dirL.y = 0;
      if (dirL.lengthSq() < 1e-4) dirL.set(rng() - 0.5, 0, -1);
      dirL.normalize();
      const elev = (rasant ? 7 + rng() * 5 : 36 + rng() * 22) * DEG;
      dirL.multiplyScalar(Math.cos(elev)); dirL.y = Math.sin(elev);
    }
    L.position.copy(centre).addScaledVector(dirL, ombreTaille * 1.6 + 20);
    if (L.target) { L.target.position.copy(centre); L.target.updateMatrixWorld(); }
    L.updateMatrixWorld();
    if (L.color) L.color.copy(COUL_FLASH);
    const sc = L.shadow && L.shadow.camera;
    if (sc && sc.isOrthographicCamera) {
      const h = ombreTaille * 0.5;
      sc.left = -h; sc.right = h; sc.top = h; sc.bottom = -h;
      sc.near = 0.5; sc.far = ombreTaille * 3.4 + 40;
      sc.updateProjectionMatrix();
    }
  }

  // --- une frappe : renvoie false si elle est limitée (photosensibilité) ---
  function frapper(arg = {}, opts2 = null) {
    // accepte frapper({ point, proche, rasant, direction }) et frapper(point, { proche, rasant })
    let o = arg || {};
    if (o.isVector3 || Array.isArray(o)) o = Object.assign({}, opts2 || {}, { point: o });
    const proche = !!o.proche, rasant = !!o.rasant;
    const ecart = attenue ? ECART_MIN_ATTENUE : ECART_MIN;
    if (temps - derniereFrappe < ecart) return false;

    graineFrappe = (Math.imul(graineFrappe, 1664525) + 1013904223) >>> 0;
    const rng = mulberry32(graineFrappe);
    positionCamera(_cam);

    // sous l'eau (Δ) : flash × 0,35 bleuté, pas d'éclair visible
    const eau = sousEauActif();
    const forceEff = eau && !forceDonnee ? Math.min(force, 0.35) : force;

    // point d'impact
    const point = _p;
    const pointDonne = !!versVecteur(o.point, point);
    let fondu = pointDonne ? 0 : 1;
    if (!pointDonne) {
      // frappe proche sans point (raccord « éclair ») : tout près, dans le champ de la caméra
      const az = (proche ? (rng() - 0.5) * 70 : tirerAzimut()) * DEG;
      const dist = proche ? 35 + rng() * 45 : tirer(cfg.distance, DEFAUTS.distance);
      let ax = Math.sin(az), azz = -Math.cos(az);
      if ((relatifCamera || proche) && ctx.camera && ctx.camera.getWorldDirection) {
        ctx.camera.getWorldDirection(_d); _d.y = 0;
        if (_d.lengthSq() > 1e-6) {
          _d.normalize();
          const c = Math.cos(az), s = Math.sin(az);
          ax = _d.x * c - _d.z * s; azz = _d.z * c + _d.x * s;
        }
      }
      point.set(_cam.x + ax * dist, solY, _cam.z + azz * dist);
    }

    // canal : de la base des nuages vers le sol
    const A = _a, B = _b;
    if (point.y - solY > 28) {
      // point visé dans le ciel : l'éclair passe près de lui et descend jusqu'au sol
      A.set(point.x + (rng() - 0.5) * 30, point.y + 40 + rng() * 40, point.z + (rng() - 0.5) * 30);
      B.set(point.x + (rng() - 0.5) * 24, solY - 3, point.z + (rng() - 0.5) * 24);
      fondu = 1;
    } else {
      A.set(point.x + (rng() * 2 - 1) * 40, point.y + 80 + rng() * 40, point.z + (rng() * 2 - 1) * 40);
      B.copy(point);
      // frappe automatique : le pied plonge un peu sous le sol (caché par le relief s'il existe)
      if (!pointDonne) B.y -= 3;
    }

    // distance de la caméra au canal (pour le tonnerre)
    _d.subVectors(B, A);
    const l2 = Math.max(_d.lengthSq(), 1e-6);
    const tP = clamp(_c.subVectors(_cam, A).dot(_d) / l2, 0, 1);
    _c.copy(A).addScaledVector(_d, tP);
    const distance = _cam.distanceTo(_c);

    // éclair visible (le plus ancien du pool est recyclé)
    if (visibles && !eau) {
      let e = null;
      for (const x of pool) { if (!x.actif) { e = x; break; } }
      if (!e) { e = pool[0]; for (const x of pool) if (x.age > e.age) e = x; }
      const lignes = genererEclair(A, B, rng);
      remplirGeometrie(e.mesh.geometry, lignes);
      e.mesh.visible = true;
      e.actif = true; e.age = 0; e.attenue = attenue;
      e.poids = (attenue ? 0.5 : 1) * clamp(forceEff, 0, 1.5);
      e.materiau.uniforms.uFondu.value = proche ? 0 : fondu;
    }

    // direction du flash : vers le haut du canal, là où la lumière naît
    _c.copy(B).lerp(A, 0.6).sub(_cam);
    if (_c.lengthSq() > 1e-6) U.uFlashDir.value.copy(_c.normalize());

    // poids selon la proximité
    const poidsLum = proche ? 1 : 1 - 0.55 * lisse(60, 450, distance);
    const poidsVoile = proche ? 1 : clamp(1.15 - distance / 350, 0.12, 1);
    courant.actif = true;
    courant.t0 = temps;
    courant.cles = attenue ? MOTIF_ATTENUE : MOTIF_PLEIN;
    courant.poidsLum = poidsLum * (attenue ? 0.5 : 1) * forceEff;
    courant.poidsVoile = attenue ? 0 : poidsVoile * facteurVoile * Math.min(forceEff, 1);
    lentT0 = temps;
    lentPoids = Math.min(1, (attenue ? 0.5 : 1) * Math.max(0.6, poidsLum) * Math.min(forceEff, 1));

    placerLumiere(B, rasant, o.direction || null, rng);
    const L = ctx.rig && ctx.rig.eclair;
    if (L && L.color && eau) L.color.copy(pool[0].materiau.uniforms.uCouleurHalo.value);   // sous l'eau : flash teinté du halo

    // modulation du post (4.3) : bloom + exposition, une seule impulsion ; rien de plein écran en mode atténué
    try {
      const post = ctx.post;
      if (post && typeof post.moduler === 'function') {
        const w = clamp(poidsLum * Math.min(forceEff, 1), 0, 1);
        if (attenue) post.moduler({ bloom: 0.12 * w }, 0.2);
        else {
          post.moduler({ bloom: 0.35 * w, exposition: 1 + 0.32 * w }, { bloom: 0.2, exposition: 0.07 });
          if (proche && distance < 120 && !eau) post.moduler({ ca: 0.005 }, 0.4);
        }
      }
    } catch (e) { /* post absent */ }

    // secousse au rythme du tonnerre (pas de délai sous 60 m ; coupée si mouvement réduit)
    const delai = Math.min(4, distance / 343);
    if (distance < 120 && !reduit) {
      // v3 : amplitude × force (0,5 au passage d'un portail : secousse discrète)
      secousses.push({ debut: temps + (distance < 60 ? 0 : delai), amp: 0.08 * (1 - distance / 120) * Math.min(1, forceEff), graine: rng() * 100 });
      if (secousses.length > 4) secousses.shift();
    }

    // panoramique du son : produit scalaire avec la droite de la caméra
    let pan = 0;
    const cam = ctx.camera;
    if (cam && cam.matrixWorld) {
      const m = cam.matrixWorld.elements;
      _d.set(m[0], m[1], m[2]);
      _c.subVectors(B, _cam); _c.y = 0;
      if (_c.lengthSq() > 1e-6 && _d.lengthSq() > 1e-6) pan = clamp(_c.normalize().dot(_d.normalize()), -1, 1);
    }

    derniereFrappe = temps;
    minuteur = Math.max(minuteur, tirerIntervalle());

    try {
      if (ctx.bus && ctx.bus.dispatchEvent) {
        ctx.bus.dispatchEvent(new CustomEvent('eclair', {
          detail: { distance, delai, pan, proche, point: B.clone(), attenue },
        }));
      }
    } catch (e) { /* bus absent */ }
    return true;
  }

  // --- boucle (6.8.1, étape 5) ---
  function update(dt) {
    dt = Math.max(0, Math.min(+dt || 0, 0.1));
    temps += dt;

    // cadence automatique
    if (cfg.actifs !== false) {
      minuteur -= dt;
      if (minuteur <= 0 && !frapper({})) minuteur = 0.5;
    }

    // éclairs visibles
    for (const e of pool) {
      const u = e.materiau.uniforms;
      if (!e.actif) {
        if (u.uIntensite.value !== 0) u.uIntensite.value = 0;
        // au repos : masqué, mais seulement après avoir été dessiné une fois (programme prêt)
        if (e.vu && e.mesh.visible) e.mesh.visible = false;
        continue;
      }
      e.age += dt;
      if (e.age >= VIE) {
        e.actif = false;
        u.uIntensite.value = 0;
        e.mesh.geometry.setDrawRange(0, 3);
        if (e.vu) e.mesh.visible = false;
        continue;
      }
      const a = e.age;
      u.uAvance.value = clamp(a / 0.04, 0, 1) * 1.05;
      const I = a < 0.04 ? 0.3 : Math.max(motif(a, e.attenue ? MOTIF_ATTENUE : MOTIF_PLEIN), 0.06 * (1 - a / VIE));
      u.uIntensite.value = I * e.poids;
      u.uBranches.value = a < 0.06 ? 1 : 1 - lisse(0.06, 0.2, a);   // les branches s'éteignent après le premier arc
    }

    // flash de la frappe courante
    flash = 0; voile = 0;
    if (courant.actif) {
      const a = temps - courant.t0;
      if (a >= 0.32) courant.actif = false;
      else {
        flash = clamp(motif(a, courant.cles) * courant.poidsLum, 0, 1.5);
        voile = Math.min(VOILE_MAX, VOILE_MAX * impulsionVoile(a) * courant.poidsVoile);
      }
    }
    U.uFlash.value = Math.min(1, flash);
    const al = temps - lentT0;
    let lent = 0;
    if (al >= 0 && al < 0.04 + DUREE_LENT) {
      lent = al < 0.04 ? lisse(0, 0.04, al) : Math.pow(1 - (al - 0.04) / DUREE_LENT, 1.4);
      lent *= lentPoids;
    }
    U.uFlashLent.value = lent;

    // lumière de scène : seul eclairs.js pilote rig.eclair
    const L = ctx.rig && ctx.rig.eclair;
    if (L) {
      const I = LUMIERE_MAX * flash;
      L.intensity = I;
      const r = ctx.renderer;
      if (I > 0.001 && r && r.shadowMap && r.shadowMap.enabled && L.castShadow) {
        // 1re image du flash : une passe ; ensuite toutes les 3 images pour un héros animé seulement
        if (!ombreFaite) { r.shadowMap.needsUpdate = true; ombreFaite = true; compteurOmbre = 0; }
        else if (ombreAnimee && ++compteurOmbre >= 3) { r.shadowMap.needsUpdate = true; compteurOmbre = 0; }
      }
    }

    // voile plein écran : une seule impulsion par frappe
    try { if (ctx.post && typeof ctx.post.setFlash === 'function') ctx.post.setFlash(voile); } catch (e) { /* post absent */ }

    // brouillard : mix(base, #5B7286, flash · 0,6), sans jamais dériver.
    // La base est figée au début du flash : si le moteur amortit fog.color depuis sa valeur courante,
    // la teinte ne s'accumule pas d'une image à l'autre. Un saut franc (coupe de chapitre) la remplace.
    // v3 : brouillardFlash: null (teinteBrouillard faux) → aucune teinte ; une teinte en cours est rendue.
    const fog = scene && scene.fog;
    if (fog && fog.color) {
      const exterieur = brouillardModifie && !fog.color.equals(brouillardEcrit);
      const saut = exterieur && ecartCouleur(fog.color, brouillardEcrit) > 0.6 * ecartCouleur(brouillardEcrit, brouillardBase) + 0.004;
      if (flash > 0.001 && teinteBrouillard) {
        if (!brouillardModifie || saut) brouillardBase.copy(fog.color);
        fog.color.copy(brouillardBase).lerp(couleurBrouillardFlash, Math.min(1, flash) * 0.6);
        brouillardEcrit.copy(fog.color);
        brouillardModifie = true;
      } else if (brouillardModifie) {
        if (!saut) fog.color.copy(brouillardBase);
        brouillardModifie = false;
      }
    }

    // secousse : bruit rapide, amortie en 0,6 s
    secousse.set(0, 0, 0);
    for (let i = secousses.length - 1; i >= 0; i--) {
      const s = secousses[i];
      const a = temps - s.debut;
      if (a < 0) continue;
      if (a > 0.6) { secousses.splice(i, 1); continue; }
      const k = 1 - a / 0.6;
      const env = k * k * lisse(0, 0.03, a);
      const g = s.graine;
      secousse.x += s.amp * env * (Math.sin(a * 131 + g) * 0.6 + Math.sin(a * 197 + g * 1.7) * 0.4);
      secousse.y += s.amp * env * (Math.sin(a * 113 + g * 2.3) * 0.6 + Math.sin(a * 229 + g * 0.3) * 0.4);
      secousse.z += s.amp * env * 0.5 * Math.sin(a * 157 + g * 3.1);
    }
  }

  function dispose() {
    try { if (ctx.bus && ctx.bus.removeEventListener) ctx.bus.removeEventListener('eclairs:mode', surMode); } catch (e) { /* rien */ }
    for (const e of pool) { e.mesh.geometry.dispose(); e.materiau.dispose(); }
    if (groupe.parent) groupe.parent.remove(groupe);
    const L = ctx.rig && ctx.rig.eclair;
    if (L) L.intensity = 0;
    U.uFlash.value = 0; U.uFlashLent.value = 0;
    try { if (ctx.post && typeof ctx.post.setFlash === 'function') ctx.post.setFlash(0); } catch (e) { /* rien */ }
  }

  return {
    configurer,
    frapper,
    update,
    get flash() { return Math.min(1, flash); },
    dispose,
    // --- extras facultatifs ---
    get voile() { return voile; },              // voile courant (0..0,22)
    get secousse() { return secousse; },        // Vector3 monde (m) à ajouter à la caméra
    get attenue() { return attenue; },
    get clic() { return cfg.clic !== false; },
    get actifs() { return cfg.actifs !== false; },
    setAttenue,
    setOmbre,
    groupe,
  };
}
