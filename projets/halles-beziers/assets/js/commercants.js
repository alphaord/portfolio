// Filtres des commerçants : déplacé depuis commercants.html, sans changement.

const filterBtns = document.querySelectorAll(".filter-btn");
const merchants = document.querySelectorAll(".merchant");

filterBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    // active button
    filterBtns.forEach(b => b.classList.remove("is-active"));
    btn.classList.add("is-active");

    const filter = btn.dataset.filter;

    merchants.forEach((m) => {
      const cat = m.dataset.category;
      const show = (filter === "all" || cat === filter);
      m.style.display = show ? "" : "none";
    });
  });
});
