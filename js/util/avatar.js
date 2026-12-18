// =====================================================================================
//  js/util/avatar.js — L'avatar de Paul dans le portfolio (OMEGA, 18/12/2026) : il tape sur son ordinateur à
//  l'accueil, puis on le retrouve dans chaque monde avec une autre animation.
//   - personnage.js : le lecteur (copie de avatar/studio, voir avatar/publier_site.py) ; un seul fichier de données,
//     téléchargé une fois : assets/avatar/avatar.bin ; même géométrie et même programme pour tous les mondes ;
//   - sa place est donnée À L'ÉCRAN, à une station (fractions de la fenêtre), puis ramenée dans la scène ;
//   - si le fichier manque ou si le navigateur est trop ancien, le site reste complet sans lui.
// =====================================================================================

import * as THREE from 'three';
import { Kit, Personnage } from './personnage.js?v=1812d';
import { creerCameraPlans } from './studio.js';

const URL_KIT = new URL('../../assets/avatar/avatar.bin?v=1812d', import.meta.url).href;
export const AVATAR = { hauteur: 1.78, largeur: 1.06 };        // mètres du modèle (bras et ordinateur compris)

let memoire = null;                         // le fichier n'est téléchargé qu'une fois
const lireKit = () => (memoire || (memoire = Kit.lire(URL_KIT).catch((e) => { memoire = null; throw e; })));

/** creerAvatar(ctx, { suite, debut, fige }) → Promise<{ groupe, update(dt), dispose }> ; groupe : pieds à l'origine, regard vers +z */
export async function creerAvatar(ctx, opts = {}) {
  const p = new Personnage(await lireKit(), { brouillard: true, plafond: 0.9, lisereG: opts.lisereG, lisereD: opts.lisereD, force: opts.force });
  p.enchaine(opts.suite || ['pc_code']);
  p.aller(ctx.reduit ? (opts.fige ?? 1) : (opts.debut ?? 0));
  return {
    groupe: p.groupe, personnage: p,
    update(dt) { if (!ctx.reduit) p.update(dt); },
    get temps() { return p.t; },
    aller(t) { p.aller(t); },
    dispose() { p.dispose(); },
  };
}

// ------------------------------------------------------------------ place à l'écran → place dans la scène
const cam = new THREE.PerspectiveCamera(34, 1.6, 0.1, 400), v = new THREE.Vector3(), avant = new THREE.Vector3();
const demi = (f) => Math.tan(f * Math.PI / 360);
/**
 * pose { position, cible, fov } de la caméra à la station ; decalage : décalage de cadre du chapitre à cette station.
 * E : haut (hauteur de l'avatar debout), cx (centre) ou gauche (marge), pieds, large (largeur au plus), en fractions de la fenêtre ;
 *     dist (mètres devant la caméra) ou rien : posé au sol (y 0). Même cadrage que le moteur (champ élargi en portrait).
 */
export function placer(pose, decalage, E, out = {}) {
  const W = Math.max(1, window.innerWidth), H = Math.max(1, window.innerHeight), aspect = W / H;
  let fov = pose.fov || 34;
  if (aspect < 1) fov = Math.min(60, 2 * Math.atan(demi(fov) * Math.sqrt(1.6 / aspect)) * 180 / Math.PI);
  cam.fov = fov; cam.aspect = aspect; cam.clearViewOffset();
  cam.position.copy(pose.position); cam.up.set(0, 1, 0); cam.lookAt(pose.cible);
  if (aspect >= 1.2 && decalage) cam.setViewOffset(W, H, -decalage * W, 0, W, H);
  cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
  const forme = AVATAR.largeur / AVATAR.hauteur, haut = Math.min(E.haut, (E.large || 9) * aspect / forme);
  const cx = E.cx !== undefined ? E.cx : E.gauche + haut * forme / aspect / 2;
  v.set(cx * 2 - 1, 1 - E.pieds * 2, 0.5).unproject(cam).sub(cam.position).normalize();
  cam.getWorldDirection(avant);
  const t = E.dist ? E.dist / v.dot(avant) : v.y < -1e-3 ? cam.position.y / -v.y : 12;
  out.x = cam.position.x + v.x * t; out.y = E.dist ? cam.position.y + v.y * t : 0; out.z = cam.position.z + v.z * t;
  out.echelle = haut * 2 * demi(fov) * (t * v.dot(avant)) / AVATAR.hauteur;
  out.lacet = Math.atan2(cam.position.x - out.x, cam.position.z - out.z) + (E.lacet || 0);
  out.aspect = aspect;
  return out;
}

/**
 * Le personnage dans un monde. o : suite, fige, debut ; plans, plansPortrait, station (p), decalage ; visible [p0, p1] ;
 * (il apparaît et disparaît cube par cube sur 0,03 de p) ; bureau, etroit (moins large que 1,5), telephone : places à l'écran
 * (null : caché) ; flotte { x, y } : il ondule dans l'eau. Il arrive quand son fichier est là, sans retarder l'ouverture du monde.
 */
export function avatarDuMonde(ctx, groupe, o) {
  let a = null, fini = false, aspect = 0, E = null, t = 0;
  const ancre = new THREE.Group(), ici = {}, pose = { position: new THREE.Vector3(), cible: new THREE.Vector3(), fov: 34, roulis: 0 };
  ancre.name = 'avatar-monde'; ancre.visible = false; groupe.add(ancre);
  const plans = creerCameraPlans(o.plans, o.plansPortrait);
  creerAvatar(ctx, o).then((x) => { if (fini) { x.dispose(); return; } a = x; ancre.add(x.groupe); })
    .catch((e) => console.warn('[avatar] absent :', e && e.message));
  return {
    groupe: ancre,
    get place() { return ici; },
    update(p, dt) {
      if (!a) return;
      const vu = Math.min(1, Math.max(0, (p - o.visible[0]) / 0.03)) * Math.min(1, Math.max(0, (o.visible[1] - p) / 0.03)), asp = window.innerWidth / Math.max(1, window.innerHeight);
      if (Math.abs(asp - aspect) > 0.004) {
        aspect = asp; E = asp < 1 ? o.telephone : asp < 1.5 ? (o.etroit === undefined ? o.bureau : o.etroit) : o.bureau;
        if (E) { plans(o.station, pose); placer(pose, o.decalage || 0, E, ici); }
      }
      ancre.visible = !!E && vu > 0.001;
      if (!ancre.visible) return;
      t += ctx.reduit ? 0 : dt;
      const f = o.flotte, s = ici.echelle;
      ancre.position.set(ici.x + (f ? f.x * s * Math.sin(t * 0.43) : 0), ici.y + (f ? f.y * s * Math.sin(t * 0.8) : 0), ici.z);
      ancre.rotation.set(0, ici.lacet + (f ? 0.14 * Math.sin(t * 0.37 + 1) : 0), f ? 0.05 * Math.sin(t * 0.6) : 0);
      ancre.scale.setScalar(s); a.personnage.matiere.uniforms.uVu.value = vu;
      a.update(dt);
    },
    dispose() { fini = true; if (a) a.dispose(); a = null; groupe.remove(ancre); },
  };
}
