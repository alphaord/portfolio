// js/util/lueurs.js — Poussière de lumière de l'accueil, aux couleurs des mondes, et une lueur derrière chaque affiche
// (OMEGA, 18/12/2026). Un seul appel de dessin, aucune image téléchargée. Mouvement réduit : tout est posé.

import * as THREE from 'three';

/** creerLueurs(ctx, { centres, couleurs }) → { groupe, update(etat), dispose() } ; centres : centres des portes */
export function creerLueurs(ctx, { centres, couleurs }) {
  const basse = ctx.qualite === 'basse', reduit = !!ctx.reduit, n = centres.length, grains = basse ? 70 : 170;
  let graine = 17122026;
  const alea = () => { graine = (Math.imul(graine, 1664525) + 1013904223) >>> 0; return graine / 4294967296; };

  // tache en cloche (gaussienne ramenée à zéro au bord) : aucun contour de disque visible
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), d = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (let i = 0; i <= 16; i++) { const x = i / 16; d.addColorStop(x, 'rgba(255,255,255,' + (Math.exp(-5.5 * x * x) * (1 - x * x)).toFixed(4) + ')'); }
  g.fillStyle = d; g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: true });
  const geo = new THREE.PlaneGeometry(1, 1);
  const lot = new THREE.InstancedMesh(geo, mat, n + grains);
  lot.name = 'hub-lueurs'; lot.raycast = () => {}; lot.frustumCulled = false; lot.renderOrder = -1;
  lot.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array((n + grains) * 3), 3);
  const M = new THREE.Matrix4(), col = new THREE.Color();
  centres.forEach((b, i) => {
    lot.setMatrixAt(i, M.makeScale(11, 12.5, 1).setPosition(b[0], b[1] + 0.2, b[2] - 0.9));
    lot.setColorAt(i, col.set(couleurs[i]).multiplyScalar(0.55));
  });
  for (let k = 0; k < grains; k++) {
    // la poussière suit la diagonale des portes et prend la couleur du monde voisin
    const u = alea(), i = Math.min(n - 1, Math.floor(u * n)), s = 0.09 + alea() * alea() * 0.2;
    const x = -9 + u * 36 + (alea() - 0.5) * 14, z = 10 - u * 62 + (alea() - 0.5) * 12, y = 0.3 + alea() * 12;
    lot.setMatrixAt(n + k, M.makeScale(s, s, 1).setPosition(x, y, z));
    lot.setColorAt(n + k, col.set(alea() < 0.35 ? '#FFFFFF' : couleurs[i]).multiplyScalar(0.55 + alea() * 0.6));
  }
  return {
    groupe: lot,
    update(etat) { if (!reduit && etat && Number.isFinite(etat.t)) lot.position.y = 0.12 * Math.sin(etat.t * 0.35); },
    dispose() { lot.dispose(); geo.dispose(); mat.dispose(); tex.dispose(); if (lot.parent) lot.parent.remove(lot); },
  };
}
