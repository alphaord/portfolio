// util/uniformes.js — uniforms partagés (singleton U), section 6.7.1.
// Les shaders référencent ces objets TELS QUELS (par référence) : ne jamais les cloner.
// Le moteur met à jour les valeurs à chaque image (6.8.1, étape 6).

import { Vector2, Vector3, Color } from 'three';

export const U = {
  uTemps:         { value: 0 },
  uFlash:         { value: 0 },                          // 0..1, motif rapide de l'éclair
  uFlashLent:     { value: 0 },                          // 0..1, rémanence de 1,5 s
  uFlashDir:      { value: new Vector3(0, 1, 0) },       // direction monde vers la frappe
  uFlashCouleur:  { value: new Color('#DDF3FF') },
  uLuneDir:       { value: new Vector3(-0.25, 0.55, -0.8).normalize() }, // vers la lune (jamais nul : évite les NaN)
  uSourisNdc:     { value: new Vector2() },
  uSourisMonde:   { value: new Vector3() },              // point visé sur le plan y = 0 local du chapitre (monde)
  uSourisVitesse: { value: 0 },
  uCamPos:        { value: new Vector3() },
  uResolution:    { value: new Vector2(1, 1) },          // pixels physiques
  uProjEchelle:   { value: 1 },                          // px par mètre à 1 m : H / (2 · tan(fov/2))
  uVent:          { value: new Vector2(0.24, 0) },       // direction xz × force
  uPluie:         { value: 1 },
  uBruit2D:       { value: null },                       // RGBA 512² : R fbm, G Voronoï F1, B F2−F1, A ridged (tuilable)
  uBruit3D:       { value: null },                       // R8 64³ : bruit de valeur tuilable
  uQualite:       { value: 1 },                          // 1 haute, 0 basse

  // --- Extensions du lot moteur-rendu (additives, facultatives pour les autres lots) ---
  uLuneCouleur:    { value: new Color('#A9BCD0') },      // couleur du liseré de lune (encre, or en fusion)
  uGravureEchelle: { value: 1 },                         // multiplicateur de l'espacement des hachures (1 = défaut ; 1,15 si ça scintille)
};

// Copie des références de U dans un objet d'uniforms (tous, ou seulement `noms`).
export function lierU(uniforms, noms) {
  const liste = noms || Object.keys(U);
  for (const n of liste) if (U[n]) uniforms[n] = U[n];
  return uniforms;
}

// Aide pour le moteur : position caméra et échelle de projection (px physiques par mètre à 1 m).
export function majCamera(camera, hauteurPx) {
  if (!camera) return;
  U.uCamPos.value.setFromMatrixPosition(camera.matrixWorld);
  const fov = (camera.getEffectiveFOV ? camera.getEffectiveFOV() : camera.fov) * Math.PI / 180;
  const h = hauteurPx || U.uResolution.value.y || 1;
  U.uProjEchelle.value = h / (2 * Math.tan(Math.max(fov, 1e-3) / 2));
}

// Aide pour le moteur : résolution physique.
export function majResolution(largeurPx, hauteurPx) {
  U.uResolution.value.set(Math.max(1, largeurPx | 0), Math.max(1, hauteurPx | 0));
}
