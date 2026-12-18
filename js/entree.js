// =====================================================================================================
//  js/entree.js : l'écran d'entrée sombre (SPEC_V3 §5.4, charte sombre) et sa sortie
//
//  - L'écran est du HTML/CSS pur écrit dans index.html : il s'affiche avant three.js. Ce module l'anime :
//    ligne jaune (#FFD60A) de 2 px dessinée de gauche à droite selon le VRAI chargement, « Chargement — 64 % »,
//    allumage de la ligne à 100 %. Deux boutons dès la première image (17/12) : « Version immersive » (entre dans
//    la 3D ; cliqué pendant le chargement, il attend puis entre tout seul) et « Version simple » (lien direct).
//    Le son se lance ensuite avec le bouton « Son » du site. Fondu de sortie, sans effet météo.
//  - Il démarre seul à l'import (index.html le charge en module) ; aucun import obligatoire.
//  - Aucune dépendance à des classes posées sur <body> (compatible avec l'aperçu intégré).
// =====================================================================================================
//
//  API (singleton ; chaque fonction est sûre à appeler plusieurs fois, dans n'importe quel ordre)
//  — inchangée depuis la v2, main.js la trouve par ses noms :
//
//    import creerEntree, { entree } from './entree.js';
//    const e = creerEntree({ bus, son, surChoix, sortieAuto, jouerSon, charger });
//
//    e.progression(f)       progression GLOBALE réelle : f dans [0, 1] (ou 0..100, ou { f } / { pct }).
//                           Peut reculer (bascule en palier basse).
//    e.etape(nom, f)        variante par étapes pondérées : polices 8, three 12, textures 10,
//                           chapitre1 20, chapitre2 10, compilation 30, image 10 (en %). f dans [0, 1].
//    e.pret()               chargement terminé (équivaut à progression(1)).
//    await e.choix()        → { son: bool, mode: 'son' | 'silence', auto: bool }
//    e.surChoix(fn)         fn(detail) appelée DANS le geste du clic (créer l'AudioContext y est permis) ;
//                           renvoie la fonction de désabonnement.
//    await e.sortir()       fondu de sortie ; fait seul 0,2 s après le choix (sauf sortieAuto: false).
//    e.fermer()             masque l'écran tout de suite.
//    e.etat                 'chargement' | 'remplissage' | 'pret' | 'choisi' | 'sortie' | 'fini' | 'absent'
//    e.pourcentage, e.sonChoisi, e.element
//    e.onProgression        = e.progression (à passer tel quel à moteur.construire(onProgression)).
//
//  Options de creerEntree :
//    bus         EventTarget partagé : reçoit les mêmes événements que document ; écouté pour
//                'chargement' / 'entree:progression' (detail = f ou { f }) et 'intro:fin'.
//    son         module son (sinon window.alphaSon, publié par son.js) : au choix « avec le son »,
//                son.demarrer(true). Aucun effet sonore à l’entrée. jouerSon: false pour couper.
//    surChoix    raccourci de e.surChoix(fn) (alias : onChoix).
//    sortieAuto  false : le moteur appelle lui-même e.sortir() (garde-fou à 6 s).
//    charger     async (onProgression, api) => {} : chargement délégué ; e.pret() à la résolution.
//
//  Événements (CustomEvent sur document, bubbles ; aussi sur options.bus) :
//    'entree:pret' {}  ·  'entree:choix' { son, mode, auto }  ·  'entree:sortie' { son }  ·  'entree:fin' { son }
//  Écoutés sur document : 'entree:progression' (detail = f ou { f }), 'entree:sortir'.
//  Accès global : window.pp3Entree.
// =====================================================================================================

const DELAI_SORTIE = 200;          // ms : l'écran commence à s'effacer après le choix
const DUREE_SORTIE = 300;          // ms (600 en mouvement réduit)
const DUREE_ALLUMAGE = 500;        // ms : l'or chaud balaie la ligne de gauche à droite
const DUREE_INTRO = 2.4;           // s : intro complète de la caméra (lot A)

// Étapes pondérées du chargement
export const ETAPES = Object.freeze({
  polices: 0.08, three: 0.12, textures: 0.10, chapitre1: 0.20, chapitre2: 0.10, compilation: 0.30, image: 0.10,
});
const ALIAS_ETAPES = {
  fonts: 'polices', police: 'polices', modules: 'three', module: 'three', bruits: 'textures', bruit: 'textures',
  env: 'textures', envmap: 'textures', 'chapitre-hub': 'chapitre1', hub: 'chapitre1', 'chapitre-code': 'chapitre2',
  code: 'chapitre2', compile: 'compilation', compileasync: 'compilation', post: 'compilation',
  'premiere-image': 'image', premiereimage: 'image', rendu: 'image', inittexture: 'image',
};

// Clés de localStorage : préfixe « pp3. » (les clés « alpha.* » de la v2 sont ignorées)
const CLES = { eclairs: 'pp3.eclairs', intro: 'pp3.intro.vue' };

// ---------------------------------------------------------------------------------------- outils

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const maintenant = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

function lire(cle) {
  try { return window.localStorage ? window.localStorage.getItem(cle) : null; } catch (e) { return null; }
}
function media(requete) {
  try { return !!(window.matchMedia && window.matchMedia(requete).matches); } catch (e) { return false; }
}
const mouvementReduit = () => media('(prefers-reduced-motion: reduce)');

// Courbe d'easing unique de l'interface : cubic-bezier(.16, 1, .3, 1)
function bezier(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const X = (t) => ((ax * t + bx) * t + cx) * t;
  const Y = (t) => ((ay * t + by) * t + cy) * t;
  const dX = (t) => (3 * ax * t + 2 * bx) * t + cx;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i++) {
      const e = X(t) - x;
      if (Math.abs(e) < 1e-5) break;
      const d = dX(t);
      if (Math.abs(d) < 1e-6) break;
      t -= e / d;
    }
    if (!(t >= 0 && t <= 1) || Math.abs(X(t) - x) > 1e-3) {
      // repli par dichotomie
      let a = 0, b = 1;
      t = x;
      for (let i = 0; i < 30; i++) {
        const v = X(t);
        if (Math.abs(v - x) < 1e-5) break;
        if (v < x) a = t; else b = t;
        t = (a + b) / 2;
      }
    }
    return Y(t);
  };
}
const ease = bezier(0.16, 1, 0.3, 1);

// Lit une fraction : 0..1, 0..100, { f | fraction | progression | valeur | value }, { pct | pourcent }, CustomEvent
function lireFraction(v) {
  if (v && typeof v === 'object') {
    if (typeof Event !== 'undefined' && v instanceof Event) return lireFraction(v.detail);
    if (v.pct != null || v.pourcent != null || v.pourcentage != null) {
      const p = Number(v.pct != null ? v.pct : (v.pourcent != null ? v.pourcent : v.pourcentage));
      return Number.isFinite(p) ? clamp(p / 100, 0, 1) : null;
    }
    const cles = ['f', 'fraction', 'progression', 'valeur', 'value'];
    let trouve = null;
    for (const k of cles) if (v[k] != null) { trouve = v[k]; break; }
    v = trouve;
  }
  if (v == null || v === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return clamp(n > 1.0001 ? n / 100 : n, 0, 1);
}

function normaliserEtape(nom) {
  const s = String(nom == null ? '' : nom).trim();
  if (!s) return null;
  if (ETAPES[s] != null) return s;
  const b = s.toLowerCase();
  if (ETAPES[b] != null) return b;
  return ALIAS_ETAPES[b] || ALIAS_ETAPES[b.replace(/[\s_]/g, '-')] || null;
}

// ---------------------------------------------------------------------------------------- état

const S = {
  init: false,
  attenteDom: false,
  etat: 'chargement',
  opts: {},
  externe: 0,                        // progression globale reçue
  etapesApi: Object.create(null),    // étapes annoncées par le moteur
  etapesAuto: Object.create(null),   // étapes mesurées ici (polices, three)
  force: false,
  cible: 0,                          // progression visée (0..1)
  trace: 0,                          // progression affichée par la ligne (lissée)
  pct: -1,
  chiffres: ['', '', ''],
  zeros: [null, null, null],
  dernierSignal: 0,
  enCours: false,
  choix: null,
  attentes: [],
  abonnes: new Set(),
  promesseSortie: null,
  resoudreSortie: null,
  minuteurs: [],
  raf: 0,
  tPrec: 0,
  bus: null,
  ecoutesBus: [],
  sitePlanifie: false,
  chargeurLance: false,
  enAttente: false,                  // « Version immersive » cliquée avant la fin du chargement
};
const R = {};   // éléments du DOM

// ---------------------------------------------------------------------------------------- événements

function emettre(nom, detail) {
  const d = Object.assign({}, detail || {});
  try { document.dispatchEvent(new CustomEvent(nom, { detail: d, bubbles: true })); } catch (e) { /* ancien navigateur */ }
  const bus = S.bus;
  if (bus && bus !== document && bus !== window && typeof bus.dispatchEvent === 'function') {
    try { bus.dispatchEvent(new CustomEvent(nom, { detail: d })); } catch (e) { /* bus défaillant */ }
  }
}
function annoncer(t) { if (R.statut) R.statut.textContent = t; }
function minuteur(fn, ms) { const id = setTimeout(fn, ms); S.minuteurs.push(id); return id; }

// ---------------------------------------------------------------------------------------- initialisation

function init() {
  if (S.init) return;
  if (typeof document === 'undefined') return;
  if (document.readyState === 'loading') {
    if (!S.attenteDom) { S.attenteDom = true; document.addEventListener('DOMContentLoaded', init, { once: true }); }
    return;
  }
  S.init = true;

  const racine = document.documentElement;
  R.racine = racine;
  R.entree = document.getElementById('entree');

  // Pas d'écran d'entrée (banc d'essai, page déjà basculée vers la version simple) : rien à animer
  if (!R.entree || R.entree.hidden || racine.hasAttribute('data-bascule') || racine.hasAttribute('data-robot')) {
    S.etat = 'absent';
    if (!racine.hasAttribute('data-bascule') && racine.getAttribute('data-phase') === 'entree') racine.setAttribute('data-phase', 'site');
    notifierChoix({ son: false, mode: 'silence', auto: true });
    return;
  }

  const E = R.entree;
  R.trace = E.querySelector('.entree-trace');
  R.or = E.querySelector('.entree-or');
  R.pct = document.getElementById('entree-pct');
  R.roues = Array.from(E.querySelectorAll('#entree-pct .entree-roue')).slice(0, 3);
  R.bandes = R.roues.map((r) => r.querySelector('.entree-bande'));
  R.choix = document.getElementById('entree-choix');
  R.boutonSon = document.getElementById('entrer-son');
  R.boutonSilence = document.getElementById('entrer-silence');
  R.voile = E.querySelector('.entree-voile');
  R.statut = document.getElementById('entree-statut');

  if (!racine.hasAttribute('data-phase')) racine.setAttribute('data-phase', 'entree');

  majTrace(0);
  majCompteur(0);

  if (R.boutonSon) R.boutonSon.addEventListener('click', (e) => { e.preventDefault(); choisir(true); });
  if (R.boutonSilence) R.boutonSilence.addEventListener('click', (e) => { e.preventDefault(); demanderEntree(); });
  document.addEventListener('keydown', surTouche);
  document.addEventListener('entree:progression', surEvenementProgression);
  document.addEventListener('entree:sortir', surEvenementSortir);
  window.addEventListener('error', surErreur);
  window.addEventListener('unhandledrejection', surErreur);

  mesurerSoiMeme();
  recalculer();

  S.tPrec = maintenant();
  S.raf = requestAnimationFrame(boucle);
}

// ---------------------------------------------------------------------------------------- progression

function signal() { S.dernierSignal = maintenant(); }

function recalculer() {
  let interne = 0;
  for (const k of Object.keys(ETAPES)) {
    interne += ETAPES[k] * Math.max(S.etapesApi[k] || 0, S.etapesAuto[k] || 0);
  }
  let c = Math.max(S.externe, interne);
  if (S.force) c = 1;
  if (c > 0.9995) c = 1;
  S.cible = clamp(c, 0, 1);
}

export function progression(v) {
  init();
  const f = lireFraction(v);
  if (f == null) return S.cible;
  S.externe = f;
  signal();
  recalculer();
  return S.cible;
}

export function etape(nom, f) {
  init();
  const k = normaliserEtape(nom);
  if (!k) return S.cible;
  const v = lireFraction(f == null ? 1 : f);
  if (v == null) return S.cible;
  S.etapesApi[k] = v;
  signal();
  recalculer();
  return S.cible;
}

export function pret() {
  init();
  S.force = true;
  signal();
  recalculer();
  return api;
}

function etapeAuto(k, f) {
  S.etapesAuto[k] = Math.max(S.etapesAuto[k] || 0, clamp(f, 0, 1));
  recalculer();
}

// Ce que l'écran peut mesurer seul : les polices (8 %) et three.js (12 %). Le moteur fait le reste.
function mesurerSoiMeme() {
  // Police : Outfit seule (nom 500, texte 400, libellés 500 ; titres des textures 600), plafond de 2,5 s.
  // Outfit est une police variable : un seul fichier par jeu de caractères sert toutes les graisses.
  let fini = false;
  const finir = () => { if (!fini) { fini = true; etapeAuto('polices', 1); } };
  setTimeout(finir, 2500);
  try {
    if (document.fonts && typeof document.fonts.load === 'function') {
      const echantillon = 'Paul Pouyadoux Étudiant BUT MMI 0123456789 %';
      const lots = ['500 64px "Outfit"', '400 17px "Outfit"', '600 32px "Outfit"'];
      let n = 0;
      const prets = (document.fonts.ready && typeof document.fonts.ready.then === 'function') ? document.fonts.ready : Promise.resolve();
      prets.then(() => {
        lots.forEach((l) => {
          document.fonts.load(l, echantillon)
            .catch(() => null)
            .then(() => { n += 1; etapeAuto('polices', n / lots.length); if (n >= lots.length) finir(); });
        });
      }, finir);
    } else finir();
  } catch (e) { finir(); }

  // three.js : même URL que l'importmap, donc même module que celui du moteur (aucun double téléchargement)
  try {
    import('three').then(() => etapeAuto('three', 1), () => { /* l'aperçu sans importmap : le moteur dira */ });
  } catch (e) { /* import dynamique indisponible */ }
}

function surEvenementProgression(e) { progression(e && e.detail != null ? e.detail : e); }
function surEvenementSortir() { sortir(); }

// Une erreur pendant le chargement, sans progrès ensuite : on propose discrètement la version simple
function surErreur() {
  if (S.etat !== 'chargement') return;
  const t = S.dernierSignal;
  setTimeout(() => {
    if (S.etat === 'chargement' && S.dernierSignal === t && R.racine) R.racine.setAttribute('data-lent', '');
  }, 5000);
}

// ---------------------------------------------------------------------------------------- ligne d'or

// La ligne se dessine de gauche à droite : scaleX(t) sur .entree-trace
function majTrace(t) {
  if (R.trace) R.trace.style.transform = `scaleX(${clamp(t, 0, 1).toFixed(4)})`;
  const enCours = t > 0.002 && t < 0.998;
  if (enCours !== S.enCours) {
    S.enCours = enCours;
    if (R.entree) R.entree.toggleAttribute('data-trace', enCours);
  }
}

// « Chargement — 64 % » : trois rouleaux de chiffres, zéros de tête masqués
function majCompteur(pct) {
  pct = clamp(Math.round(pct), 0, 100);
  if (pct === S.pct) return;
  S.pct = pct;
  const s = String(pct).padStart(3, '0');
  for (let i = 0; i < 3; i++) {
    const zero = i < 2 && s.slice(0, i + 1) === '0'.repeat(i + 1);
    if (zero !== S.zeros[i]) {
      S.zeros[i] = zero;
      const r = R.roues && R.roues[i];
      if (r) r.toggleAttribute('data-zero', zero);
    }
    if (s[i] === S.chiffres[i]) continue;
    S.chiffres[i] = s[i];
    const b = R.bandes && R.bandes[i];
    if (b) b.style.transform = `translateY(${-10 * Number(s[i])}%)`;
  }
  if (R.pct) R.pct.setAttribute('aria-valuenow', String(pct));
}

// La ligne suit la progression réelle, lissée, avec une vitesse minimale pour ne jamais traîner
function avancerTrace(dt) {
  if (S.etat !== 'chargement') return;
  const c = S.cible;
  let t = S.trace;
  const ecart = c - t;
  if (ecart !== 0) {
    let pas = ecart * (1 - Math.exp(-6.5 * dt));
    const minimum = 0.16 * dt;
    if (Math.abs(pas) < minimum) pas = Math.sign(ecart) * Math.min(Math.abs(ecart), minimum);
    t += pas;
    if (Math.abs(c - t) < 0.0005) t = c;
    S.trace = t;
    majTrace(t);
  }
  majCompteur(t >= 1 ? 100 : Math.floor(t * 100 + 1e-6));
  if (c >= 1 && t >= 1) allumer();
}

// ---------------------------------------------------------------------------------------- allumage

function poserOr(e) {
  if (!R.or) return;
  const v = `inset(0 ${((1 - clamp(e, 0, 1)) * 100).toFixed(2)}% 0 0)`;
  R.or.style.clipPath = v;
  R.or.style.webkitClipPath = v;
}

function allumer() {
  if (S.etat !== 'chargement') return;
  S.etat = 'remplissage';
  majTrace(1);
  majCompteur(100);
  const E = R.entree;
  E.setAttribute('data-pret', '');
  E.removeAttribute('data-trace');
  E.setAttribute('aria-busy', 'false');
  R.racine.setAttribute('data-entree-pret', '');
  R.racine.removeAttribute('data-lent');
  emettre('entree:pret', {});

  if (mouvementReduit()) {
    poserOr(1);
    finAllumage();
    return;
  }
  const t0 = maintenant();
  const pas = () => {
    if (S.etat !== 'remplissage') return;
    const u = clamp((maintenant() - t0) / DUREE_ALLUMAGE, 0, 1);
    poserOr(ease(u));
    if (u < 1) requestAnimationFrame(pas);
    else finAllumage();
  };
  requestAnimationFrame(pas);
}

function finAllumage() {
  if (S.etat !== 'remplissage') return;
  if (R.or) { R.or.style.clipPath = 'none'; R.or.style.webkitClipPath = 'none'; }
  const E = R.entree;
  E.setAttribute('data-rempli', '');
  E.setAttribute('data-choix', '');           // fondu et montée de 8 px, décalage de 0,08 s (CSS)
  S.etat = 'pret';
  annoncer('Prêt. Deux choix : version immersive, ou version simple.');
  if (S.enAttente) choisir(false);            // demandé pendant le chargement : on entre tout de suite
}

// ---------------------------------------------------------------------------------------- choix

// Touche Entrée (hors bouton focalisé) : comme « Version immersive »
function surTouche(e) {
  if (S.etat !== 'pret' && S.etat !== 'chargement' && S.etat !== 'remplissage') return;
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
  if (e.key !== 'Enter') return;
  const a = document.activeElement;
  if (a && a !== document.body && a !== document.documentElement) {
    // un bouton du choix ou un lien a le focus : son action native l'emporte
    if (a.closest && a.closest('a[href], button, input, textarea, select, summary, [contenteditable="true"]')) return;
  }
  e.preventDefault();
  demanderEntree();
}

// « Version immersive » : entre si tout est prêt, sinon retient la demande (entrée automatique à la fin du chargement)
function demanderEntree() {
  if (S.etat === 'pret') { choisir(false); return; }
  if (S.enAttente || (S.etat !== 'chargement' && S.etat !== 'remplissage')) return;
  S.enAttente = true;
  if (R.entree) R.entree.setAttribute('data-attente', '');
  annoncer('Chargement en cours, entrée automatique dès que c’est prêt.');
}

function lancerSon() {
  if (S.opts.jouerSon === false) return;
  let s = S.opts.son || null;
  if (!s) { try { s = window.alphaSon || null; } catch (e) { s = null; } }
  if (!s) return;
  try {
    if (typeof s.demarrer === 'function') s.demarrer(true);
    else if (typeof s.activer === 'function') s.activer();
  } catch (e) { console.warn('[entree] démarrage du son', e); }
}

function notifierChoix(d) {
  if (S.choix) return;
  S.choix = Object.freeze({ son: !!d.son, mode: d.son ? 'son' : 'silence', auto: !!d.auto });
  if (R.racine) R.racine.setAttribute('data-son', S.choix.son ? '1' : '0');
  // 1. abonnés, synchrones : toujours dans le geste de l'utilisateur
  for (const fn of Array.from(S.abonnes)) {
    try { fn(S.choix); } catch (e) { console.warn('[entree] abonné du choix', e); }
  }
  // 2. promesses
  const attentes = S.attentes.splice(0);
  for (const res of attentes) { try { res(S.choix); } catch (e) { /* rien */ } }
  // 3. événements
  emettre('entree:choix', S.choix);
}

function choisir(son) {
  if (S.etat !== 'pret') return;
  S.etat = 'choisi';
  const E = R.entree;
  E.setAttribute('data-choisi', son ? 'son' : 'silence');
  if (son) lancerSon();                         // dans le geste : l'AudioContext est autorisé
  notifierChoix({ son: !!son, auto: false });
  sequenceSortie();
}

export function choix() {
  init();
  if (S.choix) return Promise.resolve(S.choix);
  return new Promise((res) => { S.attentes.push(res); });
}

export function surChoix(fn) {
  if (typeof fn !== 'function') return () => {};
  init();
  if (S.choix) {
    const c = S.choix;
    Promise.resolve().then(() => { try { fn(c); } catch (e) { console.warn('[entree] abonné du choix', e); } });
    return () => {};
  }
  S.abonnes.add(fn);
  return () => { S.abonnes.delete(fn); };
}

// ---------------------------------------------------------------------------------------- sortie

function sequenceSortie() {
  if (mouvementReduit()) {
    // fondu enchaîné de 600 ms
    sortir();
    return;
  }
  if (S.opts.sortieAuto === false) minuteur(sortir, 6000);   // garde-fou si le moteur oublie
  else minuteur(sortir, DELAI_SORTIE);
}

// Phase « site » au plus tard à la fin de l'intro (2,4 s ; 1,2 s si déjà vue ; 0,6 s en mouvement réduit)
function planifierSite() {
  if (S.sitePlanifie) return;
  S.sitePlanifie = true;
  const duree = mouvementReduit() ? 0.6 : (lire(CLES.intro) ? 1.2 : DUREE_INTRO);
  setTimeout(passerSite, duree * 1000 + 300);
}
function passerSite() {
  if (R.racine && R.racine.getAttribute('data-phase') !== 'site') R.racine.setAttribute('data-phase', 'site');
}

export function sortir() {
  init();
  if (S.etat === 'absent' || !R.entree) return Promise.resolve();
  if (S.promesseSortie) return S.promesseSortie;
  S.promesseSortie = new Promise((res) => { S.resoudreSortie = res; });
  if (!S.choix) notifierChoix({ son: false, auto: true });   // sortie sans choix (banc, saut direct)

  S.etat = 'sortie';
  const E = R.entree;
  const duree = mouvementReduit() ? 600 : DUREE_SORTIE;
  E.style.setProperty('--sortie', (duree / 1000) + 's');
  // le focus quitte l'écran avant qu'il devienne inerte
  try { if (E.contains(document.activeElement) && document.activeElement.blur) document.activeElement.blur(); } catch (e) { /* rien */ }
  E.setAttribute('data-sortie', '');
  try { E.inert = true; } catch (e) { /* inert indisponible */ }
  R.racine.setAttribute('data-phase', 'intro');
  planifierSite();
  emettre('entree:sortie', { son: !!(S.choix && S.choix.son) });
  minuteur(finir, duree + 60);
  return S.promesseSortie;
}

function finir() {
  if (S.etat === 'fini' || S.etat === 'absent') return;
  S.etat = 'fini';
  S.minuteurs.forEach(clearTimeout);
  S.minuteurs.length = 0;
  if (S.raf) cancelAnimationFrame(S.raf);
  S.raf = 0;
  document.removeEventListener('keydown', surTouche);
  window.removeEventListener('error', surErreur);
  window.removeEventListener('unhandledrejection', surErreur);
  const E = R.entree;
  if (E) {
    E.hidden = true;
    E.setAttribute('aria-busy', 'false');
  }
  emettre('entree:fin', { son: !!(S.choix && S.choix.son) });
  if (S.resoudreSortie) S.resoudreSortie();
}

export function fermer() {
  init();
  if (S.etat === 'absent' || S.etat === 'fini') return Promise.resolve();
  const p = sortir();
  finir();
  return p;
}

// ---------------------------------------------------------------------------------------- boucle

function boucle(now) {
  S.raf = 0;
  if (S.etat === 'fini' || S.etat === 'absent') return;
  const dt = Math.min(0.05, Math.max(0, (now - S.tPrec) / 1000));
  S.tPrec = now;
  try {
    avancerTrace(dt);
  } catch (e) {
    console.warn('[entree] boucle', e);
  }
  // Une fois le choix proposé, plus rien à animer image par image (les transitions CSS font le reste)
  if (S.etat === 'chargement' || S.etat === 'remplissage') S.raf = requestAnimationFrame(boucle);
}

// ---------------------------------------------------------------------------------------- bus et options

function lierBus(bus) {
  if (!bus || typeof bus.addEventListener !== 'function' || bus === S.bus) return;
  if (S.bus) for (const [nom, fn] of S.ecoutesBus) { try { S.bus.removeEventListener(nom, fn); } catch (e) { /* rien */ } }
  S.bus = bus;
  S.ecoutesBus = [
    ['chargement', (e) => progression(e && e.detail)],
    ['entree:progression', (e) => progression(e && e.detail)],
    ['entree:sortir', () => sortir()],
    ['intro:fin', () => passerSite()],
  ];
  if (bus === document) S.ecoutesBus = S.ecoutesBus.filter(([nom]) => nom !== 'entree:progression' && nom !== 'entree:sortir');
  for (const [nom, fn] of S.ecoutesBus) bus.addEventListener(nom, fn);
}

function lancerChargeur(fn) {
  if (S.chargeurLance) return;
  S.chargeurLance = true;
  Promise.resolve()
    .then(() => fn(progression, api))
    .then(() => pret(), (e) => {
      console.error('[entree] chargement', e);
      if (R.racine) R.racine.setAttribute('data-lent', '');
    });
}

export function creerEntree(options) {
  init();
  if (options && typeof options === 'object') {
    Object.assign(S.opts, options);
    if (options.bus) lierBus(options.bus);
    if (typeof options.surChoix === 'function') surChoix(options.surChoix);
    if (typeof options.onChoix === 'function') surChoix(options.onChoix);
    if (typeof options.charger === 'function') lancerChargeur(options.charger);
  }
  return api;
}

// ---------------------------------------------------------------------------------------- API

const api = {
  progression,
  onProgression: progression,
  setProgression: progression,
  majProgression: progression,
  etape,
  pret,
  terminer: pret,
  choix,
  attendreChoix: choix,
  surChoix,
  sortir,
  masquer: sortir,
  fermer,
  detruire: fermer,
  lierBus,
  get etat() { return S.etat; },
  get pourcentage() { return Math.max(0, S.pct); },
  get progressionCible() { return S.cible; },
  get sonChoisi() { return S.choix ? S.choix.son : null; },
  get element() { return R.entree || null; },
};

export { api as entree };
export default creerEntree;

try { window.pp3Entree = api; } catch (e) { /* hors navigateur */ }

init();
