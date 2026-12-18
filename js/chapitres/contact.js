// js/chapitres/contact.js — Chapitre 05 « Contact » (lot C, SPEC_V3 §6.1, §6.7).
// La sortie de la simulation : nuit #08090D (mode sombre seul, charte du 02/12/2026), brouillard léger. On arrive
// par le pli (feuille du monde Design) ; la ligne jaune étincelante file tout droit et se termine sur une perle
// jaune ; les quatre primitives claires du hub (cube, sphère, tore, cône) se dissolvent entre p 0,30 et 0,85.
// Pas de sortie : dernier monde.
// OMEGA (sombre) : le « point d'encre » cité plus bas est devenu cette perle jaune émissive (aucun objet noir
// dans la nuit) ; ses position, taille, apparition et cadrage sont inchangés.
//
// Écarts assumés :
//  - allumage à l'arrivée porté à 0,5 de la ligne (pointe en z = 12, au-delà de l'impact z = 14) : la ligne de
//    Contact ne fait que 36 m et 0,18 s'arrêterait derrière la caméra (z = 23,5), invisible ; la progression
//    suit ensuite p et atteint le point d'encre à la station (p 0,62) ;
//  - le point d'encre apparaît (échelle) quand la ligne l'atteint ;
//  - flottement léger et rotations des quatre primitives (non donnés) : vocabulaire du hub ; le tore n'a pas
//    d'épaisseur donnée : tube 0,14 comme dans les mondes provisoires ;
//  - decalageCadre : meta à 0 (§6.1), réécrit à chaque image vers 0,10 à la station (§6.7) et nul à l'arrivée ;
//  - caméra de la station reposée de côté (SPEC_MONDES §5.1 la laissait dans l'axe de la ligne, 0,65 m au-dessus :
//    vue en enfilade, la ligne proche faisait un grand coin d'or au milieu de l'écran) ; ligne, point d'encre,
//    impact, arrivée et dissolution inchangés ; plansPortrait propres.

import * as THREE from 'three';
import { clamp, smoothstep, easeOutCubic } from '../util/anim.js';
import { creerTrait } from '../util/trait.js';
import { MONDES, ambianceStudio, creerMateriaux, creerOmbres, creerPrimitives } from '../util/studio.js';
import { avatarDuMonde } from '../util/avatar.js?v=1912a';

export const meta = {
  id: 'contact', index: 5, numero: '05', nom: 'Contact', libelle: 'CONTACT', lettre: '',
  hauteurVh: 150, stations: [0.62], contenu: [0.25, 1.0], raccord: null, decalageCadre: 0,
  accent: '#FFFFFF', fond: '#08090D',
};

// OMEGA (sombre) : couleurs de la nuit de Contact (charte du 02/12), en littéraux (aucun nouvel export de studio.js)
const NUIT = '#08090D';
const JAUNE = '#FFD60A';                  // corps du Trait, curseur, perle finale
const GERBE_FIN = 24;                     // étincelles de la gerbe unique quand la pointe touche la perle

// ================================================================ constantes (coordonnées locales)

const POINTS_TRAIT = [
  [0, 2.25, 30],        // plan d'arrivée
  [0, 2.25, 22],        // début (debutTrait)
  [0, 2.25, -6],        // fin : le point d'encre
];
const I_DEBUT = 1, I_FIN = 2;
const POINT_FINAL = { position: [0, 2.25, -6.15], rayon: 0.14 };
const ENTREE = { centre: [0, 3.45, 30], normale: [0, 0, -1] };
const IMPACT = [0, 2.25, 14];

// Quatre primitives claires (vocabulaire du hub ; 'blanc' = surface claire ≈ #E9ECF2 qui se détache de la nuit) :
// dissoutes entre p 0,30 et 0,85
const PRIMITIVES = [
  { forme: 'cube', dims: [0.8], materiau: 'blanc', position: [-5, 1.2, 10], rotation: [0, 0.5, 0], bob: [0.08, 8] },
  { forme: 'sphere', dims: [0.5], materiau: 'blanc', position: [5, 3.8, 6], bob: [0.08, 7] },
  { forme: 'tore', dims: [0.5, 0.14], materiau: 'blanc', position: [-4, 5.2, -2], rotation: [1.2, 0, 0], bob: [0.10, 9] },
  { forme: 'cone', dims: [0.4, 0.8], materiau: 'blanc', position: [4.5, 1.0, -4], bob: [0.08, 6] },
];
const DISSOLUTION = [0.30, 0.85];

const ALLUMAGE = { part: 0.5, duree: 0.6, p0: 0.222, p1: 0.62 };
const ECLAT_DUREE = 0.4;
const DECALAGE = { valeur: 0.10, p0: 0.222, p1: 0.45 };

// Plans (H = 1,35 · 150 = 202,5 vh ; pose du pli tenue jusqu'à 27/H, fondu du pli fini à 45/H).
// À la station, la caméra voit la fin de la ligne DE PROFIL : posée à 7 m à gauche de la ligne et 0,95 m
// au-dessus, elle vise au-dessus et au-delà du point d'encre ; le point se pose à 68 % de la largeur et 68 % de
// la hauteur, la ligne arrive du bord droit en trait fin presque horizontal (≈ 11,5 px en 1440 × 900, parallaxe
// du pointeur comprise) et passe SOUS le rail de droite et son libellé actif (dégagement ≥ 27 px de 1024 × 768 à
// 2560 × 1440 ; plus haute, elle le traversait), primitives hors champ. Une fois la pose d'arrivée du pli
// quittée, aucune ligne à moins de 2,5 m dans le champ : la caméra s'écarte vers la gauche pendant que la ligne
// avance (vérifié par projection : plans PCHIP + Catmull-Rom, décalage de cadre, fov portrait élargi).
const H_VH = 1.35 * meta.hauteurVh;
const P_ARRIVEE = 27 / H_VH, P_FONDU = 45 / H_VH;
const VISEE_STATION = [-0.4, 3.3, -6.8];
const PLANS = [
  { p: 0, position: [0, 3.45, 26], cible: [0, 3.45, 2], fov: 34 },          // pose du pli à l'arrivée (u = 1)
  { p: P_ARRIVEE, position: [0, 3.45, 26], cible: [0, 3.45, 2], fov: 34 },
  { p: P_FONDU, position: [-0.7, 3.7, 23.9], cible: [0.6, 3.0, 4], fov: 34 },
  { p: 0.42, position: [-2.6, 3.9, 18.2], cible: [0.8, 2.3, 3], fov: 34 },   // la pointe (z 12) à droite du centre
  { p: 0.62, position: [-7, 3.2, 0], cible: VISEE_STATION, fov: 34 },       // ● station : ligne de profil, texte à gauche
  { p: 1, position: [-7.4, 3.1, -1.2], cible: VISEE_STATION, fov: 34 },
];
// Portrait (fov élargi par le moteur, texte en feuille basse) : caméra plus haute pendant le trajet ; à la station,
// 0,35 m au-dessus de la ligne, visée sous le point d'encre : point à y ≈ 275 sur 812, ligne presque horizontale
// au-dessus de la feuille, et au-dessus du rail sur tablette (768 × 1024 et plus, où le rail reste affiché)
const CIBLE_PORTRAIT = [0.15, 0.85, -5.85];
const PLANS_PORTRAIT = [
  { p: 0, position: [0, 3.45, 26], cible: [0, 3.45, 2], fov: 34 },
  { p: P_ARRIVEE, position: [0, 3.45, 26], cible: [0, 3.45, 2], fov: 34 },
  { p: P_FONDU, position: [-0.5, 4.3, 24.3], cible: [0.3, 2.8, 4], fov: 34 },
  { p: 0.42, position: [-2.2, 4.7, 18.8], cible: [0.5, 0.4, 3], fov: 34 },
  { p: 0.62, position: [-6, 2.6, -1.5], cible: CIBLE_PORTRAIT, fov: 34 },   // ● station
  { p: 1, position: [-6.4, 2.5, -2.7], cible: CIBLE_PORTRAIT, fov: 34 },
];

const copiePlans = (liste) => liste.map((x) => ({ p: x.p, position: x.position.slice(), cible: x.cible.slice(), fov: x.fov }));
const estFn = (f) => typeof f === 'function';

// ================================================================ creer
export async function creer(ctx) {
  const basse = ctx.qualite === 'basse';
  const reduit = !!ctx.reduit;
  const ceder = async () => { if (estFn(ctx.ceder)) await ctx.ceder(); };
  const M = MONDES.contact;

  const groupe = new THREE.Group();
  groupe.name = 'chapitre-contact';
  const jetables = [];

  // ---- ambiance : nuit #08090D, brouillard 0,003, sans vignette
  // OMEGA (sombre) : surcharges posées ici pour que Contact reste sombre et lisible quelle que soit la table MONDES :
  //  - brouillard (= arrière-plan) sur la nuit ;
  //  - hémisphère : sol gris froid #8D94A3 au lieu du gris très clair, pour MODELER les primitives claires (dessous
  //    plus sombres, jamais noirs) ; lune un peu plus forte pour la face éclairée ;
  //  - éclair d'arrivée : cœur blanc (un cœur d'encre disparaîtrait dans la nuit) ; halo = MONDES.contact.clair ;
  //  - couleur d'interface du Trait (point du curseur, pointe du rail) : jaune #FFD60A.
  const ambiance = ambianceStudio('contact', {
    brouillard: { couleur: NUIT },
    hemi: { ciel: '#FFFFFF', sol: '#8D94A3', intensite: 1.4 },
    lune: { intensite: 1.5 },
    eclairs: { couleurCoeur: '#FFFFFF' },
    couleurTrait: JAUNE,
  });
  ambiance.decalageCadre = 0;

  // ---- matériaux et ombres douces
  const mats = creerMateriaux(ctx);
  // OMEGA (sombre) : teinte noire (et non #20283A, plus clair que la nuit : la tache aurait fait un halo clair sous
  // chaque primitive) ; sur #08090D l'ombre n'est plus qu'un léger assombrissement
  const ombres = creerOmbres(ctx, { max: 8, teinte: '#000000', fond: NUIT });
  groupe.add(ombres.mesh);

  // ============================================================ 1. ligne jaune étincelante et perle finale
  // OMEGA (sombre) : état « etincelant » (jaune #FFD60A, halo, étincelles), comme tout le site
  let trait = creerTrait(ctx, {
    points: POINTS_TRAIT.map((v) => v.slice()), anguleux: true, eclair: null, rayon: [0.06, 0.15], rayonMinPx: 1.6,
    etat: 'etincelant', etincelles: true, graine: 17,
  });
  trait.mesh.name = 'contact-trait';
  trait.setProgression(0);
  trait.setEclat(0);
  groupe.add(trait.mesh);
  // OMEGA (sombre) : le halo additif reste VISIBLE (masqué en studio blanc, où il valait 0) : c'est lui qui fait
  // briller la ligne sur la nuit. Plans et cadrage de la station inchangés.

  const geoPoint = new THREE.SphereGeometry(POINT_FINAL.rayon, basse ? 16 : 24, basse ? 8 : 12);
  // OMEGA (sombre) : perle jaune émissive au lieu de l'encre (aucun objet noir dans la nuit). MeshStandard sans carte
  // comme la palette du studio : l'émissif est un uniform, aucun programme en plus ; émissif × 1,6 : la perle se lit
  // du même jaune vif que le corps du Trait et accroche un peu le bloom.
  const matPoint = new THREE.MeshStandardMaterial({
    color: JAUNE, emissive: JAUNE, emissiveIntensity: 1.6, roughness: 0.45, metalness: 0, envMapIntensity: 0.35,
  });
  matPoint.name = 'contact-perle';
  jetables.push(geoPoint, matPoint);
  const point = new THREE.Mesh(geoPoint, matPoint);
  point.name = 'contact-point-final';
  point.castShadow = false;
  point.receiveShadow = false;
  point.position.fromArray(POINT_FINAL.position);
  point.scale.setScalar(1e-4);
  point.visible = false;
  groupe.add(point);
  await ceder();

  // ============================================================ 2. quatre primitives claires
  const prims = creerPrimitives(ctx, PRIMITIVES, { materiaux: mats, ombres, ressorts: false });
  groupe.add(prims.groupe);
  if (estFn(ombres.update)) ombres.update();
  await ceder();

  // ============================================================ état
  let actif = false;
  let horloge = 0;
  let allumage = 1, attenteAllumage = false;
  let eclat = 0;
  let gerbeFaite = false;
  const tmpV = new THREE.Vector3();

  // écoute de 'eclair' seulement pendant que le chapitre est actif (posée dans activer, retirée dans desactiver
  // et dispose, comme Code)
  let ecoute = false;
  const surEclair = () => { if (actif) eclat = 1; };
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

  // ============================================================ update
  // OMEGA (18/12) : l'avatar de Paul, une animation par monde (place donnée à l'écran, à la station)
  const avatarMonde = avatarDuMonde(ctx, groupe, {
    suite: [{ id: 'salut', d: 4.2 }, { id: 'repos', d: 6 }], fige: 1.6, plans: PLANS, plansPortrait: PLANS_PORTRAIT, station: meta.stations[0], decalage: DECALAGE.valeur, visible: [0.46, 2], force: 1.55,
    rideau: { fond: '#08090D', halo: '#8EA2FF', opacite: 0.55, lueur: 0.5 }, bureau: { gauche: 0.035, pieds: 0.955, haut: 0.88, large: 0.36, dist: 6, lacet: 0.1 }, 
    // téléphone : entre le bandeau du haut (64 px) et le bloc de texte (environ 400 px, en bas)
    telephone: (l, h) => { const pieds = clamp((h - 432) / h, 0.3, 0.6); return { cx: 0.30, pieds, haut: pieds - 70 / h, dist: 6, lacet: 0.15 }; },
  });

  function update(etat) {
    etat = etat || {};
    const dt = clamp(Number.isFinite(etat.dt) ? etat.dt : 1 / 60, 0, 0.05);
    const t = Number.isFinite(etat.t) ? etat.t : horloge + dt;
    horloge = t;
    const p = clamp(Number.isFinite(etat.p) ? etat.p : 0, 0, 1);
    const masque = Number.isFinite(etat.masque) ? etat.masque : 0;

    // 1. décalage de cadre : le point d'encre à droite du centre, le texte à gauche (§6.7)
    ambiance.decalageCadre = DECALAGE.valeur * smoothstep(DECALAGE.p0, DECALAGE.p1, p);

    // 2. ligne : allumage à l'arrivée, puis jusqu'au point d'encre à la station
    if (attenteAllumage && masque < 0.6) attenteAllumage = false;
    if (!attenteAllumage && allumage < 1) allumage = Math.min(1, allumage + dt / ALLUMAGE.duree);
    let prog = 0;
    if (trait) {
      prog = Math.max(ALLUMAGE.part * easeOutCubic(allumage), smoothstep(ALLUMAGE.p0, ALLUMAGE.p1, p));
      trait.setProgression(prog);
      eclat = Math.max(0, eclat - dt / ECLAT_DUREE);
      trait.setEclat(eclat);
      trait.update(t, dt);
    }
    // le point final se pose quand la ligne l'atteint
    const sPoint = smoothstep(0.96, 1.0, prog);
    point.visible = sPoint > 1e-3;
    point.scale.setScalar(Math.max(1e-4, sPoint));
    // OMEGA (sombre) : la ligne se termine proprement : une petite gerbe, une seule fois, quand la pointe touche la
    // perle (réarmée si la ligne recule nettement) ; rien sous le masque ni en mouvement réduit
    if (trait && actif && !reduit && masque < 0.6) {
      if (prog >= 0.999) {
        if (!gerbeFaite) { gerbeFaite = true; trait.gerbe(GERBE_FIN); }
      } else if (prog < 0.9) {
        gerbeFaite = false;
      }
    }

    // 3. or[0] suit la pointe (au repos : le point d'encre)
    const ors = ctx.rig && ctx.rig.or;
    if (ors && ors[0] && actif && trait) ctx.versMonde(trait.pointe(tmpV), ors[0].position);

    // 4. « quitter la simulation » : les primitives et leurs ombres se dissolvent
    const s = 1 - smoothstep(DISSOLUTION[0], DISSOLUTION[1], p);
    for (let i = 0; i < PRIMITIVES.length; i++) prims.setEchelle(i, s);
    prims.update(etat);
    avatarMonde.update(p, dt);
    if (estFn(ombres.update)) ombres.update();
  }

  // ============================================================ activer / desactiver
  function activer(sens) {
    actif = true;
    eclat = 0;
    gerbeFaite = false;
    // reflet or[1] remis à zéro (un reflet de survol de la sortie de Design pouvait encore s'éteindre)
    const L = ctx.rig && Array.isArray(ctx.rig.or) ? ctx.rig.or[1] : null;
    if (L) { L.color.set(M.accent); L.distance = 6; L.intensity = 0; }
    if (sens > 0 && !reduit) { allumage = 0; attenteAllumage = true; }
    else { allumage = 1; attenteAllumage = false; }
    ecouter();
  }
  function desactiver() {
    actif = false;
    taire();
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
    avatarMonde.dispose();
    actif = false;
    taire();
    if (trait) { try { trait.dispose(); } catch (e) { /* rien */ } trait = null; }
    try { prims.dispose(); } catch (e) { /* rien */ }
    try { ombres.dispose(); } catch (e) { /* rien */ }
    for (const g of jetables) { try { g.dispose(); } catch (e) { /* rien */ } }
    jetables.length = 0;
    try { mats.dispose(); } catch (e) { /* rien */ }
    groupe.clear();
  }

  // ============================================================ API du chapitre (§6.7, §9.0)
  return {
    groupe,
    ambiance,
    plans: copiePlans(PLANS),
    plansPortrait: copiePlans(PLANS_PORTRAIT),
    update,
    activer,
    desactiver,
    dispose,
    debutTrait,
    finTrait,
    get ligne() { return trait; },      // OMEGA (18/12) : la flèche du moteur se pose dessus
    pointeTrait,
    impactEclair,
    portailEntree: { centre: ENTREE.centre.slice(), normale: ENTREE.normale.slice(), accent: M.accent },
    get actif() { return actif; },
  };
}

export default { meta, creer };
