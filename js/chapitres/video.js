// =====================================================================================
//  js/chapitres/video.js — Chapitre 03 « Vidéo & chaîne » : « La salle de montage » (lot VID, SPEC_MONDES §3).
//  OMEGA (sombre) : monde rouge foncé saturé (fond et brouillard #7A0B12, zones profondes #4A060B, panneaux #2A0407),
//  accents et tête de lecture #FF3B30, textes et chiffres blancs, police Outfit partout. Aucun sol, des ombres douces.
//  Trois stations, texte à gauche / droite / gauche (comme Code) :
//   - k0 : deux cartes de format (YouTube 16:9, TikTok 9:16) : page de chaîne et écran vertical, chiffres vrais
//     en tuiles à icône, lignes de cote, et un prisme ▶ qui flotte au-dessus ;
//   - k1 : une frise de montage à trois pistes (V2 HABILLAGE, V1 MONTAGE, A1 RYTHME) qui s'assemble au
//     défilement ; la ligne d'or devient sa règle et la tête de lecture rouge se tient sur la pointe ;
//   - k2 : un banc de trois moniteurs 16:9 (1 + 2) aux emplacements vides « Miniature à venir », barres de
//     progression rouges qui se remplissent au défilement ;
//   puis le seuil de sortie vers 04 Design & 3D.
//  OMEGA (04/12) : décor du monde (util/decor-video.js : icônes de créateur qui flottent, bokeh de studio, pellicules
//  qui défilent avec les miniatures), caméscope REC à k0, images clés en losange sur la frise, bouton « S'ABONNER »
//  cliqué à k2. Refonte de k0 (même jour) : bannière (sans le nom) et avatar de la chaîne, une icône par chiffre.
//  Contrat figé : SPEC_V3 §9.0 / SPEC_MONDES §0.3 (meta, creer(ctx) → membres du §3.13). Tout est construit en
//  coordonnées locales dans `groupe` (mètres, y vers le haut, le visiteur avance vers −z).
//  Programmes : aucun nouveau (MeshStandard instancié du kit, MeshBasic + carte TOUJOURS transparent, LineBasic
//  transparent, ombres du kit, seuil, Trait). Jamais de chiffre calculé ni de capture inventée.
// =====================================================================================

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp, damp, smoothstep, easeOutCubic, ressort } from '../util/anim.js';
import { creerTrait } from '../util/trait.js';
import { MONDES, ambianceStudio, creerMateriaux, creerOmbres, creerEmplacement } from '../util/studio.js';
import { creerPortail } from '../util/portail.js';
import { creerDecorVideo } from '../util/decor-video.js';
import { creerPlateau, geoArrondie, geoDalle, textureHalo } from '../util/plateau-video.js';
import { avatarDuMonde } from '../util/avatar.js?v=1912a';

// ================================================================ constantes générales

const DEUX_PI = Math.PI * 2;
// OMEGA (sombre) : charte « mode sombre » du 02/12. Jamais de rouge-brun boueux : les rouges restent saturés,
// les textes sont blancs (ou rose très clair pour les libellés), les filets blancs translucides.
const ACCENT = '#FF3B30';                 // rouge vif Vidéo : tête de lecture, aplats, repères, éclair
const ROUGE_TEXTE = '#FF9C94';            // libellés en capitales (texte du monde, lisible sur panneau sombre)
const TEXTE = '#FFFFFF';                  // textes et chiffres
const TEXTE_2 = '#F2CDC9';                // texte secondaire (noms de pistes, règle), rose très clair
const FOND_VIDEO = '#7A0B12';             // fond, brouillard et arrière-plan (= MONDES.video.fond)
const PROFOND = '#2A060C';                // zones plus profondes : couloirs, boîtes, tranches des panneaux
const PANNEAU = '#14060A';                // panneaux (faces des cartes, de la frise et des moniteurs)
const FOND_EMPLACEMENT = '#1A0306';       // cadre sombre des vignettes « Miniature à venir »
const FILET_EMPLACEMENT = '#FFD9D6';      // filet clair (tireté) des vignettes vides
const TEINTE_OMBRE = '#1A0205';           // ombres : rouge très sombre (jamais de brun)
const ROSE_CROIX = '#FF8A80';             // croix centrale et halo d'éclair (= MONDES.video.clair)
const FILET_CLAIR = 'rgba(255,255,255,0.16)';
const COULOIR = PROFOND;
const PISTE_LECTURE = 'rgba(255,255,255,0.18)';
const TIC_REGLE = 'rgba(255,255,255,0.40)';
const BORD_ROUGE = 'rgba(255,92,82,0.42)';
// OMEGA (17/12, demande de Paul : moins plat, plus vendeur) : plateau de tournage sombre, écrans lumineux
const PLATEAU = {
  couleurs: { nuit: '#0A0308', proche: '#33070E', lueur: '#FF2A2A', rose: '#FF2E88', sol: '#0C0306' },
  brume: '#26060C',
  // pied des écrans (x, z du chapitre) : leur reflet dans le sol verni
  flaques: [
    { x: 2.6, z: 9.1, largeur: 1.9, force: 0.42, teinte: '#FF2230' }, { x: 5.9, z: 8.7, largeur: 0.8, force: 0.34, teinte: '#25D6EE' },
    { x: -9, z: -12, largeur: 2.8, force: 0.36, teinte: '#FF3A55' }, { x: -9, z: -12, largeur: 1.0, force: 0.22, teinte: '#3DB8FF' },
    { x: 7.2, z: -34.8, largeur: 1.7, force: 0.40, teinte: '#FF2A3C' }, { x: 8.9, z: -33.1, largeur: 1.5, force: 0.36, teinte: '#3F78FF' },
  ],
};
const ACCENT_SUIVANT = '#8A1552';         // Design & 3D : champ de sortie (repli si MONDES manque, §0.5 f)
const ROSE_SORTIE = '#FF5FB0';            // OMEGA (sombre) : reflet au survol de la sortie = rose vif de Design
                                          // (l'accent #8A1552, très sombre, n'éclairerait presque pas)
const DECALAGE = 0.10;                    // décalage de cadre aux stations (§3.1)
const STATIONS = [0.22, 0.46, 0.69];
const COTES = ['gauche', 'droite', 'gauche'];   // côté du texte par station (§1)
const CADRE_TEXTE = [0.145, 0.765];       // hors de cette plage, décalage nul (§3.1)
const Z_SORTIE = -60;                     // plan du seuil de sortie (§3.7)
const DUREE_ALLUMAGE = 0.6;               // s (§3.6)
const DUREE_ECLAT = 0.4;                  // s : décroissance de l'éclat après une frappe (§3.7)
const SEUIL_ANCRE = 0.86;                 // légende « Suivant · 04 Design & 3D » posée à partir de p 0,86 (§3.7)
// Vus depuis k0, le banc et la sortie sont derrière la carte A (§3.12). Le moteur ne lance le rayon que contre les
// objets inscrits : une carte sans lien ne les arrêterait pas (survol « Voir la sélection » ou « Entrer · Design &
// 3D » sur la carte, clic qui saute ailleurs). Balayage Python des plans (paysage et portrait ; seule la position de
// la caméra en décide) : banc couvert de p 0 à 0,288, sortie de 0,107 à 0,270. Ils ne sont inscrits qu'en dehors.
const FIN_CARTE_A = 0.30;

// Relations du pli (§0.5 e) : H = 1,35 · hauteurVh ; les valeurs de p sont calculées, jamais écrites en dur
const H_VH = 270 * 1.35;
const P_ARR = 27 / H_VH;                  // pose d'arrivée du pli (u = 1), tenue à plat
const P_BL0 = 45 / H_VH;                  // fin du fondu d'arrivée
const P_BL1 = 1 - 45 / H_VH;              // début du fondu de sortie
const P_EXI = 1 - 27 / H_VH;              // pose de départ du pli (u = 0)

// Reflet d'accent or[1] (§3.1) : par station, devant le sujet ; survol de la sortie : rose Design
const SPILL = { intensite: 2.0, distance: 7, fenetre: 0.06, lambda: 6, sortie: 3.0, lambdaSortie: 8, retour: 0.002 };
const SPILL_STATIONS = [[3.400, 4.400, 10.990], [-7.586, 2.800, -10.586], [6.586, 4.700, -32.586]];
const SPILL_SORTIE = [0, 3.45, -58];

// ================================================================ meta (§3.1, §1)
export const meta = {
  id: 'video', index: 3, numero: '03', nom: 'Vidéo & chaîne', libelle: 'VIDÉO & CHAÎNE', lettre: '',
  hauteurVh: 270, stations: [0.125, 0.22, 0.46, 0.69], contenu: [0.08, 0.745], raccord: null, decalageCadre: 0.10,
  accent: '#7A0B12', fond: '#7A0B12',     // OMEGA (sombre) : signature du monde = MONDES.video (masques, portail)
  // OMEGA (06/12) : sujets de chaque station (noms de maillages) ; le moteur les garde hors du texte et dans l'écran
  sujetsStations: [
    null,                                  // ouverture : l'avatar en énorme et le titre (OMEGA, 18/12)
    ['video-carte-corps-0', 'video-carte-corps-1', 'video-tuile-corps-0', 'video-tuile-corps-2', 'video-tuile-corps-3'],
    ['video-frise-zone'],                  // la frise dépliée, fixe (le cadre visible part de l'échelle 1e-4)
    ['video-moniteur-corps-1', 'video-moniteur-corps-2', 'video-moniteur-corps-3', 'video-abonner-corps'],
  ],
};

// ================================================================ scène (coordonnées locales)

// Ligne d'or (§3.6) : segments à 0°, 45° et 90° en plan ; 1 = début, 14 = fin, 15 = caché derrière le champ
const POINTS_TRAIT = [
  [0, 2.25, 30], [0, 2.25, 22], [0, 2.25, 19], [0, 1.0, 16], [0, 1.0, 6],
  [-13.429, 1.0, -7.429], [-10.541, 1.0, -10.317], [-6.596, 1.0, -14.263], [10.005, 1.0, -30.864],
  [9.061, 1.0, -31.808], [5.808, 1.0, -35.061], [0, 1.0, -40.869], [0, 1.0, -50],
  [0, 2.25, -53], [0, 2.25, -56], [0, 2.25, -64],
];
const I_DEBUT = 1, I_FIN = 14;
const I_ALLUMAGE = 4;                     // cible de l'allumage (0, 1, 6)
const I_REGLE = [6, 7];                   // R0 → R1 : la règle de la frise
const IMPACT = [0, 1.0, 14];              // point d'impact de l'éclair d'arrivée (§3.7)
const ANCRE_SORTIE = [-1.98, 0.475, Z_SORTIE];
// U(p) (§3.6) : linéaire par morceaux en s = U·L ; les s sont relus sur le Trait (uDe · longueur)
const P_U = [P_ARR, P_BL0, 0.22, 0.39, 0.46, 0.53, 0.63, 0.69, 0.75, P_BL1, P_EXI];

// Repères des trois groupes (§3.2) : rotation.y = r ; x′ = (cos r, 0, −sin r), normale = (sin r, 0, cos r)
const G0 = { origine: [3.72, 3.86, 9.0], ry: -0.10, echelle: 1.08 };            // cartes de format (k0)
const G1 = { origine: [-9.0, 2.45, -12.0], ry: Math.PI / 4 };  // frise de montage (k1)
const G2 = { origine: [8.0, 4.2, -34.0], ry: -Math.PI / 4 };   // banc de moniteurs (k2)

// ---------------------------------------------------------------- k0 : cartes de format (§3.3)
const EPAISSEUR_CARTE = 0.06;             // face avant à z′ +0,03
const Z_FACE_CARTE = 0.031;
// OMEGA (04/12, refonte) : la carte YouTube devient une page de chaîne (bannière SANS le nom, avatar, logo,
// « Chaîne YouTube », pastille calendrier « DEPUIS 2018 », une tuile par chiffre avec son icône) ; la carte TikTok,
// un écran vertical (logo, pictos, tuile « abonnés », barre de lecture). Le bloc des gains et ses pièces n'existent
// plus : les 3 000 € ont leur tuile sur la page. Mètres depuis le coin haut-gauche de chaque carte.
const CARTES = [
  { nom: 'YouTube', largeur: 3.84, hauteur: 2.16, x: -1.02, toile: [1024, 576], lien: 'youtube', libelleLien: 'Ouvrir la chaîne YouTube',
    tuiles: [{ cle: 'youtubeAbonnes', libelle: 'ABONNÉS', icone: 'abonnes' }, { cle: 'youtubeVideos', libelle: 'VIDÉOS', icone: 'videos' },
      { cle: 'youtubeVues', libelle: 'VUES', icone: 'vues' }, { cle: 'youtubeGains', libelle: 'GAGNÉS', icone: 'gains' }] },
  { nom: 'TikTok', largeur: 1.62, hauteur: 2.88, x: 2.13, toile: [576, 1024], lien: 'tiktok', libelleLien: 'Ouvrir le compte TikTok',
    tuiles: [{ cle: 'tiktokAbonnes', libelle: 'ABONNÉS', icone: 'tiktok' }] },
];
// images de la chaîne (déjà dans assets/) ; de la bannière, seuls le ciel (gauche) et les personnages (droite) sont
// repris, en fractions de la largeur source : le nom, au milieu, n'est jamais montré
const IMAGES_CHAINE = { avatar: 'assets/alpha-logo-460.webp', banniere: 'assets/alpha-banniere-bande.webp' };
const BANNIERE_SRC = { ciel: [0, 0.28], perso: [0.625, 1.0], fondu: 0.2 };
const PAGE = {
  banniere: { x: 0.08, y: 0.08, l: 3.68, h: 0.58, r: 0.07 },
  avatar: { cx: 0.60, cy: 0.70, r: 0.33, anneau: 0.045 },
  logo: { x: 1.10, cy: 0.90, l: 0.31, h: 0.22 },          // logo YouTube : rectangle arrondi rouge, triangle blanc
  nom: { x: 1.53, cy: 0.90, px: 0.165 },                   // « Chaîne YouTube » (jamais le nom de la chaîne)
  pastille: { droite: 3.74, cy: 0.90, h: 0.21, px: 0.085, cal: 0.12, pad: 0.075, ecart: 0.055 },   // au bout de la ligne du nom
  vignettes: { x: 0.10, y: 1.17, l: 1.16, h: 0.6525, ecart: 0.08 },   // les trois dernières vidéos (vraies miniatures)
};
const PROFIL = {
  logo: { cx: 0.70, cy: 1.02, h: 0.98 },                   // note TikTok (cyan, rose, blanc)
  pictos: { x: 1.33, y0: 1.20, pas: 0.28, taille: 0.17 },  // cœur, bulle, partage : pictos seuls, aucun nombre
};
// OMEGA (17/12) : les chiffres sont des plaques en relief, posées devant les écrans ; ils se comptent à l'arrivée.
// Largeurs calculées sur le texte (même taille de chiffre partout) ; l : largeur totale de la rangée YouTube (m).
const PLAQUES = {
  // OMEGA (18/12) : 4 plaques YouTube (le nombre de vidéos en plus) : rangée élargie de 3,96 à 4,30 m
  y: -1.30, z: 0.26, h: 0.88, ep: 0.12, r: 0.13, pad: 0.15, ecart: 0.09, l: 4.30, lTiktok: 1.50, chiffreMax: 0.40, case: [512, 340],
  icone: 0.27, libelle: 0.095, duree: 1.35, entree: 0.11, oubli: 0.42,
  teintes: {
    abonnes: ['#FF5A4E', '#D3081F', '#FF3B30'], videos: ['#FF8A4C', '#C2380C', '#FF6A2B'], vues: ['#FF5C9E', '#B4104F', '#FF3D8A'],
    gains: ['#FFD95E', '#F39200', '#FFB020'], tiktok: ['#3A3D4C', '#12131A', '#25F4EE'],
  },
};
const BOUTON_LECTURE = { l: 1.28, h: 0.90, ep: 0.30, r: 0.26, position: [-2.66, 1.34, 0.42], rotation: [0.06, 0.32, 0.09], bob: 0.06, periode: 6 };
const ROUGE_YOUTUBE = '#FF0000', TIKTOK_CYAN = '#25F4EE', TIKTOK_ROSE = '#FE2C55', OR_ENCRE = '#3A2300';
// Caméscope qui « filme » le visiteur, à droite de la carte TikTok (repère du groupe des cartes)
const CAMESCOPE = { position: [3.18, 1.98, 0.15], echelle: 1.35, visee: [7, -1.2, 0], bob: 0.08, periode: 7, pan: 0.14, rec: 0.7 };
// OMEGA (04/12) : images clés en losange sur les clips de la frise (x des pistes, dans les clips) ; bouton
// « S'ABONNER » sous le petit moniteur de droite du banc, cliqué par un curseur toutes les `cycle` secondes
const CLES = { rayon: 0.068, z: 0.082, aplat: 0.5, pistes: { V2: [-1.98, -1.30, 1.32, 1.98] } };
// (le curseur arrive et repart par la droite, à hauteur du bouton : la ligne jaune passe juste en dessous)
const ABONNER = { position: [1.28, -2.79, 0.22], l: 1.46, h: 0.38, p: 0.12, toile: [512, 266], cycle: 8,
  curseurDepart: [1.32, -0.02, 0.30], curseurClic: [0.55, 0.0, 0.095], curseurFin: [1.28, 0.12, 0.30] };
const OMBRE_CARTES = { x: 3.6, z: 9.0, h: 2.16, rx: 6.2, rz: 1.0, k: 0.18 };
const OMBRE_PRISME = { x: 0.95, z: 9.2, h: 5.286, rx: 0.9, rz: 0.5, k: 0.22 };

// ---------------------------------------------------------------- k1 : la frise (§3.4)
// G1 → F (pivot au milieu du bord gauche, échelle uniforme) → C (mêmes coordonnées que G1)
const FRISE = { l: 6.84, h: 3.10, y: -0.15, gauche: -3.42, haut: 1.40, bas: -1.70, toile: [1024, 464],
  pivot: [-3.42, -0.15, 0], ombre: [0.12, -0.37, -0.25] };
const X_PISTE = [-2.28, 3.30];            // début et fin des pistes (règle : 1 m = 1 s)
const CLIP = { h: 0.46, r: 0.06, ep: 0.06, z: 0.010 };
const PISTES = [
  { code: 'V2', nom: 'HABILLAGE', y: 0.75, debut: 0.39, teinte: '#FF3D8A', textes: ['TITRE', 'ZOOM'], clips: [[-2.10, -1.18], [1.20, 2.10]] },
  { code: 'V1', nom: 'MONTAGE', y: 0.09, debut: 0.35, teinte: '#FFFFFF', h: 0.54, images: true,
    clips: [[-2.28, -1.18], [-1.12, -0.50], [-0.44, 0.51], [0.57, 1.05], [1.11, 2.29], [2.35, 3.30]] },
  { code: 'A1', nom: 'RYTHME', y: -0.57, debut: 0.37, teinte: '#1EA7FF', onde: true,
    clips: [[-2.28, -0.50], [-0.44, 1.05], [1.11, 3.30]] },
];
const DUREE_PISTE = 0.04;                 // chaque étape s'assemble sur 0,04 de p
const CADRE_ASSEMBLAGE = [0.33, 0.37];
// Forme d'onde (A1) : barres sur les clips, pics sur les coupes de V1 (repère décoratif, pas une mesure)
const ONDE = { x0: -2.22, pas: 0.07, pasBasse: 0.14, marge: 0.06, largeur: 0.03, profondeur: 0.012, z: 0.076,
  coupes: [-1.15, -0.47, 0.54, 1.08, 2.32] };
// Tête de lecture : polygone (repère propre, y vers le haut depuis la ligne), extrudé
const TETE = {
  polygone: [[-0.0175, 0], [0.0175, 0], [0.0175, 2.963], [0.12, 3.04], [0.12, 3.21], [-0.12, 3.21], [-0.12, 3.04], [-0.0175, 2.963]],
  ep: 0.035, y: -1.45, z: 0.10,
};
// OMEGA (17/12) : écran d'aperçu au-dessus de la frise : l'image du clip sous la tête de lecture
const APERCU = { l: 2.96, h: 1.72, r: 0.11, y: 2.40, marge: 0.07 };
const MONTAGE = { cellule: [512, 288], bandeau: 64 };   // atlas : trois miniatures, puis les libellés des titres
const TIMECODE = { l: 0.88, h: 0.22, position: [-2.86, 1.26, 0.010], toile: [512, 128] };
const RESSORT_TETE = { raideur: 120, zeta: 0.8 };
const DUREE_TAP = 1.5;                    // s : le doigt tient la tête de lecture
const OMBRES_FRISE = [[-10.697, -10.303], [-9.0, -12.0], [-7.303, -13.697]];
const OMBRE_FRISE = { h: 0.75, rx: 2.6, rz: 2.6, k: 0.16 };

// ---------------------------------------------------------------- k2 : moniteurs « à la une » (§3.5)
const EPAISSEUR_MONITEUR = 0.08;          // face avant à z′ +0,04
const RAYON_MONITEUR = 0.09;
// lueur de chaque écran, prise dans sa miniature : [teinte, force, décalage x]
const LUEURS_BANC = [[['#FF1F2E', 0.72, -1.1], ['#2F55FF', 0.80, 1.1]], [['#FF4A58', 0.28, 0]], [['#FF8A3D', 0.26, 0]]];
const Z_CHROME = 0.041, Z_EMPLACEMENT = 0.046, Z_REMPLISSAGE = 0.045;
const PX_M = 204.8;                       // px/m des faces de moniteur (pleine résolution)
const M_GRAND = {
  l: 5.00, h: 3.26, toile: [1024, 668], slot: { l: 4.80, h: 2.70, y: 0.18 },
  remplissage: { x: -2.34, y: -1.32, longueur: 4.68, h: 0.022 }, piste: { x0: -2.34, x1: 2.34, y: -1.32, h: 0.014 },
  rangee: { y: -1.52, tri: 0.10, xTri: -2.36, pxIndex: 0.085, xIndex: -2.16, pxTitre: 0.12, xTitre: -1.86, xFin: 2.40 },
};
const M_PETIT = {
  l: 2.50, h: 1.665, toile: [512, 341], slot: { l: 2.32, h: 1.305, y: 0.10 },
  remplissage: { x: -1.10, y: -0.68, longueur: 2.20, h: 0.016 }, piste: { x0: -1.10, x1: 1.10, y: -0.68, h: 0.012 },
  rangee: { y: -0.79, tri: 0.06, xTri: -1.13, pxIndex: 0.055, xIndex: -1.01, pxTitre: 0.075, xTitre: -0.82, xFin: 1.16 },
};
const MONITEURS = [
  { position: [0, 0.9325, 0], def: M_GRAND },
  { position: [-1.28, -1.73, 0], def: M_PETIT },
  { position: [1.28, -1.73, 0], def: M_PETIT },
];
const BANC = { l: 5.06, h: 5.125 };       // emprise du banc (ombre de carte)
const OMBRES_BANC = [[6.869, -35.131], [8.0, -34.0], [9.131, -32.869]];
const OMBRE_BANC = { h: 1.64, rx: 2.4, rz: 2.4, k: 0.16 };
const REMPLISSAGE = { debut: 0.60, ecart: 0.02, duree: 0.14 };

// ================================================================ caméra (§3.8)

const PLANS = [
  { p: 0.000, position: [0, 3.45, 26], cible: [0, 3.45, 2], fov: 34 },
  { p: P_ARR, position: [0, 3.45, 26], cible: [0, 3.45, 2], fov: 34 },                 // pose d'arrivée du pli
  { p: P_BL0, position: [0.6, 3.6, 24.8], cible: [1.4, 3.45, 4.0], fov: 34 },          // fin du fondu d'arrivée
  { p: 0.22, position: [2.302, 3.65, 21.935], cible: [3.6, 3.75, 9.0], fov: 34 },      // k0 · texte à gauche
  { p: 0.34, position: [-2.6, 3.6, 8.0], cible: [-8.5, 2.9, -8.0], fov: 34 },
  { p: 0.46, position: [1.253, 3.95, -3.161], cible: [-8.293, 3.08, -12.707], fov: 34 }, // k1 · texte à droite
  { p: 0.575, position: [-2.2, 3.7, -13.5], cible: [-4.3, 3.6, -37.5], fov: 34 },
  { p: 0.625, position: [-2.3, 4.2, -19.5], cible: [8.0, 4.3, -33.0], fov: 34 },
  { p: 0.69, position: [-1.899, 4.6, -24.808], cible: [7.646, 4.47, -34.354], fov: 34 }, // k2 · texte à gauche
  // départ : en retrait, le banc encore à droite et la pointe (point 10) au centre bas ; la sortie suit
  { p: 0.75, position: [-1.5, 4.4, -28.0], cible: [6.5, 3.5, -35.5], fov: 34 },
  { p: P_BL1, position: [0, 3.45, -48], cible: [0, 3.45, -72], fov: 34 },              // 12 m avant le seuil
  { p: P_EXI, position: [0, 3.45, -52], cible: [0, 3.45, -76], fov: 34 },              // pose de départ du pli
  { p: 1.000, position: [0, 3.45, -52.5], cible: [0, 3.45, -76.5], fov: 34 },
];
// Portrait : texte dans une feuille basse d'environ 40vh, sujets dans les 55 % du haut ; le reste comme en paysage
const RETOUCHES_PORTRAIT = [
  { p: 0.22, position: [2.07, 4.05, 24.25], cible: [3.55, 1.25, 9.0] },
  { p: 0.46, position: [1.607, 4.1, -1.393], cible: [-9.0, 0.10, -12.0] },
  { p: 0.625, position: [-2.3, 4.2, -19.5], cible: [8.0, 3.0, -33.0] },
  { p: 0.69, position: [-1.192, 4.8, -24.808], cible: [8.0, 2.045, -34.0] },
  { p: 0.75, position: [-2.0, 4.8, -27.5], cible: [6.5, 1.7, -33.6] },  // banc en haut, pointe (point 10) à gauche
];
const PLANS_PORTRAIT = PLANS.map((k) => {
  const r = RETOUCHES_PORTRAIT.find((x) => Math.abs(x.p - k.p) < 1e-6);
  return r ? { p: k.p, position: r.position, cible: r.cible, fov: k.fov } : k;
});
const copierPlan = (k) => ({ p: k.p, position: k.position.slice(), cible: k.cible.slice(), fov: k.fov });

// ================================================================ décor du monde (OMEGA, 04/12 ; util/decor-video.js)
// Boîtes [x0, x1, y0, y1, z0, z1] en coordonnées du chapitre. Les icônes restent à 3,4 m du trajet de la caméra
// et à 2,4 m des lignes de vue des stations ; jamais dans les sujets (cartes, frise, banc, seuil).
const DECOR = {
  icones: [
    // regard : caméra de la station qui cadre la zone (sinon la plus proche des `regards`)
    { boite: [8.5, 13, 1.5, 7.5, 1, 12], n: 4, regard: [2.302, 3.65, 21.935] },      // à droite des cartes (k0)
    { boite: [-1, 10, 7.2, 10, -4, 5], n: 3, regard: [2.302, 3.65, 21.935] },        // au-dessus, derrière les cartes
    { boite: [-14, -6.5, 1.2, 7.5, 8, 24], n: 3 },                                   // à gauche de l'arrivée
    { boite: [-21, -13, 0.8, 8, -25, -9], n: 5, regard: [1.253, 3.2, -3.161] },      // derrière la frise (k1)
    { boite: [-15, -4, 6.5, 9.5, -21, -7], n: 2, regard: [1.253, 3.2, -3.161] },     // au-dessus de la frise
    { boite: [5, 13, 1.2, 8, -25, -12], n: 3 },                                      // à droite, entre k1 et k2
    { boite: [12, 19, 1.2, 9, -45, -28], n: 5, regard: [-1.899, 4.6, -24.808] },     // derrière le banc (k2)
    { boite: [10.5, 15, 1.5, 8.5, -40, -31], n: 4, regard: [-1.899, 4.6, -24.808] }, // à droite du banc (k2), dans le champ
    { boite: [-12, -5, 1.2, 8, -47, -28], n: 3 },                                    // à gauche, vers la sortie
    { boite: [-10, 10, 6.3, 9.2, -59, -50], n: 2, regard: [0, 3.45, -48] },          // autour du seuil
  ],
  interdits: [
    [0, 9.0, 0.8, 6.6, 7.0, 11.5],                    // cartes et caméscope (k0)
    [-12.2, -5.8, 0.4, 6.4, -15.2, -8.8],             // frise et aperçu (k1)
    [5.6, 10.4, 0.4, 7.4, -36.6, -31.4],              // banc (k2)
    [-3.2, 3.2, 0, 7.2, -62, -57],                    // seuil de sortie
  ],
  // [caméra, sujet, demi-taille du sujet en m] : tube autour de la ligne + cône de la taille du sujet (paysage et
  // portrait) ; aucune icône n'y passe, ni devant ni derrière le sujet à l'écran
  vues: [
    [[2.302, 3.65, 21.935], [-4.0, 3.2, 9.0], 2.6],    // bloc de texte de la première station
    [[2.302, 3.65, 21.935], [3.8, 3.4, 9.0], 4.0], [[2.252, 4.3, 22.433], [3.8, 3.0, 9.0], 4.0],
    [[1.253, 3.2, -3.161], [-9.0, 2.45, -12.0], 3.8], [[1.607, 3.4, -1.393], [-9.0, 2.0, -12.0], 3.8],
    [[-1.899, 4.6, -24.808], [8.0, 4.2, -34.0], 3.4], [[-1.192, 4.8, -24.808], [8.0, 3.4, -34.0], 3.4],
    [[0, 3.45, -48], [0, 3.45, -60], 2.6],
  ],
  regards: [[0, 3.45, 26], [2.302, 3.65, 21.935], [-2.6, 3.6, 8.0], [1.253, 3.2, -3.161], [-2.2, 3.7, -13.5],
    [-1.899, 4.6, -24.808], [0, 3.45, -48]],
  // pellicules : une derrière chaque station, au-dessus de son sujet, tournée vers la caméra de la station
  pellicules: [
    { centre: [5.2, 10.0, -3.0], regard: [2.302, 3.65, 21.935], longueur: 14, rayon: 16, inclinaison: -0.05, onde: 0.25 },
    { centre: [-16.5, 10.4, -19.5], regard: [1.253, 3.2, -3.161], longueur: 12, rayon: 14, inclinaison: 0.05, onde: 0.25 },
    { centre: [17.0, 11.2, -44.0], regard: [-1.899, 4.6, -24.808], longueur: 14, rayon: 16, inclinaison: -0.04, onde: 0.25 },
  ],
};

// ================================================================ petits outils

const estFn = (f) => typeof f === 'function';
const rien = () => {};
const AXE_Y = new THREE.Vector3(0, 1, 0);
const UN = new THREE.Vector3(1, 1, 1);

// Données (§3.2) : jamais de chiffre calculé, arrondi ou animé ; jamais le nom de la chaîne
const txt = (v) => String(v ?? '').trim();
const fig = (v) => txt(v).replace(/\s+/g, '\u00a0');
const lienOk = (u) => /^https?:\/\//i.test(txt(u));
const ouvrir = (u) => window.open(u, '_blank', 'noopener,noreferrer');

function accentDe(id, defaut) {
  const m = MONDES && typeof MONDES === 'object' ? MONDES[id] : null;
  return m && typeof m.accent === 'string' && m.accent ? m.accent : defaut;
}

function matriceDe(origine, ry) {
  return new THREE.Matrix4().compose(
    new THREE.Vector3().fromArray(origine), new THREE.Quaternion().setFromAxisAngle(AXE_Y, ry), UN);
}

function stationProche(p) {
  let k = 0, d = Infinity;
  for (let i = 0; i < STATIONS.length; i++) {
    const e = Math.abs(p - STATIONS[i]);
    if (e < d) { d = e; k = i; }
  }
  return k;
}

// OMEGA (sombre) : Outfit partout (règle du propriétaire), y compris les chiffres et les timecodes.
// Libellés, codes de piste, timecode : Outfit 500 ; chiffres et titres : Outfit 600.
function police(px) {
  return `500 ${Math.max(6, px).toFixed(1)}px "Outfit", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
}

function policeTitre(px) {
  return '600 ' + px + 'px "Outfit", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
}

// Polices des textures : Outfit 500 et 600 (feuille Google Fonts de la page), 2,5 s au plus
const SPECS_POLICES = ['500 26px "Outfit"', '600 32px "Outfit"'];
let promessePolice = null;
function chargerPolice() {
  if (promessePolice) return promessePolice;
  promessePolice = (async () => {
    try {
      if (typeof document !== 'undefined' && document.fonts && estFn(document.fonts.load)) {
        await Promise.race([
          Promise.all([
            document.fonts.load(SPECS_POLICES[0], 'ABONNÉS YOUTUBE TIKTOK V1 V2 A1 MONTAGE 00:00:05:14 16:9 · À LA UNE').catch(() => null),
            document.fonts.load(SPECS_POLICES[1], 'YouTube TikTok 0123456789,k … Miniature').catch(() => null),
          ]),
          new Promise((ok) => setTimeout(ok, 2500)),
        ]);
      }
    } catch (e) { /* repli : polices du système */ }
  })();
  return promessePolice;
}

// Redessine les textures texte quand une police arrive après la construction (filet, comme studio.js)
function apresPolice(spec, fn) {
  try {
    const f = typeof document !== 'undefined' ? document.fonts : null;
    if (!f || typeof f.check !== 'function' || typeof f.load !== 'function' || f.check(spec)) return;
    f.load(spec).then(() => { try { fn(); } catch (e) { /* rien */ } }, () => {});
  } catch (e) { /* rien */ }
}

// Toile en unités « logiques » à pixels carrés sur la surface 3D : W × H logiques → l × h pixels réels.
// La transformation compense le rapport de la toile et la demi-résolution en basse.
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

// Forme de dalle arrondie centrée sur l'origine (coins quadratiques), comme le cadre de portail.js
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

// Police ajustée pour tenir dans une largeur (renvoie la taille retenue)
function ajusterPolice(g, txt, pxMax, largeurMax) {
  let px = pxMax;
  g.font = police(px);
  const w = g.measureText(txt).width;
  if (w > largeurMax && w > 0) { px = Math.max(8, px * largeurMax / w); g.font = police(px); }
  return px;
}

// Texte espacé (libellés en capitales, interlettrage comme l'interface). OMEGA (sombre) : Outfit est une police
// proportionnelle : chaque lettre avance de sa propre largeur mesurée (cw ne sert plus que de repli).
function texteEspace(g, txt, x, y, cw, esp) {
  let cx = x;
  for (let k = 0; k < txt.length; k++) {
    g.fillText(txt[k], cx, y);
    cx += (g.measureText(txt[k]).width || cw) + esp;
  }
}

// Largeur d'un texte espacé tel que texteEspace le dessine (police déjà posée)
function largeurEspacee(g, txt, cw, esp) {
  let w = 0;
  for (let k = 0; k < txt.length; k++) w += (g.measureText(txt[k]).width || cw) + esp;
  return txt.length ? w - esp : 0;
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

// Ombre de carte : rectangle arrondi flou, teinte chaude, alpha seul ; 256 × 128 (basse : moitié).
// Le rectangle occupe OMBRE_FX × OMBRE_FY de la toile, le flou remplit la marge.
const OMBRE_FX = 0.84, OMBRE_FY = 0.68;
function textureOmbreCarte(ctx, basse, teinte) {
  const W = basse ? 128 : 256, H = basse ? 64 : 128;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d');
  const px = (W * (1 - OMBRE_FX)) / 2, py = (H * (1 - OMBRE_FY)) / 2;
  // la forme est dessinée hors toile : seule son ombre portée (floue) y tombe
  g.shadowColor = teinte;
  g.shadowBlur = H * 0.12;
  g.shadowOffsetX = W * 2;
  g.fillStyle = teinte;
  rectArrondi(g, px - W * 2, py, W - 2 * px, H - 2 * py, H * 0.06);
  g.fill();
  return texCanvas(canvas, ctx);
}

// Texte coupé avec « … » pour tenir dans une largeur (police déjà posée)
function couperTexte(g, t, largeurMax) {
  if (!t || g.measureText(t).width <= largeurMax) return t;
  let s = t;
  while (s.length > 1 && g.measureText(s + '…').width > largeurMax) s = s.slice(0, -1);
  return s.trimEnd() + '…';
}

function interlettrage(g, valeur) {
  if ('letterSpacing' in g) g.letterSpacing = valeur;
}

// Hauteur de la forme d'onde (§3.4) : pics sur les coupes de V1
function hauteurOnde(x) {
  let s = 0;
  for (const c of ONDE.coupes) s += 0.18 * Math.exp(-(((x - c) / 0.12) ** 2));
  return Math.min(0.40, 0.05 + 0.22 * Math.abs(Math.sin(1.7 * x + 0.6) * Math.sin(4.3 * x + 1.1)) + s);
}

// Positions x′ des barres : dans un clip de A1, à 0,06 au moins de ses bouts (tolérance de flottant)
function barresOnde(pas) {
  const clips = PISTES.find((pi) => pi.onde).clips;
  const out = [];
  for (let j = 0; ; j++) {
    const x = ONDE.x0 + pas * j;
    if (x > X_PISTE[1] + 1e-6) break;
    if (clips.some(([a, b]) => x >= a + ONDE.marge - 1e-6 && x <= b - ONDE.marge + 1e-6)) out.push(x);
  }
  return out;
}

// Timecode hh:mm:ss:ff à 25 images/s ; T = x + 2,28 s (règle : 1 m = 1 s)
const deux = (n) => String(n).padStart(2, '0');
function timecode(x) {
  const T = clamp(x - X_PISTE[0], 0, X_PISTE[1] - X_PISTE[0]);
  const total = Math.floor(T);
  const ff = Math.floor((T - total) * 25);
  return deux(Math.floor(total / 3600)) + ':' + deux(Math.floor(total / 60) % 60) + ':' + deux(total % 60) + ':' + deux(ff);
}

// ================================================================ dessins des textures

// ---------------------------------------------------------------- k0 : page de chaîne et écran TikTok (refonte 04/12)

// Image même origine, chargée par onload (comme delta.js : img.decode() ne se résout pas dans un onglet en fond)
function chargerImageChaine(url) {
  return new Promise((ok, ko) => {
    const im = new Image();
    im.decoding = 'async';
    im.onload = () => ok(im);
    im.onerror = () => ko(new Error('image ' + url));
    im.src = url;
  });
}

// Bannière recomposée une fois, à la résolution de la source : ciel en miroir alterné, personnages à droite au bord
// gauche fondu. Le nom de la chaîne, au milieu de l'image, n'est jamais repris.
function composerBanniere(img, rapport) {
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  if (!(iw > 0 && ih > 0)) return null;
  const H = ih, W = Math.max(2, Math.round(ih * rapport));
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d');
  const S = BANNIERE_SRC;
  const sx0 = S.ciel[0] * iw, cw = (S.ciel[1] - S.ciel[0]) * iw;
  const px0 = S.perso[0] * iw, pw = Math.min(W, (S.perso[1] - S.perso[0]) * iw);
  const fondu = pw * S.fondu;
  for (let i = 0, x = 0; x < W - pw + fondu; i++, x += cw) {
    if (i % 2) {
      g.save();
      g.translate(x + cw, 0);
      g.scale(-1, 1);
      g.drawImage(img, sx0, 0, cw, ih, 0, 0, cw, H);
      g.restore();
    } else {
      g.drawImage(img, sx0, 0, cw, ih, x, 0, cw, H);
    }
  }
  const cp = document.createElement('canvas');
  cp.width = Math.max(2, Math.round(pw));
  cp.height = H;
  const gp = cp.getContext('2d');
  gp.drawImage(img, px0, 0, pw, ih, 0, 0, cp.width, H);
  gp.globalCompositeOperation = 'destination-in';
  const gr = gp.createLinearGradient(0, 0, fondu, 0);
  gr.addColorStop(0, 'rgba(0,0,0,0)');
  gr.addColorStop(1, 'rgba(0,0,0,1)');
  gp.fillStyle = gr;
  gp.fillRect(0, 0, cp.width, H);
  g.drawImage(cp, W - cp.width, 0);
  return cv;
}

// Fond commun des deux cartes : dégradé sombre (un ton plus clair en haut), filet rouge vif
function fondCarte(g, W, H) {
  g.clearRect(0, 0, W, H);
  const gr = g.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, '#3B0A12');
  gr.addColorStop(0.55, '#1B070C');
  gr.addColorStop(1, PANNEAU);
  g.fillStyle = gr;
  g.fillRect(0, 0, W, H);
}
// liseré lumineux d'un écran à coins arrondis : vif en haut, éteint en bas
function lisere(g, W, H, r, haut, bas) {
  const gr = g.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, haut);
  gr.addColorStop(1, bas);
  g.strokeStyle = gr;
  g.lineWidth = 4;
  rectArrondi(g, 2, 2, W - 4, H - 4, r - 2);
  g.stroke();
}
// image en remplissage (« cover ») dans un rectangle
function couvrir(g, im, x, y, l, h) {
  const iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height;
  if (!(iw > 0 && ih > 0)) return;
  const k = Math.max(l / iw, h / ih), sw = l / k, sh = h / k;
  g.drawImage(im, (iw - sw) / 2, (ih - sh) / 2, sw, sh, x, y, l, h);
}

// Plaque chiffrée (case de l'atlas, logique en mètres × K) : dégradé de couleur, reflet, icône, libellé, chiffre
function dessinerPlaque(g, x0, y0, K, l, h, plaque, texte, s) {
  const M = (m) => m * K, P = PLAQUES, or = plaque.icone === 'gains';
  const [clair, fonce] = P.teintes[plaque.icone];
  g.save();
  g.translate(x0, y0);
  g.beginPath(); g.rect(0, 0, M(l), M(h)); g.clip();
  const gr = g.createLinearGradient(0, 0, M(l) * 0.55, M(h));
  gr.addColorStop(0, clair); gr.addColorStop(1, fonce);
  g.fillStyle = gr; g.fillRect(0, 0, M(l), M(h));
  // reflet oblique
  g.fillStyle = 'rgba(255,255,255,0.13)';
  g.beginPath(); g.moveTo(M(l * 0.52), 0); g.lineTo(M(l * 0.86), 0); g.lineTo(M(l * 0.58), M(h)); g.lineTo(M(l * 0.24), M(h)); g.closePath(); g.fill();
  if (plaque.icone === 'tiktok') {
    const a = g.createLinearGradient(0, 0, M(l), 0);
    a.addColorStop(0, TIKTOK_CYAN); a.addColorStop(0.5, '#FFFFFF'); a.addColorStop(1, TIKTOK_ROSE);
    g.strokeStyle = a; g.lineWidth = M(0.028);
  } else { g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = M(0.016); }
  rectArrondi(g, M(0.012), M(0.012), M(l - 0.024), M(h - 0.024), M(P.r)); g.stroke();
  const encre = or ? OR_ENCRE : TEXTE;
  const d = P.icone, cy = P.pad + d / 2;
  // pastille de l'icône : blanche, glyphe de la couleur de la plaque
  g.fillStyle = or ? '#3A2300' : '#FFFFFF';
  g.beginPath(); g.arc(M(P.pad + d / 2), M(cy), M(d / 2), 0, DEUX_PI); g.fill();
  glyphePlaque(g, plaque.icone, M(P.pad + d / 2), M(cy), M(d * 0.62), or ? '#FFD95E' : (plaque.icone === 'tiktok' ? '#12131A' : fonce));
  g.fillStyle = encre;
  g.textAlign = 'left'; g.textBaseline = 'middle';
  g.font = policeTitre(M(P.libelle));
  interlettrage(g, (0.08 * M(P.libelle)).toFixed(2) + 'px');
  g.fillText(plaque.libelle, M(P.pad + d + 0.09), M(cy + 0.006));
  interlettrage(g, '0px');
  g.font = policeTitre(M(s));
  interlettrage(g, (-0.02 * M(s)).toFixed(2) + 'px');
  // OMEGA (18/12) : si la police est arrivée après la mise en page (largeurs mesurées avec la police de repli),
  // le chiffre rétrécit pour tenir dans sa plaque au lieu d'être coupé (« 3 000 € »)
  const wC = g.measureText(texte).width, maxC = M(l - 2 * P.pad + 0.02);
  if (wC > maxC && wC > 0) { const px = M(s) * maxC / wC; g.font = policeTitre(px); interlettrage(g, (-0.02 * px).toFixed(2) + 'px'); }
  g.textBaseline = 'alphabetic';
  if (!or) { g.shadowColor = 'rgba(0,0,0,0.28)'; g.shadowBlur = M(0.03); g.shadowOffsetY = M(0.012); }
  g.fillText(texte, M(P.pad - 0.01), M(h - 0.155));
  interlettrage(g, '0px');
  g.restore();
}
function glyphePlaque(g, type, cx, cy, s, couleur) {
  g.fillStyle = couleur;
  if (type === 'vues') {
    g.beginPath(); g.moveTo(cx - s * 0.56, cy); g.quadraticCurveTo(cx, cy - s * 0.66, cx + s * 0.56, cy); g.quadraticCurveTo(cx, cy + s * 0.66, cx - s * 0.56, cy); g.fill();
    g.fillStyle = '#FFFFFF'; g.beginPath(); g.arc(cx, cy, s * 0.2, 0, DEUX_PI); g.fill();
    g.fillStyle = couleur; g.beginPath(); g.arc(cx, cy, s * 0.1, 0, DEUX_PI); g.fill();
  } else if (type === 'videos') {
    const r = s * 0.5;
    g.beginPath(); g.moveTo(cx - r * 0.62, cy - r * 0.78); g.lineTo(cx + r * 0.86, cy); g.lineTo(cx - r * 0.62, cy + r * 0.78); g.closePath(); g.fill();
  } else if (type === 'gains') {
    g.font = policeTitre(s * 1.05); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('€', cx, cy + s * 0.05);
  } else {
    g.beginPath(); g.arc(cx, cy - s * 0.2, s * 0.23, 0, DEUX_PI); g.fill();
    g.beginPath(); g.ellipse(cx, cy + s * 0.46, s * 0.42, s * 0.36, 0, Math.PI, DEUX_PI); g.closePath(); g.fill();
  }
}
// « 25,8 k », « 3 000 € » : le nombre à la part f (0 → 1), même écriture ; à 1, la chaîne exacte de contenu.js
function compter(figure, f) {
  if (f >= 1) return figure;
  const m = /^(\d[\d\s\u00a0\u202f]*)(?:,(\d+))?(.*)$/.exec(figure);
  if (!m) return figure;
  const sep = (/[\s\u00a0\u202f]/.exec(m[1].trim()) || [''])[0];
  const fin = m[1].slice(m[1].trimEnd().length);
  const dec = m[2] ? m[2].length : 0;
  const v = (parseFloat(m[1].replace(/\D/g, '') + (dec ? '.' + m[2] : '')) * f).toFixed(dec).split('.');
  return v[0].replace(/\B(?=(\d{3})+$)/g, sep) + (dec ? ',' + v[1] : '') + fin + m[3];
}

// Calendrier (pastille « DEPUIS 2018 ») : en-tête plein, anneaux, corps sombre à six cases
function dessinerCalendrier(g, cx, cy, s) {
  const l = s, h = s * 0.9, x = cx - l / 2, y = cy - h / 2 + s * 0.05;
  g.fillStyle = TEXTE;
  rectArrondi(g, x, y, l, h, s * 0.14);
  g.fill();
  g.fillStyle = PANNEAU;
  rectArrondi(g, x + s * 0.09, y + s * 0.30, l - s * 0.18, h - s * 0.39, s * 0.05);
  g.fill();
  g.fillStyle = TEXTE;
  g.fillRect(cx - s * 0.27, y - s * 0.12, s * 0.11, s * 0.24);
  g.fillRect(cx + s * 0.16, y - s * 0.12, s * 0.11, s * 0.24);
  const c = s * 0.12;
  for (let r = 0; r < 2; r++) {
    for (let k = 0; k < 3; k++) g.fillRect(cx - s * 0.30 + k * s * 0.24, y + s * 0.40 + r * s * 0.21, c, c);
  }
}

// Pastille « DEPUIS 2018 » alignée à droite sur la ligne du nom (mètres → px par M) ; renvoie son bord gauche (px)
function dessinerPastille(g, M, texte) {
  const P = PAGE.pastille;
  const px = M(P.px);
  g.font = policeTitre(px);
  const cw = g.measureText('0').width || px * 0.6;
  const lt = largeurEspacee(g, texte, cw, px * 0.1);
  const bw = M(P.pad * 2 + P.cal + P.ecart) + lt;
  const x = M(P.droite) - bw, y = M(P.cy - P.h / 2);
  rectArrondi(g, x, y, bw, M(P.h), M(P.h / 2));
  g.fillStyle = PROFOND;
  g.fill();
  g.lineWidth = Math.max(1, M(0.006));
  g.strokeStyle = BORD_ROUGE;
  g.stroke();
  dessinerCalendrier(g, x + M(P.pad + P.cal / 2), M(P.cy), M(P.cal));
  g.font = policeTitre(px);
  g.fillStyle = TEXTE;
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  texteEspace(g, texte, x + M(P.pad + P.cal + P.ecart), M(P.cy + 0.004), cw, px * 0.1);
  return x;
}

// Page de chaîne YouTube (logique : mètres × K) : bannière sans le nom, pastille, avatar, logo, « Chaîne YouTube »,
// tuiles. Sans chiffre, la page reste sans tuile (jamais un nombre de remplacement).
function dessinerPageYoutube(g, carte, K, debut, imgs) {
  const M = (m) => m * K;
  fondCarte(g, M(carte.largeur), M(carte.hauteur));
  const B = PAGE.banniere;
  g.save();
  rectArrondi(g, M(B.x), M(B.y), M(B.l), M(B.h), M(B.r));
  g.clip();
  g.fillStyle = '#3B3B40';
  g.fillRect(M(B.x), M(B.y), M(B.l), M(B.h));
  if (imgs.banniere) g.drawImage(imgs.banniere, M(B.x), M(B.y), M(B.l), M(B.h));
  // voile rouge très léger (le gris de la bannière entre dans le monde) et pied assombri sous l'avatar
  g.fillStyle = 'rgba(122,11,18,0.10)';
  g.fillRect(M(B.x), M(B.y), M(B.l), M(B.h));
  const gr = g.createLinearGradient(0, M(B.y + B.h * 0.55), 0, M(B.y + B.h));
  gr.addColorStop(0, 'rgba(42,4,7,0)');
  gr.addColorStop(1, 'rgba(42,4,7,0.55)');
  g.fillStyle = gr;
  g.fillRect(M(B.x), M(B.y), M(B.l), M(B.h));
  g.restore();
  // avatar rond : anneau rouge, liseré sombre
  const A = PAGE.avatar;
  g.fillStyle = ACCENT;
  g.beginPath();
  g.arc(M(A.cx), M(A.cy), M(A.r + A.anneau), 0, DEUX_PI);
  g.fill();
  g.fillStyle = PANNEAU;
  g.beginPath();
  g.arc(M(A.cx), M(A.cy), M(A.r + A.anneau * 0.45), 0, DEUX_PI);
  g.fill();
  g.save();
  g.beginPath();
  g.arc(M(A.cx), M(A.cy), M(A.r), 0, DEUX_PI);
  g.clip();
  if (imgs.avatar) {
    g.drawImage(imgs.avatar, M(A.cx - A.r), M(A.cy - A.r), M(2 * A.r), M(2 * A.r));
  } else {
    g.fillStyle = PROFOND;
    g.fillRect(M(A.cx - A.r), M(A.cy - A.r), M(2 * A.r), M(2 * A.r));
  }
  g.restore();
  // logo YouTube, puis « Chaîne YouTube »
  const Lg = PAGE.logo;
  rectArrondi(g, M(Lg.x), M(Lg.cy - Lg.h / 2), M(Lg.l), M(Lg.h), M(Lg.h * 0.28));
  g.fillStyle = ROUGE_YOUTUBE;
  g.fill();
  const tcx = Lg.x + Lg.l * 0.53;
  g.fillStyle = TEXTE;
  g.beginPath();
  g.moveTo(M(tcx - Lg.h * 0.17), M(Lg.cy - Lg.h * 0.22));
  g.lineTo(M(tcx + Lg.h * 0.23), M(Lg.cy));
  g.lineTo(M(tcx - Lg.h * 0.17), M(Lg.cy + Lg.h * 0.22));
  g.closePath();
  g.fill();
  // pastille d'abord (le nom se réduit s'il venait à la toucher)
  const xPastille = debut ? dessinerPastille(g, M, 'DEPUIS ' + debut) : M(PAGE.pastille.droite);
  const N = PAGE.nom, nom = 'Chaîne YouTube';
  let pxN = M(N.px);
  g.font = policeTitre(pxN);
  const wN = g.measureText(nom).width, maxN = xPastille - M(0.10) - M(N.x);
  if (wN > maxN && maxN > 0) { pxN *= maxN / wN; g.font = policeTitre(pxN); }
  g.fillStyle = TEXTE;
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillText(nom, M(N.x), M(N.cy + 0.008));
  // trois dernières vidéos de la chaîne : vraies miniatures, bouton lecture
  const Vg = PAGE.vignettes;
  for (let i = 0; i < 3; i++) {
    const im = imgs.videos && imgs.videos[i];
    const x = Vg.x + i * (Vg.l + Vg.ecart);
    g.save();
    rectArrondi(g, M(x), M(Vg.y), M(Vg.l), M(Vg.h), M(0.06));
    g.clip();
    g.fillStyle = FOND_EMPLACEMENT;
    g.fillRect(M(x), M(Vg.y), M(Vg.l), M(Vg.h));
    if (im) couvrir(g, im, M(x), M(Vg.y), M(Vg.l), M(Vg.h));
    g.restore();
  }
  lisere(g, M(carte.largeur), M(carte.hauteur), M(0.14), 'rgba(255,150,140,0.95)', 'rgba(255,59,48,0.25)');
}

// Note TikTok d'un seul tracé (anneau, tige, fanion) ; centre (cx, cy), hauteur h, couleur du trait déjà posée
function noteTiktok(g, cx, cy, h) {
  g.lineWidth = h * 0.15;
  g.lineCap = 'butt';
  g.lineJoin = 'round';
  g.beginPath();
  g.arc(cx - h * 0.11, cy + h * 0.20, h * 0.17, 0, DEUX_PI);
  g.moveTo(cx + h * 0.06, cy + h * 0.20);
  g.lineTo(cx + h * 0.06, cy - h * 0.42);
  g.quadraticCurveTo(cx + h * 0.10, cy - h * 0.17, cx + h * 0.34, cy - h * 0.15);
  g.stroke();
}

// Pictos de la colonne TikTok (blancs, sans nombre)
function coeurPicto(g, cx, cy, s) {
  g.beginPath();
  g.moveTo(cx, cy + s * 0.42);
  g.bezierCurveTo(cx - s * 0.62, cy + s * 0.02, cx - s * 0.46, cy - s * 0.52, cx, cy - s * 0.20);
  g.bezierCurveTo(cx + s * 0.46, cy - s * 0.52, cx + s * 0.62, cy + s * 0.02, cx, cy + s * 0.42);
  g.fill();
}
function bullePicto(g, cx, cy, s) {
  g.beginPath();
  g.ellipse(cx, cy - s * 0.04, s * 0.50, s * 0.40, 0, 0, DEUX_PI);
  g.fill();
  g.beginPath();
  g.moveTo(cx - s * 0.30, cy + s * 0.22);
  g.lineTo(cx - s * 0.42, cy + s * 0.50);
  g.lineTo(cx - s * 0.05, cy + s * 0.32);
  g.closePath();
  g.fill();
  const f = g.fillStyle;
  g.fillStyle = PANNEAU;
  for (let k = -1; k <= 1; k++) {
    g.beginPath();
    g.arc(cx + k * s * 0.20, cy - s * 0.04, s * 0.06, 0, DEUX_PI);
    g.fill();
  }
  g.fillStyle = f;
}
function partagePicto(g, cx, cy, s) {
  g.beginPath();
  g.moveTo(cx + s * 0.50, cy - s * 0.06);
  g.lineTo(cx + s * 0.04, cy - s * 0.46);
  g.lineTo(cx + s * 0.04, cy - s * 0.24);
  g.quadraticCurveTo(cx - s * 0.50, cy - s * 0.18, cx - s * 0.50, cy + s * 0.42);
  g.quadraticCurveTo(cx - s * 0.26, cy + s * 0.08, cx + s * 0.04, cy + s * 0.10);
  g.lineTo(cx + s * 0.04, cy + s * 0.34);
  g.closePath();
  g.fill();
}

// Écran TikTok vertical (logique : mètres × K) : logo, ▶ en pause, pictos, tuile « abonnés », barre de lecture.
// Sans chiffre : le nom de la plateforme à la place de la tuile.
function dessinerEcranTiktok(g, carte, K) {
  const M = (m) => m * K;
  // OMEGA (17/12) : écran de téléphone, nuit cyan et rose
  const Wt = M(carte.largeur), Ht = M(carte.hauteur);
  g.fillStyle = '#0B0B11';
  g.fillRect(0, 0, Wt, Ht);
  for (const [gx, gy, c] of [[0, 0.16, '37,244,238'], [1, 0.62, '254,44,85']]) {
    const r = g.createRadialGradient(gx * Wt, gy * Ht, 0, gx * Wt, gy * Ht, Wt * 1.05);
    r.addColorStop(0, 'rgba(' + c + ',0.55)'); r.addColorStop(1, 'rgba(' + c + ',0)');
    g.fillStyle = r; g.fillRect(0, 0, Wt, Ht);
  }
  g.fillStyle = '#000000';
  rectArrondi(g, M(carte.largeur / 2 - 0.2), M(0.11), M(0.4), M(0.1), M(0.05)); g.fill();
  const Lo = PROFIL.logo, o = Lo.h * 0.035;
  g.strokeStyle = TIKTOK_CYAN;
  noteTiktok(g, M(Lo.cx - o), M(Lo.cy - o), M(Lo.h));
  g.strokeStyle = TIKTOK_ROSE;
  noteTiktok(g, M(Lo.cx + o), M(Lo.cy + o), M(Lo.h));
  g.strokeStyle = TEXTE;
  noteTiktok(g, M(Lo.cx), M(Lo.cy), M(Lo.h));
  // colonne de pictos
  const Pi = PROFIL.pictos;
  g.globalAlpha = 0.92;
  g.fillStyle = TEXTE;
  coeurPicto(g, M(Pi.x), M(Pi.y0), M(Pi.taille));
  bullePicto(g, M(Pi.x), M(Pi.y0 + Pi.pas), M(Pi.taille));
  partagePicto(g, M(Pi.x), M(Pi.y0 + 2 * Pi.pas), M(Pi.taille));
  g.globalAlpha = 1;
  lisere(g, Wt, Ht, M(0.2), 'rgba(37,244,238,0.95)', 'rgba(254,44,85,0.9)');
}

// Face de la frise (logique : mètres × K ; origine haut-gauche = (−3,42 ; 1,40))
function dessinerFrise(g, K) {
  const X = (x) => (x - FRISE.gauche) * K, Y = (y) => (FRISE.haut - y) * K, M = (m) => m * K;
  const W = M(FRISE.l), H = M(FRISE.h);
  g.clearRect(0, 0, W, H);
  const gf = g.createLinearGradient(0, 0, 0, H);   // OMEGA (17/12) : table de montage sombre, bandeau éclairé
  gf.addColorStop(0, '#2C0B13'); gf.addColorStop(0.16, '#1A080D'); gf.addColorStop(1, '#10050A');
  g.fillStyle = gf;
  g.fillRect(0, 0, W, H);
  // barre du haut et séparateur des en-têtes (1 px)
  g.fillStyle = FILET_CLAIR;
  g.fillRect(0, Y(1.12) - 0.5, W, 1);
  g.fillRect(X(-2.34) - 0.5, Y(1.12), 1, Y(-1.00) - Y(1.12));
  // couloirs des pistes
  g.fillStyle = COULOIR;
  for (const pi of PISTES) {
    rectArrondi(g, X(-2.31), Y(pi.y + 0.29), M(3.33 - (-2.31)), M(0.58), M(0.06));
    g.fill();
  }
  // en-têtes : code (0,15 m) au-dessus du centre, nom (0,085 m, interlettrage 0,06em) en dessous
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  const pxNom = M(0.085);
  for (const pi of PISTES) {
    rectArrondi(g, X(-3.31), Y(pi.y + 0.20), M(0.32), M(0.21), M(0.05));   // pastille de la couleur de la piste
    g.fillStyle = pi.teinte;
    g.fill();
    g.fillStyle = pi.images ? '#14060A' : TEXTE;
    g.font = policeTitre(M(0.135));
    g.fillText(pi.code, X(-3.245), Y(pi.y + 0.047));
    g.fillStyle = TEXTE_2;
    g.font = police(pxNom);
    const cw = g.measureText('0').width || pxNom * 0.6;
    texteEspace(g, pi.nom, X(-3.30), Y(pi.y - 0.15), cw, pxNom * 0.06);
  }
  lisere(g, W, H, M(0.12), 'rgba(255,150,140,0.9)', 'rgba(255,59,48,0.22)');
  // règle (décorative, 1 m = 1 s), juste au-dessus de la ligne d'or (y′ −1,45)
  g.fillStyle = TIC_REGLE;
  for (let i = 0; i <= 27; i++) {
    const x = X(X_PISTE[0] + 0.2 * i);
    g.fillRect(x - 1, Y(-1.32), 2, Y(-1.37) - Y(-1.32));
  }
  g.fillStyle = TEXTE_2;
  g.textAlign = 'center';
  g.font = police(M(0.085));
  for (let sec = 0; sec <= 5; sec++) {
    const x = X(X_PISTE[0] + sec);
    g.fillRect(x - 1.5, Y(-1.22), 3, Y(-1.37) - Y(-1.22));
    g.fillText('00:' + deux(sec), x, Y(-1.12));
  }
  g.textAlign = 'left';
}

// Timecode (logique 512 × 128) : cartouche sombre cerclé de rouge vif, hh:mm:ss:ff blanc centré (Outfit 500)
function dessinerTimecode(g, chaine) {
  g.clearRect(0, 0, 512, 128);
  rectArrondi(g, 4, 4, 504, 120, 20);
  g.fillStyle = PROFOND;
  g.fill();
  g.lineWidth = 3;
  g.strokeStyle = ACCENT;
  g.stroke();
  g.fillStyle = TEXTE;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  ajusterPolice(g, chaine, 64, 470);
  g.fillText(chaine, 256, 66);
}

// OMEGA (04/12) : face du bouton (logique : mètres × K, deux rangées de ABONNER.h) : en haut « cloche + S'ABONNER »
// (blanc), en bas « ABONNÉ ✓ » (rose clair) ; le bouton montre l'une ou l'autre par le décalage de la texture.
function dessinerAbonner(g, K) {
  const M = (m) => m * K;
  const W = M(ABONNER.l), Hr = M(ABONNER.h);
  g.clearRect(0, 0, W, Hr * 2);
  const ecrire = (texte, y0, couleur, icone) => {
    let px = M(0.175);
    g.font = policeTitre(px);
    interlettrage(g, (0.06 * px).toFixed(3) + 'px');
    let w = g.measureText(texte).width;
    const ic = M(0.20), ecart = M(0.08);
    const maxW = W - M(0.24) - ic - ecart;
    if (w > maxW && w > 0) { px *= maxW / w; g.font = policeTitre(px); interlettrage(g, (0.06 * px).toFixed(3) + 'px'); w = g.measureText(texte).width; }
    const x0 = (W - (ic + ecart + w)) / 2, cy = y0 + Hr / 2;
    g.fillStyle = couleur;
    g.strokeStyle = couleur;
    icone(x0 + ic / 2, cy, ic);
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText(texte, x0 + ic + ecart, cy + px * 0.04);
    interlettrage(g, '0px');
  };
  const cloche = (cx, cy, s) => {
    g.beginPath();
    g.moveTo(cx - s * 0.44, cy + s * 0.26);
    g.quadraticCurveTo(cx - s * 0.30, cy + s * 0.14, cx - s * 0.30, cy - s * 0.06);
    g.bezierCurveTo(cx - s * 0.30, cy - s * 0.46, cx + s * 0.30, cy - s * 0.46, cx + s * 0.30, cy - s * 0.06);
    g.quadraticCurveTo(cx + s * 0.30, cy + s * 0.14, cx + s * 0.44, cy + s * 0.26);
    g.closePath();
    g.fill();
    g.beginPath();
    g.arc(cx, cy + s * 0.36, s * 0.10, 0, DEUX_PI);
    g.fill();
  };
  const coche = (cx, cy, s) => {
    g.lineWidth = s * 0.16;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(cx - s * 0.36, cy + s * 0.02);
    g.lineTo(cx - s * 0.10, cy + s * 0.28);
    g.lineTo(cx + s * 0.40, cy - s * 0.26);
    g.stroke();
  };
  ecrire("S'ABONNER", 0, TEXTE, cloche);
  ecrire('ABONNÉ', Hr, TEXTE_2, coche);
}

// Chrome d'un moniteur (logique : mètres × PX_M ; repère centré sur le corps) : fond de l'emplacement, piste de
// progression, rangée « ▶ 0n Titre ». avecSlot : l'emplacement complet n'est dessiné que si creerEmplacement a échoué.
function dessinerChrome(g, d, index, titre, avecSlot) {
  const K = PX_M;
  const X = (x) => (x + d.l / 2) * K, Y = (y) => (d.h / 2 - y) * K, M = (m) => m * K;
  const W = M(d.l), H = M(d.h);
  g.clearRect(0, 0, W, H);
  g.fillStyle = PANNEAU;                      // OMEGA (17/12) : moniteur sombre, liseré lumineux, coins arrondis
  g.fillRect(0, 0, W, H);
  lisere(g, W, H, M(RAYON_MONITEUR), 'rgba(255,255,255,0.75)', 'rgba(255,90,80,0.30)');
  // fond de l'emplacement (recouvert par creerEmplacement)
  const sx = X(-d.slot.l / 2), sy = Y(d.slot.y + d.slot.h / 2), sw = M(d.slot.l), sh = M(d.slot.h);
  g.fillStyle = FOND_EMPLACEMENT;
  g.fillRect(sx, sy, sw, sh);
  if (avecSlot) {
    g.save();
    g.strokeStyle = 'rgba(255, 217, 214, 0.55)';
    g.lineWidth = 2;
    g.setLineDash([14, 10]);
    g.strokeRect(sx + 24, sy + 24, sw - 48, sh - 48);
    g.restore();
    g.fillStyle = TEXTE_2;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = police(Math.min(44, sh * 0.12));
    g.fillText('Miniature à venir', sx + sw / 2, sy + sh / 2);
  }
  // piste de progression (bouts arrondis)
  const pr = d.piste;
  rectArrondi(g, X(pr.x0), Y(pr.y + pr.h / 2), M(pr.x1 - pr.x0), M(pr.h), M(pr.h / 2));
  g.fillStyle = PISTE_LECTURE;
  g.fill();
  // rangée : triangle de lecture blanc, index rose clair, titre blanc (coupé par « … »)
  const rg = d.rangee, yb = Y(rg.y), xt = X(rg.xTri);
  g.fillStyle = TEXTE;
  g.beginPath();
  g.moveTo(xt, yb);
  g.lineTo(xt, yb - M(rg.tri));
  g.lineTo(xt + M(rg.tri * 0.866), yb - M(rg.tri / 2));
  g.closePath();
  g.fill();
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  g.fillStyle = ROUGE_TEXTE;
  g.font = police(M(rg.pxIndex));
  g.fillText(deux(index + 1), X(rg.xIndex), yb);
  if (titre) {
    g.fillStyle = TEXTE;
    g.font = policeTitre(M(rg.pxTitre));
    g.fillText(couperTexte(g, titre, M(rg.xFin - rg.xTitre)), X(rg.xTitre), yb);
  }
}

// ================================================================ creer
export async function creer(ctx) {
  const basse = ctx.qualite === 'basse';
  const reduit = !!ctx.reduit;
  const tactile = !!ctx.tactile;
  const groupe = new THREE.Group();
  groupe.name = 'chapitre-video';
  const jetables = [];                       // géométries, matériaux et textures propres (libérés dans dispose)
  const garder = (x) => { jetables.push(x); return x; };
  const retraits = [];                       // fonctions de retrait renvoyées par ctx.interactif
  // inscriptions masquables (banc, sortie) : { objet, o, cachee(p), retirer } ; update les pose ou les retire
  const masquables = [];
  function inscrire(x, oui) {
    if (oui === !!x.retirer) return;
    if (oui) {
      const r = ctx.interactif(x.objet, x.o);
      x.retirer = estFn(r) ? r : rien;
    } else {
      const r = x.retirer;
      x.retirer = null;
      try { r(); } catch (e) { /* rien */ }
    }
  }
  const ceder = () => (estFn(ctx.ceder) ? ctx.ceder() : Promise.resolve());
  let detruit = false;

  const accentVideo = accentDe('video', meta.accent);
  const C = ctx.contenu || {};
  const CH = C.chiffres && typeof C.chiffres === 'object' ? C.chiffres : {};
  const L = C.liens && typeof C.liens === 'object' ? C.liens : {};
  const VID = Array.isArray(C.videos) ? C.videos.slice(0, 3) : [];
  const video = (i) => (VID[i] && typeof VID[i] === 'object' ? VID[i] : {});
  const aller = (detail) => {
    if (ctx.bus && estFn(ctx.bus.dispatchEvent)) ctx.bus.dispatchEvent(new CustomEvent('aller', { detail }));
  };
  const _v = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();

  // ============================================================ 0. ambiance, matériaux, ombres (§3.1)
  // decalageCadre est réécrit à chaque image (côté du texte de la station la plus proche)
  // OMEGA (sombre) : clé blanche par le haut + rebond rouge du monde par en dessous : les objets clairs (clips,
  // prisme) restent propres et modelés, les panneaux sombres gardent un volume ; aucun gris chaud (jamais de brun).
  // La lumière qui suit la pointe prend le jaune du Trait étincelant.
  const ambiance = ambianceStudio('video', {
    brouillard: { couleur: PLATEAU.brume, densite: 0.0060 },
    hemi: { ciel: '#FFFFFF', sol: '#7A0B12', intensite: 1.7 },
    lune: { couleur: '#FFFFFF', intensite: 1.4, direction: [0.35, 0.90, 0.25] },
    or: [
      { position: null, suitTrait: true, couleur: '#FFD60A', intensite: 2.2, distance: 5 },
      { position: null, suitTrait: true, couleur: ACCENT, intensite: 0, distance: SPILL.distance },
    ],
    couleurTrait: '#FFD60A',                 // curseur et pointe du rail : jaune du Trait (charte)
    parallaxe: 0.5,
    decalageCadre: DECALAGE,
    eclairs: { couleurCoeur: ACCENT, couleurHalo: ROSE_CROIX, brouillardFlash: null },
  });
  ambiance.decalageCadre = DECALAGE;

  const mats = creerMateriaux(ctx);
  const matRouge = mats.accent(ACCENT);
  // OMEGA (sombre) : tranches et dos des cartes, de la frise et des moniteurs en rouge profond (même programme
  // MeshStandard, simple instance de couleur) : un bord clair autour des faces sombres ferait liseré.
  const matCorps = mats.accent(PROFOND);
  // forme d'onde posée sur les clips clairs de A1 : barres rouge très sombre (encre de la famille du monde)
  const matOnde = mats.accent('#EAF7FF');
  const ombres = creerOmbres(ctx, { max: 16, teinte: TEINTE_OMBRE, fond: FOND_VIDEO });
  groupe.add(ombres.mesh);
  // OMEGA (17/12) : plateau de tournage (fond, faisceaux, sol brillant) et halos d'écran (une texture, en addition)
  const plateau = creerPlateau({ flaques: PLATEAU.flaques, basse, reduit, couleurs: PLATEAU.couleurs });
  groupe.add(plateau.groupe);
  const texHalo = garder(textureHalo());
  const geoHalo = garder(new THREE.PlaneGeometry(1, 1));
  function halo(parent, l, h, x, y, z, couleur, force) {
    const m = new THREE.Mesh(geoHalo, garder(new THREE.MeshBasicMaterial({
      map: texHalo, color: couleur, transparent: true, opacity: force, depthWrite: false, fog: true, blending: THREE.AdditiveBlending,
    })));
    m.name = 'video-halo';
    m.position.set(x, y, z);
    m.scale.set(l * 1.9 + 1.2, h * 1.9 + 1.2, 1);
    m.raycast = rien;
    m.renderOrder = -1;
    parent.add(m);
    return m;
  }

  // OMEGA (04/12) : décor du monde (util/decor-video.js) : icônes de créateur qui flottent, bokeh de studio au loin,
  // pellicules qui défilent derrière les stations avec les miniatures des vidéos. Aucun nouveau programme.
  let decor = null;
  try {
    decor = creerDecorVideo(ctx, {
      basse, reduit,
      materiaux: {
        lecture: matRouge, triangle: mats.blanc, coeur: mats.accent(ROSE_CROIX), cloche: mats.blanc,
        bulle: mats.blanc, note: mats.accent(FILET_EMPLACEMENT),
      },
      zonesIcones: DECOR.icones, zonesBokeh: [], interdits: DECOR.interdits,
      chemin: PLANS.map((k) => k.position),
      vues: DECOR.vues, regards: DECOR.regards, pellicules: DECOR.pellicules,
      miniatures: VID.map((v) => (v && typeof v === 'object' ? txt(v.miniature) : '')).filter(Boolean),
      couleurs: { bokeh: [ROSE_CROIX, '#FFFFFF', ACCENT, '#FFB3AD'], film: '#14030A', imageA: PROFOND, imageB: FOND_EMPLACEMENT },
    });
    groupe.add(decor.groupe);
  } catch (err) {
    console.warn('[video] décor indisponible : le monde reste sans icônes ni pellicules.', err);
    if (decor) { try { decor.dispose(); } catch (e) { /* rien */ } }
    decor = null;
  }

  await chargerPolice();

  // matériaux partagés du chapitre
  const texOmbre = garder(textureOmbreCarte(ctx, basse, TEINTE_OMBRE));
  // OMEGA (sombre) : ombre de carte un peu plus dense (0,16 → 0,28) pour détacher les panneaux du fond rouge
  const matOmbreCarte = garder(new THREE.MeshBasicMaterial({
    map: texOmbre, transparent: true, opacity: 0.28, depthWrite: false, fog: true,
  }));
  // aplat rouge : carte blanche 4 × 4 teintée (un MeshBasic sans carte serait un programme de plus)
  const cvBlanc = document.createElement('canvas');
  cvBlanc.width = 4;
  cvBlanc.height = 4;
  { const gb = cvBlanc.getContext('2d'); gb.fillStyle = '#FFFFFF'; gb.fillRect(0, 0, 4, 4); }
  const matRemplissage = garder(new THREE.MeshBasicMaterial({
    map: garder(texCanvas(cvBlanc, ctx)), color: ACCENT, transparent: true, fog: true,
  }));
  const geoQuad = garder(new THREE.PlaneGeometry(1, 1));
  // face texte : MeshBasic + carte, toujours transparent ; les quads de libellés seuls sans écriture de profondeur
  // (§3.2). Le timecode garde la sienne : trié avant la face de la frise (vue oblique), il resterait devant elle.
  const faceTexte = (tex, sansProfondeur) => {
    const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, fog: true });
    if (sansProfondeur) m.depthWrite = false;
    return garder(m);
  };
  // dalle arrondie extrudée (clips) : z de 0 à ep, 2 segments de courbe en basse
  const dalle = (l, h, r, ep) => new THREE.ExtrudeGeometry(formeArrondie(l, h, r), { depth: ep, bevelEnabled: false, curveSegments: basse ? 2 : 4 });
  // une seule géométrie par lot de dalles (mergeGeometries) ; repli : un maillage par dalle
  function fusionnerDalles(geos, mat, parent, nom) {
    let fusion = null;
    try { fusion = geos.length > 1 ? mergeGeometries(geos, false) : null; } catch (e) { fusion = null; }
    const liste = fusion ? [fusion] : geos;
    if (fusion) for (const g of geos) g.dispose();
    const meshes = liste.map((g) => {
      const m = new THREE.Mesh(garder(g), mat);
      m.name = nom;
      parent.add(m);
      return m;
    });
    return meshes;
  }

  const quadsOmbres = [];                     // ombres de carte statiques (cartes A, B, banc)

  // ============================================================ 1. ligne d'or : le fil devient la règle (§3.6)
  const trait = creerTrait(ctx, {
    points: POINTS_TRAIT.map((v) => v.slice()),
    anguleux: true, eclair: null, rayon: [0.06, 0.15], rayonMinPx: 1.6,
    etat: 'etincelant', etincelles: true, graine: 14,   // OMEGA (sombre) : jaune étincelant, ressort sur le rouge foncé
  });
  trait.mesh.name = 'video-trait';
  // OMEGA (sombre) : le halo additif reste visible (charte : halo nettement visible). Il n'était masqué (§0.5 d, E4)
  // que parce que l'état studio l'éteignait sur fond blanc ; un appel de dessin de plus (39, budget ≤ 60).
  trait.setProgression(0);
  if (estFn(trait.setEclat)) trait.setEclat(0);   // éclat de pointe : seulement après une frappe
  trait.mesh.raycast = rien;
  groupe.add(trait.mesh);
  // abscisses relues sur le Trait (jamais celles imprimées dans la spec)
  const L_TRAIT = trait.longueur;
  const sDe = (i) => trait.uDe(i) * L_TRAIT;
  // OMEGA (04/12) : au départ de k2 (p 0,75) la pointe est au point 10 ; le plan 0,75 recule la caméra pour la voir
  // ~10 m devant, avec le banc encore dans l'image (au point 11, le banc sortait du cadre dès p 0,73)
  const S_U = [0, sDe(4), sDe(4), sDe(6), (sDe(6) + sDe(7)) / 2, sDe(7), sDe(9), (sDe(9) + sDe(10)) / 2,
    sDe(10), sDe(14), L_TRAIT];
  const S_REGLE = [sDe(I_REGLE[0]), sDe(I_REGLE[1])];
  const uAllumage = trait.uDe(I_ALLUMAGE);
  function progressionDe(p) {
    if (p <= P_U[0]) return S_U[0];
    const n = P_U.length;
    if (p >= P_U[n - 1]) return S_U[n - 1];
    let k = 0;
    while (k < n - 2 && p >= P_U[k + 1]) k++;
    const f = clamp((p - P_U[k]) / (P_U[k + 1] - P_U[k]), 0, 1);
    return lerp(S_U[k], S_U[k + 1], f);
  }
  await ceder();

  // ============================================================ 2. k0 : cartes de format (§3.3)
  const gCartes = new THREE.Group();
  gCartes.name = 'video-cartes';
  gCartes.position.fromArray(G0.origine);
  gCartes.rotation.y = G0.ry;
  gCartes.scale.setScalar(G0.echelle);
  groupe.add(gCartes);
  const mG0 = matriceDe(G0.origine, G0.ry).scale(new THREE.Vector3().setScalar(G0.echelle));

  // chiffres vrais (chaînes de contenu.chiffres, jamais calculées) ; un chiffre vide n'a pas de plaque
  const chiffresDe = (c) => c.tuiles.map((t) => ({ libelle: t.libelle, icone: t.icone, figure: fig(CH[t.cle]) })).filter((t) => t.figure);
  const imgsChaine = { avatar: null, banniere: null, videos: [] };
  const debutChaine = txt(CH.youtubeDebut);
  const cartes = [];
  CARTES.forEach((c, i) => {
    const gC = new THREE.Group();
    gC.name = 'video-carte-' + c.nom;
    gC.position.set(c.x, 0, 0);
    gCartes.add(gC);
    const rayon = c.lien === 'tiktok' ? 0.2 : 0.14;
    const corps = new THREE.Mesh(garder(geoDalle(c.largeur, c.hauteur, rayon, EPAISSEUR_CARTE, basse)), matCorps);
    corps.name = 'video-carte-corps-' + i;
    gC.add(corps);
    const K = c.toile[0] / c.largeur;
    const tl = creerToile(basse ? c.toile[0] / 2 : c.toile[0], basse ? c.toile[1] / 2 : c.toile[1], c.largeur * K, c.hauteur * K);
    const tex = garder(texCanvas(tl.canvas, ctx));
    const face = new THREE.Mesh(garder(geoArrondie(c.largeur, c.hauteur, rayon, basse ? 4 : 8)), faceTexte(tex, false));
    face.name = 'video-carte-face-' + i;
    face.position.z = Z_FACE_CARTE;
    // lueur de l'écran, derrière lui
    if (c.lien === 'tiktok') {
      halo(gC, c.largeur, c.hauteur, -0.45, 0.6, -0.14, '#2C6BFF', 0.55);
      halo(gC, c.largeur, c.hauteur, 0.45, -0.4, -0.16, TIKTOK_ROSE, 0.6);
    } else halo(gC, c.largeur, c.hauteur, 0, 0.1, -0.18, '#FF2A30', 0.72);
    gC.add(face);
    // ombre de carte (fusionnée plus bas)
    quadsOmbres.push({
      matrice: mG0.clone().multiply(new THREE.Matrix4().makeTranslation(c.x + 0.12, -0.22, -0.25)),
      largeur: (c.largeur * 1.08) / OMBRE_FX, hauteur: (c.hauteur * 1.08) / OMBRE_FY,
    });
    // clic : seulement si le lien est valide (sinon : aucune inscription, aucune affordance)
    const url = txt(L[c.lien]);
    if (lienOk(url)) {
      const retirer = ctx.interactif(gC, { libelle: c.libelleLien, clic: () => ouvrir(url) });
      if (estFn(retirer)) retraits.push(retirer);
    } else {
      corps.raycast = rien;
      face.raycast = rien;
    }
    cartes.push({ def: c, groupe: gC, toile: tl, tex, K });
  });
  function dessinerCartes() {
    if (detruit) return;
    for (const ca of cartes) {
      if (ca.def.lien === 'youtube') dessinerPageYoutube(ca.toile.g, ca.def, ca.K, debutChaine, imgsChaine);
      else dessinerEcranTiktok(ca.toile.g, ca.def, ca.K);
      ca.tex.needsUpdate = true;
    }
  }
  dessinerCartes();
  // OMEGA (17/12) : atlas du montage, rempli quand les miniatures arrivent
  const tlMontage = (() => {
    const [cl, ch] = MONTAGE.cellule, e = basse ? 0.5 : 1;
    return creerToile(cl * 3 * e, (ch + MONTAGE.bandeau) * e, cl * 3, ch + MONTAGE.bandeau);
  })();
  let majMontage = null;
  function dessinerMontage() {
    const g = tlMontage.g, [cl, ch] = MONTAGE.cellule;
    g.clearRect(0, 0, cl * 3, ch + MONTAGE.bandeau);
    for (let i = 0; i < 3; i++) {
      g.fillStyle = '#2A1218';
      g.fillRect(i * cl, 0, cl, ch);
      if (imgsChaine.videos[i]) couvrir(g, imgsChaine.videos[i], i * cl, 0, cl, ch);
    }
    g.fillStyle = TEXTE;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = policeTitre(38);
    interlettrage(g, '2px');
    PISTES.find((q) => q.textes).textes.forEach((s, i) => g.fillText(s, (i + 0.5) * cl * 0.5, ch + MONTAGE.bandeau / 2 + 2));
    interlettrage(g, '0px');
    if (majMontage) majMontage();
  }
  // avatar et bannière de la chaîne : chargés sans bloquer la construction, la page est redessinée à leur arrivée
  chargerImageChaine(IMAGES_CHAINE.avatar).then((im) => { imgsChaine.avatar = im; dessinerCartes(); }, () => {});
  chargerImageChaine(IMAGES_CHAINE.banniere).then((im) => {
    imgsChaine.banniere = composerBanniere(im, PAGE.banniere.l / PAGE.banniere.h);
    dessinerCartes();
  }, () => {});
  VID.slice(0, 3).forEach((v, i) => {
    const url = v && typeof v === 'object' ? txt(v.miniature) : '';
    if (url) chargerImageChaine(url).then((im) => { imgsChaine.videos[i] = im; dessinerCartes(); dessinerMontage(); }, () => {});
  });

  // OMEGA (17/12) : plaques chiffrées en relief, devant le bas des écrans ; une texture (4 cases) et un corps par
  // plaque. Les chiffres se comptent à l'arrivée (30 dessins par seconde pendant 1,4 s, puis plus rien).
  const plaques = [];
  {
    const P = PLAQUES, g = document.createElement('canvas').getContext('2d');
    g.font = policeTitre(100);
    interlettrage(g, '-2px');
    const yt = chiffresDe(CARTES[0]), tk = chiffresDe(CARTES[1]);
    const larg = (t) => Math.max(g.measureText(t.figure).width / 100, 1e-3);
    const total = yt.reduce((a, t) => a + larg(t), 0);
    let s = P.chiffreMax;
    if (yt.length) s = Math.min(s, (P.l - P.ecart * (yt.length - 1) - 2 * P.pad * yt.length) / total);
    if (tk.length) s = Math.min(s, (P.lTiktok - 2 * P.pad) / larg(tk[0]));
    // OMEGA (18/12) : largeur mini d'une plaque = sa ligne « icône + libellé » (« VIDÉOS » est plus large que « 194 »)
    g.font = policeTitre(100 * P.libelle);
    interlettrage(g, (0.08 * 100 * P.libelle).toFixed(2) + 'px');
    const ligne = (t) => P.pad + P.icone + 0.09 + g.measureText(t.libelle).width / 100 + P.pad;
    interlettrage(g, '0px');
    let mini = yt.map((t) => Math.max(larg(t) * s + 2 * P.pad, ligne(t)));
    for (let k = 0; k < 6 && yt.length; k++) {
      const trop = mini.reduce((a, l) => a + l, 0) + P.ecart * (yt.length - 1) - P.l;
      if (trop <= 1e-4) break;
      s *= 1 - Math.min(0.2, trop / P.l);
      mini = yt.map((t) => Math.max(larg(t) * s + 2 * P.pad, ligne(t)));
    }
    const reste = yt.length ? Math.max(0, (P.l - P.ecart * (yt.length - 1) - mini.reduce((a, l) => a + l, 0)) / yt.length) : 0;
    let x = CARTES[0].x - P.l / 2;
    yt.forEach((t, i) => { const l = mini[i] + reste; plaques.push({ def: t, l, x: x + l / 2, carte: 0 }); x += l + P.ecart; });
    for (const t of tk.slice(0, 1)) plaques.push({ def: t, l: P.lTiktok, x: CARTES[1].x, carte: 1 });
    plaques.forEach((q) => { q.s = s; });
  }
  const CASE = PLAQUES.case, ech = basse ? 0.5 : 1;
  const RANGS_PL = Math.max(2, Math.ceil(plaques.length / 2));   // OMEGA (18/12) : 5 plaques → 3 rangées
  const tlPl = creerToile(CASE[0] * 2 * ech, CASE[1] * RANGS_PL * ech, CASE[0] * 2, CASE[1] * RANGS_PL);
  const texPl = garder(texCanvas(tlPl.canvas, ctx));
  const K_PL = Math.min(CASE[1] / PLAQUES.h, CASE[0] / Math.max(1, ...plaques.map((q) => q.l))) * 0.985;
  function dessinerPlaques(f) {
    if (detruit) return;
    tlPl.g.clearRect(0, 0, CASE[0] * 2, CASE[1] * RANGS_PL);
    // OMEGA (18/12) : la dernière plaque finit aussi son compte à f = 1 (à 5 plaques, 1,25 la laissait à 97 %)
    const K = Math.max(1.25, 1 + 0.07 * (plaques.length - 1));
    plaques.forEach((q, i) => dessinerPlaque(tlPl.g, (i % 2) * CASE[0], Math.floor(i / 2) * CASE[1], K_PL, q.l, PLAQUES.h, q.def, compter(q.def.figure, clamp(f * K - i * 0.07, 0, 1)), q.s));
    texPl.needsUpdate = true;
  }
  const matPl = faceTexte(texPl, false);
  plaques.forEach((q, i) => {
    const P = PLAQUES, gP = new THREE.Group();
    gP.name = 'video-tuile-' + i;
    gP.position.set(q.x - CARTES[q.carte].x, P.y, P.z);
    cartes[q.carte].groupe.add(gP);
    const corps = new THREE.Mesh(garder(geoDalle(q.l, P.h, P.r, P.ep, basse)), mats.accent(P.teintes[q.def.icone][1]));
    corps.name = 'video-tuile-corps-' + i;
    gP.add(corps);
    const u0 = (i % 2) * 0.5, v1 = 1 - Math.floor(i / 2) / RANGS_PL;
    const face = new THREE.Mesh(garder(geoArrondie(q.l, P.h, P.r, basse ? 4 : 8,
      [u0, v1 - (P.h * K_PL) / (CASE[1] * RANGS_PL), u0 + (q.l * K_PL) / (CASE[0] * 2), v1])), matPl);
    face.name = 'video-tuile-face-' + i;
    face.position.z = P.ep / 2 + 0.003;
    gP.add(face);
    q.halo = halo(gP, q.l, P.h, 0, -0.02, -0.10, P.teintes[q.def.icone][2], 0.34);
    q.groupe = gP;
  });
  dessinerPlaques(1);

  // OMEGA (17/12) : grand bouton lecture rouge en relief, posé sur le coin de la page (il remplace le triangle blanc)
  const prisme = new THREE.Group();
  prisme.name = 'video-bouton-lecture';
  prisme.position.fromArray(BOUTON_LECTURE.position);
  prisme.rotation.set(BOUTON_LECTURE.rotation[0], BOUTON_LECTURE.rotation[1], BOUTON_LECTURE.rotation[2]);
  {
    const B = BOUTON_LECTURE, b = 0.07, seg = basse ? 2 : 5;
    const geoB = new THREE.ExtrudeGeometry(formeArrondie(B.l - 2 * b, B.h - 2 * b, B.r - b), {
      depth: B.ep - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: seg, curveSegments: basse ? 4 : 10,
    });
    geoB.translate(0, 0, -B.ep / 2 + b);
    const matB = mats.accent('#FF0F1B');
    matB.roughness = 0.32;
    matB.emissive = new THREE.Color('#8E0008');
    const corps = new THREE.Mesh(garder(geoB), matB);
    const tri = new THREE.Shape(), T = 0.19, r = 0.035;
    const S = [[-T * 0.72, T * 0.98], [T * 1.02, 0], [-T * 0.72, -T * 0.98]];
    S.forEach((c, k) => {                      // triangle aux pointes adoucies
      const a = S[(k + 2) % 3], z = S[(k + 1) % 3];
      const vers = (q) => { const d = Math.hypot(q[0] - c[0], q[1] - c[1]); return [c[0] + ((q[0] - c[0]) / d) * r, c[1] + ((q[1] - c[1]) / d) * r]; };
      const e = vers(a), o = vers(z);
      if (k) tri.lineTo(e[0], e[1]); else tri.moveTo(e[0], e[1]);
      tri.quadraticCurveTo(c[0], c[1], o[0], o[1]);
    });
    tri.closePath();
    const geoT = new THREE.ExtrudeGeometry(tri, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2, curveSegments: 4 });
    geoT.translate(0, 0, B.ep / 2 + 0.005);
    const matT = mats.accent('#FFFFFF');
    matT.emissive = new THREE.Color('#9A9A9A');
    const triangle = new THREE.Mesh(garder(geoT), matT);
    corps.name = 'video-bouton-corps';
    triangle.name = 'video-bouton-triangle';
    corps.raycast = triangle.raycast = rien;
    prisme.add(corps, triangle);
    halo(prisme, B.l, B.h, 0, 0, -B.ep / 2 - 0.05, '#FF2028', 0.42);
  }
  gCartes.add(prisme);
  ombres.ajouter(OMBRE_CARTES);
  const iOmbrePrisme = ombres.ajouter(OMBRE_PRISME);
  const posePrisme = Object.assign({}, OMBRE_PRISME);   // réutilisé à chaque image (aucune allocation)

  // OMEGA (04/12) : caméscope blanc et rouge qui flotte à droite de la carte TikTok, objectif tourné vers le
  // visiteur ; voyant REC qui clignote. Trois lots fusionnés (blanc, sombre, rouge) + le voyant.
  const camescope = new THREE.Group();
  camescope.name = 'video-camescope';
  camescope.position.fromArray(CAMESCOPE.position);
  gCartes.add(camescope);
  const pivotCam = new THREE.Group();          // flottement et panoramique, sans toucher à la visée
  camescope.add(pivotCam);
  const lotsCam = { blanc: [], sombre: [], rouge: [] };
  {
    const corps = new THREE.ExtrudeGeometry(formeArrondie(0.62, 0.36, 0.09), { depth: 0.30, bevelEnabled: !basse, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2, curveSegments: basse ? 3 : 6 });
    corps.translate(0, 0, -0.15);
    corps.rotateY(Math.PI / 2);                // longueur le long de z (objectif vers +z)
    lotsCam.blanc.push(corps);
    const poignee = new THREE.BoxGeometry(0.07, 0.05, 0.40); poignee.translate(0, 0.27, -0.02); lotsCam.blanc.push(poignee);
    for (const z of [-0.18, 0.14]) { const pied = new THREE.BoxGeometry(0.06, 0.08, 0.05); pied.translate(0, 0.215, z); lotsCam.blanc.push(pied); }
    const fut = new THREE.CylinderGeometry(0.125, 0.135, 0.24, basse ? 10 : 18); fut.rotateX(Math.PI / 2); fut.translate(0, 0.02, 0.43); lotsCam.sombre.push(fut);
    const verre = new THREE.CylinderGeometry(0.098, 0.098, 0.012, basse ? 10 : 18); verre.rotateX(Math.PI / 2); verre.translate(0, 0.02, 0.578); lotsCam.sombre.push(verre);
    const viseur = new THREE.CylinderGeometry(0.05, 0.05, 0.16, 12); viseur.rotateX(Math.PI / 2); viseur.translate(0, 0.15, -0.36); lotsCam.sombre.push(viseur);
    const ecran = new THREE.BoxGeometry(0.02, 0.22, 0.30); ecran.rotateY(-0.55); ecran.translate(0.26, 0.02, 0.0); lotsCam.sombre.push(ecran);
    const bague = new THREE.CylinderGeometry(0.142, 0.142, 0.05, basse ? 10 : 18); bague.rotateX(Math.PI / 2); bague.translate(0, 0.02, 0.555); lotsCam.rouge.push(bague);
    const sangle = new THREE.BoxGeometry(0.02, 0.18, 0.46); sangle.translate(-0.175, -0.01, -0.02); lotsCam.rouge.push(sangle);
  }
  const fusionCam = (geos, mat, nom) => {
    let g = null;
    try { g = mergeGeometries(geos.map((x) => x.index ? x.toNonIndexed() : x), false); } catch (e) { g = null; }
    for (const x of geos) x.dispose();
    if (!g) return null;
    const m = new THREE.Mesh(garder(g), mat);
    m.name = nom;
    m.raycast = rien;
    pivotCam.add(m);
    return m;
  };
  fusionCam(lotsCam.blanc, mats.blanc, 'video-camescope-blanc');
  fusionCam(lotsCam.sombre, mats.encre, 'video-camescope-sombre');
  fusionCam(lotsCam.rouge, matRouge, 'video-camescope-rouge');
  const voyantRec = new THREE.Mesh(garder(new THREE.SphereGeometry(0.03, 12, 8)), matRouge);
  voyantRec.name = 'video-camescope-rec';
  voyantRec.position.set(0.1, 0.17, 0.26);
  voyantRec.raycast = rien;
  pivotCam.add(voyantRec);
  camescope.scale.setScalar(CAMESCOPE.echelle);
  {
    // visée : vers la caméra de k0, un peu à droite d'elle (vue de 3/4)
    gCartes.updateWorldMatrix(true, false);
    const plan = PLANS.find((k) => Math.abs(k.p - STATIONS[0]) < 1e-6);
    const cible = new THREE.Vector3().fromArray(plan ? plan.position : [2.3, 3.65, 21.9]).add(new THREE.Vector3().fromArray(CAMESCOPE.visee));
    camescope.lookAt(cible.add(groupe.position));
  }
  _v.fromArray(CAMESCOPE.position).applyMatrix4(mG0);
  const iOmbreCam = ombres.ajouter({ x: _v.x, z: _v.z, h: _v.y, rx: 1.1, rz: 0.9, k: 0.14 });
  const poseOmbreCam = { x: _v.x, z: _v.z, h: _v.y, rx: 1.1, rz: 0.9, k: 0.14 };
  const ombreCamH = poseOmbreCam.h;
  await ceder();

  // ============================================================ 3. k1 : la frise de montage (§3.4)
  const gFrise = new THREE.Group();
  gFrise.name = 'video-frise';
  gFrise.position.fromArray(G1.origine);
  gFrise.rotation.y = G1.ry;
  groupe.add(gFrise);
  // zone du moteur (sujet de k1) : la frise dépliée, fixe et jamais dessinée (le cadre, lui, part de l'échelle 1e-4)
  const hautApercu = APERCU.y + APERCU.h / 2;
  const zoneFrise = new THREE.Mesh(garder(new THREE.BoxGeometry(FRISE.l, hautApercu - FRISE.bas, 0.06)), matCorps);
  zoneFrise.name = 'video-frise-zone';
  zoneFrise.position.set(0, (hautApercu + FRISE.bas) / 2, -0.03);
  zoneFrise.visible = false;
  zoneFrise.raycast = rien;
  zoneFrise.userData.sansInstance = true;
  gFrise.add(zoneFrise);
  const gCadre = new THREE.Group();          // F : pivot au milieu du bord gauche, échelle uniforme
  gCadre.name = 'video-frise-cadre';
  gCadre.position.fromArray(FRISE.pivot);
  gFrise.add(gCadre);
  const gContenu = new THREE.Group();        // C : mêmes coordonnées que G1
  gContenu.name = 'video-frise-contenu';
  gContenu.position.set(-FRISE.pivot[0], -FRISE.pivot[1], -FRISE.pivot[2]);
  gCadre.add(gContenu);

  const corpsFrise = new THREE.Mesh(garder(geoDalle(FRISE.l, FRISE.h, 0.12, 0.08, basse)), matCorps);
  corpsFrise.name = 'video-frise-corps';
  corpsFrise.position.set(0, FRISE.y, -0.04);
  halo(gContenu, FRISE.l, FRISE.h, 0, FRISE.y, -0.2, '#FF2A3A', 0.5);
  gContenu.add(corpsFrise);
  const K_FRISE = FRISE.toile[0] / FRISE.l;
  const tlFrise = creerToile(basse ? FRISE.toile[0] / 2 : FRISE.toile[0], basse ? FRISE.toile[1] / 2 : FRISE.toile[1],
    FRISE.l * K_FRISE, FRISE.h * K_FRISE);
  const texFrise = garder(texCanvas(tlFrise.canvas, ctx));
  dessinerFrise(tlFrise.g, K_FRISE);
  const faceFrise = new THREE.Mesh(garder(geoArrondie(FRISE.l, FRISE.h, 0.12)), faceTexte(texFrise, false));
  faceFrise.name = 'video-frise-face';
  faceFrise.position.set(0, FRISE.y, 0.002);
  gContenu.add(faceFrise);
  const ombreFrise = new THREE.Mesh(geoQuad, matOmbreCarte);
  ombreFrise.name = 'video-frise-ombre';
  ombreFrise.position.fromArray(FRISE.ombre);
  ombreFrise.scale.set((FRISE.l * 1.08) / OMBRE_FX, (FRISE.h * 1.08) / OMBRE_FY, 1);
  ombreFrise.raycast = rien;
  gContenu.add(ombreFrise);

  // timecode (texture dynamique, redessinée seulement quand la chaîne change)
  const tlTc = creerToile(basse ? TIMECODE.toile[0] / 2 : TIMECODE.toile[0], basse ? TIMECODE.toile[1] / 2 : TIMECODE.toile[1],
    TIMECODE.toile[0], TIMECODE.toile[1]);
  const texTc = garder(texCanvas(tlTc.canvas, ctx));
  let tcChaine = timecode(X_PISTE[0]);
  dessinerTimecode(tlTc.g, tcChaine);
  const plaqueTc = new THREE.Mesh(garder(new THREE.PlaneGeometry(TIMECODE.l, TIMECODE.h)), faceTexte(texTc, false));
  plaqueTc.name = 'video-timecode';
  plaqueTc.position.fromArray(TIMECODE.position);
  gContenu.add(plaqueTc);

  // OMEGA (17/12) : atlas du montage (trois miniatures + libellés) et écran d'aperçu
  const texMontage = garder(texCanvas(tlMontage.canvas, ctx));
  const matMontage = faceTexte(texMontage, false);
  majMontage = () => { texMontage.needsUpdate = true; };
  dessinerMontage();
  const gApercu = new THREE.Group();
  gApercu.name = 'video-apercu';
  gApercu.position.set(0, APERCU.y, 0.02);
  gContenu.add(gApercu);
  halo(gApercu, APERCU.l, APERCU.h, -0.5, 0, -0.2, '#FF2A3A', 0.55);
  halo(gApercu, APERCU.l, APERCU.h, 0.7, 0, -0.22, '#3D5BFF', 0.55);
  const corpsApercu = new THREE.Mesh(garder(geoDalle(APERCU.l, APERCU.h, APERCU.r, 0.08, basse)), matCorps);
  corpsApercu.name = 'video-apercu-corps';
  gApercu.add(corpsApercu);
  const pied = new THREE.Mesh(garder(new THREE.BoxGeometry(0.16, 0.2, 0.05)), matCorps);
  pied.position.set(0, -APERCU.h / 2 - 0.06, -0.02);
  gApercu.add(pied);
  const geoImage = garder(geoArrondie(APERCU.l - 2 * APERCU.marge, APERCU.h - 2 * APERCU.marge, 0.06, 6,
    [0.002, MONTAGE.bandeau / (MONTAGE.cellule[1] + MONTAGE.bandeau) + 0.004, 1 / 3 - 0.002, 0.998]));
  const uImage = Float32Array.from({ length: geoImage.attributes.uv.count }, (_, i) => geoImage.attributes.uv.getX(i));
  const imageApercu = new THREE.Mesh(geoImage, matMontage);
  imageApercu.name = 'video-apercu-image';
  imageApercu.position.z = 0.044;
  gApercu.add(imageApercu);
  let clipVu = 0;
  function montrerClip(x) {
    const clips = PISTES.find((q) => q.images).clips;
    let k = 0;
    while (k < clips.length - 1 && x > clips[k][1] + 0.03) k++;
    k %= 3;
    if (k === clipVu) return;
    clipVu = k;
    for (let i = 0; i < uImage.length; i++) geoImage.attributes.uv.setX(i, uImage[i] + k / 3);
    geoImage.attributes.uv.needsUpdate = true;
  }

  // pistes : groupes à x′ −2,28 (échelle en x), clips en dalles arrondies fusionnées par piste
  const pistes = PISTES.map((pi) => {
    const gP = new THREE.Group();
    gP.name = 'video-piste-' + pi.code;
    gP.position.set(X_PISTE[0], pi.y, 0);
    gContenu.add(gP);
    const hC = pi.h || CLIP.h;
    const geos = pi.clips.map(([a, b]) => dalle(b - a, hC, CLIP.r, CLIP.ep).translate((a + b) / 2 - X_PISTE[0], 0, CLIP.z));
    fusionnerDalles(geos, pi.images ? mats.blanc : mats.accent(pi.teinte), gP, 'video-clips-' + pi.code);
    // images des clips (pellicule de la miniature, répétée) ou libellés des titres : une seule texture
    const quads = [];
    const zF = CLIP.z + CLIP.ep + 0.003, hA = MONTAGE.cellule[1] + MONTAGE.bandeau;
    if (pi.images) {
      const h = hC - 0.04, lI = h * 16 / 9, v0 = MONTAGE.bandeau / hA;
      pi.clips.forEach(([a, b], k) => {
        const u = (k % 3) / 3, fin = b - 0.02;
        for (let x = a + 0.02; x < fin - 0.02; x += lI) {
          const w = Math.min(lI, fin - x);
          quads.push({ matrice: new THREE.Matrix4().makeTranslation(x + w / 2 - X_PISTE[0], 0, zF), largeur: w, hauteur: h, uv: [u + 0.001, v0 + 0.004, u + (w / lI) / 3 - 0.001, 0.998] });
        }
      });
    } else if (pi.textes) {
      const h = 0.26, l = h * (MONTAGE.cellule[0] / MONTAGE.bandeau) * 0.5;
      pi.clips.forEach(([a, b], k) => quads.push({
        matrice: new THREE.Matrix4().makeTranslation((a + b) / 2 - X_PISTE[0], 0, zF), largeur: l, hauteur: h,
        uv: [(k * 0.5) / 3, 0, ((k + 1) * 0.5) / 3, MONTAGE.bandeau / hA],
      }));
    }
    if (quads.length) {
      const m = new THREE.Mesh(garder(quadsFusionnes(quads)), matMontage);
      m.name = 'video-images-' + pi.code;
      m.raycast = rien;
      gP.add(m);
    }
    return { def: pi, groupe: gP };
  });
  // forme d'onde : un InstancedMesh (rouge très sombre sur les clips clairs, sans instanceColor), enfant de A1
  const xsOnde = barresOnde(basse ? ONDE.pasBasse : ONDE.pas);
  const onde = new THREE.InstancedMesh(garder(new THREE.BoxGeometry(1, 1, 1)), matOnde, xsOnde.length);
  onde.name = 'video-onde';
  _q.identity();
  xsOnde.forEach((x, j) => {
    _v.set(x - X_PISTE[0], 0, ONDE.z);
    _s.set(ONDE.largeur, hauteurOnde(x), ONDE.profondeur);
    _m.compose(_v, _q, _s);
    onde.setMatrixAt(j, _m);
  });
  onde.instanceMatrix.needsUpdate = true;
  onde.computeBoundingSphere();
  pistes.find((x) => x.def.onde).groupe.add(onde);

  // OMEGA (04/12) : images clés en losange sur les clips (blanches sur l'habillage rouge, rouges sur le montage
  // blanc), comme dans un logiciel de montage. Un InstancedMesh par piste, enfant de sa piste (il s'assemble avec
  // elle) ; MeshStandard instancié = programme de la forme d'onde.
  const clesFrise = [];
  {
    const geoCle = garder(new THREE.OctahedronGeometry(CLES.rayon, 0));
    _q.identity();
    _s.set(1, 1.15, CLES.aplat);
    for (const pi of pistes) {
      const xs = CLES.pistes[pi.def.code];
      if (!xs || !xs.length) continue;
      const m = new THREE.InstancedMesh(geoCle, mats.blanc, xs.length);
      m.name = 'video-cles-' + pi.def.code;
      m.raycast = rien;
      xs.forEach((x, j) => {
        _v.set(x - X_PISTE[0], 0, CLES.z);
        _m.compose(_v, _q, _s);
        m.setMatrixAt(j, _m);
      });
      m.instanceMatrix.needsUpdate = true;
      m.computeBoundingSphere();
      pi.groupe.add(m);
      clesFrise.push(m);
    }
  }

  // tête de lecture : un polygone extrudé, origine sur la ligne d'or
  const formeTete = new THREE.Shape();
  TETE.polygone.forEach(([x, y], k) => (k ? formeTete.lineTo(x, y) : formeTete.moveTo(x, y)));
  formeTete.closePath();
  const geoTete = garder(new THREE.ExtrudeGeometry(formeTete, { depth: TETE.ep, bevelEnabled: false, curveSegments: 1 }));
  geoTete.translate(0, 0, -TETE.ep / 2);
  const teteLecture = new THREE.Mesh(geoTete, matRouge);
  teteLecture.name = 'video-tete-lecture';
  teteLecture.position.set(X_PISTE[0], TETE.y, TETE.z);
  gContenu.add(teteLecture);

  // ombres douces de la frise (k suivant l'assemblage)
  const iOmbresFrise = OMBRES_FRISE.map(([x, z]) => ombres.ajouter({ x, z, h: OMBRE_FRISE.h, rx: OMBRE_FRISE.rx, rz: OMBRE_FRISE.rz, k: 0 }));
  // assemblage au repos : rien n'existe avant p 0,33
  gCadre.scale.setScalar(1e-4);
  gCadre.visible = false;
  for (const pi of pistes) { pi.groupe.scale.x = 1e-4; pi.groupe.visible = false; }
  await ceder();

  // ============================================================ 4. k2 : moniteurs « à la une » (§3.5)
  const gBanc = new THREE.Group();
  gBanc.name = 'video-banc';
  gBanc.position.fromArray(G2.origine);
  gBanc.rotation.y = G2.ry;
  groupe.add(gBanc);
  const mG2 = matriceDe(G2.origine, G2.ry);
  const geoRemplissage = new Map();          // une géométrie par hauteur de remplissage
  const moniteurs = [];
  for (let i = 0; i < MONITEURS.length; i++) {
    const mo = MONITEURS[i];
    const d = mo.def;
    const v = video(i);
    const gM = new THREE.Group();
    gM.name = 'video-moniteur-' + (i + 1);
    gM.position.fromArray(mo.position);
    gBanc.add(gM);
    const corps = new THREE.Mesh(garder(geoDalle(d.l, d.h, RAYON_MONITEUR, EPAISSEUR_MONITEUR, basse)), matCorps);
    for (const [c, f, dx] of LUEURS_BANC[i]) halo(gM, d.l, d.h, dx, 0, -0.16 - 0.02 * Math.abs(dx), c, f);
    corps.name = 'video-moniteur-corps-' + (i + 1);
    gM.add(corps);

    // emplacement vide « Miniature à venir » (kit studio) ; repli : dessiné dans le chrome
    let emp = null;
    try {
      // OMEGA (sombre) : vignette vide = cadre sombre, filet clair, libellé clair (texte Outfit posé par studio.js) ;
      // la carte qui entoure la face prend le rouge profond des corps (copie de la palette, blanc remplacé : la
      // palette d'origine n'est pas touchée et reste libérée par mats.dispose)
      emp = creerEmplacement(ctx, {
        largeur: d.slot.l, hauteur: d.slot.h, texte: 'Miniature à venir', accent: FILET_EMPLACEMENT, fond: FOND_EMPLACEMENT,
        materiaux: Object.assign({}, mats, { blanc: matCorps }),
      });
      if (!emp || !emp.groupe || !emp.groupe.isObject3D) throw new Error('emplacement invalide');
      const o = emp.groupe.getObjectByName('emplacement-ombre'); if (o) o.visible = false;   // le corps la cache déjà
      emp.groupe.position.set(0, d.slot.y, Z_EMPLACEMENT);
      gM.add(emp.groupe);
      const image = txt(v.miniature);
      if (image && estFn(emp.setImage)) {
        Promise.resolve(emp.setImage(image)).catch((err) => console.warn('[video] miniature introuvable : emplacement conservé.', err));
      }
    } catch (err) {
      console.warn('[video] creerEmplacement indisponible : emplacement dessiné dans le chrome.', err);
      if (emp && estFn(emp.dispose)) { try { emp.dispose(); } catch (e) { /* rien */ } }
      emp = null;
    }

    // chrome : face texte (fond de l'emplacement, piste de progression, rangée « ▶ 0n Titre »)
    const tl = creerToile(basse ? d.toile[0] / 2 : d.toile[0], basse ? Math.round(d.toile[1] / 2) : d.toile[1], d.l * PX_M, d.h * PX_M);
    const tex = garder(texCanvas(tl.canvas, ctx));
    const titre = txt(v.titre);
    dessinerChrome(tl.g, d, i, titre, !emp);
    const face = new THREE.Mesh(garder(geoArrondie(d.l, d.h, RAYON_MONITEUR)), faceTexte(tex, false));
    face.name = 'video-moniteur-chrome-' + (i + 1);
    face.position.z = Z_CHROME;
    gM.add(face);

    // remplissage rouge : grandit depuis son bout gauche
    let geoR = geoRemplissage.get(d.remplissage.h);
    if (!geoR) {
      geoR = garder(new THREE.PlaneGeometry(1, d.remplissage.h));
      geoR.translate(0.5, 0, 0);
      geoRemplissage.set(d.remplissage.h, geoR);
    }
    const remplissage = new THREE.Mesh(geoR, matRemplissage);
    remplissage.name = 'video-remplissage-' + (i + 1);
    remplissage.position.set(d.remplissage.x, d.remplissage.y, Z_REMPLISSAGE);
    remplissage.scale.x = 1e-4;
    remplissage.visible = false;
    remplissage.raycast = rien;
    gM.add(remplissage);

    // clic : la vidéo si son lien est valide, sinon la station k2 (inscrit par update hors de la carte A)
    const lien = txt(v.lien);
    masquables.push({
      objet: gM, retirer: null, cachee: (p) => p < FIN_CARTE_A,
      o: {
        libelle: lienOk(lien) ? 'Voir la vidéo' : 'Voir la sélection',
        clic: () => {
          if (lienOk(lien)) ouvrir(lien);
          else aller({ chapitre: 'video', station: 2 });
        },
      },
    });
    moniteurs.push({ def: d, groupe: gM, emp, toile: tl, tex, titre, remplissage });
    await ceder();
  }
  quadsOmbres.push({
    matrice: mG2.clone().multiply(new THREE.Matrix4().makeTranslation(0.12, -0.22, -0.25)),
    largeur: (BANC.l * 1.08) / OMBRE_FX, hauteur: (BANC.h * 1.08) / OMBRE_FY,
  });
  for (const [x, z] of OMBRES_BANC) ombres.ajouter({ x, z, h: OMBRE_BANC.h, rx: OMBRE_BANC.rx, rz: OMBRE_BANC.rz, k: OMBRE_BANC.k });

  // OMEGA (04/12) : bouton « S'ABONNER » sous le petit moniteur de droite. Un curseur vient le cliquer toutes les
  // ABONNER.cycle secondes et il passe à « ABONNÉ » (rouge profond), puis revient. Mouvement réduit : bouton fixe,
  // sans curseur. Clic : la chaîne YouTube (inscrit par update hors de la plage où la carte A le cache).
  const gAbo = new THREE.Group();
  gAbo.name = 'video-abonner';
  gAbo.position.fromArray(ABONNER.position);
  gBanc.add(gAbo);
  const pivotAbo = new THREE.Group();          // écrasement du clic (échelle), sans toucher à la position
  gAbo.add(pivotAbo);
  const geoAbo = garder(new THREE.ExtrudeGeometry(formeArrondie(ABONNER.l, ABONNER.h, ABONNER.h * 0.45), {
    depth: ABONNER.p, bevelEnabled: !basse, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 2, curveSegments: basse ? 3 : 5,
  }));
  geoAbo.translate(0, 0, -ABONNER.p / 2);
  const corpsAbo = new THREE.Mesh(geoAbo, matRouge);
  corpsAbo.name = 'video-abonner-corps';
  pivotAbo.add(corpsAbo);
  const K_ABO = ABONNER.toile[0] / ABONNER.l;
  const tlAbo = creerToile(basse ? ABONNER.toile[0] / 2 : ABONNER.toile[0], basse ? ABONNER.toile[1] / 2 : ABONNER.toile[1],
    ABONNER.l * K_ABO, ABONNER.h * 2 * K_ABO);
  const texAbo = garder(texCanvas(tlAbo.canvas, ctx));
  texAbo.repeat.set(1, 0.5);
  texAbo.offset.set(0, 0.5);                   // rangée du haut : « S'ABONNER »
  dessinerAbonner(tlAbo.g, K_ABO);
  const faceAbo = new THREE.Mesh(garder(new THREE.PlaneGeometry(ABONNER.l, ABONNER.h)), faceTexte(texAbo, true));
  faceAbo.name = 'video-abonner-face';
  faceAbo.position.z = ABONNER.p / 2 + (basse ? 0.004 : 0.019);
  pivotAbo.add(faceAbo);
  let abonne = false;
  const poserAbonne = (oui) => {
    if (abonne === oui) return;
    abonne = oui;
    corpsAbo.material = oui ? matCorps : matRouge;
    texAbo.offset.y = oui ? 0 : 0.5;
  };
  // curseur : flèche blanche extrudée (pointe à l'origine)
  const formeCurseur = new THREE.Shape();
  [[0, 0], [0, -0.30], [0.072, -0.236], [0.122, -0.345], [0.170, -0.324], [0.120, -0.216], [0.212, -0.214]]
    .forEach(([x, y], k) => (k ? formeCurseur.lineTo(x, y) : formeCurseur.moveTo(x, y)));
  formeCurseur.closePath();
  const geoCurseur = garder(new THREE.ExtrudeGeometry(formeCurseur, { depth: 0.035, bevelEnabled: !basse, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 1, curveSegments: 1 }));
  const curseur = new THREE.Mesh(geoCurseur, mats.blanc);
  curseur.name = 'video-abonner-curseur';
  curseur.raycast = rien;
  curseur.position.fromArray(ABONNER.curseurDepart);
  curseur.visible = !reduit;
  gAbo.add(curseur);
  const urlChaine = txt(L.youtube);
  if (lienOk(urlChaine)) {
    masquables.push({
      objet: gAbo, retirer: null, cachee: (p) => p < FIN_CARTE_A,
      o: { libelle: 'Ouvrir la chaîne YouTube', clic: () => ouvrir(urlChaine) },
    });
  } else {
    corpsAbo.raycast = rien;
    faceAbo.raycast = rien;
  }
  const _va = new THREE.Vector3(), _vb = new THREE.Vector3();

  // ombres de carte statiques (cartes A, B et banc) : un seul appel de dessin
  const ombresCartes = new THREE.Mesh(garder(quadsFusionnes(quadsOmbres)), matOmbreCarte);
  ombresCartes.name = 'video-ombres-cartes';
  ombresCartes.raycast = rien;
  groupe.add(ombresCartes);
  await ceder();

  // ============================================================ 5. seuil de sortie → Design & 3D (§3.7)
  let portail = null;
  let survolSortie = false;
  try {
    portail = creerPortail(ctx, { monde: 'design', position: [0, 3.45, Z_SORTIE], materiaux: mats, ombres });
    if (!portail || !portail.groupe || !portail.groupe.isObject3D) throw new Error('portail invalide');
    if (portail.groupe.position.lengthSq() < 1e-8) portail.groupe.position.set(0, 3.45, Z_SORTIE);
    if (!portail.groupe.name) portail.groupe.name = 'video-seuil-design';
    groupe.add(portail.groupe);
    // cliquable (§0.5 f), sauf pendant que la carte A le cache (inscrit par update)
    masquables.push({
      objet: portail.groupe, retirer: null, cachee: (p) => p > P_ARR && p < FIN_CARTE_A,
      o: {
        libelle: 'Entrer · Design & 3D',
        sonSurvol: 'affiche',
        survol(on) { survolSortie = !!on; if (portail) portail.setSurvol(!!on); },
        clic() { aller({ chapitre: 'design' }); },
      },
    });
  } catch (err) {
    console.error('[video] seuil de sortie impossible : la traversée garde son aplat de couleur.', err);
    if (portail && estFn(portail.dispose)) { try { portail.dispose(); } catch (e) { /* rien */ } }
    portail = null;
  }
  // l'accent de sortie est celui du champ du seuil (le masque de traversée doit avoir le même hex)
  const accentSortie = (portail && typeof portail.accent === 'string' && portail.accent) || accentDe('design', ACCENT_SUIVANT);

  const ancreSortie = new THREE.Object3D();
  ancreSortie.name = 'video-ancre-sortie';
  ancreSortie.position.fromArray(ANCRE_SORTIE);
  groupe.add(ancreSortie);

  // redessin des textures texte si une police arrive après la construction
  function redessinerTextes() {
    if (detruit) return;
    dessinerCartes();
    dessinerFrise(tlFrise.g, K_FRISE);
    texFrise.needsUpdate = true;
    dessinerTimecode(tlTc.g, tcChaine);
    texTc.needsUpdate = true;
    for (let i = 0; i < moniteurs.length; i++) {
      const mo = moniteurs[i];
      dessinerChrome(mo.toile.g, mo.def, i, mo.titre, !mo.emp);
      mo.tex.needsUpdate = true;
    }
    dessinerPlaques(1);
    dessinerMontage();
    dessinerAbonner(tlAbo.g, K_ABO);
    texAbo.needsUpdate = true;
  }
  for (const spec of SPECS_POLICES) apresPolice(spec, redessinerTextes);

  // ============================================================ 6. état et comportements
  let actif = false;
  let allumage = 0, attenteAllumage = false, enAllumage = false;
  let eclat = 0;
  let spill = 0, proprio = -1;               // propriétaire du reflet or[1] : −1 aucun, 0-2 station, 3 sortie
  let pressePrec = true;
  let ecoute = false, ancrePosee = false;
  let sCadrePose = -1;
  let compte = -1, compteDessin = -1;        // plaques chiffrées : part du comptage (−1 : pas encore arrivées)
  const tete = { x: X_PISTE[0], v: 0 };      // x_aff (ressort, amortissement 0,8)
  let reinitTete = true, tapX = X_PISTE[0], tapRestant = 0, tcAttente = 0, xTipPrec = X_PISTE[0];
  const _w = new THREE.Vector3(), _inv = new THREE.Matrix4(), _ray = new THREE.Ray();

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
    ctx.ui.ancre('video-sortie', ancreSortie);
    ancrePosee = true;
  }
  function retirerAncre() {
    if (!ancrePosee) return;
    if (ctx.ui && estFn(ctx.ui.retirerAncre)) ctx.ui.retirerAncre('video-sortie');
    ancrePosee = false;
  }

  // x′ visé sur la carte de la frise (plan z′ = 0 du repère G1), null hors de la carte
  function xSurFrise(rayon) {
    gFrise.updateWorldMatrix(true, false);
    _inv.copy(gFrise.matrixWorld).invert();
    _ray.copy(rayon).applyMatrix4(_inv);
    const dz = _ray.direction.z;
    if (Math.abs(dz) < 1e-6) return null;
    const k = -_ray.origin.z / dz;
    if (!(k > 0)) return null;
    const x = _ray.origin.x + _ray.direction.x * k;
    const y = _ray.origin.y + _ray.direction.y * k;
    if (Math.abs(x) > FRISE.l / 2 || y < FRISE.bas || y > FRISE.haut) return null;
    return x;
  }

  // étape d'assemblage de la frise : fondu lissé, ou palier franc en mouvement réduit (§3.4)
  function etape(a, b, p) {
    return reduit ? (p >= a ? 1 : 0) : smoothstep(a, b, p);
  }

  // OMEGA (04/12) : cycle du bouton « S'ABONNER » : le curseur arrive (0,2-1,6 s), clique (1,6-1,95 s : le bouton
  // s'écrase, passe à « ABONNÉ » à 1,75 s), repart et disparaît (2,2-3 s) ; retour à « S'ABONNER » à 6,6 s
  function animerAbonner(t) {
    const A = ABONNER;
    const c = ((t % A.cycle) + A.cycle) % A.cycle;
    let sc = 0;
    if (c < 1.6) {
      _va.fromArray(A.curseurDepart); _vb.fromArray(A.curseurClic);
      curseur.position.lerpVectors(_va, _vb, smoothstep(0.2, 1.6, c));
      sc = smoothstep(0, 0.3, c);
    } else if (c < 2.2) {
      curseur.position.fromArray(A.curseurClic);
      sc = 1;
    } else if (c < 3.0) {
      _va.fromArray(A.curseurClic); _vb.fromArray(A.curseurFin);
      curseur.position.lerpVectors(_va, _vb, smoothstep(2.2, 3.0, c));
      sc = 1 - smoothstep(2.6, 3.0, c);
    }
    const presse = c >= 1.6 && c < 1.95 ? Math.sin(((c - 1.6) / 0.35) * Math.PI) : 0;
    const pop = c >= 6.6 && c < 6.9 ? Math.sin(((c - 6.6) / 0.3) * Math.PI) : 0;
    pivotAbo.scale.set(1 - 0.04 * presse + 0.04 * pop, 1 - 0.06 * presse + 0.04 * pop, Math.max(0.3, 1 - 0.45 * presse));
    curseur.scale.setScalar(Math.max(1e-4, sc * (1 - 0.12 * presse)));
    curseur.visible = sc > 1e-3;
    poserAbonne(c >= 1.75 && c < 6.6);
  }

  // ============================================================ update (§3.9, dans cet ordre)
  // OMEGA (18/12) : l'avatar de Paul, une animation par monde (place donnée à l'écran, à la station)
  const avatarMonde = avatarDuMonde(ctx, groupe, {
    suite: ['filme'], fige: 1, plans: PLANS, plansPortrait: PLANS_PORTRAIT, station: meta.stations[0], decalage: 0, visible: [-1, meta.stations[0] + 0.032], force: 1.4,
    rideau: { fond: '#33040A', halo: '#E5202C' }, bureau: { gauche: 0.035, pieds: 0.955, haut: 0.88, large: 0.36, dist: 6, lacet: 0.16 }, telephone: { cx: 0.60, pieds: 0.865, haut: 0.52, large: 0.85, dist: 6, lacet: 0.1 }, lisereG: '#FF6A5E',
  });

  function update(etat) {
    if (!etat || detruit) return;
    // 1. état
    const dt = clamp(Number(etat.dt) || 0, 0, 0.05);
    const t = Number(etat.t) || 0;
    const p = clamp(Number(etat.p) || 0, 0, 1);
    const masque = Number.isFinite(+etat.masque) ? +etat.masque : 0;
    const souris = etat.souris || null;
    const presse = !!(souris && souris.presse);
    const frontAppui = presse && !pressePrec;
    pressePrec = presse;
    const kProche = stationProche(p);

    // 2. légende de sortie : seulement une fois la caméra recentrée sur le seuil ; banc et sortie inscrits hors de
    // la plage où la carte A les cache
    if (actif && p >= SEUIL_ANCRE) poserAncre(); else retirerAncre();
    for (let i = 0; i < masquables.length; i++) inscrire(masquables[i], !masquables[i].cachee(p));

    // 3. côté du texte → décalage de cadre (relu par le moteur, qui l'amortit)
    ambiance.decalageCadre = (p < CADRE_TEXTE[0] || p > CADRE_TEXTE[1]) ? 0 : (COTES[kProche] === 'gauche' ? DECALAGE : -DECALAGE);

    // 4. ligne : allumage 0,6 s dès que le masque passe sous 0,6 après activer(+1), puis U(p)
    if (attenteAllumage && masque < 0.6) { attenteAllumage = false; enAllumage = true; }
    if (enAllumage) {
      allumage = Math.min(1, allumage + dt / DUREE_ALLUMAGE);
      if (allumage >= 1) enAllumage = false;
    }
    const u = Math.max(uAllumage * easeOutCubic(allumage), progressionDe(p) / L_TRAIT);
    trait.setProgression(u);
    if (eclat > 0) {
      eclat = Math.max(0, eclat - dt / DUREE_ECLAT);
      if (estFn(trait.setEclat)) trait.setEclat(eclat);
    }
    trait.update(t, dt);
    avatarMonde.update(p, dt);

    // 5. assemblage de la frise (V1, puis A1, puis V2) ; mouvement réduit : par paliers
    const sCadre = etape(CADRE_ASSEMBLAGE[0], CADRE_ASSEMBLAGE[1], p);
    gCadre.scale.setScalar(Math.max(1e-4, sCadre));
    gCadre.visible = sCadre >= 1e-3;
    // l'écran d'aperçu s'ouvre pendant l'approche (il dépassait au-dessus de la page YouTube sur téléphone)
    const sApercu = etape(0.25, 0.36, p);
    gApercu.scale.setScalar(Math.max(1e-4, sApercu));
    gApercu.visible = sApercu >= 1e-3;
    for (const pi of pistes) {
      const s = etape(pi.def.debut, pi.def.debut + DUREE_PISTE, p);
      pi.groupe.scale.x = Math.max(1e-4, s);
      pi.groupe.visible = s >= 1e-3;
    }
    if (sCadre !== sCadrePose) {
      sCadrePose = sCadre;
      OMBRES_FRISE.forEach(([x, z], j) => ombres.poser(iOmbresFrise[j], {
        x, z, h: OMBRE_FRISE.h, rx: OMBRE_FRISE.rx, rz: OMBRE_FRISE.rz, k: OMBRE_FRISE.k * sCadre,
      }));
    }

    // 6. tête de lecture : sur la pointe (x_tip), ou glissée au survol / au doigt ; timecode
    const sPointe = u * L_TRAIT;
    const xTip = X_PISTE[0] + (X_PISTE[1] - X_PISTE[0]) * clamp((sPointe - S_REGLE[0]) / (S_REGLE[1] - S_REGLE[0]), 0, 1);
    const rayonOk = !!(souris && souris.rayon && souris.rayon.origin && souris.rayon.direction);
    if (reinitTete) { tete.x = xTip; tete.v = 0; xTipPrec = xTip; reinitTete = false; }
    if (reduit || basse || !rayonOk) {
      // sans glissement : exactement sur la pointe
      tete.x = xTip;
      tete.v = 0;
      tapRestant = 0;
    } else {
      let cible = xTip;
      const prete = masque < 0.5 && sCadre >= 0.999;
      if (tapRestant > 0) tapRestant = Math.max(0, tapRestant - dt);
      if (!prete) tapRestant = 0;
      else if (!tactile) {
        const x = xSurFrise(souris.rayon);
        if (x !== null) cible = clamp(x, X_PISTE[0], X_PISTE[1]);
      } else if (frontAppui) {
        const x = xSurFrise(souris.rayon);
        if (x !== null) { tapX = clamp(x, X_PISTE[0], X_PISTE[1]); tapRestant = DUREE_TAP; }
      }
      if (tapRestant > 0) cible = tapX;
      // hors glissement, la tête reste exactement sur la pointe (§3.6) : elle reçoit le pas de la pointe, et le
      // ressort ne résorbe que l'écart laissé par un glissement fini (sinon elle traînerait derrière au défilement)
      if (cible === xTip) tete.x += xTip - xTipPrec;
      ressort(tete, cible, RESSORT_TETE.raideur, RESSORT_TETE.zeta, dt);
    }
    xTipPrec = xTip;
    const xAff = clamp(tete.x, X_PISTE[0], X_PISTE[1]);
    teteLecture.position.x = xAff;
    montrerClip(xAff);
    tcAttente += dt;
    const chaine = timecode(xAff);
    if (chaine !== tcChaine && (!basse || tcAttente >= 0.1)) {
      tcChaine = chaine;
      tcAttente = 0;
      dessinerTimecode(tlTc.g, chaine);
      texTc.needsUpdate = true;
    }

    // 7. barres de progression des moniteurs (64 %, 50 %, 36 % à k2)
    for (let i = 0; i < moniteurs.length; i++) {
      const mo = moniteurs[i];
      const f = clamp((p - REMPLISSAGE.debut - REMPLISSAGE.ecart * i) / REMPLISSAGE.duree, 0, 1);
      mo.remplissage.scale.x = Math.max(1e-4, mo.def.remplissage.longueur * f);
      mo.remplissage.visible = f > 0.001;
    }

    // 8. prisme : flottement (pas en mouvement réduit) et son ombre
    if (!reduit) {
      const bob = BOUTON_LECTURE.bob * Math.sin((t * DEUX_PI) / BOUTON_LECTURE.periode);
      prisme.position.y = BOUTON_LECTURE.position[1] + bob;
      prisme.rotation.y = BOUTON_LECTURE.rotation[1] + 0.16 * Math.sin((t * DEUX_PI) / (BOUTON_LECTURE.periode * 1.6));
      posePrisme.h = OMBRE_PRISME.h + bob;
      ombres.poser(iOmbrePrisme, posePrisme);
    }

    // 8 ter. OMEGA (17/12) : plateau, et plaques chiffrées (elles sortent puis se comptent à l'arrivée)
    plateau.update(t);
    if (!reduit) {
      if (p > PLAQUES.oubli || p < 0.02) compte = -1;
      else if (compte < 0 && p > PLAQUES.entree && masque < 0.4) { compte = 0; compteDessin = -1; }
      if (compte >= 0 && compte < 1) {
        compte = Math.min(1, compte + dt / PLAQUES.duree);
        const image = Math.floor(compte * PLAQUES.duree * 30);
        if (image !== compteDessin || compte >= 1) { compteDessin = image; dessinerPlaques(compte >= 1 ? 1 : easeOutCubic(compte)); }
      }
      if (p < PLAQUES.oubli) {
        for (let i = 0; i < plaques.length; i++) {
          const q = plaques[i], x = compte < 0 ? 0 : clamp(compte * PLAQUES.duree / 0.5 - i * 0.22, 0, 1), k = x - 1;
          q.groupe.scale.setScalar(Math.max(1e-3, 1 + 2.2 * k * k * k + 1.2 * k * k));   // arrivée avec un léger rebond
          q.groupe.position.y = PLAQUES.y + 0.022 * Math.sin(t * 0.9 + i * 1.3);
        }
      }
    }

    // 8 bis. OMEGA (04/12) : décor du monde, caméscope (flottement, panoramique, REC), bouton « S'ABONNER » ;
    // rien ne bouge en mouvement réduit
    if (decor) decor.update(t, dt, etat.camera || ctx.camera);
    if (!reduit) {
      const bobC = CAMESCOPE.bob * Math.sin((t * DEUX_PI) / CAMESCOPE.periode);
      pivotCam.position.y = bobC;
      pivotCam.rotation.y = CAMESCOPE.pan * Math.sin((t * DEUX_PI) / (CAMESCOPE.periode * 1.7));
      poseOmbreCam.h = ombreCamH + bobC * CAMESCOPE.echelle;
      ombres.poser(iOmbreCam, poseOmbreCam);
      voyantRec.visible = (t % (2 * CAMESCOPE.rec)) < CAMESCOPE.rec;
      animerAbonner(t);
    }

    // 9. lumières : or[0] suit la pointe ; or[1] = reflet rouge sur la station, rose Design au survol de la sortie
    const rig = ctx.rig;
    if (rig && Array.isArray(rig.or)) {
      if (rig.or[0]) ctx.versMonde(trait.pointe(_w), rig.or[0].position);
      const lum = rig.or[1];
      if (lum) {
        let cible = 0, lambda = SPILL.lambda;
        if (survolSortie) {
          if (proprio !== 3) {
            proprio = 3;
            lum.color.set(ROSE_SORTIE);
            ctx.versMonde(SPILL_SORTIE, lum.position);
          }
          cible = SPILL.sortie;
          lambda = SPILL.lambdaSortie;
        } else if (proprio === 3) {
          // fin du survol : le rose s'éteint avant de rendre la main au rouge
          lambda = SPILL.lambdaSortie;
          if (spill < SPILL.retour) {
            proprio = -1;
            lum.color.set(ACCENT);
          }
        }
        if (proprio !== 3 && Math.abs(p - STATIONS[kProche]) < SPILL.fenetre) {
          if (proprio !== kProche) {
            proprio = kProche;
            ctx.versMonde(SPILL_STATIONS[kProche], lum.position);
          }
          cible = SPILL.intensite;
        }
        spill = damp(spill, cible, lambda, dt);
        lum.intensity = spill < 1e-3 ? 0 : spill;
      }
    }

    // 10. seuil de sortie (proximité : champ plat en accent de près) ; ombres douces en dernier
    if (portail && estFn(portail.update)) portail.update(etat);
    if (estFn(ombres.update)) ombres.update();
  }

  // ============================================================ activer / desactiver (§3.9)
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
    proprio = -1;
    // or[1] : appliquerAmbiance vient de passer (couleur, distance) ; remis à zéro par sûreté
    const lum = ctx.rig && Array.isArray(ctx.rig.or) ? ctx.rig.or[1] : null;
    if (lum) {
      lum.color.set(ACCENT);
      lum.distance = SPILL.distance;
      lum.intensity = 0;
    }
    pressePrec = true;                       // l'appui en cours (clic d'un saut) ne compte pas comme un tap
    ecouter();
    reinitTete = true;                       // la tête de lecture repart de la pointe
    tapRestant = 0;
    // la légende de sortie est posée par update() (p ≥ 0,86)
  }

  function desactiver() {
    actif = false;
    taire();
    retirerAncre();
    attenteAllumage = false;
    enAllumage = false;
    survolSortie = false;
    if (portail) portail.setSurvol(false);
    spill = 0;
    proprio = -1;
    tapRestant = 0;
    reinitTete = true;
    // les lumières du rig appartiennent déjà au chapitre suivant (son activer passe avant) : on n'y touche pas
  }

  // ============================================================ crochets lus par le moteur (local, §3.6)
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
  // pointe de la ligne une fois allumée, à la progression p : le moteur cadre chaque station avant même le premier
  // passage (zone libre) ; même formule que update(), allumage terminé
  function pointeTraitA(p, out) {
    return trait.pointA(Math.max(uAllumage, progressionDe(p) / L_TRAIT), out && out.isVector3 ? out : new THREE.Vector3());
  }
  function impactEclair(out) {
    return (out && out.isVector3 ? out : new THREE.Vector3()).fromArray(IMPACT);
  }

  // ============================================================ dispose (§3.13)
  function dispose() {
    avatarMonde.dispose();
    if (detruit) return;
    detruit = true;
    actif = false;
    taire();
    retirerAncre();
    for (const r of retraits) { try { r(); } catch (e) { /* rien */ } }
    retraits.length = 0;
    for (const x of masquables) inscrire(x, false);
    masquables.length = 0;
    try { trait.dispose(); } catch (e) { /* rien */ }
    if (portail) { try { portail.dispose(); } catch (e) { /* rien */ } portail = null; }
    for (const mo of moniteurs) if (mo.emp && estFn(mo.emp.dispose)) { try { mo.emp.dispose(); } catch (e) { /* rien */ } }
    try { ombres.dispose(); } catch (e) { /* rien */ }
    try { onde.dispose(); } catch (e) { /* rien */ }
    try { plateau.dispose(); } catch (e) { /* rien */ }
    for (const m of clesFrise) { try { m.dispose(); } catch (e) { /* rien */ } }
    if (decor) { try { decor.dispose(); } catch (e) { /* rien */ } decor = null; }
    for (const x of jetables) { try { x.dispose(); } catch (e) { /* rien */ } }
    jetables.length = 0;
    try { mats.dispose(); } catch (e) { /* rien */ }
    if (groupe.parent) groupe.parent.remove(groupe);
    groupe.clear();
  }

  if (estFn(ombres.update)) ombres.update();

  // ============================================================ API du chapitre (§3.13)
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
    portailEntree: { centre: [0, 3.45, 30], normale: [0, 0, -1], accent: accentVideo },
    portailSortie: { centre: [0, 3.45, Z_SORTIE], normale: [0, 0, -1], accent: accentSortie },
  };
}

export default { meta, creer };
