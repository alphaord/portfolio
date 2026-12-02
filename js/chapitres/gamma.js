// =====================================================================================
//  js/chapitres/gamma.js : Γ — SAVOIR-FAIRE, « L'arsenal. »
//  Un sommet de colline balayé par le vent : quatre lames plantées autour d'un autel-enclume.
//  Le Trait (état roche) grimpe la colline en lacets, trace le cercle des lames, pousse une
//  branche vers chaque lame, dont la gouttière se remplit d'or puis se fige en or poli ;
//  il file enfin au bord de la falaise et plonge dans la mer (raccord « plongeon » vers Δ).
//  Contrats : SPEC_V2 §3.3 (fiche), §6.6 (module de chapitre), §6.7 (utilitaires), §6.12.
// =====================================================================================
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { U as U_PARTAGE } from '../util/uniformes.js';
import { clamp, lerp, damp, smoothstep, remap, easeInOutCubic, easeOutCubic, pchip, ressort, mulberry32 } from '../util/anim.js';
import { fbm2 } from '../util/bruit.js';
import { pierre, metalNoirci, orEnFusion, orPoli, ajouterGravure, panneauGrave } from '../util/materiaux.js';
import { creerTrait, creerBranche } from '../util/trait.js';
import { terrain, ecorner, herbe, rochers, instancier } from '../util/geometrie.js';
import { carte } from '../util/silhouettes.js';
import { atlasGlyphes } from '../util/texte3d.js';

// ------------------------------------------------------------------ meta (contrat 6.6.1)

export const meta = {
  id: 'gamma', lettre: 'Γ', index: 2, nom: 'Savoir-faire', libelle: 'SAVOIR-FAIRE',
  hauteurVh: 240,
  stations: [0.2, 0.39, 0.58, 0.77],
  contenu: [0.1, 0.84],
  raccord: 'plongeon',
  decalageCadre: 0.08,
};

// ------------------------------------------------------------------ constantes de la scène

const DEG = Math.PI / 180;
const DEUX_PI = Math.PI * 2;
const STATIONS = meta.stations;
const PHI = [200, 290, 20, 110].map((d) => d * DEG);            // angles des lames I à IV
const PHI_ORBITE = [200, 290, 380, 470].map((d) => d * DEG);    // mêmes angles, déroulés (orbite continue)
const R_LAME = 8.5;
const R_ANNEAU = 11;
// Finitions (tour 2) : caméra de station reculée (16,5 → 19 m) et un peu relevée (2,4 → 3 m).
// À 9,6 m de la lame, garde, poignée et pommeau sortaient par le haut du cadre (sommet à −0,2 H)
// et passaient sous la pastille du chrome ; à 12 m, avec la visée relevée lame par lame
// (RELEVE_VISEE), le pommeau tient sous 0,14 H et la lame reste le héros du cadre.
const R_CAM = 19;
const H_CAM = 3.0;
const RELEVE_VISEE = [2.15, 0.5, 2.55, 1.6];   // m, ajoutés à la visée de chaque lame (hauteurs 10,2 / 8,5 / 10,7 / 9,6 m)
// Cadrage des stations : à 9,6 m de la lame, la visée de la spec (pied + 5,4 m, FOV 35) coupait
// le pied de la gouttière et la garde. Visée abaissée et focale un peu plus large : la lame
// se lit du pied (or qui monte) jusqu'à la garde.
const H_VISEE = 4.8;          // spec : 5,4
const FOV_STATION = 43;       // spec : 35
const PSI = 26 * DEG;                 // décalage de la caméra de station
const INCLINAISON = 6 * DEG;          // lames inclinées vers l'extérieur
const L_LAME = [7.5, 7.0, 7.8, 8.0];  // hauteur visible de chaque lame
const G_BAS = 0.45, G_HAUT = 5.95;    // gouttière : 5,5 m, de la base vers la garde
const F0_ENCLUME = [520, 494, 554, 587];
const X_BORD = 36.6;                  // bord de la falaise (axe du Trait)
const Y_MER = -40;
const Y_FOND = -47;
const P_MONTEE = 0.10;                // montée en lacets : p 0 → 0,10
const P_CERCLE = 0.17;                // cercle des lames : p 0,10 → 0,17
const P_SORTIE = [0.84, 0.97];        // sortie et plongeon du Trait
const EMBRASE_REPOS = 0.08;           // or poli figé : lueur résiduelle (émissif 0,24 × or en fusion)
// tracés de construction de IV, tour 2 : centre 4,9 → 5,8 m et échelle 0,86 (rayon 2,62 → 2,25 m) :
// caméra relevée, le bas du grand cercle et sa diagonale passaient sur le point de « L'arsenal. »
const CY_TRACES = 5.8;
const ECHELLE_TRACES = 0.86;
const FOCUS_STELE = 0.5;              // or des plaques hors station (la stèle active reste le héros)
const FOCUS_CORPS = 0.45;             // lumière reçue par le fût des stèles hors station (finitions)
const GAIN_FANTOME = [0.35, 0.18, 0.3];   // voile de la lame II : repos, + lame active, + survol (tour 2 : moitié de 0,7 / 0,35 / 0,6)
// lèvre arrondie de la falaise : [décalage depuis le bord, décalage vertical depuis le haut]
const LEVRE = [[-1.0, 0.03], [-0.5, -0.10], [-0.18, -0.45], [-0.02, -1.1]];
const COUL = {
  pierre: '#1A1E24', falaise: '#1B1F26', faces: '#2A2E35', acier: '#C9CED6', argent: '#A9AFB7',
  orUI: '#D8B66A', orBlanc: '#FFE7A3', encre: '#050506', glace: '#9FD8FF',
  ebauche: '#3A3F47',   // III, partie en ébauche au-dessus du balayage (acier brut lisse, tour 2)
};
const AXE_Y = new THREE.Vector3(0, 1, 0);
const AXE_Z = new THREE.Vector3(0, 0, 1);
const LUNE_SORTIE = new THREE.Vector3(0.75, 0.12, 0.2).normalize();   // soleil couchant au-dessus de la mer (plongeon)

const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const v2 = (x, y) => new THREE.Vector2(x, y);

// ------------------------------------------------------------------ relief (déterministe)

function dome(x, z) { return 6 * Math.exp(-(x * x + z * z) / 8100) - 6; }
const Y_PIED = dome(R_LAME, 0);

// bord de la falaise : droit autour du passage du Trait, ondulé au-delà
function xBord(z) {
  const w = smoothstep(6, 18, Math.abs(z));
  return w > 0 ? X_BORD + w * (fbm2(z * 0.045 + 11.3, 4.1, 3, 41) - 0.5) * 3.2 : X_BORD;
}
// ondulations douces hors du plateau central (rayon 14 m presque plat)
function ondulation(x, z) {
  const w = smoothstep(12, 22, Math.hypot(x, z));
  if (w <= 0) return 0;
  return w * ((fbm2(x * 0.022 + 3.7, z * 0.022 - 1.3, 4, 17) - 0.5) * 1.6
    + (fbm2(x * 0.11 + 0.3, z * 0.11, 2, 29) - 0.5) * 0.22);
}
// sol de la colline (dôme, ondulations, léger arrondi vers le bord)
function hautSol(x, z, xb = xBord(z)) {
  return dome(x, z) + ondulation(x, z) - 0.35 * smoothstep(xb - 5, xb - 0.9, x);
}
// sol complet : la colline, puis une chute cachée derrière la lèvre de la falaise
function hauteur(x, z) {
  const xb = xBord(z);
  if (x <= xb - 0.95) return hautSol(x, z, xb);
  return lerp(hautSol(xb - 0.95, z, xb), Y_FOND, smoothstep(xb - 0.95, xb - 0.2, x));
}
// profil de la lèvre (le Trait y glisse avant de plonger)
function levre(x, z) {
  const xb = xBord(z);
  const d = x - xb;
  if (d <= LEVRE[0][0]) return hautSol(x, z, xb);
  const top = hautSol(xb - 1, z, xb);
  for (let k = 1; k < LEVRE.length; k++) {
    if (d <= LEVRE[k][0]) {
      const a = LEVRE[k - 1], b = LEVRE[k];
      return top + lerp(a[1], b[1], (d - a[0]) / (b[0] - a[0]));
    }
  }
  return top + LEVRE[LEVRE.length - 1][1];
}
const solTrait = (x, z) => levre(x, z) + 0.02;

// paroi de la falaise : strates, gros reliefs, grain ; creusée là où plonge le Trait
function paroi(y, z) {
  const st = Math.sin(y * 1.9 + 2.2 * fbm2(z * 0.05 + 2.1, y * 0.05 + 0.7, 3, 7));
  const gros = (fbm2(z * 0.06 + 5.3, y * 0.045 - 2.2, 4, 3) - 0.5) * 1.5;
  const fin = (fbm2(z * 0.31 + 1.1, y * 0.31, 2, 9) - 0.5) * 0.3;
  const alcove = 1.1 * Math.exp(-((z - 0.5) * (z - 0.5)) / 36);
  return clamp(0.28 * st + gros + fin, -1.2, 0.35) - alcove;
}

// ------------------------------------------------------------------ caméra : poses

// pose d'orbite pour un angle de lame φ (continu) et une bosse de hauteur
// (la cible calculée ici est celle d'une lame droite ; creer() la remplace par la visée réelle)
function poseOrbite(phi, bosse, outPos, outCible) {
  const psi = phi + PSI;
  outPos.set(R_CAM * Math.sin(psi), H_CAM + bosse, R_CAM * Math.cos(psi));
  const rc = R_LAME - 1.6;
  outCible.set(rc * Math.sin(phi), Y_PIED + H_VISEE, rc * Math.cos(phi));
}

// angle de lame continu entre deux stations (easeInOutCubic) et bosse de 0,6 m à mi-chemin ;
// k : segment courant (lames k → k + 1), te : avancée lissée sur ce segment
const PHI_C = { phi: PHI_ORBITE[0], bosse: 0, k: 0, te: 0 };
function phiContinu(p) {
  if (p <= STATIONS[0]) { PHI_C.phi = PHI_ORBITE[0]; PHI_C.bosse = 0; PHI_C.k = 0; PHI_C.te = 0; return PHI_C; }
  if (p >= STATIONS[3]) { PHI_C.phi = PHI_ORBITE[3]; PHI_C.bosse = 0; PHI_C.k = 2; PHI_C.te = 1; return PHI_C; }
  let k = 0;
  while (k < 2 && p > STATIONS[k + 1]) k++;
  const t = (p - STATIONS[k]) / (STATIONS[k + 1] - STATIONS[k]);
  const te = easeInOutCubic(t);
  PHI_C.phi = lerp(PHI_ORBITE[k], PHI_ORBITE[k + 1], te);
  PHI_C.bosse = 0.6 * Math.sin(Math.PI * t);
  PHI_C.k = k;
  PHI_C.te = te;
  return PHI_C;
}

// lune en contre-jour derrière la lame d'angle φ (vue depuis sa caméra de station)
function contreJour(phi, out) {
  const px = R_LAME * Math.sin(phi), pz = R_LAME * Math.cos(phi);
  let dx = R_CAM * Math.sin(phi + PSI) - px, dz = R_CAM * Math.cos(phi + PSI) - pz;
  const l = Math.hypot(dx, dz) || 1;
  dx /= l; dz /= l;
  return out.set(-dx * 0.78 + dz * 0.42, 0.14, -dz * 0.78 - dx * 0.42).normalize();   // soleil bas, de biais
}

// images clés PCHIP (positions et cibles), par coordonnée
function imagesCles(ps, positions, cibles) {
  const f = (liste, c) => pchip(ps, liste.map((v) => v[c]));
  return {
    px: f(positions, 0), py: f(positions, 1), pz: f(positions, 2),
    cx: f(cibles, 0), cy: f(cibles, 1), cz: f(cibles, 2),
  };
}
function evaluerCles(k, p, pos, cib) {
  pos.set(k.px(p), k.py(p), k.pz(p));
  cib.set(k.cx(p), k.cy(p), k.cz(p));
}
function tournerY(v, a) {
  const c = Math.cos(a), s = Math.sin(a);
  const x = v.x * c + v.z * s, z = -v.x * s + v.z * c;
  v.x = x; v.z = z;
  return v;
}

function indiceActif(p) {
  if (p < 0.295) return 0;
  if (p < 0.485) return 1;
  if (p < 0.675) return 2;
  return 3;
}

// ------------------------------------------------------------------ outils de géométrie

// Shape orientée (contour anti-horaire, trous horaires : biseau de trou toujours vers le vide)
function forme(contour, trous = []) {
  const c = contour.slice();
  if (THREE.ShapeUtils.isClockWise(c)) c.reverse();
  const s = new THREE.Shape(c);
  for (const t of trous) {
    const h = t.slice();
    if (!THREE.ShapeUtils.isClockWise(h)) h.reverse();
    s.holes.push(new THREE.Path(h));
  }
  return s;
}

// « stade » vertical (rectangle aux bouts arrondis), centré en x = cx, de y0 à y1
function stade(cx, y0, y1, hw, n = 8) {
  const pts = [];
  const yb = y0 + hw, yh = y1 - hw;
  for (let k = 0; k <= n; k++) { const a = Math.PI + (Math.PI * k) / n; pts.push(v2(cx + hw * Math.cos(a), yb + hw * Math.sin(a))); }
  for (let k = 0; k <= n; k++) { const a = (Math.PI * k) / n; pts.push(v2(cx + hw * Math.cos(a), yh + hw * Math.sin(a))); }
  return pts;
}

// bande de demi-largeur hw autour d'une ligne médiane (Vector2[] du bas vers le haut), bouts ronds
function bande(ligne, hw, n = 6) {
  const m = ligne.length;
  const tg = [];
  for (let k = 0; k < m; k++) {
    const a = ligne[Math.max(0, k - 1)], b = ligne[Math.min(m - 1, k + 1)];
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    tg.push([(b.x - a.x) / l, (b.y - a.y) / l]);
  }
  const pts = [];
  for (let k = 0; k < m; k++) pts.push(v2(ligne[k].x + tg[k][1] * hw, ligne[k].y - tg[k][0] * hw));   // côté droit, en montant
  const arc = (c, t, depuisDroite) => {
    const th0 = depuisDroite ? Math.atan2(-t[0], t[1]) : Math.atan2(t[0], -t[1]);
    for (let j = 1; j < n; j++) { const th = th0 + (Math.PI * j) / n; pts.push(v2(c.x + hw * Math.cos(th), c.y + hw * Math.sin(th))); }
  };
  arc(ligne[m - 1], tg[m - 1], true);
  for (let k = m - 1; k >= 0; k--) pts.push(v2(ligne[k].x - tg[k][1] * hw, ligne[k].y + tg[k][0] * hw));   // côté gauche, en descendant
  arc(ligne[0], tg[0], false);
  return pts;
}

function nonIndexee(g) { return g.index ? g.toNonIndexed() : g; }

// copie des groupes `liste` (indices de matériau) d'une géométrie NON indexée
function extraireGroupes(geo, liste) {
  const nTot = geo.attributes.position.count;
  const grs = geo.groups && geo.groups.length ? geo.groups : [{ start: 0, count: nTot, materialIndex: 0 }];
  const plages = grs.filter((g) => liste.includes(g.materialIndex | 0));
  let total = 0;
  for (const p of plages) total += Math.max(0, Math.min(p.count, nTot - p.start));
  if (total <= 0) return null;
  const out = new THREE.BufferGeometry();
  for (const nom of Object.keys(geo.attributes)) {
    const src = geo.attributes[nom];
    const it = src.itemSize;
    const arr = new Float32Array(total * it);
    let o = 0;
    for (const p of plages) {
      const c = Math.max(0, Math.min(p.count, nTot - p.start));
      for (let k = 0; k < c * it; k++) arr[o + k] = src.array[p.start * it + k];
      o += c * it;
    }
    out.setAttribute(nom, new THREE.BufferAttribute(arr, it));
  }
  return out;
}

// morceau de lame prêt à fusionner : position, normal, uv, aGamma (modifie `g` en place)
// aGamma = (balayage, hauteur normalisée, cuir : tour, cuir : 10 + longueur | −1 : acier poli)
function morceau(g, gamma, matrice, acier = false) {
  if (!g.attributes.normal) g.computeVertexNormals();
  const n = g.attributes.position.count;
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  const ga = new Float32Array(n * 4);
  if (typeof gamma === 'function') {
    const p = g.attributes.position, uv = g.attributes.uv, o = [0, 0, 0, 0];
    for (let i = 0; i < n; i++) {
      gamma(p.getX(i), p.getY(i), p.getZ(i), uv.getX(i), uv.getY(i), o);
      ga[i * 4] = o[0]; ga[i * 4 + 1] = o[1]; ga[i * 4 + 2] = o[2]; ga[i * 4 + 3] = o[3];
    }
  }
  if (acier) for (let i = 0; i < n; i++) ga[i * 4 + 3] = -1;    // flancs, biseaux : acier poli
  g.setAttribute('aGamma', new THREE.BufferAttribute(ga, 4));
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv' && k !== 'aGamma') g.deleteAttribute(k);
  g.morphAttributes = {};
  g.clearGroups();
  if (matrice) g.applyMatrix4(matrice);
  return g;
}

// géométrie de l'autel prête à fusionner : position, normal, uv, ao, aGamma
function uniformiser(geo) {
  let g = nonIndexee(geo);
  if (g === geo) g = geo.clone();
  const n = g.attributes.position.count;
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  if (!g.attributes.ao) g.setAttribute('ao', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1));
  if (!g.attributes.aGamma) g.setAttribute('aGamma', new THREE.BufferAttribute(new Float32Array(n * 4), 4));
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'ao', 'aGamma'].includes(k)) g.deleteAttribute(k);
  g.morphAttributes = {};
  g.clearGroups();
  return g;
}

// normales adoucies entre facettes proches (biseau arrondi), arêtes vives au-delà de l'angle
function lisser(geo, angleDeg) {
  const pos = geo.attributes.position, nor = geo.attributes.normal;
  if (!pos || !nor) return;
  const n = pos.count;
  const seuil = Math.cos(angleDeg * DEG);
  const cles = new Map();
  for (let i = 0; i < n; i++) {
    const k = Math.round(pos.getX(i) * 1e4) + ',' + Math.round(pos.getY(i) * 1e4) + ',' + Math.round(pos.getZ(i) * 1e4);
    let l = cles.get(k);
    if (!l) { l = []; cles.set(k, l); }
    l.push(i);
  }
  const src = Float32Array.from(nor.array);
  const out = new Float32Array(n * 3);
  for (const l of cles.values()) {
    for (const i of l) {
      let x = 0, y = 0, z = 0;
      for (const j of l) {
        const d = src[i * 3] * src[j * 3] + src[i * 3 + 1] * src[j * 3 + 1] + src[i * 3 + 2] * src[j * 3 + 2];
        if (d >= seuil) { x += src[j * 3]; y += src[j * 3 + 1]; z += src[j * 3 + 2]; }
      }
      const L = Math.hypot(x, y, z) || 1;
      out[i * 3] = x / L; out[i * 3 + 1] = y / L; out[i * 3 + 2] = z / L;
    }
  }
  geo.setAttribute('normal', new THREE.BufferAttribute(out, 3));
}

// quadrilatère et triangle orientés vers (dx, dy, dz)
function quad(arr, a, b, c, d, dx, dy, dz) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  if (nx * dx + ny * dy + nz * dz >= 0) arr.push(...a, ...b, ...c, ...a, ...c, ...d);
  else arr.push(...a, ...c, ...b, ...a, ...d, ...c);
}
function tri(arr, a, b, c, dx, dy, dz) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  if (nx * dx + ny * dy + nz * dz >= 0) arr.push(...a, ...b, ...c);
  else arr.push(...a, ...c, ...b);
}

function interpole(xs, ys, x) {
  if (x <= xs[0]) return ys[0];
  for (let k = 1; k < xs.length; k++) if (x <= xs[k]) return lerp(ys[k - 1], ys[k], (x - xs[k - 1]) / (xs[k] - xs[k - 1]));
  return ys[ys.length - 1];
}

// ------------------------------------------------------------------ falaise et mer

function geoFalaise(nz, nyParoi) {
  const cols = nz + 1, rangs = 4 + nyParoi + 1;
  const pos = new Float32Array(cols * rangs * 3);
  const ao = new Float32Array(cols * rangs);
  for (let i = 0; i < cols; i++) {
    const z = -90 + (180 * i) / nz;
    const xb = xBord(z);
    const top = hautSol(xb - 1, z, xb);
    for (let j = 0; j < rangs; j++) {
      let x, y, a;
      if (j < 4) { x = xb + LEVRE[j][0]; y = top + LEVRE[j][1]; a = 1 - 0.07 * j; }
      else {
        y = lerp(top - 1.8, Y_FOND - 1, (j - 4) / nyParoi);
        const d = paroi(y, z);
        x = xb + d;
        a = clamp(0.6 + 0.5 * (d + 0.5), 0.35, 1);
      }
      const o = j * cols + i;
      pos[o * 3] = x; pos[o * 3 + 1] = y; pos[o * 3 + 2] = z;
      ao[o] = a;
    }
  }
  const idx = [];
  for (let j = 0; j < rangs - 1; j++) {
    for (let i = 0; i < nz; i++) {
      const a = j * cols + i, b = (j + 1) * cols + i, c = j * cols + i + 1, d = (j + 1) * cols + i + 1;
      idx.push(a, c, b, c, d, b);                  // normales vers +X (la mer)
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('ao', new THREE.BufferAttribute(ao, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

// mer : grille resserrée au pied de la falaise, là où plonge le Trait (maille d0), puis étirée
// jusqu'au large (cubique) : les trois vagues restent bien échantillonnées sous la caméra qui plonge.
// axeMer : coordonnées d'un axe autour de c (nNeg cases vers le bas, nPos vers le haut)
function axeMer(c, eNeg, ePos, nNeg, nPos, d0) {
  const cote = (e, n, s) => {
    const a = clamp((d0 * n) / e, 0, 1);
    return e * (a * s + (1 - a) * s * s * s);
  };
  const out = [];
  for (let i = nNeg; i > 0; i--) out.push(c - cote(eNeg, nNeg, i / nNeg));
  out.push(c);
  for (let i = 1; i <= nPos; i++) out.push(c + cote(ePos, nPos, i / nPos));
  return out;
}
// même emprise que l'ancien plan : x de 28 à 1 428, z de −800 à 800 (18 k triangles en haute, 5 k en basse)
function geoMer(basse) {
  const d0 = basse ? 2.4 : 1.6;
  const xs = axeMer(38, 10, 1390, basse ? 4 : 6, basse ? 44 : 84, d0);
  const zs = axeMer(1, 801, 799, basse ? 26 : 50, basse ? 26 : 50, d0);
  const nx = xs.length, nz = zs.length;
  const pos = new Float32Array(nx * nz * 3), nor = new Float32Array(nx * nz * 3), uv = new Float32Array(nx * nz * 2);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      pos[k * 3] = xs[i]; pos[k * 3 + 2] = zs[j];
      nor[k * 3 + 1] = 1;
      uv[k * 2] = i / (nx - 1); uv[k * 2 + 1] = j / (nz - 1);
    }
  }
  const idx = new Uint32Array((nx - 1) * (nz - 1) * 6);
  let o = 0;
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
      idx[o++] = a; idx[o++] = c; idx[o++] = b;        // normales vers +Y
      idx[o++] = b; idx[o++] = c; idx[o++] = d;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  if (g.boundingSphere) g.boundingSphere.radius += 6;   // marge des vagues
  return g;
}

// Rubans écran (fils d'or) : un quad par segment d'une géométrie de segments (paires de sommets),
// élargi dans FX_VERT (uLargeur). Recopie aTrace et aDonnee de chaque bout.
// aAutre : l'autre bout ; aRuban : ( côté ±1, bout 0 | 1 ).
function rubans(src) {
  if (src.index) src = src.toNonIndexed();
  const pa = src.attributes.position;
  const at = src.attributes.aTrace || null, ad = src.attributes.aDonnee || null;
  const n = Math.floor(pa.count / 2);
  const pos = new Float32Array(n * 12), autre = new Float32Array(n * 12), rub = new Float32Array(n * 8);
  const tr = at ? new Float32Array(n * 4) : null, don = ad ? new Float32Array(n * 16) : null;
  const idx = new Uint32Array(n * 6);
  for (let s = 0; s < n; s++) {
    for (let c = 0; c < 4; c++) {
      const bout = c >> 1;                                   // 0, 0, 1, 1
      const moi = s * 2 + bout, lui = s * 2 + 1 - bout;
      const o = s * 4 + c;
      pos[o * 3] = pa.getX(moi); pos[o * 3 + 1] = pa.getY(moi); pos[o * 3 + 2] = pa.getZ(moi);
      autre[o * 3] = pa.getX(lui); autre[o * 3 + 1] = pa.getY(lui); autre[o * 3 + 2] = pa.getZ(lui);
      rub[o * 2] = (c & 1) ? -1 : 1;
      rub[o * 2 + 1] = bout;
      if (tr) tr[o] = at.getX(moi);
      if (don) { don[o * 4] = ad.getX(moi); don[o * 4 + 1] = ad.getY(moi); don[o * 4 + 2] = ad.getZ(moi); don[o * 4 + 3] = ad.getW(moi); }
    }
    // (A+, A−, B+) et (B+, A−, B−) : sens direct à l'écran quelle que soit l'orientation du segment
    const v = s * 4, k = s * 6;
    idx[k] = v; idx[k + 1] = v + 1; idx[k + 2] = v + 2;
    idx[k + 3] = v + 2; idx[k + 4] = v + 1; idx[k + 5] = v + 3;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aAutre', new THREE.BufferAttribute(autre, 3));
  g.setAttribute('aRuban', new THREE.BufferAttribute(rub, 2));
  if (tr) g.setAttribute('aTrace', new THREE.BufferAttribute(tr, 1));
  if (don) g.setAttribute('aDonnee', new THREE.BufferAttribute(don, 4));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  return g;
}

// ------------------------------------------------------------------ les quatre lames
// Repère local d'une lame : y vers le haut (0 = entrée dans le sol), plat dans le plan XY,
// épaisseur selon Z (+Z tourné vers la caméra de sa station). Pointe sous le sol (−1,5 m).

// I « Développement » : épée longue, gouttière creusée (trou biseauté) garnie d'or
function lameI(basse) {
  const L = L_LAME[0];
  const contour = [
    v2(0, -1.5), v2(0.16, -1.25), v2(0.27, -0.85), v2(0.35, -0.3), v2(0.40, 3.0), v2(0.45, L + 0.02),
    v2(-0.45, L + 0.02), v2(-0.40, 3.0), v2(-0.35, -0.3), v2(-0.27, -0.85), v2(-0.16, -1.25),
  ];
  const trou = stade(0, G_BAS - 0.16, G_HAUT + 0.16, 0.24, basse ? 5 : 8);
  const corps = new THREE.ExtrudeGeometry(forme(contour, [trou]), {
    depth: 0.12, bevelEnabled: true, bevelThickness: 0.10, bevelSize: 0.16, bevelSegments: 2, curveSegments: 4, steps: 1,
  });
  corps.translate(0, 0, -0.06);
  const or = new THREE.ExtrudeGeometry(forme(stade(0, G_BAS, G_HAUT, 0.079, basse ? 5 : 8)), { depth: 0.15, bevelEnabled: false, steps: 1 });
  or.translate(0, 0, -0.075);
  const garde = new RoundedBoxGeometry(2.6, 0.28, 0.34, 2, 0.05);
  garde.translate(0, L + 0.14, 0);
  const fusee = new THREE.CylinderGeometry(0.13, 0.13, 1.6, basse ? 12 : 20, 1);
  fusee.translate(0, L + 0.28 + 0.8, 0);
  const pom = new THREE.CylinderGeometry(0.45, 0.45, 0.16, basse ? 24 : 40, 1);
  pom.rotateX(Math.PI / 2);
  pom.translate(0, L + 0.28 + 1.6 + 0.4, 0);
  return {
    L, corps, or, lisse: true,
    pieces: [
      { geo: garde, mat: 0 },
      { geo: fusee, mat: 0, cuir: 1.6 },
      { geo: pom, groupes: [[0, 1], [1, 0], [2, 0]] },     // tranche en acier poli, faces noircies
    ],
    orBas: G_BAS, orHaut: G_HAUT,
    orSommet: new THREE.Vector3(0, G_HAUT, 0.12),
    orCentre: new THREE.Vector3(0, (G_BAS + G_HAUT) / 2, 0),
    pommeau: new THREE.Vector3(0, L + 2.28 + 0.4, 0),
  };
}

// II « Vidéo & motion » : sabre courbe (dos de 7 m, flèche 0,9 m), contre-tranchant, coquille
function lameII(basse) {
  const L = L_LAME[1];
  const R = (L * L / 4 + 0.81) / 1.8;
  const cx = R - 0.9, cy = L / 2;
  const dos = (y) => v2(cx - Math.sqrt(Math.max(0, R * R - (y - cy) * (y - cy))), y);
  const radial = (p) => { const dx = p.x - cx, dy = p.y - cy, l = Math.hypot(dx, dy) || 1; return v2(dx / l, dy / l); };
  const largeur = (y) => (y >= 0 ? lerp(0.5, 0.75, y / L) : lerp(0.16, 0.5, (y + 1.2) / 1.2));
  const coupe = (y) => 0.08 * smoothstep(L / 3, 0, y);    // contre-tranchant sur le dernier tiers
  const N = basse ? 16 : 26;
  const dosPts = [], tranchant = [];
  for (let k = 0; k <= N; k++) {
    const y = lerp(L + 0.02, -1.2, k / N);
    const d = dos(y), r = radial(d), c = coupe(y), w = largeur(y);
    dosPts.push(v2(d.x + r.x * c, d.y + r.y * c));
    tranchant.push(v2(d.x + r.x * w, d.y + r.y * w));
  }
  const dp = dos(-1.5), rp = radial(dp);
  const contour = dosPts.concat([v2(dp.x + rp.x * 0.1, dp.y + rp.y * 0.1)], tranchant.slice().reverse());
  // gouttière courbe, parallèle au dos
  const ligne = [];
  const nL = basse ? 12 : 20;
  for (let k = 0; k <= nL; k++) {
    const y = lerp(0.9, 6.0, k / nL);
    const d = dos(y), r = radial(d), o = Math.max(0.25, coupe(y) + 0.22);
    ligne.push(v2(d.x + r.x * o, d.y + r.y * o));
  }
  const corps = new THREE.ExtrudeGeometry(forme(contour, [bande(ligne, 0.16, 6)]), {
    depth: 0.10, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.10, bevelSegments: 2, curveSegments: 1, steps: 1,
  });
  corps.translate(0, 0, -0.05);
  const or = new THREE.ExtrudeGeometry(forme(bande(ligne, 0.0595, 6)), { depth: 0.12, bevelEnabled: false, steps: 1 });
  or.translate(0, 0, -0.06);
  // garde en coquille, fusée, pommeau : dans l'axe de la tangente du dos, en haut
  const dTop = dos(L), rTop = radial(dTop);
  const mil = v2(dTop.x + rTop.x * largeur(L) / 2, dTop.y + rTop.y * largeur(L) / 2);
  let tx = rTop.y, ty = -rTop.x;
  if (ty < 0) { tx = -tx; ty = -ty; }
  const aGarde = Math.atan2(-tx, ty);
  const coquille = new THREE.SphereGeometry(0.62, basse ? 18 : 28, basse ? 6 : 10, 0, DEUX_PI, Math.PI * 0.55, Math.PI * 0.45);
  coquille.scale(1, 0.38, 1);
  coquille.translate(0, 0.62 * 0.38 - 0.02, 0);
  const collier = new THREE.CylinderGeometry(0.17, 0.2, 0.16, basse ? 12 : 20);
  collier.translate(0, 0.12, 0);
  const fusee = new THREE.CylinderGeometry(0.11, 0.12, 1.3, basse ? 12 : 18);
  fusee.translate(0, 0.2 + 0.65, 0);
  const pom = new THREE.SphereGeometry(0.17, basse ? 12 : 20, basse ? 8 : 14);
  pom.translate(0, 1.5 + 0.12, 0);
  const versGarde = (g) => { g.rotateZ(aGarde); g.translate(mil.x, mil.y, 0); return g; };
  [coquille, collier, fusee, pom].forEach(versGarde);
  const ptGarde = (y) => new THREE.Vector3(0, y, 0).applyAxisAngle(AXE_Z, aGarde).add(new THREE.Vector3(mil.x, mil.y, 0));
  const pommeau = ptGarde(1.62), pivot = ptGarde(0.85);
  // tout le sabre pivote dans son plan autour de son entrée dans le sol
  const a = 14 * DEG;
  [corps, or, coquille, collier, fusee, pom].forEach((g) => g.rotateZ(a));
  pommeau.applyAxisAngle(AXE_Z, a);
  pivot.applyAxisAngle(AXE_Z, a);
  const sommet = new THREE.Vector3(ligne[nL].x, ligne[nL].y, 0.1).applyAxisAngle(AXE_Z, a);
  const centre = new THREE.Vector3(ligne[nL >> 1].x, ligne[nL >> 1].y, 0).applyAxisAngle(AXE_Z, a);
  // points de visée (caméra, spot) : milieu de la largeur du sabre, qui est déporté de son pied
  const milieuA = (y) => {
    const d = dos(y), r = radial(d), o = (coupe(y) + largeur(y)) / 2;
    return new THREE.Vector3(d.x + r.x * o, d.y + r.y * o, 0).applyAxisAngle(AXE_Z, a);
  };
  const visee = milieuA(H_VISEE / Math.cos(a) + 0.25);
  const milieu = milieuA(3.8 / Math.cos(a) + 0.2);
  or.computeBoundingBox();
  return {
    L, corps, or, lisse: true,
    pieces: [
      { geo: coquille, mat: 1 },
      { geo: collier, mat: 0 },
      { geo: fusee, mat: 0, cuir: 1.3 },
      { geo: pom, mat: 0 },
    ],
    orBas: or.boundingBox.min.y, orHaut: or.boundingBox.max.y,
    orSommet: sommet, orCentre: centre, pommeau, pivot, visee, milieu,
  };
}

// III « 3D » : épée large à facettes (7,8 × 1,3 m), balayage filaire
function lameIII(basse) {
  const L = L_LAME[2];
  const contour = [
    v2(0, -1.5), v2(0.3, -1.0), v2(0.5, -0.25), v2(0.52, 2.5), v2(0.55, L + 0.02),
    v2(-0.55, L + 0.02), v2(-0.52, 2.5), v2(-0.5, -0.25), v2(-0.3, -1.0),
  ];
  const trou = stade(0, G_BAS - 0.1, G_HAUT + 0.1, 0.18, 3);
  const corps = new THREE.ExtrudeGeometry(forme(contour, [trou]), {
    depth: 0.10, bevelEnabled: true, bevelThickness: 0.14, bevelSize: 0.10, bevelSegments: 1, curveSegments: 1, steps: 1,
  });
  corps.translate(0, 0, -0.05);
  const or = new THREE.ExtrudeGeometry(forme(stade(0, G_BAS, G_HAUT, 0.079, 3)), { depth: 0.16, bevelEnabled: false, steps: 1 });
  or.translate(0, 0, -0.08);
  const garde = new RoundedBoxGeometry(2.9, 0.34, 0.46, 2, 0.06);
  garde.translate(0, L + 0.17, 0);
  const fusee = new THREE.CylinderGeometry(0.15, 0.15, 1.5, basse ? 12 : 18);
  fusee.translate(0, L + 0.34 + 0.75, 0);
  const pom = new THREE.OctahedronGeometry(0.42, 0);
  pom.scale(1, 1.35, 0.6);
  pom.translate(0, L + 0.34 + 1.5 + 0.5, 0);
  return {
    L, corps, or, lisse: false,
    pieces: [
      { geo: garde, mat: 0 },
      { geo: fusee, mat: 0, cuir: 1.5 },
      { geo: pom, mat: 1 },
    ],
    orBas: G_BAS, orHaut: G_HAUT,
    orSommet: new THREE.Vector3(0, G_HAUT, 0.12),
    orCentre: new THREE.Vector3(0, (G_BAS + G_HAUT) / 2, 0),
    pommeau: new THREE.Vector3(0, L + 2.34 + 0.5, 0),
  };
}

// IV « Design » : rapière (8 m, 0,22 m, section losange à petit biseau), garde à anneaux
function lameIV(basse) {
  const L = L_LAME[3];
  const ys = [-1.0, -0.4, 2.0, 5.0, L + 0.02];
  const ws = [0.07, 0.085, 0.095, 0.105, 0.11];
  const es = [0.032, 0.036, 0.04, 0.043, 0.045];
  const sec = (w, e) => [[-w, 0], [-0.62 * w, 0.5 * e], [0, e], [0.62 * w, 0.5 * e], [w, 0], [0.62 * w, -0.5 * e], [0, -e], [-0.62 * w, -0.5 * e]];
  const BISEAU = [true, false, false, true, true, false, false, true];
  const f = [], b = [];
  for (let r = 0; r < ys.length - 1; r++) {
    const A = sec(ws[r], es[r]), B = sec(ws[r + 1], es[r + 1]);
    for (let k = 0; k < 8; k++) {
      const k2 = (k + 1) % 8;
      const p0 = [A[k][0], ys[r], A[k][1]], p1 = [A[k2][0], ys[r], A[k2][1]];
      const p2 = [B[k2][0], ys[r + 1], B[k2][1]], p3 = [B[k][0], ys[r + 1], B[k][1]];
      quad(BISEAU[k] ? b : f, p0, p1, p2, p3, (A[k][0] + A[k2][0]) / 2, 0, (A[k][1] + A[k2][1]) / 2);
    }
  }
  const corps = new THREE.BufferGeometry();
  const tout = new Float32Array(f.length + b.length);
  tout.set(f, 0);
  tout.set(b, f.length);
  corps.setAttribute('position', new THREE.BufferAttribute(tout, 3));
  corps.computeVertexNormals();                    // non indexée : facettes nettes
  const nv = tout.length / 3;
  const uv = new Float32Array(nv * 2);
  for (let k = 0; k < nv; k++) { uv[k * 2] = tout[k * 3]; uv[k * 2 + 1] = tout[k * 3 + 1]; }
  corps.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  corps.addGroup(0, f.length / 3, 0);
  corps.addGroup(f.length / 3, b.length / 3, 1);
  // gouttière : fil d'or en relief sur les deux arêtes médianes
  const nerv = [];
  const rangs = [G_BAS, 2.0, 5.0, G_HAUT];
  const ez = (y) => interpole(ys, es, y);
  for (const s of [1, -1]) {
    for (let r = 0; r < rangs.length - 1; r++) {
      const y0 = rangs[r], y1 = rangs[r + 1], e0 = ez(y0), e1 = ez(y1);
      const A0 = [-0.024, y0, s * (e0 - 0.004)], T0 = [0, y0, s * (e0 + 0.011)], B0 = [0.024, y0, s * (e0 - 0.004)];
      const A1 = [-0.024, y1, s * (e1 - 0.004)], T1 = [0, y1, s * (e1 + 0.011)], B1 = [0.024, y1, s * (e1 - 0.004)];
      quad(nerv, A0, T0, T1, A1, -0.4, 0, s);
      quad(nerv, T0, B0, B1, T1, 0.4, 0, s);
    }
    const e0 = ez(G_BAS), e1 = ez(G_HAUT);
    tri(nerv, [-0.024, G_BAS, s * (e0 - 0.004)], [0, G_BAS, s * (e0 + 0.011)], [0.024, G_BAS, s * (e0 - 0.004)], 0, -1, 0);
    tri(nerv, [-0.024, G_HAUT, s * (e1 - 0.004)], [0, G_HAUT, s * (e1 + 0.011)], [0.024, G_HAUT, s * (e1 - 0.004)], 0, 1, 0);
  }
  const or = new THREE.BufferGeometry();
  or.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nerv), 3));
  or.computeVertexNormals();
  const nOr = nerv.length / 3, uvOr = new Float32Array(nOr * 2);   // uv (micro-rayures de l'or poli)
  for (let k = 0; k < nOr; k++) { uvOr[k * 2] = nerv[k * 3] * 4 + nerv[k * 3 + 2]; uvOr[k * 2 + 1] = nerv[k * 3 + 1] * 0.5; }
  or.setAttribute('uv', new THREE.BufferAttribute(uvOr, 2));
  // garde : quillons en S, branche de garde, deux pas-d'âne, contre-garde (5 tubes de Bézier)
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const yg = L + 0.1;
  const courbes = [
    [V(-1.15, yg + 0.32, 0.02), V(-0.45, yg - 0.24, 0), V(0.45, yg + 0.28, 0), V(1.15, yg - 0.28, -0.02)],
    [V(0, yg + 0.02, 0.02), V(0.04, yg + 0.15, 0.8), V(0.04, yg + 1.35, 0.8), V(0, yg + 1.4, 0.14)],
    [V(-0.05, yg - 0.02, 0.03), V(-0.6, yg - 0.38, 0.5), V(0.6, yg - 0.38, 0.5), V(0.05, yg - 0.02, 0.03)],
    [V(-0.05, yg - 0.02, -0.03), V(-0.6, yg - 0.38, -0.5), V(0.6, yg - 0.38, -0.5), V(0.05, yg - 0.02, -0.03)],
    [V(-0.06, yg + 0.04, 0), V(-0.9, yg + 0.35, 0.4), V(-0.9, yg + 0.9, -0.35), V(-0.08, yg + 1.05, 0)],
  ];
  const pieces = courbes.map((c) => ({
    geo: new THREE.TubeGeometry(new THREE.CubicBezierCurve3(c[0], c[1], c[2], c[3]), basse ? 20 : 44, 0.05, basse ? 5 : 8, false),
    mat: 1,
  }));
  for (const sgn of [-1, 1]) {
    const bout = new THREE.SphereGeometry(0.085, basse ? 8 : 12, basse ? 6 : 8);
    bout.translate(sgn * 1.15, sgn < 0 ? yg + 0.32 : yg - 0.28, sgn * -0.02);
    pieces.push({ geo: bout, mat: 0 });
  }
  const bloc = new RoundedBoxGeometry(0.28, 0.2, 0.16, 1, 0.03);
  bloc.translate(0, yg, 0);
  const fusee = new THREE.CylinderGeometry(0.07, 0.075, 1.15, basse ? 10 : 16);
  fusee.translate(0, yg + 0.1 + 0.575, 0);
  const pom = new THREE.SphereGeometry(0.16, basse ? 12 : 20, basse ? 8 : 14);
  pom.translate(0, yg + 0.1 + 1.15 + 0.13, 0);
  pieces.push({ geo: bloc, mat: 0 }, { geo: fusee, mat: 0, cuir: 1.15 }, { geo: pom, mat: 1 });
  return {
    L, corps, or, lisse: false, pieces,
    orBas: G_BAS, orHaut: G_HAUT,
    orSommet: new THREE.Vector3(0, G_HAUT, 0.06),
    orCentre: new THREE.Vector3(0, (G_BAS + G_HAUT) / 2, 0.05),
    pommeau: new THREE.Vector3(0, yg + 1.38, 0),
  };
}

// ------------------------------------------------------------------ shaders maison (Γ)

// Gravure des lames : balayage de la lame III (faces jetées au-dessus de uScan), section
// incandescente du métal coupé, ligne de balayage blanc-or, cuir en spirale sur les fusées,
// liseré de contre-jour (la lune derrière la lame active : le moteur fixe la lumière de lune
// à l'activation, le liseré suit donc la caméra dans le shader, par uContreJour).
// Un seul matériau (metalNoirci gravé) pour les faces ET les tranchants : aGamma.w = −1 marque
// l'acier poli (couleur #C9CED6, rugosité 0,12, sans gravure). Un programme, un appel de dessin.
// Tour 2 (lot gamma) : la lame III n'est plus évidée au-dessus du balayage (il n'en restait qu'un
// contour filaire d'or, lu comme le fil de fer d'une sélection) : au-dessus de la ligne, la lame
// reste pleine, en ébauche (acier brut lisse, sans gravure : le modèle avant la matière) ; en
// dessous, le métal noirci gravé et l'or. uBrut (0..1) éteint l'ébauche hors de la station III.
function injecterLames(sh, u) {
  sh.uniforms.uScan = u.uScan;
  sh.uniforms.uBrut = u.uBrut;
  sh.uniforms.uBrutCouleur = u.uBrutCouleur;
  sh.uniforms.uBrutMat = u.uBrutMat;
  sh.uniforms.uScanCouleur = u.uScanCouleur;
  sh.uniforms.uContreJour = u.uContreJour;
  sh.uniforms.uRimCouleur = u.uRimCouleur;
  sh.uniforms.uRimFaces = u.uRimFaces;
  sh.uniforms.uRimAcier = u.uRimAcier;
  sh.uniforms.uAcier = u.uAcier;
  sh.uniforms.uPicSpec = u.uPicSpec || { value: 1.2 };
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec4 aGamma;\nvarying vec4 vGamma;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvGamma = aGamma;');
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec4 vGamma;\nuniform float uScan;\nuniform float uBrut;\nuniform vec3 uBrutCouleur;\nuniform vec2 uBrutMat;\nuniform vec3 uScanCouleur;\nuniform vec3 uContreJour;\nuniform vec3 uRimCouleur;\nuniform float uRimFaces;\nuniform float uRimAcier;\nuniform vec3 uAcier;\nuniform float uPicSpec;')
    .replace('#include <clipping_planes_fragment>', [
      '#include <clipping_planes_fragment>',
      '\tfloat gamSection = ( vGamma.x > 0.5 && ! gl_FrontFacing ) ? 1.0 : 0.0;',
      '\tfloat gamCuir = step( 5.0, vGamma.w );',
      '\tfloat gamAcier = 1.0 - step( -0.5, vGamma.w );',
      '\t// ébauche : faces seulement, les biseaux d\'acier poli (arêtes modelées) restent',
      '\tfloat gamBrut = ( vGamma.x > 0.5 && vGamma.y > uScan ) ? uBrut * ( 1.0 - gamAcier ) : 0.0;',
    ].join('\n'))
    .replace('#include <color_fragment>', [
      '#include <color_fragment>',
      '\tdiffuseColor.rgb = mix( diffuseColor.rgb, uAcier, gamAcier );',
      '\tgGravLoc *= 1.0 - gamAcier;',
      '\tif ( gamCuir > 0.5 ) {',
      '\t\tfloat gamSp = fract( vGamma.z + ( vGamma.w - 10.0 ) * 4.5 );',
      '\t\tdiffuseColor.rgb = vec3( 0.055, 0.058, 0.066 ) * ( 0.55 + 0.45 * smoothstep( 0.0, 0.16, gamSp ) * ( 1.0 - smoothstep( 0.8, 1.0, gamSp ) ) );',
      '\t}',
      '\tdiffuseColor.rgb *= 1.0 - gamSection;',
      '\tdiffuseColor.rgb = mix( diffuseColor.rgb, uBrutCouleur, gamBrut );',
      '\tgGravLoc *= 1.0 - gamBrut;',
    ].join('\n'))
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n\troughnessFactor = mix( mix( mix( roughnessFactor, 0.6, gamCuir ), 0.12, gamAcier ), uBrutMat.x, gamBrut );')
    // Finitions : reflets DIRECTS des lumières ponctuelles (or[0] de l'autel, or[1], spot) plafonnés
    // sous le seuil du bloom (1,35 en HDR linéaire), teinte gardée. Sur l'acier poli (rugosité 0,12),
    // le pic spéculaire d'une lampe ne baisse pas avec son intensité : or[0] faisait deux points
    // orange cramés au pied des biseaux de la lame I, or[1] une traînée sous la garde. Les reflets
    // de l'env map (joaillier) et le liseré de contre-jour ne sont pas touchés.
    .replace('#include <lights_fragment_end>', [
      '#include <lights_fragment_end>',
      '\t{',
      '\t\tfloat gamPic = max( max( reflectedLight.directSpecular.r, reflectedLight.directSpecular.g ), reflectedLight.directSpecular.b );',
      '\t\treflectedLight.directSpecular *= min( 1.0, uPicSpec / max( gamPic, 1e-4 ) );',
      '\t\t#ifdef USE_CLEARCOAT',
      '\t\t\tfloat gamPicV = max( max( clearcoatSpecularDirect.r, clearcoatSpecularDirect.g ), clearcoatSpecularDirect.b );',
      '\t\t\tclearcoatSpecularDirect *= min( 1.0, uPicSpec / max( gamPicV, 1e-4 ) );',
      '\t\t#endif',
      '\t}',
    ].join('\n'))
    .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n\tmetalnessFactor = mix( metalnessFactor, 0.12, gamCuir ) * ( 1.0 - gamSection ) * ( 1.0 - uBrutMat.y * gamBrut );')
    .replace('#include <emissivemap_fragment>', [
      '#include <emissivemap_fragment>',
      '\t{',
      '\t\t// ligne de balayage : fil d\'or sous l\'ébauche (tour 2 : 2,0 → 1,1, elle tournait au blanc cramé)',
      '\t\tfloat gamL = max( 0.003, fwidth( vGamma.y ) * 1.5 );',
      '\t\tfloat gamLigne = vGamma.x * uBrut * ( 1.0 - smoothstep( gamL, gamL * 2.0 + 0.004, uScan - vGamma.y ) ) * step( vGamma.y, uScan );',
      '\t\ttotalEmissiveRadiance += uScanCouleur * ( 1.1 * gamLigne + 0.9 * gamSection );',
      '\t}',
      '\t{',
      '\t\t// contre-jour : Fresnel x lumiere derriere la lame (vue) x cote tourne vers la lune',
      '\t\tvec3 gamV = normalize( vViewPosition );',
      '\t\tvec3 gamLc = normalize( ( viewMatrix * vec4( uContreJour, 0.0 ) ).xyz );',
      '\t\tfloat gamFr = pow( 1.0 - clamp( dot( normal, gamV ), 0.0, 1.0 ), 3.0 );',
      '\t\tfloat gamDos = smoothstep( -0.15, 0.65, - dot( gamLc, gamV ) );',
      '\t\tfloat gamCote = clamp( dot( normal, gamLc ) * 0.6 + 0.55, 0.0, 1.0 );',
      '\t\tfloat gamRim = mix( uRimFaces, uRimAcier, gamAcier );',
      '\t\ttotalEmissiveRadiance += uRimCouleur * ( gamRim * gamFr * gamDos * gamCote * ( 1.0 - gamSection ) * ( 1.0 - 0.7 * gamCuir ) );',
      '\t}',
    ].join('\n'));
}

// Effets « fil d'or » : 0 arêtes de la lame III, 1 sommets de la lame III (modes 0 et 1 sans
// emploi depuis le tour 2 : la lame III n'a plus de filaire), 2 tracés de construction de la
// lame IV, 3 braises-glyphes de la lame I.
// Arêtes et tracés sont des rubans écran (uLargeur > 0, en px CSS) : largeur constante,
// bords anticrénelés, aucun scintillement sans MSAA (WebGL ignore linewidth).
const FX_VERT = /* glsl */`
#include <common>
#include <fog_pars_vertex>
uniform float uMode;
uniform float uTemps;
uniform float uProjEchelle;
uniform float uTaille;
uniform float uLargeur;
uniform float uDpr;
uniform vec2 uResolution;
attribute float aTrace;
attribute vec4 aDonnee;
attribute vec3 aAutre;
attribute vec2 aRuban;
varying float vTrace;
varying vec4 vDonnee;
varying float vH;
varying float vRot;
varying float vVie;
varying vec2 vRuban;
void main() {
	vec3 p = position;
	vTrace = aTrace;
	vDonnee = aDonnee;
	vH = position.y;
	vRot = 0.0;
	vVie = 1.0;
	vRuban = vec2( 0.0, 1.0 );
	float taille = uTaille;
	if ( uMode > 2.5 ) {
		// braise : position = ( rayon, 0, angle ) ; aDonnee = ( u0, v0, phase, taille )
		float ph = aDonnee.z;
		float sens = fract( ph * 3.7 ) > 0.5 ? 1.0 : -1.0;
		float ang = position.z + sens * uTemps * ( 0.10 + 0.12 * fract( ph * 7.13 ) );
		float cyc = fract( uTemps * ( 0.025 + 0.03 * fract( ph * 5.1 ) ) + ph );
		float r = position.x * ( 1.0 + 0.08 * sin( uTemps * 0.5 + ph * 12.0 ) );
		p = vec3( sin( ang ) * r, mix( 5.6, 8.4, cyc ) + 0.12 * sin( uTemps * 0.7 + ph * 6.2832 ), cos( ang ) * r );
		vVie = smoothstep( 0.0, 0.12, cyc ) * ( 1.0 - smoothstep( 0.8, 1.0, cyc ) );
		vRot = uTemps * ( 0.3 + 0.5 * fract( ph * 9.7 ) ) * sens + ph * 6.2832;
		taille *= aDonnee.w;
	}
	vec4 mvPosition = modelViewMatrix * vec4( p, 1.0 );
	if ( uLargeur > 0.0 ) {
		// ruban : segment coupé au plan proche, puis élargi perpendiculairement à sa projection
		vec4 mvB = modelViewMatrix * vec4( aAutre, 1.0 );
		if ( mvPosition.z > -0.05 && mvB.z > -0.05 ) {
			gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 );      // entièrement derrière la caméra : jeté
			return;
		}
		if ( mvPosition.z > -0.05 ) mvPosition = mix( mvPosition, mvB, ( mvPosition.z + 0.05 ) / ( mvPosition.z - mvB.z ) );
		else if ( mvB.z > -0.05 ) mvB = mix( mvB, mvPosition, ( mvB.z + 0.05 ) / ( mvB.z - mvPosition.z ) );
		vec4 cA = projectionMatrix * mvPosition;
		vec4 cB = projectionMatrix * mvB;
		vec2 res = max( uResolution, vec2( 1.0 ) );
		// direction écran toujours de A (bout 0) vers B (bout 1) : les deux bouts s'écartent du même côté
		vec2 d = ( cB.xy / cB.w - cA.xy / cA.w ) * res * ( aRuban.y > 0.5 ? -1.0 : 1.0 );
		float l = length( d );
		d = l > 1e-4 ? d / l : vec2( 1.0, 0.0 );
		float demi = 0.5 * max( uLargeur * uDpr, 1.0 ) + 1.0;     // + 1 px pour l'anticrénelage
		cA.xy += vec2( - d.y, d.x ) * ( aRuban.x * demi * 2.0 / res ) * cA.w;
		gl_Position = cA;
		// distance au fil en px (× w : interpolée linéairement à l'écran, voir FX_FRAG)
		vRuban = vec2( aRuban.x * demi * cA.w, cA.w );
	} else {
		gl_Position = projectionMatrix * mvPosition;
	}
	float prof = max( - mvPosition.z, 0.1 );
	gl_PointSize = uMode > 2.5 ? clamp( taille * uProjEchelle / prof, 1.5, 80.0 ) : clamp( taille * uProjEchelle / prof, 1.5, 6.0 );
	#include <fog_vertex>
}
`;

const FX_FRAG = /* glsl */`
#include <common>
#include <fog_pars_fragment>
uniform float uMode;
uniform float uTemps;
uniform float uScan;
uniform float uHauteurLame;
uniform float uTrace;
uniform float uFlash;
uniform vec3 uCouleur;
uniform vec3 uCouleurTete;
uniform float uOpacite;
uniform float uActif;
uniform sampler2D uAtlas;
uniform vec2 uCellule;
uniform float uLargeur;
uniform float uDpr;
varying float vTrace;
varying vec4 vDonnee;
varying float vH;
varying float vRot;
varying float vVie;
varying vec2 vRuban;
void main() {
	vec3 col = uCouleur;
	float a = uOpacite;
	if ( uLargeur > 0.0 ) {
		// ruban : couverture anticrénelée (vRuban.x / vRuban.y = distance au fil en px)
		float lp = uLargeur * uDpr;
		float dist = abs( vRuban.x ) / max( vRuban.y, 1e-4 );
		a *= clamp( 0.5 * max( lp, 1.0 ) + 0.5 - dist, 0.0, 1.0 ) * min( lp, 1.0 );
	}
	if ( uMode < 1.5 ) {
		// aretes et sommets : seulement au-dessus de la limite du balayage
		float lim = uScan * uHauteurLame;
		if ( vH < lim ) discard;
		float pres = 1.0 - smoothstep( 0.0, 0.5, vH - lim );
		// pres de la limite : 1 + 2 (fils additifs superposes : blanc crame) ramene a 1 + 1, puis
		// 1 + 0,3 au tour 2 (les fils viraient au blanc pres de la coupe : un fil de fer de selection)
		col *= 1.0 + 0.3 * pres + 0.8 * uFlash;
		if ( uMode > 0.5 ) {
			float d = length( gl_PointCoord - 0.5 );
			if ( d > 0.5 ) discard;
			a *= 1.0 - smoothstep( 0.2, 0.5, d );
		}
	} else if ( uMode < 2.5 ) {
		// traces : se dessinent selon uTrace, chaque courbe avec son retard (vDonnee.x)
		float pr = clamp( uTrace * ( 1.0 + vDonnee.x ) - vDonnee.x, 0.0, 1.0 );
		if ( pr <= 0.0 || vTrace > pr ) discard;
		float tete = exp( - pow( ( pr - vTrace ) * 24.0, 2.0 ) ) * ( 1.0 - step( 0.999, pr ) );
		col = mix( col, uCouleurTete, tete ) * ( 1.0 + uFlash );
		a *= 0.55 + 2.0 * tete;
	} else {
		// glyphe de l'atlas, qui tourne lentement
		vec2 q = gl_PointCoord - 0.5;
		float cs = cos( vRot ), sn = sin( vRot );
		q = vec2( cs * q.x - sn * q.y, sn * q.x + cs * q.y );
		if ( abs( q.x ) > 0.5 || abs( q.y ) > 0.5 ) discard;
		vec2 uvA = vec2( vDonnee.x + ( q.x + 0.5 ) * uCellule.x, vDonnee.y + ( 0.5 - q.y ) * uCellule.y );
		vec4 tx = texture2D( uAtlas, uvA );
		col *= tx.rgb * ( 1.0 + 1.2 * uActif );
		a *= tx.a * vVie * ( 0.7 + 0.3 * sin( uTemps * 2.6 + vDonnee.z * 40.0 ) ) * ( 0.55 + 0.45 * uActif );
	}
	#ifdef USE_FOG
		#ifdef FOG_EXP2
			float gamBrume = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
		#else
			float gamBrume = smoothstep( fogNear, fogFar, vFogDepth );
		#endif
		a *= 1.0 - gamBrume;    // additif : s'eteint dans la brume au lieu de virer au gris
	#endif
	if ( a < 0.002 ) discard;
	gl_FragColor = vec4( col, a );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}
`;

// Copies fantômes de la lame II (InstancedMesh additif, liseré de Fresnel argent)
const FANTOME_VERT = /* glsl */`
#include <common>
#include <fog_pars_vertex>
attribute float aOpacite;
varying float vOpacite;
varying vec3 vNormaleV;
varying vec3 vVue;
varying float vH;
void main() {
	vOpacite = aOpacite;
	vec4 lp = vec4( position, 1.0 );
	vec3 n = normal;
	#ifdef USE_INSTANCING
		lp = instanceMatrix * lp;
		n = mat3( instanceMatrix ) * n;
	#endif
	vH = lp.y;
	vec4 mvPosition = modelViewMatrix * lp;
	vNormaleV = normalize( normalMatrix * n + vec3( 0.0, 0.0, 1e-6 ) );
	vVue = - mvPosition.xyz;
	gl_Position = projectionMatrix * mvPosition;
	#include <fog_vertex>
}
`;

const FANTOME_FRAG = /* glsl */`
#include <common>
#include <fog_pars_fragment>
uniform vec3 uCouleur;
uniform float uGain;
uniform float uFlash;
uniform float uBas;
varying float vOpacite;
varying vec3 vNormaleV;
varying vec3 vVue;
varying float vH;
void main() {
	vec3 N = normalize( vNormaleV );
	vec3 V = normalize( vVue + vec3( 0.0, 0.0, 1e-6 ) );
	float fr = pow( clamp( 1.0 - abs( dot( N, V ) ), 0.0, 1.0 ), 2.0 );
	// tour 2 : l'éventail s'efface sous uBas (m, repère de la lame) : il reste près de la garde
	float a = vOpacite * uGain * ( 0.5 + 1.1 * fr ) * smoothstep( uBas, uBas + 1.6, vH ) * ( 1.0 + 1.2 * uFlash );
	#ifdef USE_FOG
		#ifdef FOG_EXP2
			float gamBrume = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
		#else
			float gamBrume = smoothstep( fogNear, fogFar, vFogDepth );
		#endif
		a *= 1.0 - gamBrume;
	#endif
	if ( a < 0.001 ) discard;
	gl_FragColor = vec4( uCouleur, a );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}
`;

// Douze épées de l'horizon en UN appel de dessin (même rendu que silhouettes.carte, modeG 0)
const EPEES_VERT = /* glsl */`
uniform vec3 uFlashDir;
attribute vec3 aBase;
attribute vec3 aCarte;
varying vec2 vUv;
varying vec2 vFlash2;
void main() {
	vUv = uv;
	vec3 base = ( modelMatrix * vec4( aBase, 1.0 ) ).xyz;
	vec3 haut = vec3( 0.0, 1.0, 0.0 );
	vec3 v = cameraPosition - base;
	v.y = 0.0;
	float l = length( v );
	vec3 f = l > 1e-4 ? v / l : vec3( 0.0, 0.0, 1.0 );
	vec3 droite = vec3( f.z, 0.0, - f.x );
	float ci = cos( aCarte.z ), si = sin( aCarte.z );
	vec2 p = vec2( position.x * aCarte.x, position.y * aCarte.y );
	vec2 q = vec2( ci * p.x - si * p.y, si * p.x + ci * p.y );
	vec3 w = base + droite * q.x + haut * q.y;
	vFlash2 = vec2( dot( uFlashDir, droite ), dot( uFlashDir, haut ) );
	gl_Position = projectionMatrix * viewMatrix * vec4( w, 1.0 );
}
`;

const EPEES_FRAG = /* glsl */`
uniform sampler2D uCarte;
uniform vec2 uTexel;
uniform float uOpaciteRepos;
uniform float uFlash;
uniform float uFlashLent;
uniform vec3 uEncre;
uniform vec3 uLisere;
uniform float uPied;
varying vec2 vUv;
varying vec2 vFlash2;
void main() {
	vec4 t = texture2D( uCarte, vUv );
	float m = t.r;
	vec2 d = uTexel * 1.5;
	float gx = texture2D( uCarte, vUv + vec2( d.x, 0.0 ) ).r - texture2D( uCarte, vUv - vec2( d.x, 0.0 ) ).r;
	float gy = texture2D( uCarte, vUv + vec2( 0.0, d.y ) ).r - texture2D( uCarte, vUv - vec2( 0.0, d.y ) ).r;
	vec2 g = vec2( gx, gy );
	float lg = length( g );
	float bord = smoothstep( 0.08, 0.6, lg );
	vec2 dehors = lg > 1e-4 ? - g / lg : vec2( 0.0 );
	vec2 fd = length( vFlash2 ) > 1e-3 ? normalize( vFlash2 ) : vec2( 0.0, 1.0 );
	float cote = 0.4 + 0.6 * max( dot( dehors, fd ), 0.0 );
	float brume = mix( 0.3, 1.0, smoothstep( 0.0, max( uPied, 1e-3 ), vUv.y ) );
	float a = m * ( uOpaciteRepos + 0.88 * uFlashLent ) * brume;
	vec3 col = uEncre;
	float lis = bord * cote * uFlash;
	col += uLisere * lis * 1.6;
	a = max( a, lis * 0.9 * brume );
	col += uLisere * t.g * m * uFlash * 0.55;
	if ( a < 0.002 ) discard;
	gl_FragColor = vec4( col, clamp( a, 0.0, 1.0 ) );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}
`;

// La mer, greffée sur MeshStandardMaterial : même shader que la mer de Α, sans écume.
// Trois vagues de Gerstner : λ 60, 31, 17 m ; cambrures 0,25, 0,2, 0,18 ; directions 20°, −35°, 70° ;
// c = sqrt(9,8·λ/2π). Détail fin par la pente de bruit2D, reflet du ciel d'orage pondéré par Fresnel.
const MER_VERT_PARS = /* glsl */`
uniform float uMerTemps;
uniform float uMerAmp;
varying vec3 vMerPos;
void merVague( vec2 D, float k, float w, float A, vec3 p0, inout vec3 P, inout vec3 N ) {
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
}
void merGerstner( vec3 p0, out vec3 P, out vec3 N ) {
	P = p0;
	N = vec3( 0.0, 1.0, 0.0 );
	merVague( vec2( 0.93969, 0.34202 ), 0.10472, 1.01304, 2.38732, p0, P, N );
	merVague( vec2( 0.81915, -0.57358 ), 0.20268, 1.40936, 0.98676, p0, P, N );
	merVague( vec2( 0.34202, 0.93969 ), 0.36960, 1.90317, 0.48701, p0, P, N );
}
`;
const MER_BEGINNORMAL = /* glsl */`
vec3 merP;
vec3 merN;
merGerstner( position, merP, merN );
vec3 objectNormal = normalize( merN );
#ifdef USE_TANGENT
	vec3 objectTangent = vec3( tangent.xyz );
#endif
`;
const MER_BEGIN = /* glsl */`
vec3 transformed = merP;
vMerPos = merP;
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
varying vec3 vMerPos;
`;
// rugosité qui monte avec la distance : anti-crénelage spéculaire (pas de reflets d'un pixel au loin)
const MER_RUGOSITE = /* glsl */`
	float merDist = length( vViewPosition );
	roughnessFactor = mix( roughnessFactor, 0.34, smoothstep( 22.0, 150.0, merDist ) );
`;
// détail fin : pente de deux lectures de bruit qui défilent, estompée au loin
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
		g *= uMerBruitOk * ( 1.0 - smoothstep( 45.0, 190.0, merDist ) );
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
		totalEmissiveRadiance += merCiel * merFr;
	}
`;

// =====================================================================================
//  Stèles-blasons (retour client) : à côté de chaque lame, une stèle de pierre dont le panneau
//  porte, gravés et remplis d'or (panneauGrave), le titre de la discipline et les LOGOS des
//  logiciels. Les logos sont redessinés ici en tracés canvas simples et fidèles (blanc sur
//  transparent, détails en creux), puis convertis en champ de distance (Felzenszwalb).
// =====================================================================================

const STELE = {
  largeur: 2.9, epaisseur: 0.5, hauteur: 6.9, enfouie: 3.2,     // hauteur hors sol ; partie enterrée (portrait : relevée)
  panneau: { l: 2.5, h: 3.05, y: 3.45 },                        // panneau gravé : largeur, hauteur, bas (au-dessus du sol)
};
// placement depuis la caméra de station : avance, décalage à droite, lacet ajouté, relève, échelle
// paysage : panneau entre 12 % et 62 % de la hauteur du cadre, centré vers 75 % de la largeur
// (zone libre entre la lame et le rail, au-dessus du bloc HTML de droite) ;
// portrait : stèle réduite et relevée (sa base reste enterrée), panneau dans le haut de l'écran,
// à droite de la lame ; le décalage à droite suit le rapport largeur / hauteur (voir poseStele).
const POSE_STELE = {
  // paysage, finitions : échelle 0,9 et relève 0,25 (le panneau garde sa hauteur dans le cadre,
  // le fût, plus étroit, tient entre la lame et le rail)
  // Tour 2 : relève calculée par station (basPanneau, NDC y du bas du panneau, −0,227 = 61 % de la
  // hauteur) : la caméra, reculée et relevée lame par lame, regarde plus haut ; le panneau garde sa
  // taille à l'écran (logos inchangés) et s'arrête au-dessus du bloc HTML de droite
  // Tour 2, lot gamma : −0,227 → −0,19 (bas du panneau à 59,5 % de la hauteur, 80 px au-dessus du
  // bloc de détail ; plus haut, le sommet de la stèle II touchait presque « Version simple ») ; sous
  // la plaque, la moitié droite du fût se fond (FONDU_STELE) : plus de pierre sous le bloc
  paysage: { avance: 8.0, droite: 1.75, lacet: -6 * DEG, releve: 0.25, echelle: 0.9, basPanneau: -0.19 },
  // portrait, tour 2 (lot gamma) : la caméra reculée et relevée (R_CAM, RELEVE_VISEE) avait fait
  // descendre la plaque jusqu'à 54 % de la hauteur, sous le libellé « Γ · 03/07 » et le titre
  // « L'arsenal. » (logos CSS et JS barrés par le titre) : bas du panneau calé à 43 % (NDC +0,14)
  portrait: { avance: 8.0, droite: 0.8, lacet: -8 * DEG, releve: 2.38, echelle: 0.8, basPanneau: 0.14, releveMax: 3.6 },
};
// fondu du fût, paysage et tablette (m, repère de la stèle, sol à 0) : opaque au-dessus de bande[1] ; sous
// bande[0], alpha = 1 − smoothstep(x[i][0], x[i][1], x) : arête gauche (x −1,45) pleine, le reste
// effacé. Le bord gauche du bloc de détail tombe vers x +0,2 (I à III) et −0,05 (IV, titre long) en
// 1440 × 900, vers −0,1 en 1280 × 800 et −0,27 en 1280 × 720 (le bloc garde sa largeur en px, la
// stèle suit la hauteur). II garde plus de pierre : derrière elle, vers x −0,5, la rapière IV au
// loin passait juste sous la plaque et en faisait un panneau sur pied.
const FONDU_STELE = {
  bande: [STELE.panneau.y - 0.85, STELE.panneau.y - 0.05],
  x: [[-0.85, -0.1], [-0.45, 0.25], [-0.85, -0.1], [-0.85, -0.1]],
};
const TITRES_DEFAUT = ['Développement', 'Vidéo & motion', '3D', 'Design graphique'];
const LOGOS_DEFAUT = [['unity', 'html', 'css', 'js'], ['ae', 'capcut', 'ps'], ['blender', 'unity'], ['ps']];
const ROMAINS = ['I', 'II', 'III', 'IV'];
const POLICE_LETTRES = '700 100px Arial, "Helvetica Neue", Helvetica, "Liberation Sans", Roboto, sans-serif';

function rectArrondi(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
  g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
  g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y);
  g.closePath();
}
function polygone(g, pts, k, ox, oy) {
  g.beginPath();
  pts.forEach((p, i) => (i ? g.lineTo(ox + p[0] * k, oy + p[1] * k) : g.moveTo(ox + p[0] * k, oy + p[1] * k)));
  g.closePath();
}
// dessine en creux (efface ce qui est dessous)
function creuser(g, f) { g.save(); g.globalCompositeOperation = 'destination-out'; f(); g.restore(); }
// lettres de logo (Ps, Ae, JS…), hauteur de capitale cap, graisse : contour qui épaissit
function lettres(g, txt, x, y, cap, align = 'center', graisse = 0) {
  g.font = POLICE_LETTRES.replace('100px', (cap / 0.716).toFixed(1) + 'px');
  g.textAlign = align;
  g.textBaseline = 'alphabetic';
  g.fillText(txt, x, y);
  if (graisse > 0) { g.lineWidth = graisse * cap; g.lineJoin = 'round'; g.strokeText(txt, x, y); }
}
// carré arrondi des logiciels Adobe (240 × 234, rayon 42,5), lettres en creux
function carreAdobe(g, S, H, txt) {
  const h = S * 234 / 240, y0 = (H - h) / 2;
  rectArrondi(g, 0, y0, S, h, S * 42.5 / 240);
  g.fill();
  creuser(g, () => lettres(g, txt, S * 0.515, y0 + h * 0.705, h * 0.45, 'center', 0.02));
}
function hexagone(g, cx, cy, r) {
  g.beginPath();
  for (let k = 0; k < 6; k++) {
    const a = (-90 + 60 * k) * DEG;
    if (k) g.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a)); else g.moveTo(cx + r * Math.cos(a), cy + r * Math.sin(a));
  }
  g.closePath();
}

// Chaque logo : ratio largeur / hauteur, échelle optique (poids visuel égal), dessin dans S × H
const LOGOS = {
  // Unity : cube isométrique en bande épaisse (hexagone + Y), trois fentes aux sommets
  unity: { ratio: 1, echelle: 0.96, dessiner(g, S) {
    const c = S / 2, R = S * 0.5, b = 0.303 * R, f = 0.15 * R;
    const ri = R - b / Math.cos(30 * DEG);
    hexagone(g, c, c, R); g.fill();
    creuser(g, () => { hexagone(g, c, c, ri); g.fill(); });
    g.lineWidth = b; g.lineCap = 'butt';
    for (const a of [-150, -30, 90]) {
      g.beginPath(); g.moveTo(c, c); g.lineTo(c + Math.cos(a * DEG) * ri * 1.04, c + Math.sin(a * DEG) * ri * 1.04); g.stroke();
    }
    creuser(g, () => {
      g.lineWidth = f; g.lineCap = 'butt';
      for (const a of [-90, 150, 30]) {
        g.beginPath();
        g.moveTo(c + Math.cos(a * DEG) * ri * 0.7, c + Math.sin(a * DEG) * ri * 0.7);
        g.lineTo(c + Math.cos(a * DEG) * R * 1.2, c + Math.sin(a * DEG) * R * 1.2);
        g.stroke();
      }
    });
  } },
  // Blender : orbite épaisse, noyau décentré, trois bras vers le haut à gauche
  blender: { ratio: 24.3 / 20, echelle: 1, dessiner(g, S, H) {
    const k = S / 24.3, oy = (H - 20 * k) / 2;
    const X = (x) => (x + 0.15) * k, Y = (y) => oy + (y - 1.9) * k;
    g.beginPath();
    g.moveTo(X(21.2), Y(8.45));
    g.lineTo(X(13.6), Y(2.55));
    g.quadraticCurveTo(X(12.5), Y(1.75), X(11.65), Y(2.5));
    g.quadraticCurveTo(X(11.0), Y(3.35), X(11.75), Y(4.05));
    g.lineTo(X(14.55), Y(6.45));
    g.lineTo(X(5.2), Y(6.5));
    g.quadraticCurveTo(X(3.5), Y(6.55), X(3.45), Y(7.7));
    g.quadraticCurveTo(X(3.5), Y(8.9), X(5.05), Y(8.9));
    g.lineTo(X(9.6), Y(8.88));
    g.lineTo(X(1.0), Y(15.45));
    g.quadraticCurveTo(X(-0.2), Y(16.6), X(0.6), Y(17.55));
    g.quadraticCurveTo(X(1.5), Y(18.45), X(2.85), Y(17.75));
    g.lineTo(X(7.4), Y(14.1));
    g.arc(X(15.64), Y(13.45), 8.33 * k, 170 * DEG, -40 * DEG, true);
    g.closePath();
    g.fill();
    creuser(g, () => { g.beginPath(); g.ellipse(X(15.66), Y(13.5), 4.95 * k, 4.62 * k, 0, 0, DEUX_PI); g.fill(); });
    g.beginPath(); g.ellipse(X(15.75), Y(13.36), 3.24 * k, 2.95 * k, 0, 0, DEUX_PI); g.fill();
  } },
  ps: { ratio: 240 / 234, echelle: 0.86, dessiner(g, S, H) { carreAdobe(g, S, H, 'Ps'); } },
  ae: { ratio: 240 / 234, echelle: 0.86, dessiner(g, S, H) { carreAdobe(g, S, H, 'Ae'); } },
  ai: { ratio: 240 / 234, echelle: 0.86, dessiner(g, S, H) { carreAdobe(g, S, H, 'Ai'); } },
  pr: { ratio: 240 / 234, echelle: 0.86, dessiner(g, S, H) { carreAdobe(g, S, H, 'Pr'); } },
  id: { ratio: 240 / 234, echelle: 0.86, dessiner(g, S, H) { carreAdobe(g, S, H, 'Id'); } },
  // CapCut : cadre arrondi, deux triangles en creux qui se croisent en X, ailettes à droite
  capcut: { ratio: 294 / 219, echelle: 1, dessiner(g, S, H) {
    const k = S / 294, oy = (H - 219 * k) / 2;
    const X = (x) => x * k, Y = (y) => oy + y * k;
    g.beginPath();
    g.moveTo(X(0), Y(36));
    g.quadraticCurveTo(X(1), Y(1), X(38), Y(0));
    g.lineTo(X(205), Y(0));
    g.quadraticCurveTo(X(236), Y(2), X(242), Y(32));
    g.lineTo(X(290), Y(8.5));
    g.quadraticCurveTo(X(294), Y(7), X(294), Y(11));
    g.lineTo(X(294), Y(37));
    g.quadraticCurveTo(X(294), Y(40), X(291), Y(41.5));
    g.lineTo(X(158), Y(109));
    g.lineTo(X(291.5), Y(175.5));
    g.quadraticCurveTo(X(294), Y(177), X(294), Y(180));
    g.lineTo(X(294), Y(205));
    g.quadraticCurveTo(X(294), Y(209), X(290), Y(207.5));
    g.lineTo(X(242.5), Y(184.5));
    g.quadraticCurveTo(X(234), Y(214), X(203), Y(218.5));
    g.lineTo(X(44), Y(219));
    g.quadraticCurveTo(X(2), Y(216), X(0), Y(182.5));
    g.lineTo(X(0), Y(156));
    g.quadraticCurveTo(X(0), Y(152), X(4), Y(150.5));
    g.lineTo(X(87.5), Y(109.5));
    g.lineTo(X(3.5), Y(67.5));
    g.quadraticCurveTo(X(0), Y(66), X(0), Y(62));
    g.closePath();
    g.fill();
    creuser(g, () => {
      g.beginPath();
      g.moveTo(X(40), Y(30)); g.lineTo(X(202), Y(30)); g.quadraticCurveTo(X(212.5), Y(30), X(212.3), Y(40));
      g.lineTo(X(212.2), Y(47)); g.lineTo(X(121.6), Y(92)); g.lineTo(X(30), Y(46.7)); g.lineTo(X(30.2), Y(40));
      g.quadraticCurveTo(X(30.5), Y(30), X(40), Y(30)); g.closePath(); g.fill();
      g.beginPath();
      g.moveTo(X(30), Y(171)); g.lineTo(X(121.4), Y(125.8)); g.lineTo(X(212.2), Y(170.7)); g.lineTo(X(212), Y(178));
      g.quadraticCurveTo(X(211.5), Y(187.6), X(202), Y(187.6)); g.lineTo(X(40.4), Y(187.6));
      g.quadraticCurveTo(X(30.5), Y(187.5), X(30.1), Y(178)); g.closePath(); g.fill();
    });
  } },
  // HTML5 : écu, « 5 » en creux
  html: { ratio: 21 / 24, echelle: 0.92, dessiner(g, S, H) {
    const k = H / 24, ox = (S - 21 * k) / 2 - 1.5 * k;
    polygone(g, [[1.5, 0], [22.5, 0], [20.59, 21.56], [11.98, 24], [3.41, 21.56]], k, ox, 0); g.fill();
    creuser(g, () => {
      polygone(g, [[7.03, 9.75], [6.8, 7.03], [16.86, 7.03], [17.09, 4.41], [5.41, 4.41], [6.11, 12.42], [15.24, 12.42], [14.91, 15.85],
        [12.0, 16.65], [9.05, 15.84], [8.86, 13.73], [6.25, 13.73], [6.58, 17.9], [12.0, 19.35], [17.38, 17.91], [18.12, 9.75]], k, ox, 0);
      g.fill();
    });
  } },
  // CSS3 : écu, « 3 » en creux
  css: { ratio: 451.5 / 512, echelle: 0.92, dessiner(g, S, H) {
    const k = H / 512, ox = (S - 451.5 * k) / 2 - 30.3 * k;
    polygone(g, [[30.27, 0], [481.73, 0], [440.6, 460.75], [255.72, 512], [71.36, 460.82]], k, ox, 0); g.fill();
    creuser(g, () => {
      polygone(g, [[114.28, 94.2], [397.38, 94.2], [387.18, 208.59], [385.8, 223.77], [372.52, 372.56], [371.67, 382.11], [255.8, 414.22],
        [139.97, 382.11], [132.05, 293.37], [188.79, 293.37], [192.81, 338.44], [255.75, 355.44], [318.84, 338.41], [325.4, 265.11],
        [129.53, 265.11], [124.46, 208.59], [330.3, 208.59], [335.44, 150.72], [119.42, 150.72]], k, ox, 0);
      g.fill();
    });
  } },
  // JavaScript : carré, « JS » en creux en bas à droite
  js: { ratio: 1, echelle: 0.82, dessiner(g, S) {
    g.fillRect(0, 0, S, S);
    creuser(g, () => lettres(g, 'JS', S * 0.925, S * 0.92, S * 0.44, 'right', 0.02));
  } },
  // C# : hexagone, « C# » en creux
  csharp: { ratio: 0.88, echelle: 0.92, dessiner(g, S, H) {
    hexagone(g, S / 2, H / 2, H / 2); g.fill();
    creuser(g, () => lettres(g, 'C#', S / 2, H / 2 + H * 0.17, H * 0.34, 'center', 0.02));
  } },
};

// nom libre (« After Effects », « JS », « Figma »…) → clé de logo ; outil sans logo : pastille texte
function cleLogo(nom) {
  const brut = String(nom || '').trim();
  const s = brut.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9#+]/g, '');
  if (!s) return null;
  if (s.includes('unity')) return 'unity';
  if (s.includes('blender')) return 'blender';
  if (s === 'ps' || s.includes('photoshop')) return 'ps';
  if (s === 'ae' || s.includes('aftereffect')) return 'ae';
  if (s === 'ai' || s.includes('illustrator')) return 'ai';
  if (s === 'pr' || s.includes('premiere')) return 'pr';
  if (s.includes('indesign')) return 'id';
  if (s.includes('capcut')) return 'capcut';
  if (s.startsWith('html')) return 'html';
  if (s.startsWith('css')) return 'css';
  if (s === 'js' || s.includes('javascript')) return 'js';
  if (s === 'c#' || s === 'csharp') return 'csharp';
  return 'texte:' + brut.toUpperCase().slice(0, 12);
}
// « Unity · C# · HTML » → ['unity', 'csharp', 'html'] (sans doublon, 6 au plus)
function logosDepuis(outils) {
  const vus = new Set(), out = [];
  for (const nom of String(outils || '').split(/[·•,;|/]+/)) {
    const k = cleLogo(nom);
    if (k && !vus.has(k)) { vus.add(k); out.push(k); }
  }
  return out.slice(0, 6);
}

// canvas d'un logo seul (blanc sur transparent), de hauteur `taille` px
function canvasLogo(cle, taille) {
  const H = Math.max(8, Math.round(taille));
  if (typeof cle === 'string' && cle.startsWith('texte:')) {
    // pastille : carré arrondi en filet, nom de l'outil en capitales
    const txt = cle.slice(6) || '?';
    const S = Math.round(H * 1.25);
    const cv = document.createElement('canvas');
    cv.width = S; cv.height = H;
    const g = cv.getContext('2d');
    g.fillStyle = g.strokeStyle = '#fff';
    const e = H * 0.07;
    g.lineWidth = e;
    rectArrondi(g, e / 2, e / 2, S - e, H - e, H * 0.18);
    g.stroke();
    g.font = POLICE_LETTRES.replace('100px', '100px');
    const w = g.measureText(txt).width || 1;
    const cap = Math.min(H * 0.34, (S * 0.78 / w) * 100 * 0.716);
    lettres(g, txt, S / 2, H / 2 + cap / 2, cap, 'center', 0);
    return cv;
  }
  const L = LOGOS[cle];
  if (!L) return null;
  const S = Math.max(8, Math.round(H * L.ratio));
  const cv = document.createElement('canvas');
  cv.width = S; cv.height = H;
  const g = cv.getContext('2d');
  g.fillStyle = g.strokeStyle = '#fff';
  L.dessiner(g, S, H);
  return cv;
}

// Police des titres gravés : celle des titres du site (Arial Black, repli Archivo Black), sinon Arial grasse
function policeDisponible(famille) {
  try {
    const g = document.createElement('canvas').getContext('2d');
    const t = 'WMÉ@ 0123 AVIL';
    const w = (f) => { g.font = f; return g.measureText(t).width; };
    return Math.abs(w('72px monospace') - w(`72px "${famille}", monospace`)) > 0.5
      || Math.abs(w('72px serif') - w(`72px "${famille}", serif`)) > 0.5;
  } catch (e) { return false; }
}
let promessePoliceTitre = null;
function policeTitre() {
  if (!promessePoliceTitre) {
    promessePoliceTitre = (async () => {
      if (typeof document === 'undefined') return '900 100px sans-serif';
      if (policeDisponible('Arial Black')) return '400 100px "Arial Black", "Archivo Black", sans-serif';
      try {
        if (document.fonts && typeof document.fonts.load === 'function') {
          await Promise.race([document.fonts.load('400 100px "Archivo Black"', 'ABCDÉ&'), new Promise((r) => setTimeout(r, 1200))]);
        }
      } catch (e) { /* police absente */ }
      if (policeDisponible('Archivo Black')) return '400 100px "Archivo Black", sans-serif';
      return '900 100px Arial, "Helvetica Neue", Helvetica, Roboto, sans-serif';
    })();
  }
  return promessePoliceTitre;
}
const taillePolice = (police, px) => police.replace(/[\d.]+px/, px.toFixed(1) + 'px');
// texte espacé (esp en px entre les lettres), centré sur cx ; renvoie la largeur d'encre
function texteEspace(g, txt, cx, base, esp, dessiner = true) {
  const car = Array.from(txt);
  const larg = car.map((c) => g.measureText(c).width);
  const total = larg.reduce((a, b) => a + b, 0) + esp * Math.max(0, car.length - 1);
  if (dessiner) {
    let x = cx - total / 2;
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    car.forEach((c, k) => { g.fillText(c, x, base); x += larg[k] + esp; });
  }
  return total;
}
function capitaleDe(g) {
  const m = g.measureText('H');
  if (m.actualBoundingBoxAscent > 0) return m.actualBoundingBoxAscent;
  const t = /([\d.]+)px/.exec(g.font);
  return (t ? parseFloat(t[1]) : 100) * 0.716;
}

// Le panneau (texture W × H) : cadre à coins coupés, numéro entre deux filets, titre (une ou deux
// lignes), filet à losange, puis les logos sur la grille qui donne les plus grandes cases.
function dessinerPanneau({ W, H, numero, titre, logos, police }) {
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  g.fillStyle = g.strokeStyle = '#fff';
  const i0 = W * 0.035, cc = W * 0.05;
  g.lineWidth = W * 0.011;
  g.beginPath();
  g.moveTo(i0 + cc, i0); g.lineTo(W - i0 - cc, i0); g.lineTo(W - i0, i0 + cc); g.lineTo(W - i0, H - i0 - cc);
  g.lineTo(W - i0 - cc, H - i0); g.lineTo(i0 + cc, H - i0); g.lineTo(i0, H - i0 - cc); g.lineTo(i0, i0 + cc); g.closePath();
  g.stroke();
  let y = W * 0.075;
  if (numero) {
    const cap = W * 0.042;
    g.font = taillePolice(police, 100);
    g.font = taillePolice(police, 100 * cap / capitaleDe(g));
    const lw = texteEspace(g, numero, W / 2, y + cap, cap * 0.25);
    const fl = W * 0.075, gap = W * 0.03, yl = y + cap / 2;
    g.lineWidth = W * 0.008;
    g.beginPath();
    g.moveTo(W / 2 - lw / 2 - gap - fl, yl); g.lineTo(W / 2 - lw / 2 - gap, yl);
    g.moveTo(W / 2 + lw / 2 + gap, yl); g.lineTo(W / 2 + lw / 2 + gap + fl, yl);
    g.stroke();
    y += cap + W * 0.05;
  }
  const T = String(titre || '').toUpperCase().trim();
  if (T) {
    const largeurMax = W * 0.84, capMax = W * 0.15, appr = 0.06;
    g.font = taillePolice(police, 100);
    const ratioCap = capitaleDe(g) / 100;
    const largeurA = (txt) => { g.font = taillePolice(police, 100); return texteEspace(g, txt, 0, 0, 100 * appr, false) || 1; };
    const capPour = (txt) => Math.min(capMax, ratioCap * 100 * largeurMax / largeurA(txt));
    let lignes = [T], cap = capPour(T);
    const mots = T.split(/\s+/);
    if (mots.length > 1 && cap < W * 0.085) {
      let mieux = null;
      for (let k = 1; k < mots.length; k++) {
        const l = [mots.slice(0, k).join(' '), mots.slice(k).join(' ')];
        const c = Math.min(capPour(l[0]), capPour(l[1]), W * 0.1);
        if (!mieux || c > mieux.c) mieux = { l, c };
      }
      if (mieux && mieux.c > cap * 1.15) { lignes = mieux.l; cap = mieux.c; }
    }
    const taille = cap / ratioCap;
    g.font = taillePolice(police, taille);
    for (const l of lignes) { texteEspace(g, l, W / 2, y + cap, taille * appr); y += cap * 1.32; }
    y += W * 0.02 - cap * 0.32;
    const yl = y + W * 0.035, d = W * 0.018;
    g.lineWidth = W * 0.008;
    g.beginPath();
    g.moveTo(W * 0.32, yl); g.lineTo(W / 2 - 2.4 * d, yl);
    g.moveTo(W / 2 + 2.4 * d, yl); g.lineTo(W * 0.68, yl);
    g.stroke();
    g.beginPath(); g.moveTo(W / 2, yl - d); g.lineTo(W / 2 + d, yl); g.lineTo(W / 2, yl + d); g.lineTo(W / 2 - d, yl); g.closePath(); g.fill();
    y = yl + W * 0.06;
  }
  const liste = (logos || []).filter((k) => LOGOS[k] || (typeof k === 'string' && k.startsWith('texte:')));
  const zx = W * 0.09, zw = W - 2 * zx, zh = H - W * 0.085 - y;
  if (liste.length && zh > 10) {
    const n = liste.length;
    let best = null;
    for (let r = 1; r <= n; r++) {
      const c = Math.ceil(n / r);
      const cell = Math.min(zw / c, zh / r);
      if (!best || cell > best.cell + 0.5) best = { r, c, cell };
    }
    const { r, c, cell } = best;
    const oy = y + (zh - cell * r) / 2;
    liste.forEach((k, idx) => {
      const ligne = Math.floor(idx / c), col = idx % c;
      const nLigne = ligne === r - 1 ? n - c * (r - 1) : c;
      const ox = W / 2 - (cell * nLigne) / 2;
      const L = LOGOS[k] || { ratio: 1.25, echelle: 0.9 };
      const boite = cell * 0.8 * L.echelle;
      const lc = canvasLogo(k, L.ratio >= 1 ? boite / L.ratio : boite);
      if (!lc) return;
      g.drawImage(lc, ox + cell * (col + 0.5) - lc.width / 2, oy + cell * (ligne + 0.5) - lc.height / 2);
    });
  }
  return cv;
}

// Champ de distance signé du canvas (alpha), transformée euclidienne exacte de Felzenszwalb.
// Encodage de panneauGrave : 0,5 = bord, positif dedans ; lignes retournées (v = 1 en haut).
const INF_SDF = 1e20;
function edt1d(grille, depart, pas, n, f, v, z) {
  v[0] = 0; z[0] = -INF_SDF; z[1] = INF_SDF; f[0] = grille[depart];
  for (let q = 1, k = 0, s = 0; q < n; q++) {
    f[q] = grille[depart + q * pas];
    const q2 = q * q;
    do { const r = v[k]; s = (f[q] - f[r] + q2 - r * r) / (q - r) / 2; } while (s <= z[k] && --k > -1);
    k++; v[k] = q; z[k] = s; z[k + 1] = INF_SDF;
  }
  for (let q = 0, k = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const r = v[k], qr = q - r;
    grille[depart + q * pas] = f[r] + qr * qr;
  }
}
function edt2d(grille, w, h, f, v, z) {
  for (let x = 0; x < w; x++) edt1d(grille, x, w, h, f, v, z);
  for (let y = 0; y < h; y++) edt1d(grille, y * w, 1, w, f, v, z);
}
function textureSdf(cv, R) {
  const w = cv.width, h = cv.height, n = w * h;
  const img = cv.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
  const ext = new Float32Array(n), int = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = img[i * 4 + 3] / 255;
    if (a >= 0.999) { ext[i] = 0; int[i] = INF_SDF; }
    else if (a <= 0.001) { ext[i] = INF_SDF; int[i] = 0; }
    else { const d = 0.5 - a; ext[i] = d > 0 ? d * d : 0; int[i] = d < 0 ? d * d : 0; }   // bord sous-pixel
  }
  const L = Math.max(w, h);
  const f = new Float32Array(L), v = new Int32Array(L), z = new Float32Array(L + 1);
  edt2d(ext, w, h, f, v, z);
  edt2d(int, w, h, f, v, z);
  const out = new Uint8Array(n);
  for (let y = 0; y < h; y++) {
    const ligne = (h - 1 - y) * w;
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const d = Math.sqrt(int[i]) - Math.sqrt(ext[i]);
      out[ligne + x] = Math.round(255 * (0.5 + 0.5 * Math.max(-1, Math.min(1, d / R))));
    }
  }
  const t = new THREE.DataTexture(out, w, h, THREE.RedFormat, THREE.UnsignedByteType);
  t.unpackAlignment = 1;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.flipY = false;
  t.needsUpdate = true;
  return t;
}

// =====================================================================================
//  creer(ctx) — contrat 6.6
// =====================================================================================
export async function creer(ctx) {
  ctx = ctx || {};
  const U = ctx.U || U_PARTAGE;
  const basse = ctx.qualite === 'basse';
  const ceder = () => (typeof ctx.ceder === 'function' ? ctx.ceder() : Promise.resolve());
  const alea = (g) => (typeof ctx.aleatoire === 'function' ? ctx.aleatoire(g) : mulberry32(g));
  let reduit = false;
  try { reduit = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { reduit = false; }
  const promessePolice = policeTitre();           // police des titres gravés (stèles), chargée pendant la construction

  const groupe = new THREE.Group();
  groupe.name = 'gamma';

  // tout ce qui devra être libéré
  const geos = new Set(), mats = new Set();
  const traits = [], retraits = [], autres = [];
  const G = (g) => { if (g) geos.add(g); return g; };
  const M = (m) => { if (m) mats.add(m); return m; };
  const essayer = (nom, fn) => { try { return fn(); } catch (e) { console.warn('[gamma] ' + nom + ' :', e); return null; } };
  const jouer = (nom, params) => { try { if (ctx.son && typeof ctx.son.jouer === 'function') ctx.son.jouer(nom, params); } catch (e) { /* rien */ } };
  const origine = ctx.origine && ctx.origine.isVector3 ? ctx.origine : new THREE.Vector3(0, 0, -2000);
  const versMonde = (v, out) => {
    if (typeof ctx.versMonde === 'function') {
      const r = ctx.versMonde(v, out);
      if (r && r.isVector3 && r !== out) out.copy(r);
      return out;
    }
    return out.copy(v).add(origine);
  };

  // ---------------------------------------------------------------- 1. terrain (200 × 200 m)
  // La grille couvre 200 m ; au-delà de 60 m elle est étirée jusqu'à ±460 m (bord noyé dans
  // le brouillard) et la colonne x = 35 est calée sur la lèvre ondulée de la falaise.
  const etirer = (s) => {
    const a = Math.abs(s);
    if (a <= 60) return s;
    const u = (a - 60) / 40;
    return Math.sign(s) * (60 + (a - 60) * (1 + 9 * u * u));
  };
  const nT = basse ? 80 : 160;
  const matSol = M(pierre({ couleur: COUL.pierre, flaques: true }));
  essayer('terrain', () => {
    const geo = G(terrain({
      taille: [200, 200], segments: [nT, nT], hauteur, ao: true,
      deformer: (v) => {
        const z = etirer(v.z);
        const x = etirer(v.x) + (xBord(z) - 36) * (1 - smoothstep(4, 10, Math.abs(v.x - 36)));
        v.set(x, hauteur(x, z), z);
      },
    }));
    // Normales du dernier rang du plateau recalculées sur le relief : le lissage moyennait la
    // chute cachée sous la lèvre, et les hachures triplanaires s'étiraient au bord de la falaise.
    const pa = geo.attributes.position, na = geo.attributes.normal;
    const e = 0.4;
    for (let k = 0; k < pa.count; k++) {
      const x = pa.getX(k), z = pa.getZ(k);
      const xb = xBord(z);
      if (x < xb - 6 || x > xb - 0.94) continue;
      const hx = (hautSol(x + e, z) - hautSol(x - e, z)) / (2 * e);
      const hz = (hautSol(x, z + e) - hautSol(x, z - e)) / (2 * e);
      const l = Math.hypot(hx, 1, hz);
      na.setXYZ(k, -hx / l, 1 / l, -hz / l);
    }
    na.needsUpdate = true;
    const sol = new THREE.Mesh(geo, matSol);
    sol.name = 'gamma-sol';
    sol.receiveShadow = true;
    groupe.add(sol);
  });
  await ceder();

  // ---------------------------------------------------------------- 2. falaise et mer
  essayer('falaise', () => {
    const geo = G(geoFalaise(basse ? 60 : 120, basse ? 26 : 52));
    const mat = M(pierre({ couleur: COUL.falaise, relief: 1.5, echelleBruit: 0.8 }));
    const falaise = new THREE.Mesh(geo, mat);
    falaise.name = 'gamma-falaise';
    falaise.receiveShadow = true;
    groupe.add(falaise);
  });
  // Mer opaque, même shader que la mer de Α (Gerstner, ciel d'orage, gravure 0,8), sans écume
  essayer('mer', () => {
    const geo = G(geoMer(basse));
    const ref = (u, defaut) => (u && typeof u === 'object' && 'value' in u ? u : defaut);
    const bruit = ref(U.uBruit2D, { value: null });
    const uniMer = {
      uMerTemps: ref(U.uTemps, { value: 0 }),
      uMerAmp: { value: 0.85 },
      uMerBruit: bruit,
      // le bruit peut être généré après la construction : relu à chaque image
      uMerBruitOk: { get value() { return bruit.value ? 1 : 0; }, set value(v) { /* lecture seule */ } },
      uMerFlash: ref(U.uFlash, { value: 0 }),
      uMerFlashDir: ref(U.uFlashDir, { value: new THREE.Vector3(0, 1, 0) }),
      uMerFlashCouleur: ref(U.uFlashCouleur, { value: new THREE.Color('#DDF3FF') }),
      uMerCielHaut: { value: new THREE.Color('#0B0E13') },        // = ambiance.ciel
      uMerCielHorizon: { value: new THREE.Color('#1E2631') },
    };
    const mat = M(new THREE.MeshStandardMaterial({ color: '#07090C', roughness: 0.14, metalness: 0, envMapIntensity: 0 }));
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniMer);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\n' + MER_VERT_PARS)
        .replace('#include <beginnormal_vertex>', MER_BEGINNORMAL)
        .replace('#include <begin_vertex>', MER_BEGIN);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + MER_FRAG_PARS)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + MER_RUGOSITE)
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + MER_NORMALE)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + MER_EMISSIF);
    };
    mat.customProgramCacheKey = () => 'gamma-mer-v1';
    try { ajouterGravure(mat, { gravure: 0.8, cle: 'gamma-mer-v1' }); }
    catch (e) { console.warn('[gamma] gravure de la mer indisponible', e); }
    const mer = new THREE.Mesh(geo, mat);
    mer.name = 'gamma-mer';
    mer.position.y = Y_MER;
    mer.receiveShadow = false;
    groupe.add(mer);
  });
  await ceder();

  // ---------------------------------------------------------------- 3. matériaux des lames
  const uLames = {
    uScan: { value: 0.55 },
    uScanCouleur: { value: new THREE.Color(COUL.orBlanc) },
    uContreJour: { value: contreJour(PHI[0], new THREE.Vector3()) },     // direction monde, suit la lame active
    uRimCouleur: U.uLuneCouleur && U.uLuneCouleur.value ? U.uLuneCouleur : { value: new THREE.Color('#A9BCD0') },
  };
  uLames.uBrut = { value: 1 };                                      // ébauche de III (1 en station III)
  uLames.uBrutCouleur = { value: new THREE.Color(COUL.ebauche) };   // acier brut, sans gravure
  uLames.uBrutMat = { value: new THREE.Vector2(0.35, 0) };         // rugosité ; part du métal retirée
  uLames.uRimFaces = { value: 0.32 };
  uLames.uRimAcier = { value: 0.9 };
  uLames.uAcier = { value: new THREE.Color(COUL.acier) };          // acier poli (linéaire)
  uLames.uPicSpec = { value: 1.2 };     // plafond des reflets directs (HDR linéaire, seuil du bloom 1,35)
  // faces (groupe 0, metalNoirci gravé 0,4) et flancs/biseaux (groupe 1, acier poli) :
  // un seul matériau, l'acier est marqué par aGamma.w = −1 (voir injecterLames)
  const matFaces = M(metalNoirci({
    couleur: COUL.faces, rugosite: 0.28, gravure: 0.4, side: THREE.DoubleSide, envMapIntensity: 1.35,
    cle: 'gamma-lames', etendre: (sh) => injecterLames(sh, uLames),
  }));
  matFaces.defaultAttributeValues = Object.assign({}, matFaces.defaultAttributeValues, { aGamma: [0, 0, 0, 0] });

  // ---------------------------------------------------------------- 4. l'autel-enclume
  let matCrevasse = null;
  essayer('autel', () => {
    const bloc = ecorner(new THREE.BoxGeometry(3.0, 1.2, 1.8, 6, 3, 4), { amplitude: 0.13, largeurArete: 0.3, graine: 23 });
    bloc.translate(0, 0.55, 0);
    const dessus = new RoundedBoxGeometry(2.6, 0.16, 1.45, 2, 0.04);
    dessus.translate(-0.1, 1.23, 0);
    const corne = new THREE.ConeGeometry(0.55, 1.4, basse ? 16 : 28, 6, false);
    corne.rotateZ(-Math.PI / 2);                   // pointe vers +X
    const cp = corne.attributes.position;
    for (let i = 0; i < cp.count; i++) {
      const t = (cp.getX(i) + 0.7) / 1.4;
      cp.setY(i, cp.getY(i) * 0.6 - 0.07 * t * t);  // couchée, aplatie, légèrement courbée
    }
    corne.computeVertexNormals();
    corne.translate(1.25 + 0.7, 0.99, 0);
    const morceauxPierre = [uniformiser(bloc)];
    const morceauxMetal = [uniformiser(dessus), uniformiser(corne)];
    [bloc, dessus, corne].forEach((g) => g.dispose());
    const gP = mergeGeometries(morceauxPierre, false), gM = mergeGeometries(morceauxMetal, false);
    const geo = gP && gM ? mergeGeometries([gP, gM], true) : null;
    [...morceauxPierre, ...morceauxMetal].forEach((g) => g.dispose());
    if (gP) gP.dispose();
    if (gM) gM.dispose();
    if (!geo) throw new Error('fusion de l’autel impossible');
    const autel = new THREE.Mesh(G(geo), [M(pierre({ couleur: '#20242B' })), matFaces]);
    autel.name = 'gamma-autel';
    autel.castShadow = true;
    autel.receiveShadow = true;
    groupe.add(autel);
    // crevasse d'or sur la table de l'enclume : elle s'éveille quand le cercle se ferme
    const zig = [[-1.15, 0], [-0.85, 0.12], [-0.6, -0.08], [-0.3, 0.15], [-0.05, -0.1], [0.25, 0.05], [0.5, 0.13], [0.78, -0.06], [1.0, 0.02]];
    const pts = [];
    for (let k = 0; k < zig.length - 1; k++) {
      const [x0, z0] = zig[k], [x1, z1] = zig[k + 1];
      const l = Math.hypot(x1 - x0, z1 - z0) || 1, nx = -(z1 - z0) / l * 0.045, nz = (x1 - x0) / l * 0.045;
      const y = 1.316;
      quad(pts, [x0 + nx, y, z0 + nz], [x0 - nx, y, z0 - nz], [x1 - nx, y, z1 - nz], [x1 + nx, y, z1 + nz], 0, 1, 0);
    }
    const geoC = G(new THREE.BufferGeometry());
    geoC.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pts), 3));
    geoC.computeVertexNormals();
    matCrevasse = M(orEnFusion({ remplissage: 'centre', demiLongueur: 1.15, centre: -0.07, uRemplissage: 0, chaleur: 0.9 }));
    const crevasse = new THREE.Mesh(geoC, matCrevasse);
    crevasse.name = 'gamma-crevasse';
    groupe.add(crevasse);
  });
  await ceder();

  // ---------------------------------------------------------------- 5. les quatre lames (héros)
  const defs = [lameI(basse), lameII(basse), lameIII(basse), lameIV(basse)];
  const cadres = [];
  for (let i = 0; i < 4; i++) {
    const pied = new THREE.Vector3(R_LAME * Math.sin(PHI[i]), 0, R_LAME * Math.cos(PHI[i]));
    pied.y = hauteur(pied.x, pied.z);
    const cam = new THREE.Vector3(R_CAM * Math.sin(PHI[i] + PSI), H_CAM, R_CAM * Math.cos(PHI[i] + PSI));
    const dir = cam.sub(pied).setY(0).normalize();
    const qLacet = new THREE.Quaternion().setFromAxisAngle(AXE_Y, Math.atan2(dir.x, dir.z));   // plat face à sa caméra
    const axe = new THREE.Vector3(Math.cos(PHI[i]), 0, -Math.sin(PHI[i]));
    const qIncl = new THREE.Quaternion().setFromAxisAngle(axe, INCLINAISON);                    // 6° vers l'extérieur
    const cadre = new THREE.Object3D();
    cadre.name = 'gamma-lame-' + i;
    cadre.position.copy(pied);
    cadre.quaternion.copy(qIncl).multiply(qLacet);
    cadre.updateMatrix();
    groupe.add(cadre);
    cadres.push(cadre);
  }
  // Visées réelles (repère du chapitre) : la lame inclinée de 6°, le sabre déporté de son pied.
  // visees : cible de caméra (milieu de la lame à H_VISEE, rapprochée de 1,6 m du centre) ;
  // milieux : centre de la lame, visé par le spot.
  const visees = [], milieux = [];
  for (let i = 0; i < 4; i++) {
    const d = defs[i];
    const v = (d.visee ? d.visee.clone() : new THREE.Vector3(0, H_VISEE, 0)).applyMatrix4(cadres[i].matrix);
    const l = Math.hypot(v.x, v.z) || 1;
    v.x -= (v.x / l) * 1.6;
    v.z -= (v.z / l) * 1.6;
    v.y += RELEVE_VISEE[i];
    visees.push(v);
    milieux.push((d.milieu ? d.milieu.clone() : new THREE.Vector3(0, 3.8, 0)).applyMatrix4(cadres[i].matrix));
  }

  // Corps, gardes, fusées et pommeaux des quatre lames : UNE géométrie, UN matériau, UN maillage
  // (lots[0] faces en métal noirci gravé, lots[1] flancs et biseaux en acier poli, aGamma.w = −1).
  const lots = [[], []];
  const boites = defs.map(() => new THREE.Box3());
  // silhouette fine de chaque lame (repère de la lame) : le corps en 10 tranches de hauteur
  // (le sabre courbe ne cache rien sous son arc), une boîte par pièce (garde, fusée, pommeau).
  // Sert à savoir si l'étiquette d'une lame voisine est masquée par une autre lame.
  const boitesFines = defs.map(() => []);
  const vTr = new THREE.Vector3();
  const tranches = (geo, n) => {
    const pa = geo.attributes.position, bb = geo.boundingBox;
    const h = Math.max(1e-3, bb.max.y - bb.min.y);
    const liste = Array.from({ length: n }, () => new THREE.Box3());
    for (let k = 0; k < pa.count; k++) {
      const y = pa.getY(k);
      const t = Math.min(n - 1, Math.max(0, Math.floor(((y - bb.min.y) / h) * n)));
      liste[t].expandByPoint(vTr.set(pa.getX(k), y, pa.getZ(k)));
    }
    return liste.filter((b) => !b.isEmpty());
  };
  for (let i = 0; i < 4; i++) {
    const d = defs[i];
    const m = cadres[i].matrix;
    const gamCorps = i === 2 ? (x, y, z, u, v, o) => { o[0] = 1; o[1] = clamp(y / d.L, 0, 1); o[2] = 0; o[3] = 0; } : null;
    d.corps.computeBoundingBox();
    boites[i].union(d.corps.boundingBox);
    try { boitesFines[i].push(...tranches(d.corps, 10)); } catch (e) { boitesFines[i].push(d.corps.boundingBox.clone()); }
    const corpsNI = nonIndexee(d.corps);
    for (const mi of [0, 1]) {
      const part = extraireGroupes(corpsNI, [mi]);
      if (!part) continue;
      if (mi === 1 && d.lisse) lisser(part, 50);
      lots[mi].push(morceau(part, gamCorps, m, mi === 1));
    }
    if (corpsNI !== d.corps) corpsNI.dispose();
    for (const pc of d.pieces) {
      pc.geo.computeBoundingBox();
      boites[i].union(pc.geo.boundingBox);
      boitesFines[i].push(pc.geo.boundingBox.clone());
      const longueur = pc.cuir;
      const gam = longueur ? (x, y, z, u, v, o) => { o[0] = 0; o[1] = 0; o[2] = u; o[3] = 10 + v * longueur; } : null;
      const gNI = nonIndexee(pc.geo);
      if (pc.groupes) {
        for (const mi of [0, 1]) {
          const ids = pc.groupes.filter((gm) => gm[1] === mi).map((gm) => gm[0]);
          if (!ids.length) continue;
          const part = extraireGroupes(gNI, ids);
          if (part) lots[mi].push(morceau(part, gam, m, mi === 1));
        }
        if (gNI !== pc.geo) gNI.dispose();
      } else {
        lots[pc.mat].push(morceau(gNI === pc.geo ? pc.geo.clone() : gNI, gam, m, pc.mat === 1));
      }
    }
  }
  essayer('lames', () => {
    let geo = null;
    try { geo = mergeGeometries(lots.flat(), false); } catch (e) { geo = null; }
    if (geo) {
      lots.flat().forEach((g) => g.dispose());
      const lames = new THREE.Mesh(G(geo), matFaces);
      lames.name = 'gamma-lames';
      lames.castShadow = true;
      lames.receiveShadow = true;
      groupe.add(lames);
    } else {
      // repli : un maillage par morceau (plus d'appels de dessin, même rendu)
      console.warn('[gamma] fusion des lames impossible : maillages séparés.');
      lots.forEach((liste) => liste.forEach((g) => {
        const mesh = new THREE.Mesh(G(g), matFaces);
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        groupe.add(mesh);
      }));
    }
  });
  await ceder();

  // Gouttières : or en fusion qui monte, puis or poli figé (deux maillages, un seul visible)
  const matsFusion = [], matsPoli = [], meshesFusion = [], meshesPoli = [];
  const sommetsOr = [], centresOr = [];
  for (let i = 0; i < 4; i++) {
    const d = defs[i];
    const geoOr = G(d.or);
    const mf = M(orEnFusion({
      remplissage: 'bas', demiLongueur: Math.max(0.1, (d.orHaut - d.orBas) / 2), centre: (d.orHaut + d.orBas) / 2, uRemplissage: 0,
    }));
    // vernis à 0,18 (défaut 0,04, borné à 0,0525 par three) : sous or[1], le lobe du vernis
    // donnait un pic spéculaire de ~10⁴, un point blanc sans teinte au milieu de la lame
    const mp = M(orPoli({ embrase: 0, clearcoatRugosite: 0.18 }));
    const a = new THREE.Mesh(geoOr, mf), b = new THREE.Mesh(geoOr, mp);
    a.name = b.name = 'gamma-gouttiere-' + i;
    cadres[i].add(a);
    cadres[i].add(b);
    matsFusion.push(mf); matsPoli.push(mp); meshesFusion.push(a); meshesPoli.push(b);
    sommetsOr.push(d.orSommet.clone().applyMatrix4(cadres[i].matrix));
    centresOr.push(d.orCentre.clone().applyMatrix4(cadres[i].matrix));
  }

  // Proxys de survol (invisibles, intersectables)
  const matProxy = M(new THREE.MeshBasicMaterial({ visible: false }));
  const proxies = boites.map((b, i) => {
    const t = b.getSize(new THREE.Vector3()).addScalar(0.3);
    const c = b.getCenter(new THREE.Vector3());
    const geo = G(new THREE.BoxGeometry(Math.max(1.2, t.x), Math.min(t.y, 11.5), Math.max(0.8, t.z)));
    const proxy = new THREE.Mesh(geo, matProxy);
    proxy.position.set(c.x, Math.max(c.y, 4.4), c.z);
    proxy.name = 'gamma-proxy-' + i;
    cadres[i].add(proxy);
    return proxy;
  });
  const pommeaux = defs.map((d, i) => d.pommeau.clone().applyMatrix4(cadres[i].matrix));

  // ---------------------------------------------------------------- 5 bis. stèles-blasons (logos des logiciels)
  // Une stèle par lame, à droite de la lame vue depuis sa station, face à la caméra : titre de la
  // discipline et logos gravés, remplis d'or quand la station approche. Placée par rapport à la
  // caméra de station : elle tombe dans la zone libre du cadre, au-dessus du bloc HTML de droite.
  const sfC = Array.isArray(ctx.contenu && ctx.contenu.savoirFaire) ? ctx.contenu.savoirFaire : [];
  const steles = [];
  function poseStele(i, mode, aspect) {
    const P = POSE_STELE[mode] || POSE_STELE.paysage;
    let droite = P.droite;
    let fovV = FOV_STATION * DEG;                            // champ vertical de la caméra de station
    if (mode === 'portrait') {
      // centre du panneau vers 68 % de la largeur, quel que soit le téléphone (FOV compensé par le moteur, 6.5)
      const a = clamp(num(aspect, 0.5), 0.3, 1);
      fovV = Math.min(60 * DEG, 2 * Math.atan(Math.tan((FOV_STATION * DEG) / 2) * Math.sqrt(1.6 / a)));
      droite = clamp(0.37 * P.avance * Math.tan(fovV / 2) * a, 0.5, 1.8);
    } else {
      // centre du panneau vers 72-75 % de la largeur, décalage de cadre du moteur compris
      // (6.5 : + decalageCadre · largeur quand l'image est assez large). Finitions : le bord droit
      // du FÛT (pas seulement du panneau) s'arrête avant la colonne du rail, dont le nom du chapitre
      // actif occupe ~185 px CSS depuis le bord droit (avant : bord du panneau à 88 %, le nom
      // « SAVOIR-FAIRE » mordait sur le liseré d'or de la plaque aux quatre stations).
      const a = clamp(num(aspect, 1.6), 1, 3);
      const k = Math.tan((FOV_STATION * DEG) / 2) * a * P.avance;          // demi-largeur du cadre (m) à cette distance
      const decal = a >= 1.2 ? 2 * num(meta.decalageCadre, 0.08) : 0;       // en NDC
      const Wpx = (typeof window !== 'undefined' && window.innerWidth) || 1440;
      const bord = Math.min(0.76, 1 - (2 * 224) / Math.max(800, Wpx));     // NDC, avant le nom du rail
      const demiFut = (STELE.largeur / 2) * (P.echelle || 1) / k;
      const centre = Math.min(0.5, bord - demiFut);
      droite = clamp((centre - decal) * k, 0.7, 2.6);
    }
    const C = new THREE.Vector3(), T = new THREE.Vector3();
    poseOrbite(PHI_ORBITE[i], 0, C, T);
    T.copy(visees[i]);
    const av = T.clone().sub(C).normalize();               // axe de visée (3D)
    const f = T.sub(C).setY(0).normalize();
    const x = C.x + f.x * P.avance - f.z * droite;        // droite caméra : (−f.z, 0, f.x)
    const z = C.z + f.z * P.avance + f.x * droite;
    const e = P.echelle || 1;
    const sol = hauteur(x, z) - 0.04;
    let releve = P.releve;
    if (Number.isFinite(P.basPanneau)) {
      // le bas du panneau (centre) tombe à NDC y = basPanneau depuis la caméra de station :
      // repère caméra (av avant, d droite = av × Y, h haut = d × av), y_c = t · z_c
      const dl = Math.hypot(av.x, av.z) || 1;
      const dx = -av.z / dl, dz = av.x / dl;
      const hx = -dz * av.y, hy = dz * av.x - dx * av.z, hz = dx * av.y;
      const t = Math.tan(fovV / 2) * P.basPanneau;
      const qx = x - C.x, qz = z - C.z;
      const den = hy - t * av.y;
      if (Math.abs(den) > 1e-4) {
        const qy = (t * (qx * av.x + qz * av.z) - (qx * hx + qz * hz)) / den;
        // borné : la stèle reste enterrée (au moins 0,4 m de sa partie enfouie sous le sol) ;
        // portrait : jusqu'à 1 m au-dessus (son pied tombe toujours sous le bas de l'écran)
        const max = Number.isFinite(P.releveMax) ? P.releveMax : STELE.enfouie * e - 0.4;
        releve = clamp(C.y + qy - sol - STELE.panneau.y * e, P.releve, Math.max(P.releve, max));
      }
    }
    // course : descente qui enfouit toute la stèle (levée et descente, voir update)
    return { x, z, y: sol + releve, lacet: Math.atan2(C.x - x, C.z - z) + P.lacet, echelle: e, course: STELE.hauteur * e + releve + 0.3 };
  }
  function corpsStele() {
    const { largeur: L, epaisseur: E, hauteur: Hs, enfouie } = STELE;
    const Ht = Hs + enfouie;
    const geo = new THREE.BoxGeometry(L, Ht, E, 1, 1, 1);      // ecorner subdivise selon l'espacement
    ecorner(geo, { amplitude: 0.11, largeurArete: 0.18, graine: 91, espacement: basse ? 0.6 : 0.42, fissures: false, bruitFaces: 0.06 });
    // fût légèrement effilé en largeur seulement : la face avant reste plane sous le panneau
    // le bas du fût (derrière les blocs HTML) s'assombrit jusqu'à l'encre par l'attribut ao de pierre :
    // seule la tête de la stèle, autour du panneau, garde sa gravure lisible
    const p = geo.attributes.position;
    const ao = geo.attributes.ao;
    for (let k = 0; k < p.count; k++) {
      const t = (p.getY(k) + Ht / 2) / Ht;
      p.setX(k, p.getX(k) * (1 - 0.05 * t));
      const y = p.getY(k) + Ht / 2 - enfouie;
      p.setY(k, y);
      // tour 2 : le fût s'éteint juste sous le panneau (avant : de 2,2 à 3,35 m, le fût gravé et éclairé
      // descendait 120 px sous la plaque, derrière le titre et le texte du bloc HTML de droite)
      if (ao) ao.setX(k, ao.getX(k) * (0.04 + 0.96 * smoothstep(STELE.panneau.y - 0.6, STELE.panneau.y - 0.04, y)));
    }
    p.needsUpdate = true;
    if (ao) ao.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return geo;
  }
  let policeT = '900 100px Arial, sans-serif';
  try { policeT = (await promessePolice) || policeT; } catch (e) { /* repli */ }
  const texW = basse ? 448 : 640;
  const texH = Math.round(texW * STELE.panneau.h / STELE.panneau.l);
  const rayonSdf = basse ? 11 : 16;
  // pierre très sombre : sous la lumière d'or de la gouttière voisine, elle reste de l'encre et l'or ressort
  // (l'ao, qui porte le dégradé du fût, éteint toutes les lumières, reflets compris : sinon le
  // spéculaire de la lumière d'or voisine rallumait le bas de la stèle derrière le texte HTML)
  // Finitions : un matériau de fût par stèle (même programme, clé identique) pour uFocusStele :
  // hors de sa station, le fût s'éteint à 45 % (les stèles voisines, éclairées en or au bord du
  // cadre, passaient sous le rail et son compteur « 03 / 07 » et disputaient la vedette à la stèle active)
  // Tour 2 (lot gamma) : en paysage, sous le panneau, la moitié droite du fût se perd dans la nuit
  // (alpha, voir FONDU_STELE). Même éteint à l'encre, il descendait derrière le bloc HTML de détail
  // (titre, texte et puces posés sur la pierre, son arête droite coupant le titre) ; vu de la
  // station, le pied d'une stèle de 6 m tombe sous le bas de l'écran : aucun cadrage ne le remonte
  // au-dessus du bloc. Fondu entier, la plaque flottait comme un panneau sur pied (en II, la rapière
  // IV, au loin, passait juste dessous) : l'arête gauche reste donc posée au sol, et le bloc se lit
  // sur le fond de la scène. Téléphone (moins de 768 px, blocs empilés sous la stèle) : fût entier.
  // uFondu (un par stèle, réglé dans placerSteles) : bande verticale, puis plage en x
  const matCorpsStele = () => {
    const m = M(pierre({
      couleur: '#15171B', rugosite: 0.8, cle: 'gamma-stele-v2',
      etendre: (sh) => {
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec2 vSte;')
          .replace('void main() {', 'void main() {\n\tvSte = position.xy;');
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform float uFocusStele;\nuniform vec4 uFondu;\nvarying vec2 vSte;')
          .replace('#include <dithering_fragment>', [
            '#include <dithering_fragment>',
            '\tgl_FragColor.a *= 1.0 - ( 1.0 - smoothstep( uFondu.x, uFondu.y, vSte.y ) ) * smoothstep( uFondu.z, uFondu.w, vSte.x );',
            '\tif ( gl_FragColor.a < 0.004 ) discard;',
          ].join('\n'))
          .replace('#include <aomap_fragment>', [
            '#include <aomap_fragment>',
            '\t{',
            '\t\tfloat steK = smoothstep( 0.25, 0.85, vGAo ) * uFocusStele;',
            '\t\treflectedLight.directDiffuse *= steK;',
            '\t\treflectedLight.indirectDiffuse *= steK;',
            '\t\treflectedLight.directSpecular *= steK;',
            '\t\treflectedLight.indirectSpecular *= steK;',
            '\t}',
          ].join('\n'));
      },
    }));
    m.uniforms = Object.assign(m.uniforms || {}, {
      uFocusStele: { value: 1 }, uFondu: { value: new THREE.Vector4(-100, -99, -100, -99) },
    });
    m.transparent = true;                 // fondu du fût (paysage) ; le panneau, opaque, reste devant
    return m;
  };
  const geoCorpsStele = essayer('corps des steles', () => G(corpsStele()));
  const geoPanneauStele = G(new THREE.PlaneGeometry(STELE.panneau.l, STELE.panneau.h, 1, 1));
  geoPanneauStele.translate(0, STELE.panneau.y + STELE.panneau.h / 2, STELE.epaisseur / 2 + 0.016);
  for (let i = 0; i < 4; i++) {
    essayer('stele ' + i, () => {
      const sf = sfC[i] && typeof sfC[i] === 'object' ? sfC[i] : {};
      const titre = (typeof sf.titre === 'string' && sf.titre.trim()) || TITRES_DEFAUT[i];
      let logos = logosDepuis(sf.outils);
      if (!logos.length) logos = LOGOS_DEFAUT[i].slice();
      let sdf = null;
      try { sdf = textureSdf(dessinerPanneau({ W: texW, H: texH, numero: ROMAINS[i], titre, logos, police: policeT }), rayonSdf); }
      catch (e) { console.warn('[gamma] gravure du panneau ' + i + ' :', e); sdf = null; }
      if (sdf) autres.push(() => sdf.dispose());
      // plaque de granit noir poli (peu de hachures, reflets de l'env map) : l'or des logos ressort
      // nettement sur le fût de pierre gravée, même sous la lumière chaude de la gouttière voisine
      const mat = M(panneauGrave({
        sdf, couleurPierre: '#0B0C0E', uRemplissage: 0, zoneOr: [0, 1], metalRemplissage: 'or',
        profondeur: 0.035, largeur: STELE.panneau.l, hauteur: STELE.panneau.h, rugosite: 0.4, gravure: 0.3,
        envMapIntensity: 0.7,
      }));
      if (mat.uniforms && mat.uniforms.uCouleurRemplissage) mat.uniforms.uCouleurRemplissage.value.multiplyScalar(1.2);
      const st = new THREE.Group();
      st.name = 'gamma-stele-' + i;
      const matCorps = geoCorpsStele ? matCorpsStele() : null;
      if (geoCorpsStele) {
        const corps = new THREE.Mesh(geoCorpsStele, matCorps);
        corps.name = 'gamma-stele-corps-' + i;
        corps.receiveShadow = true;
        st.add(corps);
      }
      const pan = new THREE.Mesh(geoPanneauStele, mat);
      pan.name = 'gamma-stele-panneau-' + i;
      pan.receiveShadow = true;
      st.add(pan);
      const orBase = mat.uniforms && mat.uniforms.uCouleurRemplissage ? mat.uniforms.uCouleurRemplissage.value.clone() : null;
      groupe.add(st);
      // largeur estimée de l'étiquette HTML de la lame (px CSS : retrait 40, ~10 px par capitale,
      // ou la rangée de logos, 3 au plus) : sert au test de chevauchement des ancres
      const etiquette = 46 + Math.max(10.2 * titre.length, 26 * Math.min(3, logos.length) - 6);
      steles[i] = { groupe: st, mat, matCorps, orBase, survol: false, focus: 1, etiquette, yPose: 0, course: 8, levee: 1 };
    });
    await ceder();
  }
  // pose des stèles selon le cadre (recalculée quand le mode ou le rapport largeur / hauteur change)
  let modeStele = '', aspectStele = -1, largeurStele = -1;
  function placerSteles() {
    const cam = ctx.camera;
    const aspect = cam && Number.isFinite(cam.aspect) && cam.aspect > 0 ? cam.aspect : 1.6;
    const mode = aspect < 1 ? 'portrait' : 'paysage';
    const largeur = (typeof window !== 'undefined' && window.innerWidth) || 1440;   // le rail a une largeur fixe en px
    if (mode === modeStele && Math.abs(aspect - aspectStele) < 0.01 && Math.abs(largeur - largeurStele) < 24) return;
    modeStele = mode;
    aspectStele = aspect;
    largeurStele = largeur;
    // fondu dès que le bloc de détail est à droite : paysage, et tablette en portrait (768 px et
    // plus) ; téléphone : blocs empilés sous la stèle, le fût reste entier
    const fondu = mode === 'paysage' || largeur >= 768;
    steles.forEach((st, i) => {
      if (!st) return;
      const uF = st.matCorps && st.matCorps.uniforms && st.matCorps.uniforms.uFondu;
      if (uF) {
        const fx = FONDU_STELE.x[i] || FONDU_STELE.x[0];
        if (fondu) uF.value.set(FONDU_STELE.bande[0], FONDU_STELE.bande[1], fx[0], fx[1]);
        else uF.value.set(-100, -99, -100, -99);
      }
      const q = poseStele(i, mode, aspect);
      st.yPose = q.y;
      st.course = q.course;
      st.groupe.position.set(q.x, q.y - (1 - st.levee) * st.course, q.z);
      st.groupe.rotation.set(0, q.lacet, 0);
      st.groupe.scale.setScalar(q.echelle);
    });
  }
  placerSteles();
  // Tour 2 : levée et descente des stèles. Vue d'une station, la stèle de la lame opposée tombait
  // derrière le bloc HTML de droite et celle de la station précédente derrière le titre de gauche :
  // une stèle sort de terre pendant l'approche de sa station (avant que ses logos se remplissent
  // d'or) et y redescend pendant l'orbite vers la suivante. La première attend dès l'entrée, la
  // dernière reste levée pour la sortie. s : indice de station continu (0 en I, 3 en IV).
  function majLevees(p) {
    const s = (p - STATIONS[0]) / (STATIONS[1] - STATIONS[0]);
    steles.forEach((st, i) => {
      if (!st) return;
      const monte = i === 0 ? 1 : smoothstep(i - 0.85, i - 0.35, s);
      const descend = i === 3 ? 0 : smoothstep(i + 0.3, i + 0.8, s);
      st.levee = monte * (1 - descend);
      st.groupe.position.y = st.yPose - (1 - st.levee) * st.course;
      st.groupe.visible = st.levee > 0.002;      // enfouie : ni dessinée, ni survolable
    });
  }
  // Le segment a → b (repère du chapitre) traverse-t-il une stèle ? (test des plans dans le repère
  // de chaque stèle). Sert à masquer l'étiquette HTML d'une lame cachée derrière une stèle.
  const segA = new THREE.Vector3(), segB = new THREE.Vector3();
  function versStele(v, g, out) {
    const c = Math.cos(g.rotation.y), s = Math.sin(g.rotation.y), k = 1 / (g.scale.x || 1);
    const x = v.x - g.position.x, z = v.z - g.position.z;
    return out.set((x * c - z * s) * k, (v.y - g.position.y) * k, (x * s + z * c) * k);
  }
  function traverseStele(a, b) {
    const hx = STELE.largeur / 2, hz = STELE.epaisseur / 2 + 0.03, y0 = -STELE.enfouie, y1 = STELE.hauteur;
    for (const st of steles) {
      if (!st || !st.groupe.visible) continue;          // enfouie (levée et descente)
      versStele(a, st.groupe, segA);
      versStele(b, st.groupe, segB);
      let t0 = 0, t1 = 1, ok = true;
      const axes = [[segA.x, segB.x - segA.x, -hx, hx], [segA.y, segB.y - segA.y, y0, y1], [segA.z, segB.z - segA.z, -hz, hz]];
      for (const [o, d, mn, mx] of axes) {
        if (Math.abs(d) < 1e-9) { if (o < mn || o > mx) { ok = false; break; } continue; }
        let ta = (mn - o) / d, tb = (mx - o) / d;
        if (ta > tb) { const t = ta; ta = tb; tb = t; }
        if (ta > t0) t0 = ta;
        if (tb < t1) t1 = tb;
        if (t0 > t1) { ok = false; break; }
      }
      if (ok) return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- 5 ter. ancres utiles
  // Seules les étiquettes qui se lisent sont posées : la lame active (sauf si son étiquette mord sur
  // une plaque), et ses voisines dans l'ordre I-II-III-IV quand leur pommeau est dans le cadre utile,
  // non masqué par un objet plus proche (stèle, autre lame, autel), et que leur étiquette ne mord ni
  // sur une plaque de stèle, ni sur la colonne du rail, ni sur les blocs HTML du bas.
  // Téléphone : la lame active seule (même règle que les étendards de Ζ).
  const ancreScore = [0, 0, 0, 0];
  const ancreMontree = [false, false, false, false];
  const invCadres = cadres.map((c) => new THREE.Matrix4().copy(c.matrix).invert());
  const boiteAutel = new THREE.Box3(new THREE.Vector3(-1.7, -0.3, -1.05), new THREE.Vector3(2.75, 1.45, 1.05));
  const segL = new THREE.Vector3(), segM = new THREE.Vector3(), vEcran = new THREE.Vector3(), vCoin = new THREE.Vector3();
  const plaquesEcran = [0, 1, 2, 3].map(() => ({ ok: false, x0: 0, y0: 0, x1: 0, y1: 0 }));
  // le segment a → b coupe-t-il la boîte [mn, mx] ? (méthode des tranches)
  function segmentBoite(a, b, mn, mx) {
    let t0 = 0, t1 = 1;
    for (const c of ['x', 'y', 'z']) {
      const o = a[c], d = b[c] - a[c];
      if (Math.abs(d) < 1e-9) { if (o < mn[c] || o > mx[c]) return false; continue; }
      let ta = (mn[c] - o) / d, tb = (mx[c] - o) / d;
      if (ta > tb) { const t = ta; ta = tb; tb = t; }
      if (ta > t0) t0 = ta;
      if (tb < t1) t1 = tb;
      if (t0 > t1) return false;
    }
    return true;
  }
  // pommeau i caché, vu depuis a (repère du chapitre), par une stèle, une autre lame ou l'autel ?
  function pommeauMasque(a, i) {
    if (traverseStele(a, pommeaux[i])) return true;
    for (let j = 0; j < 4; j++) {
      if (j === i) continue;
      segL.copy(a).applyMatrix4(invCadres[j]);
      segM.copy(pommeaux[i]).applyMatrix4(invCadres[j]);
      if (!segmentBoite(segL, segM, boites[j].min, boites[j].max)) continue;
      for (const b of boitesFines[j]) if (segmentBoite(segL, segM, b.min, b.max)) return true;
    }
    return segmentBoite(a, pommeaux[i], boiteAutel.min, boiteAutel.max);
  }
  // point du repère du chapitre → px CSS (false : derrière la caméra)
  function versEcran(v, cam, W, H, out) {
    versMonde(v, vEcran);
    vEcran.project(cam);
    if (!(vEcran.z < 1) || !Number.isFinite(vEcran.x)) return false;
    out.x = (vEcran.x * 0.5 + 0.5) * W;
    out.y = (0.5 - vEcran.y * 0.5) * H;
    return true;
  }
  const pEcran = { x: 0, y: 0 };
  // rectangles écran des plaques (stèles devant la caméra, au moins en partie dans le cadre)
  function majPlaquesEcran(cam, W, H) {
    const { l, h, y } = STELE.panneau;
    const zf = STELE.epaisseur / 2 + 0.016;
    steles.forEach((st, i) => {
      const r = plaquesEcran[i];
      r.ok = false;
      if (!st || !st.groupe.visible) return;
      const g = st.groupe, c = Math.cos(g.rotation.y), s = Math.sin(g.rotation.y), k = g.scale.x || 1;
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (const xl of [-l / 2, l / 2]) {
        for (const yl of [y, y + h]) {
          vCoin.set(g.position.x + (xl * c + zf * s) * k, g.position.y + yl * k, g.position.z + (-xl * s + zf * c) * k);
          if (!versEcran(vCoin, cam, W, H, pEcran)) return;
          x0 = Math.min(x0, pEcran.x); x1 = Math.max(x1, pEcran.x);
          y0 = Math.min(y0, pEcran.y); y1 = Math.max(y1, pEcran.y);
        }
      }
      if (x1 < 0 || x0 > W || y1 < 0 || y0 > H) return;
      r.ok = true; r.x0 = x0; r.y0 = y0; r.x1 = x1; r.y1 = y1;
    });
  }
  // l'étiquette (rectangle a0..a1 / b0..b1, px CSS) mord-elle sur une plaque ?
  function surPlaque(a0, b0, a1, b1) {
    const m = 10;
    for (const r of plaquesEcran) {
      if (r.ok && a0 < r.x1 + m && a1 > r.x0 - m && b0 < r.y1 + m && b1 > r.y0 - m) return true;
    }
    return false;
  }
  // Rectangle écran de la lame active (sa boîte, et pour IV le carré de ses tracés de construction) :
  // l'étiquette d'une voisine ne se pose pas dessus (elle brouillait le héros secondaire du cadre,
  // ex. « III 3D » au milieu des cercles d'or de la rapière)
  const zoneActive = { ok: false, x0: 0, y0: 0, x1: 0, y1: 0 };
  const vLoc = new THREE.Vector3();
  const RT = 2.62 * ECHELLE_TRACES;
  const TRACES_MIN = new THREE.Vector3(-RT, CY_TRACES - RT, -0.7), TRACES_MAX = new THREE.Vector3(RT, CY_TRACES + RT, -0.7);
  function majZoneActive(actif, cam, W, H) {
    const z = zoneActive;
    z.ok = false;
    const b = boites[actif];
    if (!b || b.isEmpty()) return;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    const boites2 = actif === 3 ? [[b.min, b.max], [TRACES_MIN, TRACES_MAX]] : [[b.min, b.max]];
    for (const [mn, mx] of boites2) {
      for (const x of [mn.x, mx.x]) for (const y of [Math.max(mn.y, 0), mx.y]) for (const zz of [mn.z, mx.z]) {
        vLoc.set(x, y, zz).applyMatrix4(cadres[actif].matrix);
        if (!versEcran(vLoc, cam, W, H, pEcran)) return;
        x0 = Math.min(x0, pEcran.x); x1 = Math.max(x1, pEcran.x);
        y0 = Math.min(y0, pEcran.y); y1 = Math.max(y1, pEcran.y);
      }
    }
    z.ok = true; z.x0 = x0; z.y0 = y0; z.x1 = x1; z.y1 = y1;
  }
  function surZoneActive(a0, b0, a1, b1) {
    const z = zoneActive, m = 8;
    return z.ok && a0 < z.x1 + m && a1 > z.x0 - m && b0 < z.y1 + m && b1 > z.y0 - m;
  }
  function majAncresUtiles(actif, dt, instantane, p) {
    const cam = ctx.camera;
    if (!cam || !cam.position || !cam.projectionMatrix) return;
    const W = (typeof window !== 'undefined' && window.innerWidth) || 1280;
    const H = (typeof window !== 'undefined' && window.innerHeight) || 800;
    const mobile = W < 768;
    // Finitions : étiquettes posées seulement caméra posée sur la station (± 0,025 de p), pas
    // pendant l'orbite d'une lame à l'autre ni à l'entrée ou à la sortie (elles s'allumaient et
    // s'éteignaient au gré des plaques et des lames qui passaient devant)
    const calme = Number.isFinite(p) && Math.abs(p - STATIONS[actif]) < 0.025;
    tmpC.copy(cam.position).sub(origine);
    if (calme) { majPlaquesEcran(cam, W, H); majZoneActive(actif, cam, W, H); }
    for (let i = 0; i < 4; i++) {
      let ok = false;
      const voisine = Math.abs(i - actif) === 1;
      if (calme && (i === actif || (voisine && !mobile)) && versEcran(pommeaux[i], cam, W, H, pEcran)) {
        const x = pEcran.x, y = pEcran.y;
        // étiquette d'interface.js : de 36 px au-dessus à 42 px sous le point ;
        // à gauche du point près du bord droit (le rail)
        const larg = steles[i] && Number.isFinite(steles[i].etiquette) ? steles[i].etiquette : 200;
        const gauche = x + 30 + larg > W - (mobile ? 16 : 96);
        const a0 = gauche ? x - larg : x, a1 = gauche ? x : x + larg;
        const b0 = y - 36, b1 = y + 42;
        ok = !surPlaque(a0, b0, a1, b1);
        if (ok && i !== actif) {
          ok = x > 24 && a1 < W - 190 && y > 110 && b1 < 0.57 * H && !surZoneActive(a0, b0, a1, b1) && !pommeauMasque(tmpC, i);
        }
        if (typeof window !== 'undefined' && window.__gammaDebug) {
          window.__gammaDebug[i] = { x: Math.round(x), y: Math.round(y), plaque: surPlaque(a0, b0, a1, b1), zone: surZoneActive(a0, b0, a1, b1), masque: pommeauMasque(tmpC, i), ok };
        }
      } else if (typeof window !== 'undefined' && window.__gammaDebug) {
        window.__gammaDebug[i] = null;
      }
      // petit filtre temporel (pas de clignotement aux limites)
      ancreScore[i] = instantane ? (ok ? 1 : 0) : damp(ancreScore[i], ok ? 1 : 0, 12, dt);
      ancreMontree[i] = ancreMontree[i] ? ancreScore[i] > 0.35 : ancreScore[i] > 0.65;
    }
  }

  // ---------------------------------------------------------------- 6. lame II : six copies fantômes
  const nFantomes = basse ? 3 : 6;
  let fantomes = null, matFantome = null;
  const pivotII = defs[1].pivot.clone();
  const mT = new THREE.Matrix4().makeTranslation(pivotII.x, pivotII.y, pivotII.z);
  const mTi = new THREE.Matrix4().makeTranslation(-pivotII.x, -pivotII.y, -pivotII.z);
  const mR = new THREE.Matrix4(), mK = new THREE.Matrix4();
  function majFantomes(ecart) {
    if (!fantomes) return;
    for (let k = 0; k < nFantomes; k++) {
      mR.makeRotationZ(-(k + 1) * 4 * DEG * ecart);
      mK.copy(mT).multiply(mR).multiply(mTi);
      fantomes.setMatrixAt(k, mK);
    }
    fantomes.instanceMatrix.needsUpdate = true;
  }
  essayer('fantomes', () => {
    const src = nonIndexee(defs[1].corps);
    const geo = G(new THREE.BufferGeometry());
    geo.setAttribute('position', src.attributes.position.clone());
    geo.setAttribute('normal', src.attributes.normal.clone());
    if (src !== defs[1].corps) src.dispose();
    const op = [0.16, 0.12, 0.09, 0.065, 0.045, 0.03];
    const ops = new Float32Array(nFantomes);
    for (let k = 0; k < nFantomes; k++) ops[k] = basse ? op[k * 2] : op[k];
    geo.setAttribute('aOpacite', new THREE.InstancedBufferAttribute(ops, 1));
    // tour 2 : voile argent teinté d'ivoire or pâle à 20 %, opacité de moitié (GAIN_FANTOME), et
    // effacé sous 3,5 m (bas du voile au-dessus de 0,7 H) : il délavait la moitié gauche du cadre en gris laiteux jusqu'au bloc de titre
    // (lot gamma : teinte 20 → 35 % d'or pâle, les filets restaient gris-blanc sur le ciel bleu nuit)
    const uni = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uCouleur: { value: new THREE.Color(COUL.argent).lerp(new THREE.Color(COUL.orBlanc), 0.35) },
      uGain: { value: GAIN_FANTOME[0] }, uBas: { value: 3.5 },
    }]);
    uni.uFlash = U.uFlash;
    matFantome = M(new THREE.ShaderMaterial({
      uniforms: uni, vertexShader: FANTOME_VERT, fragmentShader: FANTOME_FRAG,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: true,
      forceSinglePass: true,                     // additif : une seule passe suffit (pas de tri dos/face)
    }));
    matFantome.customProgramCacheKey = () => 'gamma-fantomes-v2';
    fantomes = new THREE.InstancedMesh(geo, matFantome, nFantomes);
    fantomes.name = 'gamma-fantomes';
    fantomes.frustumCulled = false;
    majFantomes(1);
    cadres[1].add(fantomes);
    autres.push(() => fantomes.dispose());
  });

  // ---------------------------------------------------------------- 7. effets « fil d'or »
  // rapport px physiques / px CSS, relu au rendu (le moteur adapte le DPR en cours de route)
  const uDprFx = { value: 1 };
  try { if (ctx.renderer && typeof ctx.renderer.getPixelRatio === 'function') uDprFx.value = ctx.renderer.getPixelRatio() || 1; } catch (e) { /* défaut */ }
  const majDprFx = (renderer) => {
    try { const d = renderer && typeof renderer.getPixelRatio === 'function' ? renderer.getPixelRatio() : 1; uDprFx.value = d > 0 ? d : 1; } catch (e) { /* défaut */ }
  };
  const uResolutionFx = U.uResolution && U.uResolution.value ? U.uResolution : { value: new THREE.Vector2(1, 1) };
  function matFx(mode, extra = {}) {
    const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uMode: { value: mode }, uTaille: { value: 0.06 }, uHauteurLame: { value: L_LAME[2] }, uTrace: { value: 0 },
      uCouleur: { value: new THREE.Color(1, 1, 1) }, uCouleurTete: { value: new THREE.Color(1, 1, 1) },
      uOpacite: { value: 1 }, uActif: { value: 0 }, uCellule: { value: new THREE.Vector2(1, 1) },
      uLargeur: { value: 0 },                    // rubans : largeur en px CSS (0 : points)
    }]);
    uniforms.uTemps = U.uTemps;
    uniforms.uProjEchelle = U.uProjEchelle;
    uniforms.uFlash = U.uFlash;
    uniforms.uScan = uLames.uScan;
    uniforms.uResolution = uResolutionFx;
    uniforms.uDpr = uDprFx;
    uniforms.uAtlas = { value: null };
    Object.assign(uniforms, extra);              // après la fusion : textures et uniforms partagés non clonés
    // DoubleSide : les rubans ne dépendent pas du sens des faces ; additif : une seule passe
    const m = new THREE.ShaderMaterial({
      uniforms, vertexShader: FX_VERT, fragmentShader: FX_FRAG,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: true,
      side: THREE.DoubleSide, forceSinglePass: true,
    });
    m.defaultAttributeValues = Object.assign({}, m.defaultAttributeValues, {
      aTrace: [0], aDonnee: [0, 0, 0, 0], aAutre: [0, 0, 0], aRuban: [0, 0],
    });
    m.customProgramCacheKey = () => 'gamma-fx-v2';
    return M(m);
  }

  // Lame III : plus d'arêtes ni de sommets filaires (tour 2, lot gamma). Évidée au-dessus du balayage,
  // la lame n'était plus qu'un cadre de fils d'or autour du vide : un fil de fer de sélection, vu aussi
  // depuis la station I derrière le bloc HTML de droite. La lame reste pleine (ébauche d'acier brut au-dessus
  // de la ligne, voir injecterLames) ; seules ses arêtes modelées, ses biseaux d'acier, se lisent.
  // Hors de la station III, l'ébauche et la ligne de balayage s'éteignent (focusIII, voir update).
  const scanBase = uLames.uScanCouleur.value.clone();
  let focusIII = 1;

  // Lame IV : tracés de construction (cercles de la suite de φ, spirale d'or, diagonales)
  let matTraces = null, tracesIV = null;
  essayer('traces IV', () => {
    const segs = [], tr = [], don = [];
    const cx = 0, cy = CY_TRACES, Z = -0.7, S = ECHELLE_TRACES;
    const sx = (x) => cx + (x - cx) * S, sy = (y) => cy + (y - cy) * S;     // échelle autour du centre
    const poly = (pts, delai) => {
      let L = 0;
      const acc = [0];
      for (let k = 1; k < pts.length; k++) { L += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]); acc.push(L); }
      if (L <= 0) return;
      for (let k = 0; k < pts.length - 1; k++) {
        segs.push(sx(pts[k][0]), sy(pts[k][1]), Z, sx(pts[k + 1][0]), sy(pts[k + 1][1]), Z);
        tr.push(acc[k] / L, acc[k + 1] / L);
        don.push(delai, 0, 0, 0, delai, 0, 0, 0);
      }
    };
    [0.38, 0.62, 1.0, 1.62, 2.62].forEach((r, k) => {
      const pts = [];
      const n = basse ? 48 : 96;
      for (let j = 0; j <= n; j++) { const a = Math.PI / 2 + (j / n) * DEUX_PI; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
      poly(pts, k * 0.09);
    });
    {
      const pts = [];
      const b = Math.log(1.618034) / (Math.PI / 2);
      const tMax = Math.log(2.62 / 0.05) / b;
      const n = basse ? 70 : 140;
      for (let j = 0; j <= n; j++) { const th = (tMax * j) / n, r = 0.05 * Math.exp(b * th); pts.push([cx + r * Math.cos(th + 0.3), cy + r * Math.sin(th + 0.3)]); }
      poly(pts, 0.2);
    }
    poly([[cx - 2.62, cy - 1.62], [cx + 2.62, cy + 1.62]], 0.42);
    poly([[cx - 2.62, cy + 1.62], [cx + 2.62, cy - 1.62]], 0.48);
    // segments (paires de sommets, jamais envoyés au GPU), convertis en rubans écran
    const src = new THREE.BufferGeometry();
    src.setAttribute('position', new THREE.BufferAttribute(new Float32Array(segs), 3));
    src.setAttribute('aTrace', new THREE.BufferAttribute(new Float32Array(tr), 1));
    src.setAttribute('aDonnee', new THREE.BufferAttribute(new Float32Array(don), 4));
    // fil d'or fin (spec : 1 px) : 1,25 px CSS, bords anticrénelés
    matTraces = matFx(2, {
      uCouleur: { value: new THREE.Color(COUL.orUI).multiplyScalar(1.4) },
      uCouleurTete: { value: new THREE.Color(COUL.orBlanc).multiplyScalar(5) },
      uOpacite: { value: 0.8 },
      uLargeur: { value: 1.25 },
    });
    tracesIV = new THREE.Mesh(G(rubans(src)), matTraces);
    tracesIV.name = 'gamma-traces-iv';
    tracesIV.onBeforeRender = majDprFx;
    cadres[3].add(tracesIV);
  });

  // Lame I : 40 braises-glyphes { } ; < / > ( ) = qui tournent entre y = 5,6 et y = 8,4 autour de la garde
  // (tour 2 : 6 → 9 m avant ; elles montaient jusqu'au bord haut de l'écran, sur la pastille du chrome)
  let matBraises = null;
  essayer('braises I', () => {
    const atlas = atlasGlyphes({ glyphes: '{};</>()=', police: '500 96px "JetBrains Mono"', couleur: '#FFB21E' });
    const liste = atlas.glyphes || Array.from('{};</>()=');
    const r = alea(4021);
    const n = 40;
    const pos = new Float32Array(n * 3), don = new Float32Array(n * 4);
    for (let k = 0; k < n; k++) {
      const uv = atlas.uv(liste[Math.floor(r() * liste.length) % liste.length]);
      pos[k * 3] = 0.75 + r() * 1.35;
      pos[k * 3 + 1] = 0;
      pos[k * 3 + 2] = r() * DEUX_PI;
      don[k * 4] = uv.u0; don[k * 4 + 1] = uv.v0; don[k * 4 + 2] = r(); don[k * 4 + 3] = 0.75 + r() * 0.7;
    }
    const geo = G(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aDonnee', new THREE.BufferAttribute(don, 4));
    const c0 = atlas.uv(liste[0]);
    matBraises = matFx(3, {
      uAtlas: { value: atlas.texture },
      uCellule: { value: new THREE.Vector2(c0.du, c0.dv) },
      // 2,2 puis 1,5 : glyphes encore orange cramé sous le bloom (× 2,2 sur la lame active) ;
      // à 1,0 ils restent des braises d'or lisibles, au second plan de la stèle
      uCouleur: { value: new THREE.Color(1.0, 1.0, 1.0) },
      uTaille: { value: 0.38 },
    });
    const braises = new THREE.Points(geo, matBraises);
    braises.name = 'gamma-braises-i';
    braises.frustumCulled = false;
    cadres[0].add(braises);
  });
  // les sources des lames ne servent plus (les gouttières gardent leur géométrie)
  for (const d of defs) {
    d.corps.dispose();
    for (const pc of d.pieces) pc.geo.dispose();
  }
  await ceder();

  // ---------------------------------------------------------------- 8. le Trait (état roche)
  let traitP = null, traitS = null;
  const branches = [];
  let uMontee = 0.5;
  essayer('trait', () => {
    const pts = [[-20, 40], [-10, 34], [-16, 26], [-6, 20], [-12, 14], [0, 11]].map(([x, z]) => new THREE.Vector3(x, 0, z));
    for (let k = 1; k <= 36; k++) { const a = k * 10 * DEG; pts.push(new THREE.Vector3(R_ANNEAU * Math.sin(a), 0, R_ANNEAU * Math.cos(a))); }
    traitP = creerTrait(ctx, {
      points: pts, anguleux: true, eclair: { niveaux: 3, amplitude: 0.12, segMin: 3, segMax: 6 },
      plagesSol: [[0, pts.length - 1]], sol: solTrait, rayon: [0.075, 0.2], rayonMinPx: 1.3,
      etat: 'roche', etincelles: true, graine: 3,
    });
    traitP.mesh.name = 'gamma-trait';
    groupe.add(traitP.mesh);
    traits.push(traitP);
    uMontee = traitP.uDe(5);
  });
  essayer('trait de sortie', () => {
    // dernier point 4 m sous le niveau moyen de la mer (spec : y = −40) : la houle de Gerstner
    // (±3,3 m) ne laisse jamais la pointe suspendue au-dessus d'un creux
    const pts = [
      new THREE.Vector3(11, 0, 0), new THREE.Vector3(20, 0, 2), new THREE.Vector3(30, 0, -1), new THREE.Vector3(36, 0, 1),
      new THREE.Vector3(37.05, hautSol(X_BORD - 1, 0.6) - 1.0, 0.6), new THREE.Vector3(37.5, -15, 0), new THREE.Vector3(38, Y_MER - 4, 1),
    ];
    traitS = creerTrait(ctx, {
      points: pts, anguleux: true, eclair: { niveaux: 3, amplitude: 0.05, segMin: 3, segMax: 6 },
      plagesSol: [[0, 3]], sol: solTrait, rayon: [0.06, 0.16], rayonMinPx: 1.3,
      etat: 'roche', etincelles: true, graine: 9,
    });
    traitS.mesh.name = 'gamma-trait-sortie';
    groupe.add(traitS.mesh);
    traits.push(traitS);
  });
  for (let i = 0; i < 4; i++) {
    essayer('branche ' + i, () => {
      const a = new THREE.Vector3(R_ANNEAU * Math.sin(PHI[i]), 0, R_ANNEAU * Math.cos(PHI[i]));
      const b = new THREE.Vector3((R_LAME + 0.12) * Math.sin(PHI[i]), 0, (R_LAME + 0.12) * Math.cos(PHI[i]));
      const br = creerBranche(ctx, a, b, { sol: solTrait, etat: 'roche', etincelles: false, eclatPointe: false, rayon: [0.05, 0.13], graine: 21 + i });
      br.mesh.name = 'gamma-branche-' + i;
      groupe.add(br.mesh);
      traits.push(br);
      branches[i] = br;
    });
  }
  const pCercle = (phi) => P_MONTEE + (P_CERCLE - P_MONTEE) * ((((phi % DEUX_PI) + DEUX_PI) % DEUX_PI) / DEUX_PI);
  const debutsBranche = PHI.map((phi, i) => Math.max(STATIONS[i] - 0.07, pCercle(phi) + 0.004));
  await ceder();

  // ---------------------------------------------------------------- 9. herbe, pierres, rochers
  essayer('herbe', () => {
    const zone = (r) => {
      for (let k = 0; k < 10; k++) {
        const a = r() * DEUX_PI, d = 6 + Math.sqrt(r()) * 24;
        const x = Math.sin(a) * d, z = Math.cos(a) * d;
        if (Math.abs(d - R_ANNEAU) < 0.6) continue;            // laisse le cercle d'or lisible
        if (x > xBord(z) - 2.5) continue;
        return { x, z };
      }
      return { x: -20, z: 20 };
    };
    const h = herbe(ctx, { nombre: basse ? 1000 : 4000, zone, sol: hauteur, hauteur: [0.3, 0.7], couleurs: ['#5E636B', '#A9AFB7'], graine: 13 });
    h.name = 'gamma-herbe';
    groupe.add(h);
    autres.push(() => { if (h.userData && typeof h.userData.dispose === 'function') h.userData.dispose(); h.dispose(); });
  });

  // secteurs laissés libres (passage de la caméra, du Trait)
  const interdits = [[70, 125], [265, 312], [318, 346]].map(([a, b]) => [a * DEG, b * DEG]);
  const libre = (a) => { const d = ((a % DEUX_PI) + DEUX_PI) % DEUX_PI; return !interdits.some(([x, y]) => d >= x && d <= y); };
  essayer('pierres levees', () => {
    const geo = new THREE.BoxGeometry(0.62, 1, 0.38, 3, 5, 2);
    ecorner(geo, { amplitude: 0.07, largeurArete: 0.12, graine: 61, espacement: 0.12 });
    const p = geo.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const t = p.getY(k) + 0.5;
      p.setX(k, p.getX(k) * (1 - 0.25 * t));
      p.setZ(k, p.getZ(k) * (1 - 0.18 * t));
      p.setY(k, t);
    }
    geo.computeVertexNormals();
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    G(geo);
    const r = alea(1777);
    const tf = [];
    let tombees = 0;
    for (let k = 0; k < 24 && tf.length < 14; k++) {
      const a = ((k + 0.25 + r() * 0.5) / 24) * DEUX_PI;
      if (!libre(a)) continue;
      const rr = 19 + (r() - 0.5) * 1.6;
      const x = Math.sin(a) * rr, z = Math.cos(a) * rr;
      const s = 1 + r() * 1.8;
      const tombe = tombees < 4 && (r() < 0.32 || tf.length - tombees >= 10);
      if (tombe) tombees++;
      tf.push({
        position: [x, hauteur(x, z) + (tombe ? 0.1 * s : -0.12), z],
        rotation: tombe ? [1.42 + r() * 0.2, r() * DEUX_PI, (r() - 0.5) * 0.3] : [(r() - 0.5) * 0.12, r() * DEUX_PI, (r() - 0.5) * 0.12],
        scale: [s * (0.8 + r() * 0.5), s, s * (0.8 + r() * 0.4)],
      });
    }
    const mesh = instancier(geo, matSol, tf);
    mesh.name = 'gamma-pierres';
    mesh.receiveShadow = true;
    groupe.add(mesh);
    autres.push(() => mesh.dispose());
  });
  essayer('rochers', () => {
    const geo = G(rochers(1, { detail: 1, amplitude: 0.4, graine: 71 })[0]);
    const r = alea(1913);
    const tf = [];
    const pose = (x, z, s) => tf.push({ position: [x, hauteur(x, z) - 0.02 * s, z], rotation: [(r() - 0.5) * 0.6, r() * DEUX_PI, (r() - 0.5) * 0.6], scale: s });
    for (let i = 0; i < 4; i++) {                                     // éclats au pied des lames
      const px = R_LAME * Math.sin(PHI[i]), pz = R_LAME * Math.cos(PHI[i]);
      for (let k = 0; k < 4; k++) { const a = r() * DEUX_PI, d = 0.75 + r() * 0.6; pose(px + Math.sin(a) * d, pz + Math.cos(a) * d, 0.22 + r() * 0.3); }
    }
    for (let k = 0; k < 6; k++) { const a = r() * DEUX_PI, d = 1.9 + r() * 0.8; pose(Math.sin(a) * d, Math.cos(a) * d, 0.3 + r() * 0.3); }
    let essais = 0;
    while (tf.length < (basse ? 30 : 36) && essais++ < 80) {
      const a = r() * DEUX_PI, d = 12 + r() * 16;
      if (!libre(a) || Math.abs(d - R_ANNEAU) < 1.2) continue;
      const x = Math.sin(a) * d, z = Math.cos(a) * d;
      if (x > xBord(z) - 3) continue;
      pose(x, z, 0.3 + r() * 0.6);
    }
    const mesh = instancier(geo, matSol, tf);
    mesh.name = 'gamma-rochers';
    mesh.receiveShadow = true;
    groupe.add(mesh);
    autres.push(() => mesh.dispose());
  });
  await ceder();

  // ---------------------------------------------------------------- 10. silhouettes lointaines
  essayer('gardien', () => {
    const g = carte(ctx, 'gardien', { hauteur: 220, position: new THREE.Vector3(-205, -20, -564) });   // dans l'axe de la lame I
    groupe.add(g);
    autres.push(() => { if (g.userData && typeof g.userData.dispose === 'function') g.userData.dispose(); });
  });
  essayer('epees', () => {
    const r = alea(1303);
    const liste = [];
    for (let k = 0; k < 12; k++) {
      let az = ((k + 0.2 + r() * 0.6) / 12) * DEUX_PI;
      let ec = ((az - PHI[0]) % DEUX_PI + DEUX_PI * 1.5) % DEUX_PI - Math.PI;
      if (Math.abs(ec) < 0.18) az += ec >= 0 ? 0.2 : -0.2;            // le gardien reste seul dans son axe
      const d = 450 + r() * 250;
      liste.push({ x: Math.sin(az) * d, y: -22 - r() * 18, z: Math.cos(az) * d, hauteur: 60 + Math.pow(r(), 1.4) * 240, incl: (r() - 0.5) * 0.42 });
    }
    // texture partagée de la carte « epees » (cache de silhouettes.js)
    let tex = null, texel = null, ratio = 0.3;
    try {
      const tmp = carte(ctx, 'epees', { hauteur: 100 });
      const u = tmp && tmp.material && tmp.material.uniforms;
      if (u && u.uCarte && u.uCarte.value) {
        tex = u.uCarte.value;
        texel = u.uTexel && u.uTexel.value ? u.uTexel.value.clone() : new THREE.Vector2(1 / 512, 1 / 1024);
        ratio = tmp.scale.x / Math.max(1e-3, tmp.scale.y);
      }
      if (tmp && tmp.userData && typeof tmp.userData.dispose === 'function') tmp.userData.dispose();
    } catch (e) { tex = null; }
    if (!tex) {
      for (const e of liste) {
        const m = carte(ctx, 'epees', { hauteur: e.hauteur, position: new THREE.Vector3(e.x, e.y, e.z), inclinaison: e.incl });
        groupe.add(m);
        autres.push(() => { if (m.userData && typeof m.userData.dispose === 'function') m.userData.dispose(); });
      }
      return;
    }
    const n = liste.length;
    const pos = new Float32Array(n * 12), uv = new Float32Array(n * 8), base = new Float32Array(n * 12), cartes = new Float32Array(n * 12);
    const idx = [];
    const coins = [[-0.5, 0, 0, 0], [0.5, 0, 1, 0], [0.5, 1, 1, 1], [-0.5, 1, 0, 1]];
    liste.forEach((e, k) => {
      for (let c = 0; c < 4; c++) {
        const o = k * 4 + c;
        pos[o * 3] = coins[c][0]; pos[o * 3 + 1] = coins[c][1]; pos[o * 3 + 2] = 0;
        uv[o * 2] = coins[c][2]; uv[o * 2 + 1] = coins[c][3];
        base[o * 3] = e.x; base[o * 3 + 1] = e.y; base[o * 3 + 2] = e.z;
        cartes[o * 3] = e.hauteur * ratio; cartes[o * 3 + 1] = e.hauteur; cartes[o * 3 + 2] = e.incl;
      }
      idx.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4, k * 4 + 2, k * 4 + 3);
    });
    const geo = G(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('aBase', new THREE.BufferAttribute(base, 3));
    geo.setAttribute('aCarte', new THREE.BufferAttribute(cartes, 3));
    geo.setIndex(idx);
    const mat = M(new THREE.ShaderMaterial({
      uniforms: {
        uCarte: { value: tex }, uTexel: { value: texel }, uOpaciteRepos: { value: 0.12 },
        uFlash: U.uFlash, uFlashLent: U.uFlashLent, uFlashDir: U.uFlashDir,
        uEncre: { value: new THREE.Color(COUL.encre) }, uLisere: { value: new THREE.Color(COUL.glace) }, uPied: { value: 0.12 },
      },
      vertexShader: EPEES_VERT, fragmentShader: EPEES_FRAG,
      transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
      forceSinglePass: true,                     // cartes plates : une seule passe (pas de tri dos/face)
    }));
    mat.customProgramCacheKey = () => 'gamma-epees-v1';
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'gamma-epees';
    mesh.renderOrder = -1;
    mesh.frustumCulled = false;
    groupe.add(mesh);
  });

  // proxy du sol : TOURNER (glisser) ; un clic y appelle la foudre à l'endroit visé
  const geoProxySol = G(terrain({ taille: [84, 84], segments: [18, 18], hauteur: (x, z) => hauteur(x, z) + 0.05, ao: false }));
  const proxySol = new THREE.Mesh(geoProxySol, matProxy);
  proxySol.name = 'gamma-proxy-sol';
  groupe.add(proxySol);

  // ---------------------------------------------------------------- 11. caméra (orbite)
  const posI = new THREE.Vector3(), cibI = new THREE.Vector3(), posIV = new THREE.Vector3(), cibIV = new THREE.Vector3();
  poseOrbite(PHI_ORBITE[0], 0, posI, cibI);
  poseOrbite(PHI_ORBITE[3], 0, posIV, cibIV);
  cibI.copy(visees[0]);
  cibIV.copy(visees[3]);
  const A = (v) => [v.x, v.y, v.z];
  const clesEntree = imagesCles(
    [0, 0.06, 0.13, 0.19, 0.2],
    [[-17, 1.2, 36], [-19.5, 2.1, 19], [-15.2, 2.5, -2.5], A(posI), A(posI)],
    [[-6, 3, 14], [-4.5, 3.4, 5], [-3.0, 4.6, -3.5], A(cibI), A(cibI)],
  );
  // Sortie : la caméra recule derrière le départ du Trait (p 0,845), le chasse jusqu'au bord
  // (la pose de spec « p 0,84 » est jouée quand la pointe y arrive, vers 0,885), puis plonge.
  const clesSortie = imagesCles(
    [0.77, 0.78, 0.81, 0.845, 0.885, 0.93, 1.0],
    [A(posIV), A(posIV), [15.2, 2.9, -5.0], [9.6, 3.5, 4.6], [30.0, 3.6, 1.6], [37, 6, 0.5], [37.8, -20, 0.8]],
    [A(cibIV), A(cibIV), [25, 0.6, 1.5], [24, -0.2, 0.2], [38.5, -4.5, 0.6], [38.5, -30, 0.8], [38.5, -30, 0.8]],
  );
  const MAX_G = 30 * DEG;
  const glisse = { actif: false, x0: 0, base: 0, engage: false };
  const rotG = { x: 0, v: 0 };
  const camLocale = new THREE.Vector3(-17, 1.2, 36);

  function camera(p, out) {
    out = out || {};
    if (!out.position || !out.position.isVector3) out.position = new THREE.Vector3();
    if (!out.cible || !out.cible.isVector3) out.cible = new THREE.Vector3();
    p = clamp(num(p, 0), 0, 1);
    if (p < STATIONS[0]) evaluerCles(clesEntree, p, out.position, out.cible);
    else if (p > STATIONS[3]) evaluerCles(clesSortie, p, out.position, out.cible);
    else {
      // orbite : position de la spec ; la cible glisse d'une lame à l'autre (elle balaie l'autel)
      const o = phiContinu(p);
      poseOrbite(o.phi, o.bosse, out.position, out.cible);
      out.cible.lerpVectors(visees[o.k], visees[o.k + 1], o.te);
      out.cible.y += o.bosse * 0.5;
    }
    // FOV : 35 en entrée, FOV_STATION sur les lames, 52 dans la chute (p 0,9 → 0,98)
    out.fov = p < 0.5
      ? lerp(35, FOV_STATION, smoothstep(0.02, 0.19, p))
      : lerp(FOV_STATION, 52, smoothstep(0.9, 0.98, p));
    out.roulis = 0.035 * smoothstep(0.9, 1.0, p);      // radians
    // glisser horizontal : rotation libre de ±30° autour du centre
    const a = rotG.x * smoothstep(0.03, 0.12, p) * (1 - smoothstep(0.79, 0.86, p));
    if (Math.abs(a) > 1e-5) { tournerY(out.position, a); tournerY(out.cible, a); }
    camLocale.copy(out.position);
    return out;
  }

  function majGlisser(s, dt) {
    if (s && s.presse && Number.isFinite(s.x)) {
      if (!glisse.actif) { glisse.actif = true; glisse.x0 = s.x; glisse.base = rotG.x; glisse.engage = false; }
      const dx = s.x - glisse.x0;
      if (!glisse.engage && Math.abs(dx) > 0.02) glisse.engage = true;
      if (glisse.engage) {
        const cible = MAX_G * Math.tanh((glisse.base - dx * 0.6) / MAX_G);
        const avant = rotG.x;
        rotG.x = damp(rotG.x, cible, 20, dt);
        rotG.v = dt > 0 ? (rotG.x - avant) / dt : 0;
      }
    } else {
      glisse.actif = false;
      ressort(rotG, 0, 42, 1, dt);                    // retour en place en ≈ 0,8 s
    }
  }

  // ---------------------------------------------------------------- 12. ambiance (6.6.3)
  const dirLune = contreJour(PHI[0], new THREE.Vector3());
  const spotPos = new THREE.Vector3(), spotCible = new THREE.Vector3();
  {
    const px = R_LAME * Math.sin(PHI[0]), pz = R_LAME * Math.cos(PHI[0]);
    const dx = posI.x - px, dz = posI.z - pz, l = Math.hypot(dx, dz) || 1;
    spotPos.set(milieux[0].x + (dx / l) * 4, Y_PIED + 14, milieux[0].z + (dz / l) * 4);
    spotCible.copy(milieux[0]);
  }
  // Valeurs de la fiche 3.3 relevées (marge de ±50 %, 0.3) pour approcher la luminance moyenne
  // de D4 (0,10 à 0,16, panneau ?debug ; mesurée à 0,064 avec les valeurs de la fiche) :
  // hemi 0,3 → 0,45, lune 0,85 → 1,1, spot 900 → 1 150 cd, or 220 / 160 → 260 / 190 cd,
  // exposition 1,05 → 1,3, ciel plus clair et lueur interne 0,28 (le ciel fait la moitié du cadre).
  const ambiance = {
    brouillard: { couleur: '#D29470', densite: 0.005 },
    // Intégration : retour aux valeurs de la fiche. Le relèvement de +50 % venait d'une mesure faussée
    // (pixels NaN de l'herbe propagés par le bloom : écran noirci par blocs, luminance sous-estimée).
    hemi: { ciel: '#B4C2E0', sol: '#6E4C3C', intensite: 1.0 },
    lune: { couleur: '#FFC48A', intensite: 2.2, direction: [dirLune.x, dirLune.y, dirLune.z] },   // soleil couchant
    or: [
      { position: [0, 2.0, 0], suitTrait: false, couleur: '#FFB21E', intensite: 220, distance: 26 },
      { position: A(centresOr[0]), suitTrait: false, couleur: '#FFB21E', intensite: 40, distance: 22 },   // OMEGA : 160 brûlait la lame active sous le bloom,
    ],
    spot: { intensite: 900, couleur: '#FFF1D6', position: A(spotPos), cible: A(spotCible), angle: 18, penombre: 0.6, distance: 60 },
    // finitions : lueur interne 0,14 → 0,26. Les reflets cramés retirés (plafond spéculaire, braises,
    // fils de la lame III) faisaient tomber la moyenne à 0,12 ; le ciel d'orage, plus clair derrière
    // les silhouettes, la remonte sans point chaud et détache lames et stèles (contraste, pas de boue)
    ciel: { visible: true, lueurInterne: 0.05 },
    pluie: { mode: 'off', intensite: 0, vent: 20, vitesse: 18 },
    eclairs: { actifs: true, intervalle: [7, 12], azimut: [-70, 70], distance: [160, 420], clic: true },
    ombre: { centre: [0, 5, 0], taille: 34 },
    parallaxe: 1,
    decalageCadre: 0.08,
    post: {
      exposition: 0.95, bloom: { force: 0.55, rayon: 0.45, seuil: 0.95 },
      contraste: 1.1, saturation: 1.12, vignette: 0.28, grain: 0.015, ca: 0.001, hachures: 0.02,
    },
    son: { accord: 'Dm', pluie: 0, vent: 0.9, passeBas: 18000, reverb: 'exterieur', couches: { bulles: false, sonar: false, choeur: false } },
  };

  // ---------------------------------------------------------------- 13. interactions (6.8.3)
  const etats = PHI.map(() => ({ survol: false, pulse: 0, fige: false, tFige: 9, remplissage: 0 }));
  let traceT = 0;
  const allerStation = (i) => {
    try { if (ctx.bus) ctx.bus.dispatchEvent(new CustomEvent('aller', { detail: { chapitre: meta.id, station: i } })); } catch (e) { /* rien */ }
  };
  if (typeof ctx.interactif === 'function') {
    proxies.forEach((proxy, i) => {
      essayer('interactif ' + i, () => {
        const r = ctx.interactif(proxy, {
          libelle: 'VOIR',
          sonSurvol: false,
          survol: (actif) => {
            etats[i].survol = !!actif;
            if (actif) { jouer('lame', { i }); if (i === 3) traceT = 0; }   // IV : les tracés se redessinent
          },
          clic: () => allerStation(i),
        });
        if (typeof r === 'function') retraits.push(r);
      });
    });
    // stèles : même rôle que leur lame (survol : la gouttière pulse et l'or du panneau s'avive)
    steles.forEach((st, i) => {
      if (!st) return;
      essayer('interactif stele ' + i, () => {
        const r = ctx.interactif(st.groupe, {
          libelle: 'VOIR',
          sonSurvol: false,
          survol: (actif) => {
            st.survol = !!actif;
            if (actif) jouer('lame', { i });
          },
          clic: () => allerStation(i),
        });
        if (typeof r === 'function') retraits.push(r);
      });
    });
    essayer('interactif sol', () => {
      const r = ctx.interactif(proxySol, {
        libelle: 'TOURNER',
        sonSurvol: false,
        clic: (hit) => {
          if (!hit || !hit.point || !ctx.eclairs || typeof ctx.eclairs.frapper !== 'function') return;
          const camW = U.uCamPos && U.uCamPos.value ? U.uCamPos.value : null;
          const proche = camW ? hit.point.distanceTo(camW) < 60 : true;
          ctx.eclairs.frapper({ point: hit.point.clone(), proche });
        },
      });
      if (typeof r === 'function') retraits.push(r);
    });
  }

  // ---------------------------------------------------------------- 14. update (6.6.4)
  let premiere = true, pPrec = 0, actifPrec = -1, tempsInterne = 0;
  let phaseScan = 0, gainFantome = GAIN_FANTOME[0], actifBraises = 1, flashOr = 0;
  const accEtin = [0, 0, 0, 0];
  const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpL = new THREE.Vector3(), tmpW = new THREE.Vector3();
  const tmpM = new THREE.Vector3(), tmpG = new THREE.Vector3(), tmpC = new THREE.Vector3();
  const dirCam = new THREE.Vector3();

  function enclume(i) {
    if (traitP) traitP.gerbe(basse ? 60 : 120, sommetsOr[i], { force: 1.8 });
    flashOr = 1;
    jouer('enclume', { f0: F0_ENCLUME[i] });
    try { if (ctx.post && typeof ctx.post.moduler === 'function') ctx.post.moduler({ bloom: 0.25, exposition: 1.05 }, 0.16); } catch (e) { /* rien */ }
  }

  function majLumieres(p, dt, actif) {
    const rig = ctx.rig || {};
    const o = phiContinu(p);
    const px = R_LAME * Math.sin(o.phi), pz = R_LAME * Math.cos(o.phi);
    dirCam.set(R_CAM * Math.sin(o.phi + PSI) - px, 0, R_CAM * Math.cos(o.phi + PSI) - pz).normalize();
    const entree = smoothstep(0.03, 0.15, p), sortie = 1 - smoothstep(0.79, 0.88, p);
    const k2 = Math.min(3, o.k + 1);
    tmpM.lerpVectors(milieux[o.k], milieux[k2], o.te);          // centre de la lame active (glissant)
    tmpG.lerpVectors(centresOr[o.k], centresOr[k2], o.te);      // centre de sa gouttière
    // spot : au-dessus et devant la lame active, il glisse avec la caméra
    if (rig.spot) {
      tmpL.set(tmpM.x + dirCam.x * 4, Y_PIED + 14, tmpM.z + dirCam.z * 4);
      rig.spot.position.copy(versMonde(tmpL, tmpW));
      if (rig.spot.target) {
        rig.spot.target.position.copy(versMonde(tmpM, tmpW));
        rig.spot.target.updateMatrixWorld();
      }
      rig.spot.intensity = num(ambiance.spot.intensite, 900) * entree * sortie;
    }
    // or[1] : sur la gouttière active, puis la pointe du Trait qui plonge
    // (intensités lues dans l'ambiance : un seul endroit à régler). À 2,6 m devant, 5,3 m
    // au-dessus du centre de la gouttière (avant : 1,3 m) et 2,5 m à gauche vu de la caméra :
    // son reflet dans l'or poli (une traînée verticale, la gouttière est un canal) tombe
    // au-dessus de la lame au lieu de brûler son milieu sous le bloom (traînée blanche, halo
    // orange, bord de la plaque III cramé) ; à gauche, côté opposé à la stèle, elle ne crame ni
    // le coin de la plaque (portrait : stèle relevée tout près) ni la garde de la lame IV.
    // La gouttière garde son or par un embrasement résiduel (EMBRASE_REPOS).
    // Finitions : 5,3 → 6,8 m. À 5,3 m, le reflet tombait encore sur le biseau gauche de la lame I,
    // juste sous la garde (traînée blanc-or cramée, 0,05 % de l'image) : un reflet spéculaire
    // d'acier poli ne baisse pas avec l'intensité, seule la position le sort de la lame.
    const or = Array.isArray(rig.or) ? rig.or : [];
    if (or[1]) {
      tmpL.set(tmpG.x + dirCam.x * 2.6 - dirCam.z * 2.5, tmpG.y + 6.8, tmpG.z + dirCam.z * 2.6 + dirCam.x * 2.5);
      const kS = smoothstep(0.83, 0.88, p);
      if (kS > 0 && traitS) { traitS.pointe(tmpA); tmpL.lerp(tmpA, kS); }
      or[1].position.copy(versMonde(tmpL, tmpW));
      flashOr = Math.max(0, flashOr - dt / 0.45);
      const e = etats[actif];
      const rempl = e ? (e.fige ? 1 : e.remplissage) : 0;
      const i1 = num(ambiance.or[1].intensite, 40);
      or[1].intensity = lerp(i1 * (0.25 + 0.75 * rempl), i1 * 1.6, kS) + i1 * 4.4 * flashOr * flashOr;
    }
    if (or[0]) or[0].intensity = num(ambiance.or[0].intensite, 220) * (0.35 + 0.65 * smoothstep(0.15, 0.2, p));
    // lune en contre-jour derrière la lame active : les tranchants s'allument en liseré.
    // Le moteur fige la DirectionalLight à l'activation (direction de la lame I) ; on fait
    // donc suivre le ciel (U.uLuneDir : liseré argent des nuages, reflets de pluie, herbe)
    // et le liseré des lames (uContreJour). ambiance.lune reste fixe : réactivation stable.
    tmpL.set(-dirCam.x * 0.78 + dirCam.z * 0.42, 0.14, -dirCam.z * 0.78 - dirCam.x * 0.42).normalize();
    tmpL.lerp(LUNE_SORTIE, smoothstep(0.8, 0.9, p)).normalize();
    const aG = rotG.x * smoothstep(0.03, 0.12, p) * (1 - smoothstep(0.79, 0.86, p));
    if (Math.abs(aG) > 1e-5) tournerY(tmpL, aG);
    uLames.uContreJour.value.copy(tmpL);
    if (U.uLuneDir && U.uLuneDir.value) {
      // portrait : le cadre, plus haut, montrait la lune et son halo au-dessus de la stèle (ciel à
      // 0,4-0,5 en haut de l'écran, plus clair que la plaque) : pendant les stations, la lune
      // est relevée hors du cadre (liseré des lames inchangé : uContreJour garde la direction)
      const kP = modeStele === 'portrait' ? 1 - smoothstep(0.8, 0.9, p) : 0;
      if (kP > 0) {
        const yv = lerp(tmpL.y, Math.max(tmpL.y, 0.88), kP);
        const hz = Math.hypot(tmpL.x, tmpL.z) || 1, hy = Math.sqrt(Math.max(0, 1 - yv * yv));
        tmpL.set((tmpL.x / hz) * hy, yv, (tmpL.z / hz) * hy);
      }
      U.uLuneDir.value.copy(tmpL);
    }
  }

  let pPassage = 0;
  function update(etat) {
    etat = etat || {};
    const dt = Math.min(0.05, Math.max(0, num(etat.dt, 1 / 60)));
    tempsInterne += dt;
    const t = num(etat.t, tempsInterne);
    const p = clamp(num(etat.p, 0), 0, 1);
    pPassage = p;
    const masque = num(etat.masque, 0);
    const dp = p - pPrec;
    pPrec = p;
    // sous un masque plein, rien n'est visible : on ne fait rien (6.6.5, règle 11)
    if (masque > 0.98 && !premiere) return;
    const silencieux = premiere || Math.abs(dp) > 0.04 || masque > 0.6;

    // lame active → interface (bloc de droite, indicateur I à IV)
    const actif = indiceActif(p);
    if (actif !== actifPrec || premiere) {
      actifPrec = actif;
      try { if (ctx.ui && typeof ctx.ui.sousEtape === 'function') ctx.ui.sousEtape(actif); } catch (e) { /* rien */ }
    }

    // le Trait : montée en lacets, cercle, sortie
    // (un Trait à progression nulle est masqué : autant d'appels de dessin en moins)
    if (traitP) {
      const uP = p < P_MONTEE ? uMontee * remap(p, 0, P_MONTEE) : uMontee + (1 - uMontee) * remap(p, P_MONTEE, P_CERCLE);
      traitP.setProgression(uP);
      traitP.setDebit(p > 0.2 ? 5 : null);
      traitP.setEclat(p > 0.2 ? 0.55 : 1);
      traitP.mesh.visible = uP > 1e-4;
    }
    if (traitS) {
      const uS = remap(p, P_SORTIE[0], P_SORTIE[1]);
      traitS.setProgression(uS);
      traitS.mesh.visible = uS > 1e-4;
    }
    if (matCrevasse) matCrevasse.uniforms.uRemplissage.value = remap(p, 0.15, 0.2);

    // branches puis gouttières ; or poli figé quand la gouttière est pleine
    for (let i = 0; i < 4; i++) {
      const st = etats[i];
      const s = STATIONS[i];
      const br = branches[i];
      const b = remap(p, debutsBranche[i], s - 0.045);
      if (br) {
        br.setProgression(b);
        br.mesh.visible = b > 1e-4;
        if (traitP && b > 0.001 && b < 0.999 && dp > 0 && masque < 0.98) {
          accEtin[i] += dt * 30;
          while (accEtin[i] >= 1) { accEtin[i] -= 1; traitP.gerbe(1, br.pointe(tmpA), { force: 0.9 }); }
        }
      }
      const r = remap(p, s - 0.045, s - 0.008);
      st.remplissage = r;
      if (!st.fige && r >= 0.999) {
        st.fige = true;
        st.tFige = silencieux ? 9 : 0;
        if (!silencieux) enclume(i);
      } else if (st.fige && r < 0.99) {
        st.fige = false;
      }
      st.tFige += dt;
      const stele = steles[i];
      st.pulse = damp(st.pulse, st.survol || (stele && stele.survol) ? 1 : 0, 8, dt);
      const pulse = st.pulse * (0.6 + 0.4 * Math.sin(t * 7.5));
      // panneau de la stèle : l'or monte pendant l'approche de la station, s'avive au survol ;
      // hors de sa station, il s'efface à moitié (la plaque active reste le héros du cadre)
      if (stele && stele.mat.uniforms) {
        const u = stele.mat.uniforms;
        const fc = i === actif ? 1 : 0;
        stele.focus = premiere || !Number.isFinite(stele.focus) ? fc : damp(stele.focus, fc, 4, dt);
        if (u.uRemplissage) u.uRemplissage.value = remap(p, s - 0.10, s - 0.025);
        if (u.uCouleurRemplissage && stele.orBase) {
          u.uCouleurRemplissage.value.copy(stele.orBase)
            .multiplyScalar((FOCUS_STELE + (1 - FOCUS_STELE) * stele.focus) * (1 + 0.35 * st.pulse));
        }
        const uc = stele.matCorps && stele.matCorps.uniforms && stele.matCorps.uniforms.uFocusStele;
        if (uc) uc.value = FOCUS_CORPS + (1 - FOCUS_CORPS) * Math.max(stele.focus, st.pulse);
      }
      const mf = matsFusion[i], mp = matsPoli[i];
      mf.uniforms.uRemplissage.value = r;
      mf.uniforms.uChaleur.value = 1 + 0.45 * pulse;
      mf.uniforms.uTeinte.value.setScalar(r < 0.002 ? 1 + 3 * pulse : 1);
      meshesFusion[i].visible = !st.fige;
      meshesPoli[i].visible = st.fige;
      if (mp.uniforms && mp.uniforms.uEmbrase) {
        // éclat de la trempe (0,9, baissé de 1,15 : la gouttière cramait 1,2 s à chaque arrivée),
        // puis embrasement résiduel : l'or reste lisible sans le reflet direct de or[1]
        mp.uniforms.uEmbrase.value = st.fige
          ? EMBRASE_REPOS + (0.9 - EMBRASE_REPOS) * (1 - easeOutCubic(st.tFige / 1.2)) + 0.3 * pulse
          : 0;
      }
    }

    // III : balayage (× 3 au survol)
    phaseScan += dt * (etats[2].survol ? 3 : 1);
    // téléphone : balayage resserré dans le haut de la lame (0,56-0,80) : plus bas, la ligne de
    // coupe lumineuse passait derrière le titre HTML « L'arsenal. » et brouillait sa lecture.
    // Tour 2 : 0,905-0,975, sous la garde (caméra reculée : dès 0,9, la ligne passait derrière le titre)
    uLames.uScan.value = modeStele === 'portrait'
      ? 0.94 + 0.035 * Math.sin((phaseScan * DEUX_PI) / 6)
      : 0.55 + 0.25 * Math.sin((phaseScan * DEUX_PI) / 6);
    // vue depuis les autres stations, la lame III passe au second plan (sa ligne blanc-or et ses
    // arêtes brillaient plus que la plaque active) ; le survol la rallume. Tour 2 : hors de sa
    // station, l'ébauche s'efface (uBrut → 0) : la lame se lit finie, métal noirci et or plein
    {
      const f = actif === 2 || etats[2].survol ? 1 : 0.45;
      focusIII = premiere ? f : damp(focusIII, f, 4, dt);
      uLames.uScanCouleur.value.copy(scanBase).multiplyScalar(focusIII);
      uLames.uBrut.value = smoothstep(0.45, 1, focusIII);
    }
    // Tour 2 : la gouttière d'or de III n'est plus tranchée par le balayage. Lame pleine, l'or écrasé
    // sous la ligne laissait la fente de la gouttière vide, une fenêtre sur le décor au milieu de
    // l'ébauche ; l'or reste plein, comme sur les trois autres lames.

    // IV : tracés de construction, dessinés en 1,2 s quand la lame est active
    if (matTraces) {
      const veut = actif === 3 && p > 0.6 && p < 0.86;
      traceT = veut ? Math.min(1, traceT + dt / 1.2) : Math.max(0, traceT - dt / 0.6);
      matTraces.uniforms.uTrace.value = easeInOutCubic(traceT);
      if (tracesIV) tracesIV.visible = traceT > 0.001;
    }

    // II : fantômes (éventail qui respire, plus présents quand la lame est active ou survolée)
    if (matFantome) {
      gainFantome = damp(gainFantome, GAIN_FANTOME[0] + (actif === 1 ? GAIN_FANTOME[1] : 0) + (etats[1].survol ? GAIN_FANTOME[2] : 0), 5, dt);
      matFantome.uniforms.uGain.value = gainFantome;
      majFantomes(1 + (reduit ? 0 : 0.07 * Math.sin(t * 0.9)) + 0.25 * etats[1].pulse);
    }

    // I : braises-glyphes
    if (matBraises) {
      // finitions : 1 → 0,8 sur la lame active (la stèle reste le héros du cadre) ; téléphone :
      // glyphes plus petits (caméra plus proche, ils passaient devant la plaque en gros grains orange)
      actifBraises = damp(actifBraises, (actif === 0 ? 0.8 : 0.25) + (etats[0].survol ? 0.6 : 0), 4, dt);
      matBraises.uniforms.uActif.value = actifBraises;
      if (matBraises.uniforms.uTaille) matBraises.uniforms.uTaille.value = modeStele === 'portrait' ? 0.28 : 0.38;
    }

    majGlisser(etat.souris, dt);
    majLumieres(p, dt, actif);
    placerSteles();                                 // portrait ↔ paysage (rotation de l’appareil)
    majLevees(p);                                   // levée et descente des stèles (tour 2)
    // étiquettes utiles seulement (caméra de l'image précédente)
    try { majAncresUtiles(actif, dt, silencieux, p); } catch (e) { /* rien */ }

    for (const tr of traits) tr.update(t, dt);

    // proximité de la pointe du Trait (bourdonnement)
    if (ctx.son && typeof ctx.son.setProximiteTrait === 'function') {
      let c = null;
      if (p > P_SORTIE[0] && traitS) c = traitS.pointe(tmpB);
      else if (p < 0.18 && traitP) c = traitP.pointe(tmpB);
      else c = tmpB.copy(sommetsOr[actif]);
      try { ctx.son.setProximiteTrait(1 - smoothstep(3, 30, camLocale.distanceTo(c))); } catch (e) { /* rien */ }
    }
    premiere = false;
  }

  // ---------------------------------------------------------------- 15. activer / désactiver / dispose
  const ancres = pommeaux.map(() => new THREE.Vector3());
  function activer() {
    premiere = true;
    actifPrec = -1;
    for (const e of etats) { e.survol = false; e.pulse = 0; }
    for (const st of steles) if (st) st.survol = false;
    placerSteles();
    if (ctx.ui && typeof ctx.ui.ancre === 'function') {
      for (let i = 0; i < 4; i++) {
        versMonde(pommeaux[i], ancres[i]);
        const cible = ancres[i];
        try { ctx.ui.ancre('gamma-lame-' + i, () => (ancreMontree[i] ? cible : null)); } catch (e) { /* rien */ }
      }
    }
  }
  function desactiver() {
    if (ctx.ui && typeof ctx.ui.retirerAncre === 'function') {
      for (let i = 0; i < 4; i++) { try { ctx.ui.retirerAncre('gamma-lame-' + i); } catch (e) { /* rien */ } }
    }
    glisse.actif = false;
    rotG.x = 0; rotG.v = 0;
    for (const e of etats) e.survol = false;
    for (const st of steles) if (st) st.survol = false;
    try { if (ctx.son && typeof ctx.son.setProximiteTrait === 'function') ctx.son.setProximiteTrait(0); } catch (e) { /* rien */ }
  }
  function dispose() {
    desactiver();
    for (const r of retraits) { try { r(); } catch (e) { /* rien */ } }
    retraits.length = 0;
    for (const tr of traits) { try { tr.dispose(); } catch (e) { /* rien */ } }
    traits.length = 0;
    for (const f of autres) { try { f(); } catch (e) { /* rien */ } }
    autres.length = 0;
    for (const g of geos) { try { g.dispose(); } catch (e) { /* rien */ } }
    geos.clear();
    for (const m of mats) {
      try {
        if (m.userData && m.userData.fabrique === 'orPoli' && m.roughnessMap) m.roughnessMap.dispose();   // clone propre au matériau
        m.dispose();
      } catch (e) { /* rien */ }
    }
    mats.clear();
    while (groupe.children.length) groupe.remove(groupe.children[0]);
  }

  // premier état cohérent (tout reste visible pour la compilation, update règle ensuite)
  majFantomes(1);

  // pointe du Trait pour le passage par la ligne (moteur) : à l'entrée, le Trait principal (il arrive de Β) ;
  // à la sortie, le Trait de sortie qui file au bord de la falaise et plonge dans la mer (vers Δ)
  function pointeTrait(out) {
    const t = (pPassage > 0.5 ? traitS : traitP) || traitP || traitS;
    return t ? t.pointe(out || new THREE.Vector3()) : null;
  }

  // vol entre deux mondes (moteur) : extrémités du Trait, le pont d'or relie la fin de l'un au début du suivant
  function debutTrait(out, d = 0) { const t = traitP || traitS; return t ? t.pointA(d, out || new THREE.Vector3()) : null; }
  // le Trait de sortie finit 4 m sous la mer : le pont part du bord de la falaise (avant la plongée), au-dessus de l'eau
  function finTrait(out, d = 0) { if (traitS) return traitS.pointA(0.42 - d, out || new THREE.Vector3()); return traitP ? traitP.pointA(1 - d, out || new THREE.Vector3()) : null; }

  return { groupe, ambiance, camera, update, activer, desactiver, pointeTrait, debutTrait, finTrait, dispose };
}
