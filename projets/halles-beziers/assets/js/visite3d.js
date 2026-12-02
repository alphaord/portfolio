// Visite 360° (A-Frame) : déplacé depuis visite3d.html, sans changement.
// Chargé à la même place qu'avant (dans <a-scene>, après les flèches), donc exécuté au même moment.
// Un fichier séparé fonctionne aussi chez les hébergeurs qui interdisent les scripts intégrés.

// A-Frame est chargé : on retire le relais CSP s'il a été installé (voir aframe-csp.js)
if (window.__restaurerFunction) window.__restaurerFunction();

            const sky = document.querySelector("#sky");
            const cam = document.querySelector("#cam");

            const arrowEntree = document.querySelector("#arrow-entree");
            const arrowHall = document.querySelector("#arrow-hall");
            const arrowHallIn = document.querySelector("#arrow-hall-in");
            const arrowInHall = document.querySelector("#arrow-in-hall");
            const arrowInNext = document.querySelector("#arrow-in-next");
            const arrowIn2Back = document.querySelector("#arrow-in2-back");
            const arrowIn2Next = document.querySelector("#arrow-in2-next");
            const arrowIn3Back = document.querySelector("#arrow-in3-back");
            const arrowIn3Next = document.querySelector("#arrow-in3-next");
            const arrowIn4Back = document.querySelector("#arrow-in4-back");
            const arrowIn4Next = document.querySelector("#arrow-in4-next");
            const arrowIn5Back = document.querySelector("#arrow-in5-back");
            const arrowIn5Next = document.querySelector("#arrow-in5-next");
            const arrowIn6Back = document.querySelector("#arrow-in6-back");
            const arrowIn6Next = document.querySelector("#arrow-in6-next");
            const arrowIn7Back = document.querySelector("#arrow-in7-back");
            const arrowIn7Next = document.querySelector("#arrow-in7-next");
            const arrowIn8Back = document.querySelector("#arrow-in8-back");
            const arrowIn8Next = document.querySelector("#arrow-in8-next");
            const arrowIn9Back = document.querySelector("#arrow-in9-back");
            const arrowIn9Next = document.querySelector("#arrow-in9-next");
            const arrowIn10Back = document.querySelector("#arrow-in10-back");
            // ===============================
// RESET (sélecteur)
// ===============================
const resetIn10 = document.querySelector("#reset-in10");







            // ===============================
            // POSITIONS (hover bounce)
            // ===============================
            const entreePos  = { x: -1,   y: 0.90, z: -1.5 };
            const hallPos    = { x:  1.2, y: 0.90, z:  2   };
            const hallInPos  = { x: -1.5, y: 0.90, z: -1.5 };
            const inHallPos  = { x:  1.2, y: 0.90, z:  2   };
            const inNextPos  = { x:  1.3, y: 0.90, z: -1   };

            const in2BackPos = { x:  1,   y: 0.90, z:  1   };
            const in2NextPos = { x: -1.4, y: 0.90, z:  1   };

            const in3BackPos = { x:  0.80, y: 0.90, z:  1   };
            const in3NextPos = { x:  0.80, y: 0.90, z: -0.80 };

            const in4BackPos = { x:  2,    y: 0.90, z:  1   };
            const in4NextPos = { x: -0.5,  y: 0.90, z:  2   };

            const in5BackPos = { x:  0,    y: 0.90, z:  1.3 };
            const in5NextPos = { x: -0.80, y: 0.90, z: -1   };

            const in6BackPos = { x: -2,    y: 0.90, z:  1   };
            const in6NextPos = { x:  2,    y: 0.90, z: -1   };

            // ✅ TES POSITIONS (pano-interieur-7 -> retour)
            const in7BackPos = { x: -2,    y: 0.90, z:  1   };

            const in7NextPos = { x:  2,    y: 0.90, z: -1.7   };

            const in8BackPos = { x: -2, y: 0.90, z: 1 };

            const in8NextPos = { x: -1.2, y: 0.90, z: -1.8 };

            const in9BackPos = { x: -2.5, y: 0.90, z: 1 };

            const in9NextPos = { x: 1.2, y: 0.90, z: -1 };

            const in10BackPos = { x: -2, y: 0.90, z: 1 };

            // ===============================
// RESET (position hover bounce)
// ===============================
const resetIn10Pos = { x: 0, y: 0.90, z: -1 };





            // ===============================
            // ✅ Rend une flèche réellement active (visible + cliquable)
            // ===============================
            function setActiveArrow(el, isActive) {
              el.setAttribute("visible", isActive ? "true" : "false");
              if (isActive) el.classList.add("clickable");
              else el.classList.remove("clickable");
            }

            function hideAllArrows() {
              setActiveArrow(arrowEntree, false);
              setActiveArrow(arrowHall, false);
              setActiveArrow(arrowHallIn, false);
              setActiveArrow(arrowInHall, false);
              setActiveArrow(arrowInNext, false);
              setActiveArrow(arrowIn2Back, false);
              setActiveArrow(arrowIn2Next, false);
              setActiveArrow(arrowIn3Back, false);
              setActiveArrow(arrowIn3Next, false);
              setActiveArrow(arrowIn4Back, false);
              setActiveArrow(arrowIn4Next, false);
              setActiveArrow(arrowIn5Back, false);
              setActiveArrow(arrowIn5Next, false);
              setActiveArrow(arrowIn6Back, false);
              setActiveArrow(arrowIn6Next, false);
              setActiveArrow(arrowIn7Back, false);
              setActiveArrow(arrowIn7Next, false);
              setActiveArrow(arrowIn8Back, false);
              setActiveArrow(arrowIn8Next, false);
              setActiveArrow(arrowIn9Back, false);
              setActiveArrow(arrowIn9Next, false);
              setActiveArrow(arrowIn10Back, false);
              // ===============================
// hideAllArrows()
// ===============================
setActiveArrow(resetIn10, false);


            }

            // La flèche d'entrée est cliquable dès le départ (class="clickable" dans visite3d.html).
            // Avant, elle ne le devenait qu'à l'événement « load », qui attend les 14 images (environ 19 Mo) :
            // en ligne, un clic ne faisait rien pendant de longues secondes.

            // ===============================
            // ===== Helper hover bounce =====
            // ===============================
            function addHoverBounce(el, basePos) {
              el.addEventListener("mouseenter", () => {
                // si pas active, on ignore
                if (!el.classList.contains("clickable")) return;

                el.setAttribute("animation", {
                  property: "position",
                  from: `${basePos.x} ${basePos.y} ${basePos.z}`,
                  to: `${basePos.x} 0.70 ${basePos.z}`,
                  dir: "alternate",
                  dur: 900,
                  loop: true,
                  easing: "easeInOutSine"
                });
              });

              el.addEventListener("mouseleave", () => {
                el.removeAttribute("animation");
                el.setAttribute("position", `${basePos.x} ${basePos.y} ${basePos.z}`);
              });
            }

            addHoverBounce(arrowEntree, entreePos);
            addHoverBounce(arrowHall, hallPos);
            addHoverBounce(arrowHallIn, hallInPos);
            addHoverBounce(arrowInHall, inHallPos);
            addHoverBounce(arrowInNext, inNextPos);
            addHoverBounce(arrowIn2Back, in2BackPos);
            addHoverBounce(arrowIn2Next, in2NextPos);
            addHoverBounce(arrowIn3Back, in3BackPos);
            addHoverBounce(arrowIn3Next, in3NextPos);
            addHoverBounce(arrowIn4Back, in4BackPos);
            addHoverBounce(arrowIn4Next, in4NextPos);
            addHoverBounce(arrowIn5Back, in5BackPos);
            addHoverBounce(arrowIn5Next, in5NextPos);
            addHoverBounce(arrowIn6Back, in6BackPos);
            addHoverBounce(arrowIn6Next, in6NextPos);
            addHoverBounce(arrowIn7Back, in7BackPos);
            addHoverBounce(arrowIn7Next, in7NextPos);
            addHoverBounce(arrowIn8Back, in8BackPos);
            addHoverBounce(arrowIn8Next, in8NextPos);
            addHoverBounce(arrowIn9Back, in9BackPos);
            addHoverBounce(arrowIn9Next, in9NextPos);
            addHoverBounce(arrowIn10Back, in10BackPos);
            // ===============================
// RESET (hover bounce)
// ===============================
addHoverBounce(resetIn10, resetIn10Pos);



            // ===============================
            // ===== Fonction transition (zoom) =====
            // ===============================
            function transitionTo(panoId, afterChange) {
              // Zoom-in
              cam.setAttribute("animation__zoomIn", {
                property: "camera.fov",
                from: 80,
                to: 50,
                dur: 260,
                easing: "easeInQuad"
              });

              // Change panorama au milieu
              setTimeout(() => {
                sky.setAttribute("src", panoId);
                if (typeof afterChange === "function") afterChange();
              }, 180);

              // Zoom-out
              setTimeout(() => {
                cam.setAttribute("animation__zoomOut", {
                  property: "camera.fov",
                  from: 50,
                  to: 80,
                  dur: 320,
                  easing: "easeOutQuad"
                });
              }, 240);

              // Cleanup
              setTimeout(() => {
                cam.removeAttribute("animation__zoomIn");
                cam.removeAttribute("animation__zoomOut");
              }, 700);
            }

            // ===============================
            // Click Entrée -> Hall
            // ===============================
            arrowEntree.addEventListener("click", () => {
              if (!arrowEntree.classList.contains("clickable")) return;
              hideAllArrows();
              transitionTo("#pano-hall", () => {
                setActiveArrow(arrowHall, true);
                setActiveArrow(arrowHallIn, true);
              });
            });

            // ===============================
            // Click Hall -> Entrée
            // ===============================
            arrowHall.addEventListener("click", () => {
              if (!arrowHall.classList.contains("clickable")) return;
              hideAllArrows();
              transitionTo("#pano-entree", () => setActiveArrow(arrowEntree, true));
            });

            // ===============================
            // Click Hall -> Intérieur
            // ===============================
            arrowHallIn.addEventListener("click", () => {
              if (!arrowHallIn.classList.contains("clickable")) return;
              hideAllArrows();
              transitionTo("#pano-interieur", () => {
                setActiveArrow(arrowInHall, true);
                setActiveArrow(arrowInNext, true);
              });
            });

            // ===============================
            // Click Intérieur -> Hall
            // ===============================
            arrowInHall.addEventListener("click", () => {
              if (!arrowInHall.classList.contains("clickable")) return;
              hideAllArrows();
              transitionTo("#pano-hall", () => {
                setActiveArrow(arrowHall, true);
                setActiveArrow(arrowHallIn, true);
              });
            });

            // ===============================
            // Click Intérieur -> Pano 4
            // ===============================
            arrowInNext.addEventListener("click", () => {
              if (!arrowInNext.classList.contains("clickable")) return;
              hideAllArrows();
              transitionTo("#pano-interieur-2", () => {
                setActiveArrow(arrowIn2Back, true);
                setActiveArrow(arrowIn2Next, true);
              });
            });

            // ===============================
            // Click Pano 4 -> Intérieur
            // ===============================
            arrowIn2Back.addEventListener("click", () => {
              if (!arrowIn2Back.classList.contains("clickable")) return;
              hideAllArrows();
              transitionTo("#pano-interieur", () => {
                setActiveArrow(arrowInHall, true);
                setActiveArrow(arrowInNext, true);
              });
            });

            // ===============================
            // Click Pano 4 -> Pano 5
            // ===============================
            arrowIn2Next.addEventListener("click", () => {
              if (!arrowIn2Next.classList.contains("clickable")) return;
              hideAllArrows();
              transitionTo("#pano-interieur-3", () => {
                setActiveArrow(arrowIn3Back, true);
                setActiveArrow(arrowIn3Next, true);
              });
            });

            // ===============================
            // Click Pano 5 -> Pano 4
            // ===============================
            arrowIn3Back.addEventListener("click", () => {
              if (!arrowIn3Back.classList.contains("clickable")) return;
              hideAllArrows();
              transitionTo("#pano-interieur-2", () => {
                setActiveArrow(arrowIn2Back, true);
                setActiveArrow(arrowIn2Next, true);
              });
            });

            // ===============================
            // Click Pano 5 -> Pano 6
            // ===============================
            arrowIn3Next.addEventListener("click", () => {
              if (!arrowIn3Next.classList.contains("clickable")) return;
              hideAllArrows();
              transitionTo("#pano-interieur-4", () => {
                setActiveArrow(arrowIn4Back, true);
                setActiveArrow(arrowIn4Next, true);
              });
            });

            // ===============================
            // Click Pano 6 -> Pano 5 (Retour)
            // ===============================
            arrowIn4Back.addEventListener("click", () => {
              if (!arrowIn4Back.classList.contains("clickable")) return;
              hideAllArrows();
              transitionTo("#pano-interieur-3", () => {
                setActiveArrow(arrowIn3Back, true);
                setActiveArrow(arrowIn3Next, true);
              });
            });

            // ===============================
            // Click Pano 6 -> Pano 7
            // ===============================
            arrowIn4Next.addEventListener("click", () => {
              if (!arrowIn4Next.classList.contains("clickable")) return;
              hideAllArrows();
              transitionTo("#pano-interieur-5", () => {
                setActiveArrow(arrowIn5Back, true);
                setActiveArrow(arrowIn5Next, true);
              });
            });

            // ===============================
            // Click Pano 7 -> Pano 6 (Retour)
            // ===============================
            arrowIn5Back.addEventListener("click", () => {
              if (!arrowIn5Back.classList.contains("clickable")) return;
              hideAllArrows();
              transitionTo("#pano-interieur-4", () => {
                setActiveArrow(arrowIn4Back, true);
                setActiveArrow(arrowIn4Next, true);
              });
            });

            // ===============================
            // Click Pano 7 -> Pano 8
            // ===============================
            arrowIn5Next.addEventListener("click", () => {
              if (!arrowIn5Next.classList.contains("clickable")) return;
              hideAllArrows();
              transitionTo("#pano-interieur-6", () => {
                setActiveArrow(arrowIn6Back, true);
                setActiveArrow(arrowIn6Next, true);
              });
            });

            // ===============================
            // Click Pano 8 -> Pano 7 (Retour)
            // ===============================
            arrowIn6Back.addEventListener("click", () => {
              if (!arrowIn6Back.classList.contains("clickable")) return;
              hideAllArrows();
              transitionTo("#pano-interieur-5", () => {
                setActiveArrow(arrowIn5Back, true);
                setActiveArrow(arrowIn5Next, true);
              });
            });

            // ===============================
            // Click Pano 8 -> Pano 9
            // ===============================
            arrowIn6Next.addEventListener("click", () => {
              if (!arrowIn6Next.classList.contains("clickable")) return;
              hideAllArrows();
              transitionTo("#pano-interieur-7", () => {
                setActiveArrow(arrowIn7Back, true);
                setActiveArrow(arrowIn7Next, true); // ✅ FLÈCHE 17 visible sur pano 9
              });
            });

            // ===============================
            // Click Pano 9 -> Pano 8 (Retour)
            // ===============================
            arrowIn7Back.addEventListener("click", () => {
              if (!arrowIn7Back.classList.contains("clickable")) return;
              hideAllArrows();
              transitionTo("#pano-interieur-6", () => {
                setActiveArrow(arrowIn6Back, true);
                setActiveArrow(arrowIn6Next, true);
              });
            });

           // Click Pano 9 -> Pano 10
           arrowIn7Next.addEventListener("click", () => {
           if (!arrowIn7Next.classList.contains("clickable")) return;
            hideAllArrows();
            transitionTo("#pano-interieur-8", () => {
            setActiveArrow(arrowIn8Back, true); // ✅ flèche retour visible
            setActiveArrow(arrowIn8Next, true); // ✅ nouvelle flèche
               });
             });

             // Click Pano 10 -> Pano 9 (Retour)
           arrowIn8Back.addEventListener("click", () => {
          if (!arrowIn8Back.classList.contains("clickable")) return;
            hideAllArrows();
            transitionTo("#pano-interieur-7", () => {
            setActiveArrow(arrowIn7Back, true);
            setActiveArrow(arrowIn7Next, true);
               });
            });

            // Click Pano 10 -> Pano 11
           arrowIn8Next.addEventListener("click", () => {
  if (!arrowIn8Next.classList.contains("clickable")) return;
  hideAllArrows();
  transitionTo("#pano-interieur-9", () => {
    setActiveArrow(arrowIn9Back, true); // ✅ flèche retour
    setActiveArrow(arrowIn9Next, true); // ✅ flèche vers pano 12
  });
});

// Click Pano 11 -> Pano 10 (Retour)
arrowIn9Back.addEventListener("click", () => {
  if (!arrowIn9Back.classList.contains("clickable")) return;
  hideAllArrows();
  transitionTo("#pano-interieur-8", () => {
    setActiveArrow(arrowIn8Back, true);
    setActiveArrow(arrowIn8Next, true);
  });
});

// Click Pano 11 -> Pano 12
arrowIn9Next.addEventListener("click", () => {
  if (!arrowIn9Next.classList.contains("clickable")) return;
  hideAllArrows();

  transitionTo("#pano-interieur-10", () => {
    setActiveArrow(arrowIn10Back, true); // ✅ flèche retour
    setActiveArrow(resetIn10, true);     // ✅ reset visible sur la nouvelle image
  });
});


// Click Pano 12 -> Pano 11 (Retour)
arrowIn10Back.addEventListener("click", () => {
  if (!arrowIn10Back.classList.contains("clickable")) return;
  hideAllArrows();
  transitionTo("#pano-interieur-9", () => {
    setActiveArrow(arrowIn9Back, true);
    setActiveArrow(arrowIn9Next, true);
  });
});

// ===============================
// Click RESET -> retour tout début
// ===============================
resetIn10.addEventListener("click", () => {
  if (!resetIn10.classList.contains("clickable")) return;
  hideAllArrows();
  transitionTo("#pano-entree", () => {
    setActiveArrow(arrowEntree, true); //
  });
});
