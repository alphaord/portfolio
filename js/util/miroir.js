// util/miroir.js — reflet géométrique et Reflector. Section 6.7.11. Lot moteur-monde.
//
// refletGeometrique(objets, planY = 0, { assombrir = 0.45 }) → { groupe, update() }
//   Clones qui PARTAGENT les géométries, symétriques par rapport au plan y = planY (repère du parent du groupe,
//   c'est-à-dire le repère local du chapitre). Matériaux clonés une seule fois (cache), couleur × (1 − assombrir).
//   update() recopie les transformations, la visibilité et les uniforms animés des sources (objets animés).
//   Pour des objets statiques, update() est facultatif : le groupe s'ajoute au groupe du chapitre, et c'est tout.
//   objets : Object3D, tableaux imbriqués, ou API d'utilitaire exposant mesh / groupe / points (ex. un Trait).
//   Options en plus : profondeur (false : les clones ignorent le test de profondeur, utile si un sol opaque
//   passe juste sous le plan), ordre (décalage de renderOrder). Un objet avec userData.reflet === false est ignoré.
//   Extras renvoyés : dispose(), setAssombrir(a).
//   Écart assumé : on ne retourne PAS `side`. three inverse déjà l'ordre des faces des objets dont la matrice
//   a un déterminant négatif (frontFaceCW) ; retourner `side` en plus afficherait les faces arrière et créerait
//   un programme de shader de plus par matériau.
//
// reflecteur(ctx, geometrie, { resolution = 0.5, teinte = '#0A0C10', melange = 0.85 }) → Mesh
//   Reflector de three/addons avec un shader maison (reflet mêlé à 0,85 au plus, teinte sombre, Fresnel, bord
//   adouci). HAUTE uniquement, en Ω uniquement : en basse, renvoie un miroir de repli sans second rendu.
//   La géométrie est dans le plan XY local (comme CircleGeometry) : la tourner de −90° autour de X.
//   Options en plus : bord (0,06 ; fondu radial en UV), ondes (0 : eau immobile), intensite (1), multisample (4).

import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { U } from './uniformes.js';

const rien = () => {};
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

// ---------------------------------------------------------------------------------------------
// Reflet géométrique
// ---------------------------------------------------------------------------------------------

// [a, [b, c], { mesh }] → liste d'Object3D
function aplatir(entree, out = []) {
  if (!entree) return out;
  if (Array.isArray(entree)) { for (const e of entree) aplatir(e, out); return out; }
  if (entree.isObject3D) { out.push(entree); return out; }
  for (const cle of ['mesh', 'groupe', 'points', 'objet']) {
    const o = entree[cle];
    if (o && o.isObject3D) { out.push(o); return out; }
  }
  return out;
}

// Material.prototype.copy sans le JSON de userData (qui échoue sur une référence circulaire)
function copierSansUserData(copier, src) {
  const ud = src.userData;
  src.userData = {};
  try { copier(); } finally { src.userData = ud; }
}

// Clone d'un matériau sans clone() surchargé
function clonerGenerique(m) {
  let c;
  if (m.isShaderMaterial) {
    c = new m.constructor();
    copierSansUserData(() => THREE.Material.prototype.copy.call(c, m), m);
    c.vertexShader = m.vertexShader;
    c.fragmentShader = m.fragmentShader;
    c.uniforms = Object.assign({}, m.uniforms);      // objets d'uniforms PARTAGÉS : le reflet suit la source
    c.defines = Object.assign({}, m.defines);
    c.extensions = Object.assign({}, m.extensions);
    c.uniformsGroups = Array.isArray(m.uniformsGroups) ? m.uniformsGroups.slice() : [];
    c.fog = m.fog; c.lights = m.lights; c.clipping = m.clipping;
    c.wireframe = m.wireframe; c.wireframeLinewidth = m.wireframeLinewidth; c.linewidth = m.linewidth;
    c.glslVersion = m.glslVersion;
    c.index0AttributeName = m.index0AttributeName;
    c.defaultAttributeValues = Object.assign({}, m.defaultAttributeValues);
    if (m.color && m.color.isColor) c.color = m.color.clone();
    else {
      // pas de couleur de matériau : les couleurs propres du shader deviennent celles du clone (assombries)
      for (const cle in m.uniforms) {
        const u = m.uniforms[cle];
        if (u && u !== U[cle] && u.value && u.value.isColor) c.uniforms[cle] = { value: u.value.clone() };
      }
    }
  } else {
    c = new m.constructor();
    copierSansUserData(() => c.copy(m), m);
    if (m.uniforms) c.uniforms = m.uniforms;          // convention de materiaux.js : mat.uniforms partagés
  }
  c.userData = Object.assign({}, m.userData);
  c.onBeforeCompile = m.onBeforeCompile;
  c.customProgramCacheKey = m.customProgramCacheKey;
  return c;
}

// Copie d'une valeur d'uniform (sans jamais partager un vecteur par erreur)
function copierValeur(u, v) {
  const cur = u.value;
  if (v !== null && typeof v === 'object' && !v.isTexture && cur && cur !== v &&
      typeof cur.copy === 'function' && cur.constructor === v.constructor) cur.copy(v);
  else u.value = v;
}

export function refletGeometrique(objets, planY = 0, opts = {}) {
  const o = opts || {};
  let k = clamp(1 - (typeof o.assombrir === 'number' ? o.assombrir : 0.45), 0, 1);
  const profondeur = o.profondeur !== false;
  const ordre = +o.ordre || 0;
  const y0 = Number.isFinite(+planY) ? +planY : 0;

  const groupe = new THREE.Group();
  groupe.name = 'reflet';
  // symétrie par rapport au plan y = planY
  const R = new THREE.Matrix4().set(1, 0, 0, 0, 0, -1, 0, 2 * y0, 0, 0, 1, 0, 0, 0, 0, 1);

  const cache = new Map();     // matériau source → entrée
  const entrees = [];          // { m, c, propre, proprietes, copies, couleurs }
  const racines = [];          // { src, c }
  const noeuds = [];           // enfants : { src, c }
  const peaux = [];            // SkinnedMesh : { src, c }
  const instances = [];        // InstancedMesh : { src, c }

  function preparerEntree(m, c, propre) {
    const e = { m, c, propre, proprietes: [], copies: [], couleurs: [] };
    for (const p of ['color', 'emissive']) {
      if (c[p] && c[p].isColor && m[p] && m[p].isColor) {
        if (c[p] === m[p]) c[p] = m[p].clone();       // ne jamais assombrir la source
        e.proprietes.push(p);
      }
    }
    if (c.uniforms && m.uniforms && c.uniforms !== m.uniforms) {
      for (const cle in m.uniforms) {
        const us = m.uniforms[cle];
        const uc = c.uniforms[cle];
        if (!us || !uc) continue;
        // uniform qui porte la couleur du matériau : il suit la couleur du clone
        if (us.value && us.value.isColor && (us.value === m.color || us.value === m.emissive)) {
          const p = us.value === m.color ? 'color' : 'emissive';
          if (c[p] && uc.value !== c[p]) c.uniforms[cle] = { value: c[p] };
          continue;
        }
        if (uc === us || us === U[cle]) continue;      // partagé : suit tout seul
        if (uc.value && (uc.value === c.color || uc.value === c.emissive)) continue;
        const v = us.value;
        if (v && v.isColor && m.isShaderMaterial && !(m.color && m.color.isColor)) e.couleurs.push(cle);
        else if (v === null || typeof v !== 'object' || v.isTexture || typeof v.copy === 'function') e.copies.push(cle);
      }
    }
    return e;
  }

  function materiauDe(m) {
    if (!m) return m;
    if (Array.isArray(m)) return m.map(materiauDe);
    const deja = cache.get(m);
    if (deja) return deja.c;
    let c = null;
    // clone() surchargé (materiaux.js, trait.js) : il garde l'injection et les liens avec U
    if (Object.prototype.hasOwnProperty.call(m, 'clone') && typeof m.clone === 'function') {
      try { c = m.clone(); } catch (err) { c = null; }
    }
    if (!c) { try { c = clonerGenerique(m); } catch (err) { c = null; } }
    let e;
    if (c) {
      if (!profondeur) c.depthTest = false;
      e = preparerEntree(m, c, true);
    } else {
      // clone impossible : le reflet partage le matériau de la source (sans assombrissement)
      e = { m, c: m, propre: false, proprietes: [], copies: [], couleurs: [] };
    }
    cache.set(m, e);
    entrees.push(e);
    return e.c;
  }

  function copierLocal(src, c) {
    c.matrixAutoUpdate = src.matrixAutoUpdate;
    if (src.matrixAutoUpdate) {
      c.position.copy(src.position);
      c.quaternion.copy(src.quaternion);
      c.scale.copy(src.scale);
    } else {
      c.matrix.copy(src.matrix);
    }
    c.matrixWorldNeedsUpdate = true;
  }

  function clonerNoeud(src, racine) {
    if (!src || !src.isObject3D) return null;
    const ud = src.userData || {};
    if (ud.reflet === false || ud.miroir === false) return null;
    if (src.isLight || src.isCamera || src.isScene || src.isReflector || src === groupe) return null;
    let c = null;
    try {
      if (src.isInstancedMesh) {
        c = new THREE.InstancedMesh(src.geometry, materiauDe(src.material), 0);
        c.instanceMatrix = src.instanceMatrix;
        c.instanceColor = src.instanceColor;
        c.count = src.count;
        if (src.boundingSphere) c.boundingSphere = src.boundingSphere;
        instances.push({ src, c });
      } else if (src.isSkinnedMesh) {
        c = new THREE.SkinnedMesh(src.geometry, materiauDe(src.material));
        c.bindMode = 'detached';
        c.bind(src.skeleton, src.bindMatrix);
        peaux.push({ src, c });
      } else if (src.isMesh) {
        c = new THREE.Mesh(src.geometry, materiauDe(src.material));
      } else if (src.isPoints) {
        c = new THREE.Points(src.geometry, materiauDe(src.material));
      } else if (src.isLineSegments) {
        c = new THREE.LineSegments(src.geometry, materiauDe(src.material));
      } else if (src.isLineLoop) {
        c = new THREE.LineLoop(src.geometry, materiauDe(src.material));
      } else if (src.isLine) {
        c = new THREE.Line(src.geometry, materiauDe(src.material));
      } else if (src.isSprite) {
        c = new THREE.Sprite(materiauDe(src.material));
        c.center.copy(src.center);
      } else {
        c = new THREE.Object3D();
      }
    } catch (err) {
      c = new THREE.Object3D();
    }
    c.name = (src.name || src.type || 'objet') + '-reflet';
    c.userData = { refletDe: src.uuid };
    c.visible = src.visible;
    c.renderOrder = src.renderOrder + ordre;
    c.frustumCulled = src.isSkinnedMesh ? false : src.frustumCulled;   // squelette : boîte figée, jamais écarté
    c.layers.mask = src.layers.mask;
    c.castShadow = false;
    c.receiveShadow = false;
    c.raycast = rien;
    if (src.morphTargetInfluences && c.isMesh) {
      c.morphTargetInfluences = src.morphTargetInfluences;
      c.morphTargetDictionary = src.morphTargetDictionary;
    }
    if (racine) c.matrixAutoUpdate = false;
    else { copierLocal(src, c); noeuds.push({ src, c }); }
    for (const enfant of src.children) {
      const ce = clonerNoeud(enfant, false);
      if (ce) c.add(ce);
    }
    return c;
  }

  // Compose les matrices locales de obj vers le haut. racineExclue : on s'arrête sous la racine (le groupe
  // du chapitre pendant sa construction). Renvoie la visibilité de la chaîne jusqu'à `arret` (exclu).
  const _mP = new THREE.Matrix4(), _mPinv = new THREE.Matrix4(), _mS = new THREE.Matrix4(), _mGinv = new THREE.Matrix4();
  function composer(obj, out, arret, racineExclue) {
    out.identity();
    let vis = true;
    let compte = true;
    let n = obj;
    while (n) {
      if (racineExclue && !n.parent && n !== obj) break;
      if (n === arret) compte = false;
      if (n.matrixAutoUpdate) n.updateMatrix();
      out.premultiply(n.matrix);
      if (compte && !n.visible) vis = false;
      n = n.parent;
    }
    return vis;
  }

  function synchroniserMateriau(e) {
    const m = e.m, c = e.c;
    if (!e.propre) return;
    c.visible = m.visible;
    c.opacity = m.opacity;
    for (const p of e.proprietes) c[p].copy(m[p]).multiplyScalar(k);
    if (typeof m.emissiveIntensity === 'number') c.emissiveIntensity = m.emissiveIntensity;
    for (const cle of e.copies) {
      const us = m.uniforms[cle], uc = c.uniforms[cle];
      if (us && uc) copierValeur(uc, us.value);
    }
    for (const cle of e.couleurs) {
      const us = m.uniforms[cle], uc = c.uniforms[cle];
      if (us && uc && us.value && uc.value && uc.value.isColor) uc.value.copy(us.value).multiplyScalar(k);
    }
  }

  function update() {
    const parent = groupe.parent;
    if (parent) { composer(parent, _mP, null, false); _mPinv.copy(_mP).invert(); }
    if (groupe.matrixAutoUpdate) groupe.updateMatrix();
    _mGinv.copy(groupe.matrix).invert();
    for (const r of racines) {
      let vis;
      if (parent) { vis = composer(r.src, _mS, parent, false); _mS.premultiply(_mPinv); }
      else vis = composer(r.src, _mS, null, true);
      r.c.matrix.multiplyMatrices(R, _mS).premultiply(_mGinv);
      r.c.matrixWorldNeedsUpdate = true;
      r.c.visible = vis;
    }
    for (const n of noeuds) { copierLocal(n.src, n.c); n.c.visible = n.src.visible; }
    for (const s of peaux) s.c.bindMatrixInverse.copy(s.src.bindMatrixInverse);
    for (const i of instances) {
      i.c.count = i.src.count;
      if (i.src.boundingSphere && i.c.boundingSphere !== i.src.boundingSphere) i.c.boundingSphere = i.src.boundingSphere;
    }
    for (const e of entrees) synchroniserMateriau(e);
  }

  for (const src of aplatir(objets)) {
    const c = clonerNoeud(src, true);
    if (c) { groupe.add(c); racines.push({ src, c }); }
  }
  update();

  function setAssombrir(a) {
    k = clamp(1 - (+a || 0), 0, 1);
    for (const e of entrees) synchroniserMateriau(e);
  }

  function dispose() {
    for (const e of entrees) { if (e.propre && e.c && typeof e.c.dispose === 'function') e.c.dispose(); }
    entrees.length = 0; racines.length = 0; noeuds.length = 0; peaux.length = 0; instances.length = 0;
    cache.clear();
    if (groupe.parent) groupe.parent.remove(groupe);
  }

  return { groupe, update, dispose, setAssombrir };
}

// ---------------------------------------------------------------------------------------------
// Reflector (Ω, palier haute)
// ---------------------------------------------------------------------------------------------
const SHADER_REFLET = {
  name: 'reflecteur-miroir',
  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
    uTeinte: { value: new THREE.Color('#0A0C10') },
    uMelange: { value: 0.85 },
    uBord: { value: 0.06 },
    uOndes: { value: 0 },
    uIntensite: { value: 1 },
    uBruitOk: { value: 0 },
    uFlash: { value: 0 },
    uFlashCouleur: { value: new THREE.Color('#DDF3FF') },
    uTemps: { value: 0 },
    uBruit2D: { value: null },
  },
  vertexShader: /* glsl */`
uniform mat4 textureMatrix;
varying vec4 vUvReflet;
varying vec3 vPosMonde;
varying vec3 vNormale;
varying vec2 vUv;
void main() {
	vUv = uv;
	vUvReflet = textureMatrix * vec4(position, 1.0);
	vec4 pm = modelMatrix * vec4(position, 1.0);
	vPosMonde = pm.xyz;
	vNormale = normalize(mat3(modelMatrix) * vec3(0.0, 0.0, 1.0));
	gl_Position = projectionMatrix * viewMatrix * pm;
}
`,
  fragmentShader: /* glsl */`
uniform vec3 color;
uniform sampler2D tDiffuse;
uniform vec3 uTeinte;
uniform float uMelange;
uniform float uBord;
uniform float uOndes;
uniform float uIntensite;
uniform float uBruitOk;
uniform float uFlash;
uniform vec3 uFlashCouleur;
uniform float uTemps;
uniform sampler2D uBruit2D;
varying vec4 vUvReflet;
varying vec3 vPosMonde;
varying vec3 vNormale;
varying vec2 vUv;
void main() {
	vec3 V = normalize(cameraPosition - vPosMonde);
	float cosT = clamp(abs(dot(V, normalize(vNormale))), 0.0, 1.0);
	// Fresnel (Schlick, eau) : le reflet domine en vue rasante, sans jamais dépasser uMelange
	float fres = 0.02 + 0.98 * pow(1.0 - cosT, 5.0);
	float w = uMelange * mix(0.62, 1.0, fres);
	vec4 uvr = vUvReflet;
	if (uOndes > 0.0 && uBruitOk > 0.5) {
		vec2 o = texture(uBruit2D, vPosMonde.xz * 0.06 + vec2(uTemps * 0.012, uTemps * 0.008)).rg - 0.5;
		uvr.xy += o * (uOndes * 0.03) * uvr.w;
	}
	vec3 reflet = textureProj(tDiffuse, uvr).rgb * color * uIntensite;
	// bord adouci : l'eau rejoint la pierre
	float r = length(vUv - 0.5) * 2.0;
	float bord = uBord > 0.0 ? 1.0 - smoothstep(1.0 - uBord, 1.0, r) : 1.0;
	vec3 fond = uTeinte + uFlashCouleur * (uFlash * 0.04);
	gl_FragColor = vec4(mix(fond, reflet, w * bord), 1.0);
}
`,
};

function miroirDeRepli(geo, teinte) {
  let couleur;
  try { couleur = new THREE.Color(teinte); } catch (e) { couleur = new THREE.Color('#0A0C10'); }
  const mat = new THREE.MeshStandardMaterial({ color: couleur, roughness: 0.06, metalness: 0, envMapIntensity: 0.9 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'reflecteur-repli';
  mesh.userData.repli = true;
  mesh.userData.reflet = false;
  mesh.dispose = () => mat.dispose();
  return mesh;
}

export function reflecteur(ctx = {}, geometrie = null, opts = {}) {
  const o = opts || {};
  const geo = geometrie && geometrie.isBufferGeometry ? geometrie : new THREE.CircleGeometry(20, 96);
  const teinte = o.teinte || '#0A0C10';
  if ((ctx && ctx.qualite === 'basse') || typeof Reflector !== 'function') {
    console.info('[miroir] reflecteur() en palier basse : miroir de repli (utiliser refletGeometrique).');
    return miroirDeRepli(geo, teinte);
  }
  const res = clamp(typeof o.resolution === 'number' ? o.resolution : 0.5, 0.1, 1);
  const renderer = ctx && ctx.renderer;
  const taille = new THREE.Vector2(1280, 720);
  try { if (renderer && renderer.getDrawingBufferSize) renderer.getDrawingBufferSize(taille); } catch (e) { /* défaut */ }
  const dims = (v) => [Math.max(64, Math.round(v.x * res)), Math.max(64, Math.round(v.y * res))];
  const [w, h] = dims(taille);

  let mesh;
  try {
    mesh = new Reflector(geo, {
      color: 0xffffff,
      textureWidth: w,
      textureHeight: h,
      clipBias: 0.003,
      multisample: typeof o.multisample === 'number' ? o.multisample : 4,
      shader: SHADER_REFLET,
    });
  } catch (err) {
    console.warn('[miroir] Reflector indisponible, miroir de repli :', err);
    return miroirDeRepli(geo, teinte);
  }

  const u = mesh.material.uniforms;
  try { u.uTeinte.value.set(teinte); } catch (e) { /* teinte invalide : défaut */ }
  u.uMelange.value = clamp(typeof o.melange === 'number' ? o.melange : 0.85, 0, 1);
  u.uBord.value = clamp(typeof o.bord === 'number' ? o.bord : 0.06, 0, 1);
  u.uOndes.value = Math.max(0, +o.ondes || 0);
  u.uIntensite.value = typeof o.intensite === 'number' ? Math.max(0, o.intensite) : 1;
  // liens partagés (après le clonage des uniforms par Reflector, avant la première compilation)
  u.uFlash = U.uFlash;
  u.uFlashCouleur = U.uFlashCouleur;
  u.uTemps = U.uTemps;
  u.uBruit2D = U.uBruit2D;

  // la cible de reflet suit la taille du rendu (resolution × taille de dessin)
  const avant = mesh.onBeforeRender;
  const _t = new THREE.Vector2();
  mesh.onBeforeRender = function (r, scene, camera, geometry, material, group) {
    try {
      r.getDrawingBufferSize(_t);
      const [ww, hh] = dims(_t);
      const rt = mesh.getRenderTarget ? mesh.getRenderTarget() : null;
      if (rt && (rt.width !== ww || rt.height !== hh)) rt.setSize(ww, hh);
    } catch (e) { /* taille inchangée */ }
    u.uBruitOk.value = U.uBruit2D.value ? 1 : 0;
    avant.call(this, r, scene, camera, geometry, material, group);
  };

  mesh.name = 'reflecteur';
  mesh.userData.reflet = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}
