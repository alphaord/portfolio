// util/sousmarin.js [Formes] : le vrai sous-marin CLASSIC de Depth Blitz (assets/modeles/classic.json + classic.jpg).
// - coque en couleur (œuvre : jamais gravée), rendu « comme dans le jeu » : jaune franc, éclairage doux
//   enveloppant, un seul reflet large et discret, liseré cyan des abysses ; normales lissées exportées du jeu ;
// - visage LED 25 × 16 animé (portage de FaceBuffer / faceFragment du site du jeu) : humeurs, clignements, regard ;
// - bande hologramme sous les yeux (portage de HoloBand du jeu, yeux de base, style « veille ») : le maillage
//   BandeHolo_classic du jeu (assets/modeles/classic-bande.json), LED de la grille des yeux en turquoise tamisé,
//   pulsation lente qui court le long de la bande, rares scintillements, le haut suit le regard ;
// - lampe rouge du périscope : lentille émissive, halo, faisceau d'analyse qui balaie lentement (setPhare 0..1) ;
// - hélice arrière : le vrai rotor du jeu (Helice_classic_rotor, assets/modeles/classic-rotor.json), même texture et
//   même programme que la coque, qui tourne comme dans le menu du jeu (SubmarinePropeller : régime lent, élans,
//   un sur trois en turbo) ; sans son fichier, une hélice reconstruite (moyeu + 4 pales jaunes) le remplace.
// Repère local du groupe : nez vers +X, haut +Y, centré sur la boîte de la coque, longueur nez-queue = `longueur`.
// Pas de phare avant : la seule lumière émise par le sous-marin vient du périscope.
import * as THREE from 'three';
import { U as U_GLOBAL } from './uniformes.js';
import { rng } from './geometrie.js';

const URL_JSON = new URL('../../assets/modeles/classic.json', import.meta.url).href;
const URL_JPG = new URL('../../assets/modeles/classic.jpg', import.meta.url).href;
const URL_PNG = new URL('../../assets/depth-blitz-sub.png', import.meta.url).href;
const URL_BANDE = new URL('../../assets/modeles/classic-bande.json', import.meta.url).href;
const URL_ROTOR = new URL('../../assets/modeles/classic-rotor.json', import.meta.url).href;
// Turbo de l'hélice : 7 tours/s dans le jeu, avec des pales floues. Sans ce flou, à 30 images/s, les deux pales
// sembleraient reculer : plafonné à 5 tours/s.
const TOURS_TURBO = 5;

// Repères mesurés sur le modèle complet du jeu (Sous-marin_Classic.glb recalé sur classic.json : écart médian
// 0,3 mm), en coordonnées brutes de classic.json (nez +X, haut +Y, boîte ±0,638 en X).
const LAMPE_BRUTE = [0.088, 0.541, 0.0];     // centre de la lentille rouge du périscope (regarde vers +X)
const RAYON_LAMPE_BRUT = 0.05;
const MOYEU_BRUT = [-0.632, -0.195, 0.0];    // bout du cône arrière : axe de l'hélice (vers −X)

// ------------------------------------------------------------------ grille de LED (comme le jeu)
const GW = 25, GH = 16;
const EYE_W = 8, EYE_H = 10, EYE_ROW = 8, LEFT = 2, RIGHT = 15, CORNER = 3.5;
const COL = {
  eye: [0.30, 1.0, 0.84], happy: [0.30, 1.0, 0.86], sleep: [0.22, 0.62, 0.9],
  love: [1.0, 0.30, 0.55], alert: [1.0, 0.70, 0.15], focus: [1.0, 0.74, 0.25],
};
const MOTIFS = {
  happy: ['...##...', '..####..', '.##..##.', '##....##'],
  closed: ['#......#', '.######.'],
  x: ['##....##', '###..###', '.######.', '..####..', '..####..', '.######.', '###..###', '##....##'],
  heartBig: ['.##..##.', '########', '########', '########', '.######.', '..####..', '...##...'],
  heartSmall: ['.##..##.', '########', '.######.', '..####..', '...##...'],
  exclaim: ['###', '###', '.#.', '.#.', '...', '.#.'],
  smallZ: ['####', '..#.', '.#..', '####'],
  bigZ: ['#####', '...#.', '..#..', '.#...', '#####'],
};
const DUREES = { happy: 1.4, wink: 1.0, surprised: 0.9, sleepy: 2.2, love: 1.8, dizzy: 1.1, focus: 1.2 };
const HUMEURS = ['idle', 'happy', 'wink', 'surprised', 'love', 'dizzy', 'focus', 'sleepy', 'sleeping'];

class TamponVisage {
  constructor() { this.data = new Uint8Array(GW * GH * 4); }
  vider() { this.data.fill(0); }
  allumer(x, y, c, a = 1) {
    if (x < 0 || y < 0 || x >= GW || y >= GH) return;
    const i = ((GH - 1 - y) * GW + x) * 4;   // ligne 0 = haut de la grille
    const d = this.data;
    d[i] = Math.max(d[i], c[0] * a * 255);
    d[i + 1] = Math.max(d[i + 1], c[1] * a * 255);
    d[i + 2] = Math.max(d[i + 2], c[2] * a * 255);
    d[i + 3] = 255;
  }
  dansArrondi(i, j, w, h, r) {
    r = Math.min(r, Math.min(w, h) * 0.5);
    const px = i + 0.5, py = j + 0.5;
    const dx = px - Math.min(Math.max(px, r), w - r), dy = py - Math.min(Math.max(py, r), h - r);
    return dx * dx + dy * dy <= r * r + 0.01;
  }
  arrondi(gauche, haut, w, h, c) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (this.dansArrondi(i, j, w, h, CORNER)) this.allumer(gauche + i, haut + j, c);
  }
  motif(lignes, gauche, haut, c, a = 1) {
    lignes.forEach((ligne, j) => {
      for (let i = 0; i < ligne.length; i++) {
        if (ligne[i] === '#') this.allumer(gauche + i, haut + j, c, a);
        else if (ligne[i] === '+') this.allumer(gauche + i, haut + j, c, a * 0.5);
      }
    });
  }
  biseaute(gauche, haut, miroir, c) {
    for (let j = 0; j < EYE_H; j++) for (let i = 0; i < EYE_W; i++) {
      if (!this.dansArrondi(i, j, EYE_W, EYE_H, CORNER)) continue;
      const interieur = miroir ? EYE_W - 1 - i : i;
      if (j < (interieur - 2) * 0.8) continue;
      this.allumer(gauche + i, haut + j, c);
    }
  }
}

// ------------------------------------------------------------------ shaders

// Coque et hélice : MeshStandardMaterial dont l'éclairage final est remplacé (à 90 %) par celui du site
// du jeu : albédo presque plein, lumière enveloppante (wrap), ciel/sol doux, petit reflet large, liseré cyan.
// Calcul en espace d'affichage comme le jeu, puis retour en linéaire. Ni caustiques, ni env map forte :
// c'est ce qui faisait les « rides » et le « reflet sur tout le sous-marin ».
const COQUE_VERT_DECL = /* glsl */`
varying vec3 vSmPo;
`;
const COQUE_FRAG_DECL = /* glsl */`
uniform vec3 uSmCle;
uniform float uSmCleForce;
uniform vec3 uSmCiel;
uniform vec3 uSmSol;
uniform float uSmSpec;
uniform vec3 uSmBord;
uniform vec3 uSmTeinte;
uniform float uSmGain;
uniform float uSmSat;
uniform float uSmLook;
uniform vec3 uSmLampe;
uniform vec3 uSmRouge;
uniform float uSmLampeForce;
uniform float uSmFlash;
uniform vec3 uSmFlashCouleur;
varying vec3 vSmPo;
`;
const COQUE_FRAG_LOOK = /* glsl */`
{
	vec3 smAlb = pow( max( diffuseColor.rgb, vec3( 0.0 ) ), vec3( 0.4545 ) );
	vec3 smNw = normalize( ( vec4( normal, 0.0 ) * viewMatrix ).xyz );
	vec3 smV = normalize( vViewPosition );
	// lumière clé fixée à la caméra (comme le menu du jeu) : toujours flatteuse, quel que soit l'angle
	float smWrap = clamp( ( dot( normal, uSmCle ) + 0.45 ) / 1.45, 0.0, 1.0 );
	vec3 smAmb = mix( uSmSol, uSmCiel, smNw.y * 0.5 + 0.5 );
	vec3 smC = smAlb * ( smAmb + smWrap * uSmCleForce );
	vec3 smH = normalize( uSmCle + smV );
	smC += vec3( pow( max( dot( normal, smH ), 0.0 ), 36.0 ) * uSmSpec );
	float smFr = pow( 1.0 - clamp( dot( normal, smV ), 0.0, 1.0 ), 3.0 );
	smC += uSmBord * smFr;
	smC *= uSmTeinte;
	vec3 smLin = pow( max( smC, vec3( 0.0 ) ), vec3( 2.2 ) ) * uSmGain;
	float smL = dot( smLin, vec3( 0.2126, 0.7152, 0.0722 ) );
	smLin = max( mix( vec3( smL ), smLin, uSmSat ), vec3( 0.0 ) );
	// lampe du périscope : la lentille rouge s'allume, le métal voisin rougeoie
	float smD = distance( vSmPo, uSmLampe );
	float smRouge = clamp( ( smAlb.r - max( smAlb.g, smAlb.b ) - 0.2 ) * 4.0, 0.0, 1.0 );
	smLin += uSmRouge * ( uSmLampeForce * ( smRouge * ( 1.0 - smoothstep( 0.6, 1.1, smD / 0.13 ) ) * 2.6
		+ exp( - smD * smD * 26.0 ) * 0.22 ) );
	// l'éclair traverse la surface : le dessus de la coque s'éclaire en bleu glace
	smLin += uSmFlashCouleur * smAlb * ( uSmFlash * max( smNw.y, 0.0 ) * 0.35 );
	outgoingLight = mix( outgoingLight, smLin, uSmLook );
}
#include <opaque_fragment>
`;

// Visage LED : portage de faceFragment (LED arrondies, halo, LED éteintes, fondu elliptique), additif.
const VISAGE_VERT = /* glsl */`
attribute vec3 aFaceUv;
varying vec3 vFaceUv;
#include <fog_pars_vertex>
void main() {
	vFaceUv = aFaceUv;
	vec4 mvPosition = modelViewMatrix * vec4( position, 1.0 );
	gl_Position = projectionMatrix * mvPosition;
	#include <fog_vertex>
}
`;
const VISAGE_FRAG = /* glsl */`
uniform sampler2D tFace;
uniform vec2 uGrid;
uniform float uBright;
uniform float uFill;
uniform float uRound;
uniform float uGlow;
uniform float uEdge;
uniform vec3 uOff;
uniform float uAllume;
uniform float uPlafond;
varying vec3 vFaceUv;
#include <fog_pars_fragment>
vec3 cellule( ivec2 c ) {
	if ( c.x < 0 || c.y < 0 || c.x >= int( uGrid.x ) || c.y >= int( uGrid.y ) ) return vec3( 0.0 );
	return texelFetch( tFace, c, 0 ).rgb;
}
void main() {
	vec2 grille = vFaceUv.xy * uGrid;
	ivec2 cel = ivec2( floor( grille ) );
	vec2 f = fract( grille ) - 0.5;
	vec3 ici = cellule( cel );
	vec2 q = abs( f ) - ( uFill * 0.5 - uRound );
	float d = length( max( q, 0.0 ) ) + min( max( q.x, q.y ), 0.0 ) - uRound;
	float aa = max( fwidth( grille.x ), fwidth( grille.y ) ) * 0.75;
	float px = 1.0 - smoothstep( - aa, aa, d );
	vec3 halo = vec3( 0.0 );
	for ( int oy = -1; oy <= 1; oy ++ ) for ( int ox = -1; ox <= 1; ox ++ ) {
		vec3 n = cellule( cel + ivec2( ox, oy ) );
		vec2 delta = vec2( float( ox ), float( oy ) ) - f;
		halo += n * exp( - dot( delta, delta ) * 1.9 );
	}
	vec2 e = ( vFaceUv.xy - 0.5 ) * 2.0;
	float masque = 1.0 - smoothstep( 1.0 - uEdge, 1.0, length( e ) );
	float allume = clamp( dot( ici, vec3( 0.34, 0.33, 0.33 ) ) * 3.0, 0.0, 1.0 );
	// vu de biais, les cellules s'écrasent sous le pixel : les LED fusionnaient en une tache verte.
	// On atténue l'émission (et surtout le halo) selon l'écrasement de la grille à l'écran.
	float etire = max( length( dFdx( grille ) ), length( dFdy( grille ) ) );   // cellules par pixel
	float lisible = clamp( 1.3 - 0.6 * etire, 0.45, 1.0 );
	vec3 c = ici * px;
	c += ici * ici * px * 0.3;
	c += halo * ( uGlow * 0.22 ) * masque * lisible;
	c += uOff * px * ( 1.0 - allume ) * masque;
	c *= uBright * ( 1.0 - clamp( vFaceUv.z, 0.0, 1.0 ) ) * lisible;
	// plafond d'émission, teinte conservée : les LED restent nettes et lumineuses, le bloom ne les fait plus
	// baver en une tache (sans lui, le cœur d'une LED montait à ~4,6 en linéaire)
	float cMax = max( max( c.r, c.g ), c.b );
	c *= min( 1.0, uPlafond / max( cMax, 1e-4 ) );
	// le site du jeu affiche ces valeurs telles quelles en sRGB : passage en linéaire (même rendu après OutputPass)
	c = pow( max( c, vec3( 0.0 ) ), vec3( 2.2 ) ) * uAllume;
	#ifdef USE_FOG
		#ifdef FOG_EXP2
			float brouille = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
		#else
			float brouille = smoothstep( fogNear, fogFar, vFogDepth );
		#endif
		c *= 1.0 - brouille;   // additif : le brouillard éteint au lieu de teinter
	#endif
	gl_FragColor = vec4( c, 1.0 );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}
`;

// Bande hologramme sous les yeux : portage du chemin « yeux de base » de HoloBand.shader (Depth Blitz, cs:389-392).
// aCel = position dans la grille des yeux (colonnes, rangées ; la bande est sous la rangée 0). Haut : rangées entières
// (droit), le regard en ajoute ou en retire une (uLift). Bas et côtés : coupés pile au bord du cadre jaune lu dans
// la texture de la coque (sombre = vitre), comme dans le jeu. Additif, en veille (uDim).
const BANDE_VERT = /* glsl */`
attribute vec2 aCel;
varying vec2 vCel;
varying vec2 vUvVitre;
#include <fog_pars_vertex>
void main() {
	vCel = aCel;
	vUvVitre = uv;
	vec4 mvPosition = modelViewMatrix * vec4( position, 1.0 );
	gl_Position = projectionMatrix * mvPosition;
	#include <fog_vertex>
}
`;
const BANDE_FRAG = /* glsl */`
uniform sampler2D tVitre;
uniform vec3 uCouleur;
uniform float uT;
uniform float uLift;
uniform float uNiveau;
uniform float uHaut;
uniform float uBright;
uniform float uGlow;
uniform float uFill;
uniform float uRound;
uniform float uDim;
uniform float uHaloPart;
uniform float uVague;
uniform float uVagueExp;
uniform float uVagueVit;
uniform float uEclat;
uniform float uEclatPart;
uniform float uAllume;
uniform float uPlafond;
varying vec2 vCel;
varying vec2 vUvVitre;
#include <fog_pars_fragment>
float hashB( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
void main() {
	vec2 g = vCel;
	// dérivées avant tout abandon (sur mobile, elles sont indéfinies après un discard)
	float aag = max( fwidth( g.x ), fwidth( g.y ) ) * 0.75;
	float etire = max( length( dFdx( g ) ), length( dFdy( g ) ) );
	vec3 t = texture2D( tVitre, vUvVitre ).rgb;
	float vitre = 1.0 - smoothstep( 0.12, 0.35, max( t.r, max( t.g, t.b ) ) );
	vec2 cel = floor( g );
	vec2 f = fract( g ) - 0.5;
	float r = uHaut - ( cel.y + 0.5 );                       // 0,5 pour la première rangée sous le haut
	float lift = clamp( r + uLift + 0.5, 0.0, 1.0 ) * step( -0.6, r );
	float dedans = lift * vitre;
	if ( dedans <= 0.001 || uNiveau <= 0.001 ) discard;
	vec2 q = abs( f ) - ( uFill * 0.5 - uRound );
	float d = length( max( q, 0.0 ) ) + min( max( q.x, q.y ), 0.0 ) - uRound;
	float forme = ( 1.0 - smoothstep( - aag, aag, d ) ) * dedans;
	// toutes les LED allumées ; une pulsation lente et étroite court le long de la bande ; de rares LED scintillent
	float cx = 12.0 - cel.x;                                  // colonne du réseau du jeu
	float w = pow( 0.5 + 0.5 * sin( cx * 0.3 - uT * uVagueVit ), uVagueExp );
	float per = 2.0 + 3.0 * hashB( cel + 2.1 );
	float k = uT / per + hashB( cel + 3.7 );
	float ph = fract( k );
	float eclat = step( hashB( cel + floor( k ) * 0.37 ), uEclatPart ) * exp( - ph * 5.0 ) * smoothstep( 0.0, 0.05, ph );
	float allume = 1.0 + uVague * w + uEclat * eclat;
	float wh = uEclat * eclat;
	vec3 ici = uCouleur * allume;
	vec3 c = ( ici + ici * ici * 0.35 + 0.35 * wh ) * forme
		+ ici * ( uGlow * uHaloPart * 0.3 * 1.69 ) * ( 0.85 + 0.15 * exp( - dot( f, f ) * 1.9 ) ) * dedans;
	// vue de biais, les cellules s'écrasent sous le pixel : même garde-fou que le visage
	float lisible = clamp( 1.3 - 0.6 * etire, 0.45, 1.0 );
	c *= uDim * uBright * uNiveau * lisible;
	float cMax = max( max( c.r, c.g ), c.b );
	c *= min( 1.0, uPlafond / max( cMax, 1e-4 ) );
	c = pow( max( c, vec3( 0.0 ) ), vec3( 2.2 ) ) * uAllume;
	#ifdef USE_FOG
		#ifdef FOG_EXP2
			float brouille = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
		#else
			float brouille = smoothstep( fogNear, fogFar, vFogDepth );
		#endif
		c *= 1.0 - brouille;
	#endif
	gl_FragColor = vec4( c, 1.0 );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}
`;

// Faisceau d'analyse du périscope, un seul appel de dessin, additif. Lisible sur une image fixe :
// un trait rouge net qui balaie, pas un voile.
// - type 0 : le faisceau, ruban face caméra autour de son axe : cœur fin (≥ 1 px), halo étroit, impulsions
//   qui s'éloignent, et les poussières en suspension qui s'allument en le traversant (taches rouges nettes) ;
// - type 1 : la traînée du balayage, éventail entre le faisceau et sa direction d'il y a ~1 s (uDirPrec, la
//   vraie surface balayée : lacet + tangage, donc visible de profil, là où un éventail horizontal se voyait
//   par la tranche) : dégradé qui s'efface vers l'arrière, rayons de mémoire, arcs de sonar qui s'éloignent ;
// - type 2 : halo de la lentille (quad face caméra).
const SCAN_VERT = /* glsl */`
attribute float aType;
attribute vec2 aHalo;
uniform float uTailleHalo;
uniform float uProjEchelle;
uniform float uDeploie;
uniform vec2 uLargeur;
uniform vec3 uDirPrec;
varying vec2 vUv;
varying float vType;
varying vec2 vHalo;
varying float vPx;
varying float vMParPx;
varying float vDemi;
varying float vAxe;
#include <fog_pars_vertex>
void main() {
	vUv = uv;
	vType = aType;
	vHalo = aHalo;
	vPx = 1.0;
	vMParPx = 0.01;
	vDemi = 0.1;
	vAxe = 0.0;
	vec4 mvPosition;
	if ( aType > 1.5 ) {
		mvPosition = modelViewMatrix * vec4( 0.0, 0.0, 0.0, 1.0 );
		mvPosition.xy += aHalo * uTailleHalo;
		mvPosition.z += 0.08;
	} else if ( aType > 0.5 ) {
		// traînée : du faisceau (+X) vers sa direction passée (angles < 40° : l'interpolation normalisée suffit)
		vec3 dir = normalize( mix( vec3( 1.0, 0.0, 0.0 ), uDirPrec, uv.y ) + vec3( 1e-5, 0.0, 0.0 ) );
		mvPosition = modelViewMatrix * vec4( dir * ( position.x * uDeploie ), 1.0 );
	} else {
		// ruban face caméra : largeur en mètres, jamais moins de 4 px (pas de crénelage)
		mvPosition = modelViewMatrix * vec4( position.x * uDeploie, 0.0, 0.0, 1.0 );
		vec3 ax = normalize( ( modelViewMatrix * vec4( 1.0, 0.0, 0.0, 0.0 ) ).xyz );
		vec3 vd = normalize( mvPosition.xyz );
		vec3 cote = cross( ax, vd );
		float lc = length( cote );
		cote = lc > 1e-4 ? cote / lc : vec3( 0.0, 1.0, 0.0 );
		float mpx = max( - mvPosition.z, 0.05 ) / max( uProjEchelle, 1.0 );
		float demi = max( mix( uLargeur.x, uLargeur.y, uv.x ), 4.0 * mpx );
		mvPosition.xyz += cote * ( aHalo.x * demi );
		vPx = demi / mpx;
		vMParPx = mpx;
		vDemi = demi;
		vAxe = abs( dot( ax, vd ) );
	}
	gl_Position = projectionMatrix * mvPosition;
	#include <fog_vertex>
}
`;
const SCAN_FRAG = /* glsl */`
uniform vec3 uCouleur;
uniform vec3 uCoeur;
uniform float uIntensite;
uniform float uVeille;
uniform float uTemps;
uniform float uDeploie;
uniform float uLongueur;
uniform vec4 uZoneTexte;
uniform vec4 uZoneLogo;
uniform float uZoneLogoForce;
uniform vec2 uResolution;
varying vec2 vUv;
varying float vType;
varying vec2 vHalo;
varying float vPx;
varying float vMParPx;
varying float vDemi;
varying float vAxe;
#include <fog_pars_fragment>
float smHash( vec2 p ) {
	vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
	p3 += dot( p3, p3.yzx + 33.33 );
	return fract( ( p3.x + p3.y ) * p3.z );
}
void main() {
	vec3 col;
	if ( vType > 1.5 ) {
		// lentille : point chaud minuscule, halo rouge serré, fin reflet horizontal
		float r = length( vHalo );
		float h = exp( - r * r * 22.0 ) * 1.1 + exp( - r * 6.5 ) * 0.14;
		float coeur = exp( - r * r * 130.0 );
		float trait = exp( - abs( vHalo.y ) * 70.0 ) * ( 1.0 - smoothstep( 0.05, 0.9, abs( vHalo.x ) ) ) * 0.22;
		col = ( uCouleur * ( h + trait ) + uCoeur * ( coeur * 0.6 ) ) * ( 1.0 - smoothstep( 0.8, 1.0, r ) );   // point chaud rouge, pas blanc
		col *= uVeille + uIntensite * 1.3;
	} else if ( vType > 0.5 ) {
		// traînée du balayage, lue comme un radar : un dégradé qui part du faisceau (bord net) et s'efface
		// vers l'arrière, des rayons fins qui gardent la mémoire des positions passées, des arcs de sonar
		float t = vUv.x;                                          // 0 à la lentille, 1 au bout
		float s = vUv.y;                                          // 0 sur le faisceau, 1 au bout de la traînée
		float lon = smoothstep( 0.0, 0.06, t ) * pow( clamp( 1.0 - t, 0.0, 1.0 ), 1.1 );
		float voile = exp( - s * 2.4 ) * 0.26;
		float fr = s * 7.0;                                       // rayons de mémoire (7 sur la traînée)
		float gr = abs( fract( fr ) - 0.5 );
		float wr = max( fwidth( fr ) * 1.2, 0.02 );
		float rayon = ( 1.0 - smoothstep( 0.0, wr, gr ) ) * exp( - s * 3.0 ) * 0.28 * step( 0.5, fr );
		float f = t * 4.5 - uTemps * 0.55;                        // arcs de sonar qui s'éloignent
		float g = abs( fract( f ) - 0.5 );
		float w = max( fwidth( f ) * 1.4, 0.006 );
		float arc = ( 1.0 - smoothstep( 0.0, w, g ) ) * exp( - s * 1.6 ) * 0.7;
		col = uCouleur * ( lon * ( voile + rayon + arc ) * ( 1.0 - smoothstep( 0.8, 1.0, s ) ) ) * uIntensite;
	} else {
		float t = vUv.x;
		float a = vHalo.x;                                        // −1..1 en travers du ruban
		float sC = max( 0.1, 1.15 / max( vPx, 1.0 ) );            // cœur : au moins ~1 px de demi-largeur
		float coeur = exp( - ( a * a ) / ( sC * sC ) );
		float halo = exp( - a * a * 7.0 ) * ( 1.0 - smoothstep( 0.6, 1.0, abs( a ) ) );   // halo étroit
		float lonH = smoothstep( 0.0, 0.03, t ) * pow( clamp( 1.0 - t, 0.0, 1.0 ), 1.4 );
		// cœur net sur presque toute la longueur (il ne s'efface que dans le dernier tiers), plus vif à la lentille
		float lonC = smoothstep( 0.0, 0.015, t ) * ( 1.0 - smoothstep( 0.55, 1.0, t ) ) * mix( 1.5, 1.0, t );
		// impulsions d'analyse qui filent vers le bout : des tirets plus clairs, lisibles sur une image fixe
		float impulsion = pow( fract( t * 2.6 - uTemps * 0.8 ), 10.0 );
		// poussières en suspension : une par tronçon de 20 cm (3 sur 5), qui s'allument dans le faisceau
		float le = t * uLongueur * uDeploie;
		float tr = a * vDemi;
		float idc = floor( le / 0.2 );
		float pous = 0.0;
		for ( int k = - 1; k <= 1; k ++ ) {
			float id = idc + float( k );
			float h1 = smHash( vec2( id, 1.7 ) ), h2 = smHash( vec2( id, 9.1 ) ), h3 = smHash( vec2( id, 4.3 ) );
			vec2 c = vec2( ( id + h1 ) * 0.2 + sin( uTemps * ( 0.3 + h3 ) + h2 * 6.283 ) * 0.05,
				( h2 * 2.0 - 1.0 ) * vDemi * 0.55 + sin( uTemps * 0.7 + h1 * 6.283 ) * 0.02 );
			float rP = vMParPx * ( 2.1 + 2.1 * h3 );
			vec2 d = vec2( le, tr ) - c;
			float scint = 0.35 + 0.65 * pow( 0.5 + 0.5 * sin( uTemps * ( 1.5 + 3.0 * h1 ) + h3 * 6.283 ), 4.0 );
			float dedans = exp( - pow( c.y / max( vDemi, 1e-4 ), 2.0 ) * 3.0 );
			pous += exp( - dot( d, d ) / ( rP * rP ) ) * scint * dedans * step( 0.4, h3 );
		}
		float lonP = smoothstep( 0.0, 0.03, t ) * ( 1.0 - smoothstep( 0.6, 1.0, t ) );
		col = uCouleur * ( halo * lonH * ( 0.26 + 0.2 * impulsion ) + coeur * lonC * ( 1.2 + 0.9 * impulsion )
			+ pous * lonP * 2.6 )
			+ uCoeur * ( coeur * coeur * lonC * ( 0.14 + 0.12 * impulsion ) + pous * pous * lonP * 0.35 );
		col *= uIntensite * ( 1.0 - smoothstep( 0.88, 0.99, vAxe ) );   // vu dans l'axe : la lentille prend le relais
	}
	// zone du texte HTML (réglée par le chapitre) : le faisceau s'y éteint doucement au lieu de barrer les lignes
	if ( vType < 1.5 && uZoneTexte.w > 0.0 ) {
		vec2 fe = gl_FragCoord.xy / max( uResolution, vec2( 1.0 ) );
		float zone = ( 1.0 - smoothstep( uZoneTexte.x - uZoneTexte.z, uZoneTexte.x + uZoneTexte.z, fe.x ) )
			* ( 1.0 - smoothstep( uZoneTexte.y - uZoneTexte.z, uZoneTexte.y + uZoneTexte.z, fe.y ) );
		col *= 1.0 - uZoneTexte.w * zone;
	}
	// zone d'un titre 3D (logo de la vitrine, réglée par le chapitre) : rectangle x0, y0, x1, y1 (depuis le bas),
	// le faisceau passe derrière au lieu de le barrer
	if ( vType < 1.5 && uZoneLogoForce > 0.0 ) {
		vec2 fl = gl_FragCoord.xy / max( uResolution, vec2( 1.0 ) );
		float dz = 0.025;
		float zl = smoothstep( uZoneLogo.x - dz, uZoneLogo.x + dz, fl.x ) * ( 1.0 - smoothstep( uZoneLogo.z - dz, uZoneLogo.z + dz, fl.x ) )
			* smoothstep( uZoneLogo.y - dz, uZoneLogo.y + dz, fl.y ) * ( 1.0 - smoothstep( uZoneLogo.w - dz, uZoneLogo.w + dz, fl.y ) );
		col *= 1.0 - uZoneLogoForce * zl;
	}
	#ifdef USE_FOG
		#ifdef FOG_EXP2
			float brouille = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
		#else
			float brouille = smoothstep( fogNear, fogFar, vFogDepth );
		#endif
		col *= 1.0 - brouille;
	#endif
	gl_FragColor = vec4( col, 1.0 );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}
`;

// ------------------------------------------------------------------ outils
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const lerp = (a, b, t) => a + (b - a) * t;

// Lit classic.json : { format, b64 } -> en-tête JSON + Float32Array + Uint16Array
async function lireModele(url) {
  const rep = await fetch(url);
  if (!rep.ok) throw new Error('HTTP ' + rep.status);
  const pack = await rep.json();
  if (!pack || typeof pack.b64 !== 'string') throw new Error('format inconnu');
  if (pack.format && pack.format !== 'depthblitz-model-1') console.warn('[sousmarin] format inattendu :', pack.format);
  const bin = atob(pack.b64);
  const octets = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) octets[i] = bin.charCodeAt(i);
  const buf = octets.buffer;
  const n = new DataView(buf).getUint32(0, true);
  const tete = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  const offF = 4 + n, nF = tete.floats | 0, nS = tete.shorts | 0;
  const offS = offF + nF * 4;
  if (offS + nS * 2 > buf.byteLength) throw new Error('binaire tronqué');
  const floats = offF % 4 === 0 ? new Float32Array(buf, offF, nF) : new Float32Array(buf.slice(offF, offF + nF * 4));
  const shorts = offS % 2 === 0 ? new Uint16Array(buf, offS, nS) : new Uint16Array(buf.slice(offS, offS + nS * 2));
  const F = (k) => { const p = tete[k]; if (!p) throw new Error('champ manquant ' + k); return floats.slice(p[0], p[0] + p[1]); };
  const S = (k) => { const p = tete[k]; if (!p) throw new Error('champ manquant ' + k); return shorts.slice(p[0], p[0] + p[1]); };
  return { tete, F, S };
}

// Lit classic-rotor.json (rotor de l'hélice du jeu, repère brut de classic.json, positions absolues)
async function lireRotor(url) {
  const rep = await fetch(url);
  if (!rep.ok) throw new Error('HTTP ' + rep.status);
  const r = await rep.json();
  if (!r || r.format !== 'depthblitz-rotor-1') throw new Error('format inconnu');
  const n = (Array.isArray(r.pos) && r.pos.length / 3) | 0;
  if (!n || r.pos.length % 3 || !Array.isArray(r.nor) || r.nor.length !== r.pos.length || !Array.isArray(r.uv) || r.uv.length !== n * 2
    || !Array.isArray(r.idx) || !r.idx.length || r.idx.length % 3) throw new Error('rotor incohérent');
  for (let i = 0; i < r.idx.length; i++) if (!(r.idx[i] >= 0 && r.idx[i] < n)) throw new Error('index de rotor hors limites');
  const vec3 = (a) => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite);
  if (!vec3(r.pivot) || !vec3(r.axe) || Math.hypot(r.axe[0], r.axe[1], r.axe[2]) < 0.5) throw new Error('pivot ou axe invalide');
  return {
    pos: new Float32Array(r.pos), nor: new Float32Array(r.nor), uv: new Float32Array(r.uv), idx: new Uint16Array(r.idx),
    pivot: r.pivot, axe: r.axe,
    toursLent: Number.isFinite(r.toursLent) && r.toursLent > 0 ? r.toursLent : 0.33,
    toursMax: Number.isFinite(r.toursMax) && r.toursMax > 0 ? r.toursMax : 3,
  };
}

// Texture via ctx.charger (cache partagé), sinon TextureLoader
async function chargerTexture(ctx, url) {
  if (ctx && ctx.charger && typeof ctx.charger.texture === 'function') {
    try {
      const r = ctx.charger.texture(url, { srgb: true });
      const tex = r && typeof r.then === 'function' ? await r : r;
      if (tex && tex.isTexture) return { tex, propre: false };
    } catch (e) { /* repli */ }
  }
  const tex = await new THREE.TextureLoader().loadAsync(url);
  return { tex, propre: true };
}

// Uniforms du rendu « comme dans le jeu » (partagés par la coque et l'hélice : même programme)
function uniformsLook(U) {
  return {
    uSmCle: { value: new THREE.Vector3(-0.35, 0.75, 0.56).normalize() },   // espace vue (lumière clé du jeu)
    uSmCleForce: { value: 0.5 },
    uSmCiel: { value: new THREE.Color(0.80, 0.87, 0.97) },
    uSmSol: { value: new THREE.Color(0.31, 0.40, 0.54) },
    uSmSpec: { value: 0.09 },
    uSmBord: { value: new THREE.Color(0.35, 0.9, 1.0).multiplyScalar(0.24) },
    uSmTeinte: { value: new THREE.Color(0.95, 0.98, 1.03) },               // léger bleu des profondeurs
    uSmGain: { value: 0.74 },
    uSmSat: { value: 1.12 },
    uSmLook: { value: 0.9 },
    uSmLampe: { value: new THREE.Vector3() },
    uSmRouge: { value: new THREE.Color('#FF2A1F') },
    uSmLampeForce: { value: 0.3 },
    uSmFlash: { value: 0 },
    uSmFlashCouleur: { value: new THREE.Color('#9FD8FF') },
  };
}

// Greffe du rendu « jeu » sur un MeshStandardMaterial (même clé : un seul programme pour coque et hélice)
function greffeLook(mat, uni) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uni);
    sh.vertexShader = COQUE_VERT_DECL + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvSmPo = transformed;');
    sh.fragmentShader = COQUE_FRAG_DECL + sh.fragmentShader.replace('#include <opaque_fragment>', COQUE_FRAG_LOOK);
  };
  mat.customProgramCacheKey = () => 'formes-sousmarin-coque-v2';
  mat.userData.oeuvre = true;
  mat.userData.gravure = false;
  return mat;
}

// ------------------------------------------------------------------ faisceau d'analyse (périscope)
const LONGUEUR_SCAN = 8.5;
function geometrieScan(L = LONGUEUR_SCAN) {
  const pos = [], uv = [], typ = [], halo = [], idx = [];
  let base = 0;
  // ruban du faisceau : axe +X, sommet à l'origine ; 2 sommets par section (côtés −1 / +1, écartés dans le shader)
  {
    const NL = 64;
    for (let j = 0; j <= NL; j++) {
      const t = j / NL;
      for (const c of [-1, 1]) { pos.push(L * t, 0, 0); uv.push(t, (c + 1) / 2); typ.push(0); halo.push(c, 0); }
    }
    for (let j = 0; j < NL; j++) {
      const a = base + j * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
    base += (NL + 1) * 2;
  }
  // traînée du balayage : NA angles × NL distances (direction calculée dans le shader)
  {
    const NA = 12, NL = 32;
    for (let j = 0; j <= NL; j++) {
      for (let i = 0; i <= NA; i++) { pos.push(L * (j / NL), 0, 0); uv.push(j / NL, i / NA); typ.push(1); halo.push(0, 0); }
    }
    for (let j = 0; j < NL; j++) for (let i = 0; i < NA; i++) {
      const a = base + j * (NA + 1) + i, b = a + 1, c = a + (NA + 1), d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    base += (NL + 1) * (NA + 1);
  }
  // halo de lentille
  {
    const coins = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (const [x, y] of coins) { pos.push(0, 0, 0); uv.push(0, 0); typ.push(2); halo.push(x, y); }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('aType', new THREE.Float32BufferAttribute(typ, 1));
  geo.setAttribute('aHalo', new THREE.Float32BufferAttribute(halo, 2));
  geo.setIndex(idx);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(L * 0.5, 0, 0), L * 0.75);
  return geo;
}

function creerScan(U) {
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    uCouleur: { value: new THREE.Color('#FF2A1F') },
    uCoeur: { value: new THREE.Color('#FFD2C8') },
    uIntensite: { value: 0 },
    uVeille: { value: 0.22 },
    uTailleHalo: { value: 0.32 },
    uDeploie: { value: 0.15 },                                 // longueur déployée (0,15..1)
    uLargeur: { value: new THREE.Vector2(0.055, 0.17) },       // demi-largeur du halo : lentille, bout (m) ; étroit
    uLongueur: { value: LONGUEUR_SCAN },
    uDirPrec: { value: new THREE.Vector3(1, 0, 0) },           // direction du faisceau ~1 s plus tôt (repère du faisceau)
    uProjEchelle: { value: 1000 },
    uResolution: { value: new THREE.Vector2(1, 1) },
    // zone d'écran où le faisceau s'atténue (bloc de texte HTML) : x max, y max (depuis le bas), douceur, force
    uZoneTexte: { value: new THREE.Vector4(0, 0, 0.05, 0) },
    // zone d'écran d'un titre 3D (x0, y0, x1, y1 depuis le bas, en fraction de l'image) et force de l'extinction
    uZoneLogo: { value: new THREE.Vector4(0, 0, 0, 0) },
    uZoneLogoForce: { value: 0 },
  }]);
  uniforms.uTemps = U.uTemps;
  if (U.uProjEchelle) uniforms.uProjEchelle = U.uProjEchelle;
  if (U.uResolution) uniforms.uResolution = U.uResolution;
  const mat = new THREE.ShaderMaterial({
    uniforms, vertexShader: SCAN_VERT, fragmentShader: SCAN_FRAG,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: true,
    forceSinglePass: true,   // additif : une seule passe donne le même résultat
  });
  mat.customProgramCacheKey = () => 'formes-sousmarin-scan-v3';
  mat.userData.oeuvre = true;
  const mesh = new THREE.Mesh(geometrieScan(), mat);
  mesh.name = 'sousmarin-scan';
  mesh.renderOrder = 2;
  mesh.raycast = () => {};
  return mesh;
}

// ------------------------------------------------------------------ hélice arrière (moyeu + 4 pales jaunes)
// Palette 4 × 1 (sRGB) : la même carte « map » que la coque, donc le même programme de shader.
const PALETTE = [[247, 215, 7], [58, 74, 92], [190, 196, 204], [26, 32, 40]];   // jaune, ardoise bleutée, bague claire, sombre
const uPal = (k) => (k + 0.5) / PALETTE.length;

function texturePalette() {
  const d = new Uint8Array(PALETTE.length * 4);
  PALETTE.forEach((c, k) => { d[k * 4] = c[0]; d[k * 4 + 1] = c[1]; d[k * 4 + 2] = c[2]; d[k * 4 + 3] = 255; });
  const t = new THREE.DataTexture(d, PALETTE.length, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

// Révolution autour de −X (profil [rayon, recul]) : x = −recul ; couleur par tranche
function revolution(profil, couleurs, seg) {
  const pts = profil.map(([r, s]) => new THREE.Vector2(Math.max(r, 1e-4), s));
  const g = new THREE.LatheGeometry(pts, seg);   // axe +Y
  g.rotateZ(Math.PI / 2);                        // +Y -> −X : le recul part vers l'arrière
  const uv = g.attributes.uv;
  const n = profil.length;
  for (let i = 0; i < uv.count; i++) {
    const k = i % n;                             // LatheGeometry : n points par méridien
    uv.setXY(i, uPal(couleurs[Math.min(k, couleurs.length - 1)]), 0.5);
  }
  return g;
}

// Pales : surfaces paramétriques fermées (section elliptique fine), vrillées et légèrement en sabre
function geometriePales(e, nPales = 4) {
  const NU = 14, NV = 14;
  const r0 = 0.038 * e, r1 = 0.19 * e, cMax = 0.088 * e, x0 = -0.074 * e;
  const pos = [], uv = [], idx = [];
  for (let k = 0; k < nPales; k++) {
    const rot = (k / nPales) * Math.PI * 2 + 0.25;
    const cr = Math.cos(rot), sr = Math.sin(rot);
    const base = pos.length / 3;
    for (let i = 0; i <= NU; i++) {
      const u = i / NU;
      const r = r0 + (r1 - r0) * u;
      const fin = Math.sqrt(Math.max(0, 1 - Math.pow(u, 4)));
      const corde = cMax * (0.62 + 0.38 * Math.sin(Math.PI * u)) * fin;
      const ep = 0.17 * corde + 0.006 * e * (1 - u) * fin;
      const phi = (40 - 18 * u) * Math.PI / 180;
      const sabre = 0.3 * cMax * u * u;
      const cp = Math.cos(phi), sp = Math.sin(phi);
      for (let j = 0; j < NV; j++) {
        const th = (j / NV) * Math.PI * 2;
        const a = 0.5 * corde * Math.cos(th), b = 0.5 * ep * Math.sin(th);
        // repère de la pale : radial +Y, tangentiel +Z, axe X
        const ty = r, tz = a * cp - b * sp + sabre, tx = x0 + a * sp + b * cp;
        // rotation autour de X
        pos.push(tx, ty * cr - tz * sr, ty * sr + tz * cr);
        uv.push(uPal(0), 0.5);
      }
    }
    for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) {
      const j2 = (j + 1) % NV;
      const a = base + i * NV + j, b = base + i * NV + j2, c = base + (i + 1) * NV + j, d = base + (i + 1) * NV + j2;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();   // géométrie indexée, sans couture : normales lisses
  return g;
}

function fusionner(geos) {
  // fusion à la main (position, normal, uv ; toutes indexées)
  let nv = 0, ni = 0;
  for (const g of geos) { nv += g.attributes.position.count; ni += g.index.count; }
  const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), T = new Float32Array(nv * 2);
  const I = new Uint32Array(ni);
  let ov = 0, oi = 0;
  for (const g of geos) {
    if (!g.attributes.normal) g.computeVertexNormals();
    P.set(g.attributes.position.array, ov * 3);
    N.set(g.attributes.normal.array, ov * 3);
    T.set(g.attributes.uv.array, ov * 2);
    const ix = g.index.array;
    for (let i = 0; i < ix.length; i++) I[oi + i] = ix[i] + ov;
    ov += g.attributes.position.count; oi += ix.length;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(P, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(T, 2));
  out.setIndex(new THREE.BufferAttribute(I, 1));
  out.computeBoundingSphere();
  return out;
}

// e : échelle brut -> local. Renvoie { groupe (fixe : bague), rotor (tourne autour de X), geos }
function creerHelice(e, mat) {
  const groupe = new THREE.Group();
  groupe.name = 'sousmarin-helice';
  // bague fixe : manchon ardoise + bague claire (part de l'intérieur du cône arrière)
  const bague = revolution([
    [0.050 * e, -0.012 * e], [0.051 * e, 0.016 * e], [0.056 * e, 0.019 * e], [0.056 * e, 0.033 * e],
    [0.051 * e, 0.036 * e], [0.049 * e, 0.058 * e], [0.030 * e, 0.062 * e],
  ], [1, 1, 2, 2, 1, 1, 1], 28);
  // cône d'ogive (tourne avec les pales)
  const prof = [];
  for (let k = 0; k <= 9; k++) {
    const s = k / 9;
    prof.push([0.055 * e * Math.sqrt(Math.max(0, 1 - s * s * s)), (0.056 + s * 0.105) * e]);
  }
  const ogive = revolution(prof, [1, 1, 1, 1, 1, 1, 1, 2, 2, 2], 28);
  const pales = geometriePales(e);
  const geoBague = fusionner([bague]);
  const geoRotor = fusionner([ogive, pales]);
  const mBague = new THREE.Mesh(geoBague, mat);
  mBague.name = 'sousmarin-helice-bague';
  const rotor = new THREE.Mesh(geoRotor, mat);
  rotor.name = 'sousmarin-helice-rotor';
  groupe.add(mBague, rotor);
  return { groupe, rotor, geos: [geoBague, geoRotor], rayon: 0.19 * e, recul: 0.16 * e };
}

// ------------------------------------------------------------------ chargement

/**
 * Charge le sous-marin Classic.
 * @param {object} ctx  contexte du moteur (U, charger, camera, aleatoire) ; tolère charger({ longueur }) sans ctx
 * @param {{ longueur?: number, yeuxDeBase?: boolean }} opts  longueur nez-queue de la coque en mètres ;
 *   yeuxDeBase : les yeux ronds du jeu (clignements, regard) restent affichés : pas d'humeur spontanée ni de
 *   sommeil, et une humeur demandée (setHumeur) revient aux yeux ronds
 * @returns {Promise<{ groupe, coque, visage, nez, sommet, lampe, helice, phare, scan, setHumeur(nom, duree?), humeur(),
 *   regarder(ndcX, ndcY), setPhare(v), setScan(v), setHelice(v), setCentreScan(a), setPorteeScan(k), pointFaisceau(d, out),
 *   directionFaisceau(out), update(t, dt), dispose(), repli: boolean }>}  ne rejette jamais (repli : plan avec depth-blitz-sub.png)
 * setPhare(0..1) : puissance du faisceau d'analyse du périscope (il n'y a plus de phare avant).
 * setCentreScan(a) : centre du balayage, lacet en radians autour de la verticale du sous-marin (0 = droit devant).
 * setPorteeScan(k) : portée du faisceau, fraction de sa longueur pleine (0,2 à 1 ; 1 par défaut, 8,5 m).
 * setHelice(0..1) : relève le régime lent de l'hélice (0 = celui du jeu, 1 = à fond) ; les élans s'y ajoutent.
 * pointFaisceau / directionFaisceau : en coordonnées locales du groupe (pour placer une lumière du rig).
 */
export async function charger(ctx, opts) {
  if (opts === undefined && ctx && !ctx.U && !ctx.THREE && !ctx.scene && 'longueur' in ctx) { opts = ctx; ctx = {}; }
  ctx = ctx || {};
  const longueur = Math.max(0.1, +(opts && opts.longueur) || 3.2);
  const yeuxDeBase = !!(opts && opts.yeuxDeBase);
  const U = ctx.U || U_GLOBAL;
  const groupe = new THREE.Group();
  groupe.name = 'sous-marin';

  const scan = creerScan(U);
  const pivotScan = new THREE.Group();     // à la lentille : lacet de balayage puis tangage
  pivotScan.name = 'sousmarin-pivot-scan';
  pivotScan.rotation.order = 'YZX';
  pivotScan.add(scan);
  let scanCible = 0, scanNiveau = 0, heliceCible = 0, heliceRegime = 0, angleHelice = 0;
  // portée du faisceau (fraction de LONGUEUR_SCAN) : un chapitre la raccourcit pour qu'il ne traverse pas l'image
  let porteeScan = 1, porteeCible = 1;
  const setPorteeScan = (k) => { porteeCible = clamp(Number.isFinite(+k) ? +k : 1, 0.2, 1); };
  const aDisposer = [scan.geometry, scan.material];
  const texturesPropres = [];

  // ---------------------------------------------------------------- décodage du vrai modèle
  const promesseRotor = lireRotor(URL_ROTOR).catch((e) => e);   // téléchargé pendant le décodage de la coque
  let modele = null;
  try { modele = await lireModele(URL_JSON); } catch (e) { console.warn('[sousmarin] classic.json illisible, repli image :', e); }
  if (!modele) return repli();

  let posC, norC, uvC, idxC, posV, uvV, idxV;
  try {
    posC = modele.F('hullPos'); norC = modele.F('hullNor'); uvC = modele.F('hullUv'); idxC = modele.S('hullIdx');
    posV = modele.F('facePos'); uvV = modele.F('faceUv'); idxV = modele.S('faceIdx');
    const nC = posC.length / 3, nV = posV.length / 3;
    if (!nC || posC.length % 3 || norC.length !== posC.length || uvC.length !== nC * 2) throw new Error('coque incohérente');
    if (!nV || posV.length % 3 || uvV.length !== nV * 3) throw new Error('visage incohérent');
    for (let i = 0; i < idxC.length; i++) if (idxC[i] >= nC) throw new Error('index de coque hors limites');
    for (let i = 0; i < idxV.length; i++) if (idxV[i] >= nV) throw new Error('index de visage hors limites');
  } catch (e) {
    console.warn('[sousmarin] modèle invalide, repli image :', e);
    return repli();
  }

  // ---------------------------------------------------------------- mise en place : nez vers +X, échelle, centrage
  const bb = new THREE.Box3();
  const v = new THREE.Vector3();
  for (let i = 0; i < posC.length; i += 3) bb.expandByPoint(v.set(posC[i], posC[i + 1], posC[i + 2]));
  const centre = bb.getCenter(new THREE.Vector3());
  const ext = bb.getSize(new THREE.Vector3());
  const cv = new THREE.Vector3();
  for (let i = 0; i < posV.length; i += 3) cv.x += posV[i], cv.y += posV[i + 1], cv.z += posV[i + 2];
  cv.multiplyScalar(3 / posV.length).sub(centre);
  // le visage est à l'avant : il tranche l'axe nez-queue (sur le plan horizontal) ; sinon axe le plus long, +X
  let axe = 'x', signe = 1;
  if (Math.max(Math.abs(cv.x), Math.abs(cv.z)) > 0.1 * Math.max(ext.x, ext.z)) {
    axe = Math.abs(cv.x) >= Math.abs(cv.z) ? 'x' : 'z';
    signe = Math.sign(cv[axe]) || 1;
  } else {
    axe = ext.x >= ext.z ? 'x' : 'z';
  }
  const angle = axe === 'x' ? (signe > 0 ? 0 : Math.PI) : (signe > 0 ? Math.PI / 2 : -Math.PI / 2);
  const ech = longueur / Math.max(1e-6, axe === 'x' ? ext.x : ext.z);
  // applyMatrix4 transforme aussi les normales (rotation + échelle uniforme : aucun miroir, normales intactes)
  const mPos = new THREE.Matrix4().makeRotationY(angle).multiply(new THREE.Matrix4().makeScale(ech, ech, ech))
    .multiply(new THREE.Matrix4().makeTranslation(-centre.x, -centre.y, -centre.z));
  const versLocal = (a) => new THREE.Vector3(a[0], a[1], a[2]).applyMatrix4(mPos);

  // normales : celles exportées par le jeu (lissées, géométrie indexée), renormalisées par sécurité
  for (let i = 0; i < norC.length; i += 3) {
    const l = Math.hypot(norC[i], norC[i + 1], norC[i + 2]) || 1;
    norC[i] /= l; norC[i + 1] /= l; norC[i + 2] /= l;
  }
  const geoC = new THREE.BufferGeometry();
  geoC.setAttribute('position', new THREE.BufferAttribute(posC, 3));
  geoC.setAttribute('normal', new THREE.BufferAttribute(norC, 3));
  geoC.setAttribute('uv', new THREE.BufferAttribute(uvC, 2));
  geoC.setIndex(new THREE.BufferAttribute(idxC, 1));
  geoC.applyMatrix4(mPos);
  geoC.computeBoundingBox();
  geoC.computeBoundingSphere();

  const geoV = new THREE.BufferGeometry();
  geoV.setAttribute('position', new THREE.BufferAttribute(posV, 3));
  geoV.setAttribute('aFaceUv', new THREE.BufferAttribute(uvV, 3));
  geoV.setIndex(new THREE.BufferAttribute(idxV, 1));
  geoV.applyMatrix4(mPos);
  geoV.computeBoundingBox();
  geoV.computeBoundingSphere();
  aDisposer.push(geoC, geoV);

  // ---------------------------------------------------------------- points utiles : nez, sommet, lampe, moyeu
  const bC = geoC.boundingBox, bV = geoV.boundingBox;
  const L = longueur;
  const yNez = bV.min.y - 0.05 * L;
  const P = geoC.attributes.position.array;
  let xMax = -Infinity, ySommet = -Infinity, xSommet = 0, zSommet = 0;
  for (let i = 0; i < P.length; i += 3) {
    const x = P[i], y = P[i + 1], z = P[i + 2];
    if (Math.abs(z) < 0.05 * L && Math.abs(y - yNez) < 0.04 * L && x > xMax) xMax = x;
    if (y > ySommet) { ySommet = y; xSommet = x; zSommet = z; }
  }
  if (!Number.isFinite(xMax)) xMax = bC.max.x;
  const nez = new THREE.Vector3(xMax + 0.01 * L, yNez, 0);
  const sommet = new THREE.Vector3(xSommet, ySommet, zSommet);
  // lampe du périscope (mesurée) ; garde-fou : si elle tombe hors de la coque, on la place sous le sommet
  let lampe = versLocal(LAMPE_BRUTE);
  if (!bC.clone().expandByScalar(0.05 * L).containsPoint(lampe)) lampe = sommet.clone().add(new THREE.Vector3(0.03 * L, -0.03 * L, 0));
  const rayonLampe = RAYON_LAMPE_BRUT * ech;
  const dirLampe = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), angle);

  // ---------------------------------------------------------------- coque
  let carte = null;
  try {
    const r = await chargerTexture(ctx, URL_JPG);
    carte = r.tex;
    carte.colorSpace = THREE.SRGBColorSpace;
    carte.anisotropy = Math.max(carte.anisotropy || 1, 8);
    carte.needsUpdate = true;
    if (r.propre) texturesPropres.push(carte);
  } catch (e) {
    console.warn('[sousmarin] classic.jpg indisponible : coque jaune unie', e);
  }
  const uniLook = uniformsLook(U);
  uniLook.uSmLampe.value.copy(lampe);
  // Matériau standard (ombres de l'éclair, brouillard) avec une rugosité moyenne et une env map très faible :
  // la part physique (10 %) ne fait plus que des reflets doux et larges.
  const matCoque = greffeLook(new THREE.MeshStandardMaterial({
    map: carte, color: carte ? 0xffffff : new THREE.Color('#F7D707'),
    roughness: 0.62, metalness: 0.0, envMapIntensity: 0.12,
  }), uniLook);
  matCoque.uniforms = uniLook;                     // réglages accessibles au chapitre
  aDisposer.push(matCoque);
  const coque = new THREE.Mesh(geoC, matCoque);
  coque.name = 'sousmarin-coque';
  coque.castShadow = true;
  coque.receiveShadow = true;
  groupe.add(coque);

  // ---------------------------------------------------------------- hélice arrière : le vrai rotor du jeu
  // Helice_classic_rotor (découpé dans le modèle par le jeu) : la texture et le matériau de la coque (aucun
  // programme de plus), centré sur son pivot exporté, il tourne autour de son axe exporté (rotor.quaternion).
  // Sans son fichier : l'hélice reconstruite (bague fixe, ogive et 4 pales), qui tourne autour de son axe X.
  let helice = null, axeHelice = null, moyeu = versLocal(MOYEU_BRUT), toursLent = 0.33, toursMax = 3;
  const rotorLu = await promesseRotor;
  if (rotorLu && !(rotorLu instanceof Error)) {
    const geoR = new THREE.BufferGeometry();
    geoR.setAttribute('position', new THREE.BufferAttribute(rotorLu.pos, 3));
    geoR.setAttribute('normal', new THREE.BufferAttribute(rotorLu.nor, 3));
    geoR.setAttribute('uv', new THREE.BufferAttribute(rotorLu.uv, 2));
    geoR.setIndex(new THREE.BufferAttribute(rotorLu.idx, 1));
    geoR.applyMatrix4(mPos);
    moyeu = versLocal(rotorLu.pivot);
    geoR.translate(-moyeu.x, -moyeu.y, -moyeu.z);
    geoR.computeBoundingSphere();
    aDisposer.push(geoR);
    const rotor = new THREE.Mesh(geoR, matCoque);
    rotor.name = 'sousmarin-helice-rotor';
    rotor.castShadow = true;
    rotor.receiveShadow = true;
    const g = new THREE.Group();
    g.name = 'sousmarin-helice';
    g.position.copy(moyeu);
    g.add(rotor);
    groupe.add(g);
    helice = { groupe: g, rotor };
    axeHelice = new THREE.Vector3().fromArray(rotorLu.axe).applyAxisAngle(new THREE.Vector3(0, 1, 0), angle).normalize();
    toursLent = rotorLu.toursLent;
    toursMax = rotorLu.toursMax;
  } else {
    console.warn('[sousmarin] rotor du jeu indisponible, hélice reconstruite :', rotorLu);
    const palette = texturePalette();
    texturesPropres.push(palette);
    const matHelice = greffeLook(new THREE.MeshStandardMaterial({ map: palette, roughness: 0.55, metalness: 0.0, envMapIntensity: 0.12 }), uniLook);
    aDisposer.push(matHelice);
    helice = creerHelice(ech, matHelice);
    aDisposer.push(...helice.geos);
    helice.groupe.position.copy(moyeu);
    helice.groupe.rotation.y = angle;
    groupe.add(helice.groupe);
    axeHelice = new THREE.Vector3(1, 0, 0);       // repère du groupe de l'hélice (déjà tourné de `angle`)
  }
  const centreHelice = moyeu.clone().add(new THREE.Vector3(-0.08 * ech, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), angle));

  // ---------------------------------------------------------------- visage LED
  const fp = modele.tete.face || {};
  const tampon = new TamponVisage();
  const texVisage = new THREE.DataTexture(tampon.data, GW, GH, THREE.RGBAFormat, THREE.UnsignedByteType);
  texVisage.magFilter = THREE.NearestFilter;
  texVisage.minFilter = THREE.NearestFilter;
  texVisage.generateMipmaps = false;
  texVisage.flipY = false;
  texVisage.colorSpace = THREE.NoColorSpace;
  texVisage.needsUpdate = true;
  texturesPropres.push(texVisage);
  // LED éteintes : ardoise bleutée plutôt que le sarcelle du jeu (sur la visière noire, il virait au vert foncé)
  const off = [0.05, 0.12, 0.18];
  const uniVisage = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    tFace: { value: null },
    uGrid: { value: new THREE.Vector2(GW, GH) },
    uBright: { value: Number.isFinite(fp.brightness) ? fp.brightness : 1.15 },
    uFill: { value: Number.isFinite(fp.fill) ? fp.fill : 0.82 },
    uRound: { value: Number.isFinite(fp.roundness) ? fp.roundness : 0.14 },
    uGlow: { value: Number.isFinite(fp.glow) ? fp.glow : 0.8 },
    uEdge: { value: Number.isFinite(fp.edgeFade) ? fp.edgeFade : 0.3 },
    uOff: { value: new THREE.Vector3(+off[0] || 0, +off[1] || 0, +off[2] || 0) },
    uAllume: { value: 1 },
    uPlafond: { value: 1.0 },      // composante max avant passage en linéaire (1,0 en HDR : sous le seuil du bloom)
  }]);
  uniVisage.tFace.value = texVisage;               // hors merge : la texture n'est pas clonée
  const matVisage = new THREE.ShaderMaterial({
    uniforms: uniVisage, vertexShader: VISAGE_VERT, fragmentShader: VISAGE_FRAG,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: true,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
    forceSinglePass: true,   // additif : une seule passe donne le même résultat
  });
  matVisage.customProgramCacheKey = () => 'formes-sousmarin-visage-v2';
  matVisage.userData.oeuvre = true;
  aDisposer.push(matVisage);
  const visage = new THREE.Mesh(geoV, matVisage);
  visage.name = 'sousmarin-visage';
  visage.renderOrder = 1;
  groupe.add(visage);

  // ---------------------------------------------------------------- bande hologramme sous les yeux (comme le jeu)
  // Enfant du visage : elle suit sa visibilité. Facultative : sans son fichier ou sans la texture de la coque
  // (qui découpe la vitre), le sous-marin reste tel quel.
  let uniBande = null;
  if (carte) {
    try {
      const rep = await fetch(URL_BANDE);
      if (!rep.ok) throw new Error('HTTP ' + rep.status);
      const b = await rep.json();
      const nB = (b.pos && b.pos.length / 3) | 0;
      if (!nB || b.pos.length % 3 || !b.uv || b.uv.length !== nB * 2 || !b.cel || b.cel.length !== nB * 2 || !b.idx) throw new Error('bande incohérente');
      for (let i = 0; i < b.idx.length; i++) if (!(b.idx[i] >= 0 && b.idx[i] < nB)) throw new Error('index de bande hors limites');
      const geoB = new THREE.BufferGeometry();
      geoB.setAttribute('position', new THREE.BufferAttribute(new Float32Array(b.pos), 3));
      geoB.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(b.uv), 2));
      geoB.setAttribute('aCel', new THREE.BufferAttribute(new Float32Array(b.cel), 2));
      geoB.setIndex(new THREE.BufferAttribute(new Uint16Array(b.idx), 1));
      geoB.applyMatrix4(mPos);
      geoB.computeBoundingSphere();
      uniBande = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
        tVitre: { value: null },
        // couleur que montrent les yeux de base à l'écran dans le jeu (HoloBand.ShownEyeColor, cs:440) : turquoise.
        // Le mint brut des yeux (0,30 / 1 / 0,84), tamisé à 35 %, virait au vert sarcelle sombre.
        uCouleur: { value: new THREE.Vector3(0.52, 1.0, 1.0) },
        uT: { value: 0 },
        uLift: { value: 0 },
        uNiveau: { value: 1 },
        uHaut: { value: Math.round(Number.isFinite(b.hautCel) ? b.hautCel : -2) },
        uBright: { value: uniVisage.uBright.value },
        uGlow: { value: uniVisage.uGlow.value },
        uFill: { value: uniVisage.uFill.value },
        uRound: { value: uniVisage.uRound.value },
        // style « veille » du jeu (cs:392) : 35 % des yeux, demi-halo, pulsation fine et lente, rares éclats
        uDim: { value: 0.35 },
        uHaloPart: { value: 0.5 },
        uVague: { value: 1 },
        uVagueExp: { value: 10 },
        uVagueVit: { value: 1.6 },
        uEclat: { value: 0.6 },
        uEclatPart: { value: 0.03 },
      }]);
      uniBande.tVitre.value = carte;                  // hors merge : la texture n'est pas clonée
      uniBande.uAllume = uniVisage.uAllume;           // mêmes réglages que le visage (le chapitre peut les changer)
      uniBande.uPlafond = uniVisage.uPlafond;
      const matBande = new THREE.ShaderMaterial({
        uniforms: uniBande, vertexShader: BANDE_VERT, fragmentShader: BANDE_FRAG,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: true,
        polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
        forceSinglePass: true,
      });
      matBande.customProgramCacheKey = () => 'formes-sousmarin-bande-v1';
      matBande.userData.oeuvre = true;
      aDisposer.push(geoB, matBande);
      const bande = new THREE.Mesh(geoB, matBande);
      bande.name = 'sousmarin-bande';
      bande.renderOrder = 1;
      bande.raycast = () => {};
      visage.add(bande);
    } catch (e) {
      uniBande = null;
      console.warn('[sousmarin] bande hologramme indisponible :', e);
    }
  }

  // ---------------------------------------------------------------- périscope : faisceau d'analyse
  pivotScan.position.copy(lampe).addScaledVector(dirLampe, rayonLampe * 0.35);
  scan.rotation.y = angle;                         // axe du faisceau = regard de la lentille
  scan.material.uniforms.uTailleHalo.value = rayonLampe * 2.6;
  groupe.add(pivotScan);

  // ---------------------------------------------------------------- humeur et regard (comme SubmarineFace)
  const alea = typeof ctx.aleatoire === 'function' ? ctx.aleatoire(4242) : rng(4242);
  let now = 0;
  let humeur = 'idle', debutHumeur = 0, dureeHumeur = 0;
  const debutReveil = 0;
  let prochainClin = 1.6, debutClin = -9, prochainRegard = 1.2, derniereActivite = 0, prochaineEnvie = 12;
  const regard = { x: 0, y: 0 }, regardCible = { x: 0, y: 0 };
  let pointeur = null, pointeurA = -9;
  const dort = () => humeur === 'sleepy' || humeur === 'sleeping';
  const changer = (m, d) => { humeur = m; debutHumeur = now; dureeHumeur = d ?? DUREES[m] ?? 0; };
  if (yeuxDeBase) changer('idle', 0); else changer('happy', 1.6);

  const ouvertureClin = () => {
    if (now >= prochainClin) { debutClin = now; prochainClin = now + 2.2 + alea() * 3.3; }
    const b = (now - debutClin) / 0.16;
    return b >= 0 && b < 1 ? Math.abs(b * 2 - 1) : 1;
  };
  const ouvertureReveil = () => clamp((now - debutReveil - 0.15) / 0.6, 0.1, 1);

  function dessinerVisage() {
    tampon.vider();
    const lx = Math.round(regard.x * 2), ly = Math.round(regard.y * 1.5);
    const mt = now - debutHumeur;
    const ronds = (h, sx, sy, c) => {
      const haut = EYE_ROW - Math.floor(h / 2) + sy;
      tampon.arrondi(LEFT + sx, haut, EYE_W, h, c);
      tampon.arrondi(RIGHT + sx, haut, EYE_W, h, c);
    };
    switch (humeur) {
      case 'idle': ronds(Math.max(1, Math.round(EYE_H * Math.min(ouvertureClin(), ouvertureReveil()))), lx, ly, COL.eye); break;
      case 'happy': {
        const b = Math.floor(mt * 7) % 2, haut = EYE_ROW - 2 + ly - b;
        tampon.motif(MOTIFS.happy, LEFT + lx, haut, COL.happy); tampon.motif(MOTIFS.happy, RIGHT + lx, haut, COL.happy); break;
      }
      case 'wink':
        tampon.arrondi(LEFT + lx, EYE_ROW - EYE_H / 2 + ly, EYE_W, EYE_H, COL.eye);
        tampon.motif(MOTIFS.happy, RIGHT + lx, EYE_ROW - 2 + ly, COL.happy); break;
      case 'surprised':
        ronds(EYE_H + 2, 0, 0, COL.eye);
        tampon.motif(MOTIFS.exclaim, (GW - 3) >> 1, 3, COL.alert, 0.9 + 0.1 * Math.sin(now * 30)); break;
      case 'sleepy': {
        const u = clamp(mt / DUREES.sleepy, 0, 1);
        const h = Math.max(1, Math.round(EYE_H * (1 - clamp(u * 1.4, 0, 1))));
        const c = COL.eye.map((x, i) => lerp(x, COL.sleep[i], u));
        const bas = EYE_ROW + EYE_H / 2;
        tampon.arrondi(LEFT, bas - h, EYE_W, h, c); tampon.arrondi(RIGHT, bas - h, EYE_W, h, c); break;
      }
      case 'sleeping': {
        const haut = EYE_ROW + 2 + (Math.sin(mt * 2.6) > 0.2 ? 1 : 0);
        tampon.motif(MOTIFS.closed, LEFT, haut, COL.sleep); tampon.motif(MOTIFS.closed, RIGHT, haut, COL.sleep);
        const cyc = mt % 3.4, fondu = cyc > 2.8 ? clamp((3.4 - cyc) / 0.6, 0, 1) : 1;
        if (cyc > 0.5) tampon.motif(MOTIFS.smallZ, 15, 5, COL.sleep, fondu);
        if (cyc > 1.3) tampon.motif(MOTIFS.bigZ, 19, 0, COL.sleep, fondu);
        break;
      }
      case 'love': {
        const cp = Math.floor(mt * 5) % 2 === 0 ? MOTIFS.heartBig : MOTIFS.heartSmall;
        const haut = EYE_ROW - (cp.length >> 1);
        tampon.motif(cp, LEFT, haut, COL.love); tampon.motif(cp, RIGHT, haut, COL.love); break;
      }
      case 'focus':
        tampon.biseaute(LEFT, EYE_ROW - EYE_H / 2, false, COL.focus);
        tampon.biseaute(RIGHT, EYE_ROW - EYE_H / 2, true, COL.focus); break;
      case 'dizzy': {
        const w = Math.floor(mt * 12) % 2, haut = EYE_ROW - 4;
        tampon.motif(MOTIFS.x, LEFT, haut + w, COL.eye); tampon.motif(MOTIFS.x, RIGHT, haut + 1 - w, COL.eye); break;
      }
      default: break;
    }
  }

  // envoi au GPU seulement si la grille a changé
  const precedent = new Uint8Array(tampon.data.length);
  function envoyerSiChange() {
    const d = tampon.data;
    for (let i = 0; i < d.length; i++) {
      if (d[i] !== precedent[i]) { precedent.set(d); texVisage.needsUpdate = true; return; }
    }
  }

  function majHumeur() {
    if (humeur !== 'idle' && humeur !== 'sleeping' && dureeHumeur > 0 && now - debutHumeur >= dureeHumeur) {
      if (humeur === 'sleepy') changer('sleeping', 0);
      else if (!yeuxDeBase && (humeur === 'surprised' || humeur === 'love' || humeur === 'dizzy')) changer('happy');
      else changer('idle', 0);
    }
    if (yeuxDeBase) return;                       // ni sommeil ni humeur spontanée : les yeux ronds du jeu
    if (humeur === 'idle' && now - derniereActivite > 25) changer('sleepy');
    if (humeur === 'idle' && now > prochaineEnvie) { prochaineEnvie = now + 10 + alea() * 8; changer(alea() < 0.55 ? 'happy' : 'wink'); }
  }
  const activite = () => { derniereActivite = now; if (dort()) changer('surprised'); };

  // ---------------------------------------------------------------- API
  function setHumeur(nom, duree) {
    if (!HUMEURS.includes(nom)) { console.warn('[sousmarin] humeur inconnue :', nom); return; }
    derniereActivite = now;
    changer(nom, duree);
  }
  function regarder(ndcX, ndcY) {
    if (!Number.isFinite(ndcX) || !Number.isFinite(ndcY)) return;
    if (!pointeur || Math.abs(pointeur.x - ndcX) + Math.abs(pointeur.y - ndcY) > 0.002) { pointeurA = now; activite(); }
    pointeur = { x: ndcX, y: ndcY };
  }
  function setScan(x) { scanCible = clamp(+x || 0, 0, 1); }
  function setHelice(x) { heliceCible = clamp(+x || 0, 0, 1); }
  const _dir = new THREE.Vector3();
  function directionFaisceau(out = new THREE.Vector3()) {
    pivotScan.updateMatrix();
    scan.updateMatrix();
    return out.set(1, 0, 0).applyQuaternion(scan.quaternion).applyQuaternion(pivotScan.quaternion).normalize();
  }
  function pointFaisceau(d, out = new THREE.Vector3()) {
    directionFaisceau(_dir);
    return out.copy(pivotScan.position).addScaledVector(_dir, Number.isFinite(d) ? d : 3);
  }

  // balayage d'analyse en huit (Lissajous) : lacet ±26° sur 6,5 s autour d'un centre réglable (setCentreScan :
  // le chapitre l'écarte de la caméra pour que le faisceau ne barre jamais la coque) et tangage −8° à −27°
  // deux fois plus vite. Vu de profil (caméra à hauteur du sous-marin), le lacet seul se lisait à peine :
  // le tangage fait monter et descendre le faisceau à l'écran, la traînée montre la surface balayée.
  let tScan = 0, centreScan = 0, centreCible = 0;
  const AMPL_SCAN = 0.45, TANGAGE_SCAN = -0.31, AMPL_TANGAGE = 0.16, TRAINEE_SCAN = 1.0;
  const _qScan = new THREE.Quaternion(), _qPrec = new THREE.Quaternion(), _ePrec = new THREE.Euler(0, 0, 0, 'YZX');
  function setCentreScan(a) { centreCible = clamp(Number.isFinite(+a) ? +a : 0, -1.2, 1.2); }
  function poseScan(ph, e) { return e.set(0, centreScan + AMPL_SCAN * Math.sin(ph), TANGAGE_SCAN + AMPL_TANGAGE * Math.sin(ph * 2 + 1.1), 'YZX'); }
  function majScan(dt) {
    scanNiveau += (scanCible - scanNiveau) * (1 - Math.exp(-dt * 5));
    if (Math.abs(scanCible - scanNiveau) < 1e-3) scanNiveau = scanCible;
    centreScan += (centreCible - centreScan) * (1 - Math.exp(-dt * 2.5));
    const cadence = 0.4 + 0.6 * scanNiveau;
    tScan += dt * cadence;
    const ph = (tScan / 6.5) * Math.PI * 2;
    poseScan(ph, pivotScan.rotation);
    const u = scan.material.uniforms;
    u.uIntensite.value = 1.15 * scanNiveau * (0.96 + 0.04 * Math.sin(now * 19.0) * Math.sin(now * 6.1));
    u.uVeille.value = 0.18 + 0.06 * Math.sin(now * 2.2);   // la lampe reste en veille, rouge sourd
    porteeScan += (porteeCible - porteeScan) * (1 - Math.exp(-dt * 4));
    if (Math.abs(porteeCible - porteeScan) < 1e-3 || !(dt > 0)) porteeScan = porteeCible;
    u.uDeploie.value = (0.15 + 0.85 * Math.min(1, scanNiveau * 1.25)) * porteeScan;   // le faisceau se déploie
    // traînée : direction du faisceau TRAINEE_SCAN s plus tôt, exprimée dans le repère actuel du faisceau
    _qPrec.setFromEuler(poseScan(((tScan - TRAINEE_SCAN * cadence) / 6.5) * Math.PI * 2, _ePrec)).multiply(scan.quaternion);
    _qScan.copy(pivotScan.quaternion).multiply(scan.quaternion).invert();
    u.uDirPrec.value.set(1, 0, 0).applyQuaternion(_qPrec).applyQuaternion(_qScan);
    scan.visible = true;                                                   // le halo de veille reste visible
    uniLook.uSmLampeForce.value = 0.25 + 0.75 * scanNiveau;
  }

  // bande : le haut suit le regard (une rangée de plus quand il monte), elle baisse pendant un clignement et
  // s'éteint quand le sous-marin s'endort (comme SubmarineFace.BandOpen dans le jeu)
  let liftBande = 0, niveauBande = 1;
  function majBande(dt) {
    if (!uniBande) return;
    uniBande.uT.value = now;
    liftBande += clamp(-regard.y - liftBande, -5 * dt, 5 * dt);
    uniBande.uLift.value = clamp(liftBande, -1, 1);
    let cible = 1;
    if (humeur === 'sleeping') cible = 0;
    else if (humeur === 'sleepy') cible = 1 - clamp((now - debutHumeur) / DUREES.sleepy * 1.4, 0, 1);
    else if (humeur === 'idle') {
      const b = (now - debutClin) / 0.16;
      if (b >= 0 && b < 1) cible = 0.3;
    }
    niveauBande += (cible - niveauBande) * (1 - Math.exp(-dt * 18));
    uniBande.uNiveau.value = niveauBande;
  }

  // hélice : comme SubmarinePropeller dans le menu du jeu. Régime lent (0,33 tour/s, relevé par setHelice) ; après
  // 1 à 3 s, un élan la lance d'un coup (75 à 100 % de 3 tours/s, 0,3 à 1 s) puis elle revient en roue libre ;
  // un élan sur trois est un turbo (2 à 4 s, régime qui tremble). Mouvement réduit : le régime lent seul.
  const sansElans = !!ctx.reduit;
  // attente armée d'emblée, comme le Start du jeu : premier élan 0,5 à 2 s après l'arrivée
  const hel = { vitesse: toursLent, cible: 0, elan: false, turbo: false, minuterie: 0.5 + alea() * 1.5, attente: true, tremble: 0 };
  const _qHelice = new THREE.Quaternion();
  function lancerHelice(turbo, plancher) {
    hel.turbo = turbo; hel.elan = true; hel.attente = false;
    if (turbo) { hel.cible = TOURS_TURBO * (0.95 + alea() * 0.08); hel.minuterie = 0.7 + 2 + alea() * 2; hel.tremble = 0.5 + alea() * 0.5; }
    // régime relevé (nage rapide) : l'élan vise toujours au-dessus du plancher, sinon il ralentirait l'hélice
    else { hel.cible = Math.max(toursMax * (0.75 + alea() * 0.25), plancher + 0.4 + alea() * 0.6); hel.minuterie = 0.3 + 0.3 + alea() * 0.7; }
  }
  function majHelice(dt) {
    heliceRegime += (heliceCible - heliceRegime) * (1 - Math.exp(-dt * 2.5));
    const plancher = toursLent + heliceRegime * (toursMax - toursLent);
    hel.minuterie -= dt;
    if (!hel.elan) {
      // roue libre vers le régime lent (freinage proportionnel à l'écart + petit frottement), ou reprise douce
      if (hel.vitesse > plancher) hel.vitesse = Math.max(plancher, hel.vitesse - ((hel.vitesse - plancher) / 1.6 + 0.08) * dt);
      else hel.vitesse += (plancher - hel.vitesse) * (1 - Math.exp(-dt / 0.8));
      if (hel.vitesse <= plancher + 0.3) {
        if (!hel.attente) { hel.attente = true; hel.minuterie = 1 + alea() * 2; }
        else if (!sansElans && hel.minuterie <= 0) lancerHelice(alea() < 0.33, plancher);
      }
    } else {
      hel.vitesse += (hel.cible - hel.vitesse) * (1 - Math.exp(-dt / (hel.turbo ? 0.35 : 0.15)));
      if (hel.turbo && (hel.tremble -= dt) <= 0) { hel.cible = TOURS_TURBO * (0.9 + alea() * 0.14); hel.tremble = 0.5 + alea() * 0.5; }
      if (hel.minuterie <= 0) { hel.elan = false; hel.attente = false; }
    }
    // repère main droite (z inversé à l'export) : le sens du jeu devient un angle négatif autour de l'axe exporté
    angleHelice = (angleHelice + hel.vitesse * Math.PI * 2 * dt) % (Math.PI * 2);
    helice.rotor.quaternion.copy(_qHelice.setFromAxisAngle(axeHelice, -angleHelice));
  }

  const vEcran = new THREE.Vector3();
  function update(t, dt) {
    dt = clamp(Number.isFinite(dt) ? dt : 0.016, 0, 0.1);
    now += dt;
    // regard : le pointeur (relatif à la position du sous-marin à l'écran), sinon un coup d'œil au hasard
    if (pointeur && now - pointeurA < 3) {
      let sx = 0, sy = 0;
      if (ctx.camera && ctx.camera.isCamera) {
        vEcran.setFromMatrixPosition(groupe.matrixWorld).project(ctx.camera);
        if (Number.isFinite(vEcran.x) && vEcran.z < 1) { sx = vEcran.x; sy = vEcran.y; }
      }
      regardCible.x = clamp(-(pointeur.x - sx) * 1.5, -1, 1);
      regardCible.y = clamp(-(pointeur.y - sy) * 1.5, -1, 1);
    } else if (now > prochainRegard) {
      prochainRegard = now + 1.3 + alea() * 2.3;
      regardCible.x = alea() < 0.4 ? 0 : (alea() * 2 - 1);
      regardCible.y = (alea() * 2 - 1) * 0.5;
    }
    regard.x += clamp(regardCible.x - regard.x, -9 * dt, 9 * dt);
    regard.y += clamp(regardCible.y - regard.y, -9 * dt, 9 * dt);
    majHumeur();
    dessinerVisage();
    envoyerSiChange();
    majBande(dt);
    // éclair : le dessus de la coque s'illumine
    uniLook.uSmFlash.value = clamp((U.uFlash && U.uFlash.value) || 0, 0, 1);
    majScan(dt);
    majHelice(dt);
  }

  function dispose() {
    for (const o of aDisposer) { try { o.dispose(); } catch (e) { /* déjà libéré */ } }
    for (const t of texturesPropres) { try { t.dispose(); } catch (e) { /* déjà libérée */ } }
    groupe.clear();
  }

  dessinerVisage();
  envoyerSiChange();
  majScan(0);
  return {
    groupe, coque, visage, nez, sommet, lampe: lampe.clone(), helice: centreHelice, phare: scan, scan,
    setHumeur, humeur: () => humeur, regarder, setPhare: setScan, setScan, setHelice, setCentreScan, setPorteeScan,
    pointFaisceau, directionFaisceau, update, dispose, repli: false,
  };

  // ---------------------------------------------------------------- repli : plan avec le rendu du sous-marin
  async function repli() {
    let coque = new THREE.Object3D();
    try {
      const r = await chargerTexture(ctx, URL_PNG);
      const tex = r.tex;
      tex.colorSpace = THREE.SRGBColorSpace;
      if (r.propre) texturesPropres.push(tex);
      const img = tex.image || {};
      const ratio = img.width && img.height ? img.height / img.width : 0.6;
      const geo = new THREE.PlaneGeometry(longueur * 1.15, longueur * 1.15 * ratio);
      const mat = new THREE.MeshStandardMaterial({
        map: tex, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.6, metalness: 0, envMapIntensity: 0.3,
      });
      mat.userData.oeuvre = true;
      aDisposer.push(geo, mat);
      coque = new THREE.Mesh(geo, mat);
      coque.name = 'sousmarin-repli';
    } catch (e) {
      console.warn('[sousmarin] image de repli indisponible :', e);
    }
    groupe.add(coque);
    const nezR = new THREE.Vector3(longueur * 0.5, 0, 0);
    const lampeR = new THREE.Vector3(0.05 * longueur, longueur * 0.42, 0);
    pivotScan.position.copy(lampeR);
    scan.material.uniforms.uTailleHalo.value = 0.06 * longueur;
    groupe.add(pivotScan);
    let nowR = 0, tR = 0;
    const dirR = new THREE.Vector3();
    const _qR = new THREE.Quaternion(), _qRP = new THREE.Quaternion(), _eRP = new THREE.Euler(0, 0, 0, 'YZX');
    const poseR = (ph, e) => e.set(0, 0.6 * Math.sin(ph), -0.31 + 0.16 * Math.sin(ph * 2 + 1.1), 'YZX');
    const directionR = (out = new THREE.Vector3()) => {
      pivotScan.updateMatrix();
      return out.set(1, 0, 0).applyQuaternion(pivotScan.quaternion).normalize();
    };
    return {
      groupe, coque, visage: new THREE.Object3D(), nez: nezR, sommet: new THREE.Vector3(0, longueur * 0.45, 0),
      lampe: lampeR.clone(), helice: new THREE.Vector3(-longueur * 0.5, 0, 0), phare: scan, scan,
      setHumeur() {}, humeur: () => 'idle', regarder() {},
      setPhare(x) { scanCible = clamp(+x || 0, 0, 1); },
      setScan(x) { scanCible = clamp(+x || 0, 0, 1); },
      setHelice() {},
      setCentreScan() {},
      setPorteeScan,
      directionFaisceau: directionR,
      pointFaisceau(d, out = new THREE.Vector3()) { directionR(dirR); return out.copy(pivotScan.position).addScaledVector(dirR, Number.isFinite(d) ? d : 3); },
      update(t, dt) {
        dt = clamp(Number.isFinite(dt) ? dt : 0.016, 0, 0.1);
        nowR += dt;
        scanNiveau += (scanCible - scanNiveau) * (1 - Math.exp(-dt * 5));
        tR += dt;
        const ph = (tR / 6.5) * Math.PI * 2;
        poseR(ph, pivotScan.rotation);
        const u = scan.material.uniforms;
        u.uIntensite.value = 1.15 * scanNiveau;
        u.uVeille.value = 0.18;
        porteeScan = porteeCible;
        u.uDeploie.value = (0.15 + 0.85 * Math.min(1, scanNiveau * 1.25)) * porteeScan;
        _qRP.setFromEuler(poseR(((tR - 1.0) / 6.5) * Math.PI * 2, _eRP));
        u.uDirPrec.value.set(1, 0, 0).applyQuaternion(_qRP).applyQuaternion(_qR.copy(pivotScan.quaternion).invert());
      },
      dispose() {
        for (const o of aDisposer) { try { o.dispose(); } catch (e) { /* déjà libéré */ } }
        for (const t of texturesPropres) { try { t.dispose(); } catch (e) { /* déjà libérée */ } }
        groupe.clear();
      },
      repli: true,
    };
  }
}

export default { charger };
