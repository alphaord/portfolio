// js/defilement.js — défilement natif lissé (SPEC_V2 §6.5, décision D8 ; SPEC_V3 §6.3 : 6 chapitres).
// Position de page → G (0..N), p, masques de raccord, stations aimantées, sauts, rembobinage.
// Pas de GSAP ni de Lenis : la page défile nativement sur #defilement, G est amorti (λ = 4,5).

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const damp = (a, b, l, dt) => b + (a - b) * Math.exp(-l * dt);
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const expoInOut = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t < 0.5 ? Math.pow(2, 20 * t - 10) / 2 : (2 - Math.pow(2, -20 * t + 10)) / 2);

const LAMBDA_G = 4.5;           // lissage de G
const DELAI_ENTREE = 450;       // ms sans molette / toucher / clavier avant la pose douce
const DELAI_INERTIE = 160;      // ms sans événement scroll (fin de l'inertie tactile)
const PLATEAU_MASQUE = 2;       // vh : masque plein de part et d'autre d'une frontière
const DEMI_MASQUE = 14;         // vh : étendue du masque
// vol entre deux mondes (moteur) : demi-fenêtre de 45 vh ; on ne s'arrête jamais au milieu du vol (±36 vh) :
// la pose douce finit le trajet, dans le sens du geste, jusqu'à 47 vh de la frontière
const ZONE_VOL = 36, SORTIE_VOL = 47;
const BLOCAGE_MAX = 3.8;        // s : le défilement n'est jamais verrouillé plus longtemps
// Défilement progressif (retour de Paul, 23/11) : un cran de molette ne doit plus sauter à la station suivante.
// - chaque chapitre est 35 % plus long à parcourir (un cran avance moins dans la scène) ;
// - plus d'aimantation « à intention » : on reste là où on s'arrête ; seule une pose douce rejoint une station
//   déjà toute proche (moins de RAYON_POSE vh) ;
// - jamais au repos sous un masque de raccord : on finit juste le fondu, dans le sens du geste.
const FACTEUR_LONGUEUR = 1.35;
const RAYON_POSE = 6;           // vh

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
//   element      le div #defilement (sa hauteur est posée ici, en px)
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

  let tactile = false;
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
  function appliquerHauteur() {
    if (element && element.style) element.style.height = Math.round((total + 100) * vh) + 'px';
  }
  appliquerHauteur();

  // ---------------------------------------------------------------- état
  let G = Gmin, Gbrut = Gmin, Gprec = Gmin, vitesse = 0, yBrut = 0, yLisse = 0;
  let teleporter = true;
  let actif = false;               // snap permis (après l'intro)
  let bloque = false, yBloque = 0, minuterieBlocage = 0;
  let anim = null;                 // { type: 'snap'|'saut'|'sautMasque'|'rembobinage', ... }
  let masqueSaut = 0, masqueRemb = 0;
  let derniereEntree = -1e9, dernierScrollUtil = -1e9, sensDernier = 0;
  let toucheActive = false, appuiBarre = false, ficheOuverte = false;
  let yProg = -1e9, tProg = -1e9, yDernier = 0;
  let demandeEnAttente = null;
  let derniereButee = -1e9;
  const masque = { type: null, m: 0, frontiere: -1, typeFrontiere: null, mFrontiere: 0, dFrontiere: -1, ecartFrontiere: NaN };

  // ---------------------------------------------------------------- écriture du scroll
  function lireScroll() { return window.scrollY || window.pageYOffset || 0; }
  function ecrireScroll(px) {
    px = Math.max(0, px);
    yProg = px; tProg = maintenant();
    try { window.scrollTo({ top: px, left: 0, behavior: 'instant' }); }
    catch (e) { window.scrollTo(0, px); }
  }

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
  function annulerAnimDouce() {
    if (anim && (anim.type === 'snap' || anim.type === 'saut')) anim = null;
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
    if (dG <= 1.5) demarrerAnim('saut', yC, clamp(0.9 + 0.5 * dG, 1.2, 2.4), easeInOutCubic, Gc);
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

  // ---------------------------------------------------------------- snap
  function viserStation() {
    if (window.__sansPose) return;                       // bancs d'essai : pas de pose automatique
    const y = yBrut;
    // 1. sous un masque de raccord : on en sort juste (dans le sens du geste, sinon du côté le plus proche)
    let fM = null;
    const zone = (f) => (f.type === 'vol' ? ZONE_VOL : DEMI_MASQUE);
    for (const f of frontieres) if (Math.abs(y - f.y) < zone(f) && (!fM || Math.abs(y - f.y) < Math.abs(y - fM.y))) fM = f;
    if (fM) {
      const sens = sensDernier !== 0 ? sensDernier : (y >= fM.y ? 1 : -1);
      const yC = clamp(fM.y + sens * (fM.type === 'vol' ? SORTIE_VOL : DEMI_MASQUE + 1), 0, total);
      const yPx = yC * vh;
      if (Math.abs(yPx - lireScroll()) < 1.5) return;
      demarrerAnim('snap', yPx, clamp(0.35 + Math.abs(yC - y) / 40, 0.4, 2.2), easeInOutCubic, GDeY(yC));
      return;
    }
    // 2. pose douce : seulement si une station est déjà toute proche
    if (!stations.length) return;
    let cible = null, dMin = Infinity;
    for (const s of stations) {
      const d = Math.abs(yDeG(s) - y);
      if (d < dMin) { dMin = d; cible = s; }
    }
    if (cible === null || dMin > RAYON_POSE) return;
    const yCible = yDeG(cible) * vh;
    if (Math.abs(yCible - lireScroll()) < 1.5) return;
    demarrerAnim('snap', yCible, clamp(0.3 + dMin / 15, 0.35, 0.7), easeInOutCubic, cible);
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
      G = damp(G, Gbrut, LAMBDA_G, dt);
      if (Math.abs(G - Gbrut) < 1e-5) G = Gbrut;
    }
    const v = dt > 0 ? (G - Gprec) / dt : 0;
    vitesse = damp(vitesse, v, 10, dt);
    Gprec = G;
    yLisse = yDeG(G);
    calculerMasque();

    if (actif && !bloque && !anim && !toucheActive && !appuiBarre
        && now - derniereEntree > DELAI_ENTREE && now - dernierScrollUtil > DELAI_INERTIE) {
      viserStation();
    }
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
      derniereEntree = maintenant();
      if (demandeEnAttente) { const f = demandeEnAttente; demandeEnAttente = null; f(); }
    }
  }

  // ---------------------------------------------------------------- entrées utilisateur
  function surScroll() {
    const y = lireScroll();
    if (bloque) return;
    const now = maintenant();
    const programme = Math.abs(y - yProg) < 2.5 && now - tProg < 600;
    if (!programme) {
      if (Math.abs(y - yDernier) > 0.5) sensDernier = y > yDernier ? 1 : -1;
      dernierScrollUtil = now;
      annulerAnimDouce();
    }
    yDernier = y;
  }
  function surMolette(e) {
    derniereEntree = maintenant();
    if (Math.abs(e.deltaY) > 0.5) sensDernier = e.deltaY > 0 ? 1 : -1;
    annulerAnimDouce();
    // Butée basse : on pousse encore à la fin de la page (Ω : la couronne pulse)
    if (e.deltaY > 0 && Gbrut >= Gmax - 0.002 && derniereEntree - derniereButee > 1200) {
      derniereButee = derniereEntree;
      if (bus) { try { bus.dispatchEvent(new CustomEvent('butee', { detail: {} })); } catch (er) { /* rien */ } }
    }
  }
  function surToucheDebut() { toucheActive = true; derniereEntree = maintenant(); annulerAnimDouce(); }
  function surToucheMouvement() { derniereEntree = maintenant(); }
  function surToucheFin(e) {
    if (!e.touches || e.touches.length === 0) toucheActive = false;
    derniereEntree = maintenant();
  }
  function surAppui(e) {
    // Appui sur la barre de défilement (à droite de la zone cliente)
    const de = document.documentElement;
    if (e.target === de && e.clientX >= de.clientWidth) { appuiBarre = true; derniereEntree = maintenant(); annulerAnimDouce(); }
  }
  function surRelache() { if (appuiBarre) { appuiBarre = false; derniereEntree = maintenant(); } }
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
    if (traite) { derniereEntree = maintenant(); e.preventDefault(); }
  }
  function surRedimension() {
    const nv = Math.max(1, window.innerHeight) / 100;
    // Mobile : on ignore la barre d'adresse (variations de moins de 15 %)
    if (tactile && Math.abs(nv - vh) / vh < 0.15) return;
    if (Math.abs(nv - vh) < 1e-3) return;
    const Gg = Gbrut;
    vh = nv;
    appliquerHauteur();
    if (anim && anim.type !== 'sautMasque') anim.y1 = yDeG(anim.Gcible != null ? anim.Gcible : Gg) * vh;
    ecrireScroll(yDeG(Gg) * vh);
    teleporter = true;
  }

  // Bus : { chapitre, station = 0 } | { chapitre, p } | { G }
  function surAller(e) {
    const d = (e && e.detail) || {};
    derniereEntree = maintenant();
    if (Number.isFinite(+d.G) && d.G !== null && d.G !== '') return allerA(+d.G);
    let i = d.chapitre;
    if (typeof i === 'string' && !/^\d+$/.test(i)) i = metas.findIndex((m) => m && m.id === i);
    i = Number(i);
    if (!Number.isFinite(i) || i < 0 || i >= n) return;
    if (Number.isFinite(+d.p) && d.p !== null && d.p !== '') return allerA(clamp(Math.round(i), i0, i1) + clamp(+d.p, 0, 1));
    allerAChapitre(i, d.station || 0);
  }
  const surIntroFin = () => activer();
  const surFicheOuvrir = () => { ficheOuverte = true; };
  const surFicheFermer = () => { ficheOuverte = false; derniereEntree = maintenant(); };

  window.addEventListener('scroll', surScroll, { passive: true });
  window.addEventListener('wheel', surMolette, { passive: true });
  window.addEventListener('touchstart', surToucheDebut, { passive: true });
  window.addEventListener('touchmove', surToucheMouvement, { passive: true });
  window.addEventListener('touchend', surToucheFin, { passive: true });
  window.addEventListener('touchcancel', surToucheFin, { passive: true });
  window.addEventListener('pointerdown', surAppui, { passive: true });
  window.addEventListener('pointerup', surRelache, { passive: true });
  window.addEventListener('keydown', surClavier);
  window.addEventListener('resize', surRedimension, { passive: true });
  if (bus) {
    bus.addEventListener('aller', surAller);
    bus.addEventListener('intro:fin', surIntroFin);
    bus.addEventListener('fiche:ouvrir', surFicheOuvrir);
    bus.addEventListener('fiche:fermer', surFicheFermer);
  }

  function activer() { actif = true; derniereEntree = maintenant(); }

  // Position initiale (sans animation)
  function placer(Gc) {
    Gc = clamp(Number(Gc) || Gmin, Gmin, Gmax);
    ecrireScroll(yDeG(Gc) * vh);
    yDernier = lireScroll();
    yBrut = yDernier / vh;
    Gbrut = GDeY(yBrut);
    G = Gprec = Gbrut;
    yLisse = yDeG(G);
    teleporter = true;
    calculerMasque();
  }

  function dispose() {
    bloquer(false);
    window.removeEventListener('scroll', surScroll);
    window.removeEventListener('wheel', surMolette);
    window.removeEventListener('touchstart', surToucheDebut);
    window.removeEventListener('touchmove', surToucheMouvement);
    window.removeEventListener('touchend', surToucheFin);
    window.removeEventListener('touchcancel', surToucheFin);
    window.removeEventListener('pointerdown', surAppui);
    window.removeEventListener('pointerup', surRelache);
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
