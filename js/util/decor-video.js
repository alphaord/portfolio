// =====================================================================================
//  js/util/decor-video.js — Décor du monde 03 « Vidéo & chaîne » (OMEGA, 04/12/2026).
//  Trois couches qui remplissent le vide rouge sans gêner les stations :
//   - ICÔNES de créateur qui flottent (bouton lecture, cœur, cloche, bulle de commentaire, note de musique) ;
//   - BOKEH de studio : disques doux au loin, toujours face à la caméra ;
//   - PELLICULES qui défilent derrière chaque station, avec les miniatures des vidéos dans les images.
//  Aucun nouveau programme :
//   - icônes : InstancedMesh + MeshStandard du kit (même programme que la forme d'onde de la frise) ;
//   - bokeh : InstancedMesh + MeshBasic + carte + instanceColor créé avant la compilation (programme des ombres
//     douces du kit) ;
//   - pellicules : MeshBasic + carte, transparent (programme des faces texte du chapitre).
//  Mouvement réduit : tout est posé, rien ne bouge (ni flottement, ni scintillement, ni défilement).
// =====================================================================================

import * as THREE from 'three';

const DEUX_PI = Math.PI * 2;
const AXE_Y = new THREE.Vector3(0, 1, 0);
const AXE_Z = new THREE.Vector3(0, 0, 1);

// Générateur pseudo-aléatoire à graine (placement identique à chaque visite)
function aleatoire(graine) {
  let s = (graine >>> 0) || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// ================================================================ formes des icônes (≈ 1 m de haut, centrées)

export function formeRect(l, h, r, cx = 0, cy = 0) {
  const s = new THREE.Shape();
  const x0 = cx - l / 2, x1 = cx + l / 2, y0 = cy - h / 2, y1 = cy + h / 2;
  if (!(r > 0)) {
    // coins vifs : 4 points (des quadratiques de rayon nul donneraient des dizaines de points presque confondus)
    s.moveTo(x0, y0); s.lineTo(x1, y0); s.lineTo(x1, y1); s.lineTo(x0, y1); s.closePath();
    return s;
  }
  s.moveTo(x0 + r, y0);
  s.lineTo(x1 - r, y0); s.quadraticCurveTo(x1, y0, x1, y0 + r);
  s.lineTo(x1, y1 - r); s.quadraticCurveTo(x1, y1, x1 - r, y1);
  s.lineTo(x0 + r, y1); s.quadraticCurveTo(x0, y1, x0, y1 - r);
  s.lineTo(x0, y0 + r); s.quadraticCurveTo(x0, y0, x0 + r, y0);
  return s;
}

export function formesIcone(type) {
  if (type === 'lecture') return [formeRect(1.0, 0.72, 0.2)];
  if (type === 'triangle') {
    const s = new THREE.Shape();
    s.moveTo(-0.13, -0.17); s.lineTo(0.21, 0); s.lineTo(-0.13, 0.17); s.closePath();
    return [s];
  }
  if (type === 'coeur') {
    const s = new THREE.Shape();
    s.moveTo(0, -0.42);
    s.bezierCurveTo(-0.1, -0.32, -0.5, -0.1, -0.5, 0.14);
    s.bezierCurveTo(-0.5, 0.34, -0.34, 0.46, -0.2, 0.46);
    s.bezierCurveTo(-0.1, 0.46, -0.03, 0.4, 0, 0.32);
    s.bezierCurveTo(0.03, 0.4, 0.1, 0.46, 0.2, 0.46);
    s.bezierCurveTo(0.34, 0.46, 0.5, 0.34, 0.5, 0.14);
    s.bezierCurveTo(0.5, -0.1, 0.1, -0.32, 0, -0.42);
    return [s];
  }
  if (type === 'cloche') {
    const s = new THREE.Shape();
    s.moveTo(-0.42, -0.24);
    s.lineTo(0.42, -0.24);
    s.quadraticCurveTo(0.33, -0.16, 0.31, 0.0);
    s.lineTo(0.27, 0.2);
    s.quadraticCurveTo(0.22, 0.42, 0, 0.43);
    s.quadraticCurveTo(-0.22, 0.42, -0.27, 0.2);
    s.lineTo(-0.31, 0.0);
    s.quadraticCurveTo(-0.33, -0.16, -0.42, -0.24);
    const battant = new THREE.Shape();
    battant.absarc(0, -0.33, 0.085, 0, DEUX_PI, false);
    const tete = new THREE.Shape();
    tete.absarc(0, 0.47, 0.055, 0, DEUX_PI, false);
    return [s, battant, tete];
  }
  if (type === 'bulle') {
    const l = -0.45, rr = 0.45, b = -0.2, t = 0.4, r = 0.18;
    const s = new THREE.Shape();
    s.moveTo(l + r, b);
    s.lineTo(-0.22, b); s.lineTo(-0.32, -0.42); s.lineTo(-0.02, b);
    s.lineTo(rr - r, b); s.quadraticCurveTo(rr, b, rr, b + r);
    s.lineTo(rr, t - r); s.quadraticCurveTo(rr, t, rr - r, t);
    s.lineTo(l + r, t); s.quadraticCurveTo(l, t, l, t - r);
    s.lineTo(l, b + r); s.quadraticCurveTo(l, b, l + r, b);
    // trois points « … » percés
    for (const x of [-0.2, 0, 0.2]) {
      const p = new THREE.Path();
      p.absarc(x, 0.1, 0.055, 0, DEUX_PI, true);
      s.holes.push(p);
    }
    return [s];
  }
  if (type === 'note') {
    // double croche : deux têtes inclinées, deux hampes, une barre
    const t1 = new THREE.Shape(); t1.absellipse(-0.22, -0.28, 0.16, 0.115, 0, DEUX_PI, false, -0.35);
    const t2 = new THREE.Shape(); t2.absellipse(0.3, -0.18, 0.16, 0.115, 0, DEUX_PI, false, -0.35);
    const h1 = formeRect(0.065, 0.66, 0.0, -0.085, 0.04);
    const h2 = formeRect(0.065, 0.66, 0.0, 0.435, 0.14);
    const barre = new THREE.Shape();
    barre.moveTo(-0.117, 0.27); barre.lineTo(0.467, 0.37); barre.lineTo(0.467, 0.5); barre.lineTo(-0.117, 0.4); barre.closePath();
    return [t1, t2, h1, h2, barre];
  }
  return [formeRect(0.6, 0.6, 0.1)];
}

// Sans biseau et peu de segments : ces icônes sont petites et loin (10 à 25 m), et une trentaine d'instances avec
// biseau coûtaient ≈ 28 k triangles (budget du monde : 30 k). Ici ≈ 3,5 k en haute, ≈ 1,2 k en basse.
function geometrieIcone(type, basse) {
  const ep = type === 'triangle' ? 0.06 : 0.14;
  const geo = new THREE.ExtrudeGeometry(formesIcone(type), {
    depth: ep,
    bevelEnabled: false,
    curveSegments: basse ? 3 : 4,
  });
  // centré en épaisseur ; le triangle de lecture se pose sur la face avant de la dalle (z +0,07)
  geo.translate(0, 0, type === 'triangle' ? 0.068 : -ep / 2);
  geo.computeBoundingSphere();
  return geo;
}

// ================================================================ textures

function texture(ctx, canvas) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  try {
    const r = ctx && ctx.renderer;
    if (r && r.capabilities && typeof r.capabilities.getMaxAnisotropy === 'function') {
      t.anisotropy = Math.min(ctx.qualite === 'basse' ? 2 : 8, r.capabilities.getMaxAnisotropy());
    }
  } catch (e) { /* anisotropie par défaut */ }
  return t;
}

// Disque de bokeh : cœur doux et bord un peu plus marqué (comme un flou d'objectif)
function textureBokeh(ctx) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  const d = g.createRadialGradient(64, 64, 0, 64, 64, 63);
  d.addColorStop(0, 'rgba(255,255,255,0.55)');
  d.addColorStop(0.72, 'rgba(255,255,255,0.42)');
  d.addColorStop(0.88, 'rgba(255,255,255,0.62)');
  d.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = d;
  g.fillRect(0, 0, 128, 128);
  return texture(ctx, c);
}

// Pellicule : un motif de 3 images (une par miniature) entre deux rangées de perforations.
// Logique 1320 × 320 px ; 1 px = HAUTEUR_PELLICULE / 320 m.
const MOTIF = { W: 1320, H: 320, periode: 440, bande: 46, image: { x: 24, y: 50, l: 392, h: 220 }, perf: { pas: 55, l: 26, h: 18, r: 4 } };

function rectArrondi(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
  g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
  g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y);
  g.closePath();
}

function dessinerPellicule(g, images, couleurs) {
  const M = MOTIF;
  g.clearRect(0, 0, M.W, M.H);
  g.fillStyle = couleurs.film;
  g.fillRect(0, 0, M.W, M.H);
  for (let k = 0; k < 3; k++) {
    const x0 = k * M.periode + M.image.x, y0 = M.image.y, w = M.image.l, h = M.image.h;
    const im = images[k % Math.max(1, images.length)];
    g.save();
    rectArrondi(g, x0, y0, w, h, 6);
    g.clip();
    if (im && im.complete && im.naturalWidth > 0) {
      // couvrir la fenêtre (recadrage centré), un peu assombri pour rester un décor
      const s = Math.max(w / im.naturalWidth, h / im.naturalHeight);
      const iw = im.naturalWidth * s, ih = im.naturalHeight * s;
      g.drawImage(im, x0 + (w - iw) / 2, y0 + (h - ih) / 2, iw, ih);
      g.fillStyle = 'rgba(20, 2, 6, 0.18)';
      g.fillRect(x0, y0, w, h);
    } else {
      const d = g.createLinearGradient(x0, y0, x0 + w, y0 + h);
      d.addColorStop(0, couleurs.imageA);
      d.addColorStop(1, couleurs.imageB);
      g.fillStyle = d;
      g.fillRect(x0, y0, w, h);
      g.fillStyle = 'rgba(255,255,255,0.55)';
      g.beginPath();
      g.moveTo(x0 + w / 2 - 22, y0 + h / 2 - 28);
      g.lineTo(x0 + w / 2 + 30, y0 + h / 2);
      g.lineTo(x0 + w / 2 - 22, y0 + h / 2 + 28);
      g.closePath();
      g.fill();
    }
    g.restore();
    g.strokeStyle = 'rgba(255,255,255,0.10)';
    g.lineWidth = 2;
    rectArrondi(g, x0 + 1, y0 + 1, w - 2, h - 2, 6);
    g.stroke();
  }
  // perforations percées (transparentes)
  g.save();
  g.globalCompositeOperation = 'destination-out';
  const P = M.perf;
  for (let x = P.pas / 2 - P.l / 2; x < M.W; x += P.pas) {
    for (const yc of [M.bande / 2, M.H - M.bande / 2]) {
      rectArrondi(g, x, yc - P.h / 2, P.l, P.h, P.r);
      g.fill();
    }
  }
  g.restore();
}

// ================================================================ outils de placement

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();

function distanceSegment(p, a, b) {
  _a.fromArray(a); _b.fromArray(b);
  _c.subVectors(_b, _a);
  const l2 = _c.lengthSq();
  const t = l2 > 0 ? THREE.MathUtils.clamp(_b.subVectors(p, _a).dot(_c) / l2, 0, 1) : 0;
  return p.distanceTo(_a.addScaledVector(_c, t));
}

function dansBoite(p, b, marge) {
  return p.x > b[0] - marge && p.x < b[1] + marge && p.y > b[2] - marge && p.y < b[3] + marge && p.z > b[4] - marge && p.z < b[5] + marge;
}

// ================================================================ creerDecorVideo
/**
 * creerDecorVideo(ctx, opts) → { groupe, update(t, dt, camera), dispose() }
 * opts : {
 *   basse, reduit, materiaux: { lecture, triangle, coeur, cloche, bulle, note } (MeshStandard du kit),
 *   zonesIcones: [{ boite: [x0, x1, y0, y1, z0, z1], n }], zonesBokeh: idem,
 *   chemin: [[x, y, z], …] (positions de la caméra, polyligne), vues: [[camera, sujet, rayon?], …] (lignes de vue à garder ; avec
 *   rayon, aussi le cône du sujet vu de la caméra : aucune icône devant ni derrière lui à l'écran),
 *   interdits: [boite, …] (sujets), regards: [[x, y, z], …] (les icônes se tournent vers le plus proche),
 *   pellicules: [{ centre, regard, longueur, rayon, inclinaison, onde }], miniatures: [url, …],
 *   couleurs: { bokeh: [hex, …], film, imageA, imageB },
 * }
 */
export function creerDecorVideo(ctx, opts = {}) {
  const basse = !!opts.basse;
  const reduit = !!opts.reduit;
  const groupe = new THREE.Group();
  groupe.name = 'video-decor';
  const jetables = [];
  const garder = (x) => { jetables.push(x); return x; };
  const alea = aleatoire(20181204);
  let detruit = false;

  const chemin = Array.isArray(opts.chemin) ? opts.chemin : [];
  const vues = Array.isArray(opts.vues) ? opts.vues : [];
  const interdits = Array.isArray(opts.interdits) ? opts.interdits : [];
  const regards = (Array.isArray(opts.regards) ? opts.regards : []).map((r) => new THREE.Vector3().fromArray(r));

  // repères des pellicules (mêmes poses que leur construction, §3). Vu de la caméra de sa station (son `regard`),
  // rien ne doit passer sur une pellicule : ni devant (icône collée sur le film), ni derrière (cachée par lui).
  // Test : on projette le point depuis cette caméra sur le plan de la pellicule et on regarde s'il tombe dans sa
  // bande, élargie du rayon apparent de l'objet.
  const HAUTEUR = 1.2;
  const liste = Array.isArray(opts.pellicules) ? opts.pellicules : [];
  const posePellicule = (pe, o, v) => {
    o.position.fromArray(pe.centre);
    o.quaternion.identity();
    o.lookAt(v.fromArray(pe.regard));
    o.rotateOnAxis(AXE_Z, pe.inclinaison || 0);
    o.updateMatrix();
  };
  // Points de vue testés : la caméra de la station, plus les positions du trajet (sommets et milieux du `chemin`)
  // à moins de VOISINAGE_PELLICULE m de la pellicule et devant elle (une icône ne doit pas la couvrir en route non plus).
  const VOISINAGE_PELLICULE = 33;
  const _vTmp = new THREE.Vector3();
  const pointsChemin = [];
  for (let i = 0; i < chemin.length; i++) {
    pointsChemin.push(new THREE.Vector3().fromArray(chemin[i]));
    if (i + 1 < chemin.length) pointsChemin.push(new THREE.Vector3().fromArray(chemin[i]).lerp(_vTmp.fromArray(chemin[i + 1]), 0.5));
  }
  const reperesPellicules = liste.map((pe) => {
    const o = new THREE.Object3D();
    posePellicule(pe, o, new THREE.Vector3());
    const inv = o.matrix.clone().invert();
    const cam = new THREE.Vector3().fromArray(pe.regard).applyMatrix4(inv);   // ≈ (0, 0, distance) : +z vers elle
    const cams = [cam];
    for (const q of pointsChemin) {
      const l = q.clone().applyMatrix4(inv);
      if (l.z > 0.5 && l.length() < VOISINAGE_PELLICULE) cams.push(l);
    }
    return { inv, cams, L: pe.longueur || 10, R: pe.rayon || 14, A: pe.onde ?? 0.25 };
  });
  const _loc = new THREE.Vector3();
  function prochePellicule(p, rayon) {
    for (const r of reperesPellicules) {
      _loc.copy(p).applyMatrix4(r.inv);
      if (_loc.z < -10) continue;             // à plus de 10 m derrière la pellicule : hors de son voisinage
      for (const c of r.cams) {
        const dz = c.z - _loc.z;
        if (dz < 0.5) continue;               // derrière ce point de vue (ou tout contre)
        const k = c.z / dz;                    // homothétie de centre le point de vue, vers le plan z = 0
        const x = c.x + (_loc.x - c.x) * k;
        const y = c.y + (_loc.y - c.y) * k;
        const m = rayon * k;
        if (Math.abs(x) < r.L / 2 + m && Math.abs(y) < HAUTEUR / 2 + r.A + m) return true;
      }
    }
    return false;
  }

  // cône de vue d'une station : depuis la caméra a, le sujet b occupe un demi-angle atan((rayon + marge) / |ab|) ;
  // une icône dans ce cône passerait devant ou derrière le sujet à l'écran (portrait compris)
  const _u = new THREE.Vector3(), _w = new THREE.Vector3();
  const PROFONDEUR_CONE = 60;                  // m derrière le sujet (17/12 : tout le fond ; de petites icônes pointaient entre les cartes)
  function dansConeVue(p, a, b, rayon, marge) {
    _u.set(p.x - a[0], p.y - a[1], p.z - a[2]);
    _w.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const d = _w.length();
    if (d < 1e-6 || _u.dot(_w) <= 0) return false;          // derrière la caméra
    if (_u.length() > d + PROFONDEUR_CONE) return false;     // loin derrière le sujet : le reste du monde
    return _u.angleTo(_w) < Math.atan((rayon + marge) / d);
  }

  function placeLibre(p, margeChemin, margeVue, margePellicule, margeCone) {
    for (let i = 0; i + 1 < chemin.length; i++) if (distanceSegment(p, chemin[i], chemin[i + 1]) < margeChemin) return false;
    for (const vu of vues) {
      if (distanceSegment(p, vu[0], vu[1]) < margeVue) return false;
      if (margeCone != null && vu[2] > 0 && dansConeVue(p, vu[0], vu[1], vu[2], margeCone)) return false;
    }
    for (const b of interdits) if (dansBoite(p, b, 0.9)) return false;
    if (prochePellicule(p, margePellicule)) return false;
    return true;
  }
  function tirerDans(boite, margeChemin, margeVue, margePellicule, margeCone) {
    const p = new THREE.Vector3();
    for (let essai = 0; essai < 60; essai++) {
      p.set(
        THREE.MathUtils.lerp(boite[0], boite[1], alea()),
        THREE.MathUtils.lerp(boite[2], boite[3], alea()),
        THREE.MathUtils.lerp(boite[4], boite[5], alea()));
      if (placeLibre(p, margeChemin, margeVue, margePellicule, margeCone)) return p;
    }
    return null;
  }

  // ============================================================ 1. icônes
  // basse : trois sortes seulement (4 appels de dessin au lieu de 6)
  const TYPES = basse ? ['lecture', 'coeur', 'cloche'] : ['lecture', 'coeur', 'cloche', 'bulle', 'note'];
  const icones = [];                          // { type, base, q0, echelle, amp, w, phase, phase2 }
  let n = 0;
  for (const z of (opts.zonesIcones || [])) {
    const nb = basse ? Math.ceil(z.n / 2) : z.n;
    for (let i = 0; i < nb; i++) {
      const p = tirerDans(z.boite, 3.4, 2.4, 0.7, 0.7);
      if (!p) continue;
      const type = TYPES[n % TYPES.length];
      n++;
      // face au regard de la zone (caméra de la station qui la cadre), sinon au plus proche ; un peu de travers
      let cible = regards[0] || new THREE.Vector3(0, p.y, p.z + 10);
      if (Array.isArray(z.regard)) cible = new THREE.Vector3().fromArray(z.regard);
      else {
        let dmin = Infinity;
        for (const r of regards) { const d = r.distanceToSquared(p); if (d < dmin) { dmin = d; cible = r; } }
      }
      const o = new THREE.Object3D();
      o.position.copy(p);
      o.lookAt(cible);
      o.rotateY((alea() - 0.5) * 0.7);
      o.rotateZ((alea() - 0.5) * 0.5);
      const echelle = (type === 'lecture' ? 0.85 : 0.6) + alea() * 0.45;
      icones.push({
        type, base: p, q0: o.quaternion.clone(), echelle,
        amp: 0.10 + alea() * 0.12, w: DEUX_PI / (5 + alea() * 4), phase: alea() * DEUX_PI, phase2: alea() * DEUX_PI,
      });
    }
  }
  const mats = opts.materiaux || {};
  const lots = [];                             // { mesh, liste d'icônes }
  const ajouterLot = (typeGeo, typeIcones, mat) => {
    const liste = icones.filter((x) => x.type === typeIcones);
    if (!liste.length || !mat) return;
    const geo = garder(geometrieIcone(typeGeo, basse));
    const mesh = new THREE.InstancedMesh(geo, mat, liste.length);
    mesh.name = 'video-icones-' + typeGeo;
    mesh.raycast = () => {};
    mesh.instanceMatrix.setUsage(reduit ? THREE.StaticDrawUsage : THREE.DynamicDrawUsage);
    groupe.add(mesh);
    lots.push({ mesh, liste });
  };
  ajouterLot('lecture', 'lecture', mats.lecture);
  ajouterLot('triangle', 'lecture', mats.triangle);
  ajouterLot('coeur', 'coeur', mats.coeur);
  ajouterLot('cloche', 'cloche', mats.cloche);
  ajouterLot('bulle', 'bulle', mats.bulle);
  ajouterLot('note', 'note', mats.note);

  const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _qy = new THREE.Quaternion(), _s = new THREE.Vector3();
  function poserIcones(t) {
    // boucles indexées : aucune fermeture créée à chaque image
    for (let k = 0; k < lots.length; k++) {
      const lot = lots[k];
      const l = lot.liste;
      for (let j = 0; j < l.length; j++) {
        const ic = l[j];
        const bob = reduit ? 0 : Math.sin(t * ic.w + ic.phase);
        _p.copy(ic.base); _p.y += ic.amp * bob;
        _qy.setFromAxisAngle(AXE_Y, reduit ? 0 : 0.22 * Math.sin(t * ic.w * 0.5 + ic.phase2));
        _q.copy(ic.q0).multiply(_qy);
        _s.setScalar(ic.echelle);
        _m.compose(_p, _q, _s);
        lot.mesh.setMatrixAt(j, _m);
      }
      lot.mesh.instanceMatrix.needsUpdate = true;
    }
  }
  poserIcones(0);
  for (const lot of lots) {
    lot.mesh.computeBoundingSphere();
    if (lot.mesh.boundingSphere) lot.mesh.boundingSphere.radius += 1.5;   // flottement et travers
  }

  // ============================================================ 2. bokeh
  const bokeh = [];
  for (const z of (opts.zonesBokeh || [])) {
    const nb = basse ? Math.ceil(z.n / 2) : z.n;
    for (let i = 0; i < nb; i++) {
      const p = tirerDans(z.boite, 6, 3, 2.4);
      if (p) bokeh.push({ p, s: 1.2 + alea() * 3.4, w: 0.4 + alea() * 0.6, phase: alea() * DEUX_PI, c: alea(), k: 0.07 + alea() * 0.15 });
    }
  }
  let meshBokeh = null;
  if (bokeh.length) {
    const geo = garder(new THREE.PlaneGeometry(1, 1));
    const tex = garder(textureBokeh(ctx));
    const mat = garder(new THREE.MeshBasicMaterial({
      map: tex, transparent: true, depthWrite: false, fog: true, blending: THREE.AdditiveBlending,
    }));
    meshBokeh = new THREE.InstancedMesh(geo, mat, bokeh.length);
    meshBokeh.name = 'video-bokeh';
    meshBokeh.raycast = () => {};
    meshBokeh.frustumCulled = false;          // tournés vers la caméra à chaque image
    meshBokeh.renderOrder = -1;
    meshBokeh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // instanceColor créé AVANT la compilation : même variante que les ombres douces du kit
    meshBokeh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(bokeh.length * 3), 3);
    const palette = (opts.couleurs && opts.couleurs.bokeh) || ['#FF8A80', '#FFFFFF', '#FF3B30'];
    const col = new THREE.Color();
    bokeh.forEach((b, i) => {
      col.set(palette[Math.floor(b.c * palette.length) % palette.length]).multiplyScalar(b.k);
      meshBokeh.setColorAt(i, col);
    });
    meshBokeh.instanceColor.needsUpdate = true;
    groupe.add(meshBokeh);
  }
  function poserBokeh(t, camera) {
    if (!meshBokeh) return;
    if (camera && camera.quaternion) _q.copy(camera.quaternion); else _q.identity();
    for (let i = 0; i < bokeh.length; i++) {
      const b = bokeh[i];
      const s = b.s * (reduit ? 1 : 1 + 0.07 * Math.sin(t * b.w + b.phase));
      _s.set(s, s, s);
      _m.compose(b.p, _q, _s);
      meshBokeh.setMatrixAt(i, _m);
    }
    meshBokeh.instanceMatrix.needsUpdate = true;
  }
  poserBokeh(0, null);

  // ============================================================ 3. pellicules (HAUTEUR, liste et posePellicule : plus haut)
  const LONGUEUR_MOTIF = HAUTEUR * MOTIF.W / MOTIF.H;
  const PELLICULE_VUE = [33, 39];             // m : pleine opacité en deçà, invisible au-delà
  let texPellicule = null;
  const pellicules = [];                       // { mesh, mat, centre }
  const images = [];
  if (liste.length) {
    const canvas = document.createElement('canvas');
    canvas.width = basse ? MOTIF.W / 2 : MOTIF.W;
    canvas.height = basse ? MOTIF.H / 2 : MOTIF.H;
    const g = canvas.getContext('2d');
    g.setTransform(canvas.width / MOTIF.W, 0, 0, canvas.height / MOTIF.H, 0, 0);
    const couleurs = Object.assign({ film: '#14030A', imageA: '#4A060B', imageB: '#1A0306' }, opts.couleurs || {});
    texPellicule = garder(texture(ctx, canvas));
    texPellicule.wrapS = THREE.RepeatWrapping;
    texPellicule.wrapT = THREE.ClampToEdgeWrapping;
    const redessiner = () => {
      if (detruit) return;
      dessinerPellicule(g, images, couleurs);
      texPellicule.needsUpdate = true;
    };
    for (const url of (opts.miniatures || []).slice(0, 3)) {
      if (!url) continue;
      const im = new Image();
      im.decoding = 'async';
      im.onload = redessiner;
      im.onerror = () => {};
      im.src = url;
      images.push(im);
    }
    redessiner();

    // une bande par station : le long de x local, cintrée vers la caméra, ondulée, puis tournée vers son regard.
    // Un maillage par bande (même matériau de base, même texture : même programme), qui n'apparaît qu'en approchant
    // de sa station (fondu d'opacité entre PELLICULE_VUE[1] et [0] m) : de loin, une bande traînerait derrière les
    // textes et les sujets d'une autre station. Une ou deux bandes dessinées à la fois.
    const o = new THREE.Object3D();
    const v = new THREE.Vector3();
    const matBase = new THREE.MeshBasicMaterial({ map: texPellicule, transparent: true, depthWrite: false, fog: true });
    liste.forEach((pe, k) => {
      const L = pe.longueur || 10, R = pe.rayon || 14, A = pe.onde ?? 0.25;
      const nSeg = basse ? 24 : 48;
      posePellicule(pe, o, v);
      const pos = [], uv = [], idx = [];
      const decalU = k * 0.37;
      for (let i = 0; i <= nSeg; i++) {
        const x = -L / 2 + (L * i) / nSeg;
        const zc = (x * x) / (2 * R);
        const yc = A * Math.sin(x * 0.45 + k * 1.7);
        for (const s of [-1, 1]) {
          v.set(x, yc + (s * HAUTEUR) / 2, zc).applyMatrix4(o.matrix);
          pos.push(v.x, v.y, v.z);
          uv.push((x + L / 2) / LONGUEUR_MOTIF + decalU, s < 0 ? 0 : 1);
        }
        if (i < nSeg) {
          const a = i * 2;
          idx.push(a, a + 2, a + 3, a, a + 3, a + 1);
        }
      }
      const geo = garder(new THREE.BufferGeometry());
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(idx);
      geo.computeBoundingSphere();
      const mat = garder(matBase.clone());
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = 'video-pellicule-' + (k + 1);
      mesh.raycast = () => {};
      groupe.add(mesh);
      pellicules.push({ mesh, mat, centre: new THREE.Vector3().fromArray(pe.centre) });
    });
    matBase.dispose();
  }
  const _cam = new THREE.Vector3();
  function poserPellicules(camera) {
    if (!pellicules.length || !camera || !camera.position) return;
    groupe.updateWorldMatrix(true, false);
    groupe.worldToLocal(_cam.copy(camera.position));
    for (let k = 0; k < pellicules.length; k++) {
      const pl = pellicules[k];
      const d = _cam.distanceTo(pl.centre);
      const x = Math.min(1, Math.max(0, (d - PELLICULE_VUE[0]) / (PELLICULE_VUE[1] - PELLICULE_VUE[0])));
      const a = 1 - x * x * (3 - 2 * x);
      pl.mat.opacity = a;
      pl.mesh.visible = a > 0.01;
    }
  }

  // ============================================================ update / dispose
  function update(t, dt, camera) {
    if (detruit) return;
    if (!reduit) poserIcones(t);
    poserBokeh(t, camera);
    poserPellicules(camera);
    if (texPellicule && !reduit) texPellicule.offset.x = (texPellicule.offset.x - (dt || 0) * 0.045) % 1;
  }

  function dispose() {
    if (detruit) return;
    detruit = true;
    for (const im of images) { im.onload = null; im.onerror = null; }
    for (const lot of lots) { try { lot.mesh.dispose(); } catch (e) { /* rien */ } }
    if (meshBokeh) { try { meshBokeh.dispose(); } catch (e) { /* rien */ } }
    for (const x of jetables) { try { x.dispose(); } catch (e) { /* rien */ } }
    jetables.length = 0;
    if (groupe.parent) groupe.parent.remove(groupe);
    groupe.clear();
  }

  return { groupe, update, dispose, nbIcones: icones.length, nbBokeh: bokeh.length };
}
