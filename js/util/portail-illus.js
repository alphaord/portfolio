// js/util/portail-illus.js — Illustrations des champs de portail : « l'image du monde avant d'y entrer ».
// OMEGA (04/12) : nouveau module, appelé par portail.js (programme « portail-vue-v2 »).
//
// Chaque monde (code, depthblitz, video, design, contact) a TROIS couches dessinées au Canvas 2D au premier usage,
// posées à trois profondeurs derrière la feuille (fond, plan médian, avant) : portail.js les échantillonne via
// couche(d), d'où la parallaxe quand la caméra bouge. Les textures sont mises en cache au niveau du module et
// PARTAGÉES par tous les portails d'un même monde (comptage de références) ; elles sont libérées quand le dernier
// portail du monde disparaît. Le hub (réservé) n'a pas d'illustration : textures vides.
//
//  - prendreIllus(id, ctx) → entrée { u } : u = uniforms PARTAGÉS, à lier par référence dans le matériau :
//      uC0, uC1, uC2 : textures des couches (fond, médian, avant) ;
//      uProf : profondeur de chaque couche (m derrière la feuille) ;
//      uEch : demi-taille de chaque couche / demi-ouverture du champ (1 = la couche couvre exactement l'ouverture) ;
//      uParamA, uParamB, uParamC : positions des éléments animés par le shader (curseur, frappe, tête de lecture,
//      gemmes…), en m dans le repère de leur couche (origine au centre, y vers le haut) ; valeurs neutres tant que la
//      couche n'est pas dessinée (rien d'animé ne flotte au milieu d'un champ vide) ;
//  - rendreIllus(entree) : rend la référence (libère tout ~3 s après le dernier portail du monde : un aller-retour
//    de défilement ne redessine rien) ;
//  - etatIllus() → { file, images } : travail restant (utile au banc de test).
// OMEGA (04/12, relecture) : cache par monde ET par qualité ; dessin découpé en étapes courtes (requestIdleCallback) :
// dessin, relecture par bandes + conversion, puis envoi au GPU hors rendu (renderer.initTexture) ; les couches qui
// montrent une image attendent son arrivée (au plus ~1,5 s) au lieu d'être redessinées à chaque image reçue ; les
// textes ne sont redessinés qu'une fois, quand Outfit arrive.
//
// Couleurs : une toile 2D est en sRGB et prémultipliée. Pour un filtrage juste (mipmaps, bords anticrénelés, voiles
// semi-transparents), chaque couche est relue (getImageData) puis convertie en « linéaire prémultiplié, réencodé en
// sRGB » : DataTexture en SRGBColorSpace, le GPU décode en RVB linéaire prémultiplié et le shader pose la couche par
// col · (1 − a) + rgb. Sans cette conversion, un trait blanc vu de loin (mipmap) virerait au gris.
// Dessin étalé dans le temps (étapes de quelques ms, aux moments creux) : la scène n'attend jamais une illustration ;
// une couche pas encore dessinée est une texture vide (transparente) et le champ montre alors son fond procédural.
// Images (sous-marin, miniatures, Trip Ice) : chargées à part ; en cas d'échec, un repli dessiné la remplace.
// Textes : redessinés quand Outfit arrive (document.fonts), une seule fois par couche.
// Aucun texte affiché ne porte de nom, d'adresse, ni de chiffre inventé.

import * as THREE from 'three';

// ---------------------------------------------------------------- constantes

const DEMI_X = 1.80, DEMI_Y = 2.545;             // demi-ouverture du champ (m) : identique à portail.js
const BL = 1024, BH = 1448;                       // repère de dessin (px de la qualité normale, rapport A)
const POLICE = '"Outfit", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

function url(rel) {
  try { return new URL(rel, import.meta.url).href; } catch (e) { return rel; }
}
const IMG = {
  icone400: url('../../assets/depth-blitz-icone-400.webp'),     // icône officielle de l'application
  icone800: url('../../assets/depth-blitz-icone-800.webp'),
  chaine: url('../../assets/alpha-logo-460.webp'),              // photo et lettrage de la chaîne
  alpha: url('../../assets/portes/alpha.webp'),
  cube: url('../../assets/portes/cube-3d.webp'),
};

// ---------------------------------------------------------------- petits outils


function rvb(hex) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgba(hex, a) {
  const c = rvb(hex);
  return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';
}

// rectangle arrondi (sans roundRect, pour les navigateurs anciens)
function rr(g, x, y, l, h, r) {
  const q = Math.max(0, Math.min(r, l / 2, h / 2));
  g.beginPath();
  g.moveTo(x + q, y);
  g.lineTo(x + l - q, y);
  g.quadraticCurveTo(x + l, y, x + l, y + q);
  g.lineTo(x + l, y + h - q);
  g.quadraticCurveTo(x + l, y + h, x + l - q, y + h);
  g.lineTo(x + q, y + h);
  g.quadraticCurveTo(x, y + h, x, y + h - q);
  g.lineTo(x, y + q);
  g.quadraticCurveTo(x, y, x + q, y);
  g.closePath();
}


// ================================================================ les cinq images (OMEGA, 18/12, demande de Paul)
// « Juste l'icône et c'est tout » : UNE image par monde, qu'on reconnaît du premier coup, centrée sur un fond uni
// (dégradé du shader). Code : logos HTML, CSS, JS ; Depth Blitz : icône officielle de l'application ; Vidéo : photo et
// nom de la chaîne ; Design et 3D : un cube rendu dans Blender ; Contact : une enveloppe. L'ombre douce est sur une
// couche plus profonde : l'image se détache du fond quand la caméra bouge.
// Repère : 1024 × 1448, centre (512, 724).

const CX = 512, CY = 724;

function ligne(g, points, ep, couleur) {
  g.strokeStyle = couleur;
  g.lineWidth = ep;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.stroke();
}
// bloc arrondi avec sa tranche
function bloc(g, x, y, l, h, r, couleur, tranche, ep = 34) {
  g.fillStyle = tranche;
  rr(g, x, y + ep, l, h, r); g.fill();
  g.fillStyle = couleur;
  rr(g, x, y, l, h, r); g.fill();
}
// chiffre ou lettres dessinés (sans police : aucun rechargement)
function trace(g, d, x, y, k, couleur) {
  g.save(); g.translate(x, y); g.scale(k, k); g.fillStyle = couleur; g.fill(new Path2D(d), 'evenodd'); g.restore();
}

// Code : les trois logos du web. Tracés d'origine dans un carré de 512
const LOGO = {
  ecu: 'M71 460L30 0H481L440 460 255 512Z',
  clair: 'M256 472L405 431 440 37H256Z',
  cinq: 'M114 94H397L392 150H176L181 208H387L371 382 255 414 139 382 132 293H188L192 338 255 355 318 338 325 265H129Z',
  trois: 'M114 94H397L371 382 256 414 139 382 132 293H188L192 338 256 355 318 338 325 265H129L124 208H331L336 150H119Z',
};
function pictoCode(g) {
  const ecu = (x, y, k, fonce, clair, chiffre) => {
    trace(g, LOGO.ecu, x, y, k, fonce); trace(g, LOGO.clair, x, y, k, clair); trace(g, chiffre, x, y, k, '#FFFFFF');
  };
  const K = 0.9;
  ecu(CX - 256 * K, 236, K, '#E44D26', '#F16529', LOGO.cinq);
  ecu(268 - 256 * K, 736, K, '#1572B6', '#33A9DC', LOGO.trois);
  // JS : carré jaune, lettres en bas à droite
  g.fillStyle = '#F7DF1E';
  rr(g, 552, 752, 420, 420, 26); g.fill();
  ligne(g, [[752, 946], [752, 1082]], 48, '#16181D');
  g.beginPath(); g.arc(704, 1082, 48, 0, Math.PI * 0.86); g.stroke();
  g.lineWidth = 46;
  g.beginPath();
  g.moveTo(916, 976); g.bezierCurveTo(890, 930, 812, 936, 812, 988); g.bezierCurveTo(812, 1052, 922, 1026, 922, 1086);
  g.bezierCurveTo(922, 1142, 828, 1146, 806, 1092);
  g.stroke();
}

// Depth Blitz : l'icône officielle de l'application, coins arrondis comme sur un téléphone
function pictoIcone(g, o) {
  const img = o.image(o.basse ? IMG.icone400 : IMG.icone800), T = 900, x = CX - T / 2, y = CY - T / 2;
  g.save();
  rr(g, x, y, T, T, T * 0.225);
  g.fillStyle = '#0A7BEA'; g.fill();
  g.clip();
  if (img) { g.imageSmoothingQuality = 'high'; g.drawImage(img, x, y, T, T); }
  g.restore();
}

// Vidéo : la photo de la chaîne et son nom
function pictoChaine(g, o) {
  const av = o.image(IMG.chaine), nom = o.image(IMG.alpha), y = 520, r = 322;
  g.fillStyle = '#FFFFFF';
  g.beginPath(); g.arc(CX, y, r + 22, 0, Math.PI * 2); g.fill();
  g.save();
  g.beginPath(); g.arc(CX, y, r, 0, Math.PI * 2); g.clip();
  g.fillStyle = '#15161A'; g.fillRect(CX - r, y - r, 2 * r, 2 * r);
  g.imageSmoothingQuality = 'high';
  if (av) g.drawImage(av, CX - r, y - r, 2 * r, 2 * r);
  g.restore();
  if (nom) { const l = 900, h = l * nom.naturalHeight / nom.naturalWidth; g.imageSmoothingQuality = 'high'; g.drawImage(nom, CX - l / 2, 918, l, h); }
}

// Design et 3D : le cube d'un logiciel 3D (arêtes sélectionnées, flèches X, Y, Z)
function pictoCube(g, o) {
  const img = o.image(IMG.cube), T = 1090;
  if (img) { g.imageSmoothingQuality = 'high'; g.drawImage(img, CX - T / 2, CY - T / 2, T, T); }
}

// Contact : une enveloppe
function pictoEnveloppe(g) {
  bloc(g, 112, 444, 800, 560, 70, '#FFD60A', '#C99200');
  ligne(g, [[172, 516], [CX, 788], [852, 516]], 46, '#12151C');
}

// l'ombre douce d'un symbole : dessiné hors de la toile, seule son ombre portée y tombe
const ombreDe = (dessin) => (g, o) => {
  const dec = Math.ceil(2 * o.W);
  if (typeof g.getTransform !== 'function') return;
  const M = g.getTransform();
  // une toile à part : une seule ombre pour tout le symbole
  const t = document.createElement('canvas'); t.width = o.W; t.height = o.H;
  const c = t.getContext('2d');
  c.setTransform(M.a, M.b, M.c, M.d, M.e, M.f);
  dessin(c, o);
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.shadowColor = 'rgba(6,8,24,0.55)';
  g.shadowBlur = 46 * o.s;
  g.shadowOffsetX = dec;
  g.shadowOffsetY = 46 * o.s;
  g.drawImage(t, -dec, 0);
  g.restore();
  t.width = t.height = 0;
};

// ================================================================ table des mondes

// d : profondeur (m derrière la feuille) ; e : demi-taille / demi-ouverture ; f : résolution (× 1024 × 1448) ;
// images(basse) : images montrées par la couche (son premier dessin les attend, au plus ATTENTE_IMAGES ms)
const RIEN = () => {};
const monde = (dessin, images) => [
  { d: 0.80, e: 1.10, f: 0.40, texte: false, dessiner: ombreDe(dessin), images },
  { d: 0.30, e: 1.00, f: 1.00, texte: false, dessiner: dessin, images },
  { d: 0.10, e: 1.00, f: 0.02, texte: false, dessiner: RIEN },
];
const PLANS = {
  code: monde(pictoCode),
  depthblitz: monde(pictoIcone, (b) => [b ? IMG.icone400 : IMG.icone800]),
  video: monde(pictoChaine, () => [IMG.chaine, IMG.alpha]),
  design: monde(pictoCube, () => [IMG.cube]),
  contact: monde(pictoEnveloppe),
};

// ================================================================ conversion couleur (sRGB droit → linéaire prémultiplié encodé sRGB)

let TABLE = null;
function table() {
  if (TABLE) return TABLE;
  const dec = new Float32Array(256);
  for (let i = 0; i < 256; i++) { const c = i / 255; dec[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  const enc = (x) => (x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055);
  TABLE = new Uint8Array(65536);
  for (let a = 0; a < 256; a++) {
    const k = a / 255;
    for (let c = 0; c < 256; c++) TABLE[a * 256 + c] = Math.round(enc(dec[c] * k) * 255);
  }
  return TABLE;
}
// src : pixels RGBA d'une bande ; dst : couche entière ; o0 : position de la bande dans dst (octets)
function convertir(src, dst, o0 = 0) {
  const L = table();
  for (let i = 0, n = src.length; i < n; i += 4) {
    const a = src[i + 3], j = o0 + i;
    if (a === 0) { dst[j] = 0; dst[j + 1] = 0; dst[j + 2] = 0; dst[j + 3] = 0; continue; }
    const o = a << 8;
    dst[j] = L[o + src[i]];
    dst[j + 1] = L[o + src[i + 1]];
    dst[j + 2] = L[o + src[i + 2]];
    dst[j + 3] = a;
  }
}

// ================================================================ cache, file de travail, images, polices

// Entrées par monde ET par qualité (OMEGA (04/12, relecture) : un passage du moteur en qualité basse ne fait plus
// partager des textures pleine taille aux nouveaux seuils) ; clé « id|h » ou « id|b ».
const ENTREES = new Map();
const DELAI_LIBERATION = 3000;    // ms : un seuil du même monde recréé entre-temps reprend tout tel quel
let VIDE = null;
function texVide() {
  if (!VIDE) {
    VIDE = new THREE.DataTexture(new Uint8Array(4), 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
    VIDE.colorSpace = THREE.SRGBColorSpace;
    VIDE.name = 'portail-illus-vide';
    VIDE.needsUpdate = true;
  }
  return VIDE;
}

// toile de dessin partagée (une couche à la fois)
let toile = null, g2d = null;
function toileDessin(W, H) {
  if (!toile) { toile = document.createElement('canvas'); g2d = null; }
  toile.width = W;                // remet aussi l'état du contexte à zéro
  toile.height = H;
  if (!g2d) g2d = toile.getContext('2d', { willReadFrequently: true });
  return g2d;
}
// OMEGA (04/12, relecture) : plus rien à dessiner : la mémoire de la toile (jusqu'à ~6 Mo, rendu logiciel) est rendue
function libererToile() {
  if (toile) { toile.width = 0; toile.height = 0; }
}

// OMEGA (04/12, relecture) : file de travail. Une couche à la fois, en ÉTAPES courtes posées aux moments creux
// (requestIdleCallback, délai maximal DELAI_ETAPE ms ; repli setTimeout) :
//   'dessin'  : Canvas 2D (la seule étape d'un bloc, ~5 à 40 ms selon la couche et la machine) ;
//   'lecture' : getImageData + conversion par bandes d'environ BANDE pixels (quelques ms chacune) ;
//   'envoi'   : texture marquée à jour puis envoyée au GPU par renderer.initTexture, HORS d'une image rendue
//               (sinon l'envoi et les mipmaps tomberaient dans le premier rendu où le seuil est visible).
// Les uParam ne sont posés qu'à l'envoi : un élément animé n'apparaît jamais avant sa couche.
const FILE = [];
let travail = null;               // { e, i, etape, y, params }
let planifie = false;
const DELAI_ETAPE = 120, BUDGET_MS = 10, BUDGET_REPLI_MS = 6, BANDE = 1 << 18;
const AVEC_RIC = typeof requestIdleCallback === 'function';

function demander(e, i) {
  if (e.mort) return;
  const c = e.couches[i];
  if (!c || c.enFile) return;
  c.enFile = true;
  FILE.push({ e, i });
  planifier();
}
function planifier() {
  if (planifie) return;
  planifie = true;
  if (AVEC_RIC) requestIdleCallback(traiter, { timeout: DELAI_ETAPE });
  else setTimeout(traiter, 24);
}
function traiter(echeance) {
  planifie = false;
  const t0 = performance.now();
  let budget = AVEC_RIC ? BUDGET_MS : BUDGET_REPLI_MS;
  if (echeance && typeof echeance.timeRemaining === 'function') {
    budget = echeance.didTimeout ? BUDGET_REPLI_MS : Math.max(3, Math.min(BUDGET_MS, echeance.timeRemaining()));
  }
  do {
    if (!travail) {
      while (FILE.length && !travail) {
        const { e, i } = FILE.shift();
        e.couches[i].enFile = false;
        if (!e.mort) travail = { e, i, etape: 'dessin', y: 0, params: {} };
      }
      if (!travail) break;
    }
    avancer(travail);             // au moins une étape par passage : le travail avance même sans moment creux
  } while (performance.now() - t0 < budget);
  if (travail || FILE.length) planifier();
  else libererToile();
}

function avancer(w) {
  const { e, i } = w;
  const c = e.couches[i];
  if (e.mort) { travail = null; return; }
  if (w.etape === 'dessin') {
    dessinerCouche(e, i, w);
    w.etape = 'lecture';
    w.y = 0;
    return;
  }
  if (w.etape === 'lecture') {
    if (!g2d) { w.etape = 'dessin'; return; }
    const h = Math.min(Math.max(8, Math.floor(BANDE / c.W)), c.H - w.y);
    let px = null;
    try {
      px = g2d.getImageData(0, w.y, c.W, h).data;
    } catch (err) {
      // toile « salie » (image d'une autre origine) : elle le reste même redimensionnée. OMEGA (04/12, relecture) :
      // on la JETTE (toileDessin en recrée une propre) et la couche est redessinée sans les images
      toile = null;
      g2d = null;
      if (e.sansImages || !(err && err.name === 'SecurityError')) {
        console.warn('[portail] illustration ' + e.id + ' / couche ' + i + ' illisible :', err);
        travail = null;
        return;
      }
      e.sansImages = true;
      w.etape = 'dessin';
      return;
    }
    if (!c.data) c.data = new Uint8Array(c.W * c.H * 4);
    convertir(px, c.data, w.y * c.W * 4);
    w.y += h;
    if (w.y >= c.H) w.etape = 'envoi';
    return;
  }
  // 'envoi'
  if (!c.tex) {
    c.tex = new THREE.DataTexture(c.data, c.W, c.H, THREE.RGBAFormat, THREE.UnsignedByteType);
    c.tex.name = 'portail-illus-' + e.id + '-' + i;
    configurerTexture(c.tex, e.aniso);
  }
  c.tex.needsUpdate = true;
  e.u['uC' + i].value = c.tex;
  for (const k of Object.keys(w.params)) e.u['uParam' + k].value.fromArray(w.params[k]);
  c.dessinee = true;
  const r = e.renderer;
  if (r && typeof r.initTexture === 'function') {
    try { r.initTexture(c.tex); } catch (err) { /* l'envoi se fera au prochain rendu */ }
  }
  travail = null;
}

// ---- images
const IMAGES = new Map();     // url → { img, etat: 'attente' | 'ok' | 'echec', abonnes: [{ e, i }], promesse }
const ATTENTE_IMAGES = 1500;  // ms : au-delà, la couche est dessinée sans l'image (redessinée à son arrivée)
function chargerImage(src) {
  let r = IMAGES.get(src);
  if (r) return r;
  r = { img: null, etat: 'attente', abonnes: [], promesse: null };
  IMAGES.set(src, r);
  r.promesse = new Promise((fini) => {
    const img = new Image();
    img.decoding = 'async';
    const fin = (ok) => {
      if (r.etat !== 'attente') return;
      r.etat = ok ? 'ok' : 'echec';
      r.img = ok ? img : null;
      const liste = r.abonnes;
      r.abonnes = [];
      for (const a of liste) redessinerBientot(a.e, a.i);    // réussite : image posée ; échec : repli dessiné
      fini();
    };
    img.onload = () => fin(!!(img.naturalWidth > 0));
    img.onerror = () => fin(false);
    img.src = src;
  });
  return r;
}
// pendant un dessin : l'image si elle est arrivée ; sinon la couche s'abonne (redessinée à son arrivée)
function suivreImage(src, e, i) {
  const r = chargerImage(src);
  if (r.etat === 'attente' && !r.abonnes.some((a) => a.e === e && a.i === i)) r.abonnes.push({ e, i });
  return r;
}
// redessins dus aux images arrivées en retard : groupés par entrée (~150 ms)
function redessinerBientot(e, i) {
  if (e.mort) return;
  e.aRedessiner.add(i);
  clearTimeout(e.minuteurImages);
  e.minuteurImages = setTimeout(() => {
    e.minuteurImages = 0;
    for (const k of e.aRedessiner) demander(e, k);
    e.aRedessiner.clear();
  }, 150);
}
// premier dessin d'une couche à images : quand toutes sont arrivées (ou ont échoué), au plus ATTENTE_IMAGES ms
function demanderApresImages(e, i, liste) {
  const recs = liste.map(chargerImage);
  if (recs.every((r) => r.etat !== 'attente')) { demander(e, i); return; }
  e.attente++;
  let fait = false, minuteur = 0;
  const lancer = () => {
    if (fait) return;
    fait = true;
    clearTimeout(minuteur);
    e.attente--;
    demander(e, i);
  };
  minuteur = setTimeout(lancer, ATTENTE_IMAGES);
  Promise.all(recs.map((r) => r.promesse)).then(lancer, lancer);
}

// ---- polices. OMEGA (04/12, relecture) : une couche de texte n'est redessinée QUE si elle a été dessinée sans
// Outfit (c.policeDessin === false), et seulement quand Outfit est chargée ; les trois déclencheurs partagent une
// seule temporisation ; l'écouteur ne réagit qu'à Outfit et se retire dès qu'elle est là.
const POIDS_TEXTE = ['400', '500', '600', '700', '800'];
let policesSuivies = false, minuteurPolice = 0, ecouteurPolices = null;
function outfitPrete() {
  try {
    const f = typeof document !== 'undefined' ? document.fonts : null;
    if (!f || typeof f.forEach !== 'function') return true;      // pas d'API : rien à attendre
    let chargee = false;
    f.forEach((ff) => { if (/outfit/i.test(ff.family) && ff.status === 'loaded') chargee = true; });
    if (!chargee) return false;
    return typeof f.check !== 'function' || POIDS_TEXTE.every((p) => f.check(p + ' 20px "Outfit"'));
  } catch (err) {
    return true;
  }
}
function planifierTextes() {
  clearTimeout(minuteurPolice);
  minuteurPolice = setTimeout(redessinerTextes, 80);
}
function redessinerTextes() {
  minuteurPolice = 0;
  if (!outfitPrete()) return;
  for (const e of ENTREES.values()) e.couches.forEach((c, i) => { if (c.texte && c.policeDessin === false) demander(e, i); });
  // Outfit est là : toute couche dessinée désormais l'utilisera
  if (ecouteurPolices) {
    try { document.fonts.removeEventListener('loadingdone', ecouteurPolices); } catch (err) { /* rien */ }
    ecouteurPolices = null;
  }
}
function suivrePolices() {
  if (policesSuivies) return;
  policesSuivies = true;
  try {
    const f = typeof document !== 'undefined' ? document.fonts : null;
    if (!f) return;
    if (f.ready && typeof f.ready.then === 'function') f.ready.then(planifierTextes, () => {});
    if (typeof f.addEventListener === 'function') {
      ecouteurPolices = (ev) => {
        const faces = ev && ev.fontfaces ? Array.from(ev.fontfaces) : [];
        if (faces.some((ff) => /outfit/i.test(ff.family))) planifierTextes();
      };
      f.addEventListener('loadingdone', ecouteurPolices);
    }
    // Outfit demandée tout de suite (la feuille Google Fonts du site est chargée sans bloquer)
    if (typeof f.load === 'function') f.load('600 24px "Outfit"').then(planifierTextes, () => {});
  } catch (e) { /* polices de repli */ }
}

function configurerTexture(t, aniso) {
  t.colorSpace = THREE.SRGBColorSpace;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.flipY = false;                  // ligne 0 de la toile = v 0 : le shader retourne v
  t.premultiplyAlpha = false;       // déjà prémultipliée par convertir()
  t.unpackAlignment = 4;
  t.anisotropy = aniso;
}

// étape 'dessin' : la couche est dessinée sur la toile partagée (relue ensuite par bandes)
function dessinerCouche(e, i, w) {
  const c = e.couches[i];
  const g = toileDessin(c.W, c.H);
  const s = c.W / BL;
  g.setTransform(s, 0, 0, s, 0, 0);
  g.imageSmoothingEnabled = true;
  // la couche a-t-elle Outfit sous la main ? (sinon elle sera redessinée une fois, quand Outfit arrivera)
  c.policeDessin = !c.texte || outfitPrete();
  let enCadre = false;
  const kCouche = (2 * DEMI_X * c.e) / BL, kCadre = (2 * DEMI_X) / BL;     // m par px du repère de dessin
  const o = {
    s, basse: e.basse, memo: e.memo, W: c.W, H: c.H,
    // OMEGA (04/12, relecture) : après o.cadre(), mx / my / k suivent le repère du cadre (px de l'ouverture)
    get k() { return enCadre ? kCadre : kCouche; },
    mx: (x) => (x / BL - 0.5) * 2 * DEMI_X * (enCadre ? 1 : c.e),
    my: (y) => (0.5 - y / BH) * 2 * DEMI_Y * (enCadre ? 1 : c.e),
    param: (nom, a, b, cc, d) => { w.params[nom] = [a, b, cc, d]; },
    // repère « cadre » : on dessine en px de l'ouverture (1024 × 1448) quelle que soit la demi-taille e de la couche ;
    // la couche déborde alors du cadre de (e − 1) / 2 de chaque côté (marge de parallaxe)
    cadre: () => { enCadre = true; g.translate(BL / 2, BH / 2); g.scale(1 / c.e, 1 / c.e); g.translate(-BL / 2, -BH / 2); },
    // fondu des bords gauche et droit (part de la largeur), et du bas : rien ne se coupe net de biais
    fonduBords: (fx, fy) => {
      g.save();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalCompositeOperation = 'destination-in';
      const d = g.createLinearGradient(0, 0, c.W, 0);
      d.addColorStop(0, 'rgba(0,0,0,0)'); d.addColorStop(fx, 'rgba(0,0,0,1)');
      d.addColorStop(1 - fx, 'rgba(0,0,0,1)'); d.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = d;
      g.fillRect(0, 0, c.W, c.H);
      if (fy > 0) {
        const v = g.createLinearGradient(0, 0, 0, c.H);
        v.addColorStop(0, 'rgba(0,0,0,1)'); v.addColorStop(1 - fy, 'rgba(0,0,0,1)'); v.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = v;
        g.fillRect(0, 0, c.W, c.H);
      }
      g.restore();
    },
    image: (src) => {
      if (e.sansImages) return null;
      const r = suivreImage(src, e, i);
      return r.etat === 'ok' ? r.img : null;
    },
    echec: (src) => e.sansImages || (IMAGES.get(src) || {}).etat === 'echec',
  };
  try {
    c.dessiner(g, o);
  } catch (err) {
    console.warn('[portail] illustration ' + e.id + ' / couche ' + i + ' :', err);
  }
  // bord transparent de 2 px (et masque hors couche dans le shader) : rien n'est étiré hors de la couche
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = 'source-over';
  g.clearRect(0, 0, c.W, 2);
  g.clearRect(0, c.H - 2, c.W, 2);
  g.clearRect(0, 0, 2, c.H);
  g.clearRect(c.W - 2, 0, 2, c.H);
}

function creerEntree(id, ctx, cle) {
  const basse = !!(ctx && ctx.qualite === 'basse');
  let aniso = basse ? 2 : 8;
  try {
    const r = ctx && ctx.renderer;
    if (r && r.capabilities && typeof r.capabilities.getMaxAnisotropy === 'function') aniso = Math.max(1, Math.min(aniso, r.capabilities.getMaxAnisotropy()));
  } catch (e) { /* valeur par défaut */ }
  const plans = PLANS[id] || null;
  const vide = texVide();
  const e = {
    id, cle, ref: 0, basse, aniso, mort: false, sansImages: false, memo: {},
    renderer: (ctx && ctx.renderer) || null,           // envoi des textures hors rendu (initTexture)
    contenu: (ctx && ctx.contenu) || null,             // extraits de code : comme code.js
    attente: 0, aRedessiner: new Set(), minuteurImages: 0, minuteurLibere: 0,
    u: {
      uC0: { value: vide }, uC1: { value: vide }, uC2: { value: vide },
      uProf: { value: new THREE.Vector3(1, 1, 1) },
      uEch: { value: new THREE.Vector3(1, 1, 1) },
      uParamA: { value: new THREE.Vector4() },
      uParamB: { value: new THREE.Vector4() },
      uParamC: { value: new THREE.Vector4() },
    },
    couches: [],
  };
  if (plans) {
    const q = basse ? 0.5 : 1;
    e.u.uProf.value.set(plans[0].d, plans[1].d, plans[2].d);
    e.u.uEch.value.set(plans[0].e, plans[1].e, plans[2].e);
    e.couches = plans.map((p) => ({
      d: p.d, e: p.e, texte: p.texte, dessiner: p.dessiner,
      W: Math.max(16, Math.round(BL * p.f * q)), H: Math.max(16, Math.round(BH * p.f * q)),
      tex: null, data: null, enFile: false, dessinee: false, policeDessin: undefined,
    }));
    if (typeof document !== 'undefined') {
      suivrePolices();
      // ordre de dessin : le plan médian (le sujet) d'abord, puis l'avant, puis le fond
      [1, 2, 0].forEach((i) => {
        const liste = plans[i].images ? plans[i].images(basse) : [];
        if (liste.length) demanderApresImages(e, i, liste);
        else demander(e, i);
      });
    }
  }
  return e;
}

/** prendreIllus(id, ctx) → entrée partagée du monde, à la qualité de ctx (une référence de plus). */
export function prendreIllus(id, ctx) {
  const cle = id + '|' + (ctx && ctx.qualite === 'basse' ? 'b' : 'h');
  let e = ENTREES.get(cle);
  if (e && e.mort) e = null;
  if (!e) {
    e = creerEntree(id, ctx, cle);
    ENTREES.set(cle, e);
  }
  if (e.minuteurLibere) { clearTimeout(e.minuteurLibere); e.minuteurLibere = 0; }    // libération annulée
  if (!e.renderer && ctx && ctx.renderer) e.renderer = ctx.renderer;
  e.ref++;
  return e;
}

/** rendreIllus(entree) : une référence de moins ; ~3 s après le dernier portail du monde, tout est libéré. */
export function rendreIllus(e) {
  if (!e || e.mort) return;
  e.ref = Math.max(0, e.ref - 1);
  if (e.ref > 0 || e.minuteurLibere) return;
  e.minuteurLibere = setTimeout(() => {
    e.minuteurLibere = 0;
    if (e.ref <= 0) liberer(e);
  }, DELAI_LIBERATION);
}

function liberer(e) {
  if (e.mort) return;
  e.mort = true;
  if (ENTREES.get(e.cle) === e) ENTREES.delete(e.cle);
  clearTimeout(e.minuteurImages);
  e.aRedessiner.clear();
  for (let k = FILE.length - 1; k >= 0; k--) if (FILE[k].e === e) FILE.splice(k, 1);
  if (travail && travail.e === e) travail = null;
  for (const c of e.couches) {
    if (c.tex) { try { c.tex.dispose(); } catch (err) { /* rien */ } }
    c.tex = null;
    c.data = null;
    c.enFile = false;
  }
  for (const k of ['uC0', 'uC1', 'uC2']) e.u[k].value = texVide();
  if (!ENTREES.size) {
    // plus aucun portail : la petite texture vide, les images décodées (sauf celles encore en route) et la toile
    // sont rendues ; tout se recharge si un portail revient
    if (VIDE) { try { VIDE.dispose(); } catch (err) { /* rien */ } }
    for (const [src, r] of IMAGES) if (r.etat !== 'attente') IMAGES.delete(src);
    if (!travail && !FILE.length) libererToile();
  }
}

/** etatIllus() → { file, images } : couches à dessiner (ou qui attendent leurs images), images en route. */
export function etatIllus() {
  let images = 0, file = FILE.length + (travail ? 1 : 0);
  for (const r of IMAGES.values()) if (r.etat === 'attente') images++;
  for (const e of ENTREES.values()) file += e.attente + (e.minuteurImages ? 1 : 0);
  if (minuteurPolice) file++;
  return { file, images };
}
