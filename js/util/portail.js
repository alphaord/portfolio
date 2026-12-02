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
//  - champ : plan 3,60 × 5,09 (rapport A, 1:√2), ShaderMaterial « portail-vue-v1 » OPAQUE (un seul programme
//    pour tous les seuils, réglages par uniforms) ;
//  - ombre douce : empreinte 4,2 × 1,1, k 0,16, en (x, ·, z + 0,3), si `ombres` est fourni.
// Survol (setSurvol) : le groupe avance de 0,30 m vers +z (λ 10), uSurvol → 1 (λ 12), k de l'ombre −0,04,
// échelle du corps (cadre + filet + champ) 1,03. Le chapitre enregistre lui-même groupe auprès de ctx.interactif.
// Proximité : uProximite = 1 − smoothstep(2, 7, distance caméra ↔ centre) ; de près le champ est un aplat exact
// de l'accent, la couleur du masque de traversée (§3) : aucune couture à la bascule.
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

// ---------------------------------------------------------------- dimensions (m)
const CADRE = { l: 3.96, h: 5.45, r: 0.16, trouL: 3.60, trouH: 5.09, trouR: 0.08, profondeur: 0.36, biseau: 0.02 };
const FILET = { epaisseur: 0.025, z: 0.17 };
const OMBRE = { rx: 4.2, rz: 1.1, k: 0.16, kSurvol: 0.04, dz: 0.3 };
const SURVOL = { avance: 0.30, echelle: 0.03, lambda: 10, lambdaChamp: 12 };

// uMonde : 0 code, 1 depthblitz, 2 video, 3 design, 4 contact, 5 hub
const MODES = { code: 0, depthblitz: 1, video: 2, design: 3, contact: 4, hub: 5 };

// ---------------------------------------------------------------- shader « portail-vue-v1 » (§2.4)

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

vec3 motif() {
	float A = mix( 1.0, 1.1, clamp( uSurvol, 0.0, 1.0 ) );   // motif α × 1,1 au survol
	float t = uTemps + uPhase;                                // animation × 2 au survol (uPhase)
	vec3 col = uAccent;

	if ( uMonde == 0 ) {
		// Code : grille blanche (d 1,5 ; 0,25 m à α 0,25, 1 m à α 0,55), trois barres « de code » (d 0,5)
		vec2 qg = couche( 1.5 );
		float pg = taillePx( qg );
		col = mix( col, uSecond, clamp( grille( qg, 0.25, 1.0, pg ) * 0.25 * A, 0.0, 1.0 ) );
		col = mix( col, uSecond, clamp( grille( qg, 1.0, 1.6, pg ) * 0.55 * A, 0.0, 1.0 ) );
		vec2 qb = couche( 0.5 );
		float pb = taillePx( qb );
		float sb = sdBoite( qb - vec2( -0.30, 0.50 ), vec2( 0.90, 0.06 ) );
		sb = min( sb, sdBoite( qb - vec2( -0.30, 0.20 ), vec2( 0.60, 0.06 ) ) );
		sb = min( sb, sdBoite( qb - vec2( -0.10, -0.10 ), vec2( 1.10, 0.06 ) ) );
		col = mix( col, uSecond, clamp( plein( sb, pb ) * 0.9 * A, 0.0, 1.0 ) );
	} else if ( uMonde == 1 ) {
		// Depth Blitz : dégradé #7FD8FF (haut) → accent bleu clair #62C9F5 (bas), disque jaune (d 2,0), 14 points qui montent (d 1,0)
		float g = clamp( vPos.y / ( 2.0 * DEMI.y ) + 0.5, 0.0, 1.0 );
		col = mix( uAccent, lin( vec3( 0.49804, 0.84706, 1.0 ) ), g );
		vec2 qd = couche( 2.0 );
		float pd = taillePx( qd );
		float yd = 0.3 + 0.08 * sin( 6.2831853 * t / 5.0 );
		col = mix( col, uSecond, plein( length( qd - vec2( 0.0, yd ) ) - 0.42, pd ) );
		vec2 qp = couche( 1.0 );
		float pp = taillePx( qp );
		float sp = 1e3;
		for ( int i = 0; i < 14; i ++ ) {
			float fi = float( i );
			float x = ( hash11( fi + 1.0 ) * 2.0 - 1.0 ) * 2.1;
			float v = 0.10 + 0.16 * hash11( fi + 21.0 );
			float r = 0.03 + 0.03 * hash11( fi + 41.0 );
			float y = mod( hash11( fi + 61.0 ) * 6.4 + t * v, 6.4 ) - 3.2;
			sp = min( sp, length( qp - vec2( x, y ) ) - r );
		}
		col = mix( col, vec3( 1.0 ), clamp( plein( sp, pp ) * 0.8 * A, 0.0, 1.0 ) );
	} else if ( uMonde == 2 ) {
		// Vidéo : trois pistes (d 1,0 ; y 0,6 / 0 / −0,6 ; 0,32 m), clips blancs α 0,9 séparés de 0,08 m,
		// tête de lecture blanche de 0,03 m qui balaie −1,8 → 1,8 en 7 s
		vec2 qv = couche( 1.0 );
		float pv = taillePx( qv );
		float sc = 1e3;
		for ( int j = 0; j < 3; j ++ ) {
			float fj = float( j );
			float yc = 0.6 - 0.6 * fj;
			float x0 = -3.0 + 0.5 * hash11( fj * 7.0 + 3.0 );
			for ( int k = 0; k < 10; k ++ ) {
				float L = 0.35 + 0.95 * hash11( fj * 31.0 + float( k ) * 1.7 + 5.0 );
				float lc = max( L - 0.08, 0.05 );
				sc = min( sc, sdBoite( qv - vec2( x0 + 0.5 * lc, yc ), vec2( 0.5 * lc, 0.16 ) ) );
				x0 += L;
			}
		}
		col = mix( col, uSecond, clamp( plein( sc, pv ) * 0.9 * A, 0.0, 1.0 ) );
		float xt = -1.8 + 3.6 * fract( t / 7.0 );
		float st = sdBoite( qv - vec2( xt, 0.0 ), vec2( 0.015, 0.95 ) );
		col = mix( col, uSecond, clamp( plein( st, pv ) * A, 0.0, 1.0 ) );
	} else if ( uMonde == 3 ) {
		// Design : courbe de Bézier blanche (d 0,8 ; 0,035 m ; polyligne de 24 segments), poignées (0,012 m),
		// quatre carrés de 0,12 m sur P0..P3
		vec2 q = couche( 0.8 );
		float pq = taillePx( q );
		vec2 P0 = vec2( -1.4, -1.2 );
		vec2 P1 = vec2( -1.4, 0.8 );
		vec2 P2 = vec2( 1.4, -0.8 );
		vec2 P3 = vec2( 1.4, 1.2 );
		float dc = 1e3;
		vec2 a = P0;
		for ( int i = 1; i <= 24; i ++ ) {
			float s = float( i ) / 24.0;
			float u = 1.0 - s;
			vec2 b = u * u * u * P0 + 3.0 * u * u * s * P1 + 3.0 * u * s * s * P2 + s * s * s * P3;
			dc = min( dc, sdSegment( q, a, b ) );
			a = b;
		}
		float dp = min( sdSegment( q, P0, P1 ), sdSegment( q, P3, P2 ) );
		float sk = min( min( sdBoite( q - P0, vec2( 0.06 ) ), sdBoite( q - P1, vec2( 0.06 ) ) ),
			min( sdBoite( q - P2, vec2( 0.06 ) ), sdBoite( q - P3, vec2( 0.06 ) ) ) );
		col = mix( col, uSecond, clamp( trace( dp, 0.006, pq ) * 0.85 * A, 0.0, 1.0 ) );
		col = mix( col, uSecond, clamp( trace( dc, 0.0175, pq ) * A, 0.0, 1.0 ) );
		col = mix( col, uSecond, clamp( plein( sk, pq ) * A, 0.0, 1.0 ) );
	} else if ( uMonde == 4 ) {
		// Contact : aplat de l'accent (porte sombre #12151C depuis le test navigateur), filet du second (jaune #FFD60A ; 1,5 px) à 0,15 m du bord
		// OMEGA (sombre) : α 0,35 → 0,8 : le second n'est plus l'encre mais le jaune, peu contrasté sur le blanc
		float p0 = taillePx( vPos );
		float dr = abs( sdBoite( vPos, DEMI - vec2( 0.15 ) ) );
		col = mix( col, uSecond, clamp( trace( dr, 0.75 * p0, p0 ) * 0.8 * A, 0.0, 1.0 ) );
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

  // 3. champ « portail-vue-v1 » (opaque)
  const geoChamp = new THREE.PlaneGeometry(CADRE.trouL, CADRE.trouH);
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    uMonde: { value: MODES[id] },
    uAccent: { value: new THREE.Color(M.accent) },       // couleurs de scène (linéaires) posées par .set(hex)
    uSecond: { value: new THREE.Color(M.second) },
    uSurvol: { value: 0 },
    uProximite: { value: 0 },
    uPhase: { value: 0 },
  }]);
  uniforms.uTemps = (ctx && ctx.U && ctx.U.uTemps && 'value' in ctx.U.uTemps) ? ctx.U.uTemps : U.uTemps;   // par référence
  const matChamp = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VUE_VS,
    fragmentShader: VUE_FS,
    fog: true,
  });
  matChamp.name = 'portail-vue-v1';
  matChamp.customProgramCacheKey = () => 'portail-vue-v1';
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
      uniforms.uProximite.value = 1 - smoothstep(2.0, 7.0, _cam.distanceTo(_c));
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
    if (matsPropres) matsPropres.dispose();
    groupe.clear();
  }

  return { groupe, champ, accent: M.accent, setSurvol, update, donnees, dispose };
}
