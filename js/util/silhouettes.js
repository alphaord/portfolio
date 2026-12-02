// util/silhouettes.js [Formes] : cartes monumentales dessinées une fois en Path2D, révélées par l'éclair.
// Canal R = masque, G = traits internes (révélés par le flash) ou points bioluminescents (colosse), B = or toujours allumé (porte).
import * as THREE from 'three';
import { rng } from './geometrie.js';

const COTE = 1024;                       // côté le plus long du canvas
const CACHE = new Map();                 // nom -> { texture, ratio, modeG }
const ROUGE = '#ff0000', VERT = '#00ff00', BLEU = '#0000ff';

// ------------------------------------------------------------------ outils de dessin (unités : hauteur 1000, y vers le haut)

// Chemin depuis une liste d'ordres compacts : ['M', x, y, 'C', x1, y1, x2, y2, x, y, 'L', x, y, 'Q', ..., 'Z']
function chemin(ordres) {
  const p = new Path2D();
  let i = 0, op = 'M';
  while (i < ordres.length) {
    const t = ordres[i];
    if (typeof t === 'string') { op = t; i++; if (op === 'Z') { p.closePath(); } continue; }
    if (op === 'M') { p.moveTo(ordres[i], ordres[i + 1]); i += 2; op = 'L'; }
    else if (op === 'L') { p.lineTo(ordres[i], ordres[i + 1]); i += 2; }
    else if (op === 'Q') { p.quadraticCurveTo(ordres[i], ordres[i + 1], ordres[i + 2], ordres[i + 3]); i += 4; }
    else if (op === 'C') { p.bezierCurveTo(ordres[i], ordres[i + 1], ordres[i + 2], ordres[i + 3], ordres[i + 4], ordres[i + 5]); i += 6; }
    else i++;
  }
  return p;
}
// Polygone depuis des paires [x, y]
function poly(pts) {
  const p = new Path2D();
  pts.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
  p.closePath();
  return p;
}
function ellipse(cx, cy, rx, ry, rot = 0) { const p = new Path2D(); p.ellipse(cx, cy, rx, ry, rot, 0, Math.PI * 2); return p; }
function rect(x0, y0, x1, y1) { const p = new Path2D(); p.rect(x0, y0, x1 - x0, y1 - y0); return p; }

// Pinceau : remplissages et traits par canal
function pinceau(c) {
  return {
    plein(p, couleur = ROUGE) { c.globalCompositeOperation = 'lighter'; c.fillStyle = couleur; c.fill(p); },
    trou(p) { c.globalCompositeOperation = 'source-over'; c.fillStyle = '#000'; c.fill(p); },
    trait(p, largeur = 4, couleur = VERT, alpha = 0.7) {
      c.globalCompositeOperation = 'lighter'; c.globalAlpha = alpha; c.strokeStyle = couleur; c.lineWidth = largeur;
      c.lineCap = 'round'; c.lineJoin = 'round'; c.stroke(p); c.globalAlpha = 1;
    },
    traitPlein(p, largeur, couleur = ROUGE) {
      c.globalCompositeOperation = 'lighter'; c.strokeStyle = couleur; c.lineWidth = largeur;
      c.lineCap = 'round'; c.lineJoin = 'round'; c.stroke(p);
    },
    point(x, y, r, couleur = VERT) {
      c.globalCompositeOperation = 'lighter';
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, couleur); g.addColorStop(0.45, couleur); g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
    },
    ctx: c,
  };
}

// Ruban effilé le long d'une ligne médiane [[x, y], ...] : largeur w0 -> w1
function ruban(ligne, w0, w1) {
  const g = [], d = [];
  const n = ligne.length;
  for (let i = 0; i < n; i++) {
    const a = ligne[Math.max(0, i - 1)], b = ligne[Math.min(n - 1, i + 1)];
    let tx = b[0] - a[0], ty = b[1] - a[1];
    const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
    const t = i / (n - 1);
    const w = (w0 + (w1 - w0) * Math.pow(t, 0.85)) / 2;
    g.push([ligne[i][0] - ty * w, ligne[i][1] + tx * w]);
    d.push([ligne[i][0] + ty * w, ligne[i][1] - tx * w]);
  }
  return poly(g.concat(d.reverse()));
}
// Échantillonne une cubique de Bézier
function bezier(p0, p1, p2, p3, n = 40) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    out.push([u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
              u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]]);
  }
  return out;
}
// Prolonge une ligne par une spirale (bout de tentacule enroulé)
function enrouler(ligne, sens = 1, tours = 1.1, rayon = 30) {
  const n = ligne.length, a = ligne[n - 2], b = ligne[n - 1];
  let ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const out = ligne.slice();
  let x = b[0], y = b[1];
  const pas = 24;
  for (let i = 1; i <= pas * tours; i++) {
    const r = rayon * (1 - i / (pas * tours + 2));
    ang += sens * (Math.PI * 2 / pas);
    x += Math.cos(ang) * r * 0.27; y += Math.sin(ang) * r * 0.27;
    out.push([x, y]);
  }
  return out;
}
// Chaîne : maillons alternés (anneau / profil) le long d'une courbe quadratique pendante
function chaine(P, x0, y0, x1, y1, fleche, maillon = 22, epais = 5) {
  const mx = (x0 + x1) / 2, my = Math.min(y0, y1) - fleche;
  const pts = [];
  for (let i = 0; i <= 200; i++) {
    const t = i / 200, u = 1 - t;
    pts.push([u * u * x0 + 2 * u * t * mx + t * t * x1, u * u * y0 + 2 * u * t * my + t * t * y1]);
  }
  let acc = 0, k = 0;
  const c = P.ctx;
  for (let i = 1; i < pts.length; i++) {
    acc += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    if (acc < maillon) continue;
    acc = 0;
    const ang = Math.atan2(pts[i][1] - pts[i - 1][1], pts[i][0] - pts[i - 1][0]);
    if (k++ % 2 === 0) {
      c.globalCompositeOperation = 'lighter'; c.strokeStyle = ROUGE; c.lineWidth = epais;
      c.beginPath(); c.ellipse(pts[i][0], pts[i][1], maillon * 0.62, maillon * 0.34, ang, 0, Math.PI * 2); c.stroke();
    } else {
      P.plein(ellipse(pts[i][0], pts[i][1], maillon * 0.62, epais * 0.75, ang));
    }
  }
}

// ------------------------------------------------------------------ shader

const VERT_GLSL = /* glsl */`
uniform float uBillboard;
uniform float uInclinaison;
uniform float uRotY;
uniform vec3 uFlashDir;
varying vec2 vUv;
varying vec2 vFlash2;
void main() {
  vUv = uv;
  vec3 base = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  float sx = length(modelMatrix[0].xyz), sy = length(modelMatrix[1].xyz);
  vec3 haut = vec3(0.0, 1.0, 0.0);
  vec3 droite;
  if (uBillboard > 0.5) {
    vec3 v = cameraPosition - base; v.y = 0.0;
    float l = length(v);
    vec3 f = l > 1e-4 ? v / l : vec3(0.0, 0.0, 1.0);
    droite = vec3(f.z, 0.0, -f.x);
    droite = droite * cos(uRotY) + cross(haut, droite) * sin(uRotY);
  } else {
    droite = normalize(modelMatrix[0].xyz);
    haut = normalize(modelMatrix[1].xyz);
  }
  float ci = cos(uInclinaison), si = sin(uInclinaison);
  vec2 p = vec2(position.x * sx, position.y * sy);
  vec2 q = vec2(ci * p.x - si * p.y, si * p.x + ci * p.y);
  vec3 w = base + droite * q.x + haut * q.y;
  vFlash2 = vec2(dot(uFlashDir, droite), dot(uFlashDir, haut));
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;

const FRAG_GLSL = /* glsl */`
uniform sampler2D uCarte;
uniform vec2 uTexel;
uniform float uOpaciteRepos;
uniform float uFlash;
uniform float uFlashLent;
uniform float uTemps;
uniform vec3 uEncre;
uniform vec3 uLisere;
uniform vec3 uBio;
uniform vec3 uOr;
uniform float uModeG;
uniform float uPied;
varying vec2 vUv;
varying vec2 vFlash2;
void main() {
  vec4 t = texture2D(uCarte, vUv);
  float m = t.r;
  vec2 d = uTexel * 1.5;
  float gx = texture2D(uCarte, vUv + vec2(d.x, 0.0)).r - texture2D(uCarte, vUv - vec2(d.x, 0.0)).r;
  float gy = texture2D(uCarte, vUv + vec2(0.0, d.y)).r - texture2D(uCarte, vUv - vec2(0.0, d.y)).r;
  vec2 g = vec2(gx, gy);
  float gl = length(g);
  float bord = smoothstep(0.08, 0.6, gl);
  vec2 dehors = gl > 1e-4 ? -g / gl : vec2(0.0);
  vec2 fd = length(vFlash2) > 1e-3 ? normalize(vFlash2) : vec2(0.0, 1.0);
  float cote = 0.4 + 0.6 * max(dot(dehors, fd), 0.0);
  float brume = mix(0.3, 1.0, smoothstep(0.0, max(uPied, 1e-3), vUv.y));
  float a = m * (uOpaciteRepos + 0.88 * uFlashLent) * brume;
  vec3 col = uEncre;
  // liseré bleu glace tiré du gradient du masque, plus fort du côté de la frappe
  float lis = bord * cote * uFlash;
  col += uLisere * lis * 1.6;
  a = max(a, lis * 0.9 * brume);
  if (uModeG < 0.5) {
    // traits internes (plis, joints) révélés par le flash
    col += uLisere * t.g * m * uFlash * 0.55;
  } else {
    // points bioluminescents : allumés par la rémanence de l'éclair
    float scint = 0.75 + 0.25 * sin(uTemps * 3.0 + vUv.x * 91.0 + vUv.y * 57.0);
    float bio = t.g * uFlashLent * scint;
    col = mix(col, uBio, clamp(bio, 0.0, 1.0)) + uBio * bio * 1.5;
    a = max(a, clamp(bio, 0.0, 1.0));
  }
  // or toujours allumé (barre de la porte)
  col = mix(col, uOr, clamp(t.b, 0.0, 1.0));
  a = max(a, t.b);
  if (a < 0.002) discard;
  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// ------------------------------------------------------------------ fabrication et cache des textures

function fabriquer(nom) {
  const def = DESSINS[nom];
  const ratio = def.ratio;
  const W = ratio >= 1 ? COTE : Math.max(64, Math.round(COTE * ratio));
  const H = ratio >= 1 ? Math.max(64, Math.round(COTE / ratio)) : COTE;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const c = canvas.getContext('2d');
  c.fillStyle = '#000';
  c.fillRect(0, 0, W, H);
  const k = H / 1000;
  c.setTransform(k, 0, 0, -k, W / 2, H);          // unités : x centré, y vers le haut, hauteur 1000
  try { def.dessiner(pinceau(c), rng(def.graine || 1)); } catch (e) { console.warn('[silhouettes] dessin', nom, e); }
  c.setTransform(1, 0, 0, 1, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.NoColorSpace;
  texture.anisotropy = 4;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return { texture, ratio, modeG: def.modeG || 0, W, H, canvas };
}

function obtenir(nom) {
  let cle = DESSINS[nom] ? nom : null;
  if (!cle) { console.warn(`[silhouettes] silhouette inconnue « ${nom} », remplacée par « veilleur »`); cle = 'veilleur'; }
  if (!CACHE.has(cle)) CACHE.set(cle, fabriquer(cle));
  return CACHE.get(cle);
}

// Uniforms de repli (banc d'essai sans moteur)
const U_REPLI = {
  uTemps: { value: 0 }, uFlash: { value: 0 }, uFlashLent: { value: 0 }, uFlashDir: { value: new THREE.Vector3(0, 1, 0) },
};

/**
 * Carte silhouette monumentale.
 * @param {object} ctx  contexte du moteur (U)
 * @param {string} nom  veilleur | fleche | arche | colosses | gardien | epees | armee | arbreMort | colosse | porte
 * @param {{ hauteur?: number, position?: THREE.Vector3|number[], billboard?: 'cylindrique'|'aucun',
 *           rotationY?: number, opaciteRepos?: number, inclinaison?: number, pied?: number }} opts
 *   inclinaison (radians, dans le plan de la carte, autour du pied) et pied (part de la hauteur fondue dans la brume) : options en plus.
 * @returns {THREE.Mesh}  base de la carte à `position` ; userData.dispose() libère géométrie et matériau.
 */
export function carte(ctx, nom, { hauteur = 100, position = null, billboard = 'cylindrique', rotationY = 0, opaciteRepos = 0.12, inclinaison = 0, pied = 0.12 } = {}) {
  const def = obtenir(nom);
  const U = (ctx && ctx.U) || U_REPLI;
  const u = (n) => U[n] || U_REPLI[n];
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.translate(0, 0.5, 0);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.5, 0), 1.25);   // couvre rotation et inclinaison
  const bb = billboard === 'cylindrique' || billboard === true;
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uCarte: { value: def.texture },
      uTexel: { value: new THREE.Vector2(1 / def.W, 1 / def.H) },
      uOpaciteRepos: { value: opaciteRepos },
      uFlash: u('uFlash'), uFlashLent: u('uFlashLent'), uFlashDir: u('uFlashDir'), uTemps: u('uTemps'),
      uEncre: { value: new THREE.Color('#050506') },
      uLisere: { value: new THREE.Color('#9FD8FF') },
      uBio: { value: new THREE.Color('#9FD8FF').multiplyScalar(1.6) },
      uOr: { value: new THREE.Color('#FFB21E').multiplyScalar(3) },
      uModeG: { value: def.modeG },
      uPied: { value: pied },
      uBillboard: { value: bb ? 1 : 0 },
      uInclinaison: { value: inclinaison || 0 },
      uRotY: { value: bb ? (rotationY || 0) : 0 },
    },
    vertexShader: VERT_GLSL,
    fragmentShader: FRAG_GLSL,
    transparent: true,
    depthWrite: false,
    fog: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,   // carte plate : une seule passe (pas de dos puis face)
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.scale.set(hauteur * def.ratio, hauteur, 1);
  if (position) {
    if (position.isVector3) mesh.position.copy(position);
    else if (Array.isArray(position)) mesh.position.set(position[0] || 0, position[1] || 0, position[2] || 0);
  }
  if (!bb) mesh.rotation.y = rotationY || 0;
  mesh.renderOrder = -1;
  mesh.name = 'silhouette-' + nom;
  mesh.userData.silhouette = nom;
  mesh.userData.setOpacite = (v) => { mat.uniforms.uOpaciteRepos.value = v; };
  mesh.userData.dispose = () => { geo.dispose(); mat.dispose(); };   // la texture reste en cache (partagée)
  return mesh;
}

/** Liste des silhouettes disponibles. */
export const NOMS = ['veilleur', 'fleche', 'arche', 'colosses', 'gardien', 'epees', 'armee', 'arbreMort', 'colosse', 'porte'];

/** Canvas d'une silhouette (bancs d'essai, version simple, etc.). */
export function canvasSilhouette(nom) { return obtenir(nom).canvas; }

// ------------------------------------------------------------------ aides de composition

// Monticule rocheux irrégulier au pied : ancre la silhouette sur l'horizon
function monticule(P, r, x0, x1, h, pas = 16) {
  const pts = [[x0, -10]];
  for (let x = x0; x <= x1 + 1e-6; x += pas) {
    const t = Math.min(1, Math.max(0, (x - x0) / (x1 - x0)));
    pts.push([x, h * Math.pow(Math.sin(Math.PI * t), 0.6) * (0.55 + 0.45 * r())]);
  }
  pts.push([x1, -10]);
  P.plein(poly(pts));
}

// Polygone aux arêtes écornées : chaque côté est subdivisé, ses points intermédiaires légèrement décalés
function ecorne(pts, r, amp = 4, pas = 40) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const n = Math.max(1, Math.round(l / pas));
    const nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l;
    for (let k = 0; k < n; k++) {
      const t = k / n, d = k === 0 ? 0 : (r() - 0.5) * amp;
      out.push([a[0] + (b[0] - a[0]) * t + nx * d, a[1] + (b[1] - a[1]) * t + ny * d]);
    }
  }
  return out;
}

// Baie en ogive : jambages droits de y0 à y1, pointe au-dessus
function lancette(x0, x1, y0, y1) {
  const w = x1 - x0, xm = (x0 + x1) / 2, h = w * 0.9;
  return chemin(['M', x0, y0, 'L', x0, y1, 'Q', x0, y1 + h * 0.75, xm, y1 + h, 'Q', x1, y1 + h * 0.75, x1, y1, 'L', x1, y0, 'Z']);
}

// Épée plantée pointe en bas (lame, garde aux quillons tombants, fusée, pommeau, gouttière en traits)
function epeePlantee(P, x, { garde = 476, largeur = 24, quillons = 62, poignee = 70, pommeau = 15 } = {}) {
  const w = largeur / 2, g = garde, e = 15, q = quillons;
  P.plein(poly([[x - w * 0.85, -4], [x - w, g], [x + w, g], [x + w * 0.85, -4]]));
  P.plein(chemin(['M', x - q, g - 6,
    'C', x - q * 0.6, g + e * 0.4, x - q * 0.3, g + e, x, g + e,
    'C', x + q * 0.3, g + e, x + q * 0.6, g + e * 0.4, x + q, g - 6,
    'L', x + q - 3, g - 14,
    'C', x + q * 0.6, g - 6, x + q * 0.3, g, x, g,
    'C', x - q * 0.3, g, x - q * 0.6, g - 6, x - q + 3, g - 14, 'Z']));
  P.plein(rect(x - 6, g + e - 1, x + 6, g + e + poignee));
  P.plein(ellipse(x, g + e + poignee + pommeau * 0.7, pommeau, pommeau * 0.85));
  P.trait(chemin(['M', x, 40, 'L', x, g - 14]), 3.5);
}

// ------------------------------------------------------------------ les dessins
// Unités : hauteur 1000 (y vers le haut, pied à 0), x centré dans [−500·ratio, 500·ratio].
// Les formes se cumulent en mode « lighter » : la silhouette est l'union des remplissages (canal R).
const DESSINS = {};

// Colosse agenouillé de profil, capuche ARRONDIE et tête inclinée, mains jointes sur le pommeau d'une épée plantée
DESSINS.veilleur = {
  ratio: 0.86, graine: 11,
  dessiner(P, r) {
    monticule(P, r, -430, 430, 34);
    P.plein(chemin([
      'M', -420, 0,
      'C', -395, 40, -350, 120, -318, 220,
      'C', -285, 330, -228, 462, -182, 552,
      'C', -150, 612, -128, 648, -120, 690,
      'C', -116, 742, -106, 800, -76, 850,          // dos de la capuche
      'C', -44, 902, 28, 910, 70, 866,              // dôme arrondi
      'C', 100, 834, 114, 786, 104, 740,            // avant, tête inclinée
      'C', 98, 716, 82, 703, 64, 700,               // ombre sous la capuche
      'C', 74, 680, 90, 660, 104, 645,              // poitrine
      'C', 140, 628, 196, 618, 232, 614,            // avant-bras
      'C', 254, 612, 268, 600, 266, 582,            // mains jointes
      'C', 264, 566, 250, 558, 232, 560,
      'C', 196, 564, 150, 558, 120, 540,
      'C', 132, 500, 154, 432, 178, 374,            // manteau sur la cuisse
      'C', 188, 352, 190, 332, 180, 318,            // genou
      'C', 166, 306, 154, 300, 150, 290,
      'C', 154, 230, 160, 120, 162, 44,             // tibia
      'C', 164, 22, 178, 10, 200, 0,                // pied
      'Z',
    ]));
    epeePlantee(P, 249, { garde: 476, largeur: 24, quillons: 62, poignee: 108, pommeau: 15 });
    const T = (o, w = 4, a = 0.7) => P.trait(chemin(o), w, VERT, a);
    T(['M', 100, 742, 'C', 82, 762, 64, 738, 66, 704]);                       // bord de la capuche
    T(['M', -20, 680, 'C', -60, 520, -140, 300, -232, 30]);                   // plis du manteau
    T(['M', 40, 640, 'C', 20, 470, -20, 260, -70, 24]);
    T(['M', 96, 520, 'C', 112, 420, 92, 260, 64, 30]);
    T(['M', -150, 470, 'C', -170, 360, -230, 200, -290, 40], 3, 0.5);
    T(['M', -104, 692, 'C', -40, 664, 40, 652, 102, 646], 3);                 // épaules
    T(['M', 26, 642, 'C', 64, 604, 112, 566, 152, 558], 3);                   // bras
  },
};

// Chevalier agenouillé (regarde à gauche), heaume arrondi, spalières en lames, cape, épée plantée
DESSINS.gardien = {
  ratio: 0.82, graine: 23,
  dessiner(P, r) {
    monticule(P, r, -410, 410, 32);
    const c = P.ctx;
    c.save();
    c.scale(-1, 1);
    P.plein(chemin(['M', -50, 690, 'C', -140, 650, -232, 480, -300, 260, 'C', -330, 160, -362, 70, -402, 0,
      'L', -350, 26, 'L', -310, 2, 'L', -262, 30, 'L', -214, 4, 'L', -160, 22, 'L', -40, 0,
      'C', -30, 200, -20, 450, 10, 640, 'Z']));                                // cape aux bords déchirés
    P.plein(chemin(['M', -72, 668, 'C', -92, 566, -84, 440, -56, 340, 'L', 96, 336,
      'C', 112, 448, 104, 566, 74, 656, 'Z']));                               // torse et tabard
    P.plein(ruban([[10, 350], [90, 352], [168, 336]], 96, 74));               // cuisse levée
    P.plein(ruban([[166, 340], [170, 200], [164, 44]], 66, 46));              // tibia
    P.plein(poly([[136, 0], [146, 50], [184, 50], [222, 0]]));                // soleret
    P.plein(poly([[-12, 362], [100, 362], [92, 168], [44, 132], [-6, 166]]));  // pan de tabard entre les jambes
    P.plein(ruban([[-20, 340], [10, 180], [-22, 26]], 92, 70));               // genou au sol
    P.plein(ruban([[-22, 30], [-120, 22], [-212, 14]], 58, 38));
    P.plein(ellipse(14, 640, 84, 58, -0.25));                                 // spalière
    P.plein(ellipse(28, 598, 72, 40, -0.2));
    P.plein(chemin(['M', -42, 690, 'C', -54, 762, -20, 834, 40, 836, 'C', 98, 836, 120, 784, 114, 722,
      'C', 110, 690, 92, 672, 62, 668, 'C', 22, 664, -32, 668, -42, 690, 'Z']));  // heaume arrondi, incliné
    P.plein(ruban([[22, 612], [70, 566], [112, 520]], 66, 56));               // bras
    P.plein(ruban([[110, 522], [170, 548], [226, 580]], 56, 46));
    P.plein(ellipse(236, 584, 30, 24, 0.2));                                  // gantelets sur le pommeau
    epeePlantee(P, 240, { garde: 470, largeur: 26, quillons: 70, poignee: 106, pommeau: 16 });
    const T = (o, w = 4, a = 0.7) => P.trait(chemin(o), w, VERT, a);
    T(['M', 70, 752, 'L', 114, 750], 5, 0.85);                                // fente du heaume
    T(['M', -30, 808, 'C', 10, 830, 70, 830, 102, 792], 3);                   // crête
    T(['M', -60, 630, 'C', -10, 676, 60, 676, 96, 634], 3);                   // lames de la spalière
    T(['M', -46, 596, 'C', 0, 626, 60, 624, 96, 594], 3);
    T(['M', -54, 470, 'C', 0, 452, 60, 452, 100, 470], 3, 0.55);              // ceinture
    T(['M', -120, 600, 'C', -170, 470, -230, 290, -300, 60], 3, 0.5);         // plis de la cape
    T(['M', -60, 560, 'C', -90, 420, -110, 250, -140, 30], 3, 0.5);
    T(['M', 150, 350, 'C', 172, 342, 184, 332, 186, 316], 4);                 // genouillère
    c.restore();
  },
};

// Une épée géante plantée, lame ébréchée, fanion déchiré noué sous la garde
DESSINS.epees = {
  ratio: 0.3, graine: 31,
  dessiner(P, r) {
    monticule(P, r, -150, 150, 52, 10);
    P.plein(poly([[-30, -4], [-36, 690], [36, 690], [30, -4]]));
    P.plein(chemin(['M', -140, 706, 'C', -96, 690, -50, 690, 0, 690, 'C', 50, 690, 96, 690, 140, 706,
      'L', 138, 724, 'C', 96, 712, 50, 712, 0, 712, 'C', -50, 712, -96, 712, -138, 724, 'Z']));
    P.plein(ellipse(-142, 716, 11, 11));
    P.plein(ellipse(142, 716, 11, 11));
    P.plein(poly([[-15, 710], [-13, 882], [13, 882], [15, 710]]));            // fusée
    P.plein(ellipse(0, 914, 34, 34));                                         // pommeau en disque
    P.plein(ellipse(0, 954, 10, 12));
    P.plein(ruban([[18, 676], [58, 650], [86, 610], [104, 566], [114, 520], [128, 468]], 42, 8));   // fanion
    P.plein(ellipse(14, 676, 22, 14));
    P.trou(poly([[-34.6, 290], [-20, 304], [-34.4, 320]]));                   // brèches du tranchant
    P.trou(poly([[35.4, 470], [22, 488], [35.6, 506]]));
    P.trou(poly([[-33.4, 128], [-24, 136], [-33.3, 146]]));
    const T = (o, w = 4, a = 0.7) => P.trait(o, w, VERT, a);
    T(chemin(['M', 0, 60, 'L', 0, 652]), 5);                                  // gouttière
    for (let y = 724; y < 870; y += 16) T(chemin(['M', -13, y, 'L', 13, y + 10]), 2.5, 0.55);   // cuir de la fusée
    T(ellipse(0, 914, 18, 18), 3, 0.6);
  },
};

// Arche colossale : pile gauche entière, pile droite brisée, arc rompu à 60 %
DESSINS.arche = {
  ratio: 1.3, graine: 41,
  dessiner(P, r) {
    const cy = 450, Ri = 330, Re = 530;
    const pt = (R, deg) => [R * Math.cos(deg * Math.PI / 180), cy + R * Math.sin(deg * Math.PI / 180)];
    monticule(P, r, -650, 650, 30);
    P.plein(poly(ecorne([[-590, -6], [-590, 64], [-552, 74], [-552, 438], [-574, 446], [-574, 478], [-318, 478],
      [-318, 446], [-330, 438], [-330, 74], [-300, 64], [-300, -6]], r, 5, 30)));    // pile gauche, socle, imposte
    const arc = [];
    for (let d = 180; d >= 72; d -= 3) arc.push(pt(Re, d));
    const cassure = [[0.25, 3], [0.45, -2], [0.62, 4], [0.8, 1], [1.0, 10]];    // dents de scie (fraction, décalage en degrés)
    for (const [f, dd] of cassure) arc.push(pt(Re + (Ri - Re) * f, 72 + dd + f * 2));
    for (let d = 84; d <= 180; d += 3) arc.push(pt(Ri, d));
    P.plein(poly(ecorne(arc, r, 4, 60)));
    P.plein(poly(ecorne([[300, -6], [300, 64], [330, 74], [330, 290], [352, 318], [376, 286], [400, 338], [428, 304],
      [456, 322], [482, 270], [512, 252], [552, 214], [552, 74], [590, 64], [590, -6]], r, 4, 28)));   // pile droite brisée
    P.plein(poly([[120, -4], [128, 62], [214, 74], [222, 8]]));               // blocs tombés
    P.plein(poly([[236, -4], [244, 40], [300, 46], [306, -4]]));
    P.plein(poly([[-180, -4], [-170, 36], [-118, 40], [-112, -4]]));
    P.plein(poly([[600, -4], [610, 50], [640, 44], [646, -4]]));
    for (const [d, l] of [[150, 120], [128, 190], [104, 90]]) {               // racines mortes pendues à l'intrados
      const [x, y] = pt(Ri + 6, d);
      P.traitPlein(chemin(['M', x, y, 'C', x + 6, y - l * 0.35, x - 10, y - l * 0.7, x - 2, y - l]), 4);
    }
    const T = (o, w = 3, a = 0.6) => P.trait(chemin(o), w, VERT, a);
    for (let d = 177; d >= 78; d -= 9) { const a = pt(Ri, d), b = pt(Re, d); T(['M', a[0], a[1], 'L', b[0], b[1]]); }   // claveaux
    const archivolte = ['M', ...pt(Re - 28, 180)];
    for (let d = 176; d >= 74; d -= 4) archivolte.push('L', ...pt(Re - 28, d));
    T(archivolte, 3, 0.45);
    for (let y = 130; y < 440; y += 62) T(['M', -552, y, 'L', -330, y], 3, 0.5);   // assises
    T(['M', -490, 150, 'L', -490, 350, 'Q', -441, 410, -392, 350, 'L', -392, 150, 'Z'], 3, 0.5);   // niche
  },
};

// Tour gothique effilée à pinacles, cassée en dents de scie, penchée de 3°
DESSINS.fleche = {
  ratio: 0.42, graine: 53,
  dessiner(P, r) {
    monticule(P, r, -210, 210, 38, 12);
    const c = P.ctx;
    c.save();
    c.rotate(-3 * Math.PI / 180);
    const sym = (pts) => { P.plein(poly(pts)); P.plein(poly(pts.map(([x, y]) => [-x, y]))); };
    P.plein(rect(-106, -6, 106, 336));                                        // étage 1
    sym([[100, -6], [150, -6], [150, 118], [138, 136], [138, 236], [126, 254], [126, 318], [100, 342]]);   // contreforts
    P.plein(rect(-118, 330, 118, 352));                                       // corniche
    P.plein(rect(-86, 350, 86, 604));                                         // étage 2
    for (const s of [-1, 1]) {
      const x = s * 86;
      P.plein(rect(x - 8, 540, x + 8, 642));                                  // pinacle
      P.plein(poly([[x - 9, 640], [x, 724], [x + 9, 640]]));
      for (let y = 652; y < 716; y += 14) {                                   // crochets
        const w = 9 * (1 - (y - 640) / 84);
        P.plein(poly([[x - w, y], [x - w - 7, y + 5], [x - w, y + 9]]));
        P.plein(poly([[x + w, y], [x + w + 7, y + 5], [x + w, y + 9]]));
      }
      P.plein(poly([[s * 118, 340], [s * 146, 348], [s * 150, 356], [s * 118, 352]]));   // gargouilles
      P.plein(poly([[s * 92, 598], [s * 118, 606], [s * 121, 613], [s * 92, 610]]));
    }
    P.plein(rect(-96, 600, 96, 616));                                         // galerie
    P.plein(rect(-66, 614, 66, 762));                                         // lanterne
    const hw = (y) => 58 - 0.075 * (y - 760);
    P.plein(poly([[-hw(760), 760], [-hw(962), 962], [-31, 998], [-22, 934], [-9, 962], [5, 902], [17, 930],
      [29, 884], [37, 898], [hw(868), 868], [hw(760), 760]]));                // flèche cassée
    for (let y = 776; y < 950; y += 26) {
      const w = hw(y);
      P.plein(poly([[-w, y], [-w - 9, y + 6], [-w, y + 14]]));
      if (y < 850) P.plein(poly([[w, y], [w + 9, y + 6], [w, y + 14]]));
    }
    P.trou(lancette(-50, -14, 642, 712));                                     // baies ouvertes : le ciel passe
    P.trou(lancette(14, 50, 642, 712));
    const T = (o, w = 3, a = 0.6) => P.trait(o, w, VERT, a);
    T(lancette(-72, -30, 120, 250)); T(lancette(30, 72, 120, 250));
    T(lancette(-60, -12, 400, 520)); T(lancette(12, 60, 400, 520));
    T(ellipse(0, 292, 34, 34)); T(ellipse(0, 292, 16, 16), 2);
    T(chemin(['M', 0, 556, 'L', 0, 600]), 3, 0.5);
    for (let y = 60; y < 330; y += 54) T(chemin(['M', -104, y, 'L', 104, y]), 2, 0.35);
    T(chemin(['M', -hw(780) + 8, 780, 'L', -hw(940) + 8, 940]), 2, 0.45);
    c.restore();
  },
};

// Deux titans enchaînés face à face, à demi immergés (pied = surface de l'eau), dos voûtés, têtes basses
DESSINS.colosses = {
  ratio: 2.0, graine: 67,
  dessiner(P) {
    const c = P.ctx;
    c.save();
    c.scale(1.3, 1.3);
    const titan = (cx, s) => {                                                // s = +1 : regarde vers la droite
      const X = (x) => cx + s * x;
      const tr = (ordres) => { let j = 0; return ordres.map((v) => (typeof v === 'string' ? v : (j++ % 2 === 0 ? X(v) : v))); };
      const pts = (l) => l.map(([x, y]) => [X(x), y]);
      P.plein(chemin(tr(['M', -150, -10,
        'C', -176, 150, -192, 330, -166, 470,                                  // dos
        'C', -150, 540, -118, 596, -60, 628,                                   // bosse du haut du dos
        'C', -20, 648, 30, 646, 66, 616,                                       // épaule, base de la nuque
        'C', 84, 600, 96, 590, 104, 580,                                       // nuque qui plonge
        'C', 150, 586, 196, 566, 208, 530,                                     // crâne : la tête pend sous les épaules
        'C', 218, 498, 200, 466, 172, 452,                                     // front, visage tourné vers l'eau
        'C', 150, 440, 126, 446, 112, 462,                                     // menton
        'C', 112, 430, 118, 380, 122, 330,                                     // gorge, poitrine
        'C', 128, 240, 124, 120, 112, -10, 'Z'])));                            // ventre
      P.plein(ruban(pts([[20, 606], [96, 470], [156, 330]]), 104, 82));       // bras qui pend
      P.plein(ruban(pts([[154, 334], [196, 210], [226, 70]]), 82, 64));       // avant-bras
      P.plein(ellipse(X(232), 52, 40, 46));                                   // poing
      P.plein(rect(Math.min(X(202), X(256)), 90, Math.max(X(202), X(256)), 118));   // menotte
      P.plein(ellipse(X(84), 556, 58, 20, -s * 0.9));                         // collier d'entrave
      const T = (o, w = 4, a = 0.6) => P.trait(chemin(tr(o)), w, VERT, a);
      T(['M', -150, 470, 'C', -100, 520, -40, 560, 10, 600], 3, 0.5);         // omoplate
      T(['M', -120, 360, 'C', -90, 300, -80, 200, -90, 60], 3, 0.4);          // colonne
      T(['M', 120, 330, 'C', 80, 300, 40, 300, 10, 330], 3, 0.45);            // pectoral
      T(['M', 30, 600, 'C', 70, 560, 100, 500, 120, 450], 3, 0.5);            // deltoïde
    };
    titan(-430, 1);
    titan(430, -1);
    chaine(P, -346, 556, 346, 556, 330, 30, 9);                               // collier à collier, en arc profond
    chaine(P, -490, 624, -740, 790, 40, 28, 8);                               // dos vers des ancrages hors cadre
    chaine(P, 490, 624, 740, 790, 40, 28, 8);
    chaine(P, -198, 92, -170, -10, 8, 22, 7);                                 // menottes vers le fond
    chaine(P, 198, 92, 170, -10, 8, 22, 7);
    c.restore();
  },
};

// Rangée de six figures en marche, capuches arrondies, lances (deux portent un fanion)
DESSINS.armee = {
  ratio: 2.2, graine: 79,
  dessiner(P, r) {
    monticule(P, r, -1100, 1100, 26, 22);
    const marcheur = (x0, h, pas, incl, hautLance, fanion) => {
      const k = h / 650;
      const X = (x) => x0 + x * k, Y = (y) => y * k;
      const tr = (ordres) => { let j = 0; return ordres.map((v) => (typeof v === 'string' ? v : (j++ % 2 === 0 ? X(v) : Y(v)))); };
      P.plein(chemin(tr(['M', -150, 92, 'C', -128, 250, -96, 420, -70, 520, 'C', -62, 560, -60, 588, -56, 600,
        'C', -60, 642, -30, 670, 6, 670, 'C', 42, 670, 64, 642, 62, 606, 'C', 60, 592, 52, 584, 44, 580,
        'C', 60, 562, 72, 542, 70, 516, 'C', 76, 420, 92, 262, 112, 122, 'C', 80, 110, 20, 102, -40, 98,
        'C', -80, 96, -120, 94, -150, 92, 'Z'])));                             // manteau et capuche arrondie
      P.plein(ruban([[X(10), Y(112)], [X(30 + 30 * pas), Y(56)], [X(48 + 42 * pas), Y(6)]], 30 * k, 22 * k));    // jambes
      P.plein(ruban([[X(-6), Y(112)], [X(-26 - 26 * pas), Y(56)], [X(-40 - 40 * pas), Y(10)]], 30 * k, 20 * k));
      P.plein(poly([[X(40 + 42 * pas), -4], [X(44 + 42 * pas), Y(16)], [X(74 + 42 * pas), Y(14)], [X(84 + 42 * pas), -4]]));
      P.plein(ruban([[X(44), Y(470)], [X(70), Y(430)], [X(84), Y(404)]], 32 * k, 24 * k));   // avant-bras
      P.plein(ellipse(X(86), Y(404), 17 * k, 19 * k));                        // main
      // lance : passe par la main, inclinée vers l'avant
      const hx = X(86), hy = Y(404), ux = Math.sin(incl), uy = Math.cos(incl);
      const bas = [hx - ux * (hy - 30) / uy, 30], haut = [hx + ux * (hautLance - hy) / uy, hautLance];
      P.traitPlein(chemin(['M', bas[0], bas[1], 'L', haut[0], haut[1]]), 7);
      const nx = -uy, ny = ux, [tx, ty] = haut;
      P.plein(poly([[tx - nx * 5, ty - ny * 5], [tx + ux * 22 - nx * 13, ty + uy * 22 - ny * 13], [tx + ux * 70, ty + uy * 70],
        [tx + ux * 22 + nx * 13, ty + uy * 22 + ny * 13], [tx + nx * 5, ty + ny * 5]]));   // fer en feuille
      if (fanion) {
        const ax = tx - ux * 12, ay = ty - uy * 12;
        P.plein(poly([[ax, ay], [ax - 64, ay - 4 + 6 * r()], [ax - 124, ay - 2], [ax - 98, ay - 22], [ax - 122, ay - 42],
          [ax - 58, ay - 38], [ax - ux * 46, ay - uy * 46]]));                  // fanion effiloché, emporté vers l'arrière
      }
      const T = (o, w = 3, a = 0.55) => P.trait(chemin(tr(o)), w, VERT, a);
      T(['M', -30, 560, 'C', -50, 400, -80, 250, -110, 110]);                  // plis
      T(['M', 20, 520, 'C', 30, 380, 40, 240, 50, 112], 3, 0.4);
      T(['M', 58, 612, 'C', 40, 630, 28, 602, 40, 582], 3, 0.65);              // bord de la capuche
    };
    const rangs = [[-880, 600, 0.8, 0.08, 880], [-540, 660, -0.6, 0.12, 920, true], [-190, 620, 0.5, 0.05, 900],
      [150, 680, -0.9, 0.1, 925], [500, 640, 0.7, 0.14, 905, true], [850, 590, -0.4, 0.07, 868]];
    for (const [x, h, pas, incl, hl, f] of rangs) marcheur(x + (r() - 0.5) * 30, h * (0.97 + r() * 0.06), pas, incl, hl, !!f);
  },
};

// Arbre mort à ramification fractale (racines, tronc tordu, moignons cassés)
DESSINS.arbreMort = {
  ratio: 0.95, graine: 97,
  dessiner(P, r) {
    monticule(P, r, -300, 300, 40, 14);
    for (const [x1, y1, w] of [[-210, 4, 44], [-120, -6, 38], [140, -4, 40], [236, 6, 34]]) {
      P.plein(ruban([[x1 > 0 ? 24 : -24, 70], [x1 * 0.45, 26], [x1, y1]], w, 6));   // racines
    }
    P.plein(ruban([[0, -4], [-14, 110], [8, 220], [-6, 330], [12, 400]], 104, 58));   // tronc
    const XM = 465, YM = 985;
    const branche = (x, y, ang, len, larg, prof) => {
      let ex = x + Math.cos(ang) * len, ey = y + Math.sin(ang) * len;
      if (Math.abs(ex) > XM || ey > YM) { len *= 0.55; ex = x + Math.cos(ang) * len; ey = y + Math.sin(ang) * len; }
      const dev = (r() - 0.5) * 0.5 * len;
      const mx = (x + ex) / 2 - Math.sin(ang) * dev, my = (y + ey) / 2 + Math.cos(ang) * dev;
      P.traitPlein(chemin(['M', x, y, 'Q', mx, my, ex, ey]), larg);
      if (prof <= 0 || larg < 2.2) return;
      if (prof < 5 && r() < 0.22) return;                                     // moignon cassé : arbre mort, clairsemé
      const n = prof > 4 ? 2 : (r() < 0.7 ? 2 : 3);
      const ouverture = 0.65 + r() * 0.4;
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1) - 0.5;
        const a = ang + t * ouverture * 1.6 + (r() - 0.5) * 0.35 + (Math.PI / 2 - ang) * 0.08;
        branche(ex, ey, a, len * (0.66 + r() * 0.12), larg * (0.62 + r() * 0.1), prof - 1);
      }
    };
    branche(12, 396, Math.PI / 2 + 0.6, 170, 46, 6);
    branche(12, 396, Math.PI / 2 - 0.55, 162, 44, 6);
    branche(4, 360, Math.PI / 2 + 0.05, 180, 38, 6);
    branche(-6, 300, Math.PI - 0.35, 130, 24, 5);
    branche(8, 250, 0.3, 110, 20, 4);
  },
};

// Pieuvre colossale : manteau et 8 tentacules ; canal G = 60 points bioluminescents (allumés par uFlashLent)
DESSINS.colosse = {
  ratio: 1.15, graine: 113, modeG: 1,
  dessiner(P, r) {
    const c = P.ctx;
    const inc = 0.12, ci = Math.cos(inc), si = Math.sin(inc);
    const tourne = (x, y) => [x * ci - (y - 560) * si, x * si + (y - 560) * ci + 560];
    c.save();
    c.translate(0, 560); c.rotate(inc); c.translate(0, -560);
    P.plein(chemin(['M', -150, 520, 'C', -252, 600, -272, 800, -192, 918, 'C', -122, 996, 118, 1000, 186, 924,
      'C', 266, 806, 252, 606, 150, 520, 'Z']));                              // manteau
    c.restore();
    P.plein(ellipse(-150, 540, 62, 50, 0.3));                                 // yeux
    P.plein(ellipse(150, 536, 60, 48, -0.3));
    P.plein(ellipse(0, 452, 222, 116));                                       // voile entre les bras
    const bras = [
      { l: [[-120, 430], [-300, 390], [-430, 270], [-470, 70]], w: 84, sens: -1, tours: 1.2 },
      { l: [[-80, 400], [-170, 250], [-262, 130], [-246, 10]], w: 78, sens: 1, tours: 0.6 },
      { l: [[-36, 390], [-62, 250], [-128, 120], [-96, 0]], w: 72, sens: -1, tours: 0 },
      { l: [[-150, 460], [-330, 530], [-470, 570], [-540, 420]], w: 70, sens: 1, tours: 1.4 },
      { l: [[120, 428], [292, 370], [418, 236], [452, 40]], w: 84, sens: 1, tours: 1.1 },
      { l: [[78, 400], [180, 262], [244, 112], [200, 0]], w: 76, sens: -1, tours: 0 },
      { l: [[34, 390], [70, 240], [40, 100], [96, 0]], w: 70, sens: 1, tours: 0 },
      { l: [[150, 470], [320, 560], [462, 640], [520, 520]], w: 68, sens: -1, tours: 1.6 },
    ];
    const lignes = [];
    for (const b of bras) {
      let ligne = bezier(b.l[0], b.l[1], b.l[2], b.l[3], 48);
      if (b.tours > 0) ligne = enrouler(ligne, b.sens, b.tours, 34);
      P.plein(ruban(ligne, b.w, 5));
      lignes.push(ligne);
    }
    // 48 ventouses lumineuses (6 par bras) + 12 taches sur le manteau = 60 points
    let n = 0;
    for (const ligne of lignes) {
      for (let k = 0; k < 6; k++) {
        const i = Math.floor((0.12 + k * 0.13) * (ligne.length - 1));
        const a = ligne[Math.max(0, i - 1)], b = ligne[Math.min(ligne.length - 1, i + 1)];
        let tx = b[0] - a[0], ty = b[1] - a[1];
        const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
        const off = (k % 2 ? 1 : -1) * 8 * (1 - k / 7);
        P.point(ligne[i][0] - ty * off, ligne[i][1] + tx * off, 11 - k * 0.9, VERT);
        n++;
      }
    }
    let essais = 0;
    while (n < 60 && essais++ < 500) {
      const x = (r() - 0.5) * 380, y = 600 + r() * 340;
      if (Math.hypot(x / 190, (y - 760) / 200) < 0.85) { const [px, py] = tourne(x, y); P.point(px, py, 8 + r() * 6, VERT); n++; }
    }
  },
};

// La porte Λ (mêmes proportions que le héros de Α) ; canal B = la barre d'or, toujours allumée
DESSINS.porte = {
  ratio: 0.8, graine: 131,
  dessiner(P, r) {
    const k = 54.3, oy = 0.5;                                                 // unités par mètre ; base du plateau
    const M = (x, y) => [x * k, (y + oy) * k];
    monticule(P, r, -400, 400, 30);
    P.plein(poly([[-400, -6], [-380, 24], [380, 26], [400, -6]]));
    for (const s of [-1, 1]) {
      const ux = -s * Math.sin(0.2618), uy = Math.cos(0.2618);                // jambes inclinées de 15° vers l'intérieur
      const px = uy, py = -ux;
      const bx = s * 5.2, by = -0.6;
      const tx = bx + 17 * ux, ty = by + 17 * uy;
      const coins = [[bx - 1.2 * px, by - 1.2 * py], [bx + 1.2 * px, by + 1.2 * py], [tx + 1.2 * px, ty + 1.2 * py], [tx - 1.2 * px, ty - 1.2 * py]];
      P.plein(poly(ecorne(coins.map(([x, y]) => M(x, y)), r, 5, 22)));
      for (const f of [-0.6, 0, 0.6]) {                                       // cannelures
        const a = M(bx + f * px + 1.0 * ux, by + f * py + 1.0 * uy), b = M(bx + f * px + 15.6 * ux, by + f * py + 15.6 * uy);
        P.trait(chemin(['M', a[0], a[1], 'L', b[0], b[1]]), 3, VERT, 0.55);
      }
    }
    P.plein(poly(ecorne([M(-1.9, 15.75), M(1.9, 15.75), M(1.9, 17.65), M(-1.9, 17.65)], r, 5, 20)));   // faîte
    P.trait(chemin(['M', ...M(-1.9, 16.7), 'L', ...M(1.9, 16.7)]), 2.5, VERT, 0.4);
    const c = P.ctx;
    const [gx, gy] = M(0, 6.2);
    const g = c.createRadialGradient(gx, gy, 0, gx, gy, 150);
    g.addColorStop(0, 'rgba(0,0,255,0.32)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.globalCompositeOperation = 'lighter';
    c.fillStyle = g;
    c.fillRect(gx - 150, gy - 150, 300, 300);                                 // lueur d'or autour de la barre
    P.plein(rect(...M(-2.9, 5.92), ...M(2.9, 6.48)), BLEU);                   // la barre
  },
};
