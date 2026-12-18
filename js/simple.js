/* =====================================================================================
   js/simple.js — version simple du portfolio v3 (page sans 3D). Chargé en defer, après contenu.js.
   1. Complète la page statique depuis window.PORTFOLIO (contenu.js) : champ vide → élément masqué ou « à venir ».
      Sans contenu.js, la page reste telle quelle : le HTML contient déjà le contenu actuel.
   2. « Voir le projet ↗ » et « Voir la planche ↗ » : nouvel onglet ; quand la page tourne dans un cadre (aperçu),
      visionneuse plein écran par-dessus la page, avec « Retour au portfolio ✕ ».
   3. Bouton « Copier » de l’adresse e-mail (quand elle existe).
   Sécurité : aucun innerHTML ; tout texte injecté passe par des nœuds texte ; liens javascript:, data: et vbscript:
   refusés. Aucun style en ligne, aucun stockage (le lien « Version immersive » mène à index.html?immersif, dont
   l’amorce efface le choix mémorisé « pp3.simple »).
   ===================================================================================== */
(function () {
  'use strict';

  const d = document;
  const $ = (s, r) => (r || d).querySelector(s);
  const $$ = (s, r) => Array.from((r || d).querySelectorAll(s));
  const texte = (v) => (v == null ? '' : String(v).trim());
  const tableau = (v) => (Array.isArray(v) ? v : []);
  const objet = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

  // La page tourne-t-elle dans un cadre ? (accès refusé au parent → on considère que oui)
  const ENCADRE = (() => { try { return window.self !== window.top; } catch (e) { return true; } })();

  // ------------------------------------------------------------------------------- outils

  // Lien sûr : refuse les schémas exécutables, même déguisés par des espaces ou des caractères de contrôle
  function lienSur(v) {
    const s = texte(v);
    if (!s) return '';
    const nu = s.replace(/[\u0000-\u0020\u007f-\u009f]/g, '').toLowerCase();
    return /^(javascript|data|vbscript):/.test(nu) ? '' : s;
  }
  const estExterne = (u) => /^(?:https?:)?\/\//i.test(u);          // « //exemple.fr » compte aussi comme externe
  const autreSchema = (u) => /^[a-z][a-z0-9+.-]*:/i.test(u);       // mailto:, tel:… : jamais dans la visionneuse
  const estImage = (u) => /\.(webp|jpe?g|png|gif|avif|svg)(?:[?#].*)?$/i.test(u);

  // Typographie française : espace insécable avant « : ; ? ! » et entre un nombre et son unité (« 25,8 k »)
  function insecable(v) {
    return texte(v)
      .replace(/[ \t]+([:;?!»])/g, '\u00a0$1')
      .replace(/«[ \t]+/g, '«\u00a0')
      .replace(/(\d)[ \t]+([kKM])(?![A-Za-zÀ-ÿ])/g, '$1\u00a0$2');
  }

  // « 2e » → « 2ᵉ » sans changer la casse (même règle que la version immersive, interface.js)
  const exposants = (v) => texte(v).replace(/(\d)(ème|eme|e)(?![a-zà-ÿ])/gi, '$1ᵉ');

  // Création d’élément : les enfants chaînes deviennent des nœuds texte (jamais interprétés comme du HTML)
  function h(tag, attrs, ...enfants) {
    const el = d.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else el.setAttribute(k, v === true ? '' : String(v));
    }
    for (const e of enfants.flat()) {
      if (e == null || e === false || e === '') continue;
      el.append(e instanceof Node ? e : String(e));
    }
    return el;
  }

  // Logo du sprite (<symbol id="logo-…"> de simple.html)
  const NS = 'http://www.w3.org/2000/svg';
  function logo(nom) {
    const svg = d.createElementNS(NS, 'svg');
    svg.setAttribute('class', nom === 'youtube' ? 'logo logo--youtube' : 'logo');
    svg.setAttribute('viewBox', nom === 'youtube' ? '0 0 28 20' : '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    const use = d.createElementNS(NS, 'use');
    use.setAttribute('href', '#logo-' + nom);
    svg.append(use);
    return svg;
  }
  const fleche = (c) => h('span', { 'aria-hidden': 'true' }, c);

  // Lien : adresse posée ; site externe → nouvel onglet
  function lier(a, url, rel) {
    a.setAttribute('href', url);
    if (estExterne(url)) { a.target = '_blank'; a.rel = rel || 'noopener'; }
    return a;
  }

  // Remplace le contenu d’un conteneur ; vide → conteneur masqué
  function remplacer(conteneur, enfants) {
    if (!conteneur) return;
    conteneur.replaceChildren(...enfants);
    conteneur.hidden = !enfants.length;
  }

  // Outils / livrables : liste ou chaîne séparée par « · », « , » ou « | » ; logo quand le logiciel est connu
  const LOGOS = [
    ['unity', /^unity$/i], ['blender', /^blender$/i], ['photoshop', /^photoshop$/i],
    ['aftereffects', /^after\s*effects$/i], ['capcut', /^cap\s*cut$/i], ['csharp', /^c#$/i],
    ['html5', /^html5?$/i], ['css3', /^css3?$/i], ['js', /^(javascript|js)$/i],
  ];
  const logoDe = (nom) => { const x = LOGOS.find((l) => l[1].test(nom)); return x ? x[0] : ''; };
  function listeOutils(v) {
    return (Array.isArray(v) ? v.join(' · ') : texte(v)).split(/\s*[·,|]\s*/).map(texte).filter(Boolean);
  }
  function etiquettes(source, nom) {
    const ul = h('ul', { class: 'etiquettes', 'aria-label': nom || 'Outils' });
    listeOutils(source).forEach((n) => {
      const l = logoDe(n);
      ul.append(h('li', null, l ? logo(l) : null, h('span', null, n)));
    });
    return ul;
  }

  // Emplacement « à venir » (jamais d’image inventée)
  function emplacement(classe, icone, titre, nomAccessible, petit) {
    return h('div', { class: 'emplacement ' + classe, role: 'img', 'aria-label': nomAccessible },
      h('span', { class: 'emplacement-texte', 'aria-hidden': 'true' }, logo(icone), titre, petit ? h('small', null, petit) : null));
  }

  // Lien pas encore disponible : visible, lisible, inactif
  function bientot(nom, opts) {
    const o = opts || {};
    return h('span', {
      class: 'bouton bouton--bientot' + (o.classe ? ' ' + o.classe : ''),
      role: 'link',
      'aria-disabled': 'true',
      'aria-label': nom + '\u00a0: bientôt disponible',
    }, o.logo ? logo(o.logo) : null, nom + ' ', h('span', { class: 'etat', 'aria-hidden': 'true' }, 'Bientôt'));
  }

  // ------------------------------------------------------------------------------- projets

  // Version allégée des visuels connus (la page reste légère) ; dimensions pour réserver la place
  const LEGER = { 'assets/projets/trip-ice.webp': ['assets/projets/trip-ice-760.webp', 760, 428] };
  const TAILLES = { 'assets/projets/halles-beziers.webp': [1280, 720], 'assets/projets/bersgrok.webp': [1280, 720] };

  // « Voir le projet ↗ » / « Voir la planche ↗ » : nouvel onglet (dans un cadre : visionneuse, voir plus bas)
  function lienProjet(url, libelle, classe, nomAccessible, titreVisionneuse) {
    const a = h('a', { class: 'bouton bouton--secondaire ' + classe, href: url, 'data-titre': titreVisionneuse },
      libelle + ' ', fleche('↗'));
    a.target = '_blank';
    a.rel = 'noopener';
    a.setAttribute('aria-label', nomAccessible + ' (nouvel onglet)');   // ajusté par preparerLiens() dans un cadre
    return a;
  }

  // Vidéo à adresse locale (ex. assets/videos/bande-annonce.mp4) : traitée comme un lien de projet, donc nouvel
  // onglet hors cadre et visionneuse dans un cadre (sinon le clic remplacerait le portfolio dans l’aperçu).
  // Aucune règle CSS sur .lien-projet : aucun effet visuel.
  function videoLocale(a, url, titre) {
    if (estExterne(url)) return;
    if (autreSchema(url)) {                                       // mailto:, tel:… : lien normal, sans onglet
      a.setAttribute('aria-label', (a.getAttribute('aria-label') || '').replace(/\s*\(nouvel onglet\)\s*$/, ''));
      return;
    }
    a.classList.add('lien-projet');
    a.setAttribute('data-titre', titre);
    a.target = '_blank';
    a.rel = 'noopener';
  }

  function carteProjet(p, monde) {
    const titre = texte(p.titre), image = lienSur(p.image), lien = lienSur(p.lien);
    const art = h('article', { class: 'carte projet' + (monde === 'design' ? ' projet--large' : '') });
    if (monde === 'code') art.append(h('div', { class: 'fenetre-barre', 'aria-hidden': 'true' }, h('span'), h('span'), h('span')));
    let visuel;
    if (image) {
      const leger = LEGER[image];
      const taille = leger ? [leger[1], leger[2]] : (TAILLES[image] || [1280, 720]);
      visuel = h('img', { src: leger ? leger[0] : image, alt: 'Aperçu du projet ' + titre, width: taille[0], height: taille[1], loading: 'lazy', decoding: 'async' });
    } else {
      visuel = emplacement('emplacement--16x9', 'image', 'Capture à venir', 'Capture du projet ' + titre + ' à venir');
    }
    art.append(h('figure', { class: 'projet-visuel' }, visuel));
    const corps = h('div', { class: 'projet-corps' });
    if (texte(p.type)) corps.append(h('p', { class: 'type' }, insecable(exposants(p.type))));
    corps.append(h('h3', { class: 'titre-carte' }, insecable(titre)));
    if (texte(p.texte)) corps.append(h('p', { class: 'texte' }, insecable(p.texte)));
    if (listeOutils(p.tags).length) corps.append(etiquettes(p.tags, monde === 'design' ? 'Livrables' : 'Outils'));
    if (lien) {
      corps.append(h('p', { class: 'actions' }, lienProjet(lien, 'Voir le projet', 'lien-projet', 'Voir le projet ' + titre, titre)));
    } else if (monde === 'design' && image) {
      // Sans lien : la planche en grand (image d’origine, pas la version allégée)
      corps.append(h('p', { class: 'actions' }, lienProjet(image, 'Voir la planche', 'lien-planche', 'Voir la planche ' + titre + ' en grand', titre + ' — planche')));
    }
    art.append(corps);
    return art;
  }

  // ------------------------------------------------------------------------------- remplissage

  // 00 Accueil : nom ; la pastille « stage » disparaît quand contenu.statut est vidé (stage trouvé)
  function remplirAccueil(P) {
    const nom = texte(P.nom);
    if (nom) $$('[data-k="nom"]').forEach((el) => { el.textContent = nom; });
    const pastille = $('#pastille');
    if (pastille && 'statut' in P) pastille.hidden = !texte(P.statut);
  }

  // 01 Code et 04 Design : projets de contenu.projets, dans l’ordre, selon leur monde.
  // Mêmes plafonds que la version immersive (interface.js) : 6 projets lus, 3 « code » au plus, 1 « design ».
  function remplirProjets(P) {
    if (!Array.isArray(P.projets)) return;
    const projets = P.projets.filter((p) => p && texte(p.titre)).slice(0, 6);
    const du = (m) => projets.filter((p) => texte(p.monde).toLowerCase() === m);
    remplacer($('#code-projets'), du('code').slice(0, 3).map((p) => carteProjet(p, 'code')));
    remplacer($('#design-projets'), du('design').slice(0, 1).map((p) => carteProjet(p, 'design')));
  }

  // Listes d’outils tirées de contenu.logiciels, comme la version immersive (logicielsParmi d’interface.js) :
  // en-tête Design (Photoshop, Blender), Rendus Blender (Blender) et, sans savoirFaire.outils, le montage.
  // Sans contenu.logiciels (tableau absent), les listes statiques du HTML restent.
  function remplirLogiciels(P) {
    if (!Array.isArray(P.logiciels)) return;
    const liste = P.logiciels.map((x) => texte(x).toLowerCase());
    const parmi = (noms) => noms.filter((n) => liste.includes(n.toLowerCase()));
    const poser = (ul, noms) => {
      if (!ul) return;
      const neuf = etiquettes(parmi(noms));
      if (ul.id) neuf.id = ul.id;
      ul.replaceWith(neuf);
      neuf.hidden = !neuf.children.length;
    };
    poser($('.s-design .tete-section .etiquettes'), ['Photoshop', 'Blender']);
    poser($('.rendus-carte .etiquettes'), ['Blender']);
    const sf = tableau(P.savoirFaire).find((x) => x && /vid/i.test(texte(x.titre)));
    if (!sf || !listeOutils(sf.outils).length) {
      const ul = $('#montage-outils');
      const video = P.logiciels.map(texte).filter((x) => /after\s*effects|cap\s*cut|premiere|davinci|final\s*cut/i.test(x));
      if (ul && video.length) {
        const neuf = etiquettes(video);
        neuf.id = 'montage-outils';
        ul.replaceWith(neuf);
      }
    }
  }

  // 02 Depth Blitz : rôle, statut, principe, captures, vidéo, boutons
  // Site du jeu et Google Play : « Bientôt » tant que vides ; App Store et PC : absents tant que vides
  const LIENS_JEU = [
    { cle: 'site', logo: 'globe', nom: 'Site du jeu', haut: 'Site officiel', toujours: true },
    { cle: 'googlePlay', logo: 'googleplay', nom: 'Google Play', haut: 'Disponible sur', toujours: true },
    { cle: 'appStore', logo: 'appstore', nom: 'App Store', haut: 'Disponible sur', toujours: true },
    { cle: 'pc', logo: 'pc', nom: 'PC', haut: 'Télécharger sur' },
  ];
  function remplirDepthBlitz(P) {
    if (!P.depthBlitz || typeof P.depthBlitz !== 'object') return;
    const DB = objet(P.depthBlitz), L = objet(P.liens), LJ = objet(DB.liens);

    const champ = (k, valeur, conteneur) => {
      const el = $(`[data-k="${k}"]`);
      if (!el) return;
      el.textContent = valeur;
      const cible = conteneur ? el.closest(conteneur) : el;
      if (cible) cible.hidden = !valeur;
    };
    champ('db-role', insecable(DB.role) || 'Développeur solo — Studio Ordness', '[data-ligne]');
    champ('db-statut', insecable(DB.statut), '[data-ligne]');
    champ('db-texte', insecable(DB.texte));
    if (texte(DB.accroche)) champ('db-accroche', insecable(DB.accroche));

    // Captures (format téléphone) : remplacent les emplacements quand elles existent
    const caps = tableau(DB.captures).map(lienSur).filter(Boolean);
    if (caps.length) {
      remplacer($('#db-captures'), caps.map((src, i) => h('li', null,
        h('img', { src, alt: `Capture ${i + 1} de Depth Blitz`, width: 1080, height: 2340, loading: 'lazy', decoding: 'async' }))));
    }

    // Vidéo : miniature 16:9 et lien ; sinon l’emplacement « Vidéo à venir » reste
    const V = objet(DB.video), mini = lienSur(V.miniature), urlVideo = lienSur(V.lien);
    const boite = $('#db-video');
    if (boite && (mini || urlVideo)) {
      const visuel = mini
        ? h('img', { src: mini, alt: urlVideo ? '' : 'Miniature de la vidéo de Depth Blitz', width: 1280, height: 720, loading: 'lazy', decoding: 'async' })
        : emplacement('emplacement--16x9', 'lecture', 'Vidéo de Depth Blitz', 'Vidéo de Depth Blitz');
      if (urlVideo) {
        const aVid = lier(h('a', { class: 'video', 'aria-label': 'Voir la vidéo de Depth Blitz (nouvel onglet)' },
          visuel, h('span', { class: 'video-titre' }, 'Voir la vidéo ', fleche('↗'))), urlVideo);
        videoLocale(aVid, urlVideo, 'Vidéo de Depth Blitz');
        boite.replaceChildren(aVid);
      } else {
        boite.replaceChildren(h('div', { class: 'video' }, visuel));
      }
    }

    // Boutons du jeu (site : depthBlitz.liens.site, sinon liens.siteJeu)
    const lienJeu = (cle) => lienSur(LJ[cle]) || (cle === 'site' ? lienSur(L.siteJeu) : '');
    const boutons = LIENS_JEU.filter((x) => x.toujours || lienJeu(x.cle)).map((x) => {
      const url = lienJeu(x.cle);
      const textes = h('span', { class: 'bouton-jeu-texte', 'aria-hidden': 'true' },
        h('span', { class: 'bouton-jeu-haut' }, url ? x.haut : 'Bientôt'), h('span', { class: 'bouton-jeu-nom' }, x.nom));
      if (!url) {
        return h('span', { class: 'bouton bouton--jeu bouton--bientot', role: 'link', 'aria-disabled': 'true', 'aria-label': x.nom + '\u00a0: bientôt disponible' }, logo(x.logo), textes);
      }
      return lier(h('a', { class: 'bouton bouton--jeu bouton--secondaire', 'aria-label': (x.cle === 'site' ? x.nom : x.haut + ' ' + x.nom) + (estExterne(url) ? ' (nouvel onglet)' : '') },
        logo(x.logo), textes, fleche('↗')), url);
    });
    remplacer($('#db-boutons'), boutons);

    // La note « bande-annonce à venir » disparaît dès que la vidéo du jeu existe (miniature ou lien) ;
    // le lien du site ne compte pas (il existe déjà alors que la vidéo manque encore)
    const attente = $('#db-attente');
    if (attente) attente.hidden = !!mini || !!urlVideo;
  }

  // 03 Vidéo & chaîne : chiffres (jamais recalculés), boutons des chaînes, montage, vidéos à la une
  function remplirVideo(P) {
    const L = objet(P.liens);
    if (P.chiffres && typeof P.chiffres === 'object') {
      const CH = objet(P.chiffres);
      // intro : « Vidéos YouTube depuis 2018… » quand l’année de début est remplie
      const debut = texte(CH.youtubeDebut);
      const intro = $('#video .intro');
      if (intro) intro.textContent = debut ? `Vidéos YouTube depuis ${debut} et formats courts TikTok, du tournage au montage.` : 'Vidéos YouTube et formats courts TikTok, du tournage au montage.';
      const lignes = [['youtubeAbonnes', 'abonnés YouTube', 'youtube'], ['youtubeVideos', 'vidéos YouTube', 'youtube'], ['youtubeVues', 'vues YouTube', 'youtube'], ['youtubeGains', 'gagnés sur YouTube', 'youtube'], ['youtubeDebut', 'début sur YouTube', 'youtube'], ['tiktokAbonnes', 'abonnés TikTok', 'tiktok']]
        .filter(([k]) => texte(CH[k]))
        .map(([k, libelle, l]) => h('li', { 'data-k': k }, logo(l), h('span', { class: 'chiffre' }, texte(CH[k]).replace(/\s+/g, '\u00a0')), h('span', { class: 'chiffre-libelle' }, libelle)));   // « 12 480 » ne se coupe jamais
      remplacer($('#video-chiffres'), lignes);
    }

    const act = $('#video-actions');
    if (act) {
      act.replaceChildren(...[['youtube', 'YouTube'], ['tiktok', 'TikTok']].map(([k, nom]) => {
        const url = lienSur(L[k]);
        if (!url || !estExterne(url)) return bientot(nom, { logo: k });
        return lier(h('a', { class: 'bouton bouton--secondaire', 'aria-label': nom + ' (nouvel onglet)' }, logo(k), nom + ' ', fleche('↗')), url, 'noopener me');
      }));
    }

    // Le montage : texte et outils du savoir-faire « Vidéo » de contenu.savoirFaire s’ils sont remplis
    const sf = tableau(P.savoirFaire).find((x) => x && /vid/i.test(texte(x.titre)));
    if (sf) {
      const t = $('#montage-texte');
      if (t && texte(sf.texte)) t.textContent = insecable(sf.texte);
      const ul = $('#montage-outils');
      if (ul && listeOutils(sf.outils).length) {
        const neuf = etiquettes(sf.outils);
        neuf.id = 'montage-outils';
        ul.replaceWith(neuf);
      }
    }

    // Vidéos à la une : une vidéo remplie (titre ou miniature) remplace son emplacement
    const vids = tableau(P.videos).slice(0, 3);
    let une = false;
    $$('#videos > li').forEach((li, i) => {
      const v = objet(vids[i]), titre = texte(v.titre), mini = lienSur(v.miniature), url = lienSur(v.lien);
      if (!titre && !mini) return;
      une = true;
      const nom = insecable(titre) || `Vidéo ${i + 1}`;
      const visuel = mini
        ? h('img', { src: mini, alt: '', width: 1280, height: 720, loading: 'lazy', decoding: 'async' })
        : emplacement('emplacement--16x9', 'lecture', 'Miniature à venir', nom + '\u00a0: miniature à venir');
      const legende = h('span', { class: 'video-titre' }, nom, url ? ' ' : null, url ? fleche('↗') : null);
      if (url) {
        const aV = lier(h('a', { class: 'video', 'aria-label': nom + ' (nouvel onglet)' }, visuel, legende), url);
        videoLocale(aV, url, nom);
        li.replaceChildren(aV);
      } else {
        li.replaceChildren(h('div', { class: 'video' }, visuel, legende));
      }
    });
    const attente = $('#videos-attente');
    if (attente) attente.hidden = une;
  }

  // 05 Contact : adresse (texte + Copier), « M’écrire » (mailto, sinon LinkedIn, sinon « Bientôt »),
  // CV (téléchargement, sinon « Bientôt »), réseaux (YouTube et TikTok « Bientôt » tant que vides)
  const RESEAUX = [['linkedin', 'LinkedIn'], ['github', 'GitHub'], ['youtube', 'YouTube'], ['tiktok', 'TikTok'], ['instagram', 'Instagram']];
  const RESEAUX_BIENTOT = ['youtube', 'tiktok'];
  function remplirContact(P) {
    const L = objet(P.liens);
    const brut = texte(P.email);
    const EMAIL = /^[^\s@<>"'()\\,;:]+@[^\s@<>"'()\\,;:]+\.[^\s@<>"'()\\,;:]+$/.test(brut) ? brut : '';
    const CV = lienSur(P.cv);
    const linkedin = lienSur(L.linkedin);

    const bloc = $('#contact-adresse'), span = $('#adresse-texte');
    if (bloc && span) { span.textContent = EMAIL; bloc.hidden = !EMAIL; }

    const act = $('#contact-actions');
    if (act) {
      let ecrire;
      if (EMAIL) {
        ecrire = h('a', { class: 'bouton bouton--primaire', href: 'mailto:' + EMAIL, 'aria-label': 'M’écrire à ' + EMAIL }, 'M’écrire ', fleche('↗'));
      } else if (linkedin && estExterne(linkedin)) {
        ecrire = lier(h('a', { class: 'bouton bouton--primaire', 'aria-label': 'M’écrire sur LinkedIn (nouvel onglet)' }, 'M’écrire ', fleche('↗')), linkedin, 'noopener me');
      } else {
        ecrire = bientot('M’écrire');
      }
      const cv = CV
        ? h('a', { class: 'bouton bouton--secondaire', href: CV, download: true }, 'Télécharger le CV ', fleche('↓'))
        : bientot('Télécharger le CV');
      act.replaceChildren(ecrire, cv);
    }

    const ul = $('#reseaux');
    if (ul) {
      const items = [];
      RESEAUX.forEach(([k, nom]) => {
        const url = lienSur(L[k]);
        const avecLogo = RESEAUX_BIENTOT.includes(k) ? k : '';
        if (url && estExterne(url)) {
          items.push(h('li', null, lier(h('a', { class: 'bouton bouton--secondaire bouton--petit', 'aria-label': nom + ' (nouvel onglet)' },
            avecLogo ? logo(avecLogo) : null, nom + ' ', fleche('↗')), url, 'noopener me')));
        } else if (RESEAUX_BIENTOT.includes(k)) {
          items.push(h('li', null, bientot(nom, { logo: avecLogo, classe: 'bouton--petit' })));
        }
      });
      remplacer(ul, items);
    }
  }

  // ------------------------------------------------------------------------------- liens et visionneuse

  function preparerLiens() {
    // Sites externes : toujours un nouvel onglet
    $$('a[href]').forEach((a) => {
      if (!estExterne(a.getAttribute('href') || '')) return;
      a.target = '_blank';
      if (!/\bnoopener\b/.test(a.rel)) a.rel = (a.rel + ' noopener').trim();
    });
    // Projets et planches locaux : nouvel onglet hors cadre ; dans un cadre, la visionneuse prend le relais
    // (target="_blank" reste posé : si le script de la visionneuse échouait, le clic ouvrirait un onglet)
    $$('a.lien-projet[href], a.lien-planche[href]').forEach((a) => {
      const href = a.getAttribute('href') || '';
      if (estExterne(href) || autreSchema(href)) return;          // même filtre que la visionneuse (plus bas)
      a.target = '_blank';
      a.rel = 'noopener';
      if (ENCADRE) {
        a.setAttribute('aria-haspopup', 'dialog');
        const nom = a.getAttribute('aria-label');
        if (nom) a.setAttribute('aria-label', nom.replace(/\s*\(nouvel onglet\)\s*$/, ''));
      }
    });
  }

  // Dans l’aperçu (cadre), un lien « nouvel onglet » peut remplacer le portfolio sans retour possible :
  // le projet s’ouvre alors par-dessus la page. Hors cadre, rien ne change.
  function preparerVisionneuse() {
    if (!ENCADRE) return;
    const vis = $('#visionneuse');
    if (!vis) return;
    const titreEl = $('.visionneuse-titre', vis);
    const fermer = $('.visionneuse-fermer', vis);
    if (!titreEl || !fermer) return;
    let retour = null;
    let inertes = [];

    const surTouche = (e) => {
      if (e.key === 'Escape' || e.key === 'Esc') { e.preventDefault(); fermerVisionneuse(); }
    };

    function ouvrir(url, titre, image, source) {
      retour = source || null;
      titreEl.textContent = titre;
      const ancien = $('.visionneuse-cadre', vis);
      if (ancien) ancien.remove();
      vis.append(image
        ? h('img', { class: 'visionneuse-cadre visionneuse-cadre--image', src: url, alt: titre })
        : h('iframe', { class: 'visionneuse-cadre', src: url, title: titre, allow: 'fullscreen; autoplay' }));
      vis.hidden = false;
      d.documentElement.classList.add('visionneuse-ouverte');      // la page ne défile plus derrière
      // Le reste de la page devient inerte : ni focus ni clic tant que la visionneuse est ouverte
      inertes = Array.from(d.body.children).filter((el) => el !== vis && el.id !== 'toast' && !el.inert);
      inertes.forEach((el) => { el.inert = true; });
      d.addEventListener('keydown', surTouche, true);
      try { fermer.focus({ preventScroll: true }); } catch (e) { fermer.focus(); }
    }

    function fermerVisionneuse() {
      if (vis.hidden) return;
      vis.hidden = true;
      const cadre = $('.visionneuse-cadre', vis);
      if (cadre) cadre.remove();                                   // arrête le jeu ou la visite et leur son
      d.documentElement.classList.remove('visionneuse-ouverte');
      inertes.forEach((el) => { el.inert = false; });
      inertes = [];
      d.removeEventListener('keydown', surTouche, true);
      if (retour && retour.isConnected) {
        try { retour.focus({ preventScroll: true }); } catch (e) { retour.focus(); }
      }
      retour = null;
    }

    fermer.addEventListener('click', fermerVisionneuse);
    d.addEventListener('click', (e) => {
      const a = e.target && e.target.closest ? e.target.closest('a.lien-projet[href], a.lien-planche[href]') : null;
      if (!a || e.defaultPrevented || e.button > 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const url = lienSur(a.getAttribute('href'));
      if (!url || estExterne(url) || autreSchema(url)) return;     // site externe ou autre schéma (mailto:, tel:…) : comportement normal du lien
      e.preventDefault();
      const titre = texte(a.getAttribute('data-titre')) || 'Projet';
      ouvrir(url, titre, estImage(url), a);
    });
  }

  // ------------------------------------------------------------------------------- copier l’adresse

  let minuteur = 0;
  function annoncer(message) {
    const t = $('#toast');
    if (!t) return;
    t.textContent = '';
    requestAnimationFrame(() => {                                 // vidé puis rempli : relu même s’il se répète
      t.textContent = message;
      t.classList.add('visible');
      clearTimeout(minuteur);
      // Après le fondu, le message est vidé : un lecteur d’écran ne retombe pas plus tard sur un texte périmé
      // (le clearTimeout du message suivant annule l’étape en attente, quelle qu’elle soit)
      minuteur = setTimeout(() => {
        t.classList.remove('visible');
        minuteur = setTimeout(() => { t.textContent = ''; }, 300);
      }, 2600);
    });
  }

  function preparerCopie() {
    const bouton = $('#copier'), span = $('#adresse-texte');
    if (!bouton || !span) return;
    bouton.addEventListener('click', () => {
      const adresse = texte(span.textContent);
      if (!adresse) return;
      // Repli : l’adresse est sélectionnée (copie classique tentée, sinon Ctrl+C)
      const repli = () => {
        let ok = false;
        try {
          const r = d.createRange();
          r.selectNodeContents(span);
          const s = window.getSelection();
          s.removeAllRanges();
          s.addRange(r);
          ok = typeof d.execCommand === 'function' && d.execCommand('copy');
        } catch (e) { ok = false; }
        annoncer(ok ? 'Adresse copiée' : 'Adresse sélectionnée\u00a0: Ctrl+C (ou ⌘+C) pour la copier');
      };
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function' && window.isSecureContext) {
          navigator.clipboard.writeText(adresse).then(() => annoncer('Adresse copiée'), repli);
          return;
        }
      } catch (e) { /* presse-papiers indisponible : repli */ }
      repli();
    });
  }

  // OMEGA (18/12) : apparition douce au défilement (titres, cartes, tuiles, miniatures). Rien n'est caché sans
  // IntersectionObserver ni quand l'utilisateur demande moins d'animations ; les classes partent après l'entrée
  // (le survol des cartes retrouve ses propres transitions).
  function preparerApparition() {
    if (!('IntersectionObserver' in window)) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const cibles = Array.from(d.querySelectorAll('.tete-section, .db-tete-grille, .db-presentation, .db-principe, .db-apercus, .db-fin, .tete-videos, .carte, .chiffres-chaine > li, .videos > li'))
      .filter((el, _, tout) => !tout.some((x) => x !== el && x.contains(el)));
    if (!cibles.length) return;
    const io = new IntersectionObserver((entrees) => {
      for (const e of entrees) {
        if (!e.isIntersecting) continue;
        const el = e.target;
        io.unobserve(el);
        el.classList.add('vu');
        const i = +(el.style.getPropertyValue('--i') || 0);
        setTimeout(() => { el.classList.remove('apparait', 'vu'); el.style.removeProperty('--i'); }, 900 + i * 70);
      }
    }, { rootMargin: '0px 0px -6% 0px', threshold: 0.06 });
    cibles.forEach((el) => {
      const freres = cibles.filter((x) => x.parentElement === el.parentElement);
      const i = Math.min(5, freres.indexOf(el));
      if (i > 0) el.style.setProperty('--i', String(i));
      el.classList.add('apparait');
      io.observe(el);
    });
    d.documentElement.classList.add('apparition');
  }

  // ------------------------------------------------------------------------------- démarrage

  function demarrer() {
    const P = window.PORTFOLIO && typeof window.PORTFOLIO === 'object' ? window.PORTFOLIO : null;
    if (P) {
      [remplirAccueil, remplirProjets, remplirDepthBlitz, remplirVideo, remplirContact, remplirLogiciels].forEach((f) => {
        try { f(P); } catch (e) { /* ce bloc garde son contenu statique */ }
      });
    }
    // Chaque comportement est indépendant : une erreur dans l’un n’empêche pas les autres
    [preparerLiens, preparerVisionneuse, preparerCopie, preparerApparition].forEach((f) => {
      try { f(); } catch (e) { /* la page reste utilisable sans ce comportement */ }
    });
  }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', demarrer);
  else demarrer();
})();
