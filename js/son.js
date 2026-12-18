// js/son.js — les sons du portfolio (OMEGA, 19/12, demande de Paul : des sons plus originaux, pas des sons de synthèse).
// Tout vient de vrais enregistrements libres de droits (Freesound, CC0 1.0) : touches de clavier mécanique, toile qui
// claque, plongeon, clap de cinéma et projecteur, feutre, boîte aux lettres, tampon, kalimba. Auteurs et liens :
// assets/sons/CREDITS.txt.
//
// Ce qu'on entend :
//   survol      un petit bois, quand on passe sur un lien            affiche   la toile d'une affiche, au survol
//   clic        une touche de clavier (3 frappes différentes)        avancer   la barre d'espace, pour la flèche
//   arrivee     une note de kalimba : chaque étape joue la suite d'une petite mélodie
//   whoosh      l'entrée dans un monde : la toile de la porte, puis le bruit du métier (clavier, plongeon, clap, feutre, courrier)
//   copie       un coup de tampon                                     retour    la bande qu'on rembobine
//   en fond     une nappe de kalimba ; le vent dans la toile quand on se déplace ; des bulles dans le monde Depth Blitz
//
// API (aucune méthode ne dépend de `this`) : init({ bus }), demarrer(actif), activer(), couper(), basculer(), setActif(b),
// jouer(nom, params), setVitesseCamera(0..1), niveaux() → 5 valeurs 0..1, preference(), suspendre(), reprendre(), dispose().
// Bus écouté : son:basculer, son:activer, son:couper, son:jouer, chapitre, fiche:ouvrir, fiche:fermer, rembobiner.
// Bus émis   : son:etat { actif }. Aucun fichier n'est chargé tant que le visiteur n'a pas choisi le son.

const CLE_PREF = 'pp3.son';
const GAIN_MAITRE = 0.9;
const VERSION = '?v=1912a';
const url = (nom) => new URL('../assets/sons/' + nom + '.mp3' + VERSION, import.meta.url).href;

// Effets : fichiers (pris à tour de rôle), gain, écart de hauteur au hasard, délai minimal entre deux (s)
const EFFETS = {
  survol:  { f: ['survol'], g: 0.55, dh: 0.05, min: 0.07 },
  affiche: { f: ['affiche1', 'affiche2'], g: 0.75, dh: 0.06, min: 0.25 },
  clic:    { f: ['touche1', 'touche2', 'touche3'], g: 0.8, dh: 0.025, min: 0.06 },
  avancer: { f: ['avancer'], g: 0.85, dh: 0.02, min: 0.12 },
  copie:   { f: ['copie'], g: 0.8, dh: 0, min: 0.25 },
  retour:  { f: ['retour'], g: 0.8, dh: 0, min: 2 },
  passage: { f: ['passage'], g: 0.75, dh: 0.04, min: 0.6 },
};
const ALIAS = { tick: 'survol', rembobinage: 'retour' };
const MONDES = ['hub', 'code', 'depthblitz', 'video', 'design', 'contact'];
const GAIN_MONDE = { hub: 0.7, code: 0.85, depthblitz: 0.62, video: 0.8, design: 0.7, contact: 0.95 };

// Boucles : durée utile et niveau. Chaque fichier porte 0,5 s de rab de chaque côté : la lecture tourne entre 0,25 s et
// 0,25 s + durée, donc sans raccord audible, même si le lecteur ajoute un petit silence au début du MP3.
const BOUCLES = {
  nappe: { duree: 40, g: 0.24 },
  voile: { duree: 5.5, g: 0.42 },     // multiplié par la vitesse du déplacement
  eau:   { duree: 12, g: 0.34 },      // monde Depth Blitz seulement
};

// Mélodie des étapes (demi-tons au-dessus du do de la kalimba), dans l'ordre du parcours ; la dernière étape est un accord
const MELODIE = [0, 7, 9, 12, 9, 7, 12, 14, 16, 12, 14, 9, 12, 14, 16, 12, 9, 7, 9, 12];
const JUSTESSE = 261.63 / 264;         // l'enregistrement est un peu haut

const BANDES = [[70, 220], [220, 400], [400, 800], [800, 2000], [2000, 7000]];
const PENTE = [0, 3, 10, 18, 26];

const S = {
  ac: null, n: null, bus: null, actif: false, chapitreId: null, tampons: {}, debuts: {}, charge: null,
  vitesse: 0, vitesseT: 0, dernier: {}, tour: {}, timer: 0, timerSuspend: 0, dernierBascule: -1e9,
  deblocageArme: false, accueilJoue: false, boucles: {},
};
const voix = [];
const VOIX_MAX = 16;
const niveauxSortie = [0, 0, 0, 0, 0];
const niveauxMoy = [0, 0, 0, 0, 0];
let fft = null, cases = null;
const avertis = new Set();

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d);
function avertir(cle, e) {
  if (avertis.has(cle)) return;
  avertis.add(cle);
  console.warn('[son] ' + cle, e);
}

// ------------------------------------------------------------------ paramètres audio
function tenir(p, t) {
  if (p.cancelAndHoldAtTime) { try { p.cancelAndHoldAtTime(t); return; } catch (_) { /* repli */ } }
  const v = p.value;
  p.cancelScheduledValues(t);
  p.setValueAtTime(v, t);
}
function cible(p, v, tau) { const t = S.ac.currentTime; tenir(p, t); p.setTargetAtTime(v, t, Math.max(0.005, tau)); }
function rampe(p, v, duree) { const t = S.ac.currentTime; tenir(p, t); p.linearRampToValueAtTime(v, t + duree); }
function gain(v) { const g = S.ac.createGain(); g.gain.value = v; return g; }

// ------------------------------------------------------------------ chargement
async function lire(nom) {
  const r = await fetch(url(nom));
  if (!r.ok) throw new Error(nom + ' : ' + r.status);
  const brut = await r.arrayBuffer();
  const ac = S.ac;
  if (!ac) return;
  const buf = await new Promise((ok, non) => {
    const p = ac.decodeAudioData(brut, ok, non);      // forme à rappels : Safari plus ancien
    if (p && typeof p.catch === 'function') p.catch(non);
  });
  // Attaque : le MP3 ajoute quelques centièmes de seconde de silence, sautés pour que le son colle au geste
  let debut = 0;
  if (!BOUCLES[nom]) {
    const x = buf.getChannelData(0), n = Math.min(x.length, Math.round(buf.sampleRate * 0.12));
    let crete = 0;
    for (let i = 0; i < x.length; i += 2) { const a = Math.abs(x[i]); if (a > crete) crete = a; }
    for (let i = 0; i < n; i++) if (Math.abs(x[i]) > crete * 0.015) { debut = Math.max(0, i / buf.sampleRate - 0.002); break; }
  }
  S.tampons[nom] = buf;
  S.debuts[nom] = debut;
}
function charger() {
  if (S.charge) return S.charge;
  const petits = ['avancer', 'touche1', 'touche2', 'touche3', 'survol', 'note', 'monde-hub', 'passage', 'affiche1', 'affiche2',
    ...MONDES.slice(1).map((m) => 'monde-' + m), 'copie', 'retour'];
  const un = (nom) => lire(nom).catch((e) => avertir('lecture ' + nom, e));
  // les gestes d'abord, le fond ensuite
  S.charge = Promise.all(petits.map(un)).then(() => Promise.all(Object.keys(BOUCLES).map((b) => un(b).then(() => lancerBoucle(b)))));
  return S.charge;
}

// ------------------------------------------------------------------ graphe
function construireGraphe() {
  const ac = S.ac, N = (S.n = {});
  N.maitre = gain(0);
  N.limite = ac.createDynamicsCompressor();
  N.limite.threshold.value = -9; N.limite.knee.value = 6; N.limite.ratio.value = 8; N.limite.attack.value = 0.003; N.limite.release.value = 0.18;
  N.analyseur = ac.createAnalyser();
  N.analyseur.fftSize = 1024; N.analyseur.smoothingTimeConstant = 0.6;
  N.maitre.connect(N.limite); N.limite.connect(ac.destination); N.limite.connect(N.analyseur);
  N.effets = gain(1); N.effets.connect(N.maitre);
  N.fond = gain(1);
  N.filtre = ac.createBiquadFilter(); N.filtre.type = 'lowpass'; N.filtre.frequency.value = 2600; N.filtre.Q.value = 0.3;
  N.filtre.connect(N.fond); N.fond.connect(N.maitre);
  N.nappe = gain(0); N.nappe.connect(N.filtre);
  N.voile = gain(0); N.voile.connect(N.fond);
  N.eau = gain(0); N.eau.connect(N.fond);
  fft = new Float32Array(N.analyseur.frequencyBinCount);
  const pas = ac.sampleRate / N.analyseur.fftSize;
  cases = BANDES.map(([a, b]) => [Math.max(1, Math.round(a / pas)), Math.min(fft.length - 1, Math.round(b / pas))]);
}
function lancerBoucle(nom) {
  const buf = S.tampons[nom], N = S.n;
  if (!buf || !N || S.boucles[nom]) return;
  const s = S.ac.createBufferSource();
  s.buffer = buf; s.loop = true; s.loopStart = 0.25; s.loopEnd = 0.25 + BOUCLES[nom].duree;
  s.connect(N[nom]); s.start(S.ac.currentTime, 0.25);
  S.boucles[nom] = s;
  reglerFond(nom === 'nappe' ? 1.6 : 0.5);
}
// Fond : la nappe partout (étouffée sous l'eau), les bulles dans le monde Depth Blitz
function reglerFond(tau) {
  const N = S.n;
  if (!N) return;
  const eau = S.chapitreId === 'depthblitz';
  cible(N.nappe.gain, S.boucles.nappe ? BOUCLES.nappe.g : 0, tau);
  cible(N.eau.gain, S.boucles.eau && eau ? BOUCLES.eau.g : 0, eau ? 0.8 : 0.35);
  cible(N.filtre.frequency, eau ? 900 : 2600, eau ? 0.35 : 0.6);
}
// Vent dans la toile : suit la vitesse du déplacement
function tick() {
  if (!S.ac || !S.n || !S.actif || S.ac.state !== 'running') return;
  if (performance.now() - S.vitesseT > 400) S.vitesse = 0;
  const v = clamp(S.vitesse, 0, 1), g = BOUCLES.voile.g * Math.pow(v, 0.8) * (S.chapitreId === 'depthblitz' ? 0.35 : 1);
  if (Math.abs(g - (S.gVoile || 0)) > 0.004) { cible(S.n.voile.gain, g, g > (S.gVoile || 0) ? 0.22 : 0.45); S.gVoile = g; }
}

// ------------------------------------------------------------------ effets
function lancer(nom, g, vit, retard) {
  const buf = S.tampons[nom];
  if (!buf) return null;
  while (voix.length >= VOIX_MAX) { const v = voix.shift(); try { v.stop(); } catch (_) { /* finie */ } }
  const s = S.ac.createBufferSource(), k = gain(g);
  s.buffer = buf; s.playbackRate.value = vit || 1;
  s.connect(k); k.connect(S.n.effets);
  s.onended = () => { const i = voix.indexOf(s); if (i >= 0) voix.splice(i, 1); try { k.disconnect(); } catch (_) { /* rien */ } };
  s.start(S.ac.currentTime + (retard || 0), S.debuts[nom] || 0);
  voix.push(s);
  return s;
}
const demiTons = (n) => Math.pow(2, n / 12) * JUSTESSE;
function note(rang, dernier) {
  const r = Math.max(0, Math.round(num(rang, 0)));
  const n = MELODIE[r % MELODIE.length];
  lancer('note', 0.5, demiTons(n));
  if (dernier) { lancer('note', 0.36, demiTons(n + 4), 0.11); lancer('note', 0.32, demiTons(n + 7), 0.22); lancer('note', 0.24, demiTons(n + 12), 0.36); }
}
function entrerMonde(id, p) {
  const nom = 'monde-' + id, g = (GAIN_MONDE[id] || 0.8) * clamp(num(p && p.gain, 0.6) / 0.6, 0, 1.5);
  if (!S.tampons[nom]) return lancer('passage', EFFETS.passage.g);
  if (id === 'hub') {                                   // la toile est déjà dans l'enregistrement de l'accueil
    const t = performance.now();
    S.hubT = t;
    return lancer(nom, g, 1, t - (S.dernier.retour || -1e9) < 1500 ? 1.15 : 0);   // après la bande qu'on rembobine
  }
  lancer('passage', EFFETS.passage.g * 0.8, 1);
  return lancer(nom, g, 1, id === 'depthblitz' ? 0.02 : 0.28);
}
function jouer(nom, params) {
  if (typeof nom !== 'string') return false;
  nom = ALIAS[nom] || nom;
  if (!S.ac || !S.n || !S.actif || document.hidden) return false;
  const p = params && typeof params === 'object' ? params : {};
  const e = EFFETS[nom], min = e ? e.min : nom === 'whoosh' ? 0.6 : nom === 'arrivee' ? 0.3 : -1;
  if (min < 0) return false;
  const t = performance.now();
  if (t - (S.dernier[nom] || -1e9) < min * 1000) return false;
  S.dernier[nom] = t;
  try {
    if (nom === 'whoosh') return !!entrerMonde(S.chapitreId || 'hub', p);
    if (nom === 'arrivee') { if (t - (S.hubT || -1e9) > 2500) note(p.rang, p.dernier); return true; }   // l'accueil a déjà ses notes
    const k = (S.tour[nom] = ((S.tour[nom] === undefined ? -1 : S.tour[nom]) + 1) % e.f.length);
    return !!lancer(e.f[k], e.g * clamp(num(p.gain, 1), 0, 1.5), 1 + (Math.random() * 2 - 1) * e.dh);
  } catch (err) { avertir('effet ' + nom, err); return false; }
}

// ------------------------------------------------------------------ barres du bouton SON
function niveaux() {
  const N = S.n;
  if (!N || !S.actif || !S.ac || S.ac.state !== 'running') { for (let i = 0; i < 5; i++) niveauxSortie[i] += (0 - niveauxSortie[i]) * 0.2; return niveauxSortie; }
  N.analyseur.getFloatFrequencyData(fft);
  for (let b = 0; b < 5; b++) {
    const [a, z] = cases[b];
    let s = 0;
    for (let i = a; i <= z; i++) s += Math.pow(10, fft[i] / 10);
    const db = 10 * Math.log10(s / (z - a + 1) + 1e-12) + PENTE[b];
    const x = clamp((db + 88) / 50, 0, 1.2), m = niveauxMoy[b];
    niveauxMoy[b] = m + (x - m) * (x > m ? 0.03 : 0.012);
    const v = clamp(niveauxMoy[b] * 0.6 + (x - niveauxMoy[b]) * 2.4 + 0.08, 0, 1), o = niveauxSortie[b];
    niveauxSortie[b] = o + (v - o) * (v > o ? 0.6 : 0.14);
  }
  return niveauxSortie;
}

// ------------------------------------------------------------------ marche, arrêt, onglet caché
function lirePref() {
  try { const v = window.localStorage.getItem(CLE_PREF); return v === '1' ? true : v === '0' ? false : null; } catch (_) { return null; }
}
function ecrirePref(a) { try { window.localStorage.setItem(CLE_PREF, a ? '1' : '0'); } catch (_) { /* stockage bloqué */ } }
function emettreEtat() {
  if (!S.bus) return;
  try { S.bus.dispatchEvent(new CustomEvent('son:etat', { detail: { actif: S.actif } })); } catch (_) { /* rien */ }
}
// iOS / Safari : si le contexte reste suspendu, on le relance au prochain geste
function armerDeblocage() {
  if (S.deblocageArme || !S.ac) return;
  S.deblocageArme = true;
  const evts = ['pointerdown', 'touchend', 'keydown', 'click'];
  const debloquer = () => {
    if (!S.ac) return;
    if (S.actif && S.ac.state !== 'running' && !document.hidden) S.ac.resume().catch(() => {});
    if (S.ac.state === 'running') { evts.forEach((e) => window.removeEventListener(e, debloquer, true)); S.deblocageArme = false; }
  };
  evts.forEach((e) => window.addEventListener(e, debloquer, true));
}
function suspendre() {
  if (!S.ac || !S.n) return;
  clearTimeout(S.timerSuspend);
  try { rampe(S.n.maitre.gain, 0, 0.06); } catch (_) { /* rien */ }
  S.timerSuspend = setTimeout(() => { if (S.ac && S.ac.state === 'running') S.ac.suspend().catch(() => {}); }, 90);
}
function reprendre() {
  if (!S.ac || !S.n || !S.actif || document.hidden) return;
  clearTimeout(S.timerSuspend);
  S.ac.resume().catch(() => {});
  try { rampe(S.n.maitre.gain, GAIN_MAITRE, 0.4); } catch (_) { /* rien */ }
}
function surVisibilite() { if (!S.ac || !S.n) return; if (document.hidden) suspendre(); else reprendre(); }

function creerContexte() {
  if (S.ac) return true;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  try { S.ac = new AC({ latencyHint: 'interactive' }); }
  catch (_) { try { S.ac = new AC(); } catch (e) { avertir('AudioContext', e); S.ac = null; return false; } }
  try { construireGraphe(); } catch (e) { avertir('graphe', e); S.n = null; return false; }
  document.addEventListener('visibilitychange', surVisibilite);
  S.timer = setInterval(tick, 60);
  return true;
}
// À appeler dans le geste du visiteur : demarrer(true | false) ou demarrer({ actif, bus })
function demarrer(actif = true) {
  if (actif && typeof actif === 'object') { init(actif); actif = actif.actif !== false && actif.son !== false; }
  if (actif) return activer();
  S.actif = false;
  emettreEtat();
  return false;
}
function setActif(b) { return b ? activer() : couper(); }
function activer() {
  if (!creerContexte() || !S.n) return false;
  S.actif = true;
  ecrirePref(true);
  clearTimeout(S.timerSuspend);
  if (S.ac.state !== 'running' && !document.hidden) S.ac.resume().catch(() => {});
  rampe(S.n.maitre.gain, GAIN_MAITRE, 0.25);
  if (S.ac.state !== 'running') armerDeblocage();
  const t0 = performance.now();
  if (!S.charge) {
    charger();
    // premier son : l'accueil (la toile, puis quelques notes de kalimba), s'il est prêt assez vite
    const guetter = () => {
      if (S.accueilJoue || !S.actif || performance.now() - t0 > 2500) return;
      if (S.tampons['monde-hub'] && S.ac && S.ac.state === 'running') { S.accueilJoue = true; if (!document.hidden) lancer('monde-hub', GAIN_MONDE.hub * 0.85); } else setTimeout(guetter, 60);
    };
    guetter();
  } else jouer('clic');
  emettreEtat();
  return true;
}
function couper() {
  S.actif = false;
  ecrirePref(false);
  if (S.ac && S.n) {
    rampe(S.n.maitre.gain, 0, 0.3);
    clearTimeout(S.timerSuspend);
    S.timerSuspend = setTimeout(() => { if (!S.actif && S.ac && S.ac.state === 'running') S.ac.suspend().catch(() => {}); }, 500);
  }
  emettreEtat();
  return false;
}
// Bouton SON, touche S. Deux appels dans le même geste ne s'annulent pas.
function basculer() {
  const t = performance.now();
  if (t - S.dernierBascule < 200) return S.actif;
  S.dernierBascule = t;
  return S.actif ? couper() : activer();
}

// ------------------------------------------------------------------ bus
function surChapitre(e) {
  const d = (e && e.detail) || {}, avant = S.chapitreId;
  if (typeof d.id === 'string') S.chapitreId = d.id;
  else if (Number.isFinite(d.index) && MONDES[d.index]) S.chapitreId = MONDES[d.index];
  if (S.ac && S.n) reglerFond(0.6);
  if (avant !== null && avant !== S.chapitreId) jouer('whoosh', { gain: 0.6 });
}
const ECOUTES = [
  ['son:basculer', () => basculer()],
  ['son:activer', () => activer()],
  ['son:couper', () => couper()],
  ['chapitre', surChapitre],
  ['fiche:ouvrir', () => { if (S.ac && S.n) cible(S.n.fond.gain, 0.55, 0.25); }],
  ['fiche:fermer', () => { if (S.ac && S.n) cible(S.n.fond.gain, 1, 0.3); }],
  ['rembobiner', () => jouer('retour')],
  ['son:jouer', (e) => { const d = (e && e.detail) || {}; jouer(d.nom, d.params); }],
];
function brancher(bus) {
  if (!bus || typeof bus.addEventListener !== 'function' || S.bus === bus) return;
  if (S.bus) for (const [nom, fn] of ECOUTES) { try { S.bus.removeEventListener(nom, fn); } catch (_) { /* rien */ } }
  S.bus = bus;
  for (const [nom, fn] of ECOUTES) bus.addEventListener(nom, fn);
  emettreEtat();
}
function init(opts) {
  if (opts && typeof opts.addEventListener === 'function') brancher(opts);
  else if (opts && typeof opts === 'object') { if (opts.bus) brancher(opts.bus); if (opts.chapitre) S.chapitreId = opts.chapitre; }
  return son;
}
function setVitesseCamera(v) { if (typeof v !== 'number' || !isFinite(v)) return; S.vitesse = clamp(v, 0, 1); S.vitesseT = performance.now(); }
function dispose() {
  clearInterval(S.timer); clearTimeout(S.timerSuspend);
  document.removeEventListener('visibilitychange', surVisibilite);
  if (S.bus) for (const [nom, fn] of ECOUTES) { try { S.bus.removeEventListener(nom, fn); } catch (_) { /* rien */ } }
  voix.length = 0;
  if (S.ac) { try { const p = S.ac.close(); if (p && typeof p.catch === 'function') p.catch(() => {}); } catch (_) { /* rien */ } }
  Object.assign(S, { ac: null, n: null, bus: null, actif: false, tampons: {}, debuts: {}, charge: null, boucles: {}, gVoile: 0 });
}
const estActif = () => S.actif;
const rien = () => {};                 // ambiance, proximité du trait, qualité : gérées ici, appels du moteur ignorés

export const son = {
  init, brancher, demarrer, activer, couper, basculer, setActif, jouer, niveaux, setVitesseCamera,
  ambiance: rien, setProximiteTrait: rien, vague: rien, setQualite: rien, update: rien,
  preference: lirePref, suspendre, reprendre, dispose, estActif,
  get actif() { return S.actif; },
  get pret() { return !!S.ac; },
  get contexte() { return S.ac; },
  get etat() { return { actif: S.actif, chapitre: S.chapitreId, sons: Object.keys(S.tampons), boucles: Object.keys(S.boucles), voix: voix.length, vitesse: S.vitesse }; },
};
export function creerSon(opts) { return init(opts); }
export default son;

// Accès console pour le réglage (?debug) ; entree.js s'en sert aussi
try { window.alphaSon = son; } catch (_) { /* rien */ }
