// js/defilement.js — le voyage dans la page (SPEC_V2 §6.5 ; SPEC_V3 §6.3 : 6 chapitres).
// Position → G (0..N), p, masques de raccord, stations, sauts, rembobinage. G est amorti (λ = 4,5).
// OMEGA (18/12, demande de Paul) : la page ne défile plus. La position est interne (yPage) : molette, glisser et barre
// de défilement ne font plus avancer ; on avance d'étape en étape avec la flèche au sol (interface.js, comme dans
// Google Street View), qui lance un « voyage » vers l'arrêt suivant. Un geste de défilement émet 'geste' : la flèche
// se signale.

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const damp = (a, b, l, dt) => b + (a - b) * Math.exp(-l * dt);
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const expoInOut = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t < 0.5 ? Math.pow(2, 20 * t - 10) / 2 : (2 - Math.pow(2, -20 * t + 10)) / 2);

const LAMBDA_G = 4.5;           // lissage de G
const LAMBDA_VOYAGE = 9;        // … pendant un trajet de la flèche : plus vif, sans traîner à l'arrivée
const PLATEAU_MASQUE = 2;       // vh : masque plein de part et d'autre d'une frontière
const DEMI_MASQUE = 14;         // vh : étendue du masque
// Voyage (flèche) : vitesse de croisière et rampes ; un tronçon « lent » d'un monde (meta.lents) compte plus
const V_VOYAGE = 190, T_DEPART = 0.35, T_ARRIVEE = 0.6, T_MIN = 0.75;   // vh/s, s
const BLOCAGE_MAX = 3.8;        // s : le défilement n'est jamais verrouillé plus longtemps
const FACTEUR_LONGUEUR = 1.35;  // longueur des chapitres (les mondes calculent leurs vh avec ce facteur)

const maintenant = () => performance.now();

// Stations d'un chapitre : tableau, ou fonction (contenu) → tableau (Ζ)
export function stationsDe(meta, contenu) {
  let s = meta ? meta.stations : null;
  if (typeof s === 'function') {
    try { s = s(contenu || {}); } catch (e) { console.warn('[defilement] stations de ' + (meta && meta.id), e); s = null; }
  }
  if (!Array.isArray(s)) s = [];
  s = s.map(Number).filter(Number.isFinite).map((x) => clamp(x, 0, 1)).sort((a, b) => a - b);
  return s.length ? s : [0];
}

// options :
//   metas        meta[] des chapitres (hauteurVh, stations, raccord)
//   contenu      window.PORTFOLIO (stations dynamiques)
//   bus          EventTarget partagé (écoute 'aller', 'intro:fin', 'fiche:ouvrir|fermer' ; émet 'butee')
//   element      le div #defilement (hauteur nulle : la page ne défile plus)
//   plage        [i0, i1] : chapitres défilables (banc d'essai : un seul chapitre)
//   masquesBords masques aussi aux bords de la plage (banc d'essai)
//   clavier      gère ↓ ↑ etc. (faux par défaut : interface.js s'en charge et émet 'aller')
export function creerDefilement(opts = {}) {
  const metas = Array.isArray(opts.metas) ? opts.metas : [];
  const contenu = opts.contenu || {};
  const bus = opts.bus && typeof opts.bus.addEventListener === 'function' ? opts.bus : null;
  const element = opts.element !== undefined ? opts.element : document.getElementById('defilement');
  const n = Math.max(1, metas.length);
  const i0 = opts.plage ? clamp(opts.plage[0] | 0, 0, n - 1) : 0;
  const i1 = opts.plage ? clamp(opts.plage[1] | 0, i0, n - 1) : n - 1;
  const Gmin = i0, Gmax = i1 + 1;

  let tactile = false, reduit = false;
  try { reduit = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { /* rien */ }
  try { tactile = window.matchMedia('(pointer: coarse)').matches; } catch (e) { /* rien */ }

  // ---------------------------------------------------------------- géométrie de la page
  const hauteurs = [];
  const debuts = [];
  let total = 0;
  for (let i = 0; i < n; i++) {
    hauteurs[i] = Math.max(10, Number(metas[i] && metas[i].hauteurVh) || 100) * FACTEUR_LONGUEUR;
    debuts[i] = 0;
  }
  for (let i = i0; i <= i1; i++) { debuts[i] = total; total += hauteurs[i]; }

  const stationsLocales = [];
  for (let i = 0; i < n; i++) stationsLocales[i] = stationsDe(metas[i], contenu);
  const stations = [];
  for (let i = i0; i <= i1; i++) for (const s of stationsLocales[i]) stations.push(i + s);
  stations.sort((a, b) => a - b);

  // Frontières de raccord (en vh) : type = meta.raccord du chapitre qui précède
  const frontieres = [];
  // Retour de Paul (23/11) : aucune coupe entre deux chapitres. Toutes les frontières sont des « vols » : le
  // moteur fait suivre à la caméra un pont d'or tendu d'une pointe du Trait à l'autre, à travers l'orage ; le
  // monde quitté s'efface derrière (brouillard), le suivant sort du brouillard devant. (meta.raccord : ignoré.)
  const raccordDe = () => 'vol';
  for (let k = i0 + 1; k <= i1; k++) frontieres.push({ k, y: debuts[k], type: raccordDe(k - 1) });
  if (opts.masquesBords) {
    if (i0 > 0) frontieres.push({ k: i0, y: 0, type: raccordDe(i0 - 1) });
    if (i1 < n - 1 && metas[i1] && metas[i1].raccord) frontieres.push({ k: i1 + 1, y: total, type: metas[i1].raccord });
  }

  function indexDe(G) { return clamp(Math.floor(G + 1e-9), i0, i1); }
  function yDeG(G) {
    G = clamp(G, Gmin, Gmax);
    const i = indexDe(G);
    return debuts[i] + (G - i) * hauteurs[i];
  }
  function GDeY(y) {
    if (y <= 0) return Gmin;
    for (let i = i0; i <= i1; i++) {
      if (y < debuts[i] + hauteurs[i]) return i + (y - debuts[i]) / hauteurs[i];
    }
    return Gmax;
  }

  // ---------------------------------------------------------------- vh et hauteur de la page
  let vh = Math.max(1, window.innerHeight) / 100;
  if (element && element.style) element.style.height = '0px';

  // Coût d'un trajet (vh équivalents) : 1 par vh, plus dans les tronçons « lents » (meta.lents : [[p0, p1, facteur]])
  const lents = [];
  for (let i = i0; i <= i1; i++) for (const l of (metas[i] && Array.isArray(metas[i].lents) ? metas[i].lents : [])) {
    lents.push({ a: debuts[i] + l[0] * hauteurs[i], b: debuts[i] + l[1] * hauteurs[i], k: Math.max(0, l[2] - 1) });
  }
  const coutDe = (y) => { let c = y; for (const l of lents) c += l.k * clamp(y - l.a, 0, l.b - l.a); return c; };
  function yDeCout(c) {                                   // inverse de coutDe (croissante) : dichotomie
    let a = 0, b = total;
    for (let k = 0; k < 32; k++) { const m = (a + b) / 2; if (coutDe(m) < c) a = m; else b = m; }
    return (a + b) / 2;
  }

  // ---------------------------------------------------------------- état
  let G = Gmin, Gbrut = Gmin, Gprec = Gmin, vitesse = 0, yBrut = 0, yLisse = 0;
  let teleporter = true;
  let actif = false;               // après l'intro
  let bloque = false, yBloque = 0, minuterieBlocage = 0;
  let lambdaReste = LAMBDA_G;
  let anim = null;                 // { type: 'voyage'|'saut'|'sautMasque'|'rembobinage', ... }
  let masqueSaut = 0, masqueRemb = 0;
  let ficheOuverte = false;
  let yPage = 0;                   // px : position dans le voyage (remplace window.scrollY)
  let demandeEnAttente = null;
  let dernierGeste = -1e9, yTouche = null;
  const masque = { type: null, m: 0, frontiere: -1, typeFrontiere: null, mFrontiere: 0, dFrontiere: -1, ecartFrontiere: NaN };

  // ---------------------------------------------------------------- écriture du scroll
  function lireScroll() { return yPage; }
  function ecrireScroll(px) { yPage = clamp(px, 0, total * vh); }

  // ---------------------------------------------------------------- animations
  function demarrerAnim(type, yCible, duree, ease, Gcible) {
    anim = { type, y0: lireScroll(), y1: yCible, t0: maintenant(), duree: Math.max(0.05, duree), ease, Gcible };
  }
  function avancerAnim(now) {
    if (!anim) return;
    if (anim.type === 'sautMasque') {
      const u = clamp((now - anim.t0) / (anim.phase === 0 ? 350 : 500), 0, 1);
      if (anim.phase === 0) {
        masqueSaut = easeInOutCubic(u);
        if (u >= 1) {
          ecrireScroll(anim.y1);
          teleporter = true;          // G saute directement : on ne traverse aucun chapitre
          anim.phase = 1; anim.t0 = now;
        }
      } else {
        masqueSaut = 1 - easeInOutCubic(u);
        if (u >= 1) { masqueSaut = 0; anim = null; }
      }
      return;
    }
    if (anim.type === 'voyage') {
      const u = clamp((now - anim.t0) / (anim.duree * 1000), 0, 1);
      ecrireScroll(u >= 1 ? anim.yFin * vh : yDeCout(anim.c0 + (anim.c1 - anim.c0) * anim.ease(u)) * vh);
      if (u >= 1) anim = null;
      return;
    }
    const u = clamp((now - anim.t0) / (anim.duree * 1000), 0, 1);
    const y = anim.y0 + (anim.y1 - anim.y0) * anim.ease(u);
    ecrireScroll(y);
    if (anim.type === 'rembobinage') {
      // Le masque monte à 0,9 seulement : le rendu reste visible sous le flou
      masqueRemb = 0.9 * smoothstep(0, 0.1, u) * (1 - smoothstep(0.86, 1, u));
    }
    if (u >= 1) {
      if (anim.type === 'rembobinage') masqueRemb = 0;
      anim = null;
    }
  }
  // Voyage : départ doux, vitesse de croisière constante, arrivée douce. Relancé en route (nouveau clic), il garde
  // son élan : pas de nouveau départ arrêté, et il file deux fois plus vite.
  function demarrerVoyage(Gc) {
    const enRoute = !!(anim && anim.type === 'voyage');
    const yFin = yDeG(Gc), c0 = coutDe(lireScroll() / vh), c1 = coutDe(yFin), d = Math.abs(c1 - c0);
    const memeSens = enRoute && Math.sign(c1 - c0) === Math.sign(anim.c1 - anim.c0);
    const v = V_VOYAGE * (enRoute ? 2 : 1), ta = memeSens ? 0.05 : T_DEPART, td = T_ARRIVEE;
    const duree = Math.max(T_MIN, d / v + (ta + td) / 2);
    const a = ta / duree, b = td / duree, vu = 1 / (1 - a / 2 - b / 2);
    const ease = (u) => (u < a ? (vu * u * u) / (2 * a) : u < 1 - b ? vu * (u - a / 2) : 1 - (vu * (1 - u) * (1 - u)) / (2 * b));
    anim = { type: 'voyage', c0, c1, yFin, t0: maintenant(), duree, ease, Gcible: Gc };
  }

  // ---------------------------------------------------------------- sauts
  function allerA(Gc, o = {}) {
    if (!Number.isFinite(Gc)) return;
    Gc = clamp(Gc, Gmin, Gmax);
    if (bloque && !o.forcer) { demandeEnAttente = () => allerA(Gc, o); return; }
    const yC = yDeG(Gc) * vh;
    if (o.instant) {
      anim = null; masqueSaut = 0;
      ecrireScroll(yC); teleporter = true;
      return;
    }
    if (anim && (anim.type === 'sautMasque' || anim.type === 'rembobinage')) return;
    const dG = Math.abs(Gc - Gbrut);
    if (dG < 1e-4) return;
    if (o.voyage && dG <= 1.5 && !reduit) { demarrerVoyage(Gc); return; }
    if (dG <= 1.5 && !(o.voyage && reduit)) demarrerAnim('saut', yC, clamp(0.9 + 0.5 * dG, 1.2, 2.4), easeInOutCubic, Gc);
    else anim = { type: 'sautMasque', phase: 0, t0: maintenant(), y1: yC, Gcible: Gc };
  }
  function allerAChapitre(i, station = 0) {
    if (typeof i === 'string') i = metas.findIndex((m) => m && m.id === i);
    if (!Number.isFinite(i)) return;
    i = clamp(Math.round(i), i0, i1);
    const s = stationsLocales[i];
    const k = clamp(Math.round(Number(station) || 0), 0, s.length - 1);
    allerA(i + (s[k] != null ? s[k] : 0));
  }
  function stationSuivante(sens) {
    const ref = anim && Number.isFinite(anim.Gcible) ? anim.Gcible : Gbrut;
    if (sens > 0) {
      for (const s of stations) if (s > ref + 0.004) return allerA(s);
      if (ref < Gmax - 0.004) allerA(Gmax);
    } else {
      for (let k = stations.length - 1; k >= 0; k--) if (stations[k] < ref - 0.004) return allerA(stations[k]);
      if (ref > Gmin + 0.004) allerA(Gmin);
    }
  }
  // Retour à G = 0 sous le masque « rembobinage », 2,5 s, courbe expoInOut
  function rembobiner() {
    if (bloque) bloquer(false);
    masqueSaut = 0;
    demarrerAnim('rembobinage', yDeG(Gmin) * vh, 2.5, expoInOut, Gmin);
  }

  // ---------------------------------------------------------------- masques de raccord
  function calculerMasque() {
    let m = 0, type = null, front = -1, dMin = Infinity, fMin = null;
    for (const f of frontieres) {
      const d = Math.abs(yLisse - f.y);
      if (d < dMin) { dMin = d; fMin = f; }
    }
    if (fMin) {
      m = 1 - smoothstep(PLATEAU_MASQUE, DEMI_MASQUE, dMin);
      type = fMin.type; front = fMin.k;
    }
    masque.mFrontiere = m;
    masque.dFrontiere = fMin ? dMin : -1;          // vh jusqu'à la frontière la plus proche (vol caméra)
    masque.ecartFrontiere = fMin ? yLisse - fMin.y : NaN;   // signé : < 0 avant la frontière
    masque.typeProche = fMin ? fMin.type : null;         // type de la frontière la plus proche (même hors masque)
    masque.typeFrontiere = m > 0 ? type : null;
    masque.frontiere = front;
    if (masqueRemb > 0 || (anim && anim.type === 'rembobinage')) {
      type = 'rembobinage'; m = masqueRemb;
    } else if (masqueSaut > m) {
      type = 'noir'; m = masqueSaut;
    }
    masque.m = m;
    masque.type = m > 0 ? type : null;
  }

  // ---------------------------------------------------------------- image
  function update(dt) {
    dt = Math.max(0, Math.min(0.1, dt || 0));
    const now = maintenant();
    if (bloque) {
      const y = lireScroll();
      if (Math.abs(y - yBloque) > 1) ecrireScroll(yBloque);
    } else if (anim) avancerAnim(now);

    yBrut = lireScroll() / vh;
    Gbrut = GDeY(yBrut);
    if (teleporter || (anim && anim.type === 'rembobinage')) { G = Gbrut; teleporter = false; }
    else {
      G = damp(G, Gbrut, anim && anim.type === 'voyage' ? LAMBDA_VOYAGE : Math.max(LAMBDA_G, lambdaReste), dt);
      lambdaReste = anim && anim.type === 'voyage' ? LAMBDA_VOYAGE : damp(lambdaReste, LAMBDA_G, 1.5, dt);
      if (Math.abs(G - Gbrut) < 1e-5) G = Gbrut;
    }
    const v = dt > 0 ? (G - Gprec) / dt : 0;
    vitesse = damp(vitesse, v, 10, dt);
    Gprec = G;
    yLisse = yDeG(G);
    calculerMasque();
  }

  // ---------------------------------------------------------------- verrou (intro)
  function bloquerEvt(e) { if (bloque && e.cancelable) e.preventDefault(); }
  function bloquerTouches(e) {
    if (!bloque || e.defaultPrevented) return;
    const k = e.key;
    if (k === ' ' || k === 'Spacebar' || k === 'PageDown' || k === 'PageUp' || k === 'Home' || k === 'End' || k === 'ArrowDown' || k === 'ArrowUp') {
      const t = e.target;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(t.tagName))) return;
      e.preventDefault();
    }
  }
  function bloquer(b) {
    if (b) {
      if (bloque) return;
      bloque = true; yBloque = lireScroll(); anim = null;
      window.addEventListener('wheel', bloquerEvt, { passive: false });
      window.addEventListener('touchmove', bloquerEvt, { passive: false });
      window.addEventListener('keydown', bloquerTouches, true);
      clearTimeout(minuterieBlocage);
      minuterieBlocage = setTimeout(() => bloquer(false), BLOCAGE_MAX * 1000);
    } else {
      if (!bloque) return;
      bloque = false;
      window.removeEventListener('wheel', bloquerEvt, { passive: false });
      window.removeEventListener('touchmove', bloquerEvt, { passive: false });
      window.removeEventListener('keydown', bloquerTouches, true);
      clearTimeout(minuterieBlocage);
      if (demandeEnAttente) { const f = demandeEnAttente; demandeEnAttente = null; f(); }
    }
  }

  // ---------------------------------------------------------------- entrées utilisateur
  // Molette et glisser vertical : rien n'avance ; on prévient seulement l'interface (la flèche se signale)
  function signalerGeste(sens) {
    const now = maintenant();
    if (bloque || ficheOuverte || anim || now - dernierGeste < 1500) return;
    dernierGeste = now;
    if (bus) { try { bus.dispatchEvent(new CustomEvent('geste', { detail: { sens } })); } catch (er) { /* rien */ } }
  }
  function surMolette(e) { if (Math.abs(e.deltaY) > 2) signalerGeste(e.deltaY > 0 ? 1 : -1); }
  function surToucheDebut(e) { yTouche = e.touches && e.touches.length === 1 ? e.touches[0].clientY : null; }
  function surToucheMouvement(e) {
    if (yTouche === null || !e.touches || !e.touches.length) return;
    const d = yTouche - e.touches[0].clientY;
    if (Math.abs(d) > 46) { yTouche = null; signalerGeste(d > 0 ? 1 : -1); }
  }
  function surClavier(e) {
    if (!opts.clavier || bloque || ficheOuverte || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    const k = e.key;
    const surControle = t && t.closest && t.closest('a, button, [role="button"], summary');
    let traite = true;
    if (k === 'ArrowDown' || k === 'ArrowRight' || k === 'PageDown') stationSuivante(1);
    else if (k === 'ArrowUp' || k === 'ArrowLeft' || k === 'PageUp') stationSuivante(-1);
    else if (k === ' ' || k === 'Spacebar') { if (surControle) return; stationSuivante(e.shiftKey ? -1 : 1); }
    else if (k === 'Home') allerAChapitre(i0);
    else if (k === 'End') allerAChapitre(i1);
    // v3 (SPEC_V3 §6.3) : le chiffre est l'index du chapitre (0 Accueil, 1 Code… 5 Contact)
    else if (/^[0-9]$/.test(k) && +k >= i0 && +k <= i1) allerAChapitre(+k);
    else traite = false;
    if (traite) e.preventDefault();
  }
  function surRedimension() {
    const nv = Math.max(1, window.innerHeight) / 100;
    // Mobile : on ignore la barre d'adresse (variations de moins de 15 %)
    if (tactile && Math.abs(nv - vh) / vh < 0.15) return;
    if (Math.abs(nv - vh) < 1e-3) return;
    const Gg = Gbrut;
    vh = nv;
    if (anim && anim.type !== 'sautMasque' && anim.type !== 'voyage') anim.y1 = yDeG(anim.Gcible != null ? anim.Gcible : Gg) * vh;
    ecrireScroll(yDeG(Gg) * vh);
    teleporter = true;
  }

  // Bus : { chapitre, station = 0 } | { chapitre, p } | { G }
  function surAller(e) {
    const d = (e && e.detail) || {};
    if (Number.isFinite(+d.G) && d.G !== null && d.G !== '') return allerA(+d.G, { voyage: !!d.voyage, instant: !!d.instant });
    let i = d.chapitre;
    if (typeof i === 'string' && !/^\d+$/.test(i)) i = metas.findIndex((m) => m && m.id === i);
    i = Number(i);
    if (!Number.isFinite(i) || i < 0 || i >= n) return;
    if (Number.isFinite(+d.p) && d.p !== null && d.p !== '') return allerA(clamp(Math.round(i), i0, i1) + clamp(+d.p, 0, 1));
    allerAChapitre(i, d.station || 0);
  }
  const surIntroFin = () => activer();
  const surFicheOuvrir = () => { ficheOuverte = true; };
  const surFicheFermer = () => { ficheOuverte = false; };

  window.addEventListener('wheel', surMolette, { passive: true });
  window.addEventListener('touchstart', surToucheDebut, { passive: true });
  window.addEventListener('touchmove', surToucheMouvement, { passive: true });
  window.addEventListener('keydown', surClavier);
  window.addEventListener('resize', surRedimension, { passive: true });
  if (bus) {
    bus.addEventListener('aller', surAller);
    bus.addEventListener('intro:fin', surIntroFin);
    bus.addEventListener('fiche:ouvrir', surFicheOuvrir);
    bus.addEventListener('fiche:fermer', surFicheFermer);
  }

  function activer() { actif = true; }

  // Position initiale (sans animation)
  function placer(Gc) {
    Gc = clamp(Number(Gc) || Gmin, Gmin, Gmax);
    ecrireScroll(yDeG(Gc) * vh);
    yBrut = lireScroll() / vh;
    Gbrut = GDeY(yBrut);
    G = Gprec = Gbrut;
    yLisse = yDeG(G);
    teleporter = true;
    calculerMasque();
  }

  function dispose() {
    bloquer(false);
    window.removeEventListener('wheel', surMolette);
    window.removeEventListener('touchstart', surToucheDebut);
    window.removeEventListener('touchmove', surToucheMouvement);
    window.removeEventListener('keydown', surClavier);
    window.removeEventListener('resize', surRedimension);
    if (bus) {
      bus.removeEventListener('aller', surAller);
      bus.removeEventListener('intro:fin', surIntroFin);
      bus.removeEventListener('fiche:ouvrir', surFicheOuvrir);
      bus.removeEventListener('fiche:fermer', surFicheFermer);
    }
  }

  return {
    get G() { return G; },
    get Gbrut() { return Gbrut; },
    get index() { return indexDe(G); },
    get p() { const i = indexDe(G); return clamp(G - i, 0, 1); },
    get pBrut() { const i = indexDe(G); return clamp(Gbrut - i, 0, 1); },
    get vitesse() { return vitesse; },
    get vh() { return vh; },
    get bloque() { return bloque; },
    get actif() { return actif; },
    get enRembobinage() { return !!(anim && anim.type === 'rembobinage') || masqueRemb > 0; },
    get enVoyage() { return !!(anim && anim.type === 'voyage'); },
    get enSaut() { return !!(anim && (anim.type === 'saut' || anim.type === 'sautMasque')); },
    get cible() { return anim && Number.isFinite(anim.Gcible) ? anim.Gcible : null; },
    masque,                 // { type, m, frontiere, typeFrontiere, mFrontiere } (lecture seule)
    stations,               // stations globales triées
    stationsLocales,
    debuts, hauteurs, total,
    plage: [i0, i1],
    update, allerA, allerAChapitre, stationSuivante, rembobiner, bloquer, activer, placer,
    indexDe, yDeG, GDeY,
    redimensionner: surRedimension,
    dispose,
  };
}
