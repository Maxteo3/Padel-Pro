> Archivo histórico del proyecto original. Para consultar las funciones, controles y pruebas actuales de Pádel Pro Tour, abre [README.md](README.md).

# PADEL PRO — Development Status

Solo se marca como completo lo implementado y verificado. Cada etapa lista sus limitaciones.

## Resumen

| Etapa | Estado | Versión |
|---|---|---|
| 1. Cancha, render y pelota física básica | Completa | Alpha 0.1 |
| 2. Física de la pelota, giro, colisiones, red, depuración | Completa | Alpha 0.2 |
| 3. Personajes 3D, movimiento, animación, teclado y joystick | Completa, con limitaciones | Alpha 0.3 |
| 4. Golpes e impacto de raqueta | Parcial: mecánica completa y probada en unidad; contacto en navegador no verificado | Alpha 0.4 (en curso) |
| 5. Jugadores, IA, reglamento, marcador | Parcial: partido jugable en el navegador (2 contra 2, saque, puntos, marcador, pausa); la calidad de la IA del compañero y de los rivales sigue baja | Alpha 0.5 (en curso) |
| 6. Calidad visual, público, cámaras, sonido | No iniciada | — |
| 7. Carrera, torneos, guardado | Copa de ocho parejas, XP, estadísticas y guardado local entre partidos | Tour 9 |
| 8. Backend autoritativo, multijugador, publicación | No iniciada | — |


## Tour 9.1 — bucle de juego

Implementado y verificado:
- **Modelo de error por nivel** (`src/game/ai/errors.ts`): saque fuera, a la red o al recuadro equivocado, doble falta, errores a la red, largos y anchos en el intercambio, con más riesgo al atacar, al llegar apurado y en golpes difíciles. Los perfiles de dificultad tienen `serveFault` y `rallyError`, escalados por el control de cada atleta.
- **Bloqueo de rebote de fondo**: el límite de velocidad para devolver una pelota que vuelve del cristal pasó de unos 10 m/s a unos 14 m/s; antes, un resto que pasaba al jugador de la red era casi siempre ganador.
- **Víbora y slice** en situaciones habituales (`src/game/ai/reception.ts`).
- **Métricas**: `scripts/medir-partidos.ts` informa los motivos de fin de punto, el saque según el nivel de quien saca y la proporción de golpes tras la pared, y con `--comprobar` falla si se sale de las bandas objetivo. `metrics/partidos.json` está regenerado con el motor actual.
- **Tutorial de seis pasos** y **copia de seguridad de la carrera** (exportar e importar, con validación).

Verificación: `tsc --noEmit`; `vitest run` con 361 pruebas en 28 archivos (nuevas: `errors.test.ts`, `careerBackup.test.ts`); `npm run medir-partidos -- 12 --comprobar` dentro de banda; pruebas de navegador `tour.py`, `copa.py` y `tutorial.py` contra `Padel-Pro.html`.

Cambios en pruebas existentes: `headlessMatch.test.ts` permite dos horas simuladas (un partido al mejor de 3 dura ahora 60–75 minutos); `liveReturns.test.ts` apaga las faltas del saque de la IA porque mide la devolución del humano; `tour.py` marca el tutorial como visto después de cargar la página.

---

## Decisiones de arquitectura

### ADR-001 — Rapier sale de la trayectoria de la pelota (Etapa 2)

La etapa 1 usaba `@react-three/rapier`. La etapa 2 lo reemplazó por un simulador propio en `src/game/physics/`, porque hacían falta fuerzas aerodinámicas por subpaso, fricción que depende del giro y un contacto de red preciso en la cresta, y la API de Rapier no lo permite sin tocar su ciclo de paso. El núcleo es determinista y probable en Node.

Consecuencias: Rapier se retiró del proyecto y el bundle bajó de unos 3 MB a unos 1 MB. Si la etapa 4 necesita colisiones entre cuerpos, se puede reintroducir sólo para esos cuerpos.

### ADR-002 — Paso fijo con subpasos, sin CCD explícito (Etapa 2)

Paso externo fijo de 1/60 s con acumulador, y 20 subpasos de 1/1200 s. A 60 m/s la pelota recorre 5 cm por subpaso, menos que su diámetro. Las pruebas de tunelado a 50 m/s pasan. Por encima de unos 67 m/s la red podría atravesarse; no es un caso de pádel real.

### ADR-003 — Motor de contactos por impulsos (Etapa 2)

Cada contacto es un impulso sobre una esfera hueca (I = 2/3 m r²). La normal usa la restitución combinada, con cero por debajo de 0,3 m/s para evitar micro-rebotes. La tangencial detiene el deslizamiento en un paso si el cono de fricción lo permite; si no, queda limitada a μ·j_n. Así el giro se genera en el contacto.

### ADR-004 — Personajes con rig procedural, no GLB (Etapa 3)

Los cuatro personajes se construyen con primitivas de three.js (cápsulas, esferas, cajas) con una jerarquía de grupos que hace de esqueleto. Motivos:

- No hay modelos con licencia en el proyecto, y no puedo descargar ni verificar un GLB aquí.
- Un rig procedural permite el control que la etapa necesita: plantado de pies con cinemática inversa, mezcla continua entre estados y ángulos medibles en pruebas.

Lo que queda pendiente: el soporte GLB/GLTF exigido por el documento maestro. La separación está hecha para que sea un cambio local: `rig.ts` construye el esqueleto y `applyRigAngles` traduce los ángulos. La máquina de estados y la marcha no dependen de la malla.

### ADR-005 — Movimiento del jugador como función pura (Etapa 3)

`stepMovement(state, input, dt, params, bounds)` no tiene dependencias de render ni de DOM. Esto permite probar aceleración, frenado, límites y recorrido completo en Node, sin navegador. El componente React sólo lee la entrada, llama a la función y aplica el resultado al rig.

### ADR-006 — Límite de fotograma en el movimiento del jugador (Etapa 3)

El delta de fotograma se limita a 0,1 s antes de mover al jugador. Sin ese límite, un fotograma largo (cambio de pestaña, compilación de shaders) lo teletransportaba contra un muro. La pelota usa 0,25 s; el jugador usa un límite más estricto porque reacciona más rápido a los tirones.

---

## Etapa 3 — Personajes, movimiento y controles — COMPLETA CON LIMITACIONES (Alpha 0.3)

### Implementado

- **Personajes:** cuatro jugadores originales y ficticios (`roster.ts`), con altura, mano dominante, camiseta, shorts, piel, pelo y calzado distintos. El rig tiene pelvis, torso con inclinación, cabeza, dos brazos y dos piernas con cadera, rodilla y pie. La raqueta va en la mano dominante, y un jugador zurdo la sostiene en la izquierda.
- **Movimiento:** aceleración de 8 m/s² y frenado de 12 m/s². Velocidad de carrera de 4,6 m/s y de sprint de 6,0 m/s. Entrada analógica: medio stick camina. Giro del cuerpo hacia la dirección de avance a 9 rad/s. Salto con gravedad, de unos 0,46 m de altura.
- **Límites:** cada jugador queda en su mitad, desde la línea de fondo hasta 0,5 m de la red, y a 0,35 m de las líneas laterales (radio del cuerpo). Al tocar un límite se elimina la velocidad hacia la pared, así que el jugador se desliza por el borde y no se queda pegado.
- **Plantado de pies:** la fase de la marcha avanza con la distancia recorrida, no con el tiempo. Durante el apoyo el pie se mantiene fijo en el suelo; la cinemática inversa de dos huesos calcula rodilla y cadera para que el tobillo llegue a su objetivo.
- **Máquina de estados:** quieto, posición lista, caminando, corriendo, sprint, salto, aterrizaje y recuperación. Histéresis en los umbrales de velocidad para evitar parpadeo. Las poses se mezclan con suavizado exponencial, sin cortes.
- **Controles de teclado:** WASD y flechas para moverse, Shift para sprint, F para saltar.
- **Controles de joystick:** stick izquierdo con zona muerta radial, RB para sprint, A para saltar. Lectura por la API Gamepad, con mapeo estándar.
- **Telemetría:** posición, velocidad, estado, fuente de entrada, en el HUD a 5 Hz.
- **Cámaras de verificación:** `?cam=side`, `?cam=top`, `?cam=closeup` y `?cam=profile`.

### Verificación

| Comprobación | Resultado |
|---|---|
| `tsc --noEmit` | Pasa |
| `vitest run`: 117 pruebas en 7 archivos | Pasan |
| `vite build` | Compila, bundle 1,0 MB |
| `stage1_smoke.py` (regresión) | Pasa |
| `stage2_checks.py` (regresión) | Pasa |
| `stage3_checks.py keyboard` (navegador) | Pasa: el jugador aparece en posición lista, D lo mueve hacia +x, W hacia la red, la animación entra en caminar o correr, al soltar vuelve a quieto, F salta y aterriza, y queda dentro de la mitad |
| `stage3_checks.py gamepad` (navegador, API mockeada) | Pasa: stick izquierdo mueve hacia +x, el HUD reporta la fuente gamepad, el botón A salta |

Pruebas unitarias destacadas (en `tests/players/`):

- **Recorrido completo:** un controlador de llegada visita una cuadrícula de 5 × 5 puntos que cubre toda la mitad del jugador, desde la línea de fondo hasta la red y de lado a lado. Verifica límites y red en cada paso. Pasa.
- **Plantado de pies:** con velocidad constante el pie de apoyo no se desplaza más de 1e-9 m entre muestras consecutivas.
- **Cinemática inversa:** la rodilla y la cadera reproducen el objetivo del tobillo con error menor a 1e-6 m.
- **Límites:** nunca cruza la red ni las líneas, y se desliza por los bordes.
- **Salto:** la altura máxima coincide con v²/(2g) dentro de discretización.
- **Entrada:** zona muerta radial, sin deriva, mapeo del stick, teclas opuestas se cancelan, diagonal no más rápida que el eje.

Las capturas están en `docs/screenshots/`.

### Corrección de errores encontrados durante la verificación

- **Raqueta invisible desde algunos ángulos:** la cara era una superficie de una sola cara. Ahora tiene doble cara.
- **Brazo de raqueta fijo en el derecho:** un jugador zurdo tenía los ángulos en el brazo equivocado. El rig ahora asigna el brazo de raqueta según la mano dominante.
- **Teletransporte con fotogramas lentos:** el jugador recorría la cancha en un fotograma largo. Ver ADR-006.
- **Pruebas mal planteadas:** varias pruebas medían contra la red en lugar de la aceleración, y la de deslizamiento de pie comparaba muestras de apoyo con muestras de vuelo. Corregidas, no el modelo.

### Limitaciones conocidas

- **Sin GLB:** los personajes son primitivas procedurales. El soporte GLB/GLTF queda para una etapa de calidad visual (ver ADR-004).
- **Sin golpes:** la raqueta se muestra pero no golpea nada. Llega en la etapa 4.
- **Sin colisión pelota–jugador:** el jugador atraviesa la pelota. Llega en la etapa 4.
- **Sin colisión entre jugadores:** el jugador controlado atraviesa a sus compañeros y rivales.
- **Solo la mitad propia:** el jugador controlado no puede cruzar la red. Cambiar de lado no existe todavía.
- **Compañeros y rivales estáticos:** esperan en posición lista hasta la etapa 5 (IA).
- **Joystick probado con API simulada:** la prueba mockea `navigator.getGamepads`. No se probó con un mando físico. El mapeo es el estándar, pero hay que verificarlo con hardware.
- **Mapeo de teclas:** los controles están en un objeto de configuración (`bindings.ts`). No hay pantalla de remapeo todavía, aunque el documento maestro la pide.
- **Gestos cortos:** un toque de botón más corto que un fotograma no se detecta. A 60 FPS es poco probable; con render lento sí puede pasar.
- **Pose de reposo:** la inclinación y la flexión de rodilla son valores de partida. Revisarlas con un personaje real.
- **Rendimiento:** las mediciones son de render por software. Hay que medir en GPU real.

---

## Etapa 2 — Física de la pelota — COMPLETA (Alpha 0.2)

Resumen de lo implementado y verificado:

- Dinámica: gravedad, arrastre cuadrático, Magnus con `S = R|ω|/|v|`, decaimiento del giro.
- Contactos por impulsos con fricción de Coulomb en el punto de contacto. Suelo, cristal, malla y red (cara y cresta).
- Eventos de impacto y de salida de cancha.
- Lanzamientos con efecto (1–5), panel de depuración con telemetría y sliders, superposición de trayectoria, velocidad, giro y contactos.
- 33 pruebas de física y 12 de cancha, en la suite actual junto con las de la etapa 3.

Limitaciones vigentes (ver `TODO.md`): fricción del suelo sin calibrar (combinada ≈ 0,52, quita hasta 5 m/s horizontales en un impacto de 5,6 m/s), arrastre y Magnus con valores de partida, rebote sin efecto sobre la altura, malla sin porosidad.

## Etapa 1 — Cancha, render y pelota básica — COMPLETA (Alpha 0.1)

- Cancha de 20 × 10 m con líneas, red con malla, banda y postes, paredes de cristal y malla, iluminación, gradas y cielo.
- Alturas de paredes (3 m cristal, 4 m total): valores de trabajo, a confirmar con el reglamento FIP vigente.

## Desviaciones del documento maestro

- **Tailwind CSS:** no incluido. Los estilos son CSS simple.
- **Rapier:** retirado de la trayectoria de la pelota (ADR-001).
- **GLB/GLTF:** pendiente (ADR-004).
- **Remapeo de controles desde la interfaz:** pendiente, la configuración es de datos.
- **Estructura de carpetas:** `src/game/{physics,ball,players,input,court}`, `src/components/UI`, `src/stores`, `tests/{physics,players,browser}`. Las de etapas posteriores se crean cuando corresponda.


---

## Etapa 4 — Golpes e impacto de raqueta — PARCIAL (Alpha 0.4, en curso)

### Implementado
- **Ocho golpes** (`shots/shotProfiles.ts`): drive, revés, volea de drive, volea de revés, globo, bandeja, víbora y remate. Cada uno tiene duración, momento de contacto, ventana de timing, inclinación objetivo de la cara, potencia y efecto (brushing).
- **Timing y punto dulce** (`shots/timing.ts`): perfecto, bueno, tardío, adelantado y fallo de contacto. Cada categoría escala la potencia y añade error angular.
- **Impacto** (`shots/impact.ts`): velocidad de salida de la componente normal (velocidad de la raqueta + restitución), dirección con error por timing, brushing que añade efecto según Δω = −(n × Δv_t)/(kR). La normal y la velocidad de la cabeza salen de la geometría real del rig, no de una trayectoria escrita.
- **Detección continua** (`shots/contactDetection.ts`): distancia mínima entre el segmento recorrido por la pelota y la cabeza de la raqueta, con movimiento de ambas. Controlador de golpe con ventana de contacto y un solo impacto por swing.
- **Simulador**: `applyRacketHit` aplica el resultado del golpe y registra el evento; `previousPosition` da el punto de partida del segmento.
- **Controles**: J drive, K revés, L volea de drive, H volea de revés, I globo, O bandeja, P víbora, U remate. Joystick: X, B, Y y RT.
- **HUD**: último golpe con contador, timing, punto dulce, velocidad de salida y rpm.
- **Lanzamiento de alimentación** (tecla 6): pelota dirigida al jugador controlado, que bota cerca de su zona de drive.
- **Correcciones**: el brazo de raqueta quedó del lado equivocado (un diestro la sostenía en +x; en el rig corregido queda en −x). Los relojes de la pelota y del jugador usan ahora el mismo límite de 0,1 s, porque con render lento se desincronizaban y el golpe nunca podía coincidir.

### Verificación
| Comprobación | Resultado |
|---|---|
| `tsc --noEmit` | Pasa |
| `vitest run`: 146 pruebas en 8 archivos (29 nuevas en `tests/shots/`) | Pasan |
| `vite build` | Compila |
| Pruebas de regresión de etapas 1, 2 y 3 | Pasaron antes de la etapa 4; no se reejecutaron tras los cambios de tiempo |
| `stage4_checks.py` (navegador) | Pasa en lo que es verificable: la pelota de alimentación se lanza, J inicia el golpe, el HUD registra el resultado, sin errores de página ni de consola. **No se logró un golpe que conecte.** |

Pruebas unitarias destacadas: impacto frente a raqueta quieta, con raqueta en movimiento, con pelota que se aleja, con cara invertida; globo que eleva y remate que baja según la inclinación; brushing hacia arriba da topspin (ω.x > 0) y hacia abajo da backspin; timing tardío, adelantado y fallo dan menos velocidad que el perfecto; punto dulce; determinismo con RNG inyectado; detección de una pelota que cruza la raqueta entre muestras; un solo impacto por swing; convención de la muñeca.

### Por qué no conecta todavía en el navegador (medido)
Se instrumentó temporalmente la distancia mínima entre la cabeza de la raqueta y la pelota, y se revirtió en cada caso:

- Primera medición: distancia mínima 0,53 m. La cabeza estaba unos 0,3 m por encima de la pelota.
- Pose de drive recalibrada (arm 0,2, elbow 0,5): distancia mínima 0,68 m con la pelota desalineada en x (feed mal calibrado), y luego 0,45 m con la alineación corregida.
- En la última medición la pelota estaba a 0,24 m de altura, casi tocando el suelo, y la cabeza a 0,79 m.

Causa: la cinemática del brazo no baja la cabeza por debajo de unos 0,47 m sin flexionar las rodillas durante el golpe, y la pelota de alimentación llega baja, casi al suelo, en la zona de contacto. Ajustar más la pose sin modelar la flexión de rodillas sería seguir adivinando.

### Limitaciones conocidas
- **Revés**: el brazo de raqueta no cruza el cuerpo, así que el contacto del revés queda del lado de la raqueta. Es una aproximación, no un revés real.
- **Sin flexión de rodillas en el golpe**: la altura de contacto está limitada por la cinemática del brazo (ver arriba).
- **Sin colisión pelota–cuerpo**: la pelota atraviesa el cuerpo del jugador.
- **Muñeca de un grado**: la orientación de la cara usa un único giro sagital. Los remates y víboras necesitan ángulos extremos, y se verán poco naturales.
- **Brushing y efecto**: el modelo de brushing es un valor de partida, sin calibración con datos reales.

---


---

## Etapa 5 — Jugadores con IA, reglamento, saque, marcador y partidos — PARCIAL (Alpha 0.5, en curso)

### Implementado (lógica pura, sin navegador)
- **Marcador** (`rules/scoring.ts`): puntos 0-15-30-40, deuce y ventaja, punto de oro opcional, juegos a 6 con dos de diferencia, tie-break clásico a 7 al 6-6, tie-break de partido a 10 como tercer set opcional, sets a 1, 2 o 3 ganadores. Rotación del saque por juegos entre equipos, alternancia de los dos jugadores de cada pareja, tie-break con cambio de sacador cada dos puntos, lado del saque según el puntaje.
- **Reglas del punto** (`rules/pointRules.ts`): caja de saque diagonal entre red y línea de servicio, let por red, falta de saque, doble bote, bote en el propio lado tras el golpe, red y salida con decisión por quien devolvió la pelota.
- **Flujo del partido** (`match/matchFlow.ts`): primer y segundo saque, doble falta, let con el mismo intento, punto asignado, registro de puntos, fin del partido.
- **Cerebro de la IA** (`ai/brain.ts`): seis perfiles de dificultad (reacción, error de timing, error de posición, error de apuntado, agresividad), predicción de trayectoria con rebotes, punto de golpe, balística, elección de golpe y de objetivo, saque a la caja diagonal, generador aleatorio determinista.
- **Contacto asistido** (`match/assistedRacket.ts`): posición de la cabeza y normal de la cara a partir de la misma cinemática del rig. Lo usan los jugadores de la IA y, en modo partido, el jugador humano.
- **Partido completo headless** (`match/headlessMatch.ts`): cuatro jugadores con IA, pelota con la simulación real, movimiento real, reglas reales, sin renderer. Corre hasta un ganador. Contacto confirmado en el mínimo de distancia, no en el primer instante dentro del alcance. Buscador de tiro con la misma resistencia del aire que la simulación, que pasa la red con margen y cae en el objetivo.

### Verificación
| Comprobación | Resultado |
|---|---|
| `tsc --noEmit` | Pasa |
| `vitest run`: 187 pruebas en 11 archivos (incluye 28 de reglas y marcador, 7 de la IA, 6 de partido completo y de buscador) | Pasan |
| `vite build` | Compila |
| Partido completo headless, 3 semillas | Terminan con ganador, marcador consistente, determinista para una semilla |

Lo que la prueba de partido garantiza: que el partido termina, que el marcador es consistente y que es reproducible. **No garantiza que el juego sea bueno.**

### Lo que NO funciona todavía
- **Calidad de juego:** en las tres semillas, casi todos los puntos terminan en doble falta de saque. Los rallies son raros. Causa identificada: la IA usa la normal de salida del buscador como normal de la cara de la raqueta, pero la raqueta tiene su propia inclinación fija (`facePitch`). Con ángulos de elevación altos, la velocidad relativa deja de ser de acercamiento y el impacto se descarta. Arreglarlo necesita que la IA elija inclinación y orientación de la cara por golpe, y eso es un cambio de diseño.
- **Sin modo partido en el navegador:** no hay integración de la IA con `PlayerCharacter`, ni marcador en pantalla, ni saque humano con tecla. Los cuatro personajes siguen quietos en posición lista.
- **Dos modelos de contacto:** en el navegador el golpe del jugador usa la cinemática del rig (etapa 4, aún no conecta de forma confiable); en el partido headless usa el contacto asistido. Hay que unificarlos.
- **Revés y lados:** el contacto asistido de revés no cruza el cuerpo, igual que en la etapa 4.
- **Colisión entre jugadores:** ninguno de los modelos la tiene.

---


---

## Partido jugable en el navegador (Alpha 0.5, en curso)

Inspirado en la descripción pública de Padel Legends (PadelCompass): 2 contra 2 con compañero de IA, dos rivales, formatos corto (3 games) y set (6 games + tie-break), tres niveles (Locker, Herausfordernd, Gnadenlos), anillo de timing, comandos al compañero, pausa con Esc. No se copió código ni recursos de ese juego: los controles y el flujo son un diseño propio que reproduce la lista de funciones pública.

### Qué hay en el navegador
- Menú con formato, rival, modo de apuntar y empezar partido.
- Cancha 3D con los cuatro jugadores dibujados desde el motor del partido, y la pelota.
- Marcador (sets, games, puntos y quién saca), feed de puntos con su motivo (falta de saque, doble bote, red, fuera), y texto del timing del último golpe.
- Saque del jugador: al empezar el partido el jugador saca; el anillo indica el momento de pulsar Espacio. Si no pulsa a tiempo, el saque se hace automáticamente.
- Golpes: Espacio o clic (golpe normal, con apuntado por mouse o automático), Shift (globo o bandeja según la altura), Ctrl (slice o víbora).
- Compañero: Q lo manda a la red, E lo manda atrás (la orden dura hasta el final del punto).
- Pausa con Esc: seguir jugando, cambiar el apuntado, terminar partido.
- Pantalla final con el resultado y opción de otro partido.
- Modo de pruebas de física (presets, panel de depuración) se mantiene con `?modo=pruebas`.

### Motor
- `MatchEngine` (`src/game/match/MatchEngine.ts`): un partido de cuatro jugadores en pasos fijos de 1/60 s. El jugador A0 lo controla una persona; los demás, la IA. Pelota con la simulación real, movimiento real, reglas reales y marcador.
- Contacto confirmado en el mínimo de distancia entre la cabeza de la raqueta y la pelota.
- Cada golpe apunta con un buscador de tiro que usa la misma resistencia del aire que la simulación, y corrige la normal para que la salida real, incluida la transferencia tangencial de la raqueta, sea la deseada.
- Orientación de la cara por el lado de la pelota, o por la velocidad de acercamiento cuando la pelota está en el centro de la cabeza.
- La IA predice la trayectoria con arrastre y busca golpear en altura de cintura o baja, después de un bote.
- Formato corto (`SHORT_FORMAT`): un set a 3 games, sin tie-break. Set de 6 games con tie-break clásico.
- Dificultad del menú mapeada a los perfiles de la IA.

### Verificación
| Comprobación | Resultado |
|---|---|
| `tsc --noEmit` | Pasa |
| `vitest run`: 193 pruebas (incluye 6 del motor para el camino del jugador, 28 de reglas, 7 del cerebro de la IA, partido headless completo) | Pasan |
| `vite build` | Compila |
| `tests/browser/stage5_partido.py` (navegador) | Pasa: menú, inicio, marcador, saque automático, puntos reportados, pausa y reanudación, sin errores de página ni consola |

Lo que el navegador NO verificó: que el jugador humano conecte un golpe. La prueba pulsa Espacio una vez, en el momento equivocado, y no comprueba un intercambio.

### Lo que NO está todavía (y es importante)
- **Calidad de la IA del compañero y de los rivales: baja.** Medido en el motor final (dos semillas, partido completo): 0,97 contactos por punto, y el 95 % de los puntos terminan en doble bote. La IA saca bien, pero casi nunca devuelve. El receptor llega tarde o en la posición equivocada a la pelota que sale del saque. Es el problema principal de jugabilidad.
- **Sin pared de cristal (contrapared)**, sin tutorial, sin highlights, sin golpe legend, sin tipos de raqueta.
- **Control por joystick y táctil en el partido:** el joystick mueve al jugador, pero los golpes y los comandos del compañero no están conectados al mando en el modo partido. Táctil no hay.
- **Dos modelos de contacto:** en el partido el golpe usa el contacto asistido (la cabeza de la raqueta sale de la cinemática, no de la animación del rig). La pose del rig sigue sin conectar de forma confiable en la etapa 4.
- **Revés que no cruza el cuerpo** y **colisión entre jugadores** siguen sin estar.
- **Verificado en el navegador solo la parte de inicio y puntos;** los intercambios humanos no se midieron.

---


---

## Anillo de timing en la cancha (Alpha 0.6)

Cambio pedido por el usuario a partir del video de referencia:

- **El anillo está en el suelo**, en el punto donde la pelota se va a golpear. Un anillo blanco fijo marca el objetivo, y un anillo cian exterior se cierra hacia él.
- **Empieza cuando el rival golpea la pelota** (o cuando el rival saca), con el anillo exterior grande (3 veces el interior).
- **Se presiona cuando el anillo exterior toca el interior**: ese instante es el contacto ideal. El timing se mide contra ese instante.
- **Saque del humano**: el saque está listo, empieza el anillo; el lanzamiento (toss) lo hace el humano al pulsar. Si no pulsa en 5 s, el saque se hace solo y sale tarde.
- Un anillo tenue marca los pies del humano.

### Verificación
| Comprobación | Resultado |
|---|---|
| `tsc --noEmit` | Pasa |
| `vitest run`: 194 pruebas | Pasan (incluye: el anillo de la devolución empieza en el golpe del rival y su progreso solo baja; el saque del humano espera la pulsación) |
| `vite build` | Compila |
| Navegador: anillo del saque | Visible en el suelo al empezar el partido |
| Navegador: anillo de la devolución | **No visto en el navegador.** Está verificado en la prueba del motor, pero en esta sesión no se capturó una devolución del rival hacia el humano |

### Lo que sigue pendiente
- La calidad de las devoluciones de la IA: sigue siendo baja (0,97 contactos por punto, 95 % de dobles botes). Sin devoluciones, el anillo de la devolución casi no se muestra.
- Verificar en el navegador un intercambio completo con el anillo de la devolución.


---

## Ajustes de IA y golpeo (Alpha 0.6, en curso): resultado honesto

Pedido del usuario: que la IA no camine todo el tiempo y que el golpeo funcione como en el video.

### Lo que se cambió
- **Objetivos estables**: un destino solo cambia si se mueve más de 0,3 m (antes se recalculaba cada paso).
- **Llegada suave**: velocidad deseada proporcional a la distancia, con zona muerta de 0,12 m. Antes había sobrepaso y correcciones constantes.
- **Dirección de la pelota para el equipo receptor**: el equipo que recibe lo decide el sentido de la pelota, no el primer bote previsto, que cambiaba cerca de la red.
- **Compañero en saque**: solo se pre-posiciona el receptor del lado del saque; el otro se queda en su lugar.
- **Posicionamiento automático**: la posición de golpe se calcula con la misma cinemática de la raqueta del golpe elegido (cabeza de la raqueta sobre la pelota). El humano camina sola a esa posición cuando el anillo está activo y no mueve el personaje; la IA va a esa posición.
- **Golpe decidido con la pelota real**: la IA busca, en cada paso, el instante futuro en que la pelota pasa por la cabeza de la raqueta, y programa el golpe para ese instante. Solo mira instantes futuros.
- **Alcance de contacto**: de 0,22 m a 0,32 m.

### Lo que se midió (motor final, tres semillas)
| Métrica | Antes | Ahora |
|---|---|---|
| Movimiento durante rallies (fracción de pasos) | 38–51 % | 40–53 % (sin mejora) |
| Golpes por punto | 0,97 | 1,00–1,03 (sin mejora) |
| Puntos que terminan en doble bote | 95 % | 95 % (sin mejora) |

### Lo que NO está resuelto
- **Las devoluciones de la IA siguen sin conectar.** La causa actual es la precisión del instante del golpe: la pelota se mueve unos 0,16 m por cada paso de 0,02 s, y el golpe programado queda 0,28–0,40 m de la cabeza de la raqueta en el contacto. Hace falta afinar la predicción con el efecto (topspin, Magnus) o un ajuste en lazo cerrado del instante, en vez de un solo disparo por golpe.
- **El movimiento durante los rallies sigue alto** porque los receptores persiguen una pelota que no logran golpear. Debería bajar cuando haya devoluciones.
- **El anillo del humano usa la misma predicción** y tiene el mismo desfase de unos 0,2–0,3 m en el contacto. No se verificó un golpe humano exitoso en el navegador.

### Verificación
- `tsc --noEmit`: pasa.
- `vitest run`: 194 pruebas pasan.
- `vite build`: compila.
- `tests/browser/stage5_partido.py`: pasa (menú, inicio, marcador, saque, puntos, pausa, sin errores).


---

## Ritmo de la pelota y movilidad (Alpha 0.7, en curso)

### Cambios
- **Ritmo por dificultad**: tope de velocidad de los golpes de la IA (`maxDriveSpeed` en `brain.ts`): principiante 11 m/s, aficionado 13, intermedio 15, avanzado 17, profesional 19, élite 22. Se aplica a los golpes de fondo y al saque de la IA.
- **Movilidad**: aceleración 8 → 12 m/s², frenado 12 → 14 m/s², velocidad de carrera 4,6 → 5,0 m/s, sprint 6,0 → 7,0 m/s, giro 9 → 12 rad/s. Afecta a jugador e IA.
- **Punto de contacto en lazo cerrado**: el golpe de la IA se programa para el instante en que la pelota está delante de la cara de la raqueta (cabeza + normal × 0,15 m), no en el centro de la cabeza.

### Medido (motor final, tres semillas)
| Métrica | Antes | Ahora |
|---|---|---|
| Velocidad de la pelota en rally (máx / media) | 12 / 6,5 m/s | 12 / 6,5 m/s |
| Golpes por punto | 0,97 | 1,01–1,06 (solo saques) |
| Puntos que terminan en doble bote | 95 % | 95 % |
| Movimiento durante rallies | 38–51 % | 36–54 % |

### Diagnóstico nuevo
- La pelota ya es lenta; la velocidad no era el problema.
- La cinemática de la cabeza de la raqueta es correcta (compensaciones verificadas para ambos lados).
- Causa encontrada: el golpe se programaba cuando la pelota pasaba por el centro de la cabeza, y en ese momento el lado de la cara queda indefinido. Pasado ese punto, el impacto se rechaza porque la pelota se aleja de la cara.
- Con el cambio al punto delante de la cara, **ya no hay ningún impacto de receptor en el rally**: la decisión en lazo cerrado no produce candidatos de golpe. Es el siguiente punto a resolver, y no está resuelto.

### Lo que sigue
1. Hacer que la decisión en lazo cerrado genere candidatos de golpe también con el punto delante de la cara (verificar que `p.plan` y la ventana de contacto se cumplan).
2. Medir de nuevo devoluciones por punto y doble bote hasta que haya intercambios reales.
3. Recién después: ajustar la dificultad con partidos reales y el anillo del humano con la misma geometría.

### Verificación
- `tsc --noEmit`: pasa.
- `vitest run`: 194 pruebas pasan.
- `vite build`: compila.
- `tests/browser/stage5_partido.py`: pasa.


---

## Devoluciones de la IA (Alpha 0.8, en curso)

### Causas corregidas
1. **Predicción de la pelota**: el predictor aproximado se equivocaba hasta 0,77 m después de un bote (no modelaba la fricción ni el efecto). Ahora la predicción es una copia exacta de la simulación real (`src/game/match/ballPrediction.ts`): error 0,0000 m en la comparación, incluidos efecto y botes. Se recalcula cada 0,1 s y después de cada golpe, y se reubica en el tiempo (la simulación es determinista).
2. **Punto de contacto**: la búsqueda del contacto se hacía contra el centro de la cabeza, donde el lado de la cara no se puede determinar. Ahora se hace contra un punto delante de la cara; el impacto sigue usando el centro real.
3. **Error de timing**: se sorteaba en cada replanificación. Ahora se sortea una vez por golpe, y la dispersión baja por nivel (0,05 s principiante a 0,004 s élite).
4. **Error de posición**: el desvío sumado al objetivo era mayor que el alcance del golpe (0,32 m). Bajó por nivel (0,3 m principiante a 0,015 m élite).

### Medido (motor, tres semillas, 68 puntos)
| Métrica | Antes | Ahora |
|---|---|---|
| Puntos con ≥ 2 golpes | ~25 % | 43 % |
| Puntos con ≥ 4 golpes | ~10 % | 24 % |
| Puntos con ≥ 6 golpes | ~0 % | 7 % |
| Golpes por punto (promedio) | ~1 | 2,4 |
| Golpes de la IA dentro del alcance en el contacto | — | 21 de 27 (mediana 0,24 m) |
| Costo del motor por paso | — | 0,57 ms |

### Pendiente
- **Movimiento durante los rallies ~50 %**: los receptores siguen corriendo mientras persiguen la pelota, y los jugadores que no golpean deberían quedarse quietos. No resuelto.
- **Calidad de la devolución**: la mitad de los golpes que no son devolución limpia sale o cae en la red. Hay que ajustar la dirección de salida de la devolución.
- **Anillo del humano**: usa la misma predicción exacta, pero no se verificó en el navegador.

### Verificación
- `tsc --noEmit`: pasa.
- `vitest run`: 196 pruebas, pasan (incluye 2 de predicción exacta).
- `vite build`: compila.
- `tests/browser/stage5_partido.py`: pasa. Se ajustó la comprobación para aceptar un resultado de saque ("Falta" o "Punto") como progreso del partido. Antes exigía "Punto", y el saque automático del humano sale tarde y da falta; eso es el comportamiento correcto del juego.


---

## Movimiento y receptor (Alpha 0.9, en curso)

### Cambios
- **Receptor fijo por golpe**: antes el compañero más cercano al punto de intercepción cambiaba cada paso, y los dos corrían. Ahora se elige una vez después de cada golpe.
- **Histéresis de llegada**: un jugador que llegó se queda quieto hasta que el objetivo se aleja más de 0,3 m (antes frenaba y volvía a arrancar a 0,12 m).
- **Desvío de posición** (la imprecisión por nivel) se actualiza cada 1,5 s y no cada 0,5 s.

### Medido
- Movimiento durante rallies: 40–50 % (sin mejora clara). Los jugadores que están en su objetivo siguen moviéndose; la causa no está aislada.
- Golpes por punto: 2,3–2,6 (sin cambio significativo).

### Pendiente (no resuelto, lo que el usuario reporta como malo)
- **Devoluciones**: el usuario midió 2 de 20 en su prueba. Nuestra métrica (puntos con ≥2 golpes) es más alta, pero la tasa de devolución limpia de la IA sigue siendo baja. Hay que aumentar la precisión del golpe y la calidad de la dirección de salida.
- **Articulaciones**: en la captura de un rally, las figuras casi no se flexionan y la raqueta queda pegada a la cadera. Falta un pase sobre el rig: brazo con cinemática inversa, raqueta sujeta a la mano, flexión de rodillas y pose de golpe.
- **Movimiento**: ver arriba. Falta una traza fina de los jugadores que no golpean.

### Verificación
- `tsc --noEmit`: pasa.
- `vitest run`: 196 pruebas, pasan.
- `vite build`: compila.
- `tests/browser/stage5_partido.py`: pasa.


---

## Reglas de botes, paredes y malla (Alpha 1.0, en curso)

Fuente: Reglamento de Juego FEP (Calgary 2008, revisión 1 de 2010). Se leyó el PDF completo.

### Lo que dice el reglamento y cómo quedó
- **Bote**: la pelota puede botar una vez en cada campo. Pierde el punto quien deja que bote por segunda vez sin devolverla (regla 13 b). **Ya estaba bien implementado**: en el análisis de partidos, cada punto terminado en "doble bote" tuvo exactamente dos botes físicos separados por unos 1,1 s; no hay doble conteo ni microbotes (mínimo 0,83 s). El texto del feed decía "doble bote" y se cambió a **"segundo bote sin devolver"** para que coincida con la regla.
- **Paredes y malla** (no estaban implementadas; el motor ignoraba todos los impactos con cristal y malla):
  - Regla 13 e/f: el golpeador que hace tocar la pelota en una pared o malla del campo contrario **antes** de que bote allí, pierde el punto. Motivo nuevo: "pared antes del bote".
  - Regla 13 j: tocar la malla metálica del propio campo después del golpe, pierde el punto ("malla propia"). El cristal propio está permitido (regla 14 b).
  - Regla 14 c: después de que bote en el campo contrario, tocar cualquier pared o malla es **devolución válida**. Está implementado así.
  - Regla 7 (saque): tocar cualquier pared o malla antes de que el saque bote en el recuadro es falta. Tocar la malla metálica después del bote en el recuadro y antes del segundo bote también es falta. Tocar el cristal después del bote está permitido.
- **Let con red** (regla 9 a) y **segundo bote** (13 b) ya estaban implementados.

### Verificación
- `tests/rules/walls.test.ts`: 7 pruebas, una por cada caso anterior. Pasan.
- `vitest run`: 203 pruebas, pasan.
- `tsc --noEmit`: pasa. `vite build`: compila.
- `tests/browser/stage5_partido.py`: pasa.

### Limitación importante (pendiente)
- **La IA casi no usa las paredes.** En dos partidos de prueba hubo 6 impactos con cristal y ninguno con malla. Por eso las reglas nuevas casi no se disparan en los partidos de la IA. Jugar con rebotes en las paredes (que el reglamento permite y que el usuario pidió) requiere que la IA elija golpes contra la pared como opción táctica. No está hecho.
- Las reglas de paredes solo se verificaron con pruebas unitarias sobre el estado de las reglas; no se midió un intercambio con pared en el navegador.
