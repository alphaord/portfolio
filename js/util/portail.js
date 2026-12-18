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
//  - champ : plan 3,60 × 5,09 (rapport A, 1:√2), ShaderMaterial « portail-vue-v3 » OPAQUE (un seul programme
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

// ---------------------------------------------------------------- shader « portail-vue-v3 » (§2.4 ; OMEGA (04/12) : illustrations)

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

vec3 motif() {
	float A = mix( 1.0, 1.1, clamp( uSurvol, 0.0, 1.0 ) );   // motif α × 1,1 au survol
	float t = uTemps + uPhase;                                // animation × 2 au survol (uPhase)
	float gy = clamp( vPos.y / ( 2.0 * DEMI.y ) + 0.5, 0.0, 1.0 );   // 0 en bas de la feuille, 1 en haut
	vec3 col = uAccent;

	if ( uMonde <= 4 ) {
		// OMEGA (18/12, demande de Paul) : fond uni de la couleur du monde (dégradé doux) et UN grand symbole qui flotte
		// (d 0,3) devant son ombre (d 0,8). Rien d'autre : on comprend au premier coup d'œil.
		vec3 haut, bas;
		if ( uMonde == 0 ) { haut = vec3( 0.506, 0.549, 1.0 ); bas = vec3( 0.267, 0.314, 0.878 ); }
		else if ( uMonde == 1 ) { haut = vec3( 0.545, 0.878, 1.0 ); bas = vec3( 0.094, 0.541, 0.867 ); }
		else if ( uMonde == 2 ) { haut = vec3( 1.0, 0.271, 0.231 ); bas = vec3( 0.690, 0.063, 0.106 ); }
		else if ( uMonde == 3 ) { haut = vec3( 1.0, 0.404, 0.702 ); bas = vec3( 0.702, 0.122, 0.459 ); }
		else { haut = vec3( 0.149, 0.173, 0.231 ); bas = vec3( 0.047, 0.059, 0.086 ); }
		col = mix( lin( bas ), lin( haut ), smoothstep( 0.0, 1.0, gy ) );
		vec2 qh = couche( 1.2 ) / vec2( 1.5, 1.5 );
		col = mix( col, vec3( 1.0 ), ( uMonde == 4 ? 0.06 : 0.16 ) * exp( - dot( qh, qh ) ) );
		float zoom = 1.0 + 0.07 * clamp( uSurvol, 0.0, 1.0 );
		vec2 flotte = vec2( 0.0, 0.045 * sin( t * 1.1 ) );
		col = poser( col, lire( uC0, couche( uProf.x ) / zoom, uEch.x ), 1.0 );
		vec4 c1 = lire( uC1, ( couche( uProf.y ) - flotte ) / zoom, uEch.y );
		c1.rgb *= 1.22;                                            // le rendu ternit un peu : couleurs franches
		col = poser( col, c1, 1.0 );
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

  // 3. champ « portail-vue-v3 » (opaque)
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
  matChamp.name = 'portail-vue-v3';
  matChamp.customProgramCacheKey = () => 'portail-vue-v3';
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
