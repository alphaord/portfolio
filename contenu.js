// =====================================================================================================
//  PORTFOLIO DE PAUL POUYADOUX : c’est LE fichier à remplir. Tout le site se construit à partir d’ici.
//  Laisse "" quand tu ne sais pas encore : l’élément correspondant est alors masqué proprement
//  (emplacement « à venir », chiffre absent, lien caché), sur la version immersive comme sur la version simple.
//  Les textes marqués  // BROUILLON  ont été écrits par OMEGA à partir de ce qu’il sait : relis-les et corrige.
//  Typographie : apostrophe courbe ’ et espace insécable avant « : » et « ; » (écrite   dans les textes).
// =====================================================================================================
window.PORTFOLIO = {
  nom: "Paul Pouyadoux",
  alias: "",                     // plus d’alias affiché (v3) : laisse vide
  accroche: "Développeur, créateur de contenu et game designer.",
  statut: "En recherche de stage · BUT MMI, 2e année",

  // Bio courte (2 à 3 phrases courtes, 200 caractères environ). Utilisée par la version simple.
  bio: "Des vidéos YouTube, puis des formats courts sur TikTok. Aujourd’hui, je développe seul Depth Blitz, mon jeu mobile, sous le nom de studio Ordness. J’aime aller au bout des projets.", // BROUILLON (raccourci : le site doit rester concis)

  email: "",                     // À REMPLIR avant la mise en ligne, ex. "contact@ton-domaine.fr"
  cv: "",                        // À REMPLIR, ex. "assets/cv-paul-pouyadoux.pdf" (mets le PDF dans assets/)

  liens: {
    youtube: "https://www.youtube.com/channel/UCSR7ATpl-HCDD1gXQioGF3Q",   // ta chaîne (adresse par identifiant : ne change jamais)
    tiktok: "https://www.tiktok.com/@alpha_ytb",
    instagram: "",
    linkedin: "",                // À REMPLIR si possible (sans e-mail, « M’écrire » mène ici)
    github: "",
    siteJeu: "https://depthblitz.fr"   // site officiel de Depth Blitz
  },

  // Chiffres affichés : uniquement des chiffres vrais. Laisse "" pour masquer.
  // Format libre : "25,8 k", "12 480"… Relevé du 3 décembre 2026 (YouTube : 25 855 abonnés, 3 681 662 vues ;
  // TikTok : 15,1 k abonnés, 75,6 k j’aime). Arrondis vers le bas, jamais gonflés. À actualiser de temps en temps
  // (monde « Vidéo & chaîne » de la version immersive, et version simple).
  chiffres: {
    youtubeAbonnes: "25,8 k",
    youtubeVues: "3,6 M",
    youtubeGains: "3 000 €",      // gagnés sur YouTube (chiffre donné par Paul le 4 décembre 2026)
    youtubeDebut: "2018",         // année de début sur YouTube
    tiktokAbonnes: "15,1 k",
    telechargements: ""          // Depth Blitz, après la sortie
  },

  logiciels: ["Unity", "Blender", "Photoshop", "After Effects", "CapCut", "HTML · CSS · JavaScript"],

  // Les 4 savoir-faire (version simple)
  // outils : liste des outils de la discipline, en clair, séparés par « · » (ex. "Unity · C# · HTML · CSS · JavaScript").
  savoirFaire: [
    { titre: "Développement", texte: "Jeu mobile sous Unity, sites web et petits outils en JavaScript.", outils: "" },
    { titre: "Vidéo & motion", texte: "Montage, rythme et habillage de vidéos YouTube et de Shorts.", outils: "" },
    { titre: "3D", texte: "Modélisation et préparation de modèles pour le jeu et le web.", outils: "" },
    { titre: "Design graphique", texte: "Identités visuelles, logos, miniatures et interfaces.", outils: "" }
  ], // BROUILLON

  // Projet phare : Depth Blitz (monde « Depth Blitz » de la version immersive, version simple)
  depthBlitz: {
    texte: "Un shoot’em up mobile : on pilote un petit sous-marin toujours plus profond dans les abysses, avec des cartes de pouvoirs. Conception, code, 3D et interface : tout est fait seul, sous Unity.", // BROUILLON (les chiffres 3 biomes, 15 boss, 7 sous-marins sont affichés à part, en grand)
    // Version simple : phrase d’accroche et points forts sous le logo (même discours que le CV)
    accroche: "Conçu et codé seul avec Unity en 300 jours.",
    points: [
      { titre: "Firebase", texte: "comptes, amis, classement anti-triche, sauvegarde cloud" },
      { titre: "Monétisation", texte: "publicités récompensées" }
    ],
    role: "Développeur solo — Studio Ordness",
    statut: "Terminé · bientôt sur Google Play et l’App Store",
    captures: [],                // captures du jeu, ex. ["assets/depth-blitz/capture-1.jpg"] (format téléphone de préférence)
                                 // tant que c’est vide, des emplacements cadrés « Capture à venir » les remplacent
    // Vidéo du jeu (monde « Depth Blitz », écran 16:9) : miniature = image 16:9 dans assets/, lien = adresse complète.
    // Laisse "" : l’écran affiche « Vidéo à venir » et aucun lien n’apparaît.
    video: { miniature: "", lien: "" },
    // Boutons du jeu. Colle l’adresse complète (https://…).
    // Site, Google Play et App Store : bouton « Bientôt » (visible, pas cliquable) tant que le lien est vide.
    // PC : bouton masqué tant que le lien est vide.
    liens: {
      site: "",                  // site officiel de Depth Blitz (si vide : liens.siteJeu plus haut)
      googlePlay: "",            // page Google Play, ex. "https://play.google.com/store/apps/details?id=…"
      appStore: "",              // page App Store
      pc: ""                     // version PC (itch.io, Steam…)
    }
  },

  // La chaîne (monde « Vidéo & chaîne ») : jusqu’à 3 vidéos à mettre en avant (miniature = image 16:9 dans assets/,
  // ex. "assets/videos/miniature-1.jpg"). Tant qu’une vidéo est vide, un emplacement « Miniature à venir » la remplace.
  // Les 3 dernières vidéos de la chaîne, de la plus récente à la plus ancienne (relevé du 3 décembre 2026).
  videos: [
    { titre: "Pourquoi la fin de The Amazing Digital Circus change tout", miniature: "assets/videos/digital-circus.webp", lien: "https://www.youtube.com/watch?v=MV6ckmiZJBo" },
    { titre: "Bloqué dans le rêve de l’autre", miniature: "assets/videos/reve-de-l-autre.webp", lien: "https://www.youtube.com/watch?v=9sCtWKM9L2Y" },
    { titre: "Je dors enfin", miniature: "assets/videos/je-dors-enfin.webp", lien: "https://www.youtube.com/watch?v=v9q1k-F1lJg" }
  ],

  // Projets. image = chemin dans assets/projets/ (WebP ou JPEG). Ajoute ou enlève des lignes librement.
  // monde : "code" (fenêtres du monde Code, 3 au plus, dans l’ordre) | "design" (monde Design & 3D) | "".
  // tags  : outils du projet, séparés par « · » (ex. "HTML · CSS · JavaScript").
  // motif (facultatif, utilisé quand il n’y a pas d’image) : "motdepasse" | "tuiles" | "360" | "initiale".
  //        Laisse "" : le site le devine à partir du titre.
  // Jamais de capture inventée : tant que image est vide, la fenêtre affiche « Capture à venir ».
  projets: [
    { titre: "Trip Ice", type: "Identité graphique · SAE", texte: "Logo, déclinaisons, typographies et moodboard pour une marque de glaces.", image: "assets/projets/trip-ice.webp", lien: "", motif: "", monde: "design", tags: "Logo · Déclinaisons · Typographies · Moodboard" },
    { titre: "Les Halles de Béziers", type: "SAE 105 · Site vitrine", texte: "Site de quatre pages : 21 commerçants classés en 8 catégories avec filtres en JavaScript, galerie, formulaire de contact et visite virtuelle à 360° (12 panoramas, A-Frame). Responsive, sans framework.", image: "assets/projets/halles-beziers.webp", lien: "projets/halles-beziers/index.html", motif: "360", monde: "code", tags: "HTML · CSS · JavaScript · A-Frame" },
    { titre: "Bersgrok", type: "SAE 202 · Jeu web", texte: "Jeu de plateforme en pixel art sous Phaser 3 : deux cartes conçues avec Tiled, reliées par des portails à clés ; ennemis, boss et objets de pouvoir (double saut, saut mural, tir).", image: "assets/projets/bersgrok.webp", lien: "projets/bersgrok/index.html", motif: "tuiles", monde: "code", tags: "JavaScript · Phaser 3 · Tiled" },
    { titre: "Site officiel de Depth Blitz", type: "Projet personnel · Site vitrine", texte: "Site du jeu, en français et en anglais : présentation du jeu, des 3 biomes et des 7 sous-marins, liens vers les stores et pages légales. Fond animé en WebGL qui s’assombrit au fil du défilement. Responsive, sans framework.", image: "", lien: "https://depthblitz.fr", motif: "", monde: "code", tags: "HTML · CSS · JavaScript · WebGL" },  // BROUILLON : le site va encore changer. Texte à revoir, capture (image) et adresse en ligne (lien) à ajouter
    { titre: "", type: "", texte: "", image: "", lien: "", motif: "", monde: "", tags: "" },
    { titre: "", type: "", texte: "", image: "", lien: "", motif: "", monde: "", tags: "" }
  ],

  // Monde Code : extraits affichés sur les trois panneaux de code. BROUILLON : illustratifs, attribués à aucun
  // projet. À remplacer par de vrais extraits avant la mise en ligne (même forme : fichier, langage, texte).
  code: {
    extraits: [
      {
        fichier: "Aimant.cs",
        langage: "csharp",
        texte: `public class Aimant : MonoBehaviour {
    [SerializeField] float rayon = 3.5f;
    [SerializeField] float force = 12f;
    void Update() {
        foreach (var gemme in Gemme.Actives) {
            Vector3 d = transform.position - gemme.Position;
            if (d.sqrMagnitude < rayon * rayon)
                gemme.Attirer(d.normalized * force * Time.deltaTime);
        }
    }
}`
      },
      {
        fichier: "filtres.js",
        langage: "javascript",
        texte: `const cartes = document.querySelectorAll('.carte');
document.querySelectorAll('[data-filtre]').forEach((bouton) => {
  bouton.addEventListener('click', () => {
    const cat = bouton.dataset.filtre;
    cartes.forEach((c) => { c.hidden = cat !== 'tout' && c.dataset.cat !== cat; });
  });
});`
      },
      {
        fichier: "carte.html",
        langage: "html",
        texte: `<article class="carte" data-cat="primeur">
  <img src="etal.webp" alt="Étal du primeur">
  <h3>Primeur</h3>
</article>
<style>.carte:hover { transform: translateY(-4px); }</style>`
      }
    ]
  }, // BROUILLON

  // Modèles 3D facultatifs (le site fonctionne sans)
  modeles: {
    personnage: "",              // futur personnage 3D (.glb), posé sur l’emplacement vide de l’accueil
    alpha: ""                    // ancien nom du même champ, gardé pour compatibilité
  }
};
