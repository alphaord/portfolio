// util/decorjeu.js [Formes] : des éléments du jeu Depth Blitz posés en décor (export Unity des prefabs du jeu,
// assets/modeles/jeu-decor.json) : méduse, ange, calmar, atolla, coffre au trésor, gemmes et diamants.
// - Créatures et coffre : portage du rendu « Bio3D » du jeu (EnnemiBio3D.hlsl) : couleurs de sommet sRGB (A =
//   émission), lumière principale enveloppante teintée d'ombre bleue, ambiance, reflet, bord lumineux (fresnel),
//   gelée prémultipliée plus opaque au bord, émission et bord ajoutés par-dessus ; halo = coque gonflée le long
//   des normales dont on voit les faces arrière, additive (le jeu n'a pas de bloom : c'est elle qui fait briller).
//   Le brouillard garde une part de leur lumière (_FogResist), comme dans le jeu.
// - Gemmes et diamants : leur texture × couleur de base, émission de la texture (matériau Lit du jeu), et ils
//   tournent sur eux-mêmes en flottant, comme le butin du jeu. Un amas = un seul maillage (centre par sommet).
// - Un seul programme pour tout : corps opaque, gelée, halo et butin ne diffèrent que par leurs uniforms et leur
//   état de mélange (jamais NormalBlending : la clé de programme « opaque » reste la même). Le halo utilise
//   l'index retourné (ses faces arrière deviennent faces avant) au lieu de side: BackSide, qui changerait la clé.
// Repère : l'export est dans le repère de la racine de chaque prefab, z inversé (main droite). Chaque objet est
// redressé ici (méduses et atolla ombrelle en haut, ange tête en haut), centré et ramené à une hauteur de 1 :
// l'échelle du maillage donne sa taille en mètres.
import * as THREE from 'three';

const URL_DECOR = new URL('../../assets/modeles/jeu-decor.json', import.meta.url).href;
const URL_TEX = {
  gemme: new URL('../../assets/modeles/gemme.webp', import.meta.url).href,
  diamant: new URL('../../assets/modeles/diamant.webp', import.meta.url).href,
};
const DEG = Math.PI / 180;

// Redressement (rotation appliquée à la géométrie) et animation de sommet propre à chaque créature.
// onde : tentacules [amplitude, vitesse rad/s, nombre d'onde rad/unité, y de départ] (repère objet, hauteur 1)
// pouls : ombrelle qui se contracte [amplitude, vitesse, y du bas de l'ombrelle] ; ailes : [amplitude, vitesse, |x| de départ]
const OBJETS = {
  meduse: { rot: [-135 * DEG, 0, 0], onde: [0.035, 2.2, 7.0, 0.05], pouls: [0.07, 2.4, 0.22], ailes: [0, 0, 1] },
  ange: { rot: [0, 0, 180 * DEG], onde: [0.012, 1.8, 6.0, -0.1], pouls: [0, 0, 1], ailes: [0.16, 3.4, 0.12] },
  calmar: { rot: [0, 0, 0], onde: [0.03, 2.0, 6.0, -0.15], pouls: [0, 0, 1], ailes: [0, 0, 1] },
  atolla: { rot: [0, 0, 180 * DEG], onde: [0.03, 1.6, 7.0, -0.1], pouls: [0.05, 1.9, 0.0], ailes: [0, 0, 1] },
  coffre: { rot: [0, 0, 0], onde: [0, 0, 0, -9], pouls: [0, 0, 1], ailes: [0, 0, 1] },
  // butin : la gemme est exportée à plat (fine en y) : debout face à la caméra ; le diamant, pointe en bas.
  // Taille = plus grande dimension (pas la hauteur).
  // émission de la gemme : dans le jeu, EmissionColor (8 ; 3,45 ; 0) × texture sature et le rendu du jeu la
  // montre orange vif ; plafonnée ici, elle virait au rouge : multiplicateurs choisis pour retrouver cet orange.
  gemme: { rot: [90 * DEG, 0, 0], norme: 'max', emission: [1.1, 1.6, 0.6] },
  diamant: { rot: [-90 * DEG, 0, 0], norme: 'max' },
};

// ------------------------------------------------------------------ shader (un seul programme)
const VERT = /* glsl */`
uniform float uT;
uniform vec4 uOnde;
uniform vec3 uPouls;
uniform vec3 uAiles;
uniform float uTourne;
uniform float uGonfle;
attribute vec4 aCouleur;
attribute vec4 aCentre;
varying vec4 vCouleur;
varying vec3 vNw;
varying vec3 vPw;
varying vec2 vUv;
#include <fog_pars_vertex>
void main() {
	vec3 p = position;
	vec3 n = normal;
	float ph = dot( modelMatrix[ 3 ].xyz, vec3( 0.37, 0.11, 0.61 ) );   // déphasage : la position de l'objet
	// butin : tourne autour de son centre (axe vertical) et flotte
	float a = uTourne * ( uT * 1.7 + aCentre.w );
	float ca = cos( a ), sa = sin( a );
	vec3 q = p - aCentre.xyz * uTourne;
	p = aCentre.xyz * uTourne + vec3( ca * q.x + sa * q.z, q.y, - sa * q.x + ca * q.z );
	n = vec3( ca * n.x + sa * n.z, n.y, - sa * n.x + ca * n.z );
	p.y += uTourne * 0.12 * sin( uT * 2.1 + aCentre.w * 1.7 );
	// ombrelle qui se contracte (méduse, atolla)
	float wp = smoothstep( uPouls.z - 0.2, uPouls.z + 0.15, p.y );
	p.xz *= 1.0 - uPouls.x * wp * ( 0.5 + 0.5 * sin( uT * uPouls.y + ph ) );
	// tentacules qui ondulent, de plus en plus vers le bas
	float wo = smoothstep( uOnde.w, uOnde.w - 0.6, p.y );
	p.x += uOnde.x * wo * sin( uT * uOnde.y + p.y * uOnde.z + ph );
	p.z += uOnde.x * wo * cos( uT * uOnde.y * 0.8 + p.y * uOnde.z + ph * 1.3 );
	// ailes (ange) : battent autour de l'axe du corps
	float wa = smoothstep( uAiles.z, uAiles.z + 0.35, abs( p.x ) );
	p.y += uAiles.x * wa * abs( p.x ) * sin( uT * uAiles.y + ph );
	p += normalize( n ) * uGonfle;                                     // halo : coque gonflée
	vec4 pw = modelMatrix * vec4( p, 1.0 );
	vPw = pw.xyz;
	vNw = normalize( mat3( modelMatrix ) * n );
	vCouleur = aCouleur;
	vUv = uv;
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
uniform sampler2D uCarte;
uniform vec3 uCarteEmission;
varying vec4 vCouleur;
varying vec3 vNw;
varying vec3 vPw;
varying vec2 vUv;
#include <fog_pars_fragment>
vec3 versLin( vec3 c ) {
	return mix( c / 12.92, pow( ( c + 0.055 ) / 1.055, vec3( 2.4 ) ), step( 0.04045, c ) );
}
void main() {
	vec3 N = normalize( vNw );
	vec3 V = normalize( cameraPosition - vPw );
	vec3 tx = texture2D( uCarte, vUv ).rgb;                 // texture sRGB décodée par le GPU
	vec3 base = versLin( vCouleur.rgb ) * tx * uTeinte;
	float fi = 1.0;
	#ifdef USE_FOG
		#ifdef FOG_EXP2
			fi = exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
		#else
			fi = 1.0 - smoothstep( fogNear, fogFar, vFogDepth );
		#endif
	#endif
	float fiR = mix( fi, 1.0, uResiste );
	vec3 c;
	float alpha;
	if ( uHalo > 0.5 ) {
		float g = pow( clamp( - dot( N, V ), 0.0, 1.0 ), uHaloPuiss );
		float e = clamp( vCouleur.a + uHaloBase, 0.0, 1.0 );
		c = base * g * e * e * uHaloForce * fiR;
		alpha = 0.0;
	} else {
		float fres = pow( 1.0 - clamp( dot( N, V ), 0.0, 1.0 ), uBordPuiss );
		float wrap = clamp( ( dot( N, uDirLum ) + uWrap ) / ( 1.0 + uWrap ), 0.0, 1.0 );
		vec3 ombre = mix( uOmbre, vec3( 1.0 ), wrap );
		vec3 amb = mix( uSol, uCiel, N.y * 0.5 + 0.5 );
		vec3 eclaire = base * ( wrap * uLumiere * ombre + amb * uAmbiance );
		vec3 H = normalize( uDirLum + V );
		vec3 spec = vec3( uLumiere * pow( clamp( dot( N, H ), 0.0, 1.0 ), uGloss ) * uSpec );
		alpha = clamp( mix( uOpacite, uOpaciteBord, fres ), 0.0, 1.0 );
		vec3 ajout = base * ( vCouleur.a * uEmission ) + uBord * ( fres * uBordForce ) + tx * uCarteEmission;
		c = ( eclaire + spec ) * alpha + ajout;
		#ifdef USE_FOG
			c = c * fiR + fogColor * ( 1.0 - fiR ) * alpha;
		#endif
	}
	c *= uGain;
	// plafond d'émission, teinte conservée : le bloom fait briller sans transformer la créature en tache blanche
	float cMax = max( max( c.r, c.g ), c.b );
	c *= min( 1.0, uPlafond / max( cMax, 1e-4 ) );
	gl_FragColor = vec4( c, alpha );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}
`;

// ------------------------------------------------------------------ lecture du fichier
async function lire(url) {
  const rep = await fetch(url);
  if (!rep.ok) throw new Error('HTTP ' + rep.status);
  const d = await rep.json();
  if (!d || d.format !== 'depthblitz-decor-2' || typeof d.b64 !== 'string' || !d.objets || !d.mats) throw new Error('format inconnu');
  const bin = atob(d.b64);
  const octets = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) octets[i] = bin.charCodeAt(i);
  return { doc: d, buf: octets.buffer };
}

// Tranche [décalage en octets, nombre de valeurs] d'un type donné, contrôlée
function tranche(buf, T, t) {
  if (!Array.isArray(t) || t.length !== 2) throw new Error('tranche absente');
  const [o, n] = t;
  if (!(n >= 0)) throw new Error('tranche hors limites');
  if (n === 0) return new T(0);                          // sous-maillage vide (une pièce sans triangle pour ce matériau)
  if (!(o >= 0) || o % T.BYTES_PER_ELEMENT || o + n * T.BYTES_PER_ELEMENT > buf.byteLength) throw new Error('tranche hors limites');
  return new T(buf, o, n);
}

// Géométrie d'un objet (toutes ses pièces fusionnées), redressée, centrée, hauteur 1. Groupes = matériaux.
function geometrieObjet(buf, obj, rot, norme) {
  const pieces = obj.parts.map((p) => {
    const q = tranche(buf, Int16Array, p.pos);
    const n = q.length / 3;
    if (!n || q.length % 3) throw new Error('positions incohérentes');
    const pos = new Float32Array(q.length);
    for (let i = 0; i < q.length; i++) {
      const k = i % 3, lo = p.min[k], hi = p.max[k];
      pos[i] = lo + (q[i] / 32767 + 1) * 0.5 * (hi - lo);
    }
    const qn = tranche(buf, Int8Array, p.nor);
    if (qn.length !== q.length) throw new Error('normales incohérentes');
    const nor = new Float32Array(qn.length);
    for (let i = 0; i < qn.length; i++) nor[i] = qn[i] / 127;
    let col = null;
    if (p.col) {
      const c = tranche(buf, Uint8Array, p.col);
      if (c.length !== n * 4) throw new Error('couleurs incohérentes');
      col = new Uint8Array(c);
    } else {
      col = new Uint8Array(n * 4).fill(255);
    }
    let uv = null;
    if (p.uv) {
      const u = tranche(buf, Uint16Array, p.uv);
      if (u.length !== n * 2) throw new Error('uv incohérents');
      uv = new Float32Array(u.length);
      for (let i = 0; i < u.length; i++) uv[i] = u[i] / 65535;
    }
    const groupes = p.groupes.map((g) => {
      const ix = tranche(buf, Uint16Array, g.idx);
      for (let i = 0; i < ix.length; i++) if (ix[i] >= n) throw new Error('index hors limites');
      return { idx: ix, mat: g.mat };
    });
    return { pos, nor, col, uv, groupes, n };
  });
  // fusion : un index par matériau (dans l'ordre d'apparition)
  const nv = pieces.reduce((s, p) => s + p.n, 0);
  if (nv > 65535) throw new Error('trop de sommets');
  const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), C = new Uint8Array(nv * 4), T = new Float32Array(nv * 2);
  const parMat = new Map();
  let ov = 0;
  for (const p of pieces) {
    P.set(p.pos, ov * 3); N.set(p.nor, ov * 3); C.set(p.col, ov * 4);
    if (p.uv) T.set(p.uv, ov * 2);
    for (const g of p.groupes) {
      if (!parMat.has(g.mat)) parMat.set(g.mat, []);
      const l = parMat.get(g.mat);
      for (let i = 0; i < g.idx.length; i++) l.push(g.idx[i] + ov);
    }
    ov += p.n;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  geo.setAttribute('aCouleur', new THREE.BufferAttribute(C, 4, true));
  geo.setAttribute('uv', new THREE.BufferAttribute(T, 2));
  const index = [], mats = [];
  for (const [mat, l] of parMat) {
    if (!l.length) continue;
    geo.addGroup(index.length, l.length, mats.length);
    mats.push(mat);
    for (const i of l) index.push(i);
  }
  geo.setIndex(new THREE.BufferAttribute(new Uint16Array(index), 1));
  // redressement, centrage, hauteur 1
  geo.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rot[0], rot[1], rot[2])));
  geo.computeBoundingBox();
  const bb = geo.boundingBox, c = bb.getCenter(new THREE.Vector3()), t = bb.getSize(new THREE.Vector3());
  const hauteurJeu = Math.max(norme === 'max' ? Math.max(t.x, t.y, t.z) : t.y, 1e-6);
  geo.translate(-c.x, -c.y, -c.z);
  geo.scale(1 / hauteurJeu, 1 / hauteurJeu, 1 / hauteurJeu);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  geo.boundingSphere.radius *= 1.08;   // marge du culling : ailes, onde et pouls du vertex shader (jusqu'à +6 %)
  return { geo, mats, hauteurJeu };
}

// Halo : mêmes attributs, index retourné (faces arrière vues de face), un seul tirage pour tout l'objet
function geometrieHalo(geo) {
  const h = new THREE.BufferGeometry();
  for (const k of Object.keys(geo.attributes)) h.setAttribute(k, geo.attributes[k]);
  const src = geo.index.array, ix = new Uint16Array(src.length);
  for (let i = 0; i < src.length; i += 3) { ix[i] = src[i]; ix[i + 1] = src[i + 2]; ix[i + 2] = src[i + 1]; }
  h.setIndex(new THREE.BufferAttribute(ix, 1));
  h.boundingBox = geo.boundingBox.clone();
  h.boundingSphere = geo.boundingSphere.clone();
  h.boundingSphere.radius *= 1.1;      // coque gonflée du halo, en plus de la marge du corps
  return h;
}

const v3 = (a, d) => (Array.isArray(a) && a.length >= 3 && a.slice(0, 3).every(Number.isFinite) ? new THREE.Vector3(a[0], a[1], a[2]) : d.clone());
const nb = (x, d) => (Number.isFinite(x) ? x : d);

/**
 * Charge les éléments du jeu. Ne rejette jamais : renvoie null si le fichier manque ou est invalide.
 * @param {object} ctx  contexte du moteur (charger.texture facultatif)
 * @param {{ halos?: boolean }} opts  halos : coques lumineuses (désactivées en qualité basse)
 * @returns {Promise<null | { creer(id, hauteur), amas(id, centres, taille), update(t), dispose(), uniforms }>}
 */
export async function chargerDecorJeu(ctx, opts = {}) {
  const avecHalos = opts.halos !== false;
  let lu;
  try { lu = await lire(URL_DECOR); } catch (e) { console.warn('[decorjeu] jeu-decor.json indisponible :', e); return null; }
  const { doc, buf } = lu;
  const jetables = [];
  const uT = { value: 0 };
  const blanc = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  blanc.needsUpdate = true;
  jetables.push(blanc);

  // lumière : la lune du kit (blanche, venue d'en haut) et l'ambiance claire de « la plongée claire »
  const communs = {
    uT,
    uDirLum: { value: new THREE.Vector3(0.35, 0.90, 0.25).normalize() },
    uCiel: { value: new THREE.Color(0.86, 0.94, 1.0) },
    uSol: { value: new THREE.Color(0.40, 0.62, 0.78) },
    uGain: { value: 1.0 },
    uPlafond: { value: 1.15 },
  };

  async function texture(id) {
    const url = URL_TEX[id];
    if (!url) return blanc;
    try {
      let tex = null;
      if (ctx && ctx.charger && typeof ctx.charger.texture === 'function') {
        const r = ctx.charger.texture(url, { srgb: true });
        tex = r && typeof r.then === 'function' ? await r : r;
      }
      if (!tex || !tex.isTexture) { tex = await new THREE.TextureLoader().loadAsync(url); jetables.push(tex); }
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      return tex;
    } catch (e) {
      console.warn('[decorjeu] texture indisponible :', url, e);
      return blanc;
    }
  }

  // Matériau (corps solide, gelée, halo ou butin) : uniforms tirés des propriétés du matériau du jeu
  function materiau(m, genre, anim, carte, emissionButin) {
    const lit = genre === 'butin';
    const u = {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uOnde: { value: new THREE.Vector4(...(anim.onde || [0, 0, 0, -9])) },
      uPouls: { value: new THREE.Vector3(...(anim.pouls || [0, 0, 1])) },
      uAiles: { value: new THREE.Vector3(...(anim.ailes || [0, 0, 1])) },
      uTourne: { value: lit ? 1 : 0 },
      uGonfle: { value: 0 },
      uTeinte: { value: lit ? v3(m._BaseColor, new THREE.Vector3(1, 1, 1)) : v3(m._Tint, new THREE.Vector3(1, 1, 1)) },
      uEmission: { value: lit ? 0 : nb(m._Emission, 1) },
      uBord: { value: lit ? new THREE.Vector3(1, 1, 1) : v3(m._RimColor, new THREE.Vector3(0.35, 0.9, 1)) },
      uBordPuiss: { value: lit ? 4 : nb(m._RimPower, 2.5) },
      uBordForce: { value: lit ? 0.25 : nb(m._RimIntensity, 0.7) },
      uWrap: { value: lit ? 0.3 : nb(m._Wrap, 0.6) },
      uLumiere: { value: lit ? 0.9 : nb(m._LightScale, 0.6) },
      uAmbiance: { value: lit ? 0.7 : nb(m._AmbientScale, 0.55) },
      uOmbre: { value: lit ? new THREE.Vector3(0.5, 0.55, 0.7) : v3(m._ShadowColor, new THREE.Vector3(0.35, 0.45, 0.8)) },
      uSpec: { value: lit ? 1.4 : nb(m._Spec, 0.7) },
      uGloss: { value: lit ? 96 : nb(m._Gloss, 48) },
      uOpacite: { value: lit ? 1 : nb(m._Opacity, 1) },
      uOpaciteBord: { value: lit ? 1 : nb(m._EdgeOpacity, 1) },
      uHalo: { value: genre === 'halo' ? 1 : 0 },
      uHaloPuiss: { value: nb(m._GlowPower, 1.6) },
      uHaloForce: { value: nb(m._GlowIntensity, 1.5) },
      uHaloBase: { value: nb(m._GlowBase, 0.24) },
      uResiste: { value: nb(m._FogResist, 0.6) },
      uCarte: { value: carte || blanc },
      // émission du matériau Lit du jeu (EmissionColor HDR × texture), ramenée à ce que le bloom supporte
      uCarteEmission: {
        value: !lit ? new THREE.Vector3(0, 0, 0)
          : emissionButin ? new THREE.Vector3(...emissionButin)
            : v3(m._EmissionColor, new THREE.Vector3(0, 0, 0)).multiplyScalar(0.16),
      },
    };
    Object.assign(u, communs);
    const gelee = genre === 'gelee' || (genre === 'corps' && nb(m._ZWrite, 1) < 0.5);
    const mat = new THREE.ShaderMaterial({
      uniforms: u, vertexShader: VERT, fragmentShader: FRAG, fog: true,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: genre === 'halo' ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor,
      transparent: genre === 'halo' || gelee,
      depthWrite: !(genre === 'halo' || gelee),
    });
    mat.customProgramCacheKey = () => 'formes-decorjeu-bio-v1';
    mat.userData.oeuvre = true;
    mat.userData.gravure = false;
    jetables.push(mat);
    return mat;
  }

  // Cache par objet : géométrie, matériaux, halo
  const cache = new Map();
  async function preparer(id) {
    if (cache.has(id)) return cache.get(id);
    const obj = doc.objets[id], def = OBJETS[id];
    if (!obj || !def) throw new Error('objet inconnu ' + id);
    const { geo, mats, hauteurJeu } = geometrieObjet(buf, obj, def.rot, def.norme);
    jetables.push(geo);
    const butin = id === 'gemme' || id === 'diamant';
    const carte = butin ? await texture(id) : null;
    const materiaux = mats.map((nom) => {
      const m = doc.mats[nom] || {};
      return materiau(m, butin ? 'butin' : 'corps', def, carte, def.emission);
    });
    let halo = null;
    if (!butin && avecHalos) {
      const m = doc.mats[mats[0]] || {};
      const geoH = geometrieHalo(geo);
      jetables.push(geoH);
      const matH = materiau(m, 'halo', def, null);
      matH.uniforms.uGonfle.value = nb(m._GlowWidth, 0.09) / hauteurJeu;   // largeur du jeu ramenée à la hauteur 1
      halo = { geo: geoH, mat: matH };
    }
    const r = { geo, materiaux, halo, butin };
    cache.set(id, r);
    return r;
  }

  const rien = () => {};
  // Une créature (ou le coffre) : groupe { halo, corps } de hauteur `hauteur` (m)
  async function creer(id, hauteur = 1) {
    const p = await preparer(id);
    const g = new THREE.Group();
    g.name = 'decorjeu-' + id;
    if (p.halo) {
      const h = new THREE.Mesh(p.halo.geo, p.halo.mat);   // créé avant le corps : dessiné avant la gelée
      h.name = 'decorjeu-' + id + '-halo';
      h.raycast = rien;
      g.add(h);
    }
    const corps = new THREE.Mesh(p.geo, p.materiaux.length > 1 ? p.materiaux : p.materiaux[0]);
    corps.name = 'decorjeu-' + id + '-corps';
    corps.raycast = rien;
    g.add(corps);
    g.scale.setScalar(hauteur);
    return g;
  }

  // Un amas de butin (gemmes ou diamants) en un seul maillage : centres [[x, y, z], …] dans le repère du parent
  async function amas(id, centres, taille = 0.35) {
    const p = await preparer(id);
    const src = p.geo, n = src.attributes.position.count, k = centres.length;
    const P = new Float32Array(n * 3 * k), N = new Float32Array(n * 3 * k), T = new Float32Array(n * 2 * k);
    const C = new Uint8Array(n * 4 * k), A = new Float32Array(n * 4 * k);
    const ix = src.index.array, I = new Uint32Array(ix.length * k);
    const sp = src.attributes.position.array, sn = src.attributes.normal.array, st = src.attributes.uv.array, sc = src.attributes.aCouleur.array;
    centres.forEach((c, j) => {
      const s = taille * (0.85 + 0.3 * ((j * 0.618) % 1));
      const phase = j * 2.39996;
      for (let i = 0; i < n; i++) {
        const o = (j * n + i);
        P[o * 3] = c[0] + sp[i * 3] * s; P[o * 3 + 1] = c[1] + sp[i * 3 + 1] * s; P[o * 3 + 2] = c[2] + sp[i * 3 + 2] * s;
        N[o * 3] = sn[i * 3]; N[o * 3 + 1] = sn[i * 3 + 1]; N[o * 3 + 2] = sn[i * 3 + 2];
        T[o * 2] = st[i * 2]; T[o * 2 + 1] = st[i * 2 + 1];
        C[o * 4] = sc[i * 4]; C[o * 4 + 1] = sc[i * 4 + 1]; C[o * 4 + 2] = sc[i * 4 + 2]; C[o * 4 + 3] = sc[i * 4 + 3];
        A[o * 4] = c[0]; A[o * 4 + 1] = c[1]; A[o * 4 + 2] = c[2]; A[o * 4 + 3] = phase;
      }
      for (let i = 0; i < ix.length; i++) I[j * ix.length + i] = ix[i] + j * n;
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(T, 2));
    geo.setAttribute('aCouleur', new THREE.BufferAttribute(C, 4, true));
    geo.setAttribute('aCentre', new THREE.BufferAttribute(A, 4));
    geo.setIndex(new THREE.BufferAttribute(n * k > 65535 ? I : new Uint16Array(I), 1));
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    // le culling de three ne lit que la sphère : marge pour la rotation de chaque pièce et le flottement (± 0,12 m)
    geo.boundingSphere.radius += taille * 0.6 + 0.12;
    jetables.push(geo);
    const mesh = new THREE.Mesh(geo, p.materiaux[0]);
    mesh.name = 'decorjeu-amas-' + id;
    mesh.raycast = rien;
    return mesh;
  }

  function update(t) { uT.value = Number.isFinite(t) ? t : uT.value; }
  function dispose() {
    for (const x of jetables) { try { x.dispose(); } catch (e) { /* déjà libéré */ } }
    jetables.length = 0;
    cache.clear();
  }
  return { creer, amas, update, dispose, uniforms: communs };
}

export default { chargerDecorJeu };
