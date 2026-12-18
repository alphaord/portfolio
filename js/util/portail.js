// js/util/portail.js — La porte d'un monde : une AFFICHE tendue dans un cadre (OMEGA, 18/12/2026, demande de Paul :
// « des affiches un peu réalistes qui bougent un peu, tendues »). Utilisée par l'accueil et à la sortie de chaque monde.
// Les noms de maillage (seuil-cadre, seuil-filet, seuil-champ) sont un contrat : le hub réassigne ses matériaux par nom.
//
// Origine du groupe = centre de l'ouverture ; la porte regarde +z (on la traverse vers −z).
//  - cadre : rectangle arrondi 3,96 × 5,45 (r 0,16) percé de 3,60 × 5,09, extrudé sur 0,36 m ;
//  - filet : quatre barres fines le long de l'ouverture, à z = +0,17 ;
//  - champ : le fond de la boîte (sombre, teinte du monde), qui reçoit l'ombre de l'affiche et dessine les cordes ;
//  - affiche : toile 3,30 × 4,667 (1:√2) maillée, tenue par dix œillets : ses bords se creusent entre deux œillets, elle
//    ondule doucement (tension : rien ne bouge aux œillets), et la lumière glisse sur ses plis ; image : util/affiches.js ;
//  - ombre douce au sol, si `ombres` est fourni.
// Survol (setSurvol) : la porte avance de 0,30 m vers +z (λ 10), la toile prend un peu plus le vent, k de l'ombre −0,04.
// Proximité : uProximite = 1 − smoothstep(2, 4,5, distance caméra ↔ centre) ; de près, fond et toile deviennent un aplat
// exact de l'accent, la couleur du masque de traversée : aucune couture à la bascule.
// Mouvement réduit : la toile est posée (plis fixes).

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, damp, smoothstep } from './anim.js';
import { MONDES, creerMateriaux } from './studio.js';
import { prendreAffiche, rendreAffiche } from './affiches.js';

// ---------------------------------------------------------------- dimensions (m)
const CADRE = { l: 3.96, h: 5.45, r: 0.16, trouL: 3.60, trouH: 5.09, trouR: 0.08, profondeur: 0.36, biseau: 0.02 };
const FILET = { epaisseur: 0.025, z: 0.17 };
const OMBRE = { rx: 4.2, rz: 1.1, k: 0.16, kSurvol: 0.04, dz: 0.3 };
const SURVOL = { avance: 0.30, echelle: 0.03, lambda: 10, lambdaChamp: 12 };

// uMonde : 0 code, 1 depthblitz, 2 video, 3 design, 4 contact, 5 hub
const MODES = { code: 0, depthblitz: 1, video: 2, design: 3, contact: 4, hub: 5 };

// ---------------------------------------------------------------- shaders

// La toile : hauteur( p ) donne le relief (m) au point p de l'affiche, nul aux œillets.
const TOILE = /* glsl */`
uniform float uVent;       // force du vent : 0,35 (mouvement réduit) à 1, plus au survol
uniform float uPhase;      // temps propre à cette porte (s)
const vec2 DEMI = vec2( 1.65, 2.3335 );
// arcs entre œillets : 0 à chaque œillet, 1 entre deux (trois œillets en haut et en bas, quatre de chaque côté)
float arcsH( float x ) { return abs( sin( 3.14159265 * x / ( DEMI.x * 0.94 ) ) ); }
float arcsV( float y ) { return abs( sin( 4.71238898 * y / ( DEMI.y * 0.955 ) + 1.57079633 ) ); }
float tension( vec2 p ) {
	vec2 q = clamp( abs( p ) / DEMI, 0.0, 1.0 );
	float arc = q.x > q.y ? arcsV( p.y ) : arcsH( p.x );
	return mix( 0.30 * arc, 1.0, smoothstep( 0.0, 0.42, 1.0 - max( q.x, q.y ) ) );
}
float hauteur( vec2 p ) {
	float t = uPhase;
	float rafale = 0.62 + 0.38 * sin( t * 0.43 + p.y * 0.35 );
	float vagues = 0.60 * sin( 1.75 * p.x + 1.15 * p.y - 1.45 * t ) + 0.34 * sin( - 1.2 * p.x + 2.3 * p.y - 2.05 * t + 1.7 )
		+ 0.16 * sin( 3.7 * p.x + 1.1 * p.y - 2.9 * t + 4.0 );
	// plis de tension : ils partent des coins et s'éteignent vers le milieu
	vec2 c = DEMI * vec2( 0.94, 0.955 ) - abs( p );
	float r = length( c );
	float plis = sin( atan( c.y, c.x ) * 11.0 ) * exp( - 1.25 * r ) * smoothstep( 0.04, 0.32, r );
	return tension( p ) * ( 0.030 + ( 0.030 + 0.044 * uVent ) * rafale * vagues ) + 0.019 * plis;
}
`;

const VUE_VS = /* glsl */`
#include <common>
#include <fog_pars_vertex>
varying vec2 vPos;
#ifdef AFFICHE
${TOILE}
#endif
void main() {
	vec3 pos = position;
	vPos = pos.xy;
	#ifdef AFFICHE
		// bords creusés entre les œillets, puis relief de la toile
		vec2 q = abs( position.xy ) / DEMI;
		pos.y -= sign( position.y ) * 0.050 * arcsH( position.x ) * pow( q.y, 5.0 );
		pos.x -= sign( position.x ) * 0.050 * arcsV( position.y ) * pow( q.x, 4.0 );
		pos.z += hauteur( position.xy );
	#endif
	vec4 mvPosition = modelViewMatrix * vec4( pos, 1.0 );
	gl_Position = projectionMatrix * mvPosition;
	#include <fog_vertex>
}
`;

const VUE_FS = /* glsl */`
#include <common>
#include <fog_pars_fragment>
uniform vec3 uAccent;
uniform vec3 uHaut;        // dégradé du monde : fond de la boîte, et affiche tant que l'image n'est pas là
uniform vec3 uBas;
uniform float uSurvol;
uniform float uProximite;
varying vec2 vPos;

float sdSegment( vec2 p, vec2 a, vec2 b ) {
	vec2 pa = p - a;
	vec2 ba = b - a;
	return length( pa - ba * clamp( dot( pa, ba ) / dot( ba, ba ), 0.0, 1.0 ) );
}

#ifdef AFFICHE
${TOILE}
uniform sampler2D uImage;
uniform float uPret;
vec3 motif() {
	float px = max( length( fwidth( vPos ) ) * 0.7071, 1e-4 );
	vec2 uv = vPos / ( 2.0 * DEMI ) / ( 1.0 + 0.035 * uSurvol ) + 0.5;
	vec3 col = mix( uBas, uHaut, smoothstep( 0.0, 1.0, uv.y ) );
	col = mix( col, texture2D( uImage, uv ).rgb * 1.12, uPret );       // le rendu ternit un peu : couleurs franches
	// trame de la toile (seulement de près)
	col *= 1.0 + 0.045 * sin( vPos.x * 190.0 ) * sin( vPos.y * 190.0 ) * ( 1.0 - smoothstep( 0.004, 0.011, px ) );

	// relief : normale de la toile, lumière en haut à gauche, reflet satiné qui glisse
	const float e = 0.03;
	float h0 = hauteur( vPos );
	vec3 n = normalize( vec3( h0 - hauteur( vPos + vec2( e, 0.0 ) ), h0 - hauteur( vPos + vec2( 0.0, e ) ), e ) );
	const vec3 L = vec3( - 0.50, 0.58, 0.643 );
	col *= clamp( 1.0 + 2.1 * ( dot( n, L ) - L.z ), 0.45, 1.5 );
	float reflet = pow( clamp( dot( n, normalize( L + vec3( 0.0, 0.0, 1.0 ) ) ), 0.0, 1.0 ), 46.0 );
	col += vec3( 0.085 + 0.05 * uSurvol ) * smoothstep( 0.25, 1.0, reflet );

	// ourlet, piqûre, bord éclairé
	vec2 q = abs( vPos );
	vec2 b = DEMI - q;
	float bord = min( b.x, b.y );
	col *= 1.0 - 0.20 * ( 1.0 - smoothstep( 0.100, 0.100 + max( px, 0.012 ), bord ) );
	float fil = step( 0.42, fract( ( b.x < b.y ? vPos.y : vPos.x ) * 9.0 ) );
	col += 0.16 * fil * ( 1.0 - smoothstep( 0.005, 0.005 + px, abs( bord - 0.100 ) ) ) * ( 1.0 - smoothstep( 0.008, 0.02, px ) );
	col += 0.20 * ( 1.0 - smoothstep( 0.0, max( 0.016, px ), bord ) );
	// œillets de métal (par symétrie : un coin, un milieu de petit côté, un tiers de grand côté)
	vec2 O = DEMI * vec2( 0.94, 0.955 );
	float o = min( min( distance( q, O ), distance( q, vec2( 0.0, O.y ) ) ), distance( q, vec2( O.x, O.y / 3.0 ) ) );
	vec3 bague = vec3( 0.46, 0.48, 0.53 ) * ( 1.0 + 0.55 * sin( ( vPos.y - vPos.x ) * 32.0 ) );
	col = mix( col, bague, 1.0 - smoothstep( 0.066 - px, 0.066 + px, o ) );
	col = mix( col, vec3( 0.012 ), 1.0 - smoothstep( 0.034 - px, 0.034 + px, o ) );
	return col;
}
#else
vec3 motif() {
	const vec2 DEMI = vec2( 1.65, 2.3335 );
	const vec2 BORD = vec2( 1.80, 2.545 );
	vec2 q = abs( vPos );
	float px = max( length( fwidth( vPos ) ) * 0.7071, 1e-4 );
	vec3 col = mix( uBas, uHaut, 0.35 ) * 0.11 + vec3( 0.004 );
	if ( q.x < 1.45 && q.y < 2.1 ) return col * 0.35;             // caché par l'affiche
	// ombre portée de la toile, puis cordes tendues des œillets au cadre
	vec2 s = abs( vPos - vec2( 0.045, - 0.07 ) ) - DEMI;
	col *= 0.25 + 0.75 * smoothstep( - 0.05, 0.16, max( s.x, s.y ) );
	vec2 O = DEMI * vec2( 0.94, 0.955 );
	float c = min( sdSegment( q, O, BORD ), min( sdSegment( q, vec2( 0.0, O.y ), vec2( 0.0, BORD.y ) ), sdSegment( q, vec2( O.x, O.y / 3.0 ), vec2( BORD.x, O.y / 3.0 ) ) ) );
	float w = max( 0.017, 0.6 * px );
	return mix( col, vec3( 0.72, 0.74, 0.79 ), ( 1.0 - smoothstep( w - 0.5 * px, w + 0.5 * px, c ) ) * ( 0.017 / w ) );
}
#endif

void main() {
	// de près : aplat exact de l'accent (= couleur du masque de traversée)
	float k = clamp( uProximite, 0.0, 1.0 );
	vec3 col = uAccent;
	if ( k < 0.999 ) col = mix( motif(), uAccent, k );

	gl_FragColor = vec4( col, 1.0 );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
}
`;

// dégradés des mondes : fond de la boîte, et affiche en attendant son image
const DEGRADES = {
  code: ['#7C8BFF', '#3B45D6'], depthblitz: ['#19B8FF', '#0A3C8C'], video: ['#C4121F', '#4A040A'],
  design: ['#FF6DB6', '#8E1862'], contact: ['#2A3040', '#0B0D14'], hub: ['#E9ECF2', '#8D94A3'],
};
const AFFICHE = { l: 3.30, h: 4.667, z: 0.05, zFond: -0.10 };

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
 * monde : id de MONDES (l'affiche montre le monde de destination) ; position : centre d'ouverture, repère du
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

  // 3. fond de la boîte et affiche (deux programmes pour toutes les portes, réglages par uniforms)
  const affiche = prendreAffiche(id, ctx);
  const reduit = !!(ctx && ctx.reduit);
  const D = DEGRADES[id] || DEGRADES.hub;
  const communs = {
    uAccent: { value: new THREE.Color(M.accent) },       // couleurs de scène (linéaires) posées par .set(hex)
    uHaut: { value: new THREE.Color(D[0]) },
    uBas: { value: new THREE.Color(D[1]) },
    uSurvol: { value: 0 },
    uProximite: { value: 0 },
    uPhase: { value: 3.1 + MODES[id] * 7.3 },            // les portes ne bougent pas ensemble
    uVent: { value: reduit ? 0.35 : 1 },
    uImage: affiche.u.uImage,                             // par référence : partagée entre les portes d'un même monde
    uPret: { value: 0 },
  };
  const materiauDe = (nom, defines) => {
    const uniforms = THREE.UniformsUtils.clone(THREE.UniformsLib.fog);
    Object.assign(uniforms, communs);
    const m = new THREE.ShaderMaterial({ uniforms, vertexShader: VUE_VS, fragmentShader: VUE_FS, defines, fog: true });
    m.name = nom;
    m.customProgramCacheKey = () => nom;
    return m;
  };
  const geoChamp = new THREE.PlaneGeometry(CADRE.trouL, CADRE.trouH);
  const matChamp = materiauDe('portail-fond-v4', {});
  const champ = new THREE.Mesh(geoChamp, matChamp);
  champ.name = 'seuil-champ';
  champ.position.z = AFFICHE.zFond;
  const geoToile = new THREE.PlaneGeometry(AFFICHE.l, AFFICHE.h, basse ? 18 : 30, basse ? 26 : 42);
  const matToile = materiauDe('portail-affiche-v4', { AFFICHE: 1 });
  const toile = new THREE.Mesh(geoToile, matToile);
  toile.name = 'seuil-affiche';
  toile.position.z = AFFICHE.z;
  for (const o of [champ, toile]) { o.castShadow = false; o.receiveShadow = false; corps.add(o); }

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
    communs.uSurvol.value = survolChamp;
    if (!reduit) {
      communs.uPhase.value += dt * (1 + 0.8 * survolChamp);   // le vent force un peu au survol, sans saut de phase
      communs.uVent.value = 1 + 0.7 * survolChamp;
    }
    if (affiche.prete && communs.uPret.value < 1) communs.uPret.value = Math.min(1, communs.uPret.value + dt * 4);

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
      communs.uProximite.value = 1 - smoothstep(2.0, 4.5, _cam.distanceTo(_c));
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
    for (const x of [geoChamp, matChamp, geoToile, matToile]) x.dispose();
    rendreAffiche(affiche);                               // texture libérée ~3 s après la dernière porte du monde
    if (matsPropres) matsPropres.dispose();
    groupe.clear();
  }

  return { groupe, champ, accent: M.accent, setSurvol, update, donnees, dispose };
}
