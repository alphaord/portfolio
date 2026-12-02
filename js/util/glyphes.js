// =====================================================================================
//  util/glyphes.js : les sept lettres grecques du site (Α Β Γ Δ Ε Ζ Ω)
//  Dessinées UNE seule fois ici, sur une grille 100 × 100 (y vers le haut, ligne de base
//  à 0, capitale à 100), puis exportées :
//    - en chemin SVG (interface, loader, rail, menu) : viewBox "0 0 100 100", y vers le bas ;
//    - en THREE.Shape (3D), trous compris.
//  Capitales lapidaires à empattements, esprit Didone : pleins ≈ 15, déliés ≈ 6,
//  empattements ≈ 22 × 3,5 terminés par un petit congé.
// =====================================================================================
import * as THREE from 'three';

export const LETTRES = ['Α', 'Β', 'Γ', 'Δ', 'Ε', 'Ζ', 'Ω'];
const IDS = ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta', 'omega'];
const NOMS = ['Alpha', 'Bêta', 'Gamma', 'Delta', 'Epsilon', 'Zêta', 'Oméga'];

const ES = 3.5;   // épaisseur des empattements
const CG = 4;     // hauteur du congé (raccord courbe empattement / fût)

// ---------------------------------------------------------------- outils de dessin

// Petit « stylo » qui enregistre des commandes de chemin (M, L, Q, C, Z).
function stylo() {
  const cmds = [];
  const s = {
    cmds,
    M(x, y) { cmds.push(['M', x, y]); return s; },
    L(x, y) { cmds.push(['L', x, y]); return s; },
    Q(cx, cy, x, y) { cmds.push(['Q', cx, cy, x, y]); return s; },
    C(ax, ay, bx, by, x, y) { cmds.push(['C', ax, ay, bx, by, x, y]); return s; },
    Z() { cmds.push(['Z']); return s; },
  };
  return s;
}

// Droite exprimée en x(y), passant par deux points [x, y].
const droite = (a, b) => (y) => a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]);
const decaler = (f, dx) => (y) => f(y) + dx;
// Croisement de deux droites x(y).
function croisement(f, g) {
  const h0 = f(0) - g(0);
  const h1 = f(100) - g(100);
  const y = -h0 * 100 / (h1 - h0);
  return [f(y), y];
}

// Arc d'ellipse en cubiques (≤ 90° par morceau). Le point courant doit être sur l'angle a0.
function arc(s, cx, cy, rx, ry, a0, a1) {
  const n = Math.max(1, Math.ceil(Math.abs(a1 - a0) / 90));
  const da = ((a1 - a0) / n) * Math.PI / 180;
  const k = (4 / 3) * Math.tan(da / 4);
  let a = a0 * Math.PI / 180;
  for (let i = 0; i < n; i++) {
    const b = a + da;
    const x0 = cx + rx * Math.cos(a), y0 = cy + ry * Math.sin(a);
    const x1 = cx + rx * Math.cos(b), y1 = cy + ry * Math.sin(b);
    s.C(
      x0 - k * rx * Math.sin(a), y0 + k * ry * Math.cos(a),
      x1 + k * rx * Math.sin(b), y1 - k * ry * Math.cos(b),
      x1, y1,
    );
    a = b;
  }
}

// ---------------------------------------------------------------- les lettres

// Α : jambe gauche fine, jambe droite épaisse, sommet plat de 8, traverse fine à y = 32.
function dessinerAlpha() {
  const gO = droite([46, 100], [16, ES]);      // jambe gauche, bord extérieur (délié)
  const gI = decaler(gO, 7);
  const dO = droite([54, 100], [86, ES]);      // jambe droite, bord extérieur (plein)
  const dI = decaler(dO, -15);
  const [ax, ay] = croisement(gI, dI);          // sommet du contre-poinçon
  const b0 = 29.5, b1 = 34.5;                   // traverse fine centrée sur y = 32
  const p = stylo();
  p.M(8.5, 0).L(30.5, 0).L(30.5, ES)
    .L(gI(ES) + 3.5, ES).Q(gI(ES), ES, gI(ES + CG), ES + CG)
    .L(gI(b0), b0).L(dI(b0), b0)
    .L(dI(ES + CG), ES + CG).Q(dI(ES), ES, dI(ES) - 3.5, ES)
    .L(66, ES).L(66, 0).L(91, 0).L(91, ES)
    .L(dO(ES) + 3.5, ES).Q(dO(ES), ES, dO(ES + CG), ES + CG)
    .L(54, 100).L(46, 100)
    .L(gO(ES + CG), ES + CG).Q(gO(ES), ES, gO(ES) - 3.5, ES)
    .L(8.5, ES).Z();
  const t = stylo();
  t.M(gI(b1), b1).L(dI(b1), b1).L(ax, ay).Z();
  return [{ trou: false, cmds: p.cmds }, { trou: true, cmds: t.cmds }];
}

// Β : fût épais, deux panses (la haute plus petite), trous dans les panses.
function dessinerBeta() {
  const p = stylo();
  p.M(13, 0).L(60, 0)
    .C(73, 0, 82, 10, 82, 27)
    .C(82, 44, 72, 53, 60, 55.5)                // jonction des panses (encoche)
    .C(70, 58, 76, 66, 76, 77)
    .C(76, 91, 66, 100, 52, 100)
    .L(13, 100).L(13, 100 - ES)
    .L(18.5, 100 - ES).Q(22, 100 - ES, 22, 100 - ES - 3.5)
    .L(22, ES + 3.5).Q(22, ES, 18.5, ES)
    .L(13, ES).Z();
  const bas = stylo();
  bas.M(37, 5.5).L(58, 5.5)
    .C(66, 5.5, 67.5, 14, 67.5, 27)
    .C(67.5, 42, 63, 50.5, 55, 50.5)
    .L(37, 50.5).Z();
  const haut = stylo();
  haut.M(37, 56).L(54, 56)
    .C(60, 56, 62.5, 63, 62.5, 77)
    .C(62.5, 90, 58, 94.5, 52, 94.5)
    .L(37, 94.5).Z();
  return [
    { trou: false, cmds: p.cmds },
    { trou: true, cmds: bas.cmds },
    { trou: true, cmds: haut.cmds },
  ];
}

// Γ : fût et barre haute, empattement qui descend au bout de la barre.
function dessinerGamma() {
  const p = stylo();
  p.M(21, 0).L(46, 0).L(46, ES)
    .L(44, ES).Q(41, ES, 41, ES + 3.5)
    .L(41, 89).Q(41, 93, 45, 93)                // congé sous la barre
    .L(70.5, 93).Q(74.5, 93, 74.5, 89)
    .L(74.5, 78).L(78, 76)                      // bec biseauté
    .L(78, 100).L(21, 100).L(21, 100 - ES)
    .L(23, 100 - ES).Q(26, 100 - ES, 26, 100 - ES - 3)
    .L(26, ES + 3.5).Q(26, ES, 23, ES)
    .L(21, ES).Z();
  return [{ trou: false, cmds: p.cmds }];
}

// Δ : triangle, côté droit épais, trou triangulaire, petits pieds à la base.
function dessinerDelta() {
  const gO = droite([47, 100], [11, 0]);
  const dO = droite([53, 100], [89, 0]);
  const gI = decaler(gO, 7.5);
  const dI = decaler(dO, -15);
  const base = 7;
  const [ax, ay] = croisement(gI, dI);
  const p = stylo();
  p.M(7, 0).L(93, 0).L(93, ES)
    .L(dO(ES) + 3.25, ES).Q(dO(ES), ES, dO(ES + CG), ES + CG)
    .L(53, 100).L(47, 100)
    .L(gO(ES + CG), ES + CG).Q(gO(ES), ES, gO(ES) - 3.25, ES)
    .L(7, ES).Z();
  const t = stylo();
  t.M(gI(base), base).L(dI(base), base).L(ax, ay).Z();
  return [{ trou: false, cmds: p.cmds }, { trou: true, cmds: t.cmds }];
}

// Ε : fût et trois barres (la médiane plus courte), becs et empattements.
function dessinerEpsilon() {
  const p = stylo();
  p.M(19, 0).L(79, 0).L(79, 24).L(75.5, 22)             // bec bas
    .L(75.5, 11).Q(75.5, 7, 71.5, 7)
    .L(43, 7).Q(39, 7, 39, 11)
    .L(39, 43).Q(39, 47, 43, 47)
    .L(59.5, 47).Q(62.5, 47, 62.5, 44)
    .L(62.5, 41).L(66, 40).L(66, 60).L(62.5, 59)        // empattement de la médiane
    .L(62.5, 56).Q(62.5, 53, 59.5, 53)
    .L(43, 53).Q(39, 53, 39, 57)
    .L(39, 89.5).Q(39, 93.5, 43, 93.5)
    .L(70, 93.5).Q(74, 93.5, 74, 89.5)
    .L(74, 80).L(77.5, 78).L(77.5, 100)                 // bec haut
    .L(19, 100).L(19, 100 - ES)
    .L(21, 100 - ES).Q(24, 100 - ES, 24, 100 - ES - 3)
    .L(24, ES + 3).Q(24, ES, 21, ES)
    .L(19, ES).Z();
  return [{ trou: false, cmds: p.cmds }];
}

// Ζ : barre haute fine, diagonale épaisse, barre basse fine.
function dessinerZeta() {
  const p = stylo();
  p.M(20, 0).L(80, 0).L(80, 22).L(76.5, 20)             // bec bas, à droite
    .L(76.5, 11).Q(76.5, 7, 72.5, 7)
    .L(37, 7).L(78, 93)                                 // bord droit de la diagonale
    .L(78, 100).L(22, 100).L(22, 78).L(25.5, 80)        // bec haut, à gauche
    .L(25.5, 89).Q(25.5, 93, 29.5, 93)
    .L(61, 93).L(20, 7)                                 // bord gauche de la diagonale
    .Z();
  return [{ trou: false, cmds: p.cmds }];
}

// Ω : anneau ouvert en bas (rayon extérieur 46), fin en haut, épais sur les flancs,
// deux pieds horizontaux. Un seul contour, sans trou.
function dessinerOmega() {
  const rad = Math.PI / 180;
  // anneau extérieur : cercle (50, 54) r 46 ; intérieur : ellipse (50, 52) 30 × 42
  const aO = -48, aI = -62;
  const Po = [50 + 46 * Math.cos(aO * rad), 54 + 46 * Math.sin(aO * rad)];
  const to = [-Math.sin(aO * rad), Math.cos(aO * rad)];              // tangente (sens direct)
  const Pi = [50 + 30 * Math.cos(aI * rad), 52 + 42 * Math.sin(aI * rad)];
  let td = [30 * Math.sin(aI * rad), -42 * Math.cos(aI * rad)];      // tangente (sens horaire)
  const ld = Math.hypot(td[0], td[1]);
  td = [td[0] / ld, td[1] / ld];
  const cO = [Po[0] - to[0] * 4, Po[1] - to[1] * 4];
  const cI = [Pi[0] + td[0] * 3.5, Pi[1] + td[1] * 3.5];
  const m = (x) => 100 - x;                                          // miroir gauche / droite

  const p = stylo();
  p.M(56, 0).L(92, 0).L(92, 6)                                       // pied droit
    .L(77, 6).Q(73, 6, 73.3, 10)
    .C(74, 13.5, cO[0], cO[1], Po[0], Po[1]);                        // jambe droite, extérieur
  arc(p, 50, 54, 46, 46, aO, 180 - aO);                              // anneau extérieur
  p.C(m(cO[0]), cO[1], m(74), 13.5, m(73.3), 10)                     // jambe gauche, extérieur
    .Q(m(73), 6, m(77), 6)
    .L(8, 6).L(8, 0).L(44, 0).L(44, 6)                               // pied gauche
    .L(43, 6).Q(40.5, 6, 40, 9)
    .C(40, 11, m(cI[0]), cI[1], m(Pi[0]), Pi[1]);                    // jambe gauche, intérieur
  arc(p, 50, 52, 30, 42, 180 - aI, aI);                              // anneau intérieur
  p.C(cI[0], cI[1], 60, 11, 60, 9)                                   // jambe droite, intérieur
    .Q(59.5, 6, 57, 6)
    .L(56, 6).Z();
  return [{ trou: false, cmds: p.cmds }];
}

// ---------------------------------------------------------------- géométrie des contours

// Aplatit un contour en polygone (les courbes sont échantillonnées).
function aplatir(cmds, pas = 12) {
  const pts = [];
  let cx = 0, cy = 0;
  for (const c of cmds) {
    const t = c[0];
    if (t === 'M' || t === 'L') {
      cx = c[1]; cy = c[2]; pts.push([cx, cy]);
    } else if (t === 'Q') {
      for (let i = 1; i <= pas; i++) {
        const u = i / pas, v = 1 - u;
        pts.push([v * v * cx + 2 * v * u * c[1] + u * u * c[3], v * v * cy + 2 * v * u * c[2] + u * u * c[4]]);
      }
      cx = c[3]; cy = c[4];
    } else if (t === 'C') {
      for (let i = 1; i <= pas; i++) {
        const u = i / pas, v = 1 - u;
        const a = v * v * v, b = 3 * v * v * u, d = 3 * v * u * u, e = u * u * u;
        pts.push([a * cx + b * c[1] + d * c[3] + e * c[5], a * cy + b * c[2] + d * c[4] + e * c[6]]);
      }
      cx = c[5]; cy = c[6];
    }
  }
  return pts;
}

function aireSignee(pts) {
  let a = 0;
  for (let i = 0, n = pts.length; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}

function pointDans(x, y, poly) {
  let dedans = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dedans = !dedans;
  }
  return dedans;
}

// Inverse le sens d'un contour fermé (courbes comprises).
function inverser(cmds) {
  const segs = [];
  let x0 = 0, y0 = 0, cx = 0, cy = 0;
  for (const c of cmds) {
    if (c[0] === 'M') { x0 = cx = c[1]; y0 = cy = c[2]; continue; }
    if (c[0] === 'Z') {
      if (Math.abs(cx - x0) > 1e-9 || Math.abs(cy - y0) > 1e-9) {
        segs.push({ t: 'L', de: [cx, cy], ctrl: [] });
        cx = x0; cy = y0;
      }
      continue;
    }
    const n = c.length;
    const ctrl = [];
    for (let i = 1; i < n - 2; i += 2) ctrl.push([c[i], c[i + 1]]);
    segs.push({ t: c[0], de: [cx, cy], ctrl });
    cx = c[n - 2]; cy = c[n - 1];
  }
  const out = [['M', x0, y0]];
  for (let i = segs.length - 1; i >= 0; i--) {
    const s = segs[i];
    const cmd = [s.t];
    for (let k = s.ctrl.length - 1; k >= 0; k--) cmd.push(s.ctrl[k][0], s.ctrl[k][1]);
    cmd.push(s.de[0], s.de[1]);
    out.push(cmd);
  }
  out.push(['Z']);
  return out;
}

// Décale toutes les abscisses d'un contour.
function translaterX(cmds, dx) {
  return cmds.map((c) => {
    if (c[0] === 'Z') return c;
    const r = [c[0]];
    for (let i = 1; i < c.length; i += 2) r.push(c[i] + dx, c[i + 1]);
    return r;
  });
}

// Oriente (extérieur direct, trous indirects : correct en nonzero comme en evenodd)
// puis centre la lettre sur x = 50 d'après sa vraie boîte englobante.
function normaliser(contours) {
  for (const c of contours) {
    const a = aireSignee(aplatir(c.cmds));
    if ((c.trou && a > 0) || (!c.trou && a < 0)) c.cmds = inverser(c.cmds);
  }
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const c of contours) {
    for (const [x, y] of aplatir(c.cmds, 24)) {
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
  }
  const dx = 50 - (minX + maxX) / 2;
  for (const c of contours) c.cmds = translaterX(c.cmds, dx);
  return { contours, boite: { minX: minX + dx, maxX: maxX + dx, minY, maxY } };
}

// ---------------------------------------------------------------- la table

const DESSINS = [dessinerAlpha, dessinerBeta, dessinerGamma, dessinerDelta, dessinerEpsilon, dessinerZeta, dessinerOmega];

export const GLYPHES = {};
LETTRES.forEach((l, i) => {
  const { contours, boite } = normaliser(DESSINS[i]());
  GLYPHES[l] = Object.freeze({
    lettre: l,
    index: i,
    id: IDS[i],
    nom: NOMS[i],
    largeur: boite.maxX - boite.minX,
    boite: Object.freeze(boite),
    contours: Object.freeze(contours.map((c) => Object.freeze({ trou: c.trou, cmds: c.cmds }))),
  });
});
Object.freeze(GLYPHES);

// Accepte la lettre grecque, la minuscule, l'équivalent latin, l'id du chapitre ou l'index.
const ALIAS = {
  A: 'Α', B: 'Β', G: 'Γ', D: 'Δ', E: 'Ε', Z: 'Ζ', O: 'Ω', W: 'Ω',
  'α': 'Α', 'β': 'Β', 'γ': 'Γ', 'δ': 'Δ', 'ε': 'Ε', 'ζ': 'Ζ', 'ω': 'Ω',
};
export function normaliserLettre(l) {
  if (typeof l === 'number') return LETTRES[Math.max(0, Math.min(6, l | 0))];
  const s = String(l ?? '').trim();
  if (GLYPHES[s]) return s;
  const i = IDS.indexOf(s.toLowerCase());
  if (i >= 0) return LETTRES[i];
  if (ALIAS[s]) return ALIAS[s];
  if (ALIAS[s.toUpperCase()]) return ALIAS[s.toUpperCase()];
  return null;
}

const avertis = new Set();
function glyphe(lettre) {
  const l = normaliserLettre(lettre);
  if (!l) {
    if (!avertis.has(lettre)) { avertis.add(lettre); console.warn('[glyphes] lettre inconnue :', lettre); }
    return null;
  }
  return GLYPHES[l];
}

// ---------------------------------------------------------------- exports SVG

const fmt = (n) => String(Math.round(n * 100) / 100);

// Chemin SVG de la lettre : viewBox "0 0 100 100", y vers le bas.
export function cheminSVG(lettre) {
  const g = glyphe(lettre);
  if (!g) return '';
  let d = '';
  for (const c of g.contours) {
    for (const cmd of c.cmds) {
      if (cmd[0] === 'Z') { d += 'Z'; continue; }
      const xy = [];
      for (let i = 1; i < cmd.length; i += 2) xy.push(fmt(cmd[i]) + ' ' + fmt(100 - cmd[i + 1]));
      d += cmd[0] + xy.join(' ');
    }
  }
  return d;
}

// Balise <svg> complète, remplie en currentColor (pratique pour l'interface).
export function svg(lettre, { classe = '', titre = '', attributs = '' } = {}) {
  const d = cheminSVG(lettre);
  if (!d) return '';
  const g = glyphe(lettre);
  const aria = titre ? `role="img" aria-label="${titre}"` : 'aria-hidden="true" focusable="false"';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" ${classe ? `class="${classe}" ` : ''}${aria} data-lettre="${g.id}" ${attributs}><path fill="currentColor" fill-rule="nonzero" d="${d}"/></svg>`;
}

// ---------------------------------------------------------------- exports 3D

function tracer(chemin, cmds) {
  for (const c of cmds) {
    switch (c[0]) {
      case 'M': chemin.moveTo(c[1], c[2]); break;
      case 'L': chemin.lineTo(c[1], c[2]); break;
      case 'Q': chemin.quadraticCurveTo(c[1], c[2], c[3], c[4]); break;
      case 'C': chemin.bezierCurveTo(c[1], c[2], c[3], c[4], c[5], c[6]); break;
      case 'Z': chemin.closePath(); break;
      default: break;
    }
  }
  return chemin;
}

// Formes 3D : y vers le haut, ligne de base à 0, capitale à 100, trous inclus.
// Renvoie un tableau neuf à chaque appel (les formes peuvent être modifiées sans risque).
export function formes(lettre) {
  const g = glyphe(lettre);
  if (!g) return [];
  const exterieurs = g.contours.filter((c) => !c.trou);
  const trous = g.contours.filter((c) => c.trou);
  const shapes = exterieurs.map((c) => tracer(new THREE.Shape(), c.cmds));
  const polys = shapes.length > 1 ? exterieurs.map((c) => aplatir(c.cmds, 6)) : null;
  for (const t of trous) {
    let cible = 0;
    if (polys) {
      const [, px, py] = t.cmds[0];
      const i = polys.findIndex((poly) => pointDans(px, py, poly));
      if (i >= 0) cible = i;
    }
    if (shapes[cible]) shapes[cible].holes.push(tracer(new THREE.Path(), t.cmds));
  }
  return shapes;
}

// Bonus : géométrie extrudée prête à poser, en mètres.
// Centrée en x, ligne de base à y = 0, centrée en z (épaisseur totale = profondeur + 2 biseaux).
export function geometrieLettre(lettre, { hauteur = 1, profondeur = 0.1, biseau = 0.012, segmentsBiseau = 2, courbe = 10 } = {}) {
  const e = hauteur / 100;
  const geo = new THREE.ExtrudeGeometry(formes(lettre), {
    depth: Math.max(1e-4, profondeur / e),
    bevelEnabled: biseau > 0,
    bevelThickness: biseau / e,
    bevelSize: biseau / e,
    bevelSegments: segmentsBiseau,
    curveSegments: courbe,
  });
  geo.translate(-50, 0, -(profondeur / e) / 2);
  geo.scale(e, e, e);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}
