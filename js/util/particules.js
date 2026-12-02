// util/particules.js — système de particules générique et brume au sol. Section 6.7.10. Lot moteur-monde.
//
// creerParticules(ctx, { nombre, mode, boite, centre, suitCamera, couleurs, taille, opacite, additif,
//                        vitesse, scintillement, bokeh, souris, graine }) → { points, update(t, dt), dispose() }
//   mode : 'wrap'   suspension qui dérive doucement (chute lente de `vitesse` m/s), repliée dans la boîte ;
//          'chute'  chute droite à `vitesse` m/s ; 'monte' : montée depuis `centre` (braises, bulles, poussière d'or),
//          la boîte s'élève de centre.y à centre.y + boite[1] et s'évase en montant ;
//          'flotte' en suspension autour de sa place, sans dérive ; 'orbite' : autour de `centre` (lucioles).
//   suitCamera : la boîte se replie autour de la caméra (le shader gère la position ; l'objet reste dans le groupe).
//   taille : en pixels (CSS) au plan net ; la perspective et le DPR passent par U.uProjEchelle et U.uResolution.
//   bokeh { net, force } : hors du plan net, la particule grossit en disque doux et s'assombrit (« bokeh par particule »).
//   souris : répulsion autour de U.uSourisMonde (m).
// Extras d'options : rayon [min, max] (orbite, défaut d'après la boîte), direction [x, y, z] (dérive), vent
//   (facteur de U.uVent, 0 par défaut), errance (m), intensite (multiplicateur HDR, 1), flash (gain sous l'éclair, 0,5),
//   couleurs pondérées : [{ couleur: '#9FD8FF', poids: 220 }, { couleur: '#FF6FD8', poids: 30 }].
// Extras renvoyés : mesh (= points), centre (Vector3 lu en direct), uniforms, setNombre(n), setOpacite(a).
//
// Rendu : quads instanciés face caméra (2 triangles par particule) plutôt que des Points : pas de taille maximale
// de point, pas de disparition brutale des gros disques au bord de l'écran. UN SEUL programme de shader pour tous
// les systèmes, quel que soit le mode (le mode est un uniform).
//
// brume(ctx, { nombre, taille: [20, 30], y: [0.3, 1.5], opacite: 0.16, derive: 0.4, zone }) : sprites doux,
//   fondu près de la caméra et raccord doux avec le sol. zone : (rng) => ({ x, z }), [largeur, profondeur],
//   { x: [a, b], z: [c, d] } ou { centre: [x, z], taille: [l, p] }. Extras : sol (y local, 0), couleur, graine.
//   Renvoie { points, mesh, update(t, dt), dispose() } ; un second programme, partagé par toutes les brumes.

import * as THREE from 'three';
import { U } from './uniformes.js';

const MODES = { wrap: 0, monte: 1, chute: 2, flotte: 3, orbite: 4 };

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

function mulberry32(a) {
  a = (a >>> 0) || 0x9e3779b9;
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rngDe(ctx, graine) {
  const g = Number.isFinite(+graine) ? +graine : 1;
  try { if (ctx && typeof ctx.aleatoire === 'function') { const r = ctx.aleatoire(g); if (typeof r === 'function') return r; } } catch (e) { /* repli */ }
  return mulberry32(g * 2654435761);
}

function vec3De(v, defaut) {
  if (v && v.isVector3) return v;
  if (Array.isArray(v) && v.length >= 3) return new THREE.Vector3(+v[0] || 0, +v[1] || 0, +v[2] || 0);
  if (typeof v === 'number' && isFinite(v)) return new THREE.Vector3(v, v, v);
  if (v && typeof v.x === 'number') return new THREE.Vector3(v.x, v.y || 0, v.z || 0);
  return defaut.clone();
}

function plage(v, defaut) {
  if (Array.isArray(v) && v.length >= 2) return [+v[0] || 0, Number.isFinite(+v[1]) ? +v[1] : +v[0] || 0];
  if (typeof v === 'number' && isFinite(v)) return [v, v];
  return defaut.slice();
}

function couleurSure(c, defaut) {
  try { if (c && c.isColor) return c.clone(); if (c !== undefined && c !== null && c !== '') return new THREE.Color(c); } catch (e) { /* invalide */ }
  return new THREE.Color(defaut);
}

// liste de couleurs, éventuellement pondérées → tirage cumulatif
function preparerCouleurs(liste) {
  const src = Array.isArray(liste) && liste.length ? liste : ['#FFE7A3'];
  const items = [];
  let total = 0;
  for (const c of src) {
    const estObjet = c && typeof c === 'object' && !c.isColor && 'couleur' in c;
    const poids = estObjet ? Math.max(0, +c.poids || 0) : 1;
    if (poids <= 0) continue;
    total += poids;
    items.push({ couleur: couleurSure(estObjet ? c.couleur : c, '#FFE7A3'), cumul: total });
  }
  if (!items.length) { items.push({ couleur: new THREE.Color('#FFE7A3'), cumul: 1 }); total = 1; }
  return (r) => { const x = r * total; for (const it of items) if (x < it.cumul) return it.couleur; return items[items.length - 1].couleur; };
}

function quadInstancie(nombre) {
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3));
  geo.setIndex([0, 1, 2, 2, 1, 3]);
  geo.instanceCount = nombre;
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
  return geo;
}

// DPR effectif : pixels physiques de la cible / pixels CSS
function dprEffectif(renderer) {
  const h = U.uResolution.value.y;
  let d = 0;
  try { if (h > 2 && typeof window !== 'undefined' && window.innerHeight > 0) d = h / window.innerHeight; } catch (e) { d = 0; }
  if (!(d > 0) && renderer && renderer.getPixelRatio) d = renderer.getPixelRatio();
  return clamp(d || 1, 0.5, 3);
}

// =============================================================================================
// Particules
// =============================================================================================
const P_VERTEX = /* glsl */`
uniform float uMode;
uniform vec3 uBoite;
uniform vec3 uCentre;
uniform vec3 uCamLocal;
uniform float uSuitCam;
uniform vec3 uVitesseVec;
uniform vec3 uDecalVent;
uniform float uErrance;
uniform vec2 uRayon;
uniform float uVitesse;
uniform vec2 uTaille;
uniform float uNet;
uniform float uBokeh;
uniform float uDpr;
uniform float uOpacite;
uniform float uIntensite;
uniform float uScintillement;
uniform float uFlashGain;
uniform float uSouris;
uniform float uTemps;
uniform float uFlash;
uniform vec3 uSourisMonde;
uniform vec2 uResolution;
uniform float uProjEchelle;
#ifdef USE_FOG
uniform float fogDensity;
uniform float fogNear;
uniform float fogFar;
#endif
attribute vec3 aBase;
attribute vec4 aAlea;
attribute vec3 aCouleur;
varying vec2 vCoin;
varying vec3 vCouleur;
varying float vAlpha;
varying float vFlou;

vec3 errance(float t, vec4 r) {
	return vec3(
		sin(t * 0.61 * (0.6 + r.z) + r.w * 6.2832),
		sin(t * 0.47 * (0.6 + r.y) + r.w * 4.1) * 0.6,
		sin(t * 0.53 * (0.6 + r.x) + r.w * 2.7));
}

void main() {
	vCoin = position.xy;
	float t = uTemps;
	float k = (6.0 + floor(aAlea.y * 5.0)) / 8.0;   // vitesse propre : 0,75 .. 1,25 par pas de 1/8
	float fondu = 1.0;
	vec3 q;

	if (uMode > 3.5) {
		// orbite autour du centre, plans légèrement inclinés, petit tangage vertical
		float r = mix(uRayon.x, uRayon.y, aBase.x);
		float sens = aAlea.w < 0.85 ? 1.0 : -1.0;
		float ang = aBase.y * 6.2832 + sens * t * uVitesse * k / max(r, 0.05);
		float inc = (aAlea.x - 0.5) * 0.7;
		vec3 o = vec3(cos(ang) * r, 0.0, sin(ang) * r);
		o.y = o.z * sin(inc) + (aBase.z - 0.5) * uBoite.y + sin(t * (0.5 + aAlea.z) + aAlea.w * 6.2832) * 0.35;
		o.z *= cos(inc);
		q = uCentre + o;
	} else {
		vec3 p = aBase * uBoite + errance(t, aAlea) * uErrance;
		if (uMode < 2.5) p += uVitesseVec * (t * k) + uDecalVent * k;
		bool monte = uMode > 0.5 && uMode < 1.5;
		vec3 c = uSuitCam > 0.5 ? uCamLocal : uCentre + vec3(0.0, monte ? 0.5 * uBoite.y : 0.0, 0.0);
		vec3 coin = c - 0.5 * uBoite;
		q = mod(p - coin, uBoite) + coin;
		if (monte && uSuitCam < 0.5) {
			// les braises et les bulles naissent en bas, s'évasent et s'éteignent en haut
			float h = clamp((q.y - coin.y) / max(uBoite.y, 1e-3), 0.0, 1.0);
			q.xz = c.xz + (q.xz - c.xz) * mix(0.35, 1.0, h);
			q.x += sin(t * (1.3 + aAlea.z) + aAlea.w * 6.2832) * 0.12 * h;
			fondu = smoothstep(0.0, 0.12, h) * (1.0 - smoothstep(0.65, 1.0, h));
		} else {
			vec3 e = abs(q - c) / (0.5 * uBoite);
			fondu = (1.0 - smoothstep(0.75, 1.0, max(e.x, e.z))) * (1.0 - smoothstep(0.8, 1.0, e.y));
		}
	}

	vec4 wpos = modelMatrix * vec4(q, 1.0);
	// répulsion autour du pointeur
	if (uSouris > 0.0) {
		vec3 d = wpos.xyz - uSourisMonde;
		d.y *= 0.6;
		float l = length(d);
		float f = uSouris * (1.0 - smoothstep(0.0, 2.6, l));
		wpos.xyz += (l > 1e-4 ? d / l : vec3(0.0, 1.0, 0.0)) * (f * 1.1);
	}
	vec4 mv = viewMatrix * wpos;
	float dist = -mv.z;
	if (dist < 0.12) {
		gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
		vCouleur = vec3(0.0); vAlpha = 0.0; vFlou = 0.0;
		return;
	}

	// taille au plan net, perspective, puis bokeh par particule (énergie conservée)
	float px = mix(uTaille.x, uTaille.y, aAlea.x) * uDpr * uNet / dist;
	float coc = uBokeh * 0.012 * uProjEchelle * abs(1.0 / dist - 1.0 / uNet);
	float total = sqrt(px * px + coc * coc);
	float a = max(clamp((px * px) / max(total * total, 1e-4), 0.0, 1.0), 0.1);
	// sous 1,5 px : taille plancher et alpha compensé (aucun scintillement)
	if (total < 1.5) { a *= total * total / 2.25; total = 1.5; }
	total = min(total, 110.0);
	vFlou = clamp(coc / max(total, 1e-3), 0.0, 1.0);

	gl_Position = projectionMatrix * mv;
	gl_Position.xy += position.xy * (total / max(uResolution, vec2(1.0))) * gl_Position.w;

	float tw = 1.0 - uScintillement + uScintillement * (0.5 + 0.5 * sin(t * (1.6 + 2.6 * aAlea.z) + aAlea.w * 6.2832));
	float brume = 1.0;
#ifdef USE_FOG
	#ifdef FOG_EXP2
		brume = exp(-fogDensity * fogDensity * dist * dist);
	#else
		brume = 1.0 - smoothstep(fogNear, fogFar, dist);
	#endif
#endif
	vCouleur = aCouleur * uIntensite * (1.0 + uFlash * uFlashGain * 1.5);
	vAlpha = uOpacite * a * tw * fondu * brume * smoothstep(0.15, 0.7, dist);
}
`;

const P_FRAGMENT = /* glsl */`
uniform float uAdditif;
varying vec2 vCoin;
varying vec3 vCouleur;
varying float vAlpha;
varying float vFlou;
void main() {
	float r = length(vCoin);
	if (r > 1.0 || vAlpha <= 0.0005) discard;
	// net : point gaussien ; flou : disque doux au léger liseré (bokeh)
	float net = exp(-r * r * 5.5);
	float disque = (1.0 - smoothstep(0.72, 1.0, r)) * (0.82 + 0.3 * smoothstep(0.45, 0.9, r));
	float forme = mix(net, disque, smoothstep(0.15, 0.7, vFlou));
	float a = vAlpha * forme;
	if (uAdditif > 0.5) gl_FragColor = vec4(vCouleur * a, 1.0);
	else gl_FragColor = vec4(vCouleur, a);
}
`;

export function creerParticules(ctx = {}, opts = {}) {
  opts = opts || {};
  const nombre = Math.max(1, Math.min(20000, Math.round(+opts.nombre || 200)));
  const nomMode = Object.prototype.hasOwnProperty.call(MODES, opts.mode) ? opts.mode : 'flotte';
  const mode = MODES[nomMode];
  const boite = vec3De(opts.boite, new THREE.Vector3(30, 30, 30));
  // orbite sans boîte explicite : l'épaisseur verticale suit le rayon (lucioles en anneau, pas en colonne)
  if (nomMode === 'orbite' && opts.boite === undefined && opts.rayon !== undefined) {
    const r1 = plage(opts.rayon, [3, 7])[1];
    boite.set(2 * r1, Math.max(0.5, r1 * 0.6), 2 * r1);
  }
  const centre = vec3De(opts.centre, new THREE.Vector3());
  const suitCamera = !!opts.suitCamera && nomMode !== 'orbite';
  const taille = plage(opts.taille, [2, 5]);
  const opacite = typeof opts.opacite === 'number' ? Math.max(0, opts.opacite) : 1;
  const additif = opts.additif !== false;
  const vitesse = typeof opts.vitesse === 'number' ? opts.vitesse : 0.2;
  const scint = clamp(+opts.scintillement || 0, 0, 1);
  const bokeh = opts.bokeh === false || opts.bokeh === null ? null : Object.assign({ net: 12, force: 1 }, opts.bokeh || {});
  const souris = Math.max(0, +opts.souris || 0);
  const rng = rngDe(ctx, opts.graine);
  const tirerCouleur = preparerCouleurs(opts.couleurs);

  // dérive par mode
  const dirDefaut = { wrap: [0, -1, 0], chute: [0, -1, 0], monte: [0, 1, 0], flotte: [0, 0, 0], orbite: [0, 0, 0] }[nomMode];
  const direction = vec3De(opts.direction, new THREE.Vector3().fromArray(dirDefaut)).clone();   // jamais le vecteur de l'appelant
  if (direction.lengthSq() > 1e-8) direction.normalize();
  const vent = +opts.vent || 0;
  const erranceDefaut = { wrap: clamp(0.35 * vitesse / 0.2, 0.1, 1.2), chute: 0.08, monte: 0.15, flotte: Math.max(0.2, vitesse / 0.6), orbite: 0 }[nomMode];
  const errance = typeof opts.errance === 'number' ? Math.max(0, opts.errance) : erranceDefaut;
  const rayon = plage(opts.rayon, [Math.min(boite.x, boite.z) * 0.1, Math.min(boite.x, boite.z) * 0.5]);

  // attributs par instance (tirages déterministes)
  const aBase = new Float32Array(nombre * 3);
  const aAlea = new Float32Array(nombre * 4);
  const aCouleur = new Float32Array(nombre * 3);
  for (let i = 0; i < nombre; i++) {
    aBase[i * 3] = rng(); aBase[i * 3 + 1] = rng(); aBase[i * 3 + 2] = rng();
    aAlea[i * 4] = rng(); aAlea[i * 4 + 1] = rng(); aAlea[i * 4 + 2] = rng(); aAlea[i * 4 + 3] = rng();
    const c = tirerCouleur(rng());
    aCouleur[i * 3] = c.r; aCouleur[i * 3 + 1] = c.g; aCouleur[i * 3 + 2] = c.b;
  }
  const geo = quadInstancie(nombre);
  geo.setAttribute('aBase', new THREE.InstancedBufferAttribute(aBase, 3));
  geo.setAttribute('aAlea', new THREE.InstancedBufferAttribute(aAlea, 4));
  geo.setAttribute('aCouleur', new THREE.InstancedBufferAttribute(aCouleur, 3));

  const uniforms = Object.assign(THREE.UniformsUtils.clone(THREE.UniformsLib.fog), {
    uMode: { value: mode },
    uBoite: { value: boite },
    uCentre: { value: centre },
    uCamLocal: { value: new THREE.Vector3() },
    uSuitCam: { value: suitCamera ? 1 : 0 },
    uVitesseVec: { value: direction.clone().multiplyScalar(vitesse) },
    uDecalVent: { value: new THREE.Vector3() },
    uErrance: { value: errance },
    uRayon: { value: new THREE.Vector2(Math.max(0, rayon[0]), Math.max(rayon[0], rayon[1])) },
    uVitesse: { value: vitesse },
    uTaille: { value: new THREE.Vector2(Math.max(0.1, taille[0]), Math.max(0.1, taille[1])) },
    uNet: { value: Math.max(0.5, bokeh ? +bokeh.net || 12 : 12) },
    uBokeh: { value: bokeh ? Math.max(0, +bokeh.force || 0) : 0 },
    uDpr: { value: 1 },
    uOpacite: { value: opacite },
    uIntensite: { value: typeof opts.intensite === 'number' ? Math.max(0, opts.intensite) : 1 },
    uScintillement: { value: scint },
    uFlashGain: { value: typeof opts.flash === 'number' ? Math.max(0, opts.flash) : 0.5 },
    uSouris: { value: souris },
    uAdditif: { value: additif ? 1 : 0 },
    uTemps: U.uTemps,
    uFlash: U.uFlash,
    uSourisMonde: U.uSourisMonde,
    uResolution: U.uResolution,
    uProjEchelle: U.uProjEchelle,
  });

  const materiau = new THREE.ShaderMaterial({
    name: 'particules',
    vertexShader: P_VERTEX,
    fragmentShader: P_FRAGMENT,
    uniforms,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    fog: true,
    side: THREE.DoubleSide,
    // Une seule passe : sinon three dessine dos puis face (2 programmes, 2 appels)
    forceSinglePass: true,
    blending: additif ? THREE.AdditiveBlending : THREE.NormalBlending,
  });

  const mesh = new THREE.Mesh(geo, materiau);
  mesh.name = 'particules-' + nomMode;
  mesh.frustumCulled = false;        // positions calculées dans le shader
  mesh.renderOrder = 3;
  mesh.raycast = () => {};

  // juste avant le dessin : caméra dans le repère local (repli autour de la caméra) et DPR effectif
  const _cam = new THREE.Vector3();
  mesh.onBeforeRender = function (renderer, scene, camera) {
    if (camera && camera.matrixWorld) {
      _cam.setFromMatrixPosition(camera.matrixWorld);
      uniforms.uCamLocal.value.copy(mesh.worldToLocal(_cam));
    }
    uniforms.uDpr.value = dprEffectif(renderer);
  };

  const periode = new THREE.Vector3().copy(boite).multiplyScalar(8);
  function update(t, dt) {
    dt = clamp(+dt || 0, 0, 0.1);
    // dérive du vent (U.uVent : direction xz × force) intégrée : aucun saut si le vent change
    if (vent !== 0 && nomMode !== 'orbite' && nomMode !== 'flotte') {
      const v = U.uVent.value;
      const d = uniforms.uDecalVent.value;
      d.x += v.x * vent * 6 * dt;
      d.z += v.y * vent * 6 * dt;
      if (Math.abs(d.x) > periode.x) d.x -= Math.sign(d.x) * periode.x;
      if (Math.abs(d.z) > periode.z) d.z -= Math.sign(d.z) * periode.z;
    }
  }

  function setNombre(n) { geo.instanceCount = Math.max(0, Math.min(nombre, Math.round(+n || 0))); }
  function setOpacite(a) { uniforms.uOpacite.value = Math.max(0, +a || 0); }

  function dispose() {
    if (mesh.parent) mesh.parent.remove(mesh);
    geo.dispose();
    materiau.dispose();
  }

  return { points: mesh, update, dispose, mesh, centre, uniforms, setNombre, setOpacite };
}

// =============================================================================================
// Brume au sol
// =============================================================================================
const B_VERTEX = /* glsl */`
uniform vec2 uZoneMin;
uniform vec2 uZoneTaille;
uniform float uEnroule;
uniform vec2 uDecal;
uniform vec2 uTaille;
uniform float uAspect;
uniform float uOpacite;
uniform float uTemps;
attribute vec3 aBase;
attribute vec4 aAlea;
varying vec2 vUv;
varying vec3 vPosMonde;
varying vec2 vGraine;
varying float vRot;
varying float vAlpha;
void main() {
	vec3 c = aBase;
	float fondu = 1.0;
	if (uEnroule > 0.5) {
		// vitesses propres 0,75 / 1 / 1,25 : le repli du décalage (4 zones) reste invisible
		vec2 dec = uDecal * ((3.0 + floor(aAlea.w * 3.0)) / 4.0);
		c.xz = mod(c.xz + dec - uZoneMin, uZoneTaille) + uZoneMin;
		vec2 e = abs((c.xz - uZoneMin) / uZoneTaille - 0.5) * 2.0;
		fondu = 1.0 - smoothstep(0.7, 1.0, max(e.x, e.y));
	} else {
		// zone libre (fonction) : va-et-vient lent au lieu d'un repli
		c.xz += vec2(sin(uTemps * 0.05 + aAlea.z * 6.2832), cos(uTemps * 0.041 + aAlea.w * 6.2832)) * 3.0;
	}
	c.y += sin(uTemps * 0.21 + aAlea.z * 6.2832) * 0.12;
	float T = mix(uTaille.x, uTaille.y, aAlea.x);
	vec2 off = position.xy * vec2(0.5 * T, 0.5 * T * uAspect);
	vec4 mvC = modelViewMatrix * vec4(c, 1.0);
	gl_Position = projectionMatrix * (mvC + vec4(off, 0.0, 0.0));
	// position monde du fragment (axes droite / haut de la caméra)
	vec3 droite = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
	vec3 haut = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
	vPosMonde = (modelMatrix * vec4(c, 1.0)).xyz + droite * off.x + haut * off.y;
	vUv = position.xy;
	vGraine = aAlea.zw * 17.0;
	vRot = aAlea.y * 6.2832 + uTemps * 0.012 * (aAlea.x - 0.5);
	vAlpha = uOpacite * fondu;
}
`;

const B_FRAGMENT = /* glsl */`
uniform sampler2D uBruit2D;
uniform float uBruitOk;
uniform float uTemps;
uniform float uSolMonde;
uniform vec3 uCouleurBase;
uniform float uCouleurFixe;
uniform vec3 uLuneCouleur;
uniform vec3 uLuneDir;
uniform vec3 uFlashCouleur;
uniform float uFlash;
uniform float uFlashLent;
#ifdef USE_FOG
uniform vec3 fogColor;
uniform float fogDensity;
uniform float fogNear;
uniform float fogFar;
#endif
varying vec2 vUv;
varying vec3 vPosMonde;
varying vec2 vGraine;
varying float vRot;
varying float vAlpha;
void main() {
	float r2 = dot(vUv, vUv);
	if (r2 >= 1.0 || vAlpha <= 0.0005) discard;
	float forme = pow(1.0 - r2, 1.6);
	// volutes : bruit tuilable qui tourne et dérive lentement
	float n = 0.62;
	if (uBruitOk > 0.5) {
		float cr = cos(vRot), sr = sin(vRot);
		vec2 q = mat2(cr, -sr, sr, cr) * vUv;
		float a1 = texture(uBruit2D, q * 0.32 + vGraine + vec2(uTemps * 0.006, 0.0)).r;
		float a2 = texture(uBruit2D, q * 0.71 - vGraine.yx + vec2(0.0, uTemps * 0.01)).r;
		n = a1 * 0.65 + a2 * 0.35;
	}
	float densite = forme * smoothstep(0.28, 0.78, n);
	// raccord doux avec le sol : pas de ligne dure là où le sprite coupe le terrain
	float h = smoothstep(uSolMonde - 0.05, uSolMonde + 0.9, vPosMonde.y);
	// fondu près de la caméra
	float d = distance(cameraPosition, vPosMonde);
	float pres = smoothstep(1.5, 7.0, d);
	// nappe argentée, plus claire face à la lune (diffusion vers l'avant)
	vec3 L = normalize(uLuneDir + vec3(0.0, 1e-4, 0.0));
	float avant = pow(max(dot((vPosMonde - cameraPosition) / max(d, 1e-3), L), 0.0), 4.0);
	vec3 base = uCouleurBase;
	float f = 0.0;
#ifdef USE_FOG
	if (uCouleurFixe < 0.5) base = fogColor * 1.6 + uLuneCouleur * (0.05 + 0.08 * avant);
	#ifdef FOG_EXP2
		f = 1.0 - exp(-fogDensity * fogDensity * d * d);
	#else
		f = smoothstep(fogNear, fogFar, d);
	#endif
#endif
	vec3 col = base + uFlashCouleur * (uFlash * 0.5 + uFlashLent * 0.05);
	float a = vAlpha * densite * h * pres;
#ifdef USE_FOG
	col = mix(col, fogColor, f);
	a *= 1.0 - 0.5 * f;
#endif
	gl_FragColor = vec4(col, a);
}
`;

// zone → { tirer(rng) → { x, z }, rect (pour le repli) ou null }
function preparerZone(zone) {
  if (typeof zone === 'function') return { tirer: zone, rect: null };
  let x0 = -50, x1 = 50, z0 = -50, z1 = 40;
  if (Array.isArray(zone) && zone.length >= 2) {
    x0 = -Math.abs(+zone[0] || 100) / 2; x1 = -x0; z0 = -Math.abs(+zone[1] || 100) / 2; z1 = -z0;
  } else if (zone && Array.isArray(zone.x) && Array.isArray(zone.z)) {
    x0 = Math.min(+zone.x[0], +zone.x[1]); x1 = Math.max(+zone.x[0], +zone.x[1]);
    z0 = Math.min(+zone.z[0], +zone.z[1]); z1 = Math.max(+zone.z[0], +zone.z[1]);
  } else if (zone && zone.taille) {
    const c = zone.centre && zone.centre.isVector3 ? [zone.centre.x, zone.centre.z] : (Array.isArray(zone.centre) ? zone.centre : [0, 0]);
    const t = Array.isArray(zone.taille) ? zone.taille : [+zone.taille || 100, +zone.taille || 100];
    x0 = (+c[0] || 0) - (+t[0] || 100) / 2; x1 = (+c[0] || 0) + (+t[0] || 100) / 2;
    z0 = (+c[1] || 0) - (+t[1] || 100) / 2; z1 = (+c[1] || 0) + (+t[1] || 100) / 2;
  }
  if (!(x1 - x0 > 1) || !isFinite(x0) || !isFinite(x1)) { x0 = -50; x1 = 50; }
  if (!(z1 - z0 > 1) || !isFinite(z0) || !isFinite(z1)) { z0 = -50; z1 = 40; }
  return { tirer: (r) => ({ x: x0 + r() * (x1 - x0), z: z0 + r() * (z1 - z0) }), rect: [x0, z0, x1 - x0, z1 - z0] };
}

export function brume(ctx = {}, opts = {}) {
  opts = opts || {};
  const nombre = Math.max(1, Math.min(256, Math.round(+opts.nombre || 16)));
  const taille = plage(opts.taille, [20, 30]);
  const hy = plage(opts.y, [0.3, 1.5]);
  const opacite = typeof opts.opacite === 'number' ? Math.max(0, opts.opacite) : 0.16;
  const derive = typeof opts.derive === 'number' ? opts.derive : 0.4;
  const sol = typeof opts.sol === 'number' ? opts.sol : 0;
  const rng = rngDe(ctx, opts.graine !== undefined ? opts.graine : 7);
  const zone = preparerZone(opts.zone);

  const aBase = new Float32Array(nombre * 3);
  const aAlea = new Float32Array(nombre * 4);
  for (let i = 0; i < nombre; i++) {
    let p = null;
    try { p = zone.tirer(rng); } catch (e) { p = null; }
    const x = p && isFinite(+p.x) ? +p.x : (rng() - 0.5) * 100;
    const z = p && isFinite(+p.z) ? +p.z : (rng() - 0.5) * 100;
    aBase[i * 3] = x; aBase[i * 3 + 1] = hy[0] + rng() * (hy[1] - hy[0]); aBase[i * 3 + 2] = z;
    aAlea[i * 4] = rng(); aAlea[i * 4 + 1] = rng(); aAlea[i * 4 + 2] = rng(); aAlea[i * 4 + 3] = rng();
  }
  const geo = quadInstancie(nombre);
  geo.setAttribute('aBase', new THREE.InstancedBufferAttribute(aBase, 3));
  geo.setAttribute('aAlea', new THREE.InstancedBufferAttribute(aAlea, 4));

  const rect = zone.rect || [0, 0, 1, 1];
  const uniforms = Object.assign(THREE.UniformsUtils.clone(THREE.UniformsLib.fog), {
    uZoneMin: { value: new THREE.Vector2(rect[0], rect[1]) },
    uZoneTaille: { value: new THREE.Vector2(rect[2], rect[3]) },
    uEnroule: { value: zone.rect ? 1 : 0 },
    uDecal: { value: new THREE.Vector2() },
    uTaille: { value: new THREE.Vector2(Math.max(0.5, taille[0]), Math.max(0.5, taille[1])) },
    uAspect: { value: typeof opts.aspect === 'number' ? clamp(opts.aspect, 0.15, 1) : 0.5 },
    uOpacite: { value: opacite },
    uSolMonde: { value: sol },
    uCouleurBase: { value: couleurSure(opts.couleur, '#1A2028') },
    uCouleurFixe: { value: opts.couleur ? 1 : 0 },
    uBruitOk: { value: 0 },
    uBruit2D: U.uBruit2D,
    uTemps: U.uTemps,
    uLuneCouleur: U.uLuneCouleur,
    uLuneDir: U.uLuneDir,
    uFlashCouleur: U.uFlashCouleur,
    uFlash: U.uFlash,
    uFlashLent: U.uFlashLent,
  });

  const materiau = new THREE.ShaderMaterial({
    name: 'brume',
    vertexShader: B_VERTEX,
    fragmentShader: B_FRAGMENT,
    uniforms,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    fog: true,
    side: THREE.DoubleSide,
    // Une seule passe (cf. creerParticules)
    forceSinglePass: true,
    blending: THREE.NormalBlending,
  });

  const mesh = new THREE.Mesh(geo, materiau);
  mesh.name = 'brume';
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  mesh.raycast = () => {};

  // le sol est donné en local : on le convertit en monde au moment du dessin
  const _p = new THREE.Vector3();
  mesh.onBeforeRender = function () {
    uniforms.uBruitOk.value = U.uBruit2D.value ? 1 : 0;
    _p.set(0, sol, 0);
    uniforms.uSolMonde.value = mesh.localToWorld(_p).y;
  };

  // dérive le long du vent (U.uVent), repliée sur la zone
  const _dir = new THREE.Vector2(1, 0);
  function update(t, dt) {
    dt = clamp(+dt || 0, 0, 0.1);
    const v = U.uVent.value;
    if (v && v.lengthSq() > 1e-8) _dir.copy(v).normalize(); else _dir.set(1, 0);
    const d = uniforms.uDecal.value;
    d.addScaledVector(_dir, derive * dt);
    // période commune aux vitesses propres (0,75..1,25) : repli sur 4 zones
    const px = rect[2] * 4, pz = rect[3] * 4;
    if (Math.abs(d.x) > px) d.x -= Math.sign(d.x) * px;
    if (Math.abs(d.y) > pz) d.y -= Math.sign(d.y) * pz;
  }

  function dispose() {
    if (mesh.parent) mesh.parent.remove(mesh);
    geo.dispose();
    materiau.dispose();
  }

  return { points: mesh, mesh, update, dispose, uniforms };
}
