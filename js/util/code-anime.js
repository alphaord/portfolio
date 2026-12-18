// =====================================================================================
// code-anime.js : le code qui vit dans le monde « Code » (17/12/2026, demande de Paul)
//   creerMatFrappe   écran de code : le texte est dessiné UNE fois dans une texture, la frappe, le curseur et le
//                    balayage « code → résultat » sont faits par le shader (aucun envoi de texture par image)
//   creerFrappe      rythme de la frappe : lettre par lettre, sorties de terminal d'un bloc, reprise en boucle
//   creerGlyphes     signes de code qui flottent ({ } </> ; => …) : un seul appel de dessin, animés par le shader
// Coût total : 2 programmes, 2 triangles par signe, quelques nombres par image côté processeur.
// =====================================================================================
import * as THREE from 'three';

const FRAPPE_VS = /* glsl */`
varying vec2 vUv;
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;
const FRAPPE_FS = /* glsl */`
uniform sampler2D map;
uniform vec2 uTete;        // ligne en cours, x atteint (uv)
uniform vec3 uLignes;      // haut de la première ligne (depuis le haut), hauteur de ligne, marge gauche (uv)
uniform vec3 uFond;
uniform vec3 uCurseur;
uniform float uClignote;
uniform float uLargeur;    // largeur du curseur (uv)
uniform float uBalai;      // -1 : écran normal ; 0 → 1 : le code s'efface de gauche à droite
varying vec2 vUv;
#include <fog_pars_fragment>
void main() {
  if (vUv.x < uBalai) discard;
  vec3 col = texture2D(map, vUv).rgb;
  float y = (1.0 - vUv.y - uLignes.x) / uLignes.y;
  float l = floor(y);
  float zone = step(uLignes.z, vUv.x) * step(0.0, y) * step(vUv.x, 0.988) * step(0.014, vUv.y);
  float apres = step(uTete.x + 0.5, l) + (1.0 - step(0.5, abs(l - uTete.x))) * step(uTete.y, vUv.x);
  col = mix(col, uFond, zone * clamp(apres, 0.0, 1.0));
  float ici = (1.0 - step(0.5, abs(l - uTete.x))) * zone;
  col += ici * vec3(0.012, 0.015, 0.035);
  float f = fract(y);
  float barre = ici * step(uTete.y + uLargeur, vUv.x) * step(vUv.x, uTete.y + uLargeur * 2.6) * step(0.14, f) * step(f, 0.86);
  col = mix(col, uCurseur, barre * uClignote);
  if (uBalai >= 0.0) {
    float d = vUv.x - uBalai;
    col += vec3(0.75, 0.82, 1.6) * exp(-d * 26.0) * 0.55 * smoothstep(0.0, 0.02, uBalai);
    col = mix(col, vec3(1.6, 1.7, 2.2), step(d, 0.006) * smoothstep(0.0, 0.02, uBalai));
  }
  gl_FragColor = vec4(col, 1.0);
  #include <fog_fragment>
}
`;

// mesure : renvoyée par le dessin du panneau { haut, lh, marge, deb: [], fin: [], n: [] } en uv
export function creerMatFrappe(texture, mesure, { fond, curseur = '#FFD60A' }) {
  const mat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      map: { value: null },
      uTete: { value: new THREE.Vector2(99, 0) },
      uLignes: { value: new THREE.Vector3(mesure.haut, mesure.lh, mesure.marge) },
      uFond: { value: new THREE.Color(fond) },
      uCurseur: { value: new THREE.Color(curseur) },
      uClignote: { value: 0 },
      uLargeur: { value: mesure.curseur },
      uBalai: { value: -1 },
    }]),
    vertexShader: FRAPPE_VS, fragmentShader: FRAPPE_FS, transparent: true, fog: true,
  });
  mat.uniforms.map.value = texture;          // après merge (qui clonerait la texture)
  mat.customProgramCacheKey = () => 'code-frappe-v1';
  return mat;
}

// Rythme : vitesse en signes par seconde ; blocs = lignes affichées d'un coup (sorties de terminal) ;
// repos = secondes à l'arrêt une fois tout écrit (0 : pas de reprise)
export function creerFrappe(mat, mesure, { vitesse = 42, pause = 0.16, repos = 7, blocs = null, depart = 0 } = {}) {
  const t0 = [];
  let total = 0;
  for (let i = 0; i < mesure.n.length; i++) {
    t0.push(total);
    const bloc = blocs && blocs.has(i);
    total += (bloc ? 0.34 : mesure.n[i] / vitesse) + pause * (blocs && !bloc ? 3 : 1);
  }
  let t = depart;
  const u = mat.uniforms;
  function poser(clignote) {
    let i = t0.length - 1;
    while (i > 0 && t < t0[i]) i--;
    const bloc = blocs && blocs.has(i);
    const n = Math.max(1, mesure.n[i]);
    const lu = Math.min(n, Math.floor((t - t0[i]) * vitesse));
    const f = bloc ? (t - t0[i] > 0.3 ? 1 : 0) : lu / n;
    u.uTete.value.set(i, mesure.deb[i] + (mesure.fin[i] - mesure.deb[i]) * f);
    u.uClignote.value = clignote;
  }
  return {
    get fini() { return t >= total; },
    get part() { return total ? Math.min(1, t / total) : 1; },
    avancer(dt, temps) {
      t += dt;
      if (repos > 0 && t > total + repos) t = 0;
      const ecrit = t < total;
      poser(ecrit ? 1 : (Math.sin(temps * 6.5) > 0 ? 1 : 0));
    },
    finir() { t = total; poser(0); },
    debut(d = 0) { t = d; poser(1); },
  };
}

// ---------------------------------------------------------------- signes flottants
const SIGNES = ['{', '}', '</>', ';', '=>', '( )', '[ ]', '#', '//', '0', '1', '&&', '==', '+', 'fn', '*'];

const GLYPHES_VS = /* glsl */`
attribute vec4 aPose;      // position, taille
attribute vec4 aReglage;   // case (0-15), phase, vitesse, teinte
uniform float uTemps;
uniform vec2 uHauteur;     // bas, étendue
varying vec2 vUv;
varying vec2 vVie;
#include <fog_pars_vertex>
void main() {
  float ph = aReglage.y;
  float y = mod(aPose.y - uHauteur.x + uTemps * aReglage.z, uHauteur.y);
  vec3 c = vec3(aPose.x + sin(uTemps * 0.35 + ph) * 0.35, uHauteur.x + y, aPose.z);
  float bord = smoothstep(0.0, 1.4, y) * (1.0 - smoothstep(uHauteur.y - 1.6, uHauteur.y, y));
  vec4 mvPosition = modelViewMatrix * vec4(c, 1.0);
  float a = sin(uTemps * 0.5 + ph * 1.7) * 0.32;
  vec2 q = position.xy * aPose.w;
  mvPosition.xy += mat2(cos(a), sin(a), -sin(a), cos(a)) * q;
  float pres = smoothstep(2.5, 6.0, -mvPosition.z);          // jamais un signe énorme collé à l'objectif
  gl_Position = projectionMatrix * mvPosition;
  float i = aReglage.x;
  vUv = (vec2(mod(i, 4.0), 3.0 - floor(i / 4.0)) + uv) * 0.25;
  vVie = vec2(bord * pres * (0.5 + 0.28 * sin(uTemps * 1.3 + ph * 3.1)), aReglage.w);
  #include <fog_vertex>
}
`;
const GLYPHES_FS = /* glsl */`
uniform sampler2D map;
uniform vec3 uTeintes[3];
varying vec2 vUv;
varying vec2 vVie;
#include <fog_pars_fragment>
void main() {
  float a = texture2D(map, vUv).a * vVie.x;
  if (a < 0.01) discard;
  vec3 col = vVie.y < 0.5 ? uTeintes[0] : (vVie.y < 1.5 ? uTeintes[1] : uTeintes[2]);
  gl_FragColor = vec4(col, a);
  #include <fog_fragment>
}
`;

function atlasSignes(cote) {
  const c = document.createElement('canvas');
  c.width = c.height = cote;
  const g = c.getContext('2d'), k = cote / 4;
  g.fillStyle = '#FFFFFF';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  SIGNES.forEach((s, i) => {
    let px = k * 0.72;
    g.font = '700 ' + px + 'px "Outfit", Arial, sans-serif';
    const l = g.measureText(s).width;
    if (l > k * 0.82) { px *= (k * 0.82) / l; g.font = '700 ' + px + 'px "Outfit", Arial, sans-serif'; }
    g.fillText(s, (i % 4 + 0.5) * k, (Math.floor(i / 4) + 0.52) * k);
  });
  return c;
}

// places : fonction (hasard) → [x, y, z] ou null si la place est prise ; nombre : signes voulus
export function creerGlyphes({ nombre, places, hasard, hauteur, teintes, taille = [0.2, 0.62], basse = false }) {
  const geo = new THREE.InstancedBufferGeometry();
  const q = new THREE.PlaneGeometry(1, 1);
  geo.setIndex(q.index);
  geo.setAttribute('position', q.attributes.position);
  geo.setAttribute('uv', q.attributes.uv);
  const pose = [], reglage = [];
  for (let essais = 0; pose.length < nombre * 4 && essais < nombre * 40; essais++) {
    const v = places(hasard);
    if (!v) continue;
    const h = hasard();
    pose.push(v[0], v[1], v[2], taille[0] + h * h * (taille[1] - taille[0]));
    const t = hasard();
    reglage.push(Math.floor(hasard() * SIGNES.length) % SIGNES.length, hasard() * 6.283, 0.1 + hasard() * 0.26, t < 0.6 ? 0 : (t < 0.9 ? 1 : 2));
  }
  geo.setAttribute('aPose', new THREE.InstancedBufferAttribute(new Float32Array(pose), 4));
  geo.setAttribute('aReglage', new THREE.InstancedBufferAttribute(new Float32Array(reglage), 4));
  geo.instanceCount = pose.length / 4;
  const tex = new THREE.CanvasTexture(atlasSignes(basse ? 256 : 512));
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      map: { value: null }, uTemps: { value: 0 }, uHauteur: { value: new THREE.Vector2(hauteur[0], hauteur[1]) },
      uTeintes: { value: teintes.map((t) => new THREE.Color(t)) },
    }]),
    vertexShader: GLYPHES_VS, fragmentShader: GLYPHES_FS, transparent: true, depthWrite: false, fog: true,
  });
  mat.uniforms.map.value = tex;
  mat.customProgramCacheKey = () => 'code-glyphes-v1';
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'code-glyphes';
  mesh.frustumCulled = false;
  mesh.raycast = () => {};
  mesh.renderOrder = 1;
  return {
    mesh,
    update(t) { mat.uniforms.uTemps.value = t; },
    dispose() { geo.dispose(); q.dispose(); tex.dispose(); mat.dispose(); },
  };
}
