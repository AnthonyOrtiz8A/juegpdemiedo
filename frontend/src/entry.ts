const portrait = matchMedia("(pointer: coarse) and (orientation: portrait)");
const rotate = document.querySelector<HTMLDialogElement>("#rotate-phone")!;
function checkOrientation() {
  if (portrait.matches && !rotate.open) rotate.showModal();
  else if (!portrait.matches && rotate.open) rotate.close();
}
rotate.addEventListener("cancel", event => event.preventDefault());
portrait.addEventListener("change", checkOrientation);
checkOrientation();
// También bloquea los controles globales, incluido el toque del forcejeo.
for (const type of ["pointerdown", "keydown", "click"]) {
  window.addEventListener(type, event => {
    if (rotate.open) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);
}

if (new URLSearchParams(location.search).get("simulacion")==="4") {
  void import("./simulation");
} else {
  void import("./main");
}
