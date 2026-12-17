# Pádel Pro Tour 9

## Empezar a jugar

Abre **Padel-Pro.html** en un navegador con WebGL 2. El archivo incluye el juego, los modelos, los gráficos y el sonido. Funciona sin conexión. Para activar el audio, haz clic en el menú o pulsa una tecla si el navegador lo pide.

## Novedades: intro, multijugador local y Trayectoria

- **Intro**: al abrir el juego hay una presentación con el estadio y el público. Cualquier tecla, clic o botón del mando la salta. Se puede desactivar en Ajustes → «Intro al abrir el juego».
- **Hasta 4 jugadores en el mismo equipo**: en Jugar → Jugadores elige 1 jugador, Cooperativo (2 contra la CPU), 1 vs 1, 2 vs 1 o 2 vs 2. Cada asiento (J1–J4) usa el teclado izquierdo (WASD, Espacio golpe, R potente, G globo, C chiquita, F salto, Shift izq. correr, Q/E red/fondo), el teclado derecho (flechas, Intro/Num 0 golpe, Shift der. potente, punto globo, coma chiquita, / salto, Ctrl der. correr, K/L red/fondo) o un mando 1–4. Toca un asiento para cambiar su dispositivo.
- **Pantalla dividida**: cuando hay personas en los dos equipos la pantalla se parte en dos; la izquierda mira desde detrás del equipo 1 y la derecha desde detrás del equipo 2.
- **Torneo cooperativo**: en Torneo activa «Cooperativo» para jugar la copa con un amigo como pareja.
- **Público animado**: aplaudidores, gente que agita los brazos, banderas y saltadores; siguen la pelota con la cabeza, se levantan con los puntos largos, hacen la ola y celebran el final del partido.
- **Trayectoria**: crea tu jugador (nombre, apodo, país, mano, posición, aspecto, estilo de juego y puntos extra) y vive tres temporadas, del club de barrio al Élite Masters: pareja con química y crisis, el némesis Kai Brenner y su compañero Mateo Sandoval, charlas antes de cada partido con un plan táctico, prensa después, días de entrenamiento entre torneos, fatiga y lesiones, patrocinadores con personalidad, material, ranking, logros y un final según cómo termine el Masters. Después sigue en temporadas libres. Se guarda en el navegador.

## Novedades de Tour 9.1: el bucle de juego

Esta versión no agrega pantallas grandes: cambia cómo terminan y cuánto duran los puntos.

**Errores realistas por nivel.** Antes la IA solo perdía un punto por no llegar a la pelota: un golpe planificado siempre caía donde apuntaba y siempre pasaba la red. Ahora cada golpe de la IA puede fallar por riesgo: a la red, largo (pega en el cristal del fondo sin picar) o ancho (pega en la pared lateral). La probabilidad depende del nivel, del golpe (un remate potente o una dejada arriesgan más que una bandeja) y de la situación (atacar o llegar apurado aumenta el riesgo). El saque tiene dos intentos: el primero es más agresivo y el segundo más seguro, y fallar los dos es doble falta. Contra un segundo saque, el que recibe ataca más. Tus golpes malos también pueden irse afuera o a la red. El modelo está en `src/game/ai/errors.ts`.

**Intercambios más largos.** Casi un tercio de los puntos terminaba en el resto: el resto pasaba al jugador de la red, rebotaba en el cristal del fondo y volvía hacia la red por detrás de él. La pala estaba en el lugar justo, pero el bloqueo de esa pelota solo se permitía hasta unos 10 m/s, y un rebote de fondo sale más rápido. Ahora el bloqueo alcanza las pelotas que vuelven del cristal a velocidad normal.

**Más golpes de ataque.** La IA usa la víbora sobre pelotas altas del lado de la derecha y el slice en pelotas bajas después del bote, no solo en casos extremos.

**Tutorial.** Antes del primer partido aparece una guía de seis pasos (el aro, los golpes, la pared, el juego en pareja y el saque). Se puede saltar y se vuelve a abrir desde **Controles → Ver cómo se juega**.

**Copia de la carrera.** En **Torneo**, debajo de Mi carrera, podés **exportar** la carrera a un archivo y **importarla** en otro navegador o equipo. Un archivo dañado o de otra cosa se rechaza sin tocar tu carrera.

### Cómo juegan ahora los niveles

Medido con `npm run medir-partidos -- 12 --comprobar`: 12 partidos a 3 juegos por nivel. En cada nivel, la pareja de ese nivel juega contra una pareja Avanzado, así que las victorias son las de la pareja del nivel indicado. Los errores incluyen red, largo, ancho y fuera.

| Nivel | Victorias | Puntos | Puntos de 0–2 golpes | Mediana de golpes | No llegó (doble bote) | Errores | Golpes tras la pared |
|---|---|---|---|---|---|---|---|
| Amateur (Fácil) | 0/12 | 189 | 20.6 % | 7 | 68.8 % | 27 % | 32.1 % |
| Avanzado | 7/12 | 272 | 15.4 % | 13 | 62.1 % | 36.4 % | 34.4 % |
| Élite | 11/12 | 202 | 16.8 % | 11 | 68.3 % | 31.7 % | 33.2 % |

Antes de estos cambios, con el mismo método: el 99 % de los puntos terminaba en doble bote, no había ni una doble falta, los puntos de 0–2 golpes eran el 25,6 %, 34,8 % y 21,2 % (Fácil, Avanzado, Élite) y la mediana era de 5, 4 y 6 golpes.

Saques, según el nivel de quien saca:

| Quién saca | Puntos sacados | Segundo saque | Dobles faltas |
|---|---|---|---|
| Avanzado | 467 | 23.3 % | 1.7 % |
| Amateur (Fácil) | 89 | 24.7 % | 4.5 % |
| Élite | 107 | 17.8 % | 0 % |

La tasa nominal de doble falta es 4 % en Fácil, 2,4 % en Avanzado y 1,5 % en Élite. Con 100 saques el resultado medido varía uno o dos puntos. Las pruebas de `tests/match/errors.test.ts` comprueban que cada error decidido termina en la falta correcta.

## Copa del Tour y carrera

En **Jugar** elegí tu personaje, tu pareja y la dificultad. Entrá a **Torneo** para ver los ocho equipos y sus medias. Al pulsar **Jugar cuartos** se guarda el cuadro con tu pareja y la dificultad elegida. Los siete equipos rivales se sortean entre los demás personajes sin repetir jugadores.

- Ganá cuartos, semifinal y final para levantar la copa. Cada cruce se decide al ganar tres juegos y hay punto de oro en el 40 iguales. Los otros cruces de la ronda se simulan juego por juego con probabilidades basadas en las medias. Tras una derrota termina tu participación.
- Al terminar un partido recibís 50 XP, otros 50 si ganás y 150 adicionales por el título. Cada 300 XP subís un nivel. Las medias de los personajes siguen siendo las de la plantilla. En **Mi carrera** podés consultar victorias, copas, golpes perfectos, máxima velocidad y los últimos cinco resultados, incluidos los amistosos.
- Usá el mismo navegador y la misma ubicación del HTML para conservar los datos locales. La carrera se guarda entre partidos cuando el navegador permite el almacenamiento. Si salís durante un cruce podés volver a empezarlo y se conserva la ronda. El marcador parcial y las repeticiones viven solo en la partida abierta.

![Cuadro del torneo y estadísticas de carrera](docs/screenshots/tour9-copa.png)

## Celulares y pantallas táctiles

Los controles aparecen automáticamente en dispositivos táctiles. Podés configurarlos en **Ajustes → Botones táctiles**. Para tener más espacio a los lados, girá el teléfono en horizontal. En vertical la cámara se inclina hacia la pista.

- Arrastrá el círculo izquierdo para moverte y llevá el dedo al borde para correr. **Red** y **Fondo** le dan indicaciones a tu compañero.
- Tocá **Sacar** o **Golpear** en verde. **Corta** hace una chiquita. **Potente** sirve para atacar una pelota alta o en subida. También están **Globo** y **Salto**.
- Con dirección manual, tocá primero el campo rival y después el botón de golpe. Podés moverte y pegar con dedos distintos.

![Controles durante un saque](docs/screenshots/tour9-movil.png)

## Puntos y repeticiones

Desde la pausa o al terminar, entrá en **Puntos y repeticiones**. Elegí un punto para ver el marcador, quién lo ganó, el motivo, el intento de saque, los contactos, los rebotes legales en pared y la máxima velocidad. La vista táctica muestra el último intento de saque y la jugada completa desde arriba. Podés pausar y arrastrar la barra hasta un impacto concreto para ver el nombre, el tipo de golpe, la calidad y la velocidad de salida. El equipo propio juega a la izquierda. El tamaño de la pelota indica su altura.

![Repetición de un punto desde arriba](docs/screenshots/tour9-punto.png)

## Cambios de juego

La IA tiene dos alternativas cortas. Puede dejar la pelota cerca de la red cuando ambos defensores esperan atrás o jugar una chiquita a los pies al encontrar un rival adelantado. En una defensa apurada prioriza recuperar la posición. El pronóstico del partido usa la física completa de la pista y distingue el cristal de la reja para evaluar una salida de pared. El predictor simplificado del banco de pruebas también calcula estos rebotes.

En la mira automática se comparan los carriles del centro y de ambos laterales cuando la paleta toca la pelota, incluso en golpes buenos o forzados. Los compañeros se deslizan uno junto al otro con prioridad para el receptor. La distancia mínima entre sus centros es de 80 cm.

## Devoluciones y golpes perfectos

Pulsá una vez **Espacio**, **A** o **✕** para pegar. Aunque haya pasado el momento ideal del aro, todavía podés devolver la pelota mientras esté en juego y al alcance de tu jugador. El aviso **¡Ahora! · Bueno** o **¡Ahora! · Forzado** marca esa oportunidad. Si pulsás apenas antes de un cambio de receptor, el juego conserva el toque hasta 0,16 segundos de simulación dentro de esa jugada.

En un golpe perfecto, tanto vos como la IA pueden acelerar los tiros de ataque. Con la dirección automática, el juego evalúa las posiciones y el movimiento de los rivales al tocar la pelota. Busca una esquina libre o el hueco entre los dos y considera si alguien podría cortar la trayectoria en la red. Con la dirección manual conserva tu puntería. El globo sigue siendo alto y la chiquita sigue siendo corta.

La velocidad máxima de carrera y de sprint bajó un **5 %** para los cuatro jugadores. Cada personaje conserva las diferencias de velocidad de su ficha.

## Quién va a la pelota

En cada devolución, los dos jugadores de cada equipo pueden intervenir. El juego compara la distancia al punto donde se puede golpear, la altura y el tiempo disponible. Revisa la jugada cada tres pasos de simulación o antes si hay un golpe solicitado o la pelota está cerca. Con distancias muy parecidas, conserva al receptor para evitar cambios de ida y vuelta.

- Si ves **Va** junto al nombre de tu compañero, cubrí el espacio libre. Si te acercás y quedás mejor ubicado, podés interceptar con tu botón habitual, incluso durante la preparación de tu compañero.
- Si te alejás y tu compañero llega mejor, te releva. El que queda libre cubre el otro lado. El teclado y el stick siguen permitiendo el movimiento manual.
- Un rebote de pared puede abrir una segunda oportunidad. El saque debe picar antes de devolverlo. El segundo pique termina el punto aunque la pelota haya vuelto al campo de quien golpeó.

## Sonido de la cancha

En **Ajustes → Probar sonido** escuchás, en orden, paleta, piso, vidrio y reja. Los efectos se recortaron del video aportado para esta edición. Hay cinco variantes de paleta, dos de vidrio, un pique y un toque metálico. El sonido de la red es una versión filtrada del pique. Los sonidos se reproducen una sola vez al contacto. La fuerza modifica el volumen y el tono, y la posición determina de qué lado se escuchan. Podés desactivar **Aplausos al final del punto** por separado.

## Velocidad y momento del golpe

El ritmo del intercambio queda fijo al **85 %**. Se mantienen las preferencias de controles, sonido y equipos que el navegador tenga guardadas. El juego ignora las velocidades de versiones anteriores. El marcador sigue mostrando la velocidad de salida de cada golpe en km/h.

- Pulsa cuando se cierre el aro verde para un golpe **perfecto**. Aumentan la velocidad, el efecto y, con la mira automática, la profundidad. El remate acelera más que una volea. El globo gana altura para superar al rival.
- Si pulsas en naranja, consigues un golpe **bueno**, de ritmo intermedio.
- Un golpe **malo** puede ser anticipado, tardío o forzado por el alcance. Sale más flojo y puede dejar una pelota corta para el rival.

Cada contacto se calcula con la posición real de la pelota, la potencia del personaje, el tipo de golpe, el momento de pulsar y el esfuerzo para llegar. En una devolución limpia también se aprovecha parte de la velocidad entrante. El aumento tiene un límite y se reinicia al sacar. Las paredes y el piso siguen frenando la pelota. Los rivales pueden jugar corto si ambos están al fondo o buscar un globo cuando alguien sube. Ante una pelota alta y abierta se puede activar una víbora, y al estirarse por una pelota baja, un slice.

La cifra con signo al lado de la velocidad mide el cambio desde el tiro anterior del mismo punto. La barra, la estela y el sonido del impacto también responden a la velocidad. En pausa o al final aparecen tus velocidades media y máxima, la cantidad de golpes perfectos, el intercambio más largo y las velocidades de los últimos diez contactos de los dos equipos. Se incluyen los saques.

## Golpe potente

Cuando recibas una pelota alta o que esté subiendo, aparece un rayo junto al aviso **Pelota alta** o **En subida**. Dejá que el jugador se ubique o acercate al aro. Cuando se ponga verde, pulsá una vez **R** en el teclado, **RT** en Xbox o **R2** en PlayStation. En una pelota por encima de los hombros, el personaje arma el remate, salta y cambia el apoyo de las piernas. A menor altura, adelanta el cuerpo para acelerar la pelota al subir. El salto del remate es automático.

Podés seguir usando el golpe normal, la chiquita y el globo. Si pulsás el botón de potencia ante una pelota baja que cae, tu jugador intentará una devolución normal. En el saque se usa el botón de golpe habitual y el receptor debe esperar el bote. Para ver los avisos, elegí **Aro y bote** en Ajustes. Si ya habías asignado RT a otra acción, consultá el botón de **Golpe potente** en Controles.

Una prueba en la misma jugada con Martín Ortega dio 135 km/h con el remate normal perfecto y 168 km/h con el potente perfecto. Las velocidades dependen de la altura, el momento del golpe, la posición y la potencia del jugador. Podés repetir la comparación con `node --import tsx scripts/potencia.mjs`.

## Jugadores y animaciones

Cada uno de los 24 jugadores tiene su aspecto original en la selección y en la pista. En **Jugar**, elegí un personaje y pulsá **Potente** bajo su ficha para alternar entre el remate y el golpe en subida. **Pasos** muestra desplazamientos, frenadas, saltos y reacciones al ganar o perder el punto. Arrastrá el personaje para girarlo.

## Partido rápido

En **Jugar**, elige a tu personaje, tu pareja y los dos rivales. Pulsa una tarjeta para ver los 24 jugadores, o **Al azar** para sortearlos. La plantilla está dividida en dos páginas por orden de media. Cambia de página con las flechas sobre las tarjetas, con LB/RB o con L1/R1. Si eliges a un jugador que ya está en la pista, cambiará de lugar con el que estás editando. El primer puesto de tu equipo siempre es el que controlas. La computadora maneja a los otros tres.

En **Partidos** puedes elegir entre seis encuentros preparados. Por ejemplo, en **Argentina vs. España** las dos parejas tienen media 95. En **Reto de élite**, Varela y Albrecht se enfrentan a Vega y Arenas con una desventaja de 14 puntos de media. Cambiar el encuentro conserva tus ajustes de duración y de dificultad.

- En **3 juegos** gana la primera pareja que consiga tres juegos.
- El formato de **1 set** exige seis juegos y una diferencia de dos, con desempate si llegan a 6-6.
- En **Mejor de 3** gana la pareja que consiga dos sets.

Selecciona el nivel rival y pulsa **Empezar partido**. En **Ajustes** puedes elegir quién saca primero y si el empate a 40 se decide con punto de oro o con ventaja.

## Personajes y medias

La vista previa muestra la altura, la mano dominante, el país y los atributos del personaje. Para girarlo, arrastra sobre él o mueve el stick derecho en el menú. Usa las opciones de la parte inferior para ver los desplazamientos, saltos, festejos y tiros.

La **media individual** es el promedio redondeado de potencia, velocidad y control. La **media de pareja** resume a los dos jugadores. El motor usa los valores de cada atleta, incluida su media, para calcular su rendimiento en cada jugada.

- La potencia influye en la velocidad del golpe normal y del saque.
- La velocidad influye en la aceleración, la carrera, el sprint y la frenada.
- El control modifica el margen para lograr un buen contacto. En los jugadores automáticos también influye en el tiempo de reacción y la precisión.

Los tiros conservan las restricciones de altura de la red y de distancia. La chiquita y el globo tienen trayectorias propias. En **Clasificación** aparecen los 24 personajes jugables, ordenados por su media. Si tienen la misma media, comparten posición. Usá la rueda, las flechas o la cruceta para recorrer la tabla.

## Teclado y mando

Conecta un mando por USB o Bluetooth y pulsa algún botón con el juego abierto. La detección usa el primer mando que exponga el navegador mediante la API Gamepad. En **Controles** puedes elegir los símbolos, ajustar la zona muerta y reasignar nueve acciones. Selecciona la acción y pulsa el nuevo botón. Si ya tenía otro uso, los botones se intercambian. Pulsa Esc, Start u Options para cancelar una asignación.

| Acción | Teclado y mouse | Xbox | PlayStation |
|---|---|---|---|
| Moverse o ajustar el saque | WASD o flechas | Stick izquierdo | Stick izquierdo |
| Apuntar en modo manual | Mouse | Stick derecho | Stick derecho |
| Sacar o dar un golpe normal | Espacio o clic | A | ✕ |
| Golpe potente al recibir | R | RT | R2 |
| Chiquita a los pies del rival | C o Ctrl | X | □ |
| Globo por encima del rival | G o Shift en reposo | Y | △ |
| Saltar durante el intercambio | F | B | ○ |
| Correr en movimiento | Shift | RB | R1 |
| Pedir a la pareja que suba a la red | Q | Cruceta ↑ | Cruceta ↑ |
| Pedir a la pareja que vuelva al fondo | E | Cruceta ↓ | Cruceta ↓ |
| Cambiar la cámara | V | LB | L1 |
| Pausar o reanudar | Esc | Start | Options |

En los menús usa la cruceta o el stick izquierdo. A o ✕ confirma y B o ○ vuelve. LB y RB o L1 y R1 cambian de pestaña. Start u Options inicia el partido en la pantalla de juego. Si desconectas el mando durante un partido, el juego se pausa.

## En la pista

**Pulsa una vez Espacio, A o ✕ cuando el aro se ponga verde.** Si prefieres centrarte en el golpe, suelta el control de movimiento para que tu personaje se coloque solo.

| Marca en la pista | Qué indica |
|---|---|
| Círculo blanco | Tu posición actual. |
| Diana amarilla y línea de puntos | Dónde botará la pelota si ningún jugador la intercepta. Una volea cambia la predicción. |
| Aro celeste | Dónde colocarte. El aro se cierra al acercarse el momento de golpear. |
| Aro naranja | Buen golpe. Si aparece **¡Ahora!** y la pelota está pasando, pulsá enseguida. |
| Aro verde | Golpe perfecto. La pelota está cerca y tu personaje está colocado. |

Cada golpe muestra la velocidad en km/h. Un toque anticipado queda guardado para esa pelota y aparece **Golpe preparado**. Si pulsas muy pronto, saldrá un golpe anticipado con menos fuerza. La pala necesita llegar físicamente a la pelota. Los desplazamientos en dirección contraria pueden dejarla fuera de alcance.

En el saque, el personaje deja caer la pelota, espera el bote y golpea. Tras cinco segundos sin pulsar, saca automáticamente. Si eres quien recibe el saque, puedes dejar preparado el golpe antes del primer bote. Tu jugador espera a que la devolución sea válida. Si aparece **Va** seguido de un nombre, tu pareja se encarga de la pelota.

Al soltar la dirección, tu personaje se coloca para recibir o vuelve a cubrir su zona. También puedes moverte por tu cuenta. El salto levanta la pala y requiere pulsar el botón de tiro para golpear. Con dirección manual, señala el campo rival con el mouse o mantén inclinado el stick derecho al golpear.

En la pausa puedes ajustar la cámara y la dirección del tiro. En **Ayuda de golpe** elige **Aro y bote**, **Solo bote** o **Ninguna**.

El volumen general controla el menú, los sonidos de pasos y aterrizaje, los diferentes tiros, los botes, la malla, la red, los cristales y los avisos de golpe y de punto. Si no oyes los efectos, revisa el volumen y pulsa **Probar sonido**. El juego guarda en el navegador la última alineación y los ajustes cuando el almacenamiento local está habilitado. La puntuación de los partidos en curso se conserva mientras la página sigue abierta.

## Movimiento y contacto

Los personajes se construyen con `src/game/players/athlete.ts`. Cada perfil tiene su propia altura, mano dominante, equipación y proporciones. `courtMotion.ts` controla los apoyos, el cuerpo y los brazos mediante cinemática inversa. Incluye retroceso con seguimiento del globo, defensa baja, apoyos de frenada, remate en suspensión, golpe en subida, festejos y gestos de recuperación.

El aro muestra la posición ideal de los pies. Para las devoluciones de emergencia, el motor comprueba el alcance real en la cancha del jugador, con un máximo horizontal de 1,40 m y una altura de 0,16 a 2,38 m respecto de sus pies. El motor usa la trayectoria prevista en el punto de contacto para ofrecer el golpe potente. El tiro debe ser legal, estar al alcance del receptor y llegar a 1,20 m o más, o a partir de 0,70 m con velocidad vertical superior a 0,38 m/s en subida. La simulación vuelve a calcular la salida cuando la paleta toca la pelota.

Ejecutá `python3 tests/browser/potencia.py` para comprobar el juego sin conexión, las demostraciones y el remate con teclado y mando simulado. Las pruebas de contacto y animación se ejecutan con `npm test`.

## Segundo pique y juego en pareja

Si la pelota pica en el campo rival y vuelve al tuyo sin que la devuelvan, el segundo pique te da el punto. La regla funciona para ambos equipos, incluso si hubo un rebote en el vidrio. Si el rival toca la pelota con la paleta, el conteo empieza de nuevo.

Los jugadores automáticos frenan antes del golpe rival, comparan el tiempo para llegar a la volea con el que tendrían tras el rebote y cubren el centro cuando su compañero sale hacia la pared. Cuando tienen tiempo, buscan el espacio libre y aprovechan las pelotas altas para rematar. La dificultad y los atributos de cada personaje influyen en la reacción y la puntería.

Para comparar 100 saques por nivel, ejecutá `npm run medir-ia`. Para simular 120 puntos entre parejas automáticas por nivel, usá `node --import tsx scripts/prueba-ia.ts`. Las pruebas en `tests/match/returns.test.ts` siguen el remate desde la paleta hasta el marcador.

## Medición de partidos completos

Ejecutá `npm run medir-partidos -- 12` para repetir los 36 partidos del archivo [metrics/partidos.json](metrics/partidos.json). Para guardar una medición nueva, usá `node --import tsx scripts/medir-partidos.ts 12 > medicion.json`. El número indica partidos por dificultad. Conviene usar un múltiplo de 12 para cubrir los seis enfrentamientos en ambos lados.

La pareja evaluada compite contra otra en Avanzado con el motor de juego completo. Se intercambian los lados por pares de partidos con la misma semilla. Los resultados incluyen ambos equipos y los golpes se cuentan desde el último intento de saque. La devolución queda en juego cuando hay un pique válido o el equipo que sacó vuelve a golpear. Se excluyen las dobles faltas del denominador de devoluciones.

| Nivel evaluado | Victorias | Puntos ganados | Devolución en juego | Golpes por punto | Mediana | Percentil 90 | Máximo |
|---|---:|---:|---:|---:|---:|---:|---:|
| Fácil | 0/12 | 29/176 | 100 % | 6,71 | 5 | 14 | 30 |
| Avanzado | 8/12 | 151/264 | 100 % | 5,48 | 4 | 11 | 27 |
| Élite | 12/12 | 150/198 | 99,5 % | 8,85 | 6 | 18 | 53 |

Durante los 638 puntos hubo 83 chiquitas y 66 dejadas. No se registraron segundos saques ni dobles faltas. La muestra sirve para revisar el comportamiento de estas alineaciones y semillas. El nivel y la media de la pareja influyen en los resultados. El archivo incluye las semillas, el equipo que saca primero, el resultado de cada cruce, las dobles faltas y las frecuencias por intervalos de golpes.

En la prueba independiente de 100 aperturas por nivel con saque humano simulado, el motor de Tour 8 y el de Tour 9 mantuvieron en juego 94, 98 y 99 devoluciones respectivamente. Con Tour 9 hubo 8,94, 8,19 y 8,20 golpes por punto en esa prueba.

## Proyectos de referencia

Se adaptaron mecánicas al motor local de Pádel Pro. Los cuatro proyectos se pueden estudiar por separado y el juego no necesita ejecutarlos.

| Proyecto y archivos consultados | Adaptación en esta edición |
|---|---|
| Padel Online · `src/game/ballPhysics.ts`, `engine.ts` | Salida según tipo de tiro, potencia y alcance, espacio libre en la pista y margen sobre la red. |
| Hyper Tennis 3D · `Player.js`, `TennisAI.js`, `Ball.js`, `CharacterMesh.js` | Tiempo de contacto, efectos, elección de tiro corto o globo y fijación de la paleta a la mano. |
| Ball Simulator · `src/sim/simulate.ts`, `src/render/BallScene.tsx` | Transferencia limitada de velocidad en los golpes, estela, destello y sonido dependientes del impacto. |
| CourtSense · `courtsense/analytics/stats.py`, `courtsense/shots/classify.py` | Medición de velocidades, secuencias de golpes y estadísticas por jugador a partir de los contactos del motor. |

El cálculo del vuelo está en `src/game/match/shotFlight.ts`, el momento de golpe y la dirección en `userShots.ts`, la elección del golpe en `src/game/ai/reception.ts`, los contactos en `MatchEngine.ts` y las estadísticas en `matchStats.ts`. La edición sigue siendo de un jugador con tres personajes automáticos.

## Pruebas y código

El proyecto usa React, TypeScript y Three.js. La física de la pelota, el desplazamiento y la puntuación se pueden probar sin renderizar la pista. La simulación se limita a la pista cerrada. El banco de pruebas y los documentos de las etapas previas se incluyen como referencia histórica.

Para comparar las devoluciones con controles simulados y los 24 jugadores, ejecuta `node --import tsx scripts/comprobar-golpes.ts`.

Para reconstruir el HTML instala las dependencias con `npm ci` y ejecuta `npm run portable`. El archivo resultante se llama **Padel-Pro.html**. Ejecuta `npm test` para las pruebas del motor y `python3 tests/browser/tour.py` para verificar los menús, el mando simulado, la persistencia y el audio. Esta última prueba usa Chromium de Playwright y acepta la variable de entorno `CHROMIUM_PATH` para seleccionar el ejecutable.

## Requisitos
- Node.js 20.19 o 22.12 en adelante. Verificado con Node 24.24.0.
- Navegador moderno con WebGL 2 (Chrome, Edge, Firefox o Safari).
- Para las pruebas de navegador: Python 3 con `playwright` y `pillow`.

## Instalación
```bash
npm ci
```

## Comandos
```bash
npm run dev        # servidor de desarrollo en http://localhost:5173
npm run build      # verificación de tipos + build de producción en dist/
npm run preview    # sirve el build en http://localhost:4173
npm run typecheck  # sólo TypeScript
npm test           # pruebas unitarias y de física (Vitest)
```

Pruebas de navegador (con el servidor corriendo):
```bash
python3 tests/browser/stage1_smoke.py      http://127.0.0.1:4173 /tmp/shots
python3 tests/browser/stage2_checks.py     http://127.0.0.1:4173 /tmp/shots
python3 tests/browser/stage3_checks.py     http://127.0.0.1:4173 /tmp/shots keyboard
python3 tests/browser/stage3_checks.py     http://127.0.0.1:4173 /tmp/shots gamepad
python3 tests/browser/ball_render_check.py http://127.0.0.1:4173 /tmp/shots
```

## Controles del banco de pruebas (modo `?modo=pruebas`)

### Jugador
| Acción | Teclado | Joystick (Standard) |
|---|---|---|
| Moverse | W A S D o flechas | Stick izquierdo |
| Correr más rápido (sprint) | Shift | RB |
| Saltar | F | A |

Los ejes son los de la cancha, no los de la cámara: W lleva hacia la red, S hacia el fondo, D hacia la derecha de la pantalla con la cámara por defecto. El jugador controlado es Martín Ortega, el de la izquierda del lado sur. No puede cruzar la red.

### Golpes (etapa 4, en curso)
| Golpe | Teclado | Joystick |
|---|---|---|
| Drive | J | X |
| Revés | K | B |
| Volea de drive | L | — |
| Volea de revés | H | — |
| Globo | I | Y |
| Bandeja | O | — |
| Víbora | P | — |
| Remate | U | RT |

Un golpe conecta sólo si la cabeza de la raqueta pasa cerca de la pelota dentro de la ventana de timing. El último golpe aparece en el HUD. El estado de la etapa 4 está en `DEVELOPMENT_STATUS.md`.

### Pelota y lanzamientos (pruebas de física)
| Acción | Tecla |
|---|---|
| Saque plano | 1 o Espacio |
| Topspin | 2 |
| Slice | 3 |
| Efecto lateral | 4 |
| Soltar en la zona de servicio | 5 o G |
| Pelota al jugador (para probar golpes) | 6 |
| Reiniciar la pelota | R |

### Cámara y depuración
| Acción | Mouse |
|---|---|
| Rotar | Arrastrar con botón izquierdo |
| Desplazar | Arrastrar con botón derecho |
| Zoom | Rueda |
| Panel de física y superposición | F3 |

Presets de cámara por URL: `?cam=side` (lateral, para ver la pelota), `?cam=top` (vista aérea del lado sur), `?cam=closeup` (cerca del jugador), `?cam=profile` (perfil del jugador, para revisar la postura).

## Arquitectura
Medidas, física, movimiento, render y estado están separados:

- `src/game/court/dimensions.ts`: fuente única de las medidas de la cancha, en metros.
- `src/game/physics/`: física de la pelota, sin dependencias de render ni de React.
  - `ballSimulation.ts`: simulador determinista, paso fijo de 1/60 s con 20 subpasos.
  - `contact.ts`, `courtContacts.ts`, `aero.ts`, `ballParams.ts`, `vec3.ts`.
- `src/game/players/`: jugadores, sin dependencias de React salvo el componente.
  - `movement.ts`: modelo de movimiento puro (`stepMovement`), límites por mitad de cancha.
  - `animation.ts`: máquina de estados con histéresis, mezcla de poses y ángulos del rig.
  - `gait.ts`: marcha con plantado de pies, cinemática inversa de dos huesos.
  - `rig.ts` define las articulaciones. `athlete.ts` genera las mallas y `kit.ts` dibuja los uniformes.
  - `courtMotion.ts` coordina la postura, el apoyo de los pies, las manos, la mirada y los gestos. Usa cinemática inversa para brazos y piernas.
  - `../match/MatchView.tsx` sincroniza los movimientos con el partido y las dos cámaras.
  - `roster.ts` contiene los 24 perfiles y sus atributos.
  - `PlayerCharacter.tsx`: componente que une entrada, movimiento, animación y rig.
- `src/game/input/`: entrada, sin dependencias de React.
  - `inputMath.ts`: zona muerta radial, vector de teclado, mapeo del stick, suma y límite unitario.
  - `bindings.ts`: teclas y botones, como datos.
  - `InputManager.ts`: captura de teclado, lectura de la API Gamepad, salto de flanco.
- `src/game/ball/`: `Ball.tsx` (render alimentado por el simulador), `BallDebug.tsx` (superposición), `ballConfig.ts` (lanzamientos).
- `src/game/Scene.tsx`: escena R3F, cuatro personajes, cámaras.
- `src/stores/`: `physicsStore.ts` (parámetros editables), `gameStore.ts` (sesión, eventos, telemetría).
- `src/components/UI/`: `Hud.tsx` y `DebugPanel.tsx`.
- `tests/physics/`, `tests/players/`, `tests/court.test.ts`: pruebas unitarias.
- `tests/browser/`: pruebas en Chromium headless.

Dependencias principales: React 18, TypeScript, Vite, Three.js 0.164, React Three Fiber 8, Drei 9, Zustand 4. Rapier fue retirado de la trayectoria de la pelota; ver ADR-001 en `DEVELOPMENT_STATUS.md`.

## Build y despliegue
`npm run build` genera `dist/` con archivos estáticos para cualquier hosting estático. El HTML portátil pesa unos 1,73 MB e incluye los 24 personajes.

## Pruebas de movimiento

Ejecutá `npx vitest run tests/players/courtMotion.test.ts` para comprobar la animación de los 24 jugadores, el salto, el aterrizaje y los límites del saque. Para ejecutar toda la suite, usá `npm test`.

## Verificación de Tour 9

Se verificaron la instalación desde el archivo de bloqueo, la compilación, 347 pruebas automatizadas y la auditoría de npm. La auditoría informó cero vulnerabilidades en el momento de la ejecución. Para probar la copa, los controles táctiles, la repetición y la carga del cuadro guardado, ejecutá `python3 tests/browser/copa.py` desde la carpeta del proyecto después de `npm run portable`. Los gestos se probaron con emulación de pantalla táctil en Chromium.

## Notas de verificación
Las pruebas de navegador usan Chromium headless con SwiftShader (render por software). Los FPS que reportan son orientativos. El joystick se prueba con una API Gamepad simulada. No se ha probado con un mando físico.
