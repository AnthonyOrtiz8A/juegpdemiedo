import {initOptions} from "./preferences";
import "@fontsource/archivo-narrow/700.css";
import "@fontsource/ibm-plex-mono/400.css";
import "./style.css";
import { initControls, showToast, updateJoinButton } from "./hud";
import { $, app, canvas, drawIcons, isTouch, shell } from "./dom";
import { initInput, resetInput } from "./input";
import { APP_MARKUP } from "./markup";
import { bindNetwork } from "./network";
import { setScene } from "./runtime";
import { HospitalScene } from "./scene";
import { state } from "./state";
import { initPack } from "./pack";
import { initBook } from "./book";
import { initShift } from "./shift";
import { initDuel } from "./duel";
import * as game from "./game";

// Composición de la aplicación: se crean los singletons, se monta la interfaz
// y se conectan los módulos entre sí sin dependencias circulares.
const scene = new HospitalScene(canvas);
setScene(scene);
app.innerHTML = APP_MARKUP;
initControls();
initDuel();
initOptions();
initShift();
initBook();
initPack(game.selectItem,game.joinRoom);
drawIcons();
shell.classList.toggle("touch-device", isTouch);
if (isTouch) matchMedia("(orientation: portrait)").addEventListener("change", resetInput);

bindNetwork({
  onRoomUpdate: game.renderRoom,
  onDisconnectReset: game.resetToSetup,
  resetInput,
  onSoundCue: (cue) => game.showSound(cue.yaw, cue.distance, cue.kind),
  onSoundCreak: game.handleCreak,
  onGameEnd: game.handleGameEnd,
});

initInput({
  selectItem: game.selectItem,
  useItem: game.useItem,
  toggleTablet: game.toggleTablet,
  closeTablet: game.closeTablet,
  interact: game.interact,
  aimTouch: game.aimTouch,
  signal: game.signalTeam,
  healSelf: game.healSelf,
  giveMedkit: game.giveMedkit,
  vault: game.vault,
  scare: game.scare,
  monsterDash: game.monsterDash,
  monsterJam: game.monsterJam,
  setPaused: game.setPaused,
});

const modes=document.querySelectorAll<HTMLButtonElement>(".mode-choice button");
const originalCopy=$(".entry-copy").textContent;
modes.forEach(button=>button.onclick=()=>{
  modes.forEach(mode=>mode.setAttribute("aria-pressed",String(mode===button)));
  $(".entry-copy").textContent=button.dataset.mode==="extended"
    ? "Explora Psiquiatría, la azotea y Contención. Escapa por Urgencias, en helicóptero o por los túneles."
    : originalCopy;
});
$("#create-room").addEventListener("click", () => game.createRoom());
$("#solo").addEventListener("click", () => game.createRoom(true));
$("#back-menu").addEventListener("click", () => $("#leave-button").click());
$("#replay").addEventListener("click", () => {
  if (!state.room?.practice) return;
  game.returnToLobby();
  game.startGame();
});
const nickname = $<HTMLInputElement>("#player-name");
const difficulty = $<HTMLSelectElement>("#difficulty");
try {
  nickname.value = localStorage.getItem("pasillo.name") || "";
  const saved = localStorage.getItem("pasillo.difficulty");
  if (saved && Array.from(difficulty.options).some(o=>o.value===saved)) difficulty.value = saved;
} catch {}
for (const field of [nickname,difficulty]) field.onchange = () => {
  try { localStorage.setItem(field===nickname ? "pasillo.name" : "pasillo.difficulty",field.value); } catch {}
};
$("#join-room").addEventListener("click", game.joinRoom);
$("#start-game").addEventListener("click", game.startGame);
$("#return-lobby").addEventListener("click", game.returnToLobby);
$("#copy-code").addEventListener("click", () => void game.copyRoomCode());

const codeInput = $<HTMLInputElement>("#room-code");
codeInput.onkeydown = event => { if (event.key==="Enter" && !event.repeat) $("#join-room").click(); };
codeInput.addEventListener("input", () => {
  codeInput.value = codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, "");
  updateJoinButton();
});

type FullscreenDocument = Document & { webkitFullscreenElement?: Element; webkitExitFullscreen?: () => Promise<void> };
type FullscreenElement = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> };

$("#fullscreen").addEventListener("click", async () => {
  const doc = document as FullscreenDocument;
  const root = document.documentElement as FullscreenElement;
  try {
    if (doc.fullscreenElement || doc.webkitFullscreenElement) {
      if (doc.exitFullscreen) await doc.exitFullscreen();
      else if (doc.webkitExitFullscreen) await doc.webkitExitFullscreen();
      return;
    }
    if (root.requestFullscreen) await root.requestFullscreen();
    else if (root.webkitRequestFullscreen) await root.webkitRequestFullscreen();
    else {
      showToast("Este navegador no permite pantalla completa. En iPhone usa Compartir > Añadir a pantalla de inicio.", 4500);
      return;
    }
    const orientation = screen.orientation as ScreenOrientation & { lock?: (value: string) => Promise<void> };
    if (isTouch && orientation.lock) await orientation.lock("landscape").catch(() => undefined);
  } catch {
    showToast("El navegador no permitió activar pantalla completa.");
  }
});

window.addEventListener("resize", () => scene.resize());
document.addEventListener("fullscreenchange", () => scene.resize());
window.addEventListener("orientationchange", () => window.setTimeout(() => scene.resize(), 250));

type WakeNavigator = Navigator & { wakeLock?: { request: (type: "screen") => Promise<unknown> } };
document.addEventListener("visibilitychange", () => {
  if (document.hidden && state.room?.practice && state.phase==="playing") game.setPaused(true);
  if (document.visibilityState === "visible" && state.room?.phase === "playing") void (navigator as WakeNavigator).wakeLock?.request("screen").catch(() => undefined);
});

game.startLoop();
