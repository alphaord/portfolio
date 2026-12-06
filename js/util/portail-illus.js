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
const MONO = "ui-monospace, 'Cascadia Code', Consolas, 'SFMono-Regular', Menlo, monospace";
const POLICE = '"Outfit", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

function url(rel) {
  try { return new URL(rel, import.meta.url).href; } catch (e) { return rel; }
}
const IMG = {
  sous400: url('../../assets/depth-blitz-sub-mat-400.webp'),
  sous800: url('../../assets/depth-blitz-sub-mat-800.webp'),
  cirque: url('../../assets/videos/digital-circus.webp'),
  reve: url('../../assets/videos/reve-de-l-autre.webp'),
  dors: url('../../assets/videos/je-dors-enfin.webp'),
  trip: url('../../assets/projets/trip-ice-760.webp'),
};

// ---------------------------------------------------------------- petits outils

function alea(graine) {
  let a = (graine * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const borne = (x, a, b) => Math.max(a, Math.min(b, x));

function rvb(hex) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgba(hex, a) {
  const c = rvb(hex);
  return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';
}
// mélange de deux couleurs hex (k = 0 → a, 1 → b)
function melange(a, b, k) {
  const x = rvb(a), y = rvb(b);
  const c = (i) => Math.round(x[i] + (y[i] - x[i]) * k);
  return 'rgb(' + c(0) + ',' + c(1) + ',' + c(2) + ')';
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
// rectangle arrondi en haut seulement (onglets)
function rrHaut(g, x, y, l, h, r) {
  const q = Math.max(0, Math.min(r, l / 2, h));
  g.beginPath();
  g.moveTo(x, y + h);
  g.lineTo(x, y + q);
  g.quadraticCurveTo(x, y, x + q, y);
  g.lineTo(x + l - q, y);
  g.quadraticCurveTo(x + l, y, x + l, y + q);
  g.lineTo(x + l, y + h);
  g.closePath();
}

// ombre portée (shadowBlur et décalage sont en pixels de la toile : ils ne suivent pas la transformation)
function ombre(g, o, couleur, flou, dy) {
  g.shadowColor = couleur;
  g.shadowBlur = flou * o.s;
  g.shadowOffsetX = 0;
  g.shadowOffsetY = dy * o.s;
}
function sansOmbre(g) {
  g.shadowColor = 'rgba(0,0,0,0)';
  g.shadowBlur = 0;
  g.shadowOffsetX = 0;
  g.shadowOffsetY = 0;
}
const AVEC_ESPACEMENT = typeof CanvasRenderingContext2D !== 'undefined' && 'letterSpacing' in CanvasRenderingContext2D.prototype;
function espacement(g, px) {
  if (AVEC_ESPACEMENT) g.letterSpacing = px + 'px';
}
function police(g, poids, taille, famille) {
  g.font = poids + ' ' + taille + 'px ' + (famille || POLICE);
}
// halo radial doux
function halo(g, x, y, r, hex, a) {
  const d = g.createRadialGradient(x, y, 0, x, y, r);
  d.addColorStop(0, rgba(hex, a));
  d.addColorStop(0.45, rgba(hex, a * 0.45));
  d.addColorStop(1, rgba(hex, 0));
  g.fillStyle = d;
  g.fillRect(x - r, y - r, 2 * r, 2 * r);
}
// image en « cover » dans un rectangle
function couvrir(g, img, x, y, l, h, ax = 0.5, ay = 0.5) {
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  const k = Math.max(l / iw, h / ih);
  const sw = l / k, sh = h / k;
  g.drawImage(img, (iw - sw) * ax, (ih - sh) * ay, sw, sh, x, y, l, h);
}
// étoile à quatre branches (étincelle)
function etoile4(g, x, y, R, finesse = 0.22) {
  const r = R * finesse;
  g.beginPath();
  g.moveTo(x, y - R);
  g.quadraticCurveTo(x + r, y - r, x + R, y);
  g.quadraticCurveTo(x + r, y + r, x, y + R);
  g.quadraticCurveTo(x - r, y + r, x - R, y);
  g.quadraticCurveTo(x - r, y - r, x, y - R);
  g.closePath();
}
// coche (icône, sans dépendre d'un glyphe)
function coche(g, x, y, t, couleur, ep) {
  g.save();
  g.strokeStyle = couleur;
  g.lineWidth = ep;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x + t * 0.38, y + t * 0.36);
  g.lineTo(x + t, y - t * 0.42);
  g.stroke();
  g.restore();
}

// ---------------------------------------------------------------- coloration syntaxique (Palenight adouci)

const TEINTES = {
  mot: '#C792EA', type: '#FFCB6B', fonction: '#82AAFF', chaine: '#C3E88D', nombre: '#F78C6C',
  commentaire: '#6C74A8', ponctuation: '#89DDFF', membre: '#F07178', texte: '#DCE0FF', attribut: '#FFCB6B',
  balise: '#F07178', attr: '#FFCB6B', espace: '#DCE0FF',
};
const MOTS = {
  csharp: new Set(('public private protected internal class struct void float int bool double string var foreach in if '
    + 'else return new static using namespace for while true false null this readonly const override virtual get set').split(' ')),
  javascript: new Set(('const let var function return if else for of in new true false null undefined class import '
    + 'export from await async this typeof').split(' ')),
};

function colorer(ligne, langage) {
  const out = [];
  if (langage === 'html') {
    const re = /(<\/?)([A-Za-z][\w-]*)|([A-Za-z-]+)(?==)|(=)|("[^"]*"?)|(\/?>)|(\s+)|([^<>"=\s]+)|(.)/g;
    let m;
    while ((m = re.exec(ligne))) {
      if (m[1]) { out.push({ t: m[1], k: 'ponctuation' }); out.push({ t: m[2], k: 'balise' }); }
      else if (m[3]) out.push({ t: m[3], k: 'attr' });
      else if (m[4] || m[6]) out.push({ t: m[0], k: 'ponctuation' });
      else if (m[5]) out.push({ t: m[5], k: 'chaine' });
      else if (m[7]) out.push({ t: m[7], k: 'espace' });
      else out.push({ t: m[0], k: 'texte' });
    }
    return out;
  }
  const mots = MOTS[langage] || MOTS.javascript;
  const re = /(\/\/.*$)|("(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?|`[^`]*`?)|(\d+(?:\.\d+)?f?)|([A-Za-z_$][\w$]*)|(\s+)|(=>|[^\sA-Za-z_$\d])/g;
  let m, prec = '';
  while ((m = re.exec(ligne))) {
    const t = m[0];
    let k = 'ponctuation';
    if (m[1]) k = 'commentaire';
    else if (m[2]) k = 'chaine';
    else if (m[3]) k = 'nombre';
    else if (m[4]) {
      if (mots.has(t)) k = 'mot';
      else if (prec === '[' && langage === 'csharp') k = 'attribut';
      else if (/^\s*\(/.test(ligne.slice(re.lastIndex))) k = 'fonction';
      else if (prec === '.') k = 'membre';
      else if (/^[A-Z]/.test(t)) k = 'type';
      else k = 'texte';
    } else if (m[5]) k = 'espace';
    out.push({ t, k });
    if (k !== 'espace') prec = t;
  }
  return out;
}

// Extraits : contenu.js (window.PORTFOLIO.code.extraits) avec un repli intégré
const REPLI_EXTRAITS = [
  {
    fichier: 'Aimant.cs', langage: 'csharp',
    texte: 'public class Aimant : MonoBehaviour {\n    [SerializeField] float rayon = 3.5f;\n    [SerializeField] float force = 12f;\n\n'
      + '    void Update() {\n        foreach (var gemme in Gemme.Actives) {\n            Vector3 d = transform.position - gemme.Position;\n'
      + '            if (d.sqrMagnitude < rayon * rayon)\n                gemme.Attirer(d.normalized * force * Time.deltaTime);\n'
      + '        }\n    }\n}',
  },
  {
    fichier: 'filtres.js', langage: 'javascript',
    texte: "const cartes = document.querySelectorAll('.carte');\ndocument.querySelectorAll('[data-filtre]').forEach((bouton) => {\n"
      + "  bouton.addEventListener('click', () => {\n    const cat = bouton.dataset.filtre;\n"
      + "    cartes.forEach((c) => { c.hidden = cat !== 'tout' && c.dataset.cat !== cat; });\n  });\n});",
  },
];

function normaliserExtrait(it) {
  const langage = ['csharp', 'javascript', 'html'].includes(it.langage) ? it.langage : 'javascript';
  let lignes = String(it.texte).replace(/\r/g, '').replace(/\t/g, '    ').split('\n');
  while (lignes.length && !lignes[lignes.length - 1].trim()) lignes.pop();
  // un fichier Unity commence par son using : vrai détail d'éditeur, et une ligne de plus à colorer
  if (langage === 'csharp' && !/^\s*using\s/.test(lignes.find((l) => l.trim()) || '')) lignes = ['using UnityEngine;', ''].concat(lignes);
  if (lignes.length > 16) lignes = lignes.slice(0, 16);
  const fichier = typeof it.fichier === 'string' && it.fichier.trim() ? it.fichier.trim().slice(0, 28) : (langage === 'csharp' ? 'Script.cs' : 'script.js');
  return { fichier, langage, lignes };
}
// OMEGA (04/12, relecture) : d'abord le contenu fourni par le moteur (ctx.contenu, comme code.js), puis
// window.PORTFOLIO, puis le repli intégré
function extraits(contenu) {
  const res = [];
  const lire = (c) => {
    const x = c && c.code && c.code.extraits;
    if (Array.isArray(x)) for (const it of x) if (it && typeof it.texte === 'string' && it.texte.trim()) res.push(normaliserExtrait(it));
  };
  try { lire(contenu); } catch (e) { /* contenu illisible */ }
  if (!res.length) { try { lire(typeof window !== 'undefined' ? window.PORTFOLIO : null); } catch (e) { /* contenu absent : repli */ } }
  if (!res.length) res.push(normaliserExtrait(REPLI_EXTRAITS[0]));
  if (res.length < 2) res.push(normaliserExtrait(res[0].langage === 'javascript' ? REPLI_EXTRAITS[0] : REPLI_EXTRAITS[1]));
  return res;
}
// indentation de 4 → 2 espaces (les lignes longues tiennent sans réduire la police)
function reindenter(lignes) {
  return lignes.map((l) => {
    const n = l.length - l.trimStart().length;
    return ' '.repeat(Math.floor(n / 2)) + l.trimStart();
  });
}

// ================================================================ fenêtre d'éditeur de code

const ACCENT_CODE = '#5865F2';

/**
 * Dessine une fenêtre d'éditeur ; renvoie { h, curseur: { x, y, l, h } } (px du repère de dessin).
 * brume (0..1) mélange toutes les teintes vers le blurple : la fenêtre recule (perspective atmosphérique).
 */
function fenetreCode(g, o, { x, y, l, ex, fsMax = 22, brume = 0, minimap = true, statut = true, filAriane = true, second = '' }) {
  const T = (hex) => (brume > 0 ? melange(hex, ACCENT_CODE, brume) : hex);
  // police : la plus grande (≤ fsMax) qui fait tenir la ligne la plus longue ; sinon indentation de 2
  const gout = Math.round(fsMax * 3.3), mini = minimap ? 70 : 0, padG = Math.round(fsMax * 0.9);
  const largeurCode = l - gout - mini - padG * 2;
  police(g, 500, 100, MONO);
  const cw100 = g.measureText('MMMMMMMMMM').width / 10;
  const ajuster = (ls) => Math.min(fsMax, Math.floor(largeurCode / ((Math.max(1, ...ls.map((s) => s.length)) * cw100) / 100)));
  let lignes = ex.lignes;
  let fs = ajuster(lignes);
  if (fs < fsMax * 0.86) { const r2 = reindenter(lignes); const f2 = ajuster(r2); if (f2 > fs) { lignes = r2; fs = f2; } }
  fs = Math.max(11, fs);
  const cw = (cw100 * fs) / 100;
  const LH = Math.round(fs * 1.62);
  const hTitre = Math.round(fsMax * 2.85), hFil = filAriane ? Math.round(fsMax * 1.65) : 0;
  const pad = Math.round(fsMax * 0.75), hStatut = statut ? Math.round(fsMax * 1.75) : 0;
  const h = hTitre + hFil + pad * 2 + lignes.length * LH + hStatut;
  const R = Math.round(fsMax * 1.15);

  // ligne courante : la plus longue (le curseur clignote à sa fin)
  let iCur = 0;
  lignes.forEach((s, i) => { if (s.trimEnd().length > lignes[iCur].trimEnd().length) iCur = i; });

  // ombres (large puis serrée) et corps
  g.save();
  g.fillStyle = T('#15172F');
  rr(g, x, y, l, h, R);
  ombre(g, o, brume > 0 ? 'rgba(20,24,90,0.30)' : 'rgba(10,12,58,0.50)', 90, 40);
  g.fill();
  ombre(g, o, brume > 0 ? 'rgba(20,24,90,0.22)' : 'rgba(10,12,58,0.40)', 22, 10);
  g.fill();
  g.restore();

  g.save();
  rr(g, x, y, l, h, R);
  g.clip();
  // barre de titre
  g.fillStyle = T('#0E1027');
  g.fillRect(x, y, l, hTitre);
  // pastilles
  const rp = fsMax * 0.4, yp = y + hTitre / 2;
  ['#FF5F57', '#FEBC2E', '#28C840'].forEach((c, i) => {
    g.beginPath();
    g.arc(x + fsMax * 1.55 + i * fsMax * 1.38, yp, rp, 0, Math.PI * 2);
    g.fillStyle = T(c);
    g.fill();
  });
  // onglet actif
  const xo = x + fsMax * 5.9, yo = y + hTitre * 0.2, ho = hTitre - hTitre * 0.2;
  police(g, 500, Math.round(fsMax * 0.86));
  const lo = g.measureText(ex.fichier).width + fsMax * 4.6;
  g.fillStyle = T('#15172F');
  rrHaut(g, xo, yo, lo, ho, fsMax * 0.5);
  g.fill();
  g.fillStyle = T('#7C86FF');
  g.fillRect(xo + fsMax * 0.3, yo, lo - fsMax * 0.6, Math.max(2, fsMax * 0.13));
  // icône du langage
  const ti = fsMax * 1.1, xi = xo + fsMax * 0.75, yi = yo + ho / 2 - ti / 2;
  const icone = { csharp: ['#9B6BFF', 'C#', '#FFFFFF'], javascript: ['#F7DF1E', 'JS', '#1A1A1A'], html: ['#E44D26', '<>', '#FFFFFF'] }[ex.langage];
  g.fillStyle = T(icone[0]);
  rr(g, xi, yi, ti, ti, ti * 0.24);
  g.fill();
  g.fillStyle = T(icone[2]);
  police(g, 800, Math.round(ti * 0.5));
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(icone[1], xi + ti / 2, yi + ti / 2 + 1);
  g.textAlign = 'left';
  police(g, 500, Math.round(fsMax * 0.86));
  g.fillStyle = T('#E7E9FF');
  g.fillText(ex.fichier, xi + ti + fsMax * 0.55, yo + ho / 2 + 1);
  // croix de fermeture
  const xc = xo + lo - fsMax * 1.0, yc = yo + ho / 2, tc = fsMax * 0.24;
  g.strokeStyle = T('#7C83B8');
  g.lineWidth = Math.max(1.5, fsMax * 0.08);
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(xc - tc, yc - tc); g.lineTo(xc + tc, yc + tc);
  g.moveTo(xc + tc, yc - tc); g.lineTo(xc - tc, yc + tc);
  g.stroke();
  // onglet voisin, éteint
  if (second) {
    g.fillStyle = T('#5E64A0');
    g.fillText(second, xo + lo + fsMax * 1.1, yo + ho / 2 + 1);
  }
  // fil d'Ariane
  if (filAriane) {
    const yf = y + hTitre + hFil / 2 + 1;
    const morceaux = ex.langage === 'csharp' ? ['Assets', 'Scripts', ex.fichier] : (ex.langage === 'javascript' ? ['js', ex.fichier] : [ex.fichier]);
    police(g, 400, Math.round(fsMax * 0.74));
    let xf = x + gout - fsMax * 0.8;
    morceaux.forEach((m, i) => {
      g.fillStyle = T(i === morceaux.length - 1 ? '#A3A9E0' : '#6970A6');
      g.fillText(m, xf, yf);
      xf += g.measureText(m).width;
      if (i < morceaux.length - 1) {
        g.fillStyle = T('#4D5488');
        g.fillText('  ›  ', xf, yf);
        xf += g.measureText('  ›  ').width;
      }
    });
  }
  // zone de code
  const top = y + hTitre + hFil + pad;
  const xCode = x + gout;
  // ligne courante surlignée
  g.fillStyle = T('#262A52');
  g.fillRect(x, top + iCur * LH, l - mini, LH);
  g.fillStyle = T('#7C86FF');
  g.fillRect(x, top + iCur * LH, Math.max(2, fsMax * 0.12), LH);
  // guides d'indentation
  const indent = lignes.some((s) => /^ {4}\S/.test(s)) ? 4 : 2;
  const niveaux = lignes.map((s, i) => {
    if (s.trim()) return Math.floor((s.length - s.trimStart().length) / indent);
    for (let j = i + 1; j < lignes.length; j++) if (lignes[j].trim()) return Math.floor((lignes[j].length - lignes[j].trimStart().length) / indent);
    return 0;
  });
  g.fillStyle = T('#2A2E57');
  niveaux.forEach((n, i) => {
    for (let k = 1; k <= n; k++) g.fillRect(xCode + (k - 1) * indent * cw + cw * 0.3, top + i * LH, Math.max(1, fs * 0.06), LH);
  });
  // numéros de ligne
  police(g, 500, Math.round(fs * 0.86), MONO);
  g.textAlign = 'right';
  g.textBaseline = 'middle';
  lignes.forEach((s, i) => {
    g.fillStyle = T(i === iCur ? '#C9CEFF' : '#4D5488');
    g.fillText(String(i + 1), xCode - fsMax * 1.1, top + i * LH + LH / 2 + 1);
  });
  g.textAlign = 'left';
  if (!brume) {
    // marques de gouttière : lignes ajoutées (vert) et modifiées (bleu), comme dans un éditeur suivi par git ;
    // point d'arrêt rouge devant la ligne qui précède la ligne courante
    const xg = xCode - fsMax * 0.62, lg = Math.max(2, fsMax * 0.16);
    const marque = (i0, n, c) => { g.fillStyle = c; g.fillRect(xg, top + i0 * LH + 2, lg, n * LH - 4); };
    if (iCur >= 2) marque(iCur - 2, 3, '#7EE787');
    if (iCur + 2 < lignes.length) marque(iCur + 1, 1, '#82AAFF');
    if (iCur >= 1) {
      g.beginPath();
      g.arc(x + fsMax * 0.85, top + (iCur - 1) * LH + LH / 2, fsMax * 0.3, 0, Math.PI * 2);
      g.fillStyle = '#F2545B';
      g.fill();
    }
  }
  // code coloré
  const jetonsLignes = lignes.map((s) => colorer(s, ex.langage));
  jetonsLignes.forEach((jl, i) => {
    let xx = xCode;
    const yy = top + i * LH + LH / 2 + 1;
    for (const j of jl) {
      if (j.k !== 'espace') {
        g.font = (j.k === 'commentaire' ? 'italic ' : '') + (j.k === 'mot' ? '600 ' : '500 ') + fs + 'px ' + MONO;
        g.fillStyle = T(TEINTES[j.k] || TEINTES.texte);
        g.fillText(j.t, xx, yy);
      }
      xx += j.t.length * cw;
    }
  });
  // minimap
  if (minimap) {
    const xm = x + l - mini + 12, km = 1.45, hm = 5;
    g.fillStyle = T('#1B1E3C');
    g.fillRect(x + l - mini, top - pad, mini, lignes.length * LH + pad * 2);
    g.fillStyle = 'rgba(255,255,255,0.05)';
    g.fillRect(x + l - mini + 4, top - 4, mini - 8, lignes.length * hm + 8);
    jetonsLignes.forEach((jl, i) => {
      let c = 0;
      for (const j of jl) {
        if (j.k !== 'espace') {
          g.fillStyle = T(TEINTES[j.k] || TEINTES.texte);
          g.globalAlpha = 0.75;
          g.fillRect(xm + c * km, top + i * hm, Math.max(1, j.t.length * km - 0.6), hm - 1.6);
          g.globalAlpha = 1;
        }
        c += j.t.length;
      }
    });
  }
  // barre d'état
  if (statut) {
    const ys = y + h - hStatut;
    g.fillStyle = T('#4651D6');
    g.fillRect(x, ys, l, hStatut);
    const ym = ys + hStatut / 2 + 1;
    police(g, 500, Math.round(fsMax * 0.7));
    g.fillStyle = T('#FFFFFF');
    // branche (icône dessinée) + « main »
    const xb = x + fsMax * 1.2, rb = fsMax * 0.13;
    g.strokeStyle = T('#FFFFFF');
    g.lineWidth = Math.max(1.4, fsMax * 0.075);
    g.beginPath();
    g.moveTo(xb, ym - fsMax * 0.36); g.lineTo(xb, ym + fsMax * 0.36);
    g.moveTo(xb, ym + fsMax * 0.1); g.quadraticCurveTo(xb + fsMax * 0.5, ym + fsMax * 0.05, xb + fsMax * 0.5, ym - fsMax * 0.3);
    g.stroke();
    [[xb, ym - fsMax * 0.38], [xb, ym + fsMax * 0.38], [xb + fsMax * 0.5, ym - fsMax * 0.32]].forEach(([a, b]) => { g.beginPath(); g.arc(a, b, rb, 0, Math.PI * 2); g.fill(); });
    g.fillText('main', xb + fsMax * 0.95, ym);
    const xbd = xb + fsMax * 0.95 + g.measureText('main').width + fsMax * 1.2;
    coche(g, xbd, ym, fsMax * 0.62, T('#FFFFFF'), Math.max(1.6, fsMax * 0.09));
    g.fillText('build', xbd + fsMax * 0.95, ym);
    g.textAlign = 'right';
    const infos = ['Ln ' + (iCur + 1) + ', Col ' + (lignes[iCur].trimEnd().length + 1), 'UTF-8', { csharp: 'C#', javascript: 'JavaScript', html: 'HTML' }[ex.langage]];
    let xr = x + l - fsMax * 1.2;
    for (let i = infos.length - 1; i >= 0; i--) {
      g.fillText(infos[i], xr, ym);
      xr -= g.measureText(infos[i]).width + fsMax * 1.3;
    }
    g.textAlign = 'left';
  }
  g.restore();
  // liseré : léger dégradé lavande → transparent (reflet du haut gauche)
  if (brume > 0) g.strokeStyle = 'rgba(255,255,255,0.10)';
  else {
    const d = g.createLinearGradient(x, y, x + l * 0.7, y + h);
    d.addColorStop(0, 'rgba(199,146,234,0.55)');
    d.addColorStop(0.35, 'rgba(124,134,255,0.30)');
    d.addColorStop(1, 'rgba(255,255,255,0.06)');
    g.strokeStyle = d;
  }
  g.lineWidth = brume > 0 ? 1.5 : 2;
  rr(g, x + 1, y + 1, l - 2, h - 2, R);
  g.stroke();

  const lc = lignes[iCur].trimEnd(), nRetrait = lc.length - lc.trimStart().length;
  const xFin = xCode + lc.length * cw;
  return {
    h,
    curseur: { x: xFin + cw * 0.2, y: top + iCur * LH + LH / 2, l: Math.max(2.2, fs * 0.11), h: fs * 1.25 },
    // OMEGA (04/12, relecture) : la ligne courante « s'écrit » dans le shader (début du texte, chasse, nombre de
    // caractères, demi-hauteur de la bande surlignée moins 2 px : le masque ne déborde jamais sur les voisines)
    frappe: { x: xCode + nRetrait * cw, cw, n: lc.length - nRetrait, demiH: LH / 2 - 2 },
  };
}

// mélange de deux couleurs hex, rendu en hex (k = 0 → a, 1 → b)
function melangeHex(a, b, k) {
  const x = rvb(a), y = rvb(b);
  return '#' + [0, 1, 2].map((i) => Math.round(x[i] + (y[i] - x[i]) * k).toString(16).padStart(2, '0')).join('');
}

// OMEGA (04/12, relecture) : glyphe de code flottant (mono, gras) aux teintes de la coloration syntaxique.
//  - halo : lueur de la même teinte (opacité) autour du glyphe net (plans proches) ;
//  - flou : profondeur de champ (px du repère de dessin) pour les plans lointains. Flou par l'ombre portée d'un
//    glyphe dessiné hors de la toile (marche partout, contrairement à ctx.filter) ;
//  - clair : part de blanc mêlée à la teinte (lisibilité sur le blurple) ; rot : rotation (rad) ;
//  - separe : caractères posés un par un (« => » ne devient jamais la ligature ⇒ de Cascadia Code).
function glyphe(g, o, texte, x, y, taille, hex, { a = 1, halo = 0, flou = 0, rot = 0, clair = 0, separe = false } = {}) {
  const coul = clair > 0 ? melangeHex(hex, '#FFFFFF', clair) : hex;
  g.save();
  police(g, 700, taille, MONO);
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.translate(x, y);
  if (rot) g.rotate(rot);
  const morceaux = separe ? Array.from(texte) : [texte];
  const larg = morceaux.map((m) => g.measureText(m).width);
  const total = larg.reduce((s, v) => s + v, 0);
  const ecrire = () => { let xx = -total / 2; morceaux.forEach((m, k) => { g.fillText(m, xx, 0); xx += larg[k]; }); };
  if (flou > 0 && typeof g.getTransform === 'function') {
    const M = g.getTransform();
    const dec = Math.ceil(o.W + 4 * taille * o.s);            // px de la toile : le glyphe lui-même tombe dehors
    g.setTransform(M.a, M.b, M.c, M.d, M.e - dec, M.f);
    g.shadowColor = rgba(coul, a);
    g.shadowBlur = flou * o.s;
    g.shadowOffsetX = dec;
    g.shadowOffsetY = 0;
    g.fillStyle = '#000000';
    ecrire();
  } else {
    if (halo > 0) {
      g.shadowColor = rgba(hex, halo);
      g.shadowBlur = taille * 0.25 * o.s;
      g.shadowOffsetX = 0;
      g.shadowOffsetY = 0;
    }
    g.fillStyle = rgba(coul, a);
    ecrire();
  }
  g.restore();
}

// ---------------------------------------------------------------- Code : couches

// Placement commun (les couches 1 et 2 partagent le repère : e = 1)
const EDITEUR = { x: 78, l: 868, centreY: 690 };

function codeFond(g, o) {
  // fenêtre voisine, voilée (elle recule) : le second extrait, en haut à gauche
  const ex = o.extraits()[1];
  const ex2 = { fichier: ex.fichier, langage: ex.langage, lignes: ex.lignes.slice(0, 7) };
  fenetreCode(g, o, { x: 104, y: 172, l: 600, ex: ex2, fsMax: 17, brume: 0.42, minimap: false, statut: false, filAriane: false });
  // OMEGA (04/12, relecture) : glyphes lointains aux teintes de la syntaxe, flous (profondeur de champ) ; plus de
  // points blancs au hasard (on aurait dit de la poussière sur l'écran)
  // « </> » rentré et un peu réduit : il était coupé par le cadre à droite (bord de 935 px au lieu de 990)
  glyphe(g, o, '</>', 816, 236, 128, TEINTES.ponctuation, { a: 0.62, flou: 8, rot: -0.06 });
  glyphe(g, o, '#', 560, 1290, 124, TEINTES.mot, { a: 0.6, flou: 8, rot: 0.12 });      // entre « { } » et « ( ) », un peu plus haut
  glyphe(g, o, '};', 520, 82, 104, TEINTES.type, { a: 0.5, flou: 8 });
  glyphe(g, o, '{', 66, 640, 120, '#AEB5FF', { a: 0.42, flou: 10 });
  glyphe(g, o, '}', 962, 760, 120, '#AEB5FF', { a: 0.42, flou: 10 });
}

function codeEditeur(g, o) {
  const exs = o.extraits();
  const ex = exs[0];
  // hauteur d'abord mesurée (dessin à blanc hors champ inutile : on calcule comme fenetreCode)
  const fsMax = 22;
  const n = ex.lignes.length;
  const hEst = Math.round(fsMax * 2.85) + Math.round(fsMax * 1.65) + 2 * Math.round(fsMax * 0.75) + n * Math.round(fsMax * 1.62) + Math.round(fsMax * 1.75);
  const y = Math.round(EDITEUR.centreY - hEst / 2);
  const res = fenetreCode(g, o, { x: EDITEUR.x, y, l: EDITEUR.l, ex, fsMax, second: exs[1] ? exs[1].fichier : '' });
  const c = res.curseur, f = res.frappe;
  o.param('A', o.mx(c.x + c.l / 2), o.my(c.y), (c.l / 2) * o.k, (c.h / 2) * o.k);
  o.param('C', o.mx(f.x), f.cw * o.k, f.n, f.demiH * o.k);
}

function codeAvant(g, o) {
  // terminal posé devant le coin bas-droit de l'éditeur
  const x = 462, y = 978, l = 496, h = 214, R = 20;
  g.save();
  g.fillStyle = 'rgba(11,12,32,0.96)';
  rr(g, x, y, l, h, R);
  ombre(g, o, 'rgba(8,10,48,0.55)', 60, 26);
  g.fill();
  ombre(g, o, 'rgba(8,10,48,0.35)', 16, 6);
  g.fill();
  g.restore();
  g.strokeStyle = 'rgba(255,255,255,0.11)';
  g.lineWidth = 1.5;
  rr(g, x + 0.75, y + 0.75, l - 1.5, h - 1.5, R);
  g.stroke();
  g.textBaseline = 'middle';
  police(g, 600, 14);
  espacement(g, 2.5);
  g.fillStyle = '#7D84C2';
  g.fillText('TERMINAL', x + 26, y + 30);
  espacement(g, 0);
  g.fillStyle = 'rgba(255,255,255,0.07)';
  g.fillRect(x + 18, y + 52, l - 36, 1.5);
  // pastille d'onglet : petit point vert « actif »
  g.beginPath(); g.arc(x + l - 30, y + 30, 5, 0, Math.PI * 2); g.fillStyle = '#7EE787'; g.fill();
  const fs = 20;
  police(g, 500, fs, MONO);
  const cw = g.measureText('MMMMMMMMMM').width / 10;
  const x0 = x + 26;
  // OMEGA (04/12, relecture) : $ git push origin main, puis ✓ main → origin/main : cohérent avec la branche « main »
  // de la barre d'état, que l'extrait ouvert soit un script C# Unity ou du JavaScript
  let yy = y + 88;
  police(g, 700, fs, MONO); g.fillStyle = '#7EE787'; g.fillText('$', x0, yy);
  police(g, 500, fs, MONO); g.fillStyle = '#82AAFF'; g.fillText('git', x0 + cw * 2, yy);
  g.fillStyle = '#DCE0FF'; g.fillText('push origin main', x0 + cw * 6, yy);
  yy += 40;
  coche(g, x0 + 1, yy, 15, '#7EE787', 3.2);
  police(g, 600, fs, MONO); g.fillStyle = '#7EE787'; g.fillText('main', x0 + cw * 2, yy);
  police(g, 500, fs, MONO); g.fillStyle = '#89DDFF'; g.fillText('→', x0 + cw * 7, yy);
  g.fillStyle = '#7EE787'; g.fillText('origin/main', x0 + cw * 9, yy);
  // invite + curseur (clignote dans le shader)
  yy += 40;
  police(g, 700, fs, MONO); g.fillStyle = '#7EE787'; g.fillText('$', x0, yy);
  o.param('B', o.mx(x0 + cw * 2.5), o.my(yy), (cw * 0.42) * o.k, (fs * 0.6) * o.k);
  // OMEGA (04/12, relecture) : glyphes proches nets, teintes de la syntaxe éclaircies, avec leur lueur ; tailles,
  // hauteurs et angles variés (plus une rangée d'autocollants)
  glyphe(g, o, '{ }', 215, 1316, 196, TEINTES.type, { clair: 0.3, halo: 0.6 });
  glyphe(g, o, '=>', 206, 1084, 104, TEINTES.ponctuation, { clair: 0.25, halo: 0.6, separe: true, rot: -0.05 });
  glyphe(g, o, '//', 96, 84, 76, TEINTES.chaine, { clair: 0.25, halo: 0.55 });
  glyphe(g, o, '( )', 806, 1346, 96, TEINTES.membre, { clair: 0.3, halo: 0.6, rot: -0.14 });
}

// ---------------------------------------------------------------- Depth Blitz : couches

function algue(g, x0, yBas, haut, larg, couleur, ph, courbe = 0) {
  const n = 22, gauche = [], droite = [];
  for (let i = 0; i <= n; i++) {
    const v = i / n;
    const xc = x0 + Math.sin(ph + v * 3.4) * larg * 1.4 * v + courbe * v * v;
    const yc = yBas - v * haut;
    const w = larg * (1 - v * 0.82);
    gauche.push([xc - w / 2, yc]);
    droite.push([xc + w / 2, yc]);
  }
  g.beginPath();
  gauche.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  for (let i = droite.length - 1; i >= 0; i--) g.lineTo(droite[i][0], droite[i][1]);
  g.closePath();
  g.fillStyle = couleur;
  g.fill();
  // feuilles le long de la tige
  for (let i = 3; i < n; i += 3) {
    const v = i / n;
    const [xa, ya] = gauche[i], [xb] = droite[i];
    const xm = (xa + xb) / 2, cote = (i / 3) % 2 ? 1 : -1;
    g.beginPath();
    g.ellipse(xm + cote * larg * 0.9, ya, larg * 1.05 * (1 - v * 0.5), larg * 0.32, cote * 0.5, 0, Math.PI * 2);
    g.fill();
  }
}
function corail(g, x, y, ang, long, ep, couleur, prof, r) {
  if (prof <= 0 || long < 6) return;
  const x2 = x + Math.cos(ang) * long, y2 = y + Math.sin(ang) * long;
  g.strokeStyle = couleur;
  g.lineWidth = ep;
  g.lineCap = 'round';
  g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke();
  corail(g, x2, y2, ang - 0.35 - r() * 0.3, long * (0.68 + r() * 0.12), ep * 0.72, couleur, prof - 1, r);
  corail(g, x2, y2, ang + 0.35 + r() * 0.3, long * (0.68 + r() * 0.12), ep * 0.72, couleur, prof - 1, r);
}
function poisson(g, x, y, l, couleur, sens = 1) {
  g.save();
  g.translate(x, y);
  g.scale(sens, 1);
  g.fillStyle = couleur;
  g.beginPath();
  g.ellipse(0, 0, l * 0.5, l * 0.22, 0, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.moveTo(-l * 0.38, 0); g.lineTo(-l * 0.72, -l * 0.2); g.lineTo(-l * 0.72, l * 0.2); g.closePath();
  g.fill();
  g.fillStyle = 'rgba(10,40,70,0.8)';
  g.beginPath(); g.arc(l * 0.28, -l * 0.04, l * 0.05, 0, Math.PI * 2); g.fill();
  g.restore();
}
function meduse(g, x, y, w, teinte, claire, graine) {
  const r = alea(graine);
  halo(g, x, y + w * 0.25, w * 1.35, teinte, 0.42);
  g.lineCap = 'round';
  // tentacules fines
  for (let i = 0; i < 8; i++) {
    const u = i / 7 - 0.5;
    const x0 = x + u * w * 0.8, y0 = y + w * 0.04;
    const L = w * (1.1 + 0.7 * r());
    const d = g.createLinearGradient(0, y0, 0, y0 + L);
    d.addColorStop(0, rgba(claire, 0.9));
    d.addColorStop(1, rgba(teinte, 0));
    g.strokeStyle = d;
    g.lineWidth = w * (0.016 + 0.01 * r());
    const ph = r() * 6.28, amp = w * (0.04 + 0.05 * r());
    g.beginPath();
    g.moveTo(x0, y0);
    for (let k = 1; k <= 14; k++) {
      const v = k / 14;
      g.lineTo(x0 + Math.sin(ph + v * 7.5) * amp * v + u * w * 0.25 * v, y0 + v * L);
    }
    g.stroke();
  }
  // bras (rubans clairs)
  for (let i = 0; i < 3; i++) {
    const x0 = x + (i - 1) * w * 0.13, y0 = y + w * 0.02, L = w * (0.75 + 0.25 * r());
    const d = g.createLinearGradient(0, y0, 0, y0 + L);
    d.addColorStop(0, 'rgba(255,255,255,0.85)');
    d.addColorStop(1, rgba(claire, 0));
    g.strokeStyle = d;
    g.lineWidth = w * 0.06;
    const ph = r() * 6.28;
    g.beginPath();
    g.moveTo(x0, y0);
    for (let k = 1; k <= 10; k++) {
      const v = k / 10;
      g.lineTo(x0 + Math.sin(ph + v * 5) * w * 0.07 * v, y0 + v * L);
    }
    g.stroke();
  }
  // ombrelle
  g.beginPath();
  g.moveTo(x - w / 2, y + w * 0.04);
  g.bezierCurveTo(x - w / 2, y - w * 0.6, x + w / 2, y - w * 0.6, x + w / 2, y + w * 0.04);
  const n = 7;
  for (let k = 0; k < n; k++) {
    const xa = x + w / 2 - (k + 1) * (w / n);
    g.quadraticCurveTo(xa + w / n / 2, y + w * 0.14, xa, y + w * 0.04);
  }
  g.closePath();
  const d = g.createRadialGradient(x - w * 0.08, y - w * 0.26, w * 0.02, x, y - w * 0.1, w * 0.62);
  d.addColorStop(0, 'rgba(255,255,255,0.98)');
  d.addColorStop(0.4, rgba(claire, 0.9));
  d.addColorStop(1, rgba(teinte, 0.55));
  g.fillStyle = d;
  g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.7)';
  g.lineWidth = Math.max(1.5, w * 0.012);
  g.stroke();
  // canaux et cœur lumineux
  g.strokeStyle = 'rgba(255,255,255,0.45)';
  g.lineWidth = Math.max(1, w * 0.01);
  for (let k = -2; k <= 2; k++) {
    g.beginPath();
    g.moveTo(x + k * w * 0.05, y - w * 0.36);
    g.quadraticCurveTo(x + k * w * 0.16, y - w * 0.18, x + k * w * 0.2, y + w * 0.06);
    g.stroke();
  }
  halo(g, x, y - w * 0.14, w * 0.28, '#FFFFFF', 0.75);
  g.fillStyle = 'rgba(255,255,255,0.75)';
  g.beginPath();
  g.ellipse(x - w * 0.2, y - w * 0.27, w * 0.11, w * 0.05, -0.6, 0, Math.PI * 2);
  g.fill();
}
function gemme(g, x, y, r) {
  halo(g, x, y, r * 2.8, '#FF9A1F', 0.5);
  const P = (a, b) => [x + a * r, y + b * r];
  const tL = P(-0.48, -0.62), tR = P(0.48, -0.62), gL = P(-1, -0.12), gR = P(1, -0.12), c = P(0, 1.0), m1 = P(-0.36, -0.12), m2 = P(0.36, -0.12);
  const face = (pts, couleur) => {
    g.beginPath();
    pts.forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b)));
    g.closePath();
    g.fillStyle = couleur;
    g.fill();
  };
  face([tL, tR, m2, m1], '#FFCB74');
  face([gL, tL, m1], '#FFB040');
  face([tR, gR, m2], '#FF8E1E');
  face([gL, m1, c], '#F27A10');
  face([m1, m2, c], '#FFA233');
  face([m2, gR, c], '#C9560A');
  g.strokeStyle = 'rgba(255,236,196,0.95)';
  g.lineWidth = Math.max(1.5, r * 0.07);
  g.lineJoin = 'round';
  g.beginPath();
  [tL, tR, gR, c, gL].forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b)));
  g.closePath();
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.95)';
  etoile4(g, x - r * 0.28, y - r * 0.4, r * 0.32);
  g.fill();
}

function dbFond(g, o) {
  o.cadre();
  const r = alea(11);
  // (OMEGA (04/12, relecture) : le banc de poissons jaunes est passé sur le plan du sous-marin, à pleine résolution)
  // méduse lointaine, pâle
  g.globalAlpha = 0.35;
  meduse(g, 790, 440, 90, '#BFF6FF', '#FFFFFF', 3);
  g.globalAlpha = 1;
  // forêt d'algues et coraux (silhouettes bleues) : leurs pieds passent derrière la dune du shader (d 1,0)
  const bleu = 'rgba(28,112,176,0.82)';
  algue(g, 150, 1420, 560, 26, bleu, 0.4, 30);
  algue(g, 215, 1420, 420, 20, bleu, 2.1, -20);
  algue(g, 92, 1420, 330, 18, bleu, 4.0, 10);
  algue(g, 878, 1420, 600, 28, bleu, 1.2, -40);
  algue(g, 940, 1420, 400, 20, bleu, 3.3, 20);
  corail(g, 700, 1390, -Math.PI / 2, 110, 15, bleu, 5, alea(5));
  corail(g, 360, 1400, -Math.PI / 2 - 0.15, 95, 13, bleu, 5, alea(9));
  // neige marine (à distance des bords de la couche)
  g.fillStyle = 'rgba(255,255,255,0.45)';
  for (let i = 0; i < 70; i++) { g.beginPath(); g.arc(-60 + r() * 1144, 20 + r() * 1150, 1.2 + r() * 2.2, 0, Math.PI * 2); g.fill(); }
}

// repli : petit sous-marin vectoriel jaune (si l'image n'arrive pas)
function sousMarinVectoriel(g, cx, cy, s) {
  g.save();
  g.translate(cx, cy);
  g.scale(s, s);
  g.fillStyle = '#E8B800';
  g.beginPath(); g.ellipse(150, 40, 70, 22, 0.3, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#FFD21F';
  g.beginPath(); g.ellipse(0, 0, 200, 140, 0, 0, Math.PI * 2); g.fill();
  rr(g, -70, -200, 150, 90, 40); g.fill();
  g.fillStyle = '#9AA6B5'; g.fillRect(-10, -260, 22, 70);
  g.fillStyle = '#FF4A3A'; g.beginPath(); g.arc(1, -265, 20, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#12161F'; g.beginPath(); g.ellipse(-120, 10, 85, 95, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#6FF3FF'; g.lineWidth = 12; g.lineCap = 'round'; g.lineJoin = 'round';
  [[-160, 10], [-90, 10]].forEach(([a, b]) => { g.beginPath(); g.moveTo(a - 20, b + 12); g.lineTo(a, b - 10); g.lineTo(a + 20, b + 12); g.stroke(); });
  [40, 120].forEach((a) => {
    g.fillStyle = '#DCE3EA'; g.beginPath(); g.arc(a, 10, 42, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#1C2430'; g.beginPath(); g.arc(a, 10, 30, 0, Math.PI * 2); g.fill();
  });
  g.restore();
}

function dbSousMarin(g, o) {
  const cx = 512, cy = 650, taille = 640;
  halo(g, cx, cy, 420, '#FFFFFF', 0.24);
  // faisceau du phare (le sous-marin regarde vers la gauche). OMEGA (04/12, relecture) : bords doux : le coin est
  // dessiné hors de la toile et seule son ombre portée floue (40 px) y tombe ; l'ombre suit l'alpha du dégradé
  // (fondu sur la longueur) sans les bandes d'un dégradé très pâle (pas de ctx.filter : Safari l'ignore)
  const xe = cx - taille * 0.2, ye = cy + taille * 0.08;
  const coin = () => {
    g.beginPath();
    g.moveTo(xe, ye - 40); g.lineTo(-10, ye - 230); g.lineTo(-10, ye + 250); g.lineTo(xe, ye + 40); g.closePath();
  };
  g.save();
  if (typeof g.getTransform === 'function') {
    const M = g.getTransform(), dec = Math.ceil(2 * o.W);
    g.setTransform(M.a, M.b, M.c, M.d, M.e - dec, M.f);
    g.shadowColor = 'rgba(255,255,240,0.42)';
    g.shadowBlur = 40 * o.s;
    g.shadowOffsetX = dec;
    g.shadowOffsetY = 0;
    const d = g.createLinearGradient(xe, 0, 0, 0);
    d.addColorStop(0, 'rgba(0,0,0,1)');
    d.addColorStop(0.6, 'rgba(0,0,0,0.5)');
    d.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = d;
  } else {
    const d = g.createLinearGradient(xe, 0, 0, 0);
    d.addColorStop(0, 'rgba(255,255,240,0.30)');
    d.addColorStop(1, 'rgba(255,255,240,0)');
    g.fillStyle = d;
  }
  coin();
  g.fill();
  g.restore();
  // banc de poissons jaunes (le jaune du jeu, #FFD21F) qui nage dans le faisceau
  const rp = alea(11);
  for (let i = 0; i < 5; i++) {
    const px = 92 + i * 52 + rp() * 26, py = ye - 80 + ((i * 37) % 5) * 22 + rp() * 18;
    poisson(g, px, py, 52 + rp() * 18, '#FFD21F', -1);
  }
  // bulles de sillage (elles suivent le sous-marin)
  const r = alea(21);
  for (let i = 0; i < 9; i++) {
    const v = i / 8;
    const bx = cx + taille * 0.36 + v * 150 + r() * 30, by = cy + taille * 0.05 - v * 230 - r() * 30, br = 6 + r() * 12 + v * 4;
    g.strokeStyle = 'rgba(255,255,255,0.85)';
    g.lineWidth = 2.5;
    g.beginPath(); g.arc(bx, by, br, 0, Math.PI * 2); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.18)'; g.fill();
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.beginPath(); g.arc(bx - br * 0.35, by - br * 0.35, br * 0.22, 0, Math.PI * 2); g.fill();
  }
  const img = o.image(o.basse ? IMG.sous400 : IMG.sous800);
  if (img) {
    g.save();
    ombre(g, o, 'rgba(10,60,110,0.35)', 40, 22);
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, cx - taille / 2, cy - taille / 2, taille, taille);
    g.restore();
  } else if (o.echec(o.basse ? IMG.sous400 : IMG.sous800)) {
    sousMarinVectoriel(g, cx + 20, cy + 30, 1.25);
  }
}

function dbAvant(g, o) {
  // OMEGA (04/12, relecture) : couche élargie (e 1,20) et dessinée dans le repère du cadre : la composition ne bouge
  // pas, mais les rochers et les algues du premier plan descendent sous le bas du cadre (plus de bord net de biais)
  o.cadre();
  // méduses bioluminescentes
  meduse(g, 200, 300, 190, '#FF4FD0', '#FFB3EE', 1);
  meduse(g, 858, 228, 112, '#29E6FF', '#B8F7FF', 2);
  meduse(g, 850, 1000, 210, '#29E6FF', '#B8F7FF', 4);
  meduse(g, 118, 1130, 92, '#FF4FD0', '#FFB3EE', 6);
  // gemmes orange (scintillent dans le shader)
  const G = [[318, 1086, 44], [690, 1236, 34], [150, 770, 30], [912, 640, 28]];
  for (const [x, y, rg] of G) gemme(g, x, y, rg);
  o.param('A', o.mx(G[0][0]), o.my(G[0][1]), o.mx(G[1][0]), o.my(G[1][1]));
  o.param('B', o.mx(G[2][0]), o.my(G[2][1]), o.mx(G[3][0]), o.my(G[3][1]));
  // premier plan : algues sombres dans les coins bas (pieds et rochers bien sous le bas du cadre, y > 1448)
  const sombre = 'rgba(10,72,122,0.96)';
  algue(g, 40, 1590, 450, 30, sombre, 0.8, 40);
  algue(g, 110, 1590, 340, 24, sombre, 2.6, 30);
  algue(g, 980, 1590, 410, 28, sombre, 1.9, -50);
  algue(g, 905, 1590, 290, 20, sombre, 4.2, -20);
  g.fillStyle = sombre;
  g.beginPath(); g.ellipse(40, 1500, 200, 110, 0, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.ellipse(990, 1505, 180, 100, 0, 0, Math.PI * 2); g.fill();
  // particules claires
  const r = alea(31);
  g.fillStyle = 'rgba(255,255,255,0.6)';
  for (let i = 0; i < 40; i++) { g.beginPath(); g.arc(r() * BL, r() * BH, 1.5 + r() * 2.5, 0, Math.PI * 2); g.fill(); }
}

// ---------------------------------------------------------------- Vidéo : couches

function vidFond(g, o) {
  o.cadre();
  const r = alea(41);
  // bokeh
  for (let i = 0; i < 18; i++) {
    const x = -60 + r() * 1144, y = r() * BH, rb = 30 + r() * 80;
    const c = ['#FF3B30', '#FF8A80', '#FFFFFF'][i % 3];
    const a = 0.07 + r() * 0.12;
    const d = g.createRadialGradient(x, y, 0, x, y, rb);
    d.addColorStop(0, rgba(c, a)); d.addColorStop(0.75, rgba(c, a * 0.8)); d.addColorStop(1, rgba(c, 0));
    g.fillStyle = d;
    g.beginPath(); g.arc(x, y, rb, 0, Math.PI * 2); g.fill();
  }
  // trois pellicules qui passent derrière les panneaux. OMEGA (04/12, relecture) : seulement digital-circus et
  // reve-de-l-autre (le titre de je-dors-enfin, en deux colonnes, se lisait en morceaux d'une case à l'autre)
  const imgs = [o.image(IMG.cirque), o.image(IMG.reve)];
  const pellicule = (cx, cy, ang, graine) => {
    g.save();
    g.translate(cx, cy);
    g.rotate(ang);
    const L = 1700, h = 170;
    g.fillStyle = 'rgba(12,1,3,0.66)';
    g.fillRect(-L / 2, -h / 2, L, h);
    g.fillStyle = 'rgba(255,138,128,0.30)';
    for (let x = -L / 2 + 10; x < L / 2; x += 44) { rr(g, x, -h / 2 + 10, 24, 16, 4); g.fill(); rr(g, x, h / 2 - 26, 24, 16, 4); g.fill(); }
    const lf = 190, hf = 106;
    for (let k = -5; k <= 4; k++) {
      const xf = k * (lf + 18) + 9 + graine * 40;
      const im = imgs[(k + 10 + graine) % 2];
      g.save();
      rr(g, xf, -hf / 2, lf, hf, 6); g.clip();
      if (im) { g.globalAlpha = 0.34; couvrir(g, im, xf, -hf / 2, lf, hf); g.globalAlpha = 1; }
      else { g.fillStyle = 'rgba(255,59,48,0.25)'; g.fillRect(xf, -hf / 2, lf, hf); }
      g.restore();
    }
    g.restore();
  };
  pellicule(512, 105, -0.10, 0);
  pellicule(512, 772, 0.07, 1);
  pellicule(512, 1400, -0.05, 2);
  // fondu horizontal : tout s'évanouit avant le bord de la couche (aucune coupure visible de biais). OMEGA (04/12,
  // relecture) : couche élargie (e 1,60) et fondu resserré (6 %) : il reste hors du champ jusqu'à ~32° de biais
  o.fonduBords(0.06, 0);
}

function boutonLecture(g, o, x, y, rb) {
  g.save();
  ombre(g, o, 'rgba(0,0,0,0.45)', 30, 10);
  g.fillStyle = 'rgba(255,255,255,0.94)';
  g.beginPath(); g.arc(x, y, rb, 0, Math.PI * 2); g.fill();
  g.restore();
  g.fillStyle = '#E3261C';
  g.beginPath();
  g.moveTo(x - rb * 0.3, y - rb * 0.42);
  g.lineTo(x + rb * 0.48, y);
  g.lineTo(x - rb * 0.3, y + rb * 0.42);
  g.closePath();
  g.lineJoin = 'round';
  g.strokeStyle = '#E3261C';
  g.lineWidth = rb * 0.12;
  g.stroke();
  g.fill();
}

function vidMoniteur(g, o) {
  const x = 88, y = 196, l = 848, R = 22;
  const hTete = 46, pad = 14, li = l - 2 * pad, hi = Math.round((li * 9) / 16), hPied = 62;
  const h = hTete + hi + hPied;
  g.save();
  g.fillStyle = '#130608';
  rr(g, x, y, l, h, R);
  ombre(g, o, 'rgba(20,0,2,0.65)', 70, 30);
  g.fill();
  g.restore();
  g.strokeStyle = 'rgba(255,138,128,0.20)';
  g.lineWidth = 1.5;
  rr(g, x + 0.75, y + 0.75, l - 1.5, h - 1.5, R);
  g.stroke();
  // en-tête : voyant + « APERÇU », code temporel
  g.textBaseline = 'middle';
  g.beginPath(); g.arc(x + 28, y + hTete / 2 + 1, 6, 0, Math.PI * 2); g.fillStyle = '#FF3B30'; g.fill();
  police(g, 600, 15);
  espacement(g, 2.5);
  g.fillStyle = '#FF8A80';
  g.fillText('APERÇU', x + 44, y + hTete / 2 + 1);
  espacement(g, 0);
  // OMEGA (04/12, relecture) : plus de code temporel figé (il contredisait la tête de lecture qui balaie la règle) :
  // « LECTURE » et son triangle
  police(g, 600, 15);
  espacement(g, 2.5);
  g.textAlign = 'right';
  g.fillStyle = 'rgba(255,255,255,0.88)';
  g.fillText('LECTURE', x + l - 24, y + hTete / 2 + 1);
  const lLec = g.measureText('LECTURE').width;
  espacement(g, 0);
  g.textAlign = 'left';
  const xt0 = x + l - 24 - lLec - 22, yt0 = y + hTete / 2 + 1;
  g.beginPath(); g.moveTo(xt0, yt0 - 7); g.lineTo(xt0 + 11, yt0); g.lineTo(xt0, yt0 + 7); g.closePath();
  g.fillStyle = '#FF3B30';
  g.fill();
  // image du programme
  const xi = x + pad, yi = y + hTete;
  g.save();
  rr(g, xi, yi, li, hi, 8); g.clip();
  const img = o.image(IMG.cirque);
  if (img) { g.imageSmoothingQuality = 'high'; couvrir(g, img, xi, yi, li, hi); }
  else {
    const d = g.createLinearGradient(xi, yi, xi + li, yi + hi);
    d.addColorStop(0, '#3A0509'); d.addColorStop(1, '#0E0204');
    g.fillStyle = d; g.fillRect(xi, yi, li, hi);
    halo(g, xi + li * 0.35, yi + hi * 0.45, hi * 0.5, '#FF3B30', 0.5);
    halo(g, xi + li * 0.62, yi + hi * 0.45, hi * 0.5, '#3B6BFF', 0.45);
  }
  const v = g.createLinearGradient(0, yi + hi * 0.55, 0, yi + hi);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.45)');
  g.fillStyle = v; g.fillRect(xi, yi, li, hi);
  g.restore();
  // repères du cadre utile
  g.strokeStyle = 'rgba(255,255,255,0.6)';
  g.lineWidth = 3;
  g.lineCap = 'round';
  const m = 26, t = 34;
  [[xi + m, yi + m, 1, 1], [xi + li - m, yi + m, -1, 1], [xi + m, yi + hi - m, 1, -1], [xi + li - m, yi + hi - m, -1, -1]].forEach(([a, b, sx, sy]) => {
    g.beginPath(); g.moveTo(a, b + sy * t); g.lineTo(a, b); g.lineTo(a + sx * t, b); g.stroke();
  });
  // bouton lecture
  const cxb = xi + li / 2, cyb = yi + hi / 2, rb = 66;
  boutonLecture(g, o, cxb, cyb, rb);
  o.param('B', o.mx(cxb), o.my(cyb), rb * o.k, 0);
  // pied : barre de progression et commandes. OMEGA (04/12, relecture) : le remplissage et le bouton de la barre
  // sont dessinés par le shader, à la même phase que la tête de lecture de la timeline (xMin, xMax, y, demi-épaisseur)
  const yb = yi + hi + 20;
  g.fillStyle = 'rgba(255,255,255,0.16)';
  rr(g, xi + 20, yb - 2.5, li - 40, 5, 2.5); g.fill();
  o.param('C', o.mx(xi + 20), o.mx(xi + li - 20), o.my(yb), 2.5 * o.k);
  const yc = yb + 24, cx = x + l / 2;
  g.fillStyle = 'rgba(255,255,255,0.85)';
  // précédent | lecture | suivant
  const tri = (x0, y0, s, sens) => { g.beginPath(); g.moveTo(x0, y0 - s); g.lineTo(x0 + sens * s * 1.4, y0); g.lineTo(x0, y0 + s); g.closePath(); g.fill(); };
  tri(cx - 6, yc, 9, 1);
  tri(cx - 52, yc, 7, -1); g.fillRect(cx - 66, yc - 7, 3, 14);
  tri(cx + 52, yc, 7, 1); g.fillRect(cx + 63, yc - 7, 3, 14);
}

function onde(g, x0, x1, yc, amp, couleur, graine) {
  const r = alea(graine);
  g.fillStyle = couleur;
  let env = 0.6;
  for (let x = x0 + 4; x < x1 - 4; x += 3) {
    const u = (x - x0) / Math.max(1, x1 - x0);
    env = borne(env + (r() - 0.5) * 0.22, 0.25, 1);
    const rythme = 0.45 + 0.55 * Math.abs(Math.sin(u * 41 + graine));
    const a = Math.max(1, amp * env * rythme * (0.35 + 0.65 * r()));
    g.fillRect(x, yc - a, 2, 2 * a);
  }
}
// recadre : part de la largeur de la miniature gardée depuis la gauche (1 : entière)
function clipVideo(g, x, y, l, h, img, nom, teinte, choisi, recadre = 1) {
  const hb = 20;
  g.save();
  rr(g, x, y, l, h, 7); g.clip();
  g.fillStyle = '#2A0A0E';
  g.fillRect(x, y, l, h);
  const hi = h - hb, li = ((hi * 16) / 9) * recadre;
  if (img) {
    // OMEGA (04/12, relecture) : vignettes séparées d'un trait sombre de 3 px : chacune se lit comme une image entière
    // (je-dors-enfin, titre en deux colonnes de part et d'autre du visage : on ne garde que « JE DORS » et le visage,
    // sinon on lisait « JE EN JE / DORS FIN DORS » d'une vignette à l'autre)
    g.imageSmoothingQuality = 'high';
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    for (let xx = x; xx < x + l; xx += li + 3) {
      if (recadre < 1) g.drawImage(img, 0, 0, iw * recadre, ih, xx, y + hb, li, hi);
      else couvrir(g, img, xx, y + hb, li, hi);
    }
  } else {
    for (let xx = x, k = 0; xx < x + l; xx += li, k++) { g.fillStyle = k % 2 ? '#4A0D14' : '#5C1119'; g.fillRect(xx, y + hb, li, hi); }
  }
  g.fillStyle = 'rgba(40,0,6,0.15)';
  g.fillRect(x, y + hb, l, hi);
  g.fillStyle = teinte;
  g.fillRect(x, y, l, hb);
  police(g, 500, 13);
  g.textBaseline = 'middle';
  g.fillStyle = 'rgba(255,255,255,0.95)';
  g.fillText(nom, x + 8, y + hb / 2 + 1);
  g.restore();
  g.strokeStyle = choisi ? '#FFFFFF' : 'rgba(255,255,255,0.28)';
  g.lineWidth = choisi ? 3 : 1.5;
  rr(g, x + 0.75, y + 0.75, l - 1.5, h - 1.5, 7);
  g.stroke();
  if (choisi) {
    g.fillStyle = '#FFFFFF';
    rr(g, x - 2, y + h / 2 - 14, 6, 28, 3); g.fill();
    rr(g, x + l - 4, y + h / 2 - 14, 6, 28, 3); g.fill();
  }
}
function clipAudio(g, x, y, l, h, nom, teinte, onde1, graine) {
  const hb = 18;
  g.save();
  rr(g, x, y, l, h, 7); g.clip();
  g.fillStyle = '#3A0A10';
  g.fillRect(x, y, l, h);
  g.fillStyle = teinte;
  g.fillRect(x, y, l, hb);
  police(g, 500, 12);
  g.textBaseline = 'middle';
  g.fillStyle = 'rgba(255,255,255,0.92)';
  g.fillText(nom, x + 8, y + hb / 2 + 1);
  onde(g, x, x + l, y + hb + (h - hb) / 2, (h - hb) * 0.42, onde1, graine);
  g.restore();
  g.strokeStyle = 'rgba(255,255,255,0.25)';
  g.lineWidth = 1.5;
  rr(g, x + 0.75, y + 0.75, l - 1.5, h - 1.5, 7);
  g.stroke();
}

function vidTimeline(g, o) {
  const x = 48, y = 800, l = 928, h = 540, R = 22;
  g.save();
  g.fillStyle = 'rgba(17,5,7,0.97)';
  rr(g, x, y, l, h, R);
  ombre(g, o, 'rgba(15,0,2,0.7)', 80, 34);
  g.fill();
  ombre(g, o, 'rgba(15,0,2,0.4)', 18, 6);
  g.fill();
  g.restore();
  g.strokeStyle = 'rgba(255,138,128,0.18)';
  g.lineWidth = 1.5;
  rr(g, x + 0.75, y + 0.75, l - 1.5, h - 1.5, R);
  g.stroke();
  // barre d'outils : flèche de sélection, lame, aimant ; zoom à droite
  const yo = y + 26;
  g.fillStyle = 'rgba(255,255,255,0.9)';
  g.beginPath();
  g.moveTo(x + 26, yo - 11); g.lineTo(x + 26, yo + 9); g.lineTo(x + 31, yo + 4); g.lineTo(x + 35, yo + 12); g.lineTo(x + 38, yo + 10); g.lineTo(x + 34, yo + 3); g.lineTo(x + 41, yo + 2); g.closePath();
  g.fill();
  g.strokeStyle = '#FF8A80';
  g.lineWidth = 2.5;
  g.lineCap = 'round';
  g.beginPath(); g.moveTo(x + 62, yo + 10); g.lineTo(x + 78, yo - 10); g.stroke();
  g.beginPath(); g.moveTo(x + 66, yo - 6); g.lineTo(x + 76, yo + 4); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.7)';
  g.beginPath(); g.arc(x + 108, yo - 1, 8, Math.PI, 0); g.moveTo(x + 100, yo - 1); g.lineTo(x + 100, yo + 8); g.moveTo(x + 116, yo - 1); g.lineTo(x + 116, yo + 8); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.25)';
  g.beginPath(); g.moveTo(x + l - 190, yo); g.lineTo(x + l - 40, yo); g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.85)';
  g.beginPath(); g.arc(x + l - 120, yo, 7, 0, Math.PI * 2); g.fill();
  police(g, 600, 16);
  g.textBaseline = 'middle';
  g.fillStyle = 'rgba(255,255,255,0.6)';
  g.fillText('−', x + l - 214, yo); g.fillText('+', x + l - 30, yo);
  // règle temporelle
  const x0 = x + 100, x1 = x + l - 16, yr = y + 52, hr = 34;
  g.fillStyle = 'rgba(255,255,255,0.035)';
  g.fillRect(x0, yr, x1 - x0, hr);
  police(g, 500, 12, MONO);
  for (let k = 0, xx = x0; xx <= x1; xx += 22, k++) {
    const maj = k % 5 === 0;
    g.fillStyle = maj ? 'rgba(255,138,128,0.65)' : 'rgba(255,138,128,0.30)';
    g.fillRect(xx, yr + hr - (maj ? 13 : 7), 1.5, maj ? 13 : 7);
    if (maj && xx + 40 < x1) g.fillText('00:' + String(k).padStart(2, '0'), xx + 5, yr + 11);
  }
  // pistes
  const pistes = [
    { nom: 'V2', y: yr + hr + 10, h: 82 },
    { nom: 'V1', y: yr + hr + 100, h: 104 },
    { nom: 'A1', y: yr + hr + 212, h: 84 },
    { nom: 'A2', y: yr + hr + 304, h: 62 },
  ];
  for (const p of pistes) {
    g.fillStyle = 'rgba(255,255,255,0.03)';
    g.fillRect(x0, p.y, x1 - x0, p.h);
    g.fillStyle = 'rgba(255,255,255,0.05)';
    rr(g, x + 14, p.y, 76, p.h, 8); g.fill();
    police(g, 700, 15);
    g.fillStyle = p.nom[0] === 'V' ? '#FFB3AE' : '#FF8A80';
    g.fillText(p.nom, x + 30, p.y + p.h / 2 + 1);
  }
  const iC = o.image(IMG.cirque), iR = o.image(IMG.reve), iD = o.image(IMG.dors);
  const [v2, v1, a1, a2] = pistes;
  clipVideo(g, x0 + 196, v2.y + 3, 300, v2.h - 6, iR, 'reve-de-l-autre.mp4', '#9E1B2A', false);
  clipVideo(g, x0 + 520, v2.y + 3, x1 - x0 - 540, v2.h - 6, iD, 'je-dors-enfin.mp4', '#9E1B2A', false, 0.6);
  clipVideo(g, x0 + 2, v1.y + 3, 318, v1.h - 6, iC, 'digital-circus.mp4', '#D0352B', true);
  clipVideo(g, x0 + 326, v1.y + 3, 214, v1.h - 6, iD, 'je-dors-enfin.mp4', '#B8292A', false, 0.6);
  clipVideo(g, x0 + 546, v1.y + 3, x1 - x0 - 548, v1.h - 6, iC, 'digital-circus.mp4', '#D0352B', false);
  // fondu enchaîné entre deux plans
  g.fillStyle = 'rgba(255,255,255,0.85)';
  rr(g, x0 + 308, v1.y + v1.h / 2 - 12, 30, 24, 5); g.fill();
  g.strokeStyle = '#7A0B12'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(x0 + 312, v1.y + v1.h / 2 + 8); g.lineTo(x0 + 334, v1.y + v1.h / 2 - 8); g.stroke();
  clipAudio(g, x0 + 2, a1.y + 3, x1 - x0 - 4, a1.h - 6, 'voix.wav', '#7A1520', '#FF8A80', 3);
  clipAudio(g, x0 + 2, a2.y + 3, 520, a2.h - 6, 'musique.wav', '#5E1019', 'rgba(255,90,80,0.9)', 8);
  clipAudio(g, x0 + 530, a2.y + 3, x1 - x0 - 532, a2.h - 6, 'ambiance.wav', '#5E1019', 'rgba(255,90,80,0.9)', 13);
  // barre de défilement
  const ys = y + h - 30;
  g.fillStyle = 'rgba(255,255,255,0.06)';
  rr(g, x0, ys, x1 - x0, 10, 5); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.2)';
  rr(g, x0 + 120, ys, 360, 10, 5); g.fill();
  // tête de lecture (shader) : de x0 à x1, du milieu de la règle au bas de A2
  o.param('A', o.mx(x0 + 4), o.mx(x1 - 4), o.my(yr + hr * 0.5), o.my(a2.y + a2.h));
}

// ---------------------------------------------------------------- Design : couches

function desFond(g, o) {
  o.cadre();
  // plan de travail
  const x = 107, y = 249, l = 810, h = 1008;
  police(g, 500, 22);
  g.textBaseline = 'alphabetic';
  g.fillStyle = 'rgba(255,179,217,0.9)';
  g.fillText('Plan de travail 1', x, y - 16);
  // OMEGA (04/12, relecture) : plan de travail OPAQUE, à peine plus clair que le fond (un voile blanc translucide,
  // une fois converti en linéaire prémultiplié, ajoutait du blanc linéaire : un rectangle mauve laiteux)
  g.save();
  ombre(g, o, 'rgba(40,0,20,0.35)', 50, 20);
  g.fillStyle = melangeHex('#8A1552', '#FFFFFF', 0.06);
  g.fillRect(x, y, l, h);
  g.restore();
  g.strokeStyle = 'rgba(255,179,217,0.4)';
  g.lineWidth = 2;
  g.strokeRect(x, y, l, h);
  // composition géométrique en cours : un disque rose et un triangle SÉLECTIONNÉ (cadre de sélection, poignées
  // carrées) : on lit un objet du plan de travail, pas une fuite de lumière
  g.save();
  g.beginPath(); g.rect(x, y, l, h); g.clip();
  g.fillStyle = 'rgba(255,95,176,0.22)';
  g.beginPath(); g.arc(x + l * 0.68, y + h * 0.3, 255, 0, Math.PI * 2); g.fill();
  const t1 = [x + 473, y + h - 46], t2 = [x + 693, y + h - 46], t3 = [x + 583, y + h * 0.78];    // pointe sur le repère horizontal
  g.beginPath(); g.moveTo(t1[0], t1[1]); g.lineTo(t2[0], t2[1]); g.lineTo(t3[0], t3[1]); g.closePath();
  g.fillStyle = 'rgba(255,95,176,0.18)';
  g.fill();
  g.strokeStyle = '#FF5FB0';
  g.lineWidth = 2;
  g.lineJoin = 'round';
  g.stroke();
  g.restore();
  const sx0 = t1[0] - 10, sy0 = t3[1] - 10, sx1 = t2[0] + 10, sy1 = t1[1] + 10;
  g.strokeStyle = 'rgba(255,179,217,0.7)';
  g.lineWidth = 1.6;
  g.strokeRect(sx0, sy0, sx1 - sx0, sy1 - sy0);
  [[sx0, sy0], [sx1, sy0], [sx0, sy1], [sx1, sy1]].forEach(([a, b]) => {
    g.fillStyle = '#FFFFFF';
    g.fillRect(a - 6, b - 6, 12, 12);
    g.strokeStyle = '#FF5FB0';
    g.lineWidth = 2;
    g.strokeRect(a - 6, b - 6, 12, 12);
  });
  // repères cyan (façon logiciel de mise en page), qui s'effacent vers les bords de la couche
  const repere = (x0, y0, x1, y1) => {
    const d = g.createLinearGradient(x0, y0, x1, y1);
    d.addColorStop(0, 'rgba(80,232,255,0)');
    d.addColorStop(0.18, 'rgba(80,232,255,0.38)');
    d.addColorStop(0.82, 'rgba(80,232,255,0.38)');
    d.addColorStop(1, 'rgba(80,232,255,0)');
    g.strokeStyle = d;
    g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
  };
  repere(x + l * 0.5, -120, x + l * 0.5, BH + 120);
  repere(-140, y + h * 0.78, BL + 140, y + h * 0.78);
}

function desCarte(g, o) {
  // carte Trip Ice (le logo principal de la planche)
  const x = 182, y = 360, l = 660, h = 420, R = 24;
  g.save();
  g.fillStyle = '#FFF7F4';
  rr(g, x, y, l, h, R);
  ombre(g, o, 'rgba(45,0,22,0.5)', 60, 26);
  g.fill();
  ombre(g, o, 'rgba(45,0,22,0.3)', 14, 5);
  g.fill();
  g.restore();
  const img = o.image(IMG.trip);
  const xi = x + 30, yi = y + 30, li = l - 60, hi = 200;
  if (img) {
    g.save();
    rr(g, xi, yi, li, hi, 12); g.clip();
    g.fillStyle = '#FFF5F3'; g.fillRect(xi, yi, li, hi);
    // recadrage sur le logo principal horizontal (coin haut gauche de la planche : sans la version empilée
    // à sa droite ni la signature du coin droit)
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    const sx = iw * 0.003, sy = ih * 0.09, sw = iw * 0.438, sh = ih * 0.31;
    const k = Math.min(li / sw, hi / sh);
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, sx, sy, sw, sh, xi + (li - sw * k) / 2, yi + (hi - sh * k) / 2, sw * k, sh * k);
    g.restore();
  } else {
    // repli : le nom de la marque en lettrage vert et rouge
    g.fillStyle = '#FFF0EE';
    rr(g, xi, yi, li, hi, 12); g.fill();
    police(g, 800, 96);
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    g.fillStyle = '#5D9C59'; g.fillText('Trip', xi + li * 0.32, yi + hi / 2);
    g.fillStyle = '#DF2E38'; g.fillText('Ice', xi + li * 0.72, yi + hi / 2);
    g.textAlign = 'left';
  }
  g.fillStyle = 'rgba(138,21,82,0.12)';
  g.fillRect(x + 30, yi + hi + 22, l - 60, 1.5);
  g.textBaseline = 'alphabetic';
  police(g, 700, 36);
  g.fillStyle = '#8A1552';
  g.fillText('Trip Ice', x + 32, yi + hi + 76);
  police(g, 400, 20);
  g.fillStyle = '#9C6B83';
  g.fillText('Identité graphique · logo', x + 32, yi + hi + 108);
  // pastilles « livrables »
  police(g, 600, 15);
  let xp = x + 32;
  for (const t of ['Logo', 'Typographies', 'Moodboard']) {
    const lp = g.measureText(t).width + 26;
    g.fillStyle = 'rgba(255,95,176,0.16)';
    rr(g, xp, yi + hi + 128, lp, 30, 15); g.fill();
    g.fillStyle = '#B01F69';
    g.fillText(t, xp + 13, yi + hi + 148);
    xp += lp + 10;
  }
  // nuanciers (couleurs réelles de la planche + rose du monde)
  const nuances = ['#DF2E38', '#5D9C59', '#C7E8CA', '#DDF7E3', '#FF5FB0', '#FFFFFF'];
  const ts = 78, esp = 38, x0 = 512 - (nuances.length * ts + (nuances.length - 1) * esp) / 2, ys = 850;
  nuances.forEach((c, i) => {
    const xs = x0 + i * (ts + esp);
    g.save();
    ombre(g, o, 'rgba(40,0,20,0.4)', 18, 8);
    g.fillStyle = c;
    rr(g, xs, ys, ts, ts, 18); g.fill();
    g.restore();
    if (i === 0) {
      g.strokeStyle = '#FFFFFF';
      g.lineWidth = 4;
      rr(g, xs - 8, ys - 8, ts + 16, ts + 16, 24); g.stroke();
    }
    police(g, 500, 14, MONO);
    g.textAlign = 'center';
    g.fillStyle = 'rgba(255,209,232,0.85)';
    g.fillText(c, xs + ts / 2, ys + ts + 30);
    g.textAlign = 'left';
  });
}

function desTrace(g, o) {
  // tracé de Bézier à la plume (ancres carrées, poignées rondes) ; les règles graduées sont dans le shader (d 0)
  const P = [[96, 1330], [384, 1118], [676, 1292], [930, 1058]];
  const H = [[170, 1205], [236, 1118], [532, 1118], [536, 1292], [816, 1292], [880, 1160]];
  const chemin = () => {
    g.beginPath();
    g.moveTo(P[0][0], P[0][1]);
    g.bezierCurveTo(H[0][0], H[0][1], H[1][0], H[1][1], P[1][0], P[1][1]);
    g.bezierCurveTo(H[2][0], H[2][1], H[3][0], H[3][1], P[2][0], P[2][1]);
    g.bezierCurveTo(H[4][0], H[4][1], H[5][0], H[5][1], P[3][0], P[3][1]);
  };
  g.lineCap = 'round';
  g.lineJoin = 'round';
  chemin();
  g.strokeStyle = 'rgba(60,0,30,0.35)';
  g.lineWidth = 22;
  g.stroke();
  chemin();
  g.strokeStyle = '#FFFFFF';
  g.lineWidth = 9;
  g.stroke();
  // poignées : les deux poignées de l'ancre 1 (lissée), celles de l'ancre 2 (sélectionnée)
  const poignee = (a, b) => {
    g.strokeStyle = 'rgba(255,255,255,0.9)';
    g.lineWidth = 2.5;
    g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
    g.fillStyle = '#FF5FB0';
    g.beginPath(); g.arc(b[0], b[1], 9, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#FFFFFF'; g.lineWidth = 3; g.stroke();
  };
  poignee(P[1], H[1]); poignee(P[1], H[2]);
  poignee(P[2], H[3]); poignee(P[2], H[4]);
  P.forEach(([a, b], i) => {
    const t = 24;
    g.fillStyle = i === 2 ? '#FF5FB0' : '#FFFFFF';
    g.fillRect(a - t / 2, b - t / 2, t, t);
    g.strokeStyle = i === 2 ? '#FFFFFF' : '#8A1552';
    g.lineWidth = 3.5;
    g.strokeRect(a - t / 2, b - t / 2, t, t);
  });
  // curseur plume, pointe sur la dernière ancre
  g.save();
  g.translate(P[3][0] + 12, P[3][1] - 12);
  g.rotate(0.62);
  g.scale(1.25, 1.25);
  ombre(g, o, 'rgba(40,0,20,0.45)', 14, 6);
  g.fillStyle = '#FFFFFF';
  g.beginPath();
  g.moveTo(0, 0); g.lineTo(-17, -36); g.lineTo(-13, -58); g.lineTo(13, -58); g.lineTo(17, -36); g.closePath();
  g.fill();
  sansOmbre(g);
  g.strokeStyle = '#2A0716'; g.lineWidth = 3; g.lineJoin = 'round'; g.stroke();
  g.fillStyle = '#FFFFFF';
  rr(g, -15, -76, 30, 14, 3); g.fill(); g.stroke();
  g.beginPath(); g.moveTo(0, -2); g.lineTo(0, -30); g.stroke();
  g.beginPath(); g.arc(0, -34, 4.5, 0, Math.PI * 2); g.fillStyle = '#2A0716'; g.fill();
  g.restore();
  // cube en fil de fer (shader) : centre et demi-arête
  o.param('A', o.mx(800), o.my(212), 92 * o.k, 0);
}

// ---------------------------------------------------------------- Contact : couches

function conFond(g, o) {
  o.cadre();
  // halo doré très doux derrière l'enveloppe, cercles concentriques (ondes d'un message qui part)
  halo(g, 512, 700, 540, '#FFD60A', 0.11);
  g.lineWidth = 2;
  const r = alea(63);
  [280, 390, 500, 610].forEach((R, i) => {
    g.strokeStyle = rgba('#FFD60A', 0.09 - i * 0.015);
    g.beginPath(); g.arc(512, 720, R, 0, Math.PI * 2); g.stroke();
    const a = r() * Math.PI * 2;
    g.fillStyle = rgba('#FFD60A', 0.38 - i * 0.06);
    g.beginPath(); g.arc(512 + Math.cos(a) * R, 720 + Math.sin(a) * R, 5, 0, Math.PI * 2); g.fill();
  });
}

function conEnveloppe(g, o) {
  const J = '#FFD60A';
  const x = 172, y = 720, l = 680, h = 440, R = 30, cx = 512, ha = 330;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  // rabat ouvert (derrière)
  g.save();
  ombre(g, o, 'rgba(0,0,0,0.55)', 60, 26);
  g.fillStyle = '#171B24';
  g.beginPath(); g.moveTo(x + 6, y + 4); g.lineTo(cx, y - ha); g.lineTo(x + l - 6, y + 4); g.closePath(); g.fill();
  g.restore();
  g.strokeStyle = J; g.lineWidth = 7;
  g.beginPath(); g.moveTo(x + 6, y + 4); g.lineTo(cx, y - ha); g.lineTo(x + l - 6, y + 4); g.stroke();
  // fond de l'enveloppe. OMEGA (04/12, relecture) : son contour complet est tracé ICI, avant la lettre : la lettre
  // cache la charnière du rabat (avant, le bord haut jaune la coupait en deux sous le @)
  g.fillStyle = '#141820';
  rr(g, x, y, l, h, R); g.fill();
  g.strokeStyle = J; g.lineWidth = 7;
  rr(g, x, y, l, h, R); g.stroke();
  // lettre qui sort, avec son @ (OMEGA (04/12, relecture) : plus grand et plus gras, lisible de loin ; une seule
  // ligne grise dessous)
  const xl = x + 120, yl = y - 196, ll = l - 240, hl = 430;
  g.save();
  ombre(g, o, 'rgba(0,0,0,0.45)', 30, 10);
  g.fillStyle = '#F6F3EA';
  rr(g, xl, yl, ll, hl, 16); g.fill();
  g.restore();
  police(g, 700, 230);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#12151C';
  g.fillText('@', cx, yl + 140);
  g.textAlign = 'left';
  g.fillStyle = '#D9D4C6';
  rr(g, xl + 80, yl + 280, ll - 160, 14, 7); g.fill();
  // poche avant (en V)
  g.save();
  ombre(g, o, 'rgba(0,0,0,0.5)', 24, -6);
  g.fillStyle = '#1D222D';
  g.beginPath();
  g.moveTo(x, y + R);
  g.lineTo(cx, y + 250);
  g.lineTo(x + l, y + R);
  g.lineTo(x + l, y + h - R); g.quadraticCurveTo(x + l, y + h, x + l - R, y + h);
  g.lineTo(x + R, y + h); g.quadraticCurveTo(x, y + h, x, y + h - R);
  g.closePath();
  g.fill();
  g.restore();
  // plis du bas
  g.strokeStyle = rgba(J, 0.35); g.lineWidth = 3;
  g.beginPath(); g.moveTo(x + 26, y + h - 22); g.lineTo(cx - 76, y + 272); g.moveTo(x + l - 26, y + h - 22); g.lineTo(cx + 76, y + 272); g.stroke();
  // contour jaune de la poche : chemin OUVERT, sans bord haut (la charnière reste derrière la lettre)
  g.strokeStyle = J; g.lineWidth = 7;
  g.beginPath();
  g.moveTo(x, y + R);
  g.lineTo(x, y + h - R); g.quadraticCurveTo(x, y + h, x + R, y + h);
  g.lineTo(x + l - R, y + h); g.quadraticCurveTo(x + l, y + h, x + l, y + h - R);
  g.lineTo(x + l, y + R);
  g.stroke();
  g.beginPath(); g.moveTo(x + 4, y + R * 0.7); g.lineTo(cx, y + 250); g.lineTo(x + l - 4, y + R * 0.7); g.stroke();
  // cachet
  g.fillStyle = J;
  g.beginPath(); g.arc(cx, y + 252, 32, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#12151C';
  etoile4(g, cx, y + 252, 18, 0.25); g.fill();
}

function conAvant(g, o) {
  const J = '#FFD60A';
  // traînée pointillée vers l'avion de papier
  g.strokeStyle = rgba(J, 0.55);
  g.lineWidth = 4;
  g.lineCap = 'round';
  if (g.setLineDash) g.setLineDash([2, 16]);
  g.beginPath();
  g.moveTo(130, 520);
  g.bezierCurveTo(260, 360, 470, 470, 560, 330);
  g.bezierCurveTo(620, 240, 700, 250, 760, 262);
  g.stroke();
  if (g.setLineDash) g.setLineDash([]);
  // avion de papier
  g.save();
  g.translate(830, 236);
  g.rotate(-0.42);
  const s = 70;
  const A = [s, 0], B = [-0.9 * s, -0.62 * s], C = [-0.42 * s, 0.04 * s], D = [-0.9 * s, 0.62 * s], E = [-0.6 * s, 0.34 * s];
  const tri = (p, couleur) => { g.beginPath(); p.forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b))); g.closePath(); g.fillStyle = couleur; g.fill(); };
  ombre(g, o, 'rgba(0,0,0,0.5)', 20, 8);
  tri([A, B, C], J);
  sansOmbre(g);
  tri([A, C, D], '#FFF4C2');
  tri([A, C, E], '#C9A500');
  g.strokeStyle = '#FFFFFF';
  g.lineWidth = 2.5;
  g.lineJoin = 'round';
  g.beginPath(); [A, B, C, D, A].forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b))); g.stroke();
  g.restore();
  // poussière dorée
  const r = alea(57);
  for (let i = 0; i < 26; i++) {
    g.fillStyle = rgba(i % 3 ? J : '#FFFFFF', 0.25 + r() * 0.45);
    g.beginPath(); g.arc(r() * BL, r() * BH, 1.4 + r() * 2.4, 0, Math.PI * 2); g.fill();
  }
}

// ================================================================ table des mondes

// d : profondeur (m derrière la feuille) ; e : demi-taille / demi-ouverture ; f : résolution (× 1024 × 1448) ;
// texte : la couche porte du texte (redessinée une fois quand Outfit arrive) ;
// images(basse) : images montrées par la couche (OMEGA (04/12, relecture) : son premier dessin les attend, au plus
// ATTENTE_IMAGES ms, au lieu d'être refait à chaque image reçue)
const PLANS = {
  code: [
    { d: 1.30, e: 1.12, f: 0.75, texte: true, dessiner: codeFond },
    { d: 0.55, e: 1.00, f: 1.00, texte: true, dessiner: codeEditeur },
    { d: 0.22, e: 1.00, f: 0.75, texte: true, dessiner: codeAvant },
  ],
  depthblitz: [
    { d: 1.70, e: 1.30, f: 0.60, texte: false, dessiner: dbFond },
    { d: 0.85, e: 1.00, f: 1.00, texte: false, dessiner: dbSousMarin, images: (b) => [b ? IMG.sous400 : IMG.sous800] },
    // OMEGA (04/12, relecture) : e 1,00 → 1,20 (le bas de la couche entrait dans le champ), f 0,75 → 0,85
    { d: 0.32, e: 1.20, f: 0.85, texte: false, dessiner: dbAvant },
  ],
  video: [
    // OMEGA (04/12, relecture) : e 1,30 → 1,60 (de biais, le bout des pellicules entrait dans le champ), f 0,60 → 0,70
    { d: 1.50, e: 1.60, f: 0.70, texte: false, dessiner: vidFond, images: () => [IMG.cirque, IMG.reve] },
    { d: 0.80, e: 1.00, f: 1.00, texte: true, dessiner: vidMoniteur, images: () => [IMG.cirque] },
    { d: 0.30, e: 1.00, f: 1.00, texte: true, dessiner: vidTimeline, images: () => [IMG.cirque, IMG.reve, IMG.dors] },
  ],
  design: [
    { d: 1.40, e: 1.30, f: 0.65, texte: true, dessiner: desFond },
    { d: 0.75, e: 1.00, f: 1.00, texte: true, dessiner: desCarte, images: () => [IMG.trip] },
    { d: 0.30, e: 1.00, f: 0.75, texte: false, dessiner: desTrace },     // OMEGA (04/12, relecture) : aucun texte
  ],
  contact: [
    { d: 1.40, e: 1.30, f: 0.50, texte: false, dessiner: conFond },
    { d: 0.60, e: 1.00, f: 0.85, texte: true, dessiner: conEnveloppe },
    { d: 0.25, e: 1.00, f: 0.60, texte: false, dessiner: conAvant },
  ],
};

// OMEGA (04/12, relecture) : valeurs des uParam tant que la couche animée n'est pas dessinée (A, B, C) : hors de
// tout champ, rien ne scintille ni ne pulse au milieu d'un champ vide. Code et Design : 0 (demi-tailles nulles :
// curseur, frappe et cube déjà invisibles).
const NEUTRES = {
  depthblitz: { A: [99, 99, 99, 99], B: [99, 99, 99, 99] },
  video: { A: [99, 99, 99, 99], B: [99, 99, 0, 0], C: [99, 99, 99, 0] },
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
    extraits: () => (e.memo.extraits || (e.memo.extraits = extraits(e.contenu))),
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
  const n = NEUTRES[id];
  if (n) for (const k of Object.keys(n)) e.u['uParam' + k].value.fromArray(n[k]);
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
