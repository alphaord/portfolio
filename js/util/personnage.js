// =====================================================================================
//  personnage.js — Le personnage en cubes de Paul (OMEGA, 18/12/2026). Le MÊME fichier sert au portfolio
//  (js/util/personnage.js) et au studio vidéo (avatar/studio) : on le modifie dans avatar/studio puis publier_site.py le recopie.
//   - un seul fichier de données (gzip) : pièces de vêtements, accessoires, animations (voir avatar/modele/animer.py) ;
//   - une tenue = une géométrie, partagée entre tous les personnages ; chaque couleur est une zone qu'on peut changer ;
//   - éclairage dans son propre matériau (pas de lampe), ombres de contact déjà calculées dans les sommets.
// =====================================================================================
import * as THREE from 'three';

export const TENUE = { haut: 'hoodie', bas: 'jogging', pieds: 'baskets', logo: 'ordness' };

async function decompresse(tampon) {
  const o = new Uint8Array(tampon, 0, 2);
  if (o[0] !== 0x1f || o[1] !== 0x8b) return tampon;
  if (typeof DecompressionStream === 'undefined') throw new Error('avatar : décompression absente');
  return new Response(new Blob([tampon]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

/** Données du personnage : Kit.lire(url) ou new Kit(tampon) */
export class Kit {
  static async lire(url) {
    const rep = await fetch(url);
    if (!rep.ok) throw new Error('avatar : ' + rep.status);
    return new Kit(await decompresse(await rep.arrayBuffer()));
  }
  constructor(tampon) {
    const v = new DataView(tampon), n = v.getUint32(4, true);
    this.tampon = tampon;
    this.tete = JSON.parse(new TextDecoder().decode(new Uint8Array(tampon, 8, n)));
    this.base = 8 + n;
    this.os = this.tete.os; this.ips = this.tete.ips; this.palette = this.tete.pal;
    this.anims = new Map(this.tete.anims.map((a) => [a.id, a]));
    this.geos = new Map();
    const B = this.base;
    for (const a of this.anims.values()) {
      a.nom = a.t; a.q = []; a.t = []; a.s = [];
      for (const [j, genre, k, o] of a.p) a[genre].push({ j, k, v: genre === 'q' ? new Int16Array(tampon, B + o, k * 4) : genre === 't' ? new Float32Array(tampon, B + o, k * 3) : new Uint8Array(tampon, B + o, k) });
    }
  }
  /** pièces portées : 'corps' et 'lunettes' toujours, puis haut:, bas:, pieds:, logo: ; acc:nom pour un accessoire */
  pieces(tenue, acc) {
    return this.tete.pieces.filter((p) => {
      const i = p.g.indexOf(':');
      if (i < 0) return !acc;
      const c = p.g.slice(0, i), t = p.g.slice(i + 1).split(',');
      return acc ? c === 'acc' && t.includes(acc) : c !== 'acc' && t.includes(tenue[c]);
    });
  }
  geometrie(cle, pieces) {
    if (this.geos.has(cle)) return this.geos.get(cle);
    let nq = 0;
    for (const p of pieces) nq += p.q;
    const pos = new Float32Array(nq * 12), nor = new Int8Array(nq * 16), zone = new Uint8Array(nq * 16), si = new Uint8Array(nq * 16), sw = new Uint8Array(nq * 16), idx = new Uint32Array(nq * 6);
    let f = 0;
    const B = this.base;
    for (const p of pieces) {
      const rang = this.tete.pieces.indexOf(p) + 1;
      const P = new Int16Array(this.tampon, B + p.p, p.q * 12), W = new Uint8Array(this.tampon, B + p.w, p.q * 16), S = new Uint8Array(this.tampon, B + p.s, p.q), A = new Uint8Array(this.tampon, B + p.a, p.q * 4);
      for (let q = 0; q < p.q; q++, f++) {
        const i = q * 12, o = f * 12, v = f * 4;
        for (let k = 0; k < 12; k++) pos[o + k] = P[i + k] / 100;
        const ax = P[i + 3] - P[i], ay = P[i + 4] - P[i + 1], az = P[i + 5] - P[i + 2], bx = P[i + 6] - P[i], by = P[i + 7] - P[i + 1], bz = P[i + 8] - P[i + 2];
        let x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx; const l = Math.hypot(x, y, z) || 1; x = Math.round(x / l * 127); y = Math.round(y / l * 127); z = Math.round(z / l * 127);
        for (let k = 0; k < 4; k++) {
          const e = (v + k) * 4, w = q * 16 + k * 4;
          nor[e] = x; nor[e + 1] = y; nor[e + 2] = z; zone[e] = S[q]; zone[e + 1] = A[q * 4 + k]; zone[e + 2] = p.b ?? 100; zone[e + 3] = rang;
          si[e] = W[w]; si[e + 1] = W[w + 1]; sw[e] = 255 - W[w + 2]; sw[e + 1] = W[w + 2];
        }
        const a = A.subarray(q * 4, q * 4 + 4), t = f * 6;       // la diagonale suit l'ombre, sinon elle fait des plis
        idx.set(a[0] + a[2] >= a[1] + a[3] ? [v, v + 1, v + 2, v, v + 2, v + 3] : [v + 1, v + 2, v + 3, v + 1, v + 3, v], t);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true)); g.setAttribute('aZone', new THREE.BufferAttribute(zone, 4));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true)); g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 90), 200);
    this.geos.set(cle, g);
    return g;
  }
  dispose() { for (const g of this.geos.values()) g.dispose(); this.geos.clear(); }
}

// ------------------------------------------------------------------ matériau
/** priorité : deux morceaux presque au même niveau (manche et buste, col et cou) ne se disputent jamais un pixel, c'est toujours le même qui gagne.
 *  aZone.z = avance vers la caméra, en dixièmes de cube (100 = aucune). Seule la profondeur change, pas la forme. */
export const PRIORITE = /* glsl */`
void priorite(inout vec4 pos, vec4 vue, float rang) {
  vec4 p = projectionMatrix * (vue + vec4(0.0, 0.0, (rang - 100.0) * 0.1 * length(modelViewMatrix[0].xyz), 0.0));
  pos.z = p.z / p.w * pos.w;
}`;
const SOMMET = /* glsl */`
#include <common>
#include <fog_pars_vertex>
#include <skinning_pars_vertex>
uniform vec4 uPal[NB_ZONES];
attribute vec4 aZone;
varying vec3 vN, vP; varying vec4 vC;
${PRIORITE}
void main() {
  vP = position - normal * 0.5;
  vec4 z = uPal[int(aZone.x + 0.5)];
  float ombre = 0.46 + 0.54 * pow(aZone.y / 255.0, 0.8);
  vC = vec4(z.rgb * mix(ombre, 1.0, z.a), z.a);
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <defaultnormal_vertex>
  vN = normalize(transformedNormal);
  #include <begin_vertex>
  #include <skinning_vertex>
  #include <project_vertex>
  priorite(gl_Position, mvPosition, aZone.z);
  #include <fog_vertex>
}`;
const COULEUR = /* glsl */`
#include <common>
#include <fog_pars_fragment>
uniform vec3 uLisereG, uLisereD; uniform float uPlafond, uForce, uVu;
varying vec3 vN, vP; varying vec4 vC;
void main() {
  float bord = 0.0;
  if (uVu < 0.999) {                         // il apparaît et disparaît cube par cube, des pieds vers la tête
    vec3 cube = floor(vP / 4.0);
    float seuil = 0.5 * clamp(vP.z / 180.0, 0.0, 1.0) + 0.5 * fract(sin(dot(cube, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    if (seuil > uVu) discard;
    bord = 1.0 - smoothstep(0.0, 0.07, uVu - seuil);
  }
  vec3 n = normalize(vN), c = vC.rgb;
  float cle = max(dot(n, normalize(vec3(0.42, 0.50, 0.76))), 0.0), face = max(n.z, 0.0);
  vec3 lumiere = mix(vec3(0.20, 0.21, 0.25), vec3(0.50, 0.50, 0.53), n.y * 0.5 + 0.5) + vec3(0.62, 0.61, 0.60) * cle + 0.12 * face;
  vec3 o = c * lumiere * uForce;
  float g = max(dot(n, normalize(vec3(-0.92, 0.30, -0.10))), 0.0), d = max(dot(n, normalize(vec3(0.92, 0.22, -0.16))), 0.0);
  o += (c * 0.55 + 0.034) * (uLisereG * g + uLisereD * d * d);
  o = mix(min(o, vec3(uPlafond)), c * 1.15, vC.a);
  gl_FragColor = vec4(o + bord * vec3(0.55, 0.45, 0.06), 1.0);
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;
/** couleurs : { 'Haut': '#335577', ... } (noms des zones : kit.palette) */
export function creerMatiere(kit, couleurs = {}, opts = {}) {
  const n = kit.palette.length, pal = [], c = new THREE.Color();
  for (let i = 0; i < n; i++) pal.push(new THREE.Vector4());
  const m = new THREE.ShaderMaterial({
    name: 'personnage', vertexShader: SOMMET, fragmentShader: COULEUR, fog: !!opts.brouillard, defines: { NB_ZONES: n },
    uniforms: Object.assign(THREE.UniformsUtils.clone(THREE.UniformsLib.fog), { uPal: { value: pal }, uPlafond: { value: opts.plafond ?? 0.9 }, uForce: { value: opts.force ?? 1 }, uVu: { value: opts.vu ?? 1 },
      uLisereG: { value: new THREE.Color(opts.lisereG || '#8FB0FF').multiplyScalar(opts.liseres ?? 2.2) }, uLisereD: { value: new THREE.Color(opts.lisereD || '#FFD60A').multiplyScalar(opts.liseres ?? 2.2) } }),
  });
  m.colorer = (coul) => kit.palette.forEach((p, i) => { c.set(coul[p.n] || p.c); pal[i].set(c.r, c.g, c.b, p.l >= 0.5 && p.n !== 'Reflet des yeux' ? 1 : 0); });
  m.colorer(couleurs);
  return m;
}

// ------------------------------------------------------------------ animations
const q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion();
class Pose {
  constructor(kit) { this.kit = kit; this.n = kit.os.length; this.q = new Float32Array(this.n * 4); this.t = new Float32Array(this.n * 3); this.s = new Float32Array(this.n); this.repos(); }
  repos() { this.kit.os.forEach((o, j) => { this.q.set(o.q, j * 4); this.t.set(o.t, j * 3); this.s[j] = o.n.startsWith('B_') ? (o.n === 'B_sourire' ? 1 : 0) : 1; }); }
  lire(a, t) {                              // image exacte + mélange avec la suivante
    this.repos();
    const x = Math.min(Math.max(t, 0) * this.kit.ips, a.n), i = Math.min(Math.floor(x), a.n - 1), k = x - i;
    for (const { j, k: n, v } of a.q) {
      const o = n === 1 ? 0 : i * 4;
      q0.set(v[o], v[o + 1], v[o + 2], v[o + 3]);
      if (n > 1 && k > 0) { q1.set(v[o + 4], v[o + 5], v[o + 6], v[o + 7]); q0.set(q0.x + (q1.x - q0.x) * k, q0.y + (q1.y - q0.y) * k, q0.z + (q1.z - q0.z) * k, q0.w + (q1.w - q0.w) * k); }
      q0.normalize(); this.q[j * 4] = q0.x; this.q[j * 4 + 1] = q0.y; this.q[j * 4 + 2] = q0.z; this.q[j * 4 + 3] = q0.w;
    }
    for (const { j, k: n, v } of a.t) for (let c = 0; c < 3; c++) this.t[j * 3 + c] = n === 1 ? v[c] : v[i * 3 + c] + (v[i * 3 + 3 + c] - v[i * 3 + c]) * k;
    for (const { j, k: n, v } of a.s) { const b = this.kit.os[j].n[0] === 'B'; this.s[j] = (n === 1 ? v[0] : b ? v[i] : v[i] + (v[i + 1] - v[i]) * k) / 255; }
  }
}
/** temps dans l'animation quand on la veut plus longue (sa partie du milieu se répète) ou plus courte (elle accélère) */
export function tempsLocal(a, u, d) {
  if (a.b) return u % a.T;
  const T = a.T, [A, B] = a.h;
  if (d <= T + 1e-6) return Math.min(u * T / d, T);
  const sup = d - T, milieu = B - A, m = milieu + sup;
  if (u <= A) return u;
  if (u >= A + m) return Math.min(u - sup, T);
  const n = Math.max(1, Math.round(m / milieu));
  return A + ((u - A) * n * milieu / m) % milieu;
}

/**
 * Personnage : groupe (pieds à l'origine, regard vers +z, en mètres).
 * opts : tenue, couleurs, matiere (partagée) ; enchaine([{ id, d, f }]) : suite d'animations (d = durée, f = fondu) ; aller(t) ; update(dt)
 */
export class Personnage {
  constructor(kit, opts = {}) {
    this.kit = kit; this.opts = opts; this.tenue = { ...TENUE, ...(opts.tenue || {}) };
    this.groupe = new THREE.Group(); this.groupe.name = 'personnage';
    this.racine = new THREE.Group(); this.racine.rotation.x = -Math.PI / 2; this.racine.scale.setScalar(0.01); this.groupe.add(this.racine);
    this.matiere = opts.matiere || creerMatiere(kit, opts.couleurs, opts); this.maMatiere = !opts.matiere;
    this.bones = kit.os.map((o) => { const b = new THREE.Bone(); b.name = o.n; b.quaternion.fromArray(o.q); b.position.fromArray(o.t); return b; });
    kit.os.forEach((o, j) => (o.p >= 0 ? this.bones[o.p] : this.racine).add(this.bones[j]));
    const inv = [], M = kit.os.map(() => new THREE.Matrix4()), un = new THREE.Vector3(1, 1, 1);
    kit.os.forEach((o, j) => { M[j].compose(this.bones[j].position, this.bones[j].quaternion, un); if (o.p >= 0) M[j].premultiply(M[o.p]); inv.push(M[j].clone().invert()); });
    this.squelette = new THREE.Skeleton(this.bones, inv);
    this.corps = this.maille('tenue', this.kit.pieces(this.tenue)); this.acc = new Map(); this.montres = null;
    this.jAcc = kit.os.findIndex((o) => o.n === 'Accessoire');
    this.A = new Pose(kit); this.B = new Pose(kit); this.t = 0; this.vitesse = 1; this.liste = [];
  }
  maille(cle, pieces) {
    if (cle === 'tenue') cle = 'tenue:' + Object.values(this.tenue).join('/');
    const m = new THREE.SkinnedMesh(this.kit.geometrie(cle, pieces), this.matiere);
    m.frustumCulled = false; m.raycast = () => {}; m.bind(this.squelette, new THREE.Matrix4()); this.racine.add(m); return m;
  }
  habille(tenue) { Object.assign(this.tenue, tenue); this.racine.remove(this.corps); this.corps = this.maille('tenue', this.kit.pieces(this.tenue)); }
  /** accessoires visibles */
  montre(liste) {
    const k = liste.join(); if (k === this.montres) return; this.montres = k;
    for (const n of liste) if (!this.acc.has(n)) this.acc.set(n, this.maille('acc:' + n, this.kit.pieces(null, n)));
    for (const [n, m] of this.acc) m.visible = liste.includes(n);
  }
  enchaine(liste, boucle = true) {
    this.liste = []; let t = 0;
    for (const e of liste) { const x = typeof e === 'string' ? { id: e } : e, a = this.kit.anims.get(x.id); if (!a) { console.warn('animation inconnue :', x.id); continue; } const d = x.d || a.T; this.liste.push({ a, d, t0: t, f: Math.min(x.f ?? 0.3, d / 2) }); t += d; }
    this.duree = t; this.boucle = boucle; this.t = 0; this.aller(0); return this;
  }
  aller(t) {
    this.t = t; const L = this.liste; if (!L.length) return;
    let u = this.boucle ? ((t % this.duree) + this.duree) % this.duree : Math.min(Math.max(t, 0), this.duree - 1e-4), i = L.length - 1;
    while (i > 0 && u < L[i].t0) i--;
    const e = L[i], x = u - e.t0; this.A.lire(e.a, tempsLocal(e.a, x, e.d));
    const p = i > 0 ? L[i - 1] : this.boucle && t >= this.duree - 1e-6 ? L[L.length - 1] : null;
    const seule = L.length === 1 && e.a.b && Math.abs(e.d / e.a.T - Math.round(e.d / e.a.T)) < 1e-3;
    let w = 1; if (p && !seule && x < e.f) { w = x / e.f; w = w * w * (3 - 2 * w); this.B.lire(p.a, p.a.b ? (p.d + x) % p.a.T : p.a.T); }
    this.ecrire(w, e.a, p && p.a);
  }
  ecrire(w, a, p) {
    const { A, B, bones, kit } = this, memes = w < 1 && p.acc.join() === a.acc.join();
    for (let j = 0; j < bones.length; j++) {
      const b = bones[j], o = j * 4, r = j * 3, n = kit.os[j].n;
      if (w >= 1 || ((n[1] === '_' || (j === this.jAcc && !memes)) && w >= 0.5)) { b.quaternion.set(A.q[o], A.q[o + 1], A.q[o + 2], A.q[o + 3]); b.position.set(A.t[r], A.t[r + 1], A.t[r + 2]); b.scale.y = A.s[j]; }
      else if (n[1] === '_' || (j === this.jAcc && !memes)) { b.quaternion.set(B.q[o], B.q[o + 1], B.q[o + 2], B.q[o + 3]); b.position.set(B.t[r], B.t[r + 1], B.t[r + 2]); b.scale.y = B.s[j]; }
      else {
        const s = A.q[o] * B.q[o] + A.q[o + 1] * B.q[o + 1] + A.q[o + 2] * B.q[o + 2] + A.q[o + 3] * B.q[o + 3] < 0 ? -1 : 1, v = 1 - w;
        b.quaternion.set(A.q[o] * w + s * B.q[o] * v, A.q[o + 1] * w + s * B.q[o + 1] * v, A.q[o + 2] * w + s * B.q[o + 2] * v, A.q[o + 3] * w + s * B.q[o + 3] * v).normalize();
        b.position.set(A.t[r] * w + B.t[r] * v, A.t[r + 1] * w + B.t[r + 1] * v, A.t[r + 2] * w + B.t[r + 2] * v); b.scale.y = A.s[j] * w + B.s[j] * v;
      }
      if (n[0] === 'B' && n[1] === '_') b.scale.set(b.scale.y, b.scale.y, b.scale.y);
    }
    const c = bones[this.jAcc], k = w < 1 && !memes ? Math.min(1, Math.abs(2 * w - 1) * 1.6) : 1; c.scale.set(k, k, k);      // un accessoire apparaît ou disparaît en grandissant
    this.montre((w >= 0.5 ? a : p).acc);
  }
  /** petite correction par-dessus l'animation (regard vers la souris…) : os, axe Blender, angle */
  update(dt) { if (dt > 0) this.aller(this.t + dt * this.vitesse); }
  dispose() { this.squelette.dispose(); if (this.maMatiere) this.matiere.dispose(); if (this.groupe.parent) this.groupe.parent.remove(this.groupe); }
}
