// =====================================================================================
//  js/chapitres/depthblitz.js — Chapitre 02 « Depth Blitz » : « La plongée claire » (SPEC_MONDES §2).
//  Une eau claire de plein jour, sans sol : le vrai sous-marin du jeu (util/sousmarin.js : coque, rotor de
//  l'hélice qui tourne comme dans le menu du jeu, yeux ronds de base et bande hologramme dessous ; sans le
//  faisceau du périscope) attend à l'arrivée ; ses yeux LED suivent le pointeur. Autour, des éléments du jeu en
//  décor (util/decorjeu.js : méduses, ange, calmar, atolla, coffre au trésor, gemmes et diamants qui tournent). Au défilement il se tourne et file devant : la ligne jaune étincelante (lisse) est son sillage.
//  Il laisse le visiteur devant trois téléphones blancs (emplacements sombres « Capture à venir »), puis un
//  écran 16:9 (« Vidéo à venir »), cotés comme les fenêtres de Code ; il attend à gauche du seuil de sortie vers
//  03 Vidéo & chaîne et y plonge le premier. Rayons de lumière doux et bulles montantes.
//  Charte sombre (02/12) : eau bleu clair #62C9F5 (fond et accent du monde), reflets #D2F1FF, jaune du jeu #FFD21F,
//  libellés Outfit blancs sur halo bleu nuit ; le texte HTML a son propre voile bleu nuit (SOCLE-HTML).
//  Contrat figé : SPEC_V3 §9.0 et SPEC_MONDES §0.3 (meta, creer(ctx) → membres du §2.8). Tout est construit
//  en coordonnées locales dans `groupe` (mètres, y vers le haut, le visiteur avance vers −z).
//  LUOSH, le boss de la zone 1 du jeu (util/luosh.js), garde le seuil : au défilement (108 vh de plus) le
//  sous-marin le vise et le crible de balles jaunes, Luosh se tord et éclate en néon (comme dans le jeu), le seuil
//  réapparaît, et le sous-marin se retourne vers la caméra pour un clin d'œil.
//  Programmes : +8 (coque + rotor « formes-sousmarin-coque-v2 », visage LED « formes-sousmarin-visage-v2 », bande
//  « formes-sousmarin-bande-v1 », décor du jeu « formes-decorjeu-bio-v1 », Luosh « formes-luosh-v1 », ses éclats
//  « formes-luosh-pop-v1 », boule et onde « formes-luosh-boule-v1 », balles « formes-luosh-tir-v1 ») ;
//  le reste partage ceux du kit : MeshStandard instancié, MeshBasic + map TOUJOURS transparent, ombres douces
//  (les bulles en partagent le programme : instanceColor créé avant la compilation), LineBasic transparent.
//  Le Trait (état « etincelant ») dessine son halo additif et ses étincelles : programmes du kit trait.js,
//  partagés par tous les chapitres (le halo n'est plus masqué ici).
// =====================================================================================

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp, damp, dampAngle, smoothstep, easeOutCubic, ressort, pchip } from '../util/anim.js';
import { creerTrait } from '../util/trait.js';
import { ambianceStudio, creerMateriaux, creerOmbres, creerEmplacement } from '../util/studio.js';
import { creerPortail } from '../util/portail.js';
import { charger as chargerSousMarin } from '../util/sousmarin.js';
import { chargerDecorJeu } from '../util/decorjeu.js';
import { chargerLuosh } from '../util/luosh.js';
import { avatarDuMonde } from '../util/avatar.js?v=1912a';

// ================================================================ constantes générales (§2)

const DEG = Math.PI / 180;
const DEUX_PI = Math.PI * 2;
// OMEGA (sombre) : charte du 02/12, « plongée claire » bleu clair. ACCENT et FOND = MONDES.depthblitz (même hex :
// le champ du seuil d'entrée et le masque de traversée restent identiques). TEXTE = libellés 3D blancs, posés sur
// un halo bleu nuit (NUIT) pour rester lisibles sur l'eau ; ECRAN = faces sombres des emplacements ; JAUNE = accent
// du jeu (filet des emplacements) ; ROUGE = accent de Vidéo (repli du masque), ROUGE_VIF = sa lumière de survol.
const ACCENT = '#62C9F5', TEXTE = '#FFFFFF', FOND = '#62C9F5', ROUGE = '#7A0B12', Z_SORTIE = -40;
const NUIT = '#0B2A45', ECRAN = '#12151C', JAUNE = '#FFD21F', REFLET = '#D2F1FF', ROUGE_VIF = '#FF3B30';
const STATIONS = [0.22, 0.47, 0.72], COTES = ['gauche', 'droite', 'gauche'], DECALAGE = 0.10;
const CONTENU = [0.145, 0.79];            // plage du texte : décalage de cadre nul en dehors (§2.1)
// Combat contre LUOSH (boss de la zone 1 du jeu, 04/12) : 108 vh de défilement insérés pendant l'attente du
// sous-marin devant le seuil de sortie. Toutes les poses p de ce fichier restent exprimées dans la traversée
// « d'avant » (324 vh) ; pAvant() convertit le p du moteur, figé à P_ATTENTE pendant le combat.
const H_VH_AVANT = 1.35 * 240;            // 324 vh : la traversée sans le combat
const VH_COMBAT = 108;                    // vh de combat
const H_VH = H_VH_AVANT + VH_COMBAT;      // 432 vh (hauteurVh 320)
const P_ATTENTE = 0.795;                  // sous-marin au seuil : le combat se joue là
const P_COMBAT0 = (P_ATTENTE * H_VH_AVANT) / H_VH, P_COMBAT1 = P_COMBAT0 + VH_COMBAT / H_VH;   // 0.59625, 0.84625
// OMEGA (18/12, demande de Paul) : première étape du monde = l'avatar en énorme et le titre, dès la fin de l'arrivée
const P_OUVERTURE = 0.104;
const pMoteur = (pa) => (pa <= P_ATTENTE ? (pa * H_VH_AVANT) / H_VH : P_COMBAT1 + ((pa - P_ATTENTE) * H_VH_AVANT) / H_VH);
function pAvant(p) {
  if (p <= P_COMBAT0) return (p * H_VH) / H_VH_AVANT;
  if (p <= P_COMBAT1) return P_ATTENTE;
  return P_ATTENTE + ((p - P_COMBAT1) * H_VH) / H_VH_AVANT;
}
const P_ARRIVEE = 27 / H_VH_AVANT, P_FIN_ARRIVEE = 45 / H_VH_AVANT, P_DEBUT_VOL = 1 - 45 / H_VH_AVANT, P_DEPART = 1 - 27 / H_VH_AVANT;
// = 0.083333, 0.138889, 0.861111, 0.916667 (traversée d'avant : 27 et 45 vh des deux bouts, comme le moteur)
const DUREE_ALLUMAGE = 0.6;               // s : la ligne s'allume du plan d'arrivée au menton du sous-marin
const DUREE_ECLAT = 0.4;                  // s : décroissance de l'éclat de pointe après une frappe
const SEUIL_ANCRE = 0.85;                 // légende « Suivant · 03 Vidéo & chaîne » posée à partir de là
const TEINTE_OMBRE = '#0F4C6B';           // ombres douces « eau profonde »

// ================================================================ meta (§1, §2.1)
export const meta = {
  id: 'depthblitz',
  index: 2,
  numero: '02',
  nom: 'Depth Blitz',
  libelle: 'DEPTH BLITZ',
  lettre: '',
  hauteurVh: H_VH / 1.35,                 // 320 (combat compris)
  stations: [P_OUVERTURE, ...STATIONS.map(pMoteur)],        // ouverture 0.104, puis [0.165, 0.3525, 0.54]
  contenu: [0.07, pMoteur(CONTENU[1])],   // [0.07, 0.5925]
  // OMEGA (18/12, flèche au sol) : le combat se traverse 4,5 fois plus lentement (tirs, mort de Luosh, demi-tour), et la
  // flèche s'arrête juste après, sur le clin d'œil du sous-marin
  lents: [[P_COMBAT0, P_COMBAT1, 4.5]],
  arrets: [{ p: P_COMBAT0 + 0.92 * (P_COMBAT1 - P_COMBAT0), nom: 'Combat de boss' }],
  // OMEGA (06/12) : sujets de chaque station (noms de maillages) ; le moteur les garde hors du texte et dans l'écran.
  // k0 : aucun (le sous-marin nage le long de la ligne : sa place change avec la progression)
  sujetsStations: [null, null, ['db-telephones-corps'], ['db-video-corps']],
  raccord: null,
  decalageCadre: DECALAGE,
  accent: ACCENT,
  fond: FOND,
};

// ================================================================ scène (coordonnées locales)

// Ligne d'or : le sillage, une courbe lisse (§2.2.6). 1 = début, 3 = impact de l'éclair, 5 = menton du
// sous-marin à l'arrivée (T0), 13 = queue du sous-marin qui attend au seuil (Tp), 15 = fin.
const LIGNE = [
  [0, 2.25, 30], [0, 2.25, 22], [0, 1.8, 19.6], [0.8, 1.55, 17.0], [1.7, 1.75, 15.3], [2.3, 2.25, 14.1],
  [1.9, 1.7, 8.0], [-1.4, 1.4, 0.5], [-4.0, 1.35, -5.0], [0.2, 1.4, -11.5], [3.4, 1.35, -16.5], [2.0, 1.7, -23.0],
  [-1.6, 2.1, -27.5], [-2.8, 2.3, -30.5], [-0.5, 2.26, -33.6], [0, 2.25, Z_SORTIE + 4], [0, 2.25, Z_SORTIE - 4],
];
const I_DEBUT = 1, I_FIN = 15, I_T0 = 5, I_P = 13;
const IMPACT = [0.8, 1.55, 17.0];         // sur la ligne, ~9 m devant la caméra d'arrivée (§2.2.6)
const ANCRE_SORTIE = [-1.98, 0.475, Z_SORTIE];

// Sous-marin (§2.2.1) : pose fonction pure de p, puis amortie
const LONGUEUR_SOUS = 3.0;                // m, nez-queue
const LEAD = 1.485, HAUT = 0.458;         // demi-coque (queue = pointe de la ligne) ; hauteur du moyeu
// OMEGA (04/12, rythme) : la nage dure de A0 jusqu'au seuil (A1 = P_ATTENTE, début du combat) au lieu de tenir en
// 0,25 → 0,38 (jusqu'à 6 fois la vitesse de la caméra, puis 40 m d'avance hors champ). Plongée un peu plus longue
// (D1 0,85 → 0,86, encore avant le pli du portail à 0,8611).
const A0 = 0.25, A1 = P_ATTENTE, D0 = 0.80, D1 = 0.86;
const YAW_H0 = -2.40, YAW_HP = -1.245;    // cap à l'arrivée (3/4, visage visible) ; cap au seuil
const ELAN_PLONGEE = 3.6;                 // m au-delà de la fin de la ligne (uF2)
const SOUS = {
  rayonCible: 1.55,                       // sphère analytique du clic (aucun lancer sur 15,5 k triangles)
  demiHaut: 1.443,                        // demi-hauteur de la coque (ombre douce)
  zCache: -42.2,                          // centre derrière le seuil : sous-marin masqué
  zOmbre: -38,                            // l'ombre s'efface avant le seuil flottant
  ombre: { rx: 2.4, rz: 2.0, k: 0.18 },
  lambdaPos: 7, lambdaCap: 5, lambdaTangage: 5, lambdaVitesse: 12,
  tangageMax: 0.22,
  vitesseCap: 0.6,                        // m/s : au-delà, le cap suit la vitesse (nage nez devant)
  bob: { amplitude: 0.06, periode: 4.6 }, roulis: { amplitude: 0.035, periode: 6.1, phase: 1 },
  saut: { hauteur: 0.15, duree: 0.22, raideur: 60, zeta: 0.5 },
  clinMin: 4,                             // s entre deux clins d'œil au survol
};
// OMEGA (04/12, rythme) : abscisse de la queue (m le long de LIGNE, L = 81,18) en fonction de p, calée sur les plans
// de caméra pour que la pointe et la coque restent dans le cadre (simulé : |x| ≤ 0,79 en 16:9, ≤ 0,67 en portrait ;
// pointe ≤ 2,9 fois la vitesse de la caméra). null = uT0·L (départ) ou uP·L (seuil). À recaler si LIGNE change.
const NAGE = [[0.25, null], [0.31, 25.0], [0.39, 36.0], [0.47, 38.5], [0.555, 49.0], [0.635, 52.5], [0.72, 55.0], [0.795, null]];
const NAGE_PORTRAIT = [[0.25, null], [0.28, 23.8], [0.31, 27.5], [0.39, 33.0], [0.47, 35.0], [0.51, 40.5], [0.555, 48.5],
  [0.635, 50.0], [0.72, 50.5], [0.76, 58.0], [0.795, null]];

// Téléphones (§2.2.2) : 3 emplacements « Capture à venir », 9:19,5
const TELEPHONES = [
  { centre: [-10.21, 3.55, -6.25], ry: 0.800 },
  { centre: [-8.60, 3.55, -7.60], ry: 0.697 },
  { centre: [-6.99, 3.55, -8.95], ry: 0.594 },
];
const TEL = {
  largeur: 1.62, hauteur: 3.44, rayon: 0.24, epaisseur: 0.12,
  slot: { largeur: 1.38, hauteur: 2.99, position: [0, -0.04, 0.094] },
  ecouteur: { taille: [0.34, 0.045, 0.02], position: [0, 1.62, 0.07] },
  ombre: { h: 1.83, rx: 1.6, rz: 1.2, k: 0.16 },
};
// Écran vidéo (§2.2.3) : un emplacement 16:9 « Vidéo à venir », sans glyphe de lecture
const VIDEO = {
  centre: [7.6, 3.6, -21.0], ry: -0.545,
  largeur: 5.30, hauteur: 3.20, rayon: 0.16, epaisseur: 0.12,
  slot: { largeur: 4.80, hauteur: 2.70, position: [0, 0, 0.094] },
  ombre: { h: 2.0, rx: 4.6, rz: 2.8, k: 0.18 },
};

// Lignes de cote (§2.2.4) : ligne principale, rappels verticaux, tics à 45°
const LIGNES_COTE = [
  { a: [-10.775, 1.53, -5.669], b: [-6.319, 1.53, -9.403], haut: 1.77, bas: 1.43 },   // portée des téléphones
  { a: [5.334, 1.70, -22.373], b: [9.866, 1.70, -19.627], haut: 1.94, bas: 1.60 },    // écran vidéo
];
const TIC = 0.08;
// Atlas des libellés (1024 × 256, 4 rangées de 64 px) et quads 4,16 × 0,26 m (rangée 16:1)
const RANGEES = ['MODÈLE 3D DU JEU', 'CAPTURES · FORMAT TÉLÉPHONE', 'VIDÉO · 16:9', ''];
const ETIQUETTE = { largeur: 4.16, hauteur: 0.26 };
const ETIQUETTES = [
  { rangee: 1, centre: [-8.547, 1.29, -7.536], ry: 0.6976 },   // face à la caméra de k1
  { rangee: 2, centre: [7.6, 1.46, -21.0], ry: -0.545 },
];
const LEGENDE_SOUS = { rangee: 0, centre: [4.30, 0.75, 12.90], ry: -0.437 };   // face à la caméra de k0

// Rayons de lumière (§2.2.5) : [x du sommet, z, largeur] ; sommet à y 14,2, penchés de 0,18 rad (sommet vers +x)
const RAYONS = [[9.0, 4.0, 3.0], [-5.5, 6.0, 2.6], [-10.0, -17.0, 2.4], [13.5, -27.0, 3.0], [-5.0, -41.0, 2.6], [8.0, -47.0, 3.2]];
// OMEGA (sombre) : opacité 0,55 → 0,5 : sur l'eau #62C9F5 les rayons blancs ressortent bien plus que sur l'ancien
// fond presque blanc ; on les garde doux
const RAYON = { haut: 14.2, longueur: 14.0, penche: 0.18, opacite: 0.5 };
const DIR_RAYON = new THREE.Vector3(-Math.sin(RAYON.penche), -Math.cos(RAYON.penche), 0);

// Bulles (§2.2.5) : colonnes ambiantes (x, z), puis sillage derrière l'hélice
const COLONNES = [[6.4, 9.7], [-13.7, -6.4], [12.3, -21.0], [-7.3, -12.7], [-4.5, 14.0], [-6.5, 4.0]];
const BULLES = {
  parColonne: 4, jitter: 0.35, rMin: 0.06, rMax: 0.16, vMin: 0.45, vMax: 0.9,
  yBas: 0.6, yHaut: 12.5, oscillation: 0.06, periode: 1.7,
  sillage: 12, debit: 10, vie: 1.6, montee: 0.8, r0: 0.05, r1: 0.11, fin: 0.25, seuil: 1.5, eparpille: 0.15,
};

// Décor : éléments du jeu (util/decorjeu.js), placés plan par plan hors du texte HTML, des téléphones, de l'écran,
// du seuil et du sillage (y ≤ 2,8 m le long de la ligne) : surtout en hauteur (le haut de l'image reste libre).
// Arrivée : méduse en haut à droite, ange en haut à gauche (pas de texte avant p 0,145), gemmes au-dessus du
// sous-marin ; vers les téléphones : atolla en haut à gauche, méduse et diamants au-dessus des téléphones ; écran
// vidéo : méduse, coffre et gemmes à sa droite, diamants au-dessus de son coin droit ; approche du seuil : calmar
// au-dessus du sous-marin qui attend. h = hauteur (m) ; yaw = cap (rad) ; derive = [amplitude, période] du flottement ;
// sousRayon : derrière un rayon de lumière (plus loin que lui le long de la caméra) : dessiné avant les rayons
// (renderOrder -2 < -1), sinon la gelée, transparente, repeindrait par-dessus le rayon qui passe devant elle
const DECOR = [
  { id: 'meduse', pos: [10.0, 7.5, 2.0], h: 2.4, yaw: 0.3, derive: [0.30, 6.2], sousRayon: true },
  { id: 'meduse', pos: [-12.5, 8.5, -16.0], h: 2.0, yaw: -0.6, derive: [0.35, 5.4] },
  { id: 'meduse', pos: [18.5, 8.0, -25.5], h: 2.6, yaw: 1.1, derive: [0.28, 6.8] },
  { id: 'atolla', pos: [-9.0, 6.5, -1.0], h: 1.9, yaw: 0.4, derive: [0.25, 7.4], sousRayon: true },
  { id: 'ange', pos: [-6.5, 6.6, 9.0], h: 1.5, yaw: 0.5, derive: [0.35, 4.6] },
  { id: 'calmar', pos: [-6.5, 7.0, -32.0], h: 2.2, yaw: 0.6, derive: [0.22, 5.8] },
  { id: 'coffre', pos: [17.0, 1.5, -26.8], h: 1.6, yaw: -0.9, derive: [0.08, 5.0] },
];
// Butin : amas de gemmes et de diamants (un maillage par amas), qui tournent et flottent
const BUTIN = [
  { id: 'gemme', taille: 0.36, centres: [[4.6, 5.9, 8.6], [5.3, 6.3, 8.0], [6.0, 6.0, 7.4], [6.6, 6.5, 6.8], [7.3, 6.1, 6.2]] },
  { id: 'gemme', taille: 0.36, centres: [[15.7, 3.2, -25.8], [16.9, 3.6, -25.4], [18.2, 3.3, -26.1], [18.1, 3.0, -27.7], [16.1, 3.0, -27.9]] },
  { id: 'diamant', taille: 0.55, centres: [[-10.4, 7.1, -10.6], [-11.4, 7.6, -11.4], [-12.4, 7.2, -12.2], [-13.4, 7.7, -13.0]] },
  { id: 'diamant', taille: 0.55, centres: [[12.0, 7.4, -24.0], [13.2, 7.9, -24.9], [14.4, 7.5, -25.8]] },
];

// Lumière d'accent or[1] (§2.1) : seuil survolé, puis écran de la station
const SPILL = {
  distance: 7,
  sortie: { position: [0, 3.45, Z_SORTIE + 2], intensite: 3.0, lambda: 8 },
  ecran: { intensite: 1.6, lambda: 6, fenetre: 0.06, devant: 2, dessus: 0.5 },
};

// LUOSH devant le seuil (util/luosh.js) : face à la caméra, ses bras couvrent le portail (3,96 × 5,45 m).
// Combat en progression u (0 → 1 sur les 108 vh) : le sous-marin se tourne et vise, tire (les PV suivent le
// défilement), Luosh meurt (1,7 s, en temps réel, comme dans le jeu) et éclate, le seuil réapparaît, le
// sous-marin se retourne vers la caméra et fait un clin d'œil.
const LUOSH = { pos: [0.2, 3.55, Z_SORTIE + 2.8], lacet: 0.1, tangage: -0.04, echelle: 0.95 };
const COMBAT = {
  vise: 0.1,                              // le sous-marin a fini de se tourner vers Luosh
  tir0: 0.1, mort: 0.5,                   // tirs, PV de 1 à 0 ; à 0,5 Luosh meurt
  cadence: 8,                             // balles par seconde
  retour0: 0.6, retour1: 0.7,             // il se retourne vers la caméra (au plus tard 0,6 s après l'éclat)
  clin: 0.76,                             // clin d'œil
};

// ================================================================ caméra (§2.3)

const PLANS_AVANT = [
  { p: 0, position: [0, 3.45, 26], cible: [0, 3.45, 2], fov: 34 },
  { p: P_ARRIVEE, position: [0, 3.45, 26], cible: [0, 3.45, 2], fov: 34 },            // pose d'arrivée du pli
  { p: P_FIN_ARRIVEE, position: [0.1, 3.55, 24.6], cible: [0.5, 3.3, 3], fov: 34 },
  { p: 0.22, position: [-0.6, 4.0, 23.4], cible: [1.8, 2.7, 12.6], fov: 34 },        // k0 · texte à gauche
  { p: 0.31, position: [-0.3, 3.75, 17.5], cible: [-3.0, 3.3, -2], fov: 34 },
  { p: 0.39, position: [0.9, 3.65, 6.0], cible: [-5.2, 3.4, -6.5], fov: 34 },
  { p: 0.47, position: [-0.4, 3.65, 2.2], cible: [-8.3, 3.35, -7.9], fov: 34 },      // k1 · texte à droite
  { p: 0.555, position: [-0.2, 3.6, -4.5], cible: [4.8, 3.4, -17], fov: 34 },
  { p: 0.635, position: [0.6, 3.55, -7.5], cible: [6.2, 3.45, -19.0], fov: 34 },
  { p: 0.72, position: [1.6, 3.5, -11.1], cible: [7.6, 3.45, -21.0], fov: 34 },      // k2 · texte à gauche
  { p: 0.795, position: [0.2, 3.6, -15.5], cible: [-1.3, 3.2, Z_SORTIE], fov: 34 },  // approche : sous-marin au seuil
  { p: P_DEBUT_VOL, position: [0, 3.45, Z_SORTIE + 12], cible: [0, 3.45, Z_SORTIE - 12], fov: 34 },
  { p: P_DEPART, position: [0, 3.45, Z_SORTIE + 8], cible: [0, 3.45, Z_SORTIE - 16], fov: 34 },   // pose de départ du pli
  { p: 1, position: [0, 3.45, Z_SORTIE + 7.5], cible: [0, 3.45, Z_SORTIE - 16.5], fov: 34 },     // tenue à plat
];
// Portrait : texte dans une feuille basse de 40vh, sujets dans les 55 % du haut ; le reste comme en paysage
const RETOUCHES_PORTRAIT = [
  { p: 0.22, position: [1.0, 4.7, 23.4], cible: [2.5, 1.0, 12.6] },
  { p: 0.31, position: [-0.3, 4.2, 17.5], cible: [-3.0, 2.8, -2] },
  { p: 0.39, position: [1.4, 4.2, 9.0], cible: [-5.2, 3.0, -6.5] },
  { p: 0.47, position: [1.6, 4.3, 5.6], cible: [-8.6, 2.2, -7.6] },
  { p: 0.555, position: [-0.2, 4.1, -4.5], cible: [4.8, 2.8, -17] },
  { p: 0.635, position: [0.4, 4.0, -6.0], cible: [6.2, 2.8, -19.0] },
  { p: 0.72, position: [-0.2, 4.2, -8.4], cible: [7.6, 2.3, -21.0] },
  { p: 0.795, position: [-0.4, 4.2, -12.5], cible: [-1.3, 1.5, Z_SORTIE] },
];
const PLANS_PORTRAIT_AVANT = PLANS_AVANT.map((k) => {
  const r = RETOUCHES_PORTRAIT.find((x) => Math.abs(x.p - k.p) < 1e-6);
  return r ? { p: k.p, position: r.position, cible: r.cible, fov: k.fov } : k;
});
// Plans du combat (u = progression du combat) : par-dessus l'épaule du sous-marin, Luosh en haut à droite ;
// recul sur l'éclat et le seuil qui réapparaît ; gros plan du clin d'œil (le sous-marin face à la caméra, YAW_HP)
const PLANS_COMBAT = [
  { u: 0.12, position: [2.6, 5.0, -21.5], cible: [-0.4, 3.4, -35.5] },
  { u: 0.46, position: [2.0, 4.7, -23.0], cible: [-0.2, 3.5, -36.0] },
  { u: 0.6, position: [1.4, 4.4, -22.0], cible: [0.0, 3.5, -37.5] },
  { u: 0.8, position: [0.4, 3.4, -24.9], cible: [-1.9, 2.9, -31.7] },
  { u: 1, position: [0.45, 3.4, -24.7], cible: [-1.85, 2.9, -31.8] },
];
const PLANS_COMBAT_PORTRAIT = [
  { u: 0.12, position: [0.8, 6.2, -20.0], cible: [-0.6, 3.3, -35.5] },
  { u: 0.46, position: [0.6, 6.0, -21.0], cible: [-0.5, 3.4, -36.0] },
  { u: 0.6, position: [0.6, 4.6, -21.0], cible: [0.0, 3.6, -37.5] },
  { u: 0.8, position: [0.8, 3.5, -23.6], cible: [-1.9, 2.9, -31.7] },
  { u: 1, position: [0.85, 3.5, -23.4], cible: [-1.85, 2.9, -31.8] },
];
// p d'avant → p du moteur, avec les plans du combat insérés juste après la pose d'attente (P_ATTENTE)
function plansMoteur(avant, combat) {
  const out = [];
  for (const k of avant) {
    out.push({ p: pMoteur(k.p), position: k.position, cible: k.cible, fov: k.fov });
    if (Math.abs(k.p - P_ATTENTE) < 1e-6) {
      for (const c of combat) out.push({ p: P_COMBAT0 + c.u * (P_COMBAT1 - P_COMBAT0), position: c.position, cible: c.cible, fov: 34 });
    }
  }
  return out;
}
const PLANS = plansMoteur(PLANS_AVANT, PLANS_COMBAT);
const PLANS_PORTRAIT = plansMoteur(PLANS_PORTRAIT_AVANT, PLANS_COMBAT_PORTRAIT);
const copierPlan = (k) => ({ p: k.p, position: k.position.slice(), cible: k.cible.slice(), fov: k.fov });

// ================================================================ petits outils (copies de code.js, §0.5 c)

const estFn = (f) => typeof f === 'function';
const rien = () => {};
const AXE_Y = new THREE.Vector3(0, 1, 0);
const UN = new THREE.Vector3(1, 1, 1);

function stationProche(p) {
  let k = 0, d = Infinity;
  for (let i = 0; i < STATIONS.length; i++) {
    const e = Math.abs(p - STATIONS[i]);
    if (e < d) { d = e; k = i; }
  }
  return k;
}

// angle ramené dans [−pi, pi] (radians)
function wrapPi(a) {
  let x = (a + Math.PI) % DEUX_PI;
  if (x < 0) x += DEUX_PI;
  return x - Math.PI;
}

// OMEGA (sombre) : Outfit partout (règle du propriétaire), libellés en 500
function police(px) {
  return `500 ${Math.max(6, px).toFixed(1)}px "Outfit", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
}

// Police des textures : Outfit 500 (feuille Google Fonts de la page), 2,5 s au plus
let promessePolice = null;
function chargerPolice() {
  if (promessePolice) return promessePolice;
  promessePolice = (async () => {
    try {
      if (typeof document !== 'undefined' && document.fonts && estFn(document.fonts.load)) {
        await Promise.race([
          Promise.all([
            document.fonts.load('500 34px "Outfit"', 'MODÈLE 3D DU JEU · CAPTURES · VIDÉO 16:9').catch(() => null),
          ]),
          new Promise((ok) => setTimeout(ok, 2500)),
        ]);
      }
    } catch (e) { /* repli : police sans empattement du système */ }
  })();
  return promessePolice;
}

// Redessine une toile quand la police arrive après le délai (motif apresPolice de studio.js)
function apresPolice(spec, fn) {
  try {
    const f = typeof document !== 'undefined' ? document.fonts : null;
    if (!f || !estFn(f.check) || !estFn(f.load) || f.check(spec)) return;
    f.load(spec).then(() => { try { fn(); } catch (e) { /* rien */ } }, rien);
  } catch (e) { /* rien */ }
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

// Forme de dalle arrondie (portail.js rectArrondi sur un THREE.Shape) : centrée, coins quadratiques
function formeArrondie(l, h, r) {
  const forme = new THREE.Shape();
  const x = l / 2, y = h / 2;
  forme.moveTo(-x + r, -y);
  forme.lineTo(x - r, -y);
  forme.quadraticCurveTo(x, -y, x, -y + r);
  forme.lineTo(x, y - r);
  forme.quadraticCurveTo(x, y, x - r, y);
  forme.lineTo(-x + r, y);
  forme.quadraticCurveTo(-x, y, -x, y - r);
  forme.lineTo(-x, -y + r);
  forme.quadraticCurveTo(-x, -y, -x + r, -y);
  return forme;
}

// Texte espacé (libellés en capitales, interlettrage .08em comme l'interface)
// OMEGA (sombre) : Outfit est proportionnelle ; l'avance est mesurée lettre par lettre (l'ancienne avance fixe,
// largeur du « 0 », creusait les « I » et serrait les « M »).
function largeurEspacee(g, txt, esp) {
  let l = 0;
  for (let k = 0; k < txt.length; k++) l += g.measureText(txt[k]).width + esp;
  return txt.length ? l - esp : 0;
}
function texteEspace(g, txt, x, y, esp) {
  let xk = x;
  for (let k = 0; k < txt.length; k++) {
    g.fillText(txt[k], xk, y);
    xk += g.measureText(txt[k]).width + esp;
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

// Atlas des cotes (logique W × H, une rangée par libellé) : capitales Outfit, interlettrées, centrées.
// ombre / flou (px réels de la toile : shadowBlur ignore la transformation) : halo sous le texte. Les halos sont
// dessinés d'abord (deux passes pour la densité), puis le texte net par-dessus sans ombre : le halo d'une lettre
// ne voile jamais le bord de la précédente.
function dessinerAtlasCotes(g, textes, { W = 1024, H = 256, rangees = 3, couleur, px = 40, ombre = '', flou = 0 } = {}) {
  const hR = H / rangees;
  g.clearRect(0, 0, W, H);
  g.save();
  g.fillStyle = couleur || TEXTE;
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  const lignes = [];
  textes.forEach((t, i) => {
    const txt = String(t || '').toUpperCase();
    if (!txt) return;
    let taille = px;
    g.font = police(taille);
    let larg = largeurEspacee(g, txt, taille * 0.08);
    if (larg > W - 40) {
      taille *= (W - 40) / larg;
      g.font = police(taille);
      larg = largeurEspacee(g, txt, taille * 0.08);
    }
    lignes.push({ txt, taille, x: (W - larg) / 2, y: hR * (i + 0.5) });
  });
  const dessiner = () => {
    for (const l of lignes) {
      g.font = police(l.taille);
      texteEspace(g, l.txt, l.x, l.y, l.taille * 0.08);
    }
  };
  if (ombre && flou > 0) {
    g.shadowColor = ombre;
    g.shadowBlur = flou;
    g.shadowOffsetX = 0;
    g.shadowOffsetY = 0;
    dessiner();
    dessiner();
    g.shadowColor = 'rgba(0,0,0,0)';
    g.shadowBlur = 0;
  }
  dessiner();
  g.restore();
}

// Matrice d'un objet posé (centre, lacet)
function matriceDe(centre, ry) {
  return new THREE.Matrix4().compose(new THREE.Vector3().fromArray(centre), new THREE.Quaternion().setFromAxisAngle(AXE_Y, ry), UN);
}

// UV d'une rangée de l'atlas (rangée 0 en haut)
function uvRangee(i) {
  const n = RANGEES.length;
  return [0, 1 - (i + 1) / n, 1, 1 - i / n];
}

// Rayon de lumière (§2.2.5) : blanc, alpha = profil vertical × profil horizontal (1 − |2u − 1|²)^1,5 ;
// vertical : 0 tout en haut, 0,55 à 8 % de la hauteur, puis linéaire jusqu'à 0 en bas
function textureRayon(ctx, basse) {
  const W = basse ? 32 : 64, H = basse ? 128 : 256;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d');
  const img = g.createImageData(W, H);
  const d = img.data;
  for (let y = 0; y < H; y++) {
    const f = y / (H - 1);
    const vert = f < 0.08 ? 0.55 * (f / 0.08) : 0.55 * Math.max(0, 1 - (f - 0.08) / 0.92);
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W;
      const e = Math.abs(2 * u - 1);
      const horiz = Math.pow(Math.max(0, 1 - e * e), 1.5);
      const i = (y * W + x) * 4;
      d[i] = 255; d[i + 1] = 255; d[i + 2] = 255;
      d[i + 3] = Math.round(255 * vert * horiz);
    }
  }
  g.putImageData(img, 0, 0);
  return texCanvas(canvas, ctx);
}

// Bulle (§2.2.5) : 128² (basse 64²) ; anneau r 54 px, trait 7 px bleu très clair ; voile intérieur blanc ; reflet blanc
function textureBulle(ctx, basse) {
  const S = basse ? 64 : 128, k = S / 128, c = S / 2;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, S, S);
  const voile = g.createRadialGradient(c, c, 0, c, c, 54 * k);
  voile.addColorStop(0, 'rgba(255,255,255,0.08)');
  voile.addColorStop(1, 'rgba(255,255,255,0.18)');
  g.fillStyle = voile;
  g.beginPath();
  g.arc(c, c, 54 * k, 0, DEUX_PI);
  g.fill();
  // OMEGA (sombre) : anneau « reflet » #D2F1FF presque blanc (l'ancien cyan #5CCBF5 se fondait dans l'eau #62C9F5)
  g.strokeStyle = 'rgba(226,246,255,.9)';
  g.lineWidth = 7 * k;
  g.beginPath();
  g.arc(c, c, 54 * k, 0, DEUX_PI);
  g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.9)';
  g.lineWidth = 6 * k;
  g.lineCap = 'round';
  g.beginPath();
  g.arc(c, c, 38 * k, 200 * DEG, 250 * DEG);
  g.stroke();
  return texCanvas(canvas, ctx);
}

// Sous-marin absent (charger ne rejette jamais ; filet si le module renvoie quand même un objet invalide)
function sousMarinVide() {
  const groupe = new THREE.Group();
  groupe.name = 'sous-marin-absent';
  return {
    groupe, coque: null, visage: null, scan: null, helice: new THREE.Vector3(-LONGUEUR_SOUS / 2, 0, 0),
    setHumeur: rien, humeur: () => 'idle', regarder: rien, setScan: rien, setHelice: rien,
    update: rien, dispose: rien, repli: true,
  };
}

// ================================================================ creer
export async function creer(ctx) {
  const promesseSM = chargerSousMarin(ctx, { longueur: 3.0, yeuxDeBase: true });   // en premier : ~1,2 Mo (§2.10)
  const basse = ctx.qualite === 'basse';
  const promesseDecor = chargerDecorJeu(ctx, { halos: !basse });                   // ~1 Mo, en parallèle
  const reduit = !!ctx.reduit;
  const promesseLuosh = chargerLuosh(ctx, { basse, reduit, echelle: LUOSH.echelle });   // ~0,3 Mo compressé
  const tactile = !!ctx.tactile;
  const groupe = new THREE.Group();
  groupe.name = 'chapitre-depthblitz';
  const jetables = [];                       // géométries, matériaux et textures propres (libérés dans dispose)
  const garder = (x) => { jetables.push(x); return x; };
  const retraits = [];                       // fonctions de retrait renvoyées par ctx.interactif
  const emplacements = [];                   // les 4 emplacements vides (3 téléphones, 1 écran)
  const ceder = () => (estFn(ctx.ceder) ? ctx.ceder() : Promise.resolve());
  let detruit = false;

  const aller = (detail) => {
    try { ctx.bus.dispatchEvent(new CustomEvent('aller', { detail })); }
    catch (e) { console.warn('[depthblitz] aller', e); }
  };
  const enregistrer = (objet, o) => {
    if (!estFn(ctx.interactif)) return;
    const r = ctx.interactif(objet, o);
    if (estFn(r)) retraits.push(r);
  };

  // contenu : captures du jeu (chaînes non vides seulement) et vidéo facultative (§2.2.2, §2.2.3, §6.5)
  const DB = ctx.contenu && ctx.contenu.depthBlitz && typeof ctx.contenu.depthBlitz === 'object' ? ctx.contenu.depthBlitz : {};
  const captures = Array.isArray(DB.captures) ? DB.captures : [];
  const captureDe = (i) => (typeof captures[i] === 'string' && captures[i].trim() ? captures[i].trim() : '');
  const VDB = DB.video && typeof DB.video === 'object' ? DB.video : {};
  const miniature = typeof VDB.miniature === 'string' && VDB.miniature.trim() ? VDB.miniature.trim() : '';

  // ============================================================ 0. ambiance, matériaux, ombres (§2.1, §2.2)
  // decalageCadre est réécrit à chaque image (côté du texte de la station la plus proche)
  const ambiance = ambianceStudio('depthblitz', {
    brouillard: { couleur: FOND, densite: 0.0060 },             // 95 % à 36 m, 86 % à 66 m
    // OMEGA (sombre) : lumière claire de surface (ciel blanc) ; rebond bleu clair entre l'eau et ses reflets
    // (#62C9F5 / #D2F1FF), plus de gris pâle sous les objets
    hemi: { ciel: '#FFFFFF', sol: '#A9DDF7', intensite: 1.5 },
    // lune : celle du kit (#FFFFFF, 1,5 depuis la charte sombre, [0,35, 0,90, 0,25]) ; les ombres douces et les rayons penchent pareil
    or: [
      { position: null, suitTrait: true, couleur: '#FFD60A', intensite: 2.0, distance: 5 },   // jaune du Trait
      { position: null, suitTrait: true, couleur: ACCENT, intensite: 0, distance: SPILL.distance },
    ],
    couleurTrait: '#FFD60A',                                    // curseur et pointe du rail : jaune du Trait (charte)
    parallaxe: 0.5,
    decalageCadre: DECALAGE,
    // OMEGA (sombre) : l'accent du monde EST la couleur de l'eau ; un cœur d'éclair #62C9F5 serait invisible.
    // Cœur blanc (×1,6 HDR, accroché par le bloom), halo « reflets » #D2F1FF.
    eclairs: { couleurCoeur: '#FFFFFF', couleurHalo: REFLET, brouillardFlash: null },
  });
  ambiance.decalageCadre = DECALAGE;

  const mats = creerMateriaux(ctx);
  // OMEGA (sombre) : corps des téléphones et de l'écran en blanc clair (mats.blanc) : un corps #62C9F5 (accent)
  // disparaissait dans l'eau de la même couleur. Blanc sur bleu clair + faces sombres = cadres lisibles.
  const matCorps = mats.blanc;
  const ombres = creerOmbres(ctx, { max: 8, teinte: TEINTE_OMBRE, fond: FOND });
  groupe.add(ombres.mesh);

  await chargerPolice();

  // ============================================================ 1. ligne d'or : le sillage (§2.2.6)
  const trait = creerTrait(ctx, {
    points: LIGNE.map((v) => v.slice()),
    anguleux: false, eclair: null, rayon: [0.06, 0.15], rayonMinPx: 1.6,
    etat: 'etincelant', etincelles: true, graine: 13,          // OMEGA (sombre) : ligne jaune étincelante, même dans l'eau
  });
  trait.mesh.name = 'db-trait';
  trait.setProgression(0);
  if (estFn(trait.setEclat)) trait.setEclat(0);   // éclat de pointe : seulement après une frappe
  groupe.add(trait.mesh);
  // OMEGA (sombre) : le halo additif #FFC700 de l'état « etincelant » reste VISIBLE (il n'est plus masqué ici)
  const uT0 = trait.uDe(I_T0), uP = trait.uDe(I_P), uF2 = 1 + (LEAD + ELAN_PLONGEE) / trait.longueur;

  // Paramètre de ligne de la queue du sous-marin (§2.2.1). OMEGA (04/12, rythme) : la nage suit la table calée sur la
  // caméra (paysage ou portrait), part du repos et arrive au seuil à pente nulle (aucun à-coup quand p se fige pour
  // le combat) ; jamais en arrière de uT0 ni au-delà de uP.
  const courbeNage = (table) => pchip(table.map((k) => k[0]),
    table.map((k) => (k[1] == null ? (k[0] < 0.5 ? uT0 : uP) * trait.longueur : k[1])));
  const sNage = courbeNage(NAGE), sNagePortrait = courbeNage(NAGE_PORTRAIT);
  function uSous(p, portrait) {
    if (p <= A0) return uT0;
    if (p < A1) {                                                   // nage
      let u = (portrait ? sNagePortrait : sNage)(p) / trait.longueur;
      u = uT0 + (u - uT0) * smoothstep(A0, A0 + 0.04, p);
      u += (uP - u) * smoothstep(A1 - 0.03, A1, p);
      return clamp(u, uT0, uP);
    }
    if (p <= D0) return uP;                                         // attente à côté du seuil (combat)
    return uP + (uF2 - uP) * smoothstep(D0, D1, p);                 // plongée
  }
  // Centre de la coque pour une queue en u (au-delà de la ligne : tout droit vers −z)
  function centreSous(u, out) {
    const ul = u + LEAD / trait.longueur;
    if (ul <= 1) trait.pointA(ul, out); else { trait.pointA(1, out); out.z -= (ul - 1) * trait.longueur; }
    out.y += HAUT;
    return out;
  }
  await ceder();

  // ============================================================ 2. téléphones : 3 emplacements (§2.2.2)
  const groupeTel = new THREE.Group();
  groupeTel.name = 'db-telephones';
  groupe.add(groupeTel);
  {
    const baseCorps = new THREE.ExtrudeGeometry(formeArrondie(TEL.largeur, TEL.hauteur, TEL.rayon), {
      depth: TEL.epaisseur, bevelEnabled: false, curveSegments: basse ? 3 : 6, steps: 1,
    });
    baseCorps.translate(0, 0, -TEL.epaisseur / 2);
    const baseEcouteur = new THREE.BoxGeometry(TEL.ecouteur.taille[0], TEL.ecouteur.taille[1], TEL.ecouteur.taille[2]);
    baseEcouteur.translate(TEL.ecouteur.position[0], TEL.ecouteur.position[1], TEL.ecouteur.position[2]);
    const copiesCorps = [], copiesEcouteurs = [];
    for (const t of TELEPHONES) {
      const m = matriceDe(t.centre, t.ry);
      copiesCorps.push(baseCorps.clone().applyMatrix4(m));
      copiesEcouteurs.push(baseEcouteur.clone().applyMatrix4(m));
    }
    let geoCorps = null, geoEcouteurs = null;
    try { geoCorps = mergeGeometries(copiesCorps, false); } catch (e) { geoCorps = null; }
    try { geoEcouteurs = mergeGeometries(copiesEcouteurs, false); } catch (e) { geoEcouteurs = null; }
    if (geoCorps) {
      for (const g of copiesCorps) g.dispose();
      const corpsTel = new THREE.Mesh(garder(geoCorps), matCorps);
      corpsTel.name = 'db-telephones-corps';
      groupeTel.add(corpsTel);
    } else {
      // repli : un maillage par téléphone
      copiesCorps.forEach((g, i) => { const m = new THREE.Mesh(garder(g), matCorps); m.name = 'db-telephone-corps-' + i; groupeTel.add(m); });
    }
    if (geoEcouteurs) {
      for (const g of copiesEcouteurs) g.dispose();
      const ecouteurs = new THREE.Mesh(garder(geoEcouteurs), mats.encre);
      ecouteurs.name = 'db-telephones-ecouteurs';
      groupeTel.add(ecouteurs);
    } else {
      copiesEcouteurs.forEach((g, i) => { const m = new THREE.Mesh(garder(g), mats.encre); m.name = 'db-telephone-ecouteur-' + i; groupeTel.add(m); });
    }
    baseCorps.dispose();
    baseEcouteur.dispose();
  }
  // emplacements « Capture à venir » : posés dans le repère de chaque téléphone (0, −0,04, 0,094)
  // OMEGA (sombre) : face sombre #12151C (écran éteint, texte clair de studio.js) et filet tireté au jaune du jeu
  TELEPHONES.forEach((t, i) => {
    let emp = null;
    try {
      emp = creerEmplacement(ctx, {
        largeur: TEL.slot.largeur, hauteur: TEL.slot.hauteur, texte: 'Capture à venir', accent: JAUNE, fond: ECRAN, materiaux: mats,
      });
      if (!emp || !emp.groupe || !emp.groupe.isObject3D) throw new Error('emplacement invalide');
      const q = new THREE.Quaternion().setFromAxisAngle(AXE_Y, t.ry);
      emp.groupe.position.fromArray(TEL.slot.position).applyQuaternion(q).add(new THREE.Vector3().fromArray(t.centre));
      emp.groupe.rotation.y = t.ry;
      emp.groupe.name = 'db-telephone-emplacement-' + i;
      groupeTel.add(emp.groupe);
      emplacements.push(emp);
      const url = captureDe(i);
      if (url && estFn(emp.setImage)) {
        Promise.resolve(emp.setImage(url)).catch((err) => console.warn('[depthblitz] capture introuvable, emplacement conservé.', err));
      }
    } catch (err) {
      console.warn('[depthblitz] emplacement de téléphone indisponible.', err);
      if (emp && estFn(emp.dispose)) { try { emp.dispose(); } catch (e) { /* rien */ } }
    }
    ombres.ajouter({ x: t.centre[0], z: t.centre[2], h: TEL.ombre.h, rx: TEL.ombre.rx, rz: TEL.ombre.rz, k: TEL.ombre.k });
  });
  enregistrer(groupeTel, {
    libelle: 'Captures du jeu',
    clic: () => aller({ chapitre: 'depthblitz', station: 1 }),
  });
  await ceder();

  // ============================================================ 3. écran vidéo 16:9 (§2.2.3)
  const groupeVideo = new THREE.Group();
  groupeVideo.name = 'db-video';
  groupeVideo.position.fromArray(VIDEO.centre);
  groupeVideo.rotation.y = VIDEO.ry;
  groupe.add(groupeVideo);
  {
    const geoCorps = garder(new THREE.ExtrudeGeometry(formeArrondie(VIDEO.largeur, VIDEO.hauteur, VIDEO.rayon), {
      depth: VIDEO.epaisseur, bevelEnabled: false, curveSegments: basse ? 3 : 6, steps: 1,
    }));
    geoCorps.translate(0, 0, -VIDEO.epaisseur / 2);
    const corpsVideo = new THREE.Mesh(geoCorps, matCorps);
    corpsVideo.name = 'db-video-corps';
    groupeVideo.add(corpsVideo);
    let emp = null;
    try {
      emp = creerEmplacement(ctx, {
        largeur: VIDEO.slot.largeur, hauteur: VIDEO.slot.hauteur, texte: 'Vidéo à venir', accent: JAUNE, fond: ECRAN, materiaux: mats,
      });
      if (!emp || !emp.groupe || !emp.groupe.isObject3D) throw new Error('emplacement invalide');
      emp.groupe.position.fromArray(VIDEO.slot.position);
      emp.groupe.name = 'db-video-emplacement';
      groupeVideo.add(emp.groupe);
      emplacements.push(emp);
      if (miniature && estFn(emp.setImage)) {
        Promise.resolve(emp.setImage(miniature)).catch((err) => console.warn('[depthblitz] miniature introuvable, emplacement conservé.', err));
      }
    } catch (err) {
      console.warn('[depthblitz] emplacement vidéo indisponible.', err);
      if (emp && estFn(emp.dispose)) { try { emp.dispose(); } catch (e) { /* rien */ } }
    }
  }
  ombres.ajouter({ x: VIDEO.centre[0], z: VIDEO.centre[2], h: VIDEO.ombre.h, rx: VIDEO.ombre.rx, rz: VIDEO.ombre.rz, k: VIDEO.ombre.k });
  enregistrer(groupeVideo, {
    libelle: 'Vidéo du jeu',
    clic: () => aller({ chapitre: 'depthblitz', station: 2 }),
  });

  // ============================================================ 4. cotes et libellés (§2.2.4)
  const segCotes = [];
  for (const c of LIGNES_COTE) {
    const A = new THREE.Vector3().fromArray(c.a), B = new THREE.Vector3().fromArray(c.b);
    const axe = B.clone().sub(A).normalize();
    const tic = axe.clone().add(AXE_Y).multiplyScalar(TIC);
    segCotes.push(A.clone(), B.clone());
    for (const E of [A, B]) {
      segCotes.push(new THREE.Vector3(E.x, c.haut, E.z), new THREE.Vector3(E.x, c.bas, E.z));
      segCotes.push(E.clone().sub(tic), E.clone().add(tic));
    }
  }
  // OMEGA (sombre) : cotes en bleu nuit (un filet blanc de 1 px se perdait sur l'eau #62C9F5)
  const matLigne = garder(new THREE.LineBasicMaterial({ color: NUIT, transparent: true, opacity: 0.75 }));
  const lignesCotes = new THREE.LineSegments(garder(new THREE.BufferGeometry().setFromPoints(segCotes)), matLigne);
  lignesCotes.name = 'db-lignes-cotes';
  lignesCotes.raycast = rien;
  groupe.add(lignesCotes);

  const tlCotes = creerToile(basse ? 512 : 1024, basse ? 128 : 256, 1024, 256);
  // OMEGA (sombre) : libellés BLANCS (règle du propriétaire) sur un halo bleu nuit, lisibles sur le bleu clair ;
  // flou de 9 px logiques ramené aux pixels réels de la toile (demi-résolution en basse)
  const optionsAtlas = {
    rangees: RANGEES.length, couleur: TEXTE, px: 34,
    ombre: 'rgba(11,42,69,.85)', flou: 9 * (tlCotes.canvas.width / tlCotes.W),
  };
  dessinerAtlasCotes(tlCotes.g, RANGEES, optionsAtlas);
  const texCotes = garder(texCanvas(tlCotes.canvas, ctx));
  apresPolice('500 34px "Outfit"', () => {
    if (detruit) return;
    dessinerAtlasCotes(tlCotes.g, RANGEES, optionsAtlas);
    texCotes.needsUpdate = true;
  });
  const matCotes = garder(new THREE.MeshBasicMaterial({ map: texCotes, transparent: true, depthWrite: false, fog: true }));
  const libelles = new THREE.Mesh(garder(quadsFusionnes(ETIQUETTES.map((e) => ({
    matrice: matriceDe(e.centre, e.ry), largeur: ETIQUETTE.largeur, hauteur: ETIQUETTE.hauteur, uv: uvRangee(e.rangee),
  })))), matCotes);
  libelles.name = 'db-libelles';
  libelles.raycast = rien;
  groupe.add(libelles);
  // légende du sous-marin : son propre matériau (même programme), pour s'effacer seule
  const matLegende = garder(new THREE.MeshBasicMaterial({ map: texCotes, transparent: true, depthWrite: false, fog: true }));
  const legende = new THREE.Mesh(garder(quadsFusionnes([{
    matrice: new THREE.Matrix4(), largeur: ETIQUETTE.largeur, hauteur: ETIQUETTE.hauteur, uv: uvRangee(LEGENDE_SOUS.rangee),
  }])), matLegende);
  legende.name = 'db-legende-sous-marin';
  legende.position.fromArray(LEGENDE_SOUS.centre);
  legende.rotation.y = LEGENDE_SOUS.ry;
  legende.raycast = rien;
  groupe.add(legende);
  await ceder();

  // ============================================================ 5. l'eau : rayons de lumière et bulles (§2.2.5)
  // rayons : 6 quads (basse : les 4 premiers) tournés vers la caméra autour de leur axe, un seul maillage
  const nRayons = basse ? 4 : RAYONS.length;
  const geoRayons = garder(new THREE.BufferGeometry());
  const posRayons = new THREE.BufferAttribute(new Float32Array(nRayons * 12), 3);
  posRayons.setUsage(THREE.DynamicDrawUsage);
  const uvRayons = new Float32Array(nRayons * 8);
  const idxRayons = [];
  for (let q = 0; q < nRayons; q++) {
    uvRayons.set([0, 1, 1, 1, 0, 0, 1, 0], q * 8);       // u 0 → 1 en travers, v 1 en haut, 0 en bas
    const o = q * 4;
    idxRayons.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
  }
  geoRayons.setAttribute('position', posRayons);
  geoRayons.setAttribute('uv', new THREE.BufferAttribute(uvRayons, 2));
  geoRayons.setIndex(idxRayons);
  const matRayons = garder(new THREE.MeshBasicMaterial({
    map: garder(textureRayon(ctx, basse)), transparent: true, opacity: RAYON.opacite, depthWrite: false, fog: true,
  }));
  const rayons = new THREE.Mesh(geoRayons, matRayons);
  rayons.name = 'db-rayons';
  rayons.frustumCulled = false;
  rayons.renderOrder = -1;
  rayons.raycast = rien;
  groupe.add(rayons);
  const _T = new THREE.Vector3(), _B = new THREE.Vector3(), _mid = new THREE.Vector3(), _lw = new THREE.Vector3();
  function majRayons(cam) {
    const a = posRayons.array;
    for (let q = 0; q < nRayons; q++) {
      const R = RAYONS[q], W = R[2];                     // pas de déstructuration dans la boucle de chaque image
      _T.set(R[0], RAYON.haut, R[1]);
      _B.copy(_T).addScaledVector(DIR_RAYON, RAYON.longueur);
      _mid.copy(_T).addScaledVector(DIR_RAYON, RAYON.longueur / 2);
      _lw.subVectors(cam, _mid);
      _lw.crossVectors(DIR_RAYON, _lw);
      if (_lw.lengthSq() < 1e-10) _lw.set(1, 0, 0); else _lw.normalize();
      _lw.multiplyScalar(W / 2);
      const o = q * 12;
      a[o] = _T.x - _lw.x; a[o + 1] = _T.y - _lw.y; a[o + 2] = _T.z - _lw.z;
      a[o + 3] = _T.x + _lw.x; a[o + 4] = _T.y + _lw.y; a[o + 5] = _T.z + _lw.z;
      a[o + 6] = _B.x - _lw.x; a[o + 7] = _B.y - _lw.y; a[o + 8] = _B.z - _lw.z;
      a[o + 9] = _B.x + _lw.x; a[o + 10] = _B.y + _lw.y; a[o + 11] = _B.z + _lw.z;
    }
    posRayons.needsUpdate = true;
  }
  majRayons(new THREE.Vector3(0, 3.45, 26));             // pose d'arrivée, avant la première image

  // bulles : 24 ambiantes (basse 12) + 12 de sillage (aucune en basse) ; programme des ombres douces
  const rng = estFn(ctx.aleatoire) ? ctx.aleatoire(22) : Math.random;
  const nColonnes = basse ? 3 : COLONNES.length;
  const nAmbiantes = nColonnes * BULLES.parColonne;
  const nSillage = basse ? 0 : BULLES.sillage;
  const nBulles = nAmbiantes + nSillage;                 // 36 (basse 12)
  const matBulles = garder(new THREE.MeshBasicMaterial({
    map: garder(textureBulle(ctx, basse)), transparent: true, depthWrite: false, fog: true,
  }));
  const bulles = new THREE.InstancedMesh(garder(new THREE.PlaneGeometry(1, 1)), matBulles, nBulles);
  bulles.name = 'db-bulles';
  bulles.renderOrder = 2;
  bulles.frustumCulled = false;
  bulles.raycast = rien;
  bulles.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  // instanceColor créé et rempli de 1 AVANT la compilation : même programme que les ombres douces
  bulles.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(nBulles * 3).fill(1), 3);
  groupe.add(bulles);
  const ambiantes = [];
  for (let i = 0; i < nAmbiantes; i++) {
    const col = COLONNES[Math.floor(i / BULLES.parColonne)];
    ambiantes.push({
      x: col[0] + (rng() * 2 - 1) * BULLES.jitter,
      z: col[1] + (rng() * 2 - 1) * BULLES.jitter,
      r: BULLES.rMin + (BULLES.rMax - BULLES.rMin) * rng(),
      v: BULLES.vMin + (BULLES.vMax - BULLES.vMin) * rng(),
      y0: BULLES.yBas + (BULLES.yHaut - BULLES.yBas) * rng(),
      phi: rng() * DEUX_PI,
    });
  }
  const sillage = [];
  for (let i = 0; i < nSillage; i++) sillage.push({ vie: 0, x: 0, y: 0, z: 0 });
  let accuSillage = 0;
  const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _qCam = new THREE.Quaternion();
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  const ETENDUE = BULLES.yHaut - BULLES.yBas;
  function majBulles(t, dt, qCam, emettre, origine) {
    const fige = reduit;
    for (let i = 0; i < nAmbiantes; i++) {
      const b = ambiantes[i];
      const tt = fige ? 0 : t;
      const y = BULLES.yBas + ((((b.y0 - BULLES.yBas) + b.v * tt) % ETENDUE) + ETENDUE) % ETENDUE;
      const x = b.x + (fige ? 0 : BULLES.oscillation * Math.sin((DEUX_PI * t) / BULLES.periode + b.phi));
      const s = 2 * b.r * smoothstep(0.6, 1.2, y) * (1 - smoothstep(11.5, 12.5, y));
      _p.set(x, y, b.z);
      _s.set(s, s, 1);
      _m.compose(_p, qCam, _s);
      bulles.setMatrixAt(i, _m);
    }
    if (nSillage > 0) {
      // émission : 10 par seconde à l'hélice tant que le sous-marin file à plus de 1,5 m/s
      if (emettre && origine) {
        accuSillage += BULLES.debit * dt;
        while (accuSillage >= 1) {
          accuSillage -= 1;
          let k = 0;
          for (let j = 1; j < nSillage; j++) if (sillage[j].vie < sillage[k].vie) k = j;
          const b = sillage[k];
          b.vie = BULLES.vie;
          b.x = origine.x + (rng() * 2 - 1) * BULLES.eparpille;
          b.y = origine.y + (rng() * 2 - 1) * BULLES.eparpille;
          b.z = origine.z + (rng() * 2 - 1) * BULLES.eparpille;
        }
      } else {
        accuSillage = 0;
      }
      for (let j = 0; j < nSillage; j++) {
        const b = sillage[j];
        if (b.vie > 0) b.vie = Math.max(0, b.vie - dt);
        if (b.vie <= 0) { bulles.setMatrixAt(nAmbiantes + j, ZERO); continue; }
        b.y += BULLES.montee * dt;
        const age = 1 - b.vie / BULLES.vie;
        const r = lerp(BULLES.r0, BULLES.r1, age);
        const s = 2 * r * Math.min(1, b.vie / BULLES.fin);
        _p.set(b.x, b.y, b.z);
        _s.set(s, s, 1);
        _m.compose(_p, qCam, _s);
        bulles.setMatrixAt(nAmbiantes + j, _m);
      }
    }
    bulles.instanceMatrix.needsUpdate = true;
  }
  majBulles(0, 0, _qCam, false, null);
  await ceder();

  // ============================================================ 6. seuil de sortie → Vidéo & chaîne (§2.2.7)
  let portail = null;
  try {
    portail = creerPortail(ctx, { monde: 'video', position: [0, 3.45, Z_SORTIE], materiaux: mats, ombres });
    if (!portail || !portail.groupe || !portail.groupe.isObject3D) throw new Error('portail invalide');
    if (portail.groupe.position.lengthSq() < 1e-8) portail.groupe.position.set(0, 3.45, Z_SORTIE);
    groupe.add(portail.groupe);
  } catch (err) {
    console.error('[depthblitz] seuil de sortie impossible, la traversée garde son aplat de couleur.', err);
    if (portail && estFn(portail.dispose)) { try { portail.dispose(); } catch (e) { /* rien */ } }
    portail = null;
  }
  // l'accent de sortie est celui du champ du seuil (le masque de traversée doit avoir le même hex)
  const accentSortie = (portail && portail.accent) || ROUGE;
  let survolSortie = false;
  if (portail) {
    enregistrer(portail.groupe, {
      libelle: 'Entrer · Vidéo & chaîne',
      sonSurvol: 'affiche',
      survol(on) { survolSortie = !!on; if (portail) portail.setSurvol(!!on); },
      clic: () => aller({ chapitre: 'video' }),
    });
  }
  const ancreSortie = new THREE.Object3D();
  ancreSortie.name = 'db-ancre-sortie';
  ancreSortie.position.fromArray(ANCRE_SORTIE);
  groupe.add(ancreSortie);

  // ============================================================ 7. le vrai sous-marin (§2.2.1)
  let sm = null;
  try { sm = await promesseSM; } catch (err) { console.warn('[depthblitz] sous-marin indisponible.', err); }
  if (!sm || !sm.groupe || !sm.groupe.isObject3D) sm = sousMarinVide();
  const corps = new THREE.Group(); corps.name = 'db-sous-marin'; corps.rotation.order = 'YZX';   // x roulis, y lacet, z tangage
  corps.add(sm.groupe); groupe.add(corps);
  // faisceau du périscope détaché : jamais compilé (le préchauffage montre les objets cachés). La bande hologramme
  // sous les yeux reste, comme dans le jeu.
  const piv = sm.scan && sm.scan.parent;
  if (piv && piv !== sm.groupe && piv.parent) piv.parent.remove(piv);
  sm.setScan(0); sm.setHelice(0);                                       // la lentille reste d'un rouge discret
  sm.groupe.traverse((o) => { o.castShadow = false; o.receiveShadow = false; if (o.isMesh) o.raycast = rien; });
  const u = !sm.repli && sm.coque && sm.coque.material && sm.coque.material.uniforms;   // coque et hélice : uniforms seuls
  if (u && u.uSmGain) {
    u.uSmGain.value = 0.80; u.uSmSat.value = 1.08;
    // OMEGA (sombre) : rebond du dessous bleu clair (au lieu d'un gris bleuté) pour s'intégrer à l'eau #62C9F5 ;
    // couleurs propres du sous-marin inchangées (sousmarin.js non touché, uniforms seuls)
    u.uSmCiel.value.setRGB(0.94, 0.97, 1.00); u.uSmSol.value.setRGB(0.50, 0.70, 0.84);
    u.uSmBord.value.setRGB(0.042, 0.108, 0.12);                         // liseré cyan à demi-force
    u.uSmTeinte.value.setRGB(1, 1, 1); u.uSmFlashCouleur.value.set(REFLET);
  }
  // cible du clic : une sphère analytique (aucun programme, aucun appel de dessin)
  const cible = new THREE.Object3D(); cible.name = 'db-sous-marin-cible'; corps.add(cible);
  const _sph = new THREE.Sphere(), _c = new THREE.Vector3(), _pt = new THREE.Vector3();
  cible.raycast = (rc, out) => {
    cible.getWorldPosition(_c); _sph.set(_c, SOUS.rayonCible);
    if (rc.ray.intersectSphere(_sph, _pt)) out.push({ distance: rc.ray.origin.distanceTo(_pt), point: _pt.clone(), object: cible });
  };
  // pose initiale : tenue d'arrivée H0
  const posSous = centreSous(uT0, new THREE.Vector3());
  corps.position.copy(posSous);
  corps.rotation.y = YAW_H0;
  corps.updateMatrix();
  const iSous = ombres.ajouter({
    x: posSous.x, z: posSous.z, h: posSous.y - SOUS.demiHaut, rx: SOUS.ombre.rx, rz: SOUS.ombre.rz, k: SOUS.ombre.k,
  });

  let tClin = -Infinity, tCourant = 0, sautRestant = 0;
  const saut = { x: 0, v: 0 };
  enregistrer(cible, {
    libelle: 'Le sous-marin du jeu',
    survol(on) {
      if (!on || tactile || tCourant - tClin < SOUS.clinMin) return;
      tClin = tCourant;
      sm.setHumeur('wink', 1.0);
    },
    clic() {
      if (reduit) { sm.setHumeur('wink', 1.0); return; }
      sm.setHumeur('love', 1.8);
      sautRestant = SOUS.saut.duree;
    },
  });

  // ============================================================ 7 bis. éléments du jeu en décor
  let decor = null;
  const elementsDecor = [];
  try { decor = await promesseDecor; } catch (err) { decor = null; }
  if (decor && !detruit) {
    const groupeDecor = new THREE.Group();
    groupeDecor.name = 'db-decor-jeu';
    groupe.add(groupeDecor);
    const liste = basse ? DECOR.filter((d, i) => i % 2 === 0 || d.id === 'coffre') : DECOR;
    for (const d of liste) {
      try {
        const g = await decor.creer(d.id, d.h);
        g.position.fromArray(d.pos);
        g.rotation.y = d.yaw || 0;
        if (d.sousRayon) g.traverse((o) => { if (o.isMesh) o.renderOrder = -2; });   // halo puis corps, avant les rayons
        groupeDecor.add(g);
        elementsDecor.push({ g, d, phase: elementsDecor.length * 1.7 });
      } catch (err) { console.warn('[depthblitz] décor', d.id, err); }
      await ceder();
    }
    for (const b of BUTIN) {
      try { groupeDecor.add(await decor.amas(b.id, b.centres, b.taille)); } catch (err) { console.warn('[depthblitz] butin', b.id, err); }
    }
  }
  function majDecor(t) {
    if (!decor) return;
    decor.update(reduit ? 0 : t);
    if (reduit) return;
    for (const e of elementsDecor) {
      const [amp, per] = e.d.derive || [0.25, 6];
      e.g.position.y = e.d.pos[1] + amp * Math.sin((DEUX_PI * t) / per + e.phase);
      e.g.position.x = e.d.pos[0] + amp * 0.6 * Math.sin((DEUX_PI * t) / (per * 1.7) + e.phase * 1.3);
      e.g.rotation.y = (e.d.yaw || 0) + 0.25 * Math.sin((DEUX_PI * t) / (per * 2.3) + e.phase);
    }
  }
  majDecor(0);

  // ============================================================ 7 ter. LUOSH, le boss de la zone 1, garde le seuil
  let luosh = null;
  try { luosh = await promesseLuosh; } catch (err) { luosh = null; }
  if (luosh && !detruit) {
    luosh.placer(LUOSH.pos, LUOSH.lacet, LUOSH.tangage);
    groupe.add(luosh.groupe);
    luosh.update(0, 0);
  }
  const _lc = new THREE.Vector3(), _nez = new THREE.Vector3();
  let uCPrec = null, prochainTir = 0, prochainFocus = 0, clinFait = false;
  let origineGroupe = null, secoue = false;

  // ============================================================ 8. état et comportements (§2.4)
  let actif = false;
  let allumage = 1, attenteAllumage = false, enAllumage = false;
  let eclat = 0;
  let pressePrec = true;
  let ecoute = false, ancrePosee = false;
  let aSnapper = true;
  let pPrec = null;
  let cas = 0, spill = 0;                               // propriétaire de or[1] : 0 aucun, 1 seuil, 2 téléphones, 3 vidéo
  let cap = YAW_H0, tangage = 0;
  let uQueue = uT0;                                     // paramètre de ligne amorti de la queue du sous-marin
  const vitesse = new THREE.Vector3();
  const posPrec = posSous.clone();
  const _dir = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3();
  const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _cam = new THREE.Vector3(), _helice = new THREE.Vector3();
  // positions locales du reflet d'accent : téléphone 2 et écran, + normale·2 + haut·0,5
  const posSpill = [null, SPILL.sortie.position.slice(), null, null];
  {
    const t2 = TELEPHONES[1];
    posSpill[2] = [t2.centre[0] + Math.sin(t2.ry) * SPILL.ecran.devant, t2.centre[1] + SPILL.ecran.dessus, t2.centre[2] + Math.cos(t2.ry) * SPILL.ecran.devant];
    posSpill[3] = [VIDEO.centre[0] + Math.sin(VIDEO.ry) * SPILL.ecran.devant, VIDEO.centre[1] + SPILL.ecran.dessus, VIDEO.centre[2] + Math.cos(VIDEO.ry) * SPILL.ecran.devant];
  }

  function surEclair() {
    if (!actif) return;
    eclat = 1;
    if (estFn(trait.setEclat)) trait.setEclat(1);
    sm.setHumeur('surprised', 0.9);                     // revient tout seul à « happy »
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
    ctx.ui.ancre('depthblitz-sortie', ancreSortie);
    ancrePosee = true;
  }
  function retirerAncre() {
    if (!ancrePosee) return;
    if (ctx.ui && estFn(ctx.ui.retirerAncre)) ctx.ui.retirerAncre('depthblitz-sortie');
    ancrePosee = false;
  }

  // ============================================================ update
  // OMEGA (18/12) : l'avatar de Paul, une animation par monde (place donnée à l'écran, à la station)
  const avatarMonde = avatarDuMonde(ctx, groupe, {
    suite: ['nage'], fige: 1, plans: PLANS, plansPortrait: PLANS_PORTRAIT, station: P_OUVERTURE, decalage: 0, visible: [-1, P_OUVERTURE + 0.032],
    rideau: { fond: '#063A6B', halo: '#4FC3FF' }, bureau: { gauche: 0.02, pieds: 0.92, haut: 0.84, large: 0.29, dist: 6, lacet: 0.35 }, telephone: { cx: 0.60, pieds: 0.85, haut: 0.49, large: 0.8, dist: 6, lacet: 0.1 }, flotte: { x: 0.06, y: 0.05 }, lisereG: '#D2F1FF', lisereD: '#8FD8FF',
  });

  function update(etat) {
    if (!etat || !actif || detruit) return;
    const dt = clamp(Number(etat.dt) || 0, 0, 0.05);
    const t = Number(etat.t) || 0;
    tCourant = t;
    const pM = clamp(Number(etat.p) || 0, 0, 1);          // p du moteur (combat compris)
    const p = pAvant(pM);                                  // p de la traversée d'avant : toute la suite le lit
    const uBrut = (pM - P_COMBAT0) / (P_COMBAT1 - P_COMBAT0);
    const uC = clamp(uBrut, 0, 1);                         // progression du combat
    const enCombat = uBrut >= 0 && uBrut <= 1;
    const masque = Number.isFinite(+etat.masque) ? +etat.masque : 0;
    const souris = etat.souris || null;
    const presse = !!(souris && souris.presse);
    const frontAppui = presse && !pressePrec;
    pressePrec = presse;
    const snap = aSnapper;
    aSnapper = false;
    const camera = etat.camera || ctx.camera;
    if (camera && camera.position) ctx.versLocal(camera.position, _cam); else _cam.set(0, 3.45, 26);

    // 1. station la plus proche → côté du texte → décalage de cadre (relu par le moteur)
    const kProche = stationProche(p);
    ambiance.decalageCadre = (p < CONTENU[0] || p > CONTENU[1]) ? 0 : (COTES[kProche] === 'gauche' ? DECALAGE : -DECALAGE);

    // 2. légende de sortie : seulement une fois le texte parti et le sous-marin dans le seuil
    if (actif && p >= SEUIL_ANCRE) poserAncre(); else retirerAncre();

    // 3. sous-marin : pose fonction de p, amortie (lambda 7) LE LONG DE LA LIGNE : on amortit le paramètre de sa
    //    queue, pas sa position. Il reste sur son sillage (amortie en xyz, la coque coupait le virage et touchait
    //    le montant gauche du seuil dès ~100 vh/s), et la pointe de la ligne reste à sa queue. Cap et tangage lambda 5.
    const uS = uSous(p, !!(camera && camera.aspect < 1));     // portrait : même test que le moteur (plansPortrait)
    uQueue = (snap || reduit) ? uS : damp(uQueue, uS, SOUS.lambdaPos, dt);
    centreSous(uQueue, posSous);
    if (snap) vitesse.set(0, 0, 0);
    else if (dt > 0) {
      _w.subVectors(posSous, posPrec).divideScalar(dt);
      vitesse.lerp(_w, 1 - Math.exp(-SOUS.lambdaVitesse * dt));
    }
    posPrec.copy(posSous);
    // cap de nage : la vitesse (nez devant dans les deux sens), sinon la tangente de la ligne
    const ul = uQueue + LEAD / trait.longueur;
    if (!reduit && Math.hypot(vitesse.x, vitesse.z) > SOUS.vitesseCap) _dir.copy(vitesse).normalize();
    else if (ul > 1) _dir.set(0, 0, -1);
    else {
      trait.pointA(ul + 0.002, _a);
      trait.pointA(ul - 0.002, _b);
      _dir.subVectors(_a, _b);
      if (_dir.lengthSq() < 1e-12) _dir.set(0, 0, -1); else _dir.normalize();
    }
    const capNage = Math.atan2(-_dir.z, _dir.x);
    const tangageNage = clamp(Math.asin(clamp(_dir.y, -1, 1)), -SOUS.tangageMax, SOUS.tangageMax);
    const w0 = 1 - smoothstep(A0, A0 + 0.015, p);
    const wP = smoothstep(A1 - 0.02, A1, p) * (1 - smoothstep(D0, D0 + 0.012, p));
    const w = Math.max(w0, wP);
    const capFace = p < 0.3 ? YAW_H0 : YAW_HP;
    let capCible = capNage + w * wrapPi(capFace - capNage);
    let tangageCible = tangageNage * (1 - w);
    // combat : Luosh revit avant la mort (PV suivant le défilement), meurt au passage de COMBAT.mort vers l'avant,
    // est absent au-delà ; le sous-marin le vise, puis se retourne vers la caméra (capFace) après l'éclat
    let capVise = capCible, wVise = 0;
    if (luosh) {
      if (uBrut < COMBAT.mort) {
        if (luosh.etat !== 'vivant') { luosh.reapparaitre(t); clinFait = false; }
        luosh.setVie(1 - clamp((uBrut - COMBAT.tir0) / (COMBAT.mort - COMBAT.tir0), 0, 1));
      } else if (luosh.etat === 'vivant') {
        if (uCPrec !== null && uCPrec < COMBAT.mort && uBrut <= 1.05) luosh.mourir(t); else luosh.cacher();
      }
      uCPrec = uBrut;
      if (enCombat) {
        luosh.centre(_lc);
        capVise = Math.atan2(-(_lc.z - posSous.z), _lc.x - posSous.x);
        const dh = Math.hypot(_lc.x - posSous.x, _lc.z - posSous.z);
        const retour = luosh.etat === 'absent'
          ? Math.max(smoothstep(COMBAT.retour0, COMBAT.retour1, uC), clamp((luosh.depuisEclat(t) - 0.6) / 0.5, 0, 1)) : 0;
        wVise = smoothstep(0, COMBAT.vise, uC) * (1 - retour);
        capCible += wVise * wrapPi(capVise - capCible);
        tangageCible = lerp(tangageCible, clamp(Math.atan2(_lc.y - (posSous.y + 0.1), dh), -SOUS.tangageMax, SOUS.tangageMax), wVise);
      }
    }
    if (sm.repli) {
      // image plate de repli : toujours face à la caméra, sans tangage
      capCible = Math.atan2(_cam.x - posSous.x, _cam.z - posSous.z);
      tangageCible = 0;
    }
    if (snap || reduit) { cap = capCible; tangage = tangageCible; }
    else {
      cap = dampAngle(cap, capCible, SOUS.lambdaCap, dt);
      tangage = damp(tangage, tangageCible, SOUS.lambdaTangage, dt);
    }
    // petit saut au clic (ressort, zeta 0,5) ; flottement et roulis au repos
    if (snap) { saut.x = 0; saut.v = 0; sautRestant = 0; }
    if (!reduit) {
      ressort(saut, sautRestant > 0 ? SOUS.saut.hauteur : 0, SOUS.saut.raideur, SOUS.saut.zeta, dt);
      sautRestant = Math.max(0, sautRestant - dt);
    }
    corps.position.copy(posSous);
    if (!reduit) {
      corps.position.y += SOUS.bob.amplitude * Math.sin((DEUX_PI * t) / SOUS.bob.periode) + saut.x;
      corps.rotation.x = SOUS.roulis.amplitude * Math.sin((DEUX_PI * t) / SOUS.roulis.periode + SOUS.roulis.phase);
    } else {
      corps.rotation.x = 0;
    }
    corps.rotation.y = cap;
    corps.rotation.z = tangage;
    corps.visible = posSous.z >= SOUS.zCache;
    corps.updateMatrix();                              // la cible du clic et l'hélice suivent sans retard
    const v = vitesse.length();
    sm.setHelice(clamp((v - 0.6) / 4.4, 0, 1));          // régime lent du jeu à l'arrêt, plus vite quand il nage
    // regard : souris à chaque image (masque < 0,5) ; tactile au seul front d'appui
    if (souris && Number.isFinite(souris.x) && Number.isFinite(souris.y)) {
      if (tactile) { if (frontAppui) sm.regarder(souris.x, souris.y); }
      else if (masque < 0.5) sm.regarder(souris.x, souris.y);
    }
    sm.update(t, dt);
    if (luosh) {
      // tirs : en rafale tant que Luosh vit dans la fenêtre de tir et que le nez est sur lui ; regard « focus »
      const aligne = Math.abs(wrapPi(cap - capVise)) < 0.3;
      if (enCombat && luosh.etat === 'vivant' && uC >= COMBAT.tir0 && wVise > 0.9 && aligne && !sm.repli) {
        if (t >= prochainTir) {
          prochainTir = Math.max(prochainTir + 1 / COMBAT.cadence, t - 0.05);
          luosh.tirer(_nez.copy(sm.nez).applyMatrix4(corps.matrix), t);
        }
        if (t >= prochainFocus) { sm.setHumeur('focus', 1.2); prochainFocus = t + 1.0; }
      } else prochainTir = Math.max(prochainTir, t);
      // clin d'œil une fois retourné vers la caméra, Luosh éclaté (une fois par passage)
      const fenetreClin = (enCombat && uC >= COMBAT.clin) || (pM > P_COMBAT1 && p < D0);
      if (!fenetreClin && uC < COMBAT.clin - 0.08) clinFait = false;
      if (fenetreClin && !clinFait && luosh.etat === 'absent' && luosh.depuisEclat(t) > 0.5 && Math.abs(wrapPi(cap - capFace)) < 0.35) {
        clinFait = true;
        sm.setHumeur('wink', 1.0);
      }
      luosh.update(t, dt);
      // secousse de l'éclat : tout le monde du chapitre bouge un instant (le moteur pose la caméra)
      const s = luosh.secousse;
      if (!origineGroupe) origineGroupe = groupe.position.clone();
      if (s.lengthSq() > 0) { groupe.position.copy(origineGroupe).add(s); secoue = true; }
      else if (secoue) { groupe.position.copy(origineGroupe); secoue = false; }
    }
    ombres.poser(iSous, {
      x: corps.position.x, z: corps.position.z, h: corps.position.y - SOUS.demiHaut, rx: SOUS.ombre.rx, rz: SOUS.ombre.rz,
      k: SOUS.ombre.k * smoothstep(SOUS.zCache, SOUS.zOmbre, corps.position.z),
    });

    // 4. humeurs (§2.4) : les yeux ronds du jeu (yeuxDeBase) ; seuls le survol, le clic et l'éclair les changent un
    //    instant. Plus de « happy » à l'arrivée ni d'au revoir automatique (04/12 : « les vrais yeux originaux »).
    pPrec = p;

    // 5. ligne : allumage 0,6 s dès que le masque passe sous 0,6 après activer(+1), puis la queue du sous-marin
    if (attenteAllumage && masque < 0.6) { attenteAllumage = false; enAllumage = true; }
    if (enAllumage) {
      allumage = Math.min(1, allumage + dt / DUREE_ALLUMAGE);
      if (allumage >= 1) enAllumage = false;
    }
    // la pointe = la queue du sous-marin (paramètre amorti) dès qu'il a quitté la tenue d'arrivée ; avant, l'allumage
    // (en mouvement réduit, ou à l'arrêt, uQueue = uSous(p) : c'est la formule du §2.2.6)
    trait.setProgression(Math.min(1, Math.max(uT0 * easeOutCubic(allumage), uQueue > uT0 + 1e-6 ? uQueue : 0)));
    if (eclat > 0) {
      eclat = Math.max(0, eclat - dt / DUREE_ECLAT);
      if (estFn(trait.setEclat)) trait.setEclat(eclat);
    }
    trait.update(t, dt);
    avatarMonde.update(pM, dt);

    // 6. lumières : or[0] suit la pointe (l'hélice) ; or[1] = reflet d'accent (seuil survolé, puis écran actif)
    const rig = ctx.rig;
    if (rig && Array.isArray(rig.or)) {
      if (rig.or[0]) ctx.versMonde(trait.pointe(_v), rig.or[0].position);
      const L = rig.or[1];
      if (L) {
        let nouveau = 0;
        if (survolSortie) nouveau = 1;
        else if (Math.abs(p - STATIONS[1]) < SPILL.ecran.fenetre) nouveau = 2;
        else if (Math.abs(p - STATIONS[2]) < SPILL.ecran.fenetre) nouveau = 3;
        if (nouveau !== cas) {
          cas = nouveau;
          if (cas > 0) {
            // OMEGA (sombre) : l'accent de Vidéo (#7A0B12) est trop sombre pour une lumière : reflet rouge vif au survol
            L.color.set(cas === 1 ? ROUGE_VIF : ACCENT);
            ctx.versMonde(_w.fromArray(posSpill[cas]), L.position);
          }
        }
        const cibleI = cas === 1 ? SPILL.sortie.intensite : cas > 1 ? SPILL.ecran.intensite : 0;
        const lambda = cas === 1 ? SPILL.sortie.lambda : SPILL.ecran.lambda;
        spill = damp(spill, cibleI, lambda, dt);
        L.intensity = spill < 1e-3 ? 0 : spill;
      }
    }

    // 7. bulles (ambiantes + sillage), puis rayons tournés vers la caméra
    if (camera && estFn(camera.getWorldQuaternion)) camera.getWorldQuaternion(_qCam);
    const emettre = nSillage > 0 && !reduit && !sm.repli && corps.visible && v > BULLES.seuil;
    if (emettre) _helice.copy(sm.helice).applyMatrix4(corps.matrix);
    majBulles(t, dt, _qCam, emettre, emettre ? _helice : null);
    majRayons(_cam);
    majDecor(t);

    // 8. légende « MODÈLE 3D DU JEU » : s'efface quand le sous-marin part (cachée en repli)
    const op = (1 - smoothstep(0.23, 0.25, p)) * (sm.repli ? 0 : 1);
    matLegende.opacity = op;
    legende.visible = op > 0.001;

    // 9. seuil de sortie (champ plat en accent de près) ; ombres douces en dernier
    if (portail && estFn(portail.update)) portail.update(etat);
    if (estFn(ombres.update)) ombres.update();
  }

  // ============================================================ activer / desactiver
  function activer(sens) {
    actif = true;
    const enAvant = !(Number(sens) < 0);
    aSnapper = true;                                   // pose du sous-marin prise sans glisser, vitesse et saut à zéro
    pPrec = null;
    saut.x = 0; saut.v = 0; sautRestant = 0;
    vitesse.set(0, 0, 0);
    eclat = 0;
    if (estFn(trait.setEclat)) trait.setEclat(0);
    if (!enAvant || reduit) {
      // retour par l'arrière, ou mouvement réduit : ligne allumée d'emblée
      allumage = 1;
      attenteAllumage = false;
      enAllumage = false;
    } else {
      allumage = 0;
      attenteAllumage = true;
      enAllumage = false;
      trait.setProgression(0);
    }
    cas = 0;
    spill = 0;
    const L = ctx.rig && Array.isArray(ctx.rig.or) ? ctx.rig.or[1] : null;
    if (L) {
      L.color.set(ACCENT);
      L.distance = SPILL.distance;
      L.intensity = 0;
    }
    pressePrec = true;                                 // l'appui en cours (clic d'un saut) ne compte pas comme un tap
    uCPrec = null;                                     // arrivée au milieu du combat : Luosh n'y meurt pas, il est absent
    clinFait = false;
    prochainTir = 0; prochainFocus = 0;
    ecouter();
    // la légende de sortie est posée par update() (p ≥ 0,85)
  }

  function desactiver() {
    actif = false;
    taire();
    retirerAncre();
    survolSortie = false;
    if (portail) portail.setSurvol(false);
    attenteAllumage = false;
    enAllumage = false;
    cas = 0;
    spill = 0;
    saut.x = 0; saut.v = 0; sautRestant = 0;
    if (secoue && origineGroupe) { groupe.position.copy(origineGroupe); secoue = false; }
    // mort pas finie (saut ou défilement rapide vers 03) : on l'annule, sinon l'éclat partirait au retour
    if (luosh && luosh.etat === 'mourant') luosh.cacher();
    // les lumières du rig appartiennent déjà au chapitre suivant (son activer passe avant) : on n'y touche pas
  }

  // ============================================================ crochets lus par le moteur (local, §0.5 d)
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
  // pointe de la ligne une fois allumée, sous-marin posé, à la progression p (paysage) : le moteur cadre chaque
  // station avant même le premier passage (zone libre) ; même formule que update() (uQueue = uSous(p) à l'arrêt)
  function pointeTraitA(p, out) {
    return trait.pointA(Math.min(1, Math.max(uT0, uSous(p, false))), out && out.isVector3 ? out : new THREE.Vector3());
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
    if (portail) { try { portail.dispose(); } catch (e) { /* rien */ } portail = null; }
    try { sm.dispose(); } catch (e) { /* rien */ }   // libère aussi la bande et le faisceau détaché
    if (decor) { try { decor.dispose(); } catch (e) { /* rien */ } decor = null; }
    if (luosh) { try { luosh.dispose(); } catch (e) { /* rien */ } luosh = null; }
    for (const emp of emplacements) if (emp && estFn(emp.dispose)) { try { emp.dispose(); } catch (e) { /* rien */ } }
    emplacements.length = 0;
    try { ombres.dispose(); } catch (e) { /* rien */ }
    try { bulles.dispose(); } catch (e) { /* rien */ }
    for (const x of jetables) { try { x.dispose(); } catch (e) { /* rien */ } }
    jetables.length = 0;
    try { mats.dispose(); } catch (e) { /* rien */ }
    if (groupe.parent) groupe.parent.remove(groupe);
    groupe.clear();
  }

  if (estFn(ombres.update)) ombres.update();

  // ============================================================ API du chapitre (§2.8)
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
    impactEclair,
    portailEntree: { centre: [0, 3.45, 30], normale: [0, 0, -1], accent: ACCENT },
    portailSortie: { centre: [0, 3.45, Z_SORTIE], normale: [0, 0, -1], accent: accentSortie },
    sousMarin: sm,                                    // hors contrat : pour ?debug
  };
}

export default { meta, creer };
