---
name: Pasillo Ciego
description: Horror cooperativo en un hospital carbonizado, guiado por luz, sonido y señales de emergencia.
colors:
  soot-black: "#090b0a"
  charred-metal: "#111412"
  corridor-stone: "#252a26"
  ash: "#e2e4dd"
  muted-ash: "#9da49b"
  dim-ash: "#697169"
  silver: "#aeb8b0"
  ember: "#e17a43"
  ember-bright: "#f09a61"
  alert-rust: "#b94d35"
  olive-status: "#90b17f"
typography:
  display:
    fontFamily: "Archivo Narrow, Impact, sans-serif"
    fontSize: "clamp(48px, 6.2vw, 82px)"
    fontWeight: 700
    lineHeight: 0.79
  headline:
    fontFamily: "Archivo Narrow, Impact, sans-serif"
    fontSize: "42px"
    fontWeight: 700
    lineHeight: 0.95
  body:
    fontFamily: "IBM Plex Mono, monospace"
    fontSize: "11px"
    fontWeight: 400
    lineHeight: 1.75
  label:
    fontFamily: "IBM Plex Mono, monospace"
    fontSize: "8px"
    fontWeight: 400
    letterSpacing: "0.1em"
rounded:
  square: "0px"
  circular: "50%"
components:
  button-primary:
    backgroundColor: "{colors.ember}"
    textColor: "#171612"
    typography: "{typography.display}"
    rounded: "{rounded.square}"
    padding: "0 16px"
    height: "44px"
  button-secondary:
    backgroundColor: "transparent"
    textColor: "{colors.ash}"
    typography: "{typography.display}"
    rounded: "{rounded.square}"
    padding: "0 16px"
    height: "44px"
  input-room:
    backgroundColor: "rgba(6, 8, 7, 0.7)"
    textColor: "{colors.ash}"
    typography: "{typography.body}"
    rounded: "{rounded.square}"
    padding: "0 12px"
    height: "42px"
---

# Design System: Pasillo Ciego

## Overview

**Creative North Star: "El pasillo carbonizado"**

Pasillo Ciego trata el hospital como un lugar jugable, no como un cartel de terror. La vista 3D ocupa toda la pantalla y la interfaz se posa sobre ella como instrumental de emergencia: compacta, direccional y subordinada a la lectura del entorno. Luz, sonido y presencia del monstruo son señales de juego, no adornos.

La escena combina superficies negras y cerámicas apagadas con reflejos metálicos fríos y pequeños focos de brasa. La misma lógica pasa al HUD: texto condensado y monoespaciado, líneas finas, paneles translúcidos y el naranja reservado para acciones urgentes, peligro y orientación. El escenario y sus texturas se construyen proceduralmente con Three.js y canvas; no hay imágenes raster de producción.

**Key Characteristics:**
- Escenario 3D oscuro a pantalla completa con capas de interfaz discretas.
- Contraste frío de ceniza y plata contra señales cálidas de brasa.
- Tipografía técnica y compacta para lectura rápida durante la partida.

## Colors

La paleta se apoya en carbón verdoso, ceniza y plata gastada; el naranja de brasa concentra la atención y el óxido marca estados de alerta.

### Primary
- **Brasa** (`#e17a43`): acción primaria, elementos interactivos y acentos de peligro en el mundo.
- **Brasa viva** (`#f09a61`): énfasis activo, foco visible y texto de estado destacado.

### Secondary
- **Óxido de alerta** (`#b94d35`): desconexión y señales de amenaza más severas.
- **Verde de estado** (`#90b17f`): conexión y confirmaciones tranquilas; es un indicador secundario, no un acento de marca.

### Neutral
- **Carbón de fondo** (`#090b0a`): fondo de la aplicación y base visual de la escena.
- **Metal carbonizado** (`#111412`): material oscuro de objetos y superficies de la escena.
- **Piedra de pasillo** (`#252a26`): muros y objetos metálicos oscuros del escenario.
- **Ceniza** (`#e2e4dd`): texto principal y controles de alto contraste.
- **Ceniza media** (`#9da49b`): etiquetas y texto secundario.
- **Ceniza tenue** (`#697169`): índices y metadatos de baja prioridad.
- **Plata** (`#aeb8b0`): contornos, iconos y reflejos fríos.

### Named Rules
**La regla de la brasa.** Reserva los tonos cálidos para acciones, amenaza y estados que requieren atención; la información ordinaria permanece en la escala fría de ceniza.

## Typography

**Display Font:** Archivo Narrow (con Impact y sans-serif como fallback)
**Body Font:** IBM Plex Mono (con monospace como fallback)
**Label/Mono Font:** IBM Plex Mono

**Character:** El display condensado da carácter de señalética industrial a titulares y botones. La monoespaciada mantiene controles, etiquetas y datos de partida sobrios y escaneables.

### Hierarchy
- **Display** (700, `clamp(48px, 6.2vw, 82px)`, line-height 0.79): titular de entrada; en móvil se reduce con reglas específicas.
- **Headline** (700, 42px, line-height 0.95): código de sala y encabezados breves.
- **Title** (700, 15px, line-height normal): texto de botones de acción.
- **Body** (400, 11px, line-height 1.75): descripción y texto auxiliar de entrada.
- **Label** (400, 7–9px, tracking de 0.06–0.14em, mayúsculas): estado de conexión, controles, inventario y orientación del HUD.

### Named Rules
**La regla de lectura periférica.** Mantén datos de juego breves y compactos; no lleves el display condensado a párrafos ni uses las etiquetas como sustituto de texto explicativo necesario.

## Layout

La experiencia es un lienzo de viewport completo (`100dvh`) con canvas de fondo y una capa de interfaz superpuesta. En escritorio, la entrada se ancla a la izquierda y el vestíbulo a la derecha; el HUD distribuye estado, radar, inventario y acciones alrededor del centro para conservar visible la vista en primera persona. Los controles usan áreas geométricas estables y el centro queda libre de paneles persistentes.

En anchos de hasta 820px, la entrada pasa a la parte inferior, el vestíbulo se apila sobre ella, y el inventario y acciones cambian a raíles verticales cerca de los controles táctiles. Se respetan las áreas seguras del dispositivo. En pantallas móviles bajas hay una composición específica para evitar que entrada y sala excedan la altura disponible. El ritmo es compacto: separaciones habituales de 7–16px en controles y etiquetas, con mayor aire solo alrededor del panel de entrada.

## Elevation & Depth

La profundidad es híbrida: la escena depende de niebla, iluminación direccional y materiales metálicos; la interfaz separa niveles con fondos negros translúcidos, bordes y una sombra amplia bajo el panel de entrada. Los brillos se reservan a los indicadores de estado. No conviertas cada panel en una tarjeta elevada ni añadas sombras decorativas generalizadas.

### Shadow Vocabulary
- **Panel de entrada** (`0 18px 55px rgba(0, 0, 0, .38)`): separa el formulario del escenario visible detrás.
- **Indicador de estado** (`0 0 10px rgba(144, 177, 127, .45)`; alerta: `0 0 10px rgba(185, 77, 53, .42)`): halo pequeño para el punto de conexión.
- **Legibilidad del objetivo** (`0 1px 5px #000`): sombra de texto discreta sobre la escena.

## Shapes

Predominan rectángulos de esquinas cuadradas, trazos de un píxel y reglas horizontales; botones y campos tienen radio cero. La excepción funcional es la forma circular del radar y los joysticks táctiles. Los paneles se definen por transparencias y bordes, no por contornos redondeados. En la escena, geometría de hospital simple y angular contrasta con las formas orgánicas del monstruo y pickups.

## Components

### Buttons
- **Shape:** recto, sin radio (`0px`), con borde fino.
- **Primary:** fondo brasa y texto carbón; padding horizontal de 16px y altura mínima de 44px (40px en móvil).
- **Hover / Focus:** hover aclara a brasa viva; `:focus-visible` usa contorno de 2px y offset de 3px.
- **Secondary:** transparente, borde ceniza y texto claro; el hover lleva borde y texto a brasa viva.
- **Icon controls:** botones cuadrados de 36–48px en escritorio y 44–56px en móvil; los estados activo y seleccionado se marcan con borde/fondo cálidos.

### Cards / Containers
- **Corner Style:** cuadrado, sin radio.
- **Background:** carbón translúcido, con opacidad distinta entre panel de entrada y vestíbulo.
- **Shadow Strategy:** solo el panel de entrada recibe sombra amplia; el vestíbulo usa bordes superior e inferior.
- **Border:** reglas finas gris verdosas, a menudo solo en los bordes superior e inferior.
- **Internal Padding:** 20–25px en escritorio para la entrada y 11–21px en móvil/vestíbulo según densidad.

### Inputs / Fields
- **Style:** fondo carbón translúcido, borde de 1px, radio cero, texto ceniza; altura de 42px en escritorio y 39px en móvil.
- **Focus:** contorno visible de 2px en brasa viva, separado 3px.
- **Disabled:** botones de acción reducen contraste y muestran cursor no permitido.

### Navigation
La barra superior es una franja baja con fondo oscuro translúcido, divisor inferior, marca condensada a la izquierda y conexión/acciones a la derecha. A 820px y menos reduce altura y padding conservando el acceso a pantalla completa.

### Survival HUD
El HUD rodea la vista: sello de rol y objetivo arriba a la izquierda, aro de sonido alrededor de la mira, inventario abajo a la izquierda y acciones en la esquina inferior derecha. En móvil se reorganiza alrededor de joystick y botones táctiles; reserva el centro para apuntar y observar. Los avisos temporales aparecen centrados con una única regla inferior de brasa.

## Do's and Don'ts

### Do:
- **Do** mantener el escenario de viewport completo como primer plano de la experiencia.
- **Do** usar la ceniza para lectura ordinaria y reservar la brasa para acciones, peligro y foco.
- **Do** conservar paneles compactos, translúcidos y de bordes rectos.
- **Do** reorganizar el HUD para controles táctiles y respetar `safe-area-inset`.
- **Do** usar Archivo Narrow para display y IBM Plex Mono para interfaz y datos.

### Don't:
- **Don't** oscurecer o cubrir el centro de la vista con paneles persistentes.
- **Don't** convertir todos los estados en acentos cálidos; conexión y confirmación usan verde apagado.
- **Don't** aplicar radios redondeados a botones, campos o paneles; las formas circulares quedan para joystick y radar.
- **Don't** introducir una estética de tarjetas claras o sombras elevadas en toda la interfaz.

### Proximidad en partida

El arco y el icono de pasos se sitúan alrededor de la mira. Para los supervivientes, verde (#77ed9c) señala distancia, amarillo (#ffdc54) proximidad y rojo (#ff534a) peligro inmediato. Para el celador, el ámbar (#ffb96c) señala un ruido reciente. El aro desaparece cuando no hay señal.
