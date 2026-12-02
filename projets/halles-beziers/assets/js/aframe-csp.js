// ======================================================
// COMPATIBILITÉ CSP POUR A-FRAME 1.5.0 (à charger juste AVANT A-Frame)
// ======================================================
// Certains hébergeurs (Content-Security-Policy sans 'unsafe-eval') interdisent new Function.
// A-Frame 1.5.0 s'en sert au chargement (module layout-bmfont-text : accesseurs width, height...)
// et plante alors entièrement : la visite reste vide.
// Ce relais fournit ces accesseurs sans évaluer de code. Il ne s'active QUE si new Function est
// interdit, et il est retiré dès qu'A-Frame est chargé (voir visite3d.js).
(function () {
  try {
    new Function("return 1");
    return; // new Function autorisé : rien à faire
  } catch (e) {
    // interdit : on installe le relais
  }

  var Origine = window.Function;

  function Relais() {
    var corps = String(arguments.length ? arguments[arguments.length - 1] : "");

    // « return function width() { return this._width } » -> accesseur équivalent
    var m = corps.match(/^\s*return function (\w+)\(\) \{\s*return this\._(\w+)\s*\}\s*$/);
    if (m) {
      var cle = "_" + m[2];
      return function () {
        return function () { return this[cle]; };
      };
    }

    // « return this » (détection de l'objet global)
    if (/^\s*return this;?\s*$/.test(corps)) {
      return function () { return window; };
    }

    // Tout autre cas : comportement normal (donc erreur, comme sans relais)
    return Origine.apply(this, arguments);
  }

  Relais.prototype = Origine.prototype;
  window.Function = Relais;

  window.__restaurerFunction = function () {
    window.Function = Origine;
    delete window.__restaurerFunction;
  };
})();
