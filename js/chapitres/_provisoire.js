// js/chapitres/_provisoire.js — Monde provisoire (lot C, SPEC_V3 §6.7 ; mode sombre seul depuis le 02/12/2026).
// Sert à Depth Blitz, Vidéo & chaîne et Design & 3D tant que leurs mondes ne sont pas construits :
// une arrivée par le pli, la ligne jaune étincelante qui s'allume, trois emplacements 16:9 vides « … à venir »
// (panneaux sombres, libellé clair), trois primitives de la couleur vive du monde qui flottent, et la feuille de
// sortie vers le monde suivant. Aucune image inventée, aucun sous-marin dans ce tour.
//
// Coordonnées locales, y vers le haut, on avance vers −z (§3.2) :
//  - arrivée : plan d'ouverture z = 30 (aucun cadre construit : la caméra part de ce plan et avance) ;
//  - ligne : (0 ; 2,25 ; 30) → (0 ; 2,25 ; 22) [début] → (0 ; 1 ; 16) → (0 ; 1 ; −28) → (0 ; 2,25 ; −32)
//            → (0 ; 2,25 ; −36) [fin] → (0 ; 2,25 ; −44), cachée derrière le champ opaque de la sortie ;
//  - sortie : seuil en (0 ; 3,45 ; −40), ancre « <id>-sortie » sous son coin bas-gauche.
//
// Écarts assumés :
//  - le cube (0,8 m, posé en y 0,4) flotte au-dessus de sa pose (domicile 0,46 ± 0,06) : il ne passe jamais
//    sous y = 0 ; il est tourné de 0,6 rad en lacet pour se lire comme un cube (vu de face : un carré) ;
//  - périodes et amplitudes de flottement (non données) : sphère ±0,08 m / 7 s, cube ±0,06 m / 8 s,
//    tore ±0,10 m / 6 s ;
//  - le seuil de sortie est cliquable (survol : avancée et reflet d'accent ; clic : « aller » vers le monde
//    suivant), comme les seuils du hub (§2.3, §2.9).

import * as THREE from 'three';
import { clamp, damp, smoothstep, easeOutCubic } from '../util/anim.js';
import { creerTrait } from '../util/trait.js';
import {
  MONDES, ambianceStudio, creerMateriaux, creerOmbres, creerPrimitives, creerEmplacement,
} from '../util/studio.js';
import { creerPortail } from '../util/portail.js';

// ================================================================ constantes (coordonnées locales)

const TEXTES_EMPLACEMENT = { depthblitz: 'Capture à venir', video: 'Miniature à venir', design: 'Visuel à venir' };
// OMEGA (sombre) : face des emplacements vides = panneau sombre du monde (charte du 02/12 ; Depth Blitz : bleu nuit
// de son voile de lisibilité) ; tout autre monde : surface du socle #12151C. Le libellé clair est dessiné par
// creerEmplacement (studio.js) : un fond clair le rendrait illisible.
const PANNEAUX = { depthblitz: '#062240', video: '#2A0407', design: '#2C0619' };
const PANNEAU_DEFAUT = '#12151C';

const POINTS_TRAIT = [
  [0, 2.25, 30],        // plan d'arrivée
  [0, 2.25, 22],        // début (debutTrait), 8 m à l'intérieur
  [0, 1.0, 16],
  [0, 1.0, -28],
  [0, 2.25, -32],
  [0, 2.25, -36],       // fin (finTrait), 4 m avant la sortie, dans son axe
  [0, 2.25, -44],       // derrière le champ opaque
];
const I_DEBUT = 1, I_FIN = 5;
const ENTREE = { centre: [0, 3.45, 30], normale: [0, 0, -1] };
const SORTIE = [0, 3.45, -40];
const ANCRE_SORTIE = [-1.98, 0.475, -40];
const IMPACT = [0, 1.0, 14];

const EMPLACEMENTS = { largeur: 4.0, hauteur: 2.25, x: [-6.5, 0, 6.5], y: 5.2, z: -14 };
// ombre douce d'un emplacement : emprise (rx, rz), k de base ; h = bas de la carte
const OMBRE_EMPLACEMENT = { rx: 4.4, rz: 1.0, k: 0.22 };

// Allumage de la ligne (comme Code, §4.3) : 0,18 en 0,6 s à l'arrivée, puis la progression suit p
const ALLUMAGE = { part: 0.18, duree: 0.6, p0: 0.10, p1: 0.90 };
const ECLAT_DUREE = 0.4;                  // s : éclat de la pointe quand l'éclair tombe (§3.6)
const SPILL = { intensite: 3.0, lambda: 8, devant: 2.0, contact: '#DDE3EA' };

// Plans (H = 216 vh ; vols sur p < 0,208 et p > 0,792) ; portrait identique (fov élargi par le moteur)
const PLANS = [
  { p: 0.000, position: [0, 3.45, 26], cible: [0, 3.45, 2], fov: 34 },     // pose du pli à l'arrivée (u = 1)
  { p: 0.125, position: [0, 3.45, 26], cible: [0, 3.45, 2], fov: 34 },
  { p: 0.208, position: [0, 3.6, 22], cible: [0, 3.9, -2], fov: 34 },
  { p: 0.450, position: [0, 3.8, 12], cible: [0, 4.4, -14], fov: 34 },     // ● station
  { p: 0.700, position: [0, 3.5, -16], cible: [0, 3.45, -40], fov: 34 },
  { p: 0.792, position: [0, 3.45, -28], cible: [0, 3.45, -52], fov: 34 },
  { p: 0.875, position: [0, 3.45, -32], cible: [0, 3.45, -56], fov: 34 },   // pose du pli au départ (u = 0)
  { p: 1.000, position: [0, 3.45, -32.5], cible: [0, 3.45, -56.5], fov: 34 },
];

const DECALAGE = 0.10;                    // décalage de cadre au repos ; nul pendant les vols

// OMEGA (sombre) : appelé avec MONDES[id].second (couleur vive) : dans la table sombre, accent = fond pour Depth
// Blitz, Vidéo et Design, des primitives à l'accent disparaîtraient dans le brouillard
function primitivesDe(accent) {
  return [
    { forme: 'sphere', dims: [0.6], materiau: accent, position: [-8, 5, 4], bob: [0.08, 7] },
    { forme: 'cube', dims: [0.8], materiau: accent, position: [8, 0.46, -2], rotation: [0, 0.6, 0], bob: [0.06, 8] },
    { forme: 'tore', dims: [0.5, 0.14], materiau: accent, position: [7, 6, -18], bob: [0.10, 6] },
  ];
}

const copiePlans = (liste) => liste.map((x) => ({ p: x.p, position: x.position.slice(), cible: x.cible.slice(), fov: x.fov }));
const estFn = (f) => typeof f === 'function';

// ================================================================ fabrique

/**
 * creerMondeProvisoire(ctx, { id, suivant }) → instance de chapitre (§6.7, §9.0)
 * id : 'depthblitz' | 'video' | 'design' ; suivant : id du monde suivant (seuil de sortie), ou null.
 */
export async function creerMondeProvisoire(ctx, { id, suivant = null } = {}) {
  if (!MONDES[id]) throw new Error('[provisoire] monde inconnu : ' + id);
  const M = MONDES[id];
  const S = suivant && MONDES[suivant] ? MONDES[suivant] : null;
  const reduit = !!ctx.reduit;
  const ceder = async () => { if (estFn(ctx.ceder)) await ctx.ceder(); };

  const groupe = new THREE.Group();
  groupe.name = 'chapitre-' + id;

  // ---- ambiance (§6.7) : decalageCadre réécrit à chaque image
  const ambiance = ambianceStudio(id);

  // ---- matériaux et ombres douces
  const mats = creerMateriaux(ctx);
  // OMEGA (sombre) : teinte noire : la tache assombrit le fond du monde, quel qu'il soit (une teinte bleu-gris
  // aurait fait un halo clair sur les fonds sombres et une tache boueuse sur le rouge et le rose)
  const ombres = creerOmbres(ctx, { max: 16, teinte: '#000000', fond: M.fond });
  groupe.add(ombres.mesh);

  // ============================================================ 1. ligne jaune étincelante
  // OMEGA (sombre) : état « etincelant » (jaune #FFD60A, halo visible, étincelles), comme tout le site
  const points = (S ? POINTS_TRAIT : POINTS_TRAIT.slice(0, I_FIN + 1)).map((v) => v.slice());
  let trait = creerTrait(ctx, {
    points, anguleux: true, eclair: null, rayon: [0.06, 0.15], rayonMinPx: 1.6,
    etat: 'etincelant', etincelles: true, graine: 11 + M.index,
  });
  trait.mesh.name = id + '-trait';
  trait.setProgression(0);
  trait.setEclat(0);
  groupe.add(trait.mesh);
  await ceder();

  // ============================================================ 2. trois emplacements 16:9 vides
  const emplacements = [];
  for (const x of EMPLACEMENTS.x) {
    const em = creerEmplacement(ctx, {
      largeur: EMPLACEMENTS.largeur, hauteur: EMPLACEMENTS.hauteur,
      texte: TEXTES_EMPLACEMENT[id] || 'Capture à venir',
      accent: M.second,                   // OMEGA (sombre) : bord tireté de la couleur vive, lisible sur le panneau
      fond: PANNEAUX[id] || PANNEAU_DEFAUT,
      materiaux: mats,
    });
    em.groupe.position.set(x, EMPLACEMENTS.y, EMPLACEMENTS.z);
    groupe.add(em.groupe);
    emplacements.push(em);
    ombres.ajouter({
      x, z: EMPLACEMENTS.z, h: Math.max(0, EMPLACEMENTS.y - EMPLACEMENTS.hauteur / 2),
      rx: OMBRE_EMPLACEMENT.rx, rz: OMBRE_EMPLACEMENT.rz, k: OMBRE_EMPLACEMENT.k,
    });
  }
  await ceder();

  // ============================================================ 3. trois primitives vives (flottement seul)
  const prims = creerPrimitives(ctx, primitivesDe(M.second), { materiaux: mats, ombres, ressorts: false });
  groupe.add(prims.groupe);

  // ============================================================ 4. seuil de sortie et ancre
  let portail = null;
  let ancre = null;
  const retirers = [];
  let survolSortie = false;
  if (S) {
    portail = creerPortail(ctx, { monde: suivant, position: SORTIE.slice(), materiaux: mats, ombres });
    groupe.add(portail.groupe);
    ancre = new THREE.Object3D();
    ancre.name = id + '-ancre-sortie';
    ancre.position.fromArray(ANCRE_SORTIE);
    groupe.add(ancre);
    if (estFn(ctx.interactif)) {
      const r = ctx.interactif(portail.groupe, {
        libelle: 'Entrer · ' + S.nom,
        survol(on) {
          survolSortie = !!on;
          portail.setSurvol(!!on);
        },
        clic() {
          try { ctx.bus.dispatchEvent(new CustomEvent('aller', { detail: { chapitre: suivant } })); }
          catch (e) { console.warn('[provisoire] aller', e); }
        },
      });
      if (estFn(r)) retirers.push(r);
    }
  }
  if (estFn(ombres.update)) ombres.update();
  await ceder();

  // ============================================================ état
  let actif = false;
  let horloge = 0;
  let allumage = 1, attenteAllumage = false;
  let eclat = 0;
  let ancrePosee = false;
  const spill = { i: 0, place: false };
  // OMEGA (sombre) : reflet de la teinte claire du monde suivant (les accents de Vidéo et Design, rouge et rose
  // foncés, ne coloreraient presque rien) ; Contact garde son reflet neutre
  const couleurSpill = new THREE.Color(S ? (suivant === 'contact' ? SPILL.contact : S.clair) : M.clair);
  const tmpV = new THREE.Vector3(), tmpW = new THREE.Vector3();

  function poserAncre() {
    if (ancrePosee || !ancre || !ctx.ui || !estFn(ctx.ui.ancre)) return;
    ctx.ui.ancre(id + '-sortie', ancre);
    ancrePosee = true;
  }
  function retirerAncre() {
    if (!ancrePosee) return;
    ancrePosee = false;
    if (ctx.ui && estFn(ctx.ui.retirerAncre)) ctx.ui.retirerAncre(id + '-sortie');
  }

  // l'éclair d'arrivée (§3.6) : la pointe s'embrase, puis s'éteint en 0,4 s
  const surEclair = () => { if (actif) eclat = 1; };
  if (ctx.bus && estFn(ctx.bus.addEventListener)) ctx.bus.addEventListener('eclair', surEclair);

  // ============================================================ update
  function update(etat) {
    etat = etat || {};
    const dt = clamp(Number.isFinite(etat.dt) ? etat.dt : 1 / 60, 0, 0.05);
    const t = Number.isFinite(etat.t) ? etat.t : horloge + dt;
    horloge = t;
    const p = clamp(Number.isFinite(etat.p) ? etat.p : 0, 0, 1);
    const masque = Number.isFinite(etat.masque) ? etat.masque : 0;

    // 1. décalage de cadre : nul aux poses du pli, 0,10 autour de la station
    ambiance.decalageCadre = DECALAGE * smoothstep(0.125, 0.30, p) * (1 - smoothstep(0.70, 0.875, p));

    // 2. ligne : allumage dès que le masque se lève (après activer(+1)), puis la progression suit p
    if (attenteAllumage && masque < 0.6) attenteAllumage = false;
    if (!attenteAllumage && allumage < 1) allumage = Math.min(1, allumage + dt / ALLUMAGE.duree);
    if (trait) {
      trait.setProgression(Math.max(ALLUMAGE.part * easeOutCubic(allumage), smoothstep(ALLUMAGE.p0, ALLUMAGE.p1, p)));
      eclat = Math.max(0, eclat - dt / ECLAT_DUREE);
      trait.setEclat(eclat);
      trait.update(t, dt);
    }

    // 3. or[0] suit la pointe ; or[1] : reflet d'accent devant la sortie survolée
    const ors = ctx.rig && ctx.rig.or;
    if (ors && actif) {
      if (ors[0] && trait) ctx.versMonde(trait.pointe(tmpV), ors[0].position);
      const L1 = ors[1];
      if (L1 && S) {
        spill.i = damp(spill.i, survolSortie ? SPILL.intensite : 0, SPILL.lambda, dt);
        if (spill.i < 0.002 && !survolSortie) spill.i = 0;
        if (survolSortie || spill.i > 0) {
          ctx.versMonde(tmpW.set(SORTIE[0], SORTIE[1], SORTIE[2] + SPILL.devant), tmpV);
          if (!spill.place) { L1.position.copy(tmpV); L1.color.copy(couleurSpill); spill.place = true; }
        }
        L1.intensity = spill.i;
      }
    }

    // 4. seuil (survol, proximité), primitives (flottement, ombres)
    if (portail) portail.update(etat);
    prims.update(etat);
    if (estFn(ombres.update)) ombres.update();
  }

  // ============================================================ activer / desactiver
  function activer(sens) {
    actif = true;
    spill.i = 0;
    spill.place = false;
    eclat = 0;
    poserAncre();
    if (sens > 0 && !reduit) { allumage = 0; attenteAllumage = true; }
    else { allumage = 1; attenteAllumage = false; }
  }

  function desactiver() {
    actif = false;
    retirerAncre();
    survolSortie = false;
    if (portail) portail.setSurvol(false);
    // les lumières du rig appartiennent déjà au monde suivant (appliquerAmbiance passe avant) : on n'y touche pas
    spill.i = 0;
    spill.place = false;
  }

  // ============================================================ crochets lus par le moteur (local, §3.2)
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
    actif = false;
    retirerAncre();
    if (ctx.bus && estFn(ctx.bus.removeEventListener)) ctx.bus.removeEventListener('eclair', surEclair);
    for (const r of retirers) { try { r(); } catch (e) { /* rien */ } }
    retirers.length = 0;
    if (trait) { try { trait.dispose(); } catch (e) { /* rien */ } trait = null; }
    if (portail) { try { portail.dispose(); } catch (e) { /* rien */ } portail = null; }
    for (const em of emplacements) { try { em.dispose(); } catch (e) { /* rien */ } }
    emplacements.length = 0;
    try { prims.dispose(); } catch (e) { /* rien */ }
    try { ombres.dispose(); } catch (e) { /* rien */ }
    try { mats.dispose(); } catch (e) { /* rien */ }
    groupe.clear();
  }

  // ============================================================ API du chapitre (§6.7, §9.0)
  const instance = {
    groupe,
    ambiance,
    plans: copiePlans(PLANS),
    plansPortrait: copiePlans(PLANS),
    update,
    activer,
    desactiver,
    dispose,
    debutTrait,
    finTrait,
    pointeTrait,
    impactEclair,
    portailEntree: { centre: ENTREE.centre.slice(), normale: ENTREE.normale.slice(), accent: M.accent },
    get actif() { return actif; },
  };
  if (S) instance.portailSortie = { centre: SORTIE.slice(), normale: [0, 0, -1], accent: S.accent };
  return instance;
}
