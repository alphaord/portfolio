// js/chapitres/omega.js — Chapitre Ω « CONTACT » (lot B).
// L'œil du cyclone, au sommet. Un plateau d'eau parfaitement immobile cerné de neuf pierres levées ; tout autour,
// le mur de l'orage tourne lentement, déchiré au ras de l'horizon sur une aube lointaine où veille une porte Λ
// minuscule. Au-dessus, le héros : l'éclipse d'or, couronne ouverte en bas, dont le Trait trace les deux pieds.
// La boucle Α → Ω se referme.
// Contrat : SPEC_V2 §3.7 (fiche), §6.6 (exports, ctx, update), §6.7 (utilitaires), §6.12 (budget).
// Les utilitaires sont importés dynamiquement : si l'un d'eux manque ou casse, le chapitre se construit
// quand même avec un repli plus simple (avertissement en console), jamais une page noire.
//
// Écarts assumés :
//  - un plan de caméra ajouté à p = 0,08, à 1,5 m : la caméra monte le long de la falaise, franchit la lèvre
//    du plateau sans traverser la roche et passe au-dessus de la pierre levée arrière (les quatre plans de la
//    fiche sont conservés tels quels) ;
//  - la falaise est en surplomb sous la lèvre : la caméra « arrive par le bas » à 2 m du bord ;
//  - trouée zénithale de 40° de demi-angle (bord nuageux jusqu'au sommet du mur, à 47°) : avec 25°, les
//    étoiles resteraient hors cadre même au plan d'arrivée ;
//  - le mur, la calotte du ciel et le plan d'aube (900 m) partagent un seul programme de shader ;
//  - la porte Λ est posée à 610 m, entre la déchirure (320 m) et l'aube (900 m) : on la voit par la déchirure ;
//  - le plan de l'éclipse tourne autour de Y vers la caméra (billboard cylindrique, plan vertical) et passe
//    1,5 m derrière le Trait : le disque reste rond dans la vue ET dans son reflet (un plan qui fixerait la
//    caméra serait écrasé de 11 % dans le miroir) ; les pieds du Ω restent devant ;
//  - finitions : au repos, la caméra tourne de 10,3° (le héros passe à droite du titre, sans setViewOffset
//    qui casserait le Reflector), FOV 44 ; portrait via camera() (héros au-dessus du bloc) ; mur de l'orage en
//    grandes masses calmes, liserés argent et traits gravés ; couronne et post réglés à 0,14–0,16 de luminance ;
//  - second tour : fond calmé (encre et bleu nuit, reflet −30 %), couronne d'or chaud sur disque noir :
//    luminance moyenne 0,105–0,115 (le héros porte l'image, le fond ne la dispute plus).

import * as THREE from 'three';

// ================================================================ meta (6.6.1)
export const meta = {
  id: 'omega',
  lettre: 'Ω',
  index: 6,
  nom: 'Contact',
  libelle: 'CONTACT',
  hauteurVh: 130,
  stations: [0.42, 1.0],
  contenu: [0.15, 1.0],
  raccord: null,                 // dernier chapitre
  // Pas de setViewOffset ici : avec un frustum décalé, la caméra miroir du Reflector (retournée) couvre le
  // mauvais côté et le reflet s'étire à gauche. Le héros est poussé à droite du titre par un lacet de la
  // caméra (PLANS, LACET_REPOS) ; en portrait, camera() le place au-dessus du bloc.
  decalageCadre: 0,
};
const DECALAGE = meta.decalageCadre;

// ================================================================ constantes de la scène (coordonnées locales)
const DEG = Math.PI / 180;
const R = 12;                                   // rayon du disque noir de l'éclipse (≈ 8° apparents)
const DEMI = 23;                                // plan de 46 × 46 m
const ECLIPSE = [0, 46, -170];
const Z_PLAN = -171.5;                          // le plan de l'éclipse passe juste derrière le Trait
const Y_JONCTION = 46 - 0.94 * R;               // le Trait arrive au centre de l'ouverture
const Y_PIED = 46 - 0.9063 * R;                 // extrémités de la couronne (−115° et −65°)
const X_COURONNE = 0.4226 * R;
const X_PIED = 0.92 * R;
// Montée : vue depuis le repos, chaque segment gagne la même hauteur à l'écran (≈ 63 px en 1440 × 900) et
// la pointe arrive par en dessous dans l'ouverture. L'ancien tracé (y 12 → 24 → 35 puis palier vers −170 m)
// fuyait dans l'axe de la caméra : trois segments écrasés dans le disque, un gribouillis qui redescendait.
// Le dernier segment (vers l'anneau) va d'un trait de −90 à −170 m : au loin, chaque segment de contrôle
// se couvre du même nombre de coudes sur moins de pixels ; un seul long segment y garde 3 à 5 coudes amples
// au lieu d'un zigzag serré illisible au départ de l'anneau.
const TRAIT_MONTEE = [[0, 0.02, -19], [2, 2.2, -50], [-2.5, 8.4, -90], [0, Y_JONCTION, -170]];
const TRAIT_PIED_G = [[0, Y_JONCTION, -170], [-X_COURONNE, Y_PIED, -170], [-X_PIED, Y_PIED, -170]];
const TRAIT_PIED_D = [[0, Y_JONCTION, -170], [X_COURONNE, Y_PIED, -170], [X_PIED, Y_PIED, -170]];

// Plans de caméra (p local) ; camera() les interpole comme le moteur (Catmull-Rom centripète + PCHIP)
// Repos : la scène reste symétrique, la caméra tourne de LACET_REPOS vers la gauche, ce qui pousse
// l'éclipse vers 64 % de la largeur (16:10) et libère le bloc de titre ; FOV 44 pour laisser de l'air
// entre la couronne et l'en-tête, et entre le reflet et le bas de l'écran.
const LACET_REPOS = 10.3 * Math.PI / 180;
const cibleRepos = (z, y) => [-(z + 40) * Math.tan(LACET_REPOS), y, -40];
const PLANS = [
  { p: 0.00, position: [0, -6, 22],     cible: [0, 30, -10],  fov: 40 },   // arrive par le bas, regard levé
  { p: 0.08, position: [0, 1.5, 21.3],  cible: [0, 15, -32],  fov: 40 },   // franchit la lèvre (plan ajouté)
  { p: 0.15, position: [0, 0.8, 16],    cible: [0, 8, -40],   fov: 40 },   // se redresse
  { p: 0.30, position: [0, 1.2, 14],    cible: cibleRepos(14, 1.8), fov: 44 },     // repos, cadré à droite
  { p: 1.00, position: [0, 1.25, 11.5], cible: cibleRepos(11.5, 1.9), fov: 44 },   // poussée lente
];
// Portrait (aspect < 1, FOV compensé par le moteur, plafonné à 60°) : le bloc texte occupe la moitié basse.
// Caméra reculée, regard plongé : éclipse sous l'en-tête, figure posée sur l'horizon au-dessus du libellé ;
// le reflet (atténué en portrait, voir update) descend derrière le haut du bloc. Téléphone (aspect ≈ 0,46) :
// plongé de 9,6° ; tablette (aspect ≈ 0,75, FOV 56°, bloc plus bas) : 6,3° ; camera() interpole selon l'aspect.
// L'arrivée (p ≤ 0,15) est celle du paysage.
const PLANS_PORTRAIT = [
  PLANS[0], PLANS[1], PLANS[2],
  { p: 0.30, position: [0, 1.7, 17.5],  cible: [0, -8.0, -40], fov: 40 },
  { p: 1.00, position: [0, 1.7, 16],    cible: [0, -7.8, -40], fov: 40 },
];
const PLANS_PORTRAIT_TABLETTE = [
  PLANS[0], PLANS[1], PLANS[2],
  { p: 0.30, position: [0, 1.7, 17.5],  cible: [0, -4.65, -40], fov: 40 },
  { p: 1.00, position: [0, 1.7, 16],    cible: [0, -4.5, -40],  fov: 40 },
];
const ASPECT_TEL = 0.46, ASPECT_TABLETTE = 0.75;
const MELANGE_EAU = 0.85, MELANGE_EAU_PORTRAIT = 0.55;
const CAMERA_REPOS = [0, 1.2, 14];
const GRAVURE_CIEL = 0.15;                        // force des traits gravés du mur de l'orage (0 = lavis) ; fond calme

const PORTE = { position: [-20, -10, -610], hauteur: 14 };
const BARRE_PORTE = [-20, -10 + 0.364 * 14, -610];   // barre d'or de la carte « porte » (36 % de sa hauteur)
const AUBE_Y = -18;                                   // ligne la plus claire de l'aube (plan à 900 m)
const RAYON_ETOILES = 280;                            // devant le mur (320 m) et sous la calotte (300 m)
const FIGURE = { x: -1.2, z: 4, hauteur: 1.8, lisere: 1.4, lisereSurvol: 2.3 };
const OR0 = 80;                                       // cd, au pied du Trait
const ECLAT_ECLIPSE = 0.85;                           // émission de la couronne (−15 % : or chaud, plus de cœur blanc)

// Profil de la roche (r, y) : lèvre immergée, lèvre émergée, falaise en surplomb, pied de la montagne
const PROFIL_ROCHER = [
  [18.6, -1.3], [19.3, -0.5], [19.75, -0.06], [20.0, 0.08], [20.28, 0.13], [20.46, 0.02], [20.42, -0.35],
  [20.05, -1.0], [19.4, -2.2], [18.6, -4.0], [17.9, -6.6], [17.35, -10], [17.15, -14.5], [17.6, -20.5],
  [19.3, -28], [23.2, -37], [30.5, -48], [42, -61], [58, -76],
];

// Teintes (sRGB) ; réglables après mesure de la luminance (?debug)
// Coucher de soleil (retour de Paul, 23/11) : masses violet ardoise, liserés pêche, ciel bleu, pierres claires
const T = {
  murBase: '#4A4868', murLisere: '#F2A878', or: '#FFB21E', glace: '#9FD8FF',
  aube1: '#F6C98B', aube2: '#E9A86B', zenith: '#3F5A9E', bordCiel: '#8A8FC0',
  limbe: '#FFCF78', c1: '#FFDB90', c2: '#F4CD84', c3: '#9A7434',   // or chaud (l'ACES blanchissait #FFE7A3)
  roche: '#5E5552', pierres: '#6A605C', eau: '#2E3A4C',
};

// ================================================================ shaders
// Mur de l'orage (uType 0), calotte du ciel avec la trouée et ses étoiles (1), aube lointaine (2).
const ORAGE_VS = /* glsl */`
uniform mat4 uMatLocale;
varying vec3 vPosC;
varying vec3 vPosW;
void main() {
	vec4 pm = modelMatrix * vec4( position, 1.0 );
	vPosW = pm.xyz;
	vPosC = ( uMatLocale * vec4( position, 1.0 ) ).xyz;
	gl_Position = projectionMatrix * viewMatrix * pm;
}
`;

const ORAGE_FS = /* glsl */`
uniform float uType;
uniform float uTemps;
uniform sampler2D uBruit2D;
uniform vec3 uBase;
uniform vec3 uLiser;
uniform vec3 uOr;
uniform vec3 uGlace;
uniform vec3 uAube1;
uniform vec3 uAube2;
uniform vec3 uZenith;
uniform vec3 uBordCiel;
uniform vec4 uEclairs[ 6 ];
uniform float uHaloEclipse;
uniform float uAubeY;
uniform float uAubeForce;
uniform float uGravure;
uniform float uYEau;
uniform vec3 uCamPos;
varying vec3 vPosC;
varying vec3 vPosW;

#define TAU 6.28318530718
#define PI 3.14159265359

float sq( float x ) { return x * x; }
float angDist( float a, float b ) { return abs( mod( a - b + PI, TAU ) - PI ); }

// Densité des masses : fbm 3 octaves sur un domaine déjà déformé
float densite( vec2 qq ) {
	return texture( uBruit2D, qq ).r * 0.63
	     + texture( uBruit2D, qq * 2.0 + vec2( 0.37, 0.11 ) ).r * 0.25
	     + texture( uBruit2D, qq * 4.0 + vec2( 0.71, 0.53 ) ).r * 0.12;
}

// Nuage d'orage : grandes masses calmes (déformation faible et lente, plus de veines « marbre »),
// sommets éclairés par l'œil (la densité baisse vers le haut), creux d'encre.
// dens = densité ; retour = base + liserés ; haut = direction « vers le haut » dans q (liseré)
vec3 nuage( vec2 q, vec2 haut, out float dens ) {
	vec2 w = texture( uBruit2D, q * 0.35 + vec2( uTemps * 0.0007, - uTemps * 0.0004 ) ).rg - 0.5;
	vec2 qq = q + w * vec2( 0.15, 0.1 );
	dens = densite( qq );
	float dh = densite( qq + haut );
	float lis = clamp( ( dens - dh ) * 9.0, 0.0, 1.0 ) * smoothstep( 0.36, 0.64, dens );
	float creux = 1.0 - smoothstep( 0.3, 0.62, dens );
	vec3 c = uBase * ( 0.3 + 1.6 * dens ) * ( 1.0 - 0.7 * creux );
	// fond calme, encre et bleu nuit : relief des masses ramené à 55 % autour d'un plancher bleu nuit,
	// liserés plus discrets (écart type du ciel −25 % à luminance moyenne égale, mesuré en 1440 × 900)
	c = mix( uBase * 2.4, c, 0.55 );
	return c + uLiser * ( lis * 0.9 );
}

// Gravure « carte à gratter » : traits clairs horizontaux sur l'encre, épaisseur selon le ton,
// moyenne conservée ; les traits épousent les masses (décalés par la densité) ; fondu vers le ton
// moyen sous 6 px d'espacement (aucun moiré) ; jamais dans le reflet (Reflector demi-résolution).
vec3 graver( vec3 col, float y, float dens, float force ) {
	force *= step( uYEau, cameraPosition.y );               // caméra miroir du Reflector : sous le plan d'eau
	if ( force <= 0.001 ) return col;
	float u = y / 2.1 + ( dens - 0.5 ) * 3.5;               // les traits ondulent avec les masses
	float gu = max( fwidth( u ), 1e-5 );                    // périodes par pixel
	float ton = clamp( dot( col, vec3( 0.2126, 0.7152, 0.0722 ) ) * 9.0, 0.0, 1.0 );
	float w = mix( 0.2, 0.8, sqrt( ton ) );                 // part de la période couverte par le trait
	float d = abs( fract( u + 0.5 ) - 0.5 ) * 2.0;          // 0 sur le trait, 1 entre deux traits
	float aa = gu * 2.0;
	float m = 1.0 - smoothstep( w - aa, w + aa, d );
	m = mix( m, w, smoothstep( 0.15, 0.3, gu ) );
	return col * mix( 1.0, m / w, force );
}

// Teinte moyenne du raccord mur / calotte : pas de couture au sommet du mur
vec3 raccord() { return uBase * 1.0 + uLiser * 0.1; }

void mur() {
	float th = atan( vPosC.x, - vPosC.z );                  // 0 vers −Z (l'éclipse), couture derrière la caméra
	float y = vPosC.y;
	float ya = sqrt( y * y + 64.0 );                        // pli adouci : le bas du mur « reflète » le haut
	float rot = uTemps * 0.012 + 0.07 * smoothstep( 0.0, 300.0, ya ) * sin( uTemps * 0.011 );   // rotation + spirale bornée, lente
	vec2 q = vec2( ( th + rot ) * ( 6.0 / TAU ), ya * 0.0075 );              // 6 tuiles sur le tour : raccord exact
	float dens;
	// sous le pli, « haut » s'inverse avec ya ; nul au pli lui-même (pas de couture à y = 0)
	vec3 col = nuage( q, vec2( 0.0, 0.055 * clamp( y / 10.0, -1.0, 1.0 ) ), dens );
	col *= 0.58 + 0.6 * smoothstep( -40.0, 290.0, ya );     // le haut reçoit la lumière de l'œil
	col = mix( col, raccord(), smoothstep( 262.0, 300.0, ya ) * 0.75 );
	// halo de l'éclipse : il dore les masses éclairées, pas les creux (sinon tout le ciel vire au brun)
	float dE = sq( angDist( th, 0.0 ) / 0.34 ) + sq( ( ya - 83.0 ) / 110.0 );
	col += uAube1 * ( 0.05 * uHaloEclipse * exp( - dE ) * smoothstep( 0.4, 0.72, dens ) );
	// éclairs internes : taches bleues très atténuées
	for ( int i = 0; i < 6; i ++ ) {
		vec4 e = uEclairs[ i ];
		if ( e.w > 0.0005 ) {
			float d2 = sq( angDist( th, e.x ) / e.z ) + sq( ( ya - e.y ) / ( e.z * 320.0 ) );
			col += uGlace * ( e.w * exp( - d2 ) * ( 0.3 + 0.9 * dens ) );
		}
	}
	// gravure des masses (s'efface vers le raccord avec la calotte)
	col = graver( col, y, dens, uGravure * ( 1.0 - smoothstep( 170.0, 260.0, ya ) ) );
	// lueur bleu nuit, lisse, au ras de l'horizon : la silhouette s'y découpe (après la gravure, sans stries)
	col += uLiser * ( 0.06 * exp( - ya / 50.0 ) );
	// la déchirure : ±9° derrière l'éclipse, entre y = −20 et 20, bords déchiquetés éclairés par l'aube
	// (bord net et déchiqueté, liseré fin : plus de bourrelet cotonneux autour de l'aube)
	float jag = ( texture( uBruit2D, q * 3.0 + vec2( 0.13, 0.77 ) ).r - 0.5 ) * 0.5
	          + ( texture( uBruit2D, q * 9.0 + vec2( 0.51, 0.29 ) ).r - 0.5 ) * 0.38;
	float dT = length( vec2( th / 0.157, y / 20.0 ) ) + jag;
	float alpha = smoothstep( 0.9, 1.0, dT );
	col += uAube1 * ( 0.24 * ( 1.0 - smoothstep( 0.98, 1.1, dT ) ) * ( 0.25 + dens ) );
	if ( alpha < 0.003 ) discard;
	gl_FragColor = vec4( col, alpha );
}

void calotte() {
	vec3 dir = normalize( vPosW - cameraPosition );
	float za = acos( clamp( dir.y, -1.0, 1.0 ) );           // angle au zénith
	float ang = uTemps * 0.017;
	float ca = cos( ang );
	float sa = sin( ang );
	vec2 xz = mat2( ca, - sa, sa, ca ) * vPosC.xz;
	vec2 q = xz / 420.0 + vec2( 0.31, 0.57 );
	float dens;
	vec3 nu = nuage( q, - normalize( xz + vec2( 1e-3, 0.0 ) ) * 0.03, dens ) * 1.24;   // éclairée depuis l'œil
	float rho = length( vPosC.xz ) / 320.0;
	nu = mix( nu, raccord(), smoothstep( 0.9, 1.0, rho ) * 0.75 );
	float jag = ( texture( uBruit2D, q * 3.0 + vec2( 0.4, 0.1 ) ).r - 0.5 ) * 0.16;
	float trouee = 1.0 - smoothstep( 0.64, 0.8, za + jag );
	vec3 ciel = mix( uZenith, uBordCiel, smoothstep( 0.0, 0.72, za ) );
	vec3 col = mix( nu, ciel, trouee );
	col += uLiser * ( 4.4 * trouee * ( 1.0 - trouee ) * ( 0.3 + dens ) );   // liseré argenté du bord de l'œil
	gl_FragColor = vec4( col, 1.0 );
}

void aube() {
	float h = vPosC.y - uAubeY;
	vec3 c;
	if ( h >= 0.0 ) {
		c = mix( uAube1, uAube2, smoothstep( 0.0, 22.0, h ) ) * exp( - h / 30.0 );
	} else {
		c = uAube1 * mix( 1.0, 0.22, smoothstep( 0.0, 12.0, - h ) );
	}
	// nappes de stratus, très fines
	vec2 qs = vec2( vPosC.x * 0.0035 + uTemps * 0.0004, vPosC.y * 0.045 );
	float st = texture( uBruit2D, qs ).r * 0.6 + texture( uBruit2D, qs * vec2( 2.0, 3.0 ) + 0.3 ).r * 0.4;
	c *= 1.0 - 0.5 * smoothstep( 0.48, 0.78, st ) * smoothstep( -3.0, 8.0, h );
	// le soleil encore sous l'horizon
	c *= 1.0 + 0.6 * exp( - sq( vPosC.x / 150.0 ) ) * exp( - max( h, 0.0 ) / 16.0 );
	gl_FragColor = vec4( c * uAubeForce, 1.0 );
}

void main() {
	if ( uType < 0.5 ) mur();
	else if ( uType < 1.5 ) calotte();
	else aube();
	// reflet du ciel d'orage dans l'eau : −30 %, l'anneau et la figure portent l'image. Haute : caméra miroir
	// du Reflector (autre que la caméra du moteur, et sous le plan ; la caméra d'arrivée, sous l'eau elle
	// aussi, n'est pas concernée) ; basse : le bas du mur, vu à travers l'eau translucide, tient lieu de reflet
	// (fondu sur 8 m sous l'horizon, aucune couture)
	if ( uType < 1.5 ) {
		float sousEau = step( 0.05, distance( cameraPosition, uCamPos ) ) * ( 1.0 - step( uYEau, cameraPosition.y ) );
		if ( uType < 0.5 ) sousEau = max( sousEau, 1.0 - smoothstep( uYEau - 8.0, uYEau, vPosW.y ) );
		gl_FragColor.rgb *= 1.0 - 0.3 * sousEau;
	}
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}
`;

// L'éclipse d'or : disque noir, limbe, couronne en jets, grain de Baily, ouverture de 50° en bas.
const ECLIPSE_VS = /* glsl */`
varying vec2 vUv;
void main() {
	vUv = uv;
	gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}
`;

const ECLIPSE_FS = /* glsl */`
uniform float uTemps;
uniform float uR;
uniform float uDemi;
uniform float uIntensite;
uniform float uAllumage;
uniform float uPulse;
uniform float uPulseR;
uniform sampler2D uBruit2D;
uniform vec3 uLimbe;
uniform vec3 uC1;
uniform vec3 uC2;
uniform vec3 uC3;
uniform vec3 uDisque;
varying vec2 vUv;

#define PI 3.14159265359

float sq( float x ) { return x * x; }
float angDist( float a, float b ) { return abs( mod( a - b + PI, 2.0 * PI ) - PI ); }

void main() {
	vec2 p = ( vUv - 0.5 ) * ( 2.0 * uDemi );               // mètres, centre du disque
	float r = length( p );
	float aa = max( fwidth( r ), 1e-4 );                    // mètres par pixel
	float a = atan( p.y, p.x );                             // angle depuis +X
	vec2 cs = p / max( r, 1e-4 );
	float t = uTemps;

	// fenêtre : zéro exact avant le bord du plan (aucun bord carré, même sous le bloom)
	float fen = 1.0 - smoothstep( uDemi * 0.78, uDemi * 0.985, r );
	// ouverture en bas sur 50° (de −115° à −65°), bords doux centrés sur ±25°
	float ouv = smoothstep( 0.384, 0.489, angDist( a, -0.5 * PI ) );

	// jets : 7 lobes qui ondulent lentement, modulés par un bruit angulaire (6 à 9 jets visibles)
	float lobes = 0.5 + 0.5 * sin( 7.0 * a + 1.25 * sin( 2.0 * a + t * 0.061 ) + t * 0.021 );
	float n1 = texture( uBruit2D, cs * 0.21 + vec2( 0.13 + t * 0.0017, 0.41 ) ).r;
	float n2 = texture( uBruit2D, cs * 0.55 + vec2( 0.71, 0.29 - t * 0.0023 ) ).r;
	float jets = clamp( mix( lobes, n1, 0.42 ) + ( n2 - 0.5 ) * 0.35, 0.0, 1.0 );
	jets = jets * jets * ( 3.0 - 2.0 * jets );
	float w = uR * mix( 0.10, 0.30, jets );

	// couronne : exp(−(r − R) / w), filaments radiaux fins
	float x = max( r - uR, 0.0 );
	float f1 = texture( uBruit2D, cs * 1.9 + vec2( x * 0.0035, 0.57 ) ).r;
	float f2 = texture( uBruit2D, cs * 4.3 + vec2( 0.23, 0.11 + x * 0.006 ) ).r;
	float stries = 0.62 + 0.55 * f1 + 0.3 * ( f2 - 0.5 );
	float couronne = exp( - x / w ) * stries;
	float halo = exp( - x / ( uR * 0.75 ) );                 // couronne extérieure, large et pâle
	float s = x / ( uR * 0.42 );
	vec3 cc = mix( uC1, uC2, smoothstep( 0.0, 0.3, s ) );   // #FFDB90 → #F4CD84 → #9A7434 → transparent
	cc = mix( cc, uC3, smoothstep( 0.22, 1.0, s ) );
	vec3 lum = cc * ( couronne * 1.75 ) + uC3 * ( halo * 0.115 );  // or lumineux, sans brûler au blanc

	// limbe : de R à 1,012 R, × 3,7 (fiche : × 8, baissé après mesure : il brûlait au blanc ; × 4,3 → 3,7 :
	// liseré d'or chaud, plus de cercle blanc), jamais plus fin que 1,6 px (énergie en partie conservée)
	float lw = max( uR * 0.012, aa * 1.6 );
	float limbe = smoothstep( uR - aa * 0.75, uR + aa * 0.25, r ) * ( 1.0 - smoothstep( uR + lw - aa * 0.5, uR + lw + aa * 0.5, r ) );
	lum += uLimbe * ( 3.7 * clamp( uR * 0.012 / lw, 0.4, 1.0 ) * limbe );
	lum *= ouv;

	// grain de Baily à 40° (en haut à droite) : gaussienne × 6,5, pulsation à 0,3 Hz, aigrettes discrètes
	vec2 db = p - uR * vec2( 0.76604, 0.64279 );
	float sb = max( 0.22, aa * 1.2 );
	float perle = exp( - dot( db, db ) / ( 2.0 * sb * sb ) );
	float aura = exp( - length( db ) / 1.4 );
	float fin = max( 0.06, aa );
	float aig = exp( - abs( db.y ) / fin ) * exp( - abs( db.x ) / 3.2 ) + exp( - abs( db.x ) / fin ) * exp( - abs( db.y ) / 3.2 );
	float puls = 0.78 + 0.22 * sin( t * 1.885 );
	lum += uLimbe * ( ( perle * 6.5 + aura * 0.43 + aig * 0.22 ) * puls );

	// onde de pulsation (Ω achevé, adresse copiée, butée)
	float onde = exp( - sq( ( r - uPulseR ) / 1.6 ) ) * uPulse;
	lum += uC1 * ( onde * 1.6 * ouv );
	lum *= uIntensite * uAllumage * ( 1.0 + 0.35 * uPulse ) * fen;

	// disque noir (lueur cendrée à peine perceptible) ; alpha prémultiplié : le disque masque le fond
	float disque = 1.0 - smoothstep( uR - aa, uR, r );
	// (la couronne ne déborde plus sur le disque : 2 % de sa valeur au centre le teintaient en bronze)
	vec3 col = uDisque * ( 0.85 + 0.3 * n2 ) * disque + lum * ( 1.0 - disque );
	gl_FragColor = vec4( col, disque * fen );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}
`;

// Étoiles de la trouée (scintillement) et point d'or de la porte Λ, en un seul appel de dessin.
const ETOILES_VS = /* glsl */`
attribute vec4 aDonnees;        // x : éclat, y : phase, z : fréquence, w : type (0 étoile, 1 point d'or)
attribute vec3 aCouleur;
uniform float uTemps;
uniform float uDpr;
uniform float uTaille;
varying vec3 vCouleur;
void main() {
	vec4 mv = modelViewMatrix * vec4( position, 1.0 );
	gl_Position = projectionMatrix * mv;
	float e = aDonnees.x;
	float masque = 1.0;
	float tw;
	float taille;
	if ( aDonnees.w < 0.5 ) {
		vec3 d = normalize( position );
		float za = acos( clamp( d.y, -1.0, 1.0 ) );
		masque = 1.0 - smoothstep( 0.62, 0.76, za );       // seulement dans la trouée
		tw = 0.7 + 0.3 * sin( uTemps * aDonnees.z + aDonnees.y ) * sin( uTemps * aDonnees.z * 0.37 + aDonnees.y * 1.7 );
		taille = mix( 1.6, 3.4, e * e );
		vCouleur = aCouleur * ( ( 0.16 + 2.4 * e * e ) * tw * masque );
	} else {
		tw = 0.86 + 0.14 * sin( uTemps * aDonnees.z + aDonnees.y );
		taille = 6.0;
		vCouleur = aCouleur * tw;
	}
	gl_PointSize = masque > 0.001 ? taille * uDpr * uTaille : 0.0;
}
`;

const ETOILES_FS = /* glsl */`
varying vec3 vCouleur;
void main() {
	vec2 c = gl_PointCoord - 0.5;
	float r2 = dot( c, c ) * 4.0;
	if ( r2 >= 1.0 ) discard;
	float f = max( exp( - r2 * 4.0 ) - 0.0183, 0.0 );       // nul au bord du point
	gl_FragColor = vec4( vCouleur * f * 1.02, 1.0 );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}
`;

// Eau du palier basse : sombre et translucide, les reflets géométriques passent dessous (Fresnel).
const EAU_VS = /* glsl */`
varying vec3 vPosW;
varying vec2 vUv;
void main() {
	vUv = uv;
	vec4 w = modelMatrix * vec4( position, 1.0 );
	vPosW = w.xyz;
	gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const EAU_FS = /* glsl */`
uniform vec3 uTeinte;
uniform float uBord;
varying vec3 vPosW;
varying vec2 vUv;
void main() {
	vec3 V = normalize( cameraPosition - vPosW );
	float cosT = clamp( abs( V.y ), 0.0, 1.0 );
	float fres = 0.02 + 0.98 * pow( 1.0 - cosT, 5.0 );
	float r = length( vUv - 0.5 ) * 2.0;
	float a = mix( 0.64, 0.2, fres );                       // en vue rasante, le reflet domine
	a = mix( a, 0.96, smoothstep( 1.0 - uBord, 1.0, r ) ); // l'eau rejoint la pierre
	gl_FragColor = vec4( uTeinte, a );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}
`;

// ================================================================ outils (sans allocation dans les boucles)
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
function lisse(a, b, x) {
  const t = clamp((x - a) / ((b - a) || 1e-9));
  return t * t * (3 - 2 * t);
}
const remap = (x, a, b) => clamp((x - a) / ((b - a) || 1e-9));
const amortir = (a, b, lambda, dt) => b + (a - b) * Math.exp(-lambda * dt);
const C = (hex, k = 1) => new THREE.Color(hex).multiplyScalar(k);   // couleur linéaire (ColorManagement r160)
const v3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const rien = () => {};

// Interpolation monotone (PCHIP, Fritsch–Carlson), comme le moteur pour ses plans (6.5)
function pchip(xs, ys) {
  const n = xs.length, h = [], d = [], m = new Array(n);
  for (let k = 0; k < n - 1; k++) { h[k] = (xs[k + 1] - xs[k]) || 1e-9; d[k] = (ys[k + 1] - ys[k]) / h[k]; }
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let k = 1; k < n - 1; k++) {
    if (d[k - 1] * d[k] <= 0) m[k] = 0;
    else { const w1 = 2 * h[k] + h[k - 1], w2 = h[k] + 2 * h[k - 1]; m[k] = (w1 + w2) / (w1 / d[k - 1] + w2 / d[k]); }
  }
  return (x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let k = 0;
    while (k < n - 2 && x > xs[k + 1]) k++;
    const t = (x - xs[k]) / h[k], t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[k] + (t3 - 2 * t2 + t) * h[k] * m[k]
         + (-2 * t3 + 3 * t2) * ys[k + 1] + (t3 - t2) * h[k] * m[k + 1];
  };
}
// Plans → courbes (Catmull-Rom centripète paramétrée par PCHIP sur p, comme preparerPlans du moteur)
function courbesDe(plans) {
  const ps = plans.map((x) => x.p), n = plans.length;
  return {
    pos: new THREE.CatmullRomCurve3(plans.map((x) => v3(x.position)), false, 'centripetal'),
    cib: new THREE.CatmullRomCurve3(plans.map((x) => v3(x.cible)), false, 'centripetal'),
    versT: pchip(ps, plans.map((_, k) => k / (n - 1))),
    fov: pchip(ps, plans.map((x) => x.fov)),
  };
}
function echantillonner(c, p, position, cible) {
  const t = clamp(c.versT(p));
  c.pos.getPoint(t, position);
  c.cib.getPoint(t, cible);
  return c.fov(p);
}

function mulberry32(graine) {
  let a = (graine >>> 0) || 0x9e3779b9;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Bruit de valeur 3D déterministe (CPU), pour sculpter la roche
function hashBruit(ix, iy, iz, s) {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iy | 0, 668265263) ^ Math.imul(iz | 0, 1440662683) ^ Math.imul(s | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
function valeur3(x, y, z, s) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  let fx = x - ix, fy = y - iy, fz = z - iz;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const a = hashBruit(ix, iy, iz, s), b = hashBruit(ix + 1, iy, iz, s);
  const c = hashBruit(ix, iy + 1, iz, s), d = hashBruit(ix + 1, iy + 1, iz, s);
  const e = hashBruit(ix, iy, iz + 1, s), f = hashBruit(ix + 1, iy, iz + 1, s);
  const g = hashBruit(ix, iy + 1, iz + 1, s), h = hashBruit(ix + 1, iy + 1, iz + 1, s);
  const x1 = a + (b - a) * fx, x2 = c + (d - c) * fx, x3 = e + (f - e) * fx, x4 = g + (h - g) * fx;
  const y1 = x1 + (x2 - x1) * fy, y2 = x3 + (x4 - x3) * fy;
  return y1 + (y2 - y1) * fz;
}
function fbm3(x, y, z, oct, s) {
  let v = 0, a = 0.5, n = 0;
  for (let i = 0; i < oct; i++) { v += a * valeur3(x, y, z, s + i * 17); n += a; x *= 2.03; y *= 2.03; z *= 2.03; a *= 0.5; }
  return v / n;
}
function ridged3(x, y, z, oct, s) {
  let v = 0, a = 0.5, n = 0;
  for (let i = 0; i < oct; i++) {
    const r = 1 - Math.abs(valeur3(x, y, z, s + i * 31) * 2 - 1);
    v += a * r * r; n += a; x *= 2.1; y *= 2.1; z *= 2.1; a *= 0.5;
  }
  return v / n;
}

// Journal limité : une même erreur n'est signalée que 3 fois
const erreursVues = new Map();
function signaler(cle, e) {
  const n = (erreursVues.get(cle) || 0) + 1;
  erreursVues.set(cle, n);
  if (n <= 3) console.warn('[omega] ' + cle + (n === 3 ? ' (messages suivants masqués)' : ''), e);
}

// Appel tolérant d'une méthode d'utilitaire (un repli peut ne pas l'avoir)
function appel(o, nom, a, b, c) {
  if (!o || typeof o[nom] !== 'function') return undefined;
  try { return o[nom](a, b, c); } catch (e) { signaler(nom, e); return undefined; }
}

// Import tolérant d'un utilitaire (chemin relatif à ce module, ou spécificateur de l'importmap)
async function importer(chemin) {
  try { return await import(chemin); }
  catch (e) { console.warn('[omega] module indisponible : ' + chemin, e); return null; }
}

function mouvementReduit() {
  try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
  catch (e) { return false; }
}

// Uniforms de repli (banc sans moteur)
const U_REPLI = {
  uTemps: { value: 0 }, uFlash: { value: 0 }, uFlashLent: { value: 0 },
  uFlashDir: { value: new THREE.Vector3(0, 1, 0) }, uFlashCouleur: { value: new THREE.Color('#DDF3FF') },
  uLuneDir: { value: new THREE.Vector3(0, 0.2613, -0.9653) }, uLuneCouleur: { value: new THREE.Color('#FFB21E') },
  uProjEchelle: { value: 1000 }, uResolution: { value: new THREE.Vector2(1600, 900) },
  uVent: { value: new THREE.Vector2(0, 0) }, uPluie: { value: 0 },
  uBruit2D: { value: null }, uBruit3D: { value: null },
  uSourisMonde: { value: new THREE.Vector3() }, uSourisNdc: { value: new THREE.Vector2() },
  uCamPos: { value: new THREE.Vector3() }, uQualite: { value: 1 }, uGravureEchelle: { value: 1 },
};

// Trait de repli (si util/trait.js est indisponible) : tube d'or émissif, progression par plage de dessin
function traitRepli(points, rayon) {
  const chemin = new THREE.CurvePath();
  for (let i = 0; i < points.length - 1; i++) chemin.add(new THREE.LineCurve3(points[i], points[i + 1]));
  const L = Math.max(0.01, chemin.getLength());
  const geo = new THREE.TubeGeometry(chemin, Math.max(8, Math.round(L / 0.5)), Math.max(0.02, rayon), 6, false);
  const mat = new THREE.MeshBasicMaterial({ color: C('#FFB21E', 3), fog: true });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'trait-repli';
  const total = geo.index ? geo.index.count : geo.attributes.position.count;
  let u = 0;
  return {
    mesh,
    longueur: L,
    setProgression(x) {
      u = clamp(+x || 0);
      const n = Math.floor((total * u) / 6) * 6;
      geo.setDrawRange(0, n);
      mesh.visible = n > 0;
    },
    pointe(out = new THREE.Vector3()) { return chemin.getPointAt(Math.max(1e-4, u), out); },
    pointA(x, out = new THREE.Vector3()) { return chemin.getPointAt(clamp(+x || 0), out); },
    update() {},
    dispose() { if (mesh.parent) mesh.parent.remove(mesh); geo.dispose(); mat.dispose(); },
  };
}

// ================================================================ construction (6.6.1)
export async function creer(ctx) {
  ctx = ctx || {};
  const basse = ctx.qualite === 'basse';
  const reduit = !!ctx.reduit || mouvementReduit();
  const ceder = typeof ctx.ceder === 'function' ? () => ctx.ceder() : () => Promise.resolve();
  const alea = (g) => {
    try {
      if (typeof ctx.aleatoire === 'function') { const r = ctx.aleatoire(g); if (typeof r === 'function') return r; }
    } catch (e) { /* repli */ }
    return mulberry32(g);
  };
  const contenu = ctx.contenu || (typeof window !== 'undefined' && window.PORTFOLIO) || {};
  const email = contenu && typeof contenu.email === 'string' ? contenu.email.trim() : '';
  const origine = ctx.origine && ctx.origine.isVector3 ? ctx.origine : new THREE.Vector3();
  const versMonde = (v, out) => (out || new THREE.Vector3()).copy(v).add(origine);
  const jouer = (nom, params) => {
    try { if (ctx.son && typeof ctx.son.jouer === 'function') ctx.son.jouer(nom, params); } catch (e) { /* son indisponible */ }
  };

  const groupe = new THREE.Group();
  groupe.name = 'chapitre-omega';
  const jetables = [];           // tout ce qui a un dispose()
  const liberations = [];        // fonctions de nettoyage
  const retirers = [];           // retraits des objets interactifs
  const garder = (o) => { if (o && typeof o.dispose === 'function') jetables.push(o); return o; };
  const poser = (mesh, ordre) => {
    mesh.renderOrder = ordre;
    mesh.frustumCulled = false;
    mesh.raycast = rien;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.userData.reflet = false;
    groupe.add(mesh);
    return mesh;
  };

  // ------------------------------------------------------------ utilitaires (import tolérant, en parallèle)
  const [modU, modTrait, modFigure, modPart, modSil, modMiroir, modMat, modGeo, modBGU, modBruit] = await Promise.all([
    ctx.U ? Promise.resolve(null) : importer('../util/uniformes.js'),
    importer('../util/trait.js'),
    importer('../util/figure.js'),
    importer('../util/particules.js'),
    importer('../util/silhouettes.js'),
    importer('../util/miroir.js'),
    importer('../util/materiaux.js'),
    importer('../util/geometrie.js'),
    importer('three/addons/utils/BufferGeometryUtils.js'),
    importer('../util/bruit.js'),
  ]);
  const U = Object.assign({}, U_REPLI, (modU && modU.U) || {}, ctx.U || {});
  const ctxU = ctx.U ? ctx : Object.assign({}, ctx, { U });

  // textures de bruit : normalement créées par le moteur pendant le loader (appel idempotent)
  if (U.uBruit2D && !U.uBruit2D.value && modBruit && typeof modBruit.creerBruits === 'function' && ctx.renderer) {
    try {
      await Promise.race([modBruit.creerBruits(ctx.renderer), new Promise((ok) => setTimeout(ok, 1500))]);
    } catch (e) { console.warn('[omega] textures de bruit indisponibles', e); }
  }

  function fabriquerPierre(opts) {
    if (modMat && typeof modMat.pierre === 'function') {
      try { return modMat.pierre(opts); } catch (e) { console.warn('[omega] matériau pierre', e); }
    }
    return new THREE.MeshStandardMaterial({ color: C(opts.couleur || T.roche), roughness: 0.9, metalness: 0, envMapIntensity: 0.25 });
  }
  function fusionner(geos) {
    try {
      if (modBGU && typeof modBGU.mergeGeometries === 'function') return modBGU.mergeGeometries(geos, false);
      if (modGeo && typeof modGeo.fusionner === 'function') return modGeo.fusionner(geos);
    } catch (e) { console.warn('[omega] fusion de géométries', e); }
    return null;
  }

  await ceder();

  // ============================================================ 1. le mur de l'orage, la calotte et l'aube
  const eclairsMur = [];
  for (let i = 0; i < 6; i++) eclairsMur.push(new THREE.Vector4(0, 100, 0.1, 0));
  const uHalo = { value: 1 };
  // basse (DPR 1 agrandi sur téléphone) : traits deux fois plus légers, sinon ils crénellent en stries
  const uGravureCiel = { value: basse ? GRAVURE_CIEL * 0.5 : GRAVURE_CIEL };
  const uYEau = { value: origine.y };      // plan d'eau en monde (y local 0) ; recalé dans update()
  function materiauOrage(type, mesh) {
    mesh.updateMatrix();
    const mat = new THREE.ShaderMaterial({
      name: 'omega-orage',
      uniforms: {
        uType: { value: type },
        uMatLocale: { value: mesh.matrix.clone() },
        uTemps: U.uTemps,
        uBruit2D: U.uBruit2D,
        uBase: { value: C(T.murBase, 1.4) },        // masses lisibles (×1,4), liserés argent-bleu (×1,7)
        uLiser: { value: C(T.murLisere, 1.7) },
        uOr: { value: C(T.or) },
        uGlace: { value: C(T.glace) },
        uAube1: { value: C(T.aube1) },
        uAube2: { value: C(T.aube2) },
        uZenith: { value: C(T.zenith) },
        uBordCiel: { value: C(T.bordCiel) },
        uEclairs: { value: eclairsMur },
        uHaloEclipse: uHalo,
        uAubeY: { value: AUBE_Y },
        uAubeForce: { value: 1.3 },
        uGravure: uGravureCiel,
        uYEau: uYEau,
        uCamPos: U.uCamPos,                         // caméra du moteur (la caméra miroir s'en distingue)
      },
      vertexShader: ORAGE_VS,
      fragmentShader: ORAGE_FS,
      side: type === 0 ? THREE.BackSide : THREE.DoubleSide,
      transparent: type === 0,
      depthWrite: true,
      fog: false,
    });
    mat.customProgramCacheKey = () => 'omega-orage-v2';
    return garder(mat);
  }

  let mur = null, calotte = null, aube = null;
  try {
    mur = new THREE.Mesh(garder(new THREE.CylinderGeometry(320, 320, 420, basse ? 64 : 96, basse ? 16 : 24, true)));
    mur.name = 'omega-mur-orage';
    mur.position.y = 90;
    mur.material = materiauOrage(0, mur);
    poser(mur, -12);

    calotte = new THREE.Mesh(garder(new THREE.CircleGeometry(320, basse ? 48 : 96)));
    calotte.name = 'omega-ciel';
    calotte.rotation.x = Math.PI / 2;               // face vers le bas
    calotte.position.y = 300;
    calotte.material = materiauOrage(1, calotte);
    poser(calotte, -19);

    aube = new THREE.Mesh(garder(new THREE.PlaneGeometry(480, 200)));
    aube.name = 'omega-aube';
    aube.position.set(0, -10, -900);
    aube.material = materiauOrage(2, aube);
    poser(aube, -20);
  } catch (e) { console.warn('[omega] mur de l\'orage', e); }
  await ceder();

  // ============================================================ 2. les étoiles de la trouée (+ le point d'or de la porte)
  let etoiles = null;
  try {
    const n = basse ? 1500 : 3500;
    const total = n + 1;
    const pos = new Float32Array(total * 3), don = new Float32Array(total * 4), coul = new Float32Array(total * 3);
    const rng = alea(6067);
    const cosMax = Math.cos(48 * DEG);
    const palette = [C('#F2F0EA'), C('#CFE0FF'), C('#FFE2B8'), C('#DDF3FF')];
    for (let i = 0; i < n; i++) {
      const cz = cosMax + (1 - cosMax) * rng();
      const sz = Math.sqrt(Math.max(0, 1 - cz * cz));
      const az = rng() * Math.PI * 2;
      pos[i * 3] = Math.cos(az) * sz * RAYON_ETOILES;
      pos[i * 3 + 1] = cz * RAYON_ETOILES;
      pos[i * 3 + 2] = Math.sin(az) * sz * RAYON_ETOILES;
      don[i * 4] = Math.pow(rng(), 3.2);
      don[i * 4 + 1] = rng() * Math.PI * 2;
      don[i * 4 + 2] = 1.2 + rng() * 3.2;
      don[i * 4 + 3] = 0;
      const k = rng();
      const c = k < 0.58 ? palette[0] : k < 0.82 ? palette[1] : k < 0.94 ? palette[2] : palette[3];
      coul[i * 3] = c.r; coul[i * 3 + 1] = c.g; coul[i * 3 + 2] = c.b;
    }
    pos.set(BARRE_PORTE, n * 3);
    don.set([1, 0, 2.1, 1], n * 4);
    const orPoint = C(T.or, 4);
    coul.set([orPoint.r, orPoint.g, orPoint.b], n * 3);
    const geo = garder(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aDonnees', new THREE.BufferAttribute(don, 4));
    geo.setAttribute('aCouleur', new THREE.BufferAttribute(coul, 3));
    geo.computeBoundingSphere();
    const uDpr = { value: 1 };
    const mat = garder(new THREE.ShaderMaterial({
      name: 'omega-etoiles',
      uniforms: { uTemps: U.uTemps, uDpr, uTaille: { value: 1 } },
      vertexShader: ETOILES_VS,
      fragmentShader: ETOILES_FS,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      fog: false,
    }));
    mat.customProgramCacheKey = () => 'omega-etoiles-v1';
    etoiles = new THREE.Points(geo, mat);
    etoiles.name = 'omega-etoiles';
    etoiles.onBeforeRender = (renderer) => { try { uDpr.value = renderer.getPixelRatio(); } catch (e) { /* défaut */ } };
    poser(etoiles, -8);
    etoiles.visible = false;           // coucher de soleil : pas d'étoiles
  } catch (e) { console.warn('[omega] étoiles', e); }
  await ceder();

  // ============================================================ 3. l'éclipse d'or (le héros)
  const uE = {
    uTemps: U.uTemps,
    uBruit2D: U.uBruit2D,
    uR: { value: R },
    uDemi: { value: DEMI },
    uIntensite: { value: ECLAT_ECLIPSE },
    uAllumage: { value: 0.72 },
    uPulse: { value: 0 },
    uPulseR: { value: R },
    uLimbe: { value: C(T.limbe) },
    uC1: { value: C(T.c1) },
    uC2: { value: C(T.c2) },
    uC3: { value: C(T.c3) },
    uDisque: { value: new THREE.Color(0.0016, 0.0019, 0.0026) },
  };
  let eclipse = null, proxyEclipse = null;
  try {
    const mat = garder(new THREE.ShaderMaterial({
      name: 'omega-eclipse',
      uniforms: uE,
      vertexShader: ECLIPSE_VS,
      fragmentShader: ECLIPSE_FS,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      fog: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,                         // plan : une seule passe (pas de dos puis face)
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    }));
    mat.customProgramCacheKey = () => 'omega-eclipse-v2';
    eclipse = new THREE.Mesh(garder(new THREE.PlaneGeometry(DEMI * 2, DEMI * 2)), mat);
    eclipse.name = 'omega-eclipse';
    eclipse.position.set(ECLIPSE[0], ECLIPSE[1], Z_PLAN);
    eclipse.renderOrder = -6;
    eclipse.raycast = rien;
    groupe.add(eclipse);
    // le groupe est encore à l'origine (le moteur le place ensuite) : orientation initiale en local,
    // autour de Y seulement (plan vertical)
    eclipse.lookAt(CAMERA_REPOS[0], ECLIPSE[1], CAMERA_REPOS[2]);

    // proxy invisible pour le survol (le disque et sa couronne)
    proxyEclipse = new THREE.Mesh(garder(new THREE.CircleGeometry(R * 1.25, 32)), garder(new THREE.MeshBasicMaterial({ visible: false })));
    proxyEclipse.name = 'omega-eclipse-proxy';
    proxyEclipse.position.copy(eclipse.position);
    proxyEclipse.quaternion.copy(eclipse.quaternion);
    proxyEclipse.userData.reflet = false;
    groupe.add(proxyEclipse);
  } catch (e) { console.warn('[omega] éclipse', e); }

  // ============================================================ 4. la porte Λ, minuscule, au fond de la déchirure
  let porte = null;
  if (modSil && typeof modSil.carte === 'function') {
    try {
      porte = modSil.carte(ctxU, 'porte', {
        hauteur: PORTE.hauteur, position: PORTE.position, billboard: 'cylindrique', opaciteRepos: 0.94, pied: 0.22,
      });
      porte.renderOrder = -10;             // après le mur, avant les étoiles (le point d'or passe devant)
      porte.userData.reflet = false;
      porte.raycast = rien;
      groupe.add(porte);
      const p = porte;
      liberations.push(() => { try { if (p.userData && typeof p.userData.dispose === 'function') p.userData.dispose(); } catch (e) { /* rien */ } });
    } catch (e) { console.warn('[omega] carte porte', e); porte = null; }
  }
  await ceder();

  // ============================================================ 5. le plateau : roche en surplomb et pierres levées
  async function geometrieRocher() {
    const NR = basse ? 120 : 240;
    const courbe = new THREE.CatmullRomCurve3(PROFIL_ROCHER.map(([r, y]) => new THREE.Vector3(r, y, 0)), false, 'centripetal');
    const rangs = courbe.getPoints((PROFIL_ROCHER.length - 1) * (basse ? 2 : 3));
    const NP = rangs.length;
    const nV = NP * (NR + 1);
    const pos = new Float32Array(nV * 3);
    const ao = new Float32Array(nV);
    let k = 0;
    for (let j = 0; j < NP; j++) {
      const r0 = rangs[j].x, y0 = rangs[j].y;
      // relief : lèvre presque lisse (la caméra la frôle), falaise très accidentée, pied fracturé
      const A = 0.1 + 1.05 * lisse(-0.4, -4.5, y0) + 0.9 * lisse(-18, -40, y0);
      const strate = 0.06 * lisse(-0.6, -3, y0);
      for (let i = 0; i <= NR; i++) {
        const th = (i / NR) * Math.PI * 2;
        const cx = Math.cos(th), sz = Math.sin(th);
        const px = cx * r0, pz = sz * r0;
        const n = fbm3(px * 0.16, y0 * 0.16, pz * 0.16, 4, 11) - 0.5;
        const cann = ridged3(px * 0.55, y0 * 0.09, pz * 0.55, 3, 23) - 0.5;   // cannelures verticales
        const d = A * (n * 1.6 + cann * 0.7) + Math.sin(y0 * 2.3 + n * 4) * strate;
        const rr = Math.max(1, r0 + d);
        pos[k * 3] = cx * rr;
        pos[k * 3 + 1] = y0 + (A > 0.25 ? n * 0.14 : 0);
        pos[k * 3 + 2] = sz * rr;
        ao[k] = clamp(0.62 + (d / Math.max(A, 0.05)) * 0.6, 0.3, 1);
        k++;
      }
      if (j % 4 === 3) await ceder();
    }
    const Tab = nV > 65535 ? Uint32Array : Uint16Array;
    const idx = new Tab((NP - 1) * NR * 6);
    let m = 0;
    for (let j = 0; j < NP - 1; j++) {
      for (let i = 0; i < NR; i++) {
        const a = j * (NR + 1) + i, b = a + 1, c = a + NR + 1, d = c + 1;
        idx[m++] = a; idx[m++] = b; idx[m++] = c;          // faces tournées vers l'air
        idx[m++] = b; idx[m++] = d; idx[m++] = c;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('ao', new THREE.BufferAttribute(ao, 1));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeVertexNormals();
    // couture : normales moyennées entre la première et la dernière colonne
    const nor = geo.attributes.normal;
    for (let j = 0; j < NP; j++) {
      const a = j * (NR + 1), b = a + NR;
      const nx = nor.getX(a) + nor.getX(b), ny = nor.getY(a) + nor.getY(b), nz = nor.getZ(a) + nor.getZ(b);
      const l = Math.hypot(nx, ny, nz) || 1;
      nor.setXYZ(a, nx / l, ny / l, nz / l);
      nor.setXYZ(b, nx / l, ny / l, nz / l);
    }
    nor.needsUpdate = true;
    geo.computeBoundingSphere();
    return geo;
  }

  let rocher = null;
  try {
    const geo = garder(await geometrieRocher());
    rocher = new THREE.Mesh(geo, garder(fabriquerPierre({ couleur: T.roche, rugosite: 0.88, relief: 1.25 })));
    rocher.name = 'omega-plateau';
    rocher.castShadow = false;
    rocher.receiveShadow = false;
    groupe.add(rocher);
  } catch (e) { console.warn('[omega] roche du plateau', e); }
  await ceder();

  // Neuf pierres levées basses (0,8 à 2,4 m) sur le cercle de 18,5 m ; les plus hautes encadrent le Trait
  let pierres = null;
  try {
    const rngP = alea(7307);
    const HAUTEURS = { 20: 2.4, 60: 1.85, 100: 1.4, 140: 1.05, 180: 0.8 };
    const parts = [];
    for (let k = 0; k < 9; k++) {
      const rel = 20 + 40 * k;                                   // degrés depuis −Z, symétrique autour de l'axe
      const h = HAUTEURS[rel > 180 ? 360 - rel : rel] * (0.96 + rngP() * 0.08);
      const th = (-90 + rel) * DEG;
      const w = 0.5 + 0.28 * (h / 2.4) + rngP() * 0.08;
      const d = 0.36 + 0.14 * (h / 2.4);
      const H = h + 0.5;                                         // base immergée de 0,5 m
      const pas = basse ? 0.2 : 0.1;                             // maille (basse : 4 fois moins de triangles)
      const g = new THREE.BoxGeometry(w, H, d, Math.max(2, Math.ceil(w / pas)), Math.max(4, Math.ceil(H / pas)), Math.max(2, Math.ceil(d / pas)));
      g.translate(0, H / 2 - 0.5, 0);
      // effilement vers le haut, sommet biseauté
      const pente = (rngP() - 0.5) * 0.5;
      const pa = g.attributes.position;
      for (let i = 0; i < pa.count; i++) {
        const y = pa.getY(i);
        const f = lisse(-0.5, h, y);
        const x = pa.getX(i);
        pa.setXYZ(i, x * (1 - 0.2 * f), y + (y > 0 ? pente * x * lisse(h * 0.55, h, y) : 0), pa.getZ(i) * (1 - 0.14 * f));
      }
      pa.needsUpdate = true;
      if (modGeo && typeof modGeo.ecorner === 'function') {
        try {
          modGeo.ecorner(g, { amplitude: 0.09, largeurArete: 0.2, graine: 400 + k, espacement: 0, fissures: { nombre: 1, profondeur: 0.035, largeur: 0.05 } });
        } catch (e) { signaler('ecorner', e); }
      }
      if (!g.attributes.ao) g.setAttribute('ao', new THREE.BufferAttribute(new Float32Array(pa.count).fill(1), 1));
      g.computeVertexNormals();
      const yaw = Math.atan2(-Math.cos(th), -Math.sin(th)) + (rngP() - 0.5) * 0.25;   // face au centre
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler((rngP() - 0.5) * 0.06, yaw, (rngP() - 0.5) * 0.07, 'YXZ'));
      const mtx = new THREE.Matrix4().compose(new THREE.Vector3(Math.cos(th) * 18.5, 0, Math.sin(th) * 18.5), q, new THREE.Vector3(1, 1, 1));
      g.applyMatrix4(mtx);
      parts.push(g);
      await ceder();
    }
    const matP = garder(fabriquerPierre({ couleur: T.pierres, rugosite: 0.8, relief: 1.1 }));
    const fus = fusionner(parts);
    if (fus) {
      for (const g of parts) g.dispose();
      fus.computeBoundingSphere();
      pierres = new THREE.Mesh(garder(fus), matP);
    } else {
      pierres = new THREE.Group();
      for (const g of parts) pierres.add(new THREE.Mesh(garder(g), matP));
    }
    pierres.name = 'omega-pierres-levees';
    groupe.add(pierres);
  } catch (e) { console.warn('[omega] pierres levées', e); }
  await ceder();

  // ============================================================ 6. l'eau immobile (Reflector en haute, reflet géométrique en basse)
  let eau = null, refletGeo = false;
  try {
    const geoEau = garder(new THREE.CircleGeometry(20, basse ? 64 : 96));
    if (!basse && modMiroir && typeof modMiroir.reflecteur === 'function') {
      try {
        eau = modMiroir.reflecteur(ctxU, geoEau, { resolution: 0.5, teinte: T.eau, melange: MELANGE_EAU, bord: 0.05, ondes: 0 });
        if (eau && eau.userData && eau.userData.repli) { appel(eau, 'dispose'); eau = null; }
      } catch (e) { console.warn('[omega] Reflector', e); eau = null; }
      if (eau) garder(eau);              // Reflector.dispose : cible de rendu et matériau
    }
    if (!eau) {
      const matEau = garder(new THREE.ShaderMaterial({
        name: 'omega-eau',
        uniforms: { uTeinte: { value: C(T.eau) }, uBord: { value: 0.05 } },
        vertexShader: EAU_VS,
        fragmentShader: EAU_FS,
        transparent: true,
        depthWrite: true,
        fog: false,
      }));
      matEau.customProgramCacheKey = () => 'omega-eau-v1';
      eau = new THREE.Mesh(geoEau, matEau);
      eau.renderOrder = 2;
      refletGeo = true;
    }
    eau.name = 'omega-eau';
    eau.rotation.x = -Math.PI / 2;
    eau.position.y = 0;
    eau.raycast = rien;
    eau.userData.reflet = false;
    eau.castShadow = false;
    eau.receiveShadow = false;
    groupe.add(eau);
  } catch (e) { console.warn('[omega] eau', e); }
  const uMelangeEau = !refletGeo && eau && eau.material && eau.material.uniforms && eau.material.uniforms.uMelange
    ? eau.material.uniforms.uMelange : null;
  await ceder();

  // ============================================================ 7. la figure d'ALPHA, de dos, éclairée d'or
  let figure = null;
  if (modFigure && typeof modFigure.creer === 'function') {
    try {
      figure = modFigure.creer(ctxU, { hauteur: FIGURE.hauteur, vent: 0, lisere: FIGURE.lisere, lisereCouleur: T.or });
      figure.groupe.position.set(FIGURE.x, 0, FIGURE.z);
      figure.groupe.rotation.y = -Math.atan2(-FIGURE.x, FIGURE.z - ECLIPSE[2]);   // face au Ω
      appel(figure, 'setVent', 0);
      groupe.add(figure.groupe);
      garder(figure);
    } catch (e) { console.warn('[omega] figure', e); figure = null; }
  }
  const uLisere = figure && figure.mesh && figure.mesh.material && figure.mesh.material.uniforms
    ? figure.mesh.material.uniforms.uLisere : null;
  await ceder();

  // ============================================================ 8. le Trait : il monte au ciel puis trace les pieds du Ω
  const creerT = modTrait && typeof modTrait.creerTrait === 'function' ? modTrait.creerTrait : null;
  function fabriquerTrait(points, opts) {
    if (creerT) {
      try { return creerT(ctxU, Object.assign({ points: points.map(v3) }, opts)); }
      catch (e) { console.warn('[omega] creerTrait', e); }
    }
    return traitRepli(points.map(v3), opts && opts.rayon ? opts.rayon[0] : 0.2);
  }
  // zigzags dans le plan de l'écran (X) : les segments fuient en profondeur, un décalage vertical ou en z
  // replierait l'éclair sur lui-même ; 2 niveaux, coudes plus amples que serrés
  const traitMontee = fabriquerTrait(TRAIT_MONTEE, {
    anguleux: true, eclair: { niveaux: 2, amplitude: 0.1, segMin: 3, segMax: 5, plan: [1, 0, 0] },
    rayon: [0.12, 0.42], rayonMinPx: 1.8, etat: 'air', etincelles: true, graine: 61,
  });
  const optsPied = {
    anguleux: true, eclair: { niveaux: 2, amplitude: 0.035, segMin: 2, segMax: 3 },
    rayon: [0.3, 0.46], rayonMinPx: 1.8, etat: 'air', etincelles: true, etincellesMax: basse ? 40 : 120,
  };
  const piedG = fabriquerTrait(TRAIT_PIED_G, Object.assign({ graine: 62 }, optsPied));
  const piedD = fabriquerTrait(TRAIT_PIED_D, Object.assign({ graine: 63 }, optsPied));
  const traits = [traitMontee, piedG, piedD];
  for (const t of traits) {
    if (t && t.mesh) { t.mesh.castShadow = false; groupe.add(t.mesh); }
    appel(t, 'setProgression', 0);
    garder(t);
  }
  appel(piedG, 'setDebit', 6);
  appel(piedD, 'setDebit', 6);
  const vBase = v3(TRAIT_MONTEE[0]);
  const vJonction = v3(TRAIT_MONTEE[TRAIT_MONTEE.length - 1]);
  await ceder();

  // ============================================================ 9. la poussière d'or qui monte
  let poussiere = null;
  if (modPart && typeof modPart.creerParticules === 'function') {
    try {
      poussiere = modPart.creerParticules(ctxU, {
        nombre: basse ? 150 : 400, mode: 'monte', boite: [34, 15, 30], centre: [0, -0.2, -5],
        couleurs: [{ couleur: '#FFE7A3', poids: 3 }, { couleur: '#FFB21E', poids: 2 }, { couleur: '#F6DE9C', poids: 2 }],
        taille: [1.4, 3.6], opacite: 0.9, additif: true, vitesse: 0.14, scintillement: 0.55,
        bokeh: { net: 12, force: 1 }, intensite: 1.5, graine: 67,
      });
      groupe.add(poussiere.points);
      garder(poussiere);
    } catch (e) { console.warn('[omega] poussière d\'or', e); poussiere = null; }
  }

  // ============================================================ 10. reflet géométrique (basse, ou Reflector indisponible)
  let reflet = null;
  if (refletGeo && modMiroir && typeof modMiroir.refletGeometrique === 'function') {
    try {
      const sources = [eclipse, traitMontee && traitMontee.mesh, piedG && piedG.mesh, piedD && piedD.mesh,
        figure && figure.groupe, pierres].filter(Boolean);
      reflet = modMiroir.refletGeometrique(sources, 0, { assombrir: 0.45 });
      reflet.groupe.name = 'omega-reflet';
      groupe.add(reflet.groupe);
      garder(reflet);
    } catch (e) { console.warn('[omega] reflet géométrique', e); reflet = null; }
  }
  await ceder();

  // ============================================================ ambiance (6.6.3)
  const ambiance = {
    brouillard: { couleur: '#D29470', densite: 0.003 },
    hemi: { ciel: '#B4C2E0', sol: '#6E4C3C', intensite: 0.9 },
    lune: { couleur: '#FFC48A', intensite: 1.8, direction: [0, 0.2613, -0.9653] },   // l'éclipse sert de lumière clé
    or: [
      { position: [0, 2, -19], suitTrait: false, couleur: '#FFB21E', intensite: OR0, distance: 40 },
      { position: [0, 2, -19], suitTrait: false, couleur: '#FFB21E', intensite: 0, distance: 1 },   // éteinte
    ],
    spot: { intensite: 0, couleur: '#FFF1D6', position: [0, 20, 10], cible: [0, 0, 0], angle: 18, penombre: 0.6, distance: 60 },
    ciel: { visible: false, haut: '#05070C', horizon: '#0B1220', lueurInterne: 0 },     // le chapitre a son propre ciel
    pluie: { mode: 'off', intensite: 0, vent: 0, vitesse: 18 },
    eclairs: { actifs: false, intervalle: [6, 12], azimut: [-60, 60], distance: [150, 450], clic: false },
    ombre: { centre: [0, 2, 2], taille: 30 },
    parallaxe: 1.6,
    decalageCadre: DECALAGE,
    post: {
      // halo serré (le disque reste noir, le ciel ne vire pas au brun, le haut de la couronne ne brûle plus),
      // gain presque neutre ; basse : bloom en mips quart de résolution, ses gros mips crénelaient le disque
      // noir en blocs : moins fort, sans rayon
      exposition: 1.0, bloom: { force: basse ? 0.6 : 0.8, rayon: basse ? 0.0 : 0.1, seuil: 0.86 }, contraste: 1.08,
      lift: [0.0, 0.0, 0.0], gain: [1.03, 1.0, 0.97], saturation: 1.1, vignette: 0.25, grain: 0.012, ca: 0.001, hachures: 0,
    },
    son: { accord: 'A', pluie: 0, vent: 0.15, passeBas: 18000, reverb: 'exterieur', couches: { bulles: false, sonar: false, choeur: false } },
    couleurTrait: '#D8B66A',
  };

  // ============================================================ état et interactions
  let actif = false, premiere = true, temps = 0;
  let pPrec = 0, uMPrec = 0, uPPrec = 0;
  let survolEmail = false, survolCV = false, survolEclipse = false, survolFigure = false;
  let intensite = 1, lisere = FIGURE.lisere, eclatPieds = 1;
  let balayage = 1, accuCV = 0;
  const pulse = { age: 9, force: 0, dernier: -9 };
  const rngJeu = alea(9091);
  const etatsEclairs = eclairsMur.map(() => ({ age: 9, pic: 0 }));
  const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), camW = new THREE.Vector3();

  const attenue = () => reduit || !!(ctx.eclairs && ctx.eclairs.attenue);

  // Caméra (6.5, variante camera(p, out, etat)) : PLANS en paysage ; en portrait, le plongé suit l'aspect
  // (téléphone → tablette), ce qu'une liste plansPortrait figée ne permet pas
  const courbes = { paysage: courbesDe(PLANS), tel: courbesDe(PLANS_PORTRAIT), tab: courbesDe(PLANS_PORTRAIT_TABLETTE) };
  const camP = new THREE.Vector3(), camC = new THREE.Vector3();
  function camera(p, out, etat) {
    if (!out) return;
    if (!(out.position && out.position.isVector3)) out.position = new THREE.Vector3();
    if (!(out.cible && out.cible.isVector3)) out.cible = new THREE.Vector3();
    const pp = clamp(Number.isFinite(p) ? p : 0);
    const cam = (etat && etat.camera) || ctx.camera;
    let asp = cam && cam.aspect > 0 ? cam.aspect : 0;
    if (!asp && typeof window !== 'undefined' && window.innerHeight > 0) asp = window.innerWidth / window.innerHeight;
    if (!asp || asp >= 1) {
      out.fov = echantillonner(courbes.paysage, pp, out.position, out.cible);
    } else {
      out.fov = echantillonner(courbes.tel, pp, out.position, out.cible);
      const k = remap(asp, ASPECT_TEL, ASPECT_TABLETTE);
      if (k > 0) {
        const f = echantillonner(courbes.tab, pp, camP, camC);
        out.position.lerp(camP, k);
        out.cible.lerp(camC, k);
        out.fov = lerp(out.fov, f, k);
      }
    }
    out.roulis = 0;
  }

  // Le Ω pulse : onde dans la couronne, pieds avivés, léger regain de bloom (jamais de voile)
  function pulser(force = 1) {
    if (temps - pulse.dernier < 0.3) { pulse.force = Math.max(pulse.force, force); return; }
    pulse.dernier = temps;
    pulse.age = 0;
    pulse.force = clamp(force, 0, 1.2);
    eclatPieds = 1 + 1.6 * force;
    try { if (ctx.post && typeof ctx.post.moduler === 'function') ctx.post.moduler({ bloom: 0.2 * force }, 0.3); } catch (e) { /* rien */ }
  }

  // Le Ω est tracé : la boucle Α → Ω se referme
  function achever() {
    pulser(1);
    appel(traitMontee, 'gerbe', basse ? 20 : 45, vJonction);
    appel(piedG, 'gerbe', basse ? 10 : 22);
    appel(piedD, 'gerbe', basse ? 10 : 22);
  }

  async function copierEmail() {
    if (!email) return false;
    let ok = false;
    try {
      if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(email); ok = true; }
    } catch (e) { ok = false; }
    if (!ok) {
      try {
        const zone = document.createElement('textarea');
        zone.value = email;
        zone.setAttribute('readonly', '');
        zone.setAttribute('aria-hidden', 'true');
        zone.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none';
        document.body.appendChild(zone);
        zone.select();
        ok = document.execCommand('copy');
        zone.remove();
      } catch (e) { ok = false; }
    }
    try { if (ctx.ui && typeof ctx.ui.toast === 'function') ctx.ui.toast(ok ? 'ADRESSE COPIÉE' : 'COPIE IMPOSSIBLE'); } catch (e) { /* rien */ }
    if (ok) { jouer('copie'); pulser(1); }
    return ok;
  }

  // Objets interactifs : l'éclipse (COPIER l'adresse) et la figure (ALPHA)
  if (typeof ctx.interactif === 'function') {
    if (proxyEclipse) {
      try {
        retirers.push(ctx.interactif(proxyEclipse, {
          libelle: email ? 'COPIER' : null,
          survol(a) { survolEclipse = !!a; },
          clic() {
            if (email) copierEmail();
            else { pulser(0.8); jouer('cloche'); }
          },
        }));
      } catch (e) { console.warn('[omega] interactif éclipse', e); }
    }
    if (figure && (figure.proxy || figure.mesh)) {
      try {
        retirers.push(ctx.interactif(figure.proxy || figure.mesh, {
          libelle: 'ALPHA',
          survol(a) { survolFigure = !!a; },
          clic() { pulser(0.7); jouer('cloche'); },
        }));
      } catch (e) { console.warn('[omega] interactif figure', e); }
    }
  }

  // Bus : survols de l'adresse et du CV, copie réussie, butée en fin de page
  const bus = ctx.bus;
  function ecouter(nom, f) {
    if (!bus || typeof bus.addEventListener !== 'function') return;
    const h = (ev) => { try { f((ev && ev.detail) || {}); } catch (e) { signaler('bus.' + nom, e); } };
    bus.addEventListener(nom, h);
    liberations.push(() => { try { bus.removeEventListener(nom, h); } catch (e) { /* rien */ } });
  }
  ecouter('ui:survol', (d) => {
    if (d.cible === 'email') survolEmail = !!d.actif;
    else if (d.cible === 'cv') survolCV = !!d.actif;
  });
  ecouter('ui:copie', (d) => { if (actif && d.ok !== false) pulser(1); });
  ecouter('butee', () => { if (actif) pulser(0.75); });

  // Éclairs internes du mur : 2 à 4 taches par seconde, qui s'éteignent en 0,4 s
  function majEclairsMur(dt) {
    const att = attenue();
    const taux = att ? 1.2 : 3;
    if (actif && rngJeu() < taux * dt) {
      let k = 0;
      for (let i = 1; i < etatsEclairs.length; i++) if (etatsEclairs[i].age > etatsEclairs[k].age) k = i;
      const v = eclairsMur[k];
      const devant = rngJeu() < 0.78;
      v.x = devant ? (rngJeu() * 2 - 1) * 1.15 : (rngJeu() * 2 - 1) * Math.PI;
      v.y = 15 + rngJeu() * 250;
      v.z = 0.05 + rngJeu() * 0.1;
      etatsEclairs[k].pic = (0.06 + rngJeu() * 0.12) * (att ? 0.5 : 1);
      etatsEclairs[k].age = 0;
    }
    for (let i = 0; i < etatsEclairs.length; i++) {
      const s = etatsEclairs[i];
      s.age += dt;
      const w = s.age < 0.04 ? s.pic * (s.age / 0.04) : s.pic * Math.exp(-(s.age - 0.04) / 0.13);
      eclairsMur[i].w = w > 0.0006 ? w : 0;
    }
  }

  // Survol du CV : des étincelles descendent le long du Trait (balayage du haut vers le bas)
  function etincellesCV(dt, uM) {
    if (!(actif && survolCV && uM > 0.05)) { balayage = 1; accuCV = 0; return; }
    balayage -= dt / 1.1;
    if (balayage < 0) balayage += 1;
    accuCV += (basse ? 50 : 140) * dt;
    const n = Math.floor(accuCV);
    if (n <= 0) return;
    accuCV -= n;
    const u1 = Math.min(uM, balayage + 0.02), u0 = Math.max(0, balayage - 0.06);
    if (u1 > u0) appel(traitMontee, 'semer', n, u0, u1);
  }

  // ============================================================ update (6.6.4)
  function update(etat) {
    if (!etat) return;
    const dt = clamp(Number.isFinite(etat.dt) ? etat.dt : 1 / 60, 0, 0.05);
    const t = Number.isFinite(etat.t) ? etat.t : temps + dt;
    temps = t;
    const p = clamp(Number.isFinite(etat.p) ? etat.p : 0);

    // 1. le Trait : montée sur [0,05 ; 0,28], pieds du Ω sur [0,28 ; 0,42]
    const uM = remap(p, 0.05, 0.28);
    const uP = remap(p, 0.28, 0.42);
    if (premiere) { premiere = false; pPrec = p; uMPrec = uM; uPPrec = uP; }
    appel(traitMontee, 'setProgression', uM);
    appel(piedG, 'setProgression', uP);
    appel(piedD, 'setProgression', uP);
    if (actif && p >= pPrec) {
      if (uM > 0.002 && uMPrec <= 0.002) appel(traitMontee, 'gerbe', basse ? 12 : 26, vBase);   // il quitte l'eau
      if (uP > 0.002 && uPPrec <= 0.002) jouer('cloche');                                       // les pieds se tracent
      if (uP >= 0.999 && uPPrec < 0.999) achever();
    }
    pPrec = p; uMPrec = uM; uPPrec = uP;

    const cam = etat.camera || ctx.camera;
    if (cam && cam.matrixWorld) camW.setFromMatrixPosition(cam.matrixWorld);
    uYEau.value = groupe.matrixWorld.elements[13];     // y monde du plan d'eau (gravure coupée dans le reflet)
    // portrait : le reflet passe derrière le titre, on l'atténue (Reflector seulement)
    if (uMelangeEau && cam && Number.isFinite(cam.aspect)) uMelangeEau.value = cam.aspect < 1 ? MELANGE_EAU_PORTRAIT : MELANGE_EAU;
    const sousMasque = (+etat.masque || 0) > 0.98;

    // 2. l'éclipse : tournée vers la caméra autour de Y (rond dans la vue comme dans le reflet),
    //    intensité au survol, allumage avec le Ω, onde de pulsation
    if (eclipse && cam) {
      eclipse.getWorldPosition(tmpB);
      tmpA.set(camW.x, tmpB.y, camW.z);
      if (tmpA.distanceToSquared(tmpB) > 1) eclipse.lookAt(tmpA);
      if (proxyEclipse) proxyEclipse.quaternion.copy(eclipse.quaternion);
    }
    intensite = amortir(intensite, actif && (survolEmail || survolEclipse) ? 1.4 : 1, 6, dt);
    pulse.age += dt;
    const pv = pulse.force * Math.exp(-pulse.age * 1.9);
    const allumage = 0.72 + 0.28 * lisse(0.24, 0.42, p);
    uE.uIntensite.value = intensite * ECLAT_ECLIPSE;
    uE.uAllumage.value = allumage;
    uE.uPulse.value = pv > 0.002 ? pv : 0;
    uE.uPulseR.value = R + Math.min(pulse.age, 3) * 10;
    uHalo.value = intensite * allumage * (1 + 0.6 * uE.uPulse.value);

    // 3. la lumière d'or au pied du Trait (s'allume quand il quitte l'eau)
    const or0 = ctx.rig && ctx.rig.or && ctx.rig.or[0];
    if (or0 && actif) {
      or0.intensity = OR0 * lisse(0.04, 0.1, p) * (0.95 + 0.05 * Math.sin(t * 7.3) * Math.sin(t * 2.9)) * (1 + 0.3 * uE.uPulse.value);
    }

    // 4. pieds avivés après une pulsation, liseré d'or de la figure
    eclatPieds = amortir(eclatPieds, 1, 2.2, dt);
    appel(piedG, 'setEclat', eclatPieds);
    appel(piedD, 'setEclat', eclatPieds);
    if (uLisere) {
      lisere = amortir(lisere, actif && survolFigure ? FIGURE.lisereSurvol : FIGURE.lisere, 6, dt);
      uLisere.value = lisere;
    }

    // 5. animations des utilitaires
    if (figure) appel(figure, 'update', t, dt);
    for (const tr of traits) appel(tr, 'update', t, dt);
    if (poussiere) appel(poussiere, 'update', t, dt);

    // 6. le reste seulement quand l'image est visible
    if (!sousMasque) {
      majEclairsMur(dt);
      etincellesCV(dt, uM);
      if (actif && ctx.son && typeof ctx.son.setProximiteTrait === 'function' && cam) {
        let prox = 0;
        if (uM > 0.001 && appel(traitMontee, 'pointe', tmpA)) {
          versMonde(tmpA, tmpB);
          prox = 1 - lisse(4, 70, tmpB.distanceTo(camW));
        }
        try { ctx.son.setProximiteTrait(prox); } catch (e) { /* rien */ }
      }
    }
    if (reflet) { try { reflet.update(); } catch (e) { signaler('reflet', e); } }
  }

  // ============================================================ API du chapitre (6.6.1)
  return {
    groupe,
    ambiance,
    plans: PLANS,                        // référence (bancs) ; le moteur utilise camera() quand elle existe
    plansPortrait: PLANS_PORTRAIT,
    camera,
    update,
    activer(sens) {
      actif = true;
      premiere = true;                     // la première image recale les seuils sans déclencher d'effet
      pulse.age = 9; pulse.force = 0;
      for (const s of etatsEclairs) s.age = 9;
      appel(figure, 'setVent', 0);
      try { if (ctx.ui && typeof ctx.ui.couleurTrait === 'function') ctx.ui.couleurTrait('#D8B66A'); } catch (e) { /* rien */ }
      if (sens < 0) eclatPieds = 1;
    },
    desactiver() {
      actif = false;
      survolEmail = survolCV = survolEclipse = survolFigure = false;
      balayage = 1; accuCV = 0;
      for (const v of eclairsMur) v.w = 0;
      appel(traitMontee, 'setDebit', null);
    },
    // extras (hors contrat)
    pointeTrait(out = new THREE.Vector3()) {
      const ok = appel(traitMontee, 'pointe', tmpA);
      return ok ? versMonde(tmpA, out) : versMonde(vBase, out);
    },
    // vol entre deux mondes (moteur) : extrémités du Trait, le pont d'or relie la fin de l'un au début du suivant
    debutTrait(out = new THREE.Vector3(), d = 0) {
      const ok = appel(traitMontee, 'pointA', d, tmpA);
      return ok ? versMonde(tmpA, out) : versMonde(vBase, out);
    },
    pulser,
    get actif() { return actif; },
    dispose() {
      actif = false;
      for (const r of retirers) { try { if (typeof r === 'function') r(); } catch (e) { /* rien */ } }
      retirers.length = 0;
      for (const f of liberations) { try { f(); } catch (e) { /* rien */ } }
      liberations.length = 0;
      // le reflet d'abord (il partage les géométries des sources), puis le reste
      if (reflet) { try { reflet.dispose(); } catch (e) { /* rien */ } }
      for (const o of jetables) { if (o === reflet) continue; try { o.dispose(); } catch (e) { /* rien */ } }
      jetables.length = 0;
      reflet = null;
      groupe.clear();
    },
  };
}

export default { meta, creer };
