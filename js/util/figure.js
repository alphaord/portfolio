// util/figure.js [Formes] : la silhouette d'ALPHA (voyageur encapuchonné, cape au vent) et l'ancre du futur GLB Meshy.
// Figure procédurale en un seul maillage (un appel de dessin) : cape en LatheGeometry drapée, capuche ARRONDIE tirée
// vers l'arrière, jambes, deux pans de cape. Vent et ourlet déchiré dans le shader (matériau `encre` avec liseré).
// Repère : pieds à y = 0, la figure regarde vers −Z (vue de dos depuis une caméra placée en +Z).
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { encre } from './materiaux.js';
import { U as U_GLOBAL } from './uniformes.js';

// Profil de la cape (spec 6.7.14), du bas vers le haut : [rayon, hauteur]
const PROFIL = [[0.55, 0.05], [0.42, 0.6], [0.24, 1.45], [0.13, 1.58], [0, 1.62]];
const H_CAPE = 1.62;
const BORD_LIBRE = 9;          // « distance à l'ourlet » des parties jamais déchirées

const lissage = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const bosse = (x, c, l) => { const d = (x - c) / l; return Math.exp(-d * d); };

// Bruit périodique de l'angle (ourlet irrégulier sans couture)
const bruitAngle = (a, k = 0) => (Math.sin(a * 5 + 1.3 + k) * 0.5 + Math.sin(a * 11 + 0.4 + k * 2.1) * 0.3 + Math.sin(a * 23 + 2.2 + k) * 0.2);

// ------------------------------------------------------------------ GLSL (points d'extension du matériau encre)

const GLSL_VERTEX_PARS = /* glsl */`
attribute vec4 aFig;            // x : souplesse, y : phase, z : distance à l'ourlet (m), w : abscisse le long de l'ourlet
uniform vec3 uFigVentDir;       // direction du vent, espace objet, horizontale
uniform float uFigVent;         // force (setVent × force de U.uVent)
uniform float uFigRafale;       // rafales (calculées en JS)
varying vec2 vFigBord;
float figHash( vec3 p ) {
	p = fract( p * 0.3183099 + 0.1 );
	p *= 17.0;
	return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) );
}
float figBruit( vec3 x ) {
	vec3 i = floor( x );
	vec3 f = fract( x );
	f = f * f * ( 3.0 - 2.0 * f );
	return mix( mix( mix( figHash( i ), figHash( i + vec3( 1.0, 0.0, 0.0 ) ), f.x ),
	                 mix( figHash( i + vec3( 0.0, 1.0, 0.0 ) ), figHash( i + vec3( 1.0, 1.0, 0.0 ) ), f.x ), f.y ),
	            mix( mix( figHash( i + vec3( 0.0, 0.0, 1.0 ) ), figHash( i + vec3( 1.0, 0.0, 1.0 ) ), f.x ),
	                 mix( figHash( i + vec3( 0.0, 1.0, 1.0 ) ), figHash( i + vec3( 1.0, 1.0, 1.0 ) ), f.x ), f.y ), f.z );
}
`;

// après <begin_vertex> : `transformed` = position au repos
const GLSL_VERTEX = /* glsl */`
	vFigBord = aFig.zw;
	{
		float fW = aFig.x;
		float fV = uFigVent * uFigRafale;
		if ( fW > 0.0 && fV > 0.0 ) {
			float fH = position.y;
			// spec : (1 − h/1,62)² · (sin(h·6 − t·3 + angle·2) · 0,06 + bruit · 0,08) · vent  (la souplesse porte le carré)
			float fOnde = sin( fH * 6.0 - uTemps * 3.0 + aFig.y * 2.0 ) * 0.06
			            + ( figBruit( position * 3.1 + vec3( 0.0, - uTemps * 1.3, uTemps * 0.7 ) ) - 0.5 ) * 0.16;
			vec2 fNxz = objectNormal.xz;
			float fCote = 0.35 + 0.65 * smoothstep( -0.6, 0.8, dot( fNxz / max( length( fNxz ), 1e-4 ), uFigVentDir.xz ) );
			vec3 fDepl = uFigVentDir * ( fW * fV * ( 0.24 * fCote + fOnde * 1.4 ) );
			fDepl += objectNormal * ( fW * fOnde * fV * 0.55 );
			fDepl.y += fW * fV * ( 0.06 * fCote + 0.05 * fW );
			transformed += fDepl;
		}
	}
`;

const GLSL_FRAGMENT_PARS = /* glsl */`
varying vec2 vFigBord;
float figDent( float x ) {
	float a = abs( fract( x * 7.0 ) - 0.5 ) * 2.0;              // dents en V
	float b = abs( fract( x * 17.3 + 0.37 ) - 0.5 ) * 2.0;      // éclats fins
	float c = sin( x * 3.1 ) * 0.5 + 0.5;                        // lambeaux longs
	return clamp( a * 0.55 + b * 0.25 + c * 0.35, 0.0, 1.0 );
}
`;

// ourlet déchiré : alpha bruité sur les 15 derniers centimètres
const GLSL_FRAGMENT = /* glsl */`
	if ( vFigBord.x < 0.15 * figDent( vFigBord.y ) ) discard;
`;

// ------------------------------------------------------------------ géométrie procédurale

// Rayon du profil à une hauteur donnée (interpolation linéaire des points rééchantillonnés)
function fabriqueProfil(points) {
  return (y) => {
    if (y <= points[0].y) return points[0].x;
    for (let i = 1; i < points.length; i++) {
      if (y <= points[i].y) {
        const a = points[i - 1], b = points[i];
        const t = (y - a.y) / Math.max(1e-6, b.y - a.y);
        return a.x + (b.x - a.x) * t;
      }
    }
    return points[points.length - 1].x;
  };
}

// Ajoute l'attribut aFig (constante ou calculée par sommet) et un uv nul ; normales recalculées
function preparer(geo, figPar) {
  const pos = geo.attributes.position;
  const fig = new Float32Array(pos.count * 4);
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    const f = figPar(p, i);
    fig[i * 4] = f[0]; fig[i * 4 + 1] = f[1]; fig[i * 4 + 2] = f[2]; fig[i * 4 + 3] = f[3];
  }
  geo.setAttribute('aFig', new THREE.BufferAttribute(fig, 4));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2));
  geo.computeVertexNormals();
  return geo;
}

// Soude les sommets (pas de coutures d'ombrage), ne garde que la position
function souder(geo) {
  for (const nom of Object.keys(geo.attributes)) if (nom !== 'position') geo.deleteAttribute(nom);
  const s = mergeVertices(geo, 1e-4);
  if (s !== geo) geo.dispose();
  return s;
}

function geometrieFigure() {
  // --- cape : lathe 32 × 40 sur le profil lissé (Catmull-Rom centripète), couture à l'avant (−Z)
  const courbe = new THREE.CatmullRomCurve3(PROFIL.map(([r, y]) => new THREE.Vector3(r, y, 0)), false, 'centripetal');
  const pts = courbe.getPoints(39).map((v) => new THREE.Vector2(Math.max(0, v.x), v.y));
  pts[0].set(PROFIL[0][0], PROFIL[0][1]);
  pts[pts.length - 1].set(0, H_CAPE);
  const rayon = fabriqueProfil(pts);
  const yOurlet = (a) => PROFIL[0][1] + bruitAngle(a, 0.7) * 0.06;     // ligne de l'ourlet (irrégulière) selon l'angle

  let cape = souder(new THREE.LatheGeometry(pts, 32, Math.PI, Math.PI * 2));
  const angles = new Float32Array(cape.attributes.position.count);
  const ourlets = new Float32Array(cape.attributes.position.count);
  {
    const pos = cape.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const r = Math.hypot(x, z);
      const a = Math.atan2(x, z);                                     // 0 = dos (+Z), ±π = devant
      angles[i] = a;
      ourlets[i] = yOurlet(a);
      if (r < 1e-5) continue;                                         // pôle (cou)
      const bas = 1 - Math.min(1, Math.max(0, y / H_CAPE));
      // section elliptique : plus large que profonde aux épaules, plus ronde à l'ourlet
      const sx = 1 + 0.2 * bosse(y, 1.43, 0.16) * Math.abs(Math.sin(a)) + 0.06 * bosse(y, 1.05, 0.28) * Math.pow(Math.abs(Math.sin(a)), 2);
      const sz = 0.62 + 0.28 * lissage(1.45, 0.5, y) + (Math.cos(a) > 0 ? 0.05 * bosse(y, 1.3, 0.2) : 0);
      // plis verticaux qui s'ouvrent vers le bas et tournent légèrement
      const pli = 0.034 * lissage(1.42, 0.35, y) * (Math.sin(a * 9 + y * 1.3) * 0.6 + Math.sin(a * 5 + 1.7) * 0.4);
      const rr = r + pli;
      x = Math.sin(a) * rr * sx;
      z = Math.cos(a) * rr * sz;
      // ourlet irrégulier (vaut exactement yOurlet(a) sur le dernier anneau)
      y += lissage(0.35, PROFIL[0][1], y) * bruitAngle(a, 0.7) * 0.06;
      // le bas de la cape s'écarte un peu vers l'arrière (pose de marche immobile)
      z += 0.04 * bas * bas;
      pos.setXYZ(i, x, y, z);
    }
  }
  cape = preparer(cape, (p, i) => {
    const a = angles[i];
    const souplesse = Math.pow(1 - Math.min(1, Math.max(0, p.y / H_CAPE)), 2);
    return [souplesse, a, Math.max(0, p.y - ourlets[i]), a * 0.55];
  });

  // --- capuche : sphère 0,14 étirée (1, 1,15, 1,1), pointe tirée vers l'ARRIÈRE et arrondie, col qui s'évase
  let capuche = new THREE.SphereGeometry(0.14, 28, 20);
  capuche.rotateY(-Math.PI / 2);                                      // couture de la sphère à l'avant
  capuche = souder(capuche);
  {
    const pos = capuche.attributes.position;
    const d = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i) * 1.0, y = pos.getY(i) * 1.15, z = pos.getZ(i) * 1.1;
      d.set(pos.getX(i), pos.getY(i), pos.getZ(i)).normalize();
      // pointe arrondie vers l'arrière (+Z) et qui retombe un peu
      const f = lissage(0.15, 1.0, d.z) * lissage(-0.5, 0.65, d.y);
      z += f * 0.085;
      y -= f * f * 0.035;
      // ouverture du visage : l'avant se creuse
      if (d.z < -0.35) z *= 1 - 0.28 * lissage(-0.35, -0.9, d.z) * lissage(-0.6, 0.2, d.y);
      // col : le bas de la capuche s'évase sur les épaules
      const col = lissage(-0.25, -0.95, d.y);
      x *= 1 + 0.85 * col; z *= 1 + 0.55 * col; y -= 0.035 * col;
      pos.setXYZ(i, x, y + 1.695, z + 0.012);
    }
  }
  capuche = preparer(capuche, (p) => [0.03, 0, BORD_LIBRE, 0]);

  // --- jambes et bottes (visibles quand la cape se soulève)
  const jambes = [];
  for (const s of [-1, 1]) {
    let j = new THREE.CylinderGeometry(0.072, 0.05, 0.88, 8, 2);
    j.translate(s * 0.1, 0.5, 0.01);
    j = souder(j);
    jambes.push(preparer(j, () => [0, 0, BORD_LIBRE, 0]));
    let b = new THREE.BoxGeometry(0.095, 0.085, 0.22);
    b.translate(s * 0.1, 0.0425, -0.03);
    b = souder(b);
    jambes.push(preparer(b, () => [0, 0, BORD_LIBRE, 0]));
  }

  // --- deux pans de cape accrochés au dos, effilochés au bout
  const pans = [];
  const pansDef = [{ x: 0.1, l: 1.02, w: 0.26, id: 0 }, { x: -0.12, l: 0.8, w: 0.22, id: 1 }];
  for (const d of pansDef) {
    let g = new THREE.PlaneGeometry(1, 1, 3, 16);
    const pos = g.attributes.position;
    const yHaut = 1.47;
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i) + 0.5, s = (0.5 - pos.getY(i)) * d.l;   // s : distance depuis l'attache
      const y = yHaut - s;
      const larg = d.w * (1 - 0.3 * (s / d.l));
      const x = d.x + (u - 0.5) * larg;
      const zDos = rayon(Math.max(0.06, y)) * (0.62 + 0.28 * lissage(1.45, 0.5, y)) + 0.035 * s / d.l + 0.018;
      pos.setXYZ(i, x, y, zDos);
    }
    g.deleteAttribute('uv'); g.deleteAttribute('normal');
    g = mergeVertices(g, 1e-5);
    g = preparer(g, (p) => {
      const s = Math.max(0, yHaut - p.y);
      const k = s / d.l;
      return [1.3 * Math.pow(k, 1.3), s * 2.0 + d.id * 1.7, Math.max(0, d.l - s), (p.x - d.x) * 3 + d.id * 5];
    });
    pans.push(g);
  }

  const toutes = [cape, capuche, ...jambes, ...pans];
  const fus = mergeGeometries(toutes, false);
  for (const g of toutes) g.dispose();
  if (!fus) throw new Error('fusion de la figure impossible');
  fus.computeBoundingBox();
  fus.computeBoundingSphere();
  if (fus.boundingSphere) fus.boundingSphere.radius += 0.6;        // marge pour la cape au vent
  return fus;
}

// ------------------------------------------------------------------ figure

/**
 * Silhouette d'ALPHA.
 * @param {object} ctx  contexte du moteur (U, contenu) ; tolère creer({ hauteur }) sans ctx
 * @param {{ hauteur?: number, vent?: number, lisere?: number, lisereCouleur?: string|null, rotationGLB?: number }} opts
 * @returns {{ groupe: THREE.Group, ancre: THREE.Object3D, mesh: THREE.Mesh, proxy: THREE.Mesh,
 *             setVent(v), setLisere(couleur, intensite?), update(t, dt), dispose(), pret: Promise<boolean> }}
 */
export function creer(ctx, opts) {
  if (opts === undefined && ctx && !ctx.U && !ctx.THREE && !ctx.scene && ('hauteur' in ctx || 'vent' in ctx)) { opts = ctx; ctx = {}; }
  ctx = ctx || {};
  opts = opts || {};
  const hauteur = Math.max(0.1, +opts.hauteur || 1.8);
  const U = ctx.U || U_GLOBAL;

  const groupe = new THREE.Group();
  groupe.name = 'figure-alpha';
  const ancre = new THREE.Object3D();
  ancre.name = 'ancre_alpha';
  groupe.add(ancre);

  // --- matériau encre (liseré de lune), vent et ourlet par les points d'extension
  const uniFig = {
    uFigVentDir: { value: new THREE.Vector3(1, 0, 0) },
    uFigVent: { value: 0 },
    uFigRafale: { value: 1 },
  };
  let mat;
  try {
    mat = encre({
      lisere: Number.isFinite(opts.lisere) ? opts.lisere : 0.5,
      lisereCouleur: opts.lisereCouleur || undefined,
      side: THREE.DoubleSide,
      cle: 'figure-alpha-v1',
      uniforms: uniFig,
      glsl: { vertexPars: GLSL_VERTEX_PARS, vertex: GLSL_VERTEX, fragmentPars: GLSL_FRAGMENT_PARS, fragment: GLSL_FRAGMENT },
    });
  } catch (e) {
    console.warn('[figure] matériau encre indisponible, repli noir :', e);
    mat = new THREE.MeshBasicMaterial({ color: '#050506', side: THREE.DoubleSide });
    mat.uniforms = Object.assign({ uLisere: { value: 0 } }, uniFig);
  }

  let geo;
  try { geo = geometrieFigure(); } catch (e) {
    console.warn('[figure] géométrie procédurale : repli simple', e);
    geo = preparer(souder(new THREE.CylinderGeometry(0.12, 0.45, 1.8, 16, 4)).translate(0, 0.9, 0), () => [0, 0, BORD_LIBRE, 0]);
  }
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'figure-procedurale';
  const hModele = Math.max(0.5, geo.boundingBox ? geo.boundingBox.max.y : 1.8);
  mesh.scale.setScalar(hauteur / hModele);
  mesh.castShadow = true;
  mesh.receiveShadow = false;
  ancre.add(mesh);

  // proxy invisible (survol facile : la figure est petite à l'écran)
  const geoProxy = new THREE.CylinderGeometry(hauteur * 0.2, hauteur * 0.3, hauteur * 1.05, 10, 1);
  geoProxy.translate(0, hauteur * 0.52, 0);
  const matProxy = new THREE.MeshBasicMaterial({ visible: false });
  const proxy = new THREE.Mesh(geoProxy, matProxy);
  proxy.name = 'figure-proxy';
  groupe.add(proxy);

  // --- vent
  let ventCible = Number.isFinite(opts.vent) ? Math.max(0, opts.vent) : 1;
  let ventCourant = ventCible;
  let temps = 0;
  const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _d = new THREE.Vector3();

  function setVent(v) { ventCible = Math.max(0, +v || 0); }

  function setLisere(couleur, intensite) {
    if (!mat.uniforms) return;
    if (couleur) mat.uniforms.uLisereCouleur = { value: new THREE.Color(couleur) };
    else if (U.uLuneCouleur) mat.uniforms.uLisereCouleur = U.uLuneCouleur;   // retour au liseré de lune
    if (Number.isFinite(intensite) && mat.uniforms.uLisere) mat.uniforms.uLisere.value = intensite;
  }

  // --- GLB Meshy (contenu.modeles.alpha), avec repli sur la figure procédurale
  let detruit = false, glb = null, melangeur = null;
  const url = ctx.contenu && ctx.contenu.modeles && typeof ctx.contenu.modeles.alpha === 'string' ? ctx.contenu.modeles.alpha.trim() : '';
  const pret = url ? chargerGLB(url) : Promise.resolve(false);

  async function chargerGLB(chemin) {
    try {
      const [modLoader, modMeshopt] = await Promise.all([
        import('three/addons/loaders/GLTFLoader.js'),
        import('three/addons/libs/meshopt_decoder.module.js'),
      ]);
      const loader = new modLoader.GLTFLoader();
      if (modMeshopt && modMeshopt.MeshoptDecoder) loader.setMeshoptDecoder(modMeshopt.MeshoptDecoder);
      const gltf = await loader.loadAsync(chemin);
      const scene = gltf && (gltf.scene || (gltf.scenes && gltf.scenes[0]));
      if (!scene) throw new Error('GLB sans scène');
      if (detruit) { libererObjet(scene); return false; }
      // les modèles Meshy regardent +Z : demi-tour pour qu'ALPHA tourne le dos à la caméra
      scene.rotation.y = Number.isFinite(opts.rotationGLB) ? opts.rotationGLB : Math.PI;
      scene.updateMatrixWorld(true);
      let boite = new THREE.Box3().setFromObject(scene);
      const h = Math.max(1e-3, boite.max.y - boite.min.y);
      scene.scale.multiplyScalar(hauteur / h);
      scene.updateMatrixWorld(true);
      boite = new THREE.Box3().setFromObject(scene);
      const c = boite.getCenter(new THREE.Vector3());
      scene.position.set(scene.position.x - c.x, scene.position.y - boite.min.y, scene.position.z - c.z);
      scene.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = true;
        o.receiveShadow = false;
        if (o.isSkinnedMesh) o.frustumCulled = false;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) if (m && 'envMapIntensity' in m && m.envMapIntensity === 1) m.envMapIntensity = 0.8;
      });
      ancre.add(scene);
      mesh.visible = false;
      glb = scene;
      if (gltf.animations && gltf.animations.length) {
        melangeur = new THREE.AnimationMixer(scene);
        const clip = gltf.animations.find((a) => /idle|repos|attente|breath/i.test(a.name)) || gltf.animations[0];
        melangeur.clipAction(clip).play();
      }
      return true;
    } catch (e) {
      console.warn('[figure] GLB indisponible, figure procédurale conservée :', e);
      return false;
    }
  }

  function update(t, dt) {
    dt = Math.min(0.1, Math.max(0, Number.isFinite(dt) ? dt : 0.016));
    temps = Number.isFinite(t) ? t : temps + dt;
    ventCourant += (ventCible - ventCourant) * (1 - Math.exp(-dt * 3));
    // direction du vent (U.uVent, monde) ramenée dans l'espace objet du maillage
    const vent = U.uVent && U.uVent.value;
    let vx = vent ? vent.x : 1, vz = vent ? vent.y : 0;
    const l = Math.hypot(vx, vz);
    if (l < 1e-4) { vx = 1; vz = 0; } else { vx /= l; vz /= l; }
    mesh.updateWorldMatrix(true, false);
    mesh.matrixWorld.decompose(_p, _q, _s);
    _d.set(vx, 0, vz).applyQuaternion(_q.invert());
    _d.y = 0;
    if (_d.lengthSq() < 1e-8) _d.set(1, 0, 0);
    uniFig.uFigVentDir.value.copy(_d.normalize());
    const force = Math.min(1.6, Math.max(0.55, 0.55 + (vent ? l : 0.24) * 1.9));
    uniFig.uFigVent.value = ventCourant * force;
    uniFig.uFigRafale.value = 1 + 0.22 * Math.sin(temps * 0.83) * Math.sin(temps * 0.31 + 1.3) + 0.1 * Math.sin(temps * 2.1 + 0.5);
    if (melangeur) melangeur.update(dt);
  }

  function libererObjet(racine) {
    racine.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      for (const m of mats) {
        for (const k of Object.keys(m)) { const v = m[k]; if (v && v.isTexture) v.dispose(); }
        m.dispose();
      }
    });
  }

  function dispose() {
    detruit = true;
    if (melangeur) { melangeur.stopAllAction(); melangeur = null; }
    if (glb) { libererObjet(glb); glb = null; }
    geo.dispose();
    mat.dispose();
    geoProxy.dispose();
    matProxy.dispose();
    groupe.clear();
  }

  update(0, 0);
  return { groupe, ancre, mesh, proxy, setVent, setLisere, update, dispose, pret };
}

export default { creer };
