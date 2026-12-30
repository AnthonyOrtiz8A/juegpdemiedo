# Pasillo Ciego

Juego de terror cooperativo en primera persona para navegador. El frontend está en `frontend/`, el servidor multijugador en `backend/` y el mapa y las constantes compartidas en `shared/` (única fuente de verdad para ambos lados).

## Diario y misiones

En la entrada, **Diario** muestra objetos, logros y escapes. En una partida, abre **Diario** con **J** o el botón del libro. **Objetos** muestra la colección y las instrucciones de uso. Los logros y escapes se consultan al volver al menú.

En **Con extensiones**, selecciona la ruta en el diario. A la izquierda verás el contador de la ruta, las cinco marcas del generador y una pista para el siguiente objetivo. Toca el objetivo para volver al diario. Cada jugador puede cambiar de ruta sin cerrar las demás salidas. En **Original** se sigue Urgencias.

Abre la **mochila** con **I** en PC o con el botón de la esquina inferior izquierda en móvil para ver las imágenes y cantidades de lo que llevas y los recursos compartidos. Selecciona un objeto utilizable para equiparlo.

En móvil, toca directamente un objeto, una puerta o un punto de interacción al alcance. Arrastra para mirar y mantén pulsada una válvula para girarla. El celador puede pulsar **Y** o **Rastrear** para ver durante 5 segundos la dirección del superviviente vivo más cercano al activar la habilidad, incluso si está escondido. Se recarga en 35 segundos.

### Guardar el diario en Neon

1. Ejecuta el contenido de [backend/neon.sql](backend/neon.sql) en el editor SQL de la base PostgreSQL que uses en Neon. Puedes volver a ejecutarlo sin borrar el progreso.
2. Guarda la cadena de conexión de esa misma base como **DATABASE_URL** en las variables de entorno del servidor backend. Conserva las opciones de conexión de Neon. Mantén la cadena fuera del frontend, del repositorio y de las variables públicas VITE.
3. Reinicia el backend. Para desarrollo local en PowerShell, define `$env:DATABASE_URL` en la sesión antes de iniciar `npm run dev`. El pie del diario muestra el estado de conexión.
4. Desbloquea un objeto y comprueba el registro en Neon con `SELECT entrada, desbloqueado_en FROM pasillo_diario ORDER BY desbloqueado_en DESC LIMIT 10`.

El perfil es anónimo y pertenece a ese navegador y sitio. Cambiar el nombre no cambia el perfil. Borrar los datos del sitio o cambiar de dispositivo genera otro perfil. La base guarda un identificador derivado de la clave local y una fila por descubrimiento, uso, logro o salida. El servidor concede las entradas al validar las acciones. Sin conexión a Neon se conserva el progreso en el navegador. Las entradas conseguidas sin base de datos no se importan desde el cliente al servidor. Al repetir una acción con Neon disponible, el servidor registra el desbloqueo.

## Todos contra el bot

Crea una sala en Original o Con extensiones e invita al grupo. Cuando haya al menos dos personas, el anfitrión puede elegir **Todos contra el bot** en **Monstruo** y seleccionar Exploración, Normal o Pesadilla. Todos los jugadores serán supervivientes. El menú de pausa deja la partida en marcha. Si el anfitrión sale, otro jugador asume su lugar.

## Requisitos

- Node.js 20 o posterior
- npm

## Ejecutar en VS Code

1. Abre esta carpeta en VS Code y ejecuta `npm install` si todavía no lo hiciste.
2. Ejecuta `npm run dev` desde la terminal integrada.
3. Abre la dirección de Vite que aparece en la terminal, normalmente `http://localhost:5173`.
4. Para practicar, elige la dificultad y pulsa **Jugar solo**. En **Exploración**, el celador camina más despacio y necesita acercarse para verte u oírte. En **Normal**, patrulla y sigue el último ruido. En **Pesadilla**, detecta a mayor distancia y reacciona antes.
5. Para jugar con amigos, pulsa **Crear sala** y comparte el código. Los demás jugadores pueden abrir la dirección de red que Vite muestra en la terminal en otro dispositivo de la misma red. Permite los puertos `5173` y `3001` en el firewall si Windows lo solicita.
6. Con dos o más personas, el anfitrión puede dejar **Monstruo** en **Aleatorio**, elegir **Todos contra el bot** o seleccionar un jugador antes de pulsar **Empezar partida**. La sala no tiene un cupo fijo. La capacidad práctica depende del servidor, la red y los dispositivos. La dificultad afecta al celador controlado por el juego.

## Modo desarrollador

Elige **Original** o **Con extensiones**, escribe **35699** en **Código de sala** y pulsa **Entrar**. El visor es local. No requiere nombre ni conexión al servidor de partidas. Cualquier persona con el código puede revisar el escenario, sin acceso a salas ni a sus datos.

- Cambia de piso en el selector o abre **Plano y objetos** con **M**. Toca un punto del plano para ir allí. Busca en todas las plantas por nombre o identificador y elige un resultado para enfocar el objeto o ver desde una cámara.
- Usa **WASD** o el joystick y arrastra para mirar. **Mayús** acelera. Los botones permiten variar la velocidad y la altura de la vista, encender la linterna (**F**), atravesar paredes (**N**) y abrir o cerrar accesos (**P**).
- El celador se muestra en el laboratorio sin perseguirte. Con las puertas abiertas puedes revisar el generador completo, el helicóptero y el túnel drenado. **Redistribuir objetos** vuelve a sortear las ubicaciones locales con las reglas de la partida.
- **Salir** vuelve al menú. Las posiciones y los cambios del visor se descartan.

## Modos de partida

Antes de pulsar **Crear sala** o **Jugar solo**, selecciona **Original** (predeterminado) o **Con extensiones**. En **Salas disponibles**, toca **Unirme** en la sala del anfitrión. La lista se actualiza al entrar o salir jugadores y excluye las prácticas y partidas en curso. También puedes seguir usando el código. Al entrar se aplica el modo del anfitrión. Volver al vestíbulo conserva la elección y una partida nueva vuelve a repartir los objetos y a sortear los dígitos. Las tarjetas y la tableta se encuentran sin abrir accesos restringidos. Los cajones de informes, máquinas y soportes permanecen en su sitio. Para cambiar de modo, sal de la sala y crea otra.

En **Original** se mantienen las dos tarjetas, los dos informes y la salida de Urgencias con el teclado en el generador. Las instrucciones de la sección «Cómo escapar» describen ese modo.

En **Con extensiones**, pulsa **J** o toca **Diario** para consultar las tres rutas iniciales. Los accesos y el progreso se comparten. Abrir una ruta deja disponibles las demás. Todos los supervivientes que sigan vivos deben reunirse en una misma salida.

| Ruta | Requisitos | Punto de reunión |
| --- | --- | --- |
| Urgencias | Instalar palanca, cable y tres switches en el generador del sótano. Recoger los informes y teclear el código en la salida norte. | Salida de Urgencias después de 25 s |
| Rescate aéreo | Montar las dos antenas y la radio en la central de Contención −3, llenar el depósito y reparar el generador. Sintonizar la radio de la central con los informes. Subir por la sala 202 hasta la azotea. | H del helipuerto después de 60 s |
| Desagüe | Instalar dos válvulas, restaurar la electricidad y apagar las bombas. Abrir la caja fuerte, cortar las cadenas y atravesar el laberinto. | Tras la compuerta del desagüe en −3 |

<details>
<summary>Final secreto de Con extensiones · El último turno</summary>

La primera tarjeta negra revela la ruta en el diario. Recoge las tres tarjetas y los dos fusibles industriales. Consigue la tarjeta roja para Contención y restaura el generador. Introduce los tres pares de cifras en orden de recogida en el terminal del Laboratorio −2. Baja por el oeste de Contención −3 hasta el núcleo de −4.

Solo quien pulse **Aceptar sacrificio** queda encerrado. La decisión activa la furia del celador, la radio del equipo y la evacuación por Urgencias. Las otras rutas dejan de estar disponibles. Durante el protocolo, pulsa **P** o toca **Estabilizar** cada vez que aparezca el aviso. Tienes seis segundos para responder. Si el operador pierde una vida o no estabiliza el núcleo a tiempo, el protocolo falla.

Si solo queda un superviviente al aceptar, debe resistir 60 segundos. En equipo son 90 segundos y al menos un compañero debe llegar a la salida norte de Urgencias. Cada persona evacuada pasa al modo espectador. Una victoria desbloquea la bata del último turno para el operador en Ajustes. Los textos de la científica tienen narración mediante síntesis de voz del dispositivo.

</details>

### Central de rescate

Consulta el diario para ubicar las dos antenas y la radio de rescate. Necesitas la tarjeta amarilla para la antena A, la azul para la radio y la morada para abrir el archivo secreto de Psiquiatría +2 antes de recoger la antena B. Las radios de voz de Recepción siguen sirviendo para hablar entre jugadores.

Baja por el laboratorio con la tarjeta roja y busca gasolina en el túnel de servicio al oeste de Contención −3. Puedes recorrerlo sin abrir las cadenas del desagüe. Cada jugador debe llevar lo que recogió a la central, al sur de esa planta, e instalarlo en el soporte correspondiente. El diario muestra quién lleva cada pieza. Si alguien queda eliminado o abandona la partida, sus piezas pasan a un superviviente.

Restaura la electricidad en el sótano con la palanca, el cable y tres switches. Si el generador ya estaba reparado, conserva la corriente. Con la tarjeta blanca y todos los informes, vuelve a la radio instalada en −3 e introduce los dígitos en el orden indicado en RADIO, inverso al de Urgencias. El helicóptero tarda 60 s en llegar y espera al equipo en la H.

### Desagüe de Contención

1. Busca las válvulas A y B y las dos mitades de la combinación. El diario indica sus ubicaciones en esta partida. También guarda las cifras y muestra quién lleva cada válvula.
2. Restaura la electricidad del sótano. Baja por el Laboratorio con la tarjeta roja. Cada jugador instala la válvula que lleva junto al panel de bombas al este de Contención (−3). Al apagar las bombas empieza el drenaje de 40 segundos.
3. Abre la caja fuerte al oeste de Contención con los cuatro dígitos en orden A → B. Puedes hacerlo mientras baja el agua. La cizalla queda disponible para el equipo.
4. Corta las cadenas y busca la compuerta en el laberinto. La humedad hace parpadear las linternas dentro del desagüe.
5. Dos supervivientes deben mantener **E** o el botón de la mano en válvulas distintas durante **8 segundos seguidos**. Si alguien suelta o se aleja, el contador vuelve a empezar. Si queda un solo superviviente basta con girar una válvula. Reúnanse tras la compuerta para escapar.

### Informes y tarjetas

El código usa dos dígitos por informe. Las salas de 1 a 3 participantes necesitan A y B, las de 4 a 6 añaden C y las de 7 en adelante también necesitan D. El teclado indica si se leen en orden directo o inverso. La cantidad queda fijada al empezar la partida.

| Tarjeta | Acceso |
| --- | --- |
| Azul | Archivo de la planta baja, informe A y radio de rescate |
| Amarilla | Mantenimiento, su escalera al sótano y antena A |
| Roja | Laboratorio de Cirugía +1, informe B y escalera de Laboratorio −2 a Contención −3, informe D |
| Morada | Archivo secreto de Psiquiatría +2, antena B, tarjeta blanca e informe C |
| Blanca | Llamada de rescate en la central y escalera de Psiquiatría a la azotea +3 |

Ambos bandos recorren las escaleras a pie. El celador puede pulsar **B** o **Sabotear** junto a una reja abierta para cerrarla durante 12 s si nadie está en el umbral. La habilidad se recarga en 40 s. Las alarmas avisan del lugar de evacuación y habilitan Furia.

## Ver una simulación de cuatro jugadores

Con los servidores en marcha, abre [la simulación local](http://localhost:5173/?simulacion=4). Cada pestaña crea su propia sala con tres supervivientes y un celador controlados automáticamente. Se conectan al servidor del juego y comparten una sola vista 3D.

- Pulsa **1–4** para seguir a un jugador o **0** para volver a la cámara automática.
- Usa **V** para alternar entre primera y tercera persona.
- **Reiniciar** crea otra partida. **Salir** desconecta a los cuatro jugadores y vuelve al menú.

## Pausa y fin de partida

La pausa en solitario detiene al celador, la batería, los tiempos de espera y el reloj del turno. La práctica también se pausa al cambiar de pestaña. En multijugador el grupo sigue jugando cuando abres el menú.

Al finalizar verás la duración de la partida y el total de objetos recogidos, curas y sustos. Puedes repetir la práctica con la misma dificultad o volver a la sala.

## Controles

- La barra inferior muestra tus objetos utilizables. El borde naranja marca el seleccionado y el punto verde indica que la linterna está encendida. Seleccionar otro objeto no apaga la luz.
- En PC, usa la rueda o los números de la barra para elegir. Pulsa **R** o haz clic izquierdo con el ratón capturado para usar el objeto. Si tienes el cursor libre, puedes hacer clic en la casilla y después en el botón de acción.
- En móvil, toca una casilla y después el botón naranja de la derecha. La linterna permite **Encender** o **Apagar**, la tableta abre **Cámaras** y la bengala permite **Arrojar**. Con un botiquín, toca **Curarte** si estás herido o apunta a un compañero cercano y toca **Dar**.
- Hay cuatro autoinyectores de **adrenalina**. Recoge uno y selecciónalo en la barra para usarlo cuando te convenga. Durante 15 segundos ganas un 25 % de velocidad y la resistencia se mantiene llena. Las dosis no se acumulan mientras el efecto está activo.
- Si te atrapan en tu última vida con adrenalina activa, tus aciertos valen el doble durante todo el forcejeo. Para salvar a otro jugador, usa una dosis y acércate a menos de 2,5 metros del celador sin obstáculos. Pulsa **E** o toca **Empujar** antes de que se decida el duelo. El celador retrocede hasta 3,2 metros y queda aturdido 1,5 segundos.
- Los atajos directos siguen disponibles. Usa F para la linterna, Tab para la tableta, Q para la bengala, H para curarte y G para entregar un botiquín. La mano o la tecla E sirven para interactuar con el entorno y ayudar a otros jugadores.
- Usa WASD para moverte, Shift para correr, C para agacharte, Espacio para saltar y Esc para pausar. En móvil, usa el joystick izquierdo y desliza para mirar. Toca **Correr** o **Agachar** una vez para activar ese modo. Tócalo otra vez para desactivarlo o toca el otro para cambiar de modo. Al detenerte se cancela la carrera.
- El botón de acción muestra qué ocurrirá. Los controles atenuados están inactivos y los segundos indican cuánto falta para recuperar cada poder. La bengala viaja hacia delante hasta cinco metros y se recarga en cuatro segundos si tienes otra.
- En el teléfono es obligatorio jugar en horizontal. Al girarlo a vertical se bloquean los controles y la partida sigue en curso.
- El botón de la esquina superior derecha activa pantalla completa.

## Señales del equipo

Si tienes compañeros, pulsa **T** o toca el botón con el marcador. Apunta a un objeto para señalarlo o marca tu posición para reuniros. Si estás herido, la señal pide ayuda y te sigue. La flecha indica la dirección y la distancia. Si el objetivo está en otra planta, también muestra Sótano, P1 o P2. La señal dura hasta 8,5 segundos y solo llega a los supervivientes. Puedes enviar otra tras 2,5 segundos.

## Partida

El pasillo de Urgencias conecta las salas Oeste (azul) y Este (naranja). Las dos escaleras del lado este suben a Cirugía (verde). Puedes bajar al sótano por Mantenimiento o Morgue. Las dos escaleras conectan con el mismo pasillo de servicio. Junto a la turbina, sigue el letrero LAB 02 y baja al laboratorio de contención del nivel −2. Usa E o toca el botón de acción para abrir y cerrar las puertas. Una puerta cerrada bloquea el paso, la luz y los ataques. El celador también puede abrirla.

### Cámaras de seguridad

Cada superviviente puede saltar la introducción con **Espacio** o **Saltar intro**. La transmisión sigue sonando mientras juega. El celador rompe el cristal a los 14 segundos y recibe el control dentro de la cámara de aislamiento. Los humanos que no hayan saltado la presentación quedan protegidos hasta el final de la transmisión de 33 segundos.

Los supervivientes empiezan en la sala de control de Oeste 1. Al saltar la introducción, la transmisión continúa en las pantallas y se atenúa entre 2 y 15 metros. Busca la tableta y recógela con E o con el botón Recoger. Una sola recogida da acceso a todo el equipo durante la partida. El celador empieza en el Laboratorio 02 del nivel −2. Acércate a la compuerta, mírala y golpéala tres veces con **Q**, clic izquierdo o **Golpear** en móvil. La escalera queda abierta para todos. Si el celador no rompe la compuerta en los 90 segundos tras romperse el cristal, se abre automáticamente. En práctica, el celador controlado por el juego rompe la compuerta por su cuenta. El celador no tiene acceso a la tableta.

Selecciona Tableta y pulsa Cámaras o usa Tab en PC. Los canales del 1 al 8 muestran Control, Pasillo, Radiología, Morgue, Salida, Cirugía, Generador y Laboratorio 02. Puedes cambiar de canal tocando la pantalla, con las flechas o con las teclas del 1 al 8. Arrastra para orientar la cámara y pulsa Z o toca 2× para acercarte. Volver a seleccionar el canal restablece su vista. Cada participante usa su propia batería. Con una carga completa puedes usar la linterna 90 segundos o las cámaras 78 segundos. Puedes consultar las cámaras bajo una cama o dentro de un armario. La tableta consume batería también en el escondite y se cierra si el celador te saca. Mientras miras las cámaras, la linterna se apaga para evitar un consumo doble. Mientras consultas las cámaras, tu personaje se queda quieto y puede ser atacado. Cierra con Tab, Esc o la X.

El celador es visible a cualquier distancia si nada obstruye la vista.

### Cómo escapar

Las cinco marcas de progreso se llenan en naranja al encontrar piezas y en verde al instalarlas. Cuando hay corriente, el contador indica cuántos supervivientes están en la salida.

1. Recoge la palanca, un rollo de cable y tres switches. Las piezas cambian de posición al comenzar cada partida.
2. Busca las tarjetas azul y ámbar en las zonas de acceso libre. Tu equipo comparte las tarjetas.
3. Examina con **E** los cajones iluminados de Archivo (azul, planta 01) y Laboratorio (ámbar, planta 02). Si sale una carpeta, recógela del suelo con **E** o **Recoger**. Solo entonces se guardan sus dos cifras en el diario del equipo. Las radios y los suministros de otros cajones también se recogen del suelo. Pulsa **J** o toca **Diario** para consultarlos. El diario no pausa la partida.
4. Baja por Mantenimiento o Morgue. Sigue las líneas naranjas hasta el tablero frente a la turbina. La persona con la palanca abre la tapa. Después, cada jugador instala sus piezas con **E**.
5. Interactúa otra vez con el generador. Teclea los cuatro dígitos siguiendo el orden de los relés y pulsa **OK** o Intro. Una combinación incorrecta hace ruido.
6. Sobrevive a la alarma de 25 segundos. Reúne a todos los supervivientes vivos en la salida del extremo norte de Urgencias. Puedes llegar antes de que termine la cuenta atrás.

### Forcejeo

Si al superviviente le quedan dos o tres vidas, el susto le quita una directamente. Solo cuando le queda una vida, el ataque con **Q** o el botón de susto inicia un forcejeo. El celador y su víctima pasan a tercera persona durante 6,5 segundos en el mismo lugar del ataque. Los demás jugadores pueden ver el forcejeo y seguir moviéndose. Ambos reciben los mismos seis pulsos. Haz clic izquierdo en PC o toca cualquier parte de la pantalla en móvil cuando la aguja cruce el centro de la franja verde. Cada pulso admite un intento y vale hasta 100 puntos según la precisión.

Si el humano gana, empuja al celador hasta 1,8 metros y lo aturde 1,5 segundos. Conserva su vida. Si gana el celador, se aplica el susto. Los empates con puntos favorecen al humano. Si ninguno acierta, gana el celador. En práctica, la precisión del rival depende de la dificultad. El resto de la partida continúa durante el forcejeo.

Cada superviviente empieza con tres vidas. Tras el susto a pantalla completa, reapareces con protección breve y conservas las piezas. Si pierdes la última vida, sales de la sala o agotas el plazo de reconexión, las piezas pasan a otro superviviente activo. Las ya instaladas permanecen en el tablero.

El aro señala los pasos del celador. A menos de 5 metros, el aviso se actualiza aproximadamente cada 0,7 a 1 segundo. El verde indica entre 11 y 22 metros, el amarillo de 5 a 11 y el rojo 5 o menos. La dirección corresponde al origen del sonido. Si juegas como celador, señala los ruidos de los supervivientes.

La linterna paraliza al monstruo solo mientras el haz lo ilumina. Si vuelve a entrar en el haz, se paraliza de inmediato. La bengala lo detiene 4 segundos si estalla cerca y sin obstáculos. En la oscuridad gana velocidad. Hay baterías, botiquines y bengalas en el hospital. Cada salto tiene un 4 % de probabilidad de causar una torcedura. Los compañeros ven un aura roja alrededor de los heridos incluso a través de las paredes. Puedes curarte con un botiquín propio o de un compañero y esconderte en camas y armarios.

Apunta a un herido y pulsa `E` para curarlo si tienes un botiquín. Si no tienes uno, puedes ayudarlo a caminar. Pierdes un 20 % de velocidad y haces ruido mientras lo ayudas. El monstruo camina erguido en dos patas y, al encarrar con `Shift`, se abaja y corre en cuatro patas. Usa **Q** para asustar, **Shift** para acelerar y **R** para cortar las linternas y oscurecer el sector. Puedes activar el apagón durante el aturdimiento de la linterna. Durante 5 segundos las luces del sector y las linternas parpadean juntas. Si te siguen apuntando, solo puedes avanzar entre destellos. Después quedan apagadas durante 3,5 segundos. La bengala bloquea ese poder. El apagón se recarga en 26 segundos, el impulso en 16 y el ataque en 4. En práctica, el celador puede gastar su apagón si mantienes la luz sobre él.

### Supervivencia y voz

- Pulsa **L** al pasar una puerta para cerrarla. Usa **E** al mirar un soporte de suero para volcarlo y frenar al celador durante su paso.
- Pasa agachado sobre el vidrio para evitar hacer ruido. Pulsa **C + Espacio** frente a una camilla para deslizarte por debajo sin lesionarte. En un refugio tu respiración ya no se oye. Mantener **N** reduce la probabilidad de que te encuentren al revisar el escondite y consume resistencia.
- Como celador, mantén **Z** o **U** para asomarte. **X** silencia los avisos de pasos durante 6 segundos. **K** marca y golpea una puerta cerrada, simula el sonido de arrastrar muebles o produce pasos falsos según tu posición.
- La voz es opcional en multijugador. En **Diario**, activa el micrófono y permite su uso en el navegador. Mantén **V** o **Hablar** para transmitir. Suelta el botón para dejar de transmitir. Puedes desactivar el micrófono en el mismo menú.
- Los participantes vivos que estén a menos de 14 metros, incluido el celador, pueden escucharte. Las paredes amortiguan el sonido. Recoge las radios de Recepción para que tu equipo también pueda oírte de lejos. Hay interferencias durante un apagón del celador o si está cerca.
- La captura de voz requiere un navegador compatible con AudioWorklet y un contexto seguro, como localhost o HTTPS. En una IP local con HTTP puedes jugar, pero el navegador puede bloquear el micrófono. El servidor reenvía la voz en vivo sin guardarla.

### Persecución y vigilancia

- Usa E o el botón de interacción mientras miras el objeto. Apunta a una cámara del techo para sabotearla como celador o repararla como superviviente. Los canales inutilizados muestran una línea roja. No necesitas tener la tableta para reparar una cámara.
- Tras activar el generador, pulsa F o toca Furia como celador. Durante ocho segundos te mueves más rápido y derribas barricadas en menos de medio segundo. Solo se puede activar una vez. La linterna te paraliza igual durante la Furia.
- Apunta a los muebles verdes con franja dorada junto a ciertas puertas. El botón Empujar los coloca frente a la entrada durante 14 segundos. Mantén libre el umbral. Desde dentro, apunta al mueble y usa **Retirar** para desbloquear la puerta. Después puedes abrirla. También hay pasos señalizados entre Control y Mantenimiento, Mantenimiento y Pediatría, Aislamiento y Morgue, Recepción y Triaje, Radiología y Urgencias, y Farmacia y Observación. El celador puede derribar la puerta antes de que termine el bloqueo.
- En multijugador, el celador oye las carreras hasta 12 metros y la respiración de un superviviente agotado hasta 5,5 metros. En los escondites la respiración permanece en silencio.
- Los supervivientes pueden correr unos 8,4 segundos seguidos. La barra de resistencia y la respiración avisan del cansancio. Después de agotarla, camina hasta recuperar el 30 %.
- Sin vidas, puedes seguir a tus compañeros con las flechas o consultar las cámaras mientras siga la partida.
- Los sonidos de golpes y equipos tienen dirección y se amortiguan tras las paredes.

### Ajustes y reconexión

Abre el engranaje o entra desde la pausa. Puedes elegir entre cinco apariencias de superviviente, ajustar la resolución 3D, la sensibilidad y el volumen, y desactivar los parpadeos ambientales. Las preferencias se guardan en el navegador.

Si se corta Internet, deja abierta la pestaña. El servidor reserva tu plaza hasta 45 segundos desde que detecta la desconexión. La partida continúa y el personaje puede ser atacado. Salir de la sala o reiniciar el servidor cancela la reserva.

El cliente ajusta la calidad automáticamente. Detecta GPU por software (sin tarjeta gráfica) y pantallas táctiles para reducir resolución, texturas, partículas y luces dinámicas, y baja la escala de render si el frame se vuelve lento. Los supervivientes y el monstruo comparten recursos gráficos para mantener el juego fluido en móvil.

El backend de desarrollo escucha en el puerto `3001`. Para apuntar el cliente a otro servidor, define `VITE_SERVER_URL` en el entorno de Vite.

### FPS, ping y oclusión

La barra superior muestra los FPS y el ping durante la partida y la simulación. En la tableta aparecen sobre la imagen de la cámara. Puedes ocultarlos desde **Ajustes → Mostrar FPS y ping**. El navegador recuerda tu elección.

- Los FPS cuentan las imágenes renderizadas durante el último intervalo de un segundo. La medición se reinicia tras una pausa o al cambiar de pestaña.
- El ping mide en milisegundos la ida y vuelta de un mensaje al servidor de la partida cada dos segundos. Aparece un guion mientras llega la primera respuesta, si la conexión se pierde o si el servidor tarda demasiado en responder.

El descarte por oclusión usa la posición de la cámara activa y la geometría de los muros de ambas plantas. Oculta un lote de objetos cuando un muro cubre toda su caja envolvente. Las puertas dejan de bloquear la vista en cuanto empiezan a abrirse y vuelven a bloquearla al terminar de cerrarse. El filtro deja fuera a los personajes, sus auras y las luces.

## Sonido del hospital

Al entrar a jugar, el navegador carga un único archivo local de unos 685 KB. En la simulación de cuatro jugadores, toca la pantalla o pulsa una tecla para activar el audio. Puedes ajustar el volumen en el engranaje del menú o desde la pausa.

Los pasos, la respiración y los sustos alternan entre distintas tomas. El sonido de las puertas, el mobiliario y la criatura cambia según la distancia, la orientación y las paredes que haya entre el jugador y la fuente. Usa auriculares para distinguir mejor la dirección.

### Preparar los efectos

El banco de sonidos ya está incluido. Para cambiar los recortes, edita `scripts/prepare-audio.mjs` y ejecuta `npm run audio:build` desde la raíz después de `npm install`. El script usa la copia de FFmpeg instalada en el proyecto. Descarga las grabaciones que falten en `node_modules/.cache/pasillo-sounds/` y genera `frontend/src/hospital.mp3`, el índice `frontend/src/audioClips.ts` y los [créditos de las grabaciones CC0](frontend/public/audio/credits.md).

El catálogo de fuentes está en `scripts/audio-sources.json`. Para cambiar las mezclas, la intensidad o la velocidad de reproducción, edita `frontend/src/audio.ts`. Estos ajustes se aplican sin volver a generar el MP3.

## Comprobaciones

- `npm test` prueba la pausa en solitario, las señales, el resumen final, la reconexión, la resistencia, las tarjetas, el sabotaje de cámaras, las barricadas, la Furia, el mapa, las cuatro escaleras, las puertas, los saltos, la práctica, la bengala, las vidas, la entrega de piezas, la voz de proximidad, los informes, el generador, la cuenta atrás y salas con dos y tres clientes. Mantén `npm run dev` abierto en otra terminal para la prueba de la sala.
- `npm run typecheck`
- `npm run build`
