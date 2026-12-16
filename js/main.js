// js/main.js — point d'entrée du site immersif (SPEC_V3 §5.4, §9.2).
// Qualité et bascule → écran d'entrée → chargement réel (moteur.construire) → choix → intro → site.
// Tout échec fatal mène à la version simple : le site ne casse jamais.
//
// Pont avec l'écran d'entrée (js/entree.js, chargé par index.html) : main.js importe le même module
// et cherche une API (progression, pret, attendreChoix/surChoix, sortir…). Il émet aussi, à toutes fins
// utiles, sur window : 'portfolio:progression' { fraction, pct }, 'portfolio:pret', 'portfolio:entree' { son, mode },
// et écoute 'portfolio:entrer' { son } (window) / 'entree:choix' { son } (bus). Sans API, main.js pilote
// lui-même l'écran (ligne jaune, pourcentage, allumage, sortie) selon les états documentés d'entree.css.

import {
  lireParams, sonderGPU, detecterPalier, dprMaximal, mouvementReduit,
  lireStockage, ecrireStockage,
} from './qualite.js';

const html = document.documentElement;
const params = lireParams();
const apercu = /[?&]apercu(=|&|$)/.test(location.search || '');
const reduit = mouvementReduit();

// Clés de localStorage de la v3 : préfixe « pp3. ». qualite.js (hors lot) garde ses clés « alpha.* » de la v2 :
// main.js ne les lit pas, pour que les choix mémorisés par la v2 (« alpha.simple ») ne redirigent jamais la v3.
const CLES = {
  simple: 'pp3.simple',          // « 1 » : la version simple a été choisie
  eclairs: 'pp3.eclairs',        // 'attenues' | 'pleins' (effets de passage)
  intro: 'pp3.intro.vue',        // intro déjà vue → intro courte
};

// Anciens identifiants de chapitre (liens ?c= de la v2) → mondes de la v3
const ALIAS_CHAPITRES = {
  alpha: 'hub', beta: 'hub', gamma: 'code', zeta: 'code', delta: 'depthblitz', epsilon: 'video', omega: 'contact',
};

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const estFn = (f) => typeof f === 'function';

function emettreFenetre(nom, detail) {
  try { window.dispatchEvent(new CustomEvent(nom, { detail: detail || {} })); } catch (e) { /* rien */ }
}
function emettreBus(bus, nom, detail) {
  try { bus.dispatchEvent(new CustomEvent(nom, { detail: detail || {} })); } catch (e) { /* rien */ }
}

// ------------------------------------------------------------------ bascule vers la version simple

// Même logique que qualite.raisonVersionSimple, mais avec la clé « pp3.simple »
function raisonSimple(p, gpu) {
  if (!gpu || !gpu.webgl2) return 'pas de WebGL2';
  if (p && p.immersif) return null;                       // ?immersif force l'immersif
  if (p && p.simple) return 'paramètre ?simple';
  const memo = lireStockage(CLES.simple);
  if (memo === '1' || memo === 'true' || memo === 'simple') return 'choix mémorisé';
  try { if (navigator.connection && navigator.connection.saveData) return 'économie de données'; } catch (e) { /* rien */ }
  if (gpu.logiciel) return 'rendu logiciel (' + gpu.rendu + ')';
  return null;
}

function versSimple(raison, erreur) {
  if (erreur) console.error('[main] ' + raison, erreur);
  else console.info('[main] version simple : ' + raison);
  html.setAttribute('data-bascule', String(raison));
  if (apercu || params.debug) { afficherPanne(raison, erreur); return; }
  location.replace('simple.html');
}

// En ?debug ou ?apercu : on reste sur la page et on explique
function afficherPanne(raison, erreur) {
  const texte = 'Mode immersif indisponible — ' + String(raison);
  const statut = document.getElementById('entree-statut');
  if (statut) statut.textContent = texte;
  const p = document.createElement('p');
  p.setAttribute('role', 'alert');
  p.textContent = texte + (erreur && erreur.message ? ' · ' + erreur.message : '');
  p.style.cssText = 'position:fixed;left:50%;bottom:64px;z-index:120;transform:translateX(-50%);max-width:90vw;margin:0;padding:8px 14px;'
    + 'font:500 12px/1.6 "Outfit",system-ui,sans-serif;letter-spacing:.06em;color:#FFFFFF;text-align:center;'
    + 'background:rgba(14,17,24,.92);border:1px solid rgba(255,255,255,.14);box-shadow:0 12px 40px rgba(0,0,0,.45);';
  document.body.appendChild(p);
}

// ------------------------------------------------------------------ pont avec l'écran d'entrée

const NOMS = {
  progression: ['progression', 'setProgression', 'majProgression', 'progresser', 'chargement', 'setChargement'],
  pret: ['pret', 'setPret', 'chargementTermine', 'chargementFini', 'terminerChargement'],
  choix: ['attendreChoix', 'surChoix', 'onChoix', 'choix'],
  sortie: ['sortir', 'sortie', 'lancerIntro', 'demarrerIntro', 'quitter', 'fermer'],
};

// true / 'son' / { son: true } → avec le son
function lireSon(v) {
  if (v && typeof v === 'object') return !!(v.son ?? v.avecSon ?? v.audio);
  return v === true || v === 'son';
}

function creerPontEntree({ bus, contenu }) {
  const racine = document.getElementById('entree');
  const traces = racine ? Array.from(racine.querySelectorAll('.entree-trace')) : [];
  const roues = racine ? Array.from(racine.querySelectorAll('.entree-roue')) : [];
  const bandes = racine ? Array.from(racine.querySelectorAll('.entree-bande')) : [];
  const pct = document.getElementById('entree-pct');
  const statut = document.getElementById('entree-statut');
  let api = null;
  let pretFait = false, choisi = false, sortieFaite = false, rappel = null, pctAffiche = -1;

  function choisir(avecSon, source) {
    if (choisi || !pretFait) return;
    choisi = true;
    if (rappel) { try { rappel(!!avecSon, source); } catch (e) { console.error('[main] entrée', e); } }
  }

  // Clics en capture : le choix est vu même si entree.js arrête la propagation ; idempotent
  document.addEventListener('click', (e) => {
    const b = e.target && e.target.closest ? e.target.closest('#entrer-son, #entrer-silence') : null;
    if (b) choisir(b.id === 'entrer-son', 'clic');
  }, true);
  // Entrée vaut « Entrer », silencieux comme le bouton principal (sauf sur un contrôle focalisé)
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || choisi || !pretFait || e.altKey || e.ctrlKey || e.metaKey) return;
    if (racine && racine.hidden) return;
    const t = e.target;
    if (t && t.closest && t.closest('a[href], button, input, textarea, select, [role="button"]')) return;
    e.preventDefault();
    choisir(false, 'clavier');
  }, true);
  window.addEventListener('portfolio:entrer', (e) => choisir(lireSon(e && e.detail), 'evenement'));
  bus.addEventListener('entree:choix', (e) => choisir(lireSon(e && e.detail), 'evenement'));

  // Repli : dessin du chargement selon les états d'entree.css (ligne d'or en scaleX, rouleaux en %)
  function dessiner(f) {
    if (!racine) return;
    if (!racine.hasAttribute('data-trace')) racine.setAttribute('data-trace', '');
    for (const t of traces) t.style.transform = 'scaleX(' + f.toFixed(4) + ')';
    const n = Math.round(f * 100);
    if (n === pctAffiche) return;
    pctAffiche = n;
    const s = String(n).padStart(3, '0');
    bandes.forEach((b, k) => { b.style.transform = 'translateY(' + (-(+s[k] || 0) * 10) + '%)'; });
    roues.forEach((r, k) => { r.toggleAttribute('data-zero', k < 2 && s.slice(0, k + 1) === '0'.repeat(k + 1)); });
    if (pct) pct.setAttribute('aria-valuenow', String(n));
  }

  function cacher(force) {
    if (!racine || racine.hidden) return;
    if (force && !racine.hasAttribute('data-sortie')) {
      racine.setAttribute('data-sortie', '');
      setTimeout(() => { racine.hidden = true; }, 420);
      return;
    }
    racine.hidden = true;
  }

  // Repli : sortie de l'écran, simple fondu (0,3 s ; 0,6 s en mouvement réduit), sans flash
  function animerSortie(mode) {
    if (!racine) return;
    racine.setAttribute('data-choisi', '');
    racine.setAttribute('aria-busy', 'false');
    const doux = mode === 'reduite' || reduit;
    racine.style.setProperty('--sortie', doux ? '.6s' : (mode === 'aucune' ? '.35s' : '.3s'));
    setTimeout(() => racine.setAttribute('data-sortie', ''), doux || mode === 'aucune' ? 0 : 200);
    setTimeout(() => cacher(false), doux ? 650 : 560);
  }

  function progression(f) {
    f = clamp01(+f || 0);
    emettreFenetre('portfolio:progression', { fraction: f, pct: Math.round(f * 100) });
    emettreBus(bus, 'chargement', { fraction: f });
    if (api && api.progression) {
      try { api.progression(f); } catch (e) { console.warn('[main] entree.progression', e); }
      return;
    }
    dessiner(f);
  }

  function pret() {
    if (pretFait) return;
    progression(1);
    pretFait = true;
    html.setAttribute('data-entree-pret', '');
    if (statut) statut.textContent = 'Prêt';
    emettreFenetre('portfolio:pret', {});
    emettreBus(bus, 'entree:pret', {});
    if (api && api.pret) {
      try { api.pret(); return; } catch (e) { console.warn('[main] entree.pret', e); }
    }
    if (!racine) return;
    racine.setAttribute('data-pret', '');
    racine.setAttribute('aria-busy', 'false');
    const or = racine.querySelector('.entree-or');
    if (or) {
      or.style.transition = reduit ? 'none' : 'clip-path .5s cubic-bezier(.16,1,.3,1)';
      requestAnimationFrame(() => { or.style.clipPath = 'inset(0 0 0 0)'; });
    }
    racine.setAttribute('data-rempli', '');
    racine.setAttribute('data-choix', '');
  }

  function sortie({ son = false, mode = 'complete' } = {}) {
    if (sortieFaite) return;
    sortieFaite = true;
    choisi = true;
    html.setAttribute('data-phase', mode === 'aucune' ? 'site' : 'intro');
    emettreFenetre('portfolio:entree', { son, mode });
    emettreBus(bus, 'entree:sortie', { son, mode });
    let fait = false;
    if (api && api.sortie) {
      try { api.sortie({ son, mode, reduit }); fait = true; } catch (e) { console.warn('[main] entree.sortie', e); }
    }
    if (!fait) animerSortie(mode);
    // filet de sécurité : l'écran ne reste jamais devant le site
    setTimeout(() => cacher(true), mode === 'aucune' ? 900 : 1700);
  }

  async function lier() {
    let mod = null;
    try { mod = await import('./entree.js'); } catch (e) {
      console.warn('[main] entree.js indisponible : écran d’entrée minimal piloté par main.js.', e);
      return;
    }
    const cands = [];
    const ajouter = (o) => { if (o && (typeof o === 'object' || typeof o === 'function') && !cands.includes(o)) cands.push(o); };
    ajouter(mod.entree);
    if (mod.default && typeof mod.default === 'object') ajouter(mod.default);
    ajouter(mod);
    const trouver = (noms) => {
      for (const o of cands) {
        for (const n of noms) {
          try { if (estFn(o[n])) return o[n].bind(o); } catch (e) { /* rien */ }
        }
      }
      return null;
    };
    const lire = () => ({
      progression: trouver(NOMS.progression), pret: trouver(NOMS.pret),
      choix: trouver(NOMS.choix), sortie: trouver(NOMS.sortie),
    });
    let a = lire();
    if (!a.progression && !a.pret && !a.sortie) {
      // une fabrique (non auto-lancée) : on l'appelle une seule fois
      const fab = [mod.creerEntree, mod.initEntree, mod.init, estFn(mod.default) ? mod.default : null].find(estFn);
      if (fab) {
        try {
          let inst = fab({ bus, contenu, reduit });
          if (inst && estFn(inst.then)) inst = await inst;
          ajouter(inst);
          a = lire();
        } catch (e) { console.warn('[main] entree.js : la fabrique a échoué', e); }
      }
    }
    if (!a.progression && !a.pret && !a.sortie) {
      console.info('[main] entree.js ne publie pas d’API : main.js affiche le chargement.');
      return;
    }
    api = a;
    if (a.choix) {
      try {
        const r = a.choix((v) => choisir(lireSon(v), 'entree.js'));
        if (r && estFn(r.then)) r.then((v) => choisir(lireSon(v), 'entree.js'), () => {});
      } catch (e) { /* rien */ }
    }
    const pc = cands.find((o) => o.choix && estFn(o.choix.then));
    if (pc) pc.choix.then((v) => choisir(lireSon(v), 'entree.js'), () => {});
  }

  return {
    lier,
    progression,
    pret,
    sortie,
    surChoix(cb) { rappel = estFn(cb) ? cb : null; },
    marquerChoisi() { choisi = true; },
    get present() { return !!racine; },
  };
}

// ------------------------------------------------------------------ intro : états HTML (interface.css, phases)

function jeton(nom) {
  const l = (html.getAttribute('data-intro') || '').split(/\s+/).filter(Boolean);
  if (l.includes(nom)) return;
  l.push(nom);
  html.setAttribute('data-intro', l.join(' '));
}
// t réel de l'intro et sa durée (2,4 / 1,2 / 0,6 s) : titre à durée − 1,4 s (intro complète), chrome 0,4 s après
function majIntroHtml(t, duree, rapide) {
  const d = Number(duree) || 0;
  const tApp = d >= 2 ? d - 1.4 : (d > 1 ? 0.2 : 0);
  if (rapide && !html.hasAttribute('data-intro-rapide')) html.setAttribute('data-intro-rapide', '');
  if (t >= tApp || rapide) jeton('titre');
  if (t >= tApp + 0.4 || rapide) jeton('chrome');
}
function finIntroHtml() {
  jeton('titre');
  jeton('chrome');
  html.setAttribute('data-phase', 'site');
  setTimeout(() => html.removeAttribute('data-intro-rapide'), 450);
  ecrireStockage(CLES.intro, '1');
}

// ?c=<id> : identifiant de la v3, ou ancien identifiant de la v2 (alias), sinon −1
function indexDepart(c, IDS) {
  if (!c) return -1;
  const liste = Array.isArray(IDS) ? IDS : [];
  const id = Object.prototype.hasOwnProperty.call(ALIAS_CHAPITRES, c) ? ALIAS_CHAPITRES[c] : c;
  let i = liste.indexOf(id);
  if (i < 0) i = liste.indexOf(c);                            // moteur pas encore à jour : identifiant brut
  if (i < 0 && /^\d+$/.test(id)) {
    const n = +id;
    if (n >= 0 && n < liste.length) i = n;
  }
  return i;
}

// ------------------------------------------------------------------ démarrage

async function principal() {
  if (html.hasAttribute('data-bascule')) return;              // l'amorce d'index.html redirige déjà
  if (html.hasAttribute('data-robot')) return;                // moteur de recherche : la page reste en texte, sans 3D
  const gpu = sonderGPU();
  const raison = apercu ? (gpu.webgl2 ? null : 'pas de WebGL2') : raisonSimple(params, gpu);
  if (raison) { versSimple(raison); return; }
  const palier = detecterPalier(params, gpu);
  console.info('[main] palier ' + palier.palier + ' (' + palier.raison + ')' + (gpu.rendu ? ' · ' + gpu.rendu : ''));

  const canvas = document.getElementById('scene');
  if (!canvas) { versSimple('canvas#scene absent'); return; }
  const contenu = window.PORTFOLIO && typeof window.PORTFOLIO === 'object' ? window.PORTFOLIO : {};
  const bus = new EventTarget();
  const pont = creerPontEntree({ bus, contenu });
  pont.progression(0.01);
  const liaison = pont.lier();

  // three.js (via moteur.js), son et interface, en parallèle
  const [rMoteur, rSon, rInterface] = await Promise.allSettled([
    import('./moteur.js'), import('./son.js'), import('./interface.js'),
  ]);
  if (rMoteur.status !== 'fulfilled') { versSimple('moteur indisponible', rMoteur.reason); return; }
  const M = rMoteur.value;
  let son = null;
  if (rSon.status === 'fulfilled') son = rSon.value.son || rSon.value.default || null;
  else console.error('[main] son.js indisponible : le site reste muet.', rSon.reason);
  if (son && estFn(son.init)) { try { son.init({ bus, qualite: palier.palier }); } catch (e) { console.warn('[main] son.init', e); } }
  const creerInterface = rInterface.status === 'fulfilled' && estFn(rInterface.value.creerInterface) ? rInterface.value.creerInterface : null;
  if (!creerInterface) console.error('[main] interface.js indisponible : interface minimale.', rInterface.reason);
  await liaison;
  pont.progression(0.03);

  // ?c=<id> : démarrage direct sur un monde, sans intro (anciens identifiants acceptés : ?c=omega → contact)
  const depart = indexDepart(params.c, M.IDS);
  const modeIntro = depart >= 0 ? 'aucune' : reduit ? 'reduite' : (lireStockage(CLES.intro) ? 'courte' : 'complete');

  let moteur;
  try {
    moteur = M.creerMoteur({
      canvas, contenu, bus, son, params,
      debug: params.debug,
      qualite: palier.palier,
      qualiteForcee: palier.force,
      dpr: dprMaximal(palier.palier),
      depart: depart >= 0 ? depart : 0,
      intro: modeIntro,
      ui: (metas) => {
        if (creerInterface) {
          try {
            const ui = creerInterface({ contenu, bus, chapitres: metas, son });
            if (ui) return ui;
          } catch (e) { console.error('[main] interface.js : échec, interface minimale.', e); }
        }
        return M.creerUIMinimale({ bus });
      },
    });
  } catch (e) { versSimple('WebGL indisponible', e); return; }
  try { window.alphaSite = { bus, moteur, son }; } catch (e) { /* rien */ }

  try {
    await moteur.construire((f) => pont.progression(0.03 + 0.97 * f));
  } catch (e) { versSimple('construction impossible', e); return; }

  // Le choix démarre tout dans le geste : l'AudioContext l'exige. Aucun effet sonore d'entrée.
  const entrer = (avecSon) => {
    if (avecSon && son) {
      try { if (estFn(son.demarrer)) son.demarrer(true); } catch (e) { console.warn('[main] son', e); }
    }
    pont.sortie({ son: !!avecSon, mode: modeIntro });
    moteur.demarrer({ intro: modeIntro, surIntro: majIntroHtml, surFin: finIntroHtml });
  };

  if (depart >= 0 || !pont.present) {
    pont.pret();
    pont.marquerChoisi();
    entrer(false);
    return;
  }
  pont.surChoix(entrer);
  pont.pret();
}

principal().catch((e) => versSimple('erreur au démarrage', e));
