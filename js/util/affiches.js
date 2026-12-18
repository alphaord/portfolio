// js/util/affiches.js — Les images des affiches tendues dans les portes (OMEGA, 18/12/2026, demande de Paul) : UNE image
// pleine par monde, au format A (1:√2). Code, Vidéo, Design et Contact sont des rendus Blender ; Depth Blitz est
// l'illustration officielle du jeu, étendue au format de l'affiche.
//  - prendreAffiche(id, ctx) → { u: { uImage, uPret } } : uniforms partagés par toutes les portes d'un même monde ;
//  - rendreAffiche(entree) : libère la texture ~3 s après la dernière porte de ce monde (un aller-retour ne recharge rien) ;
//  - l'image est décodée hors du fil principal et envoyée au GPU hors du rendu ; en attendant (ou si elle manque),
//    portail.js montre le dégradé du monde (uPret 0 → 1).

import * as THREE from 'three';

const url = (id, basse) => new URL('../../assets/affiches/' + id + (basse ? '-512' : '') + '.webp?v=1812f', import.meta.url).href;
const ENTREES = new Map();
const DELAI_LIBERATION = 3000;
let vide = null;
function texVide() {
  if (!vide) {
    vide = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
    vide.name = 'affiche-vide';
    vide.needsUpdate = true;
  }
  return vide;
}

// → { image, retournee } : retournee = première ligne en bas (déjà retournée au décodage)
async function lireImage(src) {
  if (typeof createImageBitmap === 'function') {
    try {
      const r = await fetch(src);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const image = await createImageBitmap(await r.blob(), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      return { image, retournee: true };
    } catch (e) { /* navigateur sans ces options : image classique */ }
  }
  const image = new Image();
  image.src = src;
  await image.decode();
  return { image, retournee: false };
}
const momentCreux = () => new Promise((r) => {
  if (typeof requestIdleCallback === 'function') requestIdleCallback(r, { timeout: 200 }); else setTimeout(r, 24);
});

async function charger(e) {
  const { image, retournee } = await lireImage(url(e.id, e.basse));
  const fermer = () => { if (image && typeof image.close === 'function') image.close(); };
  if (e.mort) { fermer(); return; }
  await momentCreux();
  if (e.mort) { fermer(); return; }
  const t = new THREE.Texture(image);
  t.name = 'affiche-' + e.id;
  t.colorSpace = THREE.SRGBColorSpace;
  t.flipY = !retournee;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  try { t.anisotropy = Math.min(e.basse ? 2 : 8, e.renderer.capabilities.getMaxAnisotropy()); } catch (err) { /* valeur par défaut */ }
  t.needsUpdate = true;
  e.tex = t; e.fermer = fermer;
  if (e.renderer && typeof e.renderer.initTexture === 'function') { try { e.renderer.initTexture(t); } catch (err) { /* au prochain rendu */ } }
  e.u.uImage.value = t;
  e.prete = true;
}

export function prendreAffiche(id, ctx) {
  const basse = !!(ctx && ctx.qualite === 'basse'), cle = id + (basse ? '|b' : '|h');
  let e = ENTREES.get(cle);
  if (!e) {
    e = {
      id, cle, basse, ref: 0, mort: false, prete: false, tex: null, fermer: null, minuteur: 0,
      renderer: (ctx && ctx.renderer) || null,
      u: { uImage: { value: texVide() }, uPret: { value: 0 } },
    };
    ENTREES.set(cle, e);
    charger(e).catch((err) => console.warn('[affiches] image absente : ' + id, err && err.message));
  }
  clearTimeout(e.minuteur); e.minuteur = 0;
  e.ref++;
  return e;
}

export function rendreAffiche(e) {
  if (!e || e.mort) return;
  e.ref = Math.max(0, e.ref - 1);
  if (e.ref > 0 || e.minuteur) return;
  e.minuteur = setTimeout(() => {
    e.minuteur = 0;
    if (e.ref > 0) return;
    e.mort = true;
    ENTREES.delete(e.cle);
    e.u.uImage.value = texVide();
    if (e.tex) { e.tex.dispose(); e.tex = null; }
    if (e.fermer) e.fermer();
  }, DELAI_LIBERATION);
}
