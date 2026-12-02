// util/anim.js — amortissements, ressorts, easings, interpolation PCHIP, utilitaires (6.7.2).
// Fonctions pures, sans allocation dans les chemins chauds (sauf pchip à la création).

export function clamp(x, a = 0, b = 1) {
  return x < a ? a : x > b ? b : x;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}
export const mix = lerp;

// Amortissement exponentiel indépendant du pas de temps : b + (a − b) · e^(−λ·dt)
export function damp(a, b, lambda, dt) {
  return b + (a - b) * Math.exp(-lambda * dt);
}

// Version Vector3 (modifie `v` en place et le renvoie).
export function dampV3(v, cible, lambda, dt) {
  const k = 1 - Math.exp(-lambda * dt);
  v.x += (cible.x - v.x) * k;
  v.y += (cible.y - v.y) * k;
  v.z += (cible.z - v.z) * k;
  return v;
}

// Angle (radians) : amortit par le chemin le plus court.
export function dampAngle(a, b, lambda, dt) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * (1 - Math.exp(-lambda * dt));
}

// Ressort amorti : a = k·(cible − x) − 2·ζ·√k·v (ζ = amortissement ; 1 = critique).
// Sous-pas à 240 Hz (Euler semi-implicite). etat = { x, v } modifié en place ; renvoie etat.x.
export function ressort(etat, cible, raideur, amortissement, dt) {
  if (!(dt > 0)) return etat.x;
  const n = Math.min(64, Math.max(1, Math.ceil(dt * 240)));
  const h = dt / n;
  const c = 2 * amortissement * Math.sqrt(Math.max(raideur, 0));
  let x = etat.x, v = etat.v || 0;
  for (let i = 0; i < n; i++) {
    const acc = raideur * (cible - x) - c * v;
    v += acc * h;
    x += v * h;
  }
  etat.x = x;
  etat.v = v;
  return x;
}

// Ressort sur Vector3 : etat = { x: Vector3, v: Vector3 }, cible : Vector3.
export function ressortV3(etat, cible, raideur, amortissement, dt) {
  if (!(dt > 0)) return etat.x;
  const n = Math.min(64, Math.max(1, Math.ceil(dt * 240)));
  const h = dt / n;
  const c = 2 * amortissement * Math.sqrt(Math.max(raideur, 0));
  const x = etat.x, v = etat.v;
  for (let i = 0; i < n; i++) {
    v.x += (raideur * (cible.x - x.x) - c * v.x) * h;
    v.y += (raideur * (cible.y - x.y) - c * v.y) * h;
    v.z += (raideur * (cible.z - x.z) - c * v.z) * h;
    x.x += v.x * h;
    x.y += v.y * h;
    x.z += v.z * h;
  }
  return x;
}

export function smoothstep(a, b, x) {
  if (a === b) return x < a ? 0 : 1;
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

// Remappage borné à [0, 1].
export function remap(x, a, b) {
  if (a === b) return x < a ? 0 : 1;
  return clamp((x - a) / (b - a), 0, 1);
}

// Remappage non borné, vers [c, d].
export function remapLibre(x, a, b, c = 0, d = 1) {
  return c + (d - c) * ((x - a) / ((b - a) || 1e-9));
}

export function fract(x) {
  return x - Math.floor(x);
}

// --- Easings (t dans [0, 1]) ---
export function easeInOutCubic(t) {
  t = clamp(t, 0, 1);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}
export function easeOutCubic(t) {
  t = clamp(t, 0, 1);
  return 1 - Math.pow(1 - t, 3);
}
export function easeInCubic(t) {
  t = clamp(t, 0, 1);
  return t * t * t;
}
// power2.inOut (quadratique), utilisé par les plans d'intro.
export function power2InOut(t) {
  t = clamp(t, 0, 1);
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}
export function easeInOutSine(t) {
  t = clamp(t, 0, 1);
  return -(Math.cos(Math.PI * t) - 1) / 2;
}
export function expoOut(t) {
  t = clamp(t, 0, 1);
  return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t);
}
export function expoInOut(t) {
  t = clamp(t, 0, 1);
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t < 0.5 ? Math.pow(2, 20 * t - 10) / 2 : (2 - Math.pow(2, -20 * t + 10)) / 2;
}

// Bosse : 1 au centre, 0 à |x − centre| ≥ largeur, profil lisse.
export function bosse(x, centre, largeur) {
  if (!(largeur > 0)) return x === centre ? 1 : 0;
  return 1 - smoothstep(0, largeur, Math.abs(x - centre));
}

// --- PCHIP : interpolation cubique monotone (Fritsch-Carlson, pentes harmoniques pondérées) ---
// xs croissants. Renvoie (x) => y ; bornée aux extrémités.
export function pchip(xs, ys) {
  const n = Math.min(xs ? xs.length : 0, ys ? ys.length : 0);
  if (n === 0) return () => 0;
  if (n === 1) { const y0 = ys[0]; return () => y0; }
  const X = Float64Array.from(xs.slice(0, n));
  const Y = Float64Array.from(ys.slice(0, n));
  const h = new Float64Array(n - 1);
  const d = new Float64Array(n - 1);
  for (let i = 0; i < n - 1; i++) {
    h[i] = X[i + 1] - X[i];
    d[i] = h[i] > 1e-12 ? (Y[i + 1] - Y[i]) / h[i] : 0;
  }
  const m = new Float64Array(n);
  if (n === 2) {
    m[0] = m[1] = d[0];
  } else {
    for (let i = 1; i < n - 1; i++) {
      if (d[i - 1] * d[i] <= 0) m[i] = 0;
      else {
        const w1 = 2 * h[i] + h[i - 1];
        const w2 = h[i] + 2 * h[i - 1];
        m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
      }
    }
    m[0] = penteBord(h[0], h[1], d[0], d[1]);
    m[n - 1] = penteBord(h[n - 2], h[n - 3], d[n - 2], d[n - 3]);
  }
  let k = 0; // dernier segment utilisé (accélère les appels successifs)
  return (x) => {
    if (x <= X[0]) return Y[0];
    if (x >= X[n - 1]) return Y[n - 1];
    if (x < X[k] || x > X[k + 1]) {
      let lo = 0, hi = n - 2;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (X[mid] <= x) lo = mid; else hi = mid - 1;
      }
      k = lo;
    }
    const hk = h[k];
    if (hk <= 1e-12) return Y[k + 1];
    const t = (x - X[k]) / hk;
    const t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * Y[k] + (t3 - 2 * t2 + t) * hk * m[k]
         + (-2 * t3 + 3 * t2) * Y[k + 1] + (t3 - t2) * hk * m[k + 1];
  };
}

function penteBord(h0, h1, d0, d1) {
  const s = h0 + h1;
  if (!(s > 1e-12)) return 0;
  let m = ((2 * h0 + h1) * d0 - h0 * d1) / s;
  if (Math.sign(m) !== Math.sign(d0)) m = 0;
  else if (Math.sign(d0) !== Math.sign(d1) && Math.abs(m) > Math.abs(3 * d0)) m = 3 * d0;
  return m;
}

// --- parseNombre("25 k") → 25000 ---
// Gère « k », « M », « Md »/« B », les espaces (y compris insécables), les virgules décimales
// françaises et les séparateurs de milliers. Renvoie 0 si vide ou illisible.
export function parseNombre(s) {
  if (typeof s === 'number') return Number.isFinite(s) ? s : 0;
  if (s === null || s === undefined) return 0;
  let t = String(s).trim().toLowerCase();
  if (!t) return 0;
  t = t.replace(/[\s   ']/g, '');
  const m = t.match(/^[+]?(-?[\d.,]+)(.*)$/);
  if (!m) return 0;
  let num = m[1];
  const suffixe = m[2] || '';
  let mult = 1;
  if (/^(md|mds|bn|b|milliards?)/.test(suffixe)) mult = 1e9;
  else if (/^(k|mille|milliers?)/.test(suffixe)) mult = 1e3;
  else if (/^(m|mio|millions?)/.test(suffixe)) mult = 1e6;

  const aVirgule = num.includes(','), aPoint = num.includes('.');
  if (aVirgule && aPoint) {
    // le dernier séparateur est le décimal
    if (num.lastIndexOf(',') > num.lastIndexOf('.')) num = num.replace(/\./g, '').replace(',', '.');
    else num = num.replace(/,/g, '');
  } else if (aVirgule || aPoint) {
    const sep = aVirgule ? ',' : '.';
    const milliers = new RegExp('^-?\\d{1,3}(\\' + sep + '\\d{3})+$');
    if (mult === 1 && milliers.test(num)) num = num.split(sep).join('');
    else {
      // un seul séparateur décimal : on garde le premier
      const i = num.indexOf(sep);
      num = num.slice(0, i).split(sep === ',' ? '.' : ',').join('') + '.' + num.slice(i + 1).split(sep).join('');
    }
  }
  const v = parseFloat(num);
  if (!Number.isFinite(v)) return 0;
  return mult > 1 ? Math.round(v * mult) : v;
}

// Générateur déterministe (mulberry32) : renvoie () => [0, 1).
export function mulberry32(graine = 1) {
  let a = (graine >>> 0) || 0x9e3779b9;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
