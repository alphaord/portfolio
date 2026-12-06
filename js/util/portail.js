// js/util/portail.js — Le « Seuil » : feuille au format A, cadre blanc, champ de couleur en fausse profondeur
// (lot C, SPEC_V3 §2.3, §2.4, §9.0). Utilisé par le hub (lot D), Code (lot E) et les mondes du lot C.
// Mode sombre (02/12) : le cadre clair (mats.blanc #E9ECF2) se détache de la nuit ; le filet encre reste posé
// SUR ce cadre clair (jamais flottant). Les noms de maillage (seuil-cadre, seuil-filet, seuil-champ) sont un
// contrat : le hub réassigne ses matériaux par nom. Champ : accent / second de MONDES (charte sombre).
//
// Origine du groupe = centre de l'ouverture ; le seuil regarde +z (on le traverse vers −z).
//  - cadre : rectangle arrondi 3,96 × 5,45 (r 0,16) percé de 3,60 × 5,09 (r 0,08), extrudé sur 0,36 m (biseau
//    0,02), centré sur z = 0, matériau blanc ;
//  - filet : quatre barres encre de 0,025 m le long de l'ouverture, à z = +0,17 ;
//  - champ : plan 3,60 × 5,09 (rapport A, 1:√2), ShaderMaterial « portail-vue-v2 » OPAQUE (un seul programme
//    pour tous les seuils, réglages par uniforms) ;
//    OMEGA (04/12) : v1 → v2. Le champ montre une vraie illustration du monde : fond procédural (dégradé, grille,
//    rayons…) + trois couches dessinées au Canvas 2D par portail-illus.js (fond, plan médian, avant) posées à des
//    profondeurs différentes via couche(d) (parallaxe), + éléments animés dans le shader (curseur, bulles, tête de
//    lecture, cube, étincelles). Textures partagées par tous les seuils d'un même monde (comptage de références) ;
//    uniforms des couches liés PAR RÉFÉRENCE (uC0..uC2, uProf, uEch, uParamA, uParamB, uParamC) ;
//  - ombre douce : empreinte 4,2 × 1,1, k 0,16, en (x, ·, z + 0,3), si `ombres` est fourni.
// Survol (setSurvol) : le groupe avance de 0,30 m vers +z (λ 10), uSurvol → 1 (λ 12), k de l'ombre −0,04,
// échelle du corps (cadre + filet + champ) 1,03. Le chapitre enregistre lui-même groupe auprès de ctx.interactif.
// Proximité : uProximite = 1 − smoothstep(2, 4,5, distance caméra ↔ centre) ; de près le champ est un aplat exact
// de l'accent, la couleur du masque de traversée (§3) : aucune couture à la bascule.
// OMEGA (04/12, relecture) : smoothstep(2, 7) → smoothstep(2, 4,5) : l'illustration garde tout son contraste
// jusqu'à 4,5 m (à 5 m elle était déjà mêlée à 35 % d'accent) ; l'aplat reste EXACT à 2 m et moins. Le masque
// « portail » du moteur est piloté par le défilement (plein à |écart| ≤ 1,5 vh, la caméra est alors à ~2 m de
// l'ouverture) et se pose sur tout l'écran : la bascule se fait toujours sous un aplat plein.
//
// Écarts assumés :
//  - le biseau resserre la paroi de l'ouverture de 0,02 m par côté (3,56 × 5,05) : le filet est centré sur cette
//    paroi (sinon il serait enfoui dans le cadre) et le champ (3,60 × 5,09) s'y glisse de 0,02 m (aucune fente) ;
//  - l'échelle 1,03 du survol s'applique au cadre, au filet ET au champ (sinon une fente claire s'ouvrirait
//    entre le champ et la paroi) ;
//  - la vitesse d'animation × 2 au survol passe par uPhase (temps ajouté, propre à chaque seuil) : uTemps reste
//    U.uTemps par référence, sans saut de phase quand le survol change.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, damp, smoothstep } from './anim.js';
import { U } from './uniformes.js';
import { MONDES, creerMateriaux } from './studio.js';
import { prendreIllus, rendreIllus } from './portail-illus.js';

// ---------------------------------------------------------------- dimensions (m)
const CADRE = { l: 3.96, h: 5.45, r: 0.16, trouL: 3.60, trouH: 5.09, trouR: 0.08, profondeur: 0.36, biseau: 0.02 };
const FILET = { epaisseur: 0.025, z: 0.17 };
const OMBRE = { rx: 4.2, rz: 1.1, k: 0.16, kSurvol: 0.04, dz: 0.3 };
const SURVOL = { avance: 0.30, echelle: 0.03, lambda: 10, lambdaChamp: 12 };

// uMonde : 0 code, 1 depthblitz, 2 video, 3 design, 4 contact, 5 hub
const MODES = { code: 0, depthblitz: 1, video: 2, design: 3, contact: 4, hub: 5 };

// ---------------------------------------------------------------- shader « portail-vue-v2 » (§2.4 ; OMEGA (04/12) : illustrations)

const VUE_VS = /* glsl */`
#include <common>
#include <fog_pars_vertex>
varying vec2 vPos;
varying vec3 vVue;
void main() {
	vPos = position.xy;
	// caméra dans le repère de l'objet (WebGL2 : inverse)
	vec3 camObj = ( inverse( modelMatrix ) * vec4( cameraPosition, 1.0 ) ).xyz;
	vVue = position - camObj;
	vec4 mvPosition = modelViewMatrix * vec4( position, 1.0 );
	gl_Position = projectionMatrix * mvPosition;
	#include <fog_vertex>
}
`;

const VUE_FS = /* glsl */`
#include <common>
#include <fog_pars_fragment>
uniform int uMonde;
uniform vec3 uAccent;
uniform vec3 uSecond;
uniform float uSurvol;
uniform float uProximite;
uniform float uTemps;
uniform float uPhase;
// OMEGA (04/12) : illustrations (portail-illus.js) : trois couches par monde, partagées par référence
uniform sampler2D uC0;      // fond
uniform sampler2D uC1;      // plan médian
uniform sampler2D uC2;      // avant
uniform vec3 uProf;         // profondeur de chaque couche (m derrière la feuille)
uniform vec3 uEch;          // demi-taille de chaque couche / DEMI
uniform vec4 uParamA;       // éléments animés (m, repère de leur couche) : voir portail-illus.js
uniform vec4 uParamB;
uniform vec4 uParamC;       // OMEGA (04/12, relecture) : frappe (Code), barre de progression de l'aperçu (Vidéo)
varying vec2 vPos;
varying vec3 vVue;

const vec2 DEMI = vec2( 1.80, 2.545 );

// point de la couche située d m derrière la feuille, vu à travers ce fragment (fausse profondeur)
vec2 couche( float d ) {
	return vPos + vVue.xy * ( d / max( - vVue.z, 0.05 ) );
}
// taille d'un pixel (m) dans une couche
float taillePx( vec2 q ) {
	return max( 0.70710678 * length( fwidth( q ) ), 1e-5 );
}
// sRGB → linéaire (constantes de la maquette écrites en hex)
vec3 lin( vec3 c ) {
	return mix( c / 12.92, pow( ( c + 0.055 ) / 1.055, vec3( 2.4 ) ), step( vec3( 0.04045 ), c ) );
}
float hash11( float n ) {
	return fract( sin( n * 127.1 + 311.7 ) * 43758.5453 );
}
float sdBoite( vec2 p, vec2 b ) {
	vec2 d = abs( p ) - b;
	return length( max( d, 0.0 ) ) + min( max( d.x, d.y ), 0.0 );
}
float sdSegment( vec2 p, vec2 a, vec2 b ) {
	vec2 pa = p - a;
	vec2 ba = b - a;
	float h = clamp( dot( pa, ba ) / max( dot( ba, ba ), 1e-8 ), 0.0, 1.0 );
	return length( pa - ba * h );
}
// surface pleine (distance signée en m), bord lissé sur un pixel
float plein( float sd, float px ) {
	return 1.0 - smoothstep( - 0.5 * px, 0.5 * px, sd );
}
// trait de demi-largeur « demi » (m) ; plus fin qu'un pixel : un pixel atténué
float trace( float d, float demi, float px ) {
	float w = max( demi, 0.5 * px );
	return ( 1.0 - smoothstep( w - 0.5 * px, w + 0.5 * px, d ) ) * ( demi / w );
}
// grille de pas « pas » (m), traits de « largeurPx » pixels
float grille( vec2 q, float pas, float largeurPx, float px ) {
	vec2 g = abs( fract( q / pas + 0.5 ) - 0.5 ) * pas;
	return trace( min( g.x, g.y ), 0.5 * largeurPx * px, px );
}

// OMEGA (04/12) : texel d'une couche illustrée (q : point de la couche, e : demi-taille / DEMI). RVB linéaire
// prémultiplié (la ligne 0 de la toile est en haut : v retourné). OMEGA (04/12, relecture) : rien hors de la couche
// (ClampToEdge + mipmaps étiraient la dernière ligne de texels quand la parallaxe sort de la couche)
vec4 lire( sampler2D t, vec2 q, float e ) {
	vec2 uv = vec2( 0.5 ) + vec2( 0.5, - 0.5 ) * q / ( DEMI * e );
	vec4 c = texture2D( t, uv );
	vec2 m = step( abs( uv - 0.5 ), vec2( 0.5 ) );
	return c * ( m.x * m.y );
}
// pose une couche prémultipliée ; α × A au survol
vec3 poser( vec3 col, vec4 c, float A ) {
	return col * ( 1.0 - clamp( c.a * A, 0.0, 1.0 ) ) + c.rgb * A;
}
// clignotement doux (curseurs), période ~1,1 s
float clignote( float t ) {
	return clamp( sin( 6.2831853 * t * 0.9 ) * 5.0 + 0.5, 0.0, 1.0 );
}
// petit rectangle animé (curseur) : atténué quand il devient plus fin qu'un pixel (pas de scintillement de loin)
float curseur( vec2 q, vec4 r, float px ) {
	return plein( sdBoite( q - r.xy, r.zw ), px ) * clamp( 2.0 * r.z / px, 0.0, 1.0 );
}
// éclat à quatre branches, rayon R (m)
float eclat( vec2 p, float R, float px ) {
	vec2 a = abs( p );
	float w = max( 0.05 * R, 0.6 * px );
	float h = exp( - a.y / w ) * max( 1.0 - a.x / R, 0.0 );
	float v = exp( - a.x / w ) * max( 1.0 - a.y / R, 0.0 );
	return clamp( max( h, v ) + exp( - dot( p, p ) / ( 0.03 * R * R ) ), 0.0, 1.0 );
}
// bulles qui montent : anneau, voile et reflet ; graine, échelle de taille, px
// OMEGA (04/12, relecture) : x d'abord, rejet immédiat des colonnes lointaines (la plupart des tours s'arrêtent
// après un hash et un sin)
float bulles( vec2 q, float t, float graine, float ech, float px ) {
	float a = 0.0;
	float rMax = ech * 0.062 + 2.0 * px;
	for ( int i = 0; i < 12; i ++ ) {
		float fi = float( i ) + graine;
		float x = ( hash11( fi + 1.0 ) * 2.0 - 1.0 ) * 2.0 + 0.05 * sin( t * 1.3 + fi * 2.1 );
		if ( abs( q.x - x ) > rMax ) continue;
		float v = 0.16 + 0.20 * hash11( fi + 21.0 );
		float r = ech * ( 0.022 + 0.040 * hash11( fi + 41.0 ) );
		float y = mod( hash11( fi + 61.0 ) * 6.8 + t * v, 6.8 ) - 3.4;
		vec2 p = q - vec2( x, y );
		float d = length( p );
		if ( d > r + 2.0 * px ) continue;
		a = max( a, trace( abs( d - r ), max( 0.11 * r, 0.003 ), px ) * 0.95 );
		a = max( a, plein( d - r, px ) * 0.16 );
		a = max( a, plein( length( p + vec2( 0.38, - 0.38 ) * r ) - 0.24 * r, px ) );
	}
	return a;
}
// cube en fil de fer : projection d'un sommet (rotation y puis inclinaison x, légère perspective)
vec2 sommetCube( vec3 c, float ca, float sa ) {
	vec3 r = vec3( ca * c.x + sa * c.z, c.y, - sa * c.x + ca * c.z );
	r = vec3( r.x, 0.8525 * r.y - 0.5227 * r.z, 0.5227 * r.y + 0.8525 * r.z );
	return r.xy * ( 3.6 / ( 3.6 - r.z ) );
}
// distance aux 12 arêtes (x) et aux 8 sommets (y), en unités de demi-arête
vec2 cubeFil( vec2 p, float ang ) {
	float ca = cos( ang ), sa = sin( ang );
	vec2 s0 = sommetCube( vec3( -1.0, -1.0, -1.0 ), ca, sa );
	vec2 s1 = sommetCube( vec3( 1.0, -1.0, -1.0 ), ca, sa );
	vec2 s2 = sommetCube( vec3( -1.0, 1.0, -1.0 ), ca, sa );
	vec2 s3 = sommetCube( vec3( 1.0, 1.0, -1.0 ), ca, sa );
	vec2 s4 = sommetCube( vec3( -1.0, -1.0, 1.0 ), ca, sa );
	vec2 s5 = sommetCube( vec3( 1.0, -1.0, 1.0 ), ca, sa );
	vec2 s6 = sommetCube( vec3( -1.0, 1.0, 1.0 ), ca, sa );
	vec2 s7 = sommetCube( vec3( 1.0, 1.0, 1.0 ), ca, sa );
	float d = min( min( sdSegment( p, s0, s1 ), sdSegment( p, s2, s3 ) ), min( sdSegment( p, s4, s5 ), sdSegment( p, s6, s7 ) ) );
	d = min( d, min( min( sdSegment( p, s0, s2 ), sdSegment( p, s1, s3 ) ), min( sdSegment( p, s4, s6 ), sdSegment( p, s5, s7 ) ) ) );
	d = min( d, min( min( sdSegment( p, s0, s4 ), sdSegment( p, s1, s5 ) ), min( sdSegment( p, s2, s6 ), sdSegment( p, s3, s7 ) ) ) );
	float v = min( min( min( length( p - s0 ), length( p - s1 ) ), min( length( p - s2 ), length( p - s3 ) ) ),
		min( min( length( p - s4 ), length( p - s5 ) ), min( length( p - s6 ), length( p - s7 ) ) ) );
	return vec2( d, v );
}

vec3 motif() {
	float A = mix( 1.0, 1.1, clamp( uSurvol, 0.0, 1.0 ) );   // motif α × 1,1 au survol
	float t = uTemps + uPhase;                                // animation × 2 au survol (uPhase)
	float gy = clamp( vPos.y / ( 2.0 * DEMI.y ) + 0.5, 0.0, 1.0 );   // 0 en bas de la feuille, 1 en haut
	vec3 col = uAccent;

	if ( uMonde == 0 ) {
		// Code : blurple éclairé par le haut, halo derrière l'éditeur, grille fine (d 2,2) ; couches : fenêtre voisine et
		// glyphes lointains (d 1,3), éditeur (d 0,55) avec curseur qui clignote, terminal et glyphes proches (d 0,22)
		col = uAccent * mix( 0.80, 1.06, gy );
		vec2 qh = couche( 1.6 ) - vec2( 0.0, 0.25 );
		col = mix( col, lin( vec3( 0.682, 0.710, 1.0 ) ), 0.30 * exp( - dot( qh / vec2( 1.7, 1.5 ), qh / vec2( 1.7, 1.5 ) ) ) );
		vec2 qg = couche( 2.2 );
		float pg = taillePx( qg );
		// OMEGA (04/12, relecture) : grille atténuée loin de l'éditeur (vignette radiale) : les bords redeviennent du
		// blurple propre, l'éditeur ressort
		vec2 qv = qg / vec2( 2.2, 2.8 );
		float vg = exp( - dot( qv, qv ) );
		col = mix( col, uSecond, clamp( grille( qg, 0.2, 1.0, pg ) * 0.07 * vg * A, 0.0, 1.0 ) );
		col = mix( col, uSecond, clamp( grille( qg, 1.0, 1.3, pg ) * 0.15 * vg * A, 0.0, 1.0 ) );
		// OMEGA (04/12, relecture) : les plans lointain et proche dérivent doucement, à des phases différentes
		vec2 q0 = couche( uProf.x ) - 0.03 * vec2( sin( t * 0.31 ), cos( t * 0.23 ) );
		col = poser( col, lire( uC0, q0, uEch.x ), A );
		vec2 q1 = couche( uProf.y );
		col = poser( col, lire( uC1, q1, uEch.y ), A );
		// OMEGA (04/12, relecture) : la ligne courante s'écrit (boucle de 7 s : frappe 3,5 s, pause, effacement 0,6 s),
		// caractère par caractère ; à droite du curseur, la bande reprend la couleur de la ligne surlignée (#262A52).
		// uParamC = (début du texte, chasse, nombre de caractères, demi-hauteur de bande) ; curseur plein en frappe.
		float p1 = taillePx( q1 );
		float cyc = fract( t / 7.0 );
		float tape = clamp( cyc / 0.5, 0.0, 1.0 ) * ( 1.0 - clamp( ( cyc - 0.86 ) / 0.08, 0.0, 1.0 ) );
		float nT = floor( tape * uParamC.z + 0.5 );
		float xr = uParamC.x + nT * uParamC.y;
		float bandeL = step( 1e-5, uParamC.w ) * step( abs( q1.y - uParamA.y ), uParamC.w )
			* smoothstep( xr - 0.5 * p1, xr + 0.5 * p1, q1.x ) * step( q1.x, uParamC.x + ( uParamC.z + 1.0 ) * uParamC.y );
		col = mix( col, lin( vec3( 0.149, 0.165, 0.322 ) ) * A, bandeL );
		float enFrappe = 1.0 - step( 0.5, cyc ) + step( 0.86, cyc ) * ( 1.0 - step( 0.94, cyc ) );
		vec4 rc = vec4( uParamA.x - ( uParamC.z - nT ) * uParamC.y, uParamA.yzw );
		col = mix( col, uSecond, curseur( q1, rc, p1 ) * max( clignote( t ), enFrappe ) );
		vec2 q2 = couche( uProf.z ) - vec2( 0.02 * sin( t * 0.27 + 1.0 ), 0.035 * sin( t * 0.8 ) );
		col = poser( col, lire( uC2, q2, uEch.z ), A );
		// curseur du terminal déphasé (les deux curseurs ne clignotent plus ensemble)
		col = mix( col, lin( vec3( 0.494, 0.906, 0.529 ) ), curseur( q2, uParamB, taillePx( q2 ) ) * clignote( t + 0.45 ) * 0.9 );
	} else if ( uMonde == 1 ) {
		// Depth Blitz : eau claire (#7FD8FF en haut → accent → bleu profond en bas), rayons depuis la surface (d 2,4) ;
		// couches : fond marin et algues (d 1,7), sous-marin qui flotte (d 0,85), méduses, gemmes et algues proches
		// (d 0,32) ; bulles à deux profondeurs, éclats sur les gemmes
		vec3 haut = lin( vec3( 0.498, 0.847, 1.0 ) );
		vec3 bas = lin( vec3( 0.075, 0.420, 0.690 ) );
		col = mix( bas, uAccent, smoothstep( 0.0, 0.62, gy ) );
		col = mix( col, haut, smoothstep( 0.62, 1.0, gy ) );
		vec2 qr = couche( 2.4 );
		float xr = qr.x - 0.32 * qr.y;
		float r = ( sin( xr * 2.6 + t * 0.30 ) * 0.5 + 0.5 ) * ( sin( xr * 5.3 - t * 0.21 + 1.7 ) * 0.5 + 0.5 );
		r = r * r * smoothstep( - 1.8, 2.6, qr.y );
		col = mix( col, vec3( 1.0 ), clamp( 0.32 * r * A, 0.0, 1.0 ) );
		// dune lointaine (d 2,2), infinie : jamais de bord de couche visible de biais
		vec2 qd = couche( 2.2 );
		float hd = - 1.70 + 0.10 * sin( qd.x * 1.3 + 0.6 ) + 0.06 * sin( qd.x * 3.1 + 2.0 );
		col = mix( col, lin( vec3( 0.165, 0.525, 0.780 ) ), plein( qd.y - hd, taillePx( qd ) ) * 0.75 );
		vec2 q0 = couche( uProf.x );
		col = poser( col, lire( uC0, q0, uEch.x ), A );
		vec2 qb = couche( 1.2 );
		col = mix( col, vec3( 1.0 ), clamp( bulles( qb, t * 0.8, 3.0, 0.6, taillePx( qb ) ) * 0.45 * A, 0.0, 1.0 ) );
		// dune proche (d 1,0) : elle cache le pied des algues lointaines
		vec2 qe = couche( 1.0 );
		float he = - 2.02 + 0.08 * sin( qe.x * 1.7 + 1.3 ) + 0.045 * sin( qe.x * 4.3 );
		col = mix( col, lin( vec3( 0.090, 0.400, 0.650 ) ), plein( qe.y - he, taillePx( qe ) ) );
		vec2 q1 = couche( uProf.y ) - vec2( 0.035 * sin( t * 0.45 ), 0.065 * sin( t * 0.9 ) );
		col = poser( col, lire( uC1, q1, uEch.y ), A );
		vec2 q2 = couche( uProf.z );
		vec4 c2 = lire( uC2, q2, uEch.z );
		c2.rgb *= 1.0 + 0.16 * sin( t * 1.4 + q2.x * 1.7 - q2.y * 1.1 );      // les lueurs respirent
		col = poser( col, c2, A );
		vec2 qn = couche( 0.4 );
		col = mix( col, vec3( 1.0 ), clamp( bulles( qn, t, 11.0, 1.0, taillePx( qn ) ) * 0.85 * A, 0.0, 1.0 ) );
		float p2 = taillePx( q2 );
		float ec = eclat( q2 - uParamA.xy, 0.13, p2 ) * pow( 0.5 + 0.5 * sin( t * 2.1 ), 6.0 );
		ec += eclat( q2 - uParamA.zw, 0.10, p2 ) * pow( 0.5 + 0.5 * sin( t * 2.1 + 1.7 ), 6.0 );
		ec += eclat( q2 - uParamB.xy, 0.09, p2 ) * pow( 0.5 + 0.5 * sin( t * 2.1 + 3.1 ), 6.0 );
		ec += eclat( q2 - uParamB.zw, 0.09, p2 ) * pow( 0.5 + 0.5 * sin( t * 2.1 + 4.6 ), 6.0 );
		col = mix( col, lin( vec3( 1.0, 0.95, 0.75 ) ), clamp( ec * A, 0.0, 1.0 ) );
	} else if ( uMonde == 2 ) {
		// Vidéo : rouge sombre, halo du second derrière l'écran ; couches : pellicules et bokeh (d 1,5), écran d'aperçu
		// avec bouton lecture (d 0,8) et anneau qui pulse, timeline à quatre pistes (d 0,3) ; tête de lecture qui balaie
		col = uAccent * mix( 0.55, 1.05, gy );
		vec2 qh = couche( 1.7 ) - vec2( 0.0, 0.9 );
		col = mix( col, uSecond, 0.22 * exp( - dot( qh / vec2( 1.8, 1.2 ), qh / vec2( 1.8, 1.2 ) ) ) );
		vec2 q0 = couche( uProf.x );
		col = poser( col, lire( uC0, q0, uEch.x ), A );
		vec2 q1 = couche( uProf.y );
		col = poser( col, lire( uC1, q1, uEch.y ), A );
		float p1 = taillePx( q1 );
		float pr = fract( t / 2.2 );
		float dr = abs( length( q1 - uParamB.xy ) - uParamB.z * ( 1.0 + 0.75 * pr ) );
		col = mix( col, vec3( 1.0 ), trace( dr, 0.006, p1 ) * ( 1.0 - pr ) * 0.85 * A );
		// OMEGA (04/12, relecture) : barre de progression de l'aperçu à la MÊME phase que la tête de lecture
		// (uParamC = xMin, xMax, y, demi-épaisseur) : remplissage rouge et bouton blanc
		float ph = fract( t / 9.0 );
		float bOk = step( 1e-5, uParamC.w );
		float xp = mix( uParamC.x, uParamC.y, ph );
		float dpb = sdSegment( q1, vec2( uParamC.x, uParamC.z ), vec2( xp, uParamC.z ) ) - uParamC.w;
		col = mix( col, uSecond, plein( dpb, p1 ) * bOk );
		col = mix( col, vec3( 1.0 ), plein( length( q1 - vec2( xp, uParamC.z ) ) - 3.2 * uParamC.w, p1 ) * bOk );
		vec2 q2 = couche( uProf.z );
		col = poser( col, lire( uC2, q2, uEch.z ), A );
		float p2 = taillePx( q2 );
		float xt = mix( uParamA.x, uParamA.y, ph );
		float yc = 0.5 * ( uParamA.z + uParamA.w ), hy = 0.5 * ( uParamA.z - uParamA.w );
		float dans = 1.0 - smoothstep( hy, hy + p2, abs( q2.y - yc ) );
		// OMEGA (04/12, relecture) : la barre de la tête de lecture est BLANCHE, cernée d'un liseré sombre (1 px) : elle
		// ne se perd plus sur les clips et les formes d'onde rouges ; halo #FF8A80, tête rouge (second) sur la règle
		col = mix( col, lin( vec3( 1.0, 0.541, 0.502 ) ), 0.22 * exp( - abs( q2.x - xt ) / 0.035 ) * dans );
		float sb = sdBoite( q2 - vec2( xt, yc ), vec2( 0.0045, hy ) );
		col = mix( col, lin( vec3( 0.09, 0.0, 0.02 ) ), plein( sb - p2, p2 ) * 0.85 );
		col = mix( col, vec3( 1.0 ), plein( sb, p2 ) );
		col = mix( col, uSecond, plein( sdBoite( q2 - vec2( xt, uParamA.z ), vec2( 0.028, 0.020 ) ) - 0.008, p2 ) );
	} else if ( uMonde == 3 ) {
		// Design : rose sombre, grille de points (d 2,0) ; couches : plan de travail et repères (d 1,4), cube en fil de fer
		// qui tourne (d 1,0), carte Trip Ice et nuanciers (d 0,75), tracé de Bézier à la plume et règle (d 0,3)
		col = uAccent * mix( 0.70, 1.05, gy );
		vec2 qg = couche( 2.0 );
		float pg = taillePx( qg );
		vec2 f = ( fract( qg / 0.18 + 0.5 ) - 0.5 ) * 0.18;
		col = mix( col, lin( vec3( 1.0, 0.70, 0.85 ) ), plein( length( f ) - 0.0075, pg ) * 0.35 * A * ( 1.0 - smoothstep( 0.004, 0.012, pg ) ) );
		vec2 q0 = couche( uProf.x );
		col = poser( col, lire( uC0, q0, uEch.x ), A );
		vec2 qc = couche( 1.0 ) - uParamA.xy;
		float pc = taillePx( qc );
		if ( uParamA.z > 0.0 && dot( qc, qc ) < 4.0 * uParamA.z * uParamA.z ) {
			vec2 dc = cubeFil( qc / uParamA.z, t * 0.4 ) * uParamA.z;
			col = mix( col, vec3( 1.0 ), trace( dc.x, 0.005, pc ) * 0.9 * A );
			col = mix( col, uSecond, plein( dc.y - 0.022, pc ) * A );
		}
		vec2 q1 = couche( uProf.y );
		col = poser( col, lire( uC1, q1, uEch.y ), A );
		vec2 q2 = couche( uProf.z );
		col = poser( col, lire( uC2, q2, uEch.z ), A );
		// règles graduées collées à la vitre (d 0) : en haut et à gauche, graduation tous les 5 cm (25 cm : longue)
		float p0 = taillePx( vPos );
		float yb = DEMI.y - 0.15, xb = - DEMI.x + 0.15;
		float bande = max( plein( yb - vPos.y, p0 ), plein( vPos.x - xb, p0 ) );
		col = mix( col, lin( vec3( 0.16, 0.0, 0.08 ) ), 0.42 * bande );
		float dm = abs( fract( vPos.x / 0.05 + 0.5 ) - 0.5 ) * 0.05;
		float lm = abs( fract( vPos.x / 0.25 + 0.5 ) - 0.5 ) * 0.25 < 0.025 ? 0.06 : 0.028;
		float gr = trace( dm, 0.6 * p0, p0 ) * plein( abs( vPos.y - yb - 0.5 * lm ) - 0.5 * lm, p0 ) * step( xb, vPos.x );
		float dn = abs( fract( vPos.y / 0.05 + 0.5 ) - 0.5 ) * 0.05;
		float ln = abs( fract( vPos.y / 0.25 + 0.5 ) - 0.5 ) * 0.25 < 0.025 ? 0.06 : 0.028;
		gr = max( gr, trace( dn, 0.6 * p0, p0 ) * plein( abs( vPos.x - xb + 0.5 * ln ) - 0.5 * ln, p0 ) * step( vPos.y, yb ) );
		col = mix( col, lin( vec3( 1.0, 0.82, 0.91 ) ), 0.75 * gr * A );
	} else if ( uMonde == 4 ) {
		// Contact : porte sombre (accent #12151C) à peine éclairée au centre ; couches : grand @ et cercles (d 1,4),
		// enveloppe et lettre (d 0,6), avion de papier et poussière (d 0,25) ; étincelles ; filet jaune à 0,15 m du bord
		vec2 qh = couche( 1.5 ) - vec2( 0.0, 0.2 );
		col = mix( uAccent, lin( vec3( 0.125, 0.145, 0.195 ) ), 0.85 * exp( - dot( qh / vec2( 1.6, 1.9 ), qh / vec2( 1.6, 1.9 ) ) ) );
		vec2 q0 = couche( uProf.x );
		col = poser( col, lire( uC0, q0, uEch.x ), A );
		vec2 q1 = couche( uProf.y );
		col = poser( col, lire( uC1, q1, uEch.y ), A );
		vec2 q2 = couche( uProf.z );
		col = poser( col, lire( uC2, q2, uEch.z ), A );
		vec2 qs = couche( 0.4 );
		float ps = taillePx( qs );
		float e = eclat( qs - vec2( -1.20, 1.62 ), 0.16, ps ) * pow( 0.5 + 0.5 * sin( t * 1.7 ), 4.0 );
		e += eclat( qs - vec2( 1.28, -0.52 ), 0.13, ps ) * pow( 0.5 + 0.5 * sin( t * 1.7 + 1.3 ), 4.0 );
		e += eclat( qs - vec2( -1.32, -1.25 ), 0.11, ps ) * pow( 0.5 + 0.5 * sin( t * 1.7 + 2.6 ), 4.0 );
		e += eclat( qs - vec2( 0.25, -2.05 ), 0.10, ps ) * pow( 0.5 + 0.5 * sin( t * 1.7 + 3.9 ), 4.0 );
		e += eclat( qs - vec2( -0.30, 2.05 ), 0.09, ps ) * pow( 0.5 + 0.5 * sin( t * 1.7 + 5.2 ), 4.0 );
		col = mix( col, uSecond, clamp( e * A, 0.0, 1.0 ) );
		// filet du second (jaune #FFD60A ; 1,5 px) à 0,15 m du bord
		float p0 = taillePx( vPos );
		float df = abs( sdBoite( vPos, DEMI - vec2( 0.15 ) ) );
		col = mix( col, uSecond, clamp( trace( df, 0.75 * p0, p0 ) * 0.8 * A, 0.0, 1.0 ) );
	} else {
		// Hub (réservé) : aplat de l'accent (blanc) et filet horizontal du second (jaune, α 0,8 comme Contact)
		float p0 = taillePx( vPos );
		float dr = sdSegment( vPos, vec2( -1.2, 0.0 ), vec2( 1.2, 0.0 ) );
		col = mix( col, uSecond, clamp( trace( dr, 0.75 * p0, p0 ) * 0.8 * A, 0.0, 1.0 ) );
	}

	// ombre intérieure de 0,25 m le long du bord (noir à α 0,12) : la profondeur de la boîte
	float e = min( DEMI.x - abs( vPos.x ), DEMI.y - abs( vPos.y ) );
	col *= 1.0 - 0.12 * ( 1.0 - smoothstep( 0.0, 0.25, e ) );
	return col;
}

void main() {
	// de près : aplat exact de l'accent (= couleur du masque de traversée). uProximite est un uniform :
	// branche uniforme (dérivées valides) ; le motif n'est pas calculé quand le champ remplit l'écran.
	float k = clamp( uProximite, 0.0, 1.0 );
	vec3 col = uAccent;
	if ( k < 0.999 ) col = mix( motif(), uAccent, k );

	gl_FragColor = vec4( col, 1.0 );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
}
`;

// ---------------------------------------------------------------- géométries

// Rectangle arrondi centré, sens trigonométrique (contour et trou : ExtrudeGeometry corrige l'orientation)
function rectArrondi(chemin, l, h, r) {
  const x = l / 2, y = h / 2;
  chemin.moveTo(-x + r, -y);
  chemin.lineTo(x - r, -y);
  chemin.quadraticCurveTo(x, -y, x, -y + r);
  chemin.lineTo(x, y - r);
  chemin.quadraticCurveTo(x, y, x - r, y);
  chemin.lineTo(-x + r, y);
  chemin.quadraticCurveTo(-x, y, -x, y - r);
  chemin.lineTo(-x, -y + r);
  chemin.quadraticCurveTo(-x, -y, -x + r, -y);
  return chemin;
}

function geometrieCadre(basse) {
  const forme = rectArrondi(new THREE.Shape(), CADRE.l, CADRE.h, CADRE.r);
  forme.holes.push(rectArrondi(new THREE.Path(), CADRE.trouL, CADRE.trouH, CADRE.trouR));
  const geo = new THREE.ExtrudeGeometry(forme, {
    depth: CADRE.profondeur,
    bevelEnabled: true,
    bevelThickness: CADRE.biseau,
    bevelSize: CADRE.biseau,
    bevelSegments: 2,
    curveSegments: basse ? 3 : 6,
    steps: 1,
  });
  geo.translate(0, 0, -CADRE.profondeur / 2);       // centré sur z = 0 : paroi de −0,18 à +0,18
  return geo;
}

function geometrieFilet() {
  // centré sur la paroi de l'ouverture (resserrée par le biseau)
  const L = CADRE.trouL - 2 * CADRE.biseau, H = CADRE.trouH - 2 * CADRE.biseau, b = FILET.epaisseur, z = FILET.z;
  const morceaux = [
    new THREE.BoxGeometry(L + b, b, b).translate(0, H / 2, z),
    new THREE.BoxGeometry(L + b, b, b).translate(0, -H / 2, z),
    new THREE.BoxGeometry(b, H - b, b).translate(L / 2, 0, z),
    new THREE.BoxGeometry(b, H - b, b).translate(-L / 2, 0, z),
  ];
  let geo = null;
  try { geo = mergeGeometries(morceaux, false); } catch (e) { geo = null; }
  if (geo) { for (const g of morceaux) g.dispose(); return { geo, morceaux: null }; }
  return { geo: null, morceaux };
}

// ---------------------------------------------------------------- le seuil

/**
 * creerPortail(ctx, { monde, position: [x,y,z], materiaux, ombres })
 *   → { groupe, champ, accent, setSurvol(bool), update(etat), donnees(), dispose() }
 * monde : id de MONDES (le champ montre le monde de destination) ; position : centre d'ouverture, repère du
 * chapitre ; materiaux : palette de creerMateriaux (sinon une palette propre est créée et libérée) ;
 * ombres : creerOmbres du chapitre (facultatif). Le chapitre ajoute groupe à son propre groupe.
 * donnees() → { centre, normale: [0, 0, −1], accent } (portailSortie / portailEntree, §9.0).
 */
export function creerPortail(ctx, { monde = 'code', position = [0, 3.45, 0], materiaux = null, ombres = null } = {}) {
  let id = typeof monde === 'string' ? monde : '';
  if (MODES[id] === undefined || !MONDES[id]) {
    console.warn('[portail] monde inconnu « ' + monde + ' » : champ Code utilisé.');
    id = 'code';
  }
  const M = MONDES[id];
  const basse = !!(ctx && ctx.qualite === 'basse');
  const base = new THREE.Vector3(0, 3.45, 0);
  if (position && position.isVector3) base.copy(position);
  else if (Array.isArray(position)) base.set(+position[0] || 0, +position[1] || 0, +position[2] || 0);

  const groupe = new THREE.Group();
  groupe.name = 'seuil-' + id;
  groupe.position.copy(base);
  const corps = new THREE.Group();
  corps.name = 'seuil-corps';
  groupe.add(corps);

  let mats = materiaux;
  let matsPropres = null;
  if (!mats || !mats.blanc || !mats.encre) { matsPropres = creerMateriaux(ctx); mats = matsPropres; }

  // 1. cadre blanc
  const geoCadre = geometrieCadre(basse);
  const cadre = new THREE.Mesh(geoCadre, mats.blanc);
  cadre.name = 'seuil-cadre';
  cadre.castShadow = false;
  cadre.receiveShadow = false;
  corps.add(cadre);

  // 2. filet encre (fusionné ; repli : quatre maillages)
  const filet = geometrieFilet();
  const geosFilet = filet.geo ? [filet.geo] : filet.morceaux;
  for (const g of geosFilet) {
    const m = new THREE.Mesh(g, mats.encre);
    m.name = 'seuil-filet';
    m.castShadow = false;
    m.receiveShadow = false;
    corps.add(m);
  }

  // 3. champ « portail-vue-v2 » (opaque)
  const geoChamp = new THREE.PlaneGeometry(CADRE.trouL, CADRE.trouH);
  // OMEGA (04/12) : illustration du monde (textures partagées entre les seuils d'un même monde)
  const illus = prendreIllus(id, ctx);
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    uMonde: { value: MODES[id] },
    uAccent: { value: new THREE.Color(M.accent) },       // couleurs de scène (linéaires) posées par .set(hex)
    uSecond: { value: new THREE.Color(M.second) },
    uSurvol: { value: 0 },
    uProximite: { value: 0 },
    uPhase: { value: 0 },
  }]);
  uniforms.uTemps = (ctx && ctx.U && ctx.U.uTemps && 'value' in ctx.U.uTemps) ? ctx.U.uTemps : U.uTemps;   // par référence
  // OMEGA (04/12) : uniforms de l'illustration posés APRÈS la fusion (UniformsUtils clonerait les textures) :
  // mêmes objets pour tous les seuils du monde, mis à jour quand une couche est (re)dessinée
  for (const k of ['uC0', 'uC1', 'uC2', 'uProf', 'uEch', 'uParamA', 'uParamB', 'uParamC']) uniforms[k] = illus.u[k];
  const matChamp = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VUE_VS,
    fragmentShader: VUE_FS,
    fog: true,
  });
  matChamp.name = 'portail-vue-v2';
  matChamp.customProgramCacheKey = () => 'portail-vue-v2';
  const champ = new THREE.Mesh(geoChamp, matChamp);
  champ.name = 'seuil-champ';
  champ.castShadow = false;
  champ.receiveShadow = false;
  corps.add(champ);

  // 4. ombre douce
  let iOmbre = -1;
  if (ombres && typeof ombres.ajouter === 'function') {
    iOmbre = ombres.ajouter({ x: base.x, z: base.z + OMBRE.dz, h: 0, rx: OMBRE.rx, rz: OMBRE.rz, k: OMBRE.k });
  }

  // ---- état
  let cibleSurvol = 0, survol = 0, survolChamp = 0, kPose = OMBRE.k;
  let libere = false;
  const _cam = new THREE.Vector3(), _c = new THREE.Vector3();

  function setSurvol(on) { cibleSurvol = on ? 1 : 0; }

  function update(etat) {
    if (libere) return;
    const dt = clamp(etat && Number.isFinite(etat.dt) ? etat.dt : 1 / 60, 0, 0.05);
    survol = damp(survol, cibleSurvol, SURVOL.lambda, dt);
    if (Math.abs(survol - cibleSurvol) < 1e-4) survol = cibleSurvol;
    survolChamp = damp(survolChamp, cibleSurvol, SURVOL.lambdaChamp, dt);
    if (Math.abs(survolChamp - cibleSurvol) < 1e-4) survolChamp = cibleSurvol;
    groupe.position.set(base.x, base.y, base.z + SURVOL.avance * survol);
    corps.scale.setScalar(1 + SURVOL.echelle * survol);
    uniforms.uSurvol.value = survolChamp;
    uniforms.uPhase.value += dt * survolChamp;            // vitesse × (1 + uSurvol), sans saut de phase

    // proximité de la caméra au centre de l'ouverture (repos, en coordonnées monde)
    const cam = (etat && etat.camera) || (ctx && ctx.camera) || null;
    if (cam && cam.matrixWorld) {
      _cam.setFromMatrixPosition(cam.matrixWorld);
      if (groupe.parent) {
        groupe.parent.updateWorldMatrix(true, false);
        _c.copy(base).applyMatrix4(groupe.parent.matrixWorld);
      } else if (ctx && typeof ctx.versMonde === 'function') {
        ctx.versMonde(base, _c);
      } else {
        _c.copy(base);
      }
      uniforms.uProximite.value = 1 - smoothstep(2.0, 4.5, _cam.distanceTo(_c));   // OMEGA (04/12, relecture) : 7 → 4,5
    }

    // ombre : un peu plus légère quand le seuil s'avance
    if (iOmbre >= 0 && ombres && typeof ombres.poser === 'function') {
      const k = OMBRE.k - OMBRE.kSurvol * survol;
      if (Math.abs(k - kPose) > 1e-4) {
        kPose = k;
        ombres.poser(iOmbre, { x: base.x, z: base.z + OMBRE.dz, h: 0, rx: OMBRE.rx, rz: OMBRE.rz, k });
      }
    }
  }

  function donnees() {
    return { centre: [base.x, base.y, base.z], normale: [0, 0, -1], accent: M.accent };
  }

  function dispose() {
    if (libere) return;
    libere = true;
    if (iOmbre >= 0 && ombres && typeof ombres.poser === 'function') {
      try { ombres.poser(iOmbre, { x: base.x, z: base.z + OMBRE.dz, h: 0, rx: OMBRE.rx, rz: OMBRE.rz, k: 0 }); } catch (e) { /* rien */ }
    }
    if (groupe.parent) groupe.parent.remove(groupe);
    geoCadre.dispose();
    for (const g of geosFilet) g.dispose();
    geoChamp.dispose();
    matChamp.dispose();
    rendreIllus(illus);                                   // OMEGA (04/12) : textures libérées ~3 s après le dernier seuil du monde
    if (matsPropres) matsPropres.dispose();
    groupe.clear();
  }

  return { groupe, champ, accent: M.accent, setSurvol, update, donnees, dispose };
}
