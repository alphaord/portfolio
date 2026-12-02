// util/geometrie.js [Formes] : terrain, écornage, rochers, instanciation, herbe, arcs brisés, lathe, fusion, rng.
// Tout est déterministe (graines) : le monde est identique d'une visite à l'autre.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// ------------------------------------------------------------------ aléatoire déterministe

// Graine quelconque (nombre, chaîne) -> entier 32 bits
function versEntier(g) {
  if (typeof g === 'string') {
    let h = 2166136261;
    for (let i = 0; i < g.length; i++) { h ^= g.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  const n = Number(g);
  if (!Number.isFinite(n)) return 0x9E3779B9;
  return (Number.isInteger(n) ? n : Math.floor(n * 100003)) >>> 0;
}

// mulberry32 : () => [0, 1)
export function rng(graine = 1) {
  let a = versEntier(graine) || 0x9E3779B9;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ------------------------------------------------------------------ bruit CPU interne (valeur 3D)

function hash3(ix, iy, iz, s) {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iy | 0, 668265263) ^ Math.imul(iz | 0, 1440662683) ^ Math.imul(s | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
const fondu = (t) => t * t * t * (t * (t * 6 - 15) + 10);
function bruit3(x, y, z, s = 0) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = fondu(x - ix), fy = fondu(y - iy), fz = fondu(z - iz);
  const a = hash3(ix, iy, iz, s), b = hash3(ix + 1, iy, iz, s), c = hash3(ix, iy + 1, iz, s), d = hash3(ix + 1, iy + 1, iz, s);
  const e = hash3(ix, iy, iz + 1, s), f = hash3(ix + 1, iy, iz + 1, s), g = hash3(ix, iy + 1, iz + 1, s), h = hash3(ix + 1, iy + 1, iz + 1, s);
  const x1 = a + (b - a) * fx, x2 = c + (d - c) * fx, x3 = e + (f - e) * fx, x4 = g + (h - g) * fx;
  const y1 = x1 + (x2 - x1) * fy, y2 = x3 + (x4 - x3) * fy;
  return y1 + (y2 - y1) * fz;
}
function fbm3(x, y, z, oct = 4, s = 0) {
  let v = 0, a = 0.5, n = 0;
  for (let i = 0; i < oct; i++) { v += a * bruit3(x, y, z, s + i * 17); n += a; x *= 2.03; y *= 2.03; z *= 2.03; a *= 0.5; }
  return v / n;
}
function ridged3(x, y, z, oct = 3, s = 0) {
  let v = 0, a = 0.5, n = 0;
  for (let i = 0; i < oct; i++) { const r = 1 - Math.abs(bruit3(x, y, z, s + i * 31) * 2 - 1); v += a * r * r; n += a; x *= 2.1; y *= 2.1; z *= 2.1; a *= 0.5; }
  return v / n;
}
const lissage = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ------------------------------------------------------------------ terrain

/**
 * Terrain en grille sur le plan XZ, centré sur l'origine.
 * @param {{ taille?: number[], segments?: number[], hauteur?: (x:number, z:number) => number, ao?: boolean,
 *           deformer?: (position: THREE.Vector3, normale: THREE.Vector3) => void }} opts
 *   deformer (optionnel) : déplace librement chaque sommet après le calcul des hauteurs (ex. stries de falaise).
 * @returns {THREE.BufferGeometry} position, normal, uv, ao ; userData.hauteurA(x, z) échantillonne la grille.
 */
export function terrain({ taille = [100, 100], segments = [64, 64], hauteur = () => 0, ao = true, deformer = null } = {}) {
  const w = +taille[0] || 100, d = +taille[1] || 100;
  const nx = Math.max(1, segments[0] | 0), nz = Math.max(1, segments[1] | 0);
  const vx = nx + 1, vz = nz + 1, n = vx * vz;
  const dx = w / nx, dz = d / nz;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  const H = new Float32Array(n);

  for (let j = 0; j < vz; j++) {
    for (let i = 0; i < vx; i++) {
      const k = j * vx + i;
      const x = -w / 2 + i * dx, z = -d / 2 + j * dz;
      let y = 0;
      try { y = +hauteur(x, z); } catch (e) { y = 0; }
      if (!Number.isFinite(y)) y = 0;
      H[k] = y;
      pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z;
      uv[k * 2] = i / nx; uv[k * 2 + 1] = 1 - j / nz;
    }
  }
  // normales par différences centrées
  for (let j = 0; j < vz; j++) {
    for (let i = 0; i < vx; i++) {
      const k = j * vx + i;
      const i0 = Math.max(0, i - 1), i1 = Math.min(nx, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(nz, j + 1);
      const gx = (H[j * vx + i1] - H[j * vx + i0]) / ((i1 - i0) * dx);
      const gz = (H[j1 * vx + i] - H[j0 * vx + i]) / ((j1 - j0) * dz);
      const l = Math.hypot(gx, 1, gz);
      nor[k * 3] = -gx / l; nor[k * 3 + 1] = 1 / l; nor[k * 3 + 2] = -gz / l;
    }
  }
  // indices : diagonale choisie selon la plus petite différence de hauteur (relief plus propre)
  const Idx = n > 65535 ? Uint32Array : Uint16Array;
  const idx = new Idx(nx * nz * 6);
  let o = 0;
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * vx + i, b = a + vx, c = a + 1, e = b + 1;
      if (Math.abs(H[a] - H[e]) < Math.abs(H[b] - H[c])) {
        idx[o++] = a; idx[o++] = b; idx[o++] = e;
        idx[o++] = a; idx[o++] = e; idx[o++] = c;
      } else {
        idx[o++] = a; idx[o++] = b; idx[o++] = c;
        idx[o++] = c; idx[o++] = b; idx[o++] = e;
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));

  // déformation libre (falaises striées, surplombs)
  if (typeof deformer === 'function') {
    const v = new THREE.Vector3(), nn = new THREE.Vector3();
    for (let k = 0; k < n; k++) {
      v.set(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]);
      nn.set(nor[k * 3], nor[k * 3 + 1], nor[k * 3 + 2]);
      try { deformer(v, nn); } catch (e) { /* sommet laissé tel quel */ }
      if (Number.isFinite(v.x + v.y + v.z)) { pos[k * 3] = v.x; pos[k * 3 + 1] = v.y; pos[k * 3 + 2] = v.z; }
    }
    geo.computeVertexNormals();
  }

  // occlusion de cavité : courbure (laplacien) sur deux échelles
  if (ao) {
    const aoArr = new Float32Array(n);
    const P = geo.attributes.position.array;
    const hy = (i, j) => P[(Math.min(nz, Math.max(0, j)) * vx + Math.min(nx, Math.max(0, i))) * 3 + 1];
    const cell = Math.max(0.05, (dx + dz) * 0.5);
    for (let j = 0; j < vz; j++) {
      for (let i = 0; i < vx; i++) {
        const h = hy(i, j);
        const l1 = (hy(i - 1, j) + hy(i + 1, j) + hy(i, j - 1) + hy(i, j + 1)) * 0.25 - h;
        const l3 = (hy(i - 3, j) + hy(i + 3, j) + hy(i, j - 3) + hy(i, j + 3) +
                    hy(i - 2, j - 2) + hy(i + 2, j + 2) + hy(i - 2, j + 2) + hy(i + 2, j - 2)) * 0.125 - h;
        const cav = Math.max(0, l1 / cell) * 1.8 + Math.max(0, l3 / (cell * 3)) * 1.4;
        const bosse = Math.max(0, -l3 / (cell * 3)) * 0.25;   // arêtes un peu plus claires
        aoArr[j * vx + i] = Math.min(1, Math.max(0.35, 1 - cav + bosse * 0.2));
      }
    }
    geo.setAttribute('ao', new THREE.BufferAttribute(aoArr, 1));
  }

  // échantillonnage bilinéaire de la grille (placement d'objets)
  geo.userData.hauteurA = (x, z) => {
    const fi = (x + w / 2) / dx, fj = (z + d / 2) / dz;
    const i = Math.min(nx - 1, Math.max(0, Math.floor(fi))), j = Math.min(nz - 1, Math.max(0, Math.floor(fj)));
    const u = Math.min(1, Math.max(0, fi - i)), v = Math.min(1, Math.max(0, fj - j));
    const a = H[j * vx + i], b = H[j * vx + i + 1], c = H[(j + 1) * vx + i], e = H[(j + 1) * vx + i + 1];
    return (a + (b - a) * u) * (1 - v) + (c + (e - c) * u) * v;
  };
  geo.userData.taille = [w, d];
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

// ------------------------------------------------------------------ écornage

/**
 * Écorne une géométrie (pensée pour les blocs : BoxGeometry, ExtrudeGeometry) EN PLACE, puis recalcule les normales.
 * Le déplacement ne dépend que de la position : les sommets dupliqués aux arêtes restent soudés (aucune fente).
 * @param {THREE.BufferGeometry} geo
 * @param {number | { amplitude?: number, largeurArete?: number, graine?: number|string,
 *   espacement?: number|null,   // BoxGeometry : re-subdivise si le maillage est plus lâche (défaut 0.2 m ; null = jamais)
 *   bruitFaces?: number,        // ondulation des faces, en fraction de l'amplitude (défaut 0.22)
 *   fissures?: false | { nombre?: number, profondeur?: number, largeur?: number },   // défaut : 2 fissures de 0.06 m
 *   cannelures?: false | true | { nombre?: number, profondeur?: number, axe?: 'z'|'x' } // défaut : aucune
 * }} opts  (un nombre seul = amplitude)
 * @returns {THREE.BufferGeometry} la même géométrie (attribut `ao` ajouté : cavités, fissures)
 */
export function ecorner(geo, opts = {}) {
  if (!geo || !geo.attributes || !geo.attributes.position) return geo;
  if (typeof opts === 'number') opts = { amplitude: opts };
  const amplitude = opts.amplitude ?? 0.15;
  const largeurArete = Math.max(0.01, opts.largeurArete ?? 0.35);
  const graine = versEntier(opts.graine ?? 7);
  const bruitFaces = opts.bruitFaces ?? 0.22;
  const espacement = opts.espacement === undefined ? 0.2 : opts.espacement;

  // re-subdivision des BoxGeometry trop lâches (les éclats et fissures ont besoin de sommets)
  if (espacement && geo.type === 'BoxGeometry' && geo.parameters) {
    const p = geo.parameters;
    const seg = (taille, actuel) => Math.min(160, Math.max(actuel | 0 || 1, Math.ceil(taille / espacement)));
    const sx = seg(p.width, p.widthSegments), sy = seg(p.height, p.heightSegments), sz = seg(p.depth, p.depthSegments);
    if (sx !== p.widthSegments || sy !== p.heightSegments || sz !== p.depthSegments) {
      const neuf = new THREE.BoxGeometry(p.width, p.height, p.depth, sx, sy, sz);
      geo.setIndex(neuf.index);
      for (const nom of Object.keys(neuf.attributes)) geo.setAttribute(nom, neuf.attributes[nom]);
      geo.clearGroups();
      for (const g of neuf.groups) geo.addGroup(g.start, g.count, g.materialIndex);
      geo.parameters = { ...p, widthSegments: sx, heightSegments: sy, depthSegments: sz };
      neuf.dispose();
    }
  }

  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const c = bb.getCenter(new THREE.Vector3());
  const he = bb.getSize(new THREE.Vector3()).multiplyScalar(0.5);
  const tailleMin = Math.max(1e-3, Math.min(he.x, he.y, he.z) * 2);
  const amp = Math.min(amplitude, tailleMin * 0.3);
  const pos = geo.attributes.position;
  const n = pos.count;
  const ao = new Float32Array(n).fill(1);
  const r = rng(graine);

  // fissures : plans aléatoires ondulés, limités en longueur
  let fiss = [];
  const fo = opts.fissures === undefined ? {} : opts.fissures;
  if (fo) {
    const nombre = fo.nombre ?? 2, prof = fo.profondeur ?? 0.06, larg = fo.largeur ?? 0.07;
    for (let i = 0; i < nombre; i++) {
      const th = r() * Math.PI * 2, incl = (r() - 0.5) * 1.2;
      const nrm = new THREE.Vector3(Math.cos(th) * Math.cos(incl), Math.sin(incl), Math.sin(th) * Math.cos(incl)).normalize();
      const p0 = new THREE.Vector3(c.x + (r() - 0.5) * he.x, c.y + (r() - 0.5) * he.y * 1.4, c.z + (r() - 0.5) * he.z);
      const t1 = new THREE.Vector3(0, 1, 0).cross(nrm);
      if (t1.lengthSq() < 1e-4) t1.set(1, 0, 0);
      t1.normalize();
      const longueur = (0.35 + r() * 0.45) * Math.max(he.x, he.y, he.z) * 2;
      fiss.push({ nrm, p0, t1, longueur, prof: Math.min(prof, tailleMin * 0.12), larg, s: graine + 101 + i * 13 });
    }
  }
  let cann = opts.cannelures;
  if (cann === true) cann = {};
  if (cann) cann = { nombre: cann.nombre ?? 5, profondeur: cann.profondeur ?? 0.03, axe: cann.axe ?? 'z' };

  const v = new THREE.Vector3(), q = new THREE.Vector3();
  for (let k = 0; k < n; k++) {
    v.fromBufferAttribute(pos, k);
    const lx = v.x - c.x, ly = v.y - c.y, lz = v.z - c.z;
    const sx = lx >= 0 ? 1 : -1, sy = ly >= 0 ? 1 : -1, sz = lz >= 0 ? 1 : -1;
    const dX = Math.max(0, he.x - Math.abs(lx)), dY = Math.max(0, he.y - Math.abs(ly)), dZ = Math.max(0, he.z - Math.abs(lz));
    // face la plus proche
    let ax = 0, dmin = dX;
    if (dY < dmin) { ax = 1; dmin = dY; }
    if (dZ < dmin) { ax = 2; dmin = dZ; }
    const tri = [dX, dY, dZ].sort((a, b) => a - b);
    // éclats : par morceaux (bruit seuillé), surtout aux arêtes et aux coins
    const wE = 1 - lissage(0, largeurArete, tri[1]);
    const wC = 1 - lissage(0, largeurArete * 1.4, tri[2]);
    const morceau = lissage(0.32, 0.72, fbm3(v.x * 1.35, v.y * 1.35, v.z * 1.35, 3, graine));
    const grain = fbm3(v.x * 4.2, v.y * 4.2, v.z * 4.2, 2, graine + 5);
    const prof = amp * (Math.pow(wE, 1.4) * (0.22 + 0.78 * morceau) * (0.7 + 0.6 * grain) + 0.55 * wC * morceau);
    const wx = 1 - lissage(0, largeurArete, dX), wy = 1 - lissage(0, largeurArete, dY), wz = 1 - lissage(0, largeurArete, dZ);
    q.set(-sx * prof * wx, -sy * prof * wy, -sz * prof * wz);
    // ondulation lente des faces, selon la normale de la face la plus proche
    const ond = (fbm3(v.x * 0.7 + 3.1, v.y * 0.7, v.z * 0.7, 3, graine + 9) - 0.5) * 2 * amp * bruitFaces;
    const fn = [0, 0, 0]; fn[ax] = ax === 0 ? sx : ax === 1 ? sy : sz;
    q.x += fn[0] * ond; q.y += fn[1] * ond; q.z += fn[2] * ond;
    let cavite = 0;
    // fissures (creusées vers l'intérieur de la face la plus proche)
    for (const f of fiss) {
      const rel = v.clone().sub(f.p0);
      const ondu = (fbm3(v.x * 0.9, v.y * 0.9, v.z * 0.9, 3, f.s) - 0.5) * 0.6 * Math.max(he.x, he.y, he.z);
      const dist = Math.abs(rel.dot(f.nrm) + ondu);
      const along = Math.abs(rel.dot(f.t1) * 0.5 + rel.y * 0.5);
      const fin = 1 - lissage(f.longueur * 0.3, f.longueur * 0.5, along);
      const ridge = ridged3(v.x * 3.0, v.y * 3.0, v.z * 3.0, 2, f.s);
      const creux = (1 - lissage(0, f.larg * (0.6 + 0.8 * ridge), dist)) * fin;
      if (creux > 0) {
        const dd = f.prof * creux;
        q.x -= fn[0] * dd; q.y -= fn[1] * dd; q.z -= fn[2] * dd;
        cavite = Math.max(cavite, creux);
      }
    }
    // cannelures verticales : sin(u · 2π · n) · profondeur, sur les faces avant/arrière
    if (cann) {
      const surZ = cann.axe === 'z';
      if ((surZ && ax === 2) || (!surZ && ax === 0)) {
        const u = surZ ? (lx + he.x) / (2 * he.x) : (lz + he.z) / (2 * he.z);
        const bord = lissage(0.04, 0.12, Math.min(u, 1 - u)) * lissage(0, largeurArete, surZ ? dX : dZ);
        const val = Math.sin(u * Math.PI * 2 * cann.nombre) * cann.profondeur * bord;
        q.x += fn[0] * val; q.y += fn[1] * val; q.z += fn[2] * val;
        cavite = Math.max(cavite, Math.max(0, -val / cann.profondeur) * 0.35 * bord);
      }
    }
    pos.setXYZ(k, v.x + q.x, v.y + q.y, v.z + q.z);
    ao[k] = Math.max(0.3, 1 - cavite * 0.7 - wE * morceau * 0.12);
  }
  pos.needsUpdate = true;
  geo.setAttribute('ao', new THREE.BufferAttribute(ao, 1));
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

// ------------------------------------------------------------------ rochers

/**
 * Rochers facettés (basalte) : icosphère bruitée, aplatie, recoupée par des plans.
 * Diamètre horizontal ≈ 1 m (l'échelle de l'instance = taille en mètres). Origine au centre,
 * base à y ≈ −0.2 × hauteur : posé à la hauteur du sol, un rocher est enterré d'un cinquième.
 * @returns {THREE.BufferGeometry[]} environ 320 triangles chacun (detail 2), attribut `ao`.
 */
export function rochers(n = 3, { detail = 2, amplitude = 0.35, aplatir = [0.6, 1], graine = 3 } = {}) {
  const liste = [];
  const g0 = versEntier(graine);
  for (let i = 0; i < Math.max(1, n | 0); i++) {
    const r = rng(g0 + i * 7919);
    let g = new THREE.IcosahedronGeometry(0.5, Math.max(0, Math.min(4, detail | 0)));
    g.deleteAttribute('normal');
    g.deleteAttribute('uv');
    g = mergeVertices(g, 1e-5);
    const pos = g.attributes.position;
    const s = (g0 + i * 31) | 0;
    const ecrase = aplatir[0] + (aplatir[1] - aplatir[0]) * r();
    const ex = 0.85 + r() * 0.45, ez = 0.85 + r() * 0.4;
    const plans = [];
    const nPlans = 3 + Math.floor(r() * 3);
    for (let k = 0; k < nPlans; k++) {
      const th = r() * Math.PI * 2, ph = (r() * 0.9 - 0.15) * Math.PI * 0.5;
      plans.push({ n: new THREE.Vector3(Math.cos(th) * Math.cos(ph), Math.sin(ph), Math.sin(th) * Math.cos(ph)), d: 0.28 + r() * 0.14 });
    }
    const ao = new Float32Array(pos.count);
    const v = new THREE.Vector3(), u = new THREE.Vector3();
    for (let k = 0; k < pos.count; k++) {
      u.fromBufferAttribute(pos, k).normalize();
      const big = fbm3(u.x * 1.4 + i * 3.7, u.y * 1.4, u.z * 1.4, 3, s);
      const rid = ridged3(u.x * 3.1, u.y * 3.1 + i, u.z * 3.1, 2, s + 3);
      const rad = 0.5 * (1 + amplitude * ((big - 0.5) * 2.0 + (rid - 0.5) * 0.45));
      v.copy(u).multiplyScalar(rad);
      v.x *= ex; v.z *= ez; v.y *= ecrase;
      for (const p of plans) {
        const dist = v.dot(p.n) - p.d * ecrase;
        if (dist > 0) v.addScaledVector(p.n, -dist * 0.92);
      }
      if (v.y < -0.3 * ecrase) v.y = -0.3 * ecrase + (v.y + 0.3 * ecrase) * 0.25;   // base assise
      pos.setXYZ(k, v.x, v.y, v.z);
      ao[k] = Math.min(1, Math.max(0.4, 0.62 + (rad / 0.5 - 1) * 1.6 + 0.4 * lissage(-0.35, 0.25, v.y / Math.max(0.2, ecrase))));
    }
    // normalisation : diamètre horizontal 1, base à −0.2 × hauteur
    g.computeBoundingBox();
    const b = g.boundingBox, cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2;
    const ech = 1 / Math.max(1e-3, Math.max(b.max.x - b.min.x, b.max.z - b.min.z));
    const hauteur = (b.max.y - b.min.y) * ech;
    g.translate(-cx, -b.min.y, -cz);
    g.scale(ech, ech, ech);
    g.translate(0, -0.2 * hauteur, 0);
    g.setAttribute('ao', new THREE.BufferAttribute(ao, 1));
    g.computeVertexNormals();
    // uv triplanaires simples (au cas où un matériau en aurait besoin)
    const uv = new Float32Array(pos.count * 2);
    for (let k = 0; k < pos.count; k++) { uv[k * 2] = pos.getX(k) + pos.getZ(k) * 0.5; uv[k * 2 + 1] = pos.getY(k); }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.computeBoundingBox();
    g.computeBoundingSphere();
    liste.push(g);
  }
  return liste;
}

// ------------------------------------------------------------------ instanciation

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler(), _c = new THREE.Color();

/**
 * @param {Array<THREE.Matrix4 | { position?, rotation?, quaternion?, scale?, couleur? }>} transforms
 *   position : Vector3 | [x,y,z] ; rotation : Euler | [x,y,z] | nombre (= lacet) ; scale : nombre | [x,y,z] | Vector3.
 */
export function instancier(geo, materiau, transforms = []) {
  const liste = Array.isArray(transforms) ? transforms : [];
  const mesh = new THREE.InstancedMesh(geo, materiau, Math.max(1, liste.length));
  let couleurs = false;
  liste.forEach((t, i) => {
    if (t && t.isMatrix4) _m.copy(t);
    else {
      const o = t || {};
      const p = o.position;
      if (p && p.isVector3) _p.copy(p); else if (Array.isArray(p)) _p.set(p[0] || 0, p[1] || 0, p[2] || 0); else _p.set(0, 0, 0);
      if (o.quaternion && o.quaternion.isQuaternion) _q.copy(o.quaternion);
      else {
        const rr = o.rotation;
        if (rr && rr.isEuler) _e.copy(rr);
        else if (Array.isArray(rr)) _e.set(rr[0] || 0, rr[1] || 0, rr[2] || 0, 'YXZ');
        else _e.set(0, +rr || 0, 0, 'YXZ');
        _q.setFromEuler(_e);
      }
      const sc = o.scale ?? 1;
      if (sc && sc.isVector3) _s.copy(sc); else if (Array.isArray(sc)) _s.set(sc[0] ?? 1, sc[1] ?? 1, sc[2] ?? 1); else _s.setScalar(+sc || 1);
      _m.compose(_p, _q, _s);
      if (o.couleur != null) { mesh.setColorAt(i, _c.set(o.couleur)); couleurs = true; }
    }
    mesh.setMatrixAt(i, _m);
  });
  mesh.count = liste.length;
  mesh.instanceMatrix.needsUpdate = true;
  if (couleurs && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
  if (mesh.computeBoundingBox) mesh.computeBoundingBox();
  return mesh;
}

// ------------------------------------------------------------------ herbe sèche

// Uniforms de repli si ctx.U manque (banc d'essai sans moteur)
const U_REPLI = {
  uTemps: { value: 0 }, uVent: { value: new THREE.Vector2(0.24, 0) }, uSourisMonde: { value: new THREE.Vector3(0, -999, 0) },
  uFlash: { value: 0 }, uFlashCouleur: { value: new THREE.Color('#DDF3FF') }, uLuneDir: { value: new THREE.Vector3(-0.25, 0.55, -0.8).normalize() },
};
const uni = (ctx, nom) => (ctx && ctx.U && ctx.U[nom]) || U_REPLI[nom];

const HERBE_VERT_DECL = /* glsl */`
uniform float uTemps;
uniform vec2 uVent;
uniform vec3 uSouris;
attribute float aGraine;
varying float vH;
varying vec3 vNormalHerbe;
varying vec3 vMondeHerbe;
`;

// remplace <project_vertex> : vent (deux houles + frémissement) et écartement autour du pointeur, en espace monde
const HERBE_PROJ = /* glsl */`
mat4 hInst = mat4(1.0);
#ifdef USE_INSTANCING
  hInst = instanceMatrix;
#endif
vH = clamp(position.y, 0.0, 1.0);
vec3 hLoc = transformed;
vec3 hOrig = (modelMatrix * hInst * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
// élargissement au loin : un brin ne descend jamais sous ~1,5 px (moins de scintillement)
hLoc.x *= clamp(distance(hOrig, cameraPosition) / 11.0, 1.0, 3.0);
// courbure propre au brin
hLoc.z += vH * vH * (fract(aGraine * 7.31) - 0.5) * 0.35;
vec4 hM = modelMatrix * hInst * vec4(hLoc, 1.0);
float hForce = length(uVent);
vec2 hDir = hForce > 1e-4 ? uVent / hForce : vec2(1.0, 0.0);
vec2 hPerp = vec2(-hDir.y, hDir.x);
float hTaille = length(hInst[1].xyz) * length(modelMatrix[1].xyz);
float hFlex = vH * vH;
float hPh = dot(hM.xz, hDir);
float houle1 = sin(hPh * 0.45 - uTemps * 1.9 + aGraine * 0.6);
float houle2 = sin(dot(hM.xz, hPerp) * 0.9 + hPh * 0.7 - uTemps * 3.1);
float hFrem = sin(uTemps * (9.0 + aGraine * 4.0) + aGraine * 40.0);
float hAmp = (0.10 + 1.6 * hForce) * hTaille;
vec2 hOff = hDir * hAmp * (0.55 + 0.35 * houle1 + 0.2 * houle2) * hFlex;
hOff += hPerp * hFrem * 0.035 * hTaille * hFlex * (0.4 + hForce);
vec2 hDs = hM.xz - uSouris.xz;
float hLs = length(hDs);
float hFs = (1.0 - smoothstep(0.0, 1.4, hLs)) * (1.0 - step(3.0, abs(hM.y - uSouris.y)));
hOff += (hLs > 1e-3 ? hDs / hLs : hDir) * hFs * 0.45 * hTaille * vH;
hM.xz += hOff;
hM.y -= dot(hOff, hOff) * 0.5 / max(hTaille, 0.05);
vMondeHerbe = hM.xyz;
vec3 hBn = normalize(mat3(modelMatrix) * mat3(hInst) * vec3(0.0, 0.0, 1.0));
vNormalHerbe = normalize(mat3(viewMatrix) * normalize(vec3(hBn.x * 0.45, 1.0, hBn.z * 0.45)));
vec4 mvPosition = viewMatrix * hM;
gl_Position = projectionMatrix * mvPosition;
`;

const HERBE_FRAG_DECL = /* glsl */`
uniform vec3 uPied;
uniform vec3 uPointe;
uniform float uFlash;
uniform vec3 uFlashCouleur;
uniform vec3 uLuneDir;
uniform vec3 uLuneCouleur;
varying float vH;
varying vec3 vNormalHerbe;
varying vec3 vMondeHerbe;
`;

/**
 * Herbe sèche instanciée : brins de 3 triangles, gris argent (jamais vert), vent dans le shader.
 * @param {object} ctx  contexte du moteur (U, rig)
 * @param {{ nombre?: number, zone?: (rng) => ({x:number, z:number}), sol?: (x, z) => number,
 *           hauteur?: number[], couleurs?: string[], graine?: number }} opts
 * @returns {THREE.InstancedMesh}
 */
export function herbe(ctx, { nombre = 2000, zone = null, sol = null, hauteur = [0.3, 0.7], couleurs = ['#5E636B', '#A9AFB7'], graine = 11 } = {}) {
  // brin : base large, épaule, pointe (3 triangles), hauteur 1, largeur 5 cm
  const L = 0.05;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
    -L / 2, 0, 0, L / 2, 0, 0, -L * 0.36, 0.55, 0, L * 0.36, 0.55, 0, 0, 1, 0]), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0.14, 0.55, 0.86, 0.55, 0.5, 1]), 2));
  g.setIndex([0, 1, 3, 0, 3, 2, 2, 3, 4]);

  const n = Math.max(0, nombre | 0);
  const r = rng(graine);
  const graines = new Float32Array(Math.max(1, n));
  for (let i = 0; i < n; i++) graines[i] = r() * 10;
  g.setAttribute('aGraine', new THREE.InstancedBufferAttribute(graines, 1));

  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.15 });
  const pied = new THREE.Color(couleurs[0] || '#5E636B'), pointe = new THREE.Color(couleurs[1] || couleurs[0] || '#A9AFB7');
  const luneCouleur = (ctx && ctx.rig && ctx.rig.lune && ctx.rig.lune.color) || new THREE.Color('#A9BCD0');
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTemps = uni(ctx, 'uTemps');
    sh.uniforms.uVent = uni(ctx, 'uVent');
    sh.uniforms.uSouris = uni(ctx, 'uSourisMonde');
    sh.uniforms.uFlash = uni(ctx, 'uFlash');
    sh.uniforms.uFlashCouleur = uni(ctx, 'uFlashCouleur');
    sh.uniforms.uLuneDir = uni(ctx, 'uLuneDir');
    sh.uniforms.uLuneCouleur = { value: luneCouleur };
    sh.uniforms.uPied = { value: pied };
    sh.uniforms.uPointe = { value: pointe };
    sh.vertexShader = HERBE_VERT_DECL + sh.vertexShader.replace('#include <project_vertex>', HERBE_PROJ);
    sh.fragmentShader = HERBE_FRAG_DECL + sh.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb *= mix(uPied, uPointe, pow(clamp(vH, 0.0, 1.0), 0.8)) * (0.5 + 0.5 * clamp(vH, 0.0, 1.0));   // borne : le MSAA extrapole vH sous 0 (pow = NaN)')
      .replace('#include <normal_fragment_begin>',
        'float faceDirection = gl_FrontFacing ? 1.0 : -1.0;\n  vec3 normal = normalize(vNormalHerbe);\n  vec3 nonPerturbedNormal = normal;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  {
    vec3 hV = normalize(cameraPosition - vMondeHerbe);
    float hContre = pow(max(dot(-hV, normalize(uLuneDir + vec3(1e-5))), 0.0), 5.0);
    totalEmissiveRadiance += uLuneCouleur * hContre * vH * 0.18 + uFlashCouleur * uFlash * vH * 0.22;
  }`);
  };
  mat.customProgramCacheKey = () => 'formes-herbe';

  const mesh = new THREE.InstancedMesh(g, mat, Math.max(1, n));
  const q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), m = new THREE.Matrix4();
  const tirerZone = typeof zone === 'function' ? zone : (rr) => {
    const a = rr() * Math.PI * 2, d = 6 + Math.sqrt(rr()) * 24;
    return { x: Math.cos(a) * d, z: Math.sin(a) * d };
  };
  for (let i = 0; i < n; i++) {
    let x = 0, z = 0;
    try { const pt = tirerZone(r) || {}; x = +pt.x || 0; z = +pt.z || 0; } catch (err) { /* point par défaut */ }
    let y = 0;
    if (typeof sol === 'function') { try { y = +sol(x, z) || 0; } catch (err) { y = 0; } }
    const h = hauteur[0] + (hauteur[1] - hauteur[0]) * Math.pow(r(), 0.8);
    e.set((r() - 0.5) * 0.3, r() * Math.PI * 2, (r() - 0.5) * 0.3, 'YXZ');
    q.setFromEuler(e);
    p.set(x, y - 0.02, z);
    s.set(h * (0.8 + r() * 0.5), h, h);
    m.compose(p, q, s);
    mesh.setMatrixAt(i, m);
  }
  mesh.count = n;
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  if (mesh.boundingSphere && mesh.boundingSphere.radius > 0) mesh.boundingSphere.radius += 1;   // marge du vent
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  mesh.name = 'herbe';
  mesh.userData.dispose = () => { g.dispose(); mat.dispose(); };
  return mesh;
}

// ------------------------------------------------------------------ arcs, tours, fusion

/**
 * Arc brisé équilatéral (gothique) : anneau de `epaisseurAnneau`, extrudé sur `profondeur`, centré en z.
 * Naissances en (±portee/2, 0), clé à portee · √3/2.
 * @param {{ segments?: number, biseau?: number, pied?: number }} opts  pied = jambages droits sous les naissances
 */
export function arcBrise(portee = 8, epaisseurAnneau = 0.8, profondeur = 1.1, { segments = 24, biseau = 0.025, pied = 0 } = {}) {
  const s = Math.max(0.1, portee), e = Math.min(Math.max(0.01, epaisseurAnneau), s * 0.45);
  const Ri = s - e;
  const pts = [];
  const arc = (cx, R, a0, a1) => {
    for (let i = 0; i <= segments; i++) {
      const a = a0 + (a1 - a0) * (i / segments);
      pts.push(new THREE.Vector2(cx + R * Math.cos(a), R * Math.sin(a)));
    }
  };
  if (pied > 0) pts.push(new THREE.Vector2(-s / 2, -pied));
  arc(s / 2, s, Math.PI, (Math.PI * 2) / 3);            // extrados gauche (centre à droite)
  pts.pop();                                            // la clé est reprise par l'arc suivant
  arc(-s / 2, s, Math.PI / 3, 0);                       // extrados droit
  if (pied > 0) { pts.push(new THREE.Vector2(s / 2, -pied)); pts.push(new THREE.Vector2(s / 2 - e, -pied)); }
  const aD = Math.acos(Math.min(1, s / (2 * Ri))), aG = Math.acos(Math.max(-1, -s / (2 * Ri)));
  arc(-s / 2, Ri, 0, aD);                               // intrados droit
  pts.pop();
  arc(s / 2, Ri, aG, Math.PI);                          // intrados gauche
  if (pied > 0) pts.push(new THREE.Vector2(-s / 2 + e, -pied));
  const forme = new THREE.Shape(pts);
  const b = Math.max(0, Math.min(biseau, e * 0.2, profondeur * 0.2));
  const geo = new THREE.ExtrudeGeometry(forme, {
    depth: Math.max(0.001, profondeur - 2 * b), bevelEnabled: b > 0, bevelThickness: b, bevelSize: b,
    bevelSegments: 1, curveSegments: 1, steps: 1,
  });
  geo.translate(0, 0, -(profondeur - 2 * b) / 2);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/** LatheGeometry depuis un profil [[r, y], ...] ou Vector2[]. */
export function lathe(profil = [], segments = 32) {
  const pts = (profil || []).map((p) => (p && p.isVector2) ? p.clone() : new THREE.Vector2(Math.max(0, +p[0] || 0), +p[1] || 0));
  if (pts.length < 2) pts.push(new THREE.Vector2(0.5, 0), new THREE.Vector2(0.5, 1));
  return new THREE.LatheGeometry(pts, Math.max(3, segments | 0));
}

/**
 * Fusionne des géométries (mergeGeometries) en tolérant les différences :
 * indexées et non indexées mélangées, attributs manquants comblés (ao et color à 1, le reste à 0).
 */
export function fusionner(geos = []) {
  const liste = (geos || []).filter((g) => g && g.attributes && g.attributes.position);
  if (!liste.length) return new THREE.BufferGeometry();
  if (liste.length === 1) return liste[0];
  const indexe = liste.every((g) => g.index);
  let prep = liste.map((g) => (indexe || !g.index) ? g : g.toNonIndexed());
  const noms = new Map();
  for (const g of prep) for (const nom of Object.keys(g.attributes)) if (!noms.has(nom)) noms.set(nom, g.attributes[nom]);
  prep = prep.map((g) => {
    let copie = null;
    for (const [nom, ref] of noms) {
      if (g.attributes[nom]) continue;
      if (!copie) copie = g.clone();
      const arr = new Float32Array(g.attributes.position.count * ref.itemSize);
      if (nom === 'ao' || nom === 'color') arr.fill(1);
      copie.setAttribute(nom, new THREE.BufferAttribute(arr, ref.itemSize, ref.normalized));
    }
    const h = copie || g;
    if (h.morphAttributes && Object.keys(h.morphAttributes).length) { const c2 = copie ? h : h.clone(); c2.morphAttributes = {}; return c2; }
    return h;
  });
  let fus = null;
  try { fus = mergeGeometries(prep, false); } catch (e) { fus = null; }
  if (!fus) {
    try { fus = mergeGeometries(prep.map((g) => g.index ? g.toNonIndexed() : g), false); } catch (e) { fus = null; }
  }
  if (!fus) { console.warn('[geometrie] fusion impossible, première géométrie conservée'); return liste[0]; }
  fus.computeBoundingBox();
  fus.computeBoundingSphere();
  return fus;
}
