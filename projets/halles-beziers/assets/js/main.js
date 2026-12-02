// ======================================================
// HEADER COMPACT AU SCROLL (1 SEUL CODE POUR TOUTES PAGES)
// ======================================================

// On récupère le header : soit par id (si tu l'as), soit par classe (sinon)
const header =
  document.getElementById("siteHeader") || document.querySelector(".site-header");

// Si aucun header n'existe sur la page, on stop (évite les erreurs)
if (header) {
  // On garde la dernière position de scroll pour savoir si on descend / remonte
  let lastScrollY = window.scrollY;

  // Seuil anti “micro tremblement”
  const threshold = 10;

  // Pour éviter d'exécuter 200 fois par seconde, on “throttle” avec rAF
  let ticking = false;

  // Fonction appelée au scroll
  const onScroll = () => {
    const currentY = window.scrollY;

    // Ombre dès qu'on descend un peu
    if (currentY > 10) header.classList.add("is-shadow");
    else header.classList.remove("is-shadow");

    // Différence de scroll (positif = on descend, négatif = on remonte)
    const delta = currentY - lastScrollY;

    // Si on descend vraiment -> on compacte (à partir d'un certain niveau)
    if (delta > threshold && currentY > 120) header.classList.add("is-compact");

    // Si on remonte -> on décompacte
    if (delta < -threshold) header.classList.remove("is-compact");

    // Si on revient tout en haut -> on force le header normal
    if (currentY < 40) header.classList.remove("is-compact");

    lastScrollY = currentY;
  };

  // Écoute du scroll (passive = perf)
  window.addEventListener(
    "scroll",
    () => {
      if (ticking) return;
      ticking = true;

      requestAnimationFrame(() => {
        onScroll();
        ticking = false;
      });
    },
    { passive: true }
  );
}

// ======================================================
// MENU BURGER (MOBILE) — SIMPLE, PROPRE, ACCESSIBLE
// ======================================================

document.addEventListener("DOMContentLoaded", () => {
  const burger = document.querySelector("#burger");
  const nav = document.querySelector("#nav");

  // Si la page n'a pas de burger/nav, on stop (évite erreurs)
  if (!burger || !nav) return;

  const MOBILE_BREAKPOINT = 768;

  // Ouvre / ferme le menu
  function setMenu(open) {
    nav.classList.toggle("is-open", open);
    burger.setAttribute("aria-expanded", open ? "true" : "false");

    // Bonus confort : empêche le scroll derrière quand menu ouvert
    document.body.classList.toggle("menu-open", open);
  }

  function isOpen() {
    return nav.classList.contains("is-open");
  }

  burger.addEventListener("click", () => {
    setMenu(!isOpen());
  });

  // Fermer quand on clique un lien
  nav.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => setMenu(false));
  });

  // Fermer si on clique en dehors (utile sur mobile)
  document.addEventListener("click", (e) => {
    if (!isOpen()) return;

    const clickInsideNav = nav.contains(e.target);
    const clickOnBurger = burger.contains(e.target);

    if (!clickInsideNav && !clickOnBurger) setMenu(false);
  });

  // Fermer avec Escape (clavier)
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && isOpen()) setMenu(false);
  });

  // Si on repasse en desktop, on ferme le menu (évite un état “bloqué”)
  window.addEventListener("resize", () => {
    if (window.innerWidth > MOBILE_BREAKPOINT && isOpen()) setMenu(false);
  });
});

// ======================================================
// FORMULAIRE DE CONTACT (démonstration, rien n'est envoyé)
// ======================================================
// Sans serveur, un vrai envoi (POST) renvoie une page d'erreur : on l'intercepte
// et on affiche le message prévu (#form-success).

document.addEventListener("DOMContentLoaded", () => {
  const form = document.querySelector(".contact-form");
  const ok = document.getElementById("form-success");
  if (!form) return;

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    form.reset();
    if (ok) ok.style.display = "block";
  });
});
