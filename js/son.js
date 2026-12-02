// js/son.js — Son WebAudio génératif (SPEC_V2, section 5 ; SPEC_V3 §6.5 : studio blanc, plus d'orage).
// Tout est synthétisé : aucun fichier audio. Nappes et effets ; pluie et vent restent à 0 en v3,
// et aucun tonnerre n'est joué (ni sur l'événement 'eclair', ni sur demande).
//
// API (aucune méthode ne dépend de `this` : on peut passer son.jouer seul) :
//   import { son } from './son.js'           // ou import * as son, ou import son, ou creerSon(opts)
//   son.init({ bus, qualite })               // branche le bus (n'ouvre PAS l'AudioContext)
//   son.demarrer(actif = true)               // crée l'AudioContext (à appeler dans un geste)
//   son.activer() / son.couper() / son.basculer() / son.setActif(bool)
//   son.ambiance(cfg, duree)                 // cfg = ambiance.son d'un chapitre (ou l'ambiance entière)
//   son.setProximiteTrait(x)                 // 0..1, à chaque image (undefined = ignoré)
//   son.setVitesseCamera(v)                  // 0..1, facultatif (sinon estimée par le défilement)
//   son.jouer(nom, params)                   // effets ponctuels (5.4) ; jouer('vague', { densite }) pour Ε
//   son.niveaux()                            // 5 valeurs 0..1 pour les barres SON (tableau réutilisé)
//   son.preference()                         // true / false / null (localStorage 'pp3.son')
// Bus écouté : son:basculer, son:activer, son:couper, son:jouer, chapitre,
//              fiche:ouvrir, fiche:fermer, rembobiner. ('eclair' n'est plus écouté : pas de tonnerre en v3.)
// Bus émis   : son:etat { actif }.

// ---------------------------------------------------------------------------
// Constantes
// ---------------------------------------------------------------------------

const CLE_PREF = 'pp3.son';           // préfixe v3 (SPEC_V3 §5.4) : les clés de v2 ne sont jamais relues
const GAIN_MAITRE = 0.8;
const VOIX_MAX = 24;

// Accords du bourdonnement (5.3)
const ACCORDS = {
  Am: [55, 82.41],
  F:  [43.65, 65.41],
  Dm: [73.42, 110],
  E:  [41.2, 61.74],
  G:  [49, 73.42],
  A:  [110, 138.59, 164.81],
};

// Voicing du chœur (registre vocal) pour chaque accord
const VOIX_CHOEUR = {
  Am: [220, 261.63, 329.63],
  F:  [174.61, 220, 261.63],
  Dm: [146.83, 174.61, 220],
  E:  [164.81, 207.65, 246.94],
  G:  [196, 246.94, 293.66],
  A:  [220, 277.18, 329.63],
};

// Scintillements de la vague (Ε) : pentatonique de La mineur entre 2 et 6 kHz
const NOTES_SCINTILLE = [2093, 2349.3, 2637, 3136, 3520, 4186, 4698.6, 5274];

// Ambiances par défaut si le moteur ne fournit rien (SPEC_V3 §6.5). L'ordre des clés suit les index
// des chapitres (surChapitre retrouve l'id depuis l'index) : hub, code, depthblitz, video, design, contact.
const AMBIANCE_STUDIO = () => ({
  accord: 'A', pluie: 0, vent: 0, passeBas: 16000, reverb: 'exterieur', couches: { bulles: 0, sonar: 0, choeur: 0 },
});
const AMBIANCES = {
  hub:        AMBIANCE_STUDIO(),
  code:       AMBIANCE_STUDIO(),
  depthblitz: AMBIANCE_STUDIO(),
  video:      AMBIANCE_STUDIO(),
  design:     AMBIANCE_STUDIO(),
  contact:    AMBIANCE_STUDIO(),
};
const DEFAUT = { accord: 'Am', pluie: 0, vent: 0, passeBas: 18000, reverb: 'exterieur', couches: {} };

// Réponses impulsionnelles (5.2) : bruit stéréo décorrélé × exp(−t/τ), amorti dans les aigus
const IR_DEF = {
  exterieur:  { duree: 2.8, tau: 0.9, retour: 1.0,  aigu: 9000, predelai: 0.012 },
  cathedrale: { duree: 5.5, tau: 1.8, retour: 1.25, aigu: 7000, predelai: 0.03, premieres: true },
  eau:        { duree: 3.5, tau: 1.1, retour: 1.1,  aigu: 5000, predelai: 0.008, passeBas: 1200 },
};

// Compensations de niveau internes (les gains de la spec sont des gains de bus)
const NIV = { pluie: 1.0, vent: 6.0, drone: 1.0, crep: 1.0, choeur: 5.0, tonnerre: 0.9, scintille: 2.5 };

// Intervalle minimal entre deux déclenchements d'un même effet (s)
const INTERVALLE_MIN = {
  tonnerre: 1.0, whoosh: 0.35, tick: 0.04, clic: 0.05, gresillement: 0.45, cloche: 0.3,
  cran: 0.03, 'metal-fusion': 0.25, lame: 0.12, etincelles: 0.08, tissu: 0.09, sonar: 0.5,
  trempe: 1.5, 'choeur-note': 0.15, copie: 0.2, tonneau: 0.6, bulles: 0.15, enclume: 0.1,
  rembobinage: 2.0, bourdon: 0.2,
};

// Bandes des barres SON (Hz) et compensation de la pente spectrale de l'orage (dB)
const BANDES = [[40, 250], [250, 700], [700, 2000], [2000, 5000], [5000, 12000]];
const PENTE_BANDES = [0, 8, 15, 21, 27];

// ---------------------------------------------------------------------------
// État du module
// ---------------------------------------------------------------------------

const S = {
  ac: null,            // AudioContext
  n: null,             // nœuds persistants
  bus: null,
  qualite: 'haute',
  actif: false,        // son audible
  cfg: null,           // dernière ambiance demandée (normalisée)
  cfgBrut: null,       // la même, telle que reçue (pour compléter les champs absents)
  cfgT: -1e9,          // instant (performance.now) de la dernière ambiance()
  proxRecue: false,    // setProximiteTrait a-t-il déjà été appelé ?
  tissuChapitreT: -1e9, // dernier 'tissu' envoyé par le chapitre Ζ
  prochTissu: 0,       // prochain claquement automatique (repli), en ms
  accord: 'Am',
  couches: {},
  chapitreId: null,
  proximite: 0,
  proxT: 0,
  mouvementPointe: 0,
  vitesse: 0,          // vitesse caméra normalisée 0..1
  vitesseExt: -1,      // valeur fournie par setVitesseCamera
  vitesseExtT: -1e9,
  scrollY: null,
  scrollT: 0,
  boostDrone: 1,
  boostFin: 0,
  vagueDensite: 0,
  vagueT: -1e9,
  vagueAuto: 0,
  uVaguePrec: null,
  pluieNiveau: 1,
  dernier: {},         // dernier déclenchement par effet
  dernierBascule: -1e9,
  buffers: {},         // tampons pré-rendus
  ir: {},              // réponses impulsionnelles
  rev: {},             // convolvers en cache
  reverbActive: null,
  timerTick: 0,
  timerSuspend: 0,
  prochCrep: 0, prochGoutte: 0, prochBulle: 0, prochSonar: 0, prochScintille: 0,
  avertis: {},
  deblocageArme: false,
};

const voixActives = [];
const niveauxSortie = [0, 0, 0, 0, 0];
const niveauxMoy = [0, 0, 0, 0, 0];      // moyenne lente par bande (contraste des barres)
let donneesFFT = null;
let binsBandes = null;

// ---------------------------------------------------------------------------
// Petits utilitaires
// ---------------------------------------------------------------------------

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d);
const alea = (a, b) => a + Math.random() * (b - a);
const choisir = (tab) => tab[(Math.random() * tab.length) | 0];
const pause = () => new Promise((r) => setTimeout(r, 0));

function avertir(cle, e) {
  if (S.avertis[cle]) return;
  S.avertis[cle] = true;
  try { console.warn('[son] ' + cle, e); } catch (_) { /* rien */ }
}

// rng déterministe (mulberry32) pour les pré-rendus
function rng(graine) {
  let a = graine >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Bruit lisse (valeur interpolée) : renvoie un générateur pas à pas
function bruitLent(r, freqEch, hz) {
  const per = Math.max(1, Math.round(freqEch / Math.max(0.001, hz)));
  let a = r(), b = r(), i = 0;
  return function () {
    if (i >= per) { i = 0; a = b; b = r(); }
    const t = i++ / per;
    return a + (b - a) * t * t * (3 - 2 * t);
  };
}

// Laisse respirer le thread principal pendant les longues boucles
function horloge() { return { t: performance.now() }; }
async function ceder(h, budget = 6) {
  if (performance.now() - h.t > budget) { await pause(); h.t = performance.now(); }
}

function courbe(fn, n = 2048) {
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) c[i] = fn((i / (n - 1)) * 2 - 1);
  return c;
}
const courbeTanh = (k) => courbe((x) => Math.tanh(k * x) / Math.tanh(k));
// Écrêtage doux : linéaire jusqu'à 0,8 puis saturation douce
const courbeClip = () => courbe((x) => {
  const ax = Math.abs(x);
  return ax < 0.8 ? x : Math.sign(x) * (0.8 + 0.2 * Math.tanh((ax - 0.8) / 0.2));
});

// Biquad JS (RBJ) : sert aux réponses impulsionnelles et au repli sans OfflineAudioContext
function coefs(type, f, q, sr, gainDb) {
  const w = (2 * Math.PI * Math.min(f, sr * 0.45)) / sr;
  const cw = Math.cos(w), sw = Math.sin(w);
  const Q = Math.max(0.05, q);
  const al = sw / (2 * Q);
  const A = Math.pow(10, (gainDb || 0) / 40);
  let b0, b1, b2, a0, a1, a2;
  switch (type) {
    case 'highpass': b0 = (1 + cw) / 2; b1 = -(1 + cw); b2 = b0; a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al; break;
    case 'bandpass': b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al; break;
    case 'peaking':  b0 = 1 + al * A; b1 = -2 * cw; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * cw; a2 = 1 - al / A; break;
    default:         b0 = (1 - cw) / 2; b1 = 1 - cw; b2 = b0; a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al; break; // lowpass
  }
  return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
}
function filtrerJS(data, type, f, q, sr, gainDb) {
  const [b0, b1, b2, a1, a2] = coefs(type, f, q, sr, gainDb);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < data.length; i++) {
    const x = data[i];
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    data[i] = y;
  }
}
// Q au sens Web Audio → Q linéaire du biquad JS (lowpass/highpass : Q en dB)
function qLineaire(type, q) {
  if (type === 'lowpass' || type === 'highpass') return Math.pow(10, num(q, 0) / 20);
  return num(q, 1);
}

// Automation : fige la valeur courante puis enchaîne proprement
function tenir(p, t) {
  try {
    if (typeof p.cancelAndHoldAtTime === 'function') { p.cancelAndHoldAtTime(t); return; }
  } catch (_) { /* repli */ }
  const v = p.value;
  p.cancelScheduledValues(t);
  p.setValueAtTime(v, t);
}
function cible(p, v, tau) {
  const t = S.ac.currentTime;
  tenir(p, t);
  p.setTargetAtTime(v, t, Math.max(0.005, tau));
}
function rampe(p, v, duree) {
  const t = S.ac.currentTime;
  tenir(p, t);
  p.linearRampToValueAtTime(v, t + Math.max(0.005, duree));
}
// Enveloppe percussive : montée linéaire puis déclin exponentiel jusqu'au silence
function perc(p, t, crete, attaque, declin) {
  p.setValueAtTime(0, t);
  p.linearRampToValueAtTime(crete, t + attaque);
  p.exponentialRampToValueAtTime(0.0001, t + attaque + declin);
  p.setValueAtTime(0, t + attaque + declin + 0.002);
}

// ---------------------------------------------------------------------------
// Fabriques de nœuds (contexte temps réel)
// ---------------------------------------------------------------------------

function G(v = 1) { const g = S.ac.createGain(); g.gain.value = v; return g; }
function F(type, f, q, gainDb) {
  const b = S.ac.createBiquadFilter();
  b.type = type; b.frequency.value = f;
  if (q != null) b.Q.value = q;
  if (gainDb != null) b.gain.value = gainDb;
  return b;
}
function O(type, f) { const o = S.ac.createOscillator(); o.type = type; o.frequency.value = f; return o; }
function P(pan) {
  if (typeof S.ac.createStereoPanner !== 'function') return G(1);
  const p = S.ac.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); return p;
}
function chaine(...noeuds) { for (let i = 0; i < noeuds.length - 1; i++) noeuds[i].connect(noeuds[i + 1]); return noeuds[0]; }

// Source de bruit blanc (tampon partagé, décalage aléatoire)
function bruit(t, duree, rate = 1) {
  const s = S.ac.createBufferSource();
  s.buffer = S.buffers.bruit;
  s.loop = true;
  s.playbackRate.value = rate;
  s.start(t, Math.random() * 1.5);
  s.stop(t + duree + 0.02);
  return s;
}
function jouerTampon(buf, t, dest, gain = 1, rate = 1) {
  const s = S.ac.createBufferSource();
  s.buffer = buf;
  s.playbackRate.value = rate;
  if (gain !== 1) { const g = G(gain); s.connect(g); g.connect(dest); } else s.connect(dest);
  s.start(t);
  return s;
}

// Tampon généré en JS dans le contexte temps réel
function tampon(nc, duree, remplir) {
  const sr = S.ac.sampleRate;
  const L = Math.max(16, Math.round(duree * sr));
  const b = S.ac.createBuffer(nc, L, sr);
  const ch = [];
  for (let c = 0; c < nc; c++) ch.push(b.getChannelData(c));
  remplir(ch, L, sr);
  return b;
}
// Écrit un clic de bruit (déclin exponentiel) dans des canaux stéréo ou mono
function clicDans(ch, i0, len, amp, pan, brillant, r) {
  const gl = Math.cos(pan * Math.PI / 2), gr = Math.sin(pan * Math.PI / 2);
  const dk = Math.exp(-1 / Math.max(1, len * 0.3));
  let e = 1, prec = 0;
  const L = ch[0].length;
  for (let k = 0; k < len && i0 + k < L; k++) {
    const w = r() * 2 - 1;
    let v = brillant ? (w - prec) * 0.6 : w;
    prec = w;
    v *= amp * e * (k < 3 ? k / 3 : 1);
    e *= dk;
    if (ch.length > 1) { ch[0][i0 + k] += v * gl; ch[1][i0 + k] += v * gr; } else ch[0][i0 + k] += v;
  }
}

// ---------------------------------------------------------------------------
// Graphe principal (5.2)
// ---------------------------------------------------------------------------
// sources → busMonde → passeBas → postPB ─┬→ compresseur → maître → limiteur → écrêtage → analyseur → sortie
//           busClair (sans passe-bas) ──→ ┘└→ envoi 0,25 → convolvers (fondu) → retour → compresseur
//           busInterface (sec, net) ─────────→ compresseur

function construireGraphe() {
  const ac = S.ac;
  const N = (S.n = {});

  N.analyseur = ac.createAnalyser();
  N.analyseur.fftSize = 256;
  N.analyseur.smoothingTimeConstant = 0.55;
  N.analyseur.minDecibels = -100;
  N.analyseur.maxDecibels = -10;
  N.analyseur.connect(ac.destination);
  donneesFFT = new Float32Array(N.analyseur.frequencyBinCount);
  const hz = ac.sampleRate / N.analyseur.fftSize;
  const nb = donneesFFT.length;
  let prec = 0;                                  // bandes contiguës, sans recouvrement, sans le bin continu
  binsBandes = BANDES.map(([lo, hi]) => {
    const i0 = clamp(Math.max(prec + 1, Math.round(lo / hz)), 1, nb - 1);
    const i1 = clamp(Math.round(hi / hz), i0, nb - 1);
    prec = i1;
    return [i0, i1];
  });

  // Écrêtage doux de sécurité (jamais de craquement numérique)
  N.clip = ac.createWaveShaper();
  N.clip.curve = courbeClip();
  N.clip.oversample = '2x';
  N.clip.connect(N.analyseur);

  // Limiteur de sécurité après le maître
  N.limiteur = ac.createDynamicsCompressor();
  N.limiteur.threshold.value = -2; N.limiteur.knee.value = 0; N.limiteur.ratio.value = 20;
  N.limiteur.attack.value = 0.001; N.limiteur.release.value = 0.12;
  N.limiteur.connect(N.clip);

  N.maitre = G(0);
  N.maitre.connect(N.limiteur);

  N.comp = ac.createDynamicsCompressor();
  N.comp.threshold.value = -18; N.comp.knee.value = 10; N.comp.ratio.value = 4;
  N.comp.attack.value = 0.01; N.comp.release.value = 0.25;
  N.comp.connect(N.maitre);

  N.postPB = G(1);
  N.postPB.connect(N.comp);
  N.envoi = G(0.25);
  N.postPB.connect(N.envoi);
  N.retour = G(1);
  N.retour.connect(N.comp);

  N.passeBas = F('lowpass', 18000, -3);
  N.passeBas.connect(N.postPB);

  N.busMonde = G(1);        // monde : passe par le passe-bas
  N.busMonde.connect(N.passeBas);
  N.busClair = G(1);        // monde « proche » (bulles, sonar, trempe) : pas de passe-bas
  N.busClair.connect(N.postPB);
  N.busInterface = G(1);    // interface : sec et net, même sous l'eau
  N.busInterface.connect(N.comp);
  N.busAmbiance = G(1);     // pluie + vent (baissés pendant un tonnerre proche)
  N.busAmbiance.connect(N.busMonde);

  // Petits tampons d'effets, générés une fois (quelques millisecondes)
  genererTamponsCourts();
  // Réverbération extérieure tout de suite, les autres pendant le pré-rendu
  choisirReverb('exterieur', 0.02);
}

function genererTamponsCourts() {
  const B = S.buffers;
  const r = rng(7331);
  // bruit blanc stéréo de 2 s
  B.bruit = tampon(2, 2, (ch, L) => {
    for (let c = 0; c < 2; c++) for (let i = 0; i < L; i++) ch[c][i] = r() * 2 - 1;
  });
  // clics du crépitement (stéréo, pan intégré)
  B.clics = [];
  for (let k = 0; k < 8; k++) {
    B.clics.push(tampon(2, 0.006, (ch, L, sr) => {
      clicDans(ch, 0, Math.round(sr * (0.0008 + 0.003 * r())), 0.4 + 0.6 * r(), 0.15 + 0.7 * r(), true, r);
    }));
  }
  // gouttes proches : « plic » résonant + éclaboussure
  B.gouttes = [];
  for (let k = 0; k < 8; k++) {
    B.gouttes.push(tampon(2, 0.07, (ch, L, sr) => {
      const pan = 0.1 + 0.8 * r();
      const gl = Math.cos(pan * Math.PI / 2), gr = Math.sin(pan * Math.PI / 2);
      const f0 = 1500 + 2600 * r(), tau = sr * (0.004 + 0.01 * r());
      let ph = 0, e = 1;
      const dk = Math.exp(-1 / tau);
      const a = 0.25 + 0.35 * r();
      for (let i = 0; i < L; i++) {
        const f = f0 * (1 + 0.45 * (i / L));
        ph += (2 * Math.PI * f) / sr;
        const v = Math.sin(ph) * e * a * (i < 8 ? i / 8 : 1);
        e *= dk;
        ch[0][i] += v * gl; ch[1][i] += v * gr;
      }
      clicDans(ch, 0, Math.round(sr * (0.002 + 0.004 * r())), 0.35 + 0.3 * r(), pan, true, r);
    }));
  }
  // étincelles : 12 clics aigus sur 300 ms
  B.etincelles = [];
  for (let k = 0; k < 4; k++) {
    B.etincelles.push(tampon(2, 0.32, (ch, L, sr) => {
      for (let j = 0; j < 12; j++) {
        const t = Math.pow(r(), 1.3) * 0.29;
        clicDans(ch, Math.round(t * sr), Math.round(sr * (0.0006 + 0.0016 * r())),
          (0.35 + 0.65 * r()) * (1 - t * 1.8), r(), true, r);
      }
    }));
  }
  // grésillement : 120 ms de bruit crépitant
  B.gresillements = [];
  for (let k = 0; k < 3; k++) {
    B.gresillements.push(tampon(1, 0.13, (ch, L, sr) => {
      const att = Math.round(0.002 * sr);
      for (let i = 0; i < L; i++) {
        const t = i / L;
        const env = (i < att ? i / att : 1) * Math.pow(1 - t, 1.6);
        const pic = r() < 0.02 ? 2.5 : 1;
        ch[0][i] = (r() * 2 - 1) * env * 0.6 * pic;
      }
    }));
  }
  // copie : crépitement électrique de 200 ms
  B.copies = [];
  for (let k = 0; k < 2; k++) {
    B.copies.push(tampon(2, 0.21, (ch, L, sr) => {
      for (let j = 0; j < 34; j++) {
        const t = r() * 0.19;
        clicDans(ch, Math.round(t * sr), Math.round(sr * (0.0004 + 0.002 * r())), 0.3 + 0.7 * r(), 0.3 + 0.4 * r(), true, r);
      }
      // bourdonnement électrique sous-jacent (≈ 110 Hz, riche en harmoniques)
      for (let i = 0; i < L; i++) {
        const t = i / sr;
        const env = Math.min(1, t / 0.01) * Math.pow(1 - i / L, 1.2);
        const v = Math.sign(Math.sin(2 * Math.PI * 110 * t)) * 0.08 * env * (0.6 + 0.4 * r());
        ch[0][i] += v; ch[1][i] += v;
      }
    }));
  }
  // cran : clic mécanique très court
  B.cran = tampon(1, 0.004, (ch, L, sr) => {
    clicDans(ch, 0, Math.round(sr * 0.0015), 0.9, 0.5, false, r);
  });
}

// ---------------------------------------------------------------------------
// Réverbérations : réponses impulsionnelles générées et fondu entre convolvers
// ---------------------------------------------------------------------------

function genererIR(nom) {
  const d = IR_DEF[nom] || IR_DEF.exterieur;
  const sr = S.ac.sampleRate;
  const L = Math.round(d.duree * sr);
  const buf = S.ac.createBuffer(2, L, sr);
  const r = rng(nom.length * 977 + 13);
  const pre = Math.round((d.predelai || 0) * sr);
  const decroit = Math.exp(-1 / (d.tau * sr));
  for (let c = 0; c < 2; c++) {
    const data = buf.getChannelData(c);
    let env = 1, y = 0, a = 0;
    for (let i = 0; i < L; i++) {
      if (i < pre) { data[i] = 0; continue; }
      // amortissement des aigus au fil du temps (la queue s'assombrit)
      if (((i - pre) & 63) === 0) {
        const t = (i - pre) / sr;
        const fc = Math.max(700, d.aigu * Math.exp(-t / (d.tau * 1.4)));
        a = 1 - Math.exp((-2 * Math.PI * fc) / sr);
      }
      const w = r() * 2 - 1;
      y += a * (w - y);
      const montee = Math.min(1, (i - pre) / (0.004 * sr));
      data[i] = y * env * montee;
      env *= decroit;
    }
    // premières réflexions (cathédrale)
    if (d.premieres) {
      for (let k = 0; k < 14; k++) {
        const t = 0.012 + r() * 0.09;
        const idx = pre + Math.round(t * sr);
        if (idx < L) data[idx] += (r() < 0.5 ? -1 : 1) * (0.9 - t * 5) * 0.8;
      }
    }
    if (d.passeBas) {
      filtrerJS(data, 'lowpass', d.passeBas, 0.707, sr);
      filtrerJS(data, 'lowpass', d.passeBas * 1.4, 0.707, sr);
    }
  }
  return buf;
}

function choisirReverb(nom, fondu = 1.2) {
  if (!S.ac || !S.n) return;
  if (!IR_DEF[nom]) nom = 'exterieur';
  if (S.reverbActive === nom) return;
  const N = S.n;
  let r = S.rev[nom];
  try {
    if (!r) {
      if (!S.ir[nom]) S.ir[nom] = genererIR(nom);
      const conv = S.ac.createConvolver();
      conv.normalize = true;
      conv.buffer = S.ir[nom];
      const g = G(0);
      conv.connect(g);
      g.connect(N.retour);
      r = S.rev[nom] = { conv, gain: g, branche: false, timer: 0 };
    }
    clearTimeout(r.timer);
    if (!r.branche) { N.envoi.connect(r.conv); r.branche = true; }
    rampe(r.gain.gain, IR_DEF[nom].retour, fondu);
  } catch (e) { avertir('reverb ' + nom, e); return; }
  // fondu de sortie des autres, puis débranchement (économise le CPU)
  for (const autre of Object.keys(S.rev)) {
    if (autre === nom) continue;
    const ro = S.rev[autre];
    if (!ro.branche) continue;
    rampe(ro.gain.gain, 0, fondu);
    clearTimeout(ro.timer);
    ro.timer = setTimeout(() => {
      if (S.reverbActive !== autre && ro.branche) {
        try { N.envoi.disconnect(ro.conv); } catch (_) { /* déjà débranché */ }
        ro.branche = false;
      }
    }, (fondu + 0.4) * 1000);
  }
  S.reverbActive = nom;
}

// ---------------------------------------------------------------------------
// Pré-rendu (5.1) : OfflineAudioContext, pendant l'intro
// Le grain brut est synthétisé en JS (par tranches, sans bloquer l'image),
// le filtrage et le mixage passent par un OfflineAudioContext (hors du thread principal).
// ---------------------------------------------------------------------------

async function rendreHorsLigne(nc, longueur, sr, construire) {
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!OAC) throw new Error('OfflineAudioContext indisponible');
  const off = new OAC(nc, longueur, sr);
  construire(off);
  return await new Promise((ok, ko) => {
    off.oncomplete = (e) => ok(e.renderedBuffer);
    try {
      const p = off.startRendering();
      if (p && typeof p.then === 'function') p.then(ok, ko);
    } catch (e) { ko(e); }
  });
}

// Filtre des canaux bruts : chaîne = [{ type, f, Q, g }] (sémantique Web Audio)
// options.sortie(off, dernier) construit la fin du graphe ; options.automatiser(off, filtres)
async function traiter(bruts, sr, chaineF, options = {}) {
  const nc = bruts.length, L = bruts[0].length;
  try {
    const rendu = await rendreHorsLigne(nc, L, sr, (off) => {
      const buf = off.createBuffer(nc, L, sr);
      for (let c = 0; c < nc; c++) buf.getChannelData(c).set(bruts[c]);
      const s = off.createBufferSource();
      s.buffer = buf;
      let dernier = s;
      const filtres = [];
      for (const d of chaineF) {
        const b = off.createBiquadFilter();
        b.type = d.type; b.frequency.value = d.f;
        if (d.Q != null) b.Q.value = d.Q;
        if (d.g != null) b.gain.value = d.g;
        dernier.connect(b); dernier = b; filtres.push(b);
      }
      if (options.automatiser) options.automatiser(off, filtres);
      if (options.sortie) options.sortie(off, dernier);
      else dernier.connect(off.destination);
      s.start(0);
    });
    const out = [];
    for (let c = 0; c < nc; c++) out.push(rendu.getChannelData(c));
    return out;
  } catch (e) {
    // Repli : biquads JS statiques
    avertir('rendu hors ligne indisponible, repli JS', e);
    const h = horloge();
    for (const d of chaineF) {
      const type = d.type === 'lowshelf' ? 'peaking' : d.type;
      const q = d.type === 'lowshelf' ? 0.7 : qLineaire(d.type, d.Q);
      for (let c = 0; c < nc; c++) { filtrerJS(bruts[c], type, d.f, q, sr, d.g); await ceder(h); }
    }
    if (options.repli) options.repli(bruts);
    return bruts;
  }
}

// Boucle sans couture : la fin (longueur `fondu`) est repliée sur le début (fondu à puissance constante)
function boucler(chans, sr, duree, fondu) {
  const L = Math.round(duree * sr), Fn = Math.round(fondu * sr);
  return chans.map((src) => {
    const out = new Float32Array(L);
    out.set(src.subarray(0, L));
    for (let i = 0; i < Fn && L + i < src.length; i++) {
      const a = (i / Fn) * Math.PI / 2;
      out[i] = src[i] * Math.sin(a) + src[L + i] * Math.cos(a);
    }
    return out;
  });
}
function mesurer(chans) {
  let s = 0, n = 0, pic = 0;
  for (const d of chans) for (let i = 0; i < d.length; i++) { const v = d[i]; s += v * v; n++; const a = v < 0 ? -v : v; if (a > pic) pic = a; }
  return { rms: Math.sqrt(s / Math.max(1, n)), pic };
}
// Normalise au RMS visé, sans dépasser la crête
function normaliser(chans, rmsVise, crete = 0.97) {
  const m = mesurer(chans);
  if (m.pic < 1e-9) return chans;
  let g = rmsVise ? rmsVise / Math.max(1e-9, m.rms) : crete / m.pic;
  if (m.pic * g > crete) g = crete / m.pic;
  for (const d of chans) for (let i = 0; i < d.length; i++) d[i] *= g;
  return chans;
}
function versTampon(chans, sr) {
  const b = S.ac.createBuffer(chans.length, chans[0].length, sr);
  for (let c = 0; c < chans.length; c++) b.getChannelData(c).set(chans[c]);
  return b;
}

// --- Pluie lointaine : bruit brun stéréo, passe-bas 1,2 kHz -----------------
async function rendrePluieLoin(sr, graine) {
  const r = rng(graine), h = horloge();
  const L = Math.round(8.5 * sr);
  const g = new Float32Array(L), d = new Float32Array(L);
  let bs = 0, bl = 0, br = 0;
  const lent = bruitLent(r, sr, 0.35), lent2 = bruitLent(r, sr, 1.3);
  for (let i = 0; i < L; i++) {
    bs = (bs + 0.02 * (r() * 2 - 1)) / 1.02;
    bl = (bl + 0.02 * (r() * 2 - 1)) / 1.02;
    br = (br + 0.02 * (r() * 2 - 1)) / 1.02;
    const mod = 0.82 + 0.22 * lent() + 0.08 * lent2();
    g[i] = (bs * 0.45 + bl * 0.9) * 3.5 * mod;
    d[i] = (bs * 0.45 + br * 0.9) * 3.5 * mod;
    if ((i & 16383) === 0) await ceder(h);
  }
  const out = await traiter([g, d], sr, [
    { type: 'highpass', f: 45, Q: -3 },
    { type: 'peaking', f: 380, Q: 0.8, g: 2 },
    { type: 'lowpass', f: 1200, Q: -3 },
  ]);
  return normaliser(boucler(out, sr, 8, 0.5), 0.3, 4);      // tampon flottant : la crête peut dépasser 1
}

// --- Pluie proche : gouttes granulaires rendues hors ligne, passe-bande 2-7 kHz
async function rendrePluieProche(sr, graine, densite) {
  const r = rng(graine), h = horloge();
  const L = Math.round(8.5 * sr);
  const g = new Float32Array(L), d = new Float32Array(L);
  // nappe de ruissellement
  const lent = bruitLent(r, sr, 0.6);
  for (let i = 0; i < L; i++) {
    const m = 0.05 * (0.7 + 0.6 * lent());
    g[i] = (r() * 2 - 1) * m;
    d[i] = (r() * 2 - 1) * m;
    if ((i & 32767) === 0) await ceder(h);
  }
  // grains : beaucoup de « tics » doux, quelques « plics » résonants
  const nb = Math.round(densite * 8.5);
  for (let n = 0; n < nb; n++) {
    const i0 = (r() * L) | 0;
    const amp = 0.05 + 0.95 * Math.pow(r(), 3);
    const th = r() * Math.PI / 2;
    const gl = Math.cos(th), gr = Math.sin(th);
    if (r() < 0.86) {
      const len = Math.round(sr * (0.002 + 0.006 * r()));
      const dk = Math.exp(-1 / (sr * (0.0006 + 0.0022 * r())));
      let e = amp;
      for (let k = 0; k < len && i0 + k < L; k++) {
        const v = (r() * 2 - 1) * e;
        e *= dk;
        g[i0 + k] += v * gl; d[i0 + k] += v * gr;
      }
    } else {
      const f0 = 1400 + 3200 * r();
      const tau = sr * (0.003 + 0.008 * r());
      const len = Math.min(Math.round(tau * 5), L - i0);
      const dk = Math.exp(-1 / tau);
      let e = amp * 0.5, ph = 0;
      for (let k = 0; k < len; k++) {
        ph += (2 * Math.PI * f0 * (1 + 0.5 * k / len)) / sr;
        const v = Math.sin(ph) * e;
        e *= dk;
        g[i0 + k] += v * gl; d[i0 + k] += v * gr;
      }
    }
    if ((n & 511) === 0) await ceder(h);
  }
  const out = await traiter([g, d], sr, [
    { type: 'highpass', f: 2000, Q: -1 },
    { type: 'peaking', f: 3800, Q: 1, g: 2 },
    { type: 'lowpass', f: 7000, Q: -1 },
  ]);
  return normaliser(boucler(out, sr, 8, 0.5), 0.22, 4);     // gouttes très piquées : on vise le RMS
}

// --- Vent : boucle de bruit rose (filtrée en direct) -------------------------
async function rendreVent(sr, graine) {
  const r = rng(graine), h = horloge();
  const L = Math.round(8.5 * sr);
  const m = new Float32Array(L);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < L; i++) {
    const w = r() * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.969 * b2 + w * 0.153852;    b3 = 0.8665 * b3 + w * 0.3104856;
    b4 = 0.55 * b4 + w * 0.5329522;    b5 = -0.7616 * b5 - w * 0.016898;
    m[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
    b6 = w * 0.115926;
    if ((i & 32767) === 0) await ceder(h);
  }
  const out = await traiter([m], sr, [{ type: 'highpass', f: 35, Q: -3 }]);
  return normaliser(boucler(out, sr, 8, 0.5), 0.25, 4);
}

// --- Tonnerre : grondement roulant (6 s) -------------------------------------
async function rendreGrondement(sr, graine) {
  const r = rng(graine), h = horloge();
  const duree = 6;
  const L = Math.round(duree * sr);
  const g = new Float32Array(L), d = new Float32Array(L);
  // rouleaux : salves qui se chevauchent et traversent le champ stéréo
  const rouleaux = [{ t: 0.02 * r(), att: 0.02 + 0.05 * r(), tau: 0.5 + 0.6 * r(), a: 1, pan: r() * 1.2 - 0.6 }];
  const n = 4 + ((r() * 4) | 0);
  for (let k = 0; k < n; k++) {
    const t = 0.15 + 3.0 * Math.pow(r(), 1.4);
    rouleaux.push({ t, att: 0.05 + 0.3 * r(), tau: 0.35 + 1.05 * r(), a: (0.25 + 0.7 * r()) * Math.max(0.2, 1 - t / 4), pan: r() * 2 - 1 });
  }
  for (const ro of rouleaux) {
    const th = (ro.pan + 1) * Math.PI / 4;
    ro.gl = Math.cos(th) * 1.2; ro.gr = Math.sin(th) * 1.2;
  }
  // enveloppe calculée au pas de contrôle (32 échantillons), puis interpolée
  const pas = 32, nc = Math.ceil(L / pas) + 2;
  const eL = new Float32Array(nc), eR = new Float32Array(nc);
  const flutter = bruitLent(r, sr / pas, 12);
  for (let k = 0; k < nc; k++) {
    const t = (k * pas) / sr;
    let sl = 0, sd = 0;
    for (const ro of rouleaux) {
      const x = t - ro.t;
      if (x < 0) continue;
      const e = (x < ro.att ? (x / ro.att) * (x / ro.att) : Math.exp(-(x - ro.att) / ro.tau)) * ro.a;
      sl += e * ro.gl; sd += e * ro.gr;
    }
    const fl = 1 - Math.max(0, 0.5 - t * 0.12) * (1 - flutter());   // claquements dans la première partie
    const fin = Math.min(1, (duree - t) / 0.4);
    eL[k] = sl * fl * fin; eR[k] = sd * fl * fin;
  }
  let bl = 0, br = 0;
  for (let i = 0; i < L; i++) {
    const k = i / pas, k0 = k | 0, f = k - k0;
    const el = eL[k0] + (eL[k0 + 1] - eL[k0]) * f;
    const er = eR[k0] + (eR[k0 + 1] - eR[k0]) * f;
    const ws = r() * 2 - 1;
    const wl = ws * 0.5 + (r() * 2 - 1) * 0.85;
    const wr = ws * 0.5 + (r() * 2 - 1) * 0.85;
    bl = (bl + 0.03 * wl) / 1.03; br = (br + 0.03 * wr) / 1.03;
    g[i] = (wl * 0.5 + bl * 3.6) * el;
    d[i] = (wr * 0.5 + br * 3.6) * er;
    if ((i & 16383) === 0) await ceder(h);
  }
  // coups sourds : glissando grave sur le premier rouleau et un rouleau tardif
  const booms = [{ t: rouleaux[0].t + 0.02, f0: 58, f1: 33, a: 0.16 }];
  if (rouleaux.length > 2) booms.push({ t: rouleaux[2].t, f0: 50, f1: 31, a: 0.09 });
  const out = await traiter([g, d], sr, [
    { type: 'highpass', f: 22, Q: -3 },
    { type: 'lowpass', f: 1600, Q: -2 },
    { type: 'lowpass', f: 1600, Q: -3 },
    { type: 'lowshelf', f: 90, g: 5 },
  ], {
    automatiser(off, filtres) {
      for (const b of [filtres[1], filtres[2]]) {
        b.frequency.setValueAtTime(1600 + 600 * r(), 0);
        b.frequency.exponentialRampToValueAtTime(380 + 120 * r(), 1.0);
        b.frequency.exponentialRampToValueAtTime(140, duree - 0.5);
      }
    },
    sortie(off, dernier) {
      const pre = off.createGain(); pre.gain.value = 1.6;
      dernier.connect(pre);
      for (const b of booms) {
        const o = off.createOscillator();
        o.frequency.setValueAtTime(b.f0, b.t);
        o.frequency.exponentialRampToValueAtTime(b.f1, b.t + 1.4);
        const gb = off.createGain();
        gb.gain.setValueAtTime(0, 0);
        gb.gain.setValueAtTime(0, b.t);
        gb.gain.linearRampToValueAtTime(b.a, b.t + 0.03);
        gb.gain.exponentialRampToValueAtTime(0.0001, b.t + 2.2);
        o.connect(gb); gb.connect(pre);
        o.start(b.t); o.stop(b.t + 2.3);
      }
      const sh = off.createWaveShaper();
      sh.curve = courbeTanh(1.8);
      pre.connect(sh); sh.connect(off.destination);
    },
    repli(ch) { for (const c of ch) for (let i = 0; i < c.length; i++) c[i] = Math.tanh(c[i] * 1.6); },
  });
  return normaliser(out, 0, 0.92);
}

// --- Tonnerre : déchirure (crépitement de l'arc, 1,6 s) ----------------------
async function rendreDechirure(sr, graine) {
  const r = rng(graine);
  const L = Math.round(1.6 * sr);
  const ch = [new Float32Array(L), new Float32Array(L)];
  const n = 70 + ((r() * 80) | 0);
  for (let k = 0; k < n; k++) {
    const t = 0.004 + 0.55 * Math.pow(r(), 1.7) + (r() < 0.15 ? r() * 0.6 : 0);
    const amp = (0.25 + 0.75 * r()) * Math.exp(-t / 0.4);
    clicDans(ch, Math.round(t * sr), Math.round(sr * (0.0003 + 0.0025 * r())), amp, 0.5 + (r() - 0.5) * 0.9, false, r);
  }
  const fl = bruitLent(r, sr, 40);
  const att = 0.004 * sr;
  for (let i = 0; i < L; i++) {
    const t = i / sr;
    const e = (i < att ? i / att : Math.exp(-(t - 0.004) / 0.22)) * (0.4 + 0.6 * fl()) * 0.3;
    const ws = r() * 2 - 1;
    ch[0][i] += (ws * 0.7 + (r() * 2 - 1) * 0.3) * e;
    ch[1][i] += (ws * 0.7 + (r() * 2 - 1) * 0.3) * e;
  }
  const out = await traiter(ch, sr, [
    { type: 'highpass', f: 700, Q: -3 },
    { type: 'peaking', f: 2400, Q: 0.9, g: 4 },
    { type: 'lowpass', f: 9000, Q: -3 },
  ]);
  return normaliser(out, 0, 0.9);
}

// Orchestration : chaque couche démarre dès que son tampon est prêt
async function prerendre() {
  if (S.prerenduLance) return;
  S.prerenduLance = true;
  const basse = S.qualite === 'basse';
  const srH = Math.min(48000, S.ac.sampleRate);
  const srB = 22050;
  const B = S.buffers;
  const etape = async (nom, fn) => {
    try { await fn(); } catch (e) { avertir('pré-rendu ' + nom, e); }
    await pause();
  };
  await etape('pluie lointaine', async () => {
    B.pluieLoin = versTampon(await rendrePluieLoin(srB, 101), srB);
    demarrerBoucle('pluieLoin');
  });
  await etape('pluie proche', async () => {
    B.pluieProche = versTampon(await rendrePluieProche(basse ? Math.min(srH, 32000) : srH, 202, basse ? 650 : 1100), basse ? Math.min(srH, 32000) : srH);
    demarrerBoucle('pluieProche');
  });
  await etape('vent', async () => {
    B.vent = versTampon(await rendreVent(srB, 303), srB);
    demarrerBoucle('vent');
  });
  const tonnerres = [], dechirures = [];
  for (let v = 0; v < 4; v++) {
    await etape('tonnerre ' + v, async () => {
      tonnerres.push(versTampon(await rendreGrondement(srB, 404 + v * 17), srB));
      dechirures.push(versTampon(await rendreDechirure(srH, 505 + v * 23), srH));
      B.tonnerres = tonnerres.slice();
      B.dechirures = dechirures.slice();
    });
  }
  // réverbérations restantes (générées à l'avance pour éviter un à-coup au raccord)
  await etape('reverb eau', async () => { if (!S.ir.eau) S.ir.eau = genererIR('eau'); });
  await etape('reverb cathedrale', async () => { if (!S.ir.cathedrale) S.ir.cathedrale = genererIR('cathedrale'); });
  S.prerenduFini = true;
}

// ---------------------------------------------------------------------------
// Couches d'ambiance (5.3)
// ---------------------------------------------------------------------------

function construireCouches() {
  const ac = S.ac, N = S.n;

  // Pluie : deux couches pré-rendues + gouttes proches en direct
  N.pluie = G(0);
  N.pluieFiltre = F('lowpass', 20000, -3);       // assourdie quand on est sous la voûte
  chaine(N.pluie, N.pluieFiltre, N.busAmbiance);
  N.pluieLoinG = G(0); N.pluieLoinG.connect(N.pluie);
  N.pluieProcheG = G(0); N.pluieProcheG.connect(N.pluie);
  N.pluieGouttes = G(0.55); N.pluieGouttes.connect(N.pluie);

  // Vent : deux lectures décorrélées dans des passe-bandes balayés (Q 1,5), plus un sifflement
  N.vent = G(0);
  N.ventVitesse = G(0.6);                         // 0,6 + 0,4 × vitesse caméra
  N.ventRafale = G(0.8);                          // rafales lentes
  chaine(N.ventRafale, N.ventVitesse, N.vent, N.busAmbiance);
  const lfoRafale = O('sine', 0.045), lfoRafaleG = G(0.2);
  chaine(lfoRafale, lfoRafaleG); lfoRafaleG.connect(N.ventRafale.gain);
  lfoRafale.start();
  N.ventFiltres = [];
  const reglages = [
    { lfo: 0.07, lfo2: 0.023, pan: -0.55, q: 1.5, base: 465, prof: 285, prof2: 70, g: 1 },
    { lfo: 0.059, lfo2: 0.031, pan: 0.55, q: 1.5, base: 465, prof: 285, prof2: 70, g: 1 },
    { lfo: 0.11, lfo2: 0.041, pan: 0.15, q: 9, base: 1050, prof: 320, prof2: 120, g: 0.22 },  // sifflement
  ];
  for (const rg of reglages) {
    const bp = F('bandpass', rg.base, rg.q);
    const pn = P(rg.pan);
    const gg = G(rg.g);
    chaine(bp, gg, pn, N.ventRafale);
    const l1 = O('sine', rg.lfo), l1g = G(rg.prof);
    const l2 = O('sine', rg.lfo2), l2g = G(rg.prof2);
    chaine(l1, l1g); l1g.connect(bp.frequency);
    chaine(l2, l2g); l2g.connect(bp.frequency);
    l1.start(); l2.start();
    N.ventFiltres.push(bp);
  }

  // Bourdonnement de la foudre d'or : la signature sonore
  N.drone = G(0);
  N.droneLP = F('lowpass', 420, 0);
  N.droneShaper = ac.createWaveShaper();
  N.droneShaper.curve = courbeTanh(1.4);         // harmoniques douces : audible sur haut-parleurs de portable
  N.droneTrem = G(0.88);
  N.droneSomme = G(0.62);
  chaine(N.droneSomme, N.droneTrem, N.droneShaper, N.droneLP, N.drone, N.busMonde);
  const lfoTrem = O('sine', 0.13), lfoTremG = G(0.12);
  chaine(lfoTrem, lfoTremG); lfoTremG.connect(N.droneTrem.gain);
  lfoTrem.start();
  const ac0 = ACCORDS[S.accord] || ACCORDS.Am;
  const voixDrone = (type, f, g, detune) => {
    const o = O(type, f); if (detune) o.detune.value = detune;
    const gg = G(g); chaine(o, gg, N.droneSomme); o.start();
    return { o, g: gg };
  };
  N.droneVoix = {
    fond: voixDrone('sine', ac0[0], 0.5, 0),
    fondBis: voixDrone('sine', ac0[0], 0.18, -3),          // léger chorus sur la fondamentale
    quinte: voixDrone('sine', ac0[1], 0.34, 0),
    tierce: voixDrone('sine', ac0[2] || ac0[1], ac0[2] ? 0.26 : 0, 0),   // Ω seulement (La majeur)
    octave: voixDrone('triangle', ac0[0] * 2, 0.2, 4),     // octave désaccordée de +4 cents
  };

  // Crépitement de la pointe : clics filtrés 2-5 kHz
  N.crep = G(0);
  N.crepBP = F('bandpass', 3200, 0.9);
  chaine(N.crepBP, N.crep, N.busMonde);

  // Δ : bulles et sonar (bus clair : nets malgré le passe-bas à 650 Hz)
  N.bulles = G(0); N.bulles.connect(N.busClair);
  N.sonar = G(0);
  N.sonarDelai = ac.createDelay(1.0); N.sonarDelai.delayTime.value = 0.45;
  N.sonarFb = G(0.36);
  N.sonarFbLP = F('lowpass', 2500, -3);
  N.sonarEcho = G(0.55);
  N.sonar.connect(N.busClair);
  N.sonar.connect(N.sonarDelai);
  chaine(N.sonarDelai, N.sonarFbLP, N.sonarFb, N.sonarDelai);
  chaine(N.sonarDelai, N.sonarEcho, N.busClair);

  // Ε : scintillements de la vague
  N.scintille = G(1); N.scintille.connect(N.busMonde);
}

// Lance une boucle pré-rendue dès que son tampon existe (fondu d'entrée de 1,5 s)
function demarrerBoucle(nom) {
  if (!S.ac || !S.n) return;
  const N = S.n, B = S.buffers, t = S.ac.currentTime + 0.05;
  const lire = (buf, dest, offset, rate) => {
    const s = S.ac.createBufferSource();
    s.buffer = buf; s.loop = true; s.playbackRate.value = rate;
    s.connect(dest);
    s.start(t, offset % buf.duration);
    return s;
  };
  try {
    if (nom === 'pluieLoin' && B.pluieLoin) {
      lire(B.pluieLoin, N.pluieLoinG, 0, 1);
      N.pluieLoinG.gain.setValueAtTime(0, t);
      N.pluieLoinG.gain.linearRampToValueAtTime(0.62, t + 1.5);
    } else if (nom === 'pluieProche' && B.pluieProche) {
      lire(B.pluieProche, N.pluieProcheG, 0, 1);
      if (S.qualite !== 'basse') {
        // seconde lecture décalée, canaux inversés : la répétition de 8 s disparaît
        const sp = S.ac.createChannelSplitter(2), mg = S.ac.createChannelMerger(2);
        const s2 = lire(B.pluieProche, sp, B.pluieProche.duration * 0.5, 0.985);
        sp.connect(mg, 0, 1); sp.connect(mg, 1, 0);
        mg.connect(N.pluieProcheG);
        void s2;
      }
      N.pluieProcheG.gain.setValueAtTime(0, t);
      N.pluieProcheG.gain.linearRampToValueAtTime(S.qualite !== 'basse' ? 0.38 : 0.5, t + 1.5);
    } else if (nom === 'vent' && B.vent) {
      const offsets = [0, 3.7, 1.9];
      N.ventFiltres.forEach((bp, k) => lire(B.vent, bp, offsets[k] || 0, 1));
      N.ventRafale.gain.setValueAtTime(0, t);
      N.ventRafale.gain.linearRampToValueAtTime(0.8, t + 2);
    }
  } catch (e) { avertir('boucle ' + nom, e); }
}

// Glissement vers un nouvel accord en 1,5 s
function changerAccord(nom, immediat) {
  if (!ACCORDS[nom]) nom = 'Am';
  const changement = nom !== S.accord;
  S.accord = nom;
  if (!S.ac || !S.n || !S.n.droneVoix) return;
  const f = ACCORDS[nom];
  const V = S.n.droneVoix;
  const tau = immediat ? 0.01 : 0.4;
  cible(V.fond.o.frequency, f[0], tau);
  cible(V.fondBis.o.frequency, f[0], tau);
  cible(V.quinte.o.frequency, f[1], tau);
  cible(V.octave.o.frequency, f[0] * 2, tau);
  if (f[2]) { cible(V.tierce.o.frequency, f[2], tau); cible(V.tierce.g.gain, 0.26, tau); }
  else { cible(V.tierce.g.gain, 0, tau); cible(V.tierce.o.frequency, f[1], tau); }
  // Ω (La majeur, plus aigu) : on ouvre un peu le filtre pour garder la chaleur
  cible(S.n.droneLP.frequency, nom === 'A' ? 620 : 420, immediat ? 0.01 : 0.6);
  if (S.n.choeurVoix && (changement || immediat)) {
    const v = VOIX_CHOEUR[nom];
    S.n.choeurVoix.forEach((paire, i) => paire.forEach((o) => cible(o.frequency, v[i], tau)));
  }
}

// Nappe de chœur (Ε), construite à la première demande
function construireChoeur() {
  const N = S.n;
  if (N.choeur) return;
  N.choeur = G(0);
  N.choeur.connect(N.busMonde);
  N.choeurSomme = G(0.33);
  const formants = [[700, 9, 1], [1220, 10, 0.5], [2600, 12, 0.18]];   // voyelle « a »
  for (const [f, q, g] of formants) {
    const bp = F('bandpass', f, q), gg = G(g);
    chaine(N.choeurSomme, bp, gg, N.choeur);
  }
  const vib = O('sine', 4.8), vibG = G(9);        // vibrato en cents
  vib.connect(vibG); vib.start();
  const notes = VOIX_CHOEUR[S.accord] || VOIX_CHOEUR.Am;
  N.choeurVoix = notes.map((f, i) => {
    const vg = G(0.7);
    vg.connect(N.choeurSomme);
    const respire = O('sine', 0.07 + i * 0.021), respireG = G(0.3);
    respire.connect(respireG); respireG.connect(vg.gain); respire.start();
    return [-7, 6].map((dt) => {
      const o = O('sawtooth', f); o.detune.value = dt;
      vibG.connect(o.detune);
      o.connect(vg); o.start();
      return o;
    });
  });
}

// --- Grains planifiés ----------------------------------------------------------

function jouerCrepitement(t) {
  const B = S.buffers;
  if (!B.clics) return;
  jouerTampon(choisir(B.clics), t, S.n.crepBP, 1, alea(0.75, 1.3));
}
function jouerGoutte(t) {
  const B = S.buffers;
  if (!B.gouttes) return;
  jouerTampon(choisir(B.gouttes), t, S.n.pluieGouttes, alea(0.35, 1), alea(0.85, 1.2));
}
// Bulle : sinusoïde qui monte (×3,5 en 40 ms)
function bulle(t, f0, dest, a) {
  const o = O('sine', f0), g = G(0), pn = P(alea(-0.7, 0.7));
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(f0 * 3.5, t + 0.04);
  perc(g.gain, t, a, 0.003, 0.06);
  chaine(o, g, pn, dest);
  o.start(t); o.stop(t + 0.08);
  return o;
}
// Ping de sonar : 1 760 Hz, déclin de 2 s, écho par la ligne à retard
function ping(t, a, dest) {
  const o = O('sine', 1830), g = G(0);
  o.frequency.setValueAtTime(1830, t);
  o.frequency.exponentialRampToValueAtTime(1760, t + 0.03);
  perc(g.gain, t, a, 0.006, 2.0);
  const o2 = O('sine', 3520), g2 = G(0);
  perc(g2.gain, t, a * 0.12, 0.004, 0.6);
  chaine(o, g, dest); chaine(o2, g2, dest);
  o.start(t); o.stop(t + 2.1);
  o2.start(t); o2.stop(t + 0.7);
  return [o, o2];
}
function scintillement(t) {
  const f = choisir(NOTES_SCINTILLE) * (Math.random() < 0.15 ? 0.5 : 1);
  const o = O('sine', f), g = G(0), pn = P(alea(-0.8, 0.8));
  perc(g.gain, t, alea(0.002, 0.006) * NIV.scintille, 0.005, 0.08);
  chaine(o, g, pn, S.n.scintille);
  o.start(t); o.stop(t + 0.1);
}

// Prochain instant d'un processus de Poisson de taux donné
function planifier(prochain, taux, t, horizon, fn) {
  if (taux <= 0.01) return 0;
  if (!prochain || prochain < t) prochain = t + Math.max(0.005, -Math.log(1 - Math.random()) / taux);
  let garde = 0;
  while (prochain < horizon && garde++ < 32) {
    try { fn(prochain); } catch (e) { avertir('grain', e); }
    prochain += Math.max(0.005, -Math.log(1 - Math.random()) / taux);
  }
  return prochain;
}

// Vitesse de la caméra : fournie par le moteur, sinon estimée par le défilement
function majVitesse() {
  const tms = performance.now();
  let v = 0;
  if (tms - S.vitesseExtT < 600) v = S.vitesseExt;
  else {
    const y = window.scrollY || window.pageYOffset || 0;
    const vh = Math.max(1, window.innerHeight / 100);
    if (S.scrollY != null) {
      const dt = Math.max(0.016, (tms - S.scrollT) / 1000);
      v = clamp(Math.abs(y - S.scrollY) / vh / dt / 60, 0, 1);   // 60 vh/s ≈ défilement rapide
    }
    S.scrollY = y; S.scrollT = tms;
  }
  S.vitesse += (v - S.vitesse) * (v > S.vitesse ? 0.5 : 0.12);
}

// Densité de la vague de lumières (Ε) : donnée par le chapitre, sinon estimée par le défilement
function densiteVague() {
  const tms = performance.now();
  if (tms - S.vagueT < 1200) return S.vagueDensite;
  if (S.chapitreId !== 'epsilon') { S.uVaguePrec = null; return 0; }
  // Ε commence à 750vh et occupe 190vh (section 3.0) ; uVague = remap(p, 0.30, 0.62)
  const vh = Math.max(1, window.innerHeight / 100);
  const y = (window.scrollY || 0) / vh;
  const p = clamp((y - 750) / 190, 0, 1);
  const u = clamp((p - 0.3) / 0.32, 0, 1);
  const du = S.uVaguePrec == null ? 0 : Math.abs(u - S.uVaguePrec) / 0.05;
  S.uVaguePrec = u;
  const cibleD = u > 0.001 && u < 0.999 ? clamp(0.2 + du * 3, 0, 1) : 0;
  S.vagueAuto += (cibleD - S.vagueAuto) * 0.25;
  return S.vagueAuto;
}

// Horloge des couches (toutes les 50 ms, fenêtre d'anticipation de 160 ms)
function tick() {
  const ac = S.ac, N = S.n;
  if (!ac || !N || ac.state !== 'running' || !S.actif) return;
  const t = ac.currentTime, horizon = t + 0.16;
  nettoyerVoix();
  majVitesse();

  // bourdonnement : 0 à 0,14 selon la proximité de la pointe
  const tms = performance.now();
  if (S.boostFin && tms > S.boostFin) { S.boostDrone = 1; S.boostFin = 0; }
  // repli : si personne ne fournit la proximité, le bourdonnement reste présent, discret
  const sansPilote = (!S.proxRecue || tms - S.proxT > 2500) && t > 3;
  const prox = sansPilote ? Math.max(S.proximite, 0.3) : S.proximite;
  N.drone.gain.setTargetAtTime(0.14 * prox * NIV.drone * S.boostDrone, t, 0.09);
  N.ventVitesse.gain.setTargetAtTime(0.6 + 0.4 * S.vitesse, t, 0.4);

  // crépitement : ≈ 8 clics/s, plus dense quand la pointe bouge
  S.mouvementPointe *= 0.9;
  const mouv = clamp(Math.max(S.mouvementPointe, S.vitesse), 0, 1);
  const tauxCrep = prox > 0.03 ? Math.min(30, 8 * (0.6 + 2.2 * mouv) * (0.4 + 0.6 * prox)) : 0;
  N.crep.gain.setTargetAtTime(0.11 * prox * NIV.crep, t, 0.1);
  S.prochCrep = planifier(S.prochCrep, S.qualite === 'basse' ? tauxCrep * 0.6 : tauxCrep, t, horizon, jouerCrepitement);

  // gouttes proches (suivent le gain de la pluie)
  S.prochGoutte = planifier(S.prochGoutte, S.pluieNiveau > 0.05 ? 2.6 : 0, t, horizon, jouerGoutte);

  // Δ : bulles à intervalles de 150 à 600 ms
  if (S.couches.bulles) {
    if (!S.prochBulle || S.prochBulle < t) S.prochBulle = t + alea(0.15, 0.6);
    let garde = 0;
    while (S.prochBulle < horizon && garde++ < 8) {
      const tb = S.prochBulle;
      bulle(tb, alea(370, 430), N.bulles, alea(0.025, 0.06));          // ≈ 400 → 1 400 Hz en 40 ms
      if (Math.random() < 0.15) { // petite grappe
        const n = 2 + ((Math.random() * 3) | 0);
        for (let k = 1; k <= n; k++) bulle(tb + k * alea(0.03, 0.07), alea(400, 620), N.bulles, alea(0.015, 0.04));
      }
      S.prochBulle += alea(0.15, 0.6);
    }
  } else S.prochBulle = 0;

  // Ζ : claquements de tissu automatiques, seulement si le chapitre n'en envoie pas (repli)
  if (S.chapitreId === 'zeta' && S.cfg && S.cfg.vent > 0.3 && tms - S.tissuChapitreT > 10000) {
    if (!S.prochTissu) S.prochTissu = tms + alea(2500, 6000);
    else if (tms >= S.prochTissu) {
      try { fxTissu({ force: alea(0.35, 0.75) * S.cfg.vent }); } catch (e) { avertir('tissu auto', e); }
      S.prochTissu = tms + alea(2500, 7000);
    }
  } else S.prochTissu = 0;

  // Δ : sonar toutes les 9 s
  if (S.couches.sonar) {
    if (!S.prochSonar) S.prochSonar = t + 2.5;
    if (S.prochSonar < horizon) { ping(S.prochSonar, 0.11, N.sonar); S.prochSonar += 9; }
  } else S.prochSonar = 0;

  // Ε : pluie de sinusoïdes aiguës dont la densité suit la vague
  const dv = densiteVague();
  const tauxScint = dv > 0.02 ? 40 * dv * (S.qualite === 'basse' ? 0.5 : 1) : 0;
  S.prochScintille = planifier(S.prochScintille, tauxScint, t, horizon, scintillement);
}

// ---------------------------------------------------------------------------
// Voix ponctuelles : 24 au plus, on vole la plus ancienne
// ---------------------------------------------------------------------------

function nettoyerVoix() {
  if (!S.ac) return;
  const t = S.ac.currentTime;
  for (let i = voixActives.length - 1; i >= 0; i--) {
    const v = voixActives[i];
    if (v.fin < t - 0.1) {
      try { v.sortie.disconnect(); } catch (_) { /* rien */ }
      voixActives.splice(i, 1);
    }
  }
}
function volerVoix() {
  const v = voixActives.shift();
  if (!v) return;
  const t = S.ac.currentTime;
  try {
    tenir(v.sortie.gain, t);
    v.sortie.gain.linearRampToValueAtTime(0, t + 0.015);
    for (const s of v.sources) { try { s.stop(t + 0.03); } catch (_) { /* déjà arrêtée */ } }
  } catch (_) { /* rien */ }
  setTimeout(() => { try { v.sortie.disconnect(); } catch (_) { /* rien */ } }, 120);
}
function voix(nom, duree, bus) {
  nettoyerVoix();
  while (voixActives.length >= VOIX_MAX) volerVoix();
  const sortie = G(1);
  sortie.connect(bus || S.n.busMonde);
  const v = { nom, sortie, sources: [], fin: S.ac.currentTime + duree };
  voixActives.push(v);
  return v;
}
const src = (v, s) => { v.sources.push(s); return s; };

// ---------------------------------------------------------------------------
// Effets ponctuels (5.4)
// ---------------------------------------------------------------------------

function gainDistance(d) { return clamp(1.15 / (1 + d / 380), 0.16, 1); }

// Grondement direct (avant la fin du pré-rendu) : bruit ralenti, filtre qui se ferme, rouleaux
function grondementDirect(t0, dest, g, v) {
  const s = src(v, bruit(t0, 5.2, 0.5));
  const lp = F('lowpass', 900, 0), lp2 = F('lowpass', 900, -3), sh = F('lowshelf', 90, null, 5);
  lp.frequency.setValueAtTime(900, t0);
  lp.frequency.exponentialRampToValueAtTime(160, t0 + 3.5);
  lp2.frequency.setValueAtTime(1100, t0);
  lp2.frequency.exponentialRampToValueAtTime(200, t0 + 3.5);
  const ge = G(0);
  const n = 256, c = new Float32Array(n), duree = 5;
  const rouleaux = [[0, 0.04, 0.6, 1], [alea(0.4, 0.8), 0.12, 0.7, 0.6], [alea(1.1, 1.8), 0.2, 0.9, 0.45]];
  for (let i = 0; i < n; i++) {
    const t = (i / (n - 1)) * duree;
    let e = 0;
    for (const [rt, att, tau, a] of rouleaux) {
      const x = t - rt;
      if (x >= 0) e += a * (x < att ? x / att : Math.exp(-(x - att) / tau));
    }
    c[i] = Math.min(1.4, e) * g * 1.8 * Math.min(1, (duree - t) / 0.3);
  }
  ge.gain.setValueCurveAtTime(c, t0, duree);
  chaine(s, lp, lp2, sh, ge, dest);
}

function fxTonnerre(p) {
  const ac = S.ac, B = S.buffers;
  const dist = Math.max(0, num(p.distance, 300));
  // sous 60 m : aucun délai (même règle que la secousse d'eclairs.js) ; sinon distance / 343, plafonné à 4 s
  const proche = dist < 60 || (!!p.proche && dist < 120);
  const delai = dist < 60 ? 0 : clamp(num(p.delai, dist / 343), 0, 4);
  const pan = clamp(num(p.pan, 0), -1, 1);
  const intensite = clamp(num(p.intensite, 1), 0, 1.5) * (p.attenue ? 0.8 : 1);
  const t0 = ac.currentTime + delai + 0.01;
  const v = voix('tonnerre', delai + 7.2);
  const air = F('lowpass', clamp(17000 * Math.exp(-dist / 650), 1400, 17000), -3);   // absorption de l'air
  const pn = P(pan * 0.85);
  chaine(air, pn, v.sortie);
  const g = gainDistance(dist) * intensite * NIV.tonnerre;

  // craquement : bruit blanc 25 ms, passe-haut 1,5 kHz, saturation légère
  const gc = (proche ? 0.75 : 0.5 * Math.exp(-dist / 250)) * intensite;
  if (gc > 0.01) {
    const s = src(v, bruit(t0, 0.035));
    const hp = F('highpass', 1500, -3);
    const sh = ac.createWaveShaper(); sh.curve = courbeTanh(2);
    const ge = G(0);
    ge.gain.setValueAtTime(0, t0);
    ge.gain.linearRampToValueAtTime(gc, t0 + 0.002);
    ge.gain.exponentialRampToValueAtTime(0.0005, t0 + 0.028);
    ge.gain.setValueAtTime(0, t0 + 0.03);
    chaine(s, hp, sh, ge, air);
  }
  // déchirure : crépitement de l'arc, très présent de près
  if (B.dechirures && B.dechirures.length) {
    const gt = ((proche ? 0.85 : 0.75 * Math.exp(-dist / 320)) + 0.04) * intensite;
    src(v, jouerTampon(choisir(B.dechirures), t0 + 0.004, air, gt, alea(0.95, 1.05)));
  }
  // grondement : variante pré-rendue au hasard (ou synthèse directe en attendant)
  const tg = t0 + 0.02 + Math.min(0.25, dist / 2000);
  if (B.tonnerres && B.tonnerres.length) {
    const rate = alea(0.9, 1.02) - Math.min(0.08, dist / 6000);
    src(v, jouerTampon(choisir(B.tonnerres), tg, air, g, rate));
  } else {
    grondementDirect(tg, air, g * 0.8, v);
  }
  // sous 60 m : sub de 40 Hz pendant 300 ms
  if (proche) {
    const o = src(v, O('sine', 46)), gs = G(0);
    o.frequency.setValueAtTime(46, t0);
    o.frequency.exponentialRampToValueAtTime(37, t0 + 0.3);
    perc(gs.gain, t0, 0.55 * intensite, 0.008, 0.3);
    chaine(o, gs, v.sortie);
    o.start(t0); o.stop(t0 + 0.34);
  }
  // la pluie et le vent s'effacent un instant derrière un tonnerre proche
  if (dist < 200) {
    const pg = S.n.busAmbiance.gain;
    tenir(pg, t0);
    pg.linearRampToValueAtTime(0.7, t0 + 0.08);
    pg.setTargetAtTime(1, t0 + 0.6, 0.7);
  }
}

function fxWhoosh(p) {
  const ac = S.ac, t = ac.currentTime + 0.005;
  const duree = clamp(num(p.duree, 0.7), 0.2, 2);
  const bus = p.bus === 'clair' ? S.n.busClair : S.n.busMonde;
  const v = voix('whoosh', duree + 0.1, bus);
  const s = src(v, bruit(t, duree));
  const bp = F('bandpass', 300, 1.1);
  bp.frequency.setValueAtTime(300, t);
  bp.frequency.exponentialRampToValueAtTime(3000, t + duree * 0.86);
  const corps = F('lowpass', 420, 0), gCorps = G(0.5);
  const ge = G(0), pn = P(0);
  if (pn.pan) { pn.pan.setValueAtTime(-0.6, t); pn.pan.linearRampToValueAtTime(0.6, t + duree); }
  const a = 0.35 * num(p.gain, 1);
  ge.gain.setValueAtTime(0, t);
  ge.gain.linearRampToValueAtTime(a, t + duree * 0.55);
  ge.gain.linearRampToValueAtTime(0, t + duree);
  chaine(s, bp, ge);
  chaine(s, corps, gCorps, ge);
  chaine(ge, pn, v.sortie);
}

function fxTick() {
  const t = S.ac.currentTime + 0.002;
  const v = voix('tick', 0.03, S.n.busInterface);
  const o = src(v, O('sine', 2400)), g = G(0);
  perc(g.gain, t, 0.03, 0.001, 0.014);
  chaine(o, g, v.sortie);
  o.start(t); o.stop(t + 0.02);
}

function fxClic() {
  const t = S.ac.currentTime + 0.002;
  const v = voix('clic', 0.35, S.n.busInterface);
  [[1200, 0.05, 0.3], [2900, 0.03, 0.2], [4400, 0.02, 0.12]].forEach(([f, a, d]) => {
    const o = src(v, O('sine', f)), g = G(0);
    perc(g.gain, t, a, 0.001, d);
    chaine(o, g, v.sortie);
    o.start(t); o.stop(t + d + 0.02);
  });
  const s = src(v, bruit(t, 0.006)), hp = F('highpass', 3000, -3), gn = G(0);
  perc(gn.gain, t, 0.03, 0.0005, 0.004);
  chaine(s, hp, gn, v.sortie);
}

function fxEnclume(p) {
  const t = S.ac.currentTime + 0.005;
  const f0 = clamp(num(p.f0, 520), 60, 2000);
  const v = voix('enclume', 2.0);
  const rap = [1, 2.76, 5.40, 8.93], gains = [1, 0.6, 0.35, 0.2], declins = [1.8, 1.2, 0.7, 0.4];
  const a = 0.09 * num(p.gain, 1);
  rap.forEach((r, i) => {
    const f = f0 * r;
    if (f > S.ac.sampleRate * 0.45) return;
    [[0, 1], [0.6 * (i + 1), 0.35]].forEach(([dt, k]) => {    // jumeau désaccordé : battement métallique
      const o = src(v, O('sine', f + dt)), g = G(0);
      perc(g.gain, t, a * gains[i] * k, 0.002, declins[i]);
      chaine(o, g, v.sortie);
      o.start(t); o.stop(t + declins[i] + 0.05);
    });
  });
  const s = src(v, bruit(t, 0.012)), bp = F('bandpass', 3000, 0.8), gn = G(0);
  perc(gn.gain, t, 0.25 * a / 0.09, 0.0005, 0.01);
  chaine(s, bp, gn, v.sortie);
}

function fxLame(p) {
  const t = S.ac.currentTime + 0.003;
  const k = 1 + 0.03 * num(p.i, 0);
  const v = voix('lame', 1.3);
  [[1180, 0.035], [2950, 0.022], [4430, 0.014]].forEach(([f, a]) => {
    const o = src(v, O('sine', f * k)), g = G(0);
    perc(g.gain, t, a, 0.003, 1.2);
    chaine(o, g, v.sortie);
    o.start(t); o.stop(t + 1.25);
  });
}

function fxMetalFusion() {
  const t = S.ac.currentTime + 0.005;
  const v = voix('metal-fusion', 0.7);
  const s = src(v, bruit(t, 0.65));
  const bp = F('bandpass', 900, 3.5);
  const am = G(0.6), lfo = src(v, O('sine', 7)), lfoG = G(0.4);
  chaine(lfo, lfoG); lfoG.connect(am.gain);
  lfo.start(t); lfo.stop(t + 0.65);
  const ge = G(0);
  ge.gain.setValueAtTime(0, t);
  ge.gain.linearRampToValueAtTime(0.28, t + 0.06);
  ge.gain.setValueAtTime(0.28, t + 0.35);
  ge.gain.linearRampToValueAtTime(0, t + 0.6);
  chaine(s, bp, am, ge, v.sortie);
  const hp = F('highpass', 5000, -3), gh = G(0.04);       // grésillement de surface
  chaine(s, hp, gh, ge);
}

function fxGresillement() {
  const B = S.buffers;
  if (!B.gresillements) return;
  const t = S.ac.currentTime + 0.003;
  const v = voix('gresillement', 0.15);
  const bp = F('bandpass', 4000, 1.2);
  bp.connect(v.sortie);
  src(v, jouerTampon(choisir(B.gresillements), t, bp, 0.14, alea(0.9, 1.15)));
}

function fxTrempe() {
  const t = S.ac.currentTime + 0.005;
  const v = voix('trempe', 2.7, S.n.busClair);
  const s = src(v, bruit(t, 2.6));
  const hp = F('highpass', 6000, -1);
  hp.frequency.setValueAtTime(6000, t);
  hp.frequency.exponentialRampToValueAtTime(1000, t + 2.5);
  const bp = F('bandpass', 7000, 2), gbp = G(0.4);          // résonance du sifflement
  bp.frequency.setValueAtTime(7000, t);
  bp.frequency.exponentialRampToValueAtTime(2200, t + 2.5);
  const ge = G(0);
  ge.gain.setValueAtTime(0, t);
  ge.gain.linearRampToValueAtTime(0.45, t + 0.03);
  ge.gain.linearRampToValueAtTime(0, t + 2.5);
  chaine(s, hp, ge);
  chaine(s, bp, gbp, ge);
  ge.connect(v.sortie);
  // bulles graves de l'ébullition
  for (let k = 0; k < 10; k++) {
    src(v, bulle(t + 0.05 + Math.pow(Math.random(), 1.4) * 1.6, alea(150, 320), v.sortie, alea(0.03, 0.06)));
  }
}

function fxBulles(p, t0, dest) {
  const t = t0 || S.ac.currentTime + 0.005;
  const n = clamp(Math.round(num(p.nombre, 6)), 1, 16);
  const v = dest ? null : voix('bulles', 0.12 * n + 0.2, S.n.busClair);
  let tb = t;
  for (let k = 0; k < n; k++) {
    const o = bulle(tb, alea(300, 700), dest || v.sortie, alea(0.03, 0.06));
    if (v) src(v, o);
    tb += alea(0.03, 0.09);
  }
}

function fxSonar(p) {
  const t = S.ac.currentTime + 0.005;
  const v = voix('sonar', 3.0, S.n.busClair);
  v.sortie.connect(S.n.sonarDelai);                        // écho à 0,45 s
  ping(t, 0.12 * num(p.gain, 1), v.sortie).forEach((o) => src(v, o));
  if (S.couches.sonar) S.prochSonar = t + 9;               // le ping automatique ne double pas celui du chapitre
}

function fxCran() {
  const B = S.buffers;
  if (!B.cran) return;
  const t = S.ac.currentTime + 0.002;
  const v = voix('cran', 0.02, S.n.busInterface);
  const bp = F('bandpass', 3000, 2);
  bp.connect(v.sortie);
  src(v, jouerTampon(B.cran, t, bp, 0.5, alea(0.95, 1.05)));
}

function fxTonneau() {
  fxWhoosh({ duree: 0.4, bus: 'clair' });
  const t = S.ac.currentTime + 0.2;
  const v = voix('tonneau', 1.4, S.n.busClair);
  fxBulles({ nombre: 10 }, t, v.sortie);
}

function fxChoeurNote(p) {
  const t = S.ac.currentTime + 0.005;
  const notes = VOIX_CHOEUR[S.accord] || VOIX_CHOEUR.Am;
  const i = Number.isFinite(p.i) ? Math.abs(Math.round(p.i)) % notes.length : (Math.random() * notes.length) | 0;
  const f = notes[i] * 2;                                   // voix de soprano au-dessus de la nappe
  const v = voix('choeur-note', 2.5);
  const somme = G(0.3), ge = G(0);
  const vib = src(v, O('sine', 5)), vibG = G(7);
  vib.connect(vibG);
  [-6, 6].forEach((dt) => {
    const o = src(v, O('sawtooth', f)); o.detune.value = dt;
    vibG.connect(o.detune);
    o.connect(somme);
    o.start(t); o.stop(t + 2.4);
  });
  vib.start(t); vib.stop(t + 2.4);
  [[800, 9, 1], [1150, 10, 0.5], [2900, 12, 0.2]].forEach(([fq, q, g]) => {   // « a » de soprano
    const bp = F('bandpass', fq, q), gg = G(g);
    chaine(somme, bp, gg, ge);
  });
  const a = 0.05 * NIV.choeur;
  ge.gain.setValueAtTime(0, t);
  ge.gain.linearRampToValueAtTime(a, t + 0.3);
  ge.gain.exponentialRampToValueAtTime(0.0001, t + 2.3);
  ge.connect(v.sortie);
}

function fxTissu(p) {
  const t = S.ac.currentTime + 0.004;
  const force = clamp(num(p.force, 1), 0.2, 2);
  const v = voix('tissu', 0.4);
  const s = src(v, bruit(t, 0.35));
  const lp = F('lowpass', 900, 0), hp = F('highpass', 120, -3), ge = G(0);
  const n = 2 + ((Math.random() * 2) | 0);
  let tb = t;
  ge.gain.setValueAtTime(0, t);
  for (let k = 0; k < n; k++) {
    const ecart = alea(0.045, 0.075);
    const declin = k === n - 1 ? 0.12 : ecart - 0.006;
    const a = 0.4 * force * (1 - 0.28 * k);
    ge.gain.setValueAtTime(0.0001, tb);
    ge.gain.linearRampToValueAtTime(a, tb + 0.004);
    ge.gain.exponentialRampToValueAtTime(0.0001, tb + 0.004 + declin);
    tb += ecart;
  }
  chaine(s, hp, lp, ge, v.sortie);
}

function fxCloche(p) {
  const t = S.ac.currentTime + 0.005;
  const h = clamp(num(p.hauteur, 1), 0.25, 4);
  const v = voix('cloche', 5.2);
  const a = num(p.gain, 1);
  [[880, 0.06, 4], [1320, 0.035, 3], [1760, 0.025, 2.2], [440, 0.03, 5]].forEach(([f, g, d]) => {
    [[0, 1], [1.1, 0.5]].forEach(([dt, k]) => {             // jumeau désaccordé : la cloche chatoie
      const o = src(v, O('sine', f * h + dt)), gg = G(0);
      perc(gg.gain, t, g * k * a, 0.003, d);
      chaine(o, gg, v.sortie);
      o.start(t); o.stop(t + d + 0.05);
    });
  });
  const s = src(v, bruit(t, 0.008)), bp = F('bandpass', 2500, 1), gn = G(0);
  perc(gn.gain, t, 0.05 * a, 0.0005, 0.006);
  chaine(s, bp, gn, v.sortie);
}

function fxCopie() {
  const B = S.buffers;
  if (!B.copies) return;
  const t = S.ac.currentTime + 0.003;
  const v = voix('copie', 0.25, S.n.busInterface);
  const bp = F('bandpass', 3500, 0.7);
  bp.connect(v.sortie);
  src(v, jouerTampon(choisir(B.copies), t, bp, 0.35));
}

function fxEtincelles(p) {
  const B = S.buffers;
  if (!B.etincelles) return;
  const t = S.ac.currentTime + 0.003;
  const v = voix('etincelles', 0.35);
  const hp = F('highpass', 3500, -3);
  hp.connect(v.sortie);
  src(v, jouerTampon(choisir(B.etincelles), t, hp, 0.22 * num(p.gain, 1), alea(0.9, 1.2)));
}

// Bonus : bourdonnement renforcé (survol de la barre d'or, « +6 dB »)
function fxBourdon(p) {
  S.boostDrone = Math.pow(10, clamp(num(p.db, 6), -24, 12) / 20);
  S.boostFin = performance.now() + clamp(num(p.duree, 1.5), 0.1, 10) * 1000;
}

// Bonus : rembobinage (Ω → Α), bande qui recule en 2,5 s
function fxRembobinage() {
  const t = S.ac.currentTime + 0.01;
  const v = voix('rembobinage', 2.8);
  const s = src(v, bruit(t, 2.6));
  const bp = F('bandpass', 2600, 1.4);
  bp.frequency.setValueAtTime(2600, t);
  bp.frequency.exponentialRampToValueAtTime(240, t + 2.5);
  const trem = G(0.7), lfo = src(v, O('sine', 9)), lfoG = G(0.3);
  lfo.frequency.setValueAtTime(9, t);
  lfo.frequency.linearRampToValueAtTime(3, t + 2.5);
  chaine(lfo, lfoG); lfoG.connect(trem.gain);
  lfo.start(t); lfo.stop(t + 2.6);
  const ge = G(0);
  ge.gain.setValueAtTime(0, t);
  ge.gain.linearRampToValueAtTime(0.3, t + 0.4);
  ge.gain.linearRampToValueAtTime(0.22, t + 2.0);
  ge.gain.linearRampToValueAtTime(0, t + 2.5);
  chaine(s, bp, trem, ge, v.sortie);
}

const EFFETS = {
  tonnerre: fxTonnerre, whoosh: fxWhoosh, tick: fxTick, clic: fxClic, enclume: fxEnclume,
  lame: fxLame, 'metal-fusion': fxMetalFusion, gresillement: fxGresillement, trempe: fxTrempe,
  bulles: (p) => fxBulles(p), sonar: fxSonar, cran: fxCran, tonneau: fxTonneau,
  'choeur-note': fxChoeurNote, tissu: fxTissu, cloche: fxCloche, copie: fxCopie,
  etincelles: fxEtincelles, bourdon: fxBourdon, rembobinage: fxRembobinage,
};

// ---------------------------------------------------------------------------
// Ambiance (son.ambiance(cfg, duree)) : setTargetAtTime, constante 0,3 s
// ---------------------------------------------------------------------------

function normaliserCfg(cfg) {
  let c = cfg;
  if (typeof c === 'string') c = AMBIANCES[c] || { accord: c };
  if (!c || typeof c !== 'object') c = {};
  // tolère l'objet ambiance complet du chapitre
  if (c.son && typeof c.son === 'object' && c.accord === undefined) c = c.son;
  const couches = (c.couches && typeof c.couches === 'object') ? c.couches : {};
  return {
    accord: ACCORDS[c.accord] ? c.accord : DEFAUT.accord,
    pluie: clamp(num(c.pluie, DEFAUT.pluie), 0, 2),
    vent: clamp(num(c.vent, DEFAUT.vent), 0, 2),
    passeBas: clamp(num(c.passeBas, DEFAUT.passeBas), 120, 20000),
    reverb: IR_DEF[c.reverb] ? c.reverb : DEFAUT.reverb,
    couches: { bulles: !!couches.bulles, sonar: !!couches.sonar, choeur: !!couches.choeur },
  };
}

function ambiance(cfg, duree) {
  const c = normaliserCfg(cfg);
  S.cfg = c;
  S.cfgBrut = cfg;
  S.cfgT = performance.now();
  if (!S.ac || !S.n) return;
  try { appliquerAmbiance(c, duree, false); } catch (e) { avertir('ambiance', e); }
}

// Complète les champs absents d'une ambiance brute avec les valeurs de la spec pour ce chapitre
// (le moteur applique l'ambiance juste AVANT d'émettre `chapitre` : on ne connaît l'id qu'après).
function completerPourChapitre(brut, id) {
  const base = AMBIANCES[id];
  if (!base) return null;
  let b = brut;
  if (typeof b === 'string') return null;
  if (b && typeof b === 'object' && b.son && typeof b.son === 'object' && b.accord === undefined) b = b.son;
  if (!b || typeof b !== 'object') b = {};
  const fus = {};
  for (const k of ['accord', 'pluie', 'vent', 'passeBas', 'reverb', 'couches']) {
    fus[k] = b[k] !== undefined && b[k] !== null ? b[k] : base[k];
  }
  return normaliserCfg(fus);
}
const memeCfg = (a, b) => {
  try { return JSON.stringify(a) === JSON.stringify(b); } catch (_) { return false; }
};

function appliquerAmbiance(c, duree, immediat) {
  const N = S.n, ac = S.ac, t = ac.currentTime;
  const tau = immediat ? 0.01 : (Number.isFinite(duree) && duree > 0 ? Math.max(0.05, duree / 4) : 0.3);
  const omega = c.accord === 'A' || S.chapitreId === 'omega';

  changerAccord(c.accord, immediat);

  // pluie : 0,18 × cfg.pluie ; en Ω elle s'efface en 2 s
  const pluie = omega ? 0 : c.pluie;
  S.pluieNiveau = pluie;
  cible(N.pluie.gain, 0.18 * pluie * NIV.pluie, immediat ? 0.01 : (pluie < 0.01 ? 0.5 : tau));
  cible(N.pluieFiltre.frequency, c.reverb === 'cathedrale' ? 2400 : 20000, tau);   // pluie au-dehors, sous la voûte

  // vent : 0,10 × cfg.vent (× vitesse caméra dans tick) ; sous l'eau, simple courant sourd
  const sousEau = c.reverb === 'eau' || c.passeBas < 2000;
  cible(N.vent.gain, 0.10 * c.vent * NIV.vent * (sousEau ? 0.25 : 1), tau);

  // passe-bas global : coupé net au plongeon (120 ms), rouvert à la ligne d'eau
  const pb = N.passeBas.frequency, actuel = pb.value;
  if (!immediat && c.passeBas < 2000 && actuel > 4000) {
    tenir(pb, t); pb.exponentialRampToValueAtTime(c.passeBas, t + 0.12);
    cible(N.passeBas.Q, 1.5, 0.05);
  } else if (!immediat && c.passeBas > 4000 && actuel < 2000) {
    tenir(pb, t); pb.exponentialRampToValueAtTime(c.passeBas, t + 0.35);
    cible(N.passeBas.Q, -3, 0.1);
  } else {
    cible(pb, c.passeBas, tau);
    cible(N.passeBas.Q, c.passeBas < 2000 ? 1.5 : -3, tau);
  }

  // réverbération : fondu enchaîné de 1,2 s
  choisirReverb(c.reverb, immediat ? 0.05 : 1.2);

  // couches propres aux chapitres
  S.couches = c.couches;
  cible(N.bulles.gain, c.couches.bulles ? 1 : 0, immediat ? 0.01 : 0.4);
  cible(N.sonar.gain, c.couches.sonar ? 1 : 0, immediat ? 0.01 : 0.4);
  if (c.couches.choeur) construireChoeur();
  if (N.choeur) cible(N.choeur.gain, c.couches.choeur ? 0.05 * NIV.choeur : 0, immediat ? 0.01 : (c.couches.choeur ? 0.9 : 0.5));
}

// ---------------------------------------------------------------------------
// Pilotage à chaque image
// ---------------------------------------------------------------------------

function setProximiteTrait(x, mouvement) {
  // tolère un objet { proximite, mouvement } ; un appel sans valeur est ignoré
  if (x && typeof x === 'object') {
    mouvement = x.mouvement != null ? x.mouvement : mouvement;
    x = x.proximite != null ? x.proximite : x.valeur;
  }
  if (x == null || x === '' || !isFinite(+x)) return;
  const v = clamp(+x, 0, 1);
  const tms = performance.now();
  const dt = Math.max(0.001, (tms - S.proxT) / 1000);
  S.proxT = tms;
  S.proxRecue = true;
  const mv = mouvement != null && isFinite(+mouvement) ? clamp(+mouvement, 0, 1) : null;
  const m = mv != null ? mv : clamp((Math.abs(v - S.proximite) / dt) * 2, 0, 1);
  if (m > S.mouvementPointe) S.mouvementPointe += (m - S.mouvementPointe) * Math.min(1, dt * 6);
  S.proximite = v;
}

function setVitesseCamera(v) {
  if (v == null || !isFinite(+v)) return;
  S.vitesseExt = clamp(Math.abs(+v), 0, 1);
  S.vitesseExtT = performance.now();
}

// Facultatif : le moteur peut appeler son.update(etat) à chaque image (vitesse = dG/dt ou dp/dt)
function update(etat) {
  if (etat && typeof etat === 'object' && isFinite(+etat.vitesse)) {
    setVitesseCamera(clamp(Math.abs(+etat.vitesse) / 0.6, 0, 1));
  }
}

// Densité de la pluie de sinusoïdes de la vague (Ε), 0..1
function vague(d) {
  S.vagueDensite = clamp(num(+d, 0), 0, 1);
  S.vagueT = performance.now();
}

// 5 valeurs entre 0 et 1 (RMS de 5 bandes). Le tableau renvoyé est réutilisé.
function niveaux() {
  const N = S.n;
  if (!S.ac || !N || !S.actif || S.ac.state !== 'running' || !donneesFFT) {
    for (let i = 0; i < 5; i++) niveauxSortie[i] *= 0.8;
    return niveauxSortie;
  }
  // spectre en dB flottants : pas de saturation (les octets plafonnent dès la pluie dans les graves)
  N.analyseur.getFloatFrequencyData(donneesFFT);
  for (let b = 0; b < 5; b++) {
    const [i0, i1] = binsBandes[b];
    let s = 0;
    for (let i = i0; i <= i1; i++) s += Math.pow(10, donneesFFT[i] / 10);   // puissance moyenne de la bande
    const db = 10 * Math.log10(s / (i1 - i0 + 1)) + PENTE_BANDES[b];
    const abs = clamp((db + 80) / 55, 0, 1.25);
    // contraste autour d'une moyenne lente : la pluie continue reste à mi-hauteur, le tonnerre monte
    const moy = niveauxMoy[b];
    niveauxMoy[b] = moy + (abs - moy) * (abs > moy ? 0.03 : 0.01);
    const val = clamp(niveauxMoy[b] * 0.68 + (abs - niveauxMoy[b]) * 2.6, 0, 1);
    const old = niveauxSortie[b];
    niveauxSortie[b] = old + (val - old) * (val > old ? 0.6 : 0.15);
  }
  return niveauxSortie;
}

// ---------------------------------------------------------------------------
// Cycle de vie : contexte, activation, suspension
// ---------------------------------------------------------------------------

function lirePref() {
  try {
    const v = window.localStorage.getItem(CLE_PREF);
    return v === '1' ? true : v === '0' ? false : null;
  } catch (_) { return null; }
}
function ecrirePref(actif) {
  try { window.localStorage.setItem(CLE_PREF, actif ? '1' : '0'); } catch (_) { /* stockage bloqué */ }
}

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
    if (S.ac.state === 'running') {
      evts.forEach((e) => window.removeEventListener(e, debloquer, true));
      S.deblocageArme = false;
    }
  };
  evts.forEach((e) => window.addEventListener(e, debloquer, true));
}

// Onglet caché : fondu court puis suspend() (pas de craquement) ; retour : resume() puis fondu d'entrée
function surVisibilite() {
  if (!S.ac || !S.n) return;
  if (document.hidden) suspendre();
  else reprendre();
}

function creerContexte() {
  if (S.ac) return true;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  try { S.ac = new AC({ latencyHint: 'interactive' }); }
  catch (_) { try { S.ac = new AC(); } catch (e) { avertir('AudioContext', e); S.ac = null; return false; } }
  try {
    construireGraphe();
    construireCouches();
    // ambiance : la dernière demandée, sinon celle du chapitre courant, sinon Α
    const c = S.cfg || normaliserCfg(AMBIANCES[S.chapitreId] || DEFAUT);
    S.cfg = c;
    appliquerAmbiance(c, 0, true);
  } catch (e) {
    avertir('construction du graphe', e);
  }
  document.addEventListener('visibilitychange', surVisibilite);
  S.timerTick = setInterval(tick, 50);
  // pré-rendu pendant l'intro (jamais pendant le loader)
  setTimeout(() => { prerendre().catch((e) => avertir('pré-rendu', e)); }, 30);
  return true;
}

// Crée l'AudioContext (à appeler dans le geste « Entrer dans l'orage »)
// demarrer(true | false) ou demarrer({ actif, bus, qualite })
function demarrer(actif = true) {
  if (actif && typeof actif === 'object') {
    init(actif);
    actif = actif.actif !== false && actif.son !== false;
  }
  if (!creerContexte()) return false;
  if (actif) return activer();
  // construit, mais muet : gain maître à 0, contexte suspendu (aucun calcul audio inutile)
  S.actif = false;
  if (S.ac && S.ac.state === 'running') S.ac.suspend().catch(() => {});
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
  rampe(S.n.maitre.gain, GAIN_MAITRE, 0.4);
  if (S.ac.state !== 'running') armerDeblocage();
  emettreEtat();
  return true;
}

function couper() {
  S.actif = false;
  ecrirePref(false);
  if (S.ac && S.n) {
    rampe(S.n.maitre.gain, 0, 0.4);
    clearTimeout(S.timerSuspend);
    // après le fondu, on suspend le contexte (économie de batterie)
    S.timerSuspend = setTimeout(() => {
      if (!S.actif && S.ac && S.ac.state === 'running') S.ac.suspend().catch(() => {});
    }, 650);
  }
  emettreEtat();
  return false;
}

// Bascule (bouton SON, touche S). Deux appels dans le même geste ne s'annulent pas.
function basculer() {
  const tms = performance.now();
  if (tms - S.dernierBascule < 200) return S.actif;
  S.dernierBascule = tms;
  return S.actif ? couper() : activer();
}

// ---------------------------------------------------------------------------
// Effets : point d'entrée
// ---------------------------------------------------------------------------

function jouer(nom, params) {
  if (typeof nom !== 'string') return false;
  if (nom === 'tonnerre') return false;   // v3 (SPEC_V3 §3.6, lot A « done » 7) : aucun tonnerre, quel que soit l'appelant
  const p = params && typeof params === 'object' ? params : {};
  if (nom === 'vague') { vague(num(p.densite, num(p.d, 0))); return true; }
  if (nom === 'tissu') S.tissuChapitreT = performance.now();   // le chapitre gère les rafales : le repli se tait
  const fx = EFFETS[nom];
  if (!fx || !S.ac || !S.n || !S.actif || document.hidden) return false;
  const tms = performance.now();
  const min = INTERVALLE_MIN[nom] || 0;
  if (min && tms - (S.dernier[nom] || -1e9) < min * 1000) return false;
  S.dernier[nom] = tms;
  try { fx(p); return true; } catch (e) { avertir('effet ' + nom, e); return false; }
}

// ---------------------------------------------------------------------------
// Bus
// ---------------------------------------------------------------------------

function surChapitre(e) {
  const d = (e && e.detail) || {};
  const ids = Object.keys(AMBIANCES);
  if (typeof d.id === 'string') S.chapitreId = d.id;
  else if (Number.isFinite(d.index) && ids[d.index]) S.chapitreId = ids[d.index];
  const id = S.chapitreId;
  if (performance.now() - S.cfgT > 400) {
    // le moteur n'a pas appliqué d'ambiance juste avant : on prend celle de la spec
    if (AMBIANCES[id]) ambiance(AMBIANCES[id]);
  } else {
    // ambiance reçue : les champs absents prennent les valeurs de la spec pour ce chapitre
    const comp = completerPourChapitre(S.cfgBrut, id);
    if (comp && !memeCfg(comp, S.cfg)) {
      S.cfg = comp;
      if (S.ac && S.n) { try { appliquerAmbiance(comp, 0, false); } catch (err) { avertir('ambiance', err); } }
    } else if (id === 'omega' && S.cfg && S.ac && S.n) {
      try { appliquerAmbiance(S.cfg, 2, false); } catch (err) { avertir('ambiance', err); }   // pluie → 0 en 2 s
    }
  }
  // gain 0,6 (SPEC_V3 §3.4) : c'est le son du passage d'un portail ; dédoublonné si le moteur le joue aussi
  jouer('whoosh', { gain: 0.6 });
}

// (v3 : plus d'écoute 'eclair' → tonnerre, SPEC_V3 §3.6)
const ECOUTES = [
  ['son:basculer', () => basculer()],
  ['son:activer', () => activer()],
  ['son:couper', () => couper()],
  ['chapitre', surChapitre],
  ['fiche:ouvrir', () => { if (S.ac && S.n) cible(S.n.busMonde.gain, 0.6, 0.25); }],
  ['fiche:fermer', () => { if (S.ac && S.n) cible(S.n.busMonde.gain, 1, 0.3); }],
  ['rembobiner', () => jouer('rembobinage')],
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
  else if (opts && typeof opts === 'object') {
    if (opts.bus) brancher(opts.bus);
    if (opts.qualite) S.qualite = opts.qualite === 'basse' ? 'basse' : 'haute';
    if (opts.chapitre) S.chapitreId = opts.chapitre;
  }
  return son;
}

function setQualite(q) { S.qualite = q === 'basse' ? 'basse' : 'haute'; }

// Suspension manuelle (le moteur peut l'appeler quand sa boucle se met en pause) : mêmes fondus
function suspendre() {
  if (!S.ac || !S.n) return;
  clearTimeout(S.timerSuspend);
  try { rampe(S.n.maitre.gain, 0, 0.06); } catch (_) { /* rien */ }
  S.timerSuspend = setTimeout(() => {
    if (S.ac && S.ac.state === 'running') S.ac.suspend().catch(() => {});
  }, 90);
}
function reprendre() {
  if (!S.ac || !S.n || !S.actif || document.hidden) return;
  clearTimeout(S.timerSuspend);
  S.proxT = performance.now();            // évite un sursaut du repli de proximité
  S.ac.resume().catch(() => {});
  try { rampe(S.n.maitre.gain, GAIN_MAITRE, 0.4); } catch (_) { /* rien */ }
}

function dispose() {
  clearInterval(S.timerTick);
  clearTimeout(S.timerSuspend);
  document.removeEventListener('visibilitychange', surVisibilite);
  if (S.bus) for (const [nom, fn] of ECOUTES) { try { S.bus.removeEventListener(nom, fn); } catch (_) { /* rien */ } }
  S.bus = null;
  voixActives.length = 0;
  if (S.ac) {
    try { const p = S.ac.close(); if (p && typeof p.catch === 'function') p.catch(() => {}); } catch (_) { /* rien */ }
  }
  S.ac = null; S.n = null; S.buffers = {}; S.ir = {}; S.rev = {}; S.reverbActive = null;
  S.actif = false; S.prerenduLance = false; S.prerenduFini = false;
}

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

function estActif() { return S.actif; }

export const son = {
  init, brancher, demarrer, activer, couper, basculer, setActif,
  ambiance, setProximiteTrait, setVitesseCamera, vague, jouer, niveaux, update,
  preference: lirePref, setQualite, suspendre, reprendre, dispose, estActif,
  // alias tolérants (les autres lots codent sans se parler)
  creer: init, initialiser: init, lancer: demarrer, setAmbiance: ambiance, basculerSon: basculer,
  get actif() { return S.actif; },
  get pret() { return !!S.ac; },
  get prerendu() { return !!S.prerenduFini; },
  get contexte() { return S.ac; },
  get etat() { return { actif: S.actif, pret: !!S.ac, accord: S.accord, chapitre: S.chapitreId }; },
};

export function creerSon(opts) { return init(opts); }
export {
  init, brancher, demarrer, activer, couper, basculer, setActif,
  ambiance, setProximiteTrait, setVitesseCamera, vague, jouer, niveaux, update,
  lirePref as preference, setQualite, suspendre, reprendre, dispose, estActif,
};
export default son;

// Accès console pour le réglage (?debug)
try { window.alphaSon = son; } catch (_) { /* rien */ }
