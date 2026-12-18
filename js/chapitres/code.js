// =====================================================================================
//  js/chapitres/code.js — Chapitre 01 « Code » : le monde « plan d'architecte », en blurple (lot E, SPEC_V3 §4).
//  Aucun sol : trois feuilles de plan verticales (programme code-grille-v1) et trois cartes de vélin
//  derrière les fenêtres. La ligne d'or devient une piste de circuit imprimé (segments à 0° et 45°,
//  dix pastilles de soudure). Autour de l'entrée, trois panneaux de code qui s'éclatent au survol ;
//  puis trois fenêtres de projet (chrome de navigateur, de jeu, d'appli) aux emplacements vides
//  « Capture à venir », cotées comme sur un plan ; la pyramide des huit outils ; le seuil de sortie
//  vers Depth Blitz.
//  Contrat figé : SPEC_V3 §9.0 (meta, creer(ctx) → membres du §4.10). Tout est construit en
//  coordonnées locales dans `groupe` (mètres, y vers le haut, le visiteur avance vers −z).
//  Kit partagé : util/studio.js et util/portail.js (lot C), util/trait.js (lot A).
//  Programmes : un seul nouveau (code-grille-v1). Le reste partage ceux du kit : MeshStandard
//  instancié, MeshBasic + map TOUJOURS transparent (r160 : OPAQUE est une variante de programme),
//  LineBasic transparent (comme les crochets).
//  OMEGA (sombre, 02/12/2026) : le monde passe au bleu du logo Discord (Blurple #5865F2), façon plan
//  d'architecte : fond et brouillard #5865F2, grilles BLANCHES translucides, vélins #3C45A5 ; fenêtres
//  et panneaux de code façon thème sombre de Discord (#313338 / #2B2D31 / #1E1F22, texte #F2F3F5 /
//  #B5BAC1) ; Trait jaune étincelant ; toutes les textures en Outfit (police proportionnelle : les
//  extraits et les cotes sont mesurés au lieu d'être posés sur une grille à chasse fixe).
// =====================================================================================

import * as THREE from 'three';
import { clamp, lerp, damp, smoothstep, easeOutCubic, ressort, pchip } from '../util/anim.js';
import { creerTrait } from '../util/trait.js';
import { MONDES, ambianceStudio, creerMateriaux, creerOmbres, creerEmplacement } from '../util/studio.js';
import { creerPortail } from '../util/portail.js';
import { creerMatFrappe, creerFrappe, creerGlyphes } from '../util/code-anime.js';
import { avatarDuMonde } from '../util/avatar.js?v=1912a';

// ================================================================ constantes générales

const DEG = Math.PI / 180;
const DEUX_PI = Math.PI * 2;
const ACCENT = '#5865F2';                 // Blurple Discord : aplats, masques, décalcomanies (charte sombre)
const ENCRE = '#121418';                  // encre SOMBRE : seulement sur une surface claire (en-tête JS, cubes)
const FOND_CODE = '#5865F2';              // brouillard = fond = Blurple (charte sombre)
const TEINTE_OMBRE = '#1F2580';           // OMEGA (sombre) : ombres en blurple profond (jamais de gris sale)
const FOND_EMPLACEMENT = '#313338';       // « Capture à venir » : gris Discord, cadre #2B2D31 autour
// OMEGA (sombre) : nuances de la charte (littéraux locaux, aucun nouvel export du kit)
const BLEU_PROFOND = '#3C45A5';           // vélins derrière les fenêtres (profondeur)
const BLEU_VIF = '#8F98FF';               // mots-clés, vies, filets des panneaux (lisible sur sombre)
const BLEU_CLAIR = '#AEB5FF';             // halo d'éclair, tireté des emplacements, reflet sur la fenêtre active
const JAUNE = '#FFD60A';                  // couleur d'interface du Trait, tuiles « en plus »
const DISCORD = { fonce: '#1E1F22', cadre: '#2B2D31', fond: '#313338', filet: '#3F4147', texte: '#F2F3F5', texte2: '#B5BAC1', points: '#6D7380' };
const DECALAGE = 0.12;                    // décalage de cadre aux stations (§4.1)
const STATIONS = [0.16, 0.34, 0.52, 0.70, 0.80];
const COTES = ['gauche', 'droite', 'gauche', 'droite', 'gauche'];   // côté du texte par station (§4.1)
const Z_SORTIE = -76;                     // plan du seuil de sortie (§3.2, §4.7)
const DUREE_ALLUMAGE = 0.6;               // s (§4.3)
const PART_ALLUMAGE = 0.18;               // part de la ligne allumée à l'arrivée (§4.3)
// OMEGA (04/12) : « la ligne jaune guide ». La pointe suivait smoothstep(0,10 ; 0,90 ; p) et restait tenue à 0,18
// pendant que la caméra la dépassait (pointe DERRIÈRE la caméra de p 0,24 à 0,45). Elle suit maintenant une table
// (p → mètres le long de la piste, L = 120,44) calée sur les plans : ~10 m devant la caméra, à sa vitesse.
const RYTHME_TRAIT = [[0.10, 21.7], [0.16, 21.7], [0.25, 33.9], [0.34, 41.0], [0.43, 57.2], [0.52, 63.2],
  [0.61, 80.5], [0.70, 87.5], [0.80, 102.2], [0.907, 114.0], [0.944, null]];   // null : fin de la piste (L)
// Portrait : l'image est étroite, la pointe s'arrête aux stations k1-k3 juste avant la fenêtre (2,5 à 6,5 m après
// le coude), là où le plan portrait la voit sous la fenêtre (voir RETOUCHES_PORTRAIT).
const RYTHME_TRAIT_PORTRAIT = [[0.10, 21.7], [0.16, 21.7], [0.25, 31.5], [0.34, 34.4], [0.43, 52.5], [0.52, 55.7],
  [0.61, 77.5], [0.70, 81.0], [0.80, 102.2], [0.907, 114.0], [0.944, null]];
const DUREE_ECLAT = 0.4;                  // s : décroissance de l'éclat après une frappe (§3.6)
// Lumière bleue sur la fenêtre active (§4.1) : or[1], devant la fenêtre, le long de sa normale
const SPILL = { intensite: 2.0, distance: 7, fenetre: 0.06, lambda: 6, devant: 2.0, dessus: 0.5 };
// Ressorts (§4.4, §4.6) : x'' = −k(x − cible) − c·x' ; anim.ressort prend ζ = c / (2√k)
const ZETA_PANNEAU = 11 / (2 * Math.sqrt(60));
const ZETA_BLOC = 9 / (2 * Math.sqrt(60));

// ================================================================ meta (§4.1, §6.1)
export const meta = {
  id: 'code',
  index: 1,
  numero: '01',
  nom: 'Code',
  libelle: 'CODE',
  lettre: '',
  hauteurVh: 360,
  stations: STATIONS.slice(),
  contenu: [0.10, 0.88],
  // OMEGA (06/12) : sujets de chaque station (noms de maillages) ; le moteur les garde hors du texte et dans l'écran.
  // k0 : aucun (panneaux de code décoratifs, qui débordent exprès)
  sujetsStations: [null, ['code-fenetre-corps-1'], ['code-fenetre-corps-2'], ['code-fenetre-corps-3'], ['code-pyramide']],
  raccord: null,
  decalageCadre: DECALAGE,
  accent: ACCENT,
  fond: FOND_CODE,
};

// ================================================================ scène (coordonnées locales)

// Piste de circuit (§4.3) : indices 0-15 ; 1 = début (8 m dans l'ouverture d'arrivée), 14 = fin
const POINTS_TRAIT = [
  [0, 2.25, 30], [0, 2.25, 22], [0, 2.25, 19], [0, 1.0, 16], [0, 1.0, 8], [-4, 1.0, 4], [-4, 1.0, -10],
  [4, 1.0, -18], [4, 1.0, -32], [-4, 1.0, -40], [-4, 1.0, -54], [0, 1.0, -58], [0, 1.0, -66],
  [0, 2.25, -69], [0, 2.25, -72], [0, 2.25, -80],
];
const I_DEBUT = 1, I_FIN = 14;
const IMPACT = [0, 1.0, 14];              // point d'impact de l'éclair d'arrivée (§3.6)
// Pastilles de soudure (§4.3) : les 8 coudes, plus (0, 16) et (0, −66)
const PASTILLES = [[0, 16], [0, 8], [-4, 4], [-4, -10], [4, -18], [4, -32], [-4, -40], [-4, -54], [0, -58], [0, -66]];
const PASTILLE = { rayon: 0.16, hauteur: 0.03, y: 0.99 };

// Feuilles de plan (§4.2) : aucune n'est un sol
// S2 : 60 m de large au lieu des 80 du §4.2. À 80 m, la feuille passe devant la fenêtre 3 (0,73 m derrière son
// plan) et devant la carte de vélin n° 3 ; sans écriture de profondeur, sa grille se dessinerait par-dessus.
// À 60 m, les lignes de visée vers la fenêtre 3 (k2 → k4, paysage et portrait) passent hors de la feuille,
// fondu compris. Le bout proche retiré n'entre dans aucun cadre ; le bout lointain est celui qui masquait la fenêtre.
// OMEGA (sombre) : lignes BLANCHES sur le blurple ; alphas relevés (le blanc sur #5865F2 contraste moins que
// l'ancien bleu sur blanc), le réseau reste translucide (mineur ≈ 15 %, majeur ≈ 34 %).
const FEUILLES = [
  { nom: 'S1', largeur: 600, hauteur: 300, centre: [0, 40, -160], ry: 0, cellule: 5, majeur: 25, alpha: 0.70 },
  { nom: 'S2', largeur: 60, hauteur: 40, centre: [-30, 10, -20], ry: 0.9, cellule: 1, majeur: 5, alpha: 0.75 },
  { nom: 'S3', largeur: 80, hauteur: 40, centre: [30, 12, -45], ry: -0.9, cellule: 1, majeur: 5, alpha: 0.75 },
];
const VELIN = { largeur: 9, hauteur: 6, recul: 1.2, cellule: 0.25, majeur: 1.25, alpha: 0.65 };
const COULEUR_GRILLE = '#FFFFFF';         // traits des feuilles et des vélins
const VOILE_VELIN = BLEU_PROFOND;         // voile du vélin : bleu de plan plus profond que le fond

// Panneaux de code (§4.4) : rotation [x, y] (ordre YXZ : lacet puis bascule)
const PANNEAUX = [
  { fichier: 'Aimant.cs', langage: 'cs', largeur: 3.4, hauteur: 2.6, centre: [-5.4, 3.8, 9], rotation: [0, 0.30], periode: 6 },
  { fichier: 'filtres.js', langage: 'js', largeur: 3.4, hauteur: 2.2, centre: [5.2, 4.4, 6], rotation: [0, -0.30], periode: 7 },
  { fichier: 'carte.html', langage: 'html', largeur: 2.8, hauteur: 2.0, centre: [3.6, 1.9, 13.5], rotation: [-0.12, -0.20], periode: 8 },
];
const EPAISSEUR_DALLE = 0.06;
const H_ENTETE = 0.32;
const Z_CONTENU = [0.04, 0.18];           // repos → éclaté
const Z_ENTETE = [0.10, 0.28];
const AMPLITUDE_BOB = 0.05;
// En-têtes : couleur du langage (§4.4), gardée en sombre (C# violet, JS jaune, HTML orange)
const ENTETES = {
  cs: { fond: '#6A3DF0', texte: '#FFFFFF', nom: 'C#' },
  js: { fond: '#F7DF1E', texte: ENCRE, nom: 'JS' },
  html: { fond: '#FF5A1F', texte: '#FFFFFF', nom: 'HTML' },
  sh: { fond: '#3F4147', texte: '#FFFFFF', nom: 'GIT' },
};
// Coloration syntaxique (§4.4) — OMEGA (sombre) : palette lisible sur dalle #1E1F22
const SYNTAXE = {
  motCle: BLEU_VIF, type: '#C792EA', chaine: '#FFB86C', nombre: '#F78C6C', commentaire: '#8D94A3', texte: DISCORD.texte,
  invite: JAUNE, reussite: '#3DDC84',
};
const COULEUR_NUMEROS = '#6D7380';

// Copie intégrée, identique aux extraits de contenu.code.extraits (BROUILLON, attribués à aucun projet)
const EXTRAITS_DEFAUT = [
  `public class Aimant : MonoBehaviour {
    [SerializeField] float rayon = 3.5f;
    [SerializeField] float force = 12f;
    void Update() {
        foreach (var gemme in Gemme.Actives) {
            Vector3 d = transform.position - gemme.Position;
            if (d.sqrMagnitude < rayon * rayon)
                gemme.Attirer(d.normalized * force * Time.deltaTime);
        }
    }
}`,
  `const cartes = document.querySelectorAll('.carte');
document.querySelectorAll('[data-filtre]').forEach((bouton) => {
  bouton.addEventListener('click', () => {
    const cat = bouton.dataset.filtre;
    cartes.forEach((c) => { c.hidden = cat !== 'tout' && c.dataset.cat !== cat; });
  });
});`,
  `<article class="carte" data-cat="primeur">
  <img src="etal.webp" alt="Étal du primeur">
  <h3>Primeur</h3>
</article>
<style>.carte:hover { transform: translateY(-4px); }</style>`,
];

// OMEGA (17/12, demande de Paul : plus d'animation de code) -------------------------------------------------
// Terminal : les vraies commandes de mise en ligne d'un site (git). Il est posé au-dessus de la piste à l'arrivée,
// puis déplacé derrière la pyramide des outils (un seul objet pour deux endroits).
const TERMINAL = {
  fichier: 'terminal', langage: 'sh', largeur: 4.0, hauteur: 2.35, entete: 0.3,
  lieux: [
    { centre: [1.3, 6.35, 3.5], rotation: [0.06, -0.06] },
    { centre: [3.15, 2.72, -68.6], rotation: [0.03, -0.3] },
  ],
  lignes: ['$ git add .', '$ git commit -m "Accueil en 3D"', '[main] Accueil en 3D', '$ git push origin main', 'main -> main', '✓ Site en ligne'],
  sorties: [2, 4, 5],
};
// VRAIS extraits des projets, dans l'ordre des fenêtres : le code s'écrit, puis un balayage révèle le résultat.
const CODES_PROJETS = [
  // projets/halles-beziers/assets/js/commercants.js
  `const filterBtns = document.querySelectorAll(".filter-btn");
const merchants = document.querySelectorAll(".merchant");

filterBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    filterBtns.forEach(b => b.classList.remove("is-active"));
    btn.classList.add("is-active");

    const filter = btn.dataset.filter;

    merchants.forEach((m) => {
      const cat = m.dataset.category;
      const show = (filter === "all" || cat === filter);
      m.style.display = show ? "" : "none";
    });
  });
});`,
  // projets/bersgrok/src/js/map_recto.js
  `var portal = this.physics.add.sprite(point.x, point.y, portal_texture);
portal.id = portal_properties.id;
portal.target = portal_properties.target;

if (typeof (portal_properties.key) != 'undefined') {
  portal.locked = true;
  portal.requiredKey = portal_properties.key;
}
else portal.locked = false;

this.grp_portal.add(portal);
portal.body.allowGravity = false;
portal.setDepth(47);

// activation du portail
this.physics.add.overlap(this.player, portal, this.portalActivation);`,
  // depthblitz.fr : assets/js/accueil.js
  `// le fond s'assombrit en descendant
const fondHaut = [0, 140, 230], fondBas = [4, 18, 46];

function profondeur() {
  prochain = 0;
  const page = document.documentElement.scrollHeight - innerHeight;
  const p = Math.min(1, Math.max(0, scrollY / Math.max(1, page)));
  document.body.style.setProperty('--fond', hex(mix(fondHaut, fondBas, p)));
}

addEventListener('scroll', () => {
  if (!prochain) prochain = requestAnimationFrame(profondeur);
}, { passive: true });
profondeur();`,
];
const BALAYAGE = { frappe: 0.17, depart: 0.085, oubli: 0.24, duree: 1.15, vitesse: 330 };   // distances en p ; s ; signes/s
const GLYPHES = { haute: 130, basse: 46, hauteur: [0.2, 12.5] };
// Pyramide des outils : invisible de loin, les cubes arrivent dispersés et s'assemblent pendant l'approche
const ASSEMBLAGE = { debut: 0.70, fin: 0.775, decalage: 0.0035 };

// Fenêtres de projet (§4.5) : chrome, barre, cote et objet « en plus »
const FENETRES = [
  { k: 1, centre: [-9.5, 3.2, -7], largeur: 5.6, hauteur: 3.5, ry: 0.52, chrome: 'navigateur',
    barre: 'halles-de-beziers · SAE 105', cote: '4 PAGES · 21 COMMERÇANTS · 360°', extra: 'icosaedre' },
  { k: 2, centre: [9.5, 3.2, -25], largeur: 5.6, hauteur: 3.5, ry: -0.52, chrome: 'jeu',
    barre: 'Bersgrok · SAE 202', cote: '2 CARTES TILED · PHASER 3', extra: 'tuiles' },
  // k3 : site officiel de Depth Blitz (remplace le générateur de mots de passe, 02/12/2026). Même taille et
  // même cadrage que k1 (fenêtre de navigateur 5,6 × 3,5 ; plans de caméra k3 = ceux de k1 décalés de −40 m en z).
  { k: 3, centre: [-9.5, 3.2, -47], largeur: 5.6, hauteur: 3.5, ry: 0.52, chrome: 'navigateur',
    barre: 'depth-blitz · site officiel', cote: 'FR / EN · RESPONSIVE · WEBGL', extra: null },
];
const EPAISSEUR_FENETRE = 0.08;
const BARRE = { navigateur: 0.32, jeu: 0.36, appli: 0.28 };   // jeu : la hauteur des 3 marches du cadre
const OMBRE_FENETRE = { rx: 3.2, rz: 1.0, k: 0.18 };
// Lignes de cote sous chaque fenêtre (repère de la fenêtre, mètres)
const COTE = { ecart: 0.30, rappel: 0.06, depasse: 0.10, tic: 0.08, texte: 0.24, hauteurQuad: 0.34 };
const RANGEES_COTES = 3;                  // atlas 1024 × 256 : une rangée par fenêtre
// Plaques de tuiles « recto / verso » de Bersgrok (§4.5) et mini-portail rouge qui les relie
const TUILES = { centre: [9.0, -20.5], ys: [0.8, 1.3], nx: 8, nz: 4, pas: 0.3, taille: 0.29, epaisseur: 0.05, periode: 5, amplitude: 0.04 };
const MINI_PORTAIL = { largeur: 0.3, hauteur: 0.42, barre: 0.035, position: [9.0, 1.05, -19.7], couleur: '#FF2A1A' };
const ICOSAEDRE = { rayon: 0.5, vitesse: 0.25 };

// Pyramide des outils (§4.6) : x absolus, z −62
// OMEGA (18/12) : 4-3-2-1 (10 blocs) : C++ et Python ajoutés (nom seul, sans logo tiers)
const BLOCS = [
  { nom: 'HTML', logo: 'html', x: 1.65, y: 0.4 },
  { nom: 'CSS', logo: 'css', x: 2.55, y: 0.4 },
  { nom: 'JavaScript', logo: 'js', x: 3.45, y: 0.4 },
  { nom: 'C#', logo: 'csharp', x: 4.35, y: 0.4 },
  { nom: 'C++', logo: null, x: 2.1, y: 1.25 },
  { nom: 'Python', logo: null, x: 3.0, y: 1.25 },
  { nom: 'Unity', logo: 'unity', x: 3.9, y: 1.25 },
  { nom: 'A-Frame', logo: null, x: 2.55, y: 2.1 },
  { nom: 'Phaser 3', logo: null, x: 3.45, y: 2.1 },
  { nom: 'Tiled', logo: null, x: 3.0, y: 2.95 },
];
const RANGS_ATLAS = Math.ceil(BLOCS.length / 4);   // cases de 256 × 256, 4 par rangée
const PYRAMIDE = { z: -62, arete: 0.8, decal: 0.72, zDecal: 0.401, levee: 0.25, rotation: 15 * DEG, saut: 0.22 };

// Ancre « Suivant · 02 Depth Blitz » (§4.7)
const ANCRE_SORTIE = [-1.98, 0.475, Z_SORTIE];

// ================================================================ caméra (§4.8)

const PLANS = [
  { p: 0.000, position: [0, 3.45, 26], cible: [0, 3.45, 2], fov: 34 },
  { p: 0.056, position: [0, 3.45, 26], cible: [0, 3.45, 2], fov: 34 },        // pose d'arrivée du pli (u = 1)
  { p: 0.093, position: [0.1, 3.55, 24.5], cible: [0, 3.3, 3], fov: 34 },
  { p: 0.16, position: [0.6, 4.2, 22], cible: [0, 3.0, 4], fov: 36 },         // k0 · texte à gauche
  { p: 0.25, position: [-1.0, 3.6, 8], cible: [-7, 3.0, -8], fov: 34 },
  { p: 0.34, position: [-4.6, 3.4, 1.4], cible: [-9.5, 3.2, -7], fov: 34 },   // k1 · texte à droite
  { p: 0.43, position: [1.5, 3.6, -12], cible: [8, 3.1, -24], fov: 34 },
  { p: 0.52, position: [4.75, 3.4, -16.8], cible: [9.5, 3.2, -25], fov: 34 }, // k2 · texte à gauche
  { p: 0.61, position: [-1.5, 3.6, -32], cible: [-8, 3.1, -44], fov: 34 },
  { p: 0.70, position: [-4.6, 3.4, -38.6], cible: [-9.5, 3.2, -47], fov: 34 },   // k3 · texte à droite
  { p: 0.80, position: [-1.5, 2.8, -54], cible: [2.4, 1.2, -62], fov: 34 },   // k4 · texte à gauche
  { p: 0.907, position: [0, 3.45, -64], cible: [0, 3.45, -88], fov: 34 },
  { p: 0.944, position: [0, 3.45, -68], cible: [0, 3.45, -92], fov: 34 },     // pose de départ du pli (u = 0)
  { p: 1.000, position: [0, 3.45, -68.5], cible: [0, 3.45, -92.5], fov: 34 },
];
// Portrait : texte dans une feuille basse de 40vh, fenêtres dans les 55 % du haut ; le reste comme en paysage
// OMEGA (04/12) : k1-k3 plus bas et plus en retrait, en travers de la piste : la fenêtre (87 % de la largeur, dans
// le haut) et la pointe de la ligne (sous la fenêtre, au bord de la feuille de texte) tiennent ensemble dans l'image.
const RETOUCHES_PORTRAIT = [
  { p: 0.16, position: [0, 4.6, 27], cible: [0, 2.6, 6] },
  { p: 0.34, position: [-0.5, 2.5, 1.5], cible: [-9.5, 0.4, -7] },
  { p: 0.52, position: [0.5, 2.5, -16.5], cible: [9.5, 0.4, -25] },
  { p: 0.70, position: [-0.5, 2.5, -38.5], cible: [-9.5, 0.4, -47] },
  { p: 0.80, position: [-0.5, 3.4, -52], cible: [2.6, 1.0, -62] },
];
const PLANS_PORTRAIT = PLANS.map((k) => {
  const r = RETOUCHES_PORTRAIT.find((x) => Math.abs(x.p - k.p) < 1e-6);
  return r ? { p: k.p, position: r.position, cible: r.cible, fov: k.fov } : k;
});
const copierPlan = (k) => ({ p: k.p, position: k.position.slice(), cible: k.cible.slice(), fov: k.fov });

// ================================================================ petits outils

const estFn = (f) => typeof f === 'function';
const rien = () => {};
const AXE_Y = new THREE.Vector3(0, 1, 0);
const UN = new THREE.Vector3(1, 1, 1);

function accentDe(id, defaut) {
  const m = MONDES && typeof MONDES === 'object' ? MONDES[id] : null;
  return m && typeof m.accent === 'string' && m.accent ? m.accent : defaut;
}

function stationProche(p) {
  let k = 0, d = Infinity;
  for (let i = 0; i < STATIONS.length; i++) {
    const e = Math.abs(p - STATIONS[i]);
    if (e < d) { d = e; k = i; }
  }
  return k;
}

// OMEGA (sombre) : Outfit partout (règle du propriétaire), graisse 500 par défaut (libellés), 600 pour les titres
function police(px, graisse = 500) {
  return `${graisse} ${Math.max(6, px).toFixed(1)}px "Outfit", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
}

// Police des textures : Outfit (feuille Google Fonts de la page, graisses 300 à 800), 2,5 s au plus
let promessePolice = null;
function chargerPolice() {
  if (promessePolice) return promessePolice;
  promessePolice = (async () => {
    try {
      if (typeof document !== 'undefined' && document.fonts && estFn(document.fonts.load)) {
        const echantillon = 'Aimant.cs {}[]()<>=;:·°ÇÉéè 0123456789';
        await Promise.race([
          Promise.all([
            document.fonts.load('500 26px "Outfit"', echantillon).catch(() => null),
            document.fonts.load('600 26px "Outfit"', echantillon).catch(() => null),
            document.fonts.load('700 26px "Outfit"', 'JSC#').catch(() => null),
          ]),
          new Promise((ok) => setTimeout(ok, 2500)),
        ]);
      }
    } catch (e) { /* repli : police sans empattement du système */ }
  })();
  return promessePolice;
}

// Toile en unités « logiques » à pixels carrés sur la surface 3D : W × H logiques → l × h pixels réels.
// La transformation compense le rapport de la toile (1024 × 640 imposé) et la demi-résolution en basse.
function creerToile(lPx, hPx, W, H) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(2, Math.round(lPx));
  canvas.height = Math.max(2, Math.round(hPx));
  const g = canvas.getContext('2d');
  g.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
  return { canvas, g, W, H };
}

function texCanvas(canvas, ctx) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  try {
    const max = ctx.renderer && ctx.renderer.capabilities ? ctx.renderer.capabilities.getMaxAnisotropy() : 1;
    t.anisotropy = Math.max(1, Math.min(ctx.qualite === 'basse' ? 4 : 8, max));
  } catch (e) { /* anisotropie par défaut */ }
  return t;
}

function rectArrondi(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
  g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
  g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y);
  g.closePath();
}

// Rectangle aux coins « pixel » : chaque coin est un escalier de n marches de `pas` (n = 0 : coin droit).
// coins = [haut-gauche, haut-droit, bas-droit, bas-gauche], parcours horaire (y vers le bas).
function cheminEscalier(g, x, y, w, h, pas, coins) {
  const marches = (n) => {
    const l = [];
    for (let i = 0; i < n; i++) l.push([n - i, i], [n - i, i + 1]);
    l.push([0, n]);
    return l;                                   // de l'arête horizontale vers l'arête verticale
  };
  const def = [
    { ox: x, oy: y, sx: 1, sy: 1, inverse: true },
    { ox: x + w, oy: y, sx: -1, sy: 1, inverse: false },
    { ox: x + w, oy: y + h, sx: -1, sy: -1, inverse: true },
    { ox: x, oy: y + h, sx: 1, sy: -1, inverse: false },
  ];
  let premier = true;
  def.forEach((c, k) => {
    let l = marches(Math.max(0, Math.round(coins[k] || 0)));
    if (c.inverse) l = l.reverse();
    for (const [u, v] of l) {
      const px = c.ox + c.sx * u * pas, py = c.oy + c.sy * v * pas;
      if (premier) { g.moveTo(px, py); premier = false; } else g.lineTo(px, py);
    }
  });
  g.closePath();
}

// Police ajustée pour tenir dans une largeur (renvoie la taille retenue)
function ajusterPolice(g, txt, pxMax, largeurMax, graisse = 500) {
  let px = pxMax;
  g.font = police(px, graisse);
  const w = g.measureText(txt).width;
  if (w > largeurMax && w > 0) { px = Math.max(8, px * largeurMax / w); g.font = police(px, graisse); }
  return px;
}

// Texte espacé (libellés en capitales, interlettrage .08em comme l'interface)
// OMEGA (sombre) : Outfit est proportionnelle, chaque lettre avance de SA largeur (plus de chasse fixe)
function largeurEspacee(g, txt, esp) {
  let l = 0;
  for (let k = 0; k < txt.length; k++) l += g.measureText(txt[k]).width + (k ? esp : 0);
  return l;
}
function texteEspace(g, txt, x, y, esp) {
  let xc = x;
  for (let k = 0; k < txt.length; k++) {
    g.fillText(txt[k], xc, y);
    xc += g.measureText(txt[k]).width + esp;
  }
}

// Quadrilatères fusionnés (un appel de dessin) : { matrice, largeur, hauteur, uv: [u0, v0, u1, v1] }
function quadsFusionnes(liste) {
  const n = liste.length;
  const pos = new Float32Array(n * 12), uv = new Float32Array(n * 8), idx = [];
  const v = new THREE.Vector3();
  liste.forEach((q, i) => {
    const [u0, v0, u1, v1] = q.uv || [0, 0, 1, 1];
    const coins = [[-0.5, -0.5, u0, v0], [0.5, -0.5, u1, v0], [-0.5, 0.5, u0, v1], [0.5, 0.5, u1, v1]];
    coins.forEach(([x, y, cu, cv], k) => {
      v.set(x * q.largeur, y * q.hauteur, 0).applyMatrix4(q.matrice);
      pos.set([v.x, v.y, v.z], (i * 4 + k) * 3);
      uv.set([cu, cv], (i * 4 + k) * 2);
    });
    const o = i * 4;
    idx.push(o, o + 1, o + 3, o, o + 3, o + 2);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  return geo;
}

// ================================================================ feuilles de plan : code-grille-v1 (§4.2)

const GRILLE_VS = /* glsl */`
varying vec2 vUv;
varying vec2 vPos;
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vPos = position.xy;                         // mètres, repère de la feuille
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const GRILLE_FS = /* glsl */`
uniform vec3 uCouleur;
uniform float uCellule;
uniform float uMajeur;
uniform float uAlpha;
uniform float uCarte;
uniform vec3 uVoile;
uniform float uTemps;
varying vec2 vUv;
varying vec2 vPos;
#include <fog_pars_fragment>

// Réseau de lignes de pas « pas » (m), épaisseur « lpx » (pixels), anti-crénelé (fract + fwidth).
// Fondu quand une maille passe sous ~3 px : ni moiré au loin, ni scintillement en vue rasante.
float reseau(vec2 p, float pas, float lpx) {
  vec2 q = p / pas;
  vec2 w = max(fwidth(q), vec2(1e-5));
  vec2 d = abs(fract(q + 0.5) - 0.5) / w;
  vec2 l = 1.0 - smoothstep(vec2(lpx * 0.5 - 0.5), vec2(lpx * 0.5 + 0.5), d);
  float fondu = 1.0 - smoothstep(0.18, 0.4, max(w.x, w.y));
  return max(l.x, l.y) * fondu;
}

// OMEGA (17/12) : des « paquets de données » courent le long des lignes majeures (tête vive, traîne qui s'éteint)
float hasard1(float n) { return fract(sin(n * 91.17 + 3.7) * 43758.5453); }
float impulsion(float s, float ligne, float pas) {
  float h = hasard1(ligne);
  float sens = h < 0.5 ? 1.0 : -1.0;
  float x = fract(sens * s / (pas * 3.4) - uTemps * (0.055 + 0.06 * hasard1(ligne + 7.0)) + h * 13.0);
  return smoothstep(0.84, 1.0, x) * (1.0 - smoothstep(0.992, 1.0, x)) * step(0.3, hasard1(ligne + 21.0));
}

void main() {
  vec2 p = vPos;
  float mineur = reseau(p, uCellule, 1.0);
  float majeur = reseau(p, uMajeur, 1.6);
  // « + » de 0,4 m aux croisements majeurs (un peu plus épais que les lignes, pour se lire dessus)
  vec2 mpp = max(fwidth(p), vec2(1e-5));                    // mètres par pixel
  vec2 c = p - uMajeur * floor(p / uMajeur + 0.5);
  float bh = (1.0 - smoothstep(0.7, 1.7, abs(c.y) / mpp.y)) * (1.0 - smoothstep(0.2 - mpp.x, 0.2 + mpp.x, abs(c.x)));
  float bv = (1.0 - smoothstep(0.7, 1.7, abs(c.x) / mpp.x)) * (1.0 - smoothstep(0.2 - mpp.y, 0.2 + mpp.y, abs(c.y)));
  float plus = max(bh, bv) * (1.0 - smoothstep(0.08, 0.16, max(mpp.x, mpp.y)));
  float a = max(max(mineur * 0.20, majeur * 0.45), plus * 0.60) * uAlpha;
  vec2 num = floor(p / uMajeur + 0.5);
  vec2 dl = abs(c) / mpp;
  vec2 tr = 1.0 - smoothstep(vec2(0.9), vec2(2.1), dl);
  float loin = 1.0 - smoothstep(0.1, 0.3, max(mpp.x, mpp.y) / uMajeur * 8.0);
  float vif = max(tr.y * impulsion(p.x, num.y, uMajeur), tr.x * impulsion(p.y, num.x + 50.0, uMajeur)) * loin;
  a = max(a, vif * 0.95);
  // bords : fondu sur 8 % de l'uv
  vec2 b = smoothstep(vec2(0.0), vec2(0.08), vUv) * smoothstep(vec2(0.0), vec2(0.08), 1.0 - vUv);
  a *= b.x * b.y;
  vec3 col = uCouleur * (1.0 + vif * 0.9);
  float alpha = a;
  if (uCarte > 0.5) {
    // carte de vélin : voile net (uVoile) et filet de bord (1,5 px)
    // OMEGA (sombre) : voile bleu de plan profond (#3C45A5) au lieu du blanc, lignes blanches par-dessus
    vec2 dpx = min(vUv, 1.0 - vUv) / max(fwidth(vUv), vec2(1e-6));
    float filet = (1.0 - smoothstep(0.6, 1.6, min(dpx.x, dpx.y))) * 0.55 * uAlpha;
    float aL = max(a, filet);
    float aF = 0.55;
    alpha = aL + aF * (1.0 - aL);
    col = (col * aL + uVoile * (aF * (1.0 - aL))) / max(alpha, 1e-4);
  }
  gl_FragColor = vec4(col, alpha);
  #include <fog_fragment>
}
`;

function materiauGrille({ cellule, majeur, alpha, carte = 0 }) {
  const mat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uCouleur: { value: new THREE.Color(COULEUR_GRILLE) },
      uCellule: { value: cellule },
      uMajeur: { value: majeur },
      uAlpha: { value: alpha },
      uCarte: { value: carte },
      uVoile: { value: new THREE.Color(VOILE_VELIN) },
      uTemps: { value: 0 },
    }]),
    vertexShader: GRILLE_VS,
    fragmentShader: GRILLE_FS,
    transparent: true,
    depthWrite: false,
    fog: true,
  });
  mat.customProgramCacheKey = () => 'code-grille-v2';
  return mat;
}

// ================================================================ coloration syntaxique (§4.4)

const MOTS_CLES = {
  cs: new Set(['public', 'private', 'protected', 'internal', 'class', 'struct', 'void', 'foreach', 'for', 'while', 'var',
    'in', 'if', 'else', 'return', 'new', 'float', 'int', 'bool', 'double', 'string', 'static', 'readonly', 'const',
    'using', 'namespace', 'true', 'false', 'null', 'this']),
  js: new Set(['const', 'let', 'var', 'function', 'return', 'if', 'else', 'for', 'of', 'in', 'while', 'new', 'true',
    'false', 'null', 'undefined', 'this', 'class', 'import', 'export', 'from', 'async', 'await', 'typeof']),
};
// commentaire | chaîne | nombre | identifiant | blancs | autre caractère (chaque branche consomme ≥ 1 caractère)
const RE_CODE = /(\/\/.*$)|("(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?|`(?:[^`\\]|\\.)*`?)|(\d+(?:\.\d+)?[fFdDmM]?)|([A-Za-z_$À-ɏ][\w$À-ɏ]*)|(\s+)|([\s\S])/g;

// C# et JavaScript : mots-clés en bleu, types (Majuscule) et appels de fonction en violet
function jetonsCode(ligne, langage) {
  const mots = MOTS_CLES[langage] || MOTS_CLES.js;
  const out = [];
  RE_CODE.lastIndex = 0;
  let m;
  while ((m = RE_CODE.exec(ligne)) !== null) {
    const t = m[0];
    if (!t) { RE_CODE.lastIndex++; continue; }
    let c = 'texte';
    if (m[1]) c = 'commentaire';
    else if (m[2]) c = 'chaine';
    else if (m[3]) c = 'nombre';
    else if (m[4]) {
      if (mots.has(t)) c = 'motCle';
      else if (/^[A-Z]/.test(t)) c = 'type';
      else if (/^\s*\(/.test(ligne.slice(RE_CODE.lastIndex))) c = 'type';
    }
    out.push({ t, c });
  }
  return out;
}

// HTML (avec CSS dans <style>) : balises en bleu, attributs et propriétés en violet, valeurs en rouge.
// e = { mode: 'texte' | 'balise' | 'css', nom, fermante, profondeur } conservé d'une ligne à l'autre.
function jetonsHtml(ligne, e) {
  const out = [];
  const n = ligne.length;
  const pousser = (t, c) => { if (t) out.push({ t, c }); };
  let i = 0;
  while (i < n) {
    const reste = ligne.slice(i);
    let m;
    if (e.mode === 'balise') {
      if ((m = /^\s+/.exec(reste))) { pousser(m[0], 'texte'); i += m[0].length; continue; }
      if ((m = /^\/?>/.exec(reste))) {
        pousser(m[0], 'texte'); i += m[0].length;
        e.mode = e.nom === 'style' && !e.fermante && m[0] === '>' ? 'css' : 'texte';
        e.profondeur = 0;
        continue;
      }
      if ((m = /^("[^"]*"?|'[^']*'?)/.exec(reste))) { pousser(m[0], 'chaine'); i += m[0].length; continue; }
      if ((m = /^[A-Za-z_:][\w:.-]*/.exec(reste))) { pousser(m[0], 'type'); i += m[0].length; continue; }
      pousser(ligne[i], 'texte'); i++;
      continue;
    }
    if (reste.startsWith('<!--')) {
      const f = ligne.indexOf('-->', i + 4);
      const j = f < 0 ? n : f + 3;
      pousser(ligne.slice(i, j), 'commentaire'); i = j;
      continue;
    }
    if ((m = /^<(\/?)([A-Za-z][\w-]*)/.exec(reste))) {
      pousser('<' + m[1], 'texte'); pousser(m[2], 'motCle');
      i += m[0].length;
      e.mode = 'balise'; e.nom = m[2].toLowerCase(); e.fermante = m[1] === '/';
      continue;
    }
    if (e.mode === 'css') {
      if ((m = /^\s+/.exec(reste))) { pousser(m[0], 'texte'); i += m[0].length; continue; }
      if ((m = /^\/\*.*?(\*\/|$)/.exec(reste))) { pousser(m[0], 'commentaire'); i += m[0].length; continue; }
      if ((m = /^("[^"]*"?|'[^']*'?)/.exec(reste))) { pousser(m[0], 'chaine'); i += m[0].length; continue; }
      if ((m = /^-?\d+(\.\d+)?(px|em|rem|vh|vw|%|s|ms|deg)?/.exec(reste))) { pousser(m[0], 'nombre'); i += m[0].length; continue; }
      if ((m = /^[A-Za-z_-][\w-]*/.exec(reste))) {
        const propriete = e.profondeur > 0 && /^\s*:/.test(reste.slice(m[0].length));
        pousser(m[0], propriete ? 'type' : 'texte'); i += m[0].length;
        continue;
      }
      const ch = ligne[i];
      if (ch === '{') e.profondeur++;
      else if (ch === '}') e.profondeur = Math.max(0, e.profondeur - 1);
      pousser(ch, 'texte'); i++;
      continue;
    }
    // texte courant : jusqu'au prochain « < »
    const f = ligne.indexOf('<', i + 1);
    const j = f < 0 ? n : f;
    pousser(ligne.slice(i, j), 'texte'); i = j;
  }
  return out;
}

function langageDe(v, fichier) {
  const s = String(v || '').toLowerCase().replace(/[^a-z#+]/g, '');
  if (s === 'cs' || s === 'c#' || s === 'csharp') return 'cs';
  if (s === 'html' || s === 'htm' || s === 'xml') return 'html';
  if (s === 'js' || s === 'javascript' || s === 'ts' || s === 'typescript') return 'js';
  const ext = String(fichier || '').toLowerCase().split('.').pop();
  if (ext === 'cs') return 'cs';
  if (ext === 'html' || ext === 'htm') return 'html';
  return 'js';
}

// Extraits : contenu.code.extraits quand il est rempli (même ordre que les panneaux), sinon la copie intégrée
function extraitsDe(contenu) {
  const liste = contenu && contenu.code && Array.isArray(contenu.code.extraits) ? contenu.code.extraits : null;
  return PANNEAUX.map((pn, i) => {
    const x = liste && liste[i] && typeof liste[i] === 'object' ? liste[i] : null;
    const texte = x && typeof x.texte === 'string' && x.texte.trim() ? x.texte : null;
    if (!texte) return { fichier: pn.fichier, langage: pn.langage, texte: EXTRAITS_DEFAUT[i] };
    const fichier = typeof x.fichier === 'string' && x.fichier.trim() ? x.fichier.trim() : pn.fichier;
    return { fichier, langage: langageDe(x.langage, fichier), texte };
  });
}

// ================================================================ dessins des textures

// Contenu d'un panneau (logique : H = 640, W = 640 · largeur / hauteur) : dalle sombre façon Discord
// (#1E1F22), filet bleu vif, numéros de ligne gris, Outfit 500 26 px / 38 px (réduit seulement si la ligne la
// plus longue déborde)
// OMEGA (17/12) : renvoie la MESURE des lignes (uv) pour la frappe animée (util/code-anime.js)
function dessinerPanneau(g, W, H, hauteurM, extrait, hEnteteM = H_ENTETE) {
  const hEntete = (hEnteteM / hauteurM) * H;
  const mesure = { deb: [], fin: [], n: [] };
  g.fillStyle = DISCORD.fonce;
  g.fillRect(0, 0, W, H);
  g.fillStyle = DISCORD.cadre;                 // bande visible sous l'en-tête quand il se soulève
  g.fillRect(0, 0, W, hEntete);
  g.strokeStyle = 'rgba(143, 152, 255, 0.45)';
  g.lineWidth = 2;
  g.strokeRect(1, 1, W - 2, H - 2);

  const lignes = String(extrait.texte || '').replace(/\r/g, '').replace(/\t/g, '    ').split('\n');
  while (lignes.length > 1 && !lignes[lignes.length - 1].trim()) lignes.pop();
  const nb = lignes.length;
  const chiffres = String(nb).length;
  const marge = 30, margeHaut = hEntete + 24, margeBas = 24;
  // OMEGA (sombre) : Outfit est proportionnelle. La ligne la plus longue est MESURÉE à 26 px (chaque espace de
  // retrait compte un demi-chiffre, comme au dessin) ; tout passe ensuite à l'échelle de px.
  g.font = police(26);
  const cw26 = g.measureText('0').width || 14;
  let large26 = 1;
  for (const l of lignes) {
    const corps = l.trimStart();
    large26 = Math.max(large26, (l.length - corps.length) * cw26 * 0.5 + g.measureText(corps).width);
  }
  let px = 26;
  const dispoL = W - 2 * marge;
  const besoin = large26 + (chiffres + 2) * cw26;
  if (besoin > dispoL) px = 26 * dispoL / besoin;
  const dispoH = H - margeHaut - margeBas;
  if (nb * px * 38 / 26 > dispoH) px = Math.min(px, (dispoH / nb) * 26 / 38);
  px = Math.max(9, px);
  const lh = px * 38 / 26;
  g.font = police(px);
  const cw = g.measureText('0').width || px * 0.55;
  const retrait = cw * 0.5;                    // largeur d'une espace de retrait
  g.textBaseline = 'middle';
  const xNum = marge + chiffres * cw;          // bord droit des numéros
  const xCode = marge + (chiffres + 2) * cw;
  const etatHtml = { mode: 'texte', nom: '', fermante: false, profondeur: 0 };
  lignes.forEach((ligne, k) => {
    const y = margeHaut + lh * (k + 0.5);
    g.fillStyle = COULEUR_NUMEROS;
    g.textAlign = 'right';
    g.fillText(String(k + 1), xNum, y);
    g.textAlign = 'left';
    const jetons = extrait.langage === 'sh' ? jetonsTerminal(ligne)
      : extrait.langage === 'html' ? jetonsHtml(ligne, etatHtml) : jetonsCode(ligne, extrait.langage);
    let x = xCode, tete = true;
    mesure.deb.push((xCode + (ligne.length - ligne.trimStart().length) * retrait) / W);
    mesure.n.push(ligne.trim().length);
    for (const j of jetons) {
      let t = j.t;
      if (tete) {
        // retrait de tête : un demi-chiffre par espace (les espaces d'Outfit sont trop étroites pour du code)
        const reste = t.trimStart();
        x += (t.length - reste.length) * retrait;
        t = reste;
        if (!t) continue;
        tete = false;
      }
      if (t.trim()) {
        g.fillStyle = SYNTAXE[j.c] || SYNTAXE.texte;
        g.fillText(t, x, y);
      }
      x += g.measureText(t).width;
    }
    mesure.fin.push(Math.max(mesure.deb[k], x / W));
  });
  mesure.haut = margeHaut / H;
  mesure.lh = lh / H;
  mesure.marge = (marge * 0.4) / W;
  mesure.curseur = Math.max(2, cw * 0.16) / W;
  return mesure;
}

// Terminal : l'invite en jaune, la commande en clair, les sorties en gris, la réussite en vert
function jetonsTerminal(ligne) {
  if (ligne.startsWith('$ ')) {
    const m = /^(\$ )(git \S+)(.*)$/.exec(ligne) || [null, '$ ', ligne.slice(2), ''];
    return [{ t: m[1], c: 'invite' }, { t: m[2], c: 'texte' }, { t: m[3], c: 'chaine' }];
  }
  return [{ t: ligne, c: ligne.startsWith('✓') ? 'reussite' : 'commentaire' }];
}

// En-tête d'un panneau (logique : H = 64) : couleur du langage, nom du fichier, langage à droite
function dessinerEntete(g, W, H, extrait) {
  const s = ENTETES[extrait.langage] || ENTETES.js;
  g.fillStyle = s.fond;
  g.fillRect(0, 0, W, H);
  g.fillStyle = s.texte;
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  ajusterPolice(g, extrait.fichier, H * 0.42, W * 0.7, 600);
  g.fillText(extrait.fichier, H * 0.45, H * 0.53);
  g.globalAlpha = 0.72;
  g.textAlign = 'right';
  g.font = police(H * 0.32, 600);
  g.fillText(s.nom, W - H * 0.45, H * 0.53);
  g.globalAlpha = 1;
}

// Emplacement de la capture dans une fenêtre (mètres, origine au centre de la fenêtre)
function emplacementDe(f) {
  const L = f.largeur, Hh = f.hauteur;
  if (f.chrome === 'jeu') {
    // dans le cadre pixel (marge 0,02 + cadre 0,06), sous la barre ; coins de l'emplacement hors des
    // marches du bas (0,14 au-dessus du bord intérieur, 0,26 au moins sur les côtés) ; format 16:9
    const cadre = 0.02 + 0.06;
    const haut = Hh / 2 - cadre - BARRE.jeu - 0.08;
    const bas = -Hh / 2 + cadre + 0.14;
    let h = haut - bas, l = L - 2 * (cadre + 0.26);
    if (l / h > 16 / 9) l = h * 16 / 9; else h = l * 9 / 16;
    return { x: 0, y: (haut + bas) / 2, l, h };
  }
  const m = f.chrome === 'appli' ? 0.08 : 0.10;
  const haut = Hh / 2 - BARRE[f.chrome] - m, bas = -Hh / 2 + m;
  return { x: 0, y: (haut + bas) / 2, l: L - 2 * m, h: haut - bas };
}

// Face d'une fenêtre (logique : H = 640) : chrome et fond de l'emplacement. avecSlot : l'emplacement
// complet (filet tireté, « Capture à venir ») n'est dessiné ici que si creerEmplacement a échoué.
function dessinerFenetre(g, W, H, f, slot, avecSlot) {
  const ppm = H / f.hauteur;
  const M = (m) => m * ppm;
  const X = (xm) => (xm + f.largeur / 2) * ppm;
  const Y = (ym) => (f.hauteur / 2 - ym) * ppm;
  // OMEGA (sombre) : carte façon thème sombre de Discord (cadre #2B2D31, barres #1E1F22, filets #3F4147)
  g.fillStyle = DISCORD.cadre;
  g.fillRect(0, 0, W, H);
  g.textBaseline = 'middle';

  if (f.chrome === 'jeu') {
    // fenêtre de jeu : cadre aux coins en escalier (3 marches de 0,12 m) et barre, en #1E1F22 cerné de filets
    const e = M(0.02), c = M(0.06), pas = M(0.12);
    g.fillStyle = DISCORD.fonce;
    g.beginPath();
    cheminEscalier(g, e, e, W - 2 * e, H - 2 * e, pas, [3, 3, 3, 3]);
    cheminEscalier(g, e + c, e + c, W - 2 * (e + c), H - 2 * (e + c), pas, [3, 3, 3, 3]);
    g.fill('evenodd');
    g.strokeStyle = DISCORD.filet;           // les marches restent lisibles sur la carte sombre
    g.lineWidth = 2;
    g.stroke();
    // barre (hauteur = les 3 marches) découpée par le contour extérieur : les coins hauts restent en escalier
    const b = M(BARRE.jeu);
    g.save();
    g.beginPath();
    cheminEscalier(g, e, e, W - 2 * e, H - 2 * e, pas, [3, 3, 3, 3]);
    g.clip();
    g.fillRect(e, e, W - 2 * e, c + b);
    g.restore();
    // contour extérieur repassé par-dessus la barre, filet sous la barre
    g.beginPath();
    cheminEscalier(g, e, e, W - 2 * e, H - 2 * e, pas, [3, 3, 3, 3]);
    g.stroke();
    g.fillStyle = DISCORD.filet;
    g.fillRect(e + c, e + c + b - 1, W - 2 * (e + c), 2);
    g.fillStyle = DISCORD.texte2;
    g.textAlign = 'left';
    ajusterPolice(g, f.barre, M(0.13), W * 0.6);
    g.fillText(f.barre, e + c + M(0.16), e + c + b * 0.54);
    // trois « vies » carrées, en bleu vif
    g.fillStyle = BLEU_VIF;
    const s = M(0.08);
    for (let k = 0; k < 3; k++) g.fillRect(W - e - c - M(0.16) - s - k * (s + M(0.05)), e + c + (b - s) / 2, s, s);
  } else {
    const b = M(BARRE[f.chrome]);
    g.fillStyle = DISCORD.fonce;
    g.fillRect(0, 0, W, b);
    g.fillStyle = DISCORD.filet;
    g.fillRect(0, b - 2, W, 2);
    g.strokeStyle = DISCORD.filet;
    g.lineWidth = 2;
    g.strokeRect(1, 1, W - 2, H - 2);
    if (f.chrome === 'navigateur') {
      // navigateur : trois points gris, pilule d'adresse
      g.fillStyle = DISCORD.points;
      for (let k = 0; k < 3; k++) { g.beginPath(); g.arc(M(0.17 + k * 0.13), b / 2, M(0.038), 0, DEUX_PI); g.fill(); }
      const x0 = M(0.62), x1 = W - M(0.62), ph = M(0.19);
      rectArrondi(g, x0, (b - ph) / 2, x1 - x0, ph, ph / 2);
      g.fillStyle = DISCORD.fond;
      g.fill();
      g.strokeStyle = DISCORD.filet;
      g.lineWidth = 2;
      g.stroke();
      g.fillStyle = DISCORD.texte2;
      g.textAlign = 'left';
      ajusterPolice(g, f.barre, M(0.1), x1 - x0 - ph * 1.5);
      g.fillText(f.barre, x0 + ph * 0.75, b / 2 + 1);
    } else {
      // petite appli : titre centré, commandes de fenêtre à droite
      g.fillStyle = DISCORD.texte2;
      g.textAlign = 'center';
      ajusterPolice(g, f.barre, M(0.11), W * 0.6);
      g.fillText(f.barre, W / 2, b / 2 + 1);
      g.strokeStyle = DISCORD.texte2;
      g.lineWidth = 2;
      const s = M(0.06), y = b / 2;
      let x = W - M(0.2);
      g.beginPath();
      g.moveTo(x - s / 2, y - s / 2); g.lineTo(x + s / 2, y + s / 2);
      g.moveTo(x + s / 2, y - s / 2); g.lineTo(x - s / 2, y + s / 2);
      g.stroke();
      x -= M(0.17);
      g.strokeRect(x - s / 2, y - s / 2, s, s);
      x -= M(0.17);
      g.beginPath();
      g.moveTo(x - s / 2, y + s / 3); g.lineTo(x + s / 2, y + s / 3);
      g.stroke();
    }
  }

  // fond de l'emplacement (recouvert par creerEmplacement), complet en repli
  const r = { sx: X(slot.x - slot.l / 2), sy: Y(slot.y + slot.h / 2), sw: M(slot.l), sh: M(slot.h) };
  g.fillStyle = FOND_EMPLACEMENT;
  g.fillRect(r.sx, r.sy, r.sw, r.sh);
  if (avecSlot) {
    // OMEGA (sombre) : filet tireté clair et libellé gris clair sur le fond #313338
    g.save();
    g.strokeStyle = 'rgba(174, 181, 255, 0.55)';
    g.lineWidth = 2;
    g.setLineDash([10, 8]);
    g.strokeRect(r.sx + 24, r.sy + 24, r.sw - 48, r.sh - 48);
    g.restore();
    g.fillStyle = DISCORD.texte2;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = police(30);
    g.fillText('Capture à venir', r.sx + r.sw / 2, r.sy + r.sh / 2);
  }
  return r;
}

// Atlas des cotes (logique 1024 × 256, une rangée par fenêtre) : capitales en BLANC, interlettrées
// OMEGA (sombre) : blanc sur le blurple (≈ 4,8:1), graisse 600 pour rester lisible à distance
function dessinerAtlasCotes(g, textes) {
  const W = 1024, hR = 256 / RANGEES_COTES;
  g.clearRect(0, 0, W, 256);
  g.fillStyle = '#FFFFFF';
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  textes.forEach((t, i) => {
    const txt = String(t || '').toUpperCase();
    if (!txt) return;
    let px = 40;
    g.font = police(px, 600);
    let larg = largeurEspacee(g, txt, px * 0.08);
    if (larg > W - 40) {
      px *= (W - 40) / larg;
      g.font = police(px, 600);
      larg = largeurEspacee(g, txt, px * 0.08);
    }
    // OMEGA (18/12) : calées du côté extérieur de la fenêtre (gauche, droite, gauche) : la flèche au sol est au centre
    texteEspace(g, txt, ((W - larg) / 2) * (1 + (i % 2 ? 0.85 : -0.85)), hR * (i + 0.5), px * 0.08);
  });
}

// Ombre de carte (§4.4) : rectangle arrondi flou, teinte bleu de plan, alpha seul ; 256 × 128 (basse : moitié).
// Le rectangle occupe OMBRE_FX × OMBRE_FY de la toile, le flou remplit la marge.
const OMBRE_FX = 0.84, OMBRE_FY = 0.68;
function textureOmbreCarte(ctx, basse) {
  const W = basse ? 128 : 256, H = basse ? 64 : 128;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d');
  const px = (W * (1 - OMBRE_FX)) / 2, py = (H * (1 - OMBRE_FY)) / 2;
  // la forme est dessinée hors toile : seule son ombre portée (floue) y tombe
  g.shadowColor = TEINTE_OMBRE;
  g.shadowBlur = H * 0.12;
  g.shadowOffsetX = W * 2;
  g.fillStyle = TEINTE_OMBRE;
  rectArrondi(g, px - W * 2, py, W - 2 * px, H - 2 * py, H * 0.06);
  g.fill();
  return texCanvas(canvas, ctx);
}

// ---------------------------------------------------------------- logos des outils
// Copiés des tiroirs LOGOS de js/chapitres/gamma.js (html, css, js, csharp, unity). A-Frame, Phaser 3
// et Tiled restent en texte seul : aucun logo tiers.
// OMEGA (sombre) : lettres des logos en Outfit 700 aussi (Outfit partout) ; hauteur de capitale ≈ 0,70 em,
// le rapport 0,716 d'Arial est gardé (écart de 2 %, invisible)
const POLICE_LETTRES = '700 100px "Outfit", Arial, "Helvetica Neue", Helvetica, sans-serif';
function polygone(g, pts, k, ox, oy) {
  g.beginPath();
  pts.forEach((p, i) => (i ? g.lineTo(ox + p[0] * k, oy + p[1] * k) : g.moveTo(ox + p[0] * k, oy + p[1] * k)));
  g.closePath();
}
// dessine en creux (efface ce qui est dessous)
function creuser(g, f) { g.save(); g.globalCompositeOperation = 'destination-out'; f(); g.restore(); }
// lettres de logo (JS, C#), hauteur de capitale cap, graisse : contour qui épaissit
function lettres(g, txt, x, y, cap, align = 'center', graisse = 0) {
  g.font = POLICE_LETTRES.replace('100px', (cap / 0.716).toFixed(1) + 'px');
  g.textAlign = align;
  g.textBaseline = 'alphabetic';
  g.fillText(txt, x, y);
  if (graisse > 0) { g.lineWidth = graisse * cap; g.lineJoin = 'round'; g.strokeText(txt, x, y); }
}
function hexagone(g, cx, cy, r) {
  g.beginPath();
  for (let k = 0; k < 6; k++) {
    const a = (-90 + 60 * k) * DEG;
    if (k) g.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a)); else g.moveTo(cx + r * Math.cos(a), cy + r * Math.sin(a));
  }
  g.closePath();
}
// Chaque logo : ratio largeur / hauteur, échelle optique (poids visuel égal), dessin dans S × H
const LOGOS = {
  // Unity : cube isométrique en bande épaisse (hexagone + Y), trois fentes aux sommets
  unity: { ratio: 1, echelle: 0.96, dessiner(g, S) {
    const c = S / 2, R = S * 0.5, b = 0.303 * R, f = 0.15 * R;
    const ri = R - b / Math.cos(30 * DEG);
    hexagone(g, c, c, R); g.fill();
    creuser(g, () => { hexagone(g, c, c, ri); g.fill(); });
    g.lineWidth = b; g.lineCap = 'butt';
    for (const a of [-150, -30, 90]) {
      g.beginPath(); g.moveTo(c, c); g.lineTo(c + Math.cos(a * DEG) * ri * 1.04, c + Math.sin(a * DEG) * ri * 1.04); g.stroke();
    }
    creuser(g, () => {
      g.lineWidth = f; g.lineCap = 'butt';
      for (const a of [-90, 150, 30]) {
        g.beginPath();
        g.moveTo(c + Math.cos(a * DEG) * ri * 0.7, c + Math.sin(a * DEG) * ri * 0.7);
        g.lineTo(c + Math.cos(a * DEG) * R * 1.2, c + Math.sin(a * DEG) * R * 1.2);
        g.stroke();
      }
    });
  } },
  // HTML5 : écu, « 5 » en creux
  html: { ratio: 21 / 24, echelle: 0.92, dessiner(g, S, H) {
    const k = H / 24, ox = (S - 21 * k) / 2 - 1.5 * k;
    polygone(g, [[1.5, 0], [22.5, 0], [20.59, 21.56], [11.98, 24], [3.41, 21.56]], k, ox, 0); g.fill();
    creuser(g, () => {
      polygone(g, [[7.03, 9.75], [6.8, 7.03], [16.86, 7.03], [17.09, 4.41], [5.41, 4.41], [6.11, 12.42], [15.24, 12.42], [14.91, 15.85],
        [12.0, 16.65], [9.05, 15.84], [8.86, 13.73], [6.25, 13.73], [6.58, 17.9], [12.0, 19.35], [17.38, 17.91], [18.12, 9.75]], k, ox, 0);
      g.fill();
    });
  } },
  // CSS3 : écu, « 3 » en creux
  css: { ratio: 451.5 / 512, echelle: 0.92, dessiner(g, S, H) {
    const k = H / 512, ox = (S - 451.5 * k) / 2 - 30.3 * k;
    polygone(g, [[30.27, 0], [481.73, 0], [440.6, 460.75], [255.72, 512], [71.36, 460.82]], k, ox, 0); g.fill();
    creuser(g, () => {
      polygone(g, [[114.28, 94.2], [397.38, 94.2], [387.18, 208.59], [385.8, 223.77], [372.52, 372.56], [371.67, 382.11], [255.8, 414.22],
        [139.97, 382.11], [132.05, 293.37], [188.79, 293.37], [192.81, 338.44], [255.75, 355.44], [318.84, 338.41], [325.4, 265.11],
        [129.53, 265.11], [124.46, 208.59], [330.3, 208.59], [335.44, 150.72], [119.42, 150.72]], k, ox, 0);
      g.fill();
    });
  } },
  // JavaScript : carré, « JS » en creux en bas à droite
  js: { ratio: 1, echelle: 0.82, dessiner(g, S) {
    g.fillRect(0, 0, S, S);
    creuser(g, () => lettres(g, 'JS', S * 0.925, S * 0.92, S * 0.44, 'right', 0.02));
  } },
  // C# : hexagone, « C# » en creux
  csharp: { ratio: 0.88, echelle: 0.92, dessiner(g, S, H) {
    hexagone(g, S / 2, H / 2, H / 2); g.fill();
    creuser(g, () => lettres(g, 'C#', S / 2, H / 2 + H * 0.17, H * 0.34, 'center', 0.02));
  } },
};

// canvas d'un logo seul (couleur pleine sur transparent), de hauteur `taille` px
function canvasLogo(cle, taille, couleur) {
  const L = LOGOS[cle];
  if (!L) return null;
  const H = Math.max(8, Math.round(taille));
  const S = Math.max(8, Math.round(H * L.ratio));
  const cv = document.createElement('canvas');
  cv.width = S;
  cv.height = H;
  const g = cv.getContext('2d');
  g.fillStyle = g.strokeStyle = couleur;
  L.dessiner(g, S, H);
  return cv;
}

// Atlas des décalcomanies (logique 1024 × 256·RANGS_ATLAS : 4 cases de 256 par rangée) : logo en bleu et nom en encre ;
// outils sans logo tiers : nom seul dans un cadre fin. Fond transparent : la face éclairée du bloc reste visible.
function dessinerAtlasOutils(g, echelle) {
  g.clearRect(0, 0, 1024, 256 * RANGS_ATLAS);
  BLOCS.forEach((b, i) => {
    const cx = (i % 4) * 256 + 128, y0 = Math.floor(i / 4) * 256;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    if (b.logo && LOGOS[b.logo]) {
      const L = LOGOS[b.logo];
      const hL = Math.round(124 * L.echelle);
      const cv = canvasLogo(b.logo, hL * echelle, ACCENT);
      if (cv) {
        const wL = hL * cv.width / cv.height;
        g.drawImage(cv, cx - wL / 2, y0 + 98 - hL / 2, wL, hL);
      }
      g.fillStyle = ENCRE;                   // encre sombre : posée sur la face claire du cube
      ajusterPolice(g, b.nom, 32, 212, 600);
      g.fillText(b.nom, cx, y0 + 214);
    } else {
      g.strokeStyle = ACCENT;
      g.lineWidth = 4;
      rectArrondi(g, cx - 104, y0 + 40, 208, 176, 18);
      g.stroke();
      g.fillStyle = ACCENT;
      ajusterPolice(g, b.nom, 46, 176, 600);
      g.fillText(b.nom, cx, y0 + 128);
    }
  });
}

// ================================================================ creer
export async function creer(ctx) {
  const basse = ctx.qualite === 'basse';
  const reduit = !!ctx.reduit;
  const tactile = !!ctx.tactile;
  const groupe = new THREE.Group();
  groupe.name = 'chapitre-code';
  const jetables = [];                       // géométries, matériaux et textures propres (libérés dans dispose)
  const garder = (x) => { jetables.push(x); return x; };
  const retraits = [];                       // fonctions de retrait renvoyées par ctx.interactif
  const ceder = () => (estFn(ctx.ceder) ? ctx.ceder() : Promise.resolve());
  let detruit = false;

  const accentCode = accentDe('code', ACCENT);
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _c = new THREE.Vector3();

  // ============================================================ 0. ambiance, matériaux, ombres
  // decalageCadre est réécrit à chaque image (côté du texte de la station la plus proche)
  // OMEGA (sombre) : ciel blanc, sol en reflet blurple (les dessous des objets bleuissent au lieu de griser),
  // lune un peu plus forte pour modeler les cartes sombres ; reflet d'or jaune vif à la pointe du Trait.
  const ambiance = ambianceStudio('code', {
    brouillard: { couleur: FOND_CODE, densite: 0.006 },
    hemi: { ciel: '#FFFFFF', sol: FOND_CODE, intensite: 1.4 },
    lune: { couleur: '#FFFFFF', intensite: 1.6, direction: [-0.3, 0.9, 0.3] },
    or: [
      { position: null, suitTrait: true, couleur: JAUNE, intensite: 2.6, distance: 5 },
      { position: null, suitTrait: true, couleur: BLEU_CLAIR, intensite: 0, distance: SPILL.distance },
    ],
    couleurTrait: JAUNE,                     // curseur et pointe du rail : jaune du Trait (charte sombre)
    parallaxe: 0.5,
    decalageCadre: DECALAGE,
    // éclair d'arrivée : cœur blanc et halo bleu clair (un cœur blurple disparaîtrait dans le fond)
    eclairs: { couleurCoeur: '#FFFFFF', couleurHalo: BLEU_CLAIR, brouillardFlash: null },
  });
  ambiance.decalageCadre = DECALAGE;

  const mats = creerMateriaux(ctx);
  // OMEGA (sombre) : matériaux sombres façon Discord = des accent(hex) du kit (même programme MeshStandard)
  const matCarteSombre = mats.accent(DISCORD.cadre);      // corps des fenêtres, bord de l'emplacement
  const matDalle = mats.accent(DISCORD.fonce);            // dalles des panneaux de code
  const matJaune = mats.accent(JAUNE);                    // tuiles « en plus » (verso), à la place du bleu
  const matRouge = mats.accent(MINI_PORTAIL.couleur);
  // palette passée à creerEmplacement : son bord de carte (materiaux.blanc) devient sombre comme la fenêtre
  const matsEmplacement = Object.assign({}, mats, { blanc: matCarteSombre });
  const ombres = creerOmbres(ctx, { max: 48, teinte: TEINTE_OMBRE, fond: FOND_CODE });
  groupe.add(ombres.mesh);

  await chargerPolice();

  // matériaux partagés du chapitre
  // OMEGA (sombre) : traits de cote et icosaèdre en BLANC sur le blurple
  const matLigne = garder(new THREE.LineBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.9 }));
  const texOmbre = garder(textureOmbreCarte(ctx, basse));
  // OMEGA (sombre) : ombre de carte plus dense (0,16 → 0,30) pour décoller les cartes sombres du blurple
  const matOmbreCarte = garder(new THREE.MeshBasicMaterial({
    map: texOmbre, transparent: true, opacity: 0.30, depthWrite: false, fog: true,
  }));
  const geoQuad = garder(new THREE.PlaneGeometry(1, 1));
  // ombre de carte attachée à un objet mobile : décalée (+0,12, −0,22, −0,25), échelle 1,08 (§4.4)
  function ombreCarte(parent, largeur, hauteur) {
    const m = new THREE.Mesh(geoQuad, matOmbreCarte);
    m.name = 'code-ombre-carte';
    m.position.set(0.12, -0.22, -0.25);
    m.scale.set((largeur * 1.08) / OMBRE_FX, (hauteur * 1.08) / OMBRE_FY, 1);
    m.raycast = rien;
    parent.add(m);
    return m;
  }

  // ============================================================ 1. feuilles de plan (§4.2) : aucun sol
  const matsGrille = [];                     // temps partagé des impulsions (OMEGA 17/12)
  for (const f of FEUILLES) {
    const m = new THREE.Mesh(
      garder(new THREE.PlaneGeometry(f.largeur, f.hauteur)),
      garder(materiauGrille({ cellule: f.cellule, majeur: f.majeur, alpha: f.alpha })),
    );
    m.name = 'code-feuille-' + f.nom;
    m.position.fromArray(f.centre);
    m.rotation.y = f.ry;
    matsGrille.push(m.material);
    m.renderOrder = -2;                      // dessinées avant les autres objets transparents
    m.raycast = rien;
    groupe.add(m);
  }
  const matVelin = garder(materiauGrille({ cellule: VELIN.cellule, majeur: VELIN.majeur, alpha: VELIN.alpha, carte: 1 }));
  matsGrille.push(matVelin);
  const geoVelin = garder(new THREE.PlaneGeometry(VELIN.largeur, VELIN.hauteur));

  // ============================================================ 2. ligne d'or : la piste de circuit (§4.3)
  const trait = creerTrait(ctx, {
    points: POINTS_TRAIT.map((v) => v.slice()),
    anguleux: true, eclair: null, rayon: [0.06, 0.15], rayonMinPx: 1.6,
    etat: 'etincelant', etincelles: true, graine: 7,       // OMEGA (sombre) : jaune étincelant (charte)
  });
  trait.mesh.name = 'code-trait';
  const courbeRythme = (table) => pchip(table.map((k) => k[0]), table.map((k) => (k[1] == null ? trait.longueur : k[1])));
  const sRythme = courbeRythme(RYTHME_TRAIT), sRythmePortrait = courbeRythme(RYTHME_TRAIT_PORTRAIT);
  const uRythme = (p, portrait) => clamp((portrait ? sRythmePortrait : sRythme)(p) / trait.longueur, 0, 1);
  trait.setProgression(0);
  if (estFn(trait.setEclat)) trait.setEclat(0);   // éclat de pointe : seulement après une frappe (§3.6)
  groupe.add(trait.mesh);

  // pastilles de soudure (or) : un seul InstancedMesh, sans instanceColor
  const pastilles = new THREE.InstancedMesh(
    garder(new THREE.CylinderGeometry(PASTILLE.rayon, PASTILLE.rayon, PASTILLE.hauteur, basse ? 16 : 24)),
    mats.or, PASTILLES.length,
  );
  pastilles.name = 'code-pastilles';
  PASTILLES.forEach(([x, z], i) => { _m.makeTranslation(x, PASTILLE.y, z); pastilles.setMatrixAt(i, _m); });
  pastilles.instanceMatrix.needsUpdate = true;
  pastilles.computeBoundingSphere();
  pastilles.raycast = rien;
  groupe.add(pastilles);
  await ceder();

  // ============================================================ 3. panneaux de code (§4.4)
  const extraits = extraitsDe(ctx.contenu);
  const rng = estFn(ctx.aleatoire) ? ctx.aleatoire(41) : Math.random;
  const panneaux = [];
  const dalles = [];
  for (let i = 0; i < PANNEAUX.length; i++) {
    const def = PANNEAUX[i];
    const ex = extraits[i];
    const gP = new THREE.Group();
    gP.name = 'code-panneau-' + def.fichier;
    gP.position.fromArray(def.centre);
    gP.rotation.order = 'YXZ';
    gP.rotation.set(def.rotation[0], def.rotation[1], 0);
    // dalle sombre (#1E1F22, thème Discord)
    const dalle = new THREE.Mesh(garder(new THREE.BoxGeometry(def.largeur, def.hauteur, EPAISSEUR_DALLE)), matDalle);
    dalle.name = 'code-dalle-' + i;
    dalle.userData.panneau = i;
    gP.add(dalle);
    dalles.push(dalle);
    // plan de contenu (code coloré)
    const tl = creerToile(basse ? 512 : 1024, basse ? 320 : 640, (640 * def.largeur) / def.hauteur, 640);
    const mesure = dessinerPanneau(tl.g, tl.W, tl.H, def.hauteur, ex);
    const contenu = new THREE.Mesh(
      garder(new THREE.PlaneGeometry(def.largeur, def.hauteur)),
      garder(creerMatFrappe(garder(texCanvas(tl.canvas, ctx)), mesure, { fond: DISCORD.fonce })),
    );
    contenu.name = 'code-contenu-' + i;
    contenu.position.z = Z_CONTENU[0];
    gP.add(contenu);
    // en-tête (couleur du langage, nom du fichier)
    const te = creerToile(basse ? 256 : 512, basse ? 32 : 64, (64 * def.largeur) / H_ENTETE, 64);
    dessinerEntete(te.g, te.W, te.H, ex);
    const entete = new THREE.Mesh(
      garder(new THREE.PlaneGeometry(def.largeur, H_ENTETE)),
      garder(new THREE.MeshBasicMaterial({ map: garder(texCanvas(te.canvas, ctx)), transparent: true, fog: true })),
    );
    entete.name = 'code-entete-' + i;
    entete.position.set(0, def.hauteur / 2 - H_ENTETE / 2, Z_ENTETE[0]);
    gP.add(entete);
    ombreCarte(gP, def.largeur, def.hauteur);
    groupe.add(gP);
    panneaux.push({
      groupe: gP, contenu, entete, y0: def.centre[1], periode: def.periode,
      phase: rng() * DEUX_PI, eclate: { x: 0, v: 0 },
      frappe: creerFrappe(contenu.material, mesure, { vitesse: 40, repos: 6 + i * 2.5, depart: i * 1.4 }),
    });
    if (reduit) panneaux[i].frappe.finir();
    await ceder();
  }

  // ============================================================ 3 bis. terminal et signes flottants (OMEGA 17/12)
  const gT = new THREE.Group();
  gT.name = 'code-terminal';
  gT.rotation.order = 'YXZ';
  let frappeTerminal = null, lieuTerminal = -1;
  {
    const T = TERMINAL;
    const exT = { fichier: T.fichier, langage: T.langage, texte: T.lignes.join('\n') };
    const dalleT = new THREE.Mesh(garder(new THREE.BoxGeometry(T.largeur, T.hauteur, EPAISSEUR_DALLE)), matDalle);
    dalleT.name = 'code-terminal-dalle';
    gT.add(dalleT);
    const tl = creerToile(basse ? 512 : 1024, basse ? 300 : 600, (330 * T.largeur) / T.hauteur, 330);
    const mesure = dessinerPanneau(tl.g, tl.W, tl.H, T.hauteur, exT, T.entete);
    const ecran = new THREE.Mesh(garder(new THREE.PlaneGeometry(T.largeur, T.hauteur)),
      garder(creerMatFrappe(garder(texCanvas(tl.canvas, ctx)), mesure, { fond: DISCORD.fonce })));
    ecran.name = 'code-terminal-ecran';
    ecran.position.z = Z_CONTENU[0];
    gT.add(ecran);
    const te = creerToile(basse ? 256 : 512, basse ? 32 : 64, (64 * T.largeur) / T.entete, 64);
    dessinerEntete(te.g, te.W, te.H, exT);
    const entete = new THREE.Mesh(garder(new THREE.PlaneGeometry(T.largeur, T.entete)),
      garder(new THREE.MeshBasicMaterial({ map: garder(texCanvas(te.canvas, ctx)), transparent: true, fog: true })));
    entete.name = 'code-terminal-entete';
    entete.position.set(0, T.hauteur / 2 - T.entete / 2, Z_ENTETE[0]);
    gT.add(entete);
    ombreCarte(gT, T.largeur, T.hauteur);
    for (const o of gT.children) o.raycast = rien;
    groupe.add(gT);
    frappeTerminal = creerFrappe(ecran.material, mesure, { vitesse: 22, pause: 0.22, repos: 5, blocs: new Set(T.sorties), depart: 1.2 });
    if (reduit) frappeTerminal.finir();
  }
  function placerTerminal(i) {
    if (i === lieuTerminal) return;
    lieuTerminal = i;
    const l = TERMINAL.lieux[i];
    gT.position.fromArray(l.centre);
    gT.rotation.set(l.rotation[0], l.rotation[1], 0);
    if (!reduit) frappeTerminal.debut();
  }
  placerTerminal(0);

  // signes : partout le long du chemin, jamais sur la ligne de visée d'une fenêtre ni contre l'objectif
  const viseesFenetres = FENETRES.map((f, i) => {
    const o = new THREE.Vector3().fromArray(PLANS.find((k) => Math.abs(k.p - STATIONS[i + 1]) < 1e-6).position);
    const d = new THREE.Vector3().fromArray(f.centre).sub(o);
    const longueur = d.length();
    return { o, d: d.divideScalar(longueur), longueur };
  });
  const glyphes = creerGlyphes({
    nombre: basse ? GLYPHES.basse : GLYPHES.haute,
    hasard: estFn(ctx.aleatoire) ? ctx.aleatoire(97) : Math.random,
    hauteur: GLYPHES.hauteur, teintes: ['#FFFFFF', BLEU_CLAIR, JAUNE], basse,
    places(h) {
      const x = (h() - 0.5) * 34, y = h() * GLYPHES.hauteur[1], z = 17 - h() * 88;
      if (Math.abs(x) < 3.2) return null;
      for (const v of viseesFenetres) {
        _p.set(x, 3.2, z).sub(v.o);
        const s = _p.dot(v.d);
        if (s > -1 && s < v.longueur + 0.8 && _p.addScaledVector(v.d, -s).length() < 1.2 + 3.4 * (s / v.longueur)) return null;
      }
      return [x, y, z];
    },
  });
  groupe.add(glyphes.mesh);
  await ceder();

  // ============================================================ 4. fenêtres de projet (§4.5)
  // Les projets « monde: 'code' » de contenu.projets, dans l'ordre, 3 au plus : seule leur image est lue
  // (jamais de capture inventée) ; le chrome, la barre et la cote viennent du tableau du §4.5.
  const projetsCode = (ctx.contenu && Array.isArray(ctx.contenu.projets) ? ctx.contenu.projets : [])
    .filter((pr) => pr && typeof pr === 'object' && pr.monde === 'code')
    .slice(0, 3);
  const fenetres = [];
  const quadsOmbres = [], quadsCotes = [], segCotes = [];
  let icosaedre = null;
  let tuiles = null, tuilesBlanches = null, tuilesBleues = null;
  const largeurCote = COTE.hauteurQuad * (1024 / (256 / RANGEES_COTES));

  for (let i = 0; i < FENETRES.length; i++) {
    const f = FENETRES[i];
    const projet = projetsCode[i] || null;
    const image = projet && typeof projet.image === 'string' ? projet.image.trim() : '';
    const normale = new THREE.Vector3(Math.sin(f.ry), 0, Math.cos(f.ry));
    const gF = new THREE.Group();
    gF.name = 'code-fenetre-' + f.k;
    gF.position.fromArray(f.centre);
    gF.rotation.y = f.ry;
    groupe.add(gF);
    const mF = new THREE.Matrix4().compose(gF.position.clone(), new THREE.Quaternion().setFromAxisAngle(AXE_Y, f.ry), UN);

    // corps : carte sombre (#2B2D31, thème Discord)
    const corps = new THREE.Mesh(garder(new THREE.BoxGeometry(f.largeur, f.hauteur, EPAISSEUR_FENETRE)), matCarteSombre);
    corps.name = 'code-fenetre-corps-' + f.k;
    gF.add(corps);

    // emplacement vide « Capture à venir » (kit studio) ; repli : dessiné dans la face
    // OMEGA (sombre) : fond #313338, tireté bleu clair, bord de carte sombre (matsEmplacement.blanc)
    const slot = emplacementDe(f);
    let emp = null;
    try {
      emp = creerEmplacement(ctx, {
        largeur: slot.l, hauteur: slot.h, texte: 'Capture à venir', accent: BLEU_CLAIR, fond: FOND_EMPLACEMENT,
        materiaux: matsEmplacement,
      });
      if (!emp || !emp.groupe || !emp.groupe.isObject3D) throw new Error('emplacement invalide');
      emp.groupe.position.set(slot.x, slot.y, EPAISSEUR_FENETRE / 2 + 0.006);
      gF.add(emp.groupe);
      if (image && estFn(emp.setImage)) {
        Promise.resolve(emp.setImage(image)).catch((err) => console.warn('[code] capture introuvable : emplacement conservé.', err));
      }
    } catch (err) {
      console.warn('[code] creerEmplacement indisponible : emplacement dessiné dans la face.', err);
      if (emp && estFn(emp.dispose)) { try { emp.dispose(); } catch (e) { /* rien */ } }
      emp = null;
    }

    // face : chrome (navigateur, jeu, appli) et fond de l'emplacement
    const tl = creerToile(basse ? 512 : 1024, basse ? 320 : 640, (640 * f.largeur) / f.hauteur, 640);
    const rectSlot = dessinerFenetre(tl.g, tl.W, tl.H, f, slot, !emp);
    const texFace = garder(texCanvas(tl.canvas, ctx));
    const face = new THREE.Mesh(
      garder(new THREE.PlaneGeometry(f.largeur, f.hauteur)),
      garder(new THREE.MeshBasicMaterial({ map: texFace, transparent: true, fog: true })),   // voir le contenu des panneaux
    );
    face.name = 'code-fenetre-face-' + f.k;
    face.position.z = EPAISSEUR_FENETRE / 2 + 0.001;
    gF.add(face);
    // OMEGA (17/12) : écran de code par-dessus la capture ; il s'écrit à l'approche puis se balaie (voir update)
    let revele = null;
    if (image && CODES_PROJETS[i] && !reduit) {
      const lR = slot.l + 0.06, hR = slot.h + 0.06;
      const tr = creerToile(basse ? 512 : 1024, basse ? 288 : 576, (576 * lR) / hR, 576);
      const mesure = dessinerPanneau(tr.g, tr.W, tr.H, hR, { langage: 'js', texte: CODES_PROJETS[i] }, 0);
      const voile = new THREE.Mesh(garder(new THREE.PlaneGeometry(lR, hR)),
        garder(creerMatFrappe(garder(texCanvas(tr.canvas, ctx)), mesure, { fond: DISCORD.fonce })));
      voile.name = 'code-voile-' + f.k;
      voile.position.set(slot.x, slot.y, EPAISSEUR_FENETRE / 2 + 0.09);
      voile.raycast = rien;
      gF.add(voile);
      revele = { voile, frappe: creerFrappe(voile.material, mesure, { vitesse: BALAYAGE.vitesse, pause: 0.02, repos: 0 }), balai: 0, ecrit: false };
      revele.frappe.debut();
    }
    // repli sans emplacement : la capture (si elle existe) est posée dans la face, en remplissage
    if (!emp && image && ctx.charger && estFn(ctx.charger.image)) {
      ctx.charger.image(image).then((img) => {
        if (detruit) return;
        const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
        if (!(iw > 0 && ih > 0)) return;
        const k = Math.max(rectSlot.sw / iw, rectSlot.sh / ih);
        const dw = iw * k, dh = ih * k;
        tl.g.save();
        tl.g.beginPath();
        tl.g.rect(rectSlot.sx, rectSlot.sy, rectSlot.sw, rectSlot.sh);
        tl.g.clip();
        tl.g.drawImage(img, rectSlot.sx + (rectSlot.sw - dw) / 2, rectSlot.sy + (rectSlot.sh - dh) / 2, dw, dh);
        tl.g.restore();
        texFace.needsUpdate = true;
      }).catch((err) => console.warn('[code] capture introuvable : emplacement conservé.', err));
    }

    // ombre de carte (fusionnée plus bas) et ombre douce au sol (teinte bleu de plan)
    quadsOmbres.push({
      matrice: mF.clone().multiply(new THREE.Matrix4().makeTranslation(0.12, -0.22, -0.25)),
      largeur: (f.largeur * 1.08) / OMBRE_FX, hauteur: (f.hauteur * 1.08) / OMBRE_FY,
    });
    ombres.ajouter({
      x: f.centre[0], z: f.centre[2], h: Math.max(0, f.centre[1] - f.hauteur / 2),
      rx: OMBRE_FENETRE.rx, rz: OMBRE_FENETRE.rz, k: OMBRE_FENETRE.k,
    });

    // carte de vélin, 1,2 m derrière la fenêtre le long de sa normale, même rotation
    const velin = new THREE.Mesh(geoVelin, matVelin);
    velin.name = 'code-velin-' + f.k;
    velin.position.set(f.centre[0] - normale.x * VELIN.recul, f.centre[1], f.centre[2] - normale.z * VELIN.recul);
    velin.rotation.y = f.ry;
    velin.renderOrder = -1;
    velin.raycast = rien;
    groupe.add(velin);

    // ligne de cote sous la fenêtre : rappels, ligne, tics à 45° ; libellé mono (atlas partagé)
    {
      const w2 = f.largeur / 2, h2 = f.hauteur / 2, yL = -h2 - COTE.ecart, t = COTE.tic;
      const segments = [
        [-w2, yL, w2, yL],
        [-w2, -h2 - COTE.rappel, -w2, yL - COTE.depasse],
        [w2, -h2 - COTE.rappel, w2, yL - COTE.depasse],
        [-w2 - t, yL - t, -w2 + t, yL + t],
        [w2 - t, yL - t, w2 + t, yL + t],
      ];
      for (const [x0, y0, x1, y1] of segments) {
        segCotes.push(new THREE.Vector3(x0, y0, 0).applyMatrix4(mF), new THREE.Vector3(x1, y1, 0).applyMatrix4(mF));
      }
      const e = 1 / 256;
      const v1 = 1 - i / RANGEES_COTES - e, v0 = 1 - (i + 1) / RANGEES_COTES + e;
      quadsCotes.push({
        matrice: mF.clone().multiply(new THREE.Matrix4().makeTranslation(0, yL - COTE.texte, 0)),
        largeur: largeurCote, hauteur: COTE.hauteurQuad, uv: [0, v0, 1, v1],
      });
    }

    // en plus : icosaèdre filaire (SAE 105), plaques de tuiles et mini-portail (SAE 202)
    if (f.extra === 'icosaedre') {
      const ico = new THREE.IcosahedronGeometry(ICOSAEDRE.rayon, basse ? 0 : 1);
      const aretes = garder(new THREE.EdgesGeometry(ico));
      ico.dispose();
      icosaedre = new THREE.LineSegments(aretes, matLigne);
      icosaedre.name = 'code-icosaedre';
      icosaedre.position.set(f.largeur / 2 + 0.1, f.hauteur / 2 + 0.1, 0.3);
      icosaedre.raycast = rien;              // ne grossit pas la zone cliquable de la fenêtre
      gF.add(icosaedre);
    } else if (f.extra === 'tuiles') {
      const geoT = garder(new THREE.BoxGeometry(TUILES.taille, TUILES.epaisseur, TUILES.taille));
      const n = TUILES.nx * TUILES.nz;       // n par plaque, moitié blanches, moitié « bleues »
      // OMEGA (sombre) : des tuiles bleues disparaîtraient dans le blurple ; le damier passe blanc / jaune
      // (le nom tuilesBleues est gardé pour ne pas toucher à l'animation)
      tuilesBlanches = new THREE.InstancedMesh(geoT, mats.blanc, n);
      tuilesBleues = new THREE.InstancedMesh(geoT, matJaune, n);
      tuilesBlanches.name = 'code-tuiles-blanches';
      tuilesBleues.name = 'code-tuiles-bleues';
      tuiles = [];
      let ib = 0, iu = 0;
      for (let plaque = 0; plaque < TUILES.ys.length; plaque++) {
        for (let a = 0; a < TUILES.nx; a++) {
          for (let b = 0; b < TUILES.nz; b++) {
            // damier inversé d'une plaque à l'autre : recto / verso
            const blanc = ((a + b) % 2 === 0) === (plaque === 0);
            const mesh = blanc ? tuilesBlanches : tuilesBleues;
            const index = blanc ? ib++ : iu++;
            const x = TUILES.centre[0] + (a - (TUILES.nx - 1) / 2) * TUILES.pas;
            const z = TUILES.centre[1] + (b - (TUILES.nz - 1) / 2) * TUILES.pas;
            tuiles.push({ mesh, index, x, y0: TUILES.ys[plaque], z, plaque });
            _m.makeTranslation(x, TUILES.ys[plaque], z);
            mesh.setMatrixAt(index, _m);
          }
        }
      }
      for (const m of [tuilesBlanches, tuilesBleues]) {
        m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        m.instanceMatrix.needsUpdate = true;
        m.frustumCulled = false;
        m.raycast = rien;
        groupe.add(m);
      }
      // mini-portail rouge (cadre 0,30 × 0,42) entre les deux niveaux, devant les plaques
      const forme = new THREE.Shape();
      const L2 = MINI_PORTAIL.largeur / 2, H2 = MINI_PORTAIL.hauteur / 2, bb = MINI_PORTAIL.barre;
      forme.moveTo(-L2, -H2); forme.lineTo(L2, -H2); forme.lineTo(L2, H2); forme.lineTo(-L2, H2); forme.closePath();
      const trou = new THREE.Path();
      trou.moveTo(-L2 + bb, -H2 + bb); trou.lineTo(-L2 + bb, H2 - bb); trou.lineTo(L2 - bb, H2 - bb); trou.lineTo(L2 - bb, -H2 + bb); trou.closePath();
      forme.holes.push(trou);
      const geoP = garder(new THREE.ExtrudeGeometry(forme, { depth: bb, bevelEnabled: false, curveSegments: 1 }));
      geoP.translate(0, 0, -bb / 2);
      const miniPortail = new THREE.Mesh(geoP, matRouge);
      miniPortail.name = 'code-mini-portail';
      miniPortail.position.fromArray(MINI_PORTAIL.position);
      miniPortail.raycast = rien;
      groupe.add(miniPortail);
      ombres.ajouter({ x: TUILES.centre[0], z: TUILES.centre[1], h: TUILES.ys[0], rx: 2.6, rz: 1.4, k: 0.14 });
    }

    // clic : la page défile jusqu'à la station de la fenêtre
    const k = f.k;
    const retirer = ctx.interactif(gF, {
      libelle: 'Voir le projet',
      clic: () => ctx.bus.dispatchEvent(new CustomEvent('aller', { detail: { chapitre: 'code', station: k } })),
    });
    if (estFn(retirer)) retraits.push(retirer);

    fenetres.push({ def: f, groupe: gF, emp, normale, revele });
    await ceder();
  }

  // ombres de carte des trois fenêtres (statiques) : un seul appel de dessin
  const ombresFenetres = new THREE.Mesh(garder(quadsFusionnes(quadsOmbres)), matOmbreCarte);
  ombresFenetres.name = 'code-ombres-fenetres';
  ombresFenetres.raycast = rien;
  groupe.add(ombresFenetres);
  // lignes de cote (une LineSegments) et libellés (un atlas 1024 × 256, un appel de dessin)
  const lignesCotes = new THREE.LineSegments(garder(new THREE.BufferGeometry().setFromPoints(segCotes)), matLigne);
  lignesCotes.name = 'code-lignes-cotes';
  lignesCotes.raycast = rien;
  groupe.add(lignesCotes);
  const tlCotes = creerToile(basse ? 512 : 1024, basse ? 128 : 256, 1024, 256);
  dessinerAtlasCotes(tlCotes.g, FENETRES.map((f) => f.cote));
  const matCotes = garder(new THREE.MeshBasicMaterial({
    map: garder(texCanvas(tlCotes.canvas, ctx)), transparent: true, depthWrite: false, fog: true,
  }));
  const libellesCotes = new THREE.Mesh(garder(quadsFusionnes(quadsCotes)), matCotes);
  libellesCotes.name = 'code-libelles-cotes';
  libellesCotes.raycast = rien;
  groupe.add(libellesCotes);
  await ceder();

  // ============================================================ 5. pyramide des outils (§4.6)
  // Cubes : un InstancedMesh (programme MeshStandard partagé). Décalcomanies : un seul maillage dont les
  // sommets suivent les blocs (un MeshBasic instancié coûterait un programme de plus).
  const cubes = new THREE.InstancedMesh(garder(new THREE.BoxGeometry(PYRAMIDE.arete, PYRAMIDE.arete, PYRAMIDE.arete)), mats.blanc, BLOCS.length);
  cubes.name = 'code-pyramide';
  cubes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  cubes.frustumCulled = false;
  cubes.raycast = rien;
  groupe.add(cubes);
  const tlO = creerToile(basse ? 512 : 1024, (basse ? 128 : 256) * RANGS_ATLAS, 1024, 256 * RANGS_ATLAS);
  dessinerAtlasOutils(tlO.g, basse ? 0.5 : 1);
  const matDecal = garder(new THREE.MeshBasicMaterial({
    map: garder(texCanvas(tlO.canvas, ctx)), transparent: true, depthWrite: false, fog: true,
  }));
  const geoDecal = garder(new THREE.BufferGeometry());
  const posDecal = new THREE.BufferAttribute(new Float32Array(BLOCS.length * 12), 3);
  posDecal.setUsage(THREE.DynamicDrawUsage);
  const uvDecal = new Float32Array(BLOCS.length * 8);
  const idxDecal = [];
  BLOCS.forEach((b, i) => {
    const col = i % 4, lig = Math.floor(i / 4);
    const eu = 2 / 1024, ev = 2 / (256 * RANGS_ATLAS);   // retrait anti-bavure entre cases (mipmaps)
    const u0 = col / 4 + eu, u1 = (col + 1) / 4 - eu;
    const v1 = 1 - lig / RANGS_ATLAS - ev, v0 = 1 - (lig + 1) / RANGS_ATLAS + ev;
    uvDecal.set([u0, v0, u1, v0, u0, v1, u1, v1], i * 8);
    const o = i * 4;
    idxDecal.push(o, o + 1, o + 3, o, o + 3, o + 2);
  });
  geoDecal.setAttribute('position', posDecal);
  geoDecal.setAttribute('uv', new THREE.BufferAttribute(uvDecal, 2));
  geoDecal.setIndex(idxDecal);
  const decals = new THREE.Mesh(geoDecal, matDecal);
  decals.name = 'code-decals';
  decals.frustumCulled = false;
  decals.raycast = rien;
  groupe.add(decals);
  const blocs = BLOCS.map((b) => ({
    x: b.x, y: b.y, z: PYRAMIDE.z, levee: { x: 0, v: 0 }, tour: { x: 0, v: 0 }, saut: 0, repos: true, epars: 0,
  }));
  const _qe = new THREE.Quaternion(), _axe = new THREE.Vector3(), _ech = new THREE.Vector3();
  const D2 = PYRAMIDE.decal / 2;
  const COINS_DECAL = [[-D2, -D2], [D2, -D2], [-D2, D2], [D2, D2]];
  function poserBloc(i) {
    const b = blocs[i];
    _p.set(b.x, b.y + b.levee.x, b.z);
    _q.setFromAxisAngle(AXE_Y, b.tour.x);
    if (b.epars > 0) {                       // OMEGA (17/12) : dispersé avant l'assemblage
      const k = b.epars, a = i * 2.4;
      _p.x += Math.cos(a) * 2.6 * k; _p.y += (1.4 + (i % 3) * 1.3) * k; _p.z += Math.sin(a) * 2.2 * k;
      _q.multiply(_qe.setFromAxisAngle(_axe.set(Math.sin(a), 0.7, Math.cos(a)).normalize(), k * (1.2 + (i % 3) * 0.7)));
    }
    _m.compose(_p, _q, b.epars > 0 ? _ech.setScalar(Math.max(1e-4, Math.min(1, (1 - b.epars) * 2.2))) : UN);
    cubes.setMatrixAt(i, _m);
    for (let c = 0; c < 4; c++) {
      _c.set(COINS_DECAL[c][0], COINS_DECAL[c][1], PYRAMIDE.zDecal).applyMatrix4(_m);
      posDecal.setXYZ(i * 4 + c, _c.x, _c.y, _c.z);
    }
  }
  for (let i = 0; i < blocs.length; i++) poserBloc(i);
  cubes.instanceMatrix.needsUpdate = true;
  posDecal.needsUpdate = true;
  geoDecal.computeBoundingSphere();
  ombres.ajouter({ x: 3.0, z: PYRAMIDE.z, h: 0, rx: 4.0, rz: 1.3, k: 0.22 });
  await ceder();

  // ============================================================ 6. seuil de sortie → Depth Blitz (§4.7)
  let portail = null;
  try {
    portail = creerPortail(ctx, { monde: 'depthblitz', position: [0, 3.45, Z_SORTIE], materiaux: mats, ombres });
    if (!portail || !portail.groupe || !portail.groupe.isObject3D) throw new Error('portail invalide');
    // origine du groupe = centre d'ouverture (posée par portail.js ; filet si elle ne l'est pas)
    if (portail.groupe.position.lengthSq() < 1e-8) portail.groupe.position.set(0, 3.45, Z_SORTIE);
    if (!portail.groupe.name) portail.groupe.name = 'code-seuil-depthblitz';
    groupe.add(portail.groupe);
  } catch (err) {
    console.error('[code] seuil de sortie impossible : la traversée garde son aplat de couleur.', err);
    if (portail && estFn(portail.dispose)) { try { portail.dispose(); } catch (e) { /* rien */ } }
    portail = null;
  }
  // l'accent de sortie est celui du champ du seuil (le masque de traversée doit avoir le même hex)
  const accentSortie = (portail && typeof portail.accent === 'string' && portail.accent) || accentDe('depthblitz', '#62C9F5');

  const ancreSortie = new THREE.Object3D();
  ancreSortie.name = 'code-ancre-sortie';
  ancreSortie.position.fromArray(ANCRE_SORTIE);
  groupe.add(ancreSortie);

  // ============================================================ 7. état et comportements
  let actif = false;
  let pAssemblage = -1;
  let allumage = 0, attenteAllumage = false, enAllumage = false;
  let eclat = 0;
  let spill = 0, fenetreSpill = -1;
  let pressePrec = true;
  let ecoute = false, ancrePosee = false;
  const raycaster = new THREE.Raycaster();
  const touches = [];
  const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _pt = new THREE.Vector3();
  const _inv = new THREE.Matrix4(), _ray = new THREE.Ray(), _box = new THREE.Box3();
  const _taille = new THREE.Vector3(PYRAMIDE.arete, PYRAMIDE.arete, PYRAMIDE.arete);

  function surEclair() {
    if (!actif) return;
    eclat = 1;
    if (estFn(trait.setEclat)) trait.setEclat(1);
  }
  function ecouter() {
    if (ecoute || !ctx.bus || !estFn(ctx.bus.addEventListener)) return;
    ctx.bus.addEventListener('eclair', surEclair);
    ecoute = true;
  }
  function taire() {
    if (!ecoute) return;
    try { ctx.bus.removeEventListener('eclair', surEclair); } catch (e) { /* rien */ }
    ecoute = false;
  }
  function poserAncre() {
    if (ancrePosee || !ctx.ui || !estFn(ctx.ui.ancre)) return;
    ctx.ui.ancre('code-sortie', ancreSortie);
    ancrePosee = true;
  }
  function retirerAncre() {
    if (!ancrePosee) return;
    if (ctx.ui && estFn(ctx.ui.retirerAncre)) ctx.ui.retirerAncre('code-sortie');
    ancrePosee = false;
  }

  // Bloc visé par un rayon monde (test rayon / boîte dans le repère du chapitre) ; −1 si aucun
  function blocVise(rayon) {
    groupe.updateWorldMatrix(true, false);
    _inv.copy(groupe.matrixWorld).invert();
    _ray.copy(rayon).applyMatrix4(_inv);
    let meilleur = -1, dMin = Infinity;
    for (let i = 0; i < blocs.length; i++) {
      const b = blocs[i];
      _c.set(b.x, b.y + b.levee.x, b.z);
      _box.setFromCenterAndSize(_c, _taille);
      if (_ray.intersectBox(_box, _pt)) {
        const d = _pt.distanceToSquared(_ray.origin);
        if (d < dMin) { dMin = d; meilleur = i; }
      }
    }
    return meilleur;
  }

  function remettreAuRepos() {
    for (const pn of panneaux) {
      pn.eclate.x = 0; pn.eclate.v = 0;
      pn.contenu.position.z = Z_CONTENU[0];
      pn.entete.position.z = Z_ENTETE[0];
    }
    for (let i = 0; i < blocs.length; i++) {
      const b = blocs[i];
      b.levee.x = b.levee.v = b.tour.x = b.tour.v = 0;
      b.saut = 0;
      b.repos = true;
      poserBloc(i);
    }
    cubes.instanceMatrix.needsUpdate = true;
    posDecal.needsUpdate = true;
  }

  // ============================================================ update
  // OMEGA (18/12) : l'avatar de Paul, une animation par monde (place donnée à l'écran, à la station)
  const avatarMonde = avatarDuMonde(ctx, groupe, {
    suite: ['assis_code'], fige: 4, plans: PLANS, plansPortrait: PLANS_PORTRAIT, station: STATIONS[0], decalage: 0, visible: [-1, STATIONS[0] + 0.032],
    rideau: { fond: '#1D2490', halo: '#8C97FF' }, bureau: { gauche: 0.035, pieds: 0.955, haut: 1.06, large: 0.36, dist: 6, lacet: 0.16 }, telephone: { cx: 0.62, pieds: 0.875, haut: 0.62, large: 0.95, dist: 6, lacet: 0.1 },
  });

  function update(etat) {
    if (!etat) return;
    const dt = clamp(Number(etat.dt) || 0, 0, 0.05);
    const t = Number(etat.t) || 0;
    const p = clamp(Number(etat.p) || 0, 0, 1);
    const masque = Number.isFinite(+etat.masque) ? +etat.masque : 0;
    const souris = etat.souris || null;
    const presse = !!(souris && souris.presse);
    const frontAppui = presse && !pressePrec;
    pressePrec = presse;
    const kProche = stationProche(p);
    // OMEGA (test navigateur) : à la station k4, le seuil de sortie est en haut à gauche et sa légende
    // « Suivant · 02 Depth Blitz » tombait sur le titre « Outils ». La légende n'apparaît qu'une fois la
    // caméra recentrée sur le seuil (p ≥ 0,86).
    if (actif && p >= 0.86) poserAncre(); else retirerAncre();

    // 1. côté du texte → décalage de cadre (relu par le moteur, amorti λ 6)
    ambiance.decalageCadre = p < 0.25 || p > 0.88 ? 0 : (COTES[kProche] === 'gauche' ? DECALAGE : -DECALAGE);

    // 2. ligne : allumage 0,6 s dès que le masque passe sous 0,6 après activer(+1), puis le défilement
    if (attenteAllumage && masque < 0.6) { attenteAllumage = false; enAllumage = true; }
    if (enAllumage) {
      allumage = Math.min(1, allumage + dt / DUREE_ALLUMAGE);
      if (allumage >= 1) enAllumage = false;
    }
    // l'allumage fait pousser la ligne jusqu'à sa valeur du moment (même arrivé au-delà de p 0,10 : jamais de saut)
    const portrait = !!(etat.camera && etat.camera.aspect < 1);
    const rythme = p > RYTHME_TRAIT[0][0] ? uRythme(p, portrait) : 0;
    trait.setProgression(Math.max(PART_ALLUMAGE, rythme) * easeOutCubic(allumage));
    if (eclat > 0) {
      eclat = Math.max(0, eclat - dt / DUREE_ECLAT);
      if (estFn(trait.setEclat)) trait.setEclat(eclat);
    }
    trait.update(t, dt);
    avatarMonde.update(p, dt);

    // 3. lumières : or[0] suit la pointe ; or[1] = lumière bleue sur la fenêtre de la station active
    const rig = ctx.rig;
    if (rig && Array.isArray(rig.or)) {
      if (rig.or[0]) ctx.versMonde(trait.pointe(_v), rig.or[0].position);
      const L = rig.or[1];
      if (L) {
        let cible = 0;
        if (kProche >= 1 && kProche <= fenetres.length && Math.abs(p - STATIONS[kProche]) < SPILL.fenetre) {
          fenetreSpill = kProche - 1;
          cible = SPILL.intensite;
        }
        spill = damp(spill, cible, SPILL.lambda, dt);
        if (fenetreSpill >= 0) {
          const fe = fenetres[fenetreSpill];
          const c = fe.def.centre;
          _w.set(c[0] + fe.normale.x * SPILL.devant, c[1] + SPILL.dessus, c[2] + fe.normale.z * SPILL.devant);
          ctx.versMonde(_w, L.position);
        }
        L.intensity = spill < 1e-3 ? 0 : spill;
      }
    }

    // 4. panneaux : flottement, vue éclatée au survol (bureau, haute, mouvement non réduit)
    // (THREE.Ray n'a pas d'indicateur isRay : on vérifie ses deux vecteurs)
    const rayonOk = !!(souris && souris.rayon && souris.rayon.origin && souris.rayon.direction);
    const survolPermis = rayonOk && !tactile && masque < 0.5;
    let panneauSurvole = -1;
    if (survolPermis && !basse && !reduit) {
      raycaster.ray.copy(souris.rayon);
      touches.length = 0;
      raycaster.intersectObjects(dalles, false, touches);
      if (touches.length) panneauSurvole = touches[0].object.userData.panneau;
    }
    for (let i = 0; i < panneaux.length; i++) {
      const pn = panneaux[i];
      pn.groupe.position.y = pn.y0 + (reduit ? 0 : Math.sin((t * DEUX_PI) / pn.periode + pn.phase) * AMPLITUDE_BOB);
      const cible = i === panneauSurvole ? 1 : 0;
      if (cible || Math.abs(pn.eclate.x) > 1e-4 || Math.abs(pn.eclate.v) > 1e-4) {
        ressort(pn.eclate, cible, 60, ZETA_PANNEAU, dt);
        pn.contenu.position.z = lerp(Z_CONTENU[0], Z_CONTENU[1], pn.eclate.x);
        pn.entete.position.z = lerp(Z_ENTETE[0], Z_ENTETE[1], pn.eclate.x);
      }
    }

    // 4 bis. code vivant (OMEGA 17/12) : rien n'est calculé pour ce qui est hors de vue
    if (!reduit) {
      for (const m of matsGrille) m.uniforms.uTemps.value = t % 4096;
      glyphes.update(t % 4096);
      if (p < 0.3) for (const pn of panneaux) pn.frappe.avancer(dt, t);
      if (p < 0.3) placerTerminal(0); else if (p > 0.6) placerTerminal(1);
      if (p < 0.3 || p > 0.6) frappeTerminal.avancer(dt, t);
      gT.visible = p < 0.3 || (p > 0.6 && p < 0.9);
      if (p > 0.6) gT.position.y = TERMINAL.lieux[1].centre[1] - Math.max(0, p - 0.82) * 80;   // il descend avant le seuil
      for (let i = 0; i < fenetres.length; i++) {
        const r = fenetres[i].revele;
        if (!r) continue;
        const d = Math.abs(p - STATIONS[i + 1]);
        if (d > BALAYAGE.oubli) {
          if (r.balai > 0 || r.ecrit) { r.balai = 0; r.ecrit = false; r.voile.visible = true; r.frappe.debut(); r.voile.material.uniforms.uBalai.value = -1; }
          continue;
        }
        if (d < BALAYAGE.frappe && !r.ecrit) { r.frappe.avancer(dt, t); r.ecrit = r.frappe.fini; }
        if (r.balai < 1 && d < BALAYAGE.depart && r.frappe.part > 0.75) {
          r.balai = Math.min(1, r.balai + dt / BALAYAGE.duree);
          r.voile.material.uniforms.uBalai.value = easeOutCubic(r.balai) * 1.02;
          if (r.balai >= 1) r.voile.visible = false;
        }
      }
      // pyramide : les cubes s'assemblent au fil du défilement
      if (p !== pAssemblage) {
        pAssemblage = p;
        let change = false;
        for (let i = 0; i < blocs.length; i++) {
          const x = clamp((p - ASSEMBLAGE.debut - i * ASSEMBLAGE.decalage) / (ASSEMBLAGE.fin - ASSEMBLAGE.debut - blocs.length * ASSEMBLAGE.decalage), 0, 1);
          const e = 1 - easeOutCubic(x);
          if (e !== blocs[i].epars) { blocs[i].epars = e; poserBloc(i); change = true; }
        }
        if (change) { cubes.instanceMatrix.needsUpdate = true; posDecal.needsUpdate = true; }
      }
    }

    // 5. fenêtres : icosaèdre qui tourne, plaques de tuiles en contre-phase
    if (icosaedre) icosaedre.rotation.y += ICOSAEDRE.vitesse * dt;
    if (tuiles && !reduit) {
      const s = Math.sin((t * DEUX_PI) / TUILES.periode) * TUILES.amplitude;
      for (const tu of tuiles) {
        _m.makeTranslation(tu.x, tu.y0 + (tu.plaque === 0 ? s : -s), tu.z);
        tu.mesh.setMatrixAt(tu.index, _m);
      }
      tuilesBlanches.instanceMatrix.needsUpdate = true;
      tuilesBleues.instanceMatrix.needsUpdate = true;
    }

    // 6. pyramide : survol (levée 0,25 m + quart de tour de 15°) ; tactile : un appui fait sauter le bloc
    let blocSurvole = -1;
    if (rayonOk && !reduit && masque < 0.5) {
      if (!tactile) blocSurvole = blocVise(souris.rayon);
      else if (frontAppui) {
        const iB = blocVise(souris.rayon);
        if (iB >= 0) blocs[iB].saut = PYRAMIDE.saut;
      }
    }
    let sale = false;
    for (let i = 0; i < blocs.length; i++) {
      const b = blocs[i];
      if (b.saut > 0) b.saut = Math.max(0, b.saut - dt);
      const survole = i === blocSurvole;
      const cL = survole || b.saut > 0 ? PYRAMIDE.levee : 0;
      const cT = survole ? PYRAMIDE.rotation : 0;
      const bouge = cL !== 0 || cT !== 0
        || Math.abs(b.levee.x) > 1e-4 || Math.abs(b.levee.v) > 1e-3 || Math.abs(b.tour.x) > 1e-4 || Math.abs(b.tour.v) > 1e-3;
      if (!bouge) {
        if (!b.repos) {
          b.levee.x = b.levee.v = b.tour.x = b.tour.v = 0;
          b.repos = true;
          poserBloc(i);
          sale = true;
        }
        continue;
      }
      b.repos = false;
      ressort(b.levee, cL, 60, ZETA_BLOC, dt);
      ressort(b.tour, cT, 60, ZETA_BLOC, dt);
      poserBloc(i);
      sale = true;
    }
    if (sale) {
      cubes.instanceMatrix.needsUpdate = true;
      posDecal.needsUpdate = true;
    }

    // 7. seuil de sortie (proximité : champ plat en accent de près) ; ombres douces en dernier
    if (portail && estFn(portail.update)) portail.update(etat);
    if (estFn(ombres.update)) ombres.update();
  }

  // ============================================================ activer / desactiver
  function activer(sens) {
    actif = true;
    const enAvant = !(Number(sens) < 0);
    eclat = 0;
    if (estFn(trait.setEclat)) trait.setEclat(0);
    if (!enAvant || reduit) {
      // retour par l'arrière, ou mouvement réduit : allumage acquis d'emblée
      allumage = 1;
      attenteAllumage = false;
      enAllumage = false;
    } else {
      allumage = 0;
      attenteAllumage = true;
      enAllumage = false;
      trait.setProgression(0);
    }
    spill = 0;
    fenetreSpill = -1;
    // or[1] : appliquerAmbiance vient de passer (couleur, distance) ; on le remet à zéro par sûreté
    const L = ctx.rig && Array.isArray(ctx.rig.or) ? ctx.rig.or[1] : null;
    if (L) {
      L.color.set(BLEU_CLAIR);               // OMEGA (sombre) : même couleur que ambiance.or[1]
      L.distance = SPILL.distance;
      L.intensity = 0;
    }
    pAssemblage = -1;
    for (const f of fenetres) if (f.revele) { f.revele.balai = 0; f.revele.ecrit = false; f.revele.voile.visible = true; f.revele.voile.material.uniforms.uBalai.value = -1; f.revele.frappe.debut(); }
    pressePrec = true;                       // l'appui en cours (clic d'un saut) ne compte pas comme un tap
    ecouter();
    // la légende de sortie est posée par update() (p ≥ 0,86)
  }

  function desactiver() {
    actif = false;
    taire();
    retirerAncre();
    attenteAllumage = false;
    enAllumage = false;
    spill = 0;
    fenetreSpill = -1;
    // les lumières du rig appartiennent déjà au chapitre suivant (son activer passe avant) : on n'y touche pas
    remettreAuRepos();
  }

  // ============================================================ crochets lus par le moteur (local, §3.2)
  function debutTrait(out, d = 0) {
    const o = out && out.isVector3 ? out : new THREE.Vector3();
    return trait.pointA(trait.uDe(I_DEBUT) + (+d || 0), o);
  }
  function finTrait(out, d = 0) {
    const o = out && out.isVector3 ? out : new THREE.Vector3();
    return trait.pointA(trait.uDe(I_FIN) - (+d || 0), o);
  }
  function pointeTrait(out) {
    return trait.pointe(out && out.isVector3 ? out : new THREE.Vector3());
  }
  // pointe de la ligne une fois allumée, à la progression p (paysage) : le moteur cadre chaque station avant même le
  // premier passage (zone libre) ; même formule que update(), allumage terminé
  function pointeTraitA(p, out) {
    const rythme = p > RYTHME_TRAIT[0][0] ? uRythme(p, false) : 0;
    return trait.pointA(Math.max(PART_ALLUMAGE, rythme), out && out.isVector3 ? out : new THREE.Vector3());
  }
  function impactEclair(out) {
    return (out && out.isVector3 ? out : new THREE.Vector3()).fromArray(IMPACT);
  }

  // ============================================================ dispose
  function dispose() {
    avatarMonde.dispose();
    if (detruit) return;
    detruit = true;
    actif = false;
    taire();
    retirerAncre();
    for (const r of retraits) { try { r(); } catch (e) { /* rien */ } }
    retraits.length = 0;
    try { trait.dispose(); } catch (e) { /* rien */ }
    try { glyphes.dispose(); } catch (e) { /* rien */ }
    if (portail) { try { portail.dispose(); } catch (e) { /* rien */ } portail = null; }
    for (const f of fenetres) if (f.emp && estFn(f.emp.dispose)) { try { f.emp.dispose(); } catch (e) { /* rien */ } }
    try { ombres.dispose(); } catch (e) { /* rien */ }
    for (const m of [pastilles, cubes, tuilesBlanches, tuilesBleues]) if (m) { try { m.dispose(); } catch (e) { /* rien */ } }
    for (const x of jetables) { try { x.dispose(); } catch (e) { /* rien */ } }
    jetables.length = 0;
    for (const m of [matCarteSombre, matDalle, matJaune, matRouge]) if (m && estFn(m.dispose)) { try { m.dispose(); } catch (e) { /* rien */ } }
    try { mats.dispose(); } catch (e) { /* rien */ }
    if (groupe.parent) groupe.parent.remove(groupe);
    groupe.clear();
  }

  if (estFn(ombres.update)) ombres.update();

  // ============================================================ API du chapitre (§4.10)
  return {
    groupe,
    ambiance,
    plans: PLANS.map(copierPlan),
    plansPortrait: PLANS_PORTRAIT.map(copierPlan),
    update,
    activer,
    desactiver,
    dispose,
    debutTrait,
    finTrait,
    get ligne() { return trait; },      // OMEGA (18/12) : la flèche du moteur se pose dessus
    pointeTrait,
    pointeTraitA,
    portailEntree: { centre: [0, 3.45, 30], normale: [0, 0, -1], accent: accentCode },
    portailSortie: { centre: [0, 3.45, Z_SORTIE], normale: [0, 0, -1], accent: accentSortie },
    impactEclair,
  };
}

export default { meta, creer };
