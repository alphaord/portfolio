// =====================================================================================
// plateau-video.js : le décor du monde « Vidéo & chaîne » (17/12/2026, demande de Paul : « ça fait très plat »)
//   creerPlateau   un vrai plateau de tournage : fond sombre avec halos rouges, faisceaux de projecteurs qui balaient
//                  doucement, sol brillant quadrillé où se reflètent les écrans. 2 programmes, 2 appels de dessin.
//   geoArrondie    face à coins arrondis, UV de 0 à 1 (aucun coin transparent qui masquerait ce qui est derrière)
//   textureHalo    lueur douce d'un écran (posée derrière, en addition)
// =====================================================================================
import * as THREE from 'three';

// Couleur de l'air par direction : partagée par le fond et l'horizon du sol (raccord invisible)
const AIR = /* glsl */`
uniform float uTemps;
uniform vec3 uNuit, uProche, uLueur, uRose;
float cloche(float x, float c, float l) { float d = (x - c) / l; return exp(-d * d); }
float ecartAngle(float a, float b) { return abs(mod(a - b + 3.14159265, 6.2831853) - 3.14159265); }
vec3 air(float az, float el) {
  vec3 col = mix(uProche, uNuit, smoothstep(-0.02, 0.55, el));
  // trois foyers rouges (un derrière chaque station) et une pointe de rose
  float h = exp(-pow(max(el, 0.0) / 0.26, 1.4));
  float d1 = ecartAngle(az, 0.10), d2 = ecartAngle(az, -0.86), d3 = ecartAngle(az, 0.86), d4 = ecartAngle(az, 0.42);
  col += uLueur * h * (0.20 * exp(-d1 * d1 * 7.0) + 0.20 * exp(-d2 * d2 * 7.0) + 0.20 * exp(-d3 * d3 * 7.0));
  col += uRose * h * 0.07 * exp(-d4 * d4 * 16.0);
  return col;
}
`;
const FOND_VS = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = (modelMatrix * vec4(position, 0.0)).xyz;
  vec4 c = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0);
  gl_Position = c.xyww;                       // à l'infini : toujours derrière tout
}
`;
const FOND_FS = /* glsl */`
varying vec3 vDir;
${AIR}
// un faisceau : sommet en haut (az0, 0.95), il descend en s'élargissant et balaie lentement
float faisceau(float az, float el, float az0, float penche, float vit, float ph) {
  float bas = 0.95 - el;
  if (bas <= 0.0) return 0.0;
  float axe = az0 + (penche + 0.16 * sin(uTemps * vit + ph)) * bas;
  float l = 0.006 + 0.052 * bas;
  float d = ecartAngle(az, axe) / l;
  return exp(-d * d * 1.6) * smoothstep(1.25, 0.25, bas) * smoothstep(0.0, 0.16, bas);
}
void main() {
  vec3 d = normalize(vDir);
  float az = atan(d.x, -d.z), el = asin(clamp(d.y, -1.0, 1.0));
  vec3 col = air(az, el);
#ifdef FAISCEAUX
  float f = faisceau(az, el, -1.25, 0.35, 0.21, 0.0) + faisceau(az, el, -0.62, -0.30, 0.17, 1.9)
          + faisceau(az, el, -0.18, -0.34, 0.19, 3.1) + faisceau(az, el, 0.40, 0.30, 0.16, 4.4)
          + faisceau(az, el, 0.72, -0.28, 0.20, 5.2) + faisceau(az, el, 1.28, -0.36, 0.18, 0.8);
  col += mix(uLueur, vec3(1.0, 0.62, 0.58), 0.45) * f * 0.42;
#endif
  // grain très léger : pas de bandes dans les dégradés sombres
  col += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.006;
  gl_FragColor = vec4(max(col, 0.0), 1.0);
}
`;
const SOL_VS = /* glsl */`
varying vec3 vMonde;
void main() {
  vec4 m = modelMatrix * vec4(position, 1.0);
  vMonde = m.xyz;
  gl_Position = projectionMatrix * viewMatrix * m;
}
`;
const SOL_FS = /* glsl */`
varying vec3 vMonde;
uniform vec4 uFlaques[NB];       // x, z (monde), largeur, force
uniform vec3 uTeintes[NB];
uniform vec3 uSol;
${AIR}
float trame(vec2 p, float pas) {
  vec2 q = p / pas, w = max(fwidth(q), vec2(1e-5)), d = abs(fract(q + 0.5) - 0.5) / w;
  vec2 l = 1.0 - smoothstep(vec2(0.2), vec2(1.2), d);
  return max(l.x, l.y) * (1.0 - smoothstep(0.12, 0.45, max(w.x, w.y)));
}
void main() {
  vec3 v = vMonde - cameraPosition;
  float dist = length(v.xz);
  vec3 ciel = air(atan(v.x, -v.z), 0.0);
  vec3 col = uSol;
  // reflet de l'air dans le sol verni : plus fort en vue rasante
  float rase = pow(1.0 - clamp(-v.y / max(length(v), 1e-3), 0.0, 1.0), 3.0);
  col += ciel * (0.10 + 0.60 * rase);
  // reflets des écrans : une traînée du pied de l'écran vers l'œil, qui s'étale
  for (int i = 0; i < NB; i++) {
    vec2 a = uFlaques[i].xy, b = cameraPosition.xz - a;
    float L = max(length(b), 1e-3);
    vec2 u = b / L, r = vMonde.xz - a;
    float s = dot(r, u), t = abs(r.x * u.y - r.y * u.x);
    float larg = uFlaques[i].z * (1.0 + 0.10 * max(s, 0.0));
    float k = exp(-pow(t / larg, 2.0) * 1.8) * smoothstep(-1.6, 0.6, s) * exp(-max(s, 0.0) * 0.26);
    col += uTeintes[i] * k * uFlaques[i].w;
  }
  col += (uLueur * 0.5 + 0.05) * trame(vMonde.xz, 2.0) * 0.16 * exp(-dist * 0.028);
  col = mix(ciel, col, exp(-dist * dist * 0.00055));
  gl_FragColor = vec4(col, 1.0);
}
`;

// flaques : [{ x, z, largeur, force, teinte }] en coordonnées du chapitre ; decalage : position monde du chapitre
export function creerPlateau({ flaques, basse, reduit, couleurs }) {
  const groupe = new THREE.Group();
  groupe.name = 'video-plateau';
  const c = (h) => new THREE.Color(h);
  const air = () => ({
    uTemps: { value: 0 }, uNuit: { value: c(couleurs.nuit) }, uProche: { value: c(couleurs.proche) },
    uLueur: { value: c(couleurs.lueur) }, uRose: { value: c(couleurs.rose) },
  });
  const matFond = new THREE.ShaderMaterial({
    uniforms: air(), vertexShader: FOND_VS, fragmentShader: FOND_FS, side: THREE.BackSide, depthWrite: false, fog: false,
    defines: basse ? {} : { FAISCEAUX: 1 },
  });
  const fond = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), matFond);
  fond.name = 'video-plateau-fond';
  fond.frustumCulled = false;
  fond.renderOrder = -20;
  fond.raycast = () => {};
  const matSol = new THREE.ShaderMaterial({
    uniforms: Object.assign(air(), {
      uSol: { value: c(couleurs.sol) },
      uFlaques: { value: flaques.map((f) => new THREE.Vector4(f.x, f.z, f.largeur, f.force)) },
      uTeintes: { value: flaques.map((f) => c(f.teinte)) },
    }),
    vertexShader: SOL_VS, fragmentShader: SOL_FS, defines: { NB: flaques.length }, fog: false,
  });
  const geoSol = new THREE.PlaneGeometry(240, 240).rotateX(-Math.PI / 2);
  const sol = new THREE.Mesh(geoSol, matSol);
  sol.name = 'video-plateau-sol';
  sol.position.set(0, -0.02, -16);
  sol.renderOrder = -10;
  sol.raycast = () => {};
  groupe.add(fond, sol);
  const _v = new THREE.Vector3();
  let pose = '';
  return {
    groupe,
    update(t) {
      if (!reduit) matFond.uniforms.uTemps.value = t % 4096;
      // le chapitre peut être posé ailleurs dans le monde : les reflets suivent
      groupe.getWorldPosition(_v);
      const cle = _v.x.toFixed(3) + ',' + _v.z.toFixed(3);
      if (cle !== pose) {
        pose = cle;
        flaques.forEach((f, i) => matSol.uniforms.uFlaques.value[i].set(f.x + _v.x, f.z + _v.z, f.largeur, f.force));
      }
    },
    dispose() { fond.geometry.dispose(); geoSol.dispose(); matFond.dispose(); matSol.dispose(); },
  };
}

export function formeArrondie(l, h, r) {
  const s = new THREE.Shape(), x = -l / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + l - r, y); s.absarc(x + l - r, y + r, r, -Math.PI / 2, 0);
  s.lineTo(x + l, y + h - r); s.absarc(x + l - r, y + h - r, r, 0, Math.PI / 2);
  s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
  s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
  return s;
}
// uv : [u0, v0, u1, v1] (case d'un atlas), image entière par défaut
export function geoArrondie(l, h, r, segments = 6, uv = [0, 0, 1, 1]) {
  const g = new THREE.ShapeGeometry(formeArrondie(l, h, r), segments);
  const p = g.attributes.position, t = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    t.setXY(i, uv[0] + (p.getX(i) / l + 0.5) * (uv[2] - uv[0]), uv[1] + (p.getY(i) / h + 0.5) * (uv[3] - uv[1]));
  }
  return g;
}
// dalle à coins arrondis et arête biseautée : face avant à z = ep / 2
export function geoDalle(l, h, r, ep, basse) {
  const b = Math.min(0.02, ep * 0.3);
  const g = new THREE.ExtrudeGeometry(formeArrondie(l - 2 * b, h - 2 * b, Math.max(0.01, r - b)), {
    depth: Math.max(0.001, ep - 2 * b), bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: basse ? 1 : 2, curveSegments: basse ? 3 : 6,
  });
  g.translate(0, 0, -ep / 2 + b);
  return g;
}

// Halo : ovale flou blanc sur transparent (cloche), à poser en addition derrière un écran
export function textureHalo() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d'), im = g.createImageData(128, 128);
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 128; x++) {
      const dx = (x / 127 - 0.5) * 2, dy = (y / 127 - 0.5) * 2;
      const d = Math.min(1, Math.sqrt(dx * dx + dy * dy + 0.8 * dx * dx * dy * dy));
      const i = (y * 128 + x) * 4;
      im.data[i] = im.data[i + 1] = im.data[i + 2] = 255;
      im.data[i + 3] = Math.round(255 * Math.exp(-3.4 * d * d) * (1 - d * d) );
    }
  }
  g.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
