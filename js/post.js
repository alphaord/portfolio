// post.js — EffectComposer et passes (section 4 ; SPEC_V3 §1.4 et §3.5 : studio sombre, charte du 02/12).
//
// Chaîne : RenderPass (HDR linéaire, MSAA 4× en haute, fond #08090D) → UnrealBloomPass (le Trait jaune
//          étincelant, ses étincelles et le cœur de l'éclair passent le seuil effectif de 1,2 ; panneaux,
//          textes et surfaces éclairées restent ≤ 1,0 : aucun halo)
//        → OutputPass (tone mapping LINÉAIRE, exposition 1, + sRGB : une couleur non éclairée s'affiche
//          exactement comme écrite) → FXAA (basse)
//        → Finition (masques de raccord colorés par uMasqueCouleur, étalonnage neutre, vignette 0,04,
//          assombrissement, voile de flash, letterbox, grain léger, dithering).
//
// Usage (moteur) :
//   const post = creerPost(renderer, scene, camera, { qualite, bus });   // ou creerPost({ renderer, scene, camera, ... })
//   post.setTaille(innerWidth, innerHeight, dpr);
//   post.setAmbiance(chapitre.ambiance.post, true, 'alpha');   // à la coupe : instantané
//   chaque image : post.setAmbiance(ambiance.post) ; post.setMasque(type, m) ; post.rendre(dt)
//   précompilation : await post.compiler(groupe, camera, scene)   (programmes dans la config du composer)
//
// Filets de sécurité : les cibles suivent seules la taille / le DPR du renderer ; une exposition
// écrite directement sur renderer.toneMappingExposure est reprise ; avec `bus`, post écoute
// `chapitre` (table 4.3 du chapitre), `eclair` (modulation du flash), `fiche:*` et `eclairs:mode`.

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { U } from './util/uniformes.js';
import { damp } from './util/anim.js';

// ---------------------------------------------------------------------------
// Valeurs (SPEC_V3 §1.4) : étalonnage neutre, le blanc reste blanc
// ---------------------------------------------------------------------------
const LIFT = Object.freeze([0, 0, 0]);
const GAIN = Object.freeze([1, 1, 1]);

// Défaut commun : aussi la valeur de chaque chapitre (sauf exceptions ci-dessous)
export const POST_DEFAUT = Object.freeze({
  exposition: 1.0,
  // OMEGA (sombre) : le Trait doit rayonner sur la nuit. Force effective 1,1 × 0,65 ≈ 0,72, seuil effectif
  // 0,8 × BLOOM_SEUIL = 1,2 (mêmes valeurs que studio.ambianceStudio : un chapitre sans post garde le même rendu).
  bloom: Object.freeze({ force: 1.1, rayon: 0.4, seuil: 0.95 }),   // OMEGA : 0,8 → 0,95 (même réglage que studio.js)
  contraste: 1.0, lift: LIFT, gain: GAIN, saturation: 1.0,
  vignette: 0.04, grain: 0.008,                                     // grain : trame les dégradés sombres (pas de bandes)
  ca: 0, hachures: 0, letterbox: 0,
});

const studio = (extra = {}) => Object.freeze(Object.assign({}, POST_DEFAUT, extra));

// Table par chapitre (les 6 ids de SPEC_V3 §6.1)
export const POST_PAR_CHAPITRE = Object.freeze({
  hub:        studio(),
  code:       studio(),
  depthblitz: studio(),
  video:      studio(),
  design:     studio(),
  contact:    studio({ vignette: 0 }),
});

export const TYPES_MASQUE = Object.freeze({
  aucun: 0, brume: 1, eclair: 2, noir: 3, plongeon: 4, 'ligne-eau': 5, ligneEau: 5, nuages: 6, rembobinage: 7,
  portail: 8,   // traversée d'un portail (« le pli », SPEC_V3 §3) : aplat d'accent, puis ouverture rectangulaire
});

// Halation : le halo tire vers l'or chaud
// Facteurs globaux du bloom (intégration, voir rendre())
const BLOOM_FORCE = 0.65;
const BLOOM_SEUIL = 1.5;
const TEINTES_BLOOM = [[1, 1, 1], [1, 0.97, 0.9], [1, 0.93, 0.82], [1, 0.9, 0.76], [1, 0.88, 0.72]];

const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

function nouveauPost() {
  return { exposition: 1, bloom: { force: 0, rayon: 0, seuil: 1 }, contraste: 1, lift: [0, 0, 0], gain: [1, 1, 1],
    saturation: 1, vignette: 0, grain: 0, ca: 0, hachures: 0, letterbox: 0 };
}

function copier3(dst, src, def) {
  const s = Array.isArray(src) && src.length >= 3 ? src : def;
  dst[0] = num(s[0], def[0]); dst[1] = num(s[1], def[1]); dst[2] = num(s[2], def[2]);
}

// Écrit dans `cible` : base (table) complétée par le partiel (ambiance.post). Sans allocation.
function ecrirePost(cible, base, p) {
  const q = p || {};
  cible.exposition = num(q.exposition, base.exposition);
  const pb = typeof q.bloom === 'number' ? { force: q.bloom } : (q.bloom || {});
  cible.bloom.force = num(pb.force, base.bloom.force);
  cible.bloom.rayon = num(pb.rayon, base.bloom.rayon);
  cible.bloom.seuil = num(pb.seuil, base.bloom.seuil);
  cible.contraste = num(q.contraste, base.contraste);
  copier3(cible.lift, q.lift, base.lift);
  copier3(cible.gain, q.gain, base.gain);
  cible.saturation = num(q.saturation, base.saturation);
  cible.vignette = num(q.vignette, base.vignette);
  cible.grain = Math.min(0.04, num(q.grain, base.grain));        // D3 : grain ≤ 0,04
  cible.ca = Math.min(0.0012, num(q.ca, base.ca));               // D3 : aberration ≤ 0,0012 au repos
  cible.hachures = num(q.hachures, base.hachures);
  cible.letterbox = num(q.letterbox, base.letterbox);
  return cible;
}

// Fusion exportée (utile au moteur ou au panneau ?debug) : nouvel objet complet
export function fusionnerPost(partiel, id) {
  return ecrirePost(nouveauPost(), (id && POST_PAR_CHAPITRE[id]) || POST_DEFAUT, partiel);
}

function copierPost(d, s) {
  d.exposition = s.exposition;
  d.bloom.force = s.bloom.force; d.bloom.rayon = s.bloom.rayon; d.bloom.seuil = s.bloom.seuil;
  d.contraste = s.contraste;
  d.lift[0] = s.lift[0]; d.lift[1] = s.lift[1]; d.lift[2] = s.lift[2];
  d.gain[0] = s.gain[0]; d.gain[1] = s.gain[1]; d.gain[2] = s.gain[2];
  d.saturation = s.saturation; d.vignette = s.vignette; d.grain = s.grain;
  d.ca = s.ca; d.hachures = s.hachures; d.letterbox = s.letterbox;
}

const ap = (a, b, k) => a + (b - a) * k;

// ---------------------------------------------------------------------------
// Flous du bloom : UN programme pour les 5 mips (budget de programmes, §10.5)
// ---------------------------------------------------------------------------
// L'UnrealBloomPass r160 compile un programme par taille de noyau (define KERNEL_RADIUS 3, 5, 7,
// 9, 11). Même calcul ici, dans le même ordre, mais la borne de boucle devient un uniform : chaque
// mip garde son nombre de lectures. textureLod niveau 0 : les cibles du bloom n'ont pas de mips
// (filtre linéaire), la lecture est identique à texture2D et reste valable dans la boucle (D3D).
const FLOU_FRAG = /* glsl */`
#include <common>
varying vec2 vUv;
uniform sampler2D colorTexture;
uniform vec2 invSize;
uniform vec2 direction;
uniform int uRayonNoyau;
uniform float gaussianCoefficients[ RAYON_MAX ];
void main() {
	float weightSum = gaussianCoefficients[ 0 ];
	vec3 diffuseSum = textureLod( colorTexture, vUv, 0.0 ).rgb * weightSum;
	for ( int i = 1; i < RAYON_MAX; i ++ ) {
		if ( i >= uRayonNoyau ) break;
		float x = float( i );
		float w = gaussianCoefficients[ i ];
		vec2 uvOffset = direction * invSize * x;
		vec3 sample1 = textureLod( colorTexture, vUv + uvOffset, 0.0 ).rgb;
		vec3 sample2 = textureLod( colorTexture, vUv - uvOffset, 0.0 ).rgb;
		diffuseSum += ( sample1 + sample2 ) * w;
		weightSum += 2.0 * w;
	}
	gl_FragColor = vec4( diffuseSum / weightSum, 1.0 );
}
`;

function unifierFlousBloom(bloom) {
  const mats = bloom && Array.isArray(bloom.separableBlurMaterials) ? bloom.separableBlurMaterials : null;
  if (!mats || !mats.length) return;
  const rayons = mats.map((m) => (m && m.defines ? parseInt(m.defines.KERNEL_RADIUS, 10) : NaN));
  if (!rayons.every((r) => Number.isFinite(r) && r >= 1)) return;
  // les uniforms attendus par UnrealBloomPass.render et setSize doivent exister tels quels
  const ok = mats.every((m) => m.uniforms && m.uniforms.colorTexture && m.uniforms.invSize
    && m.uniforms.direction && m.uniforms.gaussianCoefficients);
  if (!ok) return;
  const rMax = Math.max(...rayons);
  mats.forEach((m, i) => {
    m.defines = { RAYON_MAX: rMax };
    m.uniforms.uRayonNoyau = { value: rayons[i] };
    m.fragmentShader = FLOU_FRAG;
    m.needsUpdate = true;
  });
}

// Amortissement exponentiel de tous les paramètres (λ, dt), sans allocation
function amortirPost(d, s, l, dt) {
  const k = 1 - Math.exp(-l * dt);
  d.exposition = ap(d.exposition, s.exposition, k);
  d.bloom.force = ap(d.bloom.force, s.bloom.force, k);
  d.bloom.rayon = ap(d.bloom.rayon, s.bloom.rayon, k);
  d.bloom.seuil = ap(d.bloom.seuil, s.bloom.seuil, k);
  d.contraste = ap(d.contraste, s.contraste, k);
  for (let i = 0; i < 3; i++) { d.lift[i] = ap(d.lift[i], s.lift[i], k); d.gain[i] = ap(d.gain[i], s.gain[i], k); }
  d.saturation = ap(d.saturation, s.saturation, k);
  d.vignette = ap(d.vignette, s.vignette, k);
  d.grain = ap(d.grain, s.grain, k);
  d.ca = ap(d.ca, s.ca, k);
  d.hachures = ap(d.hachures, s.hachures, k);
  d.letterbox = ap(d.letterbox, s.letterbox, k);
}

// ---------------------------------------------------------------------------
// Shader de finition (espace d'affichage, après l'OutputPass)
// ---------------------------------------------------------------------------
const FIN_VERT = /* glsl */`
varying vec2 vUv;
void main() {
	vUv = uv;
	gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}
`;

const FIN_FRAG = /* glsl */`
uniform sampler2D tDiffuse;
uniform vec2 uResolution;
uniform float uDpr;
uniform float uTemps;
uniform float uCA;
uniform float uContraste;
uniform vec3 uLift;
uniform vec3 uGain;
uniform float uSaturation;
uniform float uHachures;
uniform float uVignette;
uniform float uAssombrir;
uniform float uFlash;
uniform float uLetterbox;
uniform float uGrain;
uniform int uMasqueType;
uniform float uMasque;
uniform float uMasqueApres;
uniform vec3 uMasqueCouleur;     // couleur des masques « noir » et « portail », en espace d'AFFICHAGE (sRGB)
varying vec2 vUv;

const vec3 LUMA = vec3( 0.2126, 0.7152, 0.0722 );
const vec3 C_ENCRE = vec3( 0.0196, 0.0196, 0.0235 );    // #050506 (hachures d'ombre seulement)
const vec3 C_BRUME = vec3( 0.1020, 0.1255, 0.1569 );    // #1A2028
const vec3 C_ECLAIR = vec3( 0.9176, 0.9647, 1.0 );      // #EAF6FF
const vec3 C_ECUME = vec3( 0.8667, 0.9373, 1.0 );       // #DDEFFF
const vec3 C_EAU = vec3( 0.0392, 0.1333, 0.2118 );      // #0A2236
const vec3 C_NUAGE = vec3( 0.7882, 0.8275, 0.8627 );    // #C9D3DC
const vec3 C_FLASH = vec3( 0.8667, 0.9529, 1.0 );       // #DDF3FF
const vec3 C_MENISQUE = vec3( 0.72, 0.87, 1.0 );

float hash12( vec2 p ) {
	vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
	p3 += dot( p3, p3.yzx + 33.33 );
	return fract( ( p3.x + p3.y ) * p3.z );
}
float bruitV( vec2 p ) {
	vec2 i = floor( p );
	vec2 f = fract( p );
	vec2 u = f * f * ( 3.0 - 2.0 * f );
	float a = hash12( i );
	float b = hash12( i + vec2( 1.0, 0.0 ) );
	float c = hash12( i + vec2( 0.0, 1.0 ) );
	float d = hash12( i + vec2( 1.0, 1.0 ) );
	return mix( mix( a, b, u.x ), mix( c, d, u.x ), u.y );
}
float fbm( vec2 p ) {
	float s = 0.0;
	float a = 0.5;
	for ( int i = 0; i < 5; i ++ ) {
		s += a * bruitV( p );
		p = p * 2.02 + vec2( 17.3, 9.1 );
		a *= 0.5;
	}
	return s / 0.96875;
}
// disques de bulles qui remontent (1 dans la bulle)
float bulles( vec2 p, float t ) {
	vec2 q = p + vec2( 0.0, - t );
	vec2 i = floor( q );
	vec2 f = fract( q );
	float h = hash12( i );
	vec2 c = 0.3 + 0.4 * vec2( h, hash12( i + 7.7 ) );
	float r = 0.08 + 0.18 * hash12( i + 3.1 );
	float d = length( f - c );
	return ( 1.0 - smoothstep( r - 0.04, r, d ) ) * step( 0.35, h );
}

vec3 lire( vec2 uv ) { return texture2D( tDiffuse, uv ).rgb; }

// aberration radiale : décalage = uCA · r² (r = 0 au centre, 1 aux coins, aspect corrigé)
vec3 lireCA( vec2 uv, float ca, float aspect ) {
	vec2 da = ( uv - 0.5 ) * vec2( aspect, 1.0 );
	float l = max( length( da ), 1e-5 );
	float r2 = dot( da, da ) / ( 0.25 * ( aspect * aspect + 1.0 ) );
	vec2 off = ( da / l ) * ( ca * r2 ) / vec2( aspect, 1.0 );   // nul au centre (r2 = 0)
	return vec3( texture2D( tDiffuse, uv + off ).r, texture2D( tDiffuse, uv ).g, texture2D( tDiffuse, uv - off ).b );
}

// brume : 4 lectures décalées
vec3 lireFlou4( vec2 uv, float rayonPx ) {
	vec2 o = ( rayonPx * 0.7071 ) / uResolution;
	return 0.25 * ( lire( uv + vec2( o.x, o.y ) ) + lire( uv + vec2( - o.x, o.y ) )
	              + lire( uv + vec2( o.x, - o.y ) ) + lire( uv - o ) );
}

// rembobinage : flou radial (8 lectures) avec frange spectrale (aberration 0,006)
vec3 lireRadial( vec2 uv, float m ) {
	vec2 d = uv - 0.5;
	vec3 s = vec3( 0.0 );
	vec3 w = vec3( 0.0 );
	float k = 0.075 * m;
	for ( int i = 0; i < 8; i ++ ) {
		float t = float( i ) / 7.0;
		vec3 spectre = vec3( 1.0 - t, 1.0 - abs( t - 0.5 ) * 2.0, t ) * 0.8 + 0.2;
		vec3 c = lire( 0.5 + d * ( 1.0 - k * t + 0.006 * m * ( 1.0 - 2.0 * t ) ) );
		s += c * spectre;
		w += spectre;
	}
	return s / w;
}

void main() {
	vec2 uv = vUv;
	float aspect = uResolution.x / max( uResolution.y, 1.0 );
	float m = clamp( uMasque, 0.0, 1.0 );
	int T = uMasqueType;
	float sm = smoothstep( 0.0, 1.0, m );

	// 1. Masque de raccord : déformation avant toute lecture
	float niveauEau = -1.0;
	float sousEau = 0.0;
	if ( T == 5 && m > 0.0005 ) {
		float vague = 0.012 * ( 0.6 * sin( vUv.x * 9.0 + uTemps * 1.7 ) + 0.4 * sin( vUv.x * 23.0 - uTemps * 2.3 ) );
		niveauEau = m * 1.12 - 0.06 + vague;
		float px = 1.5 / uResolution.y;
		sousEau = 1.0 - smoothstep( niveauEau - px, niveauEau + px, vUv.y );
		uv.x += sousEau * 0.01 * sin( vUv.y * 42.0 + uTemps * 3.1 );
		uv.y += sousEau * 0.004 * sin( vUv.x * 27.0 + uTemps * 2.2 );
	}

	// 2. Lecture (flou de brume, flou radial, ou aberration chromatique)
	vec3 c;
	if ( T == 1 && m > 0.0005 ) c = lireFlou4( uv, m * 6.0 * uDpr );
	else if ( T == 7 && m > 0.0005 ) c = lireRadial( uv, m );
	else if ( uCA > 0.00001 ) c = lireCA( uv, uCA, aspect );
	else c = lire( uv );

	// 1 bis. Teinte du masque (à m = 1, l'écran est entièrement couvert)
	if ( m > 0.0005 ) {
		vec2 pa = vUv * vec2( aspect, 1.0 );
		if ( T == 1 ) {
			// brume : nappe irrégulière vers #1A2028
			float n = fbm( pa * 2.2 + vec2( uTemps * 0.03, uTemps * 0.012 ) );
			vec3 brume = C_BRUME * ( 0.82 + 0.36 * n );
			float couv = clamp( m * 1.25 - 0.25 * ( 1.0 - n ), 0.0, 1.0 );
			c = mix( c, brume, smoothstep( 0.0, 1.0, couv ) );
		} else if ( T == 2 ) {
			c = mix( c, C_ECLAIR, sm );
		} else if ( T == 3 ) {
			// coupe, saut, chargement : couleur du fond du chapitre (nuit #08090D ou fond du monde) ou accent du saut
			c = mix( c, uMasqueCouleur, sm );
		} else if ( T == 4 ) {
			vec3 bleu = C_EAU * ( 0.85 + 0.3 * vUv.y );
			if ( uMasqueApres < 0.5 ) {
				// gerbe blanche (0 → 0,6), puis ligne d'eau qui descend (0,6 → 1)
				// les bulles blanches apparaissent d'abord, puis l'écume les relie
				float k = clamp( m / 0.6, 0.0, 1.0 );
				float n = fbm( pa * 3.0 + vec2( 0.0, - uTemps * 0.4 ) ) * 0.65 + ( 1.0 - bulles( pa * 9.0, uTemps * 0.9 ) ) * 0.35;
				float ecume = smoothstep( n - 0.12, n + 0.12, k * 1.35 - 0.2 );
				c = mix( c, C_ECUME * ( 0.92 + 0.08 * n ), ecume );
				if ( m > 0.6 ) {
					float k2 = ( m - 0.6 ) / 0.4;
					float vg = 0.01 * sin( vUv.x * 14.0 + uTemps * 2.0 ) + 0.006 * sin( vUv.x * 37.0 - uTemps * 3.3 );
					float lg = 1.0 - k2 * 1.12 + vg;
					float px = 1.5 / uResolution.y;
					float dessus = smoothstep( lg - px, lg + px, vUv.y );
					c = mix( c, bleu, dessus );
					float em = ( vUv.y - lg ) * uResolution.y / ( 3.0 * uDpr );
					float men = exp( - em * em );
					c += C_MENISQUE * ( men * 0.8 * ( 1.0 - 0.5 * k2 ) );
				}
			} else {
				// après la coupe : le bleu se dissout en bulles qui remontent
				float n = mix( fbm( pa * 2.5 + vec2( 0.0, - uTemps * 0.25 ) ), bulles( pa * 7.0, uTemps * 0.7 ), 0.4 );
				float couv = smoothstep( n - 0.1, n + 0.1, m * 1.25 - 0.1 );
				c = mix( c, bleu, couv );
			}
		} else if ( T == 5 ) {
			// ligne d'eau : sous la ligne, eau teintée qui devient opaque à m = 1
			float opa = mix( 0.72, 1.0, smoothstep( 0.75, 1.0, m ) );
			vec3 sous = mix( c * vec3( 0.55, 0.78, 1.0 ), C_EAU, opa );
			c = mix( c, sous, sousEau );
			float em = ( vUv.y - niveauEau ) * uResolution.y / ( 2.5 * uDpr );
			float men = exp( - em * em );
			float lueur = exp( - max( vUv.y - niveauEau, 0.0 ) * uResolution.y / ( 18.0 * uDpr ) ) * ( 1.0 - sousEau );
			c += C_MENISQUE * ( men * 0.85 + lueur * 0.06 );
		} else if ( T == 6 ) {
			// nuages : fondu dissous par un seuil sur le fbm
			float n = fbm( pa * 3.0 + uTemps * 0.05 );
			float couv = smoothstep( n - 0.08, n + 0.08, m * 1.3 - 0.15 );
			vec3 nuage = C_NUAGE * ( 0.86 + 0.14 * fbm( vUv * 7.0 + 3.7 ) );
			c = mix( c, nuage, couv );
		} else if ( T == 8 ) {
			// portail (« le pli », SPEC_V3 §3.5) : avant la bascule, un aplat de l'accent (le même hex que le
			// champ du portail vu de près) ; après, l'accent s'ouvre en rectangle depuis le centre, au format de l'écran.
			if ( uMasqueApres < 0.5 ) {
				c = mix( c, uMasqueCouleur, sm );
			} else {
				vec2 q = abs( vUv - 0.5 ) * 2.0;                 // 0 au centre, 1 aux bords
				float o = ( 1.0 - m ) * 1.15;                    // demi-taille de l'ouverture
				float dd = max( q.x, q.y ) - o;
				float aa = 2.0 / uResolution.y;
				float couv = max( smoothstep( - aa, aa, dd ), smoothstep( 0.96, 1.0, m ) );
				c = mix( c, uMasqueCouleur, couv );
			}
		}
	}

	// 3. Étalonnage
	c = ( c - 0.42 ) * uContraste + 0.42;
	c = c * uGain + uLift * ( 1.0 - c );
	float luma = dot( c, LUMA );
	float sat = uSaturation * ( T == 7 ? mix( 1.0, 0.6, m ) : 1.0 );
	c = max( mix( vec3( luma ), c, sat ), 0.0 );

	// 4. Hachures d'ombre en espace écran (repli bon marché de la gravure)
	if ( uHachures > 0.0 ) {
		float l = dot( c, LUMA );
		if ( l < 0.09 ) {
			float per = 4.0 * uDpr;
			float u = dot( gl_FragCoord.xy, vec2( -0.5, 0.8660254 ) ) / per;   // lignes à 30°
			float d = abs( fract( u ) - 0.5 ) * 2.0;
			float aa = 1.0 / per;
			float trait = 1.0 - smoothstep( 0.3 - aa, 0.3 + aa, d );
			c = mix( c, C_ENCRE, trait * uHachures * ( 1.0 - l / 0.09 ) );
		}
	}

	// 5. Vignette
	float rv = length( ( vUv - 0.5 ) * vec2( aspect, 1.0 ) ) * 0.9;
	c *= mix( 1.0, 1.0 - smoothstep( 0.25, 0.85, rv ), uVignette );

	// 6. Assombrissement (fiche ouverte)
	c *= 1.0 - uAssombrir;

	// 7. Voile de flash (une seule impulsion, plafonnée à 0,22)
	c += C_FLASH * uFlash;

	// 8. Letterbox (bord adouci sur 1 px)
	if ( uLetterbox > 0.0 ) {
		float hb = uLetterbox * uResolution.y;
		float dy = min( gl_FragCoord.y, uResolution.y - gl_FragCoord.y );
		c *= clamp( dy - hb + 0.5, 0.0, 1.0 );
	}

	// 9. Grain argentique (24 Hz), pondéré par la luminance
	if ( uGrain > 0.0 ) {
		float tg = mod( floor( uTemps * 24.0 ), 97.0 );
		vec2 pg = gl_FragCoord.xy + vec2( tg * 17.31, tg * 41.73 );
		float g = hash12( pg ) + hash12( pg + 71.7 ) - 1.0;
		float l = clamp( dot( c, LUMA ), 0.0, 1.0 );
		float poids = l < 0.5 ? mix( 0.6, 1.0, smoothstep( 0.0, 0.3, l ) ) : mix( 1.0, 0.3, smoothstep( 0.5, 0.9, l ) );
		c += g * uGrain * poids;
	}

	// 10. Dithering (bruit à gradient entrelacé, ±0,5/255)
	float ign = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
	c += ( ign - 0.5 ) / 255.0;

	gl_FragColor = vec4( c, 1.0 );
}
`;

// ---------------------------------------------------------------------------
// Fabrique
// ---------------------------------------------------------------------------
export function creerPost(a, b, c, d) {
  let o;
  if (a && a.isWebGLRenderer) {
    o = Object.assign({ renderer: a, scene: b, camera: c }, typeof d === 'string' ? { qualite: d } : (d || {}));
  } else {
    o = Object.assign({}, a || {});
  }
  const renderer = o.renderer;
  let scene = o.scene;
  let camera = o.camera;
  if (!renderer || !scene || !camera) throw new Error('[post] renderer, scene et camera sont requis');

  let qualite = o.qualite === 'basse' ? 'basse' : 'haute';
  U.uQualite.value = qualite === 'haute' ? 1 : 0;

  // 4.1 : le tone mapping n'est appliqué QUE par l'OutputPass (le rendu en cible reste linéaire).
  // SPEC_V3 §1.1 : linéaire, exposition 1 : une couleur non éclairée s'affiche telle quelle (ACES la grisait) ;
  // en sombre, le noir de nuit reste #08090D et le blanc des textes reste blanc.
  renderer.toneMapping = THREE.LinearToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const tmp = new THREE.Vector2();
  renderer.getSize(tmp);
  let largeur = o.largeur || tmp.x || (typeof innerWidth !== 'undefined' ? innerWidth : 1280);
  let hauteur = o.hauteur || tmp.y || (typeof innerHeight !== 'undefined' ? innerHeight : 720);
  let dpr = o.dpr || renderer.getPixelRatio() || 1;
  const gererRenderer = o.gererRenderer !== false;

  // Paramètres : cible (table + ambiance) et courant (amorti λ = 6)
  const cible = ecrirePost(nouveauPost(), POST_DEFAUT, null);
  const courant = ecrirePost(nouveauPost(), POST_DEFAUT, null);
  let idChapitre = null;
  let dernierPartiel = null;

  // Modulations temporaires (montée rapide, retombée λ = 8)
  const modulations = [];
  let modBloom = 0, modExpo = 1, modCa = 0, modSat = 1;

  // Masque de raccord
  const masque = { type: 0, m: 0, apres: 0, apresInfere: 0 };

  // Voile de flash : une seule impulsion 0 → pic → 0 en 220 ms
  const voile = { valeur: 0, pic: 0, phase: 0 };
  let debutImpulsion = -10;

  let assombrir = 0, assombrirCible = 0, letterboxManuel = 0;
  // détection d'une exposition posée directement par le moteur sur le renderer
  let expoEcrite = Number.isFinite(renderer.toneMappingExposure) ? renderer.toneMappingExposure : null;
  let expoExterne = null;
  let attenue = !!o.attenue;
  let reduit = false;
  const degr = { sansCA: false, bloomQuart: false, sansHachures: false };
  let temps = 0;

  // Mouvement réduit : pas de voile, l'éclair devient noir
  let mq = null;
  const surMq = () => { reduit = !!(mq && mq.matches); };
  try {
    mq = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
    surMq();
    if (mq && mq.addEventListener) mq.addEventListener('change', surMq);
    if (o.attenue === undefined) attenue = reduit;
  } catch (e) { mq = null; }

  // Uniforms de la finition (persistants d'une reconstruction à l'autre)
  const uni = {
    tDiffuse: { value: null },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uDpr: { value: dpr },
    uTemps: { value: 0 },
    uCA: { value: 0 },
    uContraste: { value: POST_DEFAUT.contraste },
    uLift: { value: new THREE.Vector3(LIFT[0], LIFT[1], LIFT[2]) },
    uGain: { value: new THREE.Vector3(GAIN[0], GAIN[1], GAIN[2]) },
    uSaturation: { value: 1 },
    uHachures: { value: 0 },
    uVignette: { value: POST_DEFAUT.vignette },
    uAssombrir: { value: 0 },
    uFlash: { value: 0 },
    uLetterbox: { value: 0 },
    uGrain: { value: POST_DEFAUT.grain },
    uMasqueType: { value: 0 },
    uMasque: { value: 0 },
    uMasqueApres: { value: 0 },
    // #08090D (nuit du studio sombre) en sRGB (espace d'affichage : la finition passe APRÈS l'OutputPass)
    uMasqueCouleur: { value: new THREE.Vector3(8 / 255, 9 / 255, 13 / 255) },
    uMasqueCentre: { value: new THREE.Vector2(0.5, 0.5) },   // plus lu par le shader (API setCentreMasque gardée)
  };

  let composer = null, passeRendu = null, bloom = null, passeSortie = null, passeFxaa = null, passeFinition = null;
  let rtMsaa = null;
  let derniereEntree = null;

  const facteurBloom = () => ((qualite === 'basse' || degr.bloomQuart) ? 0.5 : 1.0);
  const taillePhys = () => [Math.max(1, Math.floor(largeur * dpr)), Math.max(1, Math.floor(hauteur * dpr))];

  function majTaillesPasses() {
    const [pw, ph] = taillePhys();
    uni.uResolution.value.set(pw, ph);
    uni.uDpr.value = dpr;
    if (passeFxaa) passeFxaa.material.uniforms.resolution.value.set(1 / pw, 1 / ph);
    U.uResolution.value.set(pw, ph);
  }

  function construire() {
    const [pw, ph] = taillePhys();
    rtMsaa = new THREE.WebGLRenderTarget(pw, ph, {
      type: THREE.HalfFloatType,
      samples: qualite === 'haute' ? 4 : 0,
      depthBuffer: true,
      stencilBuffer: false,
    });
    rtMsaa.texture.name = 'post.rt1';
    composer = new EffectComposer(renderer, rtMsaa);
    // la seconde cible ne reçoit que des passes plein écran : ni MSAA ni profondeur (mémoire)
    composer.renderTarget2.samples = 0;
    composer.renderTarget2.depthBuffer = false;
    composer.renderTarget2.texture.name = 'post.rt2';
    // taille CSS puis rapport de pixels (rien n'est alloué sur le GPU avant le premier rendu)
    composer.setSize(largeur, hauteur);
    composer.setPixelRatio(dpr);

    passeRendu = new RenderPass(scene, camera, null, new THREE.Color(0x08090D), 1);   // fond du studio sombre (scene.background prime)
    composer.addPass(passeRendu);

    bloom = new UnrealBloomPass(new THREE.Vector2(pw, ph), courant.bloom.force, courant.bloom.rayon, courant.bloom.seuil);
    // OMEGA (ligne uniforme) : passe-haut progressif (0,01 par défaut = quasi binaire). Les bords antialiasés et
    // la ligne fine au loin fleurissent en proportion au lieu de s'allumer ou de s'éteindre d'un coup.
    if (bloom.highPassUniforms && bloom.highPassUniforms.smoothWidth) bloom.highPassUniforms.smoothWidth.value = 0.5;
    const tailleBloom = bloom.setSize.bind(bloom);
    // premier mip à demi-résolution en haute, quart en basse (ou en dégradation)
    bloom.setSize = (w, h) => {
      const f = facteurBloom();
      tailleBloom(Math.max(4, Math.round(w * f)), Math.max(4, Math.round(h * f)));
    };
    for (let i = 0; i < TEINTES_BLOOM.length; i++) {
      const t = TEINTES_BLOOM[i];
      if (bloom.bloomTintColors && bloom.bloomTintColors[i]) bloom.bloomTintColors[i].set(t[0], t[1], t[2]);
    }
    // Filet de sécurité (intégration) : un seul pixel NaN, infini ou négatif dans la scène (varying
    // extrapolé par le MSAA, pow d'une base négative…) se propagerait dans tous les mips du bloom
    // et noircirait l'écran par grands blocs. On l'écarte à l'entrée du filtre passe-haut, et on
    // plafonne l'entrée à 20 (teinte gardée) : un reflet spéculaire de quelques pixels à 15 000
    // (point de lumière d'or tout près d'un métal poli) ne fait plus un halo blanc plein écran.
    try {
      const mh = bloom.materialHighPassFilter;
      const appel = 'vec4 texel = texture2D( tDiffuse, vUv );';
      if (mh && typeof mh.fragmentShader === 'string' && mh.fragmentShader.includes(appel)) {
        mh.fragmentShader = mh.fragmentShader.replace(appel, appel
          // test sur les bits (exposant plein = NaN ou infini) : le compilateur D3D supprime isnan()
          + '\n\t\t\tif ( any( equal( floatBitsToUint( texel ) & uvec4( 0x7f800000u ), uvec4( 0x7f800000u ) ) ) ) texel = vec4( 0.0 );'
          + '\n\t\t\ttexel.rgb = max( texel.rgb, vec3( 0.0 ) );'
          + '\n\t\t\tfloat plafond = max( texel.r, max( texel.g, texel.b ) );'
          + '\n\t\t\tif ( plafond > 20.0 ) texel.rgb *= 20.0 / plafond;');
        mh.needsUpdate = true;
      }
    } catch (e) { /* bloom d'origine */ }
    try { unifierFlousBloom(bloom); } catch (e) { /* flous d'origine */ }
    composer.addPass(bloom);

    passeSortie = new OutputPass();
    composer.addPass(passeSortie);

    passeFxaa = null;
    if (qualite === 'basse') {
      // biais -100 de FXAA ramené à -16 (plage HLSL) : même rendu, sans l'avertissement X4713 d'ANGLE D3D11
      passeFxaa = new ShaderPass({ ...FXAAShader, fragmentShader: FXAAShader.fragmentShader.replace(/-100\.0/g, '-16.0') });
      composer.addPass(passeFxaa);
    }

    const matFinition = new THREE.ShaderMaterial({
      name: 'Finition',
      uniforms: uni,
      vertexShader: FIN_VERT,
      fragmentShader: FIN_FRAG,
      depthTest: false,
      depthWrite: false,
    });
    passeFinition = new ShaderPass(matFinition);
    const rendreFinition = passeFinition.render.bind(passeFinition);
    passeFinition.render = (r, w, lecture, dt, masqueActif) => {
      derniereEntree = lecture;
      rendreFinition(r, w, lecture, dt, masqueActif);
    };
    composer.addPass(passeFinition);
    majTaillesPasses();
  }

  function detruire() {
    try { if (composer) composer.dispose(); } catch (e) { /* rien */ }
    for (const p of [passeRendu, bloom, passeSortie, passeFxaa, passeFinition]) {
      try { if (p && p.dispose) p.dispose(); } catch (e) { /* rien */ }
    }
    composer = passeRendu = bloom = passeSortie = passeFxaa = passeFinition = null;
    rtMsaa = null;
    derniereEntree = null;
  }

  construire();

  // --- Taille ---
  // w, h en pixels CSS ; nouveauDpr facultatif (sinon : celui du renderer, réglé par le moteur).
  function setTaille(w, h, nouveauDpr) {
    largeur = Math.max(1, num(w, largeur));
    hauteur = Math.max(1, num(h, hauteur));
    if (nouveauDpr > 0) dpr = nouveauDpr;
    else dpr = renderer.getPixelRatio() || dpr;
    if (gererRenderer) {
      if (renderer.getPixelRatio() !== dpr) renderer.setPixelRatio(dpr);
      renderer.getSize(tmp);
      if (tmp.x !== largeur || tmp.y !== hauteur) renderer.setSize(largeur, hauteur, false);
    }
    if (composer) {
      composer.setSize(largeur, hauteur);
      composer.setPixelRatio(dpr);
    }
    majTaillesPasses();
  }
  function setDpr(d) { if (d > 0) setTaille(largeur, hauteur, d); }

  // Si le moteur redimensionne le renderer lui-même (resize, DPR adaptatif 7.2) sans prévenir,
  // les cibles suivent à l'image suivante.
  function synchroniserTaille() {
    renderer.getSize(tmp);
    const pr = renderer.getPixelRatio() || dpr;
    if (tmp.x > 0 && tmp.y > 0 && (tmp.x !== largeur || tmp.y !== hauteur || pr !== dpr)) {
      largeur = tmp.x; hauteur = tmp.y; dpr = pr;
      if (composer) {
        composer.setSize(largeur, hauteur);
        composer.setPixelRatio(dpr);
      }
      majTaillesPasses();
    }
  }

  // --- Ambiance ---
  function setAmbiance(partiel, instantane = false, id) {
    if (typeof instantane === 'string') { id = instantane; instantane = false; }
    if (typeof id === 'string') idChapitre = id;
    else if (partiel && typeof partiel.chapitre === 'string') idChapitre = partiel.chapitre;
    dernierPartiel = partiel || null;
    if (partiel && typeof partiel.exposition === 'number') expoExterne = null;
    const base = (idChapitre && POST_PAR_CHAPITRE[idChapitre]) || POST_DEFAUT;
    ecrirePost(cible, base, partiel);
    if (expoExterne !== null) cible.exposition = expoExterne;
    if (instantane) copierPost(courant, cible);
  }

  function setChapitre(id, instantane = true) {
    idChapitre = typeof id === 'string' ? id : null;
    setAmbiance(dernierPartiel, instantane);
  }

  // --- Masques de raccord (4.4) ---
  // Couleur des masques « noir » (3) et « portail » (8), SPEC_V3 §3.5 : hex sRGB (ou THREE.Color), écrite en
  // espace d'affichage. Appelée à chaque image par le moteur : la chaîne n'est relue que si elle change.
  const _cMasque = new THREE.Color();
  const _rgbMasque = { r: 0, g: 0, b: 0 };
  let hexMasque = null;
  function setCouleurMasque(hex) {
    if (hex && hex.isColor) {
      _cMasque.copy(hex);
      hexMasque = null;
    } else {
      if (hex === hexMasque) return;
      hexMasque = hex;
      if (typeof hex === 'number' && Number.isFinite(hex)) _cMasque.setHex(hex);
      else if (typeof hex === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex.trim())) _cMasque.set(hex.trim());
      else _cMasque.setHex(0x08090D);                // fond de nuit du studio sombre
    }
    _cMasque.getRGB(_rgbMasque, THREE.SRGBColorSpace);
    uni.uMasqueCouleur.value.set(_rgbMasque.r, _rgbMasque.g, _rgbMasque.b);
  }
  // (ancien centre du passage par la ligne : le type 8 ne le lit plus ; gardé pour compatibilité)
  function setCentreMasque(x, y) {
    uni.uMasqueCentre.value.set(Number.isFinite(+x) ? Math.min(1, Math.max(0, +x)) : 0.5, Number.isFinite(+y) ? Math.min(1, Math.max(0, +y)) : 0.5);
  }
  // apres (facultatif) : true quand le chapitre affiché est déjà le suivant ; sinon déduit de m.
  function setMasque(type, m, apres) {
    let t = typeof type === 'number' ? (type | 0) : (TYPES_MASQUE[type] || 0);
    if (t < 0 || t > 8) t = 0;
    if (t === 2 && (attenue || reduit)) t = 3;
    let v = Math.min(1, Math.max(0, num(+m, 0)));
    if (!t) v = 0;
    if (t !== masque.type) masque.apresInfere = 0;
    masque.type = t;
    masque.m = v;
    if (apres !== undefined && apres !== null) {
      masque.apres = (apres === true || apres > 0) ? 1 : 0;
    } else {
      if (v >= 0.995) masque.apresInfere = 1;
      else if (v <= 0.001) masque.apresInfere = 0;
      masque.apres = masque.apresInfere;
    }
  }

  // --- Voile de flash ---
  function setFlash(v) {
    const x = Math.min(0.22, Math.max(0, num(+v, 0)));
    if (x <= 0.0001) return;
    if (voile.phase === 1) { voile.pic = Math.max(voile.pic, x); return; }
    if (temps - debutImpulsion < 0.6) return;            // une seule impulsion par frappe
    if (x > voile.valeur + 0.005) {
      voile.pic = x;
      voile.phase = 1;
      debutImpulsion = temps;
    }
  }

  function majVoile(dt) {
    if (voile.phase === 1) {
      voile.valeur += (voile.pic / 0.05) * dt;           // montée en 50 ms
      if (voile.valeur >= voile.pic) { voile.valeur = voile.pic; voile.phase = 2; }
    } else if (voile.phase === 2) {
      voile.valeur -= (voile.pic / 0.17) * dt;           // retombée en 170 ms, sans rebond
      if (voile.valeur <= 0) { voile.valeur = 0; voile.pic = 0; voile.phase = 0; }
    }
  }

  // --- Modulations temporaires ---
  // mods : { bloom (+force), bloomMin (force absolue minimale), exposition (× facteur) | ev (+EV),
  //          ca (valeur absolue), saturation (× facteur) }
  // duree : secondes de maintien (puis retombée λ = 8), ou { bloom, exposition, ca, saturation }.
  let dernierExplicite = -10;
  function moduler(mods = {}, duree = 0.2, _auto = false) {
    const m = mods || {};
    const dd = typeof duree === 'number'
      ? { bloom: duree, exposition: duree, ca: duree, saturation: duree }
      : Object.assign({ bloom: 0.2, exposition: 0.2, ca: 0.2, saturation: 0.2 }, duree || {});
    let expo = num(m.exposition, 1);
    if (typeof m.ev === 'number') expo *= Math.pow(2, m.ev);
    let bl = num(m.bloom, 0);
    if (typeof m.bloomMin === 'number') bl = Math.max(bl, m.bloomMin - cible.bloom.force);
    const e = {
      bloom: bl, expo, ca: Math.max(0, num(m.ca, 0)), sat: num(m.saturation, 1), auto: !!_auto,
      debut: temps,
      finBloom: temps + num(dd.bloom, 0.2), finExpo: temps + num(dd.exposition, 0.2),
      finCa: temps + num(dd.ca, 0.2), finSat: temps + num(dd.saturation, 0.2), fin: 0,
    };
    e.fin = Math.max(e.finBloom, e.finExpo, e.finCa, e.finSat);
    // Un appel explicite du moteur pour un flash remplace la modulation automatique toute
    // récente (déclenchée par l'événement `eclair` du bus) : jamais de double comptage.
    if (!_auto && (bl > 0 || expo > 1)) {
      dernierExplicite = temps;
      for (let i = modulations.length - 1; i >= 0; i--) {
        if (modulations[i].auto && temps - modulations[i].debut < 0.35) modulations.splice(i, 1);
      }
    }
    if (modulations.length >= 16) modulations.shift();
    modulations.push(e);
  }

  function majModulations(dt) {
    let bb = 0, ee = 1, cc = 0, ss = 1;
    for (let i = modulations.length - 1; i >= 0; i--) {
      const e = modulations[i];
      if (temps >= e.fin) { modulations.splice(i, 1); continue; }
      if (temps < e.finBloom) bb += e.bloom;
      if (temps < e.finExpo) ee *= e.expo;
      if (temps < e.finCa) cc = Math.max(cc, e.ca);
      if (temps < e.finSat) ss = Math.min(ss, e.sat);
    }
    modBloom = damp(modBloom, bb, bb > modBloom ? 40 : 8, dt);
    modExpo = damp(modExpo, ee, ee > modExpo ? 40 : 8, dt);
    modCa = damp(modCa, cc, cc > modCa ? 40 : 8, dt);
    modSat = damp(modSat, ss, ss < modSat ? 40 : 8, dt);
  }

  // Raccourcis (4.3) : flash d'éclair et impact de l'intro
  // Flash : bloom +0,35 pendant 200 ms, exposition × 1,32 (+0,4 EV) pendant 70 ms ;
  // aberration 0,005 sur les frappes proches (retombée ≈ 0,4 s). f : poids de proximité.
  function modulerFlash(f, proche, auto, attenueFrappe = false) {
    const att = attenueFrappe || attenue || reduit;
    const k = Math.min(1, Math.max(0, f)) * (att ? 0.5 : 1);   // mode atténué : intensité × 0,5
    if (k <= 0.001) return;
    moduler({ bloom: 0.35 * k }, 0.2, auto);
    moduler({ exposition: 1 + 0.32 * k }, 0.07, auto);
    if (proche && !att) moduler({ ca: 0.005 }, 0.05, auto);
  }
  function eclair(force = 1, proche = false) {
    const f = Math.min(1, Math.max(0, num(force, 1)));
    modulerFlash(f, proche, false);
    setFlash(0.22 * f);
  }
  // Impact de l'intro (2.2) : aberration 0,005 (retombée 0,4 s), +0,4 EV pendant 80 ms, bloom à 1,3
  // pendant 200 ms. Rien avec prefers-reduced-motion (ni voile, ni flash).
  function impact() {
    if (reduit) return;
    moduler({ ca: 0.005, bloomMin: 1.3, ev: 0.4 }, { ca: 0.06, bloom: 0.2, exposition: 0.08 });
  }

  // Événement `eclair` du bus (eclairs.js) : modulation automatique, sauf si le moteur vient de
  // la demander lui-même (dédoublonnage dans moduler).
  function surEclairBus(ev) {
    if (o.autoEclair === false) return;
    if (temps - dernierExplicite < 0.35) return;
    const d = (ev && ev.detail) || {};
    const dist = num(d.distance, 300);
    const proche = !!d.proche;
    const t = Math.min(1, Math.max(0, (dist - 60) / 390));
    const f = proche ? 1 : 1 - 0.55 * t * t * (3 - 2 * t);   // même pondération que la lumière d'éclair
    modulerFlash(f, proche, true, !!d.attenue);
  }

  // --- Divers réglages ---
  function setAssombrir(v) { assombrirCible = Math.min(1, Math.max(0, num(+v, 0))); }
  function setLetterbox(v) { letterboxManuel = Math.min(0.2, Math.max(0, num(+v, 0))); }
  function setAttenue(v) {
    attenue = !!v;
    if (attenue) { voile.valeur = 0; voile.pic = 0; voile.phase = 0; }
  }
  function setDegradation(dg = {}) {
    const avantQuart = degr.bloomQuart;
    if ('sansCA' in dg) degr.sansCA = !!dg.sansCA;
    if ('bloomQuart' in dg) degr.bloomQuart = !!dg.bloomQuart;
    if ('sansHachures' in dg) degr.sansHachures = !!dg.sansHachures;
    if (avantQuart !== degr.bloomQuart && bloom) {
      const [pw, ph] = taillePhys();
      bloom.setSize(pw, ph);
    }
  }
  // n crans de 7.2 : 1 aberration, 2 bloom au quart, (3 pluie, 4 DPR : hors post), 5 hachures d'écran
  function setNiveauDegradation(n) {
    const k = Math.max(0, n | 0);
    setDegradation({ sansCA: k >= 1, bloomQuart: k >= 2, sansHachures: k >= 5 });
  }
  function setQualite(q) {
    const nq = q === 'basse' ? 'basse' : 'haute';
    U.uQualite.value = nq === 'haute' ? 1 : 0;
    if (nq === qualite) return;
    qualite = nq;
    detruire();
    construire();
  }
  function setCamera(cam) { if (cam) { camera = cam; if (passeRendu) passeRendu.camera = cam; } }
  function setScene(sc) { if (sc) { scene = sc; if (passeRendu) passeRendu.scene = sc; } }

  // Précompilation dans la configuration réelle du rendu (cible flottante : sans tone mapping).
  // Sans cela, les programmes compilés « vers l'écran » seraient recompilés à la première image.
  // renderer.compile (r160) prépare TOUS les matériaux du sous-graphe, même ceux qui ne sont jamais
  // dessinés : les proxys de survol (material.visible = false) coûtaient deux programmes à eux seuls.
  // On les écarte le temps de l'appel synchrone (compileAsync appelle compile tout de suite).
  async function compiler(objet, cam, sceneCible) {
    const racine = objet || scene;
    const ecartes = [];
    try {
      racine.traverse((o) => {
        const m = o.material;
        if (!m) return;
        const invisible = Array.isArray(m) ? m.length > 0 && m.every((x) => x && x.visible === false) : m.visible === false;
        if (invisible) { ecartes.push(o, m); o.material = null; }
      });
    } catch (e) { /* parcours impossible : on compile tout */ }
    const avant = renderer.getRenderTarget();
    renderer.setRenderTarget(rtMsaa);
    let p = null;
    try {
      if (typeof renderer.compileAsync === 'function') p = renderer.compileAsync(racine, cam || camera, sceneCible || scene);
      else renderer.compile(racine, cam || camera, sceneCible || scene);
    } finally {
      renderer.setRenderTarget(avant);
      for (let i = 0; i < ecartes.length; i += 2) ecartes[i].material = ecartes[i + 1];
    }
    if (p) await p;
  }

  // Une image complète : compile les programmes des passes
  function prechauffer() { rendre(1 / 60); }

  // --- Mesure de la luminance moyenne (panneau ?debug) ---
  const pixels = new Uint8Array(32 * 32 * 4);
  let rtMesure = null;
  let derniereLum = 0;
  let mesureActive = !!o.mesure;
  let derniereMesure = -10;

  // surEcran (mesure périodique, appelée juste AVANT composer.render) : la finition est dessinée en
  // 32 × 32 dans le coin de l'écran puis relue, et l'image complète la recouvre aussitôt. Même
  // programme que l'affichage : une cible de rendu impose une variante « linéaire » de plus (budget
  // de programmes, §6.12), sans effet sur ce shader qui n'inclut ni tone mapping ni espace colorimétrique.
  // Même entrée, mêmes uniforms, même définition : la valeur mesurée ne change pas.
  // Appel externe (api.mesurerLuminance) : cible de 32² hors écran, sans toucher l'image affichée.
  const vpMesure = new THREE.Vector4();
  function mesurerLuminance(surEcran) {
    if (!derniereEntree || !passeFinition) return derniereLum;
    const avant = renderer.getRenderTarget();
    const rx = uni.uResolution.value.x, ry = uni.uResolution.value.y;
    const ecran = surEcran === true;
    let ciseaux = false;
    if (ecran) { renderer.getViewport(vpMesure); ciseaux = renderer.getScissorTest(); }
    try {
      uni.tDiffuse.value = derniereEntree.texture;
      uni.uResolution.value.set(32, 32);
      if (ecran) {
        const gl = renderer.getContext();
        const pr = renderer.getPixelRatio() || 1;
        renderer.setRenderTarget(null);
        renderer.setScissorTest(false);
        renderer.setViewport(0, 0, 32.5 / pr, 32.5 / pr);
        passeFinition.fsQuad.render(renderer);
        gl.readPixels(0, 0, 32, 32, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      } else {
        if (!rtMesure) rtMesure = new THREE.WebGLRenderTarget(32, 32, { type: THREE.UnsignedByteType, depthBuffer: false });
        renderer.setRenderTarget(rtMesure);
        passeFinition.fsQuad.render(renderer);
        renderer.readRenderTargetPixels(rtMesure, 0, 0, 32, 32, pixels);
      }
      let s = 0;
      for (let i = 0; i < pixels.length; i += 4) s += 0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2];
      derniereLum = s / (1024 * 255);
    } catch (e) {
      /* lecture impossible : on garde la dernière valeur */
    } finally {
      uni.uResolution.value.set(rx, ry);
      if (ecran) { renderer.setViewport(vpMesure); renderer.setScissorTest(ciseaux); }
      renderer.setRenderTarget(avant);
    }
    return derniereLum;
  }
  function activerMesure(v = true) { mesureActive = !!v; }

  // --- Rendu d'une image ---
  function rendre(dt) {
    if (!composer) return;
    const pas = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 0.1) : 1 / 60;
    temps += pas;
    synchroniserTaille();

    // Exposition écrite directement sur le renderer par le moteur (4.1) : elle devient la base,
    // tout de suite (le moteur garde la main ; setAmbiance la reprend ensuite).
    const expoExt = renderer.toneMappingExposure;
    if (expoEcrite !== null && Number.isFinite(expoExt) && Math.abs(expoExt - expoEcrite) > 1e-5) {
      cible.exposition = expoExt;
      courant.exposition = expoExt;
      expoExterne = expoExt;
    } else if (expoExterne !== null) {
      cible.exposition = expoExterne;
    }

    // ambiance : amortie, ou instantanée sous un masque opaque (coupe d'un raccord)
    if (masque.m >= 0.98 && masque.type !== 7) copierPost(courant, cible);
    else amortirPost(courant, cible, 6, pas);

    majModulations(pas);
    majVoile(pas);
    assombrir = damp(assombrir, assombrirCible, 6, pas);

    const basse = qualite === 'basse';
    const mm = masque.m;
    const sm = mm * mm * (3 - 2 * mm);

    // exposition (l'OutputPass la lit sur le renderer) ; la brume descend à 0,6 au pic
    let expo = courant.exposition * modExpo;
    if (masque.type === 1) expo *= 1 - 0.4 * sm;
    renderer.toneMappingExposure = expo;
    expoEcrite = expo;

    // Intégration : la table 4.3 a été réglée sur un banc sans vraies scènes. Dans les scènes réelles,
    // les surfaces éclairées (1 à 3 en HDR) passent le seuil de 0,8 à 0,9 et l'UnrealBloomPass (5 mips
    // sommés) voile tout l'écran : luminance mesurée de 0,22 à 0,67 au lieu de 0,10–0,16 (D4).
    // Facteurs globaux, la table reste la référence relative entre chapitres.
    // OMEGA (sombre) : défaut 1,1 / 0,8 → force ≈ 0,72, seuil 1,2 : le corps du Trait (luma ≈ 1,9 en HDR) et ses
    // étincelles rayonnent ; une surface claire éclairée (≈ 1,0) reste nette.
    // SPEC_V3 §1.4 : palier basse, bloom à 0 (passe désactivée)
    bloom.strength = Math.max(0, (courant.bloom.force * BLOOM_FORCE + modBloom) * (basse ? 0 : 1));
    bloom.radius = courant.bloom.rayon;
    bloom.threshold = courant.bloom.seuil * BLOOM_SEUIL;
    bloom.enabled = bloom.strength > 0.001;

    uni.uTemps.value = temps;
    uni.uCA.value = (basse || degr.sansCA) ? 0 : Math.max(courant.ca, modCa);
    uni.uContraste.value = courant.contraste;
    uni.uLift.value.set(courant.lift[0], courant.lift[1], courant.lift[2]);
    uni.uGain.value.set(courant.gain[0], courant.gain[1], courant.gain[2]);
    uni.uSaturation.value = courant.saturation * modSat;
    uni.uHachures.value = degr.sansHachures ? 0 : courant.hachures * (basse ? 1.2 : 1);
    uni.uVignette.value = courant.vignette;
    uni.uAssombrir.value = assombrir;
    uni.uFlash.value = (attenue || reduit) ? 0 : Math.min(0.22, voile.valeur);
    // SPEC_V3 §3.5 : aucun masque n'ajoute de bandes noires
    uni.uLetterbox.value = Math.max(courant.letterbox, letterboxManuel);
    uni.uGrain.value = Math.min(0.04, courant.grain) * (basse ? 0.8 : 1);
    uni.uMasqueType.value = mm > 0.0005 ? masque.type : 0;
    uni.uMasque.value = mm;
    uni.uMasqueApres.value = masque.apres;

    // mesure (?debug) avant l'image : le coin de 32 × 32 px dessiné à l'écran est recouvert aussitôt
    if (mesureActive && temps - derniereMesure >= 2) {
      derniereMesure = temps;
      mesurerLuminance(true);
    }

    // la scène est toujours rendue dans la cible MSAA
    if (composer.readBuffer !== rtMsaa) composer.swapBuffers();
    composer.render(pas);
  }

  // --- Bus (6.9.2) ---
  const ecoutes = [];
  if (o.bus && typeof o.bus.addEventListener === 'function') {
    const on = (nom, f) => { o.bus.addEventListener(nom, f); ecoutes.push([nom, f]); };
    on('eclairs:mode', (e) => setAttenue(!!(e && e.detail && e.detail.attenue)));
    on('fiche:ouvrir', () => setAssombrir(0.4));
    on('fiche:fermer', () => setAssombrir(0));
    on('eclair', surEclairBus);
    // changement de chapitre : la table 4.3 du nouveau chapitre sert de base (instantané sous le masque)
    on('chapitre', (e) => {
      const id = e && e.detail && e.detail.id;
      if (typeof id === 'string' && POST_PAR_CHAPITRE[id] && id !== idChapitre) setChapitre(id, masque.m >= 0.9);
    });
  }

  function dispose() {
    detruire();
    if (rtMesure) { rtMesure.dispose(); rtMesure = null; }
    for (const [nom, f] of ecoutes) { try { o.bus.removeEventListener(nom, f); } catch (e) { /* rien */ } }
    ecoutes.length = 0;
    try { if (mq && mq.removeEventListener) mq.removeEventListener('change', surMq); } catch (e) { /* rien */ }
  }

  return {
    get composer() { return composer; },
    get passes() { return { rendu: passeRendu, bloom, sortie: passeSortie, fxaa: passeFxaa, finition: passeFinition }; },
    get cibleRendu() { return rtMsaa; },
    get qualite() { return qualite; },
    get attenue() { return attenue || reduit; },
    get luminance() { return derniereLum; },
    get masque() { return { type: masque.type, m: masque.m, apres: masque.apres }; },
    get flash() { return uni.uFlash.value; },
    get etat() {
      return {
        exposition: renderer.toneMappingExposure, bloom: bloom ? bloom.strength : 0, ca: uni.uCA.value,
        saturation: uni.uSaturation.value, letterbox: uni.uLetterbox.value, flash: uni.uFlash.value,
        masque: masque.type, m: masque.m, chapitre: idChapitre, qualite, degradation: Object.assign({}, degr),
      };
    },
    rendre,
    render: rendre,
    setTaille,
    setSize: setTaille,
    redimensionner: setTaille,
    setDpr,
    setPixelRatio: setDpr,
    setAmbiance,
    configurer: setAmbiance,
    appliquer: setAmbiance,
    setChapitre,
    setMasque,
    setCouleurMasque,
    setCentreMasque,
    setFlash,
    setAssombrir,
    setLetterbox,
    moduler: (mods, duree) => moduler(mods, duree, false),   // ctx.post.moduler (6.6.2)
    eclair,
    impact,
    setAttenue,
    setDegradation,
    setNiveauDegradation,
    setQualite,
    setCamera,
    setScene,
    compiler,
    prechauffer,
    mesurerLuminance: () => mesurerLuminance(false),
    activerMesure,
    dispose,
  };
}

export default creerPost;
