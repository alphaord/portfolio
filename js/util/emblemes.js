// =====================================================================================
//  js/util/emblemes.js — Objets 3D du début (OMEGA, 17/12/2026) : ils remplacent les formes de base (cubes, tore,
//  cylindre, cône) qui avaient l'air posées au hasard.
//   - cinq EMBLÈMES, un par monde, rangés au-dessus de leur porte : « </> » (Code), gemme du jeu (Depth Blitz),
//     bouton lecture (Vidéo), plume vectorielle (Design), avion en papier (Contact), chacun avec deux ou trois
//     petits compagnons ; ils se balancent, grossissent et font un tour quand leur porte est survolée ;
//   - un ORDINATEUR PORTABLE au départ de la ligne jaune : son écran écrit un petit « paul.js » ;
//   - HALOS et POUSSIÈRE de lumière aux couleurs des mondes.
//  Coût : 1 appel par emblème et 1 pour ses compagnons, 2 pour l'ordinateur, 1 pour halos + poussière. Un seul
//  matériau à couleurs par sommet pour tous les objets, aucune image téléchargée.
//  Mouvement réduit : tout est posé, l'écran est déjà écrit.
// =====================================================================================

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { formesIcone, formeRect } from './decor-video.js';

const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const AXE_Y = new THREE.Vector3(0, 1, 0);

function aleatoire(graine) {
  let s = (graine >>> 0) || 1;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

// ---------------------------------------------------------------- morceaux colorés (position, normale, couleur)

// Une géométrie prête à fusionner : sans index, sans uv, une couleur par sommet
function teinter(geo, hex, matrice) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  g.deleteAttribute('uv');
  if (matrice) g.applyMatrix4(matrice);
  const c = new THREE.Color(hex);
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
const _e = new THREE.Euler();
function pose(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) {
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(_e.set(rx, ry, rz)), new THREE.Vector3(s, s, s));
}
// bâton arrondi entre deux points du plan (x, y)
function baton(ax, ay, bx, by, r, hex, basse) {
  const L = Math.hypot(bx - ax, by - ay);
  const g = new THREE.CapsuleGeometry(r, L, basse ? 4 : 7, basse ? 10 : 18);
  return teinter(g, hex, pose((ax + bx) / 2, (ay + by) / 2, 0, 0, 0, Math.atan2(by - ay, bx - ax) - Math.PI / 2));
}
// forme extrudée à bords adoucis, centrée en épaisseur
function plaque(formes, ep, biseau, hex, basse, matrice) {
  const g = new THREE.ExtrudeGeometry(formes, {
    depth: Math.max(0.01, ep - 2 * biseau), bevelEnabled: biseau > 0, bevelThickness: biseau, bevelSize: biseau,
    bevelOffset: -biseau, bevelSegments: basse ? 2 : 4, curveSegments: basse ? 5 : 10,
  });
  g.translate(0, 0, -Math.max(0.01, ep - 2 * biseau) / 2);
  return teinter(g, hex, matrice);
}
function tube(points, r, hex, basse) {
  const c = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2] || 0)), false, 'centripetal');
  return teinter(new THREE.TubeGeometry(c, basse ? 18 : 36, r, basse ? 8 : 12, false), hex);
}
function bille(x, y, z, r, hex, basse) {
  return teinter(new THREE.SphereGeometry(r, basse ? 10 : 18, basse ? 8 : 14), hex, pose(x, y, z));
}
// accolade « { » (sens −1) ou « } » (sens 1), hauteur ≈ 2
function accolade(sens, r, hex, basse) {
  const x = (v) => v * -sens;
  const pts = [[x(0.42), 1.0], [x(0.12), 0.94], [x(0.02), 0.62], [x(0.02), 0.3], [x(-0.14), 0.06], [x(-0.34), 0],
    [x(-0.14), -0.06], [x(0.02), -0.3], [x(0.02), -0.62], [x(0.12), -0.94], [x(0.42), -1.0]];
  return [tube(pts, r, hex, basse), bille(x(0.42), 1.0, 0, r, hex, basse), bille(x(0.42), -1.0, 0, r, hex, basse)];
}
// gemme taillée à facettes (la gemme orange du jeu) : chaque facette a sa nuance
function gemme(teintes, matrice, n = 8) {
  const P = [], C = [];
  const T = teintes.map((h) => new THREE.Color(h));
  const tri = (a, b, c, k) => {
    P.push(...a, ...b, ...c);
    const q = T[k % T.length];
    for (let i = 0; i < 3; i++) C.push(q.r, q.g, q.b);
  };
  const an = (r, y, i, d = 0) => { const t = TAU * (i + d) / n; return [r * Math.cos(t), y, r * Math.sin(t)]; };
  for (let i = 0; i < n; i++) {
    const h0 = an(0.58, 0.56, i), h1 = an(0.58, 0.56, i + 1), m = an(0.86, 0.40, i, 0.5);
    const g0 = an(1.02, 0.16, i), g1 = an(1.02, 0.16, i + 1);
    tri([0, 0.56, 0], h1, h0, 0);                  // table
    tri(h0, h1, m, i * 2 + 1);                      // étoile
    tri(h0, m, g0, i * 3 + 2); tri(h1, g1, m, i * 3 + 4);
    tri(g0, m, g1, i * 5 + 3);
    tri(g0, g1, [0, -1.05, 0], i * 2 + (i % 3));    // culasse
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  g.applyMatrix4(matrice || new THREE.Matrix4());
  g.computeVertexNormals();
  return g;
}
// triangles recto et verso (pas de matériau double face, donc pas de programme de plus)
function pliage(tris, matrice) {
  const P = [], C = [];
  for (const [a, b, c, hex] of tris) {
    const q = new THREE.Color(hex);
    P.push(...a, ...b, ...c, ...a, ...c, ...b);
    for (let i = 0; i < 6; i++) C.push(q.r, q.g, q.b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  if (matrice) g.applyMatrix4(matrice);
  g.computeVertexNormals();
  return g;
}
function etoile(R, finesse = 0.3) {
  const s = new THREE.Shape();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 ? R * finesse : R, t = TAU * i / 8 + Math.PI / 2;
    if (i) s.lineTo(r * Math.cos(t), r * Math.sin(t)); else s.moveTo(r * Math.cos(t), r * Math.sin(t));
  }
  s.closePath();
  return s;
}

// ---------------------------------------------------------------- les cinq emblèmes : [corps, compagnons]

const MODELES = {
  code(b) {
    const r = 0.2, v = '#8B95FF';
    return [[
      baton(-0.62, 0.66, -1.28, 0, r, v, b), baton(-1.28, 0, -0.62, -0.66, r, v, b),
      baton(0.62, 0.66, 1.28, 0, r, v, b), baton(1.28, 0, 0.62, -0.66, r, v, b),
      baton(0.26, 0.86, -0.26, -0.86, r, '#FFFFFF', b),
    ], [
      ...accolade(-1, 0.16, '#FFC76B', b).map((g) => g.applyMatrix4(pose(-2.25, 0.75, -0.5, 0, 0.3, 0.16, 0.5))),
      ...accolade(1, 0.16, '#FFC76B', b).map((g) => g.applyMatrix4(pose(2.2, -0.7, 0.3, 0, -0.3, 0.16, 0.5))),
      bille(1.95, 1.1, -0.4, 0.13, '#6FF0C8', b), bille(-1.75, -1.05, 0.3, 0.1, '#FF8FA3', b),
    ]];
  },
  depthblitz(b) {
    const orange = ['#FFB45C', '#FF8A1F', '#FF6A00', '#FFD199', '#F25A00'];
    const bleu = ['#6E9BFF', '#2F66FF', '#1A49E0', '#A9C4FF', '#1F55F0'];
    return [[gemme(orange, pose(0, 0.18, 0, 0, 0.2, 0, 1.32))], [
      gemme(bleu, pose(-1.85, 0.7, 0.2, 0.15, 0, 0.25, 0.5), 6), gemme(bleu, pose(1.8, -0.75, 0.3, -0.1, 0.5, -0.3, 0.4), 6),
      bille(1.6, 0.95, -0.2, 0.17, '#D4F6FF', b), bille(1.95, 1.4, -0.3, 0.1, '#D4F6FF', b), bille(-1.5, -0.95, 0.2, 0.12, '#D4F6FF', b),
    ]];
  },
  video(b) {
    const tri = new THREE.Shape();
    tri.moveTo(-0.34, -0.46); tri.lineTo(0.52, 0); tri.lineTo(-0.34, 0.46); tri.closePath();
    const rouge = '#FF2A2A';
    return [[
      plaque([formeRect(2.5, 1.74, 0.5)], 0.46, 0.1, rouge, b),
      plaque([tri], 0.12, 0.03, '#FFFFFF', b, pose(0, 0, 0.27)), plaque([tri], 0.12, 0.03, '#FFFFFF', b, pose(0, 0, -0.27, 0, Math.PI, 0)),
    ], [
      plaque(formesIcone('coeur'), 0.26, 0.05, '#FF6B81', b, pose(1.5, 1.3, 0.2, 0, -0.3, -0.18, 0.8)),
      plaque(formesIcone('note'), 0.2, 0.03, '#FFFFFF', b, pose(-1.45, 1.35, -0.2, 0, 0.3, 0.12, 0.76)),
    ]];
  },
  design(b) {
    const s = new THREE.Shape();
    s.moveTo(0, -1.2);
    s.quadraticCurveTo(0.2, -0.5, 0.6, 0.1); s.lineTo(0.4, 0.6); s.lineTo(-0.4, 0.6); s.lineTo(-0.6, 0.1);
    s.quadraticCurveTo(-0.2, -0.5, 0, -1.2);
    const trou = new THREE.Path(); trou.absarc(0, 0.02, 0.15, 0, TAU, true); s.holes.push(trou);
    const inclinee = pose(0.28, 0.3, 0, 0, 0, -0.72);
    const corps = [
      plaque([s], 0.3, 0.05, '#FFFFFF', b), teinter(new THREE.BoxGeometry(0.045, 0.86, 0.32), '#B71E72', pose(0, -0.55, 0)),
      plaque([formeRect(1.06, 0.34, 0.1)], 0.46, 0.07, '#FF5FB0', b, pose(0, 0.86, 0)),
    ].map((g) => g.applyMatrix4(inclinee));
    corps.push(tube([[-1.5, 0.35], [-1.35, -0.55], [-0.52, -0.6], [0.15, -1.2], [1.2, -0.95]], 0.05, '#FF9CCF', b));
    const noeud = (x, y) => teinter(new THREE.BoxGeometry(0.24, 0.24, 0.24), '#FFFFFF', pose(x, y, 0));
    corps.push(noeud(-1.5, 0.35), noeud(1.2, -0.95));
    const fl = new THREE.Shape();
    [[0, 0], [0, -1.0], [0.24, -0.78], [0.4, -1.12], [0.56, -1.04], [0.4, -0.71], [0.72, -0.7]].forEach((p, i) => { if (i) fl.lineTo(p[0], p[1]); else fl.moveTo(p[0], p[1]); });
    fl.closePath();
    return [corps, [
      plaque([fl], 0.2, 0.03, '#FFFFFF', b, pose(1.35, 0.3, 0.2, 0, -0.3, 0.1, 0.66)),
      bille(-0.9, 1.25, 0, 0.17, '#FF3D9A', b), bille(-0.5, 1.5, -0.1, 0.12, '#FFC2E1', b),
    ]];
  },
  contact(b) {
    const N = [1.5, 0.28, 0], G = [-1.05, 0.5, 0.95], D = [-1.05, 0.5, -0.95], F = [-0.72, 0.22, 0], Q = [-0.82, -0.5, 0.06];
    const avion = pliage([[N, G, F, '#FFFFFF'], [N, F, D, '#F1F3F8'], [N, F, Q, '#FFD60A'], [N, [-0.6, 0.02, 0.28], Q, '#FFE980']], pose(0, 0, 0, 0.45, -0.55, 0.32, 1.18));
    const jaune = '#FFD60A';
    return [[avion], [
      baton(-1.5, -0.75, -1.72, -0.86, 0.05, jaune, b), baton(-2.02, -1.0, -2.2, -1.06, 0.045, jaune, b), baton(-2.5, -1.1, -2.64, -1.1, 0.04, jaune, b),
      plaque([etoile(0.32)], 0.12, 0.02, jaune, b, pose(1.5, 1.35, 0)), plaque([etoile(0.2)], 0.1, 0.02, '#FFFFFF', b, pose(-1.2, 1.3, -0.2)),
    ]];
  },
};

// Au loin les portes se resserrent à l'écran : tailles et décalages pour que les emblèmes ne se touchent jamais
const REGLAGES = {
  code: { taille: 1.14, dx: 0, dy: 0 }, depthblitz: { taille: 1.14, dx: 0, dy: 0 }, video: { taille: 1.08, dx: 0, dy: 0.1 },
  design: { taille: 1.02, dx: -0.1, dy: 0.2 }, contact: { taille: 1.12, dx: 1.5, dy: 2.5 },
};

// ---------------------------------------------------------------- l'ordinateur portable

const COQUE = '#4C5468';                 // gris sidéral : une coque claire éblouissait sur la nuit
const ECRAN = { W: 1024, H: 640 };
const COULEURS = { mot: '#C792EA', nom: '#82AAFF', cle: '#7FDBCA', texte: '#FFD27A', signe: '#D6DEEB', comm: '#6B7A99' };
// petit fichier « paul.js » : que des faits déjà écrits ailleurs sur le site
const LIGNES = [
  [['const ', 'mot'], ['paul', 'nom'], [' = {', 'signe']],
  [['  formation', 'cle'], [': ', 'signe'], ["'BUT MMI'", 'texte'], [',', 'signe']],
  [['  langages', 'cle'], [': [', 'signe'], ["'JavaScript'", 'texte'], [', ', 'signe'], ["'C#'", 'texte'], ['],', 'signe']],
  [['  jeu', 'cle'], [': ', 'signe'], ["'Depth Blitz'", 'texte'], [',', 'signe']],
  [['  cherche', 'cle'], [': ', 'signe'], ["'un stage'", 'texte'], [',', 'signe']],
  [['};', 'signe']],
  [['paul', 'nom'], ['.', 'signe'], ['creer', 'cle'], ['();', 'signe']],
];
const NB_SIGNES = LIGNES.reduce((n, l) => n + l.reduce((k, m) => k + m[0].length, 0), 0);

function dessinerEcran(g, nb, curseur) {
  const { W, H } = ECRAN, x0 = 96, y0 = 148, pas = 66;
  const d = g.createLinearGradient(0, 0, W, H);
  d.addColorStop(0, '#1A1F3D'); d.addColorStop(1, '#0E1124');
  g.fillStyle = d; g.fillRect(0, 0, W, H);
  g.fillStyle = 'rgba(255,255,255,0.06)'; g.fillRect(0, 0, W, 74);
  ['#FF5F57', '#FEBC2E', '#28C840'].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(40 + i * 34, 37, 10, 0, TAU); g.fill(); });
  g.fillStyle = '#FFD60A'; g.font = '600 30px "Outfit", system-ui, sans-serif'; g.textBaseline = 'middle'; g.fillText('paul.js', 168, 38);
  g.font = '500 41px ui-monospace, "Cascadia Code", Consolas, Menlo, monospace';
  let reste = nb, cx = x0, cy = y0;
  LIGNES.forEach((ligne, i) => {
    const y = y0 + i * pas;
    g.fillStyle = 'rgba(160,172,210,0.45)'; g.fillText(String(i + 1), 40, y);
    let x = x0;
    for (const [mot, c] of ligne) {
      if (reste <= 0) return;
      const t = mot.slice(0, reste); reste -= t.length;
      g.fillStyle = COULEURS[c]; g.fillText(t, x, y);
      x += g.measureText(t).width; cx = x; cy = y;
    }
  });
  if (curseur) { g.fillStyle = '#FFFFFF'; g.fillRect(cx + 4, cy - 23, 5, 46); }
}

function geometriePortable(basse) {
  const L = 2.5, P = 1.62, gris = COQUE, fonce = '#0C0E15', touche = '#2B303E';
  const aplat = (z = 0) => pose(0, z, 0, -Math.PI / 2);
  const m = [
    plaque([formeRect(L, P, 0.12)], 0.09, 0.03, gris, basse, aplat(0.045)),
    plaque([formeRect(L * 0.88, P * 0.46, 0.04)], 0.012, 0, fonce, basse, pose(0, 0.094, -0.2, -Math.PI / 2)),
    plaque([formeRect(0.72, 0.42, 0.04)], 0.012, 0, '#3A4152', basse, pose(0, 0.094, 0.5, -Math.PI / 2)),
  ];
  const nx = 12, nz = 4;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const jaune = j === 1 && i === 11;                     // la touche Entrée, en jaune
    m.push(teinter(new THREE.BoxGeometry(0.15, 0.03, 0.13), jaune ? '#FFD60A' : touche, pose((i - (nx - 1) / 2) * 0.176, 0.112, -0.2 + (j - (nz - 1) / 2) * 0.165)));
  }
  return m;
}

// ---------------------------------------------------------------- creerEmblemes
/**
 * creerEmblemes(ctx, { ids, centres, hauteur, portable: { position, lacet }, couleurs }) →
 *   { groupe, objets: [Object3D par monde], update(etat, indexSurvole), setEchelle(i, s), dispose() }
 * i = 0..4 : emblèmes ; i = 5 : ordinateur. `centres` : centres d'ouverture des portes (repère du chapitre).
 */
export function creerEmblemes(ctx, opts) {
  const basse = ctx.qualite === 'basse', reduit = !!ctx.reduit;
  const groupe = new THREE.Group();
  groupe.name = 'hub-emblemes';
  const jetables = [];
  const garder = (x) => { jetables.push(x); return x; };
  const alea = aleatoire(17122026);

  const mat = garder(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.06 }));
  const fusion = (liste) => {
    const g = mergeGeometries(liste, false);
    liste.forEach((x) => x.dispose());
    g.computeBoundingSphere();
    return garder(g);
  };

  // ---- emblèmes au-dessus des portes (un peu plus grands au loin : ils restent lisibles)
  const corps = opts.ids.map((id, i) => {
    const [a, b] = MODELES[id](basse);
    const o = new THREE.Group();
    o.name = 'hub-embleme-' + id;
    const R = REGLAGES[id];
    const taille = R.taille;
    const base = new THREE.Vector3(opts.centres[i][0] + R.dx, opts.hauteur + R.dy, opts.centres[i][2]);
    o.position.copy(base);
    const m1 = new THREE.Mesh(fusion(a), mat), m2 = new THREE.Mesh(fusion(b), mat);
    m1.name = 'embleme-corps'; m2.name = 'embleme-compagnons';
    o.add(m1, m2);
    groupe.add(o);
    return { o, m1, m2, base, taille, echelle: 1, phase: i * 1.7, vif: 0, tour: 0, tourCible: 0, survole: false, gemme: id === 'depthblitz' };
  });

  // ---- l'ordinateur : base + écran incliné ; la ligne jaune part de derrière lui
  const portable = new THREE.Group();
  portable.name = 'hub-portable';
  // OMEGA (18/12) : facultatif, retiré de l'accueil (l'avatar a pris sa place)
  if (opts.portable) {
    portable.position.fromArray(opts.portable.position);
    portable.rotation.y = opts.portable.lacet || 0;
    groupe.add(portable);
  }
  let toile = null, texEcran = null, gEcran = null;
  if (opts.portable) {
    const ANGLE = -0.2;                                     // écran penché vers l'arrière
    const dalle = new THREE.Matrix4().multiplyMatrices(pose(0, 0.09, -0.8, ANGLE), pose(0, 0.8, 0));
    const pieces = geometriePortable(basse);
    pieces.push(plaque([formeRect(2.5, 1.6, 0.12)], 0.08, 0.03, COQUE, basse, dalle.clone()));
    pieces.push(plaque([formeRect(2.42, 1.52, 0.09)], 0.012, 0, '#0B0D16', basse, dalle.clone().multiply(pose(0, 0, 0.045))));
    portable.add(new THREE.Mesh(fusion(pieces), mat));
    toile = document.createElement('canvas');
    toile.width = basse ? 512 : ECRAN.W; toile.height = basse ? 320 : ECRAN.H;
    gEcran = toile.getContext('2d');
    gEcran.setTransform(toile.width / ECRAN.W, 0, 0, toile.height / ECRAN.H, 0, 0);
    dessinerEcran(gEcran, reduit ? NB_SIGNES : 0, true);
    texEcran = garder(new THREE.CanvasTexture(toile));
    texEcran.colorSpace = THREE.SRGBColorSpace;
    try { texEcran.anisotropy = Math.min(basse ? 2 : 8, ctx.renderer.capabilities.getMaxAnisotropy()); } catch (e) { /* défaut */ }
    const geo = garder(new THREE.PlaneGeometry(2.3, 1.4375));
    geo.applyMatrix4(dalle.clone().multiply(pose(0, 0, 0.053)));
    const ecran = new THREE.Mesh(geo, garder(new THREE.MeshBasicMaterial({ map: texEcran, color: '#E4E4E4' })));
    ecran.name = 'hub-ecran';
    portable.add(ecran);
  }

  // ---- halos derrière les emblèmes et poussière de lumière : un seul appel de dessin
  {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'), d = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    // chute en cloche (gaussienne ramenée à zéro au bord) : aucun contour de disque visible
    for (let i = 0; i <= 16; i++) { const x = i / 16; d.addColorStop(x, 'rgba(255,255,255,' + (Math.exp(-5.5 * x * x) * (1 - x * x)).toFixed(4) + ')'); }
    g.fillStyle = d; g.fillRect(0, 0, 128, 128);
    const tex = garder(new THREE.CanvasTexture(c)); tex.colorSpace = THREE.SRGBColorSpace;
    const m = garder(new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: true }));
    const n = corps.length, poussiere = basse ? 70 : 170;
    const lot = new THREE.InstancedMesh(garder(new THREE.PlaneGeometry(1, 1)), m, n + poussiere);
    lot.name = 'hub-lueurs'; lot.raycast = () => {}; lot.frustumCulled = false; lot.renderOrder = -1;
    lot.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array((n + poussiere) * 3), 3);
    const M = new THREE.Matrix4(), col = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const b = corps[i].base;
      lot.setMatrixAt(i, M.makeScale(11, 11, 1).setPosition(b.x, b.y, b.z - 1.6));
      lot.setColorAt(i, col.set(opts.couleurs[i]).multiplyScalar(0.5));
    }
    for (let k = 0; k < poussiere; k++) {
      // la poussière suit la diagonale des portes et prend la couleur du monde voisin
      const u = alea(), i = Math.min(n - 1, Math.floor(u * n));
      const x = -9 + u * 36 + (alea() - 0.5) * 14, z = 10 - u * 62 + (alea() - 0.5) * 12, y = 0.3 + alea() * 12;
      const s = 0.09 + alea() * alea() * 0.2;
      lot.setMatrixAt(n + k, M.makeScale(s, s, 1).setPosition(x, y, z));
      lot.setColorAt(n + k, col.set(alea() < 0.35 ? '#FFFFFF' : opts.couleurs[i]).multiplyScalar(0.55 + alea() * 0.6));
    }
    groupe.add(lot);
    jetables.push({ dispose() { lot.dispose(); } });
    groupe.userData.lueurs = lot;
  }

  let ecrit = reduit ? NB_SIGNES : 0, tEcran = 0, dernier = '';
  function majEcran(dt, p) {
    if (!texEcran || reduit || p > 0.42) return;
    tEcran += dt;
    if (tEcran < 0.5) return;
    ecrit = Math.min(NB_SIGNES, (tEcran - 0.5) * 21);
    const fini = ecrit >= NB_SIGNES, nb = Math.floor(ecrit), cur = !fini || (tEcran * 1.6) % 1 < 0.55;
    // on ne redessine la toile que si quelque chose change : frappe (au plus 15 fois par seconde) puis curseur
    const cle = fini ? 'f' + cur : String(Math.floor(nb / 1.4));
    if (cle === dernier) return;
    dernier = cle;
    dessinerEcran(gEcran, nb, cur);
    texEcran.needsUpdate = true;
  }

  function setEchelle(i, s) {
    s = Math.max(0, Number.isFinite(s) ? s : 1);
    if (i < corps.length) corps[i].echelle = s;
    else { portable.scale.setScalar(Math.max(1e-3, s)); portable.visible = s > 1e-3; }
  }

  let horloge = 0;
  function update(etat, survole = -1) {
    etat = etat || {};
    const dt = clamp(Number.isFinite(etat.dt) ? etat.dt : 1 / 60, 0, 0.05);
    const t = Number.isFinite(etat.t) ? etat.t : horloge + dt;
    horloge = t;
    for (let i = 0; i < corps.length; i++) {
      const c = corps[i], on = i === survole;
      if (on && !c.survole && !reduit) c.tourCible += TAU;         // un tour complet à chaque survol de la porte
      c.survole = on;
      const k = 1 - Math.exp(-7 * dt);
      c.vif += ((on ? 1 : 0) - c.vif) * k;
      c.tour += (c.tourCible - c.tour) * (1 - Math.exp(-4 * dt));
      const w = reduit ? 0 : t;
      c.o.position.set(c.base.x, c.base.y + (reduit ? 0 : 0.16 * Math.sin(w * 0.9 + c.phase)) + 0.25 * c.vif, c.base.z);
      c.o.scale.setScalar(Math.max(1e-3, c.taille * c.echelle * (1 + 0.16 * c.vif)));
      c.o.visible = c.echelle > 1e-3;
      // la gemme tourne sur elle-même ; les autres se balancent en restant de face
      c.m1.rotation.y = c.tour + (c.gemme ? w * 0.5 : -0.12 + 0.34 * Math.sin(w * 0.6 + c.phase));
      c.m1.rotation.z = reduit ? 0 : 0.05 * Math.sin(w * 0.75 + c.phase * 2);
      c.m2.rotation.y = reduit ? 0 : 0.2 * Math.sin(w * 0.45 + c.phase + 1);
      c.m2.position.y = reduit ? 0 : 0.1 * Math.sin(w * 1.15 + c.phase + 2);
    }
    const lot = groupe.userData.lueurs;
    if (lot && !reduit) lot.position.y = 0.18 * Math.sin(t * 0.35);
    if (etat.intro === null || etat.intro === undefined) majEcran(dt, +etat.p || 0);
  }
  update({ t: 0, dt: 0, intro: 0 });

  return {
    groupe, objets: corps.map((c) => c.o), update, setEchelle, nombre: corps.length + (opts.portable ? 1 : 0),
    dispose() {
      for (const x of jetables) { try { x.dispose(); } catch (e) { /* rien */ } }
      jetables.length = 0;
      if (groupe.parent) groupe.parent.remove(groupe);
      groupe.clear();
    },
  };
}
