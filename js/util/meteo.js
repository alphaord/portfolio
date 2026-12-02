// util/meteo.js — pluie instanciée (chute / figée). Section 6.7.8. Lot moteur-monde.
//
// 12 000 quads (3 000 en basse) de 0,012 × 0,7 m dans une boîte de 40 × 30 × 40 m qui suit la caméra.
// Les gouttes sont fixes dans le monde (repli par `mod` dans le vertex shader, graine tirée de
// gl_InstanceID) : la pluie a une vraie parallaxe quand la caméra bouge. Chaque goutte est un ruban
// orienté selon sa vitesse et tourné vers la caméra autour de cet axe. Alpha 0,12 + flash × 0,6.
// Elle capte la lune en contre-jour et s'allume d'or près des lumières rig.or (détail de cinéma).
// Mode « figee » : la vitesse tend vers 0 en 2 s, la goutte se resserre de 0,7 à 0,02 m (perle) et
// reçoit un reflet spéculaire selon U.uLuneDir. Mode « off » : visible = false (après un court fondu).
//
// creerMeteo(ctx) → { setPluie({ mode, intensite, vent, vitesse }), update(t, dt, camera), dispose() }
//   vent : inclinaison de la pluie en degrés (14° en Α), direction prise dans U.uVent ; vitesse : m/s.
// Extras : setFraction(f) (qualité adaptative : « pluie divisée par 2 »), mesh, etat.
// La météo écrit aussi U.uPluie (intensité × 0 quand la pluie est figée) pour les anneaux de pluie.

import * as THREE from 'three';
import { U } from './uniformes.js';

const DEG = Math.PI / 180;
const PERIODE = 16;   // vitesses propres en multiples de 1/16 : le décalage se replie sans saut visible
const DEFAUTS = { mode: 'chute', intensite: 1, vent: 14, vitesse: 18 };

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lisse = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const amortir = (a, b, l, dt) => b + (a - b) * Math.exp(-l * dt);

const VERTEX = /* glsl */`
uniform vec3 uCentre;
uniform vec3 uBoite;
uniform vec3 uDecalage;
uniform vec3 uAxe;
uniform float uLongueur;
uniform float uLargeur;
uniform float uFige;
uniform float uDensite;
uniform float uAlpha;
uniform float uProjEchelle;
uniform float uFlash;
uniform vec3 uFlashCouleur;
uniform vec3 uLuneDir;
uniform vec3 uCouleur;
uniform vec3 uOrPos[2];
uniform vec3 uOrCouleur[2];
varying vec2 vCoin;
varying vec3 vCouleur;
varying float vAlpha;
varying vec2 vPosReflet;
varying float vEclat;

// hachage entier (PCG) : chaque goutte a ses tirages propres
uint hacher(uint v) {
	uint s = v * 747796405u + 2891336453u;
	uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
	return (w >> 22u) ^ w;
}
float alea(uint v) { return float(hacher(v)) * (1.0 / 4294967296.0); }

void main() {
	vCoin = position.xy;
	uint g = uint(gl_InstanceID) * 12u;
	// au-delà de la densité courante, la goutte est repliée (triangle nul, aucun fragment)
	if (alea(g) >= uDensite || uAlpha <= 0.001) {
		gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
		vCouleur = vec3(0.0); vAlpha = 0.0; vPosReflet = vec2(0.0); vEclat = 0.0;
		return;
	}
	vec3 base = vec3(alea(g + 1u), alea(g + 2u), alea(g + 3u)) * uBoite;
	float vit = (13.0 + floor(alea(g + 4u) * 6.0)) / 16.0;   // 0,8125 .. 1,125
	float rLong = alea(g + 5u);
	float rLarg = alea(g + 6u);

	// position monde : boîte centrée sur la caméra, gouttes fixes dans le monde
	vec3 coin = uCentre - 0.5 * uBoite;
	vec3 q = mod(base + uDecalage * vit - coin, uBoite) + coin;

	// fondu aux bords de la boîte : aucun saut au repli
	vec3 e = abs(q - uCentre) / (0.5 * uBoite);
	float bord = (1.0 - smoothstep(0.72, 1.0, max(e.x, e.z))) * (1.0 - smoothstep(0.78, 1.0, e.y));

	vec3 versCam = cameraPosition - q;
	float dist = max(length(versCam), 0.001);
	vec3 V = versCam / dist;
	vec3 cote = cross(uAxe, V);
	float lc = length(cote);
	cote = lc > 1e-4 ? cote / lc : vec3(1.0, 0.0, 0.0);

	// au moins ~1 px de large (1,7 px pour une perle) ; l'alpha compense : ni scintillement ni moiré
	float mParPx = dist / max(uProjEchelle, 1.0);
	float largeur = uLargeur * mix(0.8, 1.25, rLarg);
	float longueur = uLongueur * mix(0.75, 1.3, rLong);
	float wMin = mParPx * mix(1.0, 1.7, uFige);
	float compens = clamp(largeur / wMin, 0.0, 1.0);
	largeur = max(largeur, wMin);
	float lMin = mParPx * 1.7 * uFige;
	compens *= mix(1.0, clamp(longueur / max(lMin, 1e-5), 0.0, 1.0), uFige);
	longueur = max(longueur, lMin);
	// les gouttes qui frôlent l'objectif s'effacent
	float proche = smoothstep(0.35, 1.8, dist);

	// ruban : tête en q, queue en arrière sur l'axe ; la perle figée est centrée
	float ancrage = mix(1.0, 0.5, uFige);
	vec3 P = q + cote * (position.x * 0.5 * largeur) + uAxe * ((position.y - ancrage) * longueur);
	gl_Position = projectionMatrix * viewMatrix * vec4(P, 1.0);

	// lumière : argent froid, contre-jour de lune, lumières d'or proches, flash
	vec3 L = normalize(uLuneDir + vec3(0.0, 1e-4, 0.0));
	float contreJour = pow(max(dot(-V, L), 0.0), 6.0);
	vec3 c = uCouleur * (0.55 + 1.5 * contreJour);
	for (int i = 0; i < 2; i++) {
		vec3 d = q - uOrPos[i];
		c += min(uOrCouleur[i] / (dot(d, d) + 0.6), vec3(3.0));
	}
	c += uFlashCouleur * (uFlash * 2.2);
	vCouleur = c;

	// perle figée : reflet spéculaire de la lune, plus une facette propre qui scintille avec la parallaxe
	vec3 H = normalize(L + V);
	vec3 haut = normalize(cross(V, cote));
	vPosReflet = vec2(dot(H, cote), dot(H, haut)) * 0.55;
	vec3 nFacette = normalize(V + vec3(alea(g + 7u) - 0.5, alea(g + 8u) - 0.5, alea(g + 9u) - 0.5) * 0.9);
	float facette = pow(max(dot(H, nFacette), 0.0), 18.0);
	vEclat = uFige * (0.5 + 3.2 * facette) * (0.6 + 0.4 * (dot(-V, L) * 0.5 + 0.5));

	float a = (0.12 + uFlash * 0.6) * mix(1.0, 2.4, uFige);
	vAlpha = a * bord * compens * proche * uAlpha;
}
`;

const FRAGMENT = /* glsl */`
uniform float uFige;
uniform vec3 uReflet;
varying vec2 vCoin;
varying vec3 vCouleur;
varying float vAlpha;
varying vec2 vPosReflet;
varying float vEclat;
void main() {
	if (vAlpha <= 0.0005) discard;
	// traînée : bords doux en travers, queue qui s'efface, tête nette
	float travers = 1.0 - vCoin.x * vCoin.x;
	float traine = smoothstep(0.0, 0.55, vCoin.y) * (1.0 - smoothstep(0.9, 1.0, vCoin.y));
	// perle : disque doux
	vec2 pc = vec2(vCoin.x, (vCoin.y - 0.5) * 2.0);
	float disque = 1.0 - smoothstep(0.55, 1.0, length(pc));
	float forme = mix(travers * traine, disque, uFige);
	float a = vAlpha * forme;
	vec3 reflet = vec3(0.0);
	if (uFige > 0.001) {
		vec2 d = pc - vPosReflet;
		reflet = uReflet * (exp(-dot(d, d) * 14.0) * vEclat * disque * min(1.0, vAlpha * 4.0));
	}
	// alpha prémultiplié : la goutte voile ce qu'elle couvre, le reflet s'ajoute
	gl_FragColor = vec4(vCouleur * a + reflet, a);
}
`;

export function creerMeteo(ctx = {}) {
  const basse = ctx.qualite === 'basse';
  const N = basse ? 3000 : 12000;

  // un quad : x en travers (−1..1), y de la queue (0) à la tête (1)
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0]), 3));
  geo.setIndex([0, 1, 2, 2, 1, 3]);
  geo.instanceCount = N;
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);

  const uniforms = {
    uCentre: { value: new THREE.Vector3() },
    uBoite: { value: new THREE.Vector3(40, 30, 40) },
    uDecalage: { value: new THREE.Vector3() },
    uAxe: { value: new THREE.Vector3(0, -1, 0) },
    uLongueur: { value: 0.7 },
    uLargeur: { value: 0.012 },
    uFige: { value: 0 },
    uDensite: { value: 1 },
    uAlpha: { value: 1 },
    uCouleur: { value: new THREE.Color('#C3CDD8').multiplyScalar(0.8) },
    uReflet: { value: new THREE.Color('#A9BCD0').multiplyScalar(2) },
    uOrPos: { value: [new THREE.Vector3(0, -1e4, 0), new THREE.Vector3(0, -1e4, 0)] },
    uOrCouleur: { value: [new THREE.Color(0, 0, 0), new THREE.Color(0, 0, 0)] },
    uProjEchelle: U.uProjEchelle,
    uFlash: U.uFlash,
    uFlashCouleur: U.uFlashCouleur,
    uLuneDir: U.uLuneDir,
  };

  const materiau = new THREE.ShaderMaterial({
    name: 'pluie',
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    fog: false,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    side: THREE.DoubleSide,
    forceSinglePass: true,           // une seule passe (pas de BackSide + FrontSide)
  });

  const mesh = new THREE.Mesh(geo, materiau);
  mesh.name = 'pluie';
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;     // positions en monde dans le shader
  mesh.renderOrder = 4;
  mesh.raycast = () => {};
  if (ctx.scene) ctx.scene.add(mesh);

  // --- état ---
  const cible = { ...DEFAUTS };
  let mode = DEFAUTS.mode;
  let intensite = DEFAUTS.intensite;
  let vent = DEFAUTS.vent;
  let vitesse = DEFAUTS.vitesse;
  let fige = 0;            // progression linéaire chute → figée (0..1, en 2 s)
  let vis = 1;             // visibilité (fondu du mode off)
  let fraction = 1;        // qualité adaptative
  let temps = 0;
  const boite = uniforms.uBoite.value;
  const vel = new THREE.Vector3();
  const _dir = new THREE.Vector2(1, 0);
  const lueurOr = new THREE.Color();

  function setPluie(cfg = {}) {
    cfg = cfg || {};
    if (cfg.mode === 'chute' || cfg.mode === 'figee' || cfg.mode === 'off') { cible.mode = cfg.mode; mode = cfg.mode; }
    if (typeof cfg.intensite === 'number' && isFinite(cfg.intensite)) cible.intensite = clamp(cfg.intensite, 0, 1);
    if (typeof cfg.vent === 'number' && isFinite(cfg.vent)) cible.vent = clamp(cfg.vent, -70, 70);
    if (typeof cfg.vitesse === 'number' && isFinite(cfg.vitesse)) cible.vitesse = clamp(cfg.vitesse, 0, 60);
    if (mode !== 'off') mesh.visible = true;
  }

  // qualité adaptative : fraction des quads dessinés (0,25..1)
  function setFraction(f) {
    fraction = clamp(+f || 1, 0.25, 1);
    geo.instanceCount = Math.max(1, Math.round(N * fraction));
  }

  function positionMonde(obj, out) {
    if (!obj.parent || obj.parent.isScene) return out.copy(obj.position);
    return obj.getWorldPosition(out);
  }

  function update(t, dt, camera) {
    dt = clamp(+dt || 0, 0, 0.1);
    temps = typeof t === 'number' && isFinite(t) ? t : temps + dt;
    const cam = camera || ctx.camera;
    if (cam) positionMonde(cam, uniforms.uCentre.value);

    // transitions douces (le moteur amortit déjà l'intensité ; ici, les changements de mode)
    const cibleFige = mode === 'figee' ? 1 : 0;
    fige += clamp(cibleFige - fige, -dt / 2, dt / 2);
    vis = amortir(vis, mode === 'off' ? 0 : 1, 5, dt);
    if (mode === 'off' && vis < 0.003) { vis = 0; mesh.visible = false; }
    intensite = amortir(intensite, cible.intensite, 6, dt);
    vent = amortir(vent, cible.vent, 2, dt);
    vitesse = amortir(vitesse, cible.vitesse, 2, dt);
    if (!mesh.visible) { U.uPluie.value = intensite * (1 - lisse(0, 1, fige)); return; }

    // vent : direction dans U.uVent, rafales lentes sur l'inclinaison
    const uv = U.uVent.value;
    if (uv && uv.lengthSq() > 1e-8) _dir.copy(uv).normalize(); else _dir.set(1, 0);
    const rafale = 1 + 0.12 * Math.sin(temps * 0.71) + 0.07 * Math.sin(temps * 1.93 + 1.3);
    const h = vitesse * Math.tan(clamp(vent * rafale, -70, 70) * DEG);
    vel.set(_dir.x * h, -Math.max(vitesse, 0.5), _dir.y * h);
    uniforms.uAxe.value.copy(vel).normalize();

    // la vitesse tend vers 0 en 2 s en mode figé
    const kFige = lisse(0, 1, fige);
    const kVitesse = 1 - kFige;
    const dec = uniforms.uDecalage.value;
    dec.addScaledVector(vel, kVitesse * dt);
    // repli sur 16 boîtes : invisible grâce aux vitesses quantifiées
    const px = PERIODE * boite.x, py = PERIODE * boite.y, pz = PERIODE * boite.z;
    if (dec.x > px) dec.x -= px; else if (dec.x < -px) dec.x += px;
    if (dec.y > py) dec.y -= py; else if (dec.y < -py) dec.y += py;
    if (dec.z > pz) dec.z -= pz; else if (dec.z < -pz) dec.z += pz;

    uniforms.uFige.value = kFige;
    uniforms.uLongueur.value = 0.7 + (0.02 - 0.7) * kFige;
    uniforms.uLargeur.value = 0.012;
    uniforms.uDensite.value = clamp(intensite, 0, 1);
    uniforms.uAlpha.value = vis;

    // couleurs : argent froid + couleur de la lune du chapitre (or de l'éclipse en Ω)
    const lune = ctx.rig && ctx.rig.lune;
    const couleur = uniforms.uCouleur.value;
    couleur.setRGB(0.54, 0.61, 0.69).multiplyScalar(0.55);
    if (lune && lune.color) {
      const k = clamp(lune.intensity, 0, 2);
      couleur.r += lune.color.r * k * 0.22; couleur.g += lune.color.g * k * 0.22; couleur.b += lune.color.b * k * 0.22;
      uniforms.uReflet.value.copy(lune.color).multiplyScalar(1.2 + 1.6 * k);
    } else if (U.uLuneCouleur) {
      uniforms.uReflet.value.copy(U.uLuneCouleur.value).multiplyScalar(2.6);
    }

    // lumières d'or du rig : les gouttes proches s'allument
    const ors = ctx.rig && ctx.rig.or;
    for (let i = 0; i < 2; i++) {
      const L = ors && ors[i];
      if (L && L.visible !== false && L.intensity > 0.01 && L.color) {
        positionMonde(L, uniforms.uOrPos.value[i]);
        lueurOr.copy(L.color).multiplyScalar(Math.min(L.intensity, 2000) * 0.004);
        uniforms.uOrCouleur.value[i].copy(lueurOr);
      } else {
        uniforms.uOrPos.value[i].set(0, -1e4, 0);
        uniforms.uOrCouleur.value[i].setRGB(0, 0, 0);
      }
    }

    // anneaux de pluie des matériaux (pierre, eau) : rien ne tombe quand la pluie est figée
    U.uPluie.value = intensite * kVitesse;
  }

  function dispose() {
    if (mesh.parent) mesh.parent.remove(mesh);
    geo.dispose();
    materiau.dispose();
  }

  return {
    setPluie,
    update,
    dispose,
    // --- extras facultatifs ---
    setFraction,
    mesh,
    get etat() { return { mode, intensite, vent, vitesse, fige, visible: mesh.visible, quads: geo.instanceCount }; },
  };
}
