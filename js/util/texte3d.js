// =====================================================================================
//  util/texte3d.js : polices, gravures SDF tirées d'un canvas, texte circulaire, atlas.
//  Aucun texte extrudé depuis une police : tout passe par des champs de distance (SDF).
//  Charte sombre (02/12) : une seule police, Outfit (graisses 300 à 800), dans tous les canvas ; un ancien nom
//  de famille (Noto Serif Display, JetBrains Mono, Inter Tight) passé à policeCanvas est remplacé par Outfit.
//  Encodage des SDF : valeur = 0,5 + 0,5 · clamp(dSignée / rayon, −1, 1),
//  distance POSITIVE à l'intérieur des lettres (0,5 = bord exact).
// =====================================================================================
import * as THREE from 'three';

const INF = 1e20;

// ---------------------------------------------------------------- polices

// Échantillons de chargement (Outfit n'a pas de grec : latin et accents français seulement)
const ECHANTILLON = '0123456789k ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz·{};</>()=';
const ECHANTILLON_FR = ECHANTILLON + 'ÉÈÊÀÂÇÎÔÛÙéèêàâçîôûù’—–';

// Anciennes familles du site : remplacées par Outfit (charte : une seule police, partout).
const ANCIENNES = /"?(Noto Serif Display|JetBrains Mono|Inter Tight)"?/gi;
// Pile de repli ajoutée à une police canvas sans repli (police système si Outfit manque).
const PILE_OUTFIT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

export const etatPolices = { pret: false, repli: false };

// Complète une police canvas par sa pile de repli, après avoir remplacé une ancienne famille par Outfit.
// Ainsi, même si la police web manque, le canvas dessine en police système sans rien casser.
export function policeCanvas(police) {
  const p = String(police || '400 100px "Outfit"').trim().replace(ANCIENNES, '"Outfit"');
  if (p.includes(',')) return p;
  return p + ', ' + PILE_OUTFIT;
}

function attendre(ms) { return new Promise((r) => setTimeout(r, ms)); }

function familleChargee(famille) {
  try {
    if (!document.fonts || typeof document.fonts.forEach !== 'function') return false;
    let ok = false;
    document.fonts.forEach((f) => {
      if (String(f.family).replace(/["']/g, '').trim() === famille && f.status === 'loaded') ok = true;
    });
    return ok;
  } catch (e) {
    return false;
  }
}

let promessePolices = null;

// À appeler (et attendre) une fois pendant le loader, avant tout dessin dans un canvas.
// Outfit (feuille Google Fonts d'index.html, graisses 300 à 800) : on demande chaque graisse utilisée
// (titres 600, texte 400, libellés 500, plus 300 / 700 / 800) avec le texte exact (accents compris).
export async function chargerPolices() {
  if (!promessePolices) {
    promessePolices = (async () => {
      if (typeof document === 'undefined' || !document.fonts || !document.fonts.load) {
        etatPolices.repli = true;
        etatPolices.pret = true;
        return etatPolices;
      }
      const demandes = [300, 400, 500, 600, 700, 800]
        .map((g) => document.fonts.load(g + ' 64px "Outfit"', ECHANTILLON_FR).catch(() => null));
      await Promise.race([Promise.all(demandes), attendre(2500)]);
      let ok = familleChargee('Outfit');
      if (!ok) {
        try { ok = document.fonts.check('400 64px "Outfit"', 'Aa0') && familleChargee('Outfit'); } catch (e) { ok = false; }
      }
      if (!ok) {
        etatPolices.repli = true;
        console.info('[texte3d] Outfit indisponible après 2,5 s : repli sur la police système.');
      }
      etatPolices.pret = true;
      return etatPolices;
    })();
  }
  return promessePolices;
}

// ---------------------------------------------------------------- outils canvas

function creerCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

function taillePx(police) {
  const m = /(\d+(?:\.\d+)?)px/.exec(police);
  return m ? parseFloat(m[1]) : 0;
}

function avecTaille(police, t) {
  return /(\d+(?:\.\d+)?)px/.test(police)
    ? police.replace(/(\d+(?:\.\d+)?)px/, t.toFixed(2) + 'px')
    : t.toFixed(2) + 'px ' + police;
}

function hauteurCapitale(g, taille) {
  const m = g.measureText('H');
  return m.actualBoundingBoxAscent > 0 ? m.actualBoundingBoxAscent : taille * 0.7;
}

// Mesure de l'encre réelle d'une ligne, avec interlettrage optionnel (en px).
function mesurer(g, texte, espPx) {
  const car = Array.from(texte);
  if (!espPx) {
    const m = g.measureText(texte);
    const gauche = m.actualBoundingBoxLeft || 0;
    const droite = m.actualBoundingBoxRight || m.width;
    return {
      largeur: gauche + droite, gauche,
      asc: m.actualBoundingBoxAscent || 0, desc: m.actualBoundingBoxDescent || 0,
      positions: null,
    };
  }
  let x = 0, min = Infinity, max = -Infinity, asc = 0, desc = 0;
  const positions = [];
  for (const c of car) {
    const m = g.measureText(c);
    positions.push(x);
    min = Math.min(min, x - (m.actualBoundingBoxLeft || 0));
    max = Math.max(max, x + (m.actualBoundingBoxRight || m.width));
    asc = Math.max(asc, m.actualBoundingBoxAscent || 0);
    desc = Math.max(desc, m.actualBoundingBoxDescent || 0);
    x += m.width + espPx;
  }
  if (!car.length) { min = 0; max = 0; }
  return { largeur: max - min, gauche: -min, asc, desc, positions, car };
}

function ecrire(g, texte, x, y, mes) {
  if (!mes.positions) { g.fillText(texte, x, y); return; }
  mes.car.forEach((c, i) => g.fillText(c, x + mes.positions[i], y));
}

// ---------------------------------------------------------------- transformée de distance

// Transformée de distance euclidienne de Felzenszwalb (passe 1D, enveloppe de paraboles).
function edt1d(grille, depart, pas, n, f, v, z) {
  v[0] = 0;
  z[0] = -INF;
  z[1] = INF;
  f[0] = grille[depart];
  for (let q = 1, k = 0, s = 0; q < n; q++) {
    f[q] = grille[depart + q * pas];
    const q2 = q * q;
    do {
      const r = v[k];
      s = (f[q] - f[r] + q2 - r * r) / (q - r) / 2;
    } while (s <= z[k] && --k > -1);
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = INF;
  }
  for (let q = 0, k = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const r = v[k];
    const qr = q - r;
    grille[depart + q * pas] = f[r] + qr * qr;
  }
}

function edt2d(grille, w, h, f, v, z) {
  for (let x = 0; x < w; x++) edt1d(grille, x, w, h, f, v, z);
  for (let y = 0; y < h; y++) edt1d(grille, y * w, 1, w, f, v, z);
}

// Distances signées (px, positives à l'intérieur) d'une zone du canvas.
// Le bord anticipé à 0,5 d'alpha donne une précision sous-pixel.
function distancesSignees(g, x0, y0, w, h) {
  const img = g.getImageData(x0, y0, w, h).data;
  const n = w * h;
  const ext = new Float32Array(n);
  const int = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = img[i * 4 + 3] / 255;
    if (a >= 0.999) { ext[i] = 0; int[i] = INF; }
    else if (a <= 0.001) { ext[i] = INF; int[i] = 0; }
    else {
      const d = 0.5 - a;
      ext[i] = d > 0 ? d * d : 0;
      int[i] = d < 0 ? d * d : 0;
    }
  }
  const L = Math.max(w, h);
  const f = new Float32Array(L);
  const v = new Int32Array(L);
  const z = new Float32Array(L + 1);
  edt2d(ext, w, h, f, v, z);
  edt2d(int, w, h, f, v, z);
  const sd = ext; // réutilise le tampon
  for (let i = 0; i < n; i++) sd[i] = Math.sqrt(int[i]) - Math.sqrt(ext[i]);
  return sd;
}

const encoder = (d, R) => Math.round(255 * (0.5 + 0.5 * Math.max(-1, Math.min(1, d / R))));

function textureSDF(data, w, h) {
  const t = new THREE.DataTexture(data, w, h, THREE.RedFormat, THREE.UnsignedByteType);
  t.unpackAlignment = 1;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.flipY = false;
  t.needsUpdate = true;
  return t;
}

// Petit cache (LRU, plafonné à ~24 Mo de données CPU) : un même SDF demandé deux fois
// (reflets, reconstruction en basse) n'est calculé qu'une fois. dispose() reste sûr :
// three re-téléverse la texture si elle resert.
const cache = new Map();
const OCTETS_MAX = 24e6;
let octetsCache = 0;
function poids(valeur, defaut = 0) {
  const img = valeur && valeur.texture && valeur.texture.image;
  if (img && img.data && img.data.byteLength) return img.data.byteLength;
  if (img && img.width && img.height) return img.width * img.height * 4;
  return defaut;
}
function lire(cle) {
  const e = cache.get(cle);
  if (!e) return null;
  cache.delete(cle);          // remis en fin de file (le plus récent)
  cache.set(cle, e);
  return e.valeur;
}
function memoriser(cle, valeur) {
  const o = poids(valeur);
  const ancien = cache.get(cle);
  if (ancien) { octetsCache -= ancien.o; cache.delete(cle); }
  cache.set(cle, { valeur, o });
  octetsCache += o;
  while ((octetsCache > OCTETS_MAX || cache.size > 48) && cache.size > 1) {
    const [k, e] = cache.entries().next().value;
    cache.delete(k);
    octetsCache -= e.o;
  }
  return valeur;
}

// ---------------------------------------------------------------- gravure SDF

/**
 * gravureSDF({ lignes: [{ texte, police, y, hauteur, x?, espacement? }], largeur, hauteur, rayon })
 *  - y : centre vertical de la ligne, de 0 (haut) à 1 (bas), comme sur une page ;
 *  - hauteur : hauteur de CAPITALE visée, en fraction de la hauteur de la texture ;
 *  - x : centre horizontal (0,5 par défaut) ; espacement : interlettrage en em (0 par défaut).
 * La ligne est réduite si elle déborde en largeur. Ligne vide : ignorée.
 * Retour : { texture (RedFormat, 0,5 = bord), ratio (largeur / hauteur), zones, largeur,
 *            hauteur, vide }. zones[i] = { u0, u1, v0, v1 } : encre de la ligne i en UV
 *            (v vers le haut, comme les UV three), ou null si la ligne est vide.
 * Pour tenir le budget de construction, le calcul se fait au plus sur ~1 Mpx (option budget) :
 * la texture peut donc être un peu plus petite que demandé (mêmes proportions, rendu
 * identique en UV puisque l'encodage est relatif au rayon).
 */
export function gravureSDF({ lignes = [], largeur = 1024, hauteur = 2048, rayon = 16, budget = 1.0e6 } = {}) {
  const cle = 'g' + JSON.stringify([lignes, largeur, hauteur, rayon, budget, etatPolices.repli]);
  const deja = lire(cle);
  if (deja) return deja;

  const f = Math.min(1, Math.sqrt(budget / Math.max(1, largeur * hauteur)));
  const W = Math.max(16, Math.round(largeur * f));
  const H = Math.max(16, Math.round(hauteur * f));
  const R = Math.max(1.5, rayon * f);
  const out = new Uint8Array(W * H); // 0 = loin à l'extérieur
  const zones = [];
  const boites = [];

  const liste = Array.isArray(lignes) ? lignes : [];
  let g = null;
  if (typeof document !== 'undefined' && liste.some((l) => l && String(l.texte ?? '').trim())) {
    const cv = creerCanvas(W, H);
    g = cv.getContext('2d', { willReadFrequently: true });
  }

  for (const l of liste) {
    const texte = l ? String(l.texte ?? '').trim() : '';
    if (!texte || !g) { zones.push(null); continue; }
    const police = policeCanvas(l.police || '600 400px "Outfit"'); // titres : Outfit 600
    const yC = (l.y ?? 0.5) * H;
    const xC = (l.x ?? 0.5) * W;
    const capCible = Math.max(3, (l.hauteur ?? 0.1) * H);
    const espEm = +l.espacement || 0;

    // taille de police pour obtenir la hauteur de capitale voulue
    const t0 = taillePx(police) || 100;
    g.font = avecTaille(police, t0);
    let taille = t0 * (capCible / hauteurCapitale(g, t0));
    g.font = avecTaille(police, taille);
    let mes = mesurer(g, texte, espEm * taille);
    const largeurMax = W - 2 * (R + 4);
    if (mes.largeur > largeurMax && mes.largeur > 0) {
      taille *= largeurMax / mes.largeur;
      g.font = avecTaille(police, taille);
      mes = mesurer(g, texte, espEm * taille);
    }
    const cap = hauteurCapitale(g, taille);
    const yBase = yC + cap / 2;
    const xEncre = xC - mes.largeur / 2;
    g.fillStyle = '#ffffff';
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    ecrire(g, texte, xEncre + mes.gauche, yBase, mes);

    const b = { x0: xEncre, x1: xEncre + mes.largeur, y0: yBase - mes.asc, y1: yBase + mes.desc };
    boites.push(b);
    zones.push({ u0: b.x0 / W, u1: b.x1 / W, v0: 1 - b.y1 / H, v1: 1 - b.y0 / H });
  }

  // champ de distance, zone par zone (boîte d'encre élargie du rayon)
  const pad = Math.ceil(R) + 2;
  for (const b of boites) {
    const x0 = Math.max(0, Math.floor(b.x0) - pad), x1 = Math.min(W, Math.ceil(b.x1) + pad);
    const y0 = Math.max(0, Math.floor(b.y0) - pad), y1 = Math.min(H, Math.ceil(b.y1) + pad);
    const w = x1 - x0, h = y1 - y0;
    if (w <= 1 || h <= 1) continue;
    const sd = distancesSignees(g, x0, y0, w, h);
    for (let y = 0; y < h; y++) {
      const ligne = (H - 1 - (y0 + y)) * W + x0;   // retournée : v = 1 en haut
      for (let x = 0; x < w; x++) {
        const val = encoder(sd[y * w + x], R);
        const o = ligne + x;
        if (val > out[o]) out[o] = val;
      }
    }
  }

  const res = {
    texture: textureSDF(out, W, H),
    ratio: largeur / hauteur,
    zones,
    largeur: W,
    hauteur: H,
    vide: boites.length === 0,
  };
  return memoriser(cle, res);
}

// ---------------------------------------------------------------- texte circulaire

/**
 * texteCirculaire({ texte, police, rayonInt, rayonExt, taille = 2048 }) → { texture, ... }
 * SDF en anneau (lunette). La texture couvre le carré [−rayonExt, rayonExt]² centré sur
 * l'anneau : UV (0,5 ; 0,5) = centre, rayon UV 0,5 = rayonExt (unités libres, en mètres
 * par exemple). Le texte se lit dans le sens horaire depuis midi, le haut des lettres
 * vers l'extérieur. Il est réparti sur tout le tour (prévoir un séparateur final « · »).
 * Calcul en « canvas polaire » : bande déroulée → SDF → rééchantillonnage en anneau.
 * Options : hauteur (capitale en fraction de la bande, 0,56), espacement (em),
 * remplir (true : étale le texte sur 360°), angle (départ en degrés, horaire).
 * Retour : { texture, echelleUV: 1 / (2 · rayonExt), taille, vide }.
 * Astuce : uvRadiaux(geometrie, rayonExt) pose les bons UV sur une ExtrudeGeometry d'anneau.
 */
export function texteCirculaire({
  texte = '', police = '500 64px "Outfit"', rayonInt = 0.8, rayonExt = 1, taille = 2048,
  rayon, hauteur = 0.56, espacement = 0.12, remplir = true, angle = 0, budget = 1.6e6,
} = {}) {
  const cle = 'c' + JSON.stringify([texte, police, rayonInt, rayonExt, taille, rayon, hauteur, espacement, remplir, angle, budget, etatPolices.repli]);
  const deja = lire(cle);
  if (deja) return deja;

  const f = Math.min(1, Math.sqrt(budget / Math.max(1, taille * taille)));
  const N = Math.max(64, Math.round(taille * f));
  const R = Math.max(1.5, (rayon ?? taille / 128) * f);
  const demi = N / 2;
  const rapport = Math.max(0.05, Math.min(0.97, (+rayonInt || 0) / (+rayonExt || 1)));
  const rE = demi * 0.985;
  const rI = demi * rapport;
  const bande = rE - rI;
  const pad = Math.ceil(R) + 2;
  const rRef = (rI + rE) / 2;
  const Ls = Math.max(64, Math.round(2 * Math.PI * rRef));
  const Ws = Ls + 2 * pad;
  const Hs = Math.ceil(bande) + 2 * pad;
  const out = new Uint8Array(N * N);
  const chaine = String(texte ?? '');
  let vide = true;

  if (chaine.trim() && typeof document !== 'undefined') {
    vide = false;
    const cv = creerCanvas(Ws, Hs);
    const g = cv.getContext('2d', { willReadFrequently: true });
    const pol = policeCanvas(police);
    const t0 = taillePx(pol) || 64;
    g.font = avecTaille(pol, t0);
    let t = t0 * ((bande * hauteur) / hauteurCapitale(g, t0));
    g.font = avecTaille(pol, t);
    const car = Array.from(chaine);
    let largeurs = car.map((c) => g.measureText(c).width);
    let total = largeurs.reduce((a, b) => a + b, 0) + espacement * t * car.length;
    if (total > Ls * 0.98) {                       // trop long pour un tour : on réduit
      t *= (Ls * 0.98) / total;
      g.font = avecTaille(pol, t);
      largeurs = car.map((c) => g.measureText(c).width);
      total = largeurs.reduce((a, b) => a + b, 0) + espacement * t * car.length;
    }
    const surplus = remplir ? (Ls - total) / car.length : 0;
    const cap = hauteurCapitale(g, t);
    const yBase = pad + bande / 2 + cap / 2;       // rangée 0 = extérieur : lettres debout
    const x0 = pad + (remplir ? 0 : (Ls - total) / 2) + ((angle % 360 + 360) % 360) / 360 * Ls;
    g.fillStyle = '#ffffff';
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    // trois passages (−tour, tour, +tour) : la couture reste continue
    for (const dec of [-Ls, 0, Ls]) {
      let x = x0 + dec;
      car.forEach((c, i) => {
        const pas = largeurs[i] + espacement * t + surplus;
        if (x + pas > -t && x < Ws + t) g.fillText(c, x + (espacement * t + surplus) / 2, yBase);
        x += pas;
      });
    }
    const sd = distancesSignees(g, 0, 0, Ws, Hs);

    // rééchantillonnage polaire → anneau (bilinéaire)
    const rMin = Math.max(0, rI - pad), rMax = rE + pad;
    const deuxPi = Math.PI * 2;
    for (let y = 0; y < N; y++) {
      const dy = y + 0.5 - demi;
      const ligne = (N - 1 - y) * N;               // retournée : v = 1 en haut (midi)
      for (let x = 0; x < N; x++) {
        const dx = x + 0.5 - demi;
        const r = Math.sqrt(dx * dx + dy * dy);
        if (r < rMin || r > rMax) continue;
        let th = Math.atan2(dx, -dy);              // 0 à midi, sens horaire
        if (th < 0) th += deuxPi;
        const fx = pad + (th / deuxPi) * Ls - 0.5;
        const fy = rE + pad - r - 0.5;
        const ix = Math.max(0, Math.min(Ws - 2, Math.floor(fx)));
        const iy = Math.max(0, Math.min(Hs - 2, Math.floor(fy)));
        const ax = Math.max(0, Math.min(1, fx - ix)), ay = Math.max(0, Math.min(1, fy - iy));
        const i0 = iy * Ws + ix;
        const d = (sd[i0] * (1 - ax) + sd[i0 + 1] * ax) * (1 - ay)
          + (sd[i0 + Ws] * (1 - ax) + sd[i0 + Ws + 1] * ax) * ay;
        out[ligne + x] = encoder(d, R);
      }
    }
  }

  const res = { texture: textureSDF(out, N, N), echelleUV: 1 / (2 * (+rayonExt || 1)), taille: N, vide };
  return memoriser(cle, res);
}

// Pose des UV planaires centrés sur une géométrie d'anneau (ExtrudeGeometry d'une Shape
// en xy, par exemple) pour lire la texture de texteCirculaire. axes : 'xy' ou 'xz'.
export function uvRadiaux(geometrie, rayonExt, axes = 'xy') {
  const pos = geometrie?.attributes?.position;
  if (!pos) return geometrie;
  const k = 1 / (2 * (+rayonExt || 1));
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const a = pos.getX(i);
    const b = axes === 'xz' ? -pos.getZ(i) : pos.getY(i);
    uv[i * 2] = a * k + 0.5;
    uv[i * 2 + 1] = b * k + 0.5;
  }
  geometrie.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geometrie;
}

// ---------------------------------------------------------------- atlas de glyphes

/**
 * atlasGlyphes({ glyphes, police, couleur, halo = true }) → { texture, uv(glyphe), ... }
 * Atlas canvas carré (puissance de 2), cellules carrées, glyphes centrés, léger halo.
 * uv(glyphe) → { u0, v0, u1, v1, u, v, du, dv } (v vers le haut, flipY de three compris).
 */
export function atlasGlyphes({ glyphes = '{};</>()=', police = '500 96px "Outfit"', couleur = '#FFD60A', halo = true } = {}) {
  const cle = 'a' + JSON.stringify([glyphes, police, couleur, halo, etatPolices.repli]);
  const deja = lire(cle);
  if (deja) return deja;

  const liste = Array.from(new Set(Array.from(String(glyphes || '?'))));
  const pol = policeCanvas(police);
  const px = taillePx(pol) || 96;
  const cellule = Math.ceil(px * 1.5);
  const cols = Math.max(1, Math.ceil(Math.sqrt(liste.length)));
  const rangs = Math.ceil(liste.length / cols);
  let taille = 64;
  while (taille < Math.max(cols, rangs) * cellule) taille *= 2;

  const table = new Map();
  let texture;
  if (typeof document !== 'undefined') {
    const cv = creerCanvas(taille, taille);
    const g = cv.getContext('2d');
    g.font = pol;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    liste.forEach((c, i) => {
      const cx = ((i % cols) + 0.5) * cellule;
      const cy = (Math.floor(i / cols) + 0.5) * cellule;
      if (halo) {
        g.save();
        g.shadowColor = couleur;
        g.shadowBlur = px * 0.22;
        g.fillStyle = couleur;
        g.globalAlpha = 0.85;
        g.fillText(c, cx, cy);
        g.restore();
      }
      g.fillStyle = couleur;
      g.fillText(c, cx, cy);
    });
    texture = new THREE.CanvasTexture(cv);
    texture.needsUpdate = true;
  } else {
    texture = new THREE.Texture();
  }
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = 4;

  liste.forEach((c, i) => {
    const col = i % cols, rang = Math.floor(i / cols);
    const u0 = (col * cellule) / taille, u1 = ((col + 1) * cellule) / taille;
    const v1 = 1 - (rang * cellule) / taille, v0 = 1 - ((rang + 1) * cellule) / taille;
    table.set(c, Object.freeze({ u0, v0, u1, v1, u: u0, v: v0, du: u1 - u0, dv: v1 - v0 }));
  });

  const res = {
    texture,
    uv: (gl) => table.get(gl) || table.get(liste[0]),
    glyphes: liste,
    colonnes: cols,
    rangs,
    cellule: cellule / taille,
  };
  return memoriser(cle, res);
}
