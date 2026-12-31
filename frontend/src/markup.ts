import { items, itemOrder } from "./inventory";
import { SECURITY_CAMERAS, PRACTICE_LEVELS } from "../../shared/map";

// Marcado de la interfaz. Se mantiene como cadena para conservar exactamente
// el mismo DOM, textos y clases que antes se inyectaban desde main.ts.
export const APP_MARKUP = `
  <header class="top-rail">
    <a class="wordmark" href="#" aria-label="Pasillo Ciego, inicio"><span class="mark">PC</span><span>PASILLO<br />CIEGO</span></a>
    <div class="connection"><i class="status-dot"></i><span id="connection-label">CONECTANDO</span></div>
    <div class="top-actions">
      <span class="room-chip" id="room-chip" hidden><span>SALA</span><b id="room-chip-code">-----</b></span>
      <button class="icon-button" id="customize" type="button" title="Ajustes y personaje" aria-label="Ajustes y personaje"><i data-lucide="settings"></i></button>
      <button class="icon-button" id="fullscreen" type="button" aria-label="Activar pantalla completa" title="Pantalla completa"><i data-lucide="maximize"></i></button>
    </div>
  </header>

  <dialog id="options" aria-labelledby="options-title">
    <form method="dialog">
      <header><h2 id="options-title">AJUSTES</h2><button class="icon-button" aria-label="Cerrar ajustes"><i data-lucide="x"></i></button></header>
      <label>Resolución 3D<select id="graphics"><option value="0">Automática</option><option value="0.55">Baja</option><option value="0.76">Media</option><option value="1">Alta</option></select></label>
      <label>Sensibilidad <output id="sens-value"></output><input id="sensitivity" type="range" min="30" max="220" step="5"></label>
      <label>Volumen <output id="vol-value"></output><input id="volume" type="range" min="0" max="100"></label>
      <label>Parpadeos ambientales<input id="flashes" type="checkbox"></label>
      <label>Mostrar FPS y ping<input id="show-metrics" type="checkbox"></label>
      <details id="pad-guide">
        <summary>Mandos · PS4, PS5 y Xbox</summary>
        <p>Conecta el mando y pulsa un botón. Los botones se indican en orden PlayStation / Xbox.</p>
        <p><b>Menús</b> · Cruceta para navegar y ajustar valores. ✕ / A acepta o abre el teclado. ○ / B vuelve. Options / Menu pausa.</p>
        <p><b>En partida</b> · Stick izquierdo para caminar y derecho para mirar. □ / X interactúa. ✕ / A salta, estabiliza o forcejea. Share, Create / View abre el diario.</p>
        <p><b>Superviviente</b> · Mantén L2 / LT para correr o ○ / B para agacharte. △ / Y linterna. L1 y R1 / LB y RB cambian de objeto, R2 / RT lo usa. L3 señala y R3 abre la tableta. Cambia de cámara con los botones superiores y usa ✕ / A para el zoom.</p>
        <p>↑ Mochila · ↓ Dar botiquín · ← Hablar · → Cerrar puerta o aguantar la respiración al esconderte.</p>
        <p><b>Monstruo</b> · R2 / RT ataca. L2 / LT impulso. ○ / B apaga las luces. △ / Y rastrea. ↑ Furia · ↓ Sabotaje · ← Silencio · → Señuelo.</p>
      </details>
      <fieldset><legend>Tu superviviente</legend>
        <div class="uniforms">
          ${["Verde","Azul","Óxido","Oliva","Violeta","Bata del último turno"].map((name,i)=>`<button type="button" aria-pressed="false"><i data-lucide="shirt"></i>${name}</button>`).join("")}
        </div>
      </fieldset>
      <button class="action-button action-primary full-width">LISTO</button>
    </form>
  </dialog>
  <section class="setup-screen" id="setup-screen" aria-label="Entrada a la partida">
    <div class="entry-panel">
      <h1>PASILLO<br/><em>CIEGO</em></h1>
      <p class="entry-copy">Encuentra los dos informes. Enciende el generador del sótano y escapa antes de que el celador te alcance.</p>
      <div class="mode-choice" role="group" aria-label="Modo al crear una sala">
        <button type="button" data-mode="original" aria-pressed="true">Original</button>
        <button type="button" data-mode="extended" aria-pressed="false">Con extensiones</button>
      </div>
      <label class="field-label" for="player-name">NOMBRE DE JUGADOR</label>
      <input id="player-name" maxlength="18" autocomplete="nickname" placeholder="Tu nombre" />
      <section id="room-browser" hidden><h3>SALAS DISPONIBLES</h3><div id="open-rooms"></div></section>
      <div class="room-actions">
        <div class="practice-row">
          <button class="action-button action-primary" id="solo" type="button" disabled><i data-lucide="play"></i>JUGAR SOLO</button>
          <label>DIFICULTAD<select aria-label="Dificultad de práctica" id="difficulty">
            ${Object.entries(PRACTICE_LEVELS).map(([id,level])=>`<option value="${id}" ${id==="normal"?"selected":""}>${level.label}</option>`).join("")}
          </select></label>
        </div>
        <button class="action-button action-secondary" id="create-room" type="button" disabled><i data-lucide="users"></i>CREAR SALA <small>MULTIJUGADOR</small></button>
        <div class="join-row">
          <input id="room-code" maxlength="5" autocomplete="off" placeholder="Código de sala" aria-label="Código de sala" />
          <button class="action-button action-secondary" id="join-room" type="button" disabled>ENTRAR <i data-lucide="arrow-up-right"></i></button>
        </div>
      </div>
      <button type="button" class="action-button action-secondary" id="open-archive"><i data-lucide="book-open"></i>DIARIO · OBJETOS Y LOGROS</button>
    </div>

    <aside class="lobby-panel" id="lobby-panel" hidden>
      <div class="lobby-heading"><div><span class="micro-label">SALA ABIERTA</span><h2 id="lobby-code">-----</h2></div><button class="icon-button small" id="copy-code" type="button" aria-label="Copiar código" title="Copiar código"><i data-lucide="copy"></i></button></div>
      <div id="lobby-mode"></div>
      <p class="lobby-instruction">Comparte el código para reunir al grupo.</p>
      <div class="lobby-list" id="lobby-list"></div>
      <label id="monster-choice" hidden>MONSTRUO<select id="monster-player"><option value="">Aleatorio</option></select></label>
      <label id="bot-choice" hidden>DIFICULTAD<select id="bot-level">
            ${Object.entries(PRACTICE_LEVELS).map(([id,level])=>`<option value="${id}" ${id==="normal"?"selected":""}>${level.label}</option>`).join("")}
          </select></label>
      <button class="action-button action-primary full-width" id="start-game" type="button" disabled><i data-lucide="play"></i><span>EMPEZAR PARTIDA</span></button>
      <button class="action-button action-secondary full-width" id="back-menu" type="button">SALIR DE LA SALA</button>
      <p class="waiting-note" id="waiting-note">Esperando a otra persona…</p>
    </aside>
    <p class="map-caption"><span>TURNO NOCTURNO</span><b>HOSPITAL SAN TELMO · 03:17 AM</b></p>
  </section>

  <section class="game-hud" id="game-hud" aria-label="Indicadores de partida" hidden>
    <div class="hud-top-left">
      <div class="role-stamp" id="role-stamp"><i data-lucide="users"></i><span>SOBREVIVIENTE</span></div>
      <p class="objective" id="objective"></p>
      <div id="progress-parts" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>
      <span id="parts-held" hidden></span>
      <span id="level-name"></span><span id="route-hint"></span>
      <p class="status-line" id="status-line" hidden></p>
    </div>
    <div class="hud-status">
      <div class="status-chip lives-chip"><i data-lucide="heart"></i><span>VIDAS</span><b id="lives-value">3/3</b></div>
      <div class="status-chip battery-chip"><i data-lucide="battery"></i><span>BATERÍA</span><b id="battery-value">100%</b><div class="battery-track"><i id="battery-fill"></i></div></div>
      <button class="status-button" id="pause-button" type="button" aria-label="Pausar partida" title="Pausar (Esc)"><i data-lucide="pause"></i></button>
    </div>
    <div id="trace" hidden><i>↑</i>RASTREO</div>
    <div id="team-signal" hidden><i data-lucide="arrow-up"></i><span></span></div>
    <div id="sound-radar" aria-hidden="true"><div id="bearing-arrow"><i data-lucide="footprints"></i></div></div>
    <div class="crosshair"><span></span><span></span></div>
    <div id="aed" hidden>
      <strong id="aed-label"></strong>
      <div id="aed-motion" hidden><i></i><i></i></div>
      <span id="aed-hint"></span><div id="aed-track"><i id="aed-level"></i></div>
    </div>
    <div class="interaction-prompt" id="interaction-prompt" hidden><kbd id="interaction-key">E</kbd><span id="interaction-label"></span></div>
    <p class="lock-hint" id="lock-hint" hidden>HAZ CLIC O ARRASTRA PARA MIRAR CON EL RATÓN</p>
    <div class="game-controls" id="desktop-controls"></div>
    <div id="inventory" role="group" aria-label="Objetos utilizables" hidden>
      ${itemOrder.map(id => `<button type="button" class="item-slot" id="slot-${id}" aria-pressed="false" hidden>
        <kbd></kbd><i data-lucide="${items[id].icon}"></i><span>${items[id].name}</span><b></b>
      </button>`).join("")}
      <button class="control-button" type="button" id="use-button">
        ${itemOrder.map(id => `<span class="use-icon" id="use-${id}" hidden><i data-lucide="${items[id].icon}"></i></span>`).join("")}
        <kbd>CLIC / R</kbd>
      </button>
    </div>
    <div id="energy" hidden><i data-lucide="wind"></i><progress max="100" value="100"></progress></div>
    <div class="action-controls">
      <button class="control-button" id="signal-button" type="button" title="Señalar al equipo (T)" hidden><i data-lucide="map-pin"></i></button>
      <button class="control-button" id="rage-button" title="Furia (F)" type="button" hidden><i data-lucide="flame"></i></button>
      <button class="control-button" id="give-button" type="button" aria-label="Dar un botiquín" title="Dar un botiquín (G)" hidden><i data-lucide="hand-heart"></i></button>
      <button class="control-button" id="crouch-button" type="button" aria-label="Agacharse" title="Agacharse (C)"><i data-lucide="arrow-down"></i></button>
      <button class="control-button interact-control" id="interact-button" type="button" aria-label="Interactuar" title="Interactuar (E)"><i data-lucide="hand"></i></button>
      <button class="control-button power-button" id="jam-button" type="button" aria-label="Apagón" title="Apagón (R)" hidden><i data-lucide="zap"></i></button>
      <button class="control-button power-button" id="scare-button" type="button" aria-label="Asustar a un superviviente" title="Asustar (Q)" hidden><i data-lucide="skull"></i></button>
    </div>
    <div class="mobile-controls" id="mobile-controls" hidden>
      <button type="button" id="backpack" hidden aria-label="Abrir mochila"><i data-lucide="backpack"></i></button>
      <div class="joystick" id="joystick" aria-label="Joystick de movimiento"><div class="joystick-knob" id="joystick-knob"></div></div>
      <div class="mobile-action-stack"><button class="control-button sprint-control" id="sprint-button" type="button" aria-label="Correr"><i data-lucide="footprints"></i></button><button class="control-button" id="vault-button" type="button" aria-label="Saltar obstáculo"><i data-lucide="arrow-up"></i></button></div>
      <p class="touch-hint">DESLIZA PARA MIRAR</p>
    </div>
  </section>
  <div id="activity" hidden><span></span><progress max="1"></progress></div>
  <nav id="watch" hidden aria-label="Modo espectador">
    <button id="watch-prev" aria-label="Anterior"><i data-lucide="chevrons-left"></i></button>
    <div>ESPECTADOR<strong id="watch-name"></strong></div>
    <button id="watch-next" aria-label="Siguiente"><i data-lucide="chevrons-right"></i></button>
    <button id="watch-cam">Cámaras</button>
  </nav>
  <div class="fear-flash" id="fear-flash" aria-hidden="true"><b id="fear-copy"></b></div>
  <section class="tablet-overlay" id="tablet-overlay" aria-label="Cámaras de seguridad" hidden>
    <div class="tablet-head">
      <span class="camera-live">EN VIVO</span>
      <div class="camera-title" aria-live="polite">
        <span id="tablet-floor"></span>
        <strong id="tablet-cam-label"></strong>
      </div>
      <span class="camera-power"><i data-lucide="battery"></i><b id="tablet-battery"></b></span>
      <button id="close-camera" type="button" aria-label="Cerrar cámaras" title="Cerrar (Tab)"><i data-lucide="x"></i></button>
    </div>
    <div id="signal" hidden>SIN SEÑAL <small>Repara la cámara en su ubicación</small></div>
    <div id="camera-feed" aria-label="Arrastra para orientar la cámara"></div>
    <div class="camera-tools">
      <span>Arrastra para mirar</span>
      <button id="camera-zoom" type="button" aria-label="Zoom doble" aria-pressed="false" title="Zoom (Z)"><i data-lucide="zoom-in"></i>2×</button>
    </div>
    <nav class="tablet-foot" aria-label="Canales">
      <button id="prev-camera" type="button" aria-label="Cámara anterior"><i data-lucide="chevron-left"></i></button>
      <div id="camera-list">
        ${SECURITY_CAMERAS.map((cam,i)=>`<button type="button" aria-label="Cámara ${i+1}, ${cam.label}" aria-pressed="false"><b>0${i+1}</b><span>${cam.label}</span></button>`).join("")}
      </div>
      <button id="next-camera" type="button" aria-label="Cámara siguiente"><i data-lucide="chevron-right"></i></button>
    </nav>
  </section>
  <div id="flash-blind" hidden></div>
  <div class="pause-overlay" id="pause-overlay" hidden>
    <div class="pause-panel">
      <h2 id="pause-title">PAUSA</h2>
      <p id="pause-note"></p>
      <p id="pause-tip"></p>
      <section id="test-tools" hidden>
        <label for="test-place">Viajar sin perder el progreso</label>
        <div><select id="test-place"></select><button id="test-go">Ir</button></div>
        <label for="test-route">Reiniciar con los requisitos de salida listos</label>
        <div><select id="test-route"></select><button id="test-prepare">Preparar</button></div>
        <label>Remates del celador</label>
        <div><button id="test-slam">Elevación y golpe</button><button id="test-sweep">Barrido</button></div>
        <button id="test-back">Volver al visor</button>
      </section>
      <button class="action-button action-secondary" id="pause-settings" type="button">AJUSTES Y PERSONAJE</button>
      <button class="action-button action-secondary" id="leave-button" type="button">SALIR DE LA SALA</button>
      <button class="action-button action-primary" id="resume-button" type="button">REANUDAR</button>
    </div>
  </div>
  <div class="toast" id="toast" role="status" aria-live="polite"></div>
  <div class="end-screen" id="end-screen" hidden>
    <div class="end-rule" id="end-result"></div>
    <h2 id="end-title"></h2><p id="end-copy"></p>
    <dl id="turn-report"></dl>
    <div class="end-actions">
      <button class="action-button action-primary" id="replay" type="button" hidden>REINTENTAR</button>
      <button class="action-button action-secondary" id="return-lobby" type="button">VOLVER A LA SALA</button>
    </div>
  </div>
`;
