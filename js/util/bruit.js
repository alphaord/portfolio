// util/bruit.js — textures de bruit partagées, GLSL commun, bruit CPU déterministe (6.7.3).
//
// creerBruits(renderer) : génère UNE fois
//   - U.uBruit2D : RGBA 512², cuit sur le GPU, tuilable (R fbm, G Voronoï F1, B F2−F1, A ridged) ;
//   - U.uBruit3D : Data3DTexture R8 64³, bruit de valeur tuilable, calculé sur le CPU par tranches.
// Les textures sont posées dans U immédiatement ; la promesse se résout quand la 3D est remplie.
//
// Convention : tous les bruits CPU et les canaux de texture sont dans [0, 1] (moyenne ≈ 0,5),
// sauf perlin2 / fbm2s, signés dans [−1, 1].

import * as THREE from 'three';
import { U } from './uniformes.js';

// ---------------------------------------------------------------------------
// GLSL à insérer (portée globale) dans un shader three (WebGL2). Protégé contre la double inclusion.
//   vec4  b2(vec2 p)                          lecture brute de uBruit2D (tuilable, période 1)
//   float b3(vec3 p)                          lecture de uBruit3D (tuilable, période 1)
//   float fbm3(vec3 p)                        3 lectures de uBruit3D, contraste normalisé [0, 1]
//   float voronoi(vec2 p)                     F1 (canal G)
//   vec3  poidsTriplanaires(vec3 n, float k)  |n|^k normalisés
//   vec4  b2Triplanaire(vec3 p, vec3 n, float echelle)
//   vec3  triplanaire(vec3 p, vec3 n, float echelle)   = b2Triplanaire(...).rgb
// ---------------------------------------------------------------------------
export const GLSL = /* glsl */`
#ifndef BRUIT_PARTAGE
#define BRUIT_PARTAGE
uniform sampler2D uBruit2D;
uniform highp sampler3D uBruit3D;
vec4 b2( vec2 p ) { return texture( uBruit2D, p ); }
float b3( vec3 p ) { return texture( uBruit3D, p ).r; }
float fbm3( vec3 p ) {
	float s = b3( p ) * 0.5 + b3( p * 2.03 + vec3( 0.17, 0.41, 0.29 ) ) * 0.3 + b3( p * 4.07 + vec3( 0.53, 0.11, 0.77 ) ) * 0.2;
	return clamp( 0.5 + ( s - 0.5 ) * 1.55, 0.0, 1.0 );
}
float voronoi( vec2 p ) { return texture( uBruit2D, p ).g; }
vec3 poidsTriplanaires( vec3 n, float k ) {
	vec3 w = pow( abs( n ), vec3( k ) );
	return w / max( w.x + w.y + w.z, 1e-5 );
}
vec4 b2Triplanaire( vec3 p, vec3 n, float echelle ) {
	vec3 w = poidsTriplanaires( n, 4.0 );
	vec3 q = p * echelle;
	return texture( uBruit2D, q.zy ) * w.x + texture( uBruit2D, q.xz ) * w.y + texture( uBruit2D, q.xy ) * w.z;
}
vec3 triplanaire( vec3 p, vec3 n, float echelle ) { return b2Triplanaire( p, n, echelle ).rgb; }
#endif
`;

// ---------------------------------------------------------------------------
// Bruit CPU déterministe
// ---------------------------------------------------------------------------

// Hachage entier (2 à 3 coordonnées + graine) → uint32
function hashI(x, y, z, s) {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(z | 0, 0x1b873593) ^ Math.imul(s | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}
const INV32 = 1 / 4294967296;

// 16 gradients unitaires
const GX = new Float32Array(16), GY = new Float32Array(16);
for (let i = 0; i < 16; i++) {
  const a = (i + 0.5) * Math.PI * 2 / 16;
  GX[i] = Math.cos(a);
  GY[i] = Math.sin(a);
}
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const lerpN = (a, b, t) => a + (b - a) * t;
const modP = (i, p) => ((i % p) + p) % p;

// Bruit de gradient 2D signé ≈ [−1, 1]. `per` > 0 : périodique (tuilable) sur `per` cellules.
export function perlin2(x, y, graine = 0, per = 0) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  let x0 = ix, x1 = ix + 1, y0 = iy, y1 = iy + 1;
  if (per > 0) { x0 = modP(x0, per); x1 = modP(x1, per); y0 = modP(y0, per); y1 = modP(y1, per); }
  const g00 = hashI(x0, y0, 0, graine) & 15, g10 = hashI(x1, y0, 0, graine) & 15;
  const g01 = hashI(x0, y1, 0, graine) & 15, g11 = hashI(x1, y1, 0, graine) & 15;
  const v00 = GX[g00] * fx + GY[g00] * fy;
  const v10 = GX[g10] * (fx - 1) + GY[g10] * fy;
  const v01 = GX[g01] * fx + GY[g01] * (fy - 1);
  const v11 = GX[g11] * (fx - 1) + GY[g11] * (fy - 1);
  const ux = fade(fx), uy = fade(fy);
  return lerpN(lerpN(v00, v10, ux), lerpN(v01, v11, ux), uy) * 1.41421356;
}

// fbm signé ≈ [−1, 1]
export function fbm2s(x, y, oct = 5, graine = 0) {
  let s = 0, a = 1, f = 1, t = 0;
  const n = Math.max(1, Math.min(10, oct | 0));
  for (let o = 0; o < n; o++) {
    s += a * perlin2(x * f + o * 17.13, y * f - o * 9.71, graine + o * 31);
    t += a;
    a *= 0.5;
    f *= 2.0;
  }
  return s / t;
}

// fbm dans [0, 1]
export function fbm2(x, y, oct = 5, graine = 0) {
  return 0.5 + 0.5 * fbm2s(x, y, oct, graine);
}

// Ridged multifractal dans [0, 1] (crêtes à 1)
export function ridged2(x, y, oct = 5, graine = 0) {
  let s = 0, a = 0.5, w = 1, f = 1, t = 0;
  const n = Math.max(1, Math.min(10, oct | 0));
  for (let o = 0; o < n; o++) {
    let v = 1 - Math.abs(perlin2(x * f + o * 5.31, y * f + o * 11.7, graine + 101 + o * 7));
    v = v * v * w;
    w = Math.min(1, Math.max(0, v * 2));
    s += v * a;
    t += a;
    a *= 0.5;
    f *= 2.0;
  }
  return s / t;
}

// Bruit de valeur 3D lisse dans [0, 1]
export function valeur3(x, y, z, graine = 0, per = 0) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = fade(x - ix), fy = fade(y - iy), fz = fade(z - iz);
  let x0 = ix, x1 = ix + 1, y0 = iy, y1 = iy + 1, z0 = iz, z1 = iz + 1;
  if (per > 0) {
    x0 = modP(x0, per); x1 = modP(x1, per); y0 = modP(y0, per);
    y1 = modP(y1, per); z0 = modP(z0, per); z1 = modP(z1, per);
  }
  const c000 = hashI(x0, y0, z0, graine) * INV32, c100 = hashI(x1, y0, z0, graine) * INV32;
  const c010 = hashI(x0, y1, z0, graine) * INV32, c110 = hashI(x1, y1, z0, graine) * INV32;
  const c001 = hashI(x0, y0, z1, graine) * INV32, c101 = hashI(x1, y0, z1, graine) * INV32;
  const c011 = hashI(x0, y1, z1, graine) * INV32, c111 = hashI(x1, y1, z1, graine) * INV32;
  return lerpN(
    lerpN(lerpN(c000, c100, fx), lerpN(c010, c110, fx), fy),
    lerpN(lerpN(c001, c101, fx), lerpN(c011, c111, fx), fy), fz);
}

// Hachage simple exporté (utile pour des tirages déterministes par cellule) → [0, 1)
export function hash2(x, y, graine = 0) {
  return hashI(Math.floor(x), Math.floor(y), 0, graine) * INV32;
}

// ---------------------------------------------------------------------------
// Cuisson GPU de la texture 2D
// ---------------------------------------------------------------------------
const TAILLE_2D = 512;
const TAILLE_3D = 64;

const VERT_CUISSON = /* glsl */`
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }
`;

const FRAG_CUISSON = /* glsl */`
varying vec2 vUv;
vec2 hash22( vec2 p ) {
	vec3 p3 = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
	p3 += dot( p3, p3.yzx + 33.33 );
	return fract( ( p3.xx + p3.yz ) * p3.zy );
}
// bruit de gradient périodique (période per, en cellules)
float gradP( vec2 p, float per, float graine ) {
	vec2 i = floor( p );
	vec2 f = p - i;
	vec2 u = f * f * f * ( f * ( f * 6.0 - 15.0 ) + 10.0 );
	vec2 o = vec2( graine * 17.0, graine * 29.0 );
	vec2 a = mod( i, per ) + o;
	vec2 b = mod( i + vec2( 1.0, 0.0 ), per ) + o;
	vec2 c = mod( i + vec2( 0.0, 1.0 ), per ) + o;
	vec2 d = mod( i + vec2( 1.0, 1.0 ), per ) + o;
	float va = dot( hash22( a ) * 2.0 - 1.0, f );
	float vb = dot( hash22( b ) * 2.0 - 1.0, f - vec2( 1.0, 0.0 ) );
	float vc = dot( hash22( c ) * 2.0 - 1.0, f - vec2( 0.0, 1.0 ) );
	float vd = dot( hash22( d ) * 2.0 - 1.0, f - vec2( 1.0, 1.0 ) );
	return mix( mix( va, vb, u.x ), mix( vc, vd, u.x ), u.y );
}
float fbmP( vec2 uv ) {
	float s = 0.0, a = 1.0, t = 0.0, per = 4.0;
	for ( int o = 0; o < 6; o ++ ) {
		s += a * gradP( uv * per, per, float( o ) );
		t += a; a *= 0.5; per *= 2.0;
	}
	return s / t;
}
float ridgedP( vec2 uv ) {
	float s = 0.0, a = 0.5, w = 1.0, t = 0.0, per = 4.0;
	for ( int o = 0; o < 5; o ++ ) {
		float n = 1.0 - abs( gradP( uv * per, per, 11.0 + float( o ) ) * 1.6 );
		n = clamp( n, 0.0, 1.0 );
		n *= n;
		n *= w;
		w = clamp( n * 2.0, 0.0, 1.0 );
		s += n * a; t += a; a *= 0.5; per *= 2.0;
	}
	return s / t;
}
vec2 voronoiP( vec2 uv, float n ) {
	vec2 p = uv * n;
	vec2 i = floor( p );
	vec2 f = p - i;
	float f1 = 8.0, f2 = 8.0;
	for ( int y = -1; y <= 1; y ++ ) {
		for ( int x = -1; x <= 1; x ++ ) {
			vec2 g = vec2( float( x ), float( y ) );
			vec2 c = mod( i + g, n );
			vec2 o = hash22( c + vec2( 71.0, 113.0 ) );
			vec2 r = g + o - f;
			float d = dot( r, r );
			if ( d < f1 ) { f2 = f1; f1 = d; }
			else if ( d < f2 ) { f2 = d; }
		}
	}
	return vec2( sqrt( f1 ), sqrt( f2 ) );
}
void main() {
	float fb = clamp( 0.5 + fbmP( vUv ) * 1.3, 0.0, 1.0 );
	vec2 v = voronoiP( vUv, 8.0 );
	float rg = clamp( ridgedP( vUv ) * 1.15, 0.0, 1.0 );
	gl_FragColor = vec4( fb, clamp( v.x, 0.0, 1.0 ), clamp( v.y - v.x, 0.0, 1.0 ), rg );
}
`;

function cuire2D(renderer) {
  const rt = new THREE.WebGLRenderTarget(TAILLE_2D, TAILLE_2D, {
    type: THREE.UnsignedByteType,
    format: THREE.RGBAFormat,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    magFilter: THREE.LinearFilter,
    minFilter: THREE.LinearMipmapLinearFilter,
    generateMipmaps: true,
    depthBuffer: false,
    stencilBuffer: false,
  });
  rt.texture.name = 'bruit2D';
  try {
    rt.texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  } catch (e) { /* facultatif */ }

  const scene = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const geo = new THREE.PlaneGeometry(2, 2);
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT_CUISSON,
    fragmentShader: FRAG_CUISSON,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const quad = new THREE.Mesh(geo, mat);
  quad.frustumCulled = false;
  scene.add(quad);

  const avant = renderer.getRenderTarget();
  const autoClear = renderer.autoClear;
  try {
    renderer.autoClear = true;
    renderer.setRenderTarget(rt);
    renderer.render(scene, cam);
  } finally {
    renderer.setRenderTarget(avant);
    renderer.autoClear = autoClear;
    geo.dispose();
    mat.dispose();
  }
  return rt.texture;
}

// Repli CPU (très rare : échec de la cuisson GPU). 128², tuilable.
function bruit2DCPU() {
  const N = 128;
  const data = new Uint8Array(N * N * 4);
  const pts = [];
  const C = 8;
  for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) {
    pts.push([i + hashI(i, j, 0, 71) * INV32, j + hashI(i, j, 0, 113) * INV32]);
  }
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = (x + 0.5) / N, v = (y + 0.5) / N;
      // fbm périodique
      let s = 0, a = 1, t = 0, per = 4;
      for (let o = 0; o < 5; o++) { s += a * perlin2(u * per, v * per, o, per); t += a; a *= 0.5; per *= 2; }
      const fb = Math.min(1, Math.max(0, 0.5 + (s / t) * 0.65));
      // ridged périodique
      let r = 0, ar = 0.5, w = 1, tr = 0; per = 4;
      for (let o = 0; o < 4; o++) {
        let n = 1 - Math.abs(perlin2(u * per, v * per, 11 + o, per) * 0.8);
        n = Math.min(1, Math.max(0, n)); n *= n * w; w = Math.min(1, n * 2);
        r += n * ar; tr += ar; ar *= 0.5; per *= 2;
      }
      // Voronoï périodique
      const px = u * C, py = v * C;
      const cx = Math.floor(px), cy = Math.floor(py);
      let f1 = 9, f2 = 9;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const gi = modP(cx + dx, C), gj = modP(cy + dy, C);
        const p = pts[gj * C + gi];
        const qx = cx + dx + (p[0] - gi) - px, qy = cy + dy + (p[1] - gj) - py;
        const d = qx * qx + qy * qy;
        if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
      }
      f1 = Math.sqrt(f1); f2 = Math.sqrt(f2);
      const k = (y * N + x) * 4;
      data[k] = fb * 255;
      data[k + 1] = Math.min(1, f1) * 255;
      data[k + 2] = Math.min(1, f2 - f1) * 255;
      data[k + 3] = Math.min(1, r / tr) * 255;
    }
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.name = 'bruit2D-cpu';
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------
// Texture 3D (CPU, par tranches)
// ---------------------------------------------------------------------------
function creerTexture3D() {
  const N = TAILLE_3D;
  const tex = new THREE.Data3DTexture(new Uint8Array(N * N * N), N, N, N);
  tex.format = THREE.RedFormat;
  tex.type = THREE.UnsignedByteType;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = tex.wrapR = THREE.RepeatWrapping;
  tex.generateMipmaps = false;
  tex.unpackAlignment = 1;
  tex.name = 'bruit3D';
  return tex;
}

const cederTache = () => new Promise((r) => {
  try {
    if (globalThis.scheduler && typeof globalThis.scheduler.yield === 'function') {
      globalThis.scheduler.yield().then(r, () => setTimeout(r, 0));
      return;
    }
  } catch (e) { /* repli */ }
  setTimeout(r, 0);
});

async function remplir3D(tex) {
  const N = TAILLE_3D;
  const brut = new Float32Array(N * N * N);
  let mn = Infinity, mx = -Infinity;
  let t0 = performance.now();
  for (let z = 0; z < N; z++) {
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const u = (x + 0.5) / N, v = (y + 0.5) / N, w = (z + 0.5) / N;
        // deux octaves périodiques : 4 et 8 cellules par période
        const n = valeur3(u * 4, v * 4, w * 4, 7, 4) * 0.68 + valeur3(u * 8, v * 8, w * 8, 19, 8) * 0.32;
        brut[(z * N + y) * N + x] = n;
        if (n < mn) mn = n;
        if (n > mx) mx = n;
      }
    }
    // rend la main environ toutes les 8 ms
    if (performance.now() - t0 > 8) {
      await cederTache();
      t0 = performance.now();
    }
  }
  const data = tex.image.data;
  const k = 255 / Math.max(1e-6, mx - mn);
  for (let i = 0; i < brut.length; i++) data[i] = Math.round((brut[i] - mn) * k);
  tex.needsUpdate = true;
}

let promesseBruits = null;

export function creerBruits(renderer) {
  if (promesseBruits) return promesseBruits;
  // 2D : cuisson GPU, repli CPU
  if (!U.uBruit2D.value) {
    try {
      U.uBruit2D.value = cuire2D(renderer);
    } catch (e) {
      console.warn('[bruit] cuisson GPU impossible, repli CPU :', e);
      U.uBruit2D.value = bruit2DCPU();
    }
  }
  // 3D : posée tout de suite (noire tant qu'elle n'est pas remplie)
  const tex3 = U.uBruit3D.value || creerTexture3D();
  U.uBruit3D.value = tex3;
  promesseBruits = remplir3D(tex3)
    .catch((e) => console.warn('[bruit] texture 3D :', e))
    .then(() => ({ bruit2D: U.uBruit2D.value, bruit3D: tex3 }));
  return promesseBruits;
}
