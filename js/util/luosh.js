// util/luosh.js [Formes] : LUOSH, la pieuvre abyssale boss de la zone 1 de Depth Blitz, et son combat en décor.
// - Maillage du jeu (assets/modeles/luosh.json, converti de Boss_Pieuvre_A1.bin, lecture seule) : positions,
//   normales, couleurs (A = émission), pièce (bras, ventouse, palmure, dôme, cœur), numéro du bras et position le
//   long du bras. Gardé dans le repère Unity du maillage (la caméra du jeu regarde +z) : le maillage est posé avec
//   une échelle z négative (three inverse alors l'ordre des faces tout seul), le dôme regarde donc la caméra.
// - Portage du shader Pieuvre3D du jeu : bras pliés en direct comme une chaîne souple (7 pas), vague, enroulement,
//   bras qui se déplient, palmure, dôme qui respire avec ses ondes et ses veines, cœur qui bat (boum-boum),
//   respiration de lumière, vague des ventouses, bandes lumineuses, éclat et rebond à chaque balle, mort (bras qui
//   s'éteignent un par un, gonflement blanc-cyan). L'ancre de chaque bras et son angle se recalculent ici (formules
//   du générateur generer_boss_pieuvre.py, vérifiées sommet par sommet à la conversion).
//   Rendu « Bio3D » comme util/decorjeu.js : un seul programme pour le corps, la gelée et les deux halos.
// - Mort comme BossPieuvreMort : 1,7 s de convulsions (petits éclats), gonflement final, puis boule néon
//   (EnemyDeathBurst), grand éclat EnemyDeathPop + 6 éclats autour, onde lumineuse et secousse.
// - Tirs du joueur : balles jaunes (cœur presque blanc, petit halo) qui partent du nez du sous-marin.
// Tailles : 1 unité du jeu (monde) = echelle / 1,4 m (le boss a une VisualScale de 1,4 dans le jeu).
// Programmes : +4 (boss « formes-luosh-v1 », éclats « formes-luosh-pop-v1 », boule et onde « formes-luosh-boule-v1 »,
// balles « formes-luosh-tir-v1 »).
import * as THREE from 'three';

const URL_LUOSH = new URL('../../assets/modeles/luosh.json', import.meta.url).href;
const DEUX_PI = Math.PI * 2;

// matériaux du jeu (Mat_Pieuvre_Solide, Mat_Pieuvre_Gelee)
const SOLIDE = {
  teinte: [0.7015, 1.081, 1.15], emission: 2.0776, bord: [0.35, 0.9, 1], bordPuiss: 2.5, bordForce: 0.675,
  wrap: 0.6, lumiere: 0.6, ambiance: 0.6, ombre: [0.35, 0.45, 0.8], spec: 0.7, gloss: 48, opacite: 1, opaciteBord: 1,
  haloLargeur: 0.092, haloForce: 2.7048, haloPuiss: 1.6, haloBase: 0.24, resiste: 0.71,
};
const GELEE = { ...SOLIDE, opaciteBord: 0.95, gloss: 64, haloForce: 1.62288, haloLargeur: 0.1, opacite: 0.75, bordForce: 1.89, spec: 1 };

// mort (BossPieuvreMort)
const MORT = { duree: 1.7, gonfle: 0.45, swell: 0.22, petitEclat: 0.085 };
const VIE_POP = 2.0;          // s : durée d'un éclat EnemyDeathPop
const BOULE = { duree: 0.5, taille: 15 };       // boule néon : préfab ×5 × NeonBurstScale 3 (unités du jeu)
const ONDE = { duree: 0.8, taille: 26 };        // onde : 26 unités du jeu
const TIR = { vitesse: 15, largeur: 0.2, longueur: 0.95 };   // balle du joueur (unités du jeu)

// ------------------------------------------------------------------ boss : shader Pieuvre3D (un seul programme)
const VERT = /* glsl */`
uniform float uT;
uniform float uFige;
uniform float uWavePhase;
uniform float uWaveAmp;
uniform float uReach;
uniform float uCurl;
uniform float uTrail;
uniform float uLift;
uniform float uSqueeze;
uniform float uBreath;
uniform float uPulseTime;
uniform float uStretchPhase;
uniform float uLightPhase;
uniform float uLightAmp;
uniform float uHeartTime;
uniform float uAwake;
uniform float uArmsOff;
uniform float uDeathPop;
uniform float uDeathSwell;
uniform float uWeaken;
uniform float uCharge;
uniform float uHitTime;
uniform float uSeed;
uniform vec4 uImpact;
uniform float uBras[ 8 ];
uniform float uGonfle;
attribute vec4 aCouleur;
attribute float aPiece;
attribute float aU;
varying vec4 vCouleur;
varying vec3 vNw;
varying vec3 vPw;
varying float vExtra;
varying vec3 vData;
varying vec2 vRest;
varying vec4 vConsts;
varying float vEteint;
#include <fog_pars_vertex>
#define WAVE_K 6.5
#define ARM_STRETCH 0.14
#define ARM_CURL_VAR 0.6
#define GLOW_WAVE 0.3
#define GLOW_WAVE_LEN 0.8
#define GLOW_WAVE_SPEED 4.0
#define PULSE_GLOW 1.6
#define PULSE_SPEED 2.2
#define PULSE_WIDTH 0.14
#define DOME_BREATHE 0.07
#define DOME_HEAVE 0.14
#define DOME_RIPPLE 0.04
#define CORE_BEAT 0.06
#define HEART_GLOW 1.6
#define SUCKER_GLOW 1.4
#define LIGHT_WAVE 1.8
#define BOUNCE 0.05
#define BOUNCE_FREQ 4.0
#define BOUNCE_DECAY 4.0
#define IMPACT_GLOW 1.0
#define IMPACT_RADIUS 0.9
#define HIT_FLASH 0.15
vec2 rot2( vec2 v, float a ) {
	float c = cos( a ), s = sin( a );
	return vec2( v.x * c - v.y * s, v.x * s + v.y * c );
}
// angle du bras à la part u de sa longueur (PieuvrePhi, sans coup de fouet)
float phiBras( float u, vec4 key, float amp ) {
	float ph = uWavePhase - u * WAVE_K + key.x + uSeed;
	float phi = amp * u * ( sin( ph ) + 0.45 * u * sin( 1.6 * uWavePhase - u * WAVE_K * 1.7 + key.y + uSeed ) );
	phi += ( uCurl + ARM_CURL_VAR * sin( uStretchPhase * 0.77 + key.z + 1.0 ) ) * u * ( 0.5 + 0.5 * u );
	phi += uTrail * u * u;
	return phi;
}
vec3 domeEchelle() {
	float sxy = 1.0 + DOME_BREATHE * uBreath - 0.14 * uSqueeze;
	float sz = 1.0 - DOME_HEAVE * uBreath + 0.25 * uSqueeze;
	return vec3( sxy, sxy, sz );
}
float battement() {
	float a = uHeartTime / 0.07;
	float b = ( uHeartTime - 0.24 ) / 0.07;
	return exp( - a * a ) + 0.7 * exp( - b * b );
}
void main() {
	float part = floor( aPiece / 16.0 + 0.001 );
	float k = ( aPiece - part * 16.0 ) * 0.5;
	float u = clamp( aU, 0.0, 1.0 );
	vec3 p = position;
	vec3 n = normal;
	float extra = 0.0;
	float t = uT;
	float tm = t * ( 1.0 - uFige );                           // horloge des mouvements (figée si mouvement réduit)
	if ( part < 2.5 ) {
		// bras (0), ventouses et bout (1), palmure (2) ; angle de repos du bras (générateur)
		float armAng = 6.2831853 * k / 8.0 - 1.5707963 + 0.2;
		vec4 key = k * vec4( 1.9, 2.7, 1.3, 2.4 );
		float ph = uWavePhase - u * WAVE_K + key.x + uSeed;
		if ( part < 1.5 ) {
			// chaîne souple : on avance le long du bras dans la direction donnée par phiBras
			float L = max( uBras[ int( k + 0.5 ) ], 0.01 );
			float r = 0.55 + u * L;
			vec3 c = vec3( cos( armAng ) * r, sin( armAng ) * r, - ( 0.1 - 0.3 * u ) );
			vec2 D = vec2( cos( armAng ), sin( armAng ) );
			float reach = uReach + ARM_STRETCH * sin( uStretchPhase + key.w ) + 0.04 * uBreath - 0.12 * uSqueeze;
			float ds = u * L * max( reach, 0.2 ) / 7.0;
			vec2 pos = c.xy - D * ( u * L );
			for ( int i = 0; i < 7; i ++ ) {
				float a = armAng + phiBras( ( float( i ) + 0.5 ) * u / 7.0, key, uWaveAmp );
				pos += vec2( cos( a ), sin( a ) ) * ds;
			}
			float phiV = phiBras( u, key, uWaveAmp );
			vec3 off = p - c;
			off.xy = rot2( off.xy, phiV );
			p = vec3( pos, c.z ) + off;
			n.xy = rot2( n.xy, phiV );
			// les bouts se soulèvent vers la caméra (-z du maillage)
			p.z -= ( uLift * 0.25 * sin( ph * 0.7 + 1.3 ) ) * u * u;
		} else {
			// palmure : suit le début des deux bras voisins
			float phiW = phiBras( u, key, uWaveAmp ) * 0.6;
			p.xy = rot2( p.xy, phiW );
			n.xy = rot2( n.xy, phiW );
		}
		float lb = 0.5 + 0.5 * sin( uLightPhase - u * LIGHT_WAVE );
		extra += uLightAmp * lb * lb;
		if ( part > 0.5 && part < 1.5 ) {
			float wp = fract( uLightPhase / 6.2831853 ) * 2.0;
			float dw = ( u - wp ) / 0.09;
			extra += SUCKER_GLOW * exp( - dw * dw );
		}
		if ( part < 1.5 ) {
			float band = 0.5 + 0.5 * sin( u * 6.2832 / GLOW_WAVE_LEN - tm * GLOW_WAVE_SPEED + k );
			extra += GLOW_WAVE * band * band * band * band;
			float pa = ( t - uPulseTime ) * PULSE_SPEED;
			if ( pa >= 0.0 && pa < 1.4 ) {
				float dp = ( u - pa ) / PULSE_WIDTH;
				extra += PULSE_GLOW * exp( - dp * dp ) * ( 1.0 - clamp( ( pa - 0.9 ) * 2.0, 0.0, 1.0 ) );
			}
		}
	} else if ( part < 3.5 ) {
		// dôme : respire et se serre autour du centre de son bord, ondes sur les côtés
		vec3 o = vec3( 0.0, 0.0, -0.35 );
		vec3 d = ( p - o ) * domeEchelle();
		float ang = atan( p.y, p.x );
		d.xy *= 1.0 + DOME_RIPPLE * sin( ang * 8.0 - tm * 2.4 + u * 5.0 ) * u;
		p = o + d;
		float lbd = 0.5 + 0.5 * sin( uLightPhase );
		extra += uLightAmp * 0.8 * lbd * lbd;
		float hw = ( u - uHeartTime * 2.2 ) / 0.12;
		extra += HEART_GLOW * 0.5 * exp( - hw * hw ) * step( uHeartTime, 0.6 );
		float pa = ( t - uPulseTime ) * PULSE_SPEED;
		if ( pa >= 0.0 && pa < 0.6 ) extra += PULSE_GLOW * 0.5 * ( 1.0 - pa / 0.6 );
	} else {
		// cœur : suit le dôme (reste dedans) et bat en se resserrant
		vec3 o = vec3( 0.0, 0.0, -0.75 );
		vec3 rim = vec3( 0.0, 0.0, -0.35 );
		vec3 de = domeEchelle();
		vec3 oc = rim + ( o - rim ) * de;
		float hb = battement();
		float sc = min( de.x, de.z ) * ( 1.0 - CORE_BEAT + 0.09 * hb );
		extra += HEART_GLOW * hb;
		p = oc + ( p - o ) * sc;
		float lbc = 0.5 + 0.5 * sin( uLightPhase + 0.4 );
		extra += uLightAmp * 1.2 * lbc * lbc;
	}
	// impact : tout le corps s'écrase un peu dans le sens du tir et rebondit ; éclat au point touché
	float age = uImpact.w;
	vec3 dir = vec3( - uImpact.xy, 0.0 );
	if ( age < 4.0 && dot( dir, dir ) > 1e-6 ) {
		dir = normalize( dir );
		vec3 side = vec3( - dir.y, dir.x, 0.0 );
		float sq = BOUNCE * ( 1.0 - exp( - age * 50.0 ) ) * exp( - age * BOUNCE_DECAY ) * cos( age * BOUNCE_FREQ * 6.2832 );
		p += - dir * ( dot( p, dir ) * sq ) + side * ( dot( p, side ) * 0.6 * sq );
		vec2 dh = position.xy - uImpact.xy;
		extra += IMPACT_GLOW * exp( - dot( dh, dh ) / ( IMPACT_RADIUS * IMPACT_RADIUS ) ) * exp( - age * 6.0 );
	}
	float dtH = t - uHitTime;
	extra += ( dtH >= 0.0 ? exp( - dtH * 9.0 ) : 0.0 ) * HIT_FLASH;
	// mort : gonfle (vite au début) avant d'éclater
	float pop = clamp( uDeathPop, 0.0, 1.0 );
	p *= 1.0 + uDeathSwell * ( 1.0 - ( 1.0 - pop ) * ( 1.0 - pop ) );
	// couleur : réveil (du cœur au bout des bras) et bras éteints un par un (mort)
	vec4 col = aCouleur;
	float along = part < 2.5 ? u : 0.0;
	float awake = clamp( ( uAwake * 1.35 - along ) / 0.2, 0.0, 1.0 );
	float eteint = part < 2.5 ? clamp( uArmsOff - k, 0.0, 1.0 ) : 0.0;
	col.a *= awake * ( 1.0 - eteint );
	// eau claire : un bras éteint s'efface (alpha, au fragment) au lieu de virer au gris sombre (fond nuit du jeu)
	col.rgb *= mix( 0.16, 1.0, awake ) * ( 1.0 - 0.3 * eteint );
	vEteint = eteint;
	vec3 nw = normalize( mat3( modelMatrix ) * n );
	vec4 pw = modelMatrix * vec4( p, 1.0 );
	pw.xyz += nw * uGonfle;                                   // halo : coque gonflée
	vPw = pw.xyz;
	vNw = nw;
	vCouleur = col;
	vExtra = extra * awake;
	vData = vec3( part, u, k );
	vRest = position.xy;
	float w = clamp( uWeaken, 0.0, 1.0 );
	float vacille = smoothstep( 0.35, 0.6, w ) * 0.35 * ( 0.5 + 0.5 * sin( tm * 23.0 + uSeed * 6.0 ) );
	float ch = clamp( uCharge, 0.0, 1.0 );
	vConsts = vec4( ( 1.0 - w ) * ( 1.0 - vacille ), ch * ( 0.55 + 0.45 * ( 0.5 + 0.5 * sin( tm * mix( 9.0, 28.0, ch ) + uSeed * 4.0 ) ) ),
		battement(), 0.5 + 0.5 * sin( uLightPhase ) );
	vec4 mvPosition = viewMatrix * pw;
	gl_Position = projectionMatrix * mvPosition;
	#include <fog_vertex>
}
`;
const FRAG = /* glsl */`
uniform vec3 uTeinte;
uniform float uEmission;
uniform vec3 uBord;
uniform float uBordPuiss;
uniform float uBordForce;
uniform float uWrap;
uniform float uLumiere;
uniform float uAmbiance;
uniform vec3 uOmbre;
uniform float uSpec;
uniform float uGloss;
uniform float uOpacite;
uniform float uOpaciteBord;
uniform float uHalo;
uniform float uHaloPuiss;
uniform float uHaloForce;
uniform float uHaloBase;
uniform float uResiste;
uniform float uGain;
uniform float uPlafond;
uniform vec3 uDirLum;
uniform vec3 uCiel;
uniform vec3 uSol;
uniform float uDeathPop;
uniform float uAwake;
varying vec4 vCouleur;
varying vec3 vNw;
varying vec3 vPw;
varying float vExtra;
varying vec3 vData;
varying vec2 vRest;
varying vec4 vConsts;
varying float vEteint;
#include <fog_pars_fragment>
#define VEIN_GLOW 1.1
vec3 versLin( vec3 c ) {
	return mix( c / 12.92, pow( ( c + 0.055 ) / 1.055, vec3( 2.4 ) ), step( 0.04045, c ) );
}
void main() {
	vec3 N = normalize( vNw );
	vec3 V = normalize( cameraPosition - vPw );
	vec3 base = versLin( vCouleur.rgb ) * uTeinte;
	float fi = 1.0;
	#ifdef USE_FOG
		#ifdef FOG_EXP2
			fi = exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
		#else
			fi = 1.0 - smoothstep( fogNear, fogFar, vFogDepth );
		#endif
	#endif
	float fiR = mix( fi, 1.0, uResiste );
	float faible = vConsts.x, charge = vConsts.y;
	float pop = clamp( uDeathPop, 0.0, 1.0 );
	vec3 c;
	float alpha;
	if ( uHalo > 0.5 ) {
		float g = pow( clamp( - dot( N, V ), 0.0, 1.0 ), uHaloPuiss );
		float e = clamp( vCouleur.a + uHaloBase + vExtra * 0.5, 0.0, 1.0 );
		c = base * g * e * e * uHaloForce * faible * ( 1.0 + 2.4 * charge );
		c += vec3( 0.6, 1.0, 1.0 ) * g * pop * 1.5;
		c += vec3( 0.35, 0.95, 1.0 ) * g * charge * 0.9;
		c *= fiR * ( 1.0 - vEteint );
		alpha = 0.0;
	} else {
		float fres = pow( 1.0 - clamp( dot( N, V ), 0.0, 1.0 ), uBordPuiss );
		float wrap = clamp( ( dot( N, uDirLum ) + uWrap ) / ( 1.0 + uWrap ), 0.0, 1.0 );
		vec3 ombre = mix( uOmbre, vec3( 1.0 ), wrap );
		vec3 amb = mix( uSol, uCiel, N.y * 0.5 + 0.5 );
		vec3 eclaire = base * ( wrap * uLumiere * ombre + amb * uAmbiance );
		vec3 H = normalize( uDirLum + V );
		vec3 spec = vec3( uLumiere * pow( clamp( dot( N, H ), 0.0, 1.0 ), uGloss ) * uSpec );
		alpha = clamp( mix( uOpacite, uOpaciteBord, fres ) + vExtra * 0.3, 0.0, 1.0 );
		float eveil = clamp( uAwake, 0.0, 1.0 );
		vec3 ajout = base * ( vCouleur.a * uEmission * faible * ( 1.0 + 1.2 * charge ) + vExtra )
			+ uBord * fres * uBordForce * ( 0.5 + 0.5 * faible + 2.0 * charge ) * mix( 0.35, 1.0, eveil );
		if ( vData.x > 2.5 && vData.x < 3.5 ) {
			// dôme : veines lumineuses qui suivent la respiration et le cœur
			float sd = clamp( vData.y, 0.0, 1.0 );
			float ang = atan( vRest.y, vRest.x );
			float vv = abs( sin( ang * 6.0 + 1.3 * sin( sd * 9.0 + ang * 3.0 ) ) );
			float veine = ( 1.0 - smoothstep( 0.0, 0.16, vv ) ) * smoothstep( 0.08, 0.45, sd );
			ajout += vec3( 0.45, 0.95, 1.0 ) * veine * VEIN_GLOW * ( 0.3 + 0.7 * vConsts.w + vConsts.z ) * faible * eveil;
		}
		float fond = 1.0 - 0.92 * vEteint;
		alpha *= fond;
		c = ( ( eclaire + spec ) * alpha + ajout ) * fond;
		// mort : blanc-cyan, opaque
		c = mix( c, vec3( 0.85, 1.0, 1.0 ) * 1.4, pop * 0.85 );
		alpha = mix( alpha, 1.0, pop * 0.8 );
		#ifdef USE_FOG
			c = c * fiR + fogColor * ( 1.0 - fiR ) * alpha;
		#endif
	}
	c *= uGain;
	float cMax = max( max( c.r, c.g ), c.b );
	c *= min( 1.0, uPlafond / max( cMax, 1e-4 ) );
	gl_FragColor = vec4( c, alpha );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}
`;

// ------------------------------------------------------------------ éclats EnemyDeathPop (instanciés)
const POP_VERT = /* glsl */`
uniform float uT;
uniform float uG;
attribute vec2 aCoin;
attribute vec4 aPop0;
attribute vec4 aPop1;
attribute vec4 aVar;
attribute vec4 aVar2;
varying vec2 vUv;
varying vec2 vCoin;
varying vec3 vSpark;
varying float vAge;
#define CORE_RADIUS 0.6
#define CORE_LIFE 0.18
#define SPARK_LIFE 0.85
#define SPARK_DISTANCE 2.6
#define SPARK_SIZE 0.2
#define SPARK_STREAK 0.06
#define SPARK_RISE 0.35
#define SPARK_HOT 0.1
#define PUFF_START 0.12
#define PUFF_LIFE 1.7
#define PUFF_REACH 2.4
#define PUFF_SIZE 0.8
#define PUFF_RISE 0.5
#define PUFF_WOBBLE 0.15
float hash( float x ) { return fract( sin( x ) * 43758.5453 ); }
void main() {
	float age = uT - aPop0.w;
	vUv = uv; vCoin = aCoin; vSpark = vec3( 0.0 ); vAge = age;
	if ( age < 0.0 || age > ${VIE_POP.toFixed(1)} ) { gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); return; }
	float graine = aPop1.y;
	float idx = position.z;
	float isPuffV = step( 1.5, uv.x );
	float ja = ( hash( idx * 1.7 + graine * 3.1 ) - 0.5 ) * mix( 0.4, 0.8, isPuffV );
	float cj = cos( ja ), sj = sin( ja );
	vec2 dir = vec2( position.x * cj - position.y * sj, position.x * sj + position.y * cj );
	float lopsided = 1.0 + aVar2.w * dir.x;
	float sparkVis = step( mod( idx * 5.0 + aVar.w, 14.0 ), aVar.z - 0.5 );
	float puffVis = step( mod( idx * 3.0 + aVar.y, 8.0 ), aVar.x - 0.5 );
	// cœur : gonfle vite puis reste
	float tc = clamp( age / CORE_LIFE, 0.0, 1.0 );
	vec2 pCore = dir * CORE_RADIUS * ( 0.55 + 0.45 * ( 1.0 - ( 1.0 - tc ) * ( 1.0 - tc ) ) );
	// étincelle : part vite puis freine
	float seed = uv.y + graine;
	float h1 = hash( seed * 91.7 );
	float h2 = hash( seed * 47.3 + 3.1 );
	float life = SPARK_LIFE * ( 0.65 + 0.35 * h2 );
	float ts = clamp( age / life, 0.0, 1.0 );
	float reach = SPARK_DISTANCE * aVar2.y * lopsided * ( 0.5 + 0.5 * h1 );
	float kk = 1.0 - ts;
	float dist = reach * ( 1.0 - kk * kk * kk );
	float speed = reach * 3.0 * kk * kk / life;
	float len = SPARK_SIZE + speed * SPARK_STREAK;
	vec2 perp = vec2( - dir.y, dir.x );
	vec2 pSpark = ( dir * dist + dir * ( aCoin.x * len * 0.5 ) + perp * ( aCoin.y * SPARK_SIZE * 0.5 ) ) * sparkVis;
	// morceau de néon : se détache, s'éloigne tranquillement, ondule, rétrécit un peu
	float hp1 = hash( seed * 13.1 + 7.0 );
	float hp2 = hash( seed * 7.7 + 1.3 );
	float hp3 = hash( seed * 3.3 + 5.1 );
	float pLife = PUFF_LIFE * aVar2.z * ( 0.65 + 0.35 * hp2 );
	float pa = clamp( ( age - PUFF_START ) / pLife, 0.0, 1.0 );
	float pe = 1.0 - ( 1.0 - pa ) * ( 1.0 - pa );
	float pSize = PUFF_SIZE * ( 0.75 + 0.5 * hp3 ) * mix( 1.0, 0.75, pa );
	vec2 pc = dir * ( PUFF_SIZE * 0.3 + PUFF_REACH * aVar2.x * lopsided * ( 0.5 + 0.5 * hp1 ) * pe )
		+ perp * sin( age * 3.0 + hp3 * 6.28318 ) * PUFF_WOBBLE * pe;
	vec2 pPuff = ( pc + aCoin * pSize ) * puffVis;
	float isPuff = step( 1.5, uv.x );
	float isSpark = step( 0.5, uv.x ) - isPuff;
	vec2 loc = mix( mix( pCore, pSpark, isSpark ), pPuff, isPuff );
	float cr = cos( aPop1.z ), sr = sin( aPop1.z );
	loc = vec2( loc.x * cr - loc.y * sr, loc.x * sr + loc.y * cr ) * aPop1.x;
	// face à la caméra ; les étincelles et les morceaux remontent doucement (unités du jeu, hors échelle de l'éclat)
	vec4 mv = modelViewMatrix * vec4( aPop0.xyz, 1.0 );
	vec3 haut = ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz;
	mv.xyz += haut * ( isSpark * SPARK_RISE * ts * ts + isPuff * PUFF_RISE * pa * pa ) * uG;
	mv.xy += loc;
	gl_Position = projectionMatrix * mv;
	vSpark.x = ( 1.0 - ts * ts * ts ) * sparkVis;
	vSpark.y = clamp( 1.0 - age / SPARK_HOT, 0.0, 1.0 );
	vSpark.z = 0.75 + 0.25 * sin( age * 38.0 + h1 * 40.0 );
	if ( isPuff > 0.5 ) {
		float fadeIn = clamp( ( age - PUFF_START ) / 0.08, 0.0, 1.0 );
		vSpark.x = fadeIn * ( 1.0 - pow( pa, 1.6 ) ) * puffVis;
		vSpark.y = clamp( 1.0 - pa * 1.5, 0.0, 1.0 );
		vSpark.z = 1.0;
	}
}
`;
// Le jeu dessine ses éclats en additif sur une eau bleu nuit, sans bloom ; ici l'eau est bleu clair et le bloom
// élargit tout : la couleur garde sa teinte jusqu'au plafond, seul l'excès blanchit (cœur blanc, bord bleu néon),
// et l'éclat masque une part du fond (alpha prémultiplié, uOccl) pour que le bleu se lise sur l'eau.
const NEON_GLSL = /* glsl */`
vec3 neon( vec3 c, float plafond ) {
	float m = max( max( c.r, c.g ), c.b );
	if ( m <= plafond ) return c;
	// l'excès blanchit sans dépasser le plafond (sinon le bloom brûle tout en blanc sur l'eau claire)
	return mix( c * ( plafond / m ), vec3( plafond ), min( ( m - plafond ) * 0.08, 0.45 ) );
}
`;
const POP_FRAG = /* glsl */`
uniform float uGainFx;
uniform float uPlafondFx;
uniform float uOccl;
${NEON_GLSL}
varying vec2 vUv;
varying vec2 vCoin;
varying vec3 vSpark;
varying float vAge;
#define CORE_COLOR vec3( 1.0 )
#define COOL_COLOR vec3( 0.45, 0.95, 1.0 )
#define SPARK_COLOR vec3( 0.35, 0.8, 1.0 )
#define PUFF_COLOR vec3( 0.2, 0.7, 1.0 )
#define INTENSITY 1.6
#define CORE_LIFE 0.18
#define WHITE_TIME 0.06
#define SPARK_INTENSITY 3.2
#define PUFF_INTENSITY 2.4
void main() {
	float age = max( vAge, 0.0 );
	float tc = clamp( age / CORE_LIFE, 0.0, 1.0 );
	float r = 1.0 - vUv.y;
	float coreFade = ( 1.0 - tc ) * ( 1.0 - tc );
	float coreWhite = 1.0 - clamp( ( age - WHITE_TIME ) / ( CORE_LIFE - WHITE_TIME ), 0.0, 1.0 );
	vec3 core = mix( COOL_COLOR, CORE_COLOR, coreWhite ) * ( r * r * coreFade * ( 1.0 + coreWhite ) ) * INTENSITY;
	float d = clamp( 1.0 - length( vCoin ), 0.0, 1.0 );
	vec3 sparkCol = mix( SPARK_COLOR, mix( SPARK_COLOR, vec3( 1.0 ), 0.75 ), clamp( vSpark.y + d * d * 0.6, 0.0, 1.0 ) );
	vec3 spark = sparkCol * ( d * d * vSpark.x * vSpark.z * SPARK_INTENSITY );
	vec3 puffHot = mix( SPARK_COLOR, vec3( 1.0 ), 0.85 );
	vec3 puff = ( PUFF_COLOR * ( d * 0.5 + d * d ) + puffHot * pow( d, 4.0 ) * ( 0.35 + 0.65 * vSpark.y ) ) * ( vSpark.x * PUFF_INTENSITY );
	float isPuff = step( 1.5, vUv.x );
	vec3 c = neon( mix( mix( core, spark, step( 0.5, vUv.x ) ), puff, isPuff ) * uGainFx, uPlafondFx );
	// eau claire : l'éclat cache un peu le fond (sinon le cyan additif sur l'eau bleu clair vire au blanc)
	gl_FragColor = vec4( c, clamp( max( max( c.r, c.g ), c.b ) / uPlafondFx, 0.0, 1.0 ) * uOccl );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}
`;

// ------------------------------------------------------------------ boule néon (EnemyDeathBurst) et onde : un quad face à la caméra
const BOULE_VERT = /* glsl */`
uniform float uT;
uniform float uT0;
uniform float uDuree;
uniform float uTaille;
varying vec2 vUv;
varying float vProg;
void main() {
	vUv = uv;
	vProg = ( uT - uT0 ) / uDuree;
	vec4 mv = modelViewMatrix * vec4( 0.0, 0.0, 0.0, 1.0 );
	mv.xy += position.xy * uTaille;
	gl_Position = ( vProg < 0.0 || vProg > 1.0 ) ? vec4( 2.0, 2.0, 2.0, 1.0 ) : projectionMatrix * mv;
}
`;
const BOULE_FRAG = /* glsl */`
uniform float uMode;
uniform float uGraine;
uniform float uNuages;
uniform float uIntensite;
uniform float uPlafondFx;
uniform float uOccl;
varying vec2 vUv;
varying float vProg;
${NEON_GLSL}
#define VIEW_PADDING 3.0
#define PUFF_SIZE 0.7
#define SPREAD 2.0
#define EDGE_NOISE 0.05
#define FADE_SPEED 0.3
#define DETACH_SPEED 0.5
#define DETACH_DELAY 0.2
#define STAGGER 0.5
#define DESPAWN 0.5
#define WOBBLE 0.1
#define UPWARD 0.4
#define CORE_SIZE 0.852
#define CORE_TINT vec3( 0.15, 0.6, 1.0 )
#define CORE_FALLOFF 1.35
#define CORE_INTENSITY 3.57
#define CLOUD vec3( 0.1, 0.42, 0.85 )
float hash11( float p ) {
	p = fract( p * 0.1031 );
	p *= p + 33.33;
	p *= p + p;
	return fract( p );
}
void main() {
	float prog = clamp( vProg, 0.0, 1.0 );
	if ( uMode > 0.5 ) {
		// onde : un anneau qui grandit vite (courbe du jeu) et s'efface, blanc puis cyan
		float rr = ( 2.0 * prog * prog * prog - 3.0 * prog * prog + 1.0 ) * 0.05 + ( prog * prog * prog - 2.0 * prog * prog + prog ) * 3.0
			+ ( - 2.0 * prog * prog * prog + 3.0 * prog * prog ) + ( prog * prog * prog - prog * prog ) * 0.3;
		float dd = length( vUv - 0.5 ) * 2.0;
		float ep = 0.025 + 0.05 * rr;
		float x = ( dd - rr ) / ep;
		float a = prog < 0.5 ? mix( 1.0, 0.6, prog * 2.0 ) : mix( 0.6, 0.0, ( prog - 0.5 ) * 2.0 );
		vec3 col = mix( vec3( 1.0 ), vec3( 0.5, 0.95, 1.0 ), prog );
		float anneau = exp( - x * x ) + 0.25 * exp( - x * x * 0.08 ) * step( dd, rr );
		vec3 c = neon( col * anneau * a * uIntensite, uPlafondFx );
		if ( dd > 0.995 ) discard;
		gl_FragColor = vec4( c, 0.0 );
	} else {
		vec2 centre = ( vUv - 0.5 ) * 2.0 * VIEW_PADDING;
		float dist = length( centre );
		if ( dist >= VIEW_PADDING * 0.98 ) discard;
		int n = int( uNuages );
		float nuage = 0.0;
		for ( int i = 0; i < 12; i ++ ) {
			if ( i >= n ) break;
			float fi = float( i );
			float naissance = hash11( fi + 30.0 + uGraine ) * STAGGER;
			float mort = max( 1.0 - hash11( fi + 40.0 + uGraine ) * DESPAWN, naissance + 0.15 );
			float tl = clamp( ( prog - naissance ) / max( mort - naissance, 0.001 ), 0.0, 1.0 );
			float vivant = ( 1.0 - step( prog, naissance ) ) * ( 1.0 - step( mort, prog ) );
			float detache = clamp( ( tl - DETACH_DELAY ) / ( 1.0 - DETACH_DELAY ), 0.0, 1.0 );
			float trajet = 1.0 - pow( 1.0 - detache, DETACH_SPEED );
			float a = smoothstep( 0.0, 0.15, tl ) * pow( clamp( 1.0 - tl, 0.0, 1.0 ), FADE_SPEED ) * vivant;
			if ( a <= 0.0 ) continue;
			float ang = hash11( fi + uGraine ) * 6.28318;
			vec2 dir = normalize( mix( vec2( cos( ang ), sin( ang ) ), vec2( 0.0, 1.0 ), UPWARD ) );
			float loin = SPREAD * ( 0.5 + hash11( fi + 5.0 + uGraine ) * 0.7 );
			vec2 perp = vec2( - dir.y, dir.x );
			float lat = sin( tl * 8.0 + hash11( fi + 20.0 + uGraine ) * 6.28318 ) * WOBBLE * trajet;
			vec2 q = centre - ( dir * loin * trajet + perp * lat );
			float ld = length( q );
			float taille = PUFF_SIZE * ( 0.6 + hash11( fi + 11.0 + uGraine ) * 0.7 );
			if ( ld >= taille * ( 1.0 + 0.5 * EDGE_NOISE ) ) continue;
			float la = atan( q.y, q.x );
			float ond = ( sin( la * 5.0 + fi * 3.7 ) * 0.3 + sin( la * 8.0 + fi * 1.3 + tl * 4.0 ) * 0.2 ) * EDGE_NOISE;
			float tt = taille * ( 1.0 + ond );
			nuage += ( 1.0 - smoothstep( tt * 0.3, tt, ld ) ) * a;
		}
		nuage = clamp( nuage, 0.0, 1.0 );
		float coreT = clamp( ( prog - DETACH_DELAY ) / ( 1.0 - DETACH_DELAY ), 0.0, 1.0 );
		float shrink = 1.0 - pow( coreT, 1.0 / DETACH_SPEED );
		float cs = CORE_SIZE * shrink;
		float sphere = 1.0 - smoothstep( cs * 0.8, cs, dist );
		float halo = exp( - max( dist - cs, 0.0 ) * CORE_FALLOFF );
		float br = clamp( sphere + halo * 0.7, 0.0, 1.0 ) * shrink;
		vec3 coeur = mix( CLOUD, CORE_TINT, clamp( dist / max( cs, 0.0001 ), 0.0, 1.0 ) ) * br * CORE_INTENSITY;
		vec3 c = ( CLOUD * nuage + coeur ) * uIntensite;
		float bord = 1.0 - smoothstep( VIEW_PADDING * 0.7, VIEW_PADDING * 0.98, dist );
		float alpha = clamp( nuage + br, 0.0, 1.0 ) * bord;
		if ( alpha < 0.001 ) discard;
		// mélange SrcAlpha One du jeu : couleur pondérée ici ; une part du fond masquée (uOccl, eau claire)
		gl_FragColor = vec4( neon( c, uPlafondFx ) * alpha, alpha * uOccl );
	}
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}
`;

// ------------------------------------------------------------------ balles du joueur (instanciées)
const TIR_VERT = /* glsl */`
uniform float uT;
uniform float uLargeur;
uniform float uLongueur;
attribute vec2 aCoin;
attribute vec4 aDepart;
attribute vec4 aArrivee;
varying vec2 vCoin;
varying float vDemi;
void main() {
	float s = ( uT - aDepart.w ) / max( aArrivee.w, 1e-3 );
	vCoin = vec2( 0.0 ); vDemi = 1.0;
	if ( s < 0.0 || s > 1.0 ) { gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); return; }
	vec3 a = aDepart.xyz, b = aArrivee.xyz;
	vec3 tete = mix( a, b, s );
	float lon = min( uLongueur, distance( a, b ) * s + 0.001 );
	vec3 queue = tete - normalize( b - a ) * lon;
	vec4 vt = modelViewMatrix * vec4( tete, 1.0 ), vq = modelViewMatrix * vec4( queue, 1.0 );
	vec2 d = vt.xy - vq.xy;
	float ld = length( d );
	vec2 ax = ld > 1e-5 ? d / ld : vec2( 1.0, 0.0 );
	vec2 perp = vec2( - ax.y, ax.x );
	float demi = 0.5 * ld + uLargeur;
	vec4 mv = mix( vq, vt, 0.5 );
	mv.xy += ax * aCoin.x * demi + perp * aCoin.y * uLargeur;
	vCoin = vec2( aCoin.x * demi, aCoin.y * uLargeur );
	vDemi = demi;
	gl_Position = projectionMatrix * mv;
}
`;
const TIR_FRAG = /* glsl */`
uniform float uLargeur;
uniform vec3 uCouleur;
uniform float uPlafondFx;
varying vec2 vCoin;
varying float vDemi;
void main() {
	float x = max( abs( vCoin.x ) - ( vDemi - uLargeur ), 0.0 );
	float d = length( vec2( x, vCoin.y ) ) / uLargeur;
	if ( d >= 1.0 ) discard;
	float halo = ( 1.0 - d ) * ( 1.0 - d );
	float coeur = pow( max( 1.0 - d * 2.4, 0.0 ), 1.5 );
	float vers = clamp( ( vCoin.x + vDemi ) / ( 2.0 * vDemi ), 0.0, 1.0 );   // plus vive vers la tête
	vec3 c = ( uCouleur * halo * 1.1 + vec3( 1.0, 0.97, 0.86 ) * coeur * 1.8 ) * mix( 0.3, 1.0, vers );
	gl_FragColor = vec4( min( c, vec3( uPlafondFx ) ), 0.0 );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}
`;

// ------------------------------------------------------------------ outils
function alea(graine) {
  let s = graine >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const entre = (r, a, b) => a + (b - a) * r();
const lerp = (a, b, k) => a + (b - a) * k;
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const rien = () => {};

async function lire(url) {
  const rep = await fetch(url);
  if (!rep.ok) throw new Error('HTTP ' + rep.status);
  const d = await rep.json();
  if (!d || d.format !== 'depthblitz-luosh-1' || typeof d.b64 !== 'string') throw new Error('format inconnu');
  const bin = atob(d.b64);
  const octets = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) octets[i] = bin.charCodeAt(i);
  return { doc: d, buf: octets.buffer };
}
function tranche(buf, T, t) {
  if (!Array.isArray(t) || t.length !== 2) throw new Error('tranche absente');
  const [o, n] = t;
  if (!(o >= 0) || !(n > 0) || o % T.BYTES_PER_ELEMENT || o + n * T.BYTES_PER_ELEMENT > buf.byteLength) throw new Error('tranche hors limites');
  return new T(buf, o, n);
}

function geometrieBoss(doc, buf) {
  const nv = doc.nv, n0 = doc.n0, n1 = doc.n1;
  if (!(nv > 0) || nv > 65535 || !(n0 > 0) || !(n1 > 0)) throw new Error('tailles incohérentes');
  const q = tranche(buf, Int16Array, doc.pos);
  const pos = new Float32Array(nv * 3);
  for (let i = 0; i < nv * 3; i++) {
    const k = i % 3, lo = doc.min[k], hi = doc.max[k];
    pos[i] = lo + (q[i] / 32767 + 1) * 0.5 * (hi - lo);
  }
  const qn = tranche(buf, Int8Array, doc.nor);
  const nor = new Float32Array(nv * 3);
  for (let i = 0; i < nv * 3; i++) nor[i] = qn[i] / 127;
  const col = new Uint8Array(tranche(buf, Uint8Array, doc.col));
  const piece = new Uint8Array(tranche(buf, Uint8Array, doc.piece));
  const u = new Uint16Array(tranche(buf, Uint16Array, doc.u));
  const idx = new Uint16Array(tranche(buf, Uint16Array, doc.idx));
  if (col.length !== nv * 4 || piece.length !== nv || u.length !== nv || idx.length !== n0 + n1) throw new Error('tailles incohérentes');
  for (let i = 0; i < idx.length; i++) if (idx[i] >= nv) throw new Error('index hors limites');
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('aCouleur', new THREE.BufferAttribute(col, 4, true));
  geo.setAttribute('aPiece', new THREE.BufferAttribute(piece, 1, false));
  geo.setAttribute('aU', new THREE.BufferAttribute(u, 1, true));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.addGroup(0, n0, 0);       // solide (cœur, ventouses)
  geo.addGroup(n0, n1, 1);      // gelée (palmure, bras, dôme : dans cet ordre de dessin)
  // le culling ne lit que la sphère : bras dépliés (+14 %), gonflement de la mort (+22 %), halo
  geo.boundingBox = new THREE.Box3(new THREE.Vector3(-4.8, -4.8, -2.2), new THREE.Vector3(4.8, 4.8, 2.2));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 4.9);
  // halo : mêmes attributs, index retourné (faces arrière vues de face)
  const h = new THREE.BufferGeometry();
  for (const k of Object.keys(geo.attributes)) h.setAttribute(k, geo.attributes[k]);
  const ix = new Uint16Array(idx.length);
  for (let i = 0; i < idx.length; i += 3) { ix[i] = idx[i]; ix[i + 1] = idx[i + 2]; ix[i + 2] = idx[i + 1]; }
  h.setIndex(new THREE.BufferAttribute(ix, 1));
  h.addGroup(0, n0, 0);
  h.addGroup(n0, n1, 1);
  h.boundingBox = geo.boundingBox.clone();
  h.boundingSphere = geo.boundingSphere.clone();
  return { geo, halo: h, rayon: Math.max(Math.abs(doc.min[0]), Math.abs(doc.max[0])) };
}

// maillage partagé des éclats (EnemyDeathPop.SharedMesh) : disque, 14 étincelles, 8 morceaux de néon
function geometriePop(nb) {
  const r = alea(7349);
  const SEG = 32, ETI = 14, MOR = 8;
  const P = [], UV = [], CO = [], I = [];
  P.push(0, 0, 0); UV.push(0, 0); CO.push(0, 0);
  for (let k = 0; k < SEG; k++) {
    const a = (k * DEUX_PI) / SEG;
    P.push(Math.cos(a), Math.sin(a), 0); UV.push(0, 1); CO.push(0, 0);
  }
  for (let k = 0; k < SEG; k++) I.push(0, 1 + k, 1 + ((k + 1) % SEG));
  const quad = (a, idx, genre, graine) => {
    const v = P.length / 3;
    for (const [cx, cy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { P.push(Math.cos(a), Math.sin(a), idx); UV.push(genre, graine); CO.push(cx, cy); }
    I.push(v, v + 1, v + 2, v, v + 2, v + 3);
  };
  for (let s = 0; s < ETI; s++) quad(((s + r() * 0.7) * DEUX_PI) / ETI, s, 1, s / ETI + r() * 0.05);
  for (let s = 0; s < MOR; s++) quad(((s + 0.5 + r() * 0.6) * DEUX_PI) / MOR, s, 2, 0.5 + s / MOR + r() * 0.05);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
  g.setAttribute('aCoin', new THREE.Float32BufferAttribute(CO, 2));
  g.setIndex(I);
  const inst = {};
  for (const nom of ['aPop0', 'aPop1', 'aVar', 'aVar2']) {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(nb * 4), 4);
    a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute(nom, a);
    inst[nom] = a;
  }
  for (let i = 0; i < nb; i++) inst.aPop0.array[i * 4 + 3] = -1e4;   // éclats inactifs : très vieux
  g.instanceCount = nb;
  return { geo: g, inst };
}

function geometrieTirs(nb) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 3));
  g.setAttribute('aCoin', new THREE.Float32BufferAttribute([-1, -1, 1, -1, 1, 1, -1, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const dep = new THREE.InstancedBufferAttribute(new Float32Array(nb * 4), 4);
  const arr = new THREE.InstancedBufferAttribute(new Float32Array(nb * 4), 4);
  dep.setUsage(THREE.DynamicDrawUsage); arr.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < nb; i++) { dep.array[i * 4 + 3] = -1e4; arr.array[i * 4 + 3] = 1; }
  g.setAttribute('aDepart', dep);
  g.setAttribute('aArrivee', arr);
  g.instanceCount = nb;
  return { geo: g, dep, arr };
}

// effets : alpha prémultiplié (alpha 0 = additif pur, comme dans le jeu ; > 0 = masque une part du fond)
function matFx(uniforms, vertexShader, fragmentShader, cle) {
  const m = new THREE.ShaderMaterial({
    uniforms, vertexShader, fragmentShader,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    // forceSinglePass : sans lui, three r160 dessine deux fois (dos puis face) tout matériau transparent
    // DoubleSide et compile deux programmes par effet
    transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide, forceSinglePass: true,
  });
  m.customProgramCacheKey = () => cle;
  m.userData.oeuvre = true;
  m.userData.gravure = false;
  return m;
}

/**
 * Charge Luosh. Ne rejette jamais : renvoie null si le fichier manque ou est invalide.
 * Tout est en coordonnées du parent (le groupe du chapitre) : placer() pose le boss, face à +z (vers la caméra).
 * @param {object} ctx  contexte du moteur
 * @param {{ echelle?: number, basse?: boolean, reduit?: boolean }} opts  echelle : mètres par unité du maillage
 */
export async function chargerLuosh(ctx, opts = {}) {
  const echelle = Number.isFinite(opts.echelle) ? opts.echelle : 0.95;
  const basse = !!opts.basse, reduit = !!opts.reduit;
  const G = echelle / 1.4;                                 // mètres par unité du jeu
  let lu;
  try { lu = await lire(URL_LUOSH); } catch (e) { console.warn('[luosh] luosh.json indisponible :', e); return null; }
  let gb;
  try { gb = geometrieBoss(lu.doc, lu.buf); } catch (e) { console.warn('[luosh] maillage invalide :', e); return null; }
  const bras = Array.isArray(lu.doc.bras) && lu.doc.bras.length === 8 ? lu.doc.bras.map(Number) : [2.6, 2.6, 2.6, 2.6, 2.6, 2.6, 2.6, 2.6];
  const jetables = [gb.geo, gb.halo];
  const r = alea(5113);

  // ---------------------------------------------------------------- matériaux du boss (un programme)
  const uT = { value: 0 };
  const anim = {
    uT, uFige: { value: reduit ? 1 : 0 },
    uWavePhase: { value: 0 }, uWaveAmp: { value: 0.75 }, uReach: { value: 1 }, uCurl: { value: 0.15 }, uTrail: { value: 0.07 },
    uLift: { value: 0.4 }, uSqueeze: { value: 0 }, uBreath: { value: 0 }, uPulseTime: { value: -100 }, uStretchPhase: { value: 0 },
    uLightPhase: { value: 0 }, uLightAmp: { value: 0.55 }, uHeartTime: { value: 10 }, uAwake: { value: 1 }, uArmsOff: { value: 0 },
    uDeathPop: { value: 0 }, uDeathSwell: { value: 0 }, uWeaken: { value: 0 }, uCharge: { value: 0 }, uHitTime: { value: -100 },
    uSeed: { value: 3.7 }, uImpact: { value: new THREE.Vector4(0, 0, 0, 100) }, uBras: { value: bras },
    // lumière : celle de util/decorjeu.js (lune du kit, ambiance claire de « la plongée claire »)
    uDirLum: { value: new THREE.Vector3(0.35, 0.90, 0.25).normalize() },
    uCiel: { value: new THREE.Color(0.86, 0.94, 1.0) },
    uSol: { value: new THREE.Color(0.40, 0.62, 0.78) },
    uGain: { value: 1.0 },
    uPlafond: { value: 1.15 },
  };
  function materiau(m, halo, gelee) {
    const u = {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uGonfle: { value: halo ? m.haloLargeur * G : 0 },
      uTeinte: { value: new THREE.Vector3(...m.teinte) }, uEmission: { value: m.emission },
      uBord: { value: new THREE.Vector3(...m.bord) }, uBordPuiss: { value: m.bordPuiss }, uBordForce: { value: m.bordForce },
      uWrap: { value: m.wrap }, uLumiere: { value: m.lumiere }, uAmbiance: { value: m.ambiance },
      uOmbre: { value: new THREE.Vector3(...m.ombre) }, uSpec: { value: m.spec }, uGloss: { value: m.gloss },
      uOpacite: { value: m.opacite }, uOpaciteBord: { value: m.opaciteBord },
      uHalo: { value: halo ? 1 : 0 }, uHaloPuiss: { value: m.haloPuiss }, uHaloForce: { value: m.haloForce }, uHaloBase: { value: m.haloBase },
      uResiste: { value: m.resiste },
    };
    Object.assign(u, anim);
    const transparent = halo || gelee;
    const mat = new THREE.ShaderMaterial({
      uniforms: u, vertexShader: VERT, fragmentShader: FRAG, fog: true,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor, blendDst: halo ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor,
      transparent, depthWrite: !transparent,
    });
    mat.customProgramCacheKey = () => 'formes-luosh-v1';
    mat.userData.oeuvre = true;
    mat.userData.gravure = false;
    jetables.push(mat);
    return mat;
  }

  // ---------------------------------------------------------------- hiérarchie : groupe (placé) > pivot (balancement) > maillages
  const groupe = new THREE.Group();
  groupe.name = 'luosh';
  const pivot = new THREE.Group();
  pivot.name = 'luosh-pivot';
  groupe.add(pivot);
  const maillages = new THREE.Group();
  maillages.name = 'luosh-boss';
  maillages.scale.set(echelle, echelle, -echelle);        // repère Unity du maillage : z vers le fond
  pivot.add(maillages);
  if (!basse) {
    const h = new THREE.Mesh(gb.halo, [materiau(SOLIDE, true, false), materiau(GELEE, true, true)]);
    h.name = 'luosh-halo'; h.raycast = rien; h.renderOrder = 1;
    maillages.add(h);
  }
  const corps = new THREE.Mesh(gb.geo, [materiau(SOLIDE, false, false), materiau(GELEE, false, true)]);
  corps.name = 'luosh-corps'; corps.raycast = rien; corps.renderOrder = 1;
  maillages.add(corps);

  // ---------------------------------------------------------------- éclats, boule, onde, balles
  const N_POPS = basse ? 24 : 40;
  const gp = geometriePop(N_POPS);
  jetables.push(gp.geo);
  const uFx = { uT, uG: { value: G }, uGainFx: { value: reduit ? 0.3 : 0.42 }, uPlafondFx: { value: 0.9 }, uOccl: { value: 0.72 } };
  const matPop = matFx(uFx, POP_VERT, POP_FRAG, 'formes-luosh-pop-v1');
  jetables.push(matPop);
  const pops = new THREE.Mesh(gp.geo, matPop);
  pops.name = 'luosh-eclats'; pops.frustumCulled = false; pops.raycast = rien; pops.renderOrder = 3;
  groupe.add(pops);
  let iPop = 0;
  // un éclat EnemyDeathPop : position (repère du groupe), taille (1 = méduse), version légère
  function eclat(x, y, z, t, taille, leger) {
    const i = iPop; iPop = (iPop + 1) % N_POPS;
    const a0 = gp.inst.aPop0.array, a1 = gp.inst.aPop1.array, v = gp.inst.aVar.array, v2 = gp.inst.aVar2.array;
    a0.set([x, y, z, t], i * 4);
    a1.set([taille * G, entre(r, 0, 100), entre(r, 0, DEUX_PI), 0], i * 4);
    const morceaux = leger ? Math.floor(entre(r, 2, 4.999)) : Math.floor(entre(r, 3, 8.999));
    const etincelles = leger ? Math.floor(entre(r, 5, 9.999)) : Math.floor(entre(r, 6, 14.999));
    v.set([morceaux, Math.floor(entre(r, 0, 7.999)), etincelles, Math.floor(entre(r, 0, 13.999))], i * 4);
    v2.set([entre(r, 0.6, 1.35), entre(r, 0.7, 1.3), entre(r, 0.75, 1.1), entre(r, -0.45, 0.45)], i * 4);
    for (const k of ['aPop0', 'aPop1', 'aVar', 'aVar2']) gp.inst[k].needsUpdate = true;
  }

  const plan = new THREE.PlaneGeometry(1, 1);
  jetables.push(plan);
  const uBoule = {
    // taille × 0,6 : le jeu la cadre plus grande que l'écran (sur fond nuit) ; ici elle doit rester une boule
    uT, uT0: { value: -1e4 }, uDuree: { value: BOULE.duree }, uTaille: { value: BOULE.taille * G * 0.6 }, uMode: { value: 0 },
    uGraine: { value: 0 }, uNuages: { value: 5 }, uIntensite: { value: reduit ? 1.3 : 2.2 }, uPlafondFx: { value: 1.0 }, uOccl: { value: 0.8 },
  };
  const matBoule = matFx(uBoule, BOULE_VERT, BOULE_FRAG, 'formes-luosh-boule-v1');
  const uOnde = {
    uT, uT0: { value: -1e4 }, uDuree: { value: ONDE.duree }, uTaille: { value: ONDE.taille * G }, uMode: { value: 1 },
    uGraine: { value: 0 }, uNuages: { value: 0 }, uIntensite: { value: reduit ? 0.5 : 1.0 }, uPlafondFx: { value: 1.0 }, uOccl: { value: 0 },
  };
  const matOnde = matFx(uOnde, BOULE_VERT, BOULE_FRAG, 'formes-luosh-boule-v1');
  jetables.push(matBoule, matOnde);
  const boule = new THREE.Mesh(plan, matBoule);
  boule.name = 'luosh-boule'; boule.frustumCulled = false; boule.raycast = rien; boule.renderOrder = 4;
  const onde = new THREE.Mesh(plan, matOnde);
  onde.name = 'luosh-onde'; onde.frustumCulled = false; onde.raycast = rien; onde.renderOrder = 3;
  groupe.add(onde, boule);

  const N_TIRS = 24;
  const gt = geometrieTirs(N_TIRS);
  jetables.push(gt.geo);
  const uTir = {
    uT, uLargeur: { value: TIR.largeur * G * 0.8 }, uLongueur: { value: TIR.longueur * G },
    uCouleur: { value: new THREE.Vector3(1.0, 0.78, 0.10) }, uPlafondFx: { value: 1.5 },
  };
  const matTir = matFx(uTir, TIR_VERT, TIR_FRAG, 'formes-luosh-tir-v1');
  jetables.push(matTir);
  const tirs = new THREE.Mesh(gt.geo, matTir);
  tirs.name = 'luosh-balles'; tirs.frustumCulled = false; tirs.raycast = rien; tirs.renderOrder = 3;
  groupe.add(tirs);
  let iTir = 0;
  const arrivees = [];                                     // balles en vol : { t, x, y } (impact dans le repère du groupe)

  // ---------------------------------------------------------------- état
  let etat = 'vivant';                                     // 'vivant' | 'mourant' | 'absent'
  let vie = 1, tMort = 0, tEclat = -Infinity, tReveil = -Infinity, prochainPetit = 0;
  let wave = 0, respir = r() * DEUX_PI, deplie = 3.7 * 0.37, battu = 0, tourne = 0, vitesseTour = 28;
  let dernierEclair = -1, dernierRebond = -1, prochainPouls = 2.5;
  const secousse = new THREE.Vector3();
  let tSecousse = -Infinity;
  const inv = new THREE.Matrix4();
  const _v = new THREE.Vector3();
  const rayonMort = gb.rayon * 0.75 * echelle;             // BossPieuvreMort : étendue x du maillage × 0,75
  const avant = 1.6 * G;                                   // les éclats de mort passent devant le corps (−1,6 dans le jeu)

  function placer(pos, lacet = 0, tangage = 0) {
    groupe.position.fromArray(pos);
    groupe.rotation.set(tangage, lacet, 0, 'YXZ');
    groupe.updateMatrix();
    inv.copy(groupe.matrix).invert();
  }

  // centre du corps (repère du parent)
  function centre(out) {
    const o = out && out.isVector3 ? out : new THREE.Vector3();
    return o.copy(pivot.position).applyMatrix4(groupe.matrix);
  }

  function reinitialiser() {
    anim.uArmsOff.value = 0; anim.uDeathPop.value = 0; anim.uDeathSwell.value = 0; anim.uSqueeze.value = 0; anim.uCharge.value = 0;
    anim.uWaveAmp.value = 0.75; anim.uCurl.value = 0.15; anim.uReach.value = 1;
    anim.uImpact.value.set(0, 0, 0, 100);
  }

  function reapparaitre(t) {
    etat = 'vivant';
    maillages.visible = true;
    reinitialiser();
    tReveil = t;
    anim.uAwake.value = 0;
    arrivees.length = 0;
  }
  function cacher() {
    etat = 'absent';
    maillages.visible = false;
    arrivees.length = 0;
  }
  function mourir(t) {
    if (etat !== 'vivant') return;
    etat = 'mourant';
    tMort = t;
    prochainPetit = t;
    vitesseTour = Math.max(vitesseTour, 30);
    anim.uAwake.value = 1;
  }

  // une balle du nez du sous-marin (repère du parent) vers un point du dôme
  function tirer(depart, t) {
    if (etat !== 'vivant') return;
    const i = iTir; iTir = (iTir + 1) % N_TIRS;
    _v.copy(depart).applyMatrix4(inv);
    const a = r() * DEUX_PI, rr = Math.sqrt(r()) * 0.85 * echelle;
    const x = pivot.position.x + Math.cos(a) * rr, y = pivot.position.y + Math.sin(a) * rr;
    const z = echelle * (1.15 - 0.45 * (rr / echelle) * (rr / echelle));
    const duree = Math.max(0.12, _v.distanceTo(new THREE.Vector3(x, y, z)) / (TIR.vitesse * G));
    gt.dep.array.set([_v.x, _v.y, _v.z, t], i * 4);
    gt.arr.array.set([x, y, z, duree], i * 4);
    gt.dep.needsUpdate = true; gt.arr.needsUpdate = true;
    arrivees.push({ t: t + duree, x, y, z });
  }

  function toucher(h, t) {
    // éclat bleu au point touché (petit EnemyDeathPop léger), éclair et rebond du corps (intervalles du jeu)
    eclat(h.x, h.y, h.z + 0.05, t, 0.42, true);
    if (t - dernierEclair >= 0.1) { anim.uHitTime.value = t; dernierEclair = t; }
    if (!reduit && t - dernierRebond >= 0.28) {           // mouvement réduit : pas d'écrasement à 4 Hz
      dernierRebond = t;
      // point touché dans le repère du maillage (tourne avec lui ; z inversé sans effet sur xy)
      const dx = (h.x - pivot.position.x) / echelle, dy = (h.y - pivot.position.y) / echelle;
      const a = -maillages.rotation.z, c = Math.cos(a), s = Math.sin(a);
      anim.uImpact.value.set(dx * c - dy * s, dx * s + dy * c, 0, 0);
    }
  }

  function eclater(t) {
    tEclat = t;
    maillages.visible = false;
    etat = 'absent';
    const cx = pivot.position.x, cy = pivot.position.y, cz = pivot.position.z + avant;
    boule.position.set(cx, cy, cz);
    onde.position.set(cx, cy, cz - 0.05);
    uBoule.uT0.value = t; uBoule.uGraine.value = entre(r, 0, 100); uBoule.uNuages.value = Math.floor(entre(r, 5, 7.999));
    if (!reduit) uOnde.uT0.value = t;
    // tailles du jeu (5 ; 1,8–2,6) un peu réduites : sur l'eau claire, les morceaux de néon du gros éclat
    // faisaient une nappe pâle de 8 m qui voilait tout le portail pendant 1,7 s
    eclat(cx, cy, cz + 0.02, t, 3.6, false);
    const n = basse ? 4 : 6;
    for (let i = 0; i < n; i++) {
      const a = (i * DEUX_PI) / n + entre(r, -0.3, 0.3);
      eclat(cx + Math.cos(a) * rayonMort * 0.55, cy + Math.sin(a) * rayonMort * 0.55, cz, t, entre(r, 1.5, 2.1), true);
    }
    if (!reduit) tSecousse = t;
    arrivees.length = 0;
  }

  function update(t, dt) {
    if (!Number.isFinite(t)) return;
    const d = Math.min(Math.max(dt || 0, 0), 0.05);
    uT.value = t;
    const lent = reduit ? 0 : 1;

    // balles arrivées
    for (let i = arrivees.length - 1; i >= 0; i--) {
      if (arrivees[i].t > t) continue;
      if (etat === 'vivant') toucher(arrivees[i], arrivees[i].t);
      arrivees.splice(i, 1);
    }

    // respiration, vague, bras qui se déplient, cœur (BossPieuvre, pose de repos)
    const hp = clamp01(vie);
    const periode = 2.8 * lerp(0.7, 1, hp);
    respir += (d * DEUX_PI / periode) * lent;
    if (etat !== 'mourant') wave += d * 1.25 * lent;
    deplie += d * 0.6 * lent;
    battu += d;
    if (battu >= 1.7 * lerp(0.85, 1, hp)) battu = 0;
    const lb = 0.5 + 0.5 * Math.sin(respir);
    anim.uBreath.value = Math.sin(respir) * lent;
    anim.uLightPhase.value = respir;
    anim.uStretchPhase.value = deplie;
    anim.uHeartTime.value = reduit ? 10 : battu;            // 10 = repos (pas de battement)
    if (!reduit && t >= prochainPouls && etat === 'vivant') { anim.uPulseTime.value = t; prochainPouls = t + 2.6 + r() * 1.4; }
    if (anim.uImpact.value.w < 100) anim.uImpact.value.w += d;

    // réveil (il se rallume du cœur jusqu'au bout des bras)
    if (etat === 'vivant') anim.uAwake.value = clamp01((t - tReveil) / 1.4);

    // rotation : plus vite quand les PV baissent (sens horaire vu de la caméra)
    if (etat === 'vivant') vitesseTour = lerp(28, 55, 1 - hp);
    let vt = vitesseTour;
    if (etat === 'mourant') { const k = clamp01((t - tMort) / MORT.duree); vt = vitesseTour * (1 + 4 * k * k); }
    tourne += vt * d * lent;
    if (tourne > 360) tourne -= 360;
    maillages.rotation.z = -tourne * Math.PI / 180;
    anim.uTrail.value = Math.min(0.4, vt * 0.0025) * lent;

    // balancement doux (repère du groupe) ; le pivot porte aussi la cible des balles
    pivot.position.set(0.55 * G * Math.sin((t * DEUX_PI) / 8) * lent, 0.16 * G * Math.sin(respir - 0.8) * lent, 0);

    if (etat === 'vivant') {
      anim.uWeaken.value = (1 - hp) * 0.45 + 0.22 * (1 - lb);
      anim.uWavePhase.value = wave;
    } else if (etat === 'mourant') {
      // se tord, petits éclats de plus en plus près du cœur, gonfle et blanchit, puis éclate
      const age = t - tMort, k = clamp01(age / MORT.duree);
      wave += d * lerp(5, 14, k) * lent;
      anim.uWavePhase.value = wave;
      const pop = clamp01((age - (MORT.duree - MORT.gonfle)) / MORT.gonfle);
      anim.uWaveAmp.value = lerp(0.75, 1.15, clamp01(k * 2));
      anim.uCurl.value = lerp(0.15, 0.5, k);
      anim.uReach.value = lerp(1, 0.82, k);
      anim.uSqueeze.value = lerp(0.2, 0.9, k) * (1 - pop) - 0.6 * pop;
      anim.uCharge.value = 0.5 * k;
      anim.uDeathPop.value = pop;
      anim.uDeathSwell.value = MORT.swell;
      anim.uWeaken.value = 0.45 * (1 - pop);
      if (r() < 0.25) anim.uHitTime.value = t;
      anim.uArmsOff.value = clamp01(k / 0.8) * 8.6;
      while (prochainPetit <= t && age < MORT.duree - MORT.gonfle * 0.5) {
        prochainPetit += MORT.petitEclat * (basse ? 1.6 : 1);
        const a = r() * DEUX_PI, rr = rayonMort * entre(r, 0.3, 0.95) * (1 - 0.55 * k);
        eclat(pivot.position.x + Math.cos(a) * rr, pivot.position.y + Math.sin(a) * rr, avant, t, entre(r, 1.1, 1.9) * 0.75, true);
      }
      if (age >= MORT.duree) eclater(t);
    }

    // secousse (PieuvreCameraShake 0,35 / 0,8 s) : décalage du monde, relu par le chapitre
    secousse.set(0, 0, 0);
    const as = t - tSecousse;
    if (as >= 0 && as < 0.7) {
      const env = (1 - as / 0.7) * (1 - as / 0.7), amp = 0.35 * G * 0.55;
      secousse.set(
        amp * env * (Math.sin(as * 131) * 0.6 + Math.sin(as * 197 + 1.7) * 0.4),
        amp * env * (Math.sin(as * 113 + 2.3) * 0.6 + Math.sin(as * 229 + 0.3) * 0.4),
        amp * env * 0.4 * Math.sin(as * 157 + 3.1),
      );
    }
  }

  function setVie(v) { vie = clamp01(Number(v)); }

  function dispose() {
    for (const x of jetables) { try { x.dispose(); } catch (e) { /* déjà libéré */ } }
    jetables.length = 0;
  }

  placer([0, 0, 0]);
  reinitialiser();
  return {
    groupe, placer, centre, update, setVie, tirer, mourir, reapparaitre, cacher, dispose, secousse,
    get etat() { return etat; },
    get vie() { return vie; },
    depuisEclat(t) { return t - tEclat; },
    rayon: gb.rayon * echelle,
  };
}

export default { chargerLuosh };
