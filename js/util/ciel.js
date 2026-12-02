// util/ciel.js — dôme d'orage. Section 6.7.9. Lot moteur-monde.
// Sphère de 1 200 m qui suit la caméra (BackSide, sans brouillard, sans écriture de profondeur).
// Dégradé exponentiel haut → horizon, nuages en fbm à déformation de domaine (U.uBruit3D),
// plafond apparent vers 15°, liseré argent côté lune, lueur interne continue, lueur du flash
// (U.uFlash × exp(−3 · angle(dir, U.uFlashDir))) et petites lueurs internes entre les frappes.
// configurer(ambiance.ciel) accepte aussi : base (couleur des nuages), lueurs (false : pas de lueurs
// spontanées), voile (0..1 ; défaut : automatique, le ciel se fond dans un brouillard plus dense que 0,022).
// Extras : lueur(dirMonde?, force?) pour l'intro, uLueurFlash, uLueurDir, mesh ; export ORDRE_CIEL.
//
// Ordre de dessin. Mode rapide (normal) : le ciel est posé au plan lointain (z = w) et dessiné APRÈS les
// opaques (renderOrder 900) avec le test de profondeur : les pixels déjà couverts (terrain, stèles, nef…)
// sont rejetés avant son shader (fbm coûteux). Conséquence pour les chapitres : un opaque qui n'écrit pas
// la profondeur (fond immergé, reflet sans test) doit passer APRÈS le ciel, en renderOrder > 900 (901, 902…).
// Garde-fou : si un tel opaque visible est encore dessiné avant le ciel, on revient au mode historique
// (dessiné en premier, sans test de profondeur) tant qu'il est visible. Rien n'est jamais recouvert à tort.

import * as THREE from 'three';
import { U } from './uniformes.js';

export const ORDRE_CIEL = 900;     // mode rapide : après les opaques

// Coucher de soleil (23/11) : valeurs par défaut des nouveaux réglages (ambiance.ciel peut les remplacer)
export const COUCHER = {
  haut: '#4A64A8', horizon: '#FF9A4A', horizonOppose: '#F0A87C', base: '#46496A',
  soleil: '#FFB060', couverture: 0.15, lumNuages: 0.55,
};
const ORDRE_FOND = -1000;          // mode historique : dessiné en premier

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lisse = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// z = w : le dôme est toujours au plan lointain (profondeur 1, jamais coupé par far)
const VERTEX = /* glsl */`
varying vec3 vDir;
void main() {
	vDir = position;
	vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
	gl_Position = p.xyww;
}
`;

const FRAGMENT = /* glsl */`
uniform vec3 uHaut;
uniform vec3 uHorizon;
uniform vec3 uBase;
uniform vec3 uArgent;
uniform vec3 uGlace;
uniform vec3 uBrouillard;
uniform vec3 uLuneCiel;
uniform vec3 uHorizonOppose;
uniform vec3 uSoleil;
uniform float uCouverture;
uniform float uLumNuages;
uniform float uLueurInterne;
uniform float uLueurFlash;
uniform vec3 uLueurDir;
uniform float uDansNuages;
uniform float uVoile;
uniform float uTempsCiel;
uniform float uBruitOk;
uniform vec4 uTaches[3];
uniform float uFlash;
uniform vec3 uFlashDir;
uniform vec3 uLuneDir;
uniform highp sampler3D uBruit3D;
varying vec3 vDir;

// bruit de repli si la texture partagée n'existe pas encore
float hash13(vec3 p) {
	p = fract(p * 0.1031);
	p += dot(p, p.zyx + 31.32);
	return fract((p.x + p.y) * p.z);
}
float bruitProc(vec3 p) {
	vec3 i = floor(p);
	vec3 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	float a = hash13(i), b = hash13(i + vec3(1.0, 0.0, 0.0));
	float c = hash13(i + vec3(0.0, 1.0, 0.0)), d = hash13(i + vec3(1.0, 1.0, 0.0));
	float e = hash13(i + vec3(0.0, 0.0, 1.0)), g = hash13(i + vec3(1.0, 0.0, 1.0));
	float h = hash13(i + vec3(0.0, 1.0, 1.0)), k = hash13(i + vec3(1.0, 1.0, 1.0));
	return mix(mix(mix(a, b, f.x), mix(c, d, f.x), f.y), mix(mix(e, g, f.x), mix(h, k, f.x), f.y), f.z);
}
float n3(vec3 p) {
	// une seule sortie, variable initialisée : évite l'avertissement HLSL X4000 (ANGLE D3D11)
	float r = 0.0;
	if (uBruitOk > 0.5) r = texture(uBruit3D, p).r;
	else r = bruitProc(p * 4.0);
	return r;
}
float fbm(vec3 p) {
	float s = 0.0;
	float a = 0.5;
	for (int i = 0; i < OCTAVES; i++) {
		s += a * n3(p);
		p = p * 2.03 + vec3(0.131, 0.217, 0.071);
		a *= 0.5;
	}
	return s / (1.0 - pow(0.5, float(OCTAVES)));
}
float angle(vec3 a, vec3 b) { return acos(clamp(dot(a, b), -1.0, 1.0)); }

void main() {
	vec3 d = normalize(vDir);
	float e = d.y;
	float t = uTempsCiel;

	// coucher de soleil (retour de Paul, 23/11) : U.uLuneDir est la direction du SOLEIL, bas sur l'horizon.
	// L'horizon est doré côté soleil (uHorizon), rosé à l'opposé (uHorizonOppose) ; halo autour du soleil.
	vec3 L = normalize(uLuneDir + vec3(0.0, 1e-4, 0.0));
	float mu = max(dot(d, L), 0.0);
	vec2 dh = normalize(d.xz + vec2(1e-5, 0.0));
	vec2 lh = normalize(L.xz + vec2(1e-5, 0.0));
	float az = smoothstep(-0.6, 1.0, dot(dh, lh));          // 0 : dos au soleil, 1 : face au soleil
	vec3 hor = mix(uHorizonOppose, uHorizon, az);
	vec3 fond = mix(hor, uHaut, 1.0 - exp(-max(e, 0.0) * 3.2));
	fond += uSoleil * (pow(mu, 6.0) * 0.45 + pow(mu, 48.0) * 0.9);

	// projection sur un plafond : la perspective tasse les nuages vers l'horizon
	float h = max(e, 0.0) + 0.085;
	vec2 pl = d.xz / h;
	vec2 p = pl * 0.22 + vec2(0.0042, 0.0016) * t;

	// fbm à déformation de domaine, qui dérive lentement
	vec3 q = vec3(p * 0.55, t * 0.0011);
	vec2 w = vec2(fbm(q), fbm(q + vec3(0.37, 0.11, 0.53))) - 0.5;
	vec3 pc = vec3(p + w * 0.42, t * 0.0019 + 0.31);
	float n = fbm(pc);
	n = clamp(0.5 + (n - 0.5) * 1.6, 0.0, 1.0);
	float couv = smoothstep(0.30 + uCouverture, 0.72 + uCouverture, n);
	float zone = smoothstep(0.04, 0.30, e);    // plafond apparent : bande claire dégagée sur l'horizon

	// liseré doré du côté du soleil
	float faceLune = mu * mu * mu;
#if LISERE
	vec2 vl = normalize(L.xz + vec2(1e-4, 0.0));
	float n2 = clamp(0.5 + (fbm(pc + vec3(vl * 0.018, 0.0)) - 0.5) * 1.6, 0.0, 1.0);
	float bord = clamp((n - n2) * 6.0, 0.0, 1.0);
#else
	float bord = clamp((n - 0.55) * 2.2, 0.0, 1.0) * 0.6;
#endif
	// nuages d'orage éclairés par en dessous : plus chauds côté soleil, bords fins dorés
	vec3 nuage = uBase * (0.7 + 0.6 * n);
	nuage += uSoleil * uLumNuages * (0.3 + 0.7 * az * az) * (1.15 - 0.6 * n);
	nuage += uSoleil * bord * (0.05 + 0.6 * faceLune);

	vec3 col = mix(fond, nuage, couv * zone);

	// disque du soleil dans les trouées (le bloom fait le reste)
	col += uSoleil * smoothstep(0.99950, 0.99972, mu) * (1.0 - couv * zone) * 2.2;

	// lueur interne continue, qui respire lentement dans les masses nuageuses
	float resp = 0.6 + 0.4 * n3(vec3(p * 0.3, t * 0.02 + 0.7));
	col += uGlace * uLueurInterne * 0.22 * mix(0.25, 1.0, n) * zone * resp;

	// flash : lueur près de la direction de la frappe, plus un léger éclaircissement global
	float fl = uFlash * exp(-3.0 * angle(d, uFlashDir));
	col += uGlace * fl * (0.25 + 1.25 * n) * 1.3;
	col += uGlace * uFlash * 0.035 * zone;

	// lueurs internes ponctuelles (intro et entre deux frappes)
	float al = angle(d, uLueurDir);
	col += uGlace * uLueurFlash * exp(-mix(2.4, 1.0, uDansNuages) * al) * (0.3 + n);
	for (int i = 0; i < 3; i++) {
		vec4 tc = uTaches[i];
		if (tc.w > 0.001) col += uGlace * tc.w * exp(-7.0 * angle(d, tc.xyz)) * (0.2 + 1.2 * n) * zone;
	}

	// sous l'horizon, on rejoint la couleur du brouillard
	col = mix(col, uBrouillard, 1.0 - smoothstep(-0.10, 0.015, e));

	// dans la couche nuageuse (intro, caméra au-dessus de 55 m)
	vec3 dedans = uBase * (0.9 + 0.5 * n) + uGlace * (uLueurFlash * (0.25 + 0.8 * n) + uFlash * 0.3);
	col = mix(col, dedans, uDansNuages);

	// milieu très dense (sous l'eau, Δ) : le ciel lointain se fond dans le brouillard, le flash le traverse
	col = mix(col, uBrouillard + uGlace * uFlash * 0.06 * (0.5 + 0.5 * max(e, 0.0)), uVoile);

	gl_FragColor = vec4(col, 1.0);
}
`;

export function creerCiel(ctx = {}) {
  const haute = ctx.qualite !== 'basse';
  const uniforms = {
    uHaut: { value: new THREE.Color('#0B0E13') },
    uHorizon: { value: new THREE.Color('#1E2631') },
    uBase: { value: new THREE.Color('#0E1218') },
    uArgent: { value: new THREE.Color('#A9AFB7') },
    uGlace: { value: new THREE.Color('#9FD8FF') },
    uBrouillard: { value: new THREE.Color('#10151C') },
    uLuneCiel: { value: new THREE.Color('#A9BCD0').multiplyScalar(0.9) },
    uHorizonOppose: { value: new THREE.Color(COUCHER.horizonOppose) },
    uSoleil: { value: new THREE.Color(COUCHER.soleil) },
    uCouverture: { value: COUCHER.couverture },
    uLumNuages: { value: COUCHER.lumNuages },
    uLueurInterne: { value: 0.12 },
    uLueurFlash: { value: 0 },
    uLueurDir: { value: new THREE.Vector3(0, 1, 0) },
    uDansNuages: { value: 0 },
    uVoile: { value: 0 },
    uTempsCiel: { value: 0 },
    uBruitOk: { value: 0 },
    uTaches: { value: [new THREE.Vector4(0, 1, 0, 0), new THREE.Vector4(0, 1, 0, 0), new THREE.Vector4(0, 1, 0, 0)] },
    uFlash: U.uFlash,
    uFlashDir: U.uFlashDir,
    uLuneDir: U.uLuneDir,
    uBruit3D: U.uBruit3D,
  };

  const materiau = new THREE.ShaderMaterial({
    name: 'ciel-orage',
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms,
    defines: { OCTAVES: haute ? 4 : 3, LISERE: haute ? 1 : 0 },
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: true,                      // rejet précoce derrière les opaques (mode rapide)
    depthFunc: THREE.LessEqualDepth,      // profondeur 1 = valeur de nettoyage : passe là où rien n'est dessiné
    fog: false,
  });

  const geo = new THREE.SphereGeometry(1200, 64, 40);
  const mesh = new THREE.Mesh(geo, materiau);
  mesh.name = 'ciel';
  mesh.frustumCulled = false;
  mesh.renderOrder = ORDRE_CIEL;  // après les opaques ; les transparents restent dessinés après
  if (ctx.scene) ctx.scene.add(mesh);

  // --- ordre de dessin : mode rapide, ou mode historique si un opaque sans profondeur passe avant ---
  let modeRapide = true;
  function appliquerMode(rapide) {
    if (rapide === modeRapide) return;
    modeRapide = rapide;
    mesh.renderOrder = rapide ? ORDRE_CIEL : ORDRE_FOND;
    materiau.depthTest = rapide;          // état GL lu à chaque dessin : pas de recompilation
  }
  // opaque qui peint sans écrire la profondeur (sans test, il n'écrit pas non plus)
  const sansProfondeur = (m) => !!m && m.visible !== false && m.colorWrite !== false && m.transparent !== true
    && !(m.transmission > 0) && (m.depthWrite === false || m.depthTest === false);
  // groupOrder de three r160 : renderOrder du Group parent le plus proche (0 sinon)
  function ordreGroupe(o) {
    for (let p = o.parent; p; p = p.parent) if (p.isGroup) return p.renderOrder || 0;
    return 0;
  }
  // vrai si un opaque visible sans écriture de profondeur est trié avant le ciel (égalité comprise)
  function conflit(o, gO, gC) {
    if (!o.visible) return false;
    if (o.isGroup) gO = o.renderOrder || 0;
    else if (o !== mesh && (o.isMesh || o.isLine || o.isPoints || o.isSprite)
      && (gO < gC || (gO === gC && (o.renderOrder || 0) <= ORDRE_CIEL))) {
      const m = o.material;
      if (Array.isArray(m)) { for (let i = 0; i < m.length; i++) if (sansProfondeur(m[i])) return true; }
      else if (sansProfondeur(m)) return true;
    }
    const enf = o.children;
    for (let i = 0; i < enf.length; i++) if (conflit(enf[i], gO, gC)) return true;
    return false;
  }
  function verifierOrdre() {
    let racine = mesh.parent;
    if (!racine) return;
    while (racine.parent) racine = racine.parent;
    let rapide = false;
    try { rapide = !conflit(racine, 0, ordreGroupe(mesh)); } catch (e) { rapide = false; }
    appliquerMode(rapide);
  }

  // --- état ---
  let attenue = false;
  try { attenue = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { attenue = false; }
  const surMode = (e) => { attenue = !!(e && e.detail && e.detail.attenue); };
  try { if (ctx.bus && ctx.bus.addEventListener) ctx.bus.addEventListener('eclairs:mode', surMode); } catch (e) { /* bus absent */ }

  let lueursAuto = true;
  let voileForce = null;    // null : déduit de la densité du brouillard
  let tPrec = null;
  let prochaineTache = 3;
  const taches = [0, 1, 2].map(() => ({ t: -1, amp: 0, actif: false }));
  const pulse = { actif: false, t: 0, force: 0 };
  let rng = 0x5EED;
  const alea = () => { rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0; return rng / 4294967296; };
  const _v = new THREE.Vector3();

  // Vol entre deux mondes (23/11) : sans coupe, les couleurs du ciel glissent vers celles du nouveau chapitre
  // (λ = 2,5) au lieu de sauter ; instantane (défaut) garde l'ancien comportement.
  const cibleCiel = {
    haut: new THREE.Color(), horizon: new THREE.Color(), base: new THREE.Color(), oppose: new THREE.Color(),
    soleil: new THREE.Color(), lueur: 0, couv: COUCHER.couverture, lumN: COUCHER.lumNuages, actif: false,
  };
  function configurer(cfg = {}, instantane = true) {
    cfg = cfg || {};
    mesh.visible = cfg.visible !== false;
    // réglages absents : valeurs du coucher de soleil (pas celles du chapitre précédent)
    try {
      cibleCiel.haut.set(cfg.haut || COUCHER.haut);
      cibleCiel.horizon.set(cfg.horizon || COUCHER.horizon);
      cibleCiel.base.set(cfg.base || COUCHER.base);
      cibleCiel.oppose.set(cfg.horizonOppose || COUCHER.horizonOppose);
      cibleCiel.soleil.set(cfg.soleil || COUCHER.soleil);
    } catch (e) { /* couleur invalide : on garde la précédente */ }
    cibleCiel.lueur = typeof cfg.lueurInterne === 'number' ? Math.max(0, cfg.lueurInterne) : 0.05;
    cibleCiel.couv = typeof cfg.couverture === 'number' ? cfg.couverture : COUCHER.couverture;
    cibleCiel.lumN = typeof cfg.lumNuages === 'number' ? Math.max(0, cfg.lumNuages) : COUCHER.lumNuages;
    if (instantane !== false) {
      uniforms.uHaut.value.copy(cibleCiel.haut);
      uniforms.uHorizon.value.copy(cibleCiel.horizon);
      uniforms.uBase.value.copy(cibleCiel.base);
      uniforms.uHorizonOppose.value.copy(cibleCiel.oppose);
      uniforms.uSoleil.value.copy(cibleCiel.soleil);
      uniforms.uLueurInterne.value = cibleCiel.lueur;
      uniforms.uCouverture.value = cibleCiel.couv;
      uniforms.uLumNuages.value = cibleCiel.lumN;
      cibleCiel.actif = false;
    } else cibleCiel.actif = true;
    lueursAuto = cfg.lueurs !== false;
    voileForce = typeof cfg.voile === 'number' ? clamp(cfg.voile, 0, 1) : null;
  }

  // Lueur interne déclenchée à la main (intro : « deux éclairs internes allument les nuages »)
  function lueur(dirMonde = null, force = 1) {
    if (dirMonde && dirMonde.isVector3 && dirMonde.lengthSq() > 1e-6) uniforms.uLueurDir.value.copy(dirMonde).normalize();
    else uniforms.uLueurDir.value.set(alea() - 0.5, 0.6 + alea() * 0.4, -0.6 - alea() * 0.4).normalize();
    pulse.actif = true; pulse.t = 0; pulse.force = Math.max(0, force) * (attenue ? 0.5 : 1);
  }

  function update(t, camera) {
    if (typeof t !== 'number' || !isFinite(t)) t = +U.uTemps.value || 0;
    const dt = tPrec === null ? 0 : clamp(t - tPrec, 0, 0.1);
    tPrec = t;
    const cam = camera || ctx.camera;
    if (cam && cam.position) mesh.position.copy(cam.position);
    // appelé après le changement de chapitre et l'update du chapitre : voit les visibilités de l'image
    if (mesh.visible) verifierOrdre();
    uniforms.uTempsCiel.value = t;
    if (cibleCiel.actif) {
      const k = 1 - Math.exp(-2.5 * dt);
      uniforms.uHaut.value.lerp(cibleCiel.haut, k);
      uniforms.uHorizon.value.lerp(cibleCiel.horizon, k);
      uniforms.uBase.value.lerp(cibleCiel.base, k);
      uniforms.uHorizonOppose.value.lerp(cibleCiel.oppose, k);
      uniforms.uSoleil.value.lerp(cibleCiel.soleil, k);
      uniforms.uLueurInterne.value += (cibleCiel.lueur - uniforms.uLueurInterne.value) * k;
      uniforms.uCouverture.value += (cibleCiel.couv - uniforms.uCouverture.value) * k;
      uniforms.uLumNuages.value += (cibleCiel.lumN - uniforms.uLumNuages.value) * k;
      if (dt > 0 && uniforms.uHaut.value.equals(cibleCiel.haut)) cibleCiel.actif = false;
    }
    uniforms.uBruitOk.value = U.uBruit3D.value ? 1 : 0;

    // couleur du brouillard (pour le raccord sous l'horizon) et voile des milieux denses
    const fog = ctx.scene && ctx.scene.fog;
    if (fog && fog.color) uniforms.uBrouillard.value.copy(fog.color);
    const densite = fog && typeof fog.density === 'number' ? fog.density : 0;
    uniforms.uVoile.value = voileForce !== null ? voileForce : lisse(0.022, 0.032, densite);

    // lune : couleur × intensité du rig, sinon U.uLuneCouleur
    const lune = ctx.rig && ctx.rig.lune;
    if (lune && lune.color) uniforms.uLuneCiel.value.copy(lune.color).multiplyScalar(clamp(lune.intensity, 0, 2));
    else if (U.uLuneCouleur) uniforms.uLuneCiel.value.copy(U.uLuneCouleur.value);

    // dans la couche nuageuse pendant l'intro
    const y = cam && cam.position ? cam.position.y : 0;
    uniforms.uDansNuages.value = lisse(52, 88, y);

    // impulsion manuelle : montée 60 ms, extinction 0,4 s
    if (pulse.actif) {
      pulse.t += dt;
      const a = pulse.t;
      const env = a < 0.06 ? lisse(0, 0.06, a) : Math.max(0, 1 - (a - 0.06) / 0.4);
      uniforms.uLueurFlash.value = env * env * pulse.force;
      if (a > 0.5) { pulse.actif = false; uniforms.uLueurFlash.value = 0; }
    }

    // petites lueurs internes entre deux frappes (jamais en mode atténué, jamais juste après un éclair)
    prochaineTache -= dt;
    if (prochaineTache <= 0) {
      prochaineTache = 2.5 + alea() * 5.5;
      if (lueursAuto && !attenue && mesh.visible && U.uFlashLent.value < 0.05) {
        const libre = taches.find((x) => !x.actif);
        if (libre) {
          const i = taches.indexOf(libre);
          let az = (alea() - 0.5) * 2.4;
          if (cam && cam.getWorldDirection) { cam.getWorldDirection(_v); az += Math.atan2(_v.x, -_v.z); }
          const el = (12 + alea() * 30) * Math.PI / 180;
          uniforms.uTaches.value[i].set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el), 0);
          libre.actif = true; libre.t = 0;
          libre.amp = (0.14 + alea() * 0.18) * clamp(uniforms.uLueurInterne.value / 0.12, 0.5, 1.5);
        }
      }
    }
    for (let i = 0; i < 3; i++) {
      const x = taches[i];
      if (!x.actif) continue;
      x.t += dt;
      const env = x.t < 0.08 ? lisse(0, 0.08, x.t) : Math.max(0, 1 - (x.t - 0.08) / 0.45);
      uniforms.uTaches.value[i].w = env * env * x.amp;
      if (x.t > 0.55) { x.actif = false; uniforms.uTaches.value[i].w = 0; }
    }
  }

  function dispose() {
    try { if (ctx.bus && ctx.bus.removeEventListener) ctx.bus.removeEventListener('eclairs:mode', surMode); } catch (e) { /* rien */ }
    if (mesh.parent) mesh.parent.remove(mesh);
    geo.dispose();
    materiau.dispose();
  }

  return {
    configurer,
    update,
    dispose,
    // --- extras facultatifs ---
    lueur,                                   // lueur(dirMonde?, force?) : éclair interne aux nuages
    uLueurFlash: uniforms.uLueurFlash,       // pilotable à la main (intro)
    uLueurDir: uniforms.uLueurDir,
    mesh,
  };
}
