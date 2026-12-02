// util/couvertures.js [Formes] : couvertures canvas des étendards de Ζ (1 024 × 1 664 par défaut).
// Polices : Outfit partout (charte sombre du 02/12 ; plus de Noto Serif Display ni de JetBrains Mono).
// Tissu noir tissé (sergé), broderies d'or (fil + ombre + points de satin), titre en soie ivoire, type en capitales argent,
// « Ζ.n » brodé en bas. Avec image : image en « contain » dans un double cadre brodé. Sans image : composition
// générative propre au projet (motdepasse, tuiles, 360, initiale). Le dernier étendard : « Votre projet ? » → Ω.
// Le tissu est une œuvre (jamais gravé). La bordure suit l'encoche en V de 0,5 m prévue par le chapitre (3.6).
import * as THREE from 'three';
import { chargerPolices, policeCanvas } from './texte3d.js';
import { cheminSVG, GLYPHES } from './glyphes.js';
import { rng } from './geometrie.js';

const OR = '#D8B66A', OR_CLAIR = '#F6DE9C', OR_FONCE = '#9C7432';
const IVOIRE = '#F2F0EA', ARGENT = '#A9AFB7';
const MOTIFS = ['motdepasse', 'tuiles', '360', 'initiale', 'votreProjet'];
const ENCOCHE = 0.5 / 3.9;     // hauteur de l'encoche en V / hauteur du tissu

// ------------------------------------------------------------------ choix du motif

/** Motif d'un projet : projet.motif s'il est valide, sinon déduit du titre ; 'votreProjet' si le projet est vide. */
export function motifDe(projet) {
  if (!projet || projet.votreProjet || !String(projet.titre || '').trim()) return 'votreProjet';
  const m = String(projet.motif || '').trim();
  if (MOTIFS.includes(m)) return m;
  const t = String(projet.titre || '');
  if (/mots? de passe/i.test(t)) return 'motdepasse';
  if (/tiled|carte/i.test(t)) return 'tuiles';
  if (/360|commer/i.test(t)) return '360';
  return 'initiale';
}

// ------------------------------------------------------------------ outils

function hashEntier(x, y, s) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function graineDe(projet, index) {
  const t = String((projet && projet.titre) || '') + '|' + index;
  let h = 2166136261;
  for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function chargerImage(src) {
  return new Promise((ok, ko) => {
    const im = new Image();
    im.decoding = 'async';
    im.onload = () => ok(im);
    im.onerror = () => ko(new Error('image introuvable : ' + src));
    im.src = src;
  });
}

// Tuile de tissu (192 px, période du sergé = 12 px) : fils arrondis de 3 px + grain fin ; calculée une fois
let TUILE = null;
function tuileTissu() {
  if (TUILE) return TUILE;
  const n = 192;
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d');
  const img = g.createImageData(n, n);
  const d = img.data;
  for (let y = 0; y < n; y++) {
    const filY = Math.sin(Math.PI * ((y % 3) + 0.5) / 3);
    for (let x = 0; x < n; x++) {
      const dessus = (((x / 3) | 0) + ((y / 3) | 0)) & 3;          // sergé 2/2 : la chaîne passe dessus 2 fois sur 4
      const fil = dessus < 2 ? Math.sin(Math.PI * ((x % 3) + 0.5) / 3) : filY;
      const v = 0.7 + 0.36 * fil + 0.14 * (hashEntier(x, y, 7) - 0.5);
      const i = (y * n + x) * 4;
      d[i] = 11 * v; d[i + 1] = 11 * v; d[i + 2] = 13 * v; d[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  TUILE = c;
  return c;
}

// Tissu noir #0B0B0D : sergé, marbrure lente (petite grille agrandie en bilinéaire), vignettage
function tisser(g, w, h, graine) {
  g.fillStyle = g.createPattern(tuileTissu(), 'repeat') || '#0B0B0D';
  g.fillRect(0, 0, w, h);
  const r = rng(graine);
  const m = document.createElement('canvas');
  m.width = 10; m.height = 15;
  const mg = m.getContext('2d');
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) {
    const v = r();
    mg.fillStyle = v > 0.5 ? `rgba(255,255,255,${((v - 0.5) * 0.05).toFixed(4)})` : `rgba(0,0,0,${((0.5 - v) * 0.32).toFixed(4)})`;
    mg.fillRect(x, y, 1, 1);
  }
  g.save();
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.drawImage(m, 0, 0, w, h);
  g.restore();
  const vg = g.createRadialGradient(w / 2, h * 0.42, Math.min(w, h) * 0.25, w / 2, h * 0.5, Math.max(w, h) * 0.75);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.38)');
  g.fillStyle = vg;
  g.fillRect(0, 0, w, h);
}

// Trait brodé : ombre du fil, fil d'or, points de satin (reflets)
function broder(g, chemin, largeur, couleur = OR) {
  g.save();
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.setLineDash([]);
  g.strokeStyle = 'rgba(0,0,0,0.78)';
  g.lineWidth = largeur * 1.5 + 1;
  g.translate(0, largeur * 0.5 + 0.6);
  g.stroke(chemin);
  g.translate(0, -(largeur * 0.5 + 0.6));
  g.strokeStyle = couleur;
  g.lineWidth = largeur;
  g.stroke(chemin);
  g.setLineDash([Math.max(1.5, largeur * 1.6), Math.max(1, largeur * 1.1)]);
  g.strokeStyle = 'rgba(246,222,156,0.8)';
  g.lineWidth = Math.max(0.6, largeur * 0.4);
  g.stroke(chemin);
  g.restore();
}

// Texte avec interlettrage manuel (indépendant du support de ctx.letterSpacing)
function largeurTexte(g, texte, esp) {
  if (!esp) return g.measureText(texte).width;
  let l = 0;
  for (const ch of Array.from(texte)) l += g.measureText(ch).width + esp;
  return Math.max(0, l - esp);
}
function ecrire(g, texte, x, y, esp) {
  if (!esp) { g.fillText(texte, x, y); return; }
  let cx = x;
  for (const ch of Array.from(texte)) { g.fillText(ch, cx, y); cx += g.measureText(ch).width + esp; }
}

// Texte brodé en soie (dégradé de fil + satin oblique + ombre portée sur le tissu)
function texteSoie(g, texte, x, y, police, { couleurs = [OR_CLAIR, OR, OR_FONCE], align = 'center', esp = 0, satin = 0.2 } = {}) {
  if (!texte) return 0;
  g.save();
  g.font = police;
  const larg = largeurTexte(g, texte, esp);
  const m = g.measureText('ÉHgjp');
  const taille = parseFloat((/(\d+(?:\.\d+)?)px/.exec(police) || [0, 40])[1]);
  const asc = m.actualBoundingBoxAscent || taille * 0.9;
  const desc = m.actualBoundingBoxDescent || taille * 0.3;
  const pad = Math.ceil(taille * 0.15) + 4;
  const W = Math.max(1, Math.ceil(larg + pad * 2)), H = Math.max(1, Math.ceil(asc + desc + pad * 2));
  const off = document.createElement('canvas');
  off.width = W; off.height = H;
  const o = off.getContext('2d');
  o.font = police;
  o.textBaseline = 'alphabetic';
  o.fillStyle = '#fff';
  ecrire(o, texte, pad, pad + asc, esp);
  o.globalCompositeOperation = 'source-in';
  const dg = o.createLinearGradient(0, pad, 0, pad + asc + desc);
  dg.addColorStop(0, couleurs[0]); dg.addColorStop(0.5, couleurs[1]); dg.addColorStop(1, couleurs[2]);
  o.fillStyle = dg;
  o.fillRect(0, 0, W, H);
  if (satin > 0) {
    o.globalCompositeOperation = 'source-atop';
    o.lineWidth = 1;
    let k = 0;
    for (let i = -H; i < W; i += 3, k++) {
      o.strokeStyle = k % 2 ? `rgba(255,244,214,${satin})` : `rgba(40,24,4,${satin * 1.2})`;
      o.beginPath(); o.moveTo(i, H); o.lineTo(i + H * 0.6, 0); o.stroke();
    }
  }
  const x0 = align === 'center' ? x - larg / 2 : align === 'right' ? x - larg : x;
  g.shadowColor = 'rgba(0,0,0,0.85)';
  g.shadowBlur = Math.max(2, taille * 0.06);
  g.shadowOffsetY = Math.max(1, taille * 0.03);
  g.drawImage(off, x0 - pad, y - asc - pad);
  g.restore();
  return larg;
}

// Largeur d'une lettre de glyphes.js à une hauteur de capitale donnée (0 si indisponible)
function largeurGlyphe(lettre, hauteur) {
  const gl = GLYPHES[lettre];
  if (!gl || !gl.boite) return 0;
  return (gl.boite.maxX - gl.boite.minX) * hauteur / 100;
}

// Lettre grecque de glyphes.js brodée (même dessin que l'interface) ; bord gauche à x, capitale de yHaut à yHaut + hauteur
function glypheBrode(g, lettre, x, yHaut, hauteur) {
  const d = cheminSVG(lettre);
  const gl = GLYPHES[lettre];
  if (!d || !gl || !gl.boite) return 0;
  let p;
  try { p = new Path2D(d); } catch (e) { return 0; }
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
  dg.addColorStop(0, OR_CLAIR); dg.addColorStop(0.5, OR); dg.addColorStop(1, OR_FONCE);
  g.fillStyle = dg;
  g.fillRect(-5, -5, 110, 110);
  g.lineWidth = 1 / k;
  let n = 0;
  for (let i = -110; i < 110; i += 3 / k, n++) {
    g.strokeStyle = n % 2 ? 'rgba(255,244,214,0.2)' : 'rgba(40,24,4,0.24)';
    g.beginPath(); g.moveTo(i, 105); g.lineTo(i + 63, -5); g.stroke();
  }
  g.restore();
  return largeurGlyphe(lettre, hauteur) || 1;
}

// Coupe un titre en au plus deux lignes équilibrées qui tiennent dans `max`
function couperTitre(g, texte, max) {
  if (g.measureText(texte).width <= max) return [texte];
  const mots = texte.split(/\s+/);
  let meilleur = [texte], ecart = Infinity;
  for (let i = 1; i < mots.length; i++) {
    const a = mots.slice(0, i).join(' '), b = mots.slice(i).join(' ');
    const la = g.measureText(a).width, lb = g.measureText(b).width;
    if (Math.max(la, lb) <= max && Math.abs(la - lb) < ecart) { ecart = Math.abs(la - lb); meilleur = [a, b]; }
  }
  return meilleur;
}

// Filet orné : trait — losange — trait
function ornement(g, cx, y, demi, e) {
  const p = new Path2D();
  p.moveTo(cx - demi, y); p.lineTo(cx - 18 * e, y);
  p.moveTo(cx + 18 * e, y); p.lineTo(cx + demi, y);
  broder(g, p, 1.6 * e);
  const l = new Path2D();
  l.moveTo(cx, y - 9 * e); l.lineTo(cx + 9 * e, y); l.lineTo(cx, y + 9 * e); l.lineTo(cx - 9 * e, y); l.closePath();
  broder(g, l, 1.8 * e);
}

// Bordure double qui suit l'encoche en V du bas
function bordure(g, L, H, e) {
  const apex = H * (1 - ENCOCHE);
  for (const [m, w] of [[36 * e, 2.2 * e], [46 * e, 1.1 * e]]) {
    const p = new Path2D();
    p.moveTo(m, m); p.lineTo(L - m, m); p.lineTo(L - m, H - m * 1.6);
    p.lineTo(L / 2, apex - m * 1.25); p.lineTo(m, H - m * 1.6); p.closePath();
    broder(g, p, w);
  }
  // petits fleurons aux coins du haut
  for (const sx of [1, -1]) {
    const x = sx > 0 ? 36 * e : L - 36 * e, y = 36 * e;
    const f = new Path2D();
    f.moveTo(x + sx * 22 * e, y + 22 * e);
    f.quadraticCurveTo(x + sx * 4 * e, y + 22 * e, x + sx * 4 * e, y + 4 * e);
    broder(g, f, 1.4 * e);
  }
}

// ------------------------------------------------------------------ compositions génératives (zone x0, y0, w, h)

function compoMotDePasse(g, z, r, e) {
  const jeu = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789#$%&*+?@!';
  z = { x: z.x + 40 * e, y: z.y, w: z.w - 80 * e, h: z.h };   // marge : cadres et curseur restent dans la bordure
  const cols = 16, lignes = 13;
  const cw = z.w / cols, ch = (z.h - 70 * e) / lignes;
  const yGrille = z.y + 70 * e;
  // jauge de robustesse : 5 barres, 4 brodées
  for (let i = 0; i < 5; i++) {
    const x = z.x + z.w / 2 - 150 * e + i * 62 * e;
    const p = new Path2D(); p.moveTo(x, z.y + 22 * e); p.lineTo(x + 46 * e, z.y + 22 * e);
    broder(g, p, (i < 4 ? 6 : 1.4) * e, i < 4 ? OR : 'rgba(216,182,106,0.45)');
  }
  const surlignees = [3, 7, 10];
  g.save();
  g.font = policeCanvas(`400 ${Math.round(28 * e)}px "Outfit"`);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let j = 0; j < lignes; j++) {
    const fort = surlignees.includes(j);
    for (let i = 0; i < cols; i++) {
      const car = jeu[Math.floor(r() * jeu.length)];
      g.fillStyle = fort ? OR_CLAIR : `rgba(216,182,106,${0.16 + r() * 0.16})`;
      g.fillText(car, z.x + (i + 0.5) * cw, yGrille + (j + 0.5) * ch);
    }
  }
  g.restore();
  for (const j of surlignees) {
    const y0 = yGrille + j * ch + 3 * e, y1 = yGrille + (j + 1) * ch - 3 * e;
    for (const [d, w] of [[0, 2 * e], [6 * e, 1 * e]]) {
      const p = new Path2D();
      if (p.roundRect) p.roundRect(z.x - 10 * e - d, y0 - d, z.w + 20 * e + 2 * d, y1 - y0 + 2 * d, 8 * e);
      else p.rect(z.x - 10 * e - d, y0 - d, z.w + 20 * e + 2 * d, y1 - y0 + 2 * d);
      broder(g, p, w);
    }
  }
  // curseur au bout de la deuxième ligne surlignée
  const yc = yGrille + surlignees[1] * ch;
  const pc = new Path2D(); pc.moveTo(z.x + z.w + 26 * e, yc + 8 * e); pc.lineTo(z.x + z.w + 26 * e, yc + ch - 8 * e);
  broder(g, pc, 4 * e, OR_CLAIR);
}

function compoTuiles(g, z, r, e) {
  const n = 16;
  const cote = Math.min(z.w, z.h);
  const t = cote / n;
  const x0 = z.x + (z.w - cote) / 2, y0 = z.y + (z.h - cote) / 2;
  // chemin : marche aléatoire vers la droite (monte ou descend parfois)
  const chemin = [];
  let i = 0, j = 2 + Math.floor(r() * (n - 4)), dernier = 0;   // dernier pas vertical (−1, 0, +1) : jamais de demi-tour
  chemin.push([i, j]);
  while (i < n - 1) {
    const choix = r();
    if (choix < 0.55 || chemin.length > 60) { i++; dernier = 0; }
    else if (choix < 0.78 && j > 1 && dernier !== 1) { j--; dernier = -1; }
    else if (j < n - 2 && dernier !== -1) { j++; dernier = 1; }
    else { i++; dernier = 0; }
    const der = chemin[chemin.length - 1];
    if (der[0] !== i || der[1] !== j) chemin.push([i, j]);
  }
  const surChemin = new Set(chemin.map(([a, b]) => a + ',' + b));
  // damier et grille
  g.save();
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
    if ((a + b) % 2) { g.fillStyle = 'rgba(216,182,106,0.05)'; g.fillRect(x0 + a * t, y0 + b * t, t, t); }
  }
  g.strokeStyle = 'rgba(216,182,106,0.2)';
  g.lineWidth = Math.max(0.8, e);
  g.beginPath();
  for (let k = 0; k <= n; k++) {
    g.moveTo(x0 + k * t, y0); g.lineTo(x0 + k * t, y0 + cote);
    g.moveTo(x0, y0 + k * t); g.lineTo(x0 + cote, y0 + k * t);
  }
  g.stroke();
  g.restore();
  // obstacles : arbres (triangles) et rochers (cercles) brodés, hors du chemin
  let poses = 0, essais = 0;
  while (poses < 26 && essais++ < 400) {
    const a = Math.floor(r() * n), b = Math.floor(r() * n);
    if (surChemin.has(a + ',' + b)) continue;
    const cx = x0 + (a + 0.5) * t, cy = y0 + (b + 0.5) * t;
    const p = new Path2D();
    if (r() < 0.6) { p.moveTo(cx, cy - t * 0.32); p.lineTo(cx + t * 0.28, cy + t * 0.26); p.lineTo(cx - t * 0.28, cy + t * 0.26); p.closePath(); }
    else p.arc(cx, cy, t * 0.24, 0, Math.PI * 2);
    broder(g, p, 1.5 * e, 'rgba(216,182,106,0.75)');
    poses++;
  }
  // le chemin, doublé façon broderie
  const centre = ([a, b]) => [x0 + (a + 0.5) * t, y0 + (b + 0.5) * t];
  for (const [dec, w] of [[-4 * e, 3.2 * e], [4 * e, 1.4 * e]]) {
    const p = new Path2D();
    chemin.forEach((c, k) => { const [x, y] = centre(c); if (k) p.lineTo(x + dec, y + dec); else p.moveTo(x + dec, y + dec); });
    broder(g, p, w);
  }
  const [xd, yd] = centre(chemin[0]), [xa, ya] = centre(chemin[chemin.length - 1]);
  const dep = new Path2D(); dep.arc(xd, yd, t * 0.3, 0, Math.PI * 2);
  broder(g, dep, 3 * e, OR_CLAIR);
  const arr = new Path2D();
  arr.moveTo(xa, ya + t * 0.35); arr.lineTo(xa, ya - t * 0.45); arr.lineTo(xa + t * 0.4, ya - t * 0.3); arr.lineTo(xa, ya - t * 0.15);
  broder(g, arr, 3 * e, OR_CLAIR);
}

function compo360(g, z, r, e) {
  const cx = z.x + z.w / 2, cy = z.y + z.h / 2;
  const R = Math.min(z.w, z.h) * 0.45;
  for (const [rr, w] of [[R, 2.6 * e], [R - 12 * e, 1.2 * e]]) {
    const p = new Path2D(); p.arc(cx, cy, rr, 0, Math.PI * 2); broder(g, p, w);
  }
  // graduations : 5°, 15°, 45°
  const ticks = new Path2D();
  for (let d = 0; d < 360; d += 5) {
    const a = (d - 90) * Math.PI / 180;
    const l = d % 45 === 0 ? 30 * e : d % 15 === 0 ? 19 * e : 10 * e;
    const r0 = R - 16 * e, r1 = r0 - l;
    ticks.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ticks.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
  }
  broder(g, ticks, 1.5 * e);
  g.save();
  g.font = policeCanvas(`400 ${Math.round(22 * e)}px "Outfit"`);
  g.fillStyle = OR;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const d of [0, 90, 180, 270]) {
    const a = (d - 90) * Math.PI / 180, rr = R + 30 * e;
    g.fillText(d + '°', cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  g.restore();
  // flèche de rotation (visite à 360°)
  const fr = R - 66 * e;
  const fl = new Path2D(); fl.arc(cx, cy, fr, -Math.PI * 0.35, Math.PI * 1.25);
  broder(g, fl, 2 * e, 'rgba(216,182,106,0.8)');
  const af = Math.PI * 1.25, ax = cx + Math.cos(af) * fr, ay = cy + Math.sin(af) * fr;
  const pointe = new Path2D();
  pointe.moveTo(ax + 16 * e, ay - 4 * e); pointe.lineTo(ax, ay); pointe.lineTo(ax + 6 * e, ay + 16 * e);
  broder(g, pointe, 2 * e, 'rgba(216,182,106,0.8)');
  // pictogramme de vitrine : store festonné, façade, porte, baie
  const L = R * 0.95, Hf = R * 0.72, xg = cx - L / 2, yb = cy + Hf * 0.55, yh = yb - Hf;
  const facade = new Path2D(); facade.rect(xg + 10 * e, yh + 40 * e, L - 20 * e, Hf - 40 * e);
  broder(g, facade, 2.2 * e);
  const store = new Path2D();
  store.moveTo(xg, yh + 40 * e); store.lineTo(xg + 14 * e, yh); store.lineTo(xg + L - 14 * e, yh); store.lineTo(xg + L, yh + 40 * e);
  const fest = 6, lf = L / fest;
  for (let k = fest; k > 0; k--) {
    const x1 = xg + k * lf, x2 = xg + (k - 1) * lf;
    store.quadraticCurveTo((x1 + x2) / 2, yh + 66 * e, x2, yh + 40 * e);
  }
  broder(g, store, 2.2 * e, OR_CLAIR);
  for (let k = 1; k < fest; k++) {
    const p = new Path2D(); p.moveTo(xg + 14 * e + k * (L - 28 * e) / fest, yh); p.lineTo(xg + k * lf, yh + 40 * e);
    broder(g, p, 1 * e);
  }
  const porte = new Path2D(); porte.rect(xg + L * 0.62, yh + 70 * e, L * 0.22, yb - yh - 70 * e);
  broder(g, porte, 1.8 * e);
  const baie = new Path2D(); baie.rect(xg + L * 0.12, yh + 70 * e, L * 0.4, (yb - yh) * 0.42);
  broder(g, baie, 1.8 * e);
  const sol = new Path2D(); sol.moveTo(xg - 30 * e, yb); sol.lineTo(xg + L + 30 * e, yb);
  broder(g, sol, 2 * e);
}

function compoInitiale(g, z, projet, r, e) {
  const lettre = (Array.from(String(projet.titre || '?').trim())[0] || '?').toUpperCase();
  const taille = Math.round(Math.min(z.h * 0.95, z.w * 0.8));
  g.save();
  g.font = policeCanvas(`300 ${taille}px "Outfit"`);
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  const m = g.measureText(lettre);
  const asc = m.actualBoundingBoxAscent || taille * 0.7, desc = m.actualBoundingBoxDescent || 0;
  const x = z.x + z.w / 2, y = z.y + z.h / 2 + (asc - desc) / 2;
  g.lineJoin = 'round';
  // double contour : large trait d'or, creusé au centre par un trait de tissu
  g.shadowColor = 'rgba(0,0,0,0.8)'; g.shadowBlur = 6 * e; g.shadowOffsetY = 3 * e;
  g.strokeStyle = OR; g.lineWidth = 9 * e;
  g.strokeText(lettre, x, y);
  g.shadowColor = 'transparent';
  g.strokeStyle = '#0B0B0D'; g.lineWidth = 4.5 * e;
  g.strokeText(lettre, x, y);
  g.setLineDash([3 * e, 2.2 * e]);
  g.strokeStyle = 'rgba(246,222,156,0.55)'; g.lineWidth = 1.2 * e;
  g.strokeText(lettre, x, y);
  g.restore();
  // arcs ornementaux
  for (let k = 0; k < 2; k++) {
    const p = new Path2D();
    const rr = Math.min(z.w, z.h) * (0.47 + k * 0.035);
    p.arc(z.x + z.w / 2, z.y + z.h / 2, rr, Math.PI * (0.15 + k * 0.05), Math.PI * (0.85 - k * 0.05));
    broder(g, p, (k ? 1 : 1.8) * e);
    const q = new Path2D();
    q.arc(z.x + z.w / 2, z.y + z.h / 2, rr, Math.PI * (1.15 + k * 0.05), Math.PI * (1.85 - k * 0.05));
    broder(g, q, (k ? 1 : 1.8) * e);
  }
  void r;
}

// ------------------------------------------------------------------ l'étendard

/**
 * Couverture d'un étendard de Ζ.
 * @param {{ titre?: string, type?: string, image?: string, motif?: string } | null} projet  null : « Votre projet ? »
 * @param {number} index  position (0 = Ζ.1)
 * @param {{ largeur?: number, hauteur?: number }} opts
 * @returns {Promise<THREE.CanvasTexture>}  ne rejette jamais ; texture.userData = { motif, index }
 */
export async function etendard(projet, index, { largeur = 1024, hauteur = 1664 } = {}) {
  const L = Math.max(64, Math.round(largeur)), H = Math.max(64, Math.round(hauteur));
  const e = L / 1024;
  const i = Math.max(0, index | 0);
  const motif = motifDe(projet);
  const canvas = document.createElement('canvas');
  canvas.width = L; canvas.height = H;
  const g = canvas.getContext('2d');

  try { await chargerPolices(); } catch (err) { /* repli police système via policeCanvas */ }

  try {
    tisser(g, L, H, graineDe(projet, i));
    const r = rng(graineDe(projet, i) ^ 0x5bd1e995);
    const apex = H * (1 - ENCOCHE);

    if (motif === 'votreProjet') {
      // tissu noir : seulement « Votre projet ? » brodé et « → Ω » dessous
      const cy = apex * 0.47;
      // OMEGA (sombre) : Outfit n'a pas d'italique (oblique de synthèse) : droit, graisse 400
      const police = policeCanvas(`400 ${Math.round(108 * e)}px "Outfit"`);
      g.font = police;
      const lignes = couperTitre(g, 'Votre projet ?', L - 180 * e);
      lignes.forEach((t, k) => texteSoie(g, t, L / 2, cy + (k - (lignes.length - 1) / 2) * 112 * e, police, { satin: 0.22 }));
      const yF = cy + (lignes.length * 56 + 70) * e;
      const pF = policeCanvas(`300 ${Math.round(54 * e)}px "Outfit"`);
      g.font = pF;
      const lf = g.measureText('→').width + 18 * e, hO = 46 * e;
      const total = lf + (largeurGlyphe('Ω', hO) || hO * 0.95);
      texteSoie(g, '→ ', L / 2 - total / 2, yF, pF, { align: 'left', couleurs: [IVOIRE, ARGENT, '#7D838B'], satin: 0.12 });
      if (!glypheBrode(g, 'Ω', L / 2 - total / 2 + lf, yF - hO, hO)) texteSoie(g, 'Ω', L / 2 - total / 2 + lf, yF, pF, { align: 'left' });
    } else {
      bordure(g, L, H, e);
      const zone = { x: 62 * e, y: 112 * e, w: 900 * e, h: 640 * e };
      let yBas = zone.y + zone.h;
      let image = null;
      if (projet && typeof projet.image === 'string' && projet.image.trim()) {
        try { image = await chargerImage(projet.image.trim()); } catch (err) { console.warn('[couvertures]', err.message); image = null; }
      }
      if (image && image.naturalWidth > 0) {
        // image en « contain » dans 900 × 600, double cadre brodé (2 px + 1 px, écart de 6 px)
        const bw = 900 * e, bh = 600 * e;
        const s = Math.min(bw / image.naturalWidth, bh / image.naturalHeight);
        const w = image.naturalWidth * s, h = image.naturalHeight * s;
        const x = (L - w) / 2, y = 116 * e;
        g.save();
        g.shadowColor = 'rgba(0,0,0,0.7)'; g.shadowBlur = 14 * e; g.shadowOffsetY = 4 * e;
        g.drawImage(image, x, y, w, h);
        g.restore();
        for (const [d, lw] of [[9 * e, 1 * e], [16 * e, 2 * e]]) {
          const p = new Path2D(); p.rect(x - d, y - d, w + 2 * d, h + 2 * d); broder(g, p, lw);
        }
        for (const [cx, cy] of [[x - 16 * e, y - 16 * e], [x + w + 16 * e, y - 16 * e], [x - 16 * e, y + h + 16 * e], [x + w + 16 * e, y + h + 16 * e]]) {
          const l = new Path2D();
          l.moveTo(cx, cy - 7 * e); l.lineTo(cx + 7 * e, cy); l.lineTo(cx, cy + 7 * e); l.lineTo(cx - 7 * e, cy); l.closePath();
          broder(g, l, 1.6 * e, OR_CLAIR);
        }
        yBas = y + h + 16 * e;
      } else if (motif === 'motdepasse') compoMotDePasse(g, zone, r, e);
      else if (motif === 'tuiles') compoTuiles(g, zone, r, e);
      else if (motif === '360') compo360(g, zone, r, e);
      else compoInitiale(g, zone, projet, r, e);

      // titre (soie ivoire) et type (capitales argent, interlettrage 0,2 em)
      ornement(g, L / 2, yBas + 56 * e, 150 * e, e);
      let tailleTitre = 88;
      let policeTitre = policeCanvas(`300 ${Math.round(tailleTitre * e)}px "Outfit"`);
      g.font = policeTitre;
      let lignes = couperTitre(g, String(projet.titre).trim(), 860 * e);
      while (tailleTitre > 56 && lignes.some((t) => g.measureText(t).width > 860 * e)) {
        tailleTitre -= 6;
        policeTitre = policeCanvas(`300 ${Math.round(tailleTitre * e)}px "Outfit"`);
        g.font = policeTitre;
        lignes = couperTitre(g, String(projet.titre).trim(), 860 * e);
      }
      let y = yBas + 56 * e + 128 * e;
      for (const t of lignes) {
        texteSoie(g, t, L / 2, y, policeTitre, { couleurs: ['#FFFFFF', IVOIRE, '#C9C6BE'], satin: 0.1 });
        y += tailleTitre * 1.08 * e;
      }
      const type = String(projet.type || '').trim().toUpperCase();
      if (type) {
        let tt = 30;
        let pType = policeCanvas(`400 ${Math.round(tt * e)}px "Outfit"`);
        g.font = pType;
        while (tt > 18 && largeurTexte(g, type, tt * 0.2 * e) > 880 * e) {
          tt -= 2;
          pType = policeCanvas(`400 ${Math.round(tt * e)}px "Outfit"`);
          g.font = pType;
        }
        texteSoie(g, type, L / 2, y - tailleTitre * 1.08 * e + 76 * e, pType, { couleurs: ['#C9CED6', ARGENT, '#7D838B'], esp: tt * 0.2 * e, satin: 0.08 });
      }

      // « Ζ.n » brodé en or, au-dessus de la pointe de l'encoche
      const hZ = 92 * e, yBase = apex - 96 * e;
      const pNum = policeCanvas(`300 ${Math.round(hZ * 1.32)}px "Outfit"`);
      g.font = pNum;
      const num = '.' + (i + 1);
      const lNum = g.measureText(num).width;
      const lZ = largeurGlyphe('Ζ', hZ) || hZ * 0.86;
      const x0 = L / 2 - (lZ + 6 * e + lNum) / 2;
      if (!glypheBrode(g, 'Ζ', x0, yBase - hZ, hZ)) texteSoie(g, 'Ζ', x0, yBase, pNum, { align: 'left' });
      texteSoie(g, num, x0 + lZ + 6 * e, yBase, pNum, { align: 'left', satin: 0.2 });
      ornement(g, L / 2, yBase - hZ - 52 * e, 90 * e, e);
    }
  } catch (err) {
    console.warn('[couvertures] dessin incomplet :', err);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.name = 'etendard-' + (i + 1);
  tex.userData = { motif, index: i };
  tex.needsUpdate = true;
  return tex;
}

export default { etendard, motifDe };
