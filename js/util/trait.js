// =====================================================================================
//  util/trait.js : le Trait, foudre d'or en fusion figée (élément signature du site).
//  - se dessine au défilement (setProgression), pointe chauffée à blanc qui crépite ;
//  - refroidit derrière sa pointe : blanc-or → or en fusion sur 6 m, puis lueur de base
//    sous une croûte sombre craquelée dont les fissures restent vives ;
//  - trait calligraphique : épais quand il descend, fin quand il monte (sauf en état etincelant) ;
//  - états air / roche / eau (la trempe, bleu glace pulsé) / veine (or orangé ondulant) /
//    studio (v3 : or lisible sur fond blanc, sans halo ni étincelles ; repli, plus utilisé) /
//    etincelant (mode sombre, 02/12 : jaune #FFD60A en HDR, halo additif, étincelles ; LIGNE UNIFORME) ;
//  - ligne uniforme (uniform uUniforme, 1 en état etincelant, 0 ailleurs : les autres états sont inchangés) :
//    un seul rayon monde (ni pleins et déliés, ni ondulation, ni section aplatie), plafonné en angle à
//    l'écran (de près, jamais de grosse corde), luminosité constante (ni marbrure ni pulsation, exposition
//    fixe), zone chaude réduite à la pointe, brouillard atténué, halo de largeur et d'intensité égales,
//    sans pli aux coudes ;
//  - halo additif (face caméra en l'air, couché sur le sol pour les fissures) ;
//  - gerbe d'étincelles étirées par leur vitesse, et éclat étoilé sur la pointe ;
//  - paillettes (uniform uPaillettes) : points blancs qui scintillent sur le corps ; 0 dans tous les états
//    depuis la ligne uniforme (elles marbraient la luminosité du corps).
//  Trois appels de dessin par Trait (tube, halo, étincelles + éclat), trois programmes pour
//  tout le site (tous les Traits et branches partagent les mêmes shaders).
// =====================================================================================
import * as THREE from 'three';

const PAS = 0.25;              // rééchantillonnage (m)
const HALO_SOL_MAX = 2.0;      // demi-largeur pré-calculée du halo couché (m)
// OMEGA (ligne uniforme) : rayon monde unique de l'état etincelant (option rayonUniforme pour le surcharger) et
// rayon angulaire maximal à l'écran. uProjEchelle = H / (2·tan(fov/2)) : la largeur plafonnée vaut
// ANGLE_UNI / tan(fov/2) de la hauteur de l'image, soit ≈ 1,5 % avec le fov 34-35° des stations (≈ 16 px de
// diamètre sur 1080 px, ≈ 0,8 % en portrait où le fov s'ouvre vers 59°), quelle que soit la résolution.
// Bascule à RAYON_UNI / ANGLE_UNI ≈ 22 m : en deçà (les stations voient la ligne de ≈ 3 à 22 m), épaisseur
// écran constante ; au-delà, elle s'affine avec la perspective jusqu'au minimum rayonMinPx (≈ 107 m).
// (0,0075 rad donnait ≈ 2,5 % de la hauteur, ≈ 26 px : déjà une corde épaisse.)
const RAYON_UNI = 0.10;        // m
const ANGLE_UNI = 0.0045;      // rad
const V_HAUT = new THREE.Vector3(0, 1, 0);
const V_X = new THREE.Vector3(1, 0, 0);

// ---------------------------------------------------------------- aléatoire déterministe

function creerRng(graine) {
  let a = (Math.floor(Number(graine) || 1) * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const lisse = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const amortir = (a, b, l, dt) => b + (a - b) * Math.exp(-l * dt);

function versV3(p) {
  if (p && p.isVector3) return p.clone();
  if (Array.isArray(p)) return new THREE.Vector3(+p[0] || 0, +p[1] || 0, +p[2] || 0);
  if (p && typeof p === 'object') return new THREE.Vector3(+p.x || 0, +p.y || 0, +p.z || 0);
  return new THREE.Vector3();
}

// ---------------------------------------------------------------- palette des états
// Couleurs sRGB × multiplicateur HDR (la composante max reste ≤ 1 avant multiplication).

const DEF_ETATS = {
  air: {
    fusion: ['#FFB21E', 3.0], chaud: ['#FFE7A3', 6.0], pointe: ['#FFF8EA', 8.0], croute: ['#8A5208', 0.4],
    seuil: 0.55, lueur: 0.4, pulsation: 0, ondulation: 0, braise: 0.28,
    halo: ['#FFB21E', 1], haloIntensite: 0.14, haloLargeur: 0.45, haloSol: 0.5,
    etinA: ['#FFE7A3', 6.0], etinB: ['#FFB21E', 3.0],
    gravite: -9.8, frein: 0.7, montee: 1.6, vitMin: 1.2, vitMax: 5.5, vieMin: 0.35, vieMax: 1.0, trainee: 0.035,
    ui: '#D8B66A', lumiere: '#FFB21E',
  },
  roche: {
    fusion: ['#FFB21E', 3.0], chaud: ['#FFE7A3', 6.0], pointe: ['#FFF8EA', 8.0], croute: ['#8A5208', 0.4],
    seuil: 0.55, lueur: 0.4, pulsation: 0, ondulation: 0, braise: 0.28,
    halo: ['#FFB21E', 1], haloIntensite: 0.16, haloLargeur: 0.45, haloSol: 0.5,
    etinA: ['#FFE7A3', 6.0], etinB: ['#FFB21E', 3.0],
    gravite: -9.8, frein: 0.8, montee: 1.9, vitMin: 1.0, vitMax: 4.8, vieMin: 0.35, vieMax: 0.95, trainee: 0.035,
    ui: '#D8B66A', lumiere: '#FFB21E',
  },
  // LA TREMPE : filament refroidi bleu glace, croûte plus étendue, pulsation à 0,8 Hz
  eau: {
    fusion: ['#9FD8FF', 2.5], chaud: ['#DDF3FF', 5.0], pointe: ['#F2FAFF', 7.0], croute: ['#0A1C2A', 0.4],
    seuil: 0.45, lueur: 0.42, pulsation: 1, ondulation: 0, braise: 0.08,
    halo: ['#9FD8FF', 1], haloIntensite: 0.24, haloLargeur: 0.7, haloSol: 0.55,
    etinA: ['#F2FAFF', 4.0], etinB: ['#9FD8FF', 2.2],
    gravite: 1.1, frein: 2.2, montee: 0.4, vitMin: 0.3, vitMax: 1.3, vieMin: 1.0, vieMax: 2.2, trainee: 0.07,
    ui: '#9FD8FF', lumiere: '#9FD8FF',
  },
  // or rallumé sous l'eau : émissif × 0,7, halo plus large, épaisseur ondulante
  veine: {
    fusion: ['#FF8A2A', 2.1], chaud: ['#FFB21E', 4.2], pointe: ['#FFE7A3', 5.6], croute: ['#5A2E06', 0.3],
    seuil: 0.58, lueur: 0.42, pulsation: 0.22, ondulation: 1, braise: 0.22,
    halo: ['#FF8A2A', 1], haloIntensite: 0.18, haloLargeur: 1.25, haloSol: 0.9,
    etinA: ['#FFE7A3', 4.5], etinB: ['#FF8A2A', 2.2],
    gravite: 0.7, frein: 2.0, montee: 0.3, vitMin: 0.3, vitMax: 1.2, vieMin: 0.9, vieMax: 1.8, trainee: 0.06,
    ui: '#D8B66A', lumiere: '#FF9A3A',
  },
  // STUDIO (SPEC_V3 §1.7) : l'or lisible sur fond blanc. Corps d'or saturé (≤ 1,1 : pas de bloom),
  // croûte brune (bord ≥ 3:1 sur #F4F5F7), seule la pointe dépasse le seuil du bloom. Halo additif et
  // étincelles invisibles sur blanc : éteints (haloIntensite 0 ; les chapitres passent etincelles: false).
  studio: {
    // OMEGA (test navigateur) : la croûte brune craquelée et la lueur de base à 0,4 donnaient un tronc marron
    // boueux sur blanc. Studio = or propre : aucune croûte (seuil hors d'atteinte), métal à pleine lueur.
    fusion: ['#F2AE14', 1.05], chaud: ['#F8C640', 1.1], pointe: ['#FFF1C8', 1.8], croute: ['#C88A00', 1.0],
    seuil: 9.0, lueur: 1.0, pulsation: 0, ondulation: 0, braise: 0,
    halo: ['#E39B00', 1], haloIntensite: 0, haloLargeur: 0.45, haloSol: 0.5,
    etinA: ['#F6BE2C', 1.0], etinB: ['#E39B00', 1.0],
    gravite: -9.8, frein: 0.7, montee: 1.6, vitMin: 1.2, vitMax: 5.5, vieMin: 0.35, vieMax: 1.0, trainee: 0.035,
    ui: '#8A5208', lumiere: '#FFB21E',
  },
  // ÉTINCELANT (charte sombre, 02/12) : la ligne qu'on suit, jaune vif qui brille sur fond sombre.
  // Corps #FFD60A × 2,8 (au-dessus du seuil effectif du bloom ≈ 1,2 : il fleurit), cœur chaud #FFF06A × 5,
  // pointe blanche × 8. Aucune croûte (seuil hors d'atteinte, comme studio : jamais de brun), métal à pleine
  // lueur. Halo additif #FFC700 nettement visible, étincelles dorées (les chapitres passent etincelles: true).
  // OMEGA (sombre) : croûte posée sur le jaune du corps (et non brune) : même pendant un fondu d'état depuis
  // studio, aucune plaque sombre ne peut apparaître.
  // OMEGA (ligne uniforme) : uniforme 1 : épaisseur constante et luminosité homogène sur toute la ligne (voir
  // l'en-tête et TUBE_VS / TUBE_FS / HALO_VS / HALO_FS). paillettes 0,3 → 0 : leurs points blancs aléatoires
  // marbraient le corps. Le corps reste #FFD60A × 2,8 (luminance ≈ 1,94, × 1,15 d'exposition × 0,92 au bord
  // ≈ 2,06 : au-dessus du seuil effectif du bloom 0,95 × 1,5 ≈ 1,43 partout, y compris sur les pixels de bord
  // couverts à 70 % et sur une ligne fine de 2 px lue en demi-résolution), la pointe reste blanche.
  etincelant: {
    fusion: ['#FFD60A', 2.8], chaud: ['#FFF06A', 5.0], pointe: ['#FFFFFF', 8.0], croute: ['#FFD60A', 1.0],
    seuil: 9.0, lueur: 1.0, pulsation: 0, ondulation: 0, braise: 0,
    halo: ['#FFC700', 1], haloIntensite: 0.25, haloLargeur: 0.55, haloSol: 0.5,
    etinA: ['#FFF5B0', 6.0], etinB: ['#FFD60A', 3.0],
    gravite: -9.8, frein: 0.7, montee: 1.6, vitMin: 1.2, vitMax: 5.5, vieMin: 0.35, vieMax: 1.0, trainee: 0.035,
    paillettes: 0, uniforme: 1,
    ui: '#FFD60A', lumiere: '#FFD60A',
  },
};

function preparerEtat(d) {
  const c = (v) => new THREE.Color(v[0]).multiplyScalar(v[1]);
  return {
    fusion: c(d.fusion), chaud: c(d.chaud), pointe: c(d.pointe), croute: c(d.croute),
    halo: c(d.halo), etinA: c(d.etinA), etinB: c(d.etinB), lumiere: new THREE.Color(d.lumiere),
    seuil: d.seuil, lueur: d.lueur, pulsation: d.pulsation, ondulation: d.ondulation, braise: d.braise,
    paillettes: d.paillettes || 0,      // clé présente dans TOUS les états (melangerEtats interpole les nombres)
    uniforme: d.uniforme || 0,          // OMEGA (ligne uniforme) : idem, 0 sauf etincelant (setEtat reste fluide)
    haloIntensite: d.haloIntensite, haloLargeur: d.haloLargeur, haloSol: d.haloSol,
    gravite: d.gravite, frein: d.frein, montee: d.montee, vitMin: d.vitMin, vitMax: d.vitMax,
    vieMin: d.vieMin, vieMax: d.vieMax, trainee: d.trainee, ui: d.ui,
  };
}
const ETATS = {};
for (const nom of Object.keys(DEF_ETATS)) ETATS[nom] = preparerEtat(DEF_ETATS[nom]);

function copierEtat(src, dst) {
  for (const k of Object.keys(src)) {
    const v = src[k];
    if (v && v.isColor) { if (dst[k] && dst[k].isColor) dst[k].copy(v); else dst[k] = v.clone(); } else dst[k] = v;
  }
  return dst;
}
function melangerEtats(a, b, k, out) {
  for (const key of Object.keys(b)) {
    const va = a[key], vb = b[key];
    if (vb && vb.isColor) out[key].copy(va).lerp(vb, k);
    else if (typeof vb === 'number') out[key] = va + (vb - va) * k;
    else out[key] = k < 0.5 ? va : vb;
  }
  return out;
}

// ---------------------------------------------------------------- GLSL

const GLSL_BRUIT = /* glsl */`
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
// bruit de valeur, périodique en y (période P, en cellules)
float bruitP(vec2 p, float P) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float y0 = mod(i.y, P);
  float y1 = mod(i.y + 1.0, P);
  float a = hash12(vec2(i.x, y0));
  float b = hash12(vec2(i.x + 1.0, y0));
  float c = hash12(vec2(i.x, y1));
  float d = hash12(vec2(i.x + 1.0, y1));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbmP(vec2 p, float P) {
  float v = 0.5 * bruitP(p, P);
  v += 0.25 * bruitP(p * 2.0 + vec2(17.3, 0.0), P * 2.0);
  v += 0.125 * bruitP(p * 4.0 + vec2(41.7, 0.0), P * 4.0);
  return v / 0.875;
}
// cellules de Voronoï périodiques en y : (F1, F2 − F1, identifiant de la cellule)
vec3 voronoiP(vec2 p, float P) {
  vec2 n = floor(p);
  vec2 f = fract(p);
  float f1 = 8.0;
  float f2 = 8.0;
  float id = 0.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 c = n + g;
      c.y = mod(c.y, P);
      vec2 o = hash22(c);
      vec2 r = g + o * 0.85 + 0.075 - f;
      float d = dot(r, r);
      if (d < f1) { f2 = f1; f1 = d; id = o.x; } else if (d < f2) { f2 = d; }
    }
  }
  f1 = sqrt(f1);
  return vec3(f1, sqrt(f2) - f1, id);
}
`;

// --- tube

const TUBE_VS = /* glsl */`
uniform float uProgression;
uniform float uLongueur;
uniform float uTemps;
uniform float uProjEchelle;
uniform float uRayonMinPx;
uniform float uOndulation;
uniform float uUniforme;   // OMEGA (ligne uniforme) : 0 = comportement d'origine, 1 = ligne uniforme (etincelant)
uniform float uRayonUni;   // rayon monde unique (m)
uniform float uAngleMax;   // rayon angulaire maximal à l'écran (rad)
attribute vec3 aCentre;
attribute vec3 aDir;
attribute float aU;
attribute float aR;
attribute float aSol;
attribute float aAngle;
varying float vU;
varying float vAngle;
varying float vSol;
varying float vExpo;
varying float vKUni;       // OMEGA (ligne uniforme) : rapport plafond angulaire / rayon monde (1 hors ligne uniforme)
varying vec3 vNormale;
varying vec3 vVue;
#include <fog_pars_vertex>
void main() {
  vec4 centreMonde = modelMatrix * vec4(aCentre, 1.0);
  float dist = distance(cameraPosition, centreMonde.xyz);
  // OMEGA (ligne uniforme) : profondeur de vue (taille écran = r · uProjEchelle / prof). Avec la distance
  // euclidienne, la ligne plafonnée s'épaississait vers les bords de l'image (÷ cosinus de l'angle hors axe : + 14 % au bord en 16:9)
  float prof = max(-(viewMatrix * centreMonde).z, 1e-3);
  float s = aU * uLongueur;
  float derriere = (uProgression - aU) * uLongueur;
  // veine : l'épaisseur respire
  float r = aR * (1.0 + 0.22 * uOndulation * sin(s * 2.3 - uTemps * 1.8));
  // OMEGA (ligne uniforme) : un seul rayon monde sur toute la ligne (aR porte les pleins et déliés ×2,5 et
  // l'ondulation ±11 % figés dans la géométrie : ignorés)
  r = mix(r, uRayonUni, uUniforme);
  // épaisseur minimale à l'écran : le Trait ne disparaît jamais au loin
  float rMinEcran = mix(dist, prof, uUniforme) * uRayonMinPx / max(uProjEchelle, 1.0);
  float rEff = max(r, rMinEcran);
  // exposition propre au Trait : pleine quand il est fin à l'écran (belle lueur au loin),
  // adoucie quand il couvre beaucoup de pixels (gros plan lisible, sans voile de bloom)
  float rPx = rEff * uProjEchelle / max(dist, 1e-3);
  vExpo = mix(0.55, 1.0, clamp(r / max(rEff, 1e-5), 0.0, 1.0))
        * max(0.2, 1.0 / (1.0 + 0.15 * max(0.0, rPx - 4.0)));
  // OMEGA (ligne uniforme) : plafond angulaire (rEff ≤ prof · uAngleMax : de près, la ligne garde la même
  // épaisseur à l'écran au lieu de devenir une grosse corde), minimum écran conservé ; exposition FIXE 1,15 :
  // l'ancienne variait de 0,2 à 1 avec la distance et faisait passer des tronçons sous le seuil du bloom
  // (orangés, sans éclat) ; la borne écran suffit désormais à éviter le voile de bloom de près.
  // OMEGA (test navigateur) : 0,9 et non 1,15. À 1,15 le cœur était surexposé (jaune citron flou, bloom très
  // large). Le passe-haut du bloom est désormais progressif (smoothWidth 0,5 dans post.js) : à 0,9 la ligne
  // fleurit doucement et uniformément, bords compris, sans pointillés ni bords orangés.
  rEff = mix(rEff, max(min(r, prof * uAngleMax), rMinEcran), uUniforme);
  vExpo = mix(vExpo, 0.9, uUniforme);
  // OMEGA (ligne uniforme) : sous la bascule (≈ 22 m), les longueurs de pointe suivent le plafond angulaire
  // (kUni = largeur plafonnée / largeur monde) : l'effilement garde la même proportion à l'écran au lieu de
  // s'étirer sur des centaines de pixels de près (0,7 m à 4 m ≈ 300 px pour une ligne de 16 px)
  float kUni = mix(1.0, clamp(prof * uAngleMax / max(uRayonUni, 1e-5), 0.1, 1.0), uUniforme);
  vKUni = kUni;
  // pointe en aiguille (effilée sur 0,7 m) et départ effilé
  rEff *= pow(clamp(derriere / (0.7 * kUni), 0.0, 1.0), 0.55) * pow(clamp(s / (0.45 * kUni), 0.0, 1.0), 0.5);
  // incrusté dans le sol : section aplatie et élargie
  // OMEGA (ligne uniforme) : jamais aplatie (en etincelant, autoPlat couchait les segments horizontaux :
  // ×1,3 de large, ×0,38 de haut, donc plus fins de profil et plus larges en fuite que les autres)
  float solT = aSol * (1.0 - uUniforme);
  vec3 echelle = vec3(mix(1.0, 1.3, solT), mix(1.0, 0.38, solT), mix(1.0, 1.3, solT));
  vec3 centre = aCentre;
  centre.xz += uOndulation * 0.045 * vec2(sin(s * 1.3 + uTemps * 1.1), cos(s * 1.7 - uTemps * 0.9));
  vec3 p = centre + aDir * echelle * rEff;
  vec3 n = normalize(normal / echelle);
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  vNormale = normalize(normalMatrix * n);
  vVue = -mvPosition.xyz;
  vU = aU;
  vAngle = aAngle;
  vSol = aSol;
  #include <fog_vertex>
}
`;

const TUBE_FS = /* glsl */`
uniform float uProgression;
uniform float uLongueur;
uniform float uTemps;
uniform float uChaleur;
uniform float uPulsation;
uniform float uSeuilCroute;
uniform float uLueur;
uniform float uBraise;
uniform float uFlash;
uniform float uPaillettes;
uniform float uUniforme;   // OMEGA (ligne uniforme) : 0 = comportement d'origine, 1 = ligne uniforme (etincelant)
uniform vec3 uCoulFusion;
uniform vec3 uCoulChaud;
uniform vec3 uCoulPointe;
uniform vec3 uCoulCroute;
uniform vec3 uCoulFlash;
uniform vec3 uCoulLune;
uniform vec3 uLuneDir;
uniform vec3 uTeinte;
varying float vU;
varying float vAngle;
varying float vSol;
varying float vExpo;
varying float vKUni;
varying vec3 vNormale;
varying vec3 vVue;
#include <fog_pars_fragment>
${GLSL_BRUIT}
void main() {
  if (vU > uProgression) discard;
  float s = vU * uLongueur;
  float d = max(0.0, (uProgression - vU) * uLongueur);   // mètres derrière la pointe
  // OMEGA (ligne uniforme) : distance à la pointe ramenée au plafond angulaire (voir kUni, TUBE_VS) ; mix exact :
  // d intact hors ligne uniforme
  float dU = mix(d, d / vKUni, uUniforme);
  // chaleur : refroidit sur 6 m. OMEGA (ligne uniforme) : bornée à 0,8 m (zone chaude = la pointe ; sur 6 m, les
  // derniers mètres paraissaient plus blancs et plus forts que le reste ; exp(-d / 0,8) gardait une traîne
  // visible sur 2 à 2,5 m)
  float h = clamp(mix(exp(-d / 6.0), 1.0 - smoothstep(0.0, 0.8, dU), uUniforme) * uChaleur, 0.0, 1.0);
  vec3 N = normalize(vNormale);
  vec3 V = normalize(vVue);
  float ndv = clamp(abs(dot(N, V)), 0.0, 1.0);
  float fres = pow(1.0 - ndv, 3.0);
  float coeur = pow(ndv, 0.7);

  // croûte de lave refroidie : grandes plaques (Voronoï déformé) recoupées de fines fissures
  // sur une partie des cellules (pas de motif régulier). Périodes entières autour du tube :
  // aucune couture le long d'une génératrice.
  vec2 q = vec2(s * 4.2, vAngle * 5.0);
  float aa = fwidth(q.x) + fwidth(q.y);
  float detail = 1.0 - smoothstep(0.35, 1.1, aa);         // estompe le détail sous le pixel
  vec2 dw = vec2(bruitP(q * 0.8 + vec2(3.1, 0.0), 4.0), bruitP(q * 0.8 + vec2(7.7, 0.0), 4.0)) - 0.5;
  vec3 vor = voronoiP(q + dw * 1.1, 5.0);
  vec3 vor2 = voronoiP(vec2(s * 9.7, vAngle * 10.0) + dw * 1.7 + vec2(19.7, 0.0), 10.0);
  float largeurF = mix(0.02, 0.1, bruitP(vec2(s * 0.9, vAngle * 2.0), 2.0));
  float fissure = 1.0 - smoothstep(largeurF, largeurF + max(0.05, aa * 1.2), vor.y);
  float fissure2 = (1.0 - smoothstep(0.035, 0.035 + max(0.07, aa * 2.6), vor2.y))
                 * step(0.4, vor2.z) * detail;
  // couverture : plus on s'éloigne de la pointe, plus la croûte gagne
  float fb = fbmP(vec2(s * 0.8, vAngle * 2.0), 2.0) * 0.75 + bruitP(vec2(s * 2.1, vAngle * 4.0), 4.0) * 0.25;
  float seuil = uSeuilCroute - 0.17 * smoothstep(4.0, 30.0, d);
  float plaque = smoothstep(seuil - 0.1, seuil + 0.1, fb);
  float refroidi = smoothstep(0.8, 9.0, d);
  float ouvert = max(fissure, fissure2 * 0.6);
  float croute = plaque * refroidi * mix(0.6, 1.0 - ouvert, detail);

  // lueur : or en fusion près de la pointe, lueur de base plus loin ; la coulée bouge,
  // une convection lente marbre le métal resté nu
  float niveau = mix(uLueur, 1.0, exp(-d / 14.0));
  float coulee = bruitP(vec2(s * 1.8 - uTemps * 2.4, vAngle * 4.0), 4.0) - 0.5;
  float lent = smoothstep(0.28, 0.72, fbmP(vec2(s * 1.1 + uTemps * 0.35, vAngle * 2.0), 2.0));
  niveau *= (1.0 + 0.3 * coulee * exp(-d / 9.0)) * (0.62 + 0.76 * lent);
  float puls = 1.0 + uPulsation * 0.45 * sin(6.2832 * 0.8 * uTemps - s * 0.9);
  float respire = 0.82 + 0.18 * sin(uTemps * 1.3 + s * 0.7);
  // OMEGA (ligne uniforme) : niveau constant (la marbrure coulée × convection allait de 62 % à 138 % le long
  // de la ligne et faisait passer des plaques sous le seuil du bloom), aucune pulsation
  niveau = mix(niveau, 1.0, uUniforme);
  puls = mix(puls, 1.0, uUniforme);

  // OMEGA (ligne uniforme) : profil cœur / bord adouci (0,78-1,12 → 0,92-1,04) : même jaune d'un bord à l'autre
  vec3 metal = uCoulFusion * (niveau * puls * mix(mix(0.78, 0.92, uUniforme), mix(1.12, 1.04, uUniforme), coeur));
  // plaque : sombre, bombée, nuance propre à chaque plaque, braise sur ses bords
  float braise = 1.0 - smoothstep(0.02, 0.28, vor.y);
  vec3 plaqueCol = uCoulCroute * ((0.55 + 0.7 * vor.z) * (1.15 - 0.45 * clamp(vor.x, 0.0, 1.0)))
                 + uCoulFusion * (uBraise * braise * braise * respire * detail * puls);
  vec3 base = mix(metal, plaqueCol, croute);
  base += uCoulFusion * (ouvert * refroidi * plaque * 0.3 * respire * detail * puls);

  // chaleur : cœur blanc-or, bords plus dorés (volume du métal incandescent), le flux file
  // vers l'arrière de la pointe
  // (le flux joue sur la blancheur, pas seulement sur l'intensité : il survit au tone mapping)
  float flux = bruitP(vec2(s * 2.6 + uTemps * 3.2, vAngle * 4.0), 4.0);
  float flux2 = bruitP(vec2(s * 6.5 + uTemps * 5.5, vAngle * 8.0), 8.0);
  // OMEGA (ligne uniforme) : flux neutre (0,5) : la blancheur ne dépend plus du bruit
  flux = mix(flux, 0.5, uUniforme);
  flux2 = mix(flux2, 0.5, uUniforme);
  float blanc = clamp(pow(coeur, 1.4) * (0.5 + 0.55 * flux + 0.2 * flux2), 0.0, 1.0);
  // blanc franc sur 2,2 m derrière la pointe. OMEGA (ligne uniforme) : sur 0,45 m (la pointe seule)
  blanc = max(blanc, (1.0 - smoothstep(mix(0.3, 0.1, uUniforme), mix(2.2, 0.45, uUniforme), dU)) * coeur);
  vec3 chaud = mix(uCoulFusion * 1.3, uCoulChaud, blanc) * (0.88 + 0.2 * flux);
  vec3 col = mix(base, chaud, h);

  // pointe chauffée à blanc qui crépite
  float crep = 0.88 + 0.12 * sin(uTemps * 37.0) * sin(uTemps * 23.0 + 1.3)
             + 0.1 * (bruitP(vec2(uTemps * 18.0, 3.0), 1e4) - 0.5);
  float pointe = (1.0 - smoothstep(0.0, 0.4, dU)) * uChaleur;
  col = mix(col, uCoulPointe * (crep * mix(0.6, 1.0, coeur)), clamp(pointe, 0.0, 1.0));

  // paillettes (uPaillettes, 0 dans tous les états depuis la ligne uniforme) : quelques points chauffés à blanc
  // qui scintillent le long du corps.
  // Grille de 6 cellules par mètre × 8 autour du tube (période entière : aucune couture), une cellule sur
  // cinq porte un point qui s'allume à son propre rythme ; estompées quand la cellule passe sous ~3 px.
  // uPaillettes est un uniform : branche uniforme (aucune dérivée calculée dedans).
  if (uPaillettes > 0.0) {
    vec2 gq = vec2(s * 6.0, vAngle * 8.0);
    vec2 gi = floor(gq);
    vec2 gf = fract(gq) - 0.5;
    gi.y = mod(gi.y, 8.0);
    float gh = hash12(gi + vec2(5.3, 1.7));
    float gt = 0.5 + 0.5 * sin(uTemps * (2.5 + 4.0 * fract(gh * 7.31)) + gh * 31.0);
    float gp = step(0.8, gh) * smoothstep(0.55, 1.0, gt) * (1.0 - smoothstep(0.1, 0.32, length(gf)));
    float gd = 1.0 - smoothstep(0.15, 0.5, aa * 1.5);
    // OMEGA (ligne uniforme) : éteintes en ligne uniforme, même si un état en demandait
    col += uCoulPointe * (uPaillettes * (1.0 - uUniforme) * gp * gd * mix(0.5, 1.0, coeur));
  }

  // reflet de lune sur les plaques : chaque plaque a sa propre facette (croûte de métal brûlé)
  vec3 jitter = vec3(fract(vor.z * 13.7), fract(vor.z * 71.3), fract(vor.z * 37.1)) - 0.5;
  vec3 Nf = normalize(N + jitter * 0.55);
  vec3 Lv = normalize((viewMatrix * vec4(uLuneDir, 0.0)).xyz);
  float spec = pow(max(dot(Nf, normalize(Lv + V)), 0.0), 26.0);

  // liserés : Fresnel plus clair sur le métal refroidi, lune sur la croûte, l'éclair accroche tout
  // OMEGA (ligne uniforme) : liseré de Fresnel éteint (il blanchissait les bords du jaune et, surtout, les tronçons
  // en fuite, dont N·V est faible sur toute la surface)
  col += uCoulChaud * (0.22 * fres * (1.0 - croute) * niveau * (1.0 - h) * mix(1.0, 0.0, uUniforme));
  col += uCoulLune * ((0.12 * fres + 0.5 * spec * detail) * croute);
  // OMEGA (ligne uniforme) : flash égal partout (0,4 ≈ énergie moyenne d'origine) : avec le Fresnel, il allait du
  // simple au quadruple entre le centre d'un tronçon de profil et un tronçon en fuite
  col += uCoulFlash * (uFlash * mix(0.25 + 0.75 * fres + 0.8 * spec * croute, 0.4, uUniforme) * mix(0.6, 1.4, croute));
  // gonflé au loin : un peu moins lumineux ; gros plan : HDR adouci
  col *= vExpo;
  col *= uTeinte;

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // OMEGA (ligne uniforme) : équivalent de #include <fog_fragment> (three r160), avec un brouillard réduit à
  // 30 % en ligne uniforme : la ligne ne pâlit presque plus au loin ni dans l'eau claire de Depth Blitz
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      float fogFactor = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
    #else
      float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
    #endif
    fogFactor *= mix(1.0, 0.3, uUniforme);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);
  #endif
}
`;

// --- halo additif

const HALO_VS = /* glsl */`
uniform float uProgression;
uniform float uLongueur;
uniform float uProjEchelle;
uniform float uHaloLargeur;
uniform float uHaloSol;
uniform float uUniforme;   // OMEGA (ligne uniforme) : 0 = comportement d'origine, 1 = ligne uniforme (etincelant)
uniform float uRayonUni;
uniform float uAngleMax;
attribute vec3 aTangente;
attribute vec3 aPlat;
attribute float aCote;
attribute float aU;
attribute float aR;
attribute float aSol;
attribute vec3 aDirReelle;   // OMEGA (ligne uniforme) : direction réelle de la polyligne (bissectrice aux coudes)
attribute vec3 aCourbure;    // OMEGA (ligne uniforme) : dérivée de aTangente par mètre d'abscisse (1/m)
varying float vU;
varying float vCote;
varying float vSolH;
varying float vExpoH;
varying float vKUni;       // OMEGA (ligne uniforme) : comme le tube (1 hors ligne uniforme)
varying float vDetSigne;   // OMEGA (ligne uniforme) : signe du déterminant de modelMatrix (reflet en miroir : −1)
#include <fog_pars_vertex>
void main() {
  float s = aU * uLongueur;
  float derriere = (uProgression - aU) * uLongueur;
  vec4 cM = modelMatrix * vec4(position, 1.0);
  vec3 V = cameraPosition - cM.xyz;
  float dist = max(length(V), 1e-3);
  // OMEGA (ligne uniforme) : profondeur de vue (même correction que le tube : largeur constante jusqu'aux bords
  // de l'image) et longueurs d'effilement proportionnelles au plafond angulaire (kUni, comme le tube)
  float prof = max(-(viewMatrix * cM).z, 1e-3);
  float kUni = mix(1.0, clamp(prof * uAngleMax / max(uRayonUni, 1e-5), 0.1, 1.0), uUniforme);
  vKUni = kUni;
  vDetSigne = dot(cross(modelMatrix[0].xyz, modelMatrix[1].xyz), modelMatrix[2].xyz) < 0.0 ? -1.0 : 1.0;
  float eff = clamp(derriere / (1.4 * kUni), 0.0, 1.0) * clamp(s / (0.8 * kUni), 0.0, 1.0);
  float largeur = mix(0.25, 1.0, eff);
  vec3 Vn = V / dist;
  vec3 T = normalize(mat3(modelMatrix) * aTangente);
  vec3 cote = cross(T, Vn);
  float lc = length(cote);
  cote = lc > 1e-4 ? cote / lc : vec3(1.0, 0.0, 0.0);
  float wMinEcran = mix(dist, prof, uUniforme) * 5.0 / max(uProjEchelle, 1.0);
  float w = max(uHaloLargeur * (1.0 + aR * 2.5), wMinEcran);
  // OMEGA (ligne uniforme) : largeur tirée du rayon uniforme (et non de aR), réduite de près dans le même
  // rapport que le tube (plafond angulaire) : halo et tube gardent les mêmes proportions à toute distance
  float wUni = uHaloLargeur * (1.0 + uRayonUni * 2.5) * min(1.0, prof * uAngleMax / max(uRayonUni, 1e-4));
  w = mix(w, max(wUni, wMinEcran), uUniforme);
  float demi = w * largeur;
  // OMEGA (ligne uniforme) : anti-repli. Le côté du ruban suit la tangente lissée sur ±1,5 m alors que son axe
  // suit les coudes vifs : quand une branche du coude fuit vers la caméra (raccourcie à l'écran), le bord
  // intérieur recule plus vite que l'axe n'avance, le ruban se replie sur lui-même et le halo additif s'y
  // compte deux ou trois fois (points chauds aux coudes). Dérivée (vue locale) du bord e(s) = P(s) + o·côté(s) :
  // e' . Fu = |F| + o * k, avec F = direction réelle projetée sur le plan de vue, Fu = F / |F| et
  // k = côté' . Fu. Du côté intérieur (o * k < 0), on borne |o| à 0,85 * |F| / |k| : le bord n'y recule plus ;
  // le profil gaussien y est simplement resserré. Sans effet sur les tronçons droits (k = 0). Les couches
  // repliées qui restent (vues de dos) sont rejetées dans HALO_FS.
  if (uUniforme > 0.0 && lc > 1e-4) {
    vec3 Tr = normalize(mat3(modelMatrix) * aDirReelle);
    vec3 dT = mat3(modelMatrix) * aCourbure;
    vec3 dVn = -(Tr - Vn * dot(Vn, Tr)) / dist;           // la vue tourne quand l'axe avance
    vec3 du = cross(dT, Vn) + cross(T, dVn);
    vec3 dCote = (du - cote * dot(cote, du)) / lc;
    vec3 F = Tr - Vn * dot(Vn, Tr);
    float lF = length(F);
    float k = dot(dCote, F) / max(lF, 1e-5);
    if (aCote * k < 0.0) demi = mix(demi, min(demi, 0.85 * lF / max(abs(k), 1e-5)), uUniforme);
  }
  vec3 pAir = cM.xyz + cote * (aCote * demi);
  vec3 pSol = (modelMatrix * vec4(mix(position, aPlat, uHaloSol * largeur), 1.0)).xyz;
  // OMEGA (ligne uniforme) : toujours face caméra (jamais couché : même largeur et même intensité partout)
  float solH = aSol * (1.0 - uUniforme);
  vec3 pM = mix(pAir, pSol, solH);
  vec4 mvPosition = viewMatrix * vec4(pM, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  vU = aU;
  vCote = aCote;
  vSolH = solH;
  // gros plan : le halo couvre beaucoup de pixels, on l'adoucit
  float wPx = mix(w, uHaloSol * ${HALO_SOL_MAX.toFixed(1)}, solH) * uProjEchelle / dist;
  vExpoH = max(0.25, 1.0 / (1.0 + 0.012 * max(0.0, wPx - 24.0)));
  // OMEGA (ligne uniforme) : intensité fixe (sa largeur écran est déjà bornée par le plafond angulaire)
  vExpoH = mix(vExpoH, 0.8, uUniforme);
  #include <fog_vertex>
}
`;

const HALO_FS = /* glsl */`
uniform float uProgression;
uniform float uLongueur;
uniform float uTemps;
uniform float uPulsation;
uniform float uLueur;
uniform float uChaleur;
uniform float uHaloIntensite;
uniform vec3 uHaloCouleur;
uniform vec3 uTeinte;
uniform float uUniforme;   // OMEGA (ligne uniforme) : 0 = comportement d'origine, 1 = ligne uniforme (etincelant)
varying float vU;
varying float vCote;
varying float vSolH;
varying float vExpoH;
varying float vKUni;
varying float vDetSigne;
#include <fog_pars_fragment>
void main() {
  if (vU > uProgression) discard;
  float s = vU * uLongueur;
  float d = max(0.0, (uProgression - vU) * uLongueur);
  // OMEGA (ligne uniforme) : surcroît de chaleur borné à 0,8 m (la pointe) au lieu de 6 m, comme le tube (distance
  // ramenée au plafond angulaire ; mix exact : inchangé hors ligne uniforme)
  float dU = mix(d, d / vKUni, uUniforme);
  float h = mix(exp(-d / 6.0), 1.0 - smoothstep(0.0, 0.8, dU), uUniforme) * uChaleur;
  float g = max(exp(-vCote * vCote * 3.2) - 0.04, 0.0) / 0.96;
  float niveau = mix(uLueur, 1.0, exp(-d / 14.0)) + 1.2 * h;
  float puls = 1.0 + uPulsation * 0.45 * sin(6.2832 * 0.8 * uTemps - s * 0.9);
  // OMEGA (ligne uniforme) : intensité égale tout le long (hors pointe), sans pulsation
  niveau = mix(niveau, 1.0 + 1.2 * h, uUniforme);
  puls = mix(puls, 1.0, uUniforme);
  vec3 c = uHaloCouleur * (uHaloIntensite * niveau * g * puls * vExpoH);
  // OMEGA (ligne uniforme) : complément de l'anti-repli de HALO_VS. Hors pli, chaque triangle du ruban est vu de
  // face (sa normale côté × direction pointe vers la caméra) ; une couche repliée est vue de dos et s'ajoutait
  // aux deux couches de face qui l'encadrent : elle est rejetée (couverture d'un pli : 3 → 2 couches au plus,
  // et le plus souvent 1 avec la borne du VS). Testé hors navigateur (rastériseur, stations hub, Code, Vidéo,
  // coude rasant) : énergie de halo en excès 8,0 → 3,8 % au hub, pic 6,8 → 3,8 ; aucun trou sur 40 tracés
  // aléatoires. Le reste est le recouvrement naturel de deux tronçons voisins (comme pour tout halo additif).
  // Reflet en miroir (déterminant négatif) : le ruban est construit dans le repère monde, donc toujours enroulé
  // dans le même sens à l'écran, alors que three passe frontFace en CW : « de face » s'y lit gl_FrontFacing faux.
  c *= mix(1.0, (gl_FrontFacing == (vDetSigne > 0.0)) ? 1.0 : 0.0, uUniforme);
  float brume = 1.0;
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      brume = exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
    #else
      brume = 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
    #endif
  #endif
  // OMEGA (ligne uniforme) : le brouillard n'éteint plus le halo qu'à 30 % (même réglage que le tube)
  brume = mix(brume, 1.0 - (1.0 - brume) * 0.3, uUniforme);   // mix exact : brume intacte hors ligne uniforme
  // additif : le brouillard éteint le halo (il ne le teinte pas)
  gl_FragColor = vec4(c * brume * uTeinte, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

// --- étincelles : quads instanciés étirés selon la vitesse à l'écran.
// La même passe dessine l'éclat de la pointe (instance d'âge négatif : iVie = (−1, taille en m,
// intensité)) : une étoile chauffée à blanc qui crépite, sans programme ni appel de dessin en plus.

const ETIN_VS = /* glsl */`
uniform vec2 uResolution;
uniform float uTrainee;
uniform float uProjEchelle;
attribute vec3 iPos;
attribute vec3 iVel;
attribute vec3 iVie;   // âge (0..1), taille (px), graine  |  éclat : (−1, taille (m), intensité)
varying vec2 vQuad;
varying float vAge;
varying float vGraine;
#include <fog_pars_vertex>
void main() {
  bool eclat = iVie.x < 0.0;
  vec4 mvPosition = modelViewMatrix * vec4(iPos, 1.0);
  float profondeur = max(-mvPosition.z, 0.05);
  // l'éclat avance vers la caméra pour passer devant le métal de la pointe
  if (eclat) mvPosition.xyz += normalize(-mvPosition.xyz) * min(0.45, 0.5 * length(mvPosition.xyz));
  #include <fog_vertex>
  vec4 tete = projectionMatrix * mvPosition;
  vec4 queue = projectionMatrix * (modelViewMatrix * vec4(iPos - iVel * uTrainee, 1.0));
  vQuad = position.xy;
  vAge = iVie.x;
  vGraine = iVie.z;
  if (tete.w < 0.05 || queue.w < 0.05) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
  vec2 demi = max(uResolution, vec2(1.0)) * 0.5;
  vec2 a = tete.xy / tete.w * demi;
  vec2 b = eclat ? a : queue.xy / queue.w * demi;
  vec2 ab = b - a;
  float l = length(ab);
  vec2 dir = l > 1e-3 ? ab / l : vec2(1.0, 0.0);
  vec2 perp = vec2(-dir.y, dir.x);
  float w = iVie.y;
  if (eclat) {
    float ech = clamp(uResolution.y / 1100.0, 1.0, 2.2);
    w = clamp(iVie.y * uProjEchelle / profondeur, 16.0 * ech, uResolution.y * 0.5);
  }
  vec2 p = mix(a - dir * w * 0.5, b + dir * w * 0.5, position.x) + perp * (position.y * w * 0.5);
  gl_Position = vec4(p / demi, tete.z / tete.w, 1.0);
}
`;

const ETIN_FS = /* glsl */`
uniform vec3 uCoulA;
uniform vec3 uCoulB;
uniform vec3 uTeinte;
uniform float uTemps;
varying vec2 vQuad;
varying float vAge;
varying float vGraine;
#include <fog_pars_fragment>
void main() {
  vec3 c;
  if (vAge < 0.0) {
    // éclat de la pointe : cœur blanc, lueur dorée, rayons fins qui crépitent
    vec2 p = vec2(vQuad.x * 2.0 - 1.0, vQuad.y);
    float r2 = dot(p, p);
    float crep = 0.84 + 0.16 * sin(uTemps * 41.0) * sin(uTemps * 27.0 + 1.7);
    float tremble = 0.75 + 0.25 * sin(uTemps * 63.0 + 2.1);
    float coeur = exp(-r2 * 70.0);
    float lueur = exp(-r2 * 10.0) * 0.32 + exp(-sqrt(r2) * 5.0) * 0.07;
    float rayons = exp(-abs(p.y) * 46.0) * (1.0 - smoothstep(0.0, 1.0, abs(p.x))) * 0.5 * tremble
                 + exp(-abs(p.x) * 46.0) * (1.0 - smoothstep(0.0, 1.0, abs(p.y))) * 0.18;
    vec2 d = vec2(p.x + p.y, p.x - p.y) * 0.7071;
    rayons += (exp(-abs(d.x) * 60.0) + exp(-abs(d.y) * 60.0)) * (1.0 - smoothstep(0.0, 0.6, sqrt(r2))) * 0.12;
    float bord = 1.0 - smoothstep(0.7, 1.0, sqrt(r2));
    c = (uCoulA * (coeur * 0.85) + uCoulB * (lueur + rayons * 0.4)) * (crep * bord * vGraine);
  } else {
    float travers = 1.0 - vQuad.y * vQuad.y;
    float a = travers * travers * mix(1.0, 0.15, vQuad.x);
    vec3 teinte = mix(uCoulA, uCoulB, smoothstep(0.0, 0.5, vAge));
    float fondu = 1.0 - smoothstep(0.55, 1.0, vAge);
    float scint = 0.8 + 0.2 * sin(vGraine * 40.0 + vAge * 60.0);
    c = teinte * (a * fondu * scint);
  }
  float brume = 1.0;
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      brume = exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
    #else
      brume = 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
    #endif
  #endif
  gl_FragColor = vec4(c * brume * uTeinte, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

// ---------------------------------------------------------------- matériaux

// Matériau clonable sans perdre le lien avec le Trait : un clone (reflet géométrique)
// partage les uniforms animés (progression, temps…) mais garde sa propre teinte,
// exposée en material.color (le miroir peut l'assombrir : color.multiplyScalar(...)).
function rendreClonable(mat) {
  mat.color = new THREE.Color(1, 1, 1);
  mat.uniforms.uTeinte = { value: mat.color };
  mat.clone = function () {
    const m = THREE.ShaderMaterial.prototype.clone.call(this);
    m.uniforms = Object.assign({}, this.uniforms);
    m.color = this.color.clone();
    m.uniforms.uTeinte = { value: m.color };
    m.clone = this.clone;
    return m;
  };
  return mat;
}

function uniformsBrouillard() {
  return THREE.UniformsUtils.clone(THREE.UniformsLib.fog);
}

// ---------------------------------------------------------------- construction du chemin

function perpAleatoire(dir, horizontal, rng, out = new THREE.Vector3()) {
  if (horizontal) {
    out.set(-dir.z, 0, dir.x);
    if (out.lengthSq() < 1e-8) out.set(1, 0, 0);
    return out.normalize();
  }
  const ref = Math.abs(dir.y) < 0.9 ? V_HAUT : V_X;
  const a = new THREE.Vector3().crossVectors(dir, ref).normalize();
  const b = new THREE.Vector3().crossVectors(dir, a).normalize();
  const th = rng() * Math.PI * 2;
  out.copy(a).multiplyScalar(Math.cos(th)).addScaledVector(b, Math.sin(th));
  out.z *= 0.6;               // favorise les zigzags lisibles face aux caméras (axe −Z)
  if (out.lengthSq() < 1e-8) out.copy(a);
  return out.normalize();
}

// Plan de zigzag d'un segment de contrôle. Par défaut, la perpendiculaire la plus proche de X
// (de Y si le segment suit X), tournée au hasard de ±0,9 rad : le zigzag se lit depuis les
// caméras du site, qui regardent surtout vers −Z. eclair.plan (vecteur local) l'impose.
function planZigzag(dir, horizontal, impose, rng) {
  const out = new THREE.Vector3();
  if (horizontal) return perpAleatoire(dir, true, rng, out);
  if (impose) {
    out.copy(versV3(impose));
    out.addScaledVector(dir, -out.dot(dir));
    if (out.lengthSq() > 1e-6) return out.normalize();
  }
  const ref = Math.abs(dir.x) < 0.85 ? V_X : V_HAUT;
  out.copy(ref).addScaledVector(dir, -ref.dot(dir)).normalize();
  const b = new THREE.Vector3().crossVectors(dir, out).normalize();
  const th = (rng() - 0.5) * 1.8;
  return out.multiplyScalar(Math.cos(th)).addScaledVector(b, Math.sin(th)).normalize();
}

// Direction de décalage dans le plan de zigzag du segment : la perpendiculaire à d la plus
// proche de « plan », légèrement tournée au hasard (±0,35 rad) autour de d.
function dansLePlan(d, plan, horizontal, rng, out) {
  if (horizontal) return perpAleatoire(d, true, rng, out);
  out.copy(plan).addScaledVector(d, -plan.dot(d));
  if (out.lengthSq() < 1e-6) return perpAleatoire(d, false, rng, out);
  out.normalize();
  const b = new THREE.Vector3().crossVectors(d, out);
  const th = (rng() - 0.5) * 0.7;
  return out.multiplyScalar(Math.cos(th)).addScaledVector(b, Math.sin(th)).normalize();
}

// Foudre entre deux points de contrôle (fixes) : coupures irrégulières qui alternent
// dans un même plan (zigzag lisible, comme un vrai éclair), puis point milieu fractal.
// Renvoie A inclus, B exclu.
function foudroyer(A, B, e, horizontal, rng) {
  const L = A.distanceTo(B);
  if (!e || L < 0.6) return [A.clone()];
  const dir = B.clone().sub(A).divideScalar(L);
  const amp = Number.isFinite(e.amplitude) ? e.amplitude : 0.15;
  const niveaux = Math.max(0, Math.min(6, Math.round(Number.isFinite(e.niveaux) ? e.niveaux : 3)));
  const segMin = Math.max(1, Math.round(Number.isFinite(e.segMin) ? e.segMin : 3));
  const segMax = Math.max(segMin, Math.round(Number.isFinite(e.segMax) ? e.segMax : 6));
  let k = segMin + Math.floor(rng() * (segMax - segMin + 1));
  k = Math.max(1, Math.min(k, Math.floor(L / 0.9)));
  const ts = [0];
  for (let j = 1; j < k; j++) ts.push(Math.max(0.05, Math.min(0.95, (j + (rng() - 0.5) * 0.7) / k)));
  ts.push(1);
  ts.sort((a, b) => a - b);
  const tmp = new THREE.Vector3();
  const plan = planZigzag(dir, horizontal, e.plan, rng);
  let signe = rng() < 0.5 ? -1 : 1;
  let pts = ts.map((t, j) => {
    const p = A.clone().lerp(B, t);
    if (j > 0 && j < ts.length - 1) {
      // coude alterné, d'amplitude irrégulière (jamais nulle : les angles restent vifs)
      const o = signe * (0.3 + 0.7 * rng()) * 0.42 * amp * L;
      signe = -signe;
      p.addScaledVector(dansLePlan(dir, plan, horizontal, rng, tmp), o);
    }
    return p;
  });
  for (let n = 0; n < niveaux; n++) {
    const suivant = [pts[0]];
    for (let j = 0; j < pts.length - 1; j++) {
      const a = pts[j], b = pts[j + 1];
      const l = a.distanceTo(b);
      const m = a.clone().add(b).multiplyScalar(0.5);
      if (l > 0.12) {
        const d = b.clone().sub(a).divideScalar(l);
        m.addScaledVector(dansLePlan(d, plan, horizontal, rng, tmp), amp * l * (rng() * 2 - 1) * 0.85);
      }
      suivant.push(m, b);
    }
    pts = suivant;
  }
  pts.pop();
  return pts;
}

function construireChemin(ctrl, o) {
  const nC = ctrl.length;
  const sol = typeof o.sol === 'function' ? o.sol : null;
  const hauteurSol = (x, z, dy) => {
    if (!sol) return null;
    try { const y = +sol(x, z); return Number.isFinite(y) ? y + dy : null; } catch (e) { return null; }
  };

  // plages de points de contrôle posées au sol
  const plage = new Array(nC).fill(-1);
  (Array.isArray(o.plagesSol) ? o.plagesSol : []).forEach((pl, k) => {
    if (!Array.isArray(pl) || pl.length < 2) return;
    const a = Math.max(0, Math.floor(Math.min(pl[0], pl[1])));
    const b = Math.min(nC - 1, Math.floor(Math.max(pl[0], pl[1])));
    for (let i = a; i <= b; i++) plage[i] = k;
  });
  for (let i = 0; i < nC; i++) {
    if (plage[i] < 0) continue;
    const y = hauteurSol(ctrl[i].x, ctrl[i].z, 0.02);
    if (y !== null) ctrl[i].y = y;
  }

  // drapeaux par segment : projeté au sol, ou simplement couché (fissure horizontale)
  const segSol = [], segPlat = [];
  for (let i = 0; i < nC - 1; i++) {
    const auSol = plage[i] >= 0 && plage[i] === plage[i + 1];
    const d = ctrl[i + 1].clone().sub(ctrl[i]);
    const l = d.length();
    const horizontal = l > 1e-6 && Math.abs(d.y) / l < 0.05;
    segSol.push(auSol && !!sol);
    segPlat.push(auSol || (o.autoPlat && o.etat !== 'air' && horizontal));
  }

  // polyligne fine : { v, plat, projeter, ctrl }
  const poly = [];
  if (o.anguleux) {
    for (let i = 0; i < nC - 1; i++) {
      const sous = foudroyer(ctrl[i], ctrl[i + 1], o.eclair, segPlat[i], o.rng);
      sous.forEach((v, j) => poly.push({ v, plat: segPlat[i], projeter: segSol[i], ctrl: j === 0 ? i : -1 }));
    }
  } else {
    const courbe = new THREE.CatmullRomCurve3(ctrl, false, 'centripetal');
    const amp = o.eclair ? (Number.isFinite(o.eclair.amplitude) ? o.eclair.amplitude : 0.15) * 0.6 : 0;
    const phase = o.rng() * 100;
    const perp = new THREE.Vector3();
    for (let i = 0; i < nC - 1; i++) {
      const corde = ctrl[i].distanceTo(ctrl[i + 1]);
      const m = Math.max(1, Math.ceil((corde / PAS) * 1.2));
      for (let j = 0; j < m; j++) {
        const t = (i + j / m) / (nC - 1);
        const v = j === 0 ? ctrl[i].clone() : courbe.getPoint(t);
        if (amp > 0 && j > 0) {
          // légère ondulation organique, nulle aux points de contrôle
          const tg = courbe.getTangent(t);
          if (segPlat[i]) perp.set(-tg.z, 0, tg.x);
          else perp.crossVectors(tg, Math.abs(tg.y) < 0.9 ? V_HAUT : V_X);
          if (perp.lengthSq() > 1e-8) {
            perp.normalize();
            const sx = (i + j / m) * 7.3 + phase;
            const w = Math.sin(sx * 1.7) * 0.6 + Math.sin(sx * 4.1 + 1.3) * 0.3 + Math.sin(sx * 9.7 + 2.1) * 0.1;
            v.addScaledVector(perp, amp * w * Math.sin(Math.PI * j / m));
          }
        }
        poly.push({ v, plat: segPlat[i], projeter: segSol[i], ctrl: j === 0 ? i : -1 });
      }
    }
  }
  poly.push({ v: ctrl[nC - 1].clone(), plat: !!segPlat[nC - 2], projeter: !!segSol[nC - 2], ctrl: nC - 1 });

  // rééchantillonnage tous les 0,25 m, en gardant les angles vifs
  let total = 0;
  for (let i = 1; i < poly.length; i++) total += poly[i].v.distanceTo(poly[i - 1].v);
  const pas = Math.max(PAS, total / 5000);
  const pts = [];
  const ctrlIdx = new Array(nC).fill(0);
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const prec = pts[pts.length - 1];
    if (!prec || prec.v.distanceToSquared(a.v) > 1e-8) pts.push({ v: a.v.clone(), plat: a.plat, projeter: a.projeter });
    if (a.ctrl >= 0) ctrlIdx[a.ctrl] = pts.length - 1;
    const b = poly[i + 1];
    if (!b) break;
    const n = Math.ceil(a.v.distanceTo(b.v) / pas);
    for (let k = 1; k < n; k++) pts.push({ v: a.v.clone().lerp(b.v, k / n), plat: a.plat, projeter: a.projeter });
  }
  // projection fine sur le terrain
  for (const p of pts) {
    if (!p.projeter) continue;
    const y = hauteurSol(p.v.x, p.v.z, 0.02);
    if (y !== null) p.v.y = y;
  }
  if (pts.length < 2) pts.push({ v: pts[0].v.clone().add(new THREE.Vector3(0, -0.01, 0)), plat: false, projeter: false });

  const n = pts.length;
  const abs = new Float32Array(n);
  for (let i = 1; i < n; i++) abs[i] = abs[i - 1] + pts[i].v.distanceTo(pts[i - 1].v);
  const longueur = Math.max(abs[n - 1], 1e-4);
  const uCtrl = ctrlIdx.map((i) => abs[Math.min(i, n - 1)] / longueur);
  return { pts, abs, longueur, uCtrl, hauteurSol };
}

// ---------------------------------------------------------------- géométries

function construireGeometries(chemin, o) {
  const { pts, abs, longueur: L, hauteurSol } = chemin;
  const n = pts.length;
  const S = o.cotes;
  const rMin = o.rayon[0], rMax = o.rayon[1];

  // tangentes (bissectrices aux coudes) et onglets
  const T = new Array(n), coude = new Array(n);
  const onglet = new Float32Array(n);
  const tin = new THREE.Vector3(), tout = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const p = pts[i].v;
    if (i > 0) tin.copy(p).sub(pts[i - 1].v).normalize(); else tin.copy(pts[1].v).sub(p).normalize();
    if (i < n - 1) tout.copy(pts[i + 1].v).sub(p).normalize(); else tout.copy(tin);
    const t = tin.clone().add(tout);
    if (t.lengthSq() < 1e-6) t.copy(tin);
    t.normalize();
    const c = Math.max(0.4, t.dot(tin));               // cos(θ/2), borné : pas de pics
    const nb = tout.clone().sub(tin);
    const lnb = nb.length();
    if (lnb > 1e-5) nb.divideScalar(lnb); else nb.set(0, 0, 0);
    T[i] = t;
    coude[i] = nb;
    onglet[i] = 1 / c - 1;
  }

  // pleins et déliés : r = rMin + (rMax − rMin) · max(0, −tangente.y), lissé, vivant
  const rBrut = new Float32Array(n);
  for (let i = 0; i < n; i++) rBrut[i] = rMin + (rMax - rMin) * Math.max(0, -T[i].y);
  const R = new Float32Array(n);
  const SOL = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let sr = 0, ss = 0, w = 0;
    for (let k = -3; k <= 3; k++) {
      const j = i + k;
      if (j < 0 || j >= n) continue;
      const wk = 4 - Math.abs(k);
      sr += rBrut[j] * wk;
      ss += (pts[j].plat ? 1 : 0) * wk;
      w += wk;
    }
    const sA = abs[i];
    R[i] = (sr / w) * (1 + 0.07 * Math.sin(sA * 1.9 + o.phase) + 0.04 * Math.sin(sA * 5.3 + o.phase * 2.0));
    SOL[i] = ss / w;
  }

  // ---- tube : repères en transport parallèle (jamais Frenet)
  const nv = n * (S + 1);
  const position = new Float32Array(nv * 3);
  const centre = new Float32Array(nv * 3);
  const dir = new Float32Array(nv * 3);
  const normale = new Float32Array(nv * 3);
  const aU = new Float32Array(nv);
  const aR = new Float32Array(nv);
  const aSol = new Float32Array(nv);
  const aAngle = new Float32Array(nv);
  const N = new THREE.Vector3(), B = new THREE.Vector3(), q = new THREE.Quaternion();
  const or = new THREE.Vector3(), om = new THREE.Vector3();
  {
    const ref = Math.abs(T[0].y) < 0.9 ? V_HAUT : V_X;
    B.crossVectors(T[0], ref).normalize();
    N.crossVectors(B, T[0]).normalize();
  }
  for (let i = 0; i < n; i++) {
    if (i > 0) {
      q.setFromUnitVectors(T[i - 1], T[i]);
      N.applyQuaternion(q);
      N.addScaledVector(T[i], -N.dot(T[i]));
      if (N.lengthSq() < 1e-10) {
        const ref = Math.abs(T[i].y) < 0.9 ? V_HAUT : V_X;
        N.crossVectors(ref, T[i]);
      }
      N.normalize();
    }
    B.crossVectors(T[i], N).normalize();
    const c = pts[i].v;
    const u = abs[i] / L;
    for (let k = 0; k <= S; k++) {
      const phi = (k / S) * Math.PI * 2;
      or.copy(N).multiplyScalar(Math.cos(phi)).addScaledVector(B, Math.sin(phi));
      om.copy(or).addScaledVector(coude[i], or.dot(coude[i]) * onglet[i]);
      const j = i * (S + 1) + k;
      const j3 = j * 3;
      centre[j3] = c.x; centre[j3 + 1] = c.y; centre[j3 + 2] = c.z;
      dir[j3] = om.x; dir[j3 + 1] = om.y; dir[j3 + 2] = om.z;
      normale[j3] = or.x; normale[j3 + 1] = or.y; normale[j3 + 2] = or.z;
      position[j3] = c.x + om.x * R[i]; position[j3 + 1] = c.y + om.y * R[i]; position[j3 + 2] = c.z + om.z * R[i];
      aU[j] = u;
      aR[j] = R[i];
      aSol[j] = SOL[i];
      aAngle[j] = k / S;
    }
  }
  const idx = [];
  for (let i = 0; i < n - 1; i++) {
    for (let k = 0; k < S; k++) {
      const a = i * (S + 1) + k, b = (i + 1) * (S + 1) + k;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const tube = new THREE.BufferGeometry();
  tube.setAttribute('position', new THREE.BufferAttribute(position, 3));
  tube.setAttribute('normal', new THREE.BufferAttribute(normale, 3));
  tube.setAttribute('aCentre', new THREE.BufferAttribute(centre, 3));
  tube.setAttribute('aDir', new THREE.BufferAttribute(dir, 3));
  tube.setAttribute('aU', new THREE.BufferAttribute(aU, 1));
  tube.setAttribute('aR', new THREE.BufferAttribute(aR, 1));
  tube.setAttribute('aSol', new THREE.BufferAttribute(aSol, 1));
  tube.setAttribute('aAngle', new THREE.BufferAttribute(aAngle, 1));
  tube.setIndex(idx);
  tube.computeBoundingBox();
  tube.computeBoundingSphere();
  tube.boundingSphere.radius += 1.5;
  tube.boundingBox.expandByScalar(1.5);

  // ---- halo : ruban de 5 colonnes par échantillon (épouse le terrain une fois couché)
  // Sa direction suit la tangente lissée sur ±1,5 m : pas d'éventail aux angles vifs.
  const fenH = Math.max(2, Math.round(1.5 / Math.max(1e-3, L / Math.max(1, n - 1))));
  const cum = new Float32Array((n + 1) * 3);
  for (let i = 0; i < n; i++) {
    cum[(i + 1) * 3] = cum[i * 3] + T[i].x;
    cum[(i + 1) * 3 + 1] = cum[i * 3 + 1] + T[i].y;
    cum[(i + 1) * 3 + 2] = cum[i * 3 + 2] + T[i].z;
  }
  const COLS = [-1, -0.5, 0, 0.5, 1];
  const nc = COLS.length;
  const nh = n * nc;
  const hPos = new Float32Array(nh * 3);
  const hTan = new Float32Array(nh * 3);
  const hPlat = new Float32Array(nh * 3);
  const hCote = new Float32Array(nh);
  const hU = new Float32Array(nh);
  const hR = new Float32Array(nh);
  const hSol = new Float32Array(nh);
  // OMEGA (ligne uniforme) : direction réelle et dérivée de la tangente lissée, pour l'anti-repli (HALO_VS)
  const hDirR = new Float32Array(nh * 3);
  const hCourb = new Float32Array(nh * 3);
  const thL = new Float32Array(n * 3);
  const hz = new THREE.Vector3(), th = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const c = pts[i].v;
    const a = Math.max(0, i - fenH), b = Math.min(n, i + fenH + 1);
    th.set(cum[b * 3] - cum[a * 3], cum[b * 3 + 1] - cum[a * 3 + 1], cum[b * 3 + 2] - cum[a * 3 + 2]);
    if (th.lengthSq() < 1e-6) th.copy(T[i]);
    th.normalize();
    thL[i * 3] = th.x; thL[i * 3 + 1] = th.y; thL[i * 3 + 2] = th.z;
    hz.set(-th.z, 0, th.x);
    if (hz.lengthSq() < 1e-8) hz.set(1, 0, 0);
    hz.normalize();
    for (let k = 0; k < nc; k++) {
      const cote = COLS[k];
      const j = i * nc + k, j3 = j * 3;
      hPos[j3] = c.x; hPos[j3 + 1] = c.y; hPos[j3 + 2] = c.z;
      hTan[j3] = th.x; hTan[j3 + 1] = th.y; hTan[j3 + 2] = th.z;
      const px = c.x + hz.x * cote * HALO_SOL_MAX, pz = c.z + hz.z * cote * HALO_SOL_MAX;
      let py = c.y + 0.01;
      if (pts[i].projeter) { const y = hauteurSol(px, pz, 0.04); if (y !== null) py = Math.max(y, c.y - 0.6); }
      hPlat[j3] = px; hPlat[j3 + 1] = py; hPlat[j3 + 2] = pz;
      hCote[j] = cote;
      hU[j] = abs[i] / L;
      hR[j] = R[i];
      hSol[j] = SOL[i];
      hDirR[j3] = T[i].x; hDirR[j3 + 1] = T[i].y; hDirR[j3 + 2] = T[i].z;
    }
  }
  // OMEGA (ligne uniforme) : dérivée centrée de la tangente lissée (par mètre d'abscisse), nulle sur les droites
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    const ds = abs[b] - abs[a];
    const inv = ds > 1e-6 ? 1 / ds : 0;
    const kx = (thL[b * 3] - thL[a * 3]) * inv;
    const ky = (thL[b * 3 + 1] - thL[a * 3 + 1]) * inv;
    const kz = (thL[b * 3 + 2] - thL[a * 3 + 2]) * inv;
    for (let k = 0; k < nc; k++) {
      const j3 = (i * nc + k) * 3;
      hCourb[j3] = kx; hCourb[j3 + 1] = ky; hCourb[j3 + 2] = kz;
    }
  }
  const hIdx = [];
  for (let i = 0; i < n - 1; i++) {
    for (let k = 0; k < nc - 1; k++) {
      const a = i * nc + k, b = a + 1, c = a + nc, d = c + 1;
      hIdx.push(a, b, c, c, b, d);
    }
  }
  const halo = new THREE.BufferGeometry();
  halo.setAttribute('position', new THREE.BufferAttribute(hPos, 3));
  halo.setAttribute('aTangente', new THREE.BufferAttribute(hTan, 3));
  halo.setAttribute('aPlat', new THREE.BufferAttribute(hPlat, 3));
  halo.setAttribute('aCote', new THREE.BufferAttribute(hCote, 1));
  halo.setAttribute('aU', new THREE.BufferAttribute(hU, 1));
  halo.setAttribute('aR', new THREE.BufferAttribute(hR, 1));
  halo.setAttribute('aSol', new THREE.BufferAttribute(hSol, 1));
  halo.setAttribute('aDirReelle', new THREE.BufferAttribute(hDirR, 3));
  halo.setAttribute('aCourbure', new THREE.BufferAttribute(hCourb, 3));
  halo.setIndex(hIdx);
  halo.boundingSphere = tube.boundingSphere.clone();
  halo.boundingSphere.radius += 2.5;
  halo.boundingBox = tube.boundingBox.clone().expandByScalar(2.5);

  return { tube, halo, T, SOL };
}

// ---------------------------------------------------------------- étincelles

function creerEtincelles(max, uniformes, rng) {
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 0, 1, 0, 1, -1, 0, 1, 1, 0], 3));
  geo.setIndex([0, 2, 1, 2, 3, 1]);
  // une case de plus que le pool : l'éclat de la pointe
  const iPos = new THREE.InstancedBufferAttribute(new Float32Array((max + 1) * 3), 3);
  const iVel = new THREE.InstancedBufferAttribute(new Float32Array((max + 1) * 3), 3);
  const iVie = new THREE.InstancedBufferAttribute(new Float32Array((max + 1) * 3), 3);
  iPos.setUsage(THREE.DynamicDrawUsage);
  iVel.setUsage(THREE.DynamicDrawUsage);
  iVie.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('iPos', iPos);
  geo.setAttribute('iVel', iVel);
  geo.setAttribute('iVie', iVie);
  geo.instanceCount = 0;

  const mat = rendreClonable(new THREE.ShaderMaterial({
    uniforms: Object.assign(uniformsBrouillard(), uniformes),
    vertexShader: ETIN_VS,
    fragmentShader: ETIN_FS,
    fog: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    // additif sans écriture de profondeur : une seule passe suffit (pas de passe dos + face)
    forceSinglePass: true,
  }));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'trait-etincelles';
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  // toujours visible : instanceCount = 0 suffit à ne rien dessiner, et un clone (reflet)
  // suit ainsi le maillage source sans recopier sa visibilité
  mesh.raycast = () => {};

  const P = new Float32Array(max * 3), V = new Float32Array(max * 3);
  const age = new Float32Array(max), vie = new Float32Array(max);
  const taille = new Float32Array(max), graine = new Float32Array(max), plancher = new Float32Array(max);
  let n = 0;
  // éclat de la pointe : position locale, taille (m), intensité (0 = éteint)
  const eclat = { x: 0, y: 0, z: 0, taille: 0.8, intensite: 0 };

  function emettre(x, y, z, prm, opts = {}) {
    if (max <= 0) return;
    let i;
    if (n < max) i = n++;
    else i = Math.floor(rng() * max);
    const force = opts.force ?? 1;
    const th = rng() * Math.PI * 2;
    const cph = 2 * rng() - 1, sph = Math.sqrt(1 - cph * cph);
    const vit = (prm.vitMin + rng() * (prm.vitMax - prm.vitMin)) * force;
    const j = i * 3;
    P[j] = x + (rng() - 0.5) * 0.04;
    P[j + 1] = y + (rng() - 0.5) * 0.04;
    P[j + 2] = z + (rng() - 0.5) * 0.04;
    V[j] = sph * Math.cos(th) * vit;
    V[j + 1] = cph * vit + prm.montee * force;
    V[j + 2] = sph * Math.sin(th) * vit;
    if (opts.dir) {
      V[j] += opts.dir.x * (opts.poussee ?? 1);
      V[j + 1] += opts.dir.y * (opts.poussee ?? 1);
      V[j + 2] += opts.dir.z * (opts.poussee ?? 1);
    }
    age[i] = 0;
    vie[i] = prm.vieMin + rng() * (prm.vieMax - prm.vieMin);
    taille[i] = (2 + rng() * 3) * (opts.echellePx ?? 1);
    graine[i] = rng();
    plancher[i] = Number.isFinite(opts.plancher) ? opts.plancher : -1e9;
  }

  function update(dt, prm) {
    const fr = Math.exp(-prm.frein * dt);
    const g = prm.gravite;
    let i = 0;
    while (i < n) {
      age[i] += dt / vie[i];
      if (age[i] >= 1) {
        n--;
        if (i !== n) {
          const a = i * 3, b = n * 3;
          P[a] = P[b]; P[a + 1] = P[b + 1]; P[a + 2] = P[b + 2];
          V[a] = V[b]; V[a + 1] = V[b + 1]; V[a + 2] = V[b + 2];
          age[i] = age[n]; vie[i] = vie[n]; taille[i] = taille[n]; graine[i] = graine[n]; plancher[i] = plancher[n];
        }
        continue;
      }
      const j = i * 3;
      V[j + 1] += g * dt;
      V[j] *= fr; V[j + 1] *= fr; V[j + 2] *= fr;
      if (g > 0) {                        // sous l'eau : léger tangage des bulles
        const w = Math.sin(age[i] * 14 + graine[i] * 30) * 0.35 * dt;
        V[j] += w; V[j + 2] -= w;
      }
      P[j] += V[j] * dt; P[j + 1] += V[j + 1] * dt; P[j + 2] += V[j + 2] * dt;
      if (P[j + 1] < plancher[i]) {      // rebond sur le sol
        P[j + 1] = plancher[i];
        V[j + 1] = Math.abs(V[j + 1]) * 0.32;
        V[j] *= 0.55; V[j + 2] *= 0.55;
      }
      i++;
    }
    const avecEclat = eclat.intensite > 0.002;
    const total = n + (avecEclat ? 1 : 0);
    if (total > 0) {
      if (n > 0) {
        iPos.array.set(P.subarray(0, n * 3));
        iVel.array.set(V.subarray(0, n * 3));
      }
      const vv = iVie.array;
      for (let k = 0; k < n; k++) { vv[k * 3] = age[k]; vv[k * 3 + 1] = taille[k]; vv[k * 3 + 2] = graine[k]; }
      if (avecEclat) {
        const j = n * 3;
        iPos.array[j] = eclat.x; iPos.array[j + 1] = eclat.y; iPos.array[j + 2] = eclat.z;
        iVel.array[j] = 0; iVel.array[j + 1] = 0; iVel.array[j + 2] = 0;
        vv[j] = -1; vv[j + 1] = eclat.taille; vv[j + 2] = eclat.intensite;
      }
      iPos.needsUpdate = true;
      iVel.needsUpdate = true;
      iVie.needsUpdate = true;
    }
    geo.instanceCount = total;
  }

  return {
    mesh, emettre, update, eclat,
    get nombre() { return n; },
    vider() { n = 0; eclat.intensite = 0; geo.instanceCount = 0; },
    dispose() { geo.dispose(); mat.dispose(); },
  };
}

// ---------------------------------------------------------------- le Trait

/**
 * creerTrait(ctx, { points, anguleux, eclair, plagesSol, sol, rayon, rayonMinPx, etat, etincelles, graine })
 * Voir SPEC 6.7.6. etat : 'air' (défaut), 'roche', 'eau', 'veine', 'studio' (repli) ou 'etincelant' (mode sombre :
 * tous les chapitres et le pont de vol passent { etat: 'etincelant', etincelles: true }).
 * Options supplémentaires (facultatives) :
 *  - autoPlat (true) : en état roche / eau / veine, un segment horizontal est traité comme
 *    une fissure couchée (section aplatie, halo couché) même sans `sol` ;
 *  - eclair.plan (Vector3 local) : impose le plan des zigzags des segments non couchés ;
 *  - etincellesMax : taille du pool (300 / 80 par défaut, 120 / 40 pour une branche) ;
 *  - eclatPointe (true) : étoile chauffée à blanc sur la pointe (même appel de dessin que
 *    les étincelles) ;
 *  - rayonUniforme (0,10 m ; 0,05 pour une branche) : rayon monde unique de la ligne uniforme (état etincelant :
 *    `rayon` n'y règle plus l'épaisseur, seulement la taille de l'éclat) ;
 *  - angleUniforme (rad) : rayon angulaire maximal à l'écran de la ligne uniforme ; par défaut 0,0045 ×
 *    rayonUniforme / 0,10 (même distance de bascule ≈ 22 m).
 * Méthodes en plus du contrat : progression (getter), tangenteA(u), pousser(duree, cible),
 * gerbe(n, point?), semer(n, u0, u1), setDebit(n/s), setEclat(k), couleurUI(), couleurLumiere().
 */
export function creerTrait(ctx, opts = {}) {
  opts = opts || {};
  const {
    points,
    anguleux = true,
    eclair = { niveaux: 3, amplitude: 0.15, segMin: 3, segMax: 6 },
    plagesSol = [],
    sol = null,
    rayon = [0.08, 0.22],
    rayonMinPx = 1.2,
    etat = 'air',
    etincelles = true,
    graine = 1,
  } = opts;
  const U = (ctx && ctx.U) || {};
  const basse = !!(ctx && ctx.qualite === 'basse');
  const rng = creerRng(graine);
  const rngEtin = creerRng((Number(graine) || 1) * 977 + 3);

  // points de contrôle (au moins 2)
  let ctrl = (Array.isArray(points) ? points : []).map(versV3);
  if (ctrl.length < 2) {
    console.warn('[trait] il faut au moins 2 points de contrôle.');
    const p0 = ctrl[0] || new THREE.Vector3();
    ctrl = [p0, p0.clone().add(new THREE.Vector3(0, -0.5, 0))];
  }
  const r0 = Array.isArray(rayon) ? +rayon[0] : +rayon;
  const r1 = Array.isArray(rayon) ? +rayon[1] : +rayon;
  const rayons = [Number.isFinite(r0) ? Math.max(0.002, r0) : 0.08, Number.isFinite(r1) ? Math.max(0.002, r1) : 0.22];
  const etatInitial = ETATS[etat] ? etat : 'air';

  const chemin = construireChemin(ctrl, {
    anguleux: anguleux !== false,
    eclair: eclair && typeof eclair === 'object' ? eclair : null,
    plagesSol, sol, etat: etatInitial, rng,
    autoPlat: opts.autoPlat !== false,
  });
  const L = chemin.longueur;
  // 8 côtés en haute (le Trait est vu de très près dans l'intro), 6 en basse.
  // OMEGA (ligne uniforme) : 16 / 10 en etincelant : la largeur de silhouette d'un polygone varie de 2r·cos(pi/S)
  // à 2r selon son orientation (7,6 % à 8 côtés, 13,4 % à 6 : ≈ 1 à 2 px d'un tronçon à l'autre) ; 1,9 % / 4,9 %
  const geos = construireGeometries(chemin, {
    cotes: etatInitial === 'etincelant' ? (basse ? 10 : 16) : (basse ? 6 : 8),
    rayon: rayons,
    phase: rng() * 10,
  });

  // positions et abscisses pour les requêtes (pointA, plusProche)
  const n = chemin.pts.length;
  const P3 = new Float32Array(n * 3);
  chemin.pts.forEach((p, i) => { P3[i * 3] = p.v.x; P3[i * 3 + 1] = p.v.y; P3[i * 3 + 2] = p.v.z; });
  const abs = chemin.abs;

  // ---- uniforms : ceux de U par référence, les autres propres au Trait (partagés par ses 3 maillages)
  const partage = (nom, defaut) => (U[nom] && 'value' in U[nom] ? U[nom] : { value: defaut });
  const propreProj = !(U.uProjEchelle && 'value' in U.uProjEchelle);
  const propreRes = !(U.uResolution && 'value' in U.uResolution);
  const uProgression = { value: 0 };
  const uLongueur = { value: L };
  const uTemps = { value: 0 };
  const uChaleur = { value: 1 };
  const uProjEchelle = partage('uProjEchelle', 1000);
  const uResolution = partage('uResolution', new THREE.Vector2(1600, 900));
  const uFlash = partage('uFlash', 0);
  const uCoulFlash = partage('uFlashCouleur', new THREE.Color('#DDF3FF'));
  const uCoulLune = partage('uLuneCouleur', new THREE.Color('#A9BCD0'));
  const uLuneDir = partage('uLuneDir', new THREE.Vector3(-0.25, 0.55, -0.8).normalize());
  const uPulsation = { value: 0 };
  const uOndulation = { value: 0 };
  const uLueur = { value: 0.4 };

  const courant = copierEtat(ETATS[etatInitial], {});
  // OMEGA (ligne uniforme) : uniforms partagés par le tube ET le halo (uUniforme suit l'état : 1 en etincelant)
  const rUniOpt = +opts.rayonUniforme, aUniOpt = +opts.angleUniforme;
  const rayonUni = Number.isFinite(rUniOpt) && rUniOpt > 0 ? rUniOpt : (opts.branche ? RAYON_UNI * 0.5 : RAYON_UNI);
  const uUniforme = { value: courant.uniforme };
  const uRayonUni = { value: rayonUni };
  const uAngleMax = { value: Number.isFinite(aUniOpt) && aUniOpt > 0 ? aUniOpt : ANGLE_UNI * (rayonUni / RAYON_UNI) };
  const uTube = {
    uProgression, uLongueur, uTemps, uChaleur, uPulsation, uOndulation, uLueur, uProjEchelle, uFlash,
    uUniforme, uRayonUni, uAngleMax,
    uRayonMinPx: { value: Math.max(0, Number.isFinite(+rayonMinPx) ? +rayonMinPx : 1.2) },
    uSeuilCroute: { value: courant.seuil },
    uBraise: { value: courant.braise },
    uPaillettes: { value: courant.paillettes },
    uCoulFusion: { value: courant.fusion.clone() },
    uCoulChaud: { value: courant.chaud.clone() },
    uCoulPointe: { value: courant.pointe.clone() },
    uCoulCroute: { value: courant.croute.clone() },
    uCoulFlash,
    uCoulLune,
    uLuneDir,
  };
  // Les matériaux restent toujours visibles : à progression nulle, le tube s'effondre sur son
  // axe (rayon × 0) et tout fragment au-delà de la pointe est rejeté. Un clone de matériau
  // (reflet géométrique) suit donc la progression sans rien avoir à recopier.
  const matTube = rendreClonable(new THREE.ShaderMaterial({
    uniforms: Object.assign(uniformsBrouillard(), uTube),
    vertexShader: TUBE_VS,
    fragmentShader: TUBE_FS,
    fog: true,
    side: THREE.FrontSide,
  }));

  const uHalo = {
    uProgression, uLongueur, uTemps, uChaleur, uPulsation, uLueur, uProjEchelle,
    uUniforme, uRayonUni, uAngleMax,
    uHaloLargeur: { value: courant.haloLargeur },
    uHaloSol: { value: courant.haloSol },
    uHaloIntensite: { value: courant.haloIntensite },
    uHaloCouleur: { value: courant.halo.clone() },
  };
  const matHalo = rendreClonable(new THREE.ShaderMaterial({
    uniforms: Object.assign(uniformsBrouillard(), uHalo),
    vertexShader: HALO_VS,
    fragmentShader: HALO_FS,
    fog: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -4,
  }));

  const mesh = new THREE.Mesh(geos.tube, matTube);
  mesh.name = opts.branche ? 'trait-branche' : 'trait';
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  const meshHalo = new THREE.Mesh(geos.halo, matHalo);
  meshHalo.name = 'trait-halo';
  meshHalo.renderOrder = 1;
  meshHalo.raycast = () => {};
  mesh.add(meshHalo);

  // ---- étincelles et éclat de la pointe (un seul maillage instancié)
  const avecEclat = opts.eclatPointe !== false;
  let etin = null;
  const uEtin = {
    uResolution, uProjEchelle, uTemps,
    uTrainee: { value: courant.trainee },
    uCoulA: { value: courant.etinA.clone() },
    uCoulB: { value: courant.etinB.clone() },
  };
  if (etincelles || avecEclat) {
    const maxDefaut = opts.branche ? (basse ? 40 : 120) : (basse ? 80 : 300);
    const max = etincelles ? Math.max(8, Math.floor(+opts.etincellesMax || maxDefaut)) : 0;
    etin = creerEtincelles(max, uEtin, creerRng((Number(graine) || 1) * 31 + 7));
    etin.eclat.taille = Math.max(0.45, rayons[1] * 4);
    mesh.add(etin.mesh);
  }

  // ---- états (la trempe : fondu de couleur interpolé)
  let etatCourant = etatInitial;
  let transition = null;
  function appliquer(e) {
    uTube.uCoulFusion.value.copy(e.fusion);
    uTube.uCoulChaud.value.copy(e.chaud);
    uTube.uCoulPointe.value.copy(e.pointe);
    uTube.uCoulCroute.value.copy(e.croute);
    uTube.uSeuilCroute.value = e.seuil;
    uTube.uBraise.value = e.braise;
    uTube.uPaillettes.value = e.paillettes;
    uUniforme.value = e.uniforme;                // OMEGA (ligne uniforme) : interpolé pendant un fondu d'état
    uLueur.value = e.lueur;
    uPulsation.value = e.pulsation;
    uOndulation.value = e.ondulation;
    uHalo.uHaloCouleur.value.copy(e.halo);
    uHalo.uHaloIntensite.value = e.haloIntensite;
    uHalo.uHaloLargeur.value = e.haloLargeur;
    uHalo.uHaloSol.value = e.haloSol;
    uEtin.uCoulA.value.copy(e.etinA);
    uEtin.uCoulB.value.copy(e.etinB);
    uEtin.uTrainee.value = e.trainee;
  }
  appliquer(courant);

  // ---- requêtes géométriques
  function indiceA(s) {
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (abs[mid] <= s) lo = mid; else hi = mid;
    }
    return lo;
  }
  function pointA(u, out = new THREE.Vector3()) {
    const s = clamp01(Number(u) || 0) * L;
    const i = indiceA(s);
    const j = Math.min(n - 1, i + 1);
    const span = abs[j] - abs[i];
    const f = span > 1e-6 ? clamp01((s - abs[i]) / span) : 0;
    return out.set(
      P3[i * 3] + (P3[j * 3] - P3[i * 3]) * f,
      P3[i * 3 + 1] + (P3[j * 3 + 1] - P3[i * 3 + 1]) * f,
      P3[i * 3 + 2] + (P3[j * 3 + 2] - P3[i * 3 + 2]) * f,
    );
  }
  function tangenteA(u, out = new THREE.Vector3()) {
    const i = indiceA(clamp01(Number(u) || 0) * L);
    const a = Math.max(0, Math.min(n - 2, i));
    out.set(P3[(a + 1) * 3] - P3[a * 3], P3[(a + 1) * 3 + 1] - P3[a * 3 + 1], P3[(a + 1) * 3 + 2] - P3[a * 3 + 2]);
    return out.lengthSq() > 1e-12 ? out.normalize() : out.set(0, -1, 0);
  }
  function estPlatA(u) { return geos.SOL[indiceA(clamp01(u) * L)] > 0.5; }

  // Point le plus proche : fenêtre de ±64 échantillons autour du dernier résultat,
  // recherche complète seulement si le minimum tombe au bord de la fenêtre.
  let dernier = 0;
  const tmpQ = new THREE.Vector3();
  function plusProche(v, out = new THREE.Vector3()) {
    const p = v && v.isVector3 ? tmpQ.copy(v) : tmpQ.copy(versV3(v));
    let best = 0, bd = Infinity;
    const scan = (a, b) => {
      for (let i = a; i <= b; i++) {
        const dx = P3[i * 3] - p.x, dy = P3[i * 3 + 1] - p.y, dz = P3[i * 3 + 2] - p.z;
        const d = dx * dx + dy * dy + dz * dz;
        if (d < bd) { bd = d; best = i; }
      }
    };
    const lo = Math.max(0, dernier - 64), hi = Math.min(n - 1, dernier + 64);
    scan(lo, hi);
    if ((best === lo && lo > 0) || (best === hi && hi < n - 1)) { bd = Infinity; scan(0, n - 1); }
    dernier = best;
    // affinage sur les deux segments voisins
    let bs = abs[best];
    out.set(P3[best * 3], P3[best * 3 + 1], P3[best * 3 + 2]);
    for (let k = 0; k < 2; k++) {
      const a = best - 1 + k, b = best + k;
      if (a < 0 || b >= n) continue;
      const ax = P3[a * 3], ay = P3[a * 3 + 1], az = P3[a * 3 + 2];
      const ex = P3[b * 3] - ax, ey = P3[b * 3 + 1] - ay, ez = P3[b * 3 + 2] - az;
      const l2 = ex * ex + ey * ey + ez * ez;
      if (l2 < 1e-12) continue;
      const t = clamp01(((p.x - ax) * ex + (p.y - ay) * ey + (p.z - az) * ez) / l2);
      const qx = ax + ex * t, qy = ay + ey * t, qz = az + ez * t;
      const d = (qx - p.x) ** 2 + (qy - p.y) ** 2 + (qz - p.z) ** 2;
      if (d < bd) { bd = d; bs = abs[a] + (abs[b] - abs[a]) * t; out.set(qx, qy, qz); }
    }
    return { u: bs / L, point: out, distance: Math.sqrt(bd) };
  }

  // ---- animation
  let uPrec = 0;
  let uEmission = 0;
  let vitesse = 0;
  let chaleur = 1;
  let accu = 0;
  let debit = null;
  let echellePx = 1;
  let gainEclat = 1;
  let pousse = null;
  const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpT = new THREE.Vector3();

  function majRepli() {
    if (!propreProj && !propreRes) return;
    const rd = ctx && ctx.renderer;
    const cam = ctx && ctx.camera;
    let W = 1600, H = 900;
    if (rd && rd.domElement) { W = rd.domElement.width || W; H = rd.domElement.height || H; }
    if (propreRes) uResolution.value.set(W, H);
    if (propreProj && cam && cam.isPerspectiveCamera) {
      uProjEchelle.value = H / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2));
    }
  }

  // plancher de rebond des étincelles sur une fissure couchée (pas sous l'eau)
  function plancherA(uk, y) { return estPlatA(uk) && courant.gravite < 0 ? y - 0.03 : undefined; }

  function poserProgression(u) { uProgression.value = clamp01(Number(u) || 0); }

  const api = {
    mesh,
    longueur: L,
    etat: etatInitial,

    uDe(indexPoint) {
      const i = Math.max(0, Math.min(chemin.uCtrl.length - 1, Math.round(Number(indexPoint) || 0)));
      return chemin.uCtrl[i];
    },

    setProgression(u) { pousse = null; poserProgression(u); },

    get progression() { return uProgression.value; },

    // Pousse la pointe jusqu'à `cible` en `duree` s (une branche qui jaillit vers le héros),
    // puis l'embrase d'une gerbe (o.gerbe étincelles, 40 par défaut ; 0 pour aucune).
    pousser(duree = 0.6, cible = 1, o = {}) {
      const vers = clamp01(Number.isFinite(+cible) ? +cible : 1);
      pousse = {
        de: uProgression.value, vers, t: 0,
        duree: Math.max(0.01, Number(duree) || 0.6),
        gerbe: o && o.gerbe !== undefined ? Math.max(0, +o.gerbe || 0) : 40,
      };
      return api;
    },

    setEtat(nom, duree = 0.6) {
      const cible = ETATS[nom] ? nom : 'air';
      api.etat = cible;
      if (cible === etatCourant && !transition) return;
      etatCourant = cible;
      const d = Math.max(0, Number(duree) || 0);
      if (d === 0) { copierEtat(ETATS[cible], courant); appliquer(courant); transition = null; return; }
      transition = { de: copierEtat(courant, {}), vers: ETATS[cible], t: 0, duree: d };
    },

    pointe(out = new THREE.Vector3()) { return pointA(uProgression.value, out); },
    pointA,
    tangenteA,
    plusProche,

    // couleur à transmettre au curseur de l'interface et à la lumière qui suit la pointe
    couleurUI() { return DEF_ETATS[etatCourant].ui; },
    couleurLumiere(out = new THREE.Color()) { return out.copy(courant.lumiere); },

    // gerbe ponctuelle (impact, fin de remplissage…) : à la pointe par défaut
    gerbe(nombre = 60, point = null, o = {}) {
      if (!etin || !etincelles) return;
      o = o || {};
      const origine = point ? versV3(point) : pointA(uProgression.value, tmpA);
      const plancher = o.plancher ?? (point ? undefined : plancherA(uProgression.value, origine.y));
      const nb = Math.max(0, Math.floor(Number(nombre) || 0));
      for (let k = 0; k < nb; k++) {
        etin.emettre(origine.x, origine.y, origine.z, courant, {
          force: o.force ?? 1.6, dir: o.direction || null, poussee: o.poussee ?? 2, plancher, echellePx,
        });
      }
    },
    // étincelles semées le long de la partie dessinée, entre u0 et u1 (elles retombent)
    semer(nombre = 30, u0 = 0, u1 = null, o = {}) {
      if (!etin || !etincelles) return;
      o = o || {};
      const fin = Math.min(u1 == null ? uProgression.value : clamp01(+u1 || 0), uProgression.value);
      const debut = Math.min(clamp01(+u0 || 0), fin);
      const nb = Math.max(0, Math.floor(Number(nombre) || 0));
      for (let k = 0; k < nb; k++) {
        const uk = debut + (fin - debut) * rngEtin();
        pointA(uk, tmpB);
        etin.emettre(tmpB.x, tmpB.y, tmpB.z, courant, {
          force: o.force ?? 0.55, dir: null, poussee: 0, plancher: plancherA(uk, tmpB.y), echellePx,
        });
      }
    },
    // débit d'étincelles à la pointe (par seconde) ; null = automatique (15 au repos, 60 en mouvement)
    setDebit(parSeconde) { debit = parSeconde == null ? null : Math.max(0, +parSeconde || 0); },
    // intensité de l'éclat de la pointe (1 par défaut, 0 l'éteint)
    setEclat(k) { gainEclat = Math.max(0, Number.isFinite(+k) ? +k : 1); },

    update(t, dt) {
      dt = Number.isFinite(dt) ? Math.max(0, Math.min(0.1, dt)) : 1 / 60;
      uTemps.value = Number.isFinite(t) ? t : uTemps.value + dt;
      majRepli();
      echellePx = Math.max(1, Math.min(2.2, (uResolution.value.y || 900) / 1100));

      // croissance animée (pousser)
      if (pousse) {
        pousse.t += dt;
        const x = clamp01(pousse.t / pousse.duree);
        const k = x * x * (3 - 2 * x);
        poserProgression(pousse.de + (pousse.vers - pousse.de) * k);
        if (x >= 1) {
          const g = pousse.vers > pousse.de ? pousse.gerbe : 0;
          pousse = null;
          if (g > 0) api.gerbe(g);
        }
      }

      if (transition) {
        transition.t += dt;
        const k = lisse(0, 1, transition.t / transition.duree);
        melangerEtats(transition.de, transition.vers, k, courant);
        appliquer(courant);
        if (transition.t >= transition.duree) transition = null;
      }

      // vitesse de la pointe : vive quand elle avance, plus sourde au repos
      const u = uProgression.value;
      const v = dt > 0 ? (Math.abs(u - uPrec) * L) / dt : 0;
      const recule = u < uPrec;
      uPrec = u;
      vitesse = amortir(vitesse, Math.min(v, 60), 8, dt);
      const bouge = lisse(0.25, 2.0, vitesse);
      chaleur = amortir(chaleur, 0.68 + 0.32 * bouge, 4, dt);
      uChaleur.value = chaleur;

      if (etin) {
        // étincelles à la pointe : 15/s au repos, 60/s quand elle avance (SPEC 6.7.6)
        if (etincelles && u > 1e-4 && debit !== 0) {
          const taux = debit ?? (15 + 45 * bouge);
          accu += taux * dt;
          const nb = Math.min(40, Math.floor(accu));
          accu -= nb;
          if (nb > 0) {
            // réparties sur le chemin parcouru depuis la dernière image (3 m au plus) ;
            // au rembobinage, seulement autour de la pointe
            const u1 = u;
            const u0 = recule ? Math.max(0, u - 0.25 / L) : Math.max(Math.min(uEmission, u), u - 3 / L);
            tangenteA(u, tmpT).multiplyScalar(recule ? 0.8 : -0.8);
            for (let k = 0; k < nb; k++) {
              const uk = u0 + (u1 - u0) * rngEtin();
              pointA(uk, tmpB);
              etin.emettre(tmpB.x, tmpB.y, tmpB.z, courant, {
                force: 1, dir: tmpT, poussee: 1, plancher: plancherA(uk, tmpB.y), echellePx,
              });
            }
          }
        } else {
          accu = 0;
        }
        uEmission = u;

        // éclat de la pointe : plus vif quand elle avance, jamais éteint tant qu'elle est là
        if (avecEclat && u > 1e-4) {
          pointA(u, tmpA);
          etin.eclat.x = tmpA.x; etin.eclat.y = tmpA.y; etin.eclat.z = tmpA.z;
          etin.eclat.intensite = clamp01((chaleur - 0.5) / 0.5) * gainEclat * clamp01((u * L) / 0.6);
        } else {
          etin.eclat.intensite = 0;
        }
        etin.update(dt, courant);
      }
    },

    dispose() {
      pousse = null;
      transition = null;
      if (mesh.parent) mesh.parent.remove(mesh);
      geos.tube.dispose();
      geos.halo.dispose();
      matTube.dispose();
      matHalo.dispose();
      if (etin) etin.dispose();
    },
  };
  // référence non énumérable : un clone (Object3D.copy passe userData par JSON) reste sûr
  try { Object.defineProperty(mesh.userData, 'trait', { value: api, enumerable: false, configurable: true }); } catch (e) { /* rien */ }
  return api;
}

/**
 * creerBranche(ctx, depart, arrivee, opts) → même interface que creerTrait.
 * Polyligne générée par point milieu (2 niveaux, ±12 % de la longueur de chaque segment),
 * puis foudroyée finement. Plus fine par défaut (rayon [0.035, 0.1]).
 *  - arrivee : un point, ou une liste de points de passage (le dernier est l'arrivée) ;
 *    uDe(i) renvoie alors l'abscisse du i-ème point (0 = départ, 1 = premier passage…) ;
 *  - opts.sol (+ opts.surSol, vrai par défaut si sol est fourni) : branche posée au sol ;
 *  - pour la faire jaillir en 0,6 s : branche.pousser(0.6) (ou setProgression sur une plage de p).
 */
export function creerBranche(ctx, depart, arrivee, opts = {}) {
  opts = opts || {};
  const a = versV3(depart);
  const plusieurs = Array.isArray(arrivee) && arrivee.length > 0 && typeof arrivee[0] !== 'number';
  const cibles = plusieurs ? arrivee.map(versV3) : [versV3(arrivee)];
  const rng = creerRng((Number(opts.graine) || 11) * 7919 + 13);
  const surSol = opts.surSol ?? typeof opts.sol === 'function';
  const tmp = new THREE.Vector3();
  let pts = [a, ...cibles];
  for (let niv = 0; niv < 2; niv++) {
    const suivant = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const p = pts[i], q = pts[i + 1];
      const l = p.distanceTo(q);
      const m = p.clone().lerp(q, 0.5 + (rng() - 0.5) * 0.2);
      if (l > 0.05) {
        const d = q.clone().sub(p).divideScalar(l);
        m.addScaledVector(perpAleatoire(d, surSol, rng, tmp), l * 0.12 * (rng() * 2 - 1));
      }
      suivant.push(m, q);
    }
    pts = suivant;
  }
  const o = {
    anguleux: true,
    eclair: { niveaux: 2, amplitude: 0.07, segMin: 1, segMax: 2 },
    rayon: [0.035, 0.1],
    etat: 'air',
    etincelles: true,
    ...opts,
    points: pts,
    branche: true,
  };
  if (surSol && typeof opts.sol === 'function' && !opts.plagesSol) o.plagesSol = [[0, pts.length - 1]];
  const api = creerTrait(ctx, o);
  // chaque segment d'origine a été coupé en 4 : le point de passage i est l'indice 4·i
  const uDeBrut = api.uDe;
  api.uDe = (i) => uDeBrut(Math.max(0, Math.min(cibles.length, Math.round(Number(i) || 0))) * 4);
  return api;
}
