// js/util/studio.js — Kit du studio sombre (charte « mode sombre » du 02/12 ; base : lot C, SPEC_V3 §1.5-1.6,
// §2.7, §9.0). Partagé par le hub, Code, Depth Blitz, Vidéo, Design, les mondes provisoires et Contact.
// Mode sombre uniquement : fond nuit #08090D à l'accueil et à Contact, un fond de couleur par monde (Code
// blurple #5865F2, Depth Blitz bleu clair, Vidéo rouge foncé, Design rose foncé). Police : Outfit partout.
//
//  - FOND, ENCRE, MONDES : couleurs du studio et table des six mondes (charte sombre) ;
//  - ambianceStudio(id, surcharges) : ambiance complète d'un monde (toutes les clés posées) ;
//  - creerMateriaux(ctx) : palette MeshStandard (un seul programme, réglages par uniforms) ;
//  - creerOmbres(ctx, …) : ombres douces factices, un InstancedMesh (§1.6), toujours plus sombres que le fond ;
//  - creerPrimitives(ctx, liste, …) : primitives flottantes, ressorts, poussée, rotation, crochets (§2.7) ;
//  - creerSelection(ctx) : crochets de sélection « éditeur » et étiquette d'inspecteur, clairs (§2.7) ;
//  - creerEmplacement(ctx, …) : carte à emplacement vide « … à venir », face sombre (§4.5, §6.7) ;
//  - creerCameraPlans(plans, plansPortrait) : interpolation des plans de caméra (§2.8).
//
// Budget de programmes (§7) : toutes les surfaces blanches, grises, encre, or et accent sont des
// MeshStandardMaterial sans carte (1 programme) ; toute face « texte » est un MeshBasicMaterial avec carte,
// TOUJOURS transparent (r160 : OPAQUE est une variante de programme, opaque et transparent coûteraient 2) ;
// les ombres douces : MeshBasic + carte + instanceColor (1 programme) ; les crochets : LineBasic (1).
// Aucune lumière, aucun castShadow, aucun define modifié après compilation.
//
// Conventions : un objet passé à creerPrimitives / creerOmbres vit dans le même repère que le groupe du chapitre
// (groupes posés à l'identité dans le groupe du chapitre, qui n'est que translaté par le moteur).

import * as THREE from 'three';
import { clamp, smoothstep } from './anim.js';

// ================================================================ couleurs et mondes (§1.2, §1.5)

// FOND : nuit de l'accueil et de Contact. ENCRE garde son sens d'encre SOMBRE : à n'utiliser que sur une
// surface claire (jamais pour un objet posé directement sur un fond sombre).
export const FOND = '#08090D', ENCRE = '#121418';

const monde = (id, index, numero, nom, accent, second, clair, texte, fond, densite) =>
  Object.freeze({ id, index, numero, nom, accent, second, clair, texte, fond, densite });

// Table de la charte sombre (valeurs exactes) :
// accent : signature (champ du portail, masques, aplats) ; second : couleur vive des détails ; clair : halo de
// l'éclair ; texte : accent de texte HTML (lisible sur le voile du monde) ; fond : ciel, brouillard et
// arrière-plan ; densite : FogExp2
export const MONDES = Object.freeze({
  hub: monde('hub', 0, '00', 'Accueil', '#FFFFFF', '#FFD60A', '#8D94A3', '#FFFFFF', '#08090D', 0.0045),
  code: monde('code', 1, '01', 'Code', '#5865F2', '#FFFFFF', '#AEB5FF', '#DDE1FF', '#5865F2', 0.0060),
  depthblitz: monde('depthblitz', 2, '02', 'Depth Blitz', '#62C9F5', '#FFD21F', '#D2F1FF', '#FFFFFF', '#62C9F5', 0.0050),
  video: monde('video', 3, '03', 'Vidéo & chaîne', '#7A0B12', '#FF3B30', '#FF8A80', '#FF9C94', '#7A0B12', 0.0050),
  design: monde('design', 4, '04', 'Design & 3D', '#8A1552', '#FF5FB0', '#FFB3D9', '#FFA8D3', '#8A1552', 0.0050),
  // OMEGA (test navigateur) : accent #FFFFFF → #12151C. L'accent sert aussi de masque plein écran au pli Design → Contact :
  // en blanc, c'était le seul flash blanc d'un site entièrement sombre. Le portail Contact devient une porte sombre
  // bordée du filet jaune (second), et le pli passe par la nuit.
  contact: monde('contact', 5, '05', 'Contact', '#12151C', '#FFD60A', '#8D94A3', '#FFFFFF', '#08090D', 0.0030),
});

// Décalage de cadre au repos (§6.1) ; le chapitre peut le réécrire à chaque image
const DECALAGES = { hub: 0.10, code: 0.12, depthblitz: 0.10, video: 0.10, design: 0.10, contact: 0 };

// Ombre des rebonds de l'hémisphère (dessous des objets), par monde : nuance « profonde » de la charte
// OMEGA (sombre) : le sol de l'hémisphère prend la teinte profonde du monde (jamais un gris clair qui
// laverait les dessous) ; l'accueil et Contact restent neutres.
const SOL_HEMI = { hub: '#2A2F3A', code: '#3C45A5', depthblitz: '#3BA9DD', video: '#4A060B', design: '#5E0E38', contact: '#2A2F3A' };

// Police unique du site (charte : Outfit partout, HTML et canvas)
const POLICE = '"Outfit", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

// ================================================================ petits outils

const estObjetSimple = (v) => !!v && typeof v === 'object' && !Array.isArray(v)
  && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);

function cloner(v) {
  if (Array.isArray(v)) return v.map(cloner);
  if (estObjetSimple(v)) { const o = {}; for (const k of Object.keys(v)) o[k] = cloner(v[k]); return o; }
  return v;
}

// Fusion profonde : objets simples fusionnés, tableaux (et tout le reste) remplacés ; undefined ignoré
function fusionner(base, sur) {
  if (!estObjetSimple(sur)) return base;
  for (const k of Object.keys(sur)) {
    const v = sur[k];
    if (v === undefined) continue;
    if (estObjetSimple(v) && estObjetSimple(base[k])) fusionner(base[k], v);
    else base[k] = cloner(v);
  }
  return base;
}

function versV3(v, out) {
  if (v && v.isVector3) return out.copy(v);
  if (Array.isArray(v)) return out.set(+v[0] || 0, +v[1] || 0, +v[2] || 0);
  if (v && typeof v === 'object') return out.set(+v.x || 0, +v.y || 0, +v.z || 0);
  return out.set(0, 0, 0);
}

function creerCanvas(l, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(l));
  c.height = Math.max(1, Math.round(h));
  return c;
}

function textureCanvas(ctx, canvas) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  try {
    const r = ctx && ctx.renderer;
    if (r && r.capabilities && typeof r.capabilities.getMaxAnisotropy === 'function') {
      t.anisotropy = Math.min(4, r.capabilities.getMaxAnisotropy());
    }
  } catch (e) { /* anisotropie par défaut */ }
  return t;
}

// Redessine une texture texte quand la police arrive (le moteur la précharge, ceci est un filet)
function apresPolice(spec, fn) {
  try {
    const f = typeof document !== 'undefined' ? document.fonts : null;
    if (!f || typeof f.check !== 'function' || typeof f.load !== 'function' || f.check(spec)) return;
    f.load(spec).then(() => { try { fn(); } catch (e) { /* rien */ } }, () => {});
  } catch (e) { /* rien */ }
}

// Rectangle arrondi (chemin canvas, sans roundRect pour les navigateurs anciens)
function cheminArrondi(g, x, y, l, h, r) {
  const rr = Math.max(0, Math.min(r, l / 2, h / 2));
  g.beginPath();
  g.moveTo(x + rr, y);
  g.lineTo(x + l - rr, y);
  g.quadraticCurveTo(x + l, y, x + l, y + rr);
  g.lineTo(x + l, y + h - rr);
  g.quadraticCurveTo(x + l, y + h, x + l - rr, y + h);
  g.lineTo(x + rr, y + h);
  g.quadraticCurveTo(x, y + h, x, y + h - rr);
  g.lineTo(x, y + rr);
  g.quadraticCurveTo(x, y, x + rr, y);
  g.closePath();
}

// ================================================================ ambiance (§1.2, §1.3, §1.4, §1.8)

function ambianceDeBase(id) {
  const M = MONDES[id];
  const code = id === 'code';
  return {
    brouillard: { couleur: M.fond, densite: M.densite },
    // OMEGA (sombre) : ciel blanc un peu moins fort et soleil un peu plus fort qu'au studio blanc : les dessus
    // restent clairs, les dessous prennent la teinte profonde du monde (volume lisible sur fond sombre). Une
    // surface blanche éclairée (soleil + ciel + env) reste vers 1,0 au plus en linéaire : sous le seuil du bloom (1,2).
    hemi: { ciel: '#FFFFFF', sol: SOL_HEMI[id], intensite: 1.4 },
    lune: { couleur: '#FFFFFF', intensite: 1.5, direction: code ? [-0.3, 0.9, 0.3] : [0.35, 0.90, 0.25] },
    or: [
      // or[0] : le chapitre le déplace (pointe du Trait, repos) : lueur jaune du Trait étincelant ;
      // or[1] : reflet d'accent, piloté par le chapitre
      { position: null, suitTrait: true, couleur: '#FFD60A', intensite: 2.5, distance: 5 },
      { position: null, suitTrait: true, couleur: M.accent, intensite: 0, distance: code ? 7 : 6 },
    ],
    spot: { intensite: 0, couleur: '#FFFFFF', position: [0, 20, 10], cible: [0, 0, 0], angle: 18, penombre: 0.6, distance: 60 },
    ciel: { visible: false, lueurInterne: 0 },
    pluie: { mode: 'off', intensite: 0, vent: 0, vitesse: 18 },
    eclairs: {
      actifs: false, clic: false, visibles: true, force: 0.5, voile: 0, sol: 0, sousEau: false, ombreAnimee: false,
      // OMEGA (sombre) : éclair de franchissement CLAIR partout (cœur blanc, halo = clair du monde) : l'ancien
      // éclair d'encre du hub serait invisible sur la nuit, et l'accent vaut désormais le fond dans les mondes
      // de couleur. Flash bref, jamais d'assombrissement ; pas de voile plein écran (voile 0), brouillard intact.
      couleurCoeur: '#FFFFFF', couleurHalo: M.clair, brouillardFlash: null,
      intervalle: [6, 12], azimut: [-60, 60], distance: [150, 450],
    },
    ombre: { centre: [0, 2, 0], taille: 24 },
    parallaxe: 0.5,
    decalageCadre: DECALAGES[id],
    post: {
      // OMEGA (sombre) : bloom réglé pour la nuit : force effective ≈ 0,72 (1,1 × 0,65), seuil effectif 1,2
      // (0,8 × 1,5, voir post.js) : le corps HDR du Trait, ses étincelles et sa pointe fleurissent ; les panneaux
      // blancs éclairés et les textes (≤ 1,0) restent nets.
      // OMEGA (test navigateur) : seuil 0,8 → 0,95 (effectif 1,2 → 1,43) : le vase blanc de Design « brûlait » ;
      // le corps du Trait (≈ 2,4 en luminance) fleurit toujours.
      exposition: 1.0, bloom: { force: 1.1, rayon: 0.4, seuil: 0.95 }, contraste: 1.0,
      lift: [0, 0, 0], gain: [1, 1, 1], saturation: 1.0,
      vignette: id === 'contact' ? 0 : 0.04, grain: 0.008, ca: 0, hachures: 0, letterbox: 0,
    },
    son: { accord: 'A', pluie: 0, vent: 0, passeBas: 16000, reverb: 'exterieur', couches: { bulles: 0, sonar: 0, choeur: 0 } },
    // point du curseur et pointe du rail : jaune du Trait étincelant dans tous les mondes (charte)
    couleurTrait: '#FFD60A',
  };
}

/**
 * ambianceStudio(id, surcharges = {}) → nouvelle ambiance complète (objet neuf à chaque appel).
 * Fusion profonde : objets simples fusionnés, tableaux remplacés.
 */
export function ambianceStudio(id, surcharges = {}) {
  let cle = typeof id === 'string' ? id : '';
  if (!MONDES[cle]) {
    console.warn('[studio] ambianceStudio : monde inconnu « ' + id + ' », ambiance du hub utilisée.');
    cle = 'hub';
  }
  return fusionner(ambianceDeBase(cle), surcharges);
}

// ================================================================ matériaux (§1.5)

/**
 * creerMateriaux(ctx) → { blanc, gris, encre, or, accent(hex), dispose() }
 * Instances neuves pour chaque chapitre ; un seul programme (MeshStandard, différences par uniforms).
 * accent(hex) renvoie toujours la même instance pour une même couleur.
 */
export function creerMateriaux(ctx) {
  const tous = [];
  const standard = (couleur, rugosite, metal, env, nom) => {
    const m = new THREE.MeshStandardMaterial({ color: couleur, roughness: rugosite, metalness: metal, envMapIntensity: env });
    m.name = nom;
    tous.push(m);
    return m;
  };
  // Palette sombre (charte) : blanc cassé et gris clair se détachent de la nuit ; encre = graphite, réservé aux
  // détails posés SUR une surface claire (filets) : jamais un objet flottant sur fond sombre (« boule noire »).
  const blanc = standard('#E9ECF2', 0.85, 0, 0.35, 'studio-blanc');
  const gris = standard('#9AA2B1', 0.90, 0, 0.30, 'studio-gris');
  const encre = standard('#1B1F29', 0.60, 0, 0.25, 'studio-encre');
  // OMEGA (test navigateur) : en métal pur (metalness 1) sans environnement clair, les pastilles sortaient brun-olive
  // sur les fonds sombres ou colorés : jaune vif peu métallique, toujours lisible.
  const or = standard('#FFC700', 0.40, 0.15, 0.6, 'studio-or');        // jaune vif (pastilles, détails)
  const accents = new Map();
  function accent(hex) {
    const cle = typeof hex === 'string' && hex ? hex.trim().toUpperCase() : '#FFFFFF';
    let m = accents.get(cle);
    if (!m) {
      m = standard(cle, 0.55, 0, 0.35, 'studio-accent-' + cle);
      accents.set(cle, m);
    }
    return m;
  }
  return {
    blanc, gris, encre, or, accent,
    dispose() {
      for (const m of tous) { try { m.dispose(); } catch (e) { /* rien */ } }
      tous.length = 0;
      accents.clear();
    },
  };
}

// ================================================================ ombres douces factices (§1.6)

function textureTache(ctx) {
  const c = creerCanvas(128, 128);
  const g = c.getContext('2d');
  // alpha radial (unités d'uv) : 0,90 au centre, 0,55 à r = 0,30, 0 à r = 0,5 ; RVB blanc
  const d = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  d.addColorStop(0, 'rgba(255,255,255,0.90)');
  d.addColorStop(0.6, 'rgba(255,255,255,0.55)');
  d.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = d;
  g.fillRect(0, 0, 128, 128);
  return textureCanvas(ctx, c);
}

/**
 * creerOmbres(ctx, { max = 48, teinte = '#000000', fond = FOND })
 *   → { mesh, ajouter({ x, z, h = 0, rx = 1, rz = 1, k = 0.22 }) → i, poser(i, { x, z, h, rx, rz, k }), update(), dispose() }
 * Le chapitre ajoute `mesh` à son groupe. rx / rz : EMPRISE complète (largeur, profondeur) en mètres, pas des
 * rayons (ex. seuil : 4,2 × 1,1). Règles de §1.6 appliquées par poser pour un objet à h m au-dessus de y = 0 :
 *   k effectif = k · clamp(1 − h/6, 0,3, 1) ; taille = emprise · (1 + 0,18 h) ; décalage (−0,12 h, 0, −0,08 h).
 * Couleur d'instance = mélange(fond, teinte, k) : à k = 0, la tache vaut le fond (jamais de halo clair).
 * Mode sombre : une teinte plus claire que le fond (ancien '#20283A' sur la nuit #08090D) ferait une tache
 * CLAIRE ; elle est alors remplacée par le noir (l'ombre reste toujours plus sombre que le fond, atténuée
 * d'elle-même sur la nuit, lisible sur les fonds de couleur).
 * poser marque directement les tampons à envoyer : update() est un filet sans effet obligatoire.
 */
export function creerOmbres(ctx, { max = 48, teinte = '#000000', fond = FOND } = {}) {
  const n = Math.max(1, Math.floor(Number(max) || 48));
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI / 2);
  const tex = textureTache(ctx);
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, fog: true });
  mat.name = 'studio-ombres';
  const mesh = new THREE.InstancedMesh(geo, mat, n);
  mesh.name = 'studio-ombres';
  mesh.renderOrder = 1;
  mesh.frustumCulled = false;            // les instances bougent : la sphère englobante serait périmée
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.raycast = () => {};
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  // instanceColor créé AVANT la compilation : la variante de programme ne change jamais ensuite
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
  mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);

  let cFond, cTeinte;
  try { cFond = new THREE.Color(fond); } catch (e) { cFond = new THREE.Color(FOND); }
  try { cTeinte = new THREE.Color(teinte); } catch (e) { cTeinte = new THREE.Color(0, 0, 0); }
  // OMEGA (sombre) : jamais de halo clair. Si la teinte est au moins aussi lumineuse que le fond (luminance
  // linéaire), l'ombre prend le noir.
  const luminance = (x) => 0.2126 * x.r + 0.7152 * x.g + 0.0722 * x.b;
  if (luminance(cTeinte) >= luminance(cFond) * 0.9) cTeinte.setRGB(0, 0, 0);
  const c = new THREE.Color();
  const M = mesh.instanceMatrix.array;
  const C = mesh.instanceColor.array;
  for (let i = 0; i < n; i++) {
    M.fill(0, i * 16, i * 16 + 16);
    M[i * 16 + 15] = 1;                   // échelle nulle : invisible
    C[i * 3] = cFond.r; C[i * 3 + 1] = cFond.g; C[i * 3 + 2] = cFond.b;
  }
  let nb = 0;
  mesh.count = 0;
  let libere = false;

  function poser(i, o = {}) {
    if (libere || !(i >= 0 && i < nb)) return;
    o = o || {};
    const h = Math.max(0, Number.isFinite(+o.h) ? +o.h : 0);
    const rx = Math.max(0, Number.isFinite(+o.rx) ? +o.rx : 1);
    const rz = Math.max(0, Number.isFinite(+o.rz) ? +o.rz : 1);
    const k0 = Number.isFinite(+o.k) ? +o.k : 0.22;
    const k = clamp(k0 * clamp(1 - h / 6, 0.3, 1), 0, 1);
    const g = 1 + 0.18 * h;
    const x = (Number.isFinite(+o.x) ? +o.x : 0) - 0.12 * h;
    const z = (Number.isFinite(+o.z) ? +o.z : 0) - 0.08 * h;
    const b = i * 16;
    // matrice sans rotation (la géométrie est déjà couchée) : échelle (sx, 1, sz), translation
    M[b] = rx * g; M[b + 1] = 0; M[b + 2] = 0; M[b + 3] = 0;
    M[b + 4] = 0; M[b + 5] = 1; M[b + 6] = 0; M[b + 7] = 0;
    M[b + 8] = 0; M[b + 9] = 0; M[b + 10] = rz * g; M[b + 11] = 0;
    M[b + 12] = x; M[b + 13] = 0.002; M[b + 14] = z; M[b + 15] = 1;
    c.copy(cFond).lerp(cTeinte, k);
    C[i * 3] = c.r; C[i * 3 + 1] = c.g; C[i * 3 + 2] = c.b;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
  }

  function ajouter(o = {}) {
    if (libere) return -1;
    if (nb >= n) {
      console.warn('[studio] creerOmbres : plus de place (max ' + n + ').');
      return -1;
    }
    const i = nb++;
    mesh.count = nb;
    poser(i, o);
    return i;
  }

  return {
    mesh,
    ajouter,
    poser,
    update() {
      if (libere) return;
      if (mesh.count !== nb) mesh.count = nb;
    },
    dispose() {
      if (libere) return;
      libere = true;
      if (mesh.parent) mesh.parent.remove(mesh);
      try { mesh.dispose(); } catch (e) { /* rien */ }
      geo.dispose();
      mat.dispose();
      tex.dispose();
    },
  };
}

// ================================================================ crochets de sélection (§2.7)

/**
 * creerSelection(ctx) → { groupe, montrer(objet3D | null, libelle = ''), update(dt), dispose() }
 * Un seul LineSegments (8 coins × 3 segments de 18 % de l'arête), calé sur la boîte englobante monde × 1,15 de
 * l'objet montré, fondu en 0,12 s ; étiquette d'inspecteur (Outfit 500, 28 px, blanc sur transparent),
 * quad 1,2 × 0,18 m tourné vers la caméra, à côté du coin haut-droit. Mode sombre : crochets et étiquette clairs.
 * Le groupe s'ajoute n'importe où : sa matrice annule celle de son parent, ses enfants sont en coordonnées monde.
 */
export function creerSelection(ctx) {
  const groupe = new THREE.Group();
  groupe.name = 'studio-selection';
  groupe.matrixAutoUpdate = false;
  groupe.visible = false;

  // crochets : 24 segments, 48 sommets
  const positions = new Float32Array(48 * 3);
  const geoLignes = new THREE.BufferGeometry();
  const attr = new THREE.BufferAttribute(positions, 3);
  attr.setUsage(THREE.DynamicDrawUsage);
  geoLignes.setAttribute('position', attr);
  // OMEGA (sombre) : crochets blancs (lisibles sur la nuit comme sur les fonds de couleur)
  const matLignes = new THREE.LineBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.7, depthWrite: false, fog: true });
  matLignes.name = 'studio-crochets';
  const lignes = new THREE.LineSegments(geoLignes, matLignes);
  lignes.name = 'studio-crochets';
  lignes.frustumCulled = false;
  lignes.renderOrder = 3;
  lignes.raycast = () => {};
  groupe.add(lignes);

  // étiquette d'inspecteur
  const LC = 320, HC = 48;                         // 1,2 × 0,18 m : même rapport
  const cv = creerCanvas(LC, HC);
  const texEt = textureCanvas(ctx, cv);
  const matEt = new THREE.MeshBasicMaterial({ map: texEt, transparent: true, depthWrite: false, fog: true });
  matEt.name = 'studio-etiquette';
  const geoEt = new THREE.PlaneGeometry(1.2, 0.18);
  const etiquette = new THREE.Mesh(geoEt, matEt);
  etiquette.name = 'studio-etiquette';
  etiquette.renderOrder = 3;
  etiquette.frustumCulled = false;
  etiquette.raycast = () => {};
  etiquette.visible = false;
  groupe.add(etiquette);

  const SPEC_POLICE = '500 28px ' + POLICE;
  let texteEt = '';
  let libere = false;
  function dessinerEtiquette() {
    if (libere) return;
    const g = cv.getContext('2d');
    g.clearRect(0, 0, LC, HC);
    if (texteEt) {
      let taille = 28;
      g.font = '500 ' + taille + 'px ' + POLICE;
      const w = g.measureText(texteEt).width;
      if (w > LC - 8) {
        taille = Math.max(12, Math.floor((taille * (LC - 8)) / w));
        g.font = '500 ' + taille + 'px ' + POLICE;
      }
      g.fillStyle = '#FFFFFF';
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillText(texteEt, 4, HC / 2 + 1);
    }
    texEt.needsUpdate = true;
  }
  dessinerEtiquette();
  apresPolice(SPEC_POLICE, dessinerEtiquette);

  let cible = null;
  let alpha = 0;
  let boiteValide = false;
  const boite = new THREE.Box3(), _b = new THREE.Box3();
  const centre = new THREE.Vector3(), taille = new THREE.Vector3();
  const _coin = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3(), _d = new THREE.Vector3();

  function mesurer(o) {
    o.updateWorldMatrix(true, false);
    const g = o.geometry;
    if (g && g.isBufferGeometry) {
      if (!g.boundingBox) g.computeBoundingBox();
      boite.copy(g.boundingBox).applyMatrix4(o.matrixWorld);
    } else {
      boite.makeEmpty();
      _b.setFromObject(o);
      boite.copy(_b);
    }
    if (boite.isEmpty()) return false;
    boite.getCenter(centre);
    boite.getSize(taille).multiplyScalar(1.15);
    return taille.x > 1e-5 || taille.y > 1e-5 || taille.z > 1e-5;
  }

  function ecrireCrochets() {
    const hx = taille.x / 2, hy = taille.y / 2, hz = taille.z / 2;
    const lx = taille.x * 0.18, ly = taille.y * 0.18, lz = taille.z * 0.18;
    let k = 0;
    for (let sx = -1; sx <= 1; sx += 2) {
      for (let sy = -1; sy <= 1; sy += 2) {
        for (let sz = -1; sz <= 1; sz += 2) {
          const x = centre.x + sx * hx, y = centre.y + sy * hy, z = centre.z + sz * hz;
          // trois segments vers l'intérieur de la boîte
          positions[k++] = x; positions[k++] = y; positions[k++] = z;
          positions[k++] = x - sx * lx; positions[k++] = y; positions[k++] = z;
          positions[k++] = x; positions[k++] = y; positions[k++] = z;
          positions[k++] = x; positions[k++] = y - sy * ly; positions[k++] = z;
          positions[k++] = x; positions[k++] = y; positions[k++] = z;
          positions[k++] = x; positions[k++] = y; positions[k++] = z - sz * lz;
        }
      }
    }
    attr.needsUpdate = true;
  }

  function placerEtiquette(cam) {
    if (!cam || !cam.matrixWorld) return;
    _r.setFromMatrixColumn(cam.matrixWorld, 0).normalize();
    _u.setFromMatrixColumn(cam.matrixWorld, 1).normalize();
    _d.copy(_r).add(_u);
    // coin haut-droit à l'écran : celui qui maximise (droite + haut)
    let meilleur = -Infinity;
    for (let sx = -1; sx <= 1; sx += 2) {
      for (let sy = -1; sy <= 1; sy += 2) {
        for (let sz = -1; sz <= 1; sz += 2) {
          const v = sx * taille.x * _d.x + sy * taille.y * _d.y + sz * taille.z * _d.z;
          if (v > meilleur) {
            meilleur = v;
            _coin.set(centre.x + sx * taille.x / 2, centre.y + sy * taille.y / 2, centre.z + sz * taille.z / 2);
          }
        }
      }
    }
    // bord gauche de l'étiquette juste après le coin, bas de l'étiquette au niveau du coin
    etiquette.position.copy(_coin).addScaledVector(_r, 0.6 + 0.05).addScaledVector(_u, 0.09 + 0.03);
    cam.getWorldQuaternion(etiquette.quaternion);
  }

  return {
    groupe,
    montrer(objet, libelle = '') {
      if (libere) return;
      cible = objet && objet.isObject3D ? objet : null;
      if (cible) {
        const t = typeof libelle === 'string' ? libelle : '';
        if (t !== texteEt) { texteEt = t; dessinerEtiquette(); }
      }
    },
    update(dt) {
      if (libere) return;
      const d = Math.max(0, Number.isFinite(dt) ? dt : 1 / 60);
      // le groupe annule la matrice de son parent : les enfants sont posés en coordonnées monde
      if (groupe.parent) {
        groupe.parent.updateWorldMatrix(true, false);
        groupe.matrix.copy(groupe.parent.matrixWorld).invert();
      } else {
        groupe.matrix.identity();
      }
      groupe.matrixWorldNeedsUpdate = true;
      const voulu = !!(cible && cible.visible);
      alpha = voulu ? Math.min(1, alpha + d / 0.12) : Math.max(0, alpha - d / 0.12);
      if (voulu) boiteValide = mesurer(cible) || boiteValide;
      // en fondu de sortie, la dernière boîte mesurée reste affichée
      const vis = alpha > 0.001 && boiteValide;
      groupe.visible = vis;
      if (!vis) { if (!cible) boiteValide = false; return; }
      ecrireCrochets();
      matLignes.opacity = 0.6 * alpha;
      etiquette.visible = !!texteEt;
      if (texteEt) {
        matEt.opacity = alpha;
        placerEtiquette((ctx && ctx.camera) || null);
      }
    },
    dispose() {
      if (libere) return;
      libere = true;
      cible = null;
      if (groupe.parent) groupe.parent.remove(groupe);
      geoLignes.dispose();
      matLignes.dispose();
      geoEt.dispose();
      matEt.dispose();
      texEt.dispose();
      groupe.clear();
    },
  };
}

// ================================================================ primitives et couche « simulation » (§2.7)

const AXE_Y = new THREE.Vector3(0, 1, 0);

// Rotation la plus proche parmi les 24 rotations à 90° (repère du corps)
const _mS = new THREE.Matrix4(), _ax = new THREE.Vector3(), _ay = new THREE.Vector3(), _az = new THREE.Vector3();
function axeProche(v) {
  const x = Math.abs(v.x), y = Math.abs(v.y), z = Math.abs(v.z);
  if (x >= y && x >= z) v.set(v.x >= 0 ? 1 : -1, 0, 0);
  else if (y >= z) v.set(0, v.y >= 0 ? 1 : -1, 0);
  else v.set(0, 0, v.z >= 0 ? 1 : -1);
  return v;
}
function accrocher90(q, out) {
  _mS.makeRotationFromQuaternion(q);
  const e = _mS.elements;
  _ax.set(e[0], e[1], e[2]);
  _ay.set(e[4], e[5], e[6]);
  axeProche(_ax);
  _ay.addScaledVector(_ax, -_ay.dot(_ax));
  if (_ay.lengthSq() < 1e-8) _ay.set(_ax.y !== 0 ? 1 : 0, _ax.y !== 0 ? 0 : 1, 0);
  axeProche(_ay);
  _az.crossVectors(_ax, _ay);
  _mS.makeBasis(_ax, _ay, _az);
  return out.setFromRotationMatrix(_mS);
}

function geometriePrimitive(forme, dims, basse) {
  const d = Array.isArray(dims) ? dims.map((x) => +x) : [];
  const v = (i, def) => (Number.isFinite(d[i]) && d[i] > 0 ? d[i] : def);
  switch (forme) {
    case 'sphere':
      return new THREE.SphereGeometry(v(0, 0.5), basse ? 16 : 32, basse ? 8 : 16);
    case 'tore': {
      const R = v(0, 0.5);
      return new THREE.TorusGeometry(R, v(1, R * 0.25), basse ? 10 : 16, basse ? 28 : 48);
    }
    case 'cylindre':
      return new THREE.CylinderGeometry(v(0, 0.35), v(0, 0.35), v(1, 1), basse ? 16 : 32);
    case 'cone':
      return new THREE.ConeGeometry(v(0, 0.4), v(1, 0.8), basse ? 16 : 32);
    case 'cube':
    default: {
      const a = v(0, 1);
      return new THREE.BoxGeometry(a, d.length >= 3 ? v(1, a) : a, d.length >= 3 ? v(2, a) : a);
    }
  }
}

/**
 * creerPrimitives(ctx, liste, { materiaux, ombres, ressorts = true }) → { groupe, objets, update(etat), setEchelle(i, s), dispose() }
 *  liste : { forme: 'cube'|'sphere'|'tore'|'cylindre'|'cone', dims: number[], materiau: 'blanc'|'gris'|'encre'|'#hex',
 *            position: [x,y,z], rotation?: [x,y,z], bob?: [amplitude, periode], libelle?: string }
 *  dims : cube [arête] (ou [x, y, z]), sphère [r], tore [R, tube], cylindre [r, h], cône [r, h].
 *  objets : les maillages, dans l'ordre de la liste (position, rotation et échelle animées par update).
 *  update(etat) : flottement, ressorts + poussée du pointeur + rotation + calage à 90°, survol → crochets,
 *  ombres douces. Lit etat.souris (rayon monde, presse, survol), etat.t, etat.dt, etat.intro, etat.masque.
 *  ressorts: false → flottement seul (ni poussée, ni rotation, ni survol). Option hors contrat : survol (bool)
 *  force ou coupe les crochets (par défaut : comme ressorts). Mouvement réduit : ni flottement, ni ressorts, ni
 *  rotation ; les crochets restent. Tactile : pas de survol ni de crochets ; un appui hors portail pousse (2,5 m).
 *  Le groupe et le maillage des ombres doivent partager le même repère (posés à l'identité dans le chapitre).
 */
export function creerPrimitives(ctx, liste, { materiaux = null, ombres = null, ressorts = true, survol } = {}) {
  const basse = !!(ctx && ctx.qualite === 'basse');
  const reduit = !!(ctx && ctx.reduit);
  const tactile = !!(ctx && ctx.tactile);
  const avecRessorts = ressorts !== false && !reduit;
  const avecSurvol = (survol === undefined ? ressorts !== false : !!survol) && !tactile;
  const avecPousseeTactile = ressorts !== false && !reduit && tactile;

  const groupe = new THREE.Group();
  groupe.name = 'studio-primitives';

  let mats = materiaux;
  let matsPropres = null;
  if (!mats || !mats.blanc) { matsPropres = creerMateriaux(ctx); mats = matsPropres; }
  function materiauDe(nom) {
    if (typeof nom === 'string' && nom.charAt(0) === '#') {
      if (typeof mats.accent === 'function') return mats.accent(nom);
      if (!matsPropres) matsPropres = creerMateriaux(ctx);
      return matsPropres.accent(nom);
    }
    if (nom === 'gris' || nom === 'encre' || nom === 'or') return mats[nom] || mats.blanc;
    return mats.blanc;
  }

  const geos = new Map();
  function geometrie(forme, dims) {
    const cle = forme + '|' + (Array.isArray(dims) ? dims.join(',') : '');
    let g = geos.get(cle);
    if (!g) {
      g = geometriePrimitive(forme, dims, basse);
      g.computeBoundingBox();
      g.computeBoundingSphere();
      geos.set(cle, g);
    }
    return g;
  }

  const corps = [];
  const objets = [];
  const _m4 = new THREE.Matrix4(), _bb = new THREE.Box3(), _t = new THREE.Vector3();
  (Array.isArray(liste) ? liste : []).forEach((it, i) => {
    if (!it || typeof it !== 'object') return;
    const forme = ['cube', 'sphere', 'tore', 'cylindre', 'cone'].includes(it.forme) ? it.forme : 'cube';
    const geo = geometrie(forme, it.dims);
    const mesh = new THREE.Mesh(geo, materiauDe(it.materiau));
    mesh.name = 'primitive-' + forme + '-' + i;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    const domicile = versV3(it.position, new THREE.Vector3());
    const r = Array.isArray(it.rotation) ? it.rotation : [0, 0, 0];
    const qBase = new THREE.Quaternion().setFromEuler(new THREE.Euler(+r[0] || 0, +r[1] || 0, +r[2] || 0));
    mesh.position.copy(domicile);
    mesh.quaternion.copy(qBase);
    groupe.add(mesh);
    // boîte à la pose de repos : demi-hauteur (h de l'ombre) et emprise au sol
    _bb.copy(geo.boundingBox).applyMatrix4(_m4.makeRotationFromQuaternion(qBase));
    _bb.getSize(_t);
    const bob = Array.isArray(it.bob) && it.bob.length >= 2 && +it.bob[1] > 0 ? [+it.bob[0] || 0, +it.bob[1]] : null;
    const c = {
      mesh, forme, domicile, qBase,
      q: qBase.clone(),
      w: new THREE.Vector3(),                     // vitesse angulaire (rad/s, repère du parent)
      d: new THREE.Vector3(),                     // déplacement du ressort
      v: new THREE.Vector3(),
      demiHaut: _t.y / 2,
      emprise: [Math.max(0.4, _t.x * 1.25), Math.max(0.4, _t.z * 1.25)],
      rayon: geo.boundingSphere ? geo.boundingSphere.radius : 0.5,
      bob,
      phase: i * 2.39996,                         // phases décalées (angle d'or)
      echelle: 1,
      survole: false,
      cale: forme === 'cube' || forme === 'cylindre',
      libelle: typeof it.libelle === 'string' ? it.libelle : '',
      ombre: -1,
    };
    mesh.userData.index = corps.length;
    mesh.userData.libelle = c.libelle;
    if (ombres && typeof ombres.ajouter === 'function') {
      c.ombre = ombres.ajouter({
        x: domicile.x, z: domicile.z, h: Math.max(0, domicile.y - c.demiHaut), rx: c.emprise[0], rz: c.emprise[1], k: 0.22,
      });
    }
    corps.push(c);
    objets.push(mesh);
  });

  const selection = avecSurvol ? creerSelection(ctx) : null;
  if (selection) groupe.add(selection.groupe);

  let horloge = 0;
  let pressePrec = false;
  let indexSurvol = -1;
  let libere = false;
  const _centre = new THREE.Vector3(), _proche = new THREE.Vector3(), _dir = new THREE.Vector3();
  const _dirL = new THREE.Vector3(), _axe = new THREE.Vector3(), _F = new THREE.Vector3(), _sph = new THREE.Sphere();
  const _inv = new THREE.Matrix4(), _q = new THREE.Quaternion(), _qc = new THREE.Quaternion();
  const _qi = new THREE.Quaternion(), _hit = new THREE.Vector3();

  function setEchelle(i, s) {
    const c = corps[i];
    if (!c) return;
    const e = Number.isFinite(+s) ? Math.max(0, +s) : 1;
    c.echelle = e;
    c.mesh.visible = e > 1e-4;
    c.mesh.scale.setScalar(Math.max(e, 1e-4));
  }

  // Axe de rotation donné par le pointeur : perpendiculaire au rayon et à la poussée (repère local)
  function axeRotation(rayDirL, pousseL, out) {
    out.crossVectors(rayDirL, pousseL);
    if (out.lengthSq() < 1e-8) out.crossVectors(rayDirL, AXE_Y);
    if (out.lengthSq() < 1e-8) out.set(1, 0, 0);
    return out.normalize();
  }

  function update(etat) {
    if (libere) return;
    etat = etat || {};
    const dt = clamp(Number.isFinite(etat.dt) ? etat.dt : 1 / 60, 0, 0.05);
    const t = Number.isFinite(etat.t) ? etat.t : horloge + dt;
    horloge = t;
    const souris = etat.souris || null;
    const rayon = souris && souris.rayon && souris.rayon.origin && souris.rayon.direction ? souris.rayon : null;
    const enIntro = etat.intro !== null && etat.intro !== undefined;
    const permis = !!rayon && !enIntro && !((+etat.masque || 0) > 0.5)
      && (etat.ficheOuverte === null || etat.ficheOuverte === undefined);
    groupe.updateWorldMatrix(true, false);
    _inv.copy(groupe.matrixWorld).invert();
    if (rayon) _dirL.copy(rayon.direction).transformDirection(_inv);

    // 1. survol (souris) : rayon contre les sphères englobantes, la plus proche gagne
    let survole = -1;
    if (permis && avecSurvol) {
      let meilleure = Infinity;
      for (let i = 0; i < corps.length; i++) {
        const c = corps[i];
        if (!c.mesh.visible || c.echelle < 0.05) continue;
        c.mesh.getWorldPosition(_sph.center);
        _sph.radius = c.rayon * c.echelle;
        if (rayon.intersectSphere(_sph, _hit)) {
          const dist = _hit.distanceTo(rayon.origin);
          if (dist < meilleure) { meilleure = dist; survole = i; }
        }
      }
    }

    // 2. appui tactile (front montant) hors portail : poussée de rayon 2,5 m autour du rayon
    const presse = !!(souris && souris.presse);
    const front = presse && !pressePrec;
    pressePrec = presse;
    const tape = front && avecPousseeTactile && permis && !(souris && souris.survol);

    // 3. corps
    for (let i = 0; i < corps.length; i++) {
      const c = corps[i];
      if (avecRessorts || tape) {
        _F.set(0, 0, 0);
        let dRay = Infinity;
        if (rayon && (permis || tape)) {
          c.mesh.getWorldPosition(_centre);
          rayon.closestPointToPoint(_centre, _proche);
          dRay = _centre.distanceTo(_proche);
          if (dRay > 1e-6) _dir.subVectors(_centre, _proche).divideScalar(dRay).transformDirection(_inv);
          else axeRotation(_dirL, AXE_Y, _dir);
        }
        const r = c.rayon * Math.max(c.echelle, 0.05);
        // poussée du pointeur (souris) : F = 16 (1 − d/R)², R = r + 1,4
        if (avecRessorts && permis && !tactile) {
          const R = r + 1.4;
          if (dRay < R) {
            const f = 1 - dRay / R;
            _F.addScaledVector(_dir, 16 * f * f);
            // rotation : impulsion à l'entrée du survol
            if (i === survole && !c.survole) {
              axeRotation(_dirL, _dir, _axe);
              c.w.addScaledVector(_axe, 1.2 * f);
            }
          }
        }
        // appui tactile : impulsion de vitesse et de rotation
        if (tape) {
          const R2 = r + 2.5;
          if (dRay < R2) {
            const f = 1 - dRay / R2;
            c.v.addScaledVector(_dir, 3.5 * f * f);
            axeRotation(_dirL, _dir, _axe);
            c.w.addScaledVector(_axe, 1.2 * f);
          }
        }
        // ressort amorti : x'' = −14 (x − domicile) − 5,2 x' + F (ζ ≈ 0,7), sous-pas à 120 Hz
        const n = Math.max(1, Math.ceil(dt * 120));
        const h = dt / n;
        for (let k = 0; k < n; k++) {
          c.v.x += (_F.x - 14 * c.d.x - 5.2 * c.v.x) * h;
          c.v.y += (_F.y - 14 * c.d.y - 5.2 * c.v.y) * h;
          c.v.z += (_F.z - 14 * c.d.z - 5.2 * c.v.z) * h;
          c.d.addScaledVector(c.v, h);
        }
        const L = c.d.length();
        if (L > 0.9) {
          c.d.multiplyScalar(0.9 / L);
          _t.copy(c.d).divideScalar(0.9);
          const vr = c.v.dot(_t);
          if (vr > 0) c.v.addScaledVector(_t, -vr);
        }
        // un corps posé ne s'enfonce jamais sous y = 0 (bas de sa boîte de repos)
        const plancher = c.demiHaut * Math.max(c.echelle, 0) - c.domicile.y;
        if (c.d.y < plancher) { c.d.y = plancher; if (c.v.y < 0) c.v.y = 0; }
        if (L < 1e-5 && c.v.lengthSq() < 1e-10 && _F.lengthSq() === 0) { c.d.set(0, 0, 0); c.v.set(0, 0, 0); }
        // rotation libre amortie (1,5 /s), puis calage
        const wl = c.w.length();
        if (wl > 1e-4) {
          _q.setFromAxisAngle(_axe.copy(c.w).divideScalar(wl), wl * dt);
          c.q.premultiply(_q).normalize();
          c.w.multiplyScalar(Math.exp(-1.5 * dt));
        }
        if (c.w.length() < 0.3) {
          c.w.set(0, 0, 0);
          if (c.cale) {
            // cubes et cylindres : rotation à 90° la plus proche (slerp à 6 /s)
            _qi.copy(c.qBase).invert().multiply(c.q);
            accrocher90(_qi, _qc);
            _qc.premultiply(c.qBase);
            if (c.q.angleTo(_qc) > 1e-4) c.q.slerp(_qc, 1 - Math.exp(-6 * dt));
          } else if (c.q.angleTo(c.qBase) > 1e-4) {
            // autres formes : retour doux à la pose de repos (la composition reste stable)
            c.q.slerp(c.qBase, 1 - Math.exp(-1.5 * dt));
          }
        }
      }
      c.survole = i === survole;

      // pose : domicile + ressort + flottement
      const bob = c.bob && !reduit ? c.bob[0] * Math.sin((2 * Math.PI * t) / c.bob[1] + c.phase) : 0;
      c.mesh.position.set(c.domicile.x + c.d.x, c.domicile.y + c.d.y + bob, c.domicile.z + c.d.z);
      c.mesh.quaternion.copy(c.q);

      // ombre douce : elle « respire » avec le flottement, s'efface avec l'échelle
      if (c.ombre >= 0 && ombres && typeof ombres.poser === 'function') {
        const s = c.echelle;
        ombres.poser(c.ombre, {
          x: c.mesh.position.x, z: c.mesh.position.z, h: Math.max(0, c.mesh.position.y - c.demiHaut * s),
          rx: c.emprise[0] * s, rz: c.emprise[1] * s, k: 0.22 * s,
        });
      }
    }

    // 4. crochets de sélection
    if (selection) {
      if (survole !== indexSurvol) {
        indexSurvol = survole;
        selection.montrer(survole >= 0 ? corps[survole].mesh : null, survole >= 0 ? corps[survole].libelle : '');
      }
      selection.update(dt);
    }
    if (ombres && typeof ombres.update === 'function') ombres.update();
  }

  return {
    groupe,
    objets,
    update,
    setEchelle,
    dispose() {
      if (libere) return;
      libere = true;
      if (selection) selection.dispose();
      for (const g of geos.values()) { try { g.dispose(); } catch (e) { /* rien */ } }
      geos.clear();
      if (matsPropres) matsPropres.dispose();
      if (groupe.parent) groupe.parent.remove(groupe);
      groupe.clear();
      corps.length = 0;
      objets.length = 0;
    },
  };
}

// ================================================================ emplacement vide « … à venir » (§4.5, §6.7)

function textureOmbreCarte(ctx) {
  const c = creerCanvas(256, 128);
  const g = c.getContext('2d');
  g.clearRect(0, 0, 256, 128);
  // seule l'ombre du rectangle est visible (forme déportée hors du canvas) : flou portable partout.
  // Mode sombre : ombre noire (toujours plus sombre que le fond, jamais de halo clair)
  g.save();
  g.shadowColor = 'rgba(0,0,0,1)';
  g.shadowBlur = 16;
  g.shadowOffsetX = 600;
  g.shadowOffsetY = 0;
  g.fillStyle = '#000000';
  cheminArrondi(g, 24 - 600, 22, 208, 84, 10);
  g.fill();
  g.restore();
  return textureCanvas(ctx, c);
}

/**
 * creerEmplacement(ctx, { largeur, hauteur, texte = 'Capture à venir', accent = '#FFFFFF', fond = '#141822', materiaux })
 *   → { groupe, setImage(url) → Promise<boolean>, dispose() }
 * Carte (MeshStandard blanc cassé de la palette, 6 cm de plus que la face tout autour, épaisseur 0,06), face
 * MeshBasic + carte de largeur × hauteur (remplissage `fond`, sombre par défaut ; bord tireté accent à α 0,55 ;
 * libellé Outfit 500 #C4C9D4, clair) posée 0,042 m devant l'origine, ombre portée de carte 0,25 m derrière.
 * Origine du groupe = centre de la carte ; il regarde +z. Un chapitre peut passer son propre fond / accent.
 * setImage(url) remplace l'emplacement par l'image (remplissage « cover ») ; jamais d'image inventée.
 * Option hors contrat : materiaux (palette de creerMateriaux, sinon un blanc propre est créé et libéré).
 */
export function creerEmplacement(ctx, { largeur = 4, hauteur = 2.25, texte = 'Capture à venir', accent = '#FFFFFF', fond = '#141822', materiaux = null } = {}) {
  const basse = !!(ctx && ctx.qualite === 'basse');
  const l = Math.max(0.1, Number(largeur) || 4);
  const h = Math.max(0.1, Number(hauteur) || 2.25);
  const BORD = 0.06, EP = 0.06;

  const groupe = new THREE.Group();
  groupe.name = 'studio-emplacement';

  let matCarte = materiaux && materiaux.blanc;
  let matPropre = null;
  if (!matCarte) {
    matPropre = new THREE.MeshStandardMaterial({ color: '#E9ECF2', roughness: 0.85, metalness: 0, envMapIntensity: 0.35 });
    matPropre.name = 'studio-blanc';
    matCarte = matPropre;
  }

  // carte blanche (dépasse la face de 6 cm tout autour)
  const geoCarte = new THREE.BoxGeometry(l + 2 * BORD, h + 2 * BORD, EP);
  const carte = new THREE.Mesh(geoCarte, matCarte);
  carte.name = 'emplacement-carte';
  carte.castShadow = false;
  carte.receiveShadow = false;

  // face : texture canvas, 1024 sur le grand côté (512 en basse) ; une face paysage garde 1024 de large et la
  // même hauteur qu'avant, une face portrait (téléphone 1,38 × 2,99) passe de 1024 × 2219 à 473 × 1024
  const COTE = basse ? 512 : 1024;
  const W = l >= h ? COTE : Math.max(8, Math.round(COTE * l / h));
  const H = l >= h ? Math.max(8, Math.round(COTE * h / l)) : COTE;
  const cv = creerCanvas(W, H);
  const tex = textureCanvas(ctx, cv);
  const s = Math.max(W, H) / 1024;
  const taillePolice = Math.max(12, Math.round(44 * s));
  let taille = taillePolice;
  const SPEC_POLICE = '500 ' + taillePolice + 'px ' + POLICE;
  let libere = false, imagePosee = false;
  // face claire ou sombre (luminance relative du remplissage) : choisit la couleur du libellé
  let faceClaire = false;
  try {
    const cf = new THREE.Color(fond);
    faceClaire = 0.2126 * cf.r + 0.7152 * cf.g + 0.0722 * cf.b > 0.35;
  } catch (e) { faceClaire = false; }

  function dessinerVide() {
    if (libere || imagePosee) return;
    const g = cv.getContext('2d');
    const libelle = String(texte || '');
    g.save();
    g.setLineDash([]);
    g.globalAlpha = 1;
    g.fillStyle = fond;
    g.fillRect(0, 0, W, H);
    const m = 24 * s, lw = Math.max(1, 2 * s);
    g.globalAlpha = 0.55;
    g.strokeStyle = accent;
    g.lineWidth = lw;
    g.setLineDash([14 * s, 10 * s]);
    g.strokeRect(m + lw / 2, m + lw / 2, W - 2 * m - lw, H - 2 * m - lw);
    g.setLineDash([]);
    g.globalAlpha = 1;
    // OMEGA (sombre) : libellé clair (texte secondaire de la charte), lisible sur la face sombre par défaut ;
    // filet de sécurité : un chapitre qui passerait une face claire garde un libellé lisible (gris foncé)
    g.fillStyle = faceClaire ? '#4A5160' : '#C4C9D4';
    // libellé réduit par pas de 2 px s'il déborde d'une face étroite ; on repart de la taille nominale à chaque
    // dessin (le redessin à l'arrivée de la police mesure à nouveau)
    taille = taillePolice;
    g.font = SPEC_POLICE;
    while (g.measureText(libelle).width > W - 72 * s && taille > 12) { taille -= 2; g.font = '500 ' + taille + 'px ' + POLICE; }
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(libelle, W / 2, H / 2);
    g.restore();
    tex.needsUpdate = true;
  }
  dessinerVide();
  apresPolice(SPEC_POLICE, dessinerVide);

  const geoFace = new THREE.PlaneGeometry(l, h);
  const matFace = new THREE.MeshBasicMaterial({
    map: tex, transparent: true, fog: true,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,     // état GL : aucun programme en plus
  });
  matFace.name = 'emplacement-face';
  const face = new THREE.Mesh(geoFace, matFace);
  face.name = 'emplacement-face';
  face.position.z = EP / 2 + 0.012;

  // ombre portée de carte : décalée (+0,12 ; −0,22 ; −0,25), échelle 1,08, opacité 0,16
  const texOmbre = textureOmbreCarte(ctx);
  const geoOmbre = new THREE.PlaneGeometry((l + 2 * BORD) * 1.08, (h + 2 * BORD) * 1.08);
  const matOmbre = new THREE.MeshBasicMaterial({ map: texOmbre, transparent: true, opacity: 0.16, depthWrite: false, fog: true });
  matOmbre.name = 'emplacement-ombre';
  const ombre = new THREE.Mesh(geoOmbre, matOmbre);
  ombre.name = 'emplacement-ombre';
  ombre.position.set(0.12, -0.22, -0.25);
  ombre.raycast = () => {};

  groupe.add(ombre, carte, face);

  function chargerImage(url) {
    if (ctx && ctx.charger && typeof ctx.charger.image === 'function') return ctx.charger.image(url);
    return new Promise((ok, ko) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => ok(img);
      img.onerror = () => ko(new Error('image introuvable : ' + url));
      img.src = url;
    });
  }

  function setImage(url) {
    if (libere || typeof url !== 'string' || !url.trim()) return Promise.resolve(false);
    return Promise.resolve(chargerImage(url.trim())).then((img) => {
      if (libere || !img) return false;
      const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
      if (!(iw > 0 && ih > 0)) return false;
      const k = Math.max(W / iw, H / ih);                       // « cover »
      const dw = iw * k, dh = ih * k;
      const g = cv.getContext('2d');
      g.clearRect(0, 0, W, H);
      g.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
      imagePosee = true;
      tex.needsUpdate = true;
      return true;
    }).catch((e) => {
      console.warn('[studio] emplacement : image non chargée', e);
      return false;
    });
  }

  return {
    groupe,
    setImage,
    dispose() {
      if (libere) return;
      libere = true;
      if (groupe.parent) groupe.parent.remove(groupe);
      geoCarte.dispose();
      geoFace.dispose();
      geoOmbre.dispose();
      matFace.dispose();
      matOmbre.dispose();
      tex.dispose();
      texOmbre.dispose();
      if (matPropre) matPropre.dispose();
      groupe.clear();
    },
  };
}

// ================================================================ plans de caméra (§2.8)

function preparerPlansStudio(liste) {
  const items = (Array.isArray(liste) ? liste : []).map((x) => {
    if (!x || typeof x !== 'object' || !Number.isFinite(+x.p)) return null;
    const position = versV3(x.position, new THREE.Vector3());
    const cible = x.cible ? versV3(x.cible, new THREE.Vector3()) : position.clone().add(new THREE.Vector3(0, 0, -10));
    return { p: +x.p, position, cible, fov: Number.isFinite(+x.fov) ? +x.fov : 34 };
  }).filter(Boolean).sort((a, b) => a.p - b.p);
  if (!items.length) {
    items.push({ p: 0, position: new THREE.Vector3(0, 3.45, 26), cible: new THREE.Vector3(0, 3.45, 2), fov: 34 });
  }
  const n = items.length;
  if (n === 1) return { n, constant: items[0] };
  return {
    n,
    constant: null,
    ps: items.map((x) => x.p),
    fovs: items.map((x) => x.fov),
    courbePos: new THREE.CatmullRomCurve3(items.map((x) => x.position), false, 'centripetal'),
    courbeCib: new THREE.CatmullRomCurve3(items.map((x) => x.cible), false, 'centripetal'),
  };
}

function echantillonnerStudio(pl, p, out) {
  if (pl.constant) {
    out.position.copy(pl.constant.position);
    out.cible.copy(pl.constant.cible);
    out.fov = pl.constant.fov;
    out.roulis = 0;
    return out;
  }
  const ps = pl.ps, n = pl.n;
  const x = clamp(Number.isFinite(+p) ? +p : 0, ps[0], ps[n - 1]);
  let k = 0;
  while (k < n - 2 && x >= ps[k + 1]) k++;
  const span = ps[k + 1] - ps[k];
  const f = span > 1e-9 ? clamp((x - ps[k]) / span, 0, 1) : 1;
  const u = (k + f) / (n - 1);                    // la clé j est atteinte en u = j / (n − 1)
  pl.courbePos.getPoint(u, out.position);
  pl.courbeCib.getPoint(u, out.cible);
  out.fov = pl.fovs[k] + (pl.fovs[k + 1] - pl.fovs[k]) * smoothstep(0, 1, f);
  out.roulis = 0;
  return out;
}

/**
 * creerCameraPlans(plans, plansPortrait = null) → (p, out) => out
 * plans : [{ p, position: [x,y,z], cible: [x,y,z], fov }]. Positions et cibles sur une Catmull-Rom centripète,
 * clé j en u = j/(n−1), p linéaire sur chaque segment ; fov en smoothstep entre deux clés ; roulis nul.
 * Portrait (innerWidth < innerHeight) : plansPortrait s'il est fourni.
 * out reçoit position et cible (Vector3, créés s'ils manquent), fov et roulis.
 */
export function creerCameraPlans(plans, plansPortrait = null) {
  const paysage = preparerPlansStudio(plans);
  const portrait = Array.isArray(plansPortrait) && plansPortrait.length ? preparerPlansStudio(plansPortrait) : null;
  return function (p, out) {
    const o = out && typeof out === 'object' ? out : {};
    if (!(o.position && o.position.isVector3)) o.position = new THREE.Vector3();
    if (!(o.cible && o.cible.isVector3)) o.cible = new THREE.Vector3();
    const enPortrait = !!portrait && typeof window !== 'undefined' && window.innerWidth < window.innerHeight;
    return echantillonnerStudio(enPortrait ? portrait : paysage, p, o);
  };
}
