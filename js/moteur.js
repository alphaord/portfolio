// js/moteur.js — le moteur du site immersif (SPEC_V2 §6.4 à §6.8, §7 ; SPEC_V3 §1, §3, §6.2 : studio sombre, charte du 02/12).
// Renderer, scène, caméra, rig de lumières, boucle, chapitres (import dynamique + bouchons),
// raccords masqués, caméra (plans Catmull-Rom + PCHIP, parallaxe, respiration, secousse,
// compensation portrait, décalage de cadre), interactions 3D, bus, panneau ?debug.
// v3 : six mondes (hub, code, depthblitz, video, design, contact) ; le passage d'un monde à l'autre
// traverse les portails (« le pli », §3) ; fond = couleur du brouillard ; ni ciel ni pluie.
//
// Usage :
//   const moteur = creerMoteur({ canvas, contenu, bus, son, qualite, dpr, ui: (metas) => ui, … });
//   await moteur.construire((fraction) => …);   // loader : polices, bruits, chapitre de départ et suivant, compilation
//   moteur.demarrer({ intro: 'complete' | 'courte' | 'reduite' | 'aucune', surIntro, surFin });
//
// Robustesse : un chapitre absent ou qui échoue est remplacé par un bouchon (signalé en console),
// un utilitaire absent par un repli neutre. Le site ne casse jamais.

import * as THREE from 'three';
import { U, majCamera, majResolution } from './util/uniformes.js';
import { damp, dampV3, ressort, clamp, smoothstep, pchip, mulberry32 } from './util/anim.js';
import { creerDefilement } from './defilement.js';
import { creerTrait } from './util/trait.js';
import { creerQualiteAdaptative, verdictMiniTest, dprMaximal, mouvementReduit, pointeurGrossier } from './qualite.js';

// ------------------------------------------------------------------------------------ ombre de l'éclair
// (v3 : plus aucune ombre portée, shadowMap désactivée ; le correctif reste sans effet, gardé par sûreté.)
// rig.eclair projetait son ombre en haute (§6.8.2), mais son intensité est nulle hors
// des flashs : on saute alors la lecture PCF de la carte d'ombre. Condition uniforme sur tout l'écran
// (couleur de la lumière) : aucune divergence. Motif ancré sur directionalShadowMap, car la ligne des
// spots commence par le même texte en r160. Chunk laissé intact si le texte n'est pas reconnu.
(function patchOmbreEclair() {
  try {
    const C = THREE.ShaderChunk;
    const src = C && C.lights_fragment_begin;
    const A = 'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ],';
    const B = 'vDirectionalShadowCoord[ i ] ) : 1.0;';
    const iA = typeof src === 'string' ? src.indexOf(A) : -1;
    const iB = iA >= 0 ? src.indexOf(B, iA) : -1;
    const ok = iA >= 0 && iB > iA
      && src.indexOf(A, iA + 1) < 0 && src.indexOf(B, iB + 1) < 0
      && src.slice(iA, iB).indexOf(';') < 0;                 // même instruction
    console.assert(ok, '[moteur] lights_fragment_begin : motifs d\'ombre r160 introuvables, chunk laissé intact');
    if (!ok) return;
    C.lights_fragment_begin = src
      .replace(A, 'if ( directLight.visible && receiveShadow && dot( directLight.color, directLight.color ) > 0.0 ) directLight.color *= getShadow( directionalShadowMap[ i ],')
      .replace(B, 'vDirectionalShadowCoord[ i ] );');
  } catch (e) { /* chunk intact */ }
})();

// ------------------------------------------------------------------------------------ constantes

export const IDS = ['hub', 'code', 'depthblitz', 'video', 'design', 'contact'];
const ECART = 1000;                 // m entre deux chapitres (§6.4)
const DEG = Math.PI / 180;
const DUREE_INTRO = 2.4;            // SPEC_V3 §2.8

// Méta par défaut (SPEC_V3 §6.1) : utilisée si un chapitre manque ou omet une clé. Identique à
// interface.js CHAPITRES_DEFAUT et au `meta` de chaque module. accent et fond : couleurs des masques.
// Charte sombre (02/12) : accent et fond = table MONDES de util/studio.js (nuit #08090D pour l'accueil et Contact).
const META_DEFAUT = [
  { id: 'hub', numero: '00', lettre: '', nom: 'Accueil', libelle: 'ACCUEIL', hauteurVh: 200, stations: [0.12], contenu: [0, 0.24], raccord: null, decalageCadre: 0.10, accent: '#FFFFFF', fond: '#08090D' },
  { id: 'code', numero: '01', lettre: '', nom: 'Code', libelle: 'CODE', hauteurVh: 360, stations: [0.16, 0.34, 0.52, 0.70, 0.80], contenu: [0.10, 0.88], raccord: null, decalageCadre: 0.12, accent: '#5865F2', fond: '#5865F2' },
  { id: 'depthblitz', numero: '02', lettre: '', nom: 'Depth Blitz', libelle: 'DEPTH BLITZ', hauteurVh: 320, stations: [0.104, 0.165, 0.3525, 0.54], contenu: [0.07, 0.5925], raccord: null, decalageCadre: 0.10, accent: '#62C9F5', fond: '#62C9F5' },
  { id: 'video', numero: '03', lettre: '', nom: 'Vidéo & chaîne', libelle: 'VIDÉO & CHAÎNE', hauteurVh: 270, stations: [0.125, 0.22, 0.46, 0.69], contenu: [0.08, 0.745], raccord: null, decalageCadre: 0.10, accent: '#7A0B12', fond: '#7A0B12' },
  { id: 'design', numero: '04', lettre: '', nom: 'Design & 3D', libelle: 'DESIGN & 3D', hauteurVh: 360, stations: [0.156, 0.351, 0.546, 0.741], contenu: [0.10, 0.87], raccord: null, decalageCadre: 0.12, accent: '#8A1552', fond: '#8A1552' },
  { id: 'contact', numero: '05', lettre: '', nom: 'Contact', libelle: 'CONTACT', hauteurVh: 150, stations: [0.62], contenu: [0.25, 1.0], raccord: null, decalageCadre: 0, accent: '#FFFFFF', fond: '#08090D' },
];
const RE_HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

// Ambiance par défaut = valeurs du hub (SPEC_V3 §1.2, §1.3, §1.8) : studio sombre (charte du 02/12), mêmes
// valeurs que studio.ambianceStudio('hub'). « lune » est le soleil du studio. or[0] : le chapitre la déplace
// (pointe du Trait) ; or[1] : la lueur d'accent d'un portail survolé, écrite par le chapitre (position, couleur,
// intensité). Une lumière « éteinte » l'est par intensité 0, jamais par visible = false (le nombre de lumières
// fixe les programmes).
const AMBIANCE_DEFAUT = {
  brouillard: { couleur: '#08090D', densite: 0.0045 },
  hemi: { ciel: '#FFFFFF', sol: '#2A2F3A', intensite: 1.4 },
  lune: { couleur: '#FFFFFF', intensite: 1.5, direction: [0.35, 0.90, 0.25] },
  or: [
    { position: null, suitTrait: true, couleur: '#FFD60A', intensite: 2.5, distance: 5 },
    { position: null, suitTrait: true, couleur: '#FFFFFF', intensite: 0, distance: 6 },
  ],
  spot: { intensite: 0, couleur: '#FFFFFF', position: [0, 20, 10], cible: [0, 0, 0], angle: 18, penombre: 0.6, distance: 60 },
  ciel: { visible: false },
  pluie: { mode: 'off', intensite: 0, vent: 0 },
  eclairs: {
    actifs: false, clic: false, visibles: true, force: 0.5, voile: 0, sol: 0, sousEau: false, ombreAnimee: false,
    couleurCoeur: '#FFFFFF', couleurHalo: '#8D94A3', brouillardFlash: null,     // OMEGA (sombre) : éclair clair sur la nuit
  },
  ombre: { centre: [0, 2, 0], taille: 24 },
  parallaxe: 0.5,
  decalageCadre: 0.10,
};

// Plans de secours d'un chapitre qui ne fournit ni plans ni camera() (cadrent le cube du bouchon)
const PLANS_DEFAUT = [
  { p: 0, position: [5, 3.2, 12], cible: [0, 1.2, 0], fov: 35 },
  { p: 1, position: [-4, 3.4, 9], cible: [0, 1.2, 0], fov: 37 },
];

// Géométrie du pli (SPEC_V3 §3.2) : caméra 1,2 m au-dessus de la ligne et 4 m en arrière, visée 24 m devant
const VOL_PLI_HAUT = 1.2, VOL_PLI_RECUL = 4, VOL_PLI_AVANCE = 24;

const UI_VIDE = {
  chapitre() {}, progression() {}, sousEtape() {}, compteur() {}, ancre() {}, retirerAncre() {}, majAncres() {},
  curseur() {}, couleurTrait() {}, lectureTonnerre() {}, toast() {}, intro() {}, ouvrirFiche() {}, fermerFiche() {},
};

// ------------------------------------------------------------------------------------ petits outils

const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const estFn = (f) => typeof f === 'function';
const finiV3 = (v) => Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
const attendre = (ms) => new Promise((ok) => setTimeout(ok, ms));
const avecDelai = (promesse, ms) => Promise.race([Promise.resolve(promesse).catch(() => null), attendre(ms)]);

function indexChapitre(v) {
  if (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < IDS.length) return v;
  if (typeof v === 'string') {
    const s = v.trim().toLowerCase();
    if (/^\d+$/.test(s)) return indexChapitre(+s);
    return IDS.indexOf(s);
  }
  return -1;
}

// Tableau [x, y, z], Vector3 ou { x, y, z } → out ; faux si illisible
function versV3(v, out) {
  if (!v) return false;
  if (v.isVector3) { out.copy(v); return finiV3(out); }
  if (Array.isArray(v) && v.length >= 3) {
    const x = +v[0], y = +v[1], z = +v[2];
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return false;
    out.set(x, y, z);
    return true;
  }
  if (typeof v === 'object' && Number.isFinite(+v.x) && Number.isFinite(+v.y) && Number.isFinite(+v.z)) {
    out.set(+v.x, +v.y, +v.z);
    return true;
  }
  return false;
}

// Couleur hexadécimale (sRGB → linéaire par ColorManagement), avec cache d'analyse
const cacheCouleurs = new Map();
function couleurDe(v, out) {
  if (v === undefined || v === null || v === '') return false;
  if (v.isColor) { out.copy(v); return true; }
  try {
    let c = cacheCouleurs.get(v);
    if (!c) {
      c = new THREE.Color(v);
      if (cacheCouleurs.size < 256) cacheCouleurs.set(v, c);
    }
    out.copy(c);
    return true;
  } catch (e) { return false; }
}

// Journal limité : une même erreur n'est signalée que 3 fois (une boucle à 60 i/s ne noie pas la console)
const erreursVues = new Map();
function signaler(cle, e) {
  const n = (erreursVues.get(cle) || 0) + 1;
  erreursVues.set(cle, n);
  if (n <= 3) console.error('[moteur] ' + cle + (n === 3 ? ' (messages suivants masqués)' : ''), e);
}
function essayer(cle, fn) {
  try { return fn(); } catch (e) { signaler(cle, e); return undefined; }
}

// Roulis : radians dans le code ; une valeur au-delà de 90° est forcément en degrés
function normaliserRoulis(r) {
  if (!Number.isFinite(r)) return 0;
  return Math.abs(r) > Math.PI / 2 ? r * DEG : r;
}

// ------------------------------------------------------------------------------------ plans de caméra (§6.5)

function normaliserPlan(x) {
  if (!x || typeof x !== 'object') return null;
  const p = +(x.p ?? x.t ?? x.temps);
  if (!Number.isFinite(p)) return null;
  const position = new THREE.Vector3();
  const cible = new THREE.Vector3();
  if (!versV3(x.position ?? x.pos ?? x.camera, position)) return null;
  if (!versV3(x.cible ?? x.target ?? x.regard ?? x.lookAt, cible)) cible.copy(position).add(new THREE.Vector3(0, 0, -10));
  return {
    p, position, cible,
    fov: clamp(num(+x.fov, 35), 5, 120),
    roulis: normaliserRoulis(num(+x.roulis, 0)),
  };
}

// Positions et cibles : Catmull-Rom centripète paramétrée par t = pchip(p → indice normalisé) ;
// fov et roulis : PCHIP sur p.
function preparerPlans(liste) {
  if (!Array.isArray(liste)) return null;
  const items = liste.map(normaliserPlan).filter(Boolean).sort((a, b) => a.p - b.p);
  if (!items.length) return null;
  for (let k = 1; k < items.length; k++) if (items[k].p <= items[k - 1].p) items[k].p = items[k - 1].p + 1e-5;
  if (items.length === 1) return { constant: items[0] };
  const n = items.length;
  const ps = items.map((x) => x.p);
  return {
    constant: null,
    courbePos: new THREE.CatmullRomCurve3(items.map((x) => x.position), false, 'centripetal'),
    courbeCib: new THREE.CatmullRomCurve3(items.map((x) => x.cible), false, 'centripetal'),
    versT: pchip(ps, items.map((_, k) => k / (n - 1))),
    fov: pchip(ps, items.map((x) => x.fov)),
    roulis: pchip(ps, items.map((x) => x.roulis)),
  };
}

function echantillonner(pl, p, out) {
  if (pl.constant) {
    out.position.copy(pl.constant.position);
    out.cible.copy(pl.constant.cible);
    out.fov = pl.constant.fov;
    out.roulis = pl.constant.roulis;
    return;
  }
  const t = clamp(pl.versT(p), 0, 1);
  pl.courbePos.getPoint(t, out.position);
  pl.courbeCib.getPoint(t, out.cible);
  out.fov = pl.fov(p);
  out.roulis = pl.roulis(p);
}

// ------------------------------------------------------------------------------------ styles du moteur

function injecterStyles() {
  if (document.getElementById('moteur-styles')) return;
  const s = document.createElement('style');
  s.id = 'moteur-styles';
  // v3, charte sombre (02/12) : panneaux #12151C, texte blanc, Outfit partout ; le panneau ?debug reste sombre
  s.textContent = `
.moteur-chargement{position:fixed;left:50%;top:50%;z-index:15;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;gap:12px;
  padding:12px 16px;background:#12151C;border:1px solid rgba(255,255,255,.12);box-shadow:0 12px 40px rgba(0,0,0,.45);
  font:500 10px/1 "Outfit",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;letter-spacing:.2em;color:#FFFFFF;pointer-events:none;opacity:0;transition:opacity .25s linear}
.moteur-chargement[data-visible]{opacity:1}
.moteur-chargement i{position:relative;display:block;width:48px;height:2px;background:#1B1F29;overflow:hidden}
.moteur-chargement i::after{content:"";position:absolute;top:0;left:-12px;width:12px;height:2px;background:#FFD60A;animation:moteur-goutte 1.1s cubic-bezier(.16,1,.3,1) infinite}
@keyframes moteur-goutte{to{transform:translateX(60px)}}
.moteur-debug{position:fixed;left:var(--g,16px);top:76px;z-index:95;min-width:236px;padding:10px 12px 9px;
  font:400 10px/1.6 "Outfit",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;letter-spacing:.06em;color:#F2F0EA;font-variant-numeric:tabular-nums;
  background:rgba(5,5,6,.82);border:1px solid rgba(242,240,234,.14);pointer-events:auto;-webkit-user-select:none;user-select:none}
.moteur-debug[hidden]{display:none!important}
.moteur-debug .t{display:flex;justify-content:space-between;margin-bottom:6px;color:#D8B66A;letter-spacing:.2em}
.moteur-debug .l{display:grid;grid-template-columns:78px 1fr;gap:8px;white-space:nowrap}
.moteur-debug .l b{font-weight:400;color:#A9AFB7}
.moteur-debug .alerte{color:#FFB21E}
.moteur-debug .lum{position:relative;height:5px;margin:5px 0 3px;background:rgba(242,240,234,.08)}
.moteur-debug .lum s{position:absolute;top:0;bottom:0;left:2%;width:33%;background:rgba(216,182,106,.35)}
.moteur-debug .lum u{position:absolute;top:-2px;width:1px;height:9px;background:#F2F0EA;left:0}
.moteur-debug .ch{display:flex;gap:7px;margin-top:4px}
.moteur-debug .ch span{opacity:.25}.moteur-debug .ch .pret{opacity:1}.moteur-debug .ch .cours{opacity:.55}.moteur-debug .ch .veille{opacity:.55;font-style:italic}
.moteur-debug .ch .bouchon{color:#FFB21E;opacity:1}.moteur-debug .ch .actif{text-decoration:underline;text-underline-offset:3px}
.moteur-debug .b{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.moteur-debug button{all:unset;cursor:pointer;padding:2px 7px;border:1px solid rgba(242,240,234,.22);border-radius:999px;font:inherit;letter-spacing:.14em}
.moteur-debug button:hover,.moteur-debug button:focus-visible{border-color:#D8B66A;color:#F6DE9C}
.moteur-ui-min{position:fixed;inset:0;z-index:12;pointer-events:none;font:500 10px/1.3 "Outfit",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;letter-spacing:.14em;color:#FFFFFF;text-transform:uppercase;text-shadow:0 1px 14px rgba(0,0,0,.35)}
.moteur-ui-ancre{position:absolute;left:0;top:0;display:flex;align-items:center;gap:6px;opacity:0;transition:opacity .2s linear;white-space:nowrap}
.moteur-ui-ancre i{display:block;width:5px;height:5px;margin:-2px 0 0 -2px;border:1px solid rgba(255,255,255,.55);border-radius:50%}
.moteur-ui-compteurs{position:fixed;right:var(--g,16px);bottom:16px;z-index:12;text-align:right;font:400 10px/1.6 "Outfit",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;letter-spacing:.14em;color:#C4C9D4;pointer-events:none}
.moteur-ui-toast{position:fixed;left:50%;bottom:28px;z-index:60;transform:translateX(-50%);padding:6px 12px;border:1px solid rgba(255,255,255,.12);border-radius:2px;box-shadow:0 12px 40px rgba(0,0,0,.45);
  font:500 10px/1 "Outfit",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;letter-spacing:.2em;color:#FFFFFF;background:#12151C;opacity:0;transition:opacity .3s linear;pointer-events:none}
.moteur-ui-toast[data-visible]{opacity:1}
`;
  (document.head || document.documentElement).appendChild(s);
}

// ------------------------------------------------------------------------------------ replis des services

// Repli si post.js ne charge pas : rendu direct (tone mapping linéaire par le renderer) ; masques par un
// voile DOM, de la couleur du masque (nuit #08090D du studio sombre par défaut).
function postMinimal(renderer, scene, camera) {
  const voile = document.createElement('div');
  voile.setAttribute('aria-hidden', 'true');
  voile.style.cssText = 'position:fixed;inset:0;z-index:2;pointer-events:none;background:#08090D;opacity:0;';
  document.body.appendChild(voile);
  renderer.toneMapping = THREE.LinearToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  let expo = 1.0, expoCible = 1.0, m = 0, assombrir = 0, opacite = -1, couleurVoile = '#08090D';
  const api = {
    luminance: 0, flash: 0, qualite: 'basse', passes: {}, repli: true,
    rendre(dt) {
      expo = damp(expo, expoCible, 6, Math.max(0, dt || 0));
      renderer.toneMappingExposure = expo;
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
      const o = Math.max(m, assombrir * 0.4);
      if (Math.abs(o - opacite) > 0.004) { opacite = o; voile.style.opacity = o.toFixed(3); }
    },
    setTaille(w, h, d) { if (d > 0) renderer.setPixelRatio(d); renderer.setSize(w, h, false); },
    setAmbiance(p) { if (p && typeof p.exposition === 'number') expoCible = p.exposition; },
    setChapitre() {},
    setMasque(type, v) { m = type ? clamp(+v || 0, 0, 1) : 0; },
    setCouleurMasque(hex) {
      if (typeof hex !== 'string' || !RE_HEX.test(hex.trim()) || hex === couleurVoile) return;
      couleurVoile = hex;
      voile.style.background = hex.trim();
    },
    setFlash() {}, setAssombrir(v) { assombrir = clamp(+v || 0, 0, 1); }, setLetterbox() {},
    moduler() {}, eclair() {}, impact() {}, setAttenue() {}, setDegradation() {}, setNiveauDegradation() {},
    setQualite() {}, setCamera() {}, setScene() {},
    async compiler(objet, cam, sceneCible) {
      if (estFn(renderer.compileAsync)) await renderer.compileAsync(objet, cam, sceneCible);
      else renderer.compile(objet, cam, sceneCible);
    },
    prechauffer() { api.rendre(1 / 60); },
    mesurerLuminance() { return 0; }, activerMesure() {},
    dispose() { voile.remove(); },
  };
  return api;
}

const cielVide = () => ({ configurer() {}, update() {}, dispose() {}, lueur() {} });
const meteoVide = () => ({ setPluie() {}, update() {}, dispose() {} });
function eclairsVides() {
  const zero = new THREE.Vector3();
  return {
    configurer() {}, frapper() { return false; }, update() {}, dispose() {}, setAttenue() {}, setOmbre() {},
    get flash() { return 0; }, get secousse() { return zero; }, get attenue() { return false; },
  };
}

// ------------------------------------------------------------------------------------ bouchon de chapitre

// Remplace un chapitre absent ou cassé (SPEC_V3 §6.2) : un groupe vide et un cube blanc de 2 m posé à
// l'origine, plans de secours et ambiance par défaut. Ni sol, ni stèle, ni lumière d'or. En mode sombre, le
// cube reste blanc : il se détache de la nuit (jamais d'objet noir).
async function creerBouchon(ctx, meta) {
  const groupe = new THREE.Group();
  groupe.name = 'bouchon-' + (meta && meta.id);
  const geo = new THREE.BoxGeometry(2, 2, 2);
  const mat = new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.85, metalness: 0, envMapIntensity: 0.35 });
  const cube = new THREE.Mesh(geo, mat);
  cube.name = 'bouchon-cube';
  cube.position.set(0, 1, 0);
  groupe.add(cube);
  if (ctx && estFn(ctx.ceder)) await ctx.ceder();

  return {
    groupe,
    bouchon: true,
    ambiance: {},                    // ambiance par défaut (AMBIANCE_DEFAUT, valeurs du hub)
    plans: PLANS_DEFAUT,
    update() {},
    activer() {},
    desactiver() {},
    dispose() {
      try { geo.dispose(); } catch (e) { /* rien */ }
      try { mat.dispose(); } catch (e) { /* rien */ }
    },
  };
}

// ------------------------------------------------------------------------------------ interface minimale

// Interface de secours (banc d'essai, ou interface.js indisponible) : même API que creerInterface,
// avec des ancres lisibles et des toasts. Aucune dépendance au DOM du site.
export function creerUIMinimale({ bus = null } = {}) {
  injecterStyles();
  const couche = document.createElement('div');
  couche.className = 'moteur-ui-min';
  couche.setAttribute('aria-hidden', 'true');
  const liste = document.createElement('div');
  liste.className = 'moteur-ui-compteurs';
  const toastEl = document.createElement('div');
  toastEl.className = 'moteur-ui-toast';
  toastEl.setAttribute('role', 'status');
  document.body.append(couche, liste, toastEl);

  const ancres = new Map();
  const compteurs = new Map();
  const v = new THREE.Vector3();
  let idCourant = '';
  let minuteurToast = 0;
  const emettre = (nom, detail) => {
    if (!bus) return;
    try { bus.dispatchEvent(new CustomEvent(nom, { detail: detail || {} })); } catch (e) { /* rien */ }
  };
  function toast(texte) {
    toastEl.textContent = String(texte || '');
    toastEl.setAttribute('data-visible', '');
    clearTimeout(minuteurToast);
    minuteurToast = setTimeout(() => toastEl.removeAttribute('data-visible'), 1800);
  }
  function ancre(id, cible) {
    id = String(id || '');
    if (!id) return;
    let a = ancres.get(id);
    if (!a) {
      const el = document.createElement('div');
      el.className = 'moteur-ui-ancre';
      el.append(document.createElement('i'), document.createElement('span'));
      el.lastChild.textContent = id;
      couche.appendChild(el);
      a = { el, cible: null, vis: null };
      ancres.set(id, a);
    }
    a.cible = cible || null;
  }
  function retirerAncre(id) {
    const a = ancres.get(String(id));
    if (!a) return;
    a.el.remove();
    ancres.delete(String(id));
  }
  function majAncres(camera, w, h) {
    if (!camera || !ancres.size) return;
    const W = +w || innerWidth, H = +h || innerHeight;
    for (const [id, a] of ancres) {
      let ok = false;
      if (a.cible && idCourant && id.indexOf(idCourant + '-') === 0) {
        try {
          if (estFn(a.cible)) ok = versV3(a.cible(), v);
          else if (a.cible.isObject3D) { a.cible.getWorldPosition(v); ok = true; }
          else ok = versV3(a.cible, v);
        } catch (e) { ok = false; }
      }
      if (ok) { v.project(camera); ok = v.z > -1 && v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1; }
      if (!ok) {
        if (a.vis !== false) { a.el.style.opacity = '0'; a.vis = false; }
        continue;
      }
      a.el.style.transform = `translate3d(${((v.x * 0.5 + 0.5) * W).toFixed(1)}px,${((-v.y * 0.5 + 0.5) * H).toFixed(1)}px,0)`;
      if (a.vis !== true) { a.el.style.opacity = '1'; a.vis = true; }
    }
  }
  function compteur(id, f) {
    compteurs.set(String(id), clamp(+f || 0, 0, 1));
    liste.textContent = '';
    for (const [k, x] of compteurs) {
      const ligne = document.createElement('div');
      ligne.textContent = k + ' · ' + Math.round(x * 100) + ' %';
      liste.appendChild(ligne);
    }
  }
  const surTouche = (e) => { if (e.key === 'Escape') emettre('fiche:fermer', {}); };
  window.addEventListener('keydown', surTouche);
  return {
    minimale: true,
    chapitre(index) { idCourant = IDS[clamp(Math.round(+index || 0), 0, IDS.length - 1)]; },
    progression() {},
    sousEtape(i) { toast('SOUS-ÉTAPE ' + i); },
    compteur,
    ancre,
    retirerAncre,
    majAncres,
    curseur(libelle) { document.body.style.cursor = typeof libelle === 'string' ? 'pointer' : ''; },
    couleurTrait() {},
    lectureTonnerre() {},
    toast,
    intro() {},
    ouvrirFiche(d) { emettre('fiche:ouvrir', d || {}); toast('FICHE ' + ((d && d.index) ?? '')); },
    fermerFiche() { emettre('fiche:fermer', {}); },
    dispose() { couche.remove(); liste.remove(); toastEl.remove(); window.removeEventListener('keydown', surTouche); },
  };
}

// ====================================================================================
// creerMoteur
// ====================================================================================

export function creerMoteur(opts = {}) {
  const canvas = opts.canvas || document.getElementById('scene');
  if (!canvas) throw new Error('[moteur] canvas#scene introuvable');
  const contenu = opts.contenu || window.PORTFOLIO || {};
  const bus = opts.bus && estFn(opts.bus.addEventListener) ? opts.bus : new EventTarget();
  const son = opts.son && typeof opts.son === 'object' ? opts.son : null;
  const params = opts.params || {};
  const debug = !!(opts.debug || params.debug);
  const banc = !!opts.banc;
  const reduit = mouvementReduit();
  const tactile = pointeurGrossier();
  const N = IDS.length;
  const seul = indexChapitre(opts.seul);                 // banc : un seul chapitre
  let depart = indexChapitre(opts.depart);
  if (depart < 0) depart = 0;
  if (seul >= 0) depart = seul;
  let modeIntroPrevu = typeof opts.intro === 'string' ? opts.intro : 'aucune';
  if (depart !== 0) modeIntroPrevu = 'aucune';
  let qualite = opts.qualite === 'basse' ? 'basse' : 'haute';
  const qualiteForcee = !!opts.qualiteForcee;
  let dpr = clamp(num(+opts.dpr, dprMaximal(qualite)), 0.5, 3);
  let largeur = Math.max(1, window.innerWidth || 1);
  let hauteur = Math.max(1, window.innerHeight || 1);
  let hauteurPhys = Math.floor(hauteur * dpr);

  injecterStyles();

  // ---------------------------------------------------------------- renderer (§4.1)
  const renderer = new THREE.WebGLRenderer({
    canvas, antialias: false, alpha: false, stencil: false, depth: true, powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.LinearToneMapping;         // appliqué par l'OutputPass seulement (SPEC_V3 §1.1)
  renderer.toneMappingExposure = 1.0;
  renderer.setClearColor(0x08090D, 1);                      // nuit du studio sombre
  renderer.shadowMap.enabled = false;                       // v3 : aucune ombre portée (ombres douces simulées)
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;                    // needsUpdate seulement pendant un flash
  renderer.shadowMap.needsUpdate = false;
  renderer.debug.checkShaderErrors = debug;
  if (debug) renderer.info.autoReset = false;               // comptes cumulés sur toutes les passes
  renderer.setPixelRatio(dpr);
  renderer.setSize(largeur, hauteur, false);

  // ---------------------------------------------------------------- scène et caméra (§6.4)
  const scene = new THREE.Scene();
  scene.name = 'studio';
  // FogExp2 permanent (jamais d'autre type) ; le fond EST la couleur du brouillard : même objet Color,
  // toujours modifié sur place (copy), donc horizon sans couture pendant chaque glissement (SPEC_V3 §1.1)
  scene.fog = new THREE.FogExp2(0x08090D, AMBIANCE_DEFAUT.brouillard.densite);
  scene.fog.color.set(AMBIANCE_DEFAUT.brouillard.couleur);
  scene.background = scene.fog.color;
  const camera = new THREE.PerspectiveCamera(35, largeur / hauteur, 0.1, 1600);
  camera.name = 'camera';

  // ---------------------------------------------------------------- rig de lumières (§6.8.2) : 6 lumières, toujours
  const rig = {
    hemi: new THREE.HemisphereLight(0xffffff, 0x000000, 0.35),
    lune: new THREE.DirectionalLight(0xffffff, 0.9),
    eclair: new THREE.DirectionalLight(0xffffff, 0),
    or: [new THREE.PointLight(0xffffff, 0, 40, 2), new THREE.PointLight(0xffffff, 0, 25, 2)],
    spot: new THREE.SpotLight(0xffffff, 0, 60, 18 * DEG, 0.6, 2),
  };
  rig.hemi.name = 'rig-hemi';
  rig.lune.name = 'rig-lune';
  rig.eclair.name = 'rig-eclair';
  rig.or[0].name = 'rig-or-0';
  rig.or[1].name = 'rig-or-1';
  rig.spot.name = 'rig-spot';
  rig.hemi.color.set(AMBIANCE_DEFAUT.hemi.ciel);
  rig.hemi.groundColor.set(AMBIANCE_DEFAUT.hemi.sol);
  rig.hemi.intensity = AMBIANCE_DEFAUT.hemi.intensite;
  rig.lune.color.set(AMBIANCE_DEFAUT.lune.couleur);
  rig.lune.intensity = AMBIANCE_DEFAUT.lune.intensite;
  rig.eclair.color.set('#DDF3FF');
  rig.or[0].color.set(AMBIANCE_DEFAUT.or[0].couleur);
  rig.or[1].color.set(AMBIANCE_DEFAUT.or[1].couleur);
  rig.spot.color.set(AMBIANCE_DEFAUT.spot.couleur);
  rig.lune.castShadow = false;
  rig.eclair.castShadow = false;                            // v3 : jamais d'ombre portée (SPEC_V3 §1.1)
  rig.eclair.shadow.mapSize.set(2048, 2048);
  rig.eclair.shadow.bias = -4e-4;
  rig.eclair.shadow.normalBias = 0.03;
  rig.eclair.shadow.radius = 3;
  rig.or[0].castShadow = false;
  rig.or[1].castShadow = false;
  rig.spot.castShadow = false;
  rig.lune.target.name = 'rig-lune-cible';
  rig.eclair.target.name = 'rig-eclair-cible';
  rig.spot.target.name = 'rig-spot-cible';
  scene.add(rig.hemi, rig.lune, rig.lune.target, rig.eclair, rig.eclair.target, rig.or[0], rig.or[1], rig.spot, rig.spot.target);
  const LUNE_DIR_DEFAUT = new THREE.Vector3().fromArray(AMBIANCE_DEFAUT.lune.direction).normalize();
  const luneDir = LUNE_DIR_DEFAUT.clone();
  const luneCible = luneDir.clone();      // dernière ambiance.lune.direction lue
  let luneVive = false;                   // lissage en cours vers luneCible
  const _dirL = new THREE.Vector3();

  // ---------------------------------------------------------------- état général
  const etats = IDS.map((id, i) => ({
    i, id,
    origine: new THREE.Vector3(0, 0, -ECART * i),
    meta: Object.assign({}, META_DEFAUT[i], { index: i }),
    module: null,
    instance: null, groupe: null, pret: false, promesse: null, echec: false, bouchon: false,
    veille: false, reveil: null, cles: null, tVoulu: 0,     // veille des programmes (§6.12)
    plans: null, plansPortrait: null, plansIntro: null,
    interactifs: new Map(), listeObjets: [], ancres: new Set(),
  }));
  const enPlage = (i) => i >= 0 && i < N && (seul < 0 || i === seul);

  let post = null;
  let ciel = cielVide();
  let eclairs = eclairsVides();
  let meteo = meteoVide();
  let modules = { ciel: null, eclairs: null, meteo: null };
  let env = null;
  let defilement = null;
  let ui = UI_VIDE;
  let qa = null;
  let panneau = null;
  let rtMini = null;

  let actif = -1;
  let attente = -1;                 // chapitre visé mais pas encore prêt (masque noir + CHARGEMENT)
  let tAttente = 0;
  let demande = -1;                 // construction prioritaire
  let enConstruction = -1;
  let activationEnCours = -1;
  let construit = false, demarre = false;
  let temps = 0;
  let enBoucle = false, rafId = 0, tPrec = 0, enPause = false, reprise = false, perdu = false;
  let fondEnCours = false;
  let eclairsAttenues = reduit;
  let ficheOuverte = null;
  let maintienCoupe = 0, typeCoupe = 'noir', chargementM = 0;
  // pli (SPEC_V3 §3.4) : couverture « portail » maintenue après la bascule (λ = 7), sa couleur, et l'éclair
  // d'arrivée en attente (tiré quand le masque passe sous 0,6)
  let maintienPortail = 0, couleurPortail = null;
  let frappePortail = null;                 // { t, chapitre }
  // sauts cliqués (§3.7) : le fondu prend l'accent de la destination
  let couleurSaut = null, tSaut = -1e9;
  let intro = null, apercuIntro = null, tDebutIntro = 0;

  // brouillard et pluie amortis (§6.6.3 : relus à chaque image, λ = 6)
  const brouillardCouleur = new THREE.Color(AMBIANCE_DEFAUT.brouillard.couleur);
  const brouillardCible = new THREE.Color(AMBIANCE_DEFAUT.brouillard.couleur);
  let brouillardDensite = AMBIANCE_DEFAUT.brouillard.densite;
  let pluieCourante = Object.assign({}, AMBIANCE_DEFAUT.pluie);
  const pluieEnvoi = Object.assign({}, AMBIANCE_DEFAUT.pluie);
  let pluieLue = 0, pluieIntensite = 0, pluieVive = false;

  // caméra
  const poseP = new THREE.Vector3(0, 2, 20), poseC = new THREE.Vector3(0, 4, 0);
  const pose = { position: poseP, cible: poseC, fov: 35, roulis: 0 };
  const camPos = new THREE.Vector3(), camCible = new THREE.Vector3(), camPrec = new THREE.Vector3();
  let camFov = 35, camRoulis = 0, camSnap = true, snapDecalage = true, decalage = 0.10, vitesseCam = 0;
  const parX = { x: 0, v: 0 }, parY = { x: 0, v: 0 };
  const respir = new THREE.Vector3();
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();
  const _p = new THREE.Vector3(), _q = new THREE.Vector3(), _w = new THREE.Vector3(), _x = new THREE.Vector3();
  const _ndc = new THREE.Vector2();
  // OMEGA (04/12) : « la ligne jaune guide ». Correction de cadrage (lacet, tangage) qui garde la pointe du Trait du
  // monde actif dans la zone libre de l'image (hors du bloc de texte). Nulle quand la pointe y est déjà ; coupée
  // pendant l'intro, les traversées, les plis, le masque de changement de monde, et si le chapitre pose
  // ambiance.cadrageTrait = 0. Aucune allocation par image.
  // Deux zones : les BORDS de l'image (impératif : la pointe n'en sort jamais, correction jusqu'à lacetMax /
  // tangageMax) et la zone LIBRE hors du bloc de texte (préférence : au plus douxMax de plus, nulle aux stations pour
  // ne pas défaire leur cadrage ; le texte laisse voir la ligne sous son voile).
  const CADRAGE = {
    x: 0.90, y: 0.85,                      // bords NDC de l'image
    texteG: -0.30, texteD: 0.20,           // paysage : bord côté texte (texte à gauche → x ≥ −0,30 ; à droite → x ≤ 0,20)
    basPortrait: -0.15,                    // portrait : feuille de texte sur les 40 % du bas
    marge: 0.04,                           // NDC : absorbe la parallaxe (±0,04) sans aller-retour
    lacetMax: 30 * DEG, tangageMax: 25 * DEG, douxMax: 6 * DEG,
    lambda: 5, lambdaReduit: 12,
    zMin: 0.6, zPlein: 2.0,                // m devant la caméra : en deçà la correction s'efface (pointe derrière)
  };
  let corrLacet = 0, corrTangage = 0;
  const _tipW = new THREE.Vector3(), _fw = new THREE.Vector3(), _rt = new THREE.Vector3(), _upc = new THREE.Vector3();
  const _upY = new THREE.Vector3(0, 1, 0);

  // OMEGA (06/12) : « les projets doivent bien se voir », sur tous les écrans. La colonne de texte a une largeur fixe
  // (38ch + gouttière, ≈ 500 px) alors que la scène, à champ vertical fixe, garde sa taille par rapport à la hauteur :
  // sur un écran moins large (4:3, 16:10, et déjà un peu en 1280 × 720) le sujet d'une station passait sous le texte
  // ou sortait de l'écran. Chaque chapitre nomme les maillages de ses sujets (meta.sujetsStations : une liste de noms
  // par station, null = aucun). Pour la taille d'écran courante, le moteur calcule à chaque station l'élargissement du
  // champ (s ≤ 1 : le sujet rapetisse autour du centre de l'image) et le décalage de cadre ajouté (dd) qui le font tenir
  // entre le bord du texte et le bord opposé ; rien si c'est déjà le cas (grand écran inchangé). Valeurs interpolées le
  // long du chapitre, neutres hors de meta.contenu (traversées et portails intacts), coupées pendant les vols et sous
  // 1,2 de rapport (le portrait a ses propres plans). Calcul au changement de taille, puis toutes les 2,5 s.
  const ZONE = {
    margeTexte: 0.02, margeTextePx: 24,    // écart minimal au bloc de texte (fraction de largeur, px : le plus grand)
    bord: 0.015, bordPx: 14,               // écart au bord de l'écran ; côté droit, au rail des chapitres
    sMin: 0.62,                            // le sujet ne rapetisse jamais sous 62 %
    ddMax: 0.25,
    pointe: 1.64,                          // largeur NDC permise à la pointe de la ligne (±0,82 ; bord impératif ±0,86)
    releve: 0.004,                         // la pointe d'une station est relevée à moins de 0,004 de progression
    aspectMin: 1.2,
    periode: 2.5,
  };
  let zoneS = 1, zoneCible = 1, zoneDd = 0;
  const _zp = { position: new THREE.Vector3(), cible: new THREE.Vector3(), fov: 35, roulis: 0 };
  const _zo = new THREE.Vector3(), _zf = new THREE.Vector3(), _zr = new THREE.Vector3(), _zv = new THREE.Vector3();
  const _zm = new THREE.Matrix4(), _zi = new THREE.Matrix4(), _zt = new THREE.Vector3();

  // pointeur et interactions (§6.8.3)
  const raycaster = new THREE.Raycaster();
  const souris = { x: 0, y: 0, vx: 0, vy: 0, presse: false, rayon: raycaster.ray, survol: null, hit: null };
  const hits = [];
  let ndcPrecX = 0, ndcPrecY = 0, typePointeur = 'mouse', pointeurSurCanvas = false, pointeurBouge = false;
  let dansFenetre = true, dernierMouvement = -1e9, dernierRayon = -1e9;
  let survol = null;   // { entree, hit }
  let geste = null;    // { id, entree, hit, x0, y0, nx0, ny0, glisse }

  // son : proximité de la pointe du Trait (un chapitre peut la fournir lui-même)
  let proxChapitre = 0, proxFournie = false;

  // état transmis à chapitre.update (réutilisé : aucune allocation par image)
  const etat = {
    t: 0, dt: 0, p: 0, pBrut: 0, vitesse: 0, masque: 0, intro: null,
    souris, flash: 0, ficheOuverte: null, qualite, camera,
  };

  // ---------------------------------------------------------------- bus
  function emettre(nom, detail) {
    try { bus.dispatchEvent(new CustomEvent(nom, { detail: detail || {} })); } catch (e) { signaler('bus.' + nom, e); }
  }
  function appelUI(nom, a, b, c, d) {
    const f = ui && ui[nom];
    if (!estFn(f)) return undefined;
    try { return f.call(ui, a, b, c, d); } catch (e) { signaler('ui.' + nom, e); return undefined; }
  }
  function sonJouer(nom, p) {
    if (!son || !estFn(son.jouer)) return;
    try { son.jouer(nom, p); } catch (e) { signaler('son.jouer', e); }
  }

  // ---------------------------------------------------------------- ceder (§6.6.1 : tranches de 8 ms)
  let debutTranche = performance.now();
  let budgetTranche = 8;
  let modeCeder = 'chargement';     // 'chargement' | 'fond' | 'urgent'
  let compteurCeder = 0;
  let surCeder = null;
  const canal = typeof MessageChannel === 'function' ? new MessageChannel() : null;
  const fileCanal = [];
  if (canal) canal.port1.onmessage = () => { const f = fileCanal.shift(); if (f) f(); };

  function cederVraiment() {
    return new Promise((ok) => {
      const fin = (echeance) => {
        debutTranche = performance.now();
        budgetTranche = echeance && estFn(echeance.timeRemaining) ? clamp(echeance.timeRemaining(), 3, 8) : 8;
        ok();
      };
      const mode = enConstruction >= 0 && enConstruction === attente ? 'urgent' : modeCeder;
      if (mode === 'fond' && typeof requestIdleCallback === 'function') requestIdleCallback(fin, { timeout: 120 });
      else if (mode === 'urgent' && canal) { fileCanal.push(fin); canal.port2.postMessage(0); }
      else setTimeout(fin, 0);
    });
  }
  function ceder() {
    compteurCeder++;
    if (surCeder) { try { surCeder(compteurCeder); } catch (e) { /* rien */ } }
    if (performance.now() - debutTranche < budgetTranche) return Promise.resolve();
    return cederVraiment();
  }

  // ---------------------------------------------------------------- chargement d'assets (même origine)
  const BASE_SITE = new URL('../', import.meta.url);         // racine du site (js/ → v2/)
  const charges = new Map();
  const chargeurTextures = new THREE.TextureLoader();
  function resoudreUrl(url) {
    const u = new URL(String(url), BASE_SITE);
    if (u.protocol !== 'data:' && u.protocol !== 'blob:' && u.origin !== location.origin) {
      throw new Error('domaine externe refusé : ' + u.href);
    }
    return u.href;
  }
  const charger = {
    // texture(url, { srgb = true }) → Promise<Texture>, partagée par URL
    texture(url, o = {}) {
      const srgb = !(o && o.srgb === false);
      let href;
      try { href = resoudreUrl(url); } catch (e) { return Promise.reject(e); }
      const cle = 'T|' + (srgb ? 1 : 0) + '|' + href;
      if (!charges.has(cle)) {
        charges.set(cle, new Promise((ok, ko) => {
          chargeurTextures.load(href, (tex) => {
            tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
            tex.anisotropy = Math.min(qualite === 'haute' ? 8 : 4, renderer.capabilities.getMaxAnisotropy());
            tex.name = href.split('/').pop();
            ok(tex);
          }, undefined, () => {
            charges.delete(cle);
            ko(new Error('texture introuvable : ' + href));
          });
        }));
      }
      return charges.get(cle);
    },
    // image(url) → Promise<HTMLImageElement> décodée
    image(url) {
      let href;
      try { href = resoudreUrl(url); } catch (e) { return Promise.reject(e); }
      const cle = 'I|' + href;
      if (!charges.has(cle)) {
        charges.set(cle, new Promise((ok, ko) => {
          const img = new Image();
          img.decoding = 'async';
          const echec = () => { charges.delete(cle); ko(new Error('image introuvable : ' + href)); };
          img.onload = () => {
            if (estFn(img.decode)) img.decode().then(() => ok(img), () => ok(img));
            else ok(img);
          };
          img.onerror = echec;
          img.src = href;
        }));
      }
      return charges.get(cle);
    },
  };

  // ---------------------------------------------------------------- ctx des chapitres (§6.6.2)
  const ctxServices = {
    THREE, scene, camera, renderer, rig, bus, U,
    get qualite() { return qualite; },
    get post() { return post; },
    get origine() { return etats[Math.max(0, actif)].origine; },
  };

  function uiPour(e) {
    return {
      ancre(id, cible) { if (id) e.ancres.add(String(id)); appelUI('ancre', id, cible); },
      retirerAncre(id) { e.ancres.delete(String(id)); appelUI('retirerAncre', id); },
      sousEtape(i) { if (e.i === actif || e.i === activationEnCours) appelUI('sousEtape', i); },
      compteur(id, f) { appelUI('compteur', id, f); },
      toast(t) { appelUI('toast', t); },
      // hors contrat, facultatifs
      couleurTrait(hex) { if (e.i === actif || e.i === activationEnCours) appelUI('couleurTrait', hex); },
      ouvrirFiche(d) { appelUI('ouvrirFiche', Object.assign({ chapitre: e.id }, d || {})); },
      fermerFiche() { appelUI('fermerFiche'); },
    };
  }
  function ctxDe(e) {
    const origine = e.origine;
    const estActif = () => e.i === actif || e.i === activationEnCours;
    return {
      THREE, scene, camera, renderer,
      qualite,
      origine,
      versMonde(v, out) { const o = out || new THREE.Vector3(); if (!versV3(v, o)) o.set(0, 0, 0); return o.add(origine); },
      versLocal(v, out) { const o = out || new THREE.Vector3(); if (!versV3(v, o)) o.set(0, 0, 0); return o.sub(origine); },
      contenu,
      U,
      rig,
      env,
      bus,
      son: {
        jouer: (nom, p) => sonJouer(nom, p),
        setProximiteTrait(x) { if (estActif()) { proxChapitre = clamp(+x || 0, 0, 1); proxFournie = true; } },
        vague(d) { if (son && estFn(son.vague)) essayer('son.vague', () => son.vague(d)); },
      },
      ui: uiPour(e),
      eclairs: {
        frapper: (o) => (estActif() ? !!essayer('eclairs.frapper', () => eclairs.frapper(o || {})) : false),
        get flash() { return eclairs.flash || 0; },
        get attenue() { return eclairsAttenues; },
        setOmbre: (c, t) => { if (estActif() && estFn(eclairs.setOmbre)) essayer('eclairs.setOmbre', () => eclairs.setOmbre(c, t)); },
        configurer: (c) => {
          if (!estActif()) return;
          const a = ambianceDe(e);
          essayer('eclairs.configurer', () => eclairs.configurer(Object.assign({}, AMBIANCE_DEFAUT.eclairs, a.eclairs, c || {}),
            { ombre: Object.assign({}, AMBIANCE_DEFAUT.ombre, a.ombre), origine }));
        },
      },
      meteo: {
        setPluie(cfg) {
          if (!estActif() || !cfg || typeof cfg !== 'object') return;
          pluieCourante = Object.assign({}, pluieCourante, cfg);
          pluieIntensite = pluieCourante.mode === 'off' ? 0 : num(+pluieCourante.intensite, pluieIntensite);
          pluieVive = false;
          U.uPluie.value = pluieIntensite;
          envoyerPluie();
        },
      },
      post: {
        moduler: (m, d) => { if (estActif()) essayer('post.moduler', () => post.moduler(m || {}, d)); },
        impact: () => { if (estActif() && estFn(post.impact)) essayer('post.impact', () => post.impact()); },
        setLetterbox: (v) => { if (estActif() && estFn(post.setLetterbox)) essayer('post.setLetterbox', () => post.setLetterbox(v)); },
      },
      interactif: (objet, o) => enregistrerInteractif(e, objet, o),
      ceder,
      charger,
      aleatoire: (graine) => mulberry32(graine),
      // hors contrat, facultatifs
      id: e.id, index: e.i, meta: e.meta, reduit, tactile, debug,
      ciel: { lueur: (dir, force) => { if (estFn(ciel.lueur)) essayer('ciel.lueur', () => ciel.lueur(dir, force)); } },
    };
  }

  // ---------------------------------------------------------------- objets interactifs (§6.8.3)
  function enregistrerInteractif(e, objet, o) {
    if (!objet || !objet.isObject3D) {
      console.warn('[moteur] interactif : un Object3D est attendu (' + e.id + ')');
      return () => {};
    }
    const entree = { objet, o: o && typeof o === 'object' ? o : {} };
    e.interactifs.set(objet, entree);
    e.listeObjets = Array.from(e.interactifs.keys());
    return () => {
      if (e.interactifs.get(objet) !== entree) return;
      e.interactifs.delete(objet);
      e.listeObjets = Array.from(e.interactifs.keys());
      if (survol && survol.entree === entree) finirSurvol();
      if (geste && geste.entree === entree) geste.entree = null;
    };
  }

  // Remonte de l'objet touché jusqu'au groupe : l'objet enregistré le plus proche, si tout est visible
  function racineInteractive(e, o) {
    let entree = null;
    while (o) {
      if (!o.visible) return null;
      if (!entree) { const x = e.interactifs.get(o); if (x) entree = x; }
      if (o === e.groupe) break;
      o = o.parent;
    }
    return entree;
  }

  function interactionsPermises() {
    return !intro && ficheOuverte === null && actif >= 0 && etats[actif].pret && etat.masque < 0.5 && attente < 0;
  }

  function finirSurvol() {
    if (!survol) return;
    const s = survol;
    survol = null;
    souris.survol = null;
    souris.hit = null;
    if (estFn(s.entree.o.survol)) essayer('interactif.survol', () => s.entree.o.survol(false, null));
    appelUI('curseur', null);
  }

  // Lance le rayon (déjà orienté) contre les objets du chapitre actif et met à jour le survol
  function lancerRayon(e) {
    hits.length = 0;
    let trouve = null, hit = null;
    if (e && e.listeObjets.length) {
      try { raycaster.intersectObjects(e.listeObjets, true, hits); } catch (err) { signaler('raycast', err); hits.length = 0; }
      for (let k = 0; k < hits.length; k++) {
        const r = racineInteractive(e, hits[k].object);
        if (r) { trouve = r; hit = hits[k]; break; }
      }
    }
    const ancienne = survol ? survol.entree : null;
    if (trouve !== ancienne) {
      if (ancienne && estFn(ancienne.o.survol)) essayer('interactif.survol', () => ancienne.o.survol(false, null));
      if (trouve) {
        survol = { entree: trouve, hit };
        if (estFn(trouve.o.survol)) essayer('interactif.survol', () => trouve.o.survol(true, hit));
        appelUI('curseur', typeof trouve.o.libelle === 'string' ? trouve.o.libelle : '');
        if (trouve.o.sonSurvol !== false) sonJouer(typeof trouve.o.sonSurvol === 'string' ? trouve.o.sonSurvol : 'tick');
      } else {
        survol = null;
        appelUI('curseur', null);
      }
    } else if (survol) survol.hit = hit;
    souris.survol = survol ? survol.entree.objet : null;
    souris.hit = survol ? survol.hit : null;
    return trouve;
  }

  function majNdc(ev) {
    souris.x = clamp((ev.clientX / Math.max(1, largeur)) * 2 - 1, -1, 1);
    souris.y = clamp(-(ev.clientY / Math.max(1, hauteur)) * 2 + 1, -1, 1);
  }
  function surPointeurMouvement(ev) {
    majNdc(ev);
    typePointeur = ev.pointerType || 'mouse';
    pointeurSurCanvas = ev.target === canvas;
    pointeurBouge = true;
    dansFenetre = true;
    dernierMouvement = performance.now();
    if (geste && ev.pointerId === geste.id) {
      if (!geste.glisse && Math.hypot(ev.clientX - geste.x0, ev.clientY - geste.y0) > 6) geste.glisse = true;
      const g = geste;
      if (g.glisse && g.entree && estFn(g.entree.o.glisser)) {
        essayer('interactif.glisser', () => g.entree.o.glisser({ dx: souris.x - g.nx0, dy: souris.y - g.ny0, fin: false }));
      }
    }
  }
  // Sur le canvas seulement : un appui sur le HTML n'arrive jamais ici
  function surPointeurBas(ev) {
    if (ev.button !== undefined && ev.button > 0) return;
    majNdc(ev);
    typePointeur = ev.pointerType || 'mouse';
    pointeurSurCanvas = true;
    souris.presse = true;
    dernierMouvement = performance.now();
    interrompreIntro();
    if (!interactionsPermises()) { geste = null; return; }
    raycaster.setFromCamera(_ndc.set(souris.x, souris.y), camera);
    const entree = lancerRayon(etats[actif]);
    geste = {
      id: ev.pointerId, entree: entree || null, hit: survol ? survol.hit : null,
      x0: ev.clientX, y0: ev.clientY, nx0: souris.x, ny0: souris.y, glisse: false,
    };
    if (entree && estFn(entree.o.glisser)) { try { canvas.setPointerCapture(ev.pointerId); } catch (e) { /* rien */ } }
  }
  function surPointeurHaut(ev) {
    souris.presse = false;
    if (!geste || ev.pointerId !== geste.id) return;
    const g = geste;
    geste = null;
    try { if (canvas.hasPointerCapture && canvas.hasPointerCapture(ev.pointerId)) canvas.releasePointerCapture(ev.pointerId); } catch (e) { /* rien */ }
    if (!interactionsPermises()) return;
    if (g.glisse) {
      if (g.entree && estFn(g.entree.o.glisser)) {
        essayer('interactif.glisser', () => g.entree.o.glisser({ dx: souris.x - g.nx0, dy: souris.y - g.ny0, fin: true }));
      }
    } else if (g.entree) {
      if (estFn(g.entree.o.clic)) essayer('interactif.clic', () => g.entree.o.clic(g.hit));
    } else {
      frapperAuPoint();
    }
    if (typePointeur === 'touch') finirSurvol();
  }
  function surPointeurAnnule(ev) {
    souris.presse = false;
    if (!geste || ev.pointerId !== geste.id) return;
    const g = geste;
    geste = null;
    if (g.glisse && g.entree && estFn(g.entree.o.glisser)) {
      essayer('interactif.glisser', () => g.entree.o.glisser({ dx: souris.x - g.nx0, dy: souris.y - g.ny0, fin: true }));
    }
    if (typePointeur === 'touch') finirSurvol();
  }
  function surSortieFenetre(ev) { if (!ev.relatedTarget) { dansFenetre = false; pointeurSurCanvas = false; } }

  // Clic dans le ciel vide : frappe sur la sphère de 300 m, ou au sol local s'il est plus proche
  function frapperAuPoint() {
    const e = etats[actif];
    const a = ambianceDe(e);
    const ce = Object.assign({}, AMBIANCE_DEFAUT.eclairs, a.eclairs);
    if (!ce.clic) return;
    raycaster.setFromCamera(_ndc.set(souris.x, souris.y), camera);
    const r = raycaster.ray;
    let dist = 300;
    _p.copy(r.origin).addScaledVector(r.direction, dist);
    if (r.direction.y < -1e-4) {
      const t = (e.origine.y - r.origin.y) / r.direction.y;
      if (t > 0 && t < dist) { dist = t; _p.copy(r.origin).addScaledVector(r.direction, t); }
    }
    essayer('eclairs.frapper', () => eclairs.frapper({ point: _p, proche: dist < 60 }));
  }

  function majPointeur(dt, e) {
    if (dt > 0) {
      souris.vx = damp(souris.vx, (souris.x - ndcPrecX) / dt, 14, dt);
      souris.vy = damp(souris.vy, (souris.y - ndcPrecY) / dt, 14, dt);
    }
    ndcPrecX = souris.x;
    ndcPrecY = souris.y;
    raycaster.setFromCamera(_ndc.set(souris.x, souris.y), camera);
    // point visé sur le plan y = 0 local (U.uSourisMonde)
    const r = raycaster.ray;
    if (r.direction.y < -1e-4) {
      const t = (e.origine.y - r.origin.y) / r.direction.y;
      if (t > 0 && t < 2000) U.uSourisMonde.value.copy(r.origin).addScaledVector(r.direction, t);
    }
    // survol : souris ou stylet seulement, au plus un rayon par image
    const souple = typePointeur === 'mouse' || typePointeur === 'pen';
    if (!interactionsPermises() || !pointeurSurCanvas || !souple || !dansFenetre) {
      if (survol && !(geste && geste.entree)) finirSurvol();
      pointeurBouge = false;
      return;
    }
    if (geste && geste.glisse) { pointeurBouge = false; return; }
    if (!e.listeObjets.length) {
      if (survol) finirSurvol();
    } else if (pointeurBouge || temps - dernierRayon > (survol ? 0.1 : 0.25)) {
      lancerRayon(e);
      dernierRayon = temps;
    }
    pointeurBouge = false;
  }

  // ---------------------------------------------------------------- ambiance (§6.6.3)
  function ambianceDe(e) {
    const a = e && e.instance && e.instance.ambiance;
    return a && typeof a === 'object' ? a : {};
  }

  function envoyerPluie() {
    Object.assign(pluieEnvoi, pluieCourante);
    essayer('meteo.setPluie', () => meteo.setPluie(pluieEnvoi));
  }

  function appliquerAmbiance(e, instantane) {
    const a = ambianceDe(e);
    const D = AMBIANCE_DEFAUT;
    // hémisphère
    const hemi = Object.assign({}, D.hemi, a.hemi);
    if (!couleurDe(hemi.ciel, rig.hemi.color)) rig.hemi.color.set(D.hemi.ciel);
    if (!couleurDe(hemi.sol, rig.hemi.groundColor)) rig.hemi.groundColor.set(D.hemi.sol);
    rig.hemi.intensity = Math.max(0, num(+hemi.intensite, D.hemi.intensite));
    // lune (sans ombre ; sa cible suit la caméra)
    const lune = Object.assign({}, D.lune, a.lune);
    if (!couleurDe(lune.couleur, rig.lune.color)) rig.lune.color.set(D.lune.couleur);
    rig.lune.intensity = Math.max(0, num(+lune.intensite, D.lune.intensite));
    if (!versV3(lune.direction, luneDir) || luneDir.lengthSq() < 1e-8) luneDir.copy(LUNE_DIR_DEFAUT);
    luneDir.normalize();
    U.uLuneDir.value.copy(luneDir);
    luneCible.copy(luneDir);
    luneVive = false;
    if (U.uLuneCouleur) U.uLuneCouleur.value.copy(rig.lune.color);
    // or[0], or[1] : positions locales → monde ; une entrée absente reste éteinte (intensité 0, jamais
    // visible = false). Le chapitre déplace ensuite or[0] (pointe du Trait) et pilote or[1] (lueur d'un portail).
    const ors = Array.isArray(a.or) ? a.or : [];
    for (let k = 0; k < 2; k++) {
      const L = rig.or[k];
      const o = ors[k] && typeof ors[k] === 'object' ? ors[k] : null;
      const c = Object.assign({}, D.or[k], o || {});
      if (!couleurDe(c.couleur, L.color)) L.color.set(D.or[k].couleur);
      L.distance = Math.max(0, num(+c.distance, D.or[k].distance));
      L.decay = 2;
      let I = o ? Math.max(0, num(+c.intensite, D.or[k].intensite)) : 0;
      if (versV3(c.position, L.position)) L.position.add(e.origine);
      else {
        L.position.copy(e.origine);
        L.position.y += 6;
        if (!c.suitTrait) I = 0;              // ni position ni Trait à suivre : éteinte
      }
      L.intensity = I;
    }
    // spot
    const sp = Object.assign({}, D.spot, a.spot);
    if (!couleurDe(sp.couleur, rig.spot.color)) rig.spot.color.set(D.spot.couleur);
    rig.spot.intensity = Math.max(0, num(+sp.intensite, 0));
    rig.spot.angle = clamp(num(+sp.angle, 18), 1, 89) * DEG;
    rig.spot.penumbra = clamp(num(+sp.penombre, 0.6), 0, 1);
    rig.spot.distance = Math.max(0, num(+sp.distance, 60));
    rig.spot.decay = 2;
    if (!versV3(sp.position, rig.spot.position)) rig.spot.position.set(0, 20, 10);
    rig.spot.position.add(e.origine);
    if (!versV3(sp.cible, rig.spot.target.position)) rig.spot.target.position.set(0, 0, 0);
    rig.spot.target.position.add(e.origine);
    rig.spot.target.updateMatrixWorld();
    // brouillard (FogExp2 permanent : seules la couleur et la densité changent ; copy sur place : le fond suit)
    lireBrouillard(a);
    if (instantane) { brouillardCouleur.copy(brouillardCible); brouillardDensite = brouillardDensiteCible; }
    scene.fog.color.copy(brouillardCouleur);
    scene.fog.density = brouillardDensite;
    // ciel (v3 : non chargé, repli vide)
    essayer('ciel.configurer', () => ciel.configurer(Object.assign({}, D.ciel, a.ciel), !!instantane));
    // pluie
    pluieCourante = Object.assign({}, D.pluie, a.pluie);
    pluieLue = num(+pluieCourante.intensite, 1);
    pluieIntensite = pluieCourante.mode === 'off' ? 0 : pluieLue;
    pluieCourante.intensite = pluieIntensite;
    pluieVive = false;
    U.uPluie.value = pluieIntensite;
    const vent = num(+pluieCourante.vent, 0);
    U.uVent.value.set(clamp(vent / 58.3, 0, 0.8), 0);       // vent 14 → 0,24 (valeur de référence de U)
    envoyerPluie();
    // éclairs (boîte d'ombre locale → monde) ; couleurCoeur, couleurHalo et brouillardFlash passent tels quels
    essayer('eclairs.configurer', () => eclairs.configurer(Object.assign({}, D.eclairs, a.eclairs),
      { ombre: Object.assign({}, D.ombre, a.ombre), origine: e.origine }));
    // post : instantané à la coupe (le masque est opaque)
    essayer('post.setAmbiance', () => post.setAmbiance(a.post || null, !!instantane, e.id));
    // son : si le chapitre n'en fournit pas, son.js prend sa table (§5.3)
    if (a.son && typeof a.son === 'object' && son && estFn(son.ambiance)) {
      essayer('son.ambiance', () => son.ambiance(Object.assign({}, a.son), 1.5));
    }
    // couleur du Trait dans l'interface (charte sombre : jaune étincelant #FFD60A par défaut)
    appelUI('couleurTrait', typeof a.couleurTrait === 'string' ? a.couleurTrait : '#FFD60A');
  }

  let brouillardDensiteCible = AMBIANCE_DEFAUT.brouillard.densite;
  function lireBrouillard(a) {
    const b = a && a.brouillard && typeof a.brouillard === 'object' ? a.brouillard : AMBIANCE_DEFAUT.brouillard;
    if (!couleurDe(b.couleur, brouillardCible)) brouillardCible.set(AMBIANCE_DEFAUT.brouillard.couleur);
    brouillardDensiteCible = Math.max(0, num(+b.densite, AMBIANCE_DEFAUT.brouillard.densite));
  }

  // Relu à chaque image (λ = 6) : brouillard, post, intensité de la pluie
  function majAmbianceVive(e, dt) {
    const a = ambianceDe(e);
    lireBrouillard(a);
    const k = 1 - Math.exp(-6 * dt);
    brouillardCouleur.lerp(brouillardCible, k);
    brouillardDensite += (brouillardDensiteCible - brouillardDensite) * k;
    scene.fog.color.copy(brouillardCouleur);           // eclairs.js teinte ensuite, sans dériver
    scene.fog.density = brouillardDensite;
    essayer('post.setAmbiance', () => post.setAmbiance(a.post || null, false, e.id));
    const pl = a.pluie;
    const lue = pl && typeof pl === 'object' && typeof pl.intensite === 'number' ? pl.intensite : pluieLue;
    if (lue !== pluieLue) { pluieLue = lue; pluieVive = true; }
    if (pluieVive) {
      const cible = pluieCourante.mode === 'off' ? 0 : pluieLue;
      pluieIntensite = damp(pluieIntensite, cible, 6, dt);
      if (Math.abs(pluieIntensite - cible) < 0.002) { pluieIntensite = cible; pluieVive = false; }
      pluieCourante.intensite = pluieIntensite;
      U.uPluie.value = pluieIntensite;
      envoyerPluie();
    }
  }

  // Lune, chaque image après chapitre.update (§6.8.2 : le chapitre peut l'orienter) :
  // ambiance.lune.direction est relue (lissage λ = 6) ; la DirectionalLight suit U.uLuneDir,
  // donc aussi un chapitre qui écrit U.uLuneDir directement. Sa cible suit la caméra.
  function majLune(e, dt) {
    const al = ambianceDe(e).lune;
    if (al && typeof al === 'object' && versV3(al.direction, _dirL) && _dirL.lengthSq() > 1e-8) {
      _dirL.normalize();
      if (_dirL.distanceToSquared(luneCible) > 1e-10) { luneCible.copy(_dirL); luneVive = true; }
    }
    if (luneVive) {
      luneDir.lerp(luneCible, 1 - Math.exp(-6 * dt));
      if (luneDir.lengthSq() < 1e-8) luneDir.copy(luneCible);
      else luneDir.normalize();
      if (luneDir.distanceToSquared(luneCible) < 1e-8) { luneDir.copy(luneCible); luneVive = false; }
      U.uLuneDir.value.copy(luneDir);
    }
    _dirL.copy(U.uLuneDir.value);
    if (!finiV3(_dirL) || _dirL.lengthSq() < 1e-8) _dirL.copy(luneDir);
    else _dirL.normalize();
    rig.lune.position.copy(camera.position).addScaledVector(_dirL, 80);
    rig.lune.target.position.copy(camera.position);
    rig.lune.target.updateMatrixWorld();
  }

  // ---------------------------------------------------------------- caméra (§6.5)
  function calculerPose(e, p, tIntro) {
    const inst = e.instance;
    pose.position = poseP;
    pose.cible = poseC;
    _a.copy(poseP);
    _b.copy(poseC);
    pose.fov = 35;
    pose.roulis = 0;
    let fait = false;
    if (tIntro !== null && tIntro !== undefined) {
      if (estFn(inst.intro)) { essayer(e.id + '.intro', () => inst.intro(tIntro, pose)); fait = true; }
      else if (e.plansIntro) { echantillonner(e.plansIntro, tIntro, pose); fait = true; }
    }
    if (!fait) {
      const plans = largeur / hauteur < 1 && e.plansPortrait ? e.plansPortrait : e.plans;
      if (estFn(inst.camera)) essayer(e.id + '.camera', () => inst.camera(p, pose, etat));
      else if (e.module && estFn(e.module.camera)) essayer(e.id + '.camera', () => e.module.camera(p, pose, etat));
      else if (plans) echantillonner(plans, p, pose);
    }
    // un chapitre peut avoir remplacé out.position / out.cible (tableau, objet) : on revient aux vecteurs du moteur
    if (pose.position !== poseP) { if (!versV3(pose.position, poseP)) poseP.copy(_a); pose.position = poseP; }
    if (pose.cible !== poseC) { if (!versV3(pose.cible, poseC)) poseC.copy(_b); pose.cible = poseC; }
    if (!finiV3(poseP)) poseP.copy(_a);
    if (!finiV3(poseC)) poseC.copy(_b);
    pose.fov = clamp(num(+pose.fov, 35), 5, 120);
    pose.roulis = normaliserRoulis(num(+pose.roulis, 0));
  }

  // OMEGA (18/12) : flèche au sol. cap(G) : direction du prochain trajet vue par la caméra, en radians (0 = droit
  // devant, + = vers la droite) ; enRoute : un trajet est en cours ; cible : son arrivée.
  const _capPose = { position: new THREE.Vector3(), cible: new THREE.Vector3(), fov: 35, roulis: 0 }, _capA = new THREE.Vector3(), _capD = new THREE.Vector3();
  const infosFleche = {
    get enRoute() { return !!(defilement && (defilement.cible !== null || Math.abs(defilement.G - defilement.Gbrut) > 0.004)); },
    get cible() { return defilement ? defilement.cible : null; },
    // tout près de l'arrivée : la flèche peut reprendre sa place
    get arrive() { return !!defilement && Math.abs(defilement.G - (defilement.cible !== null ? defilement.cible : defilement.Gbrut)) < 0.02; },
    // la ligne jaune du monde courant (util/trait.js) et de quoi la projeter : la flèche est posée dessus
    get ligne() { const e = actif >= 0 ? etats[actif] : null; return (e && e.instance && e.instance.ligne) || null; },
    get origine() { const e = actif >= 0 ? etats[actif] : null; return e ? e.origine : null; },
    get finFleche() { const e = actif >= 0 ? etats[actif] : null; return e && e.instance ? num(e.instance.finFleche, 1) : 1; },
    get intro() { return !!intro; },
    get camera() { return camera; },
    dt: 0,
    cap(Gc) {
      const e = actif >= 0 ? etats[actif] : null;
      const plans = e && (largeur / hauteur < 1 && e.plansPortrait ? e.plansPortrait : e.plans);
      if (!plans || !defilement) return 0;
      const p0 = clamp(defilement.Gbrut - actif, 0, 1), p1 = clamp(Gc - actif, 0, 1);
      if (Math.abs(p1 - p0) < 1e-4) return 0;
      echantillonner(plans, p0, _capPose); _capA.copy(_capPose.position); _capD.subVectors(_capPose.cible, _capPose.position);
      const yaw = Math.atan2(_capD.x, -_capD.z);
      echantillonner(plans, p1, _capPose); _capD.subVectors(_capPose.position, _capA);
      if (Math.hypot(_capD.x, _capD.z) < 0.6) return 0;
      const a = Math.atan2(_capD.x, -_capD.z) - yaw;
      return Math.atan2(Math.sin(a), Math.cos(a));
    },
  };

  // ---------------------------------------------------------------- traversée entre deux mondes
  // Chaque chapitre est un monde à 1 km du suivant. Fenêtre : ±45 vh autour de la frontière (s = 0..1) ;
  // 0..0,2 : la caméra quitte le plan du chapitre ; 0,2..0,8 : traversée ; 0,8..1 : elle rejoint le plan du suivant.
  //
  // 1. Le PLI (SPEC_V3 §3), quand le monde quitté expose portailSortie (+ finTrait) et le monde suivant
  //    portailEntree (+ debutTrait) : deux segments droits qui se rejoignent DANS les deux ouvertures.
  //      A = finTrait (monde quitté), EA = Pa − haut·1,2 + na·4 ; SB = Pb − haut·1,2 + nb·4, B = debutTrait.
  //      Caméra = P(u) + haut·1,2 − T·4 : dans le plan de la feuille quittée en u → 0,5⁻, dans le plan de
  //      l'ouverture d'arrivée en u = 0,5⁺ ; visée = caméra + T·24. Le saut de 1 000 m se fait en une image,
  //      sous un aplat d'accent plein écran (masque « portail ») égal au champ du portail vu de près.
  //      Aucun Trait de pont : les lignes des chapitres passent elles-mêmes par leurs ouvertures.
  // 2. Le PONT classique (repli : bouchons, chapitres sans portail) : un Trait jaune tendu d'une pointe à
  //    l'autre (état 'etincelant', avec étincelles, comme les chapitres), que la caméra suit ; le monde quitté
  //    est masqué à mi-chemin.
  const VOL_VH = 45, VOL_PREP_VH = 130;
  const VOL_HAUT = 2.6, VOL_RECUL = 7, VOL_AVANCE = 24;        // m : caméra au-dessus et en arrière, visée devant
  // pli : u atteint à |ec| = 1,5 vh (bord du plateau plein du masque « portail », calculerMasque)
  const PLI_PLATEAU_VH = 1.5;
  const U_PALIER_PLI = (() => {
    const v = clamp(((VOL_VH - PLI_PLATEAU_VH) / (2 * VOL_VH) - 0.2) / 0.6, 0, 1);
    return Math.max(0.05, v * v * (3 - 2 * v));               // ≈ 0,458
  })();
  const V_HAUT_VOL = new THREE.Vector3(0, 1, 0);
  const _vP = new THREE.Vector3(), _vT = new THREE.Vector3(), _vC = new THREE.Vector3(), _vF = new THREE.Vector3();
  const _vW = new THREE.Vector3(), _vX = new THREE.Vector3(), _vQ = new THREE.Vector3();
  let vol = null, volActif = false;
  const ctxVol = { THREE, scene, camera, renderer, get qualite() { return qualite; }, U, origine: new THREE.Vector3() };

  // pointe du Trait d'un chapitre, en coordonnées du monde (un point déjà donné dans le monde est reconnu)
  // quelle : 'fin' (finTrait), 'debut' (debutTrait) ; à défaut, la pointe actuelle
  function pointeMonde(e, out, quelle, recul = 0) {
    const inst = e && e.instance;
    const ext = quelle === 'fin' ? 'finTrait' : quelle === 'debut' ? 'debutTrait' : null;
    const fn = inst && (ext && estFn(inst[ext]) ? ext : estFn(inst.pointePassage) ? 'pointePassage' : estFn(inst.pointeTrait) ? 'pointeTrait' : null);
    if (fn) {
      const r = essayer(e.id + '.' + fn, () => inst[fn](_vQ, recul));
      if (r && versV3(r, _vQ) && finiV3(_vQ)) {
        if (_vQ.distanceToSquared(e.origine) < _vQ.lengthSq()) return out.copy(_vQ);   // déjà dans le monde
        return out.copy(_vQ).add(e.origine);
      }
    }
    return out.copy(e.origine);
  }

  // Ouverture d'un chapitre (portailSortie / portailEntree, coordonnées LOCALES) → centre et normale monde.
  // Renvoie l'objet du chapitre, ou null s'il est absent ou illisible.
  function lirePortail(e, cle, centre, normale) {
    const d = e && e.instance && e.instance[cle];
    if (!d || typeof d !== 'object') return null;
    if (!versV3(d.centre, centre)) return null;
    centre.add(e.origine);
    if (!versV3(d.normale, normale) || normale.lengthSq() < 1e-8) normale.set(0, 0, -1);
    normale.normalize();
    return d;
  }

  function libererVol() {
    if (!vol) return;
    if (vol.trait) {
      try { scene.remove(vol.trait.mesh); vol.trait.dispose(); } catch (err) { /* déjà libéré */ }
    }
    vol = null;
    if (debug) { try { window.__vol = null; } catch (err) { /* rien */ } }
  }

  // Pli (SPEC_V3 §3.2) : null si l'un des deux mondes n'a pas d'ouverture, ou si un segment est trop court
  function construirePli(f, ea, eb) {
    const ia = ea.instance, ib = eb.instance;
    if (!estFn(ia.finTrait) || !estFn(ib.debutTrait)) return null;
    const Pa = new THREE.Vector3(), na = new THREE.Vector3(), Pb = new THREE.Vector3(), nb = new THREE.Vector3();
    const ps = lirePortail(ea, 'portailSortie', Pa, na);
    const pe = lirePortail(eb, 'portailEntree', Pb, nb);
    if (!ps || !pe) return null;
    const A = pointeMonde(ea, new THREE.Vector3(), 'fin');
    const EA = Pa.clone().addScaledVector(V_HAUT_VOL, -VOL_PLI_HAUT).addScaledVector(na, VOL_PLI_RECUL);
    const SB = Pb.clone().addScaledVector(V_HAUT_VOL, -VOL_PLI_HAUT).addScaledVector(nb, VOL_PLI_RECUL);
    const B = pointeMonde(eb, new THREE.Vector3(), 'debut');
    const lA = A.distanceTo(EA), lB = SB.distanceTo(B);
    if (!(lA >= 1) || !(lB >= 1)) {
      console.warn('[moteur] pli ' + ea.id + ' → ' + eb.id + ' : segment trop court ('
        + lA.toFixed(2) + ' m / ' + lB.toFixed(2) + ' m), pont classique.');
      return null;
    }
    const valide = (x) => (typeof x === 'string' && RE_HEX.test(x.trim()) ? x.trim() : null);
    const accent = valide(pe.accent) || valide(ps.accent) || '#08090D';   // repli : la nuit du studio sombre
    return {
      f, pli: true,
      courbeA: new THREE.LineCurve3(A, EA),
      courbeB: new THREE.LineCurve3(SB, B),
      accent, trait: null, longueur: lA + lB, u: 0, w: 0, s: 0,
    };
  }

  function construireVol(f) {
    const ea = etats[f - 1], eb = etats[f];
    if (!ea || !eb || !ea.instance || !eb.instance) return null;
    const pli = essayer('vol.pli', () => construirePli(f, ea, eb));
    if (pli) return pli;
    // pont classique (repli)
    const A = pointeMonde(ea, new THREE.Vector3(), 'fin'), B = pointeMonde(eb, new THREE.Vector3(), 'debut');
    const L = A.distanceTo(B);
    if (!(L > 1)) return null;
    // pont : part dans le prolongement de la ligne quittée (tangente horizontale à sa fin), monte au-dessus des
    // reliefs, et arrive dans l'axe de la ligne suivante (tangente à son début)
    const dir = B.clone().sub(A); dir.y = 0; dir.normalize();
    const horiz = (v) => { v.y = 0; return v.lengthSq() > 1e-8 ? v.normalize() : v.copy(dir); };
    const tA = horiz(A.clone().sub(pointeMonde(ea, new THREE.Vector3(), 'fin', 0.03)));
    const tB = horiz(pointeMonde(eb, new THREE.Vector3(), 'debut', 0.03).sub(B));
    const hauteur = Math.max(A.y, B.y) + Math.min(45, L * 0.035);
    const P1 = A.clone().addScaledVector(dir.clone().lerp(tA, 0.6).normalize(), L * 0.28); P1.y = hauteur;
    const P2 = B.clone().addScaledVector(dir.clone().lerp(tB, 0.6).normalize(), -L * 0.28); P2.y = hauteur;
    const courbe = new THREE.CubicBezierCurve3(A, P1, P2, B);
    courbe.arcLengthDivisions = 400;
    let trait = null;
    try {
      trait = creerTrait(ctxVol, {
        points: courbe.getSpacedPoints(60), anguleux: false,
        eclair: { niveaux: 2, amplitude: 0.05, segMin: 2, segMax: 3 },          // petit zigzag gardé
        // OMEGA (ligne uniforme) : mêmes réglages que les chapitres ([0,09, 0,22] / 1,4 avant) : l'épaisseur ne
        // saute plus pendant les passages de portail
        rayon: [0.06, 0.15], rayonMinPx: 1.6, etat: 'etincelant', etincelles: true, graine: 31 + f,
      });
      trait.mesh.name = 'vol-pont-' + f;
      trait.setProgression(0);
      scene.add(trait.mesh);
    } catch (err) { signaler('vol.pont', err); return null; }
    return { f, pli: false, courbe, trait, accent: null, longueur: L, u: 0, w: 0, s: 0 };
  }

  // chaque image, après le plan du chapitre : la caméra quitte / traverse / rejoint
  function appliquerVol(e) {
    volActif = false;
    const mq = defilement && defilement.masque;
    const ec = mq ? mq.ecartFrontiere : NaN;
    if (!mq || intro || defilement.enRembobinage || mq.typeProche !== 'vol' || !Number.isFinite(ec) || Math.abs(ec) > VOL_PREP_VH) {
      if (vol && !(mq && mq.frontiere === vol.f && Number.isFinite(ec) && Math.abs(ec) <= VOL_PREP_VH)) libererVol();
      return;
    }
    if (!vol || vol.f !== mq.frontiere) {
      libererVol();
      // on attend que les deux mondes soient prêts (le suivant se construit en avance)
      const ea = etats[mq.frontiere - 1], eb = etats[mq.frontiere];
      if (!ea || !eb || !ea.pret || !eb.pret) return;
      vol = construireVol(mq.frontiere);
      if (!vol) return;
    }
    if (Math.abs(ec) >= VOL_VH) { if (vol.trait) vol.trait.setProgression(0); return; }
    const s = clamp((ec + VOL_VH) / (2 * VOL_VH), 0, 1);
    const v = clamp((s - 0.2) / 0.6, 0, 1);
    const u = v * v * (3 - 2 * v);
    vol.u = u;
    vol.s = s;
    if (vol.pli) {
      // pli : segment A avant la bascule (u < 0,5), segment B après. Palier : tant que l'aplat couvre tout
      // l'écran (|ec| ≤ 1,5 vh), la caméra tient DANS le plan de l'ouverture (fin de A, début de B) ; les
      // poses d'entrée (u = 0) et de sortie (u = 1) sont inchangées.
      const c = u < 0.5 ? vol.courbeA : vol.courbeB;
      const k = u < 0.5 ? clamp(u / U_PALIER_PLI, 0, 1) : clamp((u - (1 - U_PALIER_PLI)) / U_PALIER_PLI, 0, 1);
      c.getPointAt(k, _vP);
      c.getTangentAt(k, _vT);
      _vF.copy(_vP).addScaledVector(V_HAUT_VOL, VOL_PLI_HAUT).addScaledVector(_vT, -VOL_PLI_RECUL);
      _vC.copy(_vF).addScaledVector(_vT, VOL_PLI_AVANCE);
    } else {
      const L = vol.longueur;
      vol.courbe.getPointAt(u, _vP);
      vol.courbe.getTangentAt(u, _vT);
      vol.courbe.getPointAt(Math.min(1, u + VOL_AVANCE / L), _vC);
      _vF.copy(_vP).addScaledVector(V_HAUT_VOL, VOL_HAUT).addScaledVector(_vT, -VOL_RECUL);
    }
    // départ et arrivée : on glisse depuis / vers le plan du chapitre actif (monde)
    const w = Math.min(smoothstep(0, 0.2, s), 1 - smoothstep(0.8, 1, s));
    vol.w = w;
    _vW.copy(poseP).add(e.origine).lerp(_vF, w);
    _vX.copy(poseC).add(e.origine).lerp(_vC, w);
    poseP.copy(_vW).sub(e.origine);
    poseC.copy(_vX).sub(e.origine);
    pose.roulis *= 1 - w;
    // pont classique : la ligne se dessine devant la caméra
    if (vol.trait) vol.trait.setProgression(clamp(u + (VOL_AVANCE * 4) / vol.longueur, 0.02, 1));
    volActif = true;
    if (debug) {
      try { window.__vol = { f: vol.f, pli: !!vol.pli, s, u, L: vol.longueur, w, accent: vol.accent }; } catch (err) { /* rien */ }
    }
  }
  function majVol(dt) {
    if (vol && vol.trait) essayer('vol.update', () => vol.trait.update(temps, dt));
  }

  // OMEGA (04/12) : correction de cadrage de la pointe (voir CADRAGE). Repère de lookAt sans la parallaxe ; la cible
  // de correction est recalculée à chaque image depuis ce repère (aucune boucle), puis amortie (λ 5, 12 en réduit).
  function ecartBorne(v, lo, hi) {
    return v - clamp(v, Math.min(lo, hi), Math.max(lo, hi));
  }
  function cadrerPointe(e, a, aspect, fov, dt, kCoupe, snap) {
    let k = etat.intro != null ? 0 : 1;
    k *= clamp(num(+a.cadrageTrait, 1), 0, 1);
    k *= 1 - clamp(kCoupe, 0, 1);
    k *= 1 - smoothstep(0.3, 0.6, num(+etat.masque, 0));
    let tx = 0, ty = 0;
    const inst = e.instance;
    if (k > 0 && inst && estFn(inst.pointeTrait)) {
      let r = null;
      try { r = inst.pointeTrait(_tipW); } catch (err) { r = null; }
      if (r && versV3(r, _tipW) && finiV3(_tipW)) {
        _tipW.add(e.origine).sub(camPos);
        _fw.subVectors(camCible, camPos);
        _rt.crossVectors(_fw, _upY);
        const lf = _fw.length(), lr = _rt.length();
        if (lf > 1e-6 && lr > 1e-4 * lf) {
          _fw.divideScalar(lf);
          _rt.divideScalar(lr);
          _upc.crossVectors(_rt, _fw);
          const xc = _tipW.dot(_rt), yc = _tipW.dot(_upc), zc = _tipW.dot(_fw);
          k *= smoothstep(CADRAGE.zMin, CADRAGE.zPlein, zc);
          if (k > 0) {
            const tanV = Math.tan((fov * DEG) / 2), tanH = tanV * aspect;
            const ax = Math.atan2(xc, zc), hz = Math.hypot(xc, zc);
            // zone libre : le côté du texte suit le signe brut de decalageCadre (écrit par le chapitre à chaque
            // image, même sous 1,2 de rapport) ; sa présence, |decalageCadre| / 0,10 (fondu entre les stations)
            const dc = num(+a.decalageCadre, 0);
            const wT = clamp(Math.abs(dc) / 0.10, 0, 1);
            const X = CADRAGE.x, Y = CADRAGE.y;
            let x0 = -X, x1 = X, y0 = -Y;
            if (aspect < 1) y0 += (CADRAGE.basPortrait + Y) * wT;
            else if (dc > 0) x0 += (CADRAGE.texteG + X) * wT;
            else if (dc < 0) x1 += (CADRAGE.texteD - X) * wT;
            // aux stations, la préférence s'efface (le cadrage composé du chapitre prime : fenêtre, objet) ; seuls
            // les bords restent impératifs. Elle revient entre les stations, où la ligne mène le regard.
            let wDoux = 1;
            const st = defilement && defilement.stationsLocales ? defilement.stationsLocales[actif] : null;
            if (st) for (let i = 0; i < st.length; i++) wDoux = Math.min(wDoux, smoothstep(0.015, 0.06, Math.abs(etat.p - st[i])));
            const dMax = CADRAGE.douxMax * wDoux;
            // le décalage de cadre (setViewOffset) déplace l'image de +2·decalage en NDC. Ordre réel : lacet autour de
            // l'axe haut de la caméra, puis tangage autour de son axe droit déjà tourné. Après le lacet tx, la pointe
            // est à la profondeur z′ = hz·cos(ax − tx) dans le plan du tangage (élévation el = atan2(yc, z′)) ; après
            // le tangage ty, sa profondeur devient z′·cos(el − ty)/cos(el), ce qui resserre la borne horizontale
            // (facteur c). Deux passes suffisent (couplage faible) ; justes aussi dans les coins.
            const m = CADRAGE.marge, dd = 2 * decalage;
            let c = 1;
            for (let passe = 0; passe < 2; passe++) {
              const thc = tanH * c;
              const txDur = ecartBorne(ax, Math.atan((-X + m - dd) * thc), Math.atan((X - m - dd) * thc));
              const txDoux = ecartBorne(ax, Math.atan((x0 + m - dd) * thc), Math.atan((x1 - m - dd) * thc));
              tx = txDur + clamp(txDoux - txDur, -dMax, dMax);
              const el = Math.atan2(yc, hz * Math.cos(ax - tx));
              const tyDur = ecartBorne(el, Math.atan((-Y + m) * tanV), Math.atan((Y - m) * tanV));
              const tyDoux = ecartBorne(el, Math.atan((y0 + m) * tanV), Math.atan((Y - m) * tanV));
              ty = tyDur + clamp(tyDoux - tyDur, -dMax, dMax);
              c = Math.cos(el - ty) / Math.max(0.05, Math.cos(el));
            }
          }
        }
      }
    }
    tx = clamp(k * tx, -CADRAGE.lacetMax, CADRAGE.lacetMax);
    ty = clamp(k * ty, -CADRAGE.tangageMax, CADRAGE.tangageMax);
    if (snap) { corrLacet = tx; corrTangage = ty; return; }
    const l = reduit ? CADRAGE.lambdaReduit : CADRAGE.lambda;
    corrLacet = damp(corrLacet, tx, l, dt);
    corrTangage = damp(corrTangage, ty, l, dt);
  }

  // ---------------------------------------------------------------- zone libre des stations (OMEGA, 06/12 ; voir ZONE)
  // Bords (px) du bloc de texte de la station k, descendants compris, et son côté ; null si absent ou masqué
  function blocStation(e, k) {
    const sec = document.querySelector('.chapitre[data-chapitre="' + e.id + '"]');
    if (!sec) return null;
    let b = sec.querySelector('.bloc[data-k="' + k + '"]');
    if (!b) { const tous = sec.querySelectorAll('.bloc'); if (tous.length === 1) b = tous[0]; }
    if (!b) return null;
    const r = b.getBoundingClientRect();
    // bloc vide (display:none) : son côté compte toujours (sens du décalage), pas ses bords
    if (!(r.width > 0)) return { g: NaN, d: NaN, droite: b.dataset.cote === 'droite', vide: true };
    let g = r.left, d = r.right;
    for (const c of b.querySelectorAll('*')) {
      const q = c.getBoundingClientRect();
      if (q.width > 0 && q.height > 0) { g = Math.min(g, q.left); d = Math.max(d, q.right); }
    }
    return { g, d, droite: b.dataset.cote === 'droite' };
  }

  // Nœuds [p, s, dd] du chapitre e pour l'écran courant : neutres aux bornes de meta.contenu et aux stations sans sujet
  function calculerZone(e, cle) {
    const W = largeur, H = hauteur, aspect = W / H;
    const meta = e.meta || {};
    const c = Array.isArray(meta.contenu) ? meta.contenu : [0, 1];
    const pts = [[num(+c[0], 0), 1, 0]];
    const parK = [];                       // [s, dd] par station calculée (null : sujet écrasé, sans valeur gardée)
    let dbg = null;
    const suj = meta.sujetsStations;
    const st = defilement && defilement.stationsLocales ? defilement.stationsLocales[e.i] : null;
    if (Array.isArray(suj) && Array.isArray(st) && e.plans && e.groupe && aspect >= ZONE.aspectMin) {
      e.groupe.updateMatrixWorld(true);
      const rail = document.getElementById('rail');
      const rr = rail ? rail.getBoundingClientRect() : null;
      const bord = Math.max(ZONE.bordPx, ZONE.bord * W), marge = Math.max(ZONE.margeTextePx, ZONE.margeTexte * W);
      // côté droit : le rail des chapitres et, à sa gauche, le nom du monde actif (≈ 100 px, « Vidéo & chaîne »)
      let droiteEcran = W - bord;
      if (rr && rr.width > 0 && rr.left > W * 0.6) {
        droiteEcran = Math.min(droiteEcran, rr.left - ZONE.bordPx);
        const nom = rail.querySelector('li[data-i="' + e.i + '"] .rail-nom');
        const rn = nom ? nom.getBoundingClientRect() : null;
        if (rn && rn.width > 0 && rn.left > W * 0.6) droiteEcran = Math.min(droiteEcran, rn.left - ZONE.bordPx);
      }
      const dBase = Math.abs(num(+meta.decalageCadre, 0.10));
      const ancien = e.zone && e.zone.cle === cle && Array.isArray(e.zone.parK) ? e.zone.parK : null;
      const inst = e.instance;
      for (let k = 0; k < st.length; k++) {
        const noms = suj[k];
        let s = 1, dd = 0;
        if (Array.isArray(noms) && noms.length) {
          const bloc = blocStation(e, k);
          const droite = !!(bloc && bloc.droite);
          const d0 = droite ? -dBase : dBase;
          echantillonner(e.plans, st[k], _zp);
          _zo.copy(_zp.position).add(e.origine);
          _zf.copy(_zp.cible).add(e.origine).sub(_zo);
          _zr.crossVectors(_zf, _upY);
          const lf = _zf.length(), lr = _zr.length();
          if (lf > 1e-6 && lr > 1e-4 * lf) {
            _zf.divideScalar(lf);
            _zr.divideScalar(lr);
            const tanH = Math.tan((_zp.fov * DEG) / 2) * aspect;
            let xa = Infinity, xb = -Infinity, ecrase = false;
            for (const nom of noms) {
              const o = e.groupe.getObjectByName(nom);
              if (!o) continue;
              o.traverse((m) => {
                if (!m.isMesh || !m.geometry) return;
                if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
                const bb = m.geometry.boundingBox;
                if (!bb || !Number.isFinite(bb.min.x)) return;
                // instances : la matrice est lue dans instanceMatrix (les lots d'instancierUniques n'ont pas getMatrixAt)
                const im = m.instanceMatrix && m.instanceMatrix.array;
                const n = im ? Math.min(num(+m.count, im.length / 16), im.length / 16, 256) : 1;
                let vues = 0;
                for (let i = 0; i < n; i++) {
                  if (im) { _zi.fromArray(im, i * 16); _zm.multiplyMatrices(m.matrixWorld, _zi); }
                  else _zm.copy(m.matrixWorld);
                  // sujet encore écrasé (apparition à l'échelle 1e-4, instance cachée) : ses bords ne valent rien
                  if (!(_zm.getMaxScaleOnAxis() > 0.01)) continue;
                  vues++;
                  for (let q = 0; q < 8; q++) {
                    _zv.set(q & 1 ? bb.max.x : bb.min.x, q & 2 ? bb.max.y : bb.min.y, q & 4 ? bb.max.z : bb.min.z)
                      .applyMatrix4(_zm).sub(_zo);
                    const zc = _zv.dot(_zf);
                    if (zc < 0.3) continue;
                    const f = 0.5 + d0 + _zv.dot(_zr) / (zc * tanH) / 2;
                    if (f < xa) xa = f;
                    if (f > xb) xb = f;
                  }
                }
                if (n > 0 && vues === 0) ecrase = true;
              });
            }
            const gOk = !!bloc && bloc.g === bloc.g, dOk = !!bloc && bloc.d === bloc.d;
            const z0 = (!droite && dOk ? bloc.d + marge : bord) / W;
            const z1 = (droite && gOk ? Math.min(bloc.g - marge, droiteEcran) : droiteEcran) / W;
            // pointe de la ligne à cette station : donnée par le chapitre (pointeTraitA, ligne allumée, connue avant
            // tout passage), sinon relevée au passage (voir zoneA). Elle doit rester dans l'image : au-delà du bord
            // impératif de cadrerPointe, la caméra tournerait et pousserait le sujet hors de la zone
            let ft = NaN, pt = null;
            if (inst && estFn(inst.pointeTraitA)) {
              try { if (inst.pointeTraitA(st[k], _zt) && finiV3(_zt)) pt = _zt.add(e.origine); } catch (err) { pt = null; }
            }
            if (!pt && e.zonePointes && e.zonePointes[k]) pt = e.zonePointes[k];
            if (pt) {
              _zv.copy(pt).sub(_zo);
              const zc = _zv.dot(_zf);
              if (zc > CADRAGE.zPlein) ft = 0.5 + d0 + _zv.dot(_zr) / (zc * tanH) / 2;
            }
            if (ecrase) {
              // sujet pas encore en place (frise repliée…) : la valeur précédente de la station, sinon neutre
              const v = ancien && ancien[k];
              if (v) { s = v[0]; dd = v[1]; }
            } else if (xb > xa && z1 > z0) {
              // fractions de largeur : NDC ±ZONE.pointe/2 → 0,5 ± ZONE.pointe/4 ; bord impératif de cadrerPointe
              const cx = 0.5 + d0, t0 = 0.5 - ZONE.pointe / 4, t1 = 0.5 + ZONE.pointe / 4;
              const h0 = 0.5 - (CADRAGE.x - CADRAGE.marge) / 2, h1 = 0.5 + (CADRAGE.x - CADRAGE.marge) / 2;
              // le plus grand s (≤ 1) pour lequel un décalage place le sujet dans la zone, avec le plus petit décalage.
              // Pointe hors du bord impératif : cadrerPointe tournera la caméra, l'image glissera d'environ sh ; on
              // le laisse faire si le sujet reste dans la zone (cadrage d'origine gardé là où il tenait déjà),
              // sinon la pointe est ramenée dans l'image par le décalage lui-même
              let trouve = false;
              for (let si = 1; si >= ZONE.sMin - 1e-9; si -= 0.01) {
                const a1 = cx + (xa - cx) * si, b1 = cx + (xb - cx) * si;
                const lo = z0 - a1, hi = z1 - b1;
                if (lo > hi) continue;
                let d = clamp(0, lo, hi);
                if (ft === ft) {
                  const f1 = cx + (ft - cx) * si;
                  const sh = clamp(f1 + d, h0, h1) - (f1 + d);
                  if (sh !== 0 && !(a1 + d + sh >= z0 - 1e-6 && b1 + d + sh <= z1 + 1e-6)) {
                    const lo2 = Math.max(lo, t0 - f1), hi2 = Math.min(hi, t1 - f1);
                    if (lo2 > hi2) continue;
                    d = clamp(0, lo2, hi2);
                  }
                }
                s = si; dd = d; trouve = true; break;
              }
              if (!trouve) {
                // trop large même à sMin : la pointe d'abord, puis le côté du texte ; le sujet déborde côté écran
                s = ZONE.sMin;
                const a1 = cx + (xa - cx) * s, b1 = cx + (xb - cx) * s;
                let lo = droite ? -Infinity : z0 - a1, hi = droite ? z1 - b1 : Infinity;
                if (ft === ft) {
                  const f1 = cx + (ft - cx) * s, loT = t0 - f1, hiT = t1 - f1;
                  if (Math.max(lo, loT) <= Math.min(hi, hiT)) { lo = Math.max(lo, loT); hi = Math.min(hi, hiT); }
                  else { lo = loT; hi = hiT; }
                }
                dd = clamp(0, lo, hi);
              }
              dd = clamp(dd, -ZONE.ddMax, ZONE.ddMax);
            }
            parK[k] = ecrase ? (ancien && ancien[k]) || null : [s, dd];
            if (debug) (dbg || (dbg = []))[k] = [xa, xb, ft, z0, z1, _zp.fov, d0, ecrase ? 1 : 0].map((v) => +(+v).toFixed(3));
          }
        }
        if (st[k] > pts[pts.length - 1][0]) pts.push([st[k], s, dd]);
      }
    }
    const fin = num(+c[1], 1);
    if (fin > pts[pts.length - 1][0]) pts.push([fin, 1, 0]);
    const n = e.zone && e.zone.cle === cle ? e.zone.n + 1 : 0;
    e.zone = { cle, pts, t: 0, n, dbg, parK };
  }

  // Écrit zoneCible (s) et zoneDd pour le chapitre e à la progression p
  function zoneA(e, p, dt) {
    const cle = e.i + ':' + largeur + 'x' + hauteur;
    // chapitre sans pointeTraitA : pointe de la ligne relevée au passage d'une station à sujet (sa place ne dépend
    // que de la progression), hors masque et immobile (pas pendant l'allumage) ; une fois, puis seulement si elle
    // a bougé de plus de 5 cm ; le calcul est alors refait (au plus 4 fois par s)
    let pointeNeuve = false;
    const st = defilement && defilement.stationsLocales ? defilement.stationsLocales[e.i] : null;
    const suj = e.meta && e.meta.sujetsStations;
    const inst = e.instance;
    if (Array.isArray(st) && Array.isArray(suj) && inst && !estFn(inst.pointeTraitA) && estFn(inst.pointeTrait) &&
      num(+etat.masque, 0) <= 0.05) {
      for (let k = 0; k < st.length; k++) {
        if (!suj[k] || Math.abs(p - st[k]) > ZONE.releve) continue;
        let ok = false;
        try { ok = !!inst.pointeTrait(_zt) && finiV3(_zt); } catch (err) { ok = false; }
        if (!ok) break;
        _zt.add(e.origine);
        const prec = e.zonePointePrec || (e.zonePointePrec = new THREE.Vector3(Infinity, 0, 0));
        const immobile = prec.distanceToSquared(_zt) < 1e-4;          // < 1 cm depuis l'image précédente
        prec.copy(_zt);
        if (!immobile) break;
        if (!e.zonePointes) e.zonePointes = [];
        const pr = e.zonePointes[k];
        if (!pr) { e.zonePointes[k] = _zt.clone(); pointeNeuve = true; }
        else if (pr.distanceToSquared(_zt) > 0.0025) { pr.copy(_zt); pointeNeuve = true; }
        break;
      }
    }
    if (pointeNeuve && e.zone) e.zone.pointe = true;
    const refaire = !e.zone || e.zone.cle !== cle || (e.zone.pointe && e.zone.t > 0.25) ||
      (e.zone.t += dt) > (e.zone.n < 2 ? 0.6 : ZONE.periode);
    if (refaire) {
      // jamais d'exception dans l'image : en cas d'échec, nœuds neutres (cadrage d'origine), signalé une fois
      try { calculerZone(e, cle); } catch (err) {
        if (!e.zoneErreur) { e.zoneErreur = true; console.warn('[moteur] zone libre : calcul impossible, cadrage d’origine.', err); }
        e.zone = { cle, pts: [], t: 0, n: e.zone && e.zone.cle === cle ? e.zone.n + 1 : 0 };
      }
    }
    const P = e.zone.pts;
    zoneCible = 1; zoneDd = 0;
    if (P.length < 2 || p <= P[0][0] || p >= P[P.length - 1][0]) return;
    for (let i = 0; i < P.length - 1; i++) {
      if (p <= P[i + 1][0]) {
        const t = smoothstep(P[i][0], P[i + 1][0], p);
        zoneCible = P[i][1] + (P[i + 1][1] - P[i][1]) * t;
        zoneDd = P[i][2] + (P[i + 1][2] - P[i][2]) * t;
        return;
      }
    }
  }

  function appliquerCamera(e, dt) {
    const a = ambianceDe(e);
    // 1. monde ; 2. lissage léger (λ = 12)
    _w.copy(pose.position).add(e.origine);
    _x.copy(pose.cible).add(e.origine);
    const snapCam = camSnap || _w.distanceToSquared(camPos) > 2500;
    let kDirect = 0;
    if (snapCam) {
      camPos.copy(_w); camCible.copy(_x); camFov = pose.fov; camRoulis = pose.roulis;
      camPrec.copy(_w);
      camSnap = false;
    } else {
      dampV3(camPos, _w, 12, dt);
      dampV3(camCible, _x, 12, dt);
      camFov = damp(camFov, pose.fov, 12, dt);
      camRoulis = damp(camRoulis, pose.roulis, 12, dt);
      // pli : au voisinage de l'ouverture, la caméra suit la pose sans retard (la pose dépend déjà de G,
      // lui-même lissé) : elle est bien DANS le plan de la feuille à l'image de la bascule (SPEC_V3 §9.1, 5).
      // Rattrapage progressif (s 0,22 → 0,38, puis 0,62 → 0,78) : aucun à-coup visible.
      kDirect = volActif && vol && vol.pli ? smoothstep(0.22, 0.38, vol.s) * (1 - smoothstep(0.62, 0.78, vol.s)) : 0;
      if (kDirect > 0) {
        camPos.lerp(_w, kDirect);
        camCible.lerp(_x, kDirect);
      }
    }
    if (dt > 0) vitesseCam = damp(vitesseCam, camPos.distanceTo(camPrec) / dt, 6, dt);
    camPrec.copy(camPos);

    // 3. parallaxe au pointeur : ressort critique (raideur 16), ±2,5° en lacet, ±1,5° en tangage
    const amp = num(+a.parallaxe, 1) * (reduit ? 1 / 3 : 1) * (intro ? 0.4 : 1);
    let cx = souris.x, cy = souris.y;
    if (!dansFenetre || (typePointeur === 'touch' && performance.now() - dernierMouvement > 2500)) { cx = 0; cy = 0; }
    ressort(parX, cx, 16, 1, dt);
    ressort(parY, cy, 16, 1, dt);
    const lacet = -parX.x * 2.5 * DEG * amp;
    const tangage = parY.x * 1.5 * DEG * amp;

    // 4. respiration : 0,015 m à 0,3 Hz ; 5. secousse d'un éclair proche (eclairs.js)
    if (!reduit) {
      const w = temps * Math.PI * 2 * 0.3;
      respir.set(
        Math.sin(w) * 0.6 + Math.sin(w * 0.53 + 1.7) * 0.4,
        Math.sin(w * 0.81 + 0.4) * 0.6 + Math.sin(w * 1.37 + 2.1) * 0.4,
        Math.sin(w * 0.67 + 3.3) * 0.5,
      ).multiplyScalar(0.015);
    } else respir.set(0, 0, 0);
    camera.position.copy(camPos).add(respir);
    let gigue = 0;
    if (!reduit) {
      const s = eclairs.secousse;
      if (s && s.isVector3) { camera.position.add(s); gigue = s.x * 0.05; }
    }

    // 7. compensation du portrait ; 8. décalage de cadre (pousse le sujet vers la droite, libère le bloc de titre ;
    //    annulé pendant une traversée : l'ouverture reste centrée, SPEC_V3 §3.4). Calculés avant l'orientation :
    //    la correction de cadrage lit le champ et le décalage réels.
    const aspect = largeur / hauteur;
    camera.aspect = aspect;
    let fov = camFov;
    if (aspect < 1) fov = Math.min(60, 2 * Math.atan(Math.tan((fov * DEG) / 2) * Math.sqrt(1.6 / aspect)) / DEG);
    const wVol = volActif && vol ? num(vol.w, 0) : 0;
    // 8 bis. OMEGA (06/12) : zone libre des stations (voir ZONE) : champ élargi et décalage ajouté, au même lissage
    zoneCible = 1; zoneDd = 0;
    if (aspect >= ZONE.aspectMin && etat.intro == null) {
      zoneA(e, etat.p, dt);
      zoneCible = 1 - (1 - zoneCible) * (1 - wVol);      // zoneDd : coupé avec dCible ci-dessous
    }
    zoneS = snapDecalage ? zoneCible : damp(zoneS, zoneCible, 6, dt);
    if (zoneS < 0.999) fov = 2 * Math.atan(Math.tan((fov * DEG) / 2) / zoneS) / DEG;
    camera.fov = fov;
    let dCible = aspect >= 1.2 ? num(+a.decalageCadre, num(e.meta.decalageCadre, 0.10)) + zoneDd : 0;
    dCible *= 1 - wVol;
    decalage = snapDecalage ? dCible : damp(decalage, dCible, 6, dt);
    snapDecalage = false;

    // 9. OMEGA (04/12) : la pointe de la ligne jaune reste dans la zone libre (lacet et tangage ajoutés à la parallaxe)
    cadrerPointe(e, a, aspect, fov, dt, Math.max(wVol, kDirect), snapCam);
    camera.up.set(0, 1, 0);
    camera.lookAt(camCible);
    const lacetT = lacet - corrLacet, tangageT = tangage + corrTangage;
    if (lacetT) camera.rotateY(lacetT);
    if (tangageT) camera.rotateX(tangageT);
    // 6. roulis
    if (camRoulis + gigue) camera.rotateZ(camRoulis + gigue);

    if (Math.abs(decalage) > 1e-4) camera.setViewOffset(largeur, hauteur, -decalage * largeur, 0, largeur, hauteur);
    else if (camera.view && camera.view.enabled) camera.clearViewOffset();
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  // Pose brute (sans lissage ni parallaxe) : mini-test et première image
  function placerCameraBrute(e) {
    camera.position.copy(pose.position).add(e.origine);
    _x.copy(pose.cible).add(e.origine);
    camera.up.set(0, 1, 0);
    camera.lookAt(_x);
    camera.fov = pose.fov;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  // ---------------------------------------------------------------- chapitres : modules, construction, compilation
  function fusionnerMeta(i, m) {
    const d = META_DEFAUT[i];
    const r = Object.assign({}, d, m && typeof m === 'object' ? m : {});
    r.id = d.id;
    r.index = i;
    if (typeof r.lettre !== 'string') r.lettre = d.lettre;
    if (typeof r.numero !== 'string' || !r.numero) r.numero = d.numero;
    // accent et fond : ceux de la table du moteur font foi pour les masques ; un module peut les préciser
    if (typeof r.accent !== 'string' || !RE_HEX.test(r.accent.trim())) r.accent = d.accent;
    if (typeof r.fond !== 'string' || !RE_HEX.test(r.fond.trim())) r.fond = d.fond;
    const h = Number(r.hauteurVh);
    r.hauteurVh = Number.isFinite(h) && h >= 20 ? h : d.hauteurVh;
    if (!(estFn(r.stations) || Array.isArray(r.stations))) r.stations = d.stations;
    if (!Array.isArray(r.contenu) || r.contenu.length < 2) r.contenu = d.contenu.slice();
    if (r.raccord !== null && typeof r.raccord !== 'string') r.raccord = d.raccord;
    r.decalageCadre = num(+r.decalageCadre, d.decalageCadre);
    return r;
  }

  async function importer(chemin, facultatif) {
    try {
      return await import(new URL(chemin, import.meta.url).href);
    } catch (e) {
      if (facultatif) console.warn('[moteur] module facultatif « ' + chemin + ' » absent : repli neutre.', e);
      else console.error('[moteur] module « ' + chemin + ' » indisponible : repli.', e);
      return null;
    }
  }

  async function chargerModuleChapitre(e) {
    try {
      const m = await import(new URL('./chapitres/' + e.id + '.js', import.meta.url).href);
      if (!m || !estFn(m.creer)) throw new Error('export « creer » manquant');
      e.module = m;
      e.meta = fusionnerMeta(e.i, m.meta);
    } catch (err) {
      e.module = null;
      e.meta = fusionnerMeta(e.i, null);
      // fichier absent (lot pas encore livré : TypeError de chargement) → simple avertissement ;
      // module présent mais cassé (SyntaxError, export manquant…) → erreur
      const absent = !!err && err.name === 'TypeError' && /fetch|import|module/i.test(String(err.message || ''));
      console[absent ? 'warn' : 'error']('[moteur] chapitre « ' + e.id + ' » non chargé : un bouchon le remplace.', err);
    }
  }

  function nettoyerTraces(e) {
    for (const id of e.ancres) appelUI('retirerAncre', id);
    e.ancres.clear();
    e.interactifs.clear();
    e.listeObjets = [];
  }

  // Budget de programmes (§10.5) : un même matériau gravé posé sur un maillage simple ET sur un
  // InstancedMesh (pierre, gravure, métal noirci…) coûtait deux programmes (define USE_INSTANCING).
  // Les maillages simples MeshStandard/Physical sont donc dessinés comme une instance unique, de
  // matrice identité : instanceMatrix × p est exact en flottant. Mesuré au pixel (même image, avec
  // et sans) : écarts ≤ 1/255, sauf à Δ (arêtes de l'arche, ≤ 8/255 sur 0,4 % des pixels : le
  // sommet est calculé par un autre programme, gl_Position n'est pas « invariant »). Rien d'autre ne bouge : prototype Mesh conservé (lancer de rayons, clone, boîtes englobantes
  // lues sur la géométrie), et dispose() libère le tampon d'instance comme un InstancedMesh.
  // Ombres : le MeshDepthMaterial partagé de three ne change de programme qu'en passant d'un
  // maillage simple à un InstancedMesh, et prend alors le côté (side) du moment : selon l'ordre de
  // dessin, 2 à 4 variantes. Les lanceurs d'ombre en ShaderMaterial (figure encre) passent donc aussi
  // en instance unique, si leur vertex suit <project_vertex> sans toucher à instanceMatrix.
  const IDENTITE_INSTANCE = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  function disposeInstanceUnique() { this.dispatchEvent({ type: 'dispose' }); return this; }
  function instanceSure(m, ombre) {
    if (!m) return false;
    if (m.isMeshStandardMaterial) return true;                       // Standard et Physical
    if (!ombre || !m.isShaderMaterial || m.isRawShaderMaterial) return false;
    if (m.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) return false;   // injection inconnue
    const vs = typeof m.vertexShader === 'string' ? m.vertexShader : '';
    return vs.includes('#include <project_vertex>') && !/instanceMatrix|USE_INSTANCING|gl_InstanceID/.test(vs);
  }
  function instancierUniques(racine) {
    racine.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.isBatchedMesh) return;
      if (o.userData && o.userData.sansInstance) return;
      const m = o.material;
      const liste = Array.isArray(m) ? m : [m];
      if (!liste.length || !liste.every((x) => instanceSure(x, !!o.castShadow))) return;
      const g = o.geometry;
      if (!g || !g.isBufferGeometry || g.isInstancedBufferGeometry) return;
      if (g.morphAttributes && Object.keys(g.morphAttributes).length) return;
      o.isInstancedMesh = true;
      o.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(IDENTITE_INSTANCE), 16);
      o.instanceColor = null;
      o.count = 1;
      o.dispose = disposeInstanceUnique;
    });
  }

  // Construit un chapitre (creer), le place, prépare ses plans ; compile si demandé
  function construireChapitre(e, o = {}) {
    if (e.pret) return Promise.resolve();
    if (e.promesse) return e.promesse;
    e.promesse = (async () => {
      enConstruction = e.i;
      const ctx = ctxDe(e);
      let inst = null;
      if (e.module && estFn(e.module.creer)) {
        try {
          inst = await e.module.creer(ctx);
          if (!inst || typeof inst !== 'object') throw new Error('creer() n’a rien renvoyé');
        } catch (err) {
          console.error('[moteur] chapitre « ' + e.id + ' » : échec de creer(), bouchon utilisé.', err);
          nettoyerTraces(e);
          inst = null;
        }
      }
      if (!inst) {
        e.bouchon = true;
        inst = await creerBouchon(ctx, e.meta);
      }
      let groupe = inst.groupe;
      if (!groupe || !groupe.isObject3D) {
        console.error('[moteur] chapitre « ' + e.id + ' » : « groupe » manquant, groupe vide utilisé.');
        groupe = new THREE.Group();
      }
      if (!groupe.name) groupe.name = 'chapitre-' + e.id;
      groupe.position.copy(e.origine);
      groupe.visible = false;
      scene.add(groupe);
      e.groupe = groupe;
      essayer(e.id + '.instancierUniques', () => instancierUniques(groupe));
      e.plans = preparerPlans(inst.plans) || preparerPlans(e.module && e.module.plans);
      e.plansPortrait = preparerPlans(inst.plansPortrait) || preparerPlans(e.module && e.module.plansPortrait);
      e.plansIntro = Array.isArray(inst.intro) ? preparerPlans(inst.intro) : null;
      if (!e.plans && !estFn(inst.camera) && !(e.module && estFn(e.module.camera))) e.plans = preparerPlans(PLANS_DEFAUT);
      e.instance = inst;
      e.veille = false;
      e.cles = null;
      if (o.compiler !== false) await prechaufferChapitre(e);
      e.pret = true;
      noterCompile(e);
    })().catch((err) => {
      console.error('[moteur] chapitre « ' + e.id + ' » : construction impossible, groupe vide utilisé.', err);
      // repli ultime : un groupe vide, pour ne jamais rester bloqué sous le masque
      try {
        if (e.instance && estFn(e.instance.dispose)) essayer(e.id + '.dispose', () => e.instance.dispose());
        if (e.groupe && e.groupe.parent) e.groupe.parent.remove(e.groupe);
        nettoyerTraces(e);
        const g = new THREE.Group();
        g.name = 'chapitre-vide-' + e.id;
        g.position.copy(e.origine);
        g.visible = false;
        scene.add(g);
        e.groupe = g;
        e.instance = { groupe: g, ambiance: {}, bouchon: true };
        e.bouchon = true;
        e.plans = preparerPlans(PLANS_DEFAUT);
        e.plansPortrait = null;
        e.plansIntro = null;
        e.pret = true;
      } catch (err2) {
        e.echec = true;
      }
    }).finally(() => {
      e.promesse = null;
      if (enConstruction === e.i) enConstruction = -1;
    });
    return e.promesse;
  }

  // Compilation (compileAsync dans la configuration réelle du rendu), puis image d'échauffement
  // dans une petite cible : géométries, textures et programmes d'ombre sont prêts avant la 1re apparition.
  async function prechaufferChapitre(e) {
    const g = e.groupe;
    if (!g) return;
    const caches = [];
    const visAvant = g.visible;
    g.traverse((o) => { if (o !== g && !o.visible) { caches.push(o); o.visible = true; } });
    g.visible = true;
    let promesse = null;
    try { promesse = post.compiler(g, camera, scene); }
    catch (err) { signaler('compilation ' + e.id, err); }
    finally {
      for (const o of caches) o.visible = false;
      g.visible = visAvant;
    }
    if (promesse) {
      suivreCompilation(promesse);
      await avecDelai(promesse, 8000);
    }
    await ceder();
    rechauffer(e);
  }

  function rechauffer(e) {
    const g = e.groupe;
    if (!g) return;
    const caches = [], cull = [], autres = [];
    for (const x of etats) if (x.groupe && x.groupe !== g && x.groupe.visible) { autres.push(x.groupe); x.groupe.visible = false; }
    g.traverse((o) => {
      if (o !== g && !o.visible) { caches.push(o); o.visible = true; }
      if ((o.isMesh || o.isPoints || o.isLine || o.isSprite) && o.frustumCulled) { cull.push(o); o.frustumCulled = false; }
    });
    const visAvant = g.visible;
    g.visible = true;
    const avant = renderer.getRenderTarget();
    try {
      if (!rtMini) rtMini = new THREE.WebGLRenderTarget(16, 16, { depthBuffer: true });
      renderer.setRenderTarget(rtMini);
      if (renderer.shadowMap.enabled) renderer.shadowMap.needsUpdate = true;
      renderer.render(scene, camera);
    } catch (err) {
      signaler('échauffement ' + e.id, err);
    } finally {
      renderer.setRenderTarget(avant);
      for (const o of caches) o.visible = false;
      for (const o of cull) o.frustumCulled = true;
      g.visible = visAvant;
      for (const x of autres) x.visible = true;
    }
  }

  // Basse : les chapitres éloignés sont libérés (dispose) et reconstruits à la demande (§7.1)
  function liberer(e) {
    if (!e.instance || e.i === actif || e.promesse || e.reveil) return;
    const inst = e.instance;
    const g = e.groupe;
    e.instance = null;
    e.groupe = null;
    e.pret = false;
    // tampons GPU des InstancedMesh (instanceMatrix, instanceColor) : un second dispose est sans effet
    if (g && estFn(g.traverse)) {
      try { g.traverse((o) => { if (o.isInstancedMesh) { try { o.dispose(); } catch (err) { /* rien */ } } }); } catch (err) { /* rien */ }
    }
    // matériaux relevés avant le dispose du chapitre : filet si celui-ci en oublie (programmes rendus)
    const matsGroupe = g && estFn(g.traverse) ? materiauxDe(g, new Set()) : null;
    if (g && g.parent) g.parent.remove(g);
    if (estFn(inst.dispose)) essayer(e.id + '.dispose', () => inst.dispose());
    if (matsGroupe) aRendre.push(matsGroupe);         // rendus par gererVeille, hors compilation
    e.veille = false;
    e.cles = null;
    nettoyerTraces(e);
  }
  function gererMemoire(i) {
    for (const e of etats) if (Math.abs(e.i - i) >= 2 && e.pret && e.i !== attente) liberer(e);
  }

  // ---------------------------------------------------------------- veille des programmes (§6.12)
  // Plafond : 32 programmes de shader pour tout le site. Un seul chapitre est visible à la fois (la
  // coupe se fait sous masque) : un chapitre construit mais hors de portée rend ses programmes au GPU
  // (material.dispose() : three détruit un programme dès qu'aucun matériau ne s'en sert ; objets,
  // géométries, textures et uniforms restent en place, rien n'est reconstruit). Il est recompilé en
  // tâche de fond (compileAsync, KHR_parallel_shader_compile) dès qu'on s'en approche : au-delà de la
  // station extrême vers sa frontière, pendant un saut ou un rembobinage qui le vise, ou s'il est
  // demandé. Les voisins de l'actif restent éveillés tant que le total estimé tient dans le budget.
  // Si la recompilation n'est pas finie à la coupe, le masque noir attend (comme une construction).
  // Les programmes partagés (pierre, Trait d'or, silhouettes…) ne bougent pas : l'actif les garde.
  const BUDGET_PROGRAMMES = 32;
  const DELAI_VEILLE = 3;           // s hors de portée avant la mise en veille (pas de va-et-vient)
  const MARGE_APPROCHE = 0.04;      // fraction du chapitre au-delà de la station extrême
  let tVeille = 0;
  // compileAsync en cours (three relit currentProgram de chaque matériau jusqu'à la fin) : aucun
  // dispose() de matériau pendant ce temps, les rendus attendent dans aRendre
  let compilations = 0;
  const aRendre = [];
  // compté jusqu'à la vraie fin du compileAsync (plafond de 20 s si la promesse ne se résout jamais)
  function suivreCompilation(promesse) {
    compilations++;
    let fini = false;
    const finir = () => { if (!fini) { fini = true; compilations--; } };
    Promise.resolve(promesse).then(finir, finir);
    setTimeout(finir, 20000);
  }

  // Matériaux d'un sous-graphe (les matériaux d'ombre maison, customDepthMaterial, restent hors veille)
  function materiauxDe(racine, liste) {
    racine.traverse((o) => {
      const m = o.material;
      if (Array.isArray(m)) { for (const x of m) if (x && x.isMaterial) liste.add(x); }
      else if (m && m.isMaterial) liste.add(m);
    });
    return liste;
  }
  // Matériaux encore dessinés ailleurs (chapitres éveillés ou en cours de compilation, services,
  // objets hors chapitres) : un matériau partagé ne doit jamais être rendu pendant un compileAsync
  function materiauxProteges(sauf) {
    const proteges = new Set();
    for (const enfant of scene.children) {
      if (enfant === sauf) continue;
      const x = etats.find((s) => s.groupe === enfant);
      if (x && x.veille && !x.reveil) continue;
      materiauxDe(enfant, proteges);
    }
    return proteges;
  }
  // Rend les programmes : dispose() des matériaux déjà compilés et non protégés
  function rendreProgrammes(liste, sauf) {
    const proteges = materiauxProteges(sauf);
    const props = renderer.properties;
    let n = 0;
    for (const m of liste) {
      if (proteges.has(m)) continue;
      const pr = props.get(m);
      if (!pr || !pr.programs) continue;            // jamais compilé (ou déjà rendu)
      try { m.dispose(); n++; } catch (err) { /* rien */ }
    }
    return n;
  }
  // Clés des programmes qu'utilise un chapitre (variantes comprises) : estimation du budget
  function clesProgrammes(e) {
    const cles = new Set();
    if (!e.groupe) return cles;
    const props = renderer.properties;
    for (const m of materiauxDe(e.groupe, new Set())) {
      const pr = props.get(m);
      if (pr && pr.programs) for (const k of pr.programs.keys()) cles.add(k);
    }
    return cles;
  }
  function noterCompile(e) {
    e.tVoulu = temps;
    try { e.cles = clesProgrammes(e); } catch (err) { e.cles = null; }
  }
  // Programmes vivants si seuls ces chapitres étaient éveillés (services et passes compris)
  function estimerProgrammes(liste) {
    const deChapitres = new Set();
    for (const x of etats) if (x.cles) for (const k of x.cles) deChapitres.add(k);
    const union = new Set();
    for (const p of renderer.info.programs || []) if (!deChapitres.has(p.cacheKey)) union.add(p.cacheKey);
    for (const x of liste) if (x.cles) for (const k of x.cles) union.add(k);
    return union.size;
  }

  function endormir(e) {
    if (!e.groupe || !e.pret || e.i === actif || e.veille || e.reveil || e.promesse) return;
    if (!e.cles || !e.cles.size) noterCompile(e);
    rendreProgrammes(materiauxDe(e.groupe, new Set()), e.groupe);
    e.veille = true;
  }

  // Recompilation dans la configuration réelle du rendu (post.compiler), sans image d'échauffement :
  // textures et géométries sont restées sur le GPU, l'ombre se compile à la frappe suivante
  function reveiller(e) {
    if (e.reveil) return e.reveil;
    if (!e.veille || !e.groupe) return Promise.resolve();
    if (qa) qa.geler(0.6);
    e.reveil = (async () => {
      const g = e.groupe;
      const caches = [];
      const visAvant = g.visible;
      let promesse = null;
      try {
        g.traverse((o) => { if (o !== g && !o.visible) { caches.push(o); o.visible = true; } });
        g.visible = true;
        promesse = post.compiler(g, camera, scene);
      } catch (err) {
        signaler('réveil ' + e.id, err);
      } finally {
        for (const o of caches) o.visible = false;
        g.visible = visAvant;
      }
      // plafond court : au pire, le premier rendu termine l'édition des liens
      if (promesse) {
        suivreCompilation(promesse);
        await avecDelai(promesse, 1500);
      }
      if (e.groupe === g) { e.veille = false; noterCompile(e); }
    })().catch((err) => {
      signaler('réveil ' + e.id, err);
      e.veille = false;
    }).finally(() => { e.reveil = null; });
    return e.reveil;
  }

  // Chapitres voulus éveillés : actif, attendu, demandé, en construction, cible d'un saut ou d'un
  // rembobinage, voisin dont on approche la frontière (position brute de la page, en avance sur G)
  function chapitresVoulus() {
    const v = new Set();
    for (const i of [actif, attente, demande, enConstruction]) if (i >= 0) v.add(i);
    if (!defilement) return v;
    const c = defilement.cible;
    if (Number.isFinite(c)) v.add(clamp(Math.floor(c + 1e-9), 0, N - 1));
    if (defilement.enRembobinage) v.add(0);
    if (actif >= 0) {
      const st = (defilement.stationsLocales && defilement.stationsLocales[actif]) || [0];
      const loc = defilement.Gbrut - actif;
      if (actif + 1 < N && loc > Math.min(0.92, st[st.length - 1] + MARGE_APPROCHE)) v.add(actif + 1);
      if (actif > 0 && loc < Math.max(0.08, st[0] - MARGE_APPROCHE)) v.add(actif - 1);
    }
    return v;
  }

  function gererVeille(dt) {
    tVeille += dt;
    if (tVeille < 0.25 || !construit) return;
    tVeille = 0;
    const voulus = chapitresVoulus();
    const garder = new Set();
    for (const i of voulus) {
      const e = etats[i];
      if (!e || !e.pret) continue;
      garder.add(i);
      if (e.veille) reveiller(e);
    }
    // l'actif peut compiler une variante en cours de route : ses clés sont relevées à nouveau
    const eA = actif >= 0 ? etats[actif] : null;
    if (eA && eA.pret && !eA.veille && !eA.reveil) noterCompile(eA);
    // voisins gardés (ou réveillés d'avance) tant que l'estimation tient dans le budget
    if (eA) {
      for (const j of [actif + 1, actif - 1]) {
        const e = etats[j];
        if (!e || !e.pret || garder.has(j) || !e.cles || !e.cles.size) continue;
        const essai = [];
        for (const i of garder) essai.push(etats[i]);
        essai.push(e);
        if (estimerProgrammes(essai) > BUDGET_PROGRAMMES) continue;
        garder.add(j);
        if (e.veille) reveiller(e);
      }
    }
    if (compilations > 0) return;
    // matériaux des chapitres libérés (basse) que leur dispose() aurait oubliés
    while (aRendre.length) { const l = aRendre.pop(); essayer('programmes', () => rendreProgrammes(l, null)); }
    // au-dessus du budget (juste après une coupe ou un saut), l'ancien chapitre s'endort sans attendre
    const delai = (renderer.info.programs || []).length > BUDGET_PROGRAMMES ? 0.5 : DELAI_VEILLE;
    for (const e of etats) {
      if (!e.pret || e.promesse) continue;
      if (garder.has(e.i)) { e.tVoulu = temps; continue; }
      if (!e.veille && !e.reveil && temps - e.tVoulu > delai) essayer(e.id + '.veille', () => endormir(e));
    }
  }

  // Construction en tâche de fond (§6.8.4) : demandé > actif ± 1 > ordre des chapitres
  function prochainAConstruire() {
    const ok = (i) => enPlage(i) && !etats[i].pret && !etats[i].promesse && !etats[i].echec;
    if (attente >= 0 && ok(attente)) return attente;
    if (demande >= 0 && ok(demande)) return demande;
    if (intro || !demarre) return -1;
    if (ok(actif + 1)) return actif + 1;
    if (qualite === 'basse') return ok(actif - 1) ? actif - 1 : -1;
    for (let i = 0; i < N; i++) if (ok(i)) return i;
    return -1;
  }
  async function boucleFond() {
    if (fondEnCours || !construit) return;
    fondEnCours = true;
    try {
      for (;;) {
        const i = prochainAConstruire();
        if (i < 0) break;
        const urgent = i === attente || i === demande;
        modeCeder = urgent ? 'urgent' : 'fond';
        if (!urgent) await cederVraiment();
        await construireChapitre(etats[i]);
        if (demande === i) demande = -1;
        if (qa) qa.geler(1);
      }
    } catch (err) {
      signaler('construction en tâche de fond', err);
    } finally {
      fondEnCours = false;
      modeCeder = 'fond';
    }
  }
  const demanderFond = () => { if (construit) boucleFond(); };

  // ---------------------------------------------------------------- changement de chapitre (§6.5) et masques
  // continu : changement de monde en plein vol (aucune coupe) : ambiance qui glisse, caméra qui ne saute pas.
  // Au pli (SPEC_V3 §3.4), continu est faux : sous l'aplat plein écran, l'ambiance (brouillard, fond, post,
  // lumières) est posée d'un coup et la caméra saute dans le plan de l'ouverture d'arrivée.
  function activerChapitre(i, sens, continu) {
    const e = etats[i];
    for (const x of etats) if (x.groupe && x !== e) x.groupe.visible = false;
    e.groupe.visible = true;
    actif = i;
    etat.qualite = qualite;
    appliquerAmbiance(e, !continu);
    activationEnCours = i;
    if (estFn(e.instance.activer)) essayer(e.id + '.activer', () => e.instance.activer(sens));
    activationEnCours = -1;
    if (!continu) {
      camSnap = true;
      snapDecalage = true;
    }
  }

  function basculer(nouveau, raison) {
    const ancien = actif;
    const eA = ancien >= 0 ? etats[ancien] : null;
    const eN = etats[nouveau];
    const sens = ancien < 0 || nouveau > ancien ? 1 : -1;
    finirSurvol();
    geste = null;
    // 1. groupes ; 2. ambiance ; 3. desactiver puis activer
    // traversée entre deux mondes : aucune coupe. Pont classique : ambiance qui glisse ; pli : ambiance et
    // caméra posées d'un coup sous l'aplat d'accent (SPEC_V3 §3.4).
    const continu = raison === 'frontiere' && defilement.masque.typeProche === 'vol' && volActif;
    const pli = continu && !!vol && !!vol.pli;
    if (eA && eA.groupe) eA.groupe.visible = false;
    activerChapitre(nouveau, sens, continu && !pli);
    if (eA && eA.instance && estFn(eA.instance.desactiver)) essayer(eA.id + '.desactiver', () => eA.instance.desactiver());
    // la coupe se fait sous une image pleine (maintien bref, même si le geste est très rapide) ; v3 : le
    // « noir » prend la couleur du masque (fond du chapitre, ou accent d'un saut), jamais noir
    if (raison !== 'rembobinage' && !continu) {
      const mq = defilement.masque;
      maintienCoupe = 1;
      typeCoupe = raison === 'saut' ? 'noir' : (mq.typeFrontiere || mq.type || 'noir');
      if (typeCoupe === 'vol') typeCoupe = 'noir';        // traversée impossible (monde pas prêt) : coupe brève, couleur du fond
    }
    // pli : la couverture d'accent tient encore ~0,3 s (geste rapide), puis s'ouvre
    if (pli) { maintienPortail = 1; couleurPortail = vol.accent; }
    // éclair d'arrivée (§3.6) : une fois par traversée vers l'avant, et à chaque arrivée d'un saut cliqué
    if ((pli && sens > 0) || raison === 'saut') frappePortail = { t: temps, chapitre: nouveau };
    // 4. bus ; 5. interface ; 6. son
    emettre('chapitre', { index: nouveau, id: eN.id, sens });
    appelUI('chapitre', nouveau, sens);
    sonJouer('whoosh', { gain: 0.6 });
    if (qa) qa.geler(1.2);
    if (qualite === 'basse') gererMemoire(nouveau);
    demanderFond();
  }

  function gererChapitres() {
    const cible = defilement.index;
    if (cible === actif) { attente = -1; return; }
    const e = etats[cible];
    if (e.pret && e.instance && (e.veille || e.reveil)) {
      // programmes en veille : recompilés sous le masque noir (au rembobinage, on passe sans s'arrêter)
      if (defilement.enRembobinage && cible !== 0) return;
      reveiller(e);
      if (attente !== cible) { attente = cible; tAttente = temps; }
      return;
    }
    if (e.pret && e.instance) {
      attente = -1;
      const raison = defilement.enRembobinage ? 'rembobinage' : (defilement.masque.type === 'noir' ? 'saut' : 'frontiere');
      basculer(cible, raison);
      return;
    }
    // pendant le rembobinage, on ne s'arrête pas sur un chapitre absent (sauf le hub, la destination)
    if (defilement.enRembobinage && cible !== 0) return;
    if (attente !== cible) { attente = cible; tAttente = temps; }
    demande = cible;
    if (!e.promesse && !e.echec) demanderFond();
  }

  const elCharge = document.createElement('div');
  elCharge.className = 'moteur-chargement';
  elCharge.setAttribute('role', 'status');
  elCharge.setAttribute('aria-live', 'polite');
  elCharge.append(document.createElement('span'), document.createElement('i'));
  elCharge.firstChild.textContent = 'CHARGEMENT';
  document.body.appendChild(elCharge);
  let chargeVisible = false;

  // Fond (META) d'un index, borné : couleur des voiles de coupe et de chargement
  const fondDe = (i) => META_DEFAUT[clamp(Math.round(+i || 0), 0, N - 1)].fond;
  const accentDe = (i) => META_DEFAUT[clamp(Math.round(+i || 0), 0, N - 1)].accent;   // (sombre : plus lu par les masques, gardé)

  function calculerMasque(dt) {
    const mq = defilement.masque;
    let type = mq.type;
    let m = mq.m;
    let apres;
    // traversée : masque « portail » seulement au pli, piloté par la position de défilement (pas par la caméra
    // amortie) ; plein à |ec| ≤ 1,5 vh. Pont classique : jamais de masque.
    if (type === 'vol') {
      if (volActif && vol && vol.pli && Number.isFinite(mq.ecartFrontiere)) {
        type = 'portail';
        m = 1 - smoothstep(PLI_PLATEAU_VH, 7, Math.abs(mq.ecartFrontiere));
        apres = actif >= mq.frontiere;
      } else { type = null; m = 0; }
    }
    // maintien après la bascule (λ = 7, ~0,3 s) : un geste rapide ne montre jamais le saut de 1 000 m.
    // Côté arrivée (vers l'avant) : l'accent s'ouvre en rectangle ; au retour (côté monde quitté, actif
    // avant la frontière) : l'aplat s'efface simplement pendant que la caméra recule (SPEC_V3 §3.8).
    maintienPortail = maintienPortail > 0.001 ? damp(maintienPortail, 0, 7, dt) : 0;
    if (maintienPortail > m) {
      m = maintienPortail;
      type = 'portail';
      apres = !(Number.isFinite(mq.frontiere) && mq.frontiere >= 0) || actif >= mq.frontiere;
    }
    if (type && type !== 'noir' && type !== 'rembobinage' && type !== 'portail') apres = actif >= mq.frontiere;
    maintienCoupe = maintienCoupe > 0.001 ? damp(maintienCoupe, 0, 22, dt) : 0;
    if (maintienCoupe > m) { m = maintienCoupe; type = typeCoupe; apres = true; }
    if (attente >= 0) chargementM = 1;
    else chargementM = chargementM > 0.001 ? damp(chargementM, 0, 9, dt) : 0;
    if (chargementM > m) { type = 'noir'; m = chargementM; apres = undefined; }
    // couleur du masque (SPEC_V3 §3.4, 5) : accent du portail ; fond de la destination d'un saut cliqué ;
    // sinon fond du chapitre (coupes et chargements : nuit #08090D ou couleur du monde)
    // OMEGA (sombre) : un saut prend le FOND de la destination, plus son accent. Dans les mondes de couleur les
    // deux sont égaux ; pour l'accueil et Contact (accent #FFFFFF), le fondu passe par la nuit au lieu d'un
    // écran blanc plein (aucun flash clair plein écran en mode sombre).
    let couleur;
    if (type === 'portail') couleur = (vol && vol.pli && vol.accent) || couleurPortail || fondDe(actif);
    else if (temps - tSaut < 4 && couleurSaut) couleur = couleurSaut;
    else if (type === 'noir' && defilement.enSaut && Number.isFinite(defilement.cible)) couleur = fondDe(Math.floor(defilement.cible + 1e-9));
    else couleur = fondDe(attente >= 0 ? attente : (actif >= 0 ? actif : depart));
    essayer('post.setCouleurMasque', () => { if (estFn(post.setCouleurMasque)) post.setCouleurMasque(couleur); });
    essayer('post.setMasque', () => post.setMasque(m > 0.0005 ? type : null, m, apres));
    etat.masque = m;
    const voir = attente >= 0 && temps - tAttente > 0.15;
    if (voir !== chargeVisible) {
      chargeVisible = voir;
      if (voir) elCharge.setAttribute('data-visible', ''); else elCharge.removeAttribute('data-visible');
    }
  }

  // Éclair d'arrivée (SPEC_V3 §3.4, 7 et §3.6) : sur le point d'impact LOCAL du monde d'arrivée
  // (impactEclair), sinon 16 m devant la caméra, 1 m au-dessus du sol du chapitre. Rien en mouvement réduit
  // ni en « effets atténués » (photosensibilité, §3.9). frapper() module lui-même le bloom et l'exposition :
  // pas de post.eclair en plus.
  function frapperPortail(e) {
    if (reduit || eclairsAttenues || eclairs.attenue) return;
    const inst = e && e.instance;
    let ok = false;
    if (inst && estFn(inst.impactEclair)) {
      const r = essayer(e.id + '.impactEclair', () => inst.impactEclair(_p));
      if (r && versV3(r, _p) && finiV3(_p)) { _p.add(e.origine); ok = true; }
    }
    if (!ok) {
      camera.getWorldDirection(_d);
      _d.y = 0;
      if (_d.lengthSq() < 1e-6) _d.set(0, 0, -1);
      _d.normalize();
      _p.copy(camera.position).addScaledVector(_d, 16);
      _p.y = e.origine.y + 1.0;
    }
    essayer('eclairs.frapper', () => eclairs.frapper({ point: _p, proche: true }));
  }

  // ---------------------------------------------------------------- intro (§2.2 ; SPEC_V3 §2.8 : 2,4 s, sans orage)
  const tChapitreDe = (mode, t) => (mode === 'courte' ? Math.min(DUREE_INTRO, 2.0 + 1.5 * t)
    : mode === 'reduite' ? DUREE_INTRO : Math.min(DUREE_INTRO, t));

  const surInterruption = () => interrompreIntro();
  function lancerIntro(mode, cb) {
    const duree = mode === 'courte' ? 1.2 : mode === 'reduite' ? 0.6 : DUREE_INTRO;
    intro = { mode, duree, tReel: 0, vitesse: 1, tChapitre: tChapitreDe(mode, 0), rapide: false, cb: cb || {} };
    tDebutIntro = performance.now();
    if (defilement) defilement.bloquer(true);
    window.addEventListener('wheel', surInterruption, { passive: true });
    window.addEventListener('keydown', surInterruption);
    window.addEventListener('touchmove', surInterruption, { passive: true });
    window.addEventListener('pointerdown', surInterruption, { passive: true });
  }
  // Molette, clic, touche ou glisser : état final en 0,4 s
  function interrompreIntro() {
    if (!intro || intro.rapide) return;
    if (performance.now() - tDebutIntro < 300) return;     // le clic d'entrée ne compte pas
    intro.rapide = true;
    intro.vitesse = Math.max(1, (intro.duree - intro.tReel) / 0.4);
  }
  function majIntro(dt) {
    if (!intro) return;
    const i = intro;
    i.tReel = Math.min(i.duree, i.tReel + dt * i.vitesse);
    i.tChapitre = tChapitreDe(i.mode, i.tReel);
    // v3 : ni lueurs dans les nuages ni impact (SPEC_V3 §6.2) ; l'intro est un simple travelling du chapitre
    appelUI('intro', i.tReel, i.duree);
    if (estFn(i.cb.surIntro)) essayer('surIntro', () => i.cb.surIntro(i.tReel, i.duree, i.rapide));
    if (i.tReel >= i.duree - 1e-6) finirIntro();
  }
  function finirIntro() {
    const i = intro;
    intro = null;
    window.removeEventListener('wheel', surInterruption, { passive: true });
    window.removeEventListener('keydown', surInterruption);
    window.removeEventListener('touchmove', surInterruption, { passive: true });
    window.removeEventListener('pointerdown', surInterruption, { passive: true });
    if (defilement) defilement.bloquer(false);
    emettre('intro:fin', {});
    if (i && estFn(i.cb.surFin)) essayer('surFin', () => i.cb.surFin());
    demanderFond();
  }

  // ---------------------------------------------------------------- son, chaque image
  function majSon(e) {
    if (!son) return;
    let prox = proxChapitre;
    if (!proxFournie) {
      prox = 0;
      const inst = e.instance;
      let ok = false;
      if (estFn(inst.pointeTrait)) {
        const r = essayer(e.id + '.pointeTrait', () => inst.pointeTrait(_q));
        if (r && versV3(r, _q)) { _q.add(e.origine); ok = true; }
      } else {
        const a = ambianceDe(e);
        if (Array.isArray(a.or)) {
          for (let k = 0; k < 2; k++) if (a.or[k] && a.or[k].suitTrait) { _q.copy(rig.or[k].position); ok = true; break; }
        }
      }
      if (ok) prox = 1 - smoothstep(4, 45, camera.position.distanceTo(_q));
    }
    if (estFn(son.setProximiteTrait)) essayer('son.setProximiteTrait', () => son.setProximiteTrait(prox));
    if (estFn(son.setVitesseCamera)) essayer('son.setVitesseCamera', () => son.setVitesseCamera(clamp(vitesseCam / 18, 0, 1)));
  }

  // ---------------------------------------------------------------- une image (§6.8.1)
  function image(dt) {
    if (debug) renderer.info.reset();
    temps += dt;
    majIntro(dt);
    // 1. défilement ; 2. changement de chapitre
    defilement.update(dt);
    gererChapitres();
    essayer('veille', () => gererVeille(dt));
    calculerMasque(dt);
    const e = actif >= 0 ? etats[actif] : null;
    if (!e || !e.instance || !e.groupe) { essayer('post.rendre', () => post.rendre(dt)); return; }
    const G = defilement.G;
    const p = clamp(G - actif, 0, 1);
    majPointeur(dt, e);
    etat.t = temps;
    etat.dt = dt;
    etat.p = p;
    etat.pBrut = clamp(defilement.Gbrut - actif, 0, 1);
    etat.vitesse = defilement.vitesse;
    etat.intro = intro ? intro.tChapitre : apercuIntro;
    etat.flash = eclairs.flash || 0;
    etat.ficheOuverte = ficheOuverte;
    etat.qualite = qualite;
    proxFournie = false;
    // 3. chapitre
    if (estFn(e.instance.update)) essayer(e.id + '.update', () => e.instance.update(etat));
    majAmbianceVive(e, dt);
    // 4. caméra
    calculerPose(e, p, etat.intro);
    appliquerVol(e);
    appliquerCamera(e, dt);
    majVol(dt);
    // éclair d'arrivée : tiré dès que le masque passe sous 0,6 (il est vu), abandonné après 2,5 s ou si
    // le visiteur a déjà quitté le monde d'arrivée
    if (frappePortail) {
      if (actif !== frappePortail.chapitre || temps - frappePortail.t > 2.5) frappePortail = null;
      else if (etat.masque < 0.6) { frappePortail = null; frapperPortail(e); }
    }
    // 5. services partagés (la lune suit la caméra, direction vivante)
    majLune(e, dt);
    essayer('eclairs.update', () => eclairs.update(dt));
    essayer('meteo.update', () => meteo.update(temps, dt, camera));
    essayer('ciel.update', () => ciel.update(temps, camera));
    // 6. uniforms partagés
    U.uTemps.value = temps;
    U.uSourisNdc.value.set(souris.x, souris.y);
    U.uSourisVitesse.value = Math.hypot(souris.vx, souris.vy);
    majCamera(camera, hauteurPhys);
    // 7. son
    majSon(e);
    // 8. interface
    infosFleche.dt = dt;
    appelUI('progression', actif, p, G, infosFleche);
    appelUI('majAncres', camera, largeur, hauteur);
    // 9. rendu
    essayer('post.rendre', () => post.rendre(dt));
  }

  function boucle(maintenant) {
    rafId = requestAnimationFrame(boucle);
    if (enPause || perdu) { tPrec = maintenant; return; }
    const debut = performance.now();
    let dtBrut = (maintenant - tPrec) / 1000;
    tPrec = maintenant;
    if (!(dtBrut >= 0)) dtBrut = 0;
    let dt = Math.min(dtBrut, 0.05);
    if (reprise) { reprise = false; dt = 0; dtBrut = 0; }
    try { image(dt); } catch (err) { signaler('image', err); }
    const travail = performance.now() - debut;
    if (qa && !intro) qa.echantillon(dtBrut, travail);
    if (panneau) panneau.maj(maintenant, dtBrut, travail);
  }
  function lancerBoucle() {
    if (enBoucle) return;
    enBoucle = true;
    tPrec = performance.now();
    rafId = requestAnimationFrame(boucle);
  }

  // ---------------------------------------------------------------- taille, onglet, contexte
  function redimensionner(force) {
    const w = Math.max(1, window.innerWidth || 1), h = Math.max(1, window.innerHeight || 1);
    // mobile : la barre d'adresse (moins de 15 % de hauteur, même largeur) est ignorée
    if (!force && tactile && w === largeur && Math.abs(h - hauteur) / hauteur < 0.15) return;
    if (!force && w === largeur && h === hauteur) return;
    largeur = w;
    hauteur = h;
    hauteurPhys = Math.floor(h * dpr);
    if (post) essayer('post.setTaille', () => post.setTaille(w, h, dpr));
    else { renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); }
    majResolution(Math.floor(w * dpr), hauteurPhys);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (qa) qa.geler(0.8);
  }
  let rafTaille = 0;
  const surTaille = () => {
    if (rafTaille) return;
    rafTaille = requestAnimationFrame(() => { rafTaille = 0; redimensionner(false); });
  };
  const surVisibilite = () => {
    if (document.hidden) enPause = true;
    else { enPause = false; reprise = true; if (qa) qa.geler(1); }
  };
  const surContextePerdu = (ev) => { ev.preventDefault(); perdu = true; console.warn('[moteur] contexte WebGL perdu'); };
  const surContexteRetrouve = () => { console.warn('[moteur] contexte WebGL retrouvé : rechargement'); location.reload(); };

  // ---------------------------------------------------------------- qualité adaptative (§7.2)
  function appliquerDegradation(et) {
    essayer('post.setDegradation', () => post.setDegradation({ sansCA: !et.ca, bloomQuart: !!et.bloomQuart, sansHachures: !et.hachures }));
    const f = et.pluieMoitie ? 0.5 : 1;
    if (estFn(meteo.setDensite)) essayer('meteo.setDensite', () => meteo.setDensite(f));
    else if (estFn(meteo.setFraction)) essayer('meteo.setFraction', () => meteo.setFraction(f));
    if (Math.abs(et.dpr - dpr) > 0.005) { dpr = et.dpr; redimensionner(true); }
  }

  // ---------------------------------------------------------------- services partagés
  function creerServices() {
    const cree = (mod, nom, repli) => {
      if (mod && estFn(mod[nom])) {
        try { const s = mod[nom](ctxServices); if (s) return s; } catch (err) { console.error('[moteur] ' + nom + ' : échec, repli.', err); }
      }
      return repli();
    };
    ciel = cree(modules.ciel, 'creerCiel', cielVide);
    eclairs = cree(modules.eclairs, 'creerEclairs', eclairsVides);
    meteo = cree(modules.meteo, 'creerMeteo', meteoVide);
    if (estFn(eclairs.setAttenue)) essayer('eclairs.setAttenue', () => eclairs.setAttenue(eclairsAttenues));
  }
  function recreerCielEtMeteo() {
    essayer('ciel.dispose', () => ciel.dispose());
    essayer('meteo.dispose', () => meteo.dispose());
    const cree = (mod, nom, repli) => {
      if (mod && estFn(mod[nom])) { try { const s = mod[nom](ctxServices); if (s) return s; } catch (err) { console.error('[moteur] ' + nom, err); } }
      return repli();
    };
    ciel = cree(modules.ciel, 'creerCiel', cielVide);
    meteo = cree(modules.meteo, 'creerMeteo', meteoVide);
  }

  // ---------------------------------------------------------------- mini-test de la fin du loader (§7.1)
  async function miniTest() {
    const e = etats[actif];
    if (!e || !e.instance) return NaN;
    const rt = new THREE.WebGLRenderTarget(640, 360, { depthBuffer: true });
    const px = new Uint8Array(4);
    const vue = camera.view && camera.view.enabled ? Object.assign({}, camera.view) : null;
    const aspectAvant = camera.aspect;
    camera.clearViewOffset();
    camera.aspect = 640 / 360;
    calculerPose(e, 0, null);
    placerCameraBrute(e);
    let total = 0, n = 0;
    try {
      for (let k = 0; k < 33; k++) {
        const t0 = performance.now();
        renderer.setRenderTarget(rt);
        renderer.render(scene, camera);
        renderer.readRenderTargetPixels(rt, 0, 0, 1, 1, px);
        const ms = performance.now() - t0;
        if (k >= 3 || ms > 250) { total += ms; n++; }
        if (ms > 250) break;                               // nettement trop lent : inutile d'insister
        if (k % 8 === 7) await cederVraiment();
      }
    } catch (err) {
      signaler('mini-test', err);
    } finally {
      renderer.setRenderTarget(null);
      rt.dispose();
      camera.aspect = aspectAvant;
      if (vue) camera.setViewOffset(vue.fullWidth, vue.fullHeight, vue.offsetX, vue.offsetY, vue.width, vue.height);
      camera.updateProjectionMatrix();
      camSnap = true;
    }
    return n ? total / n : NaN;
  }

  // L'onglet est-il vraiment affiché ? Un onglet d'arrière-plan, une fenêtre recouverte ou un volet
  // masqué gèlent rAF (sans toujours lever document.hidden) et ralentissent le GPU : un mini-test
  // mesuré là concluait « basse » à tort, pour toute la visite. Vrai si l'onglet est visible et que
  // rAF bat : 3 rappels en 0,5 s (4 i/s au moins, une machine lente mais affichée passe).
  function sonderAffichage(delai = 500) {
    return new Promise((ok) => {
      if (document.hidden) { ok(false); return; }
      let n = 0, fini = false;
      const fin = (v) => { if (!fini) { fini = true; ok(v); } };
      const tic = () => {
        if (fini) return;
        if (++n >= 3) { fin(!document.hidden); return; }
        requestAnimationFrame(tic);
      };
      requestAnimationFrame(tic);
      setTimeout(() => fin(false), delai);
    });
  }

  // Attend l'affichage : visibilitychange, sinon nouveau sondage toutes les 1,5 s (un volet ou une
  // fenêtre recouverte ne préviennent pas). Faux si le plafond (ms) expire avant.
  async function attendreAffichage(plafond = Infinity) {
    const t0 = performance.now();
    for (;;) {
      if (await sonderAffichage()) return true;
      if (performance.now() - t0 >= plafond) return false;
      await new Promise((ok) => {
        let id = 0;
        const fin = () => { document.removeEventListener('visibilitychange', fin); clearTimeout(id); ok(); };
        id = setTimeout(fin, 1500);
        document.addEventListener('visibilitychange', fin);
      });
    }
  }

  // Mini-test mesuré seulement onglet affiché. Mesure écartée (et refaite au prochain affichage) si
  // l'onglet a été masqué pendant la mesure ou si rAF est gelé juste après. Un verdict « basse » est
  // confirmé par une seconde mesure (meilleure des deux) : un pic isolé ne coûte plus la visite.
  async function miniTestFiable(plafond = Infinity) {
    for (let essai = 0; essai < 6; essai++) {
      if (!(await attendreAffichage(plafond))) return NaN;
      let masque = false;
      const surMasque = () => { if (document.hidden) masque = true; };
      document.addEventListener('visibilitychange', surMasque);
      let ms = NaN;
      try {
        ms = await miniTest();
        if (!masque && verdictMiniTest(ms, qualite).basculerBasse) {
          await attendre(250);
          if (await sonderAffichage()) ms = Math.min(ms, await miniTest());
        }
      } finally {
        document.removeEventListener('visibilitychange', surMasque);
      }
      if (!masque && (await sonderAffichage())) return ms;
      console.info('[moteur] mini-test écarté : onglet masqué pendant la mesure, nouvelle mesure à l’affichage');
    }
    return NaN;
  }

  // ---------------------------------------------------------------- panneau ?debug (§6.8.5)
  let infoScene = { calls: 0, triangles: 0 };
  function brancherInfoScene() {
    const rp = post && post.passes && post.passes.rendu;
    if (!rp || rp.__moteurInfo) return;
    const rendreOrigine = rp.render.bind(rp);
    rp.render = function (...args) {
      rendreOrigine(...args);
      infoScene.calls = renderer.info.render.calls;
      infoScene.triangles = renderer.info.render.triangles;
    };
    rp.__moteurInfo = true;
  }

  function creerPanneau() {
    const el = document.createElement('div');
    el.className = 'moteur-debug';
    el.setAttribute('aria-hidden', 'true');
    const ligne = (k, lib) => `<div class="l"><b>${lib}</b><span data-k="${k}">—</span></div>`;
    el.innerHTML = '<div class="t"><span>MOTEUR · DEBUG</span><span>D</span></div>'
      + ligne('fps', 'I/S') + ligne('calls', 'APPELS') + ligne('tri', 'TRIANGLES') + ligne('prog', 'PROGRAMMES')
      + ligne('palier', 'PALIER') + ligne('g', 'G · p') + ligne('ch', 'CHAPITRE') + ligne('lum', 'LUMINANCE')
      + '<div class="lum"><s></s><u></u></div>'
      + '<div class="ch" data-k="etats"></div>'
      + '<div class="b"><button type="button" data-a="prec">◀</button><button type="button" data-a="suiv">▶</button>'
      + '<button type="button" data-a="eclair">ÉCLAIR</button><button type="button" data-a="q">PALIER</button></div>';
    document.body.appendChild(el);
    const champ = {};
    el.querySelectorAll('[data-k]').forEach((n) => { champ[n.getAttribute('data-k')] = n; });
    const repere = el.querySelector('.lum u');
    const lettres = IDS.map((id, i) => {
      const s = document.createElement('span');
      s.textContent = META_DEFAUT[i].numero;
      s.title = id;
      champ.etats.appendChild(s);
      return s;
    });
    el.addEventListener('click', (ev) => {
      const b = ev.target && ev.target.closest ? ev.target.closest('[data-a]') : null;
      if (!b || !defilement) return;
      const a = b.getAttribute('data-a');
      if (a === 'prec') defilement.stationSuivante(-1);
      else if (a === 'suiv') defilement.stationSuivante(1);
      else if (a === 'eclair') {
        camera.getWorldDirection(_d);
        _p.copy(camera.position).addScaledVector(_d, 90);
        _p.y = etats[Math.max(0, actif)].origine.y;
        essayer('eclairs.frapper', () => eclairs.frapper({ point: _p }));
      } else if (a === 'q') {
        const u = new URL(location.href);
        u.searchParams.set('q', qualite === 'haute' ? 'basse' : 'haute');
        if (actif >= 0) u.searchParams.set('c', IDS[actif]);
        location.href = u.href;
      }
    });
    let visible = true;
    const surTouche = (ev) => {
      if ((ev.key !== 'd' && ev.key !== 'D') || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      const t = ev.target;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      visible = !visible;
      el.hidden = !visible;
    };
    window.addEventListener('keydown', surTouche);
    if (estFn(post.activerMesure)) post.activerMesure(true);
    brancherInfoScene();

    let images = 0, sommeMs = 0, sommeTravail = 0, tFenetre = performance.now(), prochaine = 0;
    const k = (x) => (x >= 1000 ? (x / 1000).toFixed(x >= 1e5 ? 0 : 1) + ' k' : String(x));
    return {
      maj(maintenant, dtBrut, travail) {
        images++;
        sommeMs += dtBrut * 1000;
        sommeTravail += travail;
        if (!visible || maintenant < prochaine) return;
        prochaine = maintenant + 250;
        const duree = (maintenant - tFenetre) / 1000;
        if (duree <= 0) return;
        const fps = images / duree;
        champ.fps.textContent = `${fps.toFixed(0).padStart(3)}  ${(sommeMs / images).toFixed(1)} ms · CPU ${(sommeTravail / images).toFixed(1)} ms`;
        champ.fps.className = fps < 45 ? 'alerte' : '';
        images = 0; sommeMs = 0; sommeTravail = 0; tFenetre = maintenant;
        const info = renderer.info;
        champ.calls.textContent = `scène ${infoScene.calls || '—'} · total ${info.render.calls}`;
        champ.tri.textContent = `scène ${k(infoScene.triangles || 0)} · total ${k(info.render.triangles)}`;
        const np = info.programs ? info.programs.length : 0;
        champ.prog.textContent = `${np} / 32`;
        champ.prog.className = np > 32 ? 'alerte' : '';
        const crans = qa ? qa.etat.niveau : 0;
        champ.palier.textContent = `${qualite} · DPR ${dpr.toFixed(2)} · crans ${crans}`;
        champ.g.textContent = defilement ? `${defilement.G.toFixed(3)} · ${etat.p.toFixed(3)}` : '—';
        const mq = post && post.masque ? post.masque : null;
        const id = actif >= 0 ? IDS[actif] : '—';
        champ.ch.textContent = `${actif >= 0 ? META_DEFAUT[actif].numero : ''} ${id}${etats[Math.max(0, actif)].bouchon ? ' (bouchon)' : ''} · masque ${mq && mq.m > 0.001 ? mq.m.toFixed(2) : '—'}`;
        // OMEGA (sombre) : plus de cible unique. Accueil et Contact (nuit #08090D) : luminance moyenne attendue
        // entre 0,02 et 0,35 ; les mondes de couleur suivent leur fond (bleu clair de Depth Blitz ≈ 0,7).
        // Alerte au-delà de 0,35 la nuit, de 0,90 ailleurs (voile clair ou bloom qui délave l'image).
        const lum = post && Number.isFinite(post.luminance) ? post.luminance : 0;
        const nuit = actif < 0 || META_DEFAUT[actif].fond === '#08090D';
        champ.lum.textContent = `${lum.toFixed(3)}  (${nuit ? 'cible 0,02–0,35' : 'max 0,90'})`;
        champ.lum.className = lum > 0 && (lum > 0.90 || (nuit && lum > 0.35)) ? 'alerte' : '';
        repere.style.left = (clamp(lum, 0, 1) * 100).toFixed(1) + '%';
        lettres.forEach((s, i) => {
          const x = etats[i];
          s.className = (x.pret ? (x.bouchon ? 'bouchon' : (x.veille ? 'veille' : 'pret')) : (x.promesse ? 'cours' : '')) + (i === actif ? ' actif' : '');
        });
      },
      dispose() { window.removeEventListener('keydown', surTouche); el.remove(); },
    };
  }

  // ---------------------------------------------------------------- suivi de progression (loader)
  function creerSuivi(cb) {
    let base = 0, poids = 0, sous = 0, dernier = -1;
    const envoyer = (force) => {
      const f = clamp(base + poids * sous, 0, 1);
      if (!force && f <= dernier + 0.0005) return;
      dernier = f;
      try { if (estFn(cb)) cb(f); } catch (e) { /* rien */ }
    };
    return {
      etape(w) { base += poids * sous; poids = w; sous = 0; envoyer(false); },
      avancer(s) { sous = clamp(Math.max(sous, s), 0, 1); envoyer(false); },
      reculer(f) { base = Math.max(0, base + poids * sous - f); poids = 0; sous = 0; dernier = -1; envoyer(true); },
      fin() { base = 1; poids = 0; sous = 0; envoyer(true); },
    };
  }

  // Construit une liste de chapitres avec des poids de progression ; les ceder() font avancer la barre
  async function construireLot(liste, suivi, poids) {
    for (let k = 0; k < liste.length; k++) {
      const e = etats[liste[k]];
      suivi.etape(poids[k] || 0.05);
      const n0 = compteurCeder;
      surCeder = (n) => suivi.avancer(0.95 * (1 - Math.exp(-(n - n0) / 24)));
      await construireChapitre(e, { compiler: false });
      surCeder = null;
      suivi.avancer(1);
    }
  }

  async function compilerLot(liste, suivi, poids) {
    suivi.etape(poids);
    // services partagés (ciel, pluie, éclairs) : groupes des chapitres masqués
    const vis = etats.map((x) => (x.groupe ? x.groupe.visible : false));
    for (const x of etats) if (x.groupe) x.groupe.visible = false;
    try {
      const pServices = post.compiler(scene, camera, scene);
      suivreCompilation(pServices);
      await avecDelai(pServices, 8000);
    } catch (err) { signaler('compilation des services', err); }
    etats.forEach((x, i) => { if (x.groupe) x.groupe.visible = vis[i]; });
    suivi.avancer(0.2);
    for (let k = 0; k < liste.length; k++) {
      const e = etats[liste[k]];
      if (e.instance && e.groupe) await prechaufferChapitre(e);
      e.pret = !!e.instance;
      if (e.pret) noterCompile(e);
      suivi.avancer(0.2 + 0.7 * ((k + 1) / liste.length));
    }
  }

  function chapitresDuLoader() {
    const l = [depart];
    if (seul < 0 && depart + 1 < N) l.push(depart + 1);
    return l;
  }

  function rendrePremiereImage() {
    apercuIntro = modeIntroPrevu !== 'aucune' && actif === 0 ? tChapitreDe(modeIntroPrevu, 0) : null;
    try { image(0); } catch (err) { signaler('première image', err); }
    apercuIntro = null;
  }

  async function passerEnBasse(suivi) {
    console.info('[moteur] mini-test lent : passage au palier basse, reconstruction de ' + chapitresDuLoader().map((i) => IDS[i]).join(' et '));
    if (actif >= 0 && etats[actif].instance && estFn(etats[actif].instance.desactiver)) {
      essayer(IDS[actif] + '.desactiver', () => etats[actif].instance.desactiver());
    }
    actif = -1;
    for (const e of etats) liberer(e);
    qualite = 'basse';
    etat.qualite = qualite;
    renderer.shadowMap.enabled = false;
    rig.eclair.castShadow = false;
    essayer('post.setQualite', () => post.setQualite('basse'));
    if (debug) { infoScene = { calls: 0, triangles: 0 }; brancherInfoScene(); }
    recreerCielEtMeteo();
    dpr = 1;
    redimensionner(true);
    const liste = chapitresDuLoader();
    await construireLot(liste, suivi, [0.08, 0.04]);
    await compilerLot(liste, suivi, 0.06);
    suivi.etape(0.02);
    activerChapitre(depart, 1);
    rendrePremiereImage();
  }

  // ---------------------------------------------------------------- construire (loader, §2.1 et §6.8.4)
  async function construire(surProgression) {
    if (construit) return api;
    const suivi = creerSuivi(surProgression);
    modeCeder = 'chargement';

    // polices (8 %) et modules (12 %), en parallèle
    suivi.etape(0.08);
    const pPolices = (async () => {
      const m = await importer('./util/texte3d.js', true);
      if (m && estFn(m.chargerPolices)) await avecDelai(m.chargerPolices(), 3200);
    })().catch(() => {});
    // v3 (SPEC_V3 §1.1) : ni ciel ni pluie ; les replis vides cielVide / meteoVide restent en place
    // (2 programmes de moins). Les chapitres sont chargés par id : js/chapitres/<id>.js.
    const pModules = Promise.all([
      importer('./post.js'), importer('./util/bruit.js'), importer('./util/materiaux.js'),
      importer('./util/eclairs.js'),
      Promise.all(etats.map((e) => (enPlage(e.i) ? chargerModuleChapitre(e) : null))),
    ]);
    await pPolices;
    suivi.etape(0.12);
    const [mPost, mBruit, mMats, mEclairs] = await pModules;
    modules = { ciel: null, eclairs: mEclairs, meteo: null };

    // post-traitement (ou repli direct)
    try {
      post = mPost && estFn(mPost.creerPost)
        ? mPost.creerPost(renderer, scene, camera, { qualite, bus, mesure: debug, dpr, largeur, hauteur })
        : null;
    } catch (err) {
      console.error('[moteur] post-traitement indisponible : rendu direct.', err);
      post = null;
    }
    if (!post) post = postMinimal(renderer, scene, camera);
    redimensionner(true);

    // interface (les méta des chapitres sont connues)
    const metas = etats.map((e) => e.meta);
    try {
      const u = estFn(opts.ui) ? opts.ui(metas) : opts.ui;
      ui = u && typeof u === 'object' ? u : creerUIMinimale({ bus });
    } catch (err) {
      console.error('[moteur] interface indisponible : interface minimale.', err);
      ui = creerUIMinimale({ bus });
    }

    // défilement natif lissé
    defilement = creerDefilement({
      metas, contenu, bus,
      element: document.getElementById('defilement'),
      plage: seul >= 0 ? [seul, seul] : null,
      masquesBords: !!opts.masquesBords,
      clavier: !!opts.clavier,
    });
    suivi.avancer(1);

    // textures de bruit et env map (10 %)
    suivi.etape(0.10);
    let pBruits = null;
    if (mBruit && estFn(mBruit.creerBruits)) pBruits = essayer('creerBruits', () => mBruit.creerBruits(renderer)) || null;
    suivi.avancer(0.3);
    // env map du studio (RoomEnvironment, PMREM transitoire : SPEC_V3 §1.1)
    if (mMats && estFn(mMats.envStudio)) env = essayer('envStudio', () => mMats.envStudio(renderer)) || null;
    else if (mMats && estFn(mMats.envJoaillier)) env = essayer('envJoaillier', () => mMats.envJoaillier(renderer)) || null;
    scene.environment = env;
    suivi.avancer(0.5);
    creerServices();
    if (pBruits) await avecDelai(pBruits, 5000);
    suivi.avancer(1);

    // construction du chapitre de départ (20 %) et du suivant (10 %)
    const liste = chapitresDuLoader();
    await construireLot(liste, suivi, [0.20, 0.10]);

    // compilation (30 %)
    await compilerLot(liste, suivi, 0.30);

    // première image, passes de post, mini-test (10 %)
    suivi.etape(0.10);
    activerChapitre(depart, 1);
    emettre('chapitre', { index: depart, id: IDS[depart], sens: 1 });
    appelUI('chapitre', depart, 1);
    const st = defilement.stationsLocales[depart] || [0];
    defilement.placer(depart + (modeIntroPrevu !== 'aucune' ? 0 : (st[0] || 0)));
    if (estFn(post.prechauffer)) essayer('post.prechauffer', () => post.prechauffer());
    rendrePremiereImage();
    suivi.avancer(0.4);
    if (!qualiteForcee && qualite === 'haute') {
      // onglet masqué ou rAF gelé : la mesure attend l'affichage (plafond de 4 s en ?debug, puis
      // palier haute sans mesure) ; une mesure polluée par un masquage est refaite
      const ms = await miniTestFiable(debug ? 4000 : Infinity);
      const v = verdictMiniTest(ms, qualite);
      console.info('[moteur] mini-test : ' + (Number.isFinite(ms) ? ms.toFixed(1) + ' ms par image' : 'non mesuré (onglet masqué), palier conservé') + ' (' + qualite + ')');
      if (v.basculerBasse) {
        suivi.reculer(0.2);
        await passerEnBasse(suivi);
      } else if (Math.abs(v.dpr - dpr) > 0.01) {
        dpr = v.dpr;
        redimensionner(true);
      }
      rendrePremiereImage();
    }
    qa = creerQualiteAdaptative({ palier: qualite, dprCible: dpr, dprMin: 0.7, appliquer: appliquerDegradation });
    if (debug && !panneau) panneau = creerPanneau();
    if (debug) { try { window.alphaMoteur = api; window.__ambiance = () => ambianceDe(etats[actif]); window.__ciel = ciel; } catch (e) { /* rien */ } }
    // OMEGA (04/12) : mesure de la pointe à l'écran (debug seulement) : NDC après décalage de cadre, distance devant
    // la caméra, correction en degrés
    if (debug) {
      try {
        window.__pointe = () => {
          const e = actif >= 0 ? etats[actif] : null;
          if (!e || !e.instance || !estFn(e.instance.pointeTrait)) return null;
          const v = new THREE.Vector3();
          if (!e.instance.pointeTrait(v)) return null;
          v.add(e.origine);
          const z = -v.clone().applyMatrix4(camera.matrixWorldInverse).z;
          const n = v.clone().project(camera);
          return { x: n.x, y: n.y, z, lacet: corrLacet / DEG, tangage: corrTangage / DEG, dc: num(+ambianceDe(e).decalageCadre, 0), aspect: largeur / hauteur };
        };
        window.__ligne = (n = 80) => {
          const e = actif >= 0 ? etats[actif] : null, l = e && e.instance && e.instance.ligne;
          if (!l) return null;
          const v = new THREE.Vector3(), r = [];
          for (let i = 0; i <= n; i++) {
            l.pointA(i / n, v).add(e.origine);
            const y = v.y - e.origine.y, z = -v.clone().applyMatrix4(camera.matrixWorldInverse).z;
            v.project(camera);
            r.push([+(i / n).toFixed(4), Math.round((v.x * 0.5 + 0.5) * largeur), Math.round((0.5 - v.y * 0.5) * hauteur), +z.toFixed(1), +y.toFixed(2)]);
          }
          return { p: l.progression, pts: r };
        };
        window.__snapCam = () => { camSnap = true; snapDecalage = true; };
        window.__cadrage = CADRAGE;
        window.__zone = () => { const e = etats[actif]; return { cle: e && e.zone ? e.zone.cle : null, pts: e && e.zone ? e.zone.pts.map((x) => x.map((v) => +v.toFixed(4))) : null, s: +zoneS.toFixed(4), cible: +zoneCible.toFixed(4), dd: +zoneDd.toFixed(4), decalage: +decalage.toFixed(4), fov: +camera.fov.toFixed(2), dbg: e && e.zone ? e.zone.dbg : null, pointes: e && e.zonePointes ? e.zonePointes.map((v) => (v ? v.toArray().map((x) => +x.toFixed(2)) : null)) : null }; };
      } catch (e) { /* rien */ }
    }
    construit = true;
    modeCeder = 'fond';
    suivi.fin();
    return api;
  }

  // ---------------------------------------------------------------- demarrer (après l'écran d'entrée)
  function demarrer(o = {}) {
    if (!construit) { console.warn('[moteur] demarrer() avant construire()'); return; }
    if (demarre) return;
    demarre = true;
    let mode = typeof o.intro === 'string' ? o.intro : modeIntroPrevu;
    if (actif !== 0 || reduit && mode === 'complete') mode = actif !== 0 ? 'aucune' : 'reduite';
    if (mode !== 'aucune') lancerIntro(mode, o);
    else {
      if (defilement) defilement.activer();
      emettre('intro:fin', {});
      if (estFn(o.surFin)) essayer('surFin', () => o.surFin());
    }
    lancerBoucle();
    demanderFond();
  }

  // ---------------------------------------------------------------- écoutes
  const ecoutes = [];
  const ecouter = (nom, f) => { bus.addEventListener(nom, f); ecoutes.push([nom, f]); };
  ecouter('fiche:ouvrir', (ev) => {
    const d = (ev && ev.detail) || {};
    ficheOuverte = Number.isFinite(+d.index) ? +d.index : 0;
    finirSurvol();
    const e = actif >= 0 ? etats[actif] : null;
    if (e && e.instance && estFn(e.instance.surFiche) && (d.chapitre == null || d.chapitre === e.id || +d.chapitre === e.i)) {
      essayer(e.id + '.surFiche', () => e.instance.surFiche(ficheOuverte));
    }
  });
  ecouter('fiche:fermer', () => {
    ficheOuverte = null;
    const e = actif >= 0 ? etats[actif] : null;
    if (e && e.instance && estFn(e.instance.surFiche)) essayer(e.id + '.surFiche', () => e.instance.surFiche(null));
  });
  ecouter('rembobiner', () => {
    if (!defilement) return;
    defilement.rembobiner();
    if (post) essayer('post.moduler', () => post.moduler({ ca: 0.006, saturation: 0.6 }, 2.5));
  });
  // Flash d'éclair : pas d'écoute 'eclair' ici. eclairs.frapper() module déjà le post (bloom, exposition,
  // aberration ; pondération par la distance, mode atténué, cas sous l'eau) avant d'émettre l'événement.
  ecouter('eclairs:mode', (ev) => { eclairsAttenues = !!(ev && ev.detail && ev.detail.attenue); });
  // Saut demandé (portail, fenêtre, interface, clavier) : le fondu d'un saut long (sautMasque) prendra
  // le fond de la destination pendant 4 s (SPEC_V3 §3.7 ; fond et non accent en mode sombre, voir
  // calculerMasque). Même lecture du détail que defilement.js.
  // Seulement vers un AUTRE monde : un pas de station dans le monde courant (flèches, molette, fenêtre de
  // Code) n'arme rien, sinon une coupe ou un chargement des 4 s suivantes prendrait cette couleur au lieu du
  // fond du monde courant (SPEC_V3 §3.4, 5).
  ecouter('aller', (ev) => {
    const d = (ev && ev.detail) || {};
    const i = (Number.isFinite(+d.G) && d.G !== null && d.G !== '') ? Math.min(N - 1, Math.floor(+d.G))
      : (typeof d.chapitre === 'string' && !/^\d+$/.test(d.chapitre) ? IDS.indexOf(d.chapitre) : +d.chapitre);
    const j = Math.round(i);          // defilement arrondit aussi un index décimal
    if (j >= 0 && j < N && j !== actif) { couleurSaut = META_DEFAUT[j].fond; tSaut = temps; }
  });

  canvas.addEventListener('pointerdown', surPointeurBas);
  window.addEventListener('pointermove', surPointeurMouvement, { passive: true });
  window.addEventListener('pointerup', surPointeurHaut, { passive: true });
  window.addEventListener('pointercancel', surPointeurAnnule, { passive: true });
  document.addEventListener('pointerout', surSortieFenetre, { passive: true });
  window.addEventListener('resize', surTaille, { passive: true });
  document.addEventListener('visibilitychange', surVisibilite);
  canvas.addEventListener('webglcontextlost', surContextePerdu, false);
  canvas.addEventListener('webglcontextrestored', surContexteRetrouve, false);

  // ---------------------------------------------------------------- dispose
  function dispose() {
    cancelAnimationFrame(rafId);
    enBoucle = false;
    if (intro) finirIntro();
    for (const [nom, f] of ecoutes) bus.removeEventListener(nom, f);
    canvas.removeEventListener('pointerdown', surPointeurBas);
    window.removeEventListener('pointermove', surPointeurMouvement, { passive: true });
    window.removeEventListener('pointerup', surPointeurHaut, { passive: true });
    window.removeEventListener('pointercancel', surPointeurAnnule, { passive: true });
    document.removeEventListener('pointerout', surSortieFenetre, { passive: true });
    window.removeEventListener('resize', surTaille, { passive: true });
    document.removeEventListener('visibilitychange', surVisibilite);
    canvas.removeEventListener('webglcontextlost', surContextePerdu, false);
    canvas.removeEventListener('webglcontextrestored', surContexteRetrouve, false);
    const a = actif;
    actif = -1;
    if (a >= 0 && etats[a].instance && estFn(etats[a].instance.desactiver)) essayer('desactiver', () => etats[a].instance.desactiver());
    for (const e of etats) liberer(e);
    essayer('ciel.dispose', () => ciel.dispose());
    essayer('meteo.dispose', () => meteo.dispose());
    essayer('eclairs.dispose', () => eclairs.dispose());
    if (defilement) essayer('defilement.dispose', () => defilement.dispose());
    if (post) essayer('post.dispose', () => post.dispose());
    if (panneau) panneau.dispose();
    if (rtMini) rtMini.dispose();
    if (ui && estFn(ui.dispose)) essayer('ui.dispose', () => ui.dispose());
    elCharge.remove();
    renderer.dispose();
  }

  // ---------------------------------------------------------------- API
  const api = {
    construire,
    demarrer,
    get defilement() { return defilement; },
    get metas() { return etats.map((e) => e.meta); },
    get qualite() { return qualite; },
    get dpr() { return dpr; },
    get chapitre() { return actif; },
    get G() { return defilement ? defilement.G : 0; },
    get ui() { return ui; },
    get post() { return post; },
    get eclairs() { return eclairs; },
    get introEnCours() { return !!intro; },
    renderer, scene, camera, rig, bus,
    allerA: (G, o) => (defilement ? defilement.allerA(G, o) : undefined),
    allerAChapitre: (i, s) => (defilement ? defilement.allerAChapitre(i, s) : undefined),
    frapper: (o) => essayer('frapper', () => eclairs.frapper(o || {})),
    etatChapitres: () => etats.map((e) => ({ id: e.id, pret: e.pret, bouchon: e.bouchon, enCours: !!e.promesse, echec: e.echec, veille: e.veille })),
    pause() { enPause = true; },
    reprendre() { enPause = false; reprise = true; },
    dispose,
  };
  return api;
}

export default creerMoteur;
