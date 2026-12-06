// js/chapitres/hub.js — Chapitre 00 « Accueil » : le studio blanc (lot D, SPEC_V3 §2).
// Cinq feuilles au format A (les seuils) reculent en diagonale sous une règle de sommaire ; six primitives
// flottent dans le vide avec leur couche « simulation » (ressorts, poussée du pointeur, crochets
// d'éditeur) ; trois formes lointaines dans la brume ; l'emplacement VIDE du futur personnage (anneau et
// ombre seulement) ; la ligne d'or part de cet emplacement et entre dans la feuille Code.
// Le hub reste noir et blanc : la couleur vit derrière les portails (direction artistique).
// OMEGA (sombre) : depuis le 02/12, le studio est une NUIT (#08090D, charte_sombre.md) : feuilles graphite à
// filets clairs, primitives claires (aucun objet noir), silhouettes de brume à peine plus claires que le fond,
// la ligne est jaune étincelante (état 'etincelant' de trait.js).
// Contrat : SPEC_V3 §9.0 (figé). Coordonnées locales en mètres, y vers le haut, on avance vers −z.
// Kit partagé : util/studio.js et util/portail.js (lot C), util/trait.js (lot A).

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, damp, dampV3, smoothstep, easeOutCubic, easeInCubic } from '../util/anim.js';
import { creerTrait } from '../util/trait.js';
import {
  MONDES, ambianceStudio, creerMateriaux, creerOmbres, creerPrimitives, creerCameraPlans,
} from '../util/studio.js';
import { creerPortail } from '../util/portail.js';

// ================================================================ meta (§2.1, §6.1)
export const meta = {
  id: 'hub',
  index: 0,
  numero: '00',
  nom: 'Accueil',
  libelle: 'ACCUEIL',
  lettre: '',
  hauteurVh: 200,
  stations: [0.12],
  contenu: [0, 0.45],
  raccord: null,
  decalageCadre: 0.10,
  accent: '#FFFFFF',
  fond: '#08090D',                    // OMEGA (sombre) : nuit de la charte (= MONDES.hub.fond)
};

// ================================================================ constantes de la scène (coordonnées locales)

// Les cinq seuils (§2.2) : centres d'ouverture, diagonale Δ = (+6, 0, −7), toutes les feuilles face à +z
const IDS_PORTAILS = ['code', 'depthblitz', 'video', 'design', 'contact'];
const CENTRES = [
  [-3.0, 3.45, -16],
  [3.0, 3.45, -23],
  [9.0, 3.45, -30],
  [15.0, 3.45, -37],
  [21.0, 3.45, -44],
];
// Repli si MONDES (studio.js) omet une clé ; OMEGA (sombre) : couleurs signatures de la charte
const REPLI_MONDES = {
  code: { nom: 'Code', accent: '#5865F2' },
  depthblitz: { nom: 'Depth Blitz', accent: '#62C9F5' },
  video: { nom: 'Vidéo & chaîne', accent: '#7A0B12' },
  design: { nom: 'Design & 3D', accent: '#8A1552' },
  contact: { nom: 'Contact', accent: '#12151C' },   // OMEGA : porte sombre à filet jaune (= MONDES.contact)
};

// Lumière d'accent au survol (§2.9) : or[1] glisse devant la feuille survolée.
// OMEGA (sombre) : une lumière #7A0B12 ou #8A1552 (accents foncés de Vidéo et Design) ne teinterait presque rien :
// le reflet prend la teinte vive du monde (second de la charte). Contact : reflet blanc, visible sur les filets
// clairs d'une feuille graphite.
const SPILL = { devant: 2.0, intensite: 3.0, lambda: 8, contact: '#FFFFFF', vifs: { video: '#FF3B30', design: '#FF5FB0' } };

// Ancres HTML (§2.10) : coin bas-gauche sous chaque cadre (bas du cadre à y 0,725)
const ANCRE_DECALAGE = [-1.98, -2.975, 0];
const ANCRES_RETRAIT = 0.55, ANCRES_RETOUR = 0.50;          // hystérésis sur p

// Règle de sommaire (claire depuis le mode sombre) et ses cinq tics au-dessus des centres (§2.2) ; hauts des feuilles à y 6,175
const REGLE = { a: [-5.0, 6.6, -13.67], b: [23.0, 6.6, -46.33], rayon: 0.025 };
const TIC = { rayon: 0.02, haut: 6.6, bas: 6.3 };

// Primitives proches (§2.2) : liste au format de creerPrimitives (§9.0)
// dims : sphère [r], cube [arête], tore [R, tube], cylindre [r, h], cône [r, h]
// OMEGA (sombre) : plus aucune primitive en 'encre' (un objet noir troue la nuit). Blanc cassé ('blanc' du kit,
// ≈ #E9ECF2) et gris clair #B9C0CC. Pas de pièce jaune : le jaune est réservé à la ligne qu'on suit, et un cube
// jaune virerait au moutarde sur sa face d'ombre (le propriétaire déteste les teintes brunes).
// La petite sphère noire (r 0,35 en (3,4 ; 1,4 ; 15), juste devant la caméra) est RETIRÉE : c'était la « boule
// noire » du tout début du site. Aucun code ne dépend de son index (dernier de la liste) : N_PRIMITIVES suit.
function listePrimitives() {
  // OMEGA (sombre, test navigateur) : la grande sphère (r 1,4 en (−9,5 ; 4,6 ; −20)) tombait juste derrière le nom,
  // sous le voile de lisibilité : une boule grise sombre, encore lue comme « la boule noire ». Retirée elle aussi.
  return [
    { forme: 'cube', dims: [1.2], materiau: 'blanc', position: [6.4, 0.6, -6], rotation: [0, 0.4, 0], libelle: 'Cube · 1,20 m' },
    { forme: 'cube', dims: [0.6], materiau: '#B9C0CC', position: [-6.0, 2.4, 4], rotation: [0.5, 0.7, 0], bob: [0.12, 7], libelle: 'Cube · 0,60 m' },
    { forme: 'tore', dims: [0.7, 0.18], materiau: 'blanc', position: [5.0, 5.4, 4], rotation: [1.2, 0, 0], bob: [0.10, 8], libelle: 'Tore · R 0,70 m' },
    { forme: 'cylindre', dims: [0.35, 1.6], materiau: '#B9C0CC', position: [-4.6, 0.8, 10], libelle: 'Cylindre · h 1,60 m' },
    { forme: 'cone', dims: [0.45, 0.9], materiau: 'blanc', position: [10.5, 6.2, -2], bob: [0.10, 6], libelle: 'Cône · h 0,90 m' },
  ];
}
const N_PRIMITIVES = 5;                   // OMEGA (sombre) : 7 → 5 (les deux sphères retirées)

// Formes lointaines dans la brume (§2.2) : sans ombre, sans interaction, toujours statiques.
// OMEGA (sombre) : graphite #303643 ; éclairage + brouillard (≈ 30-50 % de #08090D à 140-190 m) le ramènent vers
// #1B1F29-#2A303C à l'écran : des silhouettes à peine plus claires que la nuit, jamais noires ni blanches.
const BRUME_TEINTE = '#303643';
const BRUME = {
  sphere: { rayon: 8, position: [-40, 14, -110] },
  cube: { arete: 10, position: [55, 8, -140], rotation: [0.3, 0.6, 0] },
  tore: { R: 12, tube: 0.6, position: [10, 30, -160], rotation: [1.1, 0, 0] },
};

// Emplacement VIDE du personnage (§2.5) : face à la caméra de la station, cylindre de 2,5 m laissé libre
// OMEGA (sombre) : anneau gris clair #C4C9D4, tube 0,012 → 0,016 m (≈ 2,5 px en portrait au lieu de 2 : lisible
// sur la nuit, toujours discret). L'ombre reste (k 0,10) mais ne se voit presque plus sur le noir.
const EMPLACEMENT = {
  position: [1.5, 0, 12],
  lacet: -0.09,
  anneau: { R: 0.95, tube: 0.016, y: 0.01, teinte: '#C4C9D4' },
  ombre: { rayon: 0.9, k: 0.10 },
};

// Ligne d'or (§2.6) : style plan de métro, coudes à 45° au sol puis montée dans l'ouverture Code.
// P8 est 4 m derrière la feuille, caché par le champ opaque.
const POINTS_TRAIT = [
  [1.5, 0.02, 12],      // P0 : l'emplacement du personnage
  [1.5, 0.02, 4],
  [-1.5, 0.02, 1],
  [-1.5, 0.02, -6],
  [-3.0, 0.02, -7.5],
  [-3.0, 0.02, -9.0],
  [-3.0, 2.25, -11.0],
  [-3.0, 2.25, -12.0],  // P7 : finTrait, 4 m avant l'ouverture, dans son axe
  [-3.0, 2.25, -20.0],
];
const I_DEBUT = 0, I_FIN = 7;
const DUREE_DESSIN = 1.6;                 // s : la ligne se dessine une fois, de l'emplacement au portail
const OR_REPOS = [-3.0, 2.85, -12];        // or[0] au repos : réchauffe le cadre Code
const IMPACT = [1.5, 0.02, 4];             // éclair d'arrivée (saut cliqué) : sur la ligne, ≈ 20 m devant la station

// Caméra (§2.8) : clés paysage et portrait, interpolées par creerCameraPlans (Catmull-Rom centripète)
const PLANS = [
  { p: 0.00, position: [0.5, 3.4, 26], cible: [4.0, 3.2, -24], fov: 34 },
  { p: 0.12, position: [0.4, 3.35, 24], cible: [3.8, 3.2, -24], fov: 34 },        // station
  { p: 0.35, position: [-0.2, 3.3, 15], cible: [0.5, 3.2, -24], fov: 34 },
  { p: 0.60, position: [-1.6, 3.4, 4], cible: [-2.6, 3.45, -20], fov: 34 },
  { p: 0.833, position: [-3.0, 3.45, -5.5], cible: [-3.0, 3.45, -29.5], fov: 34 },
  { p: 0.90, position: [-3.0, 3.45, -8.0], cible: [-3.0, 3.45, -32.0], fov: 34 },  // = pose du pli à u = 0
  { p: 1.00, position: [-3.0, 3.45, -8.5], cible: [-3.0, 3.45, -32.5], fov: 34 },
];
// Portrait : la pose « 0.00 / 0.12 » du §2.8 n'est écrite qu'une fois, à p 0.12. Deux clés identiques
// donneraient un segment parasite (la Catmull-Rom recule de ≈ 0,11 m puis revient) ; echantillonnerStudio
// borne p à la première clé, donc la caméra reste fixe de p 0 à p 0.12 et plansCamera(0) rend cette pose.
const PLANS_PORTRAIT = [
  // OMEGA (test 375 × 812) : l'ancienne pose (2,5 ; 4,2 ; 26) → (5 ; 2,4 ; −40) mettait les portails à mi-hauteur,
  // sous le bloc de texte, et laissait le bas vide. Recul + visée relevée : portails vers 61-72 % de la hauteur.
  { p: 0.12, position: [3.5, 4.6, 30], cible: [6.0, 16.0, -40], fov: 34 },       // station (= pose de p 0)
  { p: 0.35, position: [0.5, 3.8, 15], cible: [0.0, 3.0, -24], fov: 34 },
  { p: 0.60, position: [-2.0, 3.6, 3], cible: [-3.0, 3.45, -20], fov: 34 },
  { p: 0.833, position: [-3.0, 3.45, -5.5], cible: [-3.0, 3.45, -29.5], fov: 34 },
  { p: 0.90, position: [-3.0, 3.45, -8.0], cible: [-3.0, 3.45, -32.0], fov: 34 },
  { p: 1.00, position: [-3.0, 3.45, -8.5], cible: [-3.0, 3.45, -32.5], fov: 34 },
];

// Intro (§2.8) : la caméra descend et avance jusqu'à la clé p = 0 ; les primitives apparaissent en cascade
const INTRO = { duree: 2.4, montee: 1.2, recul: 14, cibleMontee: 0.4, fov: 34 };
const CASCADE = { debut: 0.3, pas: 0.10, duree: 0.6, depassement: 1.2 };

// Plongée vers un portail cliqué (§2.9), sauf Code (défilement doux à travers le pli)
const PLONGEE = { duree: 0.45, poids: 0.85, envoi: 0.30, devant: 1.0, vise: -6, fov: 40, securite: 2.0 };

const DECALAGE = 0.10;                     // décalage de cadre au repos (§2.1)
// OMEGA (sombre) : accent = champ du portail Code (blurple Discord) = couleur du masque de traversée
const PORTAIL_SORTIE = { centre: [-3.0, 3.45, -16], normale: [0, 0, -1], accent: '#5865F2' };

// OMEGA (sombre) : feuilles graphite (surface haute de la charte) à filets clairs fins ; règle de sommaire claire
const FEUILLE = { cadre: '#1B1F29', filet: '#E9ECF2', regle: '#C4C9D4' };

// ================================================================ outils

const mondeDe = (id) => (MONDES && MONDES[id]) || REPLI_MONDES[id] || {};
const nomDe = (id) => {
  const n = mondeDe(id).nom;
  return typeof n === 'string' && n ? n : (REPLI_MONDES[id] ? REPLI_MONDES[id].nom : id);
};
const accentDe = (id) => {
  const a = mondeDe(id).accent;
  return typeof a === 'string' && a ? a : (REPLI_MONDES[id] ? REPLI_MONDES[id].accent : '#FFFFFF');
};
const estFn = (f) => typeof f === 'function';

// easeOutBack, dépassement réglable (1,2 pour la cascade d'intro)
function easeOutBack(x, s) {
  const c3 = s + 1;
  const y = clamp(x, 0, 1) - 1;
  return 1 + c3 * y * y * y + s * y * y;
}

// Cylindre de rayon r tendu entre deux points (géométrie déjà placée en coordonnées locales)
function cylindreEntre(a, b, r, cotes) {
  const A = new THREE.Vector3().fromArray(a), B = new THREE.Vector3().fromArray(b);
  const dir = new THREE.Vector3().subVectors(B, A);
  const L = dir.length();
  const geo = new THREE.CylinderGeometry(r, r, L, cotes, 1, false);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  const m = new THREE.Matrix4().compose(A.add(B).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1));
  geo.applyMatrix4(m);
  return geo;
}

// Matrice de placement (position + rotation d'Euler XYZ)
function placement(position, rotation) {
  const e = new THREE.Euler(rotation ? rotation[0] : 0, rotation ? rotation[1] : 0, rotation ? rotation[2] : 0);
  return new THREE.Matrix4().compose(
    new THREE.Vector3().fromArray(position), new THREE.Quaternion().setFromEuler(e), new THREE.Vector3(1, 1, 1));
}

// ================================================================ creer
export async function creer(ctx) {
  const basse = ctx.qualite === 'basse';
  const reduit = !!ctx.reduit;
  const groupe = new THREE.Group();
  groupe.name = 'chapitre-hub';
  const jetables = [];                       // géométries propres au hub (libérées dans dispose)

  // ---- ambiance (§2.1) : decalageCadre est réécrit à chaque image dans update()
  // OMEGA (sombre) : brouillard / arrière-plan = la nuit #08090D (écrit en littéral, = MONDES.hub.fond).
  // Plus de rebond d'un sol blanc : ciel d'hémisphère froid, sol sombre, hémisphère réduit ; clé plus forte et
  // plus latérale : les objets clairs sont MODELÉS (face éclairée / face d'ombre), pas des aplats gris.
  // Éclair d'arrivée (saut vers l'accueil) blanc à halo gris clair : un cœur d'encre serait un éclair noir.
  // couleurTrait : point du curseur et pointe du rail en jaune du Trait (#FFD60A).
  const ambiance = ambianceStudio('hub', {
    parallaxe: 0.4,
    brouillard: { couleur: '#08090D' },
    // OMEGA (test navigateur) : à 1,0 / #151821 la grande sphère et le cylindre sortaient gris foncé : 1,5 / #2A303C
    hemi: { ciel: '#E6EBF5', sol: '#2A303C', intensite: 1.5 },
    lune: { couleur: '#FFFFFF', intensite: 2.2, direction: [0.55, 0.75, 0.35] },
    eclairs: { couleurCoeur: '#FFFFFF', couleurHalo: '#8D94A3' },
    couleurTrait: '#FFD60A',
  });
  ambiance.decalageCadre = DECALAGE;
  // OMEGA (04/12) : pas de correction de cadrage de la pointe au hub (ligne tracée d'un coup, pointe derrière la
  // feuille du portail Code, plongée calée à part) ; les mondes la reçoivent du moteur
  ambiance.cadrageTrait = 0;

  // ---- matériaux partagés et ombres douces (un seul InstancedMesh pour tout le hub)
  const mats = creerMateriaux(ctx);
  // OMEGA (sombre) : teinte NOIRE. L'ancienne teinte #20283A, plus claire que la nuit, dessinerait des halos clairs
  // sous chaque objet ; mélangée vers le noir, la tache reste une ombre (discrète sur #08090D).
  const ombres = creerOmbres(ctx, { max: 48, teinte: '#000000', fond: '#08090D' });
  groupe.add(ombres.mesh);
  // feuilles et règle : MeshStandard de la palette (même programme, couleurs par uniforms)
  const matCadre = mats.accent(FEUILLE.cadre);
  const matFilet = mats.accent(FEUILLE.filet);
  const matRegle = mats.accent(FEUILLE.regle);

  // Fusionne des géométries de même matériau en un seul appel de dessin (repli : un maillage par morceau)
  function ajouterFusion(liste, materiau, nom) {
    let fus = null;
    try { fus = mergeGeometries(liste, false); } catch (e) { fus = null; }
    if (fus) {
      for (const g of liste) g.dispose();
      const m = new THREE.Mesh(fus, materiau);
      m.name = nom;
      groupe.add(m);
      jetables.push(fus);
      return;
    }
    console.warn('[hub] fusion impossible (' + nom + ') : un maillage par morceau.');
    liste.forEach((g, k) => {
      const m = new THREE.Mesh(g, materiau);
      m.name = nom + '-' + k;
      groupe.add(m);
      jetables.push(g);
    });
  }

  // ============================================================ 1. les cinq seuils (§2.2, §2.3)
  const portails = [];
  for (let i = 0; i < IDS_PORTAILS.length; i++) {
    const pt = creerPortail(ctx, { monde: IDS_PORTAILS[i], position: CENTRES[i].slice(), materiaux: mats, ombres });
    // origine du groupe = centre d'ouverture (posée par portail.js ; filet si elle ne l'est pas)
    if (pt.groupe.position.lengthSq() < 1e-8) pt.groupe.position.fromArray(CENTRES[i]);
    if (!pt.groupe.name) pt.groupe.name = 'hub-seuil-' + IDS_PORTAILS[i];
    // OMEGA (sombre) : portail.js pose le cadre en mats.blanc et le filet en mats.encre (studio blanc). On
    // réassigne par NOM de maillage (indépendant des clés de palette que le kit choisira) : cadre graphite, filet
    // clair. Matériaux de la palette du hub : libérés par mats.dispose(), pas par le portail.
    pt.groupe.traverse((o) => {
      if (!o.isMesh) return;
      if (o.name === 'seuil-cadre') o.material = matCadre;
      else if (o.name === 'seuil-filet') o.material = matFilet;
    });
    groupe.add(pt.groupe);
    portails.push(pt);
  }
  if (estFn(ctx.ceder)) await ctx.ceder();

  // ============================================================ 2. règle de sommaire et tics (clairs sur la nuit)
  {
    const cotes = basse ? 6 : 8;
    const morceaux = [cylindreEntre(REGLE.a, REGLE.b, REGLE.rayon, cotes)];
    for (const c of CENTRES) morceaux.push(cylindreEntre([c[0], TIC.haut, c[2]], [c[0], TIC.bas, c[2]], TIC.rayon, cotes));
    ajouterFusion(morceaux, matRegle, 'hub-regle');
  }

  // ============================================================ 3. primitives proches + couche simulation (§2.7)
  const prims = creerPrimitives(ctx, listePrimitives(), { materiaux: mats, ombres, ressorts: true });
  groupe.add(prims.groupe);
  // OMEGA (sombre) : filet de sécurité. Les crochets « éditeur » de studio.js étaient en encre (#121418), invisibles
  // sur la nuit : s'ils le sont encore, on les éclaircit ; si le kit leur a déjà donné une autre couleur, on n'y
  // touche pas (le kit reste maître). L'étiquette d'inspecteur, dessinée dans un canvas, reste du ressort du kit.
  prims.groupe.traverse((o) => {
    const m = o.name === 'studio-crochets' ? o.material : null;
    if (m && m.color && m.color.getHexString() === '121418') m.color.set(FEUILLE.filet);
  });

  // ============================================================ 4. brume lointaine (graphite, statique, un appel de dessin)
  {
    // OMEGA (sombre, test navigateur) : la grande sphère de brume (r 8) se lisait comme une boule noire derrière le
    // titre, exactement ce que le propriétaire ne voulait plus voir : retirée. Restent le cube et l'anneau lointains.
    const gC = new THREE.BoxGeometry(BRUME.cube.arete, BRUME.cube.arete, BRUME.cube.arete);
    gC.applyMatrix4(placement(BRUME.cube.position, BRUME.cube.rotation));
    const gT = new THREE.TorusGeometry(BRUME.tore.R, BRUME.tore.tube, basse ? 8 : 12, basse ? 48 : 64);
    gT.applyMatrix4(placement(BRUME.tore.position, BRUME.tore.rotation));
    ajouterFusion([gC, gT], mats.accent(BRUME_TEINTE), 'hub-brume');
  }

  // ============================================================ 5. emplacement VIDE du personnage (§2.5)
  // L'Object3D reste vide : le futur modèle (contenu.modeles.personnage || contenu.modeles.alpha) y sera
  // accroché. Son chargement n'est PAS de ce tour : on note seulement l'URL lue.
  const emplacementPersonnage = new THREE.Object3D();
  emplacementPersonnage.name = 'emplacement-personnage';
  emplacementPersonnage.position.fromArray(EMPLACEMENT.position);
  emplacementPersonnage.rotation.y = EMPLACEMENT.lacet;
  {
    const modeles = ctx.contenu && ctx.contenu.modeles && typeof ctx.contenu.modeles === 'object' ? ctx.contenu.modeles : null;
    const url = modeles ? (modeles.personnage || modeles.alpha || '') : '';
    emplacementPersonnage.userData.modele = typeof url === 'string' ? url : '';
  }
  groupe.add(emplacementPersonnage);
  // marques : un anneau plat (gris clair) et une ombre douce ; ni figure, ni étiquette, ni socle
  const geoAnneau = new THREE.TorusGeometry(EMPLACEMENT.anneau.R, EMPLACEMENT.anneau.tube, basse ? 4 : 6, basse ? 64 : 96);
  jetables.push(geoAnneau);
  const anneau = new THREE.Mesh(geoAnneau, mats.accent(EMPLACEMENT.anneau.teinte));
  anneau.name = 'hub-emplacement-anneau';
  anneau.rotation.x = -Math.PI / 2;
  anneau.position.set(EMPLACEMENT.position[0], EMPLACEMENT.anneau.y, EMPLACEMENT.position[2]);
  groupe.add(anneau);
  // rx / rz : empreinte complète (diamètre), comme l'empreinte (4,2 × 1,1) des seuils (§1.6, §2.3)
  ombres.ajouter({
    x: EMPLACEMENT.position[0], z: EMPLACEMENT.position[2], h: 0,
    rx: EMPLACEMENT.ombre.rayon * 2, rz: EMPLACEMENT.ombre.rayon * 2, k: EMPLACEMENT.ombre.k,
  });

  // ============================================================ 6. ligne d'or (§2.6)
  // OMEGA (sombre) : jaune étincelant (corps #FFD60A en HDR, halo, étincelles), état fourni par trait.js
  let trait = creerTrait(ctx, {
    points: POINTS_TRAIT.map((v) => v.slice()),
    anguleux: true, eclair: null, rayon: [0.06, 0.15], rayonMinPx: 1.6,
    etat: 'etincelant', etincelles: true, graine: 3,
  });
  trait.mesh.name = 'hub-trait';
  trait.setProgression(0);
  groupe.add(trait.mesh);

  // ============================================================ 7. ancres HTML (§2.10)
  const ancres = IDS_PORTAILS.map((id, i) => {
    const o = new THREE.Object3D();
    o.name = 'hub-ancre-' + id;
    o.position.set(CENTRES[i][0] + ANCRE_DECALAGE[0], CENTRES[i][1] + ANCRE_DECALAGE[1], CENTRES[i][2] + ANCRE_DECALAGE[2]);
    groupe.add(o);
    return o;
  });
  let ancresPosees = false;
  function poserAncres() {
    if (ancresPosees || !ctx.ui || !estFn(ctx.ui.ancre)) return;
    IDS_PORTAILS.forEach((id, i) => ctx.ui.ancre('hub-portail-' + id, ancres[i]));
    ancresPosees = true;
  }
  function retirerAncres() {
    if (!ancresPosees) return;
    ancresPosees = false;
    if (!ctx.ui || !estFn(ctx.ui.retirerAncre)) return;
    IDS_PORTAILS.forEach((id) => ctx.ui.retirerAncre('hub-portail-' + id));
  }

  // ============================================================ état
  let actif = false;
  let horloge = 0;
  let dessinLance = false;                 // la ligne s'est-elle déjà dessinée une fois ?
  let dessinEnCours = false;
  let orSnap = true;                        // or[0] posé sans glisser à la prochaine image
  let survolIndex = -1;                     // seuil survolé (−1 : aucun)
  const spill = { i: 0, place: false };
  let plongee = null;                       // { i, t, envoye }
  let echellesPleines = false;              // primitives remises à l'échelle 1 après la cascade
  const tmpV = new THREE.Vector3(), tmpW = new THREE.Vector3();
  const tmpP = new THREE.Vector3(), tmpC = new THREE.Vector3();
  // couleur du reflet par seuil (OMEGA (sombre) : teinte vive pour Vidéo et Design, blanc pour Contact)
  const couleursSpill = IDS_PORTAILS.map((id) => new THREE.Color(
    id === 'contact' ? SPILL.contact : (SPILL.vifs[id] || accentDe(id))));
  const poseFin = { position: new THREE.Vector3(), cible: new THREE.Vector3(), fov: INTRO.fov, roulis: 0 };

  // ---- navigation par le bus (consommé par defilement et par moteur pour la couleur du saut)
  function aller(id) {
    try { ctx.bus.dispatchEvent(new CustomEvent('aller', { detail: { chapitre: id } })); }
    catch (e) { console.warn('[hub] aller', e); }
  }

  // ---- clic sur un seuil (§2.9) : Code = défilement doux à travers le pli ; les autres = plongée puis saut
  function cliquer(i) {
    if (plongee) return;                    // clics ignorés pendant une plongée
    const id = IDS_PORTAILS[i];
    if (id === 'code' || reduit) { aller(id); return; }
    plongee = { i, t: 0, envoye: false };
  }

  // ---- interactions : les seuils seulement (les primitives ont leur propre test de survol, §2.7)
  const retirers = [];
  portails.forEach((pt, i) => {
    if (!estFn(ctx.interactif)) return;
    const r = ctx.interactif(pt.groupe, {
      libelle: 'Entrer · ' + nomDe(IDS_PORTAILS[i]),
      survol(on) {
        if (estFn(pt.setSurvol)) pt.setSurvol(!!on);
        if (on) survolIndex = i;
        else if (survolIndex === i) survolIndex = -1;
      },
      clic() { cliquer(i); },
    });
    if (estFn(r)) retirers.push(r);
  });

  // ============================================================ caméra (§2.8, §2.9)
  const plansCamera = creerCameraPlans(PLANS, PLANS_PORTRAIT);

  function poidsPlongee() {
    return plongee ? PLONGEE.poids * easeInCubic(plongee.t / PLONGEE.duree) : 0;
  }

  function camera(p, out, etat) {
    out = out || {};
    if (!out.position || !out.position.isVector3) out.position = new THREE.Vector3();
    if (!out.cible || !out.cible.isVector3) out.cible = new THREE.Vector3();
    p = clamp(Number.isFinite(+p) ? +p : 0, 0, 1);
    plansCamera(p, out);
    if (!Number.isFinite(out.fov)) out.fov = 34;
    out.roulis = 0;
    // plongée : la pose glisse vers l'ouverture cliquée (poids 0,85 · easeInCubic sur 0,45 s)
    const w = poidsPlongee();
    if (w > 0) {
      const c = CENTRES[plongee.i];
      out.position.lerp(tmpP.set(c[0], c[1], c[2] + PLONGEE.devant), w);
      out.cible.lerp(tmpC.set(c[0], c[1], c[2] + PLONGEE.vise), w);
      out.fov += (PLONGEE.fov - out.fov) * w;
    }
    return out;
  }

  // Intro : de (0,5 ; 4,6 ; 40) vers la clé p = 0, cible abaissée de 0,4 m ; pas de flash.
  // La pose d'arrivée est plansCamera(0) du cadrage courant (en portrait : la clé p 0.12, p étant borné
  // à la première clé) : le portrait n'a donc pas de saut à la fin.
  function intro(t, out) {
    out = out || {};
    if (!out.position || !out.position.isVector3) out.position = new THREE.Vector3();
    if (!out.cible || !out.cible.isVector3) out.cible = new THREE.Vector3();
    t = Math.max(0, Number.isFinite(+t) ? +t : 0);
    const r = 1 - easeOutCubic(clamp(t / INTRO.duree, 0, 1));
    plansCamera(0, poseFin);
    out.position.set(poseFin.position.x, poseFin.position.y + INTRO.montee * r, poseFin.position.z + INTRO.recul * r);
    out.cible.set(poseFin.cible.x, poseFin.cible.y + INTRO.cibleMontee * r, poseFin.cible.z);
    out.fov = INTRO.fov;
    out.roulis = 0;
    return out;
  }

  // ============================================================ lumières (coordonnées monde)
  function majLumieres(dt) {
    const ors = ctx.rig && ctx.rig.or;
    if (!ors) return;
    // or[0] : suit la pointe pendant le dessin, puis se pose devant le cadre Code (§2.6)
    const L0 = ors[0];
    if (L0 && trait) {
      if (!dessinLance || dessinEnCours) {
        ctx.versMonde(trait.pointe(tmpV), L0.position);
      } else {
        ctx.versMonde(tmpV.fromArray(OR_REPOS), tmpW);
        if (orSnap) L0.position.copy(tmpW);
        else dampV3(L0.position, tmpW, 4, dt);
      }
      orSnap = false;
    }
    // or[1] : lumière d'accent devant la feuille survolée, 0 → 3 (λ 8), retour à 0 en sortie (§2.9)
    const L1 = ors[1];
    if (L1) {
      spill.i = damp(spill.i, survolIndex >= 0 ? SPILL.intensite : 0, SPILL.lambda, dt);
      if (survolIndex >= 0) {
        const c = CENTRES[survolIndex];
        const couleurSpill = couleursSpill[survolIndex];
        ctx.versMonde(tmpV.set(c[0], c[1], c[2] + SPILL.devant), tmpW);
        if (!spill.place || spill.i < 0.05) {
          L1.position.copy(tmpW);
          L1.color.copy(couleurSpill);
          spill.place = true;
        } else {
          dampV3(L1.position, tmpW, 10, dt);
          L1.color.lerp(couleurSpill, 1 - Math.exp(-SPILL.lambda * dt));
        }
      }
      if (spill.i < 0.002) spill.i = 0;
      L1.intensity = spill.i;
    }
  }

  // ============================================================ update (chaque image, chapitre actif)
  function update(etat) {
    etat = etat || {};
    const dt = clamp(Number.isFinite(etat.dt) ? etat.dt : 1 / 60, 0, 0.05);
    const t = Number.isFinite(etat.t) ? etat.t : horloge + dt;
    horloge = t;
    const p = clamp(Number.isFinite(etat.p) ? etat.p : 0, 0, 1);
    const enIntro = etat.intro !== null && etat.intro !== undefined && Number.isFinite(+etat.intro);
    const masque = Number.isFinite(etat.masque) ? etat.masque : 0;

    // 1. plongée : saut envoyé à 0,30 s ; filet si le saut n'a pas lieu (relâchée après 2 s)
    if (plongee) {
      plongee.t += dt;
      if (!plongee.envoye && plongee.t >= PLONGEE.envoi) {
        plongee.envoye = true;
        aller(IDS_PORTAILS[plongee.i]);
      }
      if (plongee && plongee.t > PLONGEE.securite) plongee = null;
    }

    // décalage de cadre, relu à chaque image par le moteur (§2.1) ; pendant une plongée il s'efface
    // pour garder l'ouverture visée au centre (comme le pli, §3.4.3) : hors plongée, la formule exacte
    ambiance.decalageCadre = DECALAGE * (1 - smoothstep(0.45, 0.80, p)) * (1 - poidsPlongee() / PLONGEE.poids);

    // 2. ligne d'or : se dessine une fois, à la première fin d'intro (ou à la première image active sans
    //    intro, boucle lancée, écran découvert), puis reste entière
    if (trait) {
      if (!dessinLance && !enIntro && dt > 0 && masque < 0.6) {
        dessinLance = true;
        if (reduit) { trait.setProgression(1); dessinEnCours = false; }
        else { trait.pousser(DUREE_DESSIN, 1); dessinEnCours = true; }
      }
      trait.update(t, dt);
      if (dessinEnCours && trait.progression >= 0.9999) dessinEnCours = false;
    }

    // 3. lumières d'or et d'accent
    majLumieres(dt);

    // 4. seuils : survol, proximité de la caméra (champ plat en accent de près)
    for (const pt of portails) if (estFn(pt.update)) pt.update(etat);

    // 5. primitives : cascade d'intro (échelle), puis simulation (bob, ressorts, poussée, crochets)
    if (estFn(prims.setEchelle)) {
      if (enIntro && !reduit) {
        const ti = +etat.intro;
        for (let i = 0; i < N_PRIMITIVES; i++) {
          const s = easeOutBack((ti - CASCADE.debut - CASCADE.pas * i) / CASCADE.duree, CASCADE.depassement);
          prims.setEchelle(i, Math.max(1e-3, s));
        }
        echellesPleines = false;
      } else if (!echellesPleines) {
        for (let i = 0; i < N_PRIMITIVES; i++) prims.setEchelle(i, 1);
        echellesPleines = true;
      }
    }
    if (estFn(prims.update)) prims.update(etat);

    // 6. ombres douces (après tout ce qui bouge)
    if (estFn(ombres.update)) ombres.update();

    // 7. ancres : retirées au-delà de p 0,55, remises sous p 0,50
    if (ancresPosees && p > ANCRES_RETRAIT) retirerAncres();
    else if (!ancresPosees && p < ANCRES_RETOUR) poserAncres();
  }

  // ============================================================ activer / desactiver
  // sens (+1 / −1) n'est pas utilisé : la ligne suit la même règle dans les deux sens (§2.6)
  function activer() {
    actif = true;
    plongee = null;
    orSnap = true;
    spill.i = 0;
    spill.place = false;
    poserAncres();
    // activations suivantes et mouvement réduit : la ligne est entière tout de suite
    if (trait && (dessinLance || reduit)) {
      trait.setProgression(1);
      dessinLance = true;
      dessinEnCours = false;
    }
  }

  function desactiver() {
    actif = false;
    plongee = null;
    retirerAncres();
    if (survolIndex >= 0) {
      const pt = portails[survolIndex];
      if (pt && estFn(pt.setSurvol)) pt.setSurvol(false);
    }
    survolIndex = -1;
    // les lumières du rig appartiennent déjà au chapitre suivant (appliquerAmbiance passe avant) : on n'y touche pas
    spill.i = 0;
    spill.place = false;
  }

  // ============================================================ crochets lus par le moteur (local)
  function debutTrait(out = new THREE.Vector3(), d = 0) {
    if (!trait) return out.fromArray(POINTS_TRAIT[I_DEBUT]);
    return trait.pointA(trait.uDe(I_DEBUT) + (+d || 0), out);
  }
  function finTrait(out = new THREE.Vector3(), d = 0) {
    if (!trait) return out.fromArray(POINTS_TRAIT[I_FIN]);
    return trait.pointA(trait.uDe(I_FIN) - (+d || 0), out);
  }
  function pointeTrait(out = new THREE.Vector3()) {
    return trait ? trait.pointe(out) : out.fromArray(POINTS_TRAIT[I_DEBUT]);
  }
  function impactEclair(out = new THREE.Vector3()) {
    return out.fromArray(IMPACT);
  }

  // ============================================================ dispose
  function dispose() {
    retirerAncres();
    for (const r of retirers) { try { r(); } catch (e) { /* rien */ } }
    retirers.length = 0;
    if (trait) { try { trait.dispose(); } catch (e) { /* rien */ } trait = null; }
    for (const pt of portails) { try { pt.dispose(); } catch (e) { /* rien */ } }
    portails.length = 0;
    try { prims.dispose(); } catch (e) { /* rien */ }
    try { ombres.dispose(); } catch (e) { /* rien */ }
    for (const g of jetables) { try { g.dispose(); } catch (e) { /* rien */ } }
    jetables.length = 0;
    try { mats.dispose(); } catch (e) { /* rien */ }
    groupe.clear();
  }

  if (estFn(ombres.update)) ombres.update();

  // ============================================================ API du chapitre (§2.12)
  return {
    groupe,
    ambiance,
    camera,
    update,
    activer,
    desactiver,
    dispose,
    intro,
    debutTrait,
    finTrait,
    pointeTrait,
    portailSortie: {
      centre: PORTAIL_SORTIE.centre.slice(),
      normale: PORTAIL_SORTIE.normale.slice(),
      accent: PORTAIL_SORTIE.accent,
    },
    impactEclair,
    emplacementPersonnage,
    // extra (hors contrat, ?debug) : état lisible
    get actif() { return actif; },
  };
}

export default { meta, creer };
