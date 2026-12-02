// Agrandissement des images de la galerie : déplacé depuis index.html, sans changement.

const thumbs = document.querySelectorAll(".gallery .thumb img");

const imgModal = document.querySelector("#imgModal");
const imgModalPic = document.querySelector("#imgModalPic");
const imgModalCaption = document.querySelector("#imgModalCaption");
const imgModalCloseBackdrop = document.querySelector("#imgModalClose");
const imgModalCloseBtn = document.querySelector(".img-modal__close");

function openModal(src, alt) {
  imgModalPic.src = src;
  imgModalPic.alt = alt || "Image agrandie";
  imgModalCaption.textContent = alt || "";

  imgModal.classList.add("is-open");
  imgModal.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
}

function closeModal() {
  imgModal.classList.remove("is-open");
  imgModal.setAttribute("aria-hidden", "true");

  imgModalPic.src = "";
  imgModalCaption.textContent = "";

  document.body.style.overflow = "";
}

thumbs.forEach((img) => {
  img.addEventListener("click", () => {
    openModal(img.src, img.alt);
  });
});

imgModalCloseBackdrop.addEventListener("click", closeModal);
imgModalCloseBtn.addEventListener("click", closeModal);

window.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && imgModal.classList.contains("is-open")) {
    closeModal();
  }
});
