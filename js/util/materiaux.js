// util/materiaux.js — matériaux partagés du monde gravé (6.7.4 et 6.7.5).
//
// Règles :
// - un seul programme par fabrique : customProgramCacheKey constant, réglages par uniforms (jamais par defines) ;
// - les uniforms de U sont branchés PAR RÉFÉRENCE ;
// - chaque matériau expose `mat.uniforms` (ses uniforms propres + ceux de U), y compris les
//   MeshStandard/Physical : ex. `mat.uniforms.uRemplissage.value = 0.5` ;
// - `userData` reste sérialisable (indicateurs seulement) ; `clone()` est surchargé pour garder
//   l'injection et les références à U (utile à miroir.refletGeometrique) ;
// - pour étendre un matériau dans un chapitre : opts.etendre(shader, renderer) est appelé après
//   l'injection, avec opts.cle (chaîne constante) ajoutée à la clé de cache.
//
// Les positions « monde » des shaders sont ramenées près de l'origine du chapitre (on retire le
// multiple de 1 000 m en z, cf. 6.4) pour garder des hachures nettes en float32 à z = −6 000.

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';   // importmap : three/addons/
import { U } from './uniformes.js';
import { GLSL as GLSL_BRUIT } from './bruit.js';
import { mulberry32 } from './anim.js';

export const PALETTE = {
  encre: '#050506', nuit: '#0E1116', ardoise: '#1A1E24', plomb: '#3A3F47', argent: '#A9AFB7',
  ivoire: '#F2F0EA', orPoli: '#F7C66B', orFusion: '#FFB21E', orBlanc: '#FFE7A3', orBrule: '#8A5208',
  foudre: '#DDF3FF', glace: '#9FD8FF', lune: '#A9BCD0',
};

// ---------------------------------------------------------------------------
// GLSL commun
// ---------------------------------------------------------------------------

// Vertex : position et normale monde (proches de l'origine du chapitre)
const V_PARS = /* glsl */`
varying vec3 vGPosMonde;
varying vec3 vGNormMonde;
`;
const V_MONDE = /* glsl */`
	{
		vec4 gPm = vec4( transformed, 1.0 );
		#ifdef USE_BATCHING
			gPm = batchingMatrix * gPm;
		#endif
		#ifdef USE_INSTANCING
			gPm = instanceMatrix * gPm;
		#endif
		// rotation/échelle puis translation recentrée : précision float32 préservée loin de l'origine
		float gZ0 = floor( modelMatrix[ 3 ].z / 1000.0 + 0.5 ) * 1000.0;
		vGPosMonde = mat3( modelMatrix ) * gPm.xyz + ( modelMatrix[ 3 ].xyz - vec3( 0.0, 0.0, gZ0 ) );
		vGNormMonde = normalize( ( vec4( transformedNormal, 0.0 ) * viewMatrix ).xyz );
	}
`;

// Fragment : fonctions communes
const F_COMMUN = /* glsl */`
varying vec3 vGPosMonde;
varying vec3 vGNormMonde;
float gHash21( vec2 p ) {
	vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
	p3 += dot( p3, p3.yzx + 33.33 );
	return fract( ( p3.x + p3.y ) * p3.z );
}
// relief par dérivées écran (Mikkelsen), hauteur en mètres : pente physique
vec3 gPerturbe( vec3 surfPos, vec3 surfNorm, vec2 dHdxy, float faceDir ) {
	vec3 sx = dFdx( surfPos );
	vec3 sy = dFdy( surfPos );
	vec3 r1 = cross( sy, surfNorm );
	vec3 r2 = cross( surfNorm, sx );
	float det = dot( sx, r1 ) * faceDir;
	vec3 grad = sign( det ) * ( dHdxy.x * r1 + dHdxy.y * r2 );
	vec3 nn = abs( det ) * surfNorm - grad;
	return dot( nn, nn ) > 1e-24 ? normalize( nn ) : surfNorm;   // jamais de NaN (le bloom les propagerait)
}
`;

// Anneaux d'impacts de pluie : pente (d/dx, d/dz) sur une grille de 0,6 m, un anneau par cellule,
// phase hachée, durée 0,8 s. Deux couches décalées.
const F_ANNEAUX = /* glsl */`
vec2 gAnneauCouche( vec2 p, float t, float decal ) {
	vec2 g = p / 0.6 + decal;
	vec2 c = floor( g );
	vec2 f = g - c;
	float h = gHash21( c + decal * 13.0 );
	vec2 centre = vec2( 0.35 ) + 0.3 * vec2( h, gHash21( c + vec2( 3.7, 1.3 ) ) );
	float ph = fract( t / 0.8 + h * 5.17 );
	vec2 d = f - centre;
	float r = length( d );
	float R = 0.03 + ph * 0.22;
	float sig = 0.035;
	float x = ( r - R ) / sig;
	float amp = 0.012 * ( 1.0 - ph ) * ( 1.0 - ph ) * step( 0.3, gHash21( c + vec2( 11.1, 5.9 ) ) );
	float dhdr = amp * exp( - x * x ) * ( 1.0 - 2.0 * x * x ) / sig;
	return ( d / max( r, 1e-4 ) ) * dhdr;
}
vec2 gAnneaux( vec2 p, float t ) {
	return gAnneauCouche( p, t, 0.0 ) + gAnneauCouche( p, t + 0.37, 0.5 );
}
`;

// Gravure : déclarations et fonctions de hachures.
// GLSL_BRUIT (protégé contre la double inclusion) fournit uBruit2D pour l'irrégularité du burin.
const F_GRAVURE_PARS = GLSL_BRUIT + /* glsl */`
uniform float uFlash;
uniform float uQualite;
uniform vec2 uResolution;
uniform float uGravureEchelle;
uniform float uGravure;
uniform float uGravDensite;
// une ligne : u entier = axe de la ligne ; w = part de la période couverte ; aa = demi-largeur d'AA (période)
float gTrait( float u, float w, float aa ) {
	float d = abs( fract( u + 0.5 ) - 0.5 ) * 2.0;
	return 1.0 - smoothstep( w - aa, w + aa, d );
}
// Le long d'une ligne : longs traits de burin (12 à 26 périodes), coupés et effilés aux deux bouts.
// idx : indice de la ligne ; v : abscisse le long de la ligne, en périodes ; lon : part tracée de
// chaque cellule ; gv : périodes par pixel le long de la ligne (les coupures s'effacent avant de
// devenir assez petites pour scintiller).
float gEffile( float idx, float v, float lon, float gv ) {
	float h = gHash21( vec2( idx, 7.13 ) );
	float fr = 1.0 / ( 12.0 + 14.0 * h );
	float s = v * fr + h * 31.7;
	float c = floor( s );
	float f = s - c;
	float l = lon * ( 0.86 + 0.18 * gHash21( vec2( idx * 1.37, c ) ) );
	float e = smoothstep( 0.0, 0.07, f ) * ( 1.0 - smoothstep( l - 0.07, l, f ) );
	return mix( 1.0, e, smoothstep( 40.0, 90.0, 1.0 / ( fr * gv ) ) );
}
// Une famille de hachures. Base 7 lignes/m ; densité adaptative par octaves (×2) avec fondu,
// pour garder un espacement écran entre esp et 2·esp px ; AA analytique (sans fwidth sur u,
// qui saute aux changements d'octave) ; filet anti-moiré vers la couverture moyenne.
// ph : déphasage lent (en périodes de base) qui fait onduler les traits comme sous le burin.
float gFamille( vec2 q, vec2 dqx, vec2 dqy, vec2 d, float w, float esp, float ph ) {
	if ( w <= 0.0 ) return 0.0;
	float g = max( length( vec2( dot( dqx, d ), dot( dqy, d ) ) ) * 7.0, 1e-7 );
	float niv = clamp( log2( 1.0 / ( g * esp ) ), -10.0, 6.0 );
	float n = floor( niv );
	float t = smoothstep( 0.45, 1.0, niv - n );
	float k = exp2( n );
	float u = ( dot( q, d ) * 7.0 + ph ) * k;
	float gk = g * k;
	// coupures : plus fréquentes dans les tons clairs, presque absentes dans les tons sombres
	vec2 dp = vec2( - d.y, d.x );
	float v = dot( q, dp ) * 7.0 * k;                                                  // en périodes
	float gv = max( length( vec2( dot( dqx, dp ), dot( dqy, dp ) ) ) * 7.0 * k, 1e-7 );
	float lon = mix( 0.72, 0.99, clamp( w * 2.2, 0.0, 1.0 ) );
	float a = gTrait( u, w * gEffile( floor( u + 0.5 ), v, lon, gv ), gk * 0.9 );
	float b = gTrait( u * 2.0, w * gEffile( floor( u * 2.0 + 0.5 ), v * 2.0, lon, gv * 2.0 ), gk * 1.8 );
	float c = mix( a, b, t );
	float espEff = 1.0 / ( gk * mix( 1.0, 2.0, t ) );
	return mix( min( w, 1.0 ) * mix( 0.85, 1.0, lon ), c, smoothstep( 2.5, 5.0, espEff ) );
}
// Trois familles sur un plan de projection : 35°, −55°, 0°.
// Une seule lecture de bruit (textureGrad : valide hors contrôle uniforme) donne l'ondulation
// des traits (R) et le renflement de leur épaisseur (A), ancrés au monde, donc stables.
float gPlan( vec2 q, vec2 dqx, vec2 dqy, float w1, float w2, float w3, float esp ) {
	vec4 bz = textureGrad( uBruit2D, q * 0.13, dqx * 0.13, dqy * 0.13 );
	float ph = ( bz.r - 0.5 ) * 0.9;
	float sw = mix( 0.82, 1.18, bz.a );
	float c = gFamille( q, dqx, dqy, vec2( -0.5735764, 0.8191520 ), w1 * sw, esp, ph );
	c = max( c, gFamille( q, dqx, dqy, vec2( 0.8191520, 0.5735764 ), w2 * sw, esp, 0.31 - ph * 0.7 ) );
	c = max( c, gFamille( q, dqx, dqy, vec2( 0.0, 1.0 ), w3 * sw, esp, 0.57 + ph * 0.5 ) );
	return c;
}
`;

const F_GRAVURE_DEBUT = /* glsl */`
	float gGravLoc = 1.0;   // part locale de la gravure (le panneau la coupe sous l'or)
`;

// Inséré juste avant <opaque_fragment> : outgoingLight est connu, le brouillard vient après.
const F_GRAVURE = /* glsl */`
	{
		vec3 gDpx = dFdx( vGPosMonde );
		vec3 gDpy = dFdy( vGPosMonde );
		float gG = clamp( uGravure * gGravLoc, 0.0, 1.0 );
		if ( gG > 0.001 ) {
			// ton perçu
			float gLum = dot( outgoingLight, vec3( 0.2126, 0.7152, 0.0722 ) );
			float gL = pow( clamp( gLum, 0.0, 1.0 ), 1.0 / 2.2 );
			float gLh = clamp( gL + uFlash * 0.3, 0.0, 1.0 );    // pendant un flash, les seuils baissent
			float w1 = clamp( ( 0.78 - gLh ) * 0.9, 0.0, 0.92 );
			float w2 = clamp( ( 0.48 - gLh ) * 1.0, 0.0, 0.92 );
			float w3 = clamp( ( 0.24 - gLh ) * 1.3, 0.0, 0.92 );
			float gAplat = 1.0 - smoothstep( 0.02, 0.06, gLh );
			// espacement écran entre esp et 2·esp px physiques (8 à 16 px CSS sur 900 px de haut,
			// dans la plage 8..20 px de la spec) ; basse : × 2 ; uGravureEchelle > 1 si ça scintille
			float esp = max( 8.0, uResolution.y / 112.5 ) * uGravureEchelle
			          * ( uQualite > 0.5 ? 1.0 : 2.0 ) / max( uGravDensite, 0.05 );
			// poids triplanaires |n|^4
			vec3 nW = normalize( vGNormMonde + vec3( 0.0, 1e-6, 0.0 ) );
			vec3 pw = pow( abs( nW ), vec3( 4.0 ) );
			pw /= ( pw.x + pw.y + pw.z + 1e-5 );
			if ( uQualite < 0.5 ) {   // basse : plan dominant seul
				pw = step( max( pw.yzx, pw.zxy ), pw );
				pw /= max( pw.x + pw.y + pw.z, 1.0 );
			}
			float couv = 0.0;
			if ( pw.x > 0.02 ) couv += pw.x * gPlan( vGPosMonde.zy, gDpx.zy, gDpy.zy, w1, w2, w3, esp );
			if ( pw.y > 0.02 ) couv += pw.y * gPlan( vGPosMonde.xz, gDpx.xz, gDpy.xz, w1, w2, w3, esp );
			if ( pw.z > 0.02 ) couv += pw.z * gPlan( vGPosMonde.xy, gDpx.xy, gDpy.xy, w1, w2, w3, esp );
			// au loin, les traits s'estompent vers leur couverture moyenne (le ton reste juste)
			float moy = 1.0 - ( 1.0 - w1 ) * ( 1.0 - w2 ) * ( 1.0 - w3 );
			couv = mix( couv, moy, smoothstep( 40.0, 70.0, length( vViewPosition ) ) );
			couv = max( couv, gAplat );
			// papier : garde la teinte de la lumière (or, lune, flash)
			vec3 teinte = outgoingLight / max( gLum, 1e-4 );
			teinte = mix( vec3( 1.0 ), teinte, smoothstep( 0.0004, 0.004, gLum ) );
			teinte /= max( 1.0, max( teinte.r, max( teinte.g, teinte.b ) ) / 2.2 );
			vec3 papier = mix( vec3( gL ), teinte * gL, 0.85 );
			papier = mix( papier, vec3( 0.888, 0.871, 0.823 ) * gL * 1.1, clamp( uFlash, 0.0, 1.0 ) * 0.55 );
			papier = mix( papier, outgoingLight, smoothstep( 1.0, 1.8, gLum ) );   // hautes lumières HDR conservées
			vec3 gravee = mix( papier, vec3( 0.0196, 0.0196, 0.0235 ), couv );
			outgoingLight = mix( outgoingLight, gravee, gG );
		}
	}
`;

// ---------------------------------------------------------------------------
// Outils
// ---------------------------------------------------------------------------

function injecter(shader, h) {
  let vs = shader.vertexShader;
  let fs = shader.fragmentShader;
  if (h.vPars) vs = vs.replace('#include <common>', '#include <common>\n' + h.vPars);
  if (h.vApresBegin) vs = vs.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + h.vApresBegin);
  if (h.vMonde) vs = vs.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n' + h.vMonde);
  if (h.fPars) fs = fs.replace('#include <common>', '#include <common>\n' + h.fPars);
  if (h.fDebut) fs = fs.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + h.fDebut);
  if (h.fCouleur) fs = fs.replace('#include <color_fragment>', '#include <color_fragment>\n' + h.fCouleur);
  if (h.fRugosite) fs = fs.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + h.fRugosite);
  if (h.fMetal) fs = fs.replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + h.fMetal);
  if (h.fAvantNormale) fs = fs.replace('#include <normal_fragment_maps>', h.fAvantNormale + '\n#include <normal_fragment_maps>');
  if (h.fNormale) fs = fs.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + h.fNormale);
  if (h.fEmissif) fs = fs.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + h.fEmissif);
  if (h.fSortie) {
    const tok = fs.includes('#include <opaque_fragment>') ? '#include <opaque_fragment>' : '#include <output_fragment>';
    fs = fs.replace(tok, h.fSortie + '\n' + tok);
  }
  shader.vertexShader = vs;
  shader.fragmentShader = fs;
}

// Réglages standard transmis tels quels au constructeur three
const CLES_BASE = ['side', 'transparent', 'opacity', 'alphaTest', 'depthWrite', 'depthTest', 'flatShading',
  'wireframe', 'emissive', 'emissiveIntensity', 'emissiveMap', 'aoMap', 'aoMapIntensity', 'roughnessMap',
  'metalnessMap', 'bumpMap', 'bumpScale', 'alphaMap', 'polygonOffset', 'polygonOffsetFactor',
  'polygonOffsetUnits', 'fog', 'name', 'shadowSide', 'toneMapped', 'visible', 'envMap', 'lightMap',
  'lightMapIntensity', 'displacementMap', 'displacementScale', 'displacementBias'];

function paramsBase(opts) {
  const p = {};
  for (const k of CLES_BASE) if (opts[k] !== undefined && opts[k] !== null) p[k] = opts[k];
  if (opts.normalScale !== undefined) {
    p.normalScale = typeof opts.normalScale === 'number'
      ? new THREE.Vector2(opts.normalScale, opts.normalScale) : opts.normalScale;
  }
  return p;
}

const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

// onBeforeCompile commun : branche les uniforms, injecte, puis l'extension éventuelle du chapitre
function brancher(mat, cleBase, chunks, opts) {
  const cle = cleBase + (opts && opts.cle ? '|' + opts.cle : '');
  mat.onBeforeCompile = function (shader, renderer) {
    Object.assign(shader.uniforms, mat.uniforms);
    injecter(shader, chunks);
    if (opts && typeof opts.etendre === 'function') opts.etendre(shader, renderer);
  };
  mat.customProgramCacheKey = () => cle;
}

// Surcharge de clone() : refait le matériau par sa fabrique, recopie les réglages et les valeurs
function finaliser(mat, fabrique, opts, nom, drapeaux = {}) {
  mat.userData.fabrique = nom;
  Object.assign(mat.userData, drapeaux);
  mat.clone = function () {
    const c = fabrique(opts);
    const defs = c.defines ? Object.assign({}, c.defines) : undefined;
    const uni = c.uniforms;
    const garde = {
      onBeforeCompile: c.onBeforeCompile, customProgramCacheKey: c.customProgramCacheKey,
      onBeforeRender: c.onBeforeRender, defaultAttributeValues: c.defaultAttributeValues, clone: c.clone,
    };
    if (this.isShaderMaterial) THREE.Material.prototype.copy.call(c, this);
    else c.copy(this);
    if (defs) c.defines = defs;
    c.uniforms = uni;
    for (const k in garde) if (garde[k] !== undefined) c[k] = garde[k];
    if (this.uniforms && uni) {
      for (const k in uni) {
        const src = this.uniforms[k];
        if (!src || src === U[k] || uni[k] === U[k]) continue;
        const v = src.value;
        uni[k].value = (v && typeof v.clone === 'function' && !v.isTexture) ? v.clone() : v;
      }
    }
    return c;
  };
  return mat;
}

// Textures de repli 1×1
let texBlanche = null, texNoire = null;
function blanche() {
  if (!texBlanche) {
    texBlanche = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    texBlanche.needsUpdate = true;
  }
  return texBlanche;
}
function noire() {
  if (!texNoire) {
    texNoire = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    texNoire.needsUpdate = true;
  }
  return texNoire;
}

// Un champ de distance doit être filtré linéairement (sauf flottant 32 bits, non filtrable partout)
function preparerSdf(tex) {
  if (!tex || !tex.isTexture) return;
  if (tex.type === THREE.FloatType) return;
  const sansMips = !tex.generateMipmaps && !(tex.mipmaps && tex.mipmaps.length);
  const mipFiltre = tex.minFilter !== THREE.LinearFilter && tex.minFilter !== THREE.NearestFilter;
  let change = false;
  if (tex.magFilter !== THREE.LinearFilter) { tex.magFilter = THREE.LinearFilter; change = true; }
  if (tex.minFilter === THREE.NearestFilter || tex.minFilter === THREE.NearestMipmapNearestFilter || (sansMips && mipFiltre)) {
    tex.minFilter = THREE.LinearFilter;   // un filtre mipmap sans mipmaps rendrait la texture incomplète (noire)
    change = true;
  }
  if (change) tex.needsUpdate = true;
}

// Attribut ao constant (1) ajouté aux géométries qui n'en ont pas (pierre)
function assurerAo(geometry) {
  if (!geometry || !geometry.isBufferGeometry || !geometry.attributes || geometry.attributes.ao) return;
  const pos = geometry.attributes.position;
  if (!pos) return;
  const a = new Float32Array(pos.count);
  a.fill(1);
  geometry.setAttribute('ao', new THREE.BufferAttribute(a, 1));
}

// ---------------------------------------------------------------------------
// Env map de joaillier (PMREM 256), générée une seule fois
// ---------------------------------------------------------------------------
let envCache = null;

export function envJoaillier(renderer) {
  if (envCache) return envCache;
  if (!renderer) return null;
  const scene = new THREE.Scene();
  const jetables = [];
  const ajouter = (geo, hex, intensite, pos, side = THREE.DoubleSide, viser = true) => {
    const couleur = new THREE.Color(hex).multiplyScalar(intensite);
    const m = new THREE.MeshBasicMaterial({ color: couleur, side, toneMapped: false, fog: false });
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(pos[0], pos[1], pos[2]);
    if (viser) mesh.lookAt(0, 0, 0);
    scene.add(mesh);
    jetables.push(geo, m);
    return mesh;
  };
  try {
    ajouter(new THREE.SphereGeometry(20, 48, 24), '#0B0D10', 1, [0, 0, 0], THREE.BackSide, false);
    ajouter(new THREE.PlaneGeometry(12, 0.8), '#FFF3E0', 6, [0, 8, -6]);        // bande clé
    ajouter(new THREE.PlaneGeometry(0.6, 10), '#DDE6F0', 3, [-9, 2, 0]);        // bande verticale froide
    ajouter(new THREE.PlaneGeometry(0.5, 10), '#FFE2B0', 2.5, [9, 2, 2]);       // bande de bord chaude
    ajouter(new THREE.PlaneGeometry(10, 0.4), '#FFB21E', 0.8, [0, -3, -8]);     // bande or basse
    const disque = ajouter(new THREE.CircleGeometry(6, 48), '#E8E4DC', 0.15, [0, -6, 0], THREE.DoubleSide, false);
    disque.rotation.x = -Math.PI / 2;                                          // disque de rebond

    const pmrem = new THREE.PMREMGenerator(renderer);
    const rt = pmrem.fromScene(scene, 0, 0.1, 100);
    pmrem.dispose();
    rt.texture.name = 'envJoaillier';
    envCache = rt.texture;
  } catch (e) {
    console.warn('[materiaux] env map joaillier impossible :', e);
    envCache = null;
  } finally {
    for (const o of jetables) o.dispose();
  }
  return envCache;
}

// ---------------------------------------------------------------------------
// Env map du studio blanc (SPEC_V3 §1.1) : RoomEnvironment de three, PMREM (flou 0,04).
// Programmes transitoires : le PMREM et les matériaux de la salle sont libérés avant la 1re image comptée.
// r160 : RoomEnvironment reçoit le renderer pour régler ses lumières en unités physiques
// (sans lui, la salle est éclairée en unités « legacy » et paraît sombre).
// ---------------------------------------------------------------------------
let envStudioCache = null;

export function envStudio(renderer) {
  if (envStudioCache) return envStudioCache;
  if (!renderer) return null;
  let salle = null;
  try {
    const pm = new THREE.PMREMGenerator(renderer);
    salle = new RoomEnvironment(renderer);
    const tex = pm.fromScene(salle, 0.04).texture;
    pm.dispose();
    tex.name = 'envStudio';
    envStudioCache = tex;
  } catch (e) {
    console.warn('[materiaux] env map du studio impossible :', e);
    envStudioCache = null;
  } finally {
    if (salle) {
      salle.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) o.material.dispose();
      });
    }
  }
  return envStudioCache;
}

// ---------------------------------------------------------------------------
// gravure(opts) — MeshStandardMaterial gravé (6.7.5)
// ---------------------------------------------------------------------------
function uniformsGravure(opts) {
  return {
    uGravure: { value: num(opts.gravure, 1) },
    uGravDensite: { value: num(opts.densite, 1) },
    uFlash: U.uFlash,
    uQualite: U.uQualite,
    uResolution: U.uResolution,
    uGravureEchelle: U.uGravureEchelle,
    uBruit2D: U.uBruit2D,
    uBruit3D: U.uBruit3D,
  };
}

const CHUNKS_GRAVURE = {
  vPars: V_PARS,
  vMonde: V_MONDE,
  fPars: F_COMMUN + F_GRAVURE_PARS,
  fDebut: F_GRAVURE_DEBUT,
  fSortie: F_GRAVURE,
};

// Coucher de soleil (retour de Paul, 23/11 : « trop sombre ») : les pierres très sombres remontent vers
// une pierre chaude moyenne ; le noir et or reste lisible, sans le côté ténébreux. Les teintes claires
// (au-dessus de 0,25 de luminance sRGB) ne bougent pas.
const PIERRE_JOUR = new THREE.Color('#82818A');   // gris pierre neutre : sous la lumière chaude, pas de brun boueux
export function pierreJour(hex, k = 0.32) {
  const c = new THREE.Color(hex);
  const l = c.getHSL({ h: 0, s: 0, l: 0 }).l;
  if (l >= 0.25) return c;
  return c.lerp(PIERRE_JOUR, k * (1 - l / 0.25));
}

export function gravure(opts = {}) {
  const mat = new THREE.MeshStandardMaterial(Object.assign(paramsBase(opts), {
    color: pierreJour(opts.couleur || PALETTE.ardoise),
    roughness: num(opts.rugosite, 0.9),
    metalness: num(opts.metal, 0),
    map: opts.map || null,
    normalMap: opts.normalMap || null,
    vertexColors: !!opts.vertexColors,
    envMapIntensity: num(opts.envMapIntensity, 0.25),
  }));
  mat.uniforms = uniformsGravure(opts);
  brancher(mat, 'mat-gravure-v1', CHUNKS_GRAVURE, opts);
  return finaliser(mat, gravure, opts, 'gravure', { gravure: true });
}

// ajouterGravure(mat, { gravure = 1, densite = 1, cle }) — extra : greffe la gravure sur un
// MeshStandard/PhysicalMaterial maison d'un chapitre (son onBeforeCompile éventuel est conservé
// et exécuté d'abord). `cle` : chaîne constante propre au chapitre (6.6.5, règle 5).
export function ajouterGravure(mat, opts = {}) {
  if (!mat || !mat.isMeshStandardMaterial) return mat;   // Physical hérite de Standard
  const avant = mat.onBeforeCompile;
  const defautObc = THREE.Material.prototype.onBeforeCompile;
  mat.uniforms = Object.assign(mat.uniforms || {}, uniformsGravure(opts));
  const cle = 'mat-gravure-ext|' + (opts.cle ? String(opts.cle) : 'defaut');
  mat.onBeforeCompile = function (shader, renderer) {
    if (typeof avant === 'function' && avant !== defautObc) avant.call(this, shader, renderer);
    Object.assign(shader.uniforms, mat.uniforms);
    injecter(shader, CHUNKS_GRAVURE);
  };
  mat.customProgramCacheKey = () => cle;
  mat.userData.gravure = true;
  return mat;
}

// ---------------------------------------------------------------------------
// pierre(opts) — gravure + bruit triplanaire, relief à deux échelles, cavités, flaques
// ---------------------------------------------------------------------------
const P_VPARS = /* glsl */`
attribute float ao;
varying float vGAo;
`;
const P_VAPRES = /* glsl */`
	vGAo = ao;
`;
const P_FPARS = GLSL_BRUIT + /* glsl */`
uniform float uTemps;
uniform float uPluie;
uniform float uFlaques;
uniform float uRelief;
uniform float uAoForce;
uniform float uEchelleBruit;
varying float vGAo;
` + F_ANNEAUX;

const P_COULEUR = /* glsl */`
	vec3 gNw = normalize( vGNormMonde + vec3( 0.0, 1e-6, 0.0 ) );
	vec3 gTw = pow( abs( gNw ), vec3( 4.0 ) );
	gTw /= ( gTw.x + gTw.y + gTw.z + 1e-5 );
	vec3 gP1 = vGPosMonde * ( 0.35 * uEchelleBruit );
	vec3 gP2 = vGPosMonde * ( 2.5 * uEchelleBruit );
	vec4 gB1 = texture( uBruit2D, gP1.zy ) * gTw.x + texture( uBruit2D, gP1.xz ) * gTw.y + texture( uBruit2D, gP1.xy ) * gTw.z;
	vec4 gB2 = texture( uBruit2D, gP2.zy ) * gTw.x + texture( uBruit2D, gP2.xz ) * gTw.y + texture( uBruit2D, gP2.xy ) * gTw.z;
	float gFbm = gB1.r * 0.6 + gB2.r * 0.4;
	diffuseColor.rgb *= 0.75 + 0.5 * gFbm;
	diffuseColor.rgb *= mix( 1.0 - 0.55 * uAoForce, 1.0, clamp( vGAo, 0.0, 1.0 ) );
	float gFlaque = uFlaques * smoothstep( 0.92, 0.955, gNw.y ) * ( 1.0 - smoothstep( 0.29, 0.35, gB1.r ) );
	diffuseColor.rgb *= mix( 1.0, 0.6, gFlaque );
`;
const P_RUGOSITE = /* glsl */`
	roughnessFactor = mix( roughnessFactor, 0.08, gFlaque );
`;
const P_NORMALE = /* glsl */`
	{
		// relief tiré de la pente du bruit (0,35/m et 2,5/m), en mètres
		float gH = ( ( gB1.r - 0.5 ) * 0.18 + ( gB2.r - 0.5 ) * 0.03 - gB2.a * 0.015 ) * uRelief;
		vec2 gDH = vec2( dFdx( gH ), dFdy( gH ) );
		float gPx = length( fwidth( vGPosMonde.xz ) );
		normal = gPerturbe( - vViewPosition, normal, gDH * ( 1.0 - gFlaque ), faceDirection );
		if ( gFlaque > 0.001 ) {
			vec2 gS = gAnneaux( vGPosMonde.xz, uTemps ) * uPluie * ( 1.0 - smoothstep( 0.01, 0.03, gPx ) );
			vec3 gNf = normalize( vec3( - gS.x, 1.0, - gS.y ) );
			vec3 gNfv = normalize( ( viewMatrix * vec4( gNf, 0.0 ) ).xyz );
			normal = normalize( mix( normal, gNfv, gFlaque ) );
		}
	}
`;

const CHUNKS_PIERRE = {
  vPars: V_PARS + P_VPARS,
  vMonde: V_MONDE + P_VAPRES,
  fPars: F_COMMUN + F_GRAVURE_PARS + P_FPARS,
  fDebut: F_GRAVURE_DEBUT,
  fCouleur: P_COULEUR,
  fRugosite: P_RUGOSITE,
  fNormale: P_NORMALE,
  fSortie: F_GRAVURE,
};

export function pierre(opts = {}) {
  const mat = new THREE.MeshStandardMaterial(Object.assign(paramsBase(opts), {
    color: pierreJour(opts.couleur || PALETTE.ardoise),
    roughness: num(opts.rugosite, 0.9),
    metalness: num(opts.metal, 0),
    map: opts.map || null,
    normalMap: opts.normalMap || null,
    vertexColors: !!opts.vertexColors,
    envMapIntensity: num(opts.envMapIntensity, 0.25),
  }));
  mat.uniforms = Object.assign(uniformsGravure(opts), {
    uFlaques: { value: opts.flaques ? 1 : 0 },
    uRelief: { value: num(opts.relief, 1) },
    uAoForce: { value: opts.ao === false ? 0 : num(opts.ao, 1) },
    uEchelleBruit: { value: num(opts.echelleBruit, 1) },
    uTemps: U.uTemps,
    uPluie: U.uPluie,
    uBruit2D: U.uBruit2D,
    uBruit3D: U.uBruit3D,
  });
  // attribut ao facultatif : valeur 1 si la géométrie n'en a pas (double sécurité)
  mat.defaultAttributeValues = Object.assign({}, mat.defaultAttributeValues, { ao: [1] });
  mat.onBeforeRender = function (renderer, scene, camera, geometry) { assurerAo(geometry); };
  brancher(mat, 'mat-pierre-v1', CHUNKS_PIERRE, opts);
  return finaliser(mat, pierre, opts, 'pierre', { gravure: true });
}

// ---------------------------------------------------------------------------
// orEnFusion(opts) — ShaderMaterial (brouillard activé)
// opts : { remplissage: 'centre'|'bas'|'u' (ou 0|1|2), demiLongueur = 1, centre = 0,
//          uRemplissage = 0, chaleur = 1, side }
// Mode 0 : |x − centre| / demiLongueur ; mode 1 : de bas en haut sur y (hauteur 2·demiLongueur
// centrée sur `centre`) ; mode 2 : attribut aU (0..1), longueur totale 2·demiLongueur.
// ---------------------------------------------------------------------------
const OR_VERT = /* glsl */`
#include <common>
#include <fog_pars_vertex>
#include <clipping_planes_pars_vertex>
attribute float aU;
varying vec3 vOrLocal;
varying vec3 vOrNormL;
varying vec3 vOrNormV;
varying vec3 vOrVue;
varying float vOrU;
void main() {
	vOrLocal = position;
	vOrNormL = normal;
	vOrU = aU;
	vec3 objectNormal = normal;
	#ifdef FLIP_SIDED
		objectNormal = - objectNormal;
	#endif
	vec4 mvPosition = vec4( position, 1.0 );
	#ifdef USE_INSTANCING
		mvPosition = instanceMatrix * mvPosition;
		objectNormal = mat3( instanceMatrix ) * objectNormal;
	#endif
	mvPosition = modelViewMatrix * mvPosition;
	vOrNormV = normalize( normalMatrix * objectNormal + vec3( 0.0, 0.0, 1e-6 ) );
	vOrVue = - mvPosition.xyz;
	gl_Position = projectionMatrix * mvPosition;
	#include <clipping_planes_vertex>
	#include <fog_vertex>
}
`;

const OR_FRAG = /* glsl */`
#include <common>
#include <fog_pars_fragment>
#include <clipping_planes_pars_fragment>
` + GLSL_BRUIT + /* glsl */`
uniform float uTemps;
uniform float uFlash;
uniform vec3 uFlashCouleur;
uniform vec3 uLuneDir;
uniform vec3 uLuneCouleur;
uniform float uRemplissage;
uniform float uModeRemplissage;
uniform float uDemiLongueur;
uniform float uCentre;
uniform float uChaleur;
uniform vec3 uOrFusion;
uniform vec3 uOrBlanc;
uniform vec3 uOrBrule;
uniform vec3 uCroute;
uniform vec3 uTeinte;
varying vec3 vOrLocal;
varying vec3 vOrNormL;
varying vec3 vOrNormV;
varying vec3 vOrVue;
varying float vOrU;
void main() {
	#include <clipping_planes_fragment>
	float dl = max( uDemiLongueur, 1e-4 );
	float s;
	float ech;
	if ( uModeRemplissage < 0.5 ) { s = abs( vOrLocal.x - uCentre ) / dl; ech = dl; }
	else if ( uModeRemplissage < 1.5 ) { s = ( vOrLocal.y - ( uCentre - dl ) ) / ( 2.0 * dl ); ech = 2.0 * dl; }
	else { s = vOrU; ech = 2.0 * dl; }
	float r = clamp( uRemplissage, 0.0, 1.0 );
	float enCours = step( r, 0.999 );
	// distance au front en mètres (> 0 : rempli), front légèrement irrégulier
	float nf = b3( vOrLocal * 1.7 + vec3( 0.0, uTemps * 0.05, 0.0 ) );
	float dm = ( r - s ) * ech + ( nf - 0.5 ) * 0.03 * enCours;
	dm = mix( max( dm, 1.0 ), dm, enCours );
	float aa = fwidth( dm ) + 1e-4;
	float rempli = smoothstep( - aa, aa, dm ) * step( 0.0005, r );

	vec3 N = normalize( vOrNormV + vec3( 0.0, 0.0, 1e-6 ) );
	#ifdef DOUBLE_SIDED
		N *= gl_FrontFacing ? 1.0 : -1.0;
	#endif
	vec3 V = normalize( vOrVue );
	float fres = pow( 1.0 - clamp( dot( N, V ), 0.0, 1.0 ), 3.0 );
	vec3 Lv = normalize( ( viewMatrix * vec4( uLuneDir, 0.0 ) ).xyz );

	// or en fusion : coulée qui défile, croûte, fissures lumineuses
	float coul = fbm3( vOrLocal * 1.6 + vec3( 0.0, - uTemps * 0.22, uTemps * 0.06 ) );
	float coulee = smoothstep( 0.3, 0.85, coul );
	vec3 chaud = mix( uOrFusion * 3.0, uOrBlanc * 5.0, coulee * coulee ) * uChaleur;
	float fb = fbm3( vOrLocal * 1.15 + vec3( 3.1, - uTemps * 0.035, 1.7 ) );
	float seuil = 0.55 - ( 1.0 - clamp( uChaleur, 0.0, 1.0 ) ) * 0.35;
	float croute = smoothstep( seuil, seuil + 0.15, fb ) * smoothstep( 0.05, 0.6, dm );
	float bord = 1.0 - smoothstep( 0.0, 0.035, abs( fb - ( seuil + 0.06 ) ) );
	vec3 tw = poidsTriplanaires( normalize( vOrNormL + vec3( 1e-5 ) ), 4.0 );
	vec3 q = vOrLocal * 1.4;
	float aretes = texture( uBruit2D, q.zy ).b * tw.x + texture( uBruit2D, q.xz ).b * tw.y + texture( uBruit2D, q.xy ).b * tw.z;
	float fissure = max( bord, 1.0 - smoothstep( 0.02, 0.07, aretes ) ) * croute;
	vec3 colR = mix( chaud, uOrBrule * 0.4, croute );
	colR += uOrFusion * ( 3.5 * fissure * uChaleur );
	// bande incandescente de 0,05 m sur le front
	float bande = exp( - pow( max( dm, 0.0 ) / 0.05, 2.0 ) ) * enCours;
	colR = mix( colR, uOrBlanc * 6.0, bande );
	colR += uOrBlanc * ( fres * 0.8 );

	// zone non remplie : croûte noire, liseré de lune, reflet du flash
	vec3 Rv = reflect( - V, N );
	float spec = pow( max( dot( Rv, Lv ), 0.0 ), 48.0 );
	vec3 colV = uCroute + uLuneCouleur * ( fres * 0.1 + spec * 0.18 ) + uFlashCouleur * ( fres * uFlash * 0.35 );

	gl_FragColor = vec4( mix( colV, colR, rempli ) * uTeinte, 1.0 );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
}
`;

function modeRemplissage(v) {
  if (typeof v === 'number') return Math.max(0, Math.min(2, Math.round(v)));
  const s = String(v || 'centre').toLowerCase();
  if (s === 'bas' || s === 'haut' || s === 'y' || s === 'vertical') return 1;
  if (s === 'u' || s === 'abscisse' || s === 'au' || s === 'trait' || s === 'longueur') return 2;
  return 0;
}

export function orEnFusion(opts = {}) {
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    uRemplissage: { value: num(opts.uRemplissage, num(opts.valeur, 0)) },
    uModeRemplissage: { value: modeRemplissage(opts.remplissage !== undefined ? opts.remplissage : opts.mode) },
    uDemiLongueur: { value: num(opts.demiLongueur, 1) },
    uCentre: { value: num(opts.centre, 0) },
    uChaleur: { value: num(opts.chaleur, 1) },
    uOrFusion: { value: new THREE.Color(PALETTE.orFusion) },
    uOrBlanc: { value: new THREE.Color(PALETTE.orBlanc) },
    uOrBrule: { value: new THREE.Color(PALETTE.orBrule) },
    uCroute: { value: new THREE.Color('#0A0908') },
    uTeinte: { value: new THREE.Color(1, 1, 1) },
  }]);
  Object.assign(uniforms, {
    uTemps: U.uTemps, uFlash: U.uFlash, uFlashCouleur: U.uFlashCouleur, uLuneDir: U.uLuneDir,
    uLuneCouleur: U.uLuneCouleur, uBruit2D: U.uBruit2D, uBruit3D: U.uBruit3D,
  });
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: OR_VERT,
    fragmentShader: OR_FRAG,
    fog: true,
    side: opts.side !== undefined ? opts.side : THREE.FrontSide,
  });
  mat.defaultAttributeValues = Object.assign({}, mat.defaultAttributeValues, { aU: [0] });
  mat.customProgramCacheKey = () => 'mat-or-fusion-v1';
  // `color` = teinte multiplicative (les reflets géométriques l'assombrissent)
  Object.defineProperty(mat, 'color', { get: () => uniforms.uTeinte.value, configurable: true });
  return finaliser(mat, orEnFusion, opts, 'orEnFusion', { gravure: false, or: true });
}

// ---------------------------------------------------------------------------
// orPoli(opts) — MeshPhysicalMaterial, micro-rayures, clearcoat, embrasement optionnel
// ---------------------------------------------------------------------------
let texRayures = null;
function rayures() {
  if (texRayures || typeof document === 'undefined') return texRayures;
  const T = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = T;
  const g = c.getContext('2d');
  if (!g) return null;
  // base : 0,8 (la rugosité du matériau est compensée pour viser 0,22 en moyenne)
  g.fillStyle = 'rgb(204,204,204)';
  g.fillRect(0, 0, T, T);
  const rng = mulberry32(1307);
  // voiles très doux (usure)
  for (let i = 0; i < 40; i++) {
    const x = rng() * T, y = rng() * T, r = 60 + rng() * 220;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    const clair = rng() > 0.5;
    gr.addColorStop(0, clair ? 'rgba(255,255,255,0.05)' : 'rgba(150,150,150,0.05)');
    gr.addColorStop(1, 'rgba(204,204,204,0)');
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // 900 traits de 0,5 px, alpha 0,04 à 0,12, ±20° de l'horizontale, tuilables
  g.lineWidth = 0.5;
  g.lineCap = 'round';
  for (let i = 0; i < 900; i++) {
    const a = (rng() * 2 - 1) * 20 * Math.PI / 180;
    const L = 30 + rng() * 260;
    const x = rng() * T, y = rng() * T;
    const x2 = x + Math.cos(a) * L, y2 = y + Math.sin(a) * L;
    g.strokeStyle = 'rgba(255,255,255,' + (0.04 + rng() * 0.08).toFixed(3) + ')';
    for (const dx of [-T, 0, T]) {
      for (const dy of [-T, 0, T]) {
        if (Math.max(x, x2) + dx < 0 || Math.min(x, x2) + dx > T) continue;
        if (Math.max(y, y2) + dy < 0 || Math.min(y, y2) + dy > T) continue;
        g.beginPath();
        g.moveTo(x + dx, y + dy);
        g.lineTo(x2 + dx, y2 + dy);
        g.stroke();
      }
    }
  }
  texRayures = new THREE.CanvasTexture(c);
  texRayures.wrapS = texRayures.wrapT = THREE.RepeatWrapping;
  texRayures.anisotropy = 8;
  texRayures.name = 'rayuresOr';
  return texRayures;
}

const OR_POLI_CHUNKS = {
  fPars: /* glsl */`
uniform float uEmbrase;
uniform vec3 uEmbraseCouleur;
`,
  fEmissif: /* glsl */`
	totalEmissiveRadiance += uEmbraseCouleur * ( 3.0 * uEmbrase );
`,
};

// Clones des micro-rayures mis en cache par répétition : un seul clone par valeur, partagé
// par tous les orPoli (spec 7.3 : textures générées partagées et mises en cache par clé).
// Texture.copy (r160) incrémente la version de la Source commune : on la restaure pour que
// la création d'un clone ne force pas un nouvel envoi du canvas 1 024² déjà sur le GPU.
// dispose() est neutralisé sur ces clones : un chapitre qui les libère ne casse pas les autres.
const rayuresParRep = new Map();
function rayuresRepetees(rep) {
  let t = rayuresParRep.get(rep);
  if (t) return t;
  const base = rayures();
  if (!base) return null;
  const src = base.source;
  const versionSrc = src && typeof src.version === 'number' ? src.version : null;
  t = base.clone();   // partage l'image (même Source), répétition propre
  if (versionSrc !== null && t.source === src) src.version = versionSrc;
  t.repeat.set(rep, rep);
  t.name = 'rayuresOr-x' + rep;
  t.userData.partagee = true;
  t.dispose = function () { /* texture partagée : jamais libérée par un chapitre */ };
  rayuresParRep.set(rep, t);
  return t;
}

export function orPoli(opts = {}) {
  let rugo = null;
  try { rugo = rayuresRepetees(num(opts.repetition, 3)); } catch (e) { rugo = null; }
  const mat = new THREE.MeshPhysicalMaterial(Object.assign(paramsBase(opts), {
    color: new THREE.Color(opts.couleur || PALETTE.orPoli),
    metalness: 1,
    roughness: num(opts.rugosite, 0.22) / (rugo ? 0.8 : 1),
    roughnessMap: rugo,
    clearcoat: num(opts.clearcoat, 0.3),
    clearcoatRoughness: num(opts.clearcoatRugosite, 0.04),
    envMapIntensity: num(opts.envMapIntensity, 1.35),
  }));
  mat.uniforms = {
    uEmbrase: { value: num(opts.embrase, 0) },
    uEmbraseCouleur: { value: new THREE.Color(PALETTE.orFusion) },
  };
  brancher(mat, 'mat-or-poli-v1', OR_POLI_CHUNKS, opts);
  return finaliser(mat, orPoli, opts, 'orPoli', { gravure: false, or: true });
}

// ---------------------------------------------------------------------------
// metalNoirci(opts) — MeshPhysicalMaterial gravé à 0,4
// ---------------------------------------------------------------------------
export function metalNoirci(opts = {}) {
  const mat = new THREE.MeshPhysicalMaterial(Object.assign(paramsBase(opts), {
    color: new THREE.Color(opts.couleur || '#2A2E35'),
    metalness: num(opts.metal, 1),
    roughness: num(opts.rugosite, 0.28),
    clearcoat: num(opts.clearcoat, 0.2),
    clearcoatRoughness: num(opts.clearcoatRugosite, 0.1),
    envMapIntensity: num(opts.envMapIntensity, 1.3),
    map: opts.map || null,
    normalMap: opts.normalMap || null,
    vertexColors: !!opts.vertexColors,
  }));
  mat.uniforms = uniformsGravure(Object.assign({ gravure: 0.4 }, opts));
  brancher(mat, 'mat-metal-noirci-v1', CHUNKS_GRAVURE, opts);
  return finaliser(mat, metalNoirci, opts, 'metalNoirci', { gravure: true });
}

// ---------------------------------------------------------------------------
// acierPoli(opts) — MeshPhysicalMaterial (tranchants, sans gravure)
// ---------------------------------------------------------------------------
export function acierPoli(opts = {}) {
  const mat = new THREE.MeshPhysicalMaterial(Object.assign(paramsBase(opts), {
    color: new THREE.Color(opts.couleur || '#C9CED6'),
    metalness: 1,
    roughness: num(opts.rugosite, 0.12),
    envMapIntensity: num(opts.envMapIntensity, 1.4),
    clearcoat: num(opts.clearcoat, 0),
  }));
  mat.uniforms = {};
  return finaliser(mat, acierPoli, opts, 'acierPoli', { gravure: false });
}

// ---------------------------------------------------------------------------
// encre(opts) — ShaderMaterial : noir #050506 + liserés de Fresnel (lune, flash)
// opts : { lisere = 0.35, lisereCouleur (défaut : U.uLuneCouleur), couleur = '#050506',
//          opacite = 1, transparent, side,
//          glsl: { vertexPars, vertex, fragmentPars, fragment }, uniforms: {...} }
// Points d'extension GLSL : `vertex` après <begin_vertex> (modifier `transformed`),
// `fragment` avant la sortie (modifier `col` / `alpha`, ou `discard`).
// ---------------------------------------------------------------------------
const ENCRE_VERT = /* glsl */`
#include <common>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <fog_pars_vertex>
#include <clipping_planes_pars_vertex>
uniform float uTemps;
varying vec3 vEnNormale;
varying vec3 vEnVue;
varying vec2 vEnUv;
/*ENCRE_VERTEX_PARS*/
void main() {
	vEnUv = uv;
	#include <beginnormal_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <begin_vertex>
	/*ENCRE_VERTEX*/
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <project_vertex>
	#include <clipping_planes_vertex>
	vEnNormale = normalize( transformedNormal + vec3( 0.0, 0.0, 1e-6 ) );
	vEnVue = - mvPosition.xyz;
	#include <fog_vertex>
}
`;

const ENCRE_FRAG = /* glsl */`
#include <common>
#include <fog_pars_fragment>
#include <clipping_planes_pars_fragment>
uniform float uTemps;
uniform vec3 uCouleur;
uniform vec3 uLisereCouleur;
uniform float uLisere;
uniform float uFlash;
uniform vec3 uFlashCouleur;
uniform vec3 uFlashDir;
uniform vec3 uLuneDir;
uniform float uOpacite;
uniform vec3 uTeinte;
varying vec3 vEnNormale;
varying vec3 vEnVue;
varying vec2 vEnUv;
/*ENCRE_FRAGMENT_PARS*/
void main() {
	#include <clipping_planes_fragment>
	vec3 N = normalize( vEnNormale );
	#ifdef DOUBLE_SIDED
		N *= gl_FrontFacing ? 1.0 : -1.0;
	#endif
	vec3 V = normalize( vEnVue );
	float fres = pow( 1.0 - clamp( dot( N, V ), 0.0, 1.0 ), 3.0 );
	// un seul liseré, du côté de la lune
	vec3 Lv = normalize( ( viewMatrix * vec4( uLuneDir, 0.0 ) ).xyz );
	float coteLune = smoothstep( -0.25, 0.55, dot( N, Lv ) );
	vec3 Fv = normalize( ( viewMatrix * vec4( uFlashDir, 0.0 ) ).xyz );
	float coteFlash = 0.35 + 0.65 * smoothstep( -0.3, 0.6, dot( N, Fv ) );
	vec3 col = uCouleur;
	col += uLisereCouleur * ( fres * uLisere * mix( 0.2, 1.0, coteLune ) );
	col += uFlashCouleur * ( fres * clamp( uFlash, 0.0, 1.0 ) * coteFlash );
	float alpha = uOpacite;
	/*ENCRE_FRAGMENT*/
	gl_FragColor = vec4( col * uTeinte, alpha );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
}
`;

export function encre(opts = {}) {
  const g = opts.glsl || {};
  const vs = ENCRE_VERT
    .replace('/*ENCRE_VERTEX_PARS*/', g.vertexPars || '')
    .replace('/*ENCRE_VERTEX*/', g.vertex || '');
  const fs = ENCRE_FRAG
    .replace('/*ENCRE_FRAGMENT_PARS*/', g.fragmentPars || '')
    .replace('/*ENCRE_FRAGMENT*/', g.fragment || '');
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    uCouleur: { value: new THREE.Color(opts.couleur || PALETTE.encre) },
    uLisere: { value: num(opts.lisere, 0.35) },
    uOpacite: { value: num(opts.opacite, 1) },
    uTeinte: { value: new THREE.Color(1, 1, 1) },
  }]);
  Object.assign(uniforms, {
    uTemps: U.uTemps, uFlash: U.uFlash, uFlashCouleur: U.uFlashCouleur, uFlashDir: U.uFlashDir,
    uLuneDir: U.uLuneDir,
    uLisereCouleur: opts.lisereCouleur ? { value: new THREE.Color(opts.lisereCouleur) } : U.uLuneCouleur,
  });
  if (opts.uniforms) Object.assign(uniforms, opts.uniforms);
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: vs,
    fragmentShader: fs,
    fog: opts.fog !== false,
    transparent: !!opts.transparent || num(opts.opacite, 1) < 1,
    side: opts.side !== undefined ? opts.side : THREE.FrontSide,
    alphaTest: num(opts.alphaTest, 0),
    depthWrite: opts.depthWrite !== undefined ? opts.depthWrite : true,
  });
  mat.customProgramCacheKey = () => 'mat-encre-v1' + (opts.cle ? '|' + opts.cle : '');
  Object.defineProperty(mat, 'color', { get: () => uniforms.uTeinte.value, configurable: true });
  return finaliser(mat, encre, opts, 'encre', { gravure: false });
}

// ---------------------------------------------------------------------------
// eauMiroir(opts) — MeshStandardMaterial transparent, anneaux de pluie (plans horizontaux)
// ---------------------------------------------------------------------------
const EAU_CHUNKS = {
  vPars: V_PARS,
  vMonde: V_MONDE,
  fPars: F_COMMUN + GLSL_BRUIT + /* glsl */`
uniform float uTemps;
uniform float uPluie;
uniform float uHoule;
` + F_ANNEAUX,
  fNormale: /* glsl */`
	{
		float gPx = length( fwidth( vGPosMonde.xz ) );
		vec2 gS = gAnneaux( vGPosMonde.xz, uTemps ) * uPluie * ( 1.0 - smoothstep( 0.01, 0.03, gPx ) );
		// houle très douce (pente du fbm)
		vec2 gq = vGPosMonde.xz * 0.045 + vec2( uTemps * 0.006, uTemps * 0.004 );
		float g0 = texture( uBruit2D, gq ).r;
		float gx = texture( uBruit2D, gq + vec2( 1.0 / 512.0, 0.0 ) ).r;
		float gz = texture( uBruit2D, gq + vec2( 0.0, 1.0 / 512.0 ) ).r;
		gS += vec2( gx - g0, gz - g0 ) * ( 6.0 * uHoule );
		vec3 gNw = normalize( vec3( - gS.x, 1.0, - gS.y ) );
		normal = normalize( ( viewMatrix * vec4( gNw, 0.0 ) ).xyz );
	}
`,
  fSortie: /* glsl */`
	{
		// les reflets (clones sous l'eau) ressortent davantage en vue rasante
		float gFr = pow( 1.0 - clamp( dot( normal, normalize( vViewPosition ) ), 0.0, 1.0 ), 4.0 );
		diffuseColor.a *= mix( 1.0, 0.72, gFr );
	}
`,
};

export function eauMiroir(opts = {}) {
  const mat = new THREE.MeshStandardMaterial(Object.assign(paramsBase(opts), {
    color: new THREE.Color(opts.couleur || '#050608'),
    transparent: true,
    opacity: num(opts.opacite, num(opts.opacity, 0.62)),
    roughness: num(opts.rugosite, 0.05),
    metalness: 0,
    envMapIntensity: num(opts.envMapIntensity, 0.6),
  }));
  mat.uniforms = {
    uHoule: { value: num(opts.houle, 1) },
    uTemps: U.uTemps,
    uPluie: U.uPluie,
    uBruit2D: U.uBruit2D,
    uBruit3D: U.uBruit3D,
  };
  brancher(mat, 'mat-eau-miroir-v1', EAU_CHUNKS, opts);
  return finaliser(mat, eauMiroir, opts, 'eauMiroir', { gravure: false });
}

// ---------------------------------------------------------------------------
// couleurOeuvre({ map, rugosite = 0.6 }) — œuvres en couleur, jamais gravées
// ---------------------------------------------------------------------------
export function couleurOeuvre(opts = {}) {
  const mat = new THREE.MeshStandardMaterial(Object.assign(paramsBase(opts), {
    color: new THREE.Color(opts.couleur || '#FFFFFF'),
    map: opts.map || null,
    normalMap: opts.normalMap || null,
    roughness: num(opts.rugosite, 0.6),
    metalness: num(opts.metal, 0),
    envMapIntensity: num(opts.envMapIntensity, 0.6),
  }));
  mat.uniforms = {};
  return finaliser(mat, couleurOeuvre, opts, 'couleurOeuvre', { oeuvre: true, gravure: false });
}

// ---------------------------------------------------------------------------
// panneauGrave(opts) — MeshStandardMaterial : creux SDF, remplissage d'or ou d'argent, gravure
// opts : { sdf, couleurPierre = '#262A31', uRemplissage = 0, zoneOr: [v0, v1] = [0.4, 1],
//          metalRemplissage: 'or'|'argent', profondeur = 0.04, largeur = 2.4, hauteur = 5.0,
//          inverserV = false, gravure = 1, densite = 1, rugosite = 0.88 }
// uRemplissage (0..1) parcourt la zone d'or de v0 à v1.
// ---------------------------------------------------------------------------
const PANNEAU_FPARS = /* glsl */`
uniform sampler2D uSdf;
uniform float uSdfActif;
uniform float uInverserV;
uniform float uRemplissage;
uniform vec2 uZoneOr;
uniform float uProfondeur;
uniform float uHauteurPanneau;
uniform float uLargeurPanneau;
uniform vec3 uCouleurRemplissage;
uniform vec3 uCouleurMenisque;
uniform float uMetalArgent;
uniform float uTemps;
`;

const PANNEAU_DEBUT = /* glsl */`
	vec2 gUvSdf = vec2( vUv.x, mix( vUv.y, 1.0 - vUv.y, uInverserV ) );
	float gSdf = texture( uSdf, gUvSdf ).r * uSdfActif;
	float gCreux = smoothstep( 0.5, 0.58, gSdf );          // 0 en surface, 1 au fond du creux
	float gDedans = smoothstep( 0.495, 0.515, gSdf );
	float gZone = step( uZoneOr.x, vUv.y ) * step( vUv.y, uZoneOr.y );
	float gR = clamp( uRemplissage, 0.0, 1.0 );
	float gActif = step( 0.0005, gR );
	float gEnCours = gActif * ( 1.0 - step( 0.9995, gR ) );
	float gNiv = mix( uZoneOr.x, uZoneOr.y, gR );
	float gOnde = ( 0.0035 * sin( vUv.x * 46.0 + uTemps * 2.7 ) + 0.0025 * sin( vUv.x * 113.0 - uTemps * 4.1 ) ) * gEnCours;
	float gDistM = ( gNiv + gOnde - vUv.y ) * uHauteurPanneau;      // > 0 : sous la surface de l'or (m)
	float gAAm = fwidth( vUv.y ) * uHauteurPanneau + 1e-5;
	float gPlein = smoothstep( - gAAm, gAAm, gDistM ) * gActif;
	float gOr = gDedans * gZone * gPlein;
	float gMenisque = gOr * ( 1.0 - smoothstep( 0.0, 0.04, gDistM ) ) * gEnCours;
	float gBulle = 0.0;
	{
		// petites bulles qui éclatent sur le ménisque
		float bx = vUv.x * 60.0;
		float bc = floor( bx );
		float bh = gHash21( vec2( bc, 3.7 ) );
		float bp = fract( uTemps * ( 0.45 + 0.8 * bh ) + bh * 9.0 );
		vec2 bd = vec2( ( fract( bx ) - 0.5 ) * uLargeurPanneau / 60.0, gDistM - 0.014 );
		float br = 0.003 + 0.009 * bp;
		float bAnneau = 1.0 - smoothstep( 0.0, 0.0022, abs( length( bd ) - br ) );
		gBulle = bAnneau * step( bp, 0.86 ) * step( 0.4, bh ) * gEnCours * gDedans * gZone;
	}
	gGravLoc = 1.0 - gOr;
`;

const PANNEAU_CHUNKS = {
  vPars: V_PARS,
  vMonde: V_MONDE,
  fPars: F_COMMUN + F_GRAVURE_PARS + PANNEAU_FPARS,
  fDebut: F_GRAVURE_DEBUT + PANNEAU_DEBUT,
  fCouleur: /* glsl */`
	diffuseColor.rgb *= mix( 1.0, 0.5, gCreux * ( 1.0 - gOr ) );     // occlusion au fond du creux
	diffuseColor.rgb = mix( diffuseColor.rgb, uCouleurRemplissage, gOr );
`,
  fRugosite: /* glsl */`
	roughnessFactor = mix( roughnessFactor, mix( 0.24, 0.18, uMetalArgent ), gOr );
`,
  fMetal: /* glsl */`
	metalnessFactor = mix( metalnessFactor, 1.0, gOr );
`,
  fNormale: /* glsl */`
	{
		float gHm = - gCreux * uProfondeur * ( 1.0 - gOr );
		vec2 gDH = vec2( dFdx( gHm ), dFdy( gHm ) );
		normal = gPerturbe( - vViewPosition, normal, gDH, faceDirection );
	}
`,
  fEmissif: /* glsl */`
	totalEmissiveRadiance += uCouleurRemplissage * ( gOr * mix( 0.55, 0.05, uMetalArgent ) );
	totalEmissiveRadiance += uCouleurMenisque * ( gMenisque * mix( 6.0, 3.0, uMetalArgent ) + gBulle * 3.0 );
`,
  fSortie: F_GRAVURE,
};

export function panneauGrave(opts = {}) {
  const argent = String(opts.metalRemplissage || 'or').toLowerCase() === 'argent';
  const sdf = opts.sdf && opts.sdf.isTexture ? opts.sdf : null;
  preparerSdf(sdf);
  const zone = Array.isArray(opts.zoneOr) && opts.zoneOr.length >= 2 ? opts.zoneOr : [0.4, 1.0];
  const mat = new THREE.MeshStandardMaterial(Object.assign(paramsBase(opts), {
    color: pierreJour(opts.couleurPierre || opts.couleur || '#262A31', 0.22),
    roughness: num(opts.rugosite, 0.88),
    metalness: 0,
    envMapIntensity: num(opts.envMapIntensity, argent ? 0.5 : 0.45),
  }));
  mat.defines = Object.assign({}, mat.defines, { USE_UV: '' });
  mat.uniforms = Object.assign(uniformsGravure(opts), {
    uSdf: { value: sdf || noire() },
    uSdfActif: { value: sdf ? 1 : 0 },
    uInverserV: { value: opts.inverserV ? 1 : 0 },
    uRemplissage: { value: num(opts.uRemplissage, num(opts.remplissage, 0)) },
    uZoneOr: { value: new THREE.Vector2(num(zone[0], 0.4), num(zone[1], 1)) },
    uProfondeur: { value: num(opts.profondeur, 0.04) },
    uHauteurPanneau: { value: num(opts.hauteur, 5.0) },
    uLargeurPanneau: { value: num(opts.largeur, 2.4) },
    uCouleurRemplissage: { value: new THREE.Color(opts.couleurRemplissage || (argent ? '#DADCE0' : PALETTE.orPoli)) },
    uCouleurMenisque: { value: new THREE.Color(argent ? '#F2F6FF' : PALETTE.orBlanc) },
    uMetalArgent: { value: argent ? 1 : 0 },
    uTemps: U.uTemps,
  });
  brancher(mat, 'mat-panneau-grave-v1', PANNEAU_CHUNKS, opts);
  return finaliser(mat, panneauGrave, opts, 'panneauGrave', { gravure: true });
}

// Change le SDF d'un panneau existant (null = panneau lisse), sans recompilation.
export function setSdfPanneau(mat, sdf) {
  if (!mat || !mat.uniforms || !mat.uniforms.uSdf) return;
  const ok = sdf && sdf.isTexture;
  if (ok) preparerSdf(sdf);
  mat.uniforms.uSdf.value = ok ? sdf : noire();
  mat.uniforms.uSdfActif.value = ok ? 1 : 0;
}

// ---------------------------------------------------------------------------
// relief(opts) — BONUS (3.5 Ε) : bas-relief sans hachures procédurales.
// opts : { hauteur: Texture (niveaux de gris), normalMap, normalScale, deplacement = 0.5,
//          couleurBas = '#2A2E35', couleurHaut = '#8F949B', couleurMur = '#262A31',
//          priorite: Texture (1 = s'allume d'abord), bord: [0.40, 0.5] (rayon UV du fondu),
//          rugosite = 0.85 }
// Uniforms : uSeuil (0..0,35), uCurseurUv (vec2), uRayonCurseur (0,12).
// La géométrie doit être assez subdivisée (déplacement dans le vertex shader).
// ---------------------------------------------------------------------------
const RELIEF_CHUNKS = {
  vPars: /* glsl */`
uniform sampler2D uHauteurTex;
uniform float uDeplacement;
uniform vec2 uBord;
`,
  vApresBegin: /* glsl */`
	{
		float gHv = texture( uHauteurTex, uv ).r;
		float gMv = 1.0 - smoothstep( uBord.x, uBord.y, length( uv - 0.5 ) );
		transformed += normalize( objectNormal ) * ( gHv * uDeplacement * gMv );
	}
`,
  fPars: /* glsl */`
uniform sampler2D uHauteurTex;
uniform sampler2D uPrioriteTex;
uniform vec2 uBord;
uniform vec3 uCouleurBas;
uniform vec3 uCouleurHaut;
uniform vec3 uCouleurMur;
uniform vec3 uOrCouleur;
uniform vec3 uIvoire;
uniform float uSeuil;
uniform float uRayonCurseur;
uniform vec2 uCurseurUv;
`,
  fDebut: /* glsl */`
	float gH = texture( uHauteurTex, vUv ).r;
	float gMasque = 1.0 - smoothstep( uBord.x, uBord.y, length( vUv - 0.5 ) );
`,
  fCouleur: /* glsl */`
	diffuseColor.rgb = mix( uCouleurMur, mix( uCouleurBas, uCouleurHaut, gH ), gMasque );
`,
  fAvantNormale: /* glsl */`
	vec3 gNormGeo = normal;
`,
  fNormale: /* glsl */`
	normal = normalize( mix( gNormGeo, normal, gMasque ) );
`,
  fEmissif: /* glsl */`
	{
		float gP = texture( uPrioriteTex, vUv ).r;
		float gS = uSeuil * mix( 0.35, 1.0, gP );
		float gOrR = ( 1.0 - smoothstep( gS - 0.025, gS, gH ) ) * step( 0.001, uSeuil ) * gMasque;
		totalEmissiveRadiance += uOrCouleur * ( 2.5 * gOrR );
		float gDc = length( vUv - uCurseurUv );
		float gHalo = ( 1.0 - smoothstep( 0.0, max( uRayonCurseur, 1e-4 ), gDc ) ) * smoothstep( 0.55, 0.8, gH ) * gMasque;
		totalEmissiveRadiance += uIvoire * ( 0.6 * gHalo );
	}
`,
};

export function relief(opts = {}) {
  const bord = Array.isArray(opts.bord) ? opts.bord : [0.40, 0.5];
  const mat = new THREE.MeshStandardMaterial(Object.assign(paramsBase(opts), {
    color: new THREE.Color('#FFFFFF'),
    roughness: num(opts.rugosite, 0.85),
    metalness: 0,
    normalMap: opts.normalMap || null,
    envMapIntensity: num(opts.envMapIntensity, 0.25),
  }));
  mat.defines = Object.assign({}, mat.defines, { USE_UV: '' });
  mat.uniforms = {
    uHauteurTex: { value: (opts.hauteur && opts.hauteur.isTexture) ? opts.hauteur : noire() },
    uPrioriteTex: { value: (opts.priorite && opts.priorite.isTexture) ? opts.priorite : blanche() },
    uDeplacement: { value: num(opts.deplacement, 0.5) },
    uBord: { value: new THREE.Vector2(num(bord[0], 0.4), num(bord[1], 0.5)) },
    uCouleurBas: { value: new THREE.Color(opts.couleurBas || '#2A2E35') },
    uCouleurHaut: { value: new THREE.Color(opts.couleurHaut || '#8F949B') },
    uCouleurMur: { value: new THREE.Color(opts.couleurMur || '#262A31') },
    uOrCouleur: { value: new THREE.Color(PALETTE.orFusion) },
    uIvoire: { value: new THREE.Color(PALETTE.ivoire) },
    uSeuil: { value: num(opts.seuil, 0) },
    uRayonCurseur: { value: num(opts.rayonCurseur, 0.12) },
    uCurseurUv: { value: new THREE.Vector2(-10, -10) },
  };
  brancher(mat, 'mat-relief-v1', RELIEF_CHUNKS, opts);
  return finaliser(mat, relief, opts, 'relief', { gravure: false });
}

export default {
  envJoaillier, envStudio, gravure, ajouterGravure, pierre, orEnFusion, orPoli, metalNoirci, acierPoli, encre,
  eauMiroir, couleurOeuvre, panneauGrave, setSdfPanneau, relief, PALETTE,
};
