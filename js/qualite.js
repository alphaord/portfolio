// js/qualite.js — palier de qualité, bascule vers la version simple, DPR adaptatif (SPEC_V2 §7.1-7.2).
// Aucune dépendance : ce module est chargé en premier par main.js, avant three.js.

// Clés de localStorage partagées avec l'interface (toujours dans un try/catch)
export const CLES = {
  simple: 'alpha.simple',        // « 1 » : la version simple a été choisie
  eclairs: 'alpha.eclairs',      // 'attenues' | 'pleins'
  intro: 'alpha.intro.vue',      // intro déjà vue → intro courte
};

// Rendus logiciels (bascule vers simple.html) et puces très faibles (palier basse)
const RE_LOGICIEL = /swiftshader|llvmpipe|basic render/i;
const RE_FAIBLE = /mali-4|adreno \(tm\) 3|powervr sgx/i;

// ------------------------------------------------------------------ petits outils sûrs

export function lireStockage(cle) {
  try { return window.localStorage ? window.localStorage.getItem(cle) : null; } catch (e) { return null; }
}
export function ecrireStockage(cle, valeur) {
  try { if (window.localStorage) window.localStorage.setItem(cle, String(valeur)); } catch (e) { /* stockage bloqué */ }
}
function media(requete) {
  try { return !!(window.matchMedia && window.matchMedia(requete).matches); } catch (e) { return false; }
}
export const mouvementReduit = () => media('(prefers-reduced-motion: reduce)');
export const pointeurGrossier = () => media('(pointer: coarse)');

// ------------------------------------------------------------------ paramètres d'URL

// ?debug  ?q=haute|basse  ?c=<id>  ?simple  ?immersif  (+ options du banc : ?intro, ?masques, ?son)
export function lireParams(recherche) {
  let sp;
  try { sp = new URLSearchParams(recherche != null ? recherche : window.location.search); } catch (e) { sp = new URLSearchParams(''); }
  const q = (sp.get('q') || '').toLowerCase();
  const c = (sp.get('c') || '').trim().toLowerCase();
  const bool = (nom, defaut) => {
    if (!sp.has(nom)) return defaut;
    const v = (sp.get(nom) || '').toLowerCase();
    return !(v === '0' || v === 'non' || v === 'false');
  };
  return {
    debug: sp.has('debug'),
    q: q === 'haute' || q === 'basse' ? q : null,
    c: c || null,
    simple: sp.has('simple'),
    immersif: sp.has('immersif'),
    intro: bool('intro', null),        // banc : rejouer l'intro de Α
    masques: bool('masques', false),   // banc : masques de raccord aux bords (sinon p = 0 serait sous le masque)
    son: bool('son', false),           // banc : son au premier clic
  };
}

// ------------------------------------------------------------------ sonde du GPU

// Crée un contexte WebGL2 jetable pour lire la chaîne du moteur de rendu.
export function sonderGPU() {
  const res = { webgl2: false, rendu: '', logiciel: false, faible: false };
  let gl = null;
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 4;
    gl = c.getContext('webgl2', { failIfMajorPerformanceCaveat: false, antialias: false, depth: false });
    if (!gl) return res;
    res.webgl2 = true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    res.rendu = String((ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || '');
    res.logiciel = RE_LOGICIEL.test(res.rendu);
    res.faible = RE_FAIBLE.test(res.rendu);
  } catch (e) {
    /* contexte refusé : webgl2 reste faux */
  } finally {
    try { const perte = gl && gl.getExtension('WEBGL_lose_context'); if (perte) perte.loseContext(); } catch (e) { /* rien */ }
  }
  return res;
}

// ------------------------------------------------------------------ bascule vers simple.html (§2.1)

// Renvoie la raison de la bascule, ou null pour rester en immersif.
export function raisonVersionSimple(params, gpu) {
  if (!gpu || !gpu.webgl2) return 'pas de WebGL2';
  if (params && params.immersif) return null;                      // ?immersif force l'immersif
  if (params && params.simple) return 'paramètre ?simple';
  const memo = lireStockage(CLES.simple) || lireStockage('alpha.version');
  if (memo === '1' || memo === 'true' || memo === 'simple') return 'choix mémorisé';
  try { if (navigator.connection && navigator.connection.saveData) return 'économie de données'; } catch (e) { /* rien */ }
  if (gpu.logiciel) return 'rendu logiciel (' + gpu.rendu + ')';
  return null;
}

// ------------------------------------------------------------------ palier (§7.1)

export function detecterPalier(params, gpu) {
  if (params && params.q) return { palier: params.q, raison: 'forcé par ?q', force: true };
  const tactile = pointeurGrossier();
  let petitEcran = false;
  try { petitEcran = Math.min(screen.width, screen.height) < 820; } catch (e) { /* rien */ }
  if (tactile && petitEcran) return { palier: 'basse', raison: 'tactile, petit écran', force: false };
  const mem = Number(navigator.deviceMemory);
  if (Number.isFinite(mem) && mem > 0 && mem <= 4) return { palier: 'basse', raison: 'mémoire ≤ 4 Go', force: false };
  const coeurs = Number(navigator.hardwareConcurrency);
  if (tactile && Number.isFinite(coeurs) && coeurs > 0 && coeurs <= 4) return { palier: 'basse', raison: 'tactile, ≤ 4 cœurs', force: false };
  if (gpu && (gpu.faible || gpu.logiciel)) return { palier: 'basse', raison: 'GPU faible', force: false };
  return { palier: 'haute', raison: 'défaut', force: false };
}

// DPR de départ : haute = min(dpr, 1,5) ; basse = 1,0
export function dprMaximal(palier) {
  const d = Number(window.devicePixelRatio) || 1;
  return palier === 'basse' ? 1 : Math.min(d, 1.5);
}

// Verdict du mini-test (30 images 640 × 360 de Α) : ms par image → décision
export function verdictMiniTest(msParImage, palier) {
  if (!Number.isFinite(msParImage)) return { basculerBasse: false, dpr: dprMaximal(palier) };
  if (palier === 'haute' && msParImage > 30) return { basculerBasse: true, dpr: 1 };
  if (palier === 'haute' && msParImage >= 16) return { basculerBasse: false, dpr: Math.min(1, dprMaximal('haute')) };
  return { basculerBasse: false, dpr: dprMaximal(palier) };
}

// ------------------------------------------------------------------ qualité adaptative (§7.2)

// Moyenne glissante sur 1 s. Au-dessus de 20 ms (28 en basse) : un cran de moins par seconde,
// dans l'ordre aberration → bloom au quart → pluie ÷ 2 → DPR −0,1 (min 0,7) → hachures d'écran.
// Après 4 s confortables (aucune image perdue, travail CPU < 12 ms) : un cran de plus.
// `appliquer(etat)` est appelé à chaque changement.
export function creerQualiteAdaptative({ palier = 'haute', dprCible = 1, dprMin = 0.7, appliquer = () => {} } = {}) {
  const seuil = palier === 'basse' ? 28 : 20;
  const etat = {
    palier,
    niveau: 0,                       // nombre de crans retirés
    ca: palier !== 'basse',          // aberration chromatique permise
    bloomQuart: palier === 'basse',  // bloom au quart de la résolution
    pluieMoitie: false,              // moitié des gouttes
    dpr: dprCible,
    hachures: true,                  // hachures d'écran permises
  };
  const pile = [];
  let somme = 0, sommeTravail = 0, nb = 0, chrono = 0;
  let bonnes = 0, attenteMontee = 4, tDerniereMontee = -1e9, gel = 0, horloge = 0;

  const arrondi = (x) => Math.round(x * 100) / 100;

  function degrader() {
    if (etat.ca) { etat.ca = false; pile.push('ca'); }
    else if (!etat.bloomQuart) { etat.bloomQuart = true; pile.push('bloom'); }
    else if (!etat.pluieMoitie) { etat.pluieMoitie = true; pile.push('pluie'); }
    else if (etat.dpr > dprMin + 0.001) { etat.dpr = arrondi(Math.max(dprMin, etat.dpr - 0.1)); pile.push('dpr'); }
    else if (etat.hachures) { etat.hachures = false; pile.push('hachures'); }
    else return false;
    etat.niveau = pile.length;
    return true;
  }
  function remonter() {
    const cran = pile.pop();
    if (!cran) return false;
    if (cran === 'ca') etat.ca = true;
    else if (cran === 'bloom') etat.bloomQuart = false;
    else if (cran === 'pluie') etat.pluieMoitie = false;
    else if (cran === 'dpr') etat.dpr = arrondi(Math.min(dprCible, etat.dpr + 0.1));
    else if (cran === 'hachures') etat.hachures = true;
    etat.niveau = pile.length;
    return true;
  }
  function signaler() { try { appliquer(etat); } catch (e) { console.warn('[qualite] application', e); } }

  return {
    etat,
    // dt : durée de l'image (s, delta rAF) ; travailMs : temps CPU de l'image (ms)
    echantillon(dt, travailMs) {
      horloge += dt;
      if (gel > 0) { gel -= dt; return; }
      const ms = dt * 1000;
      if (!(ms > 0) || ms > 250) return;      // onglet repris, compilation : ignoré
      somme += ms; sommeTravail += travailMs || 0; nb++; chrono += dt;
      if (chrono < 1) return;
      const moy = somme / nb, moyT = sommeTravail / nb;
      somme = sommeTravail = nb = 0; chrono = 0;
      if (moy > seuil) {
        bonnes = 0;
        if (degrader()) {
          // Une montée suivie d'une chute rapide : on attend plus longtemps la prochaine fois
          if (horloge - tDerniereMontee < 3) attenteMontee = Math.min(32, attenteMontee * 2);
          signaler();
        }
      } else if (moyT < 12 && moy < 18.5) {
        bonnes++;
        if (bonnes >= attenteMontee && pile.length) {
          bonnes = 0;
          if (remonter()) { tDerniereMontee = horloge; signaler(); }
        }
      } else bonnes = 0;
    },
    // Ignore les mesures pendant `s` secondes (changement de chapitre, compilation)
    geler(s) { gel = Math.max(gel, s || 0); somme = sommeTravail = nb = 0; chrono = 0; },
    setDprCible(d) {
      dprCible = Math.max(dprMin, d);
      if (!pile.includes('dpr')) etat.dpr = dprCible;
      else etat.dpr = Math.min(etat.dpr, dprCible);
      signaler();
    },
    reinitialiser() {
      pile.length = 0; bonnes = 0; attenteMontee = 4;
      etat.ca = palier !== 'basse'; etat.bloomQuart = palier === 'basse'; etat.pluieMoitie = false;
      etat.dpr = dprCible; etat.hachures = true; etat.niveau = 0;
      signaler();
    },
  };
}
