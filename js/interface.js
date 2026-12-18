import { creerPoseFleche } from './util/fleche-ligne.js';
// =====================================================================================================
//  js/interface.js : l'interface HTML du site immersif (SPEC_V3 §5, §6.6)
//
//  Remplit le DOM d'index.html depuis contenu.js (window.PORTFOLIO) et pilote ses états selon le
//  contrat d'interface.css :
//    <html data-monde="<id>" data-cote="gauche|droite">   monde courant (accents CSS) et côté du texte
//    section.chapitre.actif / .sortie        bloc visible (plage meta.contenu) / sortie en cours
//    .sous-etape.actif                       sous-étape de la station la plus proche (Code, Depth Blitz, Vidéo, Design)
//    #rail li.actif + aria-current           ligne active du rail (6 lignes de 34 px)
//    #fiche, #menu-mobile                    [hidden] retiré = ouvert ; .fermee pendant le fondu
//    #curseur                                .lien .objet .presse .glisse .cache ; position en `translate`
//    .ancre                                  translate3d en ligne, .gauche, .cachee, .actif ; .ancre--legende
//    #toast                                  visible dès qu'il contient du texte
//    <html data-phase data-intro data-intro-rapide>   entrée → intro (titre, chrome) → site
//
//  Aucune dépendance : three n'est pas importé (projection des ancres faite à la main).
//  Tout élément du contrat absent du HTML est recréé avec la même structure (repli défensif).
// =====================================================================================================

const NS_SVG = 'http://www.w3.org/2000/svg';
const NS_XLINK = 'http://www.w3.org/1999/xlink';
const EASE = 'cubic-bezier(.16,1,.3,1)';
// OMEGA (sombre) : le Trait est désormais toujours jaune étincelant (état « etincelant » de util/trait.js) ;
// l'interface (point du curseur, pointe du rail) garde ce jaune quelle que soit la couleur proposée par un monde.
const COULEUR_TRAIT_DEFAUT = '#FFD60A';

// Clés de localStorage, préfixe « pp3. » (toujours lues et écrites dans un try/catch)
const CLES = {
  simple: 'pp3.simple',          // « 1 » : la version simple a été choisie (lu par l'amorce d'index.html)
  eclairs: 'pp3.eclairs',        // 'attenues' | 'pleins' : effets de passage
  intro: 'pp3.intro.vue',        // intro déjà vue (intro courte de 1,2 s)
};

// Table des mondes (§6.1), identique à META_DEFAUT du moteur ; fusionnée avec les meta[] reçues.
// Accent et fond : ceux de MONDES (util/studio.js, charte sombre) ; accueil et Contact en nuit.
const CHAPITRES_DEFAUT = [
  { id: 'hub',        numero: '00', nom: 'Accueil',        libelle: 'ACCUEIL',        lettre: '', hauteurVh: 200, stations: [0.12],                         contenu: [0, 0.24],    raccord: null, decalageCadre: 0.10, accent: '#FFFFFF', fond: '#08090D' },
  { id: 'code',       numero: '01', nom: 'Code',           libelle: 'CODE',           lettre: '', hauteurVh: 360, stations: [0.16, 0.34, 0.52, 0.70, 0.80], contenu: [0.10, 0.88], raccord: null, decalageCadre: 0.12, accent: '#5865F2', fond: '#5865F2' },
  { id: 'depthblitz', numero: '02', nom: 'Depth Blitz',    libelle: 'DEPTH BLITZ',    lettre: '', hauteurVh: 320, stations: [0.165, 0.3525, 0.54],          contenu: [0.10875, 0.5925], raccord: null, decalageCadre: 0.10, accent: '#62C9F5', fond: '#62C9F5' },
  { id: 'video',      numero: '03', nom: 'Vidéo & chaîne', libelle: 'VIDÉO & CHAÎNE', lettre: '', hauteurVh: 270, stations: [0.22, 0.46, 0.69],             contenu: [0.145, 0.745], raccord: null, decalageCadre: 0.10, accent: '#7A0B12', fond: '#7A0B12' },
  { id: 'design',     numero: '04', nom: 'Design & 3D',    libelle: 'DESIGN & 3D',    lettre: '', hauteurVh: 360, stations: [0.156, 0.351, 0.546, 0.741], contenu: [0.10, 0.87], raccord: null, decalageCadre: 0.12, accent: '#8A1552', fond: '#8A1552' },
  { id: 'contact',    numero: '05', nom: 'Contact',        libelle: 'CONTACT',        lettre: '', hauteurVh: 150, stations: [0.62],                         contenu: [0.25, 1.0],  raccord: null, decalageCadre: 0,    accent: '#FFFFFF', fond: '#08090D' },
];

// Textes définitifs (§5.5) : secours uniquement, si index.html ne les fournit pas
const TEXTES = {
  hub: {
    role: 'Étudiant en BUT MMI, 2ᵉ année',
    texte: 'Je crée des sites web, des jeux et des vidéos.',
  },
  code: { surtitre: '01 — Développement', texte: 'Sites et jeux web en HTML, CSS et JavaScript\u00a0; jeu mobile en C# sous Unity.' },
  depthblitz: {
    surtitre: '02 — Jeu mobile',
    texte: 'Shoot’em up mobile sous-marin, conçu et développé seul sous Unity.',
    attente: 'Le jeu est terminé et sort bientôt\u00a0: la bande-annonce et d’autres vidéos arriveront ici.',
  },
  video: {
    surtitre: '03 — Vidéo',
    texte: 'Vidéos YouTube et formats courts TikTok, du tournage au montage.',
    texteDebut: 'Vidéos YouTube depuis {an} et formats courts TikTok, du tournage au montage.',   // contenu.chiffres.youtubeDebut
    savoirFaire: 'Montage, rythme et habillage de vidéos YouTube et de Shorts.',
    aVenir: 'Miniatures et liens à venir.',
  },
  design: {
    surtitre: '04 — Design & 3D',
    texte: 'Identités visuelles, logos et modélisation 3D sous Blender.',
    // OMEGA (18/12) : k2 logos, k3 rendus Blender (repli si contenu.design manque)
    logos: { type: 'Logos', titre: 'Ordness et BAE', tags: 'Logo · Évolution · E-sport',
      texte: 'Ordness\u00a0: le logo de mon serveur Minecraft (2025), devenu celui de mon studio indépendant (2026). BAE\u00a0: ma structure e-sport Minecraft (2020 – 2021), avec des tournois à cash prize.' },
    rendus: { type: '3D', titre: 'Rendus Blender', tags: 'Blender',
      texte: 'Deux rendus réalisés sous Blender\u00a0: le premier en 3\u00a0h\u00a042, le second en 2\u00a0h\u00a003.' },
  },
  contact: {
    surtitre: '05 — Contact',
    texte: 'Je recherche un stage de 2ᵉ année de BUT MMI, en développement en priorité, ouvert à la vidéo, au design et à la 3D.',
  },
};
const PASTILLE_STATUT = 'En recherche de stage en développement';
const FAITS_DB = '3 biomes · 15 boss · 7 sous-marins · bientôt sur Google Play et l’App Store';
const ROLE_DB = 'Développeur solo — Studio Ordness';
// Depth Blitz k0 : le jeu en chiffres (faits d'index.html), recréés seulement si le HTML ne les porte pas
const CHIFFRES_DB = [['3', 'biomes'], ['15', 'boss'], ['7', 'sous-marins']];
const OUTILS_CODE = 'HTML · CSS · JavaScript · C# · C++ · Python · Unity · A-Frame · Phaser 3 · Tiled';
// Mondes dont le texte est découpé en sous-étapes (une par station)
const MONDES_ETAPES = ['code', 'depthblitz', 'video', 'design'];
// Légendes des portails de l'accueil (§5.5) : numéro et nom à l'encre, puis une ligne de description
const LEGENDES = {
  code: 'Sites, jeux web, Unity',
  depthblitz: 'Jeu mobile sous Unity',
  video: 'YouTube et TikTok',
  design: 'Identités visuelles, Blender',
  contact: 'Stage, CV et liens',
};
// Légende de sortie (« Suivant · 02 Depth Blitz ») : montrée seulement à moins de cette distance de vue (m)
const PROFONDEUR_SORTIE = 36;
const RESEAUX = [['linkedin', 'LinkedIn'], ['github', 'GitHub'], ['youtube', 'YouTube'], ['tiktok', 'TikTok'], ['instagram', 'Instagram']];
// Chaînes qui existent (leurs chiffres sont dans contenu.chiffres) : « Bientôt » tant que leur lien est vide (§5.4) ;
// les autres réseaux restent absents tant qu'ils sont vides
const RESEAUX_BIENTOT = ['youtube', 'tiktok'];
// Boutons du jeu (fiche, Depth Blitz k2) : lien vide → état « Bientôt », visible mais inactif
const LIENS_JEU = [
  { cle: 'site', logo: 'globe', nom: 'Site du jeu', haut: 'Site officiel' },
  { cle: 'googlePlay', logo: 'googleplay', nom: 'Google Play', haut: 'Disponible sur' },
  { cle: 'appStore', logo: 'appstore', nom: 'App Store', haut: 'Disponible sur' },
  { cle: 'pc', logo: 'pc', nom: 'PC', haut: 'Télécharger sur' },
];

// ---------------------------------------------------------------------------------------- logos
// Logos redessinés en tracés simples, fidèles aux proportions des originaux. Les plateformes
// (YouTube, TikTok, Google Play, App Store) gardent leurs couleurs officielles, en petit ; les
// logiciels sont à la couleur du texte (currentColor, blanc sur le thème sombre). Injectés une fois
// dans un sprite (symboles #logo-<clé>), puis appelés par <use>.
// OMEGA (sombre) : la note TikTok passe en blanc (version officielle sur fond sombre) ; les glyphes posés sur
// un aplat currentColor (HTML, CSS, JS) passent en nuit #08090D, sinon blanc sur blanc.
// OMEGA (sombre) : Outfit partout, y compris dans les monogrammes des logos (graisse maximale chargée : 800)
const POLICE_LOGO = `font-family="Outfit,system-ui,sans-serif" font-weight="800"`;
const NOTE_TIKTOK = 'M12.4 2.5H15.5C15.5 5.3 17.6 7.5 20.4 7.6V10.8C18.6 10.8 16.9 10.2 15.5 9.2V15.4A6.2 6.2 0 1 1 9.3 9.2V12.3A3.1 3.1 0 1 0 12.4 15.4Z';
const BOUCLIER = 'M3.6 2 5.2 19.9 12 22 18.8 19.9 20.4 2Z';
const LOGOS = {
  youtube: ['0 0 28 20', '<path fill="#FF0033" d="M27.4 3.1C27.1 1.9 26.1.9 24.9.6 22.7 0 14 0 14 0S5.3 0 3.1.6C1.9.9.9 1.9.6 3.1 0 5.3 0 10 0 10s0 4.7.6 6.9c.3 1.2 1.3 2.2 2.5 2.5C5.3 20 14 20 14 20s8.7 0 10.9-.6c1.2-.3 2.2-1.3 2.5-2.5.6-2.2.6-6.9.6-6.9s0-4.7-.6-6.9Z"/><path fill="#FFF" d="M11.2 14.3 18.4 10 11.2 5.7Z"/>'],
  tiktok: ['0 0 24 24', `<path fill="#25F4EE" transform="translate(-.9 -.9)" d="${NOTE_TIKTOK}"/><path fill="#FE2C55" transform="translate(.9 .9)" d="${NOTE_TIKTOK}"/><path fill="#FFFFFF" d="${NOTE_TIKTOK}"/>`],
  unity: ['0 0 24 24', '<path fill="currentColor" opacity=".2" d="M12 3 19.8 7.5 12 12 4.2 7.5Z"/><g fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 3 19.8 7.5V16.5L12 21 4.2 16.5V7.5Z"/><path d="M4.2 7.5 12 12 19.8 7.5M12 12V21"/></g>'],
  blender: ['0 0 24 24', '<g fill="none" stroke="currentColor" stroke-width="2.7" stroke-linecap="round"><circle cx="14.6" cy="13.9" r="5.6"/><path d="M13.6 8.3 3.2 7.1"/><path d="M9.4 12.2 5.2 13"/></g><circle cx="14.6" cy="13.9" r="2.5" fill="currentColor"/>'],
  photoshop: ['0 0 24 24', `<rect x="2.5" y="2.5" width="19" height="19" rx="4.2" fill="currentColor" fill-opacity=".14" stroke="currentColor" stroke-width="1.6"/><text x="12" y="15.9" text-anchor="middle" font-size="9.4" fill="currentColor" ${POLICE_LOGO}>Ps</text>`],
  aftereffects: ['0 0 24 24', `<rect x="2.5" y="2.5" width="19" height="19" rx="4.2" fill="currentColor" fill-opacity=".14" stroke="currentColor" stroke-width="1.6"/><text x="12" y="15.9" text-anchor="middle" font-size="9.4" fill="currentColor" ${POLICE_LOGO}>Ae</text>`],
  capcut: ['0 0 24 24', '<rect x="2.5" y="4.5" width="19" height="15" rx="3.6" fill="none" stroke="currentColor" stroke-width="2"/><path fill="currentColor" d="M6.4 8.4 11.3 12 6.4 15.6ZM17.6 8.4 12.7 12 17.6 15.6Z"/>'],
  html5: ['0 0 24 24', `<path fill="currentColor" d="${BOUCLIER}"/><path fill="#08090D" fill-opacity=".14" d="M12 3.6V20.3L17.4 18.7 18.8 3.6Z"/><path fill="#08090D" d="M7.4 6.2H16.6L16.4 8.4H9.8L10 10.7H16.2L15.6 17 12 18 8.4 17 8.2 14.3H10.3L10.4 15.4 12 15.9 13.6 15.4 13.8 12.9H8.1Z"/>`],
  css3: ['0 0 24 24', `<path fill="currentColor" d="${BOUCLIER}"/><path fill="#08090D" fill-opacity=".14" d="M12 3.6V20.3L17.4 18.7 18.8 3.6Z"/><path fill="#08090D" d="M7.6 6.2H16.6L15.6 17 12 18 8.4 17 8.2 14.3H10.3L10.4 15.4 12 15.9 13.6 15.4 13.8 12.9H8.6L8.4 10.7H14L14.2 8.4H7.8Z"/>`],
  js: ['0 0 24 24', `<rect x="2.5" y="2.5" width="19" height="19" rx="2.4" fill="currentColor"/><text x="19.6" y="19" text-anchor="end" font-size="8.8" fill="#08090D" ${POLICE_LOGO}>JS</text>`],
  csharp: ['0 0 24 24', `<path fill="currentColor" fill-opacity=".14" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" d="M12 2.3 20.4 7.15V16.85L12 21.7 3.6 16.85V7.15Z"/><text x="12" y="15.4" text-anchor="middle" font-size="8" fill="currentColor" ${POLICE_LOGO}>C#</text>`],
  googleplay: ['0 0 24 24', '<path fill="#1E9BFF" d="M4.2 2.6 12.6 12 4.2 21.4Z"/><path fill="#00E676" d="M4.2 2.6 16.4 9.6 12.6 12Z"/><path fill="#FFC400" d="M16.4 9.6 20.6 12 16.4 14.4 12.6 12Z"/><path fill="#FF3D48" d="M12.6 12 16.4 14.4 4.2 21.4Z"/>'],
  appstore: ['0 0 24 24', '<rect x="2" y="2" width="20" height="20" rx="4.6" fill="#1A8CF6"/><path fill="#FFF" fill-opacity=".14" d="M2 6.6C2 4.1 4.1 2 6.6 2H17.4C19.9 2 22 4.1 22 6.6V9C15 7.4 9 7.4 2 9Z"/><g fill="none" stroke="#FFF" stroke-width="1.7" stroke-linecap="round"><path d="M13.3 5.9 7.7 15.6M10.7 5.9 16.3 15.6M6.4 13.1H17.6M7 17.4 6.4 18.4M17 17.4 17.6 18.4"/></g>'],
  globe: ['0 0 24 24', '<g fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="3.9" ry="9"/><path d="M3.4 9H20.6M3.4 15H20.6"/></g>'],
  pc: ['0 0 24 24', '<g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><rect x="2.6" y="4" width="18.8" height="12.6" rx="1.6"/><path d="M9 20.4H15M12 16.6V20.4"/></g>'],
  manette: ['0 0 24 24', '<path fill="currentColor" fill-opacity=".14" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" d="M7.2 7H16.8C19.3 7 21 9 21.4 11.6L22 15.6C22.3 17.6 20.4 19 18.7 17.8L16 15.8H8L5.3 17.8C3.6 19 1.7 17.6 2 15.6L2.6 11.6C3 9 4.7 7 7.2 7Z"/><path fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" d="M7.6 10.2V13.4M6 11.8H9.2"/><circle cx="16" cy="10.6" r="1.1" fill="currentColor"/><circle cx="17.9" cy="12.8" r="1.1" fill="currentColor"/>'],
  image: ['0 0 24 24', '<g fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"><rect x="3" y="4.5" width="18" height="15" rx="1.5"/><path d="M3.6 17 9 11.6 13 15.6 15.6 13 20.4 17.8"/><circle cx="16" cy="9" r="1.6"/></g>'],
  lecture: ['0 0 24 24', '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.5"/><path fill="currentColor" d="M10 8.2 16 12 10 15.8Z"/>'],
  telephone: ['0 0 24 24', '<g fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><rect x="7" y="2.5" width="10" height="19" rx="2.2"/><path d="M10.6 5H13.4"/></g>'],
  courrier: ['0 0 24 24', '<g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><rect x="2.8" y="5" width="18.4" height="14" rx="1.8"/><path d="M3.6 6.2 12 12.8 20.4 6.2"/></g>'],
};

// Logiciels reconnus dans un nom libre (« HTML · CSS · JavaScript » → html5, css3, js)
function clesLogos(nom) {
  const s = String(nom == null ? '' : nom).toLowerCase();
  const cles = [];
  const t = (re, k) => { if (re.test(s) && !cles.includes(k)) cles.push(k); };
  t(/unity/, 'unity');
  t(/blender/, 'blender');
  t(/photoshop/, 'photoshop');
  t(/after\s*effects?/, 'aftereffects');
  t(/cap\s*cut/, 'capcut');
  t(/c#|c-sharp|csharp/, 'csharp');
  t(/html/, 'html5');
  t(/(^|[^a-z])css/, 'css3');
  t(/javascript|(^|[^a-z])js($|[^a-z])/, 'js');
  t(/youtube/, 'youtube');
  t(/tiktok/, 'tiktok');
  return cles;
}
const SOUS_MARIN = ['assets/depth-blitz-sub.webp', 'assets/depth-blitz-sub.png'];   // WebP 29 Ko, PNG 269 Ko en repli
const MICRO_PIED = 'Paul Pouyadoux · Portfolio 2026';

// ---------------------------------------------------------------------------------------- outils

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const pad2 = (n) => String(n).padStart(2, '0');
const texte = (v) => (v == null ? '' : String(v).trim());
const tableau = (v) => (Array.isArray(v) ? v : []);

// Lien sûr : refuse les schémas exécutables
function lienSur(u) {
  const s = texte(u);
  return s && !/^(javascript|data|vbscript):/i.test(s) ? s : '';
}
const estExterne = (u) => /^https?:\/\//i.test(u);

// Capitales françaises ; « 2e » devient « 2ᵉ » (lettre modificatrice qui reste en minuscule)
function majuscules(s) {
  return texte(s).replace(/(\d)(ème|eme|e)(?![a-zà-ÿ])/gi, '$1ᵉ').toLocaleUpperCase('fr-FR');
}
// « 2e » → « 2ᵉ » sans changer la casse
function exposants(s) {
  return texte(s).replace(/(\d)(ème|eme|e)(?![a-zà-ÿ])/gi, '$1ᵉ');
}

// « 25 k » → 25000, « 2,4 M » → 2400000, « 12 480 » → 12480, "" → 0
function parseNombre(s) {
  const t = texte(s).toLowerCase().replace(/[\s\u00a0\u202f]/g, '');
  const m = t.match(/^(\d[\d.,]*)([km])?/);
  if (!m) return 0;
  let n = m[1];
  if (!m[2] && /^\d{1,3}([.,]\d{3})+$/.test(n)) n = n.replace(/[.,]/g, '');
  else n = n.replace(/,/g, '.');
  let v = parseFloat(n);
  if (!Number.isFinite(v)) return 0;
  if (m[2] === 'k') v *= 1e3;
  else if (m[2] === 'm') v *= 1e6;
  return Math.round(v);
}

// Liste d'outils : tableau, ou chaîne séparée par « · », « , » ou « | »
function listeOutils(v) {
  const brut = Array.isArray(v) ? v.join(' · ') : texte(v);
  return brut.split(/\s*[·,|]\s*/).map(texte).filter(Boolean);
}

const stock = {
  lire(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } },
  ecrire(k, v) {
    try {
      if (v == null) window.localStorage.removeItem(k);
      else window.localStorage.setItem(k, String(v));
    } catch (e) { /* stockage indisponible : sans conséquence */ }
  },
};

function media(q) {
  try { return window.matchMedia(q); } catch (e) { return { matches: false, addEventListener() {} }; }
}
function surChangement(mq, fn) {
  try { mq.addEventListener('change', fn); } catch (e) { try { mq.addListener(fn); } catch (e2) { /* ancien navigateur */ } }
}

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const echapperSel = (s) => (typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(s) : String(s).replace(/["\\]/g, '\\$&'));

// Crée un élément : h('a', { class, href, text, html, style }, enfants…)
function h(tag, attrs, ...enfants) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const k of Object.keys(attrs)) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'html') el.innerHTML = v;            // réservé aux constantes de ce fichier
      else if (k === 'style') el.style.cssText = v;
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  for (const e of enfants.flat(3)) {
    if (e == null || e === false || e === '') continue;
    el.append(e.nodeType ? e : String(e));
  }
  return el;
}
function hs(tag, attrs) {
  const el = document.createElementNS(NS_SVG, tag);
  if (attrs) for (const k of Object.keys(attrs)) el.setAttribute(k, String(attrs[k]));
  return el;
}
// Image avec repli (variante allégée absente → original)
function image(src, secours, attrs) {
  const img = h('img', Object.assign({ src, decoding: 'async' }, attrs || {}));
  if (secours && secours !== src) {
    const f = () => { img.removeEventListener('error', f); img.src = secours; };
    img.addEventListener('error', f);
  }
  return img;
}
function cacher(el, oui) { if (el) el.hidden = !!oui; }
function fleche(f) { return h('span', { class: 'fleche' + (f === '↗' || f === '↑' ? ' fleche-haut' : ''), 'aria-hidden': 'true' }, f); }
// Lien ou bouton texte fléché (primitive .lien de base.css)
function lienFleche(tag, libelle, f, attrs) {
  const el = h(tag, Object.assign({ class: 'lien lien-fleche' }, attrs || {}), libelle);
  if (f) el.append(' ', fleche(f));
  if (tag === 'button' && !el.hasAttribute('type')) el.type = 'button';
  return el;
}
// Pose (ou retire) l'adresse d'un lien ; les liens externes s'ouvrent dans un nouvel onglet
function lier(a, url, opts) {
  if (!a) return;
  const o = opts || {};
  if (!url) { a.removeAttribute('href'); return; }
  a.setAttribute('href', url);
  if (o.download) a.setAttribute('download', '');
  if (estExterne(url)) { a.target = '_blank'; a.rel = o.rel || 'noopener'; }
  else if (!o.download) { a.removeAttribute('target'); }
}
function anime(el, images, opts) {
  if (!el || typeof el.animate !== 'function') return null;
  try { return el.animate(images, Object.assign({ easing: EASE, fill: 'backwards' }, opts)); } catch (e) { return null; }
}
const reflow = (el) => { if (el) void el.offsetWidth; };

// Propriété CSS `translate` (indépendante de scale/rotate posés par interface.css)
const AVEC_TRANSLATE = (() => { try { return !!(window.CSS && CSS.supports && CSS.supports('translate', '1px 1px')); } catch (e) { return false; } })();
function placer(el, x, y) {
  if (AVEC_TRANSLATE) el.style.translate = `${x}px ${y}px`;
  else el.style.transform = `translate3d(${x}px,${y}px,0)`;
}

// ---------------------------------------------------------------------------------------- styles
// Feuille complémentaire : seulement ce qu'interface.css ne connaît pas (éléments générés ici),
// plus quelques replis à spécificité nulle (:where) si interface.css manquait. Insérée en tête de
// <head> : à égalité, toute autre feuille l'emporte. Thème sombre, police Outfit, sans contour de lettres.
const STYLES = `
.ui-sr{position:absolute!important;width:1px!important;height:1px!important;padding:0!important;margin:-1px!important;overflow:hidden!important;clip:rect(0 0 0 0)!important;clip-path:inset(50%)!important;white-space:nowrap!important;border:0!important}
.fiche-statut{margin-top:-8px;font-family:var(--f-mono,"Outfit",sans-serif);font-size:.75rem;font-weight:500;line-height:1.6;letter-spacing:.08em;text-transform:uppercase;color:var(--argent,#C4C9D4)}
.fiche-faits{font-family:var(--f-mono,"Outfit",sans-serif);font-size:.75rem;font-weight:500;line-height:1.7;letter-spacing:.08em;text-transform:uppercase;color:var(--or,#FFD60A)}
.fiche-vignettes{display:flex;flex-wrap:wrap;gap:8px;margin-top:-4px}
.fiche-vignettes button{width:46px;height:74px;padding:0;border:1px solid var(--ligne,rgba(255,255,255,.14));background:#12151C;opacity:.7;transition:opacity .25s,border-color .25s}
.fiche-vignettes button:hover{opacity:.9}
.fiche-vignettes button[aria-current="true"]{border-color:var(--ivoire,#FFFFFF);opacity:1}
.fiche-vignettes img{display:block;width:100%;height:100%;object-fit:cover}
.fiche-couv{margin:8px 0 4px}
.ui-couv{position:relative;display:grid;place-items:center;aspect-ratio:16/10;overflow:hidden;border:1px solid var(--ligne,rgba(255,255,255,.14));background:#12151C repeating-linear-gradient(35deg,rgba(255,255,255,.04) 0 1px,transparent 1px 7px)}
.ui-couv::before{content:"";position:absolute;inset:14px;border:1px dashed rgba(255,255,255,.3);pointer-events:none;z-index:2}
.ui-couv-init{position:relative;font-family:var(--f-texte,"Outfit",sans-serif);font-weight:500;font-size:min(24vh,170px);line-height:1;color:rgba(255,255,255,.1);z-index:1}
.ui-couv-num{position:absolute;left:30px;bottom:24px;font-family:var(--f-mono,"Outfit",sans-serif);font-size:.75rem;letter-spacing:.08em;color:var(--argent,#C4C9D4);z-index:3}
.ui-couv[data-motif="360"]::after{content:"";position:absolute;width:54%;aspect-ratio:1;border-radius:50%;background:repeating-conic-gradient(rgba(255,255,255,.45) 0 .7deg,transparent .7deg 10deg);-webkit-mask:radial-gradient(closest-side,transparent 82%,#000 83%);mask:radial-gradient(closest-side,transparent 82%,#000 83%)}
.ui-couv[data-motif="tuiles"]::after{content:"";position:absolute;inset:14px;background-image:linear-gradient(rgba(255,255,255,.12) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.12) 1px,transparent 1px);background-size:6.25% 10%}
.ui-couv-chemin{position:absolute;inset:14px;width:calc(100% - 28px);height:calc(100% - 28px);fill:none;stroke:var(--ivoire,#FFFFFF);stroke-width:1}
.ui-couv-chemin path{vector-effect:non-scaling-stroke}
.ui-couv-mdp{position:absolute;inset:32px 34px;margin:0;font-family:var(--f-mono,"Outfit",sans-serif);font-size:12px;line-height:1.55;letter-spacing:.32em;color:rgba(255,255,255,.22);white-space:pre;overflow:hidden}
.ui-couv-mdp b{font-weight:500;color:var(--ivoire,#FFFFFF)}
.ui-couv[data-motif="motdepasse"] .ui-couv-init,.ui-couv[data-motif="360"] .ui-couv-init{font-size:min(14vh,96px)}
:where(#curseur){position:fixed;left:0;top:0;pointer-events:none;z-index:90}
:where(#curseur .point,#curseur .anneau,#curseur .libelle){position:fixed;left:0;top:0;pointer-events:none}
:where(#curseur .point){width:4px;height:4px;margin:-2px 0 0 -2px;border-radius:50%;background:var(--trait,#FFD60A)}
:where(#curseur .anneau){width:30px;height:30px;margin:-15px 0 0 -15px;border:1px solid rgba(255,255,255,.5);border-radius:50%}
:where(#curseur.cache) *{opacity:0}
:where(.ancre.cachee){visibility:hidden;opacity:0}
@media print{#chrome,#rail,#ancres,#curseur,#fiche,#menu-mobile,#toast{display:none!important}}
`;

function injecterStyles() {
  if (document.getElementById('ui-styles-interface')) return;
  const st = document.createElement('style');
  st.id = 'ui-styles-interface';
  st.textContent = STYLES;
  const tete = document.head || document.documentElement;
  tete.insertBefore(st, tete.firstChild);
}

// ---------------------------------------------------------------------------------------- titres
// Structure attendue par interface.css : .titre .mot > span (style --i = rang du mot).
// Le HTML d'index.html la fournit déjà ; on ne découpe que les titres recréés en secours.
function decouperMots(titre) {
  if (!titre || titre.querySelector('img, svg')) return;
  const mots = $$('.mot', titre);
  if (mots.length) {
    mots.forEach((m, k) => { if (!m.style.getPropertyValue('--i')) m.style.setProperty('--i', String(k)); });
    return;
  }
  let k = 0;
  (function parcourir(noeud) {
    for (const n of Array.from(noeud.childNodes)) {
      if (n.nodeType === 3) {
        const morceaux = n.textContent.split(/(\s+)/);
        if (!morceaux.some((m) => m && !/^\s+$/.test(m))) continue;
        const frag = document.createDocumentFragment();
        for (const m of morceaux) {
          if (!m) continue;
          if (/^\s+$/.test(m)) { frag.append(document.createTextNode(' ')); continue; }
          frag.append(h('span', { class: 'mot', style: `--i:${k++}` }, h('span', {}, m)));
        }
        n.replaceWith(frag);
      } else if (n.nodeType === 1 && !/^(BR|IMG|SVG|svg)$/.test(n.tagName) && !n.classList.contains('visuellement-cache') && !n.classList.contains('sr-only')) {
        parcourir(n);
      }
    }
  })(titre);
}

// ---------------------------------------------------------------------------------------- module

export function creerInterface({ contenu, bus, chapitres, son } = {}) {
  const C = contenu && typeof contenu === 'object' ? contenu : (window.PORTFOLIO || {});
  const BUS = bus && typeof bus.addEventListener === 'function' ? bus : new EventTarget();
  let SON = son || null;
  const racine = document.documentElement;
  const corps = document.body || racine;

  injecterStyles();

  // ----- métadonnées des mondes
  const listeMetas = Array.isArray(chapitres) ? chapitres.map((x) => (x && x.meta) || x) : [];
  const metas = CHAPITRES_DEFAUT.map((d, i) => {
    const m = listeMetas.find((x) => x && (x.id === d.id || (x.id == null && x.index === i))) || null;
    const r = Object.assign({}, d, m || {}, { index: i, id: d.id });
    if (!texte(r.numero)) r.numero = pad2(i);
    if (!texte(r.nom)) r.nom = d.nom;
    return r;
  });
  const N = metas.length;
  const DERNIER = pad2(N - 1);                      // « 05 »
  // Identifiant (ou index) → index ; −1 si inconnu (un data-aller périmé ne renvoie jamais à l'accueil)
  const idVersIndex = (v) => {
    const s = String(v == null ? '' : v).replace(/^#/, '').trim();
    if (typeof v === 'number' || /^\d+$/.test(s)) {
      const n = Math.round(+s);
      if (Number.isFinite(n)) return clamp(n, 0, N - 1);
    }
    const k = s ? metas.findIndex((m) => m.id === s) : -1;
    if (k < 0) console.warn('[interface] monde inconnu : « ' + s + ' » (ignoré)');
    return k;
  };

  // ----- données (valeurs vides = élément masqué)
  const L = (C.liens && typeof C.liens === 'object') ? C.liens : {};
  const CH = (C.chiffres && typeof C.chiffres === 'object') ? C.chiffres : {};
  const DB = (C.depthBlitz && typeof C.depthBlitz === 'object') ? C.depthBlitz : {};
  const PROJETS = tableau(C.projets).filter((p) => p && texte(p.titre)).slice(0, 6);
  const PROJETS_CODE = PROJETS.filter((p) => texte(p.monde).toLowerCase() === 'code').slice(0, 3);
  const CAPTURES = tableau(DB.captures).map(lienSur).filter(Boolean);
  const EMAIL = /@/.test(texte(C.email)) ? texte(C.email) : '';
  const CV = lienSur(C.cv);
  const NOM = texte(C.nom) || 'Paul Pouyadoux';

  // ----- stations
  const STATIONS = metas.map((m) => {
    let s = m.stations;
    if (typeof s === 'function') { try { s = s(C); } catch (e) { s = null; } }
    if (!Array.isArray(s) || !s.length) s = [0];
    s = s.map(Number).filter(Number.isFinite).map((x) => clamp(x, 0, 1)).sort((a, b) => a - b);
    return s.length ? s : [0];
  });
  const plage = (i) => {
    const c = metas[i] && metas[i].contenu;
    return Array.isArray(c) && c.length === 2 ? [Number(c[0]) || 0, Number.isFinite(+c[1]) ? +c[1] : 1] : [0, 1];
  };

  // ----- préférences et médias
  const mqReduit = media('(prefers-reduced-motion: reduce)');
  const mqFin = media('(pointer: fine)');
  const mqMobile = media('(max-width: 767px)');
  const reduit = () => !!mqReduit.matches;
  let attenue = (() => {
    const v = stock.lire(CLES.eclairs);
    if (v === 'attenues') return true;
    if (v === 'pleins') return false;
    return reduit();
  })();

  // ----- état (tout est déclaré ici, avant les fonctions qui le lisent)
  let courant = -1;
  let Gc = 0;
  let pCourant = 0;
  let annonceActive = false;
  const etatSection = new Array(N).fill(-1);       // -1 inconnu, 0 caché, 1 visible, 2 sortie
  const sous = new Array(N).fill(-1);              // sous-étape active (Code : station la plus proche)
  let derniereCible = null;
  let ficheEtat = null;
  let ficheRetour = null;
  let ficheMinuteur = 0;
  let menuMobileOuvert = false;
  let menuMobileMinuteur = 0;
  let menuPlusOuvert = false;
  let sonActif = false;
  let barresPilotees = false;
  let railF = -1;
  let railL = 170;
  let pointeBase = 0;
  let toastMinuteur = 0;
  let toastMinuteur2 = 0;
  let survPhase = 0;
  let introDepuis = 0;
  let focusApres = null;                            // { i, t } : saut au clavier, focus à donner au titre d'arrivée
  const ANCRES = new Map();
  const LIRE_SUITE = [];
  const introEtat = {
    demarre: false, fini: false, t0: 0, minuteurs: [],
    duree: reduit() ? 0.6 : (stock.lire(CLES.intro) ? 1.2 : 2.4),
    tTitre: 0, tChrome: 0,
  };
  const cur = {
    x: -100, y: -100, rx: -100, ry: -100, souris: false, dedans: false, actif: false, pilote: false,
    objet: null, surLien: false, presse: false, glisse: false, x0: 0, y0: 0, vx: 0, vy: 0, px: 0, py: 0,
    dernierLien: null,
  };

  // ---------------------------------------------------------------- outils internes
  function emettre(nom, detail) {
    try { BUS.dispatchEvent(new CustomEvent(nom, { detail: detail || {} })); } catch (e) { console.warn('[interface] émission', nom, e); }
  }
  function sonRef() { return SON || window.alphaSon || null; }
  function jouer(nom, params) {
    const s = sonRef();
    try {
      if (s && typeof s.jouer === 'function') s.jouer(nom, params);
      else emettre('son:jouer', { nom, params });
    } catch (e) { /* son facultatif */ }
  }
  const phase = () => racine.getAttribute('data-phase') || '';
  function poserPhase(v) { if (phase() !== v) racine.setAttribute('data-phase', v); }
  function ajouterIntro(mot) {
    const s = new Set(texte(racine.getAttribute('data-intro')).split(/\s+/).filter(Boolean));
    if (s.has(mot)) return;
    s.add(mot);
    racine.setAttribute('data-intro', Array.from(s).join(' '));
  }
  const enEntree = () => phase() === 'entree';
  const enIntro = () => phase() === 'intro' && !introEtat.fini;

  function allerG(G) {
    derniereCible = { G, t: performance.now() };
    emettre('aller', { G });
  }
  function allerChapitre(i, station) {
    i = clamp(i | 0, 0, N - 1);
    const st = STATIONS[i];
    const k = clamp(station | 0, 0, st.length - 1);
    derniereCible = { G: i + (st[k] || 0), t: performance.now() };
    emettre('aller', { chapitre: i, station: k });
  }
  // OMEGA (18/12, demande de Paul) : on avance d'étape en étape avec la flèche au sol, comme dans Google Street View.
  // ARRETS : toutes les étapes du parcours (stations des mondes, plus meta.arrets), avec leur nom. L'accueil en est
  // une seule, où qu'on soit dedans.
  const ARRETS = [];
  let infosVoyage = null;                           // { enRoute, cible, cap(G) } : fourni par le moteur à chaque image
  function remplirArrets() {
    ARRETS.length = 0;
    metas.forEach((m, i) => {
      STATIONS[i].forEach((p, k) => {
        const t = k > 0 && SEC[i] && SEC[i].sous[k] ? SEC[i].sous[k].querySelector('.titre-projet') : null;
        ARRETS.push({ G: i + p, nom: (t && texte(t.textContent)) || m.nom });
      });
      tableau(m.arrets).forEach((a) => { if (a && Number.isFinite(+a.p)) ARRETS.push({ G: i + clamp(+a.p, 0, 1), nom: texte(a.nom) || m.nom }); });
    });
    ARRETS.sort((a, b) => a.G - b.G);
    if (/[?&]debug/.test(location.search)) window.__arrets = () => ARRETS.map((x) => [x.G, x.nom]);
  }
  function arretVoisin(dir) {
    const c = infosVoyage && infosVoyage.cible;
    const G = Number.isFinite(c) && c !== null ? c : Gc;
    if (dir > 0) return ARRETS.find((a) => a.G > Math.max(G, ARRETS.length ? ARRETS[0].G : 0) + 0.012) || null;
    for (let k = ARRETS.length - 1; k >= 0; k--) if (ARRETS[k].G < G - 0.012) return G < 0.9 ? null : ARRETS[k];
    return null;
  }
  function stationVoisine(dir) {
    const a = arretVoisin(dir);
    if (!a) return false;
    derniereCible = { G: a.G, t: performance.now() };
    emettre('aller', { G: a.G, voyage: true });
    return true;
  }

  // Numéro du monde en mono (« 03 ») : remplace les anciennes lettres
  function glyphe(i, cache = true) {
    const m = metas[i];
    return h('span', { class: 'numero', 'aria-hidden': cache ? 'true' : null }, m ? m.numero : pad2(i));
  }

  // ----- logos : symboles injectés une seule fois dans un sprite (créé ici au besoin)
  (function injecterLogos() {
    try {
      let defs = document.querySelector('svg.sprite defs');
      if (!defs) {
        const sprite = hs('svg', { class: 'sprite', 'aria-hidden': 'true', focusable: 'false', width: 0, height: 0 });
        sprite.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none';
        defs = hs('defs');
        sprite.append(defs);
        corps.prepend(sprite);
      }
      let source = '';
      for (const k of Object.keys(LOGOS)) {
        if (!document.getElementById('logo-' + k)) source += `<symbol id="logo-${k}" viewBox="${LOGOS[k][0]}">${LOGOS[k][1]}</symbol>`;
      }
      if (!source) return;
      const tampon = hs('svg');
      tampon.innerHTML = source;
      while (tampon.firstChild) defs.append(tampon.firstChild);
    } catch (e) { console.warn('[interface] logos', e); }
  })();
  // Un logo (<svg><use>) ; null si la clé est inconnue
  function logo(cle, classe) {
    const def = LOGOS[cle];
    if (!def) return null;
    const vb = def[0].split(' ');
    const sv = hs('svg', { class: `logo logo--${cle}${classe ? ' ' + classe : ''}`, viewBox: def[0], 'aria-hidden': 'true', focusable: 'false' });
    const u = hs('use', { href: `#logo-${cle}`, width: vb[2], height: vb[3] });
    u.setAttributeNS(NS_XLINK, 'xlink:href', `#logo-${cle}`);
    sv.append(u);
    return sv;
  }
  // Emplacement vide cadré, en attente d'un visuel fourni plus tard (fiche)
  function emplacement(format, icone, titre, sousTitre) {
    return h('div', { class: `emplacement emplacement--${format}`, role: 'img', 'aria-label': `${titre}${sousTitre ? ' — ' + sousTitre : ''}` },
      h('span', { class: 'emplacement-contenu', 'aria-hidden': 'true' },
        logo(icone, 'emplacement-icone'),
        h('span', { class: 'emplacement-titre' }, titre),
        sousTitre ? h('span', { class: 'emplacement-sous' }, sousTitre) : null));
  }
  // Bouton du jeu (site, magasins) : lien actif, ou état « Bientôt » visible mais inactif (fiche)
  function lienJeu(cle) {
    const LJ = (DB.liens && typeof DB.liens === 'object') ? DB.liens : {};
    return lienSur(LJ[cle]) || (cle === 'site' ? lienSur(L.siteJeu) : '');
  }
  function boutonJeu(def) {
    const url = lienJeu(def.cle);
    const corpsTexte = h('span', { class: 'bouton-jeu-texte' },
      h('span', { class: 'bouton-jeu-haut' }, url ? def.haut : 'Bientôt'),
      h('span', { class: 'bouton-jeu-nom' }, def.nom));
    if (url) {
      const a = h('a', { class: 'bouton-jeu', 'data-jeu': def.cle }, logo(def.logo, 'bouton-jeu-logo'), corpsTexte, fleche('↗'));
      lier(a, url);
      return a;
    }
    return h('span', { class: 'bouton-jeu est-bientot', 'data-jeu': def.cle },
      logo(def.logo, 'bouton-jeu-logo'), corpsTexte, h('span', { class: 'visuellement-cache' }, '\u00a0: bientôt disponible'));
  }
  // filtre (facultatif) : ne garde que certains boutons (Depth Blitz k2) ; la fiche appelle boutonsJeu(classe)
  function boutonsJeu(classe, filtre) {
    const defs = typeof filtre === 'function' ? LIENS_JEU.filter(filtre) : LIENS_JEU;
    return h('div', { class: 'boutons-jeu' + (classe ? ' ' + classe : ''), role: 'group', 'aria-label': 'Voir et installer Depth Blitz' }, defs.map(boutonJeu));
  }

  // ================================================================ conteneurs du contrat
  const chrome = $('#chrome') || corps.appendChild(h('header', { id: 'chrome' }));
  const principal = $('main#contenu') || $('#contenu') || corps.appendChild(h('main', { id: 'contenu' }));
  const conteneurAncres = $('#ancres') || corps.appendChild(h('div', { id: 'ancres', 'aria-hidden': 'true' }));
  const annonce = $('#annonce') || corps.appendChild(h('div', { id: 'annonce', class: 'visuellement-cache', 'aria-live': 'polite', 'aria-atomic': 'true' }));
  if (!annonce.hasAttribute('aria-live')) annonce.setAttribute('aria-live', 'polite');
  const elToast = $('#toast') || corps.appendChild(h('div', { id: 'toast', role: 'status' }));
  if (!elToast.hasAttribute('role')) elToast.setAttribute('role', 'status');
  elToast.textContent = '';
  const lisibilite = $('#lisibilite') || corps.appendChild(h('div', { id: 'lisibilite', 'aria-hidden': 'true' }));

  // ================================================================ chrome
  // Repères de coin
  if ($$('.coin', chrome).length < 4) {
    $$('.coin', chrome).forEach((c) => c.remove());
    ['hg', 'hd', 'bg', 'bd'].forEach((c) => chrome.prepend(h('span', { class: `coin coin--${c}`, 'aria-hidden': 'true' })));
  }

  // Identité (haut gauche) : « Paul Pouyadoux » / « Étudiant en BUT MMI », un clic ramène à l'accueil
  const identite = $('#identite') || chrome.appendChild(h('a', { id: 'identite', href: '#hub' }));
  if (!identite.querySelector('.identite-nom')) {
    identite.textContent = '';
    identite.append(h('span', { class: 'identite-nom' }, NOM), h('span', { class: 'identite-sous' }, 'Étudiant en BUT MMI'));
  }
  const identNom = identite.querySelector('.identite-nom');
  if (identNom && texte(C.nom)) identNom.textContent = NOM;
  identite.setAttribute('href', '#hub');
  identite.setAttribute('data-aller', 'hub');
  identite.setAttribute('aria-label', `${NOM}, étudiant en BUT MMI : revenir à l’accueil`);

  // Statut (haut centre) : « ● EN RECHERCHE DE STAGE — BUT MMI, 2ᵉ ANNÉE », réduit à « ● STAGE 2ᵉ ANNÉE »
  const statut = $('#statut') || chrome.appendChild(h('p', { id: 'statut' }));
  (function remplirStatut() {
    const brut = texte(C.statut);
    if (!statut.querySelector('.statut-point')) statut.prepend(h('span', { class: 'statut-point', 'aria-hidden': 'true' }));
    const long = statut.querySelector('.statut-texte, .statut-long') || statut.appendChild(h('span', { class: 'statut-texte' }));
    const court = statut.querySelector('.statut-court') || statut.appendChild(h('span', { class: 'statut-court', 'aria-hidden': 'true' }));
    long.classList.add('statut-texte', 'statut-long');
    if (!brut) { cacher(statut, true); return; }   // statut vidé (stage trouvé) → pastille retirée
    long.textContent = majuscules(brut).replace(/\s+·\s+/, ' — ');
    const an = brut.match(/(\d)\s*(?:e|ème|eme|ᵉ)\s+ann[ée]e/i);
    court.textContent = /stage/i.test(brut) ? 'STAGE' + (an ? ` ${an[1]}ᵉ ANNÉE` : '') : majuscules(brut).split(/[—·]/)[0].trim();
  })();

  // Mobile : « 00 / 05 » au centre
  const chapMobile = $('#compteur-mobile') || chrome.appendChild(h('p', { id: 'compteur-mobile', 'aria-hidden': 'true' }));
  let chapMobileNum = chapMobile.querySelector('.compteur-num');
  if (!chapMobileNum) {
    chapMobile.textContent = '';
    chapMobileNum = chapMobile.appendChild(h('span', { class: 'compteur-num' }, metas[0].numero));
    chapMobile.append(h('span', { class: 'compteur-total' }, ' / ' + DERNIER));
  }
  const chapMobileTotal = chapMobile.querySelector('.compteur-total');
  if (chapMobileTotal) chapMobileTotal.textContent = ' / ' + DERNIER;
  function majChapitreMobile(i) { chapMobileNum.textContent = metas[i].numero; }

  // Actions du haut : CV, Écrire, SON, Version simple, menu ⋯, Menu (mobile)
  const actionsHaut = $('#actions-haut') || chrome.appendChild(h('div', { id: 'actions-haut' }));
  const lienCv = $('#lien-cv') || actionsHaut.appendChild(h('a', { id: 'lien-cv', class: 'action-haut' }, 'CV ', fleche('↓')));
  const lienEcrire = $('#lien-ecrire') || actionsHaut.appendChild(h('a', { id: 'lien-ecrire', class: 'action-haut' }, 'Écrire ', h('span', { 'aria-hidden': 'true' }, '↗')));
  const boutonSon = $('#bouton-son') || actionsHaut.appendChild(h('button', { id: 'bouton-son', type: 'button' }, h('span', { class: 'son-texte', 'aria-hidden': 'true' }, 'Son')));
  const lienSimple = $('#lien-simple') || actionsHaut.appendChild(h('a', { id: 'lien-simple', class: 'pilule', href: 'simple.html' }, 'Version simple ', h('span', { 'aria-hidden': 'true' }, '↗')));
  let menuPlus = $('#menu-plus');
  if (!menuPlus) {
    const boite = actionsHaut.appendChild(h('div', { class: 'menu-plus-conteneur' }));
    menuPlus = boite.appendChild(h('button', { id: 'menu-plus', type: 'button', 'aria-label': 'Réglages' }, h('span', { class: 'points', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'))));
  }
  const boutonMenu = $('#bouton-menu') || actionsHaut.appendChild(h('button', { id: 'bouton-menu', type: 'button' }, 'Menu'));

  lier(lienCv, CV, { download: true });
  cacher(lienCv, !CV);
  // « Écrire » : mailto si l'adresse est connue, sinon saut vers Contact
  function poserEcrire(a) {
    if (!a) return;
    if (EMAIL) { a.setAttribute('href', 'mailto:' + EMAIL); a.removeAttribute('data-aller'); a.removeAttribute('target'); }
    else { a.setAttribute('href', '#contact'); a.setAttribute('data-aller', 'contact'); }
  }
  poserEcrire(lienEcrire);
  if (!lienSimple.getAttribute('href')) lienSimple.setAttribute('href', 'simple.html');

  // Bouton SON : 5 barres (pilotées par son.niveaux() quand le son est actif, ligne plate sinon)
  if (boutonSon.tagName === 'BUTTON' && !boutonSon.getAttribute('type')) boutonSon.type = 'button';
  let conteneurBarres = boutonSon.querySelector('.son-barres');
  if (!conteneurBarres || conteneurBarres.children.length < 5) {
    if (conteneurBarres) conteneurBarres.remove();
    conteneurBarres = boutonSon.appendChild(h('span', { class: 'son-barres', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('i'), h('i')));
  }
  const barres = Array.from(conteneurBarres.children).slice(0, 5);
  const hauteursBarres = [-1, -1, -1, -1, -1];
  function majEtatSon() {
    boutonSon.setAttribute('aria-pressed', sonActif ? 'true' : 'false');
    boutonSon.setAttribute('aria-label', sonActif ? 'Son activé : couper le son' : 'Son coupé : activer le son');
  }
  majEtatSon();

  // Menu ⋯ : réglage « Effets de passage : pleins / atténués » (mémorisé ; même comportement que la v2)
  let panneauPlus = document.getElementById(menuPlus.getAttribute('aria-controls') || '') || $('.menu-plus-panneau');
  if (!panneauPlus) {
    panneauPlus = h('div', { id: 'menu-plus-panneau', class: 'menu-plus-panneau', role: 'group', 'aria-labelledby': 'menu-plus-titre', hidden: true },
      h('p', { class: 'menu-plus-titre', id: 'menu-plus-titre' }, 'Effets de passage'),
      h('button', { type: 'button', 'data-eclairs': 'pleins' }, 'Pleins'),
      h('button', { type: 'button', 'data-eclairs': 'attenues' }, 'Atténués'));
    menuPlus.after(panneauPlus);
  }
  if (!panneauPlus.id) panneauPlus.id = 'menu-plus-panneau';
  panneauPlus.hidden = true;
  menuPlus.setAttribute('aria-controls', panneauPlus.id);
  menuPlus.setAttribute('aria-expanded', 'false');
  if (!menuPlus.hasAttribute('aria-label')) menuPlus.setAttribute('aria-label', 'Réglages');
  function majBoutonsEclairs() {
    // Les deux groupes : menu ⋯ (desktop) et menu mobile
    $$('[data-eclairs]').forEach((b) => {
      const v = b.getAttribute('data-eclairs') === 'attenues';
      b.setAttribute('aria-pressed', v === attenue ? 'true' : 'false');
    });
  }
  majBoutonsEclairs();
  function reglerEclairs(v) {
    v = !!v;
    if (v === attenue) return;
    attenue = v;
    stock.ecrire(CLES.eclairs, attenue ? 'attenues' : 'pleins');
    majBoutonsEclairs();
    emettre('eclairs:mode', { attenue });
    jouer('clic');
  }
  function ouvrirMenuPlus() {
    if (menuPlusOuvert) return;
    menuPlusOuvert = true;
    panneauPlus.hidden = false;
    menuPlus.setAttribute('aria-expanded', 'true');
    if (!reduit()) anime(panneauPlus, [{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 350 });
    const actif = panneauPlus.querySelector('[data-eclairs][aria-pressed="true"]') || panneauPlus.querySelector('button');
    if (actif) actif.focus({ preventScroll: true });
  }
  function fermerMenuPlus(rendreFocus) {
    if (!menuPlusOuvert) return;
    menuPlusOuvert = false;
    panneauPlus.hidden = true;
    menuPlus.setAttribute('aria-expanded', 'false');
    if (rendreFocus) menuPlus.focus({ preventScroll: true });
  }
  menuPlus.addEventListener('click', (e) => { e.preventDefault(); if (menuPlusOuvert) fermerMenuPlus(true); else ouvrirMenuPlus(); });
  document.addEventListener('pointerdown', (e) => {
    if (menuPlusOuvert && !panneauPlus.contains(e.target) && !menuPlus.contains(e.target)) fermerMenuPlus(false);
  }, true);

  // Flèche « avancer » : grande pointe blanche à tranche jaune, posée SUR la ligne jaune dans la scène (place et
  // perspective : util/fleche-ligne.js), avec le nom de l'étape suivante ; petit chevron à côté du nom pour revenir.
  // Volume = couches empilées (translateZ), ombre floue dessous.
  const fleches = h('nav', { id: 'fleches', 'aria-label': 'Avancer dans la visite' });
  const TRACES = { avant: 'M50 8 92 90 50 70 8 90Z', arriere: 'M50 12 90 56V88L50 46 10 88V56Z' };
  function creerFleche(id, sens) {
    const corpsFl = h('span', { class: 'fleche-corps' });
    const plan = h('span', { class: 'fleche-plan' }, corpsFl);
    const trace = () => {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 100 100');
      const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      p.setAttribute('d', sens > 0 ? TRACES.avant : TRACES.arriere);
      svg.append(p);
      return svg;
    };
    for (let c = 0; c < 9; c++) { const s = trace(); s.setAttribute('class', c === 0 ? 'ombre' : c === 8 ? 'dessus' : 'tranche'); s.style.setProperty('--c', String(c)); corpsFl.append(s); }
    const nom = h('span', { class: 'fleche-nom', 'aria-hidden': 'true' });
    const b = h('button', { type: 'button', id, class: 'fleche' }, h('span', { class: 'fleche-sol', 'aria-hidden': 'true' }, plan), nom);
    b.addEventListener('click', () => {
      if (!stationVoisine(sens)) return;
      jouer('clic');
      b.classList.remove('presse'); void b.offsetWidth; b.classList.add('presse');
    });
    corpsFl.addEventListener('animationend', (e) => { if (/presse|appel/.test(e.animationName)) b.classList.remove('presse', 'appel'); else if (e.animationName === 'fleche-arrive') fleches.classList.remove('arrive'); });
    return { b, plan, nom };
  }
  const flAvant = creerFleche('fleche-avant', 1), flArriere = creerFleche('fleche-arriere', -1);
  fleches.append(flArriere.b, flAvant.b);
  chrome.after(fleches);
  let flEtat = '', flAppel = 0;
  const poseFl = creerPoseFleche(), flMesure = { w: 0, h: 0, E: 0 };
  function majFleches() {
    const enRoute = !!(infosVoyage && infosVoyage.enRoute);
    const av = arretVoisin(1), ar = arretVoisin(-1);
    const cle = (enRoute ? 'r' : 'a') + (av ? av.G : '-') + '|' + (ar ? ar.G : '-');
    if (cle !== flEtat) {
      flEtat = cle;
      fleches.classList.toggle('en-route', enRoute);
      fleches.classList.toggle('au-bout', !av);
      for (const [f, a, mot] of [[flAvant, av, 'Avancer'], [flArriere, ar, 'Revenir']]) {
        if (!a) { if (document.activeElement === f.b) (f === flAvant ? flArriere : flAvant).b.focus({ preventScroll: true }); f.b.hidden = true; continue; }
        f.b.hidden = false;
        const nom = f === flArriere ? '' : Gc < 0.9 && a === ARRETS[1] ? 'Avancer' : a.nom;
        if (nom) f.nom.textContent = nom;
        f.b.setAttribute('aria-label', mot + '\u00a0: ' + a.nom);
      }
      flMesure.w = 0;
    }
    placerFleches(enRoute);
  }
  // Boîtes que la flèche ne doit pas couvrir : texte de l'étape, rail, étiquettes des portes, pastille (tablette)
  function obstaclesFleche() {
    const l = [], s = SEC[courant];
    const pousser = (el, m) => {
      if (!el || !el.getClientRects().length || getComputedStyle(el).visibility === 'hidden') return;
      const b = el.getBoundingClientRect();
      if (b.width > 2 && b.height > 2) l.push({ left: b.left - m, top: b.top - m, right: b.right + m, bottom: b.bottom + m });
    };
    if (s && etatSection[courant] === 1) $$(':scope > .bloc:not(.sous-etape) > *, :scope > .bloc.sous-etape.actif > *', s.el).forEach((el) => pousser(el, 12));
    $$('li, #rail-compteur', rail).forEach((el) => pousser(el, 6));
    $$('#ancres > *:not(.cachee)').forEach((el) => pousser(el, 4));
    pousser($('#statut'), 8);
    return l;
  }
  // Elle part vers l'avant et s'efface (« partie »), puis arrive à sa place (« arrive ») : animations dans interface.css
  let flVisible = null;
  function montrerFleche(v) {
    if (v === flVisible) return;
    flVisible = v;
    fleches.classList.toggle('partie', !v);
    fleches.classList.toggle('arrive', v);
  }
  const flPose = { camera: null, ligne: null, origine: null, w: 0, h: 0, dt: 0, E: 0, enRoute: false, monde: -1, obstacles: obstaclesFleche };
  function placerFleches(enRoute) {
    const W = window.innerWidth, H = window.innerHeight, v = infosVoyage;
    const E = Math.round(clamp(Math.min(W * 0.15, H * (W > H && H < 520 ? 0.235 : 0.265)), H < 520 ? 76 : H < 700 ? 108 : 128, 290));
    if (E !== flMesure.E) { flMesure.E = E; fleches.style.setProperty('--l', E + 'px'); }
    if (!v || v.intro || enEntree()) return;
    // écran debout (téléphone) : dans les mondes, la ligne passe derrière la feuille de texte ; la flèche se pose en bas,
    // sous le pouce, sur son propre bout de ligne jaune (CSS)
    const enBas = W < H && courant > 0;
    if (enBas !== flMesure.bas) {
      flMesure.bas = enBas;
      fleches.classList.toggle('bas', enBas);
      flAvant.b.style.transform = flAvant.plan.style.transform = flAvant.nom.style.transform = flArriere.b.style.transform = '';
    }
    if (enBas) { poseFl.ok = poseFl.visible = false; montrerFleche(true); return; }
    flPose.camera = v.camera; flPose.ligne = v.ligne; flPose.origine = v.origine; flPose.fin = v.finFleche;
    flPose.w = W; flPose.h = H; flPose.dt = +v.dt || 0; flPose.E = E; flPose.enRoute = enRoute && !v.arrive; flPose.monde = courant;
    const r = poseFl.maj(flPose);
    const secours = !v.ligne || r.echec;
    if (secours !== flMesure.secours) {
      flMesure.secours = secours;
      fleches.classList.toggle('sans-ligne', secours);
      if (secours) flAvant.b.style.transform = flAvant.plan.style.transform = flAvant.nom.style.transform = '';
    }
    montrerFleche(r.visible || (secours && !enRoute));
    let cx = W / 2, bas = H - 70;
    if (r.ok) {
      flAvant.b.style.transform = `translate(${r.x.toFixed(2)}px,${r.y.toFixed(2)}px)`;
      flAvant.plan.style.transform = r.css;
      cx = (r.x0 + r.x1) / 2; bas = r.y1;
    }
    // le nom et le retour : sous la flèche, toujours dans l'écran
    if (!flMesure.w) { flMesure.w = flAvant.b.hidden ? 0.1 : flAvant.nom.offsetWidth || 0.1; flMesure.h = flAvant.nom.offsetHeight || 32; }
    const lw = flMesure.w, retour = flArriere.b.hidden ? 0 : 60;
    let x = clamp(cx, 14 + lw / 2 + retour, W - 14 - lw / 2), y = bas + 10;
    if (r.ok && y > H - 14 - flMesure.h) {
      y = clamp(r.y1 - (r.y1 - r.y0) * 0.3 - flMesure.h / 2, 0, H - 14 - flMesure.h);
      const aDroite = r.x1 + 18 + lw + retour < W - 14 && cx < W * 0.62;
      x = aDroite ? r.x1 + 18 + retour + lw / 2 : r.x0 - 18 - lw / 2;
    }
    if (r.ok) flAvant.nom.style.transform = `translate(${(x - r.x).toFixed(1)}px,${(y - r.y).toFixed(1)}px) translateX(-50%)`;
    if (retour) flArriere.b.style.transform = flAvant.b.hidden ? '' : `translate(${(x - lw / 2 - 58).toFixed(1)}px,${(y + flMesure.h / 2 - 24).toFixed(1)}px)`;
  }
  // Molette ou glisser : la page ne défile pas, la flèche se signale
  BUS.addEventListener('geste', () => {
    if (enEntree() || enIntro() || flAvant.b.hidden) return;
    flAvant.b.classList.remove('appel'); void flAvant.b.offsetWidth; flAvant.b.classList.add('appel');
    const avant = flAvant.nom.textContent;
    if (avant === T_APPEL) return;
    clearTimeout(flAppel);
    flAvant.nom.textContent = T_APPEL;
    flAppel = setTimeout(() => { if (flAvant.nom.textContent === T_APPEL) flAvant.nom.textContent = avant; }, 2400);
  });

  // ================================================================ rail des mondes (6 lignes de 34 px)
  const rail = $('nav#rail') || $('#rail') || corps.appendChild(h('nav', { id: 'rail' }));
  if (!rail.hasAttribute('aria-label')) rail.setAttribute('aria-label', 'Mondes');
  let ligneRail = rail.querySelector('.rail-ligne');
  if (!ligneRail) { ligneRail = h('div', { class: 'rail-ligne', 'aria-hidden': 'true' }); rail.prepend(ligneRail); }
  const remplissage = $('#rail-remplissage') || ligneRail.appendChild(h('span', { id: 'rail-remplissage' }));
  const pointe = $('#rail-pointe') || rail.insertBefore(h('span', { id: 'rail-pointe', 'aria-hidden': 'true' }), ligneRail.nextSibling);
  let listeRail = rail.querySelector('ol');
  if (!listeRail) { listeRail = h('ol'); rail.append(listeRail); }
  let itemsRail = $$(':scope > li', listeRail);
  for (let i = itemsRail.length; i < N; i++) listeRail.append(h('li', { 'data-i': i }));
  itemsRail = $$(':scope > li', listeRail).slice(0, N);
  const boutonsRail = itemsRail.map((li, i) => {
    if (!li.hasAttribute('data-i')) li.setAttribute('data-i', i);
    let b = li.querySelector('button, a');
    if (!b) {
      b = h('button', { type: 'button' }, h('span', { class: 'rail-nom', 'aria-hidden': 'true' }, metas[i].nom), glyphe(i));
      li.append(b);
    }
    if (!b.querySelector('.rail-nom')) b.prepend(h('span', { class: 'rail-nom', 'aria-hidden': 'true' }, metas[i].nom));
    if (!b.querySelector('.numero')) b.append(glyphe(i));
    b.setAttribute('data-aller', metas[i].id);
    b.setAttribute('aria-label', `${metas[i].numero} ${metas[i].nom}`);
    return b;
  });
  remplissage.style.transformOrigin = '50% 0';
  remplissage.style.transform = 'scaleY(0)';
  const compteurRail = $('#rail-compteur') || rail.appendChild(h('p', { id: 'rail-compteur', 'aria-hidden': 'true' }));
  compteurRail.setAttribute('aria-hidden', 'true');
  let rouleauRail = compteurRail.querySelector('.rouleau');
  if (!rouleauRail) {
    compteurRail.textContent = '';
    rouleauRail = h('span', { class: 'rouleau' }, h('span', {}, metas[0].numero));
    compteurRail.append(rouleauRail, h('span', { class: 'compteur-total' }, ' / ' + DERNIER));   // « 00 / 05 »
  } else {
    const total = compteurRail.querySelector('.compteur-total');
    if (total) total.textContent = ' / ' + DERNIER;
  }
  rouleauRail._cur = rouleauRail.lastElementChild;

  // Compteur qui roule verticalement en 0,5 s
  function rouler(r, v, sens) {
    if (r._anims) { r._anims.forEach((a) => { try { a.cancel(); } catch (e) { /* fini */ } }); r._anims = null; }
    let actuel = r._cur && r._cur.parentNode === r ? r._cur : r.lastElementChild;
    $$(':scope > span', r).forEach((s) => { if (s !== actuel) s.remove(); });
    if (!actuel) { actuel = r.appendChild(h('span', {}, v)); r._cur = actuel; return; }
    if (actuel.textContent === v) { r._cur = actuel; return; }
    const neuf = h('span', {}, v);
    r._cur = neuf;
    if (reduit() || typeof neuf.animate !== 'function') { actuel.replaceWith(neuf); return; }
    const d = sens >= 0 ? 1 : -1;
    if (d > 0) r.append(neuf); else r.prepend(neuf);
    const images = d > 0 ? [{ transform: 'translateY(0)' }, { transform: 'translateY(-100%)' }] : [{ transform: 'translateY(-100%)' }, { transform: 'translateY(0)' }];
    const a1 = anime(actuel, images, { duration: 500, fill: 'none' });
    const a2 = anime(neuf, images, { duration: 500, fill: 'none' });
    r._anims = [a1, a2].filter(Boolean);
    const ancien = actuel;
    if (a2) a2.onfinish = () => { ancien.remove(); r._anims = null; }; else ancien.remove();
  }

  // Longueur réelle du rail (pour placer la pointe au bout du remplissage)
  function mesurerRail() {
    const t1 = remplissage.style.transform;
    const t2 = pointe.style.transform;
    remplissage.style.transform = 'none';
    pointe.style.transform = 'none';
    const rr = remplissage.getBoundingClientRect();
    const rp = pointe.getBoundingClientRect();
    remplissage.style.transform = t1;
    pointe.style.transform = t2;
    if (rr.height > 0) {
      railL = rr.height;
      pointeBase = rr.top - (rp.top + rp.height / 2);
      railF = -1;
      majRail(Gc);
    }
  }
  // Remplissage : G / (N − 1), de la ligne 00 à la ligne 05
  function majRail(G) {
    const f = clamp(G / Math.max(1, N - 1), 0, 1);
    if (Math.abs(f - railF) < 0.0004) return;
    railF = f;
    remplissage.style.transform = `scaleY(${f.toFixed(4)})`;
    pointe.style.transform = `translate3d(0,${(pointeBase + f * railL).toFixed(2)}px,0)`;
  }

  // ================================================================ « Lire la suite » (mobile)
  function ajouterLireSuite(el) {
    if (!el || el._lireSuite) return;
    const b = h('button', { type: 'button', class: 'lire-suite', 'aria-expanded': 'false', hidden: true }, 'Lire la suite');
    b.addEventListener('click', () => {
      const ouvert = el.classList.toggle('deplie');
      b.setAttribute('aria-expanded', ouvert ? 'true' : 'false');
      b.textContent = ouvert ? 'Réduire' : 'Lire la suite';
    });
    el.after(b);
    el._lireSuite = b;
    LIRE_SUITE.push({ el, b });
  }
  // Le bouton n'apparaît que si le texte est réellement coupé à 3 lignes
  function majLireSuite() {
    const mobile = !!mqMobile.matches;
    for (const { el, b } of LIRE_SUITE) {
      if (!el.isConnected) continue;
      if (!mobile || el.hidden || !texte(el.textContent)) { b.hidden = true; continue; }
      if (el.classList.contains('deplie')) { b.hidden = false; continue; }
      if (!el.getClientRects().length) continue;
      b.hidden = !(el.scrollHeight > el.clientHeight + 2);
    }
  }

  // ================================================================ sections des mondes
  // Élément enfant direct d'une classe donnée, créé au besoin après `apres` (texte par défaut si vide)
  function assurer(parent, classe, tag, defaut, apres) {
    let el = parent.querySelector(':scope > .' + classe);
    if (!el) {
      el = h(tag, { class: classe });
      if (apres && apres.parentNode === parent) apres.after(el); else parent.append(el);
    }
    if (defaut != null && !texte(el.textContent)) el.textContent = defaut;
    return el;
  }
  // Liste d'outils en mono (« HTML · CSS · JavaScript ») ; masquée si vide
  function remplirTags(ul, source) {
    const items = listeOutils(source);
    ul.textContent = '';
    items.forEach((n) => ul.append(h('li', {}, n)));
    if (items.length) ul.setAttribute('aria-label', 'Outils\u00a0: ' + items.join(', ')); else ul.removeAttribute('aria-label');
    cacher(ul, !items.length);
    return ul;
  }
  // Sous-étapes d'un monde : blocs manquants recréés (repli défensif, comme remplirCode), côtés posés s'ils manquent
  function assurerSousEtapes(s, cotes) {
    for (let k = s.sous.length; k < cotes.length; k++) {
      const bloc = h('div', { class: 'bloc sous-etape', 'data-k': k, 'data-cote': cotes[k] });
      s.el.append(bloc);
      s.sous.push(bloc);
    }
    s.sous.forEach((bloc, k) => { if (!bloc.hasAttribute('data-cote')) bloc.setAttribute('data-cote', cotes[k] || 'gauche'); });
  }
  // Chiffre tel qu'écrit dans contenu.js, insécable (« 25,8 k » ne se coupe jamais)
  const insecable = (v) => texte(v).replace(/\s+/g, '\u00a0');
  // Outils de contenu.logiciels retenus par une liste, dans l'ordre de la liste (« Photoshop », « Blender »…)
  function logicielsParmi(noms) {
    const liste = tableau(C.logiciels).map((x) => texte(x).toLowerCase());
    return noms.filter((n) => liste.includes(n.toLowerCase()));
  }

  const SEC = metas.map((m) => preparerSection(m));
  const T_APPEL = 'Avancer avec la flèche';
  const secDe = (id) => SEC.find((s) => s.m.id === id) || null;

  function preparerSection(m) {
    let el = $(`section.chapitre[data-chapitre="${m.id}"]`) || $(`[data-chapitre="${m.id}"]`);
    if (!el) {
      el = h('section', { class: 'chapitre', id: m.id, 'data-chapitre': m.id, 'data-i': m.index, 'data-cote': 'gauche', 'aria-labelledby': `titre-${m.id}` });
      principal.append(el);
    }
    if (!el.hasAttribute('data-cote')) el.setAttribute('data-cote', 'gauche');
    let bloc = el.querySelector('.bloc');
    if (!bloc) {
      bloc = h('div', { class: 'bloc' });
      if (MONDES_ETAPES.includes(m.id)) { bloc.classList.add('sous-etape', 'actif'); bloc.setAttribute('data-k', '0'); bloc.setAttribute('data-cote', 'gauche'); }
      el.prepend(bloc);
    }
    const T = TEXTES[m.id] || {};
    let titre = el.querySelector('.titre');
    if (!titre) {
      titre = h(m.index === 0 ? 'h1' : 'h2', { class: 'titre', id: `titre-${m.id}` });
      bloc.prepend(titre);
    }
    if (!titre.id) titre.id = `titre-${m.id}`;
    if (!texte(titre.textContent)) titre.textContent = m.index === 0 ? NOM : m.nom;
    decouperMots(titre);
    const parent = titre.parentNode || bloc;
    if (T.surtitre && !parent.querySelector(':scope > .surtitre')) titre.before(h('p', { class: 'surtitre' }, T.surtitre));
    // Les liens d'ancre vers un monde deviennent des sauts
    $$('a[href^="#"]', el).forEach((a) => {
      const id = a.getAttribute('href').slice(1);
      if (!a.hasAttribute('data-aller') && metas.some((x) => x.id === id)) a.setAttribute('data-aller', id);
    });
    const sousEtapes = $$('.sous-etape', el)
      .sort((a, b) => (Number(a.getAttribute('data-k')) || 0) - (Number(b.getAttribute('data-k')) || 0));
    return { m, el, bloc, titre, sous: sousEtapes };
  }

  // ----- 00 Accueil : rôle, texte, pastille de statut, sommaire, aide
  (function remplirHub(s) {
    if (!s) return;
    const b = s.titre.parentNode || s.bloc;
    const T = TEXTES.hub;
    if (texte(C.nom) && texte(s.titre.textContent) !== NOM) { s.titre.textContent = NOM; decouperMots(s.titre); }
    const role = assurer(b, 'role', 'p', T.role, s.titre);
    const txt = assurer(b, 'texte', 'p', T.texte, role);
    let pastille = b.querySelector(':scope > .pastille');
    if (!pastille) {
      pastille = h('p', { class: 'pastille' }, h('span', { class: 'pastille-point', 'aria-hidden': 'true' }), h('span', { class: 'pastille-texte' }, PASTILLE_STATUT));
      txt.after(pastille);
    }
    cacher(pastille, !texte(C.statut));                // statut vidé (stage trouvé) → pastille retirée
    // OMEGA (18/12) : plus de sommaire ni d'aide à l'accueil, les portes portent déjà leur nom
  })(secDe('hub'));

  // ----- 01 Code : cinq sous-étapes ; k1 à k3 depuis contenu.projets (monde « code », dans l'ordre)
  (function remplirCode(s) {
    if (!s) return;
    const cotes = ['gauche', 'droite', 'gauche', 'droite', 'gauche'];   // k0 à k4 (§5.5)
    // Sous-étapes manquantes recréées (repli défensif)
    for (let k = s.sous.length; k < cotes.length; k++) {
      const bloc = h('div', { class: 'bloc sous-etape', 'data-k': k, 'data-cote': cotes[k] });
      s.el.append(bloc);
      s.sous.push(bloc);
    }
    s.sous.forEach((bloc, k) => { if (!bloc.hasAttribute('data-cote')) bloc.setAttribute('data-cote', cotes[k] || 'gauche'); });
    // k0 : « 01 — Développement » / Code / texte
    const k0 = s.sous[0];
    if (k0) assurer(k0, 'texte', 'p', TEXTES.code.texte, k0.querySelector(':scope > .titre'));
    // k1 à k3 : les projets du monde Code
    for (let j = 0; j < 3; j++) {
      const bloc = s.sous[j + 1];
      if (!bloc) continue;
      const p = PROJETS_CODE[j];
      if (!p) { bloc.setAttribute('data-vide', ''); continue; }
      bloc.removeAttribute('data-vide');
      let type = bloc.querySelector(':scope > .type');
      if (!type) { type = h('p', { class: 'type' }); bloc.prepend(type); }
      type.textContent = exposants(p.type);
      cacher(type, !texte(p.type));
      const titre = assurer(bloc, 'titre-projet', 'h3', null, type);
      titre.textContent = texte(p.titre);
      const txt = assurer(bloc, 'texte', 'p', null, titre);
      txt.textContent = texte(p.texte);
      cacher(txt, !texte(p.texte));
      const tags = assurer(bloc, 'tags', 'ul', null, txt);
      remplirTags(tags, p.tags);
      // « Voir le projet ↗ » si contenu.projets[].lien est rempli (démo jouable, nouvel onglet)
      const lien = lienSur(p.lien);
      let act = bloc.querySelector(':scope > .actions');
      if (lien && !act) { act = h('p', { class: 'actions' }); tags.after(act); }
      if (act) {
        let a = act.querySelector('.lien-projet');
        if (!a) { a = h('a', { class: 'bouton bouton--secondaire lien-projet' }); act.append(a); }
        a.textContent = '';
        a.removeAttribute('aria-label');
        if (lien) {
          a.append('Voir le projet ', h('span', { 'aria-hidden': 'true' }, '↗'));
          lier(a, lien);
          a.target = '_blank';            // posés ici (E9) : lier() retire la cible d'une adresse locale
          a.rel = 'noopener';
          a.setAttribute('aria-label', `Voir le projet ${texte(p.titre)} (nouvel onglet)`);
        } else {
          a.removeAttribute('href');
        }
        cacher(act, !lien);
      }
    }
    // k4 : Outils
    const k4 = s.sous[4];
    if (k4) {
      const titre = assurer(k4, 'titre-projet', 'h3', 'Outils', null);
      const tags = assurer(k4, 'tags', 'ul', null, titre);
      tags.classList.add('tags--outils');
      if (!tags.children.length) remplirTags(tags, OUTILS_CODE);
    }
    // État initial : première sous-étape, côté gauche
    sous[s.m.index] = -1;
    appliquerSousEtape(s.m.index, 0, false);
  })(secDe('code'));

  // ----- 02 Depth Blitz : trois sous-étapes (k0 le jeu en chiffres, k1 le principe, k2 vidéo et liens)
  (function remplirDepthBlitz(s) {
    if (!s) return;
    assurerSousEtapes(s, ['gauche', 'droite', 'gauche']);
    const [k0, k1, k2] = s.sous;
    const T = TEXTES.depthblitz;
    // k0 : texte, chiffres du jeu (3 biomes · 15 boss · 7 sous-marins), rôle, statut
    const txt0 = assurer(k0, 'texte', 'p', T.texte, k0.querySelector(':scope > .titre'));
    let chiffres = k0.querySelector(':scope > .chiffres-jeu');
    if (!chiffres) {
      chiffres = h('ul', { class: 'chiffres-jeu', 'aria-label': 'Le jeu en chiffres' },
        CHIFFRES_DB.map(([n, nom]) => h('li', {}, h('span', { class: 'chiffre' }, n), ' ' + nom)));
      txt0.after(chiffres);
    }
    let role = k0.querySelector(':scope > .donnees--role');
    if (!role) { role = h('p', { class: 'donnees donnees--role' }); chiffres.after(role); }
    role.textContent = texte(DB.role) || ROLE_DB;
    let statutJeu = k0.querySelector(':scope > .donnees--statut');
    if (!statutJeu) { statutJeu = h('p', { class: 'donnees donnees--statut' }); role.after(statutJeu); }
    statutJeu.textContent = texte(DB.statut);
    cacher(statutJeu, !texte(DB.statut));
    // k1 : le principe (contenu.depthBlitz.texte tel quel, BROUILLON), outils Unity · C#
    const txt1 = assurer(k1, 'texte', 'p', null, k1.querySelector(':scope > .titre-projet'));
    txt1.textContent = texte(DB.texte);
    cacher(txt1, !texte(DB.texte));
    remplirTags(assurer(k1, 'tags', 'ul', null, txt1), 'Unity · C#');
    // k2 : titre, attente, lien de la vidéo (si rempli), boutons du jeu, suite. Site du jeu et Google Play
    // toujours (« Bientôt » tant que vides) ; App Store et PC seulement une fois leur lien rempli.
    const VDB = (DB.video && typeof DB.video === 'object') ? DB.video : {};
    const urlVideo = lienSur(VDB.lien);
    $$(':scope > .boutons-jeu, :scope > .lien-video', k2).forEach((el) => el.remove());
    const ajouts = [];
    if (urlVideo) {
      const a = h('a', { class: 'lien-suite' }, 'Voir la vidéo ', h('span', { 'aria-hidden': 'true' }, '↗'));
      lier(a, urlVideo, { rel: 'noopener' });
      ajouts.push(h('p', { class: 'lien-video' }, a));
    }
    ajouts.push(boutonsJeu('', (d) => d.cle === 'site' || d.cle === 'googlePlay' || d.cle === 'appStore' || !!lienJeu(d.cle)));
    k2.append(...ajouts);
    let attente = k2.querySelector(':scope > .texte--attente');
    if (!attente) {
      attente = h('p', { class: 'texte texte--attente' }, T.attente);
      const titreK2 = k2.querySelector(':scope > .titre-projet');
      if (titreK2) titreK2.after(attente); else k2.prepend(attente);
    }
    // L'attente (bande-annonce à venir) disparaît dès que la vidéo du jeu est remplie (lien ou miniature).
    // Le lien du site ne compte pas : il existe déjà alors que la vidéo manque encore.
    cacher(attente, !!urlVideo || !!texte(VDB.miniature));
    // État initial : première sous-étape, côté gauche
    sous[s.m.index] = -1;
    appliquerSousEtape(s.m.index, 0, false);
  })(secDe('depthblitz'));

  // ----- 03 Vidéo & chaîne : trois sous-étapes (k0 les chiffres, k1 le montage, k2 les vidéos à la une)
  (function remplirVideo(s) {
    if (!s) return;
    assurerSousEtapes(s, ['gauche', 'droite', 'gauche']);
    const [k0, k1, k2] = s.sous;
    const T = TEXTES.video;
    // k0 : « 25,8 k abonnés YouTube · 15,1 k abonnés TikTok », tels qu'écrits dans contenu.chiffres
    // (jamais calculés ni arrondis) ; masqué si aucun chiffre n'est rempli
    const txt0 = assurer(k0, 'texte', 'p', T.texte, k0.querySelector(':scope > .titre'));
    const debut = texte(CH.youtubeDebut);
    txt0.textContent = debut ? T.texteDebut.replace('{an}', debut) : T.texte;
    const parts = [];
    if (texte(CH.youtubeAbonnes)) parts.push(`${insecable(CH.youtubeAbonnes)} abonnés YouTube`);
    if (texte(CH.youtubeVideos)) parts.push(`${insecable(CH.youtubeVideos)} vidéos YouTube`);
    if (texte(CH.youtubeVues)) parts.push(`${insecable(CH.youtubeVues)} vues YouTube`);
    if (texte(CH.youtubeGains)) parts.push(`${insecable(CH.youtubeGains)} gagnés sur YouTube`);
    if (texte(CH.tiktokAbonnes)) parts.push(`${insecable(CH.tiktokAbonnes)} abonnés TikTok`);
    let chiffres = k0.querySelector(':scope > .donnees--chiffres');
    if (!chiffres) { chiffres = h('p', { class: 'donnees donnees--chiffres' }); txt0.after(chiffres); }
    chiffres.textContent = parts.join(' · ');
    cacher(chiffres, !parts.length);
    // Boutons des chaînes : lien externe rempli → bouton ↗ ; sinon état « Bientôt », visible mais inactif
    let act = k0.querySelector(':scope > .actions');
    if (!act) { act = h('p', { class: 'actions' }); chiffres.after(act); }
    [['youtube', 'YouTube'], ['tiktok', 'TikTok']].forEach(([cle, nom]) => {
      const url = lienSur(L[cle]);
      let neuf;
      if (url && estExterne(url)) {
        neuf = h('a', { class: `bouton bouton--secondaire cta-${cle}` }, nom + ' ', h('span', { 'aria-hidden': 'true' }, '↗'));
        lier(neuf, url, { rel: 'noopener me' });
      } else {
        neuf = h('span', { class: `bouton bouton--bientot cta-${cle}`, 'aria-disabled': 'true' }, nom + ' ', h('span', { class: 'bouton-etat' }, 'Bientôt'));
      }
      const ancien = act.querySelector('.cta-' + cle);
      if (ancien) ancien.replaceWith(neuf); else act.append(neuf);
    });
    // k1 : savoir-faire vidéo (contenu.savoirFaire, BROUILLON) ; outils : savoirFaire.outils s'il est rempli,
    // sinon les logiciels vidéo de contenu.logiciels
    const sf = tableau(C.savoirFaire).find((x) => x && /vid/i.test(texte(x.titre))) || {};
    const txt1 = assurer(k1, 'texte', 'p', null, k1.querySelector(':scope > .titre-projet'));
    txt1.textContent = texte(sf.texte) || T.savoirFaire;
    const outilsSf = listeOutils(sf.outils);
    const outils = outilsSf.length ? outilsSf
      : tableau(C.logiciels).map(texte).filter((x) => /after\s*effects|cap\s*cut|premiere|davinci|final\s*cut/i.test(x));
    remplirTags(assurer(k1, 'tags', 'ul', null, txt1), outils);
    // k2 : jusqu'à 3 vidéos (les 3 premières de contenu.videos dont le titre est rempli), numérotées 01 à 03
    // comme les moniteurs 3D. Le .texte « Miniatures et liens à venir. » reste en place, masqué tant que la
    // liste existe (E8 : « Lire la suite » et le repli restent intacts).
    const txt2 = assurer(k2, 'texte', 'p', T.aVenir, k2.querySelector(':scope > .titre-projet'));
    const vids = tableau(C.videos).slice(0, 3).map((v, i) => ({ v, i })).filter((x) => x.v && texte(x.v.titre));
    let liste = k2.querySelector(':scope > .videos-liste');
    if (vids.length) {
      if (!liste) { liste = h('ol', { class: 'videos-liste' }); txt2.after(liste); }
      liste.textContent = '';
      vids.forEach(({ v, i }) => {
        const url = lienSur(v.lien);
        let titre = texte(v.titre);
        if (url) { titre = h('a', {}, titre); lier(titre, url, { rel: 'noopener' }); }
        liste.append(h('li', {}, h('span', { class: 'numero' }, pad2(i + 1)), ' ', titre));
      });
      cacher(txt2, true);
    } else {
      if (liste) liste.remove();
      if (!texte(txt2.textContent)) txt2.textContent = T.aVenir;
      cacher(txt2, false);
    }
    // État initial : première sous-étape, côté gauche
    sous[s.m.index] = -1;
    appliquerSousEtape(s.m.index, 0, false);
  })(secDe('video'));

  // ----- 04 Design & 3D : trois sous-étapes (k0 la discipline, k1 le projet du monde « design », k2 la 3D)
  (function remplirDesign(s) {
    if (!s) return;
    assurerSousEtapes(s, ['gauche', 'droite', 'gauche', 'droite']);
    const [k0, k1, k2, k3] = s.sous;
    const T = TEXTES.design;
    // k0 : texte ; outils = contenu.logiciels ∩ [Photoshop, Blender]
    const txt0 = assurer(k0, 'texte', 'p', T.texte, k0.querySelector(':scope > .titre'));
    const outils0 = assurer(k0, 'tags', 'ul', null, txt0);
    outils0.classList.add('tags--outils');
    remplirTags(outils0, logicielsParmi(['Photoshop', 'Blender']));
    // k1 : le projet du monde « design » (Trip Ice), rempli comme les projets du monde Code ; sans projet, k1 masqué
    const p = PROJETS.find((x) => texte(x.monde).toLowerCase() === 'design');
    if (!p) k1.setAttribute('data-vide', '');
    else {
      k1.removeAttribute('data-vide');
      let type = k1.querySelector(':scope > .type');
      if (!type) { type = h('p', { class: 'type' }); k1.prepend(type); }
      type.textContent = exposants(p.type);
      cacher(type, !texte(p.type));
      const titre = assurer(k1, 'titre-projet', 'h3', null, type);
      titre.textContent = texte(p.titre);
      const txt = assurer(k1, 'texte', 'p', null, titre);
      txt.textContent = texte(p.texte);
      cacher(txt, !texte(p.texte));
      const tags = assurer(k1, 'tags', 'ul', null, txt);
      remplirTags(tags, p.tags);
      const livrables = listeOutils(p.tags);
      if (livrables.length) tags.setAttribute('aria-label', 'Livrables\u00a0: ' + livrables.join(', '));
      // Lien : le projet (lien) s'il est rempli, sinon la planche en grand (image), sinon rien
      let act = k1.querySelector(':scope > .actions');
      if (!act) { act = h('p', { class: 'actions' }); tags.after(act); }
      let a = act.querySelector('.lien-planche');
      if (!a) { a = h('a', { class: 'bouton bouton--secondaire lien-planche' }); act.append(a); }
      const lien = lienSur(p.lien);
      const img = lienSur(p.image);
      const nom = texte(p.titre);
      a.textContent = '';
      a.removeAttribute('target');
      a.removeAttribute('rel');
      a.removeAttribute('aria-label');
      if (lien) {
        a.append('Voir le projet ', h('span', { 'aria-hidden': 'true' }, '↗'));
        lier(a, lien);
        a.setAttribute('aria-label', `Voir le projet ${nom}${estExterne(lien) ? ' (nouvel onglet)' : ''}`);
      } else if (img) {
        a.append('Voir la planche ', h('span', { 'aria-hidden': 'true' }, '↗'));
        a.setAttribute('href', img);
        a.target = '_blank';            // posés ici (E9) : lier() retire la cible d'une adresse locale
        a.rel = 'noopener';
        a.setAttribute('aria-label', `Voir la planche ${nom} en grand (nouvel onglet)`);
      } else {
        a.removeAttribute('href');
      }
      cacher(act, !lien && !img);
    }
    // OMEGA (18/12) : k2 = logos (Ordness 2025 → 2026, BAE e-sport), k3 = rendus Blender ; textes de contenu.design,
    // sinon TEXTES.design. Les étiquettes de k2 sont des livrables, celles de k3 des outils.
    const DD = C.design && typeof C.design === 'object' ? C.design : {};
    [[k2, DD.logos, T.logos, false], [k3, DD.rendus, T.rendus, true]].forEach(([bloc, d, def, outils]) => {
      if (!bloc) return;
      d = d && typeof d === 'object' ? d : {};
      let type = bloc.querySelector(':scope > .type');
      if (!type) { type = h('p', { class: 'type' }); bloc.prepend(type); }
      type.textContent = texte(d.type) || def.type;
      const titre = assurer(bloc, 'titre-projet', 'h3', null, type);
      titre.textContent = texte(d.titre) || def.titre;
      const txt = assurer(bloc, 'texte', 'p', null, titre);
      txt.textContent = texte(d.texte) || def.texte;
      const tags = assurer(bloc, 'tags', 'ul', null, txt);
      tags.classList.toggle('tags--outils', outils);
      remplirTags(tags, texte(d.tags) || def.tags);
      const l = listeOutils(texte(d.tags) || def.tags);
      if (!outils && l.length) tags.setAttribute('aria-label', 'Livrables\u00a0: ' + l.join(', '));
    });
    // État initial : première sous-étape, côté gauche
    sous[s.m.index] = -1;
    appliquerSousEtape(s.m.index, 0, false);
  })(secDe('design'));

  // ----- 05 Contact : « M’écrire » (mailto, sinon LinkedIn, sinon « Bientôt »), CV (sinon « Bientôt »),
  // retour à l'accueil, réseaux
  (function remplirContact(s) {
    if (!s) return;
    const b = s.titre.parentNode || s.bloc;
    const txt = assurer(b, 'texte', 'p', TEXTES.contact.texte, s.titre);
    let act = b.querySelector(':scope > .actions');
    if (!act) { act = h('p', { class: 'actions' }); txt.after(act); }
    // M'écrire
    const urlEcrire = EMAIL ? 'mailto:' + EMAIL : lienSur(L.linkedin);
    let cta = act.querySelector('.cta-ecrire');
    const neuf = urlEcrire
      ? h('a', { class: 'bouton cta-ecrire' }, 'M’écrire')
      : h('span', { class: 'bouton bouton--bientot cta-ecrire', 'aria-disabled': 'true' }, 'M’écrire ', h('span', { class: 'bouton-etat' }, 'Bientôt'));
    if (cta) cta.replaceWith(neuf); else act.prepend(neuf);
    cta = neuf;
    if (urlEcrire) {
      if (EMAIL) {
        cta.setAttribute('href', urlEcrire);
        cta.setAttribute('aria-label', `M’écrire à ${EMAIL} (l’adresse est aussi copiée)`);
        cta.addEventListener('click', () => { copier(EMAIL, { discret: true }); });   // la messagerie s'ouvre de toute façon
      } else {
        lier(cta, urlEcrire, { rel: 'noopener me' });
        cta.setAttribute('aria-label', 'M’écrire sur LinkedIn (nouvel onglet)');
      }
      cta.addEventListener('pointerenter', () => emettre('ui:survol', { cible: 'email', actif: true }));
      cta.addEventListener('pointerleave', () => emettre('ui:survol', { cible: 'email', actif: false }));
    }
    // Télécharger le CV : lien de téléchargement si contenu.cv est rempli, sinon « Bientôt » inactif (§5.4)
    const cvNeuf = CV
      ? h('a', { class: 'bouton bouton--secondaire cta-cv' }, 'Télécharger le CV ', h('span', { 'aria-hidden': 'true' }, '↓'))
      : h('span', { class: 'bouton bouton--secondaire bouton--bientot cta-cv', 'aria-disabled': 'true' },
          'Télécharger le CV ', h('span', { class: 'bouton-etat' }, 'Bientôt'));
    if (CV) lier(cvNeuf, CV, { download: true });
    const cvAncien = act.querySelector('.cta-cv');
    if (cvAncien) cvAncien.replaceWith(cvNeuf); else cta.after(cvNeuf);
    // Revenir à l'accueil
    if (!act.querySelector('[data-aller="hub"]')) {
      act.append(h('button', { type: 'button', class: 'bouton bouton--secondaire', 'data-aller': 'hub' }, 'Revenir à l’accueil ', h('span', { 'aria-hidden': 'true' }, '↑')));
    }
    // Réseaux, reconstruits dans l'ordre de RESEAUX (les séparateurs « li + li » restent justes) : lien rempli →
    // lien ; YouTube et TikTok vides → « Bientôt » inactif ; LinkedIn, GitHub et Instagram vides → absents
    let ul = b.querySelector(':scope > .liens-sociaux');
    if (!ul) { ul = h('ul', { class: 'liens-sociaux', 'aria-label': 'Réseaux et liens' }); act.after(ul); }
    ul.textContent = '';
    RESEAUX.forEach(([k, nom]) => {
      const url = lienSur(L[k]);
      if (url) {
        const a = h('a', { class: 'lien', 'data-lien': k }, nom);
        lier(a, url, { rel: 'noopener me' });
        ul.append(h('li', {}, a));
      } else if (RESEAUX_BIENTOT.includes(k)) {
        ul.append(h('li', {}, h('span', { class: 'lien-bientot', 'data-lien': k, 'aria-disabled': 'true' }, nom + ' ', h('span', { class: 'bouton-etat' }, 'Bientôt'))));
      }
    });
    cacher(ul, !ul.children.length);
    // Micro-pied
    const pied = assurer(b, 'micro-pied', 'p', null, null);
    pied.textContent = MICRO_PIED;
  })(secDe('contact'));

  // Lire la suite : textes courants des blocs (mobile)
  $$('.chapitre .texte', principal).forEach((el) => ajouterLireSuite(el));

  // Applique une sous-étape au monde i (actif ou non) : bloc .actif et côté du texte (data-cote)
  function appliquerSousEtape(i, k, animer) {
    const s = SEC[i];
    if (!s || !s.sous.length) return false;
    k = clamp(k | 0, 0, s.sous.length - 1);
    if (sous[i] === k) return false;
    sous[i] = k;
    s.sous.forEach((b, j) => b.classList.toggle('actif', j === k));
    const cote = s.sous[k].getAttribute('data-cote') === 'droite' ? 'droite' : 'gauche';
    s.el.setAttribute('data-cote', cote);
    if (i === courant) {
      racine.setAttribute('data-cote', cote);
      if (animer) {
        const t = s.sous[k].querySelector('.titre-projet, .titre');
        if (t && texte(t.textContent) && !s.sous[k].hasAttribute('data-vide')) annonce.textContent = texte(t.textContent);
      }
    }
    requestAnimationFrame(majLireSuite);
    return true;
  }

  // ================================================================ visibilité des sections
  // .actif dès que p entre dans meta.contenu (fondu de 0,04 centré sur la borne), .sortie après.
  // Les apparitions (titre mot par mot, fondus décalés) sont les transitions d'interface.css.
  function majSection(i, p) {
    const s = SEC[i];
    if (!s) return;
    let etat = 0;
    if (i === courant) {
      const [c0, c1] = plage(i);
      if (p >= c0 - 0.02) etat = p > c1 + 0.02 ? 2 : 1;
    }
    if (etat === etatSection[i]) return;
    const avant = etatSection[i];
    etatSection[i] = etat;
    s.el.classList.toggle('actif', etat > 0);
    s.el.classList.toggle('sortie', etat === 2);
    if (i === courant) racine.classList.toggle('ui-sans-texte', etat !== 1);
    if (etat === 1 && avant !== 1) {
      requestAnimationFrame(majLireSuite);
      if (focusApres && focusApres.i === i) poserFocusTitre(i);
    }
  }
  // Après un saut lancé au clavier depuis le contenu (WCAG 2.4.3) : le focus, resté sur un élément
  // désormais masqué, passe au titre du monde d'arrivée. Jamais volé si l'utilisateur l'a déplacé.
  function focusPerdu() {
    const a = document.activeElement;
    if (!a || a === document.body || a === racine || !a.isConnected) return true;
    if (a.closest('[aria-hidden="true"], [hidden]')) return true;
    try { return getComputedStyle(a).visibility === 'hidden' || !a.getClientRects().length; } catch (e) { return true; }
  }
  function poserFocusTitre(i) {
    const f = focusApres;
    focusApres = null;
    if (!f || performance.now() - f.t > 6000) return;
    const t = SEC[i] && SEC[i].titre;
    if (!t) return;
    if (!t.hasAttribute('tabindex')) t.setAttribute('tabindex', '-1');
    requestAnimationFrame(() => {
      if (courant !== i || !focusPerdu()) return;
      try { t.focus({ preventScroll: true }); } catch (e) { /* titre masqué */ }
    });
  }
  // Ancres permises (hors fiche, menu, écran d'entrée, début d'intro)
  const ancresPermises = () => courant >= 0 && !ficheEtat && !menuMobileOuvert
    && !enEntree() && !(enIntro() && !/\btitre\b/.test(racine.getAttribute('data-intro') || ''));

  // ================================================================ ancres 3D
  // Légendes (.ancre--legende) : texte seul, sans filet ni point, coin haut gauche sur le point 3D.
  // Autres ancres (repli) : étiquette reliée au point par un filet à angle droit (::before / ::after).
  function enfant(el, classe, tag, texteDefaut) {
    let e = el.querySelector('.' + classe);
    if (!e) { e = h(tag || 'span', { class: classe }); el.append(e); }
    if (texteDefaut != null && !texte(e.textContent)) e.textContent = texteDefaut;
    return e;
  }
  // Remplit l'étiquette ; renvoie true si l'ancre n'a rien à montrer
  function remplirAncre(a) {
    const { id, el } = a;
    let m;
    if ((m = id.match(/^hub-portail-([a-z0-9]+)$/))) {
      // Portail de l'accueil : « 01 Code » à l'encre, puis « Sites, jeux web, Unity » en argent
      a.legende = true;
      el.classList.add('ancre--legende');
      const i = metas.findIndex((x) => x.id === m[1]);
      if (i < 0) return true;
      el.textContent = '';
      el.append(
        h('span', { class: 'ancre-titre' }, h('span', { class: 'ancre-num' }, metas[i].numero), ' ', metas[i].nom),
        LEGENDES[m[1]] ? h('span', { class: 'ancre-desc' }, LEGENDES[m[1]]) : null);
      return false;
    }
    if ((m = id.match(/^([a-z0-9]+)-sortie$/))) {
      // Portail de sortie : « Suivant · 02 Depth Blitz » (le monde suivant)
      a.legende = true;
      a.sortie = true;
      el.classList.add('ancre--legende');
      const i = metas.findIndex((x) => x.id === m[1]);
      const suivant = i >= 0 ? metas[i + 1] : null;
      if (!suivant) return true;
      el.textContent = '';
      el.append(h('span', { class: 'ancre-titre' }, h('span', { class: 'ancre-num' }, `Suivant · ${suivant.numero}`), ' ', suivant.nom));
      return false;
    }
    enfant(el, 'ancre-libelle');
    return !texte(el.textContent);   // ancre inconnue : un point relié, montré seulement s'il a un texte
  }
  function obtenirAncre(id) {
    let a = ANCRES.get(id);
    if (a) return a;
    let el = $(`.ancre[data-ancre="${echapperSel(id)}"]`, conteneurAncres);
    let cree = false;
    if (!el) { el = h('div', { class: 'ancre', 'data-ancre': id }); conteneurAncres.append(el); cree = true; }
    el.classList.add('cachee');
    a = {
      id, el, cree, cible: null, chapitre: id.split('-')[0], px: NaN, py: NaN, vis: 0, gauche: false, dessus: false,
      prefG: false, pl: -1, cle: '', lw: 0, lh: 0, ancreY: 0, vide: false, legende: false, sortie: false,
    };
    a.vide = remplirAncre(a);
    ANCRES.set(id, a);
    return a;
  }
  // Les ancres présentes dans le HTML sont remplies tout de suite (les mondes posent les cibles)
  $$('.ancre[data-ancre]', conteneurAncres).forEach((el) => obtenirAncre(el.getAttribute('data-ancre')));

  function ancre(id, cible) {
    id = texte(id);
    if (!id) return;
    const a = obtenirAncre(id);
    a.cible = cible || null;
  }
  function retirerAncre(id) {
    const a = ANCRES.get(texte(id));
    if (!a) return;
    a.cible = null;
    a.vis = 0;
    a.pl = -1;
    a.el.classList.add('cachee');
    if (a.cree) { a.el.remove(); ANCRES.delete(a.id); }
  }

  const pos = { x: 0, y: 0, z: 0 };
  const ecran = [0, 0, 0];
  function positionMonde(c) {
    try {
      if (typeof c === 'function') {
        const v = c();
        return v && Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z) ? v : null;
      }
      if (c && c.matrixWorld && c.matrixWorld.elements) {
        if (typeof c.updateWorldMatrix === 'function') c.updateWorldMatrix(true, false);
        const e = c.matrixWorld.elements;
        pos.x = e[12]; pos.y = e[13]; pos.z = e[14];
        return pos;
      }
      if (c && Number.isFinite(c.x) && Number.isFinite(c.y) && Number.isFinite(c.z)) return c;
    } catch (e) { /* cible détruite */ }
    return null;
  }
  // Projection monde → écran (matrices three en colonnes) ; [x, y, distance de vue]
  function projeter(p, v, m, W, H) {
    const x = p.x, y = p.y, z = p.z;
    const vx = v[0] * x + v[4] * y + v[8] * z + v[12];
    const vy = v[1] * x + v[5] * y + v[9] * z + v[13];
    const vz = v[2] * x + v[6] * y + v[10] * z + v[14];
    const cx = m[0] * vx + m[4] * vy + m[8] * vz + m[12];
    const cy = m[1] * vx + m[5] * vy + m[9] * vz + m[13];
    const cw = m[3] * vx + m[7] * vy + m[11] * vz + m[15];
    if (cw <= 1e-4) return null;   // derrière la caméra
    ecran[0] = (cx / cw * 0.5 + 0.5) * W;
    ecran[1] = (0.5 - cy / cw * 0.5) * H;
    ecran[2] = cw;
    return ecran;
  }
  // ----- Évitement (ancres de repli) : une étiquette ne chevauche jamais le chrome, le rail, le bloc du
  // monde, une autre ancre, et ne sort pas de l'écran. Placements essayés dans l'ordre : côté préféré,
  // côté opposé, filet vertical rallongé (58 puis 90 px), filet horizontal seul, étiquette centrée
  // au-dessus du point ; en dernier recours l'ancre se masque. Obstacles relus 4 fois par seconde.
  const PLACEMENTS = [['p', 26], ['o', 26], ['p', 58], ['o', 58], ['p', 90], ['o', 90], ['p', 0], ['o', 0], ['dessus', 16], ['dessus', 50]];
  const OBST = { t: -1e9, liste: [], survol: false, chap: -1, W: 0, H: 0 };
  function boiteVisible(el) {
    if (!el || el.hidden || !el.getClientRects().length) return null;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.05) return null;
    const b = el.getBoundingClientRect();
    return b.width >= 2 && b.height >= 2 ? b : null;
  }
  function majObstacles(mobile, survolRail) {
    const liste = [];
    const pousser = (b, m) => { if (b) liste.push([b.left - m, b.top - m, b.right + m, b.bottom + m]); };
    ['#identite', '#statut', '#actions-haut', '#compteur-mobile'].forEach((s) => pousser(boiteVisible($(s)), 14));
    if (poseFl.ok) { const dx = (poseFl.x1 - poseFl.x0) * 0.2, dy = (poseFl.y1 - poseFl.y0) * 0.3; liste.push([poseFl.x0 + dx, poseFl.y0 + dy, poseFl.x1 - dx, poseFl.y1]); }
    if (!mobile) {
      $$('li', rail).forEach((li) => pousser(boiteVisible(li), 8));
      pousser(boiteVisible($('#rail-compteur')), 8);
      $$('.rail-nom', rail).forEach((n) => pousser(survolRail && n.getClientRects().length ? n.getBoundingClientRect() : boiteVisible(n), 8));
    }
    const s = SEC[courant];
    if (s) $$(':scope > .bloc > *', s.el).forEach((el) => pousser(boiteVisible(el), 12));
    OBST.liste = liste;
  }
  const chevauche = (a, b, m) => a[0] < b[2] + m && a[2] > b[0] - m && a[1] < b[3] + m && a[3] > b[1] - m;
  // Rectangles [étiquette, filet] d'un placement (le point 3D est en x, y)
  function rectsPlacement(a, k, x, y, W) {
    const [cote, hf] = PLACEMENTS[k];
    const w = a.lw, hl = a.lh;
    if (cote === 'dessus') {
      const gauche = clamp(Math.round(x - w / 2), 8, Math.max(8, W - 8 - w));
      const haut = y - hf - hl;
      return [[gauche, haut, gauche + w, haut + hl], [x - 3, haut + hl, x + 3, y + 3], gauche, haut];
    }
    const g = cote === 'p' ? a.prefG : !a.prefG;
    const top = y - a.ancreY - hf;
    return g
      ? [[x - 40 - w, top, x - 40, top + hl], [x - 35, top + a.ancreY, x + 3, y + 3]]
      : [[x + 40, top, x + 40 + w, top + hl], [x - 3, top + a.ancreY, x + 35, y + 3]];
  }
  function placementLibre(R, W, H, poses, m) {
    const [lab, fil] = R;
    if (lab[0] < 6 + m || lab[2] > W - 6 - m || lab[1] < 6 + m || lab[3] > H - 6 - m) return false;
    for (const o of OBST.liste) if (chevauche(lab, o, m) || chevauche(fil, o, m)) return false;
    for (const o of poses) if (chevauche(lab, o, m + 6) || chevauche(fil, o, m)) return false;
    return true;
  }
  function mesurerAncre(a) {
    const larg = a.el.offsetWidth || 0;
    if (!larg) return false;
    if (a.legende) {
      a.lw = larg;
      a.lh = a.el.offsetHeight || 16;
      return true;
    }
    a.lw = Math.max(1, larg - (a.dessus ? 0 : 40));
    a.lh = a.el.offsetHeight || 16;
    if (!a.ancreY) a.ancreY = parseFloat(getComputedStyle(a.el).getPropertyValue('--ancre-y')) || 7;
    return true;
  }
  function appliquerPlacement(a, k, x, y, R) {
    const [cote, hf] = PLACEMENTS[k];
    const dessus = cote === 'dessus';
    const g = !dessus && (cote === 'p' ? a.prefG : !a.prefG);
    if (dessus !== !!a.dessus) { a.dessus = dessus; a.el.classList.toggle('dessus', dessus); }
    if (g !== a.gauche) { a.gauche = g; a.el.classList.toggle('gauche', g); }
    const tx = dessus ? R[2] : x;
    const ty = dessus ? R[3] : y;
    const cle = `${tx},${ty},${k},${dessus ? x - R[2] : 0}`;
    if (cle === a.cle) return;
    a.cle = cle;
    a.el.style.transform = `translate3d(${tx}px,${ty}px,0)`;
    if (dessus) {
      a.el.style.setProperty('--px', `${x - R[2]}px`);
      a.el.style.setProperty('--gap', `${hf}px`);
      a.el.style.removeProperty('--ancre-h');
    } else {
      a.el.style.removeProperty('--px');
      a.el.style.removeProperty('--gap');
      if (hf !== 26) a.el.style.setProperty('--ancre-h', `${hf}px`); else a.el.style.removeProperty('--ancre-h');
    }
  }
  // Légendes : coin haut gauche 6 px sous le point, gardées dans l'écran ; une légende qui en chevauche
  // une autre descend sous elle (en escalier). Toujours visibles (bureau et tactile), sans survol.
  function placerLegendes(liste, W, H) {
    const poses = [];
    liste.sort((u, v) => u.px - v.px);
    for (const a of liste) {
      if (!a.lw) { cacherAncre(a); continue; }
      let gauche = clamp(Math.round(a.px), 8, Math.max(8, W - 8 - a.lw));
      let haut = Math.round(a.py + 6);
      // la grande flèche posée devant une porte : l'étiquette se range à gauche de sa pointe
      if (poseFl.ok && !fleches.classList.contains('en-route')) {
        const mx = (poseFl.x0 + poseFl.x1) / 2, bas = haut + a.lh, k = clamp((bas + 4 - poseFl.y0) / Math.max(1, poseFl.y1 - poseFl.y0), 0, 1);
        const bord = mx - (mx - poseFl.x0) * k - 12;
        a.decFl = bas > poseFl.y0 - 4 && haut < poseFl.y1 && gauche < mx && gauche + a.lw > bord ? Math.round(gauche + a.lw - bord) : 0;
      }
      gauche = Math.max(8, gauche - (a.decFl || 0));
      for (let essai = 0; essai < 6; essai++) {
        let bas = -1;
        for (const r of poses) {
          if (gauche < r[2] + 10 && gauche + a.lw > r[0] - 10 && haut < r[3] + 4 && haut + a.lh > r[1] - 4) bas = Math.max(bas, r[3]);
        }
        if (bas < 0) break;
        haut = bas + 6;
      }
      haut = Math.min(haut, Math.max(8, H - 8 - a.lh));
      poses.push([gauche, haut, gauche + a.lw, haut + a.lh]);
      const cle = `${gauche},${haut}`;
      if (cle !== a.cle) { a.cle = cle; a.el.style.transform = `translate3d(${gauche}px,${haut}px,0)`; }
      if (!a.vis) { a.vis = 1; a.el.classList.remove('cachee'); }
    }
    return poses;
  }
  // Le défilement a quitté le monde courant (saut demandé, monde suivant encore en chargement) :
  // les ancres s'effacent tout de suite, sans attendre le changement de monde
  function ancresEnTransit() {
    if (courant < 0) return true;
    if (Gc < courant - 0.005 || Gc > courant + 1.005) return true;
    const d = derniereCible;
    return !!(d && performance.now() - d.t < 2500 && clamp(Math.floor(d.G - 1e-6), 0, N - 1) !== courant);
  }
  function cacherAncre(a) {
    if (!a.vis) return;
    a.vis = 0;
    a.pl = -1;
    a.el.classList.add('cachee');
  }
  function majAncres(camera, w, hh) {
    if (!ANCRES.size) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let W = +w || vw;
    let H = +hh || vh;
    if (W > vw * 1.15 || H > vh * 1.15) { W = vw; H = vh; }   // pixels physiques reçus : on repasse en CSS
    const idCourant = metas[courant] ? metas[courant].id : '';
    const permises = ancresPermises() && !ancresEnTransit();
    const sectionVisible = courant >= 0 && etatSection[courant] === 1;
    const mobile = !!mqMobile.matches;
    let V = null;
    let P = null;
    if (permises && camera && camera.matrixWorldInverse && camera.projectionMatrix) {
      try { if (typeof camera.updateMatrixWorld === 'function') camera.updateMatrixWorld(); } catch (e) { /* caméra figée */ }
      V = camera.matrixWorldInverse.elements;
      P = camera.projectionMatrix.elements;
    }
    // 1. points projetés des ancres candidates (aucune écriture DOM ici)
    const cand = [];
    const legendes = [];
    for (const a of ANCRES.values()) {
      let ok = false;
      // Les légendes restent visibles tant que leur monde est courant ; les autres suivent le bloc de texte
      if (V && a.cible && !a.vide && a.chapitre === idCourant && (a.legende || sectionVisible)) {
        const p = positionMonde(a.cible);
        const r = p ? projeter(p, V, P, W, H) : null;
        if (r && r[0] > -20 && r[0] < W + 20 && r[1] > -20 && r[1] < H + 20 && !(a.sortie && r[2] > PROFONDEUR_SORTIE)) {
          a.px = Math.round(r[0]);
          a.py = Math.round(r[1]);
          (a.legende ? legendes : cand).push(a);
          ok = true;
        }
      }
      if (!ok) cacherAncre(a);
    }
    if (!cand.length && !legendes.length) return;
    // 2. lectures groupées : obstacles et tailles des étiquettes (4 fois par seconde, ou si la vue change)
    const now = performance.now();
    const survolRail = !mobile && rail.matches(':hover, :focus-within');
    const relire = now - OBST.t > 250 || survolRail !== OBST.survol || OBST.chap !== courant || OBST.W !== W || OBST.H !== H;
    if (relire) {
      OBST.t = now; OBST.survol = survolRail; OBST.chap = courant; OBST.W = W; OBST.H = H;
      if (cand.length) majObstacles(mobile, survolRail);
    }
    for (const a of legendes) if (relire || !a.lw) mesurerAncre(a);
    for (const a of cand) if (relire || !a.lw) mesurerAncre(a);
    // 3. légendes d'abord (toujours visibles), puis les autres en évitant celles déjà posées
    const poses = placerLegendes(legendes, W, H);
    cand.sort((u, v) => (v.el.classList.contains('actif') ? 1 : 0) - (u.el.classList.contains('actif') ? 1 : 0));
    for (const a of cand) {
      const x = a.px, y = a.py;
      if (!a.lw) { cacherAncre(a); continue; }
      let choix = -1;
      let Rchoix = null;
      if (a.pl >= 0) {
        const R = rectsPlacement(a, a.pl, x, y, W);
        if (placementLibre(R, W, H, poses, 0)) { choix = a.pl; Rchoix = R; }
      }
      // Retour vers un placement mieux classé dès qu'il est libre avec de la marge (pas de va-et-vient)
      const fin = choix >= 0 ? choix : PLACEMENTS.length;
      for (let k = 0; k < fin; k++) {
        const R = rectsPlacement(a, k, x, y, W);
        if (placementLibre(R, W, H, poses, choix >= 0 ? 16 : 0)) { choix = k; Rchoix = R; break; }
      }
      if (choix < 0) { cacherAncre(a); continue; }
      a.pl = choix;
      appliquerPlacement(a, choix, x, y, Rchoix);
      poses.push(Rchoix[0], Rchoix[1]);
      if (!a.vis) { a.vis = 1; a.el.classList.remove('cachee'); }
    }
  }

  // ================================================================ fiche (code conservé ; rien ne l'ouvre dans ce tour)
  const fiche = $('aside#fiche') || $('#fiche') || corps.appendChild(h('aside', { id: 'fiche' }));
  fiche.setAttribute('role', 'dialog');
  fiche.setAttribute('aria-modal', 'true');
  fiche.setAttribute('aria-labelledby', 'fiche-titre');
  fiche.hidden = true;
  let ficheCorps = fiche.querySelector('.fiche-corps');
  if (!ficheCorps) { fiche.textContent = ''; ficheCorps = fiche.appendChild(h('div', { class: 'fiche-corps' })); }

  // Couverture typographique d'un projet sans image
  function couverture(p, i) {
    const titre = texte(p && p.titre) || '?';
    let motif = texte(p && p.motif).toLowerCase();
    if (!motif) motif = /mot de passe/i.test(titre) ? 'motdepasse' : /tiled|carte/i.test(titre) ? 'tuiles' : /360|commer/i.test(titre) ? '360' : 'initiale';
    const c = h('div', { class: 'ui-couv', 'data-motif': motif, role: 'img', 'aria-label': `Couverture typographique du projet ${titre}` });
    if (motif === 'motdepasse') {
      // Colonnes de caractères, trois lignes surlignées (graine fixe : même rendu à chaque visite)
      const jeu = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789#$%&*+=?@';
      let graine = 7 + i * 131;
      const alea = () => { graine = (graine * 16807) % 2147483647; return graine / 2147483647; };
      const pre = h('pre', { class: 'ui-couv-mdp', 'aria-hidden': 'true' });
      for (let l = 0; l < 9; l++) {
        let s = '';
        for (let k = 0; k < 18; k++) s += jeu[Math.floor(alea() * jeu.length)];
        pre.append(l === 2 || l === 5 || l === 7 ? h('b', {}, s) : s, '\n');
      }
      c.append(pre);
    } else if (motif === 'tuiles') {
      const sv = hs('svg', { class: 'ui-couv-chemin', viewBox: '0 0 16 10', preserveAspectRatio: 'none', 'aria-hidden': 'true' });
      sv.append(hs('path', { d: 'M0 7.5H3.5V4.5H7.5V8.5H10.5V2.5H13.5V5.5H16' }));
      c.append(sv);
    }
    c.append(h('span', { class: 'ui-couv-init', 'aria-hidden': 'true' }, titre.charAt(0).toLocaleUpperCase('fr-FR')),
      h('span', { class: 'ui-couv-num', 'aria-hidden': 'true' }, pad2(i + 1)));
    return c;
  }

  // Contenu : numéro, titre, type, texte, image à plat, lien, navigation
  function rendreFiche(ch, idx) {
    const els = [];
    const nav = h('nav', { class: 'fiche-nav', 'aria-label': 'Navigation de la fiche' });
    if (ch === 'zeta') {
      const p = PROJETS[idx];
      els.push(h('p', { class: 'fiche-num' }, `Projet ${pad2(idx + 1)} / ${pad2(PROJETS.length)}`));
      els.push(h('h2', { class: 'fiche-titre', id: 'fiche-titre', tabindex: '-1' }, texte(p.titre)));
      if (texte(p.type)) els.push(h('p', { class: 'fiche-type' }, exposants(p.type)));
      if (texte(p.texte)) els.push(h('div', { class: 'fiche-texte' }, h('p', {}, texte(p.texte))));
      const img = lienSur(p.image);
      els.push(img
        ? h('figure', { class: 'fiche-image' }, image(img, null, { alt: `Visuel du projet ${texte(p.titre)}`, loading: 'eager' }))
        : h('div', { class: 'fiche-couv' }, couverture(p, idx)));
      const url = lienSur(p.lien);
      if (url) {
        const a = lienFleche('a', 'Voir le projet', '↗', { class: 'lien' });
        lier(a, url);
        els.push(h('p', { class: 'fiche-liens' }, a));
      }
      if (PROJETS.length > 1) nav.append(lienFleche('button', 'Projet suivant', '→', { class: 'lien lien-fleche fiche-suivant' }));
    } else {
      els.push(h('p', { class: 'fiche-num' }, 'Depth Blitz · Jeu mobile'));
      els.push(h('h2', { class: 'fiche-titre', id: 'fiche-titre', tabindex: '-1' }, 'Depth Blitz'));
      if (texte(DB.role)) els.push(h('p', { class: 'fiche-type' }, texte(DB.role)));
      if (texte(DB.statut)) els.push(h('p', { class: 'fiche-statut' }, texte(DB.statut)));
      if (texte(DB.texte)) els.push(h('div', { class: 'fiche-texte' }, h('p', {}, texte(DB.texte))));
      const k = CAPTURES.length ? clamp(idx | 0, 0, CAPTURES.length - 1) : -1;
      const principale = k >= 0
        ? image(CAPTURES[k], null, { alt: `Capture ${k + 1} de Depth Blitz`, loading: 'eager' })
        : image(SOUS_MARIN[0], SOUS_MARIN[1], { alt: 'Le Classic, premier sous-marin de Depth Blitz, jaune avec un visage LED', width: 520, height: 520, loading: 'eager' });
      els.push(h('figure', { class: 'fiche-image' }, principale));
      if (CAPTURES.length > 1) {
        const vign = h('div', { class: 'fiche-vignettes', role: 'group', 'aria-label': 'Captures' });
        CAPTURES.forEach((src, j) => {
          const b = h('button', { type: 'button', 'aria-label': `Capture ${j + 1}`, 'aria-current': j === k ? 'true' : 'false' }, image(src, null, { alt: '' }));
          b.addEventListener('click', () => {
            principale.src = src;
            principale.alt = `Capture ${j + 1} de Depth Blitz`;
            $$('button', vign).forEach((x, n) => x.setAttribute('aria-current', n === j ? 'true' : 'false'));
          });
          vign.append(b);
        });
        els.push(vign);
      } else if (!CAPTURES.length) {
        // Pas encore de captures : trois emplacements au format téléphone, clairement cadrés
        els.push(h('div', { class: 'fiche-emplacements' }, [0, 1, 2].map((j) => emplacement('telephone', 'telephone', `Capture ${j + 1}`, 'À venir'))));
      }
      els.push(h('p', { class: 'fiche-faits' }, FAITS_DB));
      els.push(boutonsJeu('fiche-boutons'));
    }
    nav.append(h('button', { type: 'button', class: 'lien fiche-fermer' }, 'Fermer ', h('span', { 'aria-hidden': 'true' }, '✕')));
    els.push(nav);
    // En tête : numéro et un second « Fermer ✕ », visible dès l'ouverture (le premier est en fin de fiche)
    const tete = h('div', { class: 'fiche-tete' }, els.shift(),
      h('button', { type: 'button', class: 'lien fiche-fermer', 'aria-label': 'Fermer la fiche' }, 'Fermer ', h('span', { 'aria-hidden': 'true' }, '✕')));
    els.unshift(tete);
    ficheCorps.textContent = '';
    ficheCorps.append(...els);
    ficheCorps.scrollTop = 0;
    return els;
  }

  // Inchangé depuis la v2 : seules les clés 'zeta' (projets) et 'delta' (jeu) ouvrent une fiche ; aucun monde
  // de la v3 ne les emploie, donc rien ne l'ouvre dans ce tour.
  function ouvrirFiche(d, emettreBus) {
    if (!d) return;
    let ch = d.chapitre;
    if (typeof ch === 'number') ch = metas[clamp(ch | 0, 0, N - 1)].id;
    ch = texte(ch);
    const idx = Math.max(0, d.index == null ? 0 : (Math.round(+d.index) || 0));
    if (ch === 'zeta' && idx >= PROJETS.length) { allerChapitre(N - 1); return; }   // « Votre projet ? » mène au contact
    if (ch !== 'zeta' && ch !== 'delta') return;
    if (ficheEtat && ficheEtat.chapitre === ch && ficheEtat.index === idx) return;
    const dejaOuverte = !!ficheEtat;
    ficheEtat = { chapitre: ch, index: idx };
    fermerMenuPlus(false);
    clearTimeout(ficheMinuteur);
    if (!dejaOuverte) {
      const actif = document.activeElement;
      ficheRetour = actif && actif !== document.body && !fiche.contains(actif) ? actif : null;
      // État fermé affiché, puis ouverture : les transitions d'interface.css se jouent
      fiche.classList.remove('ouverte');
      fiche.classList.add('fermee');
      fiche.hidden = false;
      fiche.removeAttribute('aria-hidden');
      rendreFiche(ch, idx);
      reflow(fiche);
      fiche.classList.remove('fermee');
      fiche.classList.add('ouverte');
      racine.classList.add('ui-fiche-ouverte');
    } else {
      const els = rendreFiche(ch, idx);
      if (!reduit()) els.forEach((el, k) => anime(el, [{ opacity: 0, transform: 'translateX(16px)' }, { opacity: 1, transform: 'none' }], { duration: 500, delay: k * 50 }));
    }
    const titre = $('#fiche-titre', fiche);
    if (titre) { try { titre.focus({ preventScroll: true }); } catch (e) { titre.focus(); } }
    jouer('clic');
    if (emettreBus) emettre('fiche:ouvrir', { chapitre: ch, index: idx });
  }

  function fermerFiche(emettreBus) {
    if (!ficheEtat) return;
    ficheEtat = null;
    racine.classList.remove('ui-fiche-ouverte');
    fiche.classList.remove('ouverte');
    fiche.classList.add('fermee');
    fiche.setAttribute('aria-hidden', 'true');
    clearTimeout(ficheMinuteur);
    ficheMinuteur = setTimeout(() => {
      if (ficheEtat) return;   // rouverte entre-temps
      fiche.hidden = true;
      fiche.classList.remove('fermee');
    }, reduit() ? 0 : 480);
    if (fiche.contains(document.activeElement) || document.activeElement === document.body) {
      const retour = ficheRetour && ficheRetour.isConnected ? ficheRetour : null;
      if (retour) { try { retour.focus({ preventScroll: true }); } catch (e) { /* élément masqué */ } }
    }
    ficheRetour = null;
    if (emettreBus) emettre('fiche:fermer', {});
  }

  // Clic hors de la fiche (scène, ou partie transparente de #fiche) : fermeture. L'appui doit avoir
  // commencé dehors (une sélection de texte qui finit hors de la colonne ne ferme rien).
  const horsFiche = (t) => !!t && (t === fiche || t.id === 'scene');
  let appuiHorsFiche = false;
  document.addEventListener('pointerdown', (e) => { appuiHorsFiche = !!ficheEtat && horsFiche(e.target); }, true);
  document.addEventListener('click', (e) => {
    const ok = appuiHorsFiche && !!ficheEtat && horsFiche(e.target);
    appuiHorsFiche = false;
    if (ok) fermerFiche(true);
  }, true);

  function ficheSuivante() {
    if (!ficheEtat || ficheEtat.chapitre !== 'zeta' || PROJETS.length < 2) return;
    const i = (ficheEtat.index + 1) % PROJETS.length;
    ouvrirFiche({ chapitre: 'zeta', index: i }, true);
  }

  // ================================================================ menu mobile
  const menuMobile = $('#menu-mobile') || corps.appendChild(h('div', { id: 'menu-mobile' }));
  menuMobile.setAttribute('role', 'dialog');
  menuMobile.setAttribute('aria-modal', 'true');
  if (!menuMobile.hasAttribute('aria-label')) menuMobile.setAttribute('aria-label', 'Menu');
  menuMobile.hidden = true;
  boutonMenu.setAttribute('aria-controls', 'menu-mobile');
  boutonMenu.setAttribute('aria-expanded', 'false');
  boutonMenu.setAttribute('aria-haspopup', 'dialog');
  const boutonsMenu = [];
  (function construireMenuMobile() {
    let liste = menuMobile.querySelector('.menu-chapitres');
    const existants = liste ? $$('[data-aller]', liste) : [];
    if (existants.length >= N) {
      existants.slice(0, N).forEach((b, i) => { b.setAttribute('data-aller', metas[i].id); boutonsMenu.push(b); });
    } else {
      menuMobile.textContent = '';
      menuMobile.append(h('div', { class: 'menu-tete' }, h('span', {}, 'Menu'), h('button', { type: 'button', class: 'menu-fermer' }, 'Fermer ', h('span', { 'aria-hidden': 'true' }, '✕'))));
      liste = h('ol', { class: 'menu-chapitres' });
      metas.forEach((m, i) => {
        const b = h('button', { type: 'button', 'data-aller': m.id }, glyphe(i), h('span', { class: 'menu-nom' }, m.nom));
        boutonsMenu.push(b);
        liste.append(h('li', { 'data-i': i }, b));
      });
      menuMobile.append(h('nav', { 'aria-label': 'Mondes' }, liste),
        h('p', { class: 'menu-liens' },
          h('a', { class: 'lien', href: 'simple.html' }, 'Version simple ', h('span', { 'aria-hidden': 'true' }, '↗')),
          h('a', { class: 'lien menu-ecrire' }, 'Écrire ', h('span', { 'aria-hidden': 'true' }, '↗')),
          h('a', { class: 'lien menu-cv' }, 'CV ', h('span', { 'aria-hidden': 'true' }, '↓'))));
    }
    boutonsMenu.forEach((b, i) => b.setAttribute('aria-label', `${metas[i].numero} ${metas[i].nom}`));
    if (!menuMobile.querySelector('.menu-fermer')) menuMobile.prepend(h('button', { type: 'button', class: 'menu-fermer' }, 'Fermer ', h('span', { 'aria-hidden': 'true' }, '✕')));
    // Réglage « Effets de passage : pleins / atténués » : le menu ⋯ est masqué sous 768 px
    if (!menuMobile.querySelector('.menu-eclairs')) {
      const groupe = h('div', { class: 'menu-eclairs', role: 'group', 'aria-label': 'Effets de passage' },
        h('span', { 'aria-hidden': 'true' }, 'Effets de passage'),
        h('button', { type: 'button', class: 'lien', 'data-eclairs': 'pleins' }, 'Pleins'),
        h('button', { type: 'button', class: 'lien', 'data-eclairs': 'attenues' }, 'Atténués'));
      const pied = menuMobile.querySelector('.menu-liens');
      if (pied) pied.before(groupe); else menuMobile.append(groupe);
    }
    majBoutonsEclairs();
    poserEcrire(menuMobile.querySelector('.menu-ecrire'));
    const menuCv = menuMobile.querySelector('.menu-cv');
    lier(menuCv, CV, { download: true });
    cacher(menuCv, !CV);
  })();
  function ouvrirMenuMobile() {
    if (menuMobileOuvert) return;
    menuMobileOuvert = true;
    clearTimeout(menuMobileMinuteur);
    menuMobile.classList.add('fermee');
    menuMobile.hidden = false;
    menuMobile.removeAttribute('aria-hidden');
    reflow(menuMobile);
    menuMobile.classList.remove('fermee');
    menuMobile.classList.add('ouvert');
    boutonMenu.setAttribute('aria-expanded', 'true');
    racine.classList.add('ui-menu-ouvert');
    fermerMenuPlus(false);
    const premier = boutonsMenu[Math.max(0, courant)] || boutonsMenu[0];
    if (premier) premier.focus({ preventScroll: true });
  }
  function fermerMenuMobile(rendreFocus = true) {
    if (!menuMobileOuvert) return;
    menuMobileOuvert = false;
    menuMobile.classList.remove('ouvert');
    menuMobile.classList.add('fermee');
    menuMobile.setAttribute('aria-hidden', 'true');
    boutonMenu.setAttribute('aria-expanded', 'false');
    racine.classList.remove('ui-menu-ouvert');
    clearTimeout(menuMobileMinuteur);
    menuMobileMinuteur = setTimeout(() => {
      if (menuMobileOuvert) return;
      menuMobile.hidden = true;
      menuMobile.classList.remove('fermee');
    }, reduit() ? 0 : 420);
    if (rendreFocus) { try { boutonMenu.focus({ preventScroll: true }); } catch (e) { /* masqué sur desktop */ } }
  }
  boutonMenu.addEventListener('click', (e) => { e.preventDefault(); if (menuMobileOuvert) fermerMenuMobile(); else ouvrirMenuMobile(); });

  // ================================================================ curseur personnalisé
  const curseur = $('#curseur') || corps.appendChild(h('div', { id: 'curseur', 'aria-hidden': 'true' }));
  const cPoint = curseur.querySelector('.point') || curseur.appendChild(h('div', { class: 'point' }));
  const cAnneau = curseur.querySelector('.anneau') || curseur.appendChild(h('div', { class: 'anneau' }));
  const cLibelle = curseur.querySelector('.libelle') || curseur.appendChild(h('div', { class: 'libelle' }));
  curseur.setAttribute('aria-hidden', 'true');
  cLibelle.textContent = '';
  const curseurPermis = () => !!mqFin.matches && !reduit() && cur.souris;
  function majModeCurseur() {
    const objet = cur.objet != null;
    curseur.classList.toggle('objet', objet);
    curseur.classList.toggle('lien', !objet && cur.surLien);
    const lib = objet ? majuscules(cur.objet) : '';
    if (cLibelle.textContent !== lib) cLibelle.textContent = lib;
  }
  function curseurLibelle(lib) {
    // chaîne (même vide) : objet 3D survolé ; null / undefined / false : retour à l'état normal
    cur.objet = typeof lib === 'string' ? lib : null;
    majModeCurseur();
  }
  // Rend la main au curseur système (styles en ligne retirés : interface.css le réaffiche)
  function relacherCurseur() {
    if (!cur.pilote) return;
    cur.pilote = false;
    cur.actif = false;
    [cPoint, cAnneau, cLibelle].forEach((el) => el.removeAttribute('style'));
    curseur.removeAttribute('style');
    curseur.classList.add('cache');
    racine.classList.remove('ui-curseur-actif');
  }
  const SELECTEUR_LIEN = 'a[href], button, [role="button"], [role="link"], label, summary, [data-aller], [data-fiche]';
  const estSouris = (e) => !e.pointerType || e.pointerType === 'mouse' || e.pointerType === 'pen';
  window.addEventListener('pointermove', (e) => {
    if (!estSouris(e)) { cur.souris = false; cur.dedans = false; return; }
    cur.souris = true;
    cur.x = e.clientX; cur.y = e.clientY;
    if (!cur.dedans) { cur.dedans = true; if (!cur.actif) { cur.rx = cur.x; cur.ry = cur.y; } }
    if (cur.presse && !cur.glisse && Math.hypot(cur.x - cur.x0, cur.y - cur.y0) > 6) { cur.glisse = true; curseur.classList.add('glisse'); }
  }, { passive: true });
  window.addEventListener('pointerdown', (e) => {
    if (!estSouris(e)) { cur.souris = false; cur.dedans = false; return; }
    cur.souris = true;
    cur.presse = true; cur.glisse = false; cur.x0 = e.clientX; cur.y0 = e.clientY;
    // Clic : contraction puis rebond (animation .presse d'interface.css, relancée à chaque appui)
    curseur.classList.remove('presse');
    reflow(cAnneau);
    curseur.classList.add('presse');
  }, { passive: true });
  const finAppui = () => { cur.presse = false; cur.glisse = false; curseur.classList.remove('glisse'); };
  window.addEventListener('pointerup', finAppui, { passive: true });
  window.addEventListener('pointercancel', finAppui, { passive: true });
  cAnneau.addEventListener('animationend', () => curseur.classList.remove('presse'));
  document.addEventListener('pointerover', (e) => {
    const lien = e.target && e.target.closest ? e.target.closest(SELECTEUR_LIEN) : null;
    if (!!lien !== cur.surLien) { cur.surLien = !!lien; majModeCurseur(); }
    if (lien && lien !== cur.dernierLien && lien.closest('#chrome, #rail, #contenu, #fiche, #menu-mobile')) jouer('tick');
    cur.dernierLien = lien;
  }, { passive: true });
  document.addEventListener('mouseout', (e) => { if (!e.relatedTarget) cur.dedans = false; });
  window.addEventListener('blur', () => { cur.dedans = false; });

  function majCurseur(dt) {
    if (!curseurPermis()) { relacherCurseur(); return; }
    const actif = cur.dedans && !enEntree();
    if (actif !== cur.actif) {
      cur.actif = actif;
      curseur.classList.toggle('cache', !actif);
      racine.classList.toggle('ui-curseur-actif', actif);
      if (actif) { cur.rx = cur.x; cur.ry = cur.y; }
    }
    if (!actif) return;
    cur.pilote = true;
    // Anneau : lerp 0,18 par image à 60 i/s, corrigé selon dt
    const k = 1 - Math.pow(1 - 0.18, dt * 60);
    const ax = cur.rx;
    const ay = cur.ry;
    cur.rx += (cur.x - cur.rx) * k;
    cur.ry += (cur.y - cur.ry) * k;
    if (dt > 0) {
      cur.vx += ((cur.rx - ax) / dt - cur.vx) * 0.25;
      cur.vy += ((cur.ry - ay) / dt - cur.vy) * 0.25;
    }
    // Glisser : l'ellipse s'oriente dans la direction du geste
    if (cur.glisse && Math.hypot(cur.vx, cur.vy) > 30) {
      curseur.style.setProperty('--angle-geste', (Math.atan2(cur.vy, cur.vx) * 180 / Math.PI).toFixed(1) + 'deg');
    }
    if (cur.px !== cur.x || cur.py !== cur.y || !cPoint.hasAttribute('style')) {
      cur.px = cur.x; cur.py = cur.y;
      placer(cPoint, cur.x, cur.y);
    }
    const rx = Math.round(cur.rx * 10) / 10;
    const ry = Math.round(cur.ry * 10) / 10;
    placer(cAnneau, rx, ry);
    placer(cLibelle, rx, ry);
  }

  // ================================================================ délégation des clics
  document.addEventListener('click', (e) => {
    const t = e.target && e.target.closest ? e.target : null;
    if (!t) return;
    // Choix de la version simple : mémorisé (lu par l'amorce d'index.html)
    const lienPage = t.closest('a[href]');
    if (lienPage && /(^|\/)simple\.html([?#].*)?$/.test(lienPage.getAttribute('href') || '')) return;   // 17/12 : choix non mémorisé, l'entrée propose toujours les deux versions
    const eclairs = t.closest('[data-eclairs]');
    if (eclairs) { e.preventDefault(); reglerEclairs(eclairs.getAttribute('data-eclairs') === 'attenues'); return; }
    if (t.closest('[data-copier], [data-action="copier"]')) { e.preventDefault(); copier(EMAIL); return; }
    if (t.closest('[data-rembobiner], [data-action="rembobiner"]')) {
      e.preventDefault();
      if (ficheEtat) fermerFiche(true);
      emettre('rembobiner', {});
      jouer('clic');
      return;
    }
    if (t.closest('.fiche-fermer, [data-action="fermer-fiche"]')) { e.preventDefault(); fermerFiche(true); return; }
    if (t.closest('.fiche-suivant, [data-action="fiche-suivante"]')) { e.preventDefault(); ficheSuivante(); return; }
    if (t.closest('.menu-fermer, [data-action="fermer-menu"]')) { e.preventDefault(); fermerMenuMobile(); return; }
    const el = t.closest('[data-fiche], [data-aller]');
    if (!el) return;
    if (el.hasAttribute('data-fiche')) {
      e.preventDefault();
      const [ch, ix] = el.getAttribute('data-fiche').split(':');
      ouvrirFiche({ chapitre: ch, index: +ix || 0 }, true);
      return;
    }
    // Saut vers un monde (un lien mailto n'a pas de data-aller) ; identifiant inconnu : ignoré
    const i = idVersIndex(el.getAttribute('data-aller'));
    if (i < 0) return;
    e.preventDefault();
    if (enEntree()) return;
    const st = el.hasAttribute('data-station') ? (+el.getAttribute('data-station') || 0) : 0;
    // Activation clavier (detail 0) depuis le contenu ou le menu mobile vers un autre monde :
    // le titre d'arrivée recevra le focus quand sa section s'affichera
    focusApres = (e.detail === 0 && i !== courant && el.closest('#contenu, #menu-mobile')) ? { i, t: performance.now() } : null;
    if (menuMobileOuvert) fermerMenuMobile(false);
    if (ficheEtat) fermerFiche(true);
    allerChapitre(i, st);
    jouer('clic');
  });
  boutonSon.addEventListener('click', (e) => { e.preventDefault(); emettre('son:basculer', {}); });

  // ================================================================ clavier
  function pieger(e, conteneur) {
    const f = $$('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])', conteneur)
      .filter((x) => !x.hidden && x.getClientRects().length);
    if (!f.length) { e.preventDefault(); return; }
    const premier = f[0];
    const dernier = f[f.length - 1];
    const actif = document.activeElement;
    const titreFiche = conteneur.querySelector('#fiche-titre');
    // Le titre (tabindex -1, focalisé à l'ouverture) : Maj+Tab remonte au « Fermer » d'en-tête s'il le précède
    const titreEnTete = !!titreFiche && actif === titreFiche && !(premier.compareDocumentPosition(titreFiche) & Node.DOCUMENT_POSITION_FOLLOWING);
    if (!conteneur.contains(actif)) { e.preventDefault(); premier.focus(); }
    else if (e.shiftKey && (actif === premier || titreEnTete)) { e.preventDefault(); dernier.focus(); }
    else if (!e.shiftKey && actif === dernier) { e.preventDefault(); premier.focus(); }
  }
  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    const cible = e.target;
    if (cible && (cible.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(cible.tagName))) return;
    if (enEntree()) return;   // l'écran d'entrée gère ses propres touches (Entrée)
    const k = e.key;
    if (k === 'Escape' || k === 'Esc') {
      if (menuPlusOuvert) fermerMenuPlus(true);
      else if (menuMobileOuvert) fermerMenuMobile();
      else if (ficheEtat) fermerFiche(true);
      return;
    }
    if (ficheEtat || menuMobileOuvert) {
      if (k === 'Tab') pieger(e, ficheEtat ? fiche : menuMobile);
      return;
    }
    if (enIntro()) return;    // pendant l'intro, le moteur saute à l'état final
    const surControle = cible && cible.closest && cible.closest('a, button, [role="button"], summary');
    switch (k) {
      case 'ArrowDown': case 'ArrowRight': case 'PageDown': stationVoisine(1); break;
      case 'ArrowUp': case 'ArrowLeft': case 'PageUp': stationVoisine(-1); break;
      case ' ': case 'Spacebar':
        if (surControle) return;
        stationVoisine(e.shiftKey ? -1 : 1);
        break;
      case 'Home': allerChapitre(0); break;
      case 'End': allerChapitre(N - 1); break;
      case 's': case 'S': emettre('son:basculer', {}); break;
      default:
        // Chiffres 0 à 5 : le chiffre est l'index du monde (0 = Accueil, 1 = Code…)
        if (/^[0-9]$/.test(k) && +k <= N - 1) { allerChapitre(+k); break; }
        return;
    }
    e.preventDefault();
  });

  // ================================================================ presse-papiers, toast
  async function copier(t, opts) {
    if (!t) return;
    let ok = false;
    try {
      if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(t); ok = true; }
    } catch (e) { ok = false; }
    if (!ok) {
      try {
        const zone = h('textarea', { 'aria-hidden': 'true', readonly: true, style: 'position:fixed;top:0;left:0;opacity:0;pointer-events:none' });
        zone.value = t;
        corps.append(zone);
        zone.select();
        ok = document.execCommand('copy');
        zone.remove();
      } catch (e) { ok = false; }
    }
    if (ok || !(opts && opts.discret)) toast(ok ? 'Adresse copiée' : 'Copie impossible');
    if (ok) jouer('copie');
    emettre('ui:copie', { ok });
  }
  function toast(t) {
    const msg = texte(t);
    if (!msg) return;
    clearTimeout(toastMinuteur);
    clearTimeout(toastMinuteur2);
    elToast.classList.remove('sortie');
    elToast.textContent = msg;
    toastMinuteur = setTimeout(() => {
      elToast.classList.add('sortie');
      toastMinuteur2 = setTimeout(() => { elToast.textContent = ''; elToast.classList.remove('sortie'); }, 400);
    }, 2200);
  }

  // ================================================================ intro
  // Pose data-phase="intro", puis data-intro="titre" et "chrome" ; les apparitions sont les transitions
  // d'interface.css. Interruption (t qui saute) : data-intro-rapide, tout finit en 0,4 s.
  function planifierIntro(duree) {
    if (Number.isFinite(duree) && duree > 0) introEtat.duree = duree;
    const d = introEtat.duree;
    introEtat.tTitre = d >= 2 ? d - 1.4 : (d > 1 ? 0.2 : 0);
    introEtat.tChrome = Math.min(d, introEtat.tTitre + (d >= 2 ? 0.4 : 0.3));
  }
  function appliquerIntro(t) {
    if (introEtat.fini) return;
    if (t >= 0.2 && enEntree()) poserPhase('intro');
    if (t >= introEtat.tTitre) { if (enEntree()) poserPhase('intro'); ajouterIntro('titre'); }
    if (t >= introEtat.tChrome) ajouterIntro('chrome');
    if (t >= introEtat.duree) terminerIntro();
  }
  function minuterIntro(t) {
    introEtat.minuteurs.forEach(clearTimeout);
    introEtat.minuteurs = [0.2, introEtat.tTitre, introEtat.tChrome, introEtat.duree]
      .filter((x) => x > t)
      .map((x) => setTimeout(() => appliquerIntro((performance.now() - introEtat.t0) / 1000), (x - t) * 1000 + 16));
  }
  function intro(t, duree) {
    t = Math.max(0, Number(t) || 0);
    if (introEtat.fini) return true;
    const now = performance.now();
    if (!introEtat.demarre) {
      introEtat.demarre = true;
      introEtat.t0 = now - t * 1000;
      planifierIntro(Number(duree));
      if (courant < 0) chapitre(0, 1);
      minuterIntro(t);
    } else {
      const tLocal = (now - introEtat.t0) / 1000;
      if (t - tLocal > 0.3) {          // intro interrompue : saut à l'état final en 0,4 s
        racine.setAttribute('data-intro-rapide', '');
        introEtat.t0 = now - t * 1000;
        minuterIntro(t);
      }
    }
    appliquerIntro(t);
    return introEtat.fini;
  }
  function terminerIntro() {
    if (introEtat.fini) return;
    introEtat.fini = true;
    introEtat.demarre = true;
    introEtat.minuteurs.forEach(clearTimeout);
    introEtat.minuteurs = [];
    ajouterIntro('titre');
    ajouterIntro('chrome');
    poserPhase('site');
    setTimeout(() => racine.removeAttribute('data-intro-rapide'), 450);
    requestAnimationFrame(() => { mesurerRail(); majLireSuite(); });
  }
  // Garde-fous : l'écran d'entrée a disparu sans intro (démarrage direct ?c=…) → phase « site » ;
  // une intro n'est jamais verrouillée plus de 5 s
  function surveillerPhase(now) {
    const ph = phase();
    if (ph === 'intro' && !introEtat.fini) {
      if (!introDepuis) introDepuis = now;
      else if (now - introDepuis > 5000) terminerIntro();
    } else introDepuis = 0;
    if (!enEntree() || introEtat.demarre) { survPhase = 0; return; }
    const e = document.getElementById('entree');
    let absente = !e || !e.isConnected || e.hidden;
    if (!absente) {
      const cs = getComputedStyle(e);
      absente = cs.display === 'none' || cs.visibility === 'hidden' || (e.hasAttribute('data-sortie') && parseFloat(cs.opacity) < 0.02);
    }
    if (!absente) { survPhase = 0; return; }
    if (!survPhase) survPhase = now;
    else if (now - survPhase > 1200) { poserPhase('site'); survPhase = 0; }
  }

  // ================================================================ monde, progression, sous-étapes
  // <html data-monde> (accents CSS, §5.1) et <html data-cote> (dégradé de lisibilité) du monde courant
  function poserMonde(index) {
    const id = metas[index].id;
    if (racine.getAttribute('data-monde') !== id) racine.setAttribute('data-monde', id);
    const s = SEC[index];
    const cote = s && s.el.getAttribute('data-cote') === 'droite' ? 'droite' : 'gauche';
    if (racine.getAttribute('data-cote') !== cote) racine.setAttribute('data-cote', cote);
  }

  function chapitre(index, sens) {
    index = clamp(Math.round(Number(index) || 0), 0, N - 1);
    if (index === courant) return;
    const ancien = courant;
    courant = index;
    // Les ancres de l'ancien monde s'effacent dès le changement (fondu court d'interface.css)
    for (const a of ANCRES.values()) if (a.chapitre !== metas[index].id) cacherAncre(a);
    const sensEff = sens == null ? (ancien < 0 ? 1 : Math.sign(index - ancien) || 1) : (+sens >= 0 ? 1 : -1);
    // Sections : la nouvelle part de sa première station (ou de sa fin en remontant), la progression affine
    pCourant = sensEff >= 0 ? (ancien < 0 ? STATIONS[index][0] : 0) : 0.999;
    for (let i = 0; i < N; i++) majSection(i, i === index ? pCourant : 0);
    racine.classList.toggle('ui-sans-texte', etatSection[index] !== 1);
    if (SEC[index] && SEC[index].sous.length) appliquerSousEtape(index, stationProche(index, pCourant), false);
    poserMonde(index);
    // Rail : ligne active, compteur « 00 / 05 » qui roule
    itemsRail.forEach((li, i) => li.classList.toggle('actif', i === index));
    boutonsRail.forEach((b, i) => { if (i === index) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
    rouler(rouleauRail, metas[index].numero, sensEff);
    majChapitreMobile(index);
    boutonsMenu.forEach((b, i) => {
      b.setAttribute('aria-current', i === index ? 'true' : 'false');
      const li = b.closest('li');
      if (li) li.classList.toggle('actif', i === index);
    });
    if (annonceActive) annonce.textContent = `${metas[index].numero} ${metas[index].nom}`;
    annonceActive = true;
    if (ficheEtat && ficheEtat.chapitre !== metas[index].id) fermerFiche(true);
    requestAnimationFrame(majLireSuite);
    // Réglage « effets de passage » renvoyé à chaque monde : les services créés après l'interface
    // (eclairs.js, post.js) l’apprennent ainsi même s'ils ont manqué l'émission initiale
    emettre('eclairs:mode', { attenue });
  }

  // Indice de la station la plus proche de p : la sous-étape change au milieu entre deux stations
  function stationProche(i, p) {
    const st = STATIONS[i];
    let k = 0;
    for (let j = 1; j < st.length; j++) if (Math.abs(p - st[j]) < Math.abs(p - st[k])) k = j;
    return k;
  }

  function progression(index, p, G, voyage) {
    if (voyage) infosVoyage = voyage;
    index = clamp(Math.round(Number(index) || 0), 0, N - 1);
    p = clamp(Number(p) || 0, 0, 1);
    G = Number.isFinite(+G) ? +G : index + p;
    if (index !== courant) chapitre(index, courant < 0 ? 1 : (index > courant ? 1 : -1));
    Gc = G;
    pCourant = p;
    majSection(index, p);
    majRail(G);
    majFleches();
    // Tout monde dont la section contient des .sous-etape suit la station la plus proche
    if (SEC[index] && SEC[index].sous.length) appliquerSousEtape(index, stationProche(index, p), true);
  }

  // Sous-étape imposée (API ui.sousEtape, événement 'sousetape') ; la progression la recalcule ensuite
  function sousEtape(i, emettreBus, idForce) {
    i = Math.max(0, Math.round(Number(i) || 0));
    const idx = idForce == null ? courant : idVersIndex(idForce);
    if (idx < 0 || !SEC[idx] || !SEC[idx].sous.length) return;
    if (!appliquerSousEtape(idx, i, idx === courant)) return;
    if (emettreBus) emettre('sousetape', { chapitre: metas[idx].id, index: sous[idx] });
  }

  function compteur(id, fraction) {
    const f = clamp(Number(fraction) || 0, 0, 1);
    // Compteur générique : [data-compteur="id"][data-total]
    $$(`[data-compteur="${echapperSel(texte(id))}"]`).forEach((el) => {
      const total = parseNombre(el.getAttribute('data-total'));
      el.textContent = total ? Math.round(total * f).toLocaleString('fr-FR') : `${Math.round(f * 100)} %`;
    });
  }

  // Couleur courante du Trait : point du curseur (--trait) et pointe du rail.
  // OMEGA (sombre) : le Trait est toujours jaune étincelant ; la couleur reçue d'un monde (meta.couleurTrait,
  // souvent son accent) est ignorée et l'interface garde le jaune #FFD60A, avec un petit halo sur la pointe.
  // L'API (ui.couleurTrait(hex)) ne change pas.
  let derniereCouleur = '';
  function couleurTrait(hex) {
    const c = texte(hex) ? COULEUR_TRAIT_DEFAUT : '';
    if (!c || c === derniereCouleur) return;
    derniereCouleur = c;
    racine.style.setProperty('--trait', c);
    pointe.style.backgroundColor = c;
    pointe.style.boxShadow = '0 0 8px 1px rgba(255,199,0,.75)';
  }

  // ================================================================ bus
  BUS.addEventListener('chapitre', (e) => { const d = e.detail || {}; if (d.index != null) chapitre(d.index, d.sens); });
  BUS.addEventListener('sousetape', (e) => {
    const d = e.detail || {};
    if (d.index == null) return;
    sousEtape(d.index, false, d.chapitre != null ? d.chapitre : courant);
  });
  BUS.addEventListener('fiche:ouvrir', (e) => ouvrirFiche(e.detail || {}, false));
  BUS.addEventListener('fiche:fermer', () => fermerFiche(false));
  BUS.addEventListener('son:etat', (e) => { sonActif = !!(e.detail && e.detail.actif); majEtatSon(); });
  BUS.addEventListener('intro:fin', () => terminerIntro());
  // Sauts demandés par un monde (portail, fenêtre) : les ancres du monde quitté s'effacent dès la
  // demande, comme pour un saut lancé depuis l'interface (même lecture du détail que defilement.js)
  BUS.addEventListener('aller', (e) => {
    const d = (e && e.detail) || {};
    let G = NaN;
    if (Number.isFinite(+d.G) && d.G !== null && d.G !== '') G = +d.G;
    else if (d.chapitre != null && d.chapitre !== ''
      && (typeof d.chapitre === 'number' || /^\d+$/.test(String(d.chapitre)) || metas.some((m) => m.id === d.chapitre))) {
      const i = idVersIndex(d.chapitre);
      if (i >= 0) {
        const st = STATIONS[i] || [0];
        G = Number.isFinite(+d.p) && d.p !== null && d.p !== '' ? i + clamp(+d.p, 0, 1)
          : i + (st[clamp(Math.round(+d.station || 0), 0, st.length - 1)] || 0);
      }
    }
    if (Number.isFinite(G) && clamp(Math.floor(G - 1e-6), 0, N - 1) !== courant) derniereCible = { G, t: performance.now() };
  });

  // ================================================================ boucle de l'interface
  function majBarresSon() {
    let v = null;
    const ref = sonRef();
    // État réel du module son (son:etat a pu être émis avant que l'interface n'écoute)
    if (ref && typeof ref.actif === 'boolean' && ref.actif !== sonActif) { sonActif = ref.actif; majEtatSon(); }
    const s = sonActif ? ref : null;
    if (s && typeof s.niveaux === 'function') { try { v = s.niveaux(); } catch (e) { v = null; } }
    const n = v && typeof v.length === 'number' ? v.length : 0;
    if (!n) {
      // Sans niveaux : ligne plate (son coupé) ou animation CSS (son actif)
      if (barresPilotees) { barres.forEach((b) => b.removeAttribute('style')); barresPilotees = false; hauteursBarres.fill(-1); }
      return;
    }
    barresPilotees = true;
    for (let k = 0; k < barres.length; k++) {
      const x = clamp(Number(v[k % n]) || 0, 0, 1);
      const haut = Math.round((3 + 9 * x) * 2) / 2;
      if (hauteursBarres[k] !== haut) { hauteursBarres[k] = haut; barres[k].style.height = haut + 'px'; }
    }
  }
  // OMEGA (ligne uniforme) : le voile de lisibilité (#lisibilite) ne couvre plus que la hauteur du bloc de texte
  // affiché, plus une marge fondue (masque dans interface.css, paysage seulement). Plein écran, il voilait aussi
  // la ligne jaune là où elle passe sous la colonne de texte, plus bas : voilé de rouge ou de rose foncé, son
  // jaune virait au kaki et paraissait moins lumineux qu'ailleurs. Variables posées sur <html> : --voile-haut,
  // --voile-bas (px, repère de la fenêtre), mises à jour au plus toutes les 150 ms, seulement si elles changent.
  let voileHaut = -1e9, voileBas = -1e9, dernierVoile = 0;
  function majVoile() {
    const s = SEC[courant];
    let b = null;
    if (s) b = s.sous.length ? (s.sous[sous[courant]] || s.sous[0]) : s.bloc;
    let haut = 0, bas = window.innerHeight;
    if (b && b.isConnected) {
      const r = b.getBoundingClientRect();
      if (r.height > 0) { haut = Math.round(r.top); bas = Math.round(r.bottom); }
    }
    if (Math.abs(haut - voileHaut) < 2 && Math.abs(bas - voileBas) < 2) return;
    voileHaut = haut; voileBas = bas;
    racine.style.setProperty('--voile-haut', haut + 'px');
    racine.style.setProperty('--voile-bas', bas + 'px');
  }
  let dernierT = performance.now();
  let dernierControle = 0;
  function boucle(now) {
    const dt = Math.min(0.05, Math.max(0, (now - dernierT) / 1000));
    dernierT = now;
    try {
      majCurseur(dt);
      majBarresSon();
      if (now - dernierVoile > 150) { dernierVoile = now; majVoile(); }
      if (now - dernierControle > 500) { dernierControle = now; surveillerPhase(now); }
    } catch (e) { console.warn('[interface] boucle', e); }
    requestAnimationFrame(boucle);
  }
  requestAnimationFrame(boucle);

  // ================================================================ redimensionnement, polices
  let minuteurResize = 0;
  window.addEventListener('resize', () => {
    clearTimeout(minuteurResize);
    minuteurResize = setTimeout(() => {
      mesurerRail();
      majLireSuite();
      for (const a of ANCRES.values()) { a.lw = 0; a.pl = -1; a.cle = ''; }
      OBST.t = -1e9;
    }, 120);
  }, { passive: true });
  surChangement(mqMobile, () => {
    if (!mqMobile.matches) fermerMenuMobile(false); else fermerMenuPlus(false);
    requestAnimationFrame(() => { mesurerRail(); majLireSuite(); });
  });
  try { if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => requestAnimationFrame(() => { mesurerRail(); majLireSuite(); })); } catch (e) { /* sans polices */ }

  // ================================================================ visionneuse (page affichée dans un cadre)
  // Dans l'aperçu claude.ai, le portfolio tourne dans un cadre (iframe) : un lien local « nouvel onglet »
  // (« Voir le projet », « Voir la planche ») y remplace le portfolio, sans retour possible.
  // Dans ce cas seulement, le projet s'ouvre par-dessus, avec « Retour au portfolio ». Ouvert normalement
  // (GitHub Pages, local), rien ne change : les liens gardent leur nouvel onglet.
  const ENCADRE = (() => { try { return window.self !== window.top; } catch (e) { return true; } })();
  if (ENCADRE) {
    let vis = null, visRetour = null;
    const moteurSite = () => { try { return (window.alphaSite && window.alphaSite.moteur) || null; } catch (e) { return null; } };
    const fermerVisionneuse = () => {
      if (!vis || vis.hidden) return;
      vis.hidden = true;
      const cadre = vis.querySelector('.visionneuse-cadre');
      if (cadre) cadre.remove();                       // arrête le jeu, la visite et leur son
      racine.classList.remove('ui-visionneuse-ouverte');
      const m = moteurSite();
      if (m && typeof m.reprendre === 'function') m.reprendre();
      if (visRetour && visRetour.isConnected) { try { visRetour.focus({ preventScroll: true }); } catch (e) { /* masqué */ } }
      if (vis.contains(document.activeElement)) document.activeElement.blur();   // jamais de focus sur un bouton caché
      visRetour = null;
    };
    const ouvrirVisionneuse = (url, titre, estImage, source) => {
      if (!vis) {
        vis = h('div', { class: 'visionneuse', role: 'dialog', 'aria-modal': 'true', hidden: '' },
          h('div', { class: 'visionneuse-barre' },
            h('p', { class: 'visionneuse-titre' }),
            h('button', { type: 'button', class: 'bouton visionneuse-fermer' }, 'Retour au portfolio ', h('span', { 'aria-hidden': 'true' }, '✕'))));
        vis.querySelector('.visionneuse-fermer').addEventListener('click', fermerVisionneuse);
        vis.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); fermerVisionneuse(); } });
        document.body.append(vis);
      }
      const actif = document.activeElement;
      visRetour = source || (actif && actif !== document.body ? actif : null);   // le focus revient sur le lien cliqué
      vis.querySelector('.visionneuse-titre').textContent = titre;
      vis.setAttribute('aria-label', titre);
      const ancien = vis.querySelector('.visionneuse-cadre');
      if (ancien) ancien.remove();
      const cadre = estImage
        ? h('img', { class: 'visionneuse-cadre visionneuse-cadre--image', src: url, alt: titre })
        : h('iframe', { class: 'visionneuse-cadre', src: url, title: titre, allow: 'fullscreen; autoplay' });
      vis.append(cadre);
      vis.hidden = false;
      racine.classList.add('ui-visionneuse-ouverte');
      const m = moteurSite();
      if (m && typeof m.pause === 'function') m.pause();              // la scène 3D du portfolio s'arrête pendant ce temps
      const bt = vis.querySelector('.visionneuse-fermer');
      try { bt.focus({ preventScroll: true }); } catch (e) { bt.focus(); }
      jouer('clic');
    };
    document.addEventListener('click', (e) => {
      const a = e.target && e.target.closest ? e.target.closest('a.lien-projet[href], a.lien-planche[href]') : null;
      if (!a || e.defaultPrevented || e.button > 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const url = a.getAttribute('href') || '';
      if (!url || estExterne(url)) return;             // un site externe s'ouvre déjà dans un nouvel onglet
      e.preventDefault();
      const bloc = a.closest('.sous-etape, .bloc');
      const titre = texte(bloc && bloc.querySelector('.titre-projet') ? bloc.querySelector('.titre-projet').textContent : '') || 'Projet';
      ouvrirVisionneuse(url, titre, /\.(webp|jpe?g|png|gif|avif|svg)(\?.*)?$/i.test(url), a);
    });
  }

  // ================================================================ état initial
  couleurTrait(COULEUR_TRAIT_DEFAUT);
  chapitre(0, 1);
  requestAnimationFrame(mesurerRail);
  remplirArrets();
  racine.classList.add('ui-pret');
  if (lisibilite && !lisibilite.hasAttribute('aria-hidden')) lisibilite.setAttribute('aria-hidden', 'true');
  emettre('eclairs:mode', { attenue });

  // ================================================================ API
  return {
    chapitre,
    progression,
    sousEtape: (i) => sousEtape(i, true),
    compteur,
    ancre,
    retirerAncre,
    majAncres,
    curseur: curseurLibelle,
    couleurTrait,
    toast,
    intro,
    ouvrirFiche: (d) => ouvrirFiche(d, true),
    fermerFiche: () => fermerFiche(true),
    // Hors contrat, facultatif
    lierSon(s) { SON = s || null; },
    get eclairsAttenues() { return attenue; },
    get chapitreCourant() { return courant; },
  };
}

export default creerInterface;
// Hors contrat : tracés des logos (viewBox, contenu SVG) et reconnaissance des logiciels, réutilisables ailleurs
export { LOGOS, clesLogos };
