// js/util/fleche-ligne.js — OMEGA (18/12, demande de Paul) : la flèche « avancer » est POSÉE SUR LA LIGNE JAUNE.
// Ce module choisit l'endroit de la ligne où la poser (visible, devant nous, jamais sur un texte) et calcule la matrice
// CSS (matrix3d) qui couche la flèche HTML dans la scène avec la perspective de la caméra.
// Comme dans Street View : pendant un trajet la flèche n'est pas là (elle part vers l'avant et s'efface, CSS) ; à
// l'arrivée sa place est choisie UNE fois et elle n'en bouge plus. Elle ne glisse donc jamais le long de la ligne : ni
// recul, ni looping dans les virages.
//
//   const pose = creerPoseFleche();
//   pose.maj({ camera, ligne, origine, w, h, dt, E, enRoute, fin, monde, obstacles }) → pose
//     E : côté de la flèche en px (à l'écran, vue de face) ; obstacles() : boîtes { left, top, right, bottom } à éviter
//   pose.ok, pose.css (matrix3d relative au coin haut gauche de la boîte E × E), pose.x, pose.y (ce coin),
//   pose.x0, y0, x1, y1 : boîte de la flèche à l'écran ; pose.visible : elle est à sa place, on peut la montrer ;
//   pose.echec : aucune place sur la ligne (interface.js la met en bas au centre).

import * as THREE from 'three';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const HAUT = new THREE.Vector3(0, 1, 0);
const PENTE = Math.tan((46 * Math.PI) / 180);    // la flèche n'est jamais plus couchée que 46° (elle reste lisible)
const FACE = 0.42;                               // part de « tournée vers nous » (0 : à plat sur le sol, 1 : de face)

export function creerPoseFleche() {
  const P = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), T = new THREE.Vector3();
  const V = new THREE.Vector3(), N = new THREE.Vector3(), W = new THREE.Vector3(), O = new THREE.Vector3();
  const M = new THREE.Matrix4(), VP = new THREE.Matrix4(), C = new THREE.Matrix4();
  const coins = [[0.5, 0.04], [0.97, 0.94], [0.5, 0.74], [0.03, 0.94]];
  // points de la forme : ceux qui tombent sur un texte comptent contre l'emplacement
  const FORME = [[0.5, 0.04], [0.5, 0.2], [0.5, 0.4], [0.5, 0.6], [0.34, 0.4], [0.66, 0.4], [0.25, 0.6], [0.75, 0.6], [0.15, 0.78], [0.85, 0.78], [0.03, 0.94], [0.97, 0.94]];
  const pts = new Float64Array(FORME.length * 2);
  const r = { ok: false, css: '', x: 0, y: 0, x0: 0, y0: 0, x1: 0, y1: 0, u: 0, monde: null, visible: false, echec: false };
  let decX = 0, decY = 0;                          // léger décalage pour rester entière à l'écran
  let ech = 1;                                     // plus petite près d'un bord de l'écran
  let u = 0, choisie = false, tAttente = 0, tCalme = 0, tControle = 0, gene = 0, noteChoix = 0, prPrec = -1, vx = 0, vy = 0, cleTaille = '';

  // Pose au point uu de la ligne : écrit C (repère de l'élément → écran, homogène) ; rend la profondeur, 0 si derrière
  function poser(d, uu, o) {
    const { camera, ligne, origine, w, h, E } = d;
    ligne.pointA(clamp(uu, 0, 1), P).add(origine);
    O.copy(P).applyMatrix4(camera.matrixWorldInverse);
    const z = -O.z;
    if (!(z > 0.8)) return 0;
    const s = ech * z / (camera.projectionMatrix.elements[5] * h * 0.5);       // m par px à cette distance
    const L = Math.max(1, ligne.longueur), q = Math.min(0.06, (E * s * 0.45) / L);
    ligne.pointA(clamp(uu - q, 0, 1), A); ligne.pointA(clamp(uu + q, 0, 1), B);
    if (o) {                                       // virage de la ligne sous la flèche : 0 tout droit, 1 à angle droit
      N.copy(P).sub(origine); T.subVectors(N, A).normalize(); N.subVectors(B, N).normalize();
      o.virage = 1 - T.dot(N);
    }
    T.subVectors(B, A);
    if (T.lengthSq() < 1e-9) return 0;
    T.normalize();
    V.setFromMatrixPosition(camera.matrixWorld).sub(P).normalize();
    // direction de la ligne, redressée : même direction à l'écran, moins fuyante
    const p = T.dot(V);
    T.addScaledVector(V, -p);
    const lt = T.length();
    if (lt < 1e-4) return 0;
    T.addScaledVector(V, clamp(p, -PENTE * lt, PENTE * lt)).normalize();
    N.copy(HAUT).multiplyScalar(1 - FACE).addScaledVector(V, FACE);
    N.addScaledVector(T, -N.dot(T));
    if (N.lengthSq() < 1e-6) N.copy(V).addScaledVector(T, -V.dot(T));
    N.normalize();
    W.crossVectors(T, N);
    // élément (x → droite, y → bas, z → vers nous) → monde
    M.makeBasis(W, B.copy(T).negate(), N).scale(A.set(s, s, s));
    M.setPosition(P.x - (W.x - T.x) * s * E / 2, P.y - (W.y - T.y) * s * E / 2, P.z - (W.z - T.z) * s * E / 2);
    VP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(M);
    const a = VP.elements, c = C.elements;
    for (let k = 0; k < 4; k++) {
      const x = a[k * 4], y = a[k * 4 + 1], zz = a[k * 4 + 2], ww = a[k * 4 + 3];
      c[k * 4] = 0.5 * w * (x + ww); c[k * 4 + 1] = 0.5 * h * (ww - y); c[k * 4 + 2] = -zz * 400; c[k * 4 + 3] = ww;
    }
    if (o) {
      o.x0 = o.y0 = Infinity; o.x1 = o.y1 = -Infinity;
      for (const [cx, cy] of coins) {
        const ex = cx * E, ey = cy * E, ww = c[3] * ex + c[7] * ey + c[15];
        if (!(ww > 0.05)) return 0;
        const X = (c[0] * ex + c[4] * ey + c[12]) / ww, Y = (c[1] * ex + c[5] * ey + c[13]) / ww;
        if (X < o.x0) o.x0 = X; if (X > o.x1) o.x1 = X; if (Y < o.y0) o.y0 = Y; if (Y > o.y1) o.y1 = Y;
        if (cy === 0.04) { o.px = X; o.py = Y; }
        if (cy === 0.74) { o.qx = X; o.qy = Y; }
      }
    }
    return z;
  }

  const b = {};
  // Note d'un emplacement : plus petit = mieux
  function note(d, uu, obs) {
    const z = poser(d, uu, b);
    if (!z) return 99;
    const { w, h, E } = d, haut = w < h;
    const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
    let n = Math.abs(cx / w - 0.5) * 0.45 + Math.abs(cy / h - (haut ? 0.76 : 0.79)) * 0.8;
    const sort = Math.max(0, 14 - b.x0) + Math.max(0, b.x1 - (w - 14)) + Math.max(0, (haut ? 70 : 90) - b.y0) + Math.max(0, b.y1 - (h - 44));
    n += (sort / E) * 4;
    const c = C.elements;
    for (let i = 0; i < FORME.length; i++) {
      const ex = FORME[i][0] * E, ey = FORME[i][1] * E, ww = c[3] * ex + c[7] * ey + c[15];
      pts[i * 2] = (c[0] * ex + c[4] * ey + c[12]) / ww; pts[i * 2 + 1] = (c[1] * ex + c[5] * ey + c[13]) / ww;
    }
    for (const q of obs) {
      if (b.x1 < q.left || b.x0 > q.right || b.y1 < q.top || b.y0 > q.bottom) continue;
      let nb = 0;
      for (let i = 0; i < FORME.length; i++) if (pts[i * 2] > q.left && pts[i * 2] < q.right && pts[i * 2 + 1] > q.top && pts[i * 2 + 1] < q.bottom) nb++;
      if (nb) n += 0.2 + nb * 0.3;
    }
    n += clamp(b.virage, 0, 1) * 0.9;              // jamais à cheval sur un coude : elle serait de travers
    // la flèche qui pointe vers nous se lit mal
    const dir = b.py - b.qy, lg = Math.hypot(b.px - b.qx, dir) || 1;
    n += Math.max(0, dir / lg) * 0.5;
    return n;
  }

  // Choisit la place pour toute l'étape : point de la ligne, taille et décalage
  function choisir(d) {
    const obs = d.obstacles ? d.obstacles() : [];
    const pr = clamp(d.ligne.progression, 0, 1), n = 72;
    // d.fin : pied de la porte de l'accueil ; la flèche s'arrête avant, sa pointe ne passe pas sur l'image
    const fin = Math.min(1, pr + avance(d, pr), d.fin ? d.fin - 1.9 * avance(d, d.fin) : 1);
    let nm = Infinity;
    ech = 1; decX = decY = 0;
    u = fin;
    for (let i = 0; i <= n; i++) {
      const uu = (fin * i) / n, k = note(d, uu, obs) + (1 - i / n) * 0.06;
      if (k < nm) { nm = k; u = uu; }
    }
    noteChoix = nm;
    if (!poser(d, u, b)) return false;
    const cx = (b.x0 + b.x1) / 2, l = Math.max(1, (b.x1 - b.x0) / 2);
    ech = clamp((Math.min(cx, d.w - cx) - 12) / l, 0.7, 1);
    if (!poser(d, u, b)) return false;
    const mx = d.E * 0.16;
    decX = clamp(Math.max(0, 16 - b.x0) - Math.max(0, b.x1 - (d.w - 16)), -mx, mx);
    decY = -clamp(b.y1 - (d.h - 40), 0, mx);
    return true;
  }
  // la pointe de la ligne entre dans l'encoche de la flèche
  function avance(d, uu) {
    d.ligne.pointA(uu, P).add(d.origine).applyMatrix4(d.camera.matrixWorldInverse);
    const s = -P.z / (d.camera.projectionMatrix.elements[5] * d.h * 0.5);
    return s > 0 ? (d.E * s * 0.2) / Math.max(1, d.ligne.longueur) : 0;
  }

  function attendre() { choisie = false; r.visible = r.echec = false; tAttente = tCalme = gene = 0; prPrec = -1; }
  r.maj = (d) => {
    const { ligne, dt } = d;
    if (!ligne || !d.camera || !d.origine || typeof ligne.pointA !== 'function') { r.ok = false; attendre(); return r; }
    const cle = d.w + 'x' + d.h + ':' + d.E + ':' + d.monde;
    if (cle !== cleTaille) { cleTaille = cle; r.ok = false; attendre(); }
    if (d.enRoute) { attendre(); return r; }        // en route : la flèche garde sa dernière pose (elle s'efface, CSS)
    if (!choisie) {
      // à l'arrivée : la ligne finit de se tracer et l'image se pose (moins de 45 px/s), puis la place est choisie
      const pr = ligne.progression, vue = poser(d, pr * 0.97, b) > 0;
      const v = vue && dt > 0 ? Math.hypot(b.px - vx, b.py - vy) / dt : 1e6;       // bout de ligne hors champ : on attend le délai
      vx = vue ? b.px : vx; vy = vue ? b.py : vy;
      tAttente += dt;
      tCalme = Math.abs(pr - prPrec) < 0.0012 && v < 45 ? tCalme + dt : 0;
      prPrec = pr;
      if (tCalme < 0.05 && tAttente < 0.6) return r;
      if (!choisir(d)) { r.ok = false; r.echec = tAttente > 1.2; return r; }     // aucune place : secours en bas au centre
      choisie = true; tControle = 1;
    } else if ((tControle -= dt) <= 0) {
      // un texte est venu dessous (fenêtre, police chargée…) : elle s'efface et se repose ailleurs, sans glisser
      tControle = 0.5;
      const e0 = ech, k = note(d, u, d.obstacles ? d.obstacles() : []);
      ech = e0;
      gene = k > noteChoix + 0.9 ? gene + 1 : 0;
      if (gene > 1) { attendre(); return r; }
    }
    r.ok = false; r.u = u;
    if (!poser(d, u, r)) { r.visible = false; return r; }
    const cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2;
    if (cx < -d.E || cx > d.w + d.E || cy < -d.E || cy > d.h + d.E || Math.max(r.x1 - r.x0, r.y1 - r.y0) > d.E * 2.2) { r.visible = false; return r; }
    r.x = cx - d.E / 2; r.y = cy - d.E / 2;
    const c = C.elements, k0 = 1 / (c[3] * d.E / 2 + c[7] * d.E / 2 + c[15]);
    let s = 'matrix3d(';
    for (let k = 0; k < 4; k++) {
      const ww = c[k * 4 + 3] * k0;
      s += (c[k * 4] * k0 - r.x * ww).toFixed(6) + ',' + (c[k * 4 + 1] * k0 - r.y * ww).toFixed(6) + ',' + (c[k * 4 + 2] * k0).toFixed(6) + ',' + ww.toFixed(8) + (k < 3 ? ',' : ')');
    }
    r.css = s;
    r.x += decX; r.x0 += decX; r.x1 += decX;
    r.y += decY; r.y0 += decY; r.y1 += decY;
    r.ok = r.visible = true;
    return r;
  };
  return r;
}
