> Archivo histórico del proyecto original. Para consultar las funciones, controles y pruebas actuales de Pádel Pro Tour, abre [README.md](README.md).

# PADEL PRO — TODO

## Estado real (revisado en Tour 9.1)

Varios pendientes de las secciones históricas de abajo ya están resueltos en el código, aunque no se habían tachado:

- [x] Devoluciones de la IA: 98–99 % de restos en juego (`ai/reception.ts`).
- [x] Táctil y mando en el partido (`input/touch.ts`, `input/matchPad.ts`).
- [x] Revés que cruza el cuerpo y flexión de rodillas en pelotas bajas (`players/courtMotion.ts`, `back`, `low` y `lunge`).
- [x] Colisión entre jugadores (`players/separation.ts`). Entre rivales no hace falta: cada uno queda a 0,5 m de la red y nunca están a menos de 1 m.
- [x] Sombra de la pelota en el piso (`match/RallyVisuals.tsx`, `spot`) y sombras de los jugadores.
- [x] Tutorial corto (`components/UI/Tutorial.tsx`), nuevo en Tour 9.1.
- [x] Errores realistas por nivel y dobles faltas (`ai/errors.ts`), nuevo en Tour 9.1.

### Pendientes de verdad
- [ ] **Slice**: sigue apareciendo poco (1–4 cada 100 puntos). En parte se debe a que un golpe jugado después del cristal se etiqueta como "Salida de pared" aunque sea un slice.
- [ ] **Salidas de pared**: un tercio de los golpes se juega después del cristal. No hay una cifra de referencia medida para comparar; si se decide bajarlo, hay que hacer que los jugadores tomen antes las pelotas profundas, no forzarlo en la elección del golpe.
- [ ] **Modo práctica por fundamentos** (saque, volea, remate, salida de pared, con precisión y velocidad): no existe.
- [ ] **Carrera con decisiones**: atributos que se suben con un costo, equipamiento con ventajas y desventajas, contratos, calendario y ranking. Hoy la carrera suma XP y copas.
- [ ] **Guardar un partido a medias**: el motor no se puede serializar todavía.
- [ ] **Muñeca con dos grados de libertad**: no verificado.
- [ ] **Accesibilidad del timing**: el aro cambia de color y además se cierra, pero no hay una señal de sonido ni un ajuste de escala de interfaz.
- [ ] **Rendimiento en GPU real y móvil de gama media**: no medido.
- [ ] **Calibrar la física** (restitución, fricción, Magnus, decaimiento del giro) contra datos medidos.
- [ ] **Multijugador online**: no iniciado.

---

## Pendientes históricos

## Partido jugable — pendientes prioritarios
- [ ] **Devoluciones de la IA**: el receptor llega tarde a la pelota del saque y casi nunca devuelve (0,97 contactos por punto, 95 % de dobles botes). Revisar la posición de espera del receptor, la velocidad de reacción y la elección del punto de golpe a baja altura.
- [ ] **Verificar un intercambio humano en el navegador** con una prueba que pulse el golpe en el momento del anillo.
- [ ] **Joystick y táctil en el modo partido** (golpes y comandos al compañero).
- [ ] Contrapared (pared de cristal) y marcador visible de cuándo es jugable.
- [ ] Tutorial corto de los controles.

## Etapa 5 — pendientes (en curso)
- [ ] **Calidad de juego**: que la IA produzca rallies. Elegir inclinación y orientación de la cara por golpe (no fija por perfil), y verificar con el partido headless que la proporción de dobles faltas baja.
- [ ] **Modo partido en el navegador**: integrar `ai/brain.ts` con `PlayerCharacter`, saque humano con tecla, marcador en pantalla, y un estado de partido visible.
- [ ] **Unificar el contacto**: el jugador humano y la IA deben usar el mismo modelo de contacto.
- [ ] Revés que cruce el cuerpo.
- [ ] Colisión entre jugadores.
- [ ] Verificar el partido completo en el navegador con los cuatro personajes.

## Etapa 4 — pendientes (en curso)
- [ ] **Conectar un golpe en el navegador.** Hoy el contacto mínimo medido es de 0,45 m y el alcance es de 0,22 m.
- [ ] **Flexión de rodillas durante el golpe**: bajar la cadera en los golpes bajos (drive, revés, volea baja), para que la cabeza de la raqueta llegue a una pelota que casi toca el suelo.
- [ ] **Altura del feed**: la pelota de alimentación debe llegar a una altura de contacto razonable (0,5 a 1,0 m), no casi en el suelo.
- [ ] Calibrar la ventana de timing con mediciones de contacto reales.
- [ ] Revés que cruce el cuerpo: el brazo de raqueta necesita un grado de libertad lateral o una rotación de torso.
- [ ] Colisión pelota–cuerpo del jugador, para que la pelota rebote en el cuerpo.
- [ ] Muñeca con dos grados de libertad, para remates y víboras naturales.
- [ ] Sombra de la pelota y del jugador sobre la cancha, para leer mejor la posición.
- [ ] Revisar y repetir las pruebas de regresión de las etapas 1 a 3 sobre el build de la etapa 4.

## Etapa 3 — pendientes
- [ ] Soporte GLB/GLTF con AnimationMixer, mapeando las clips al mismo conjunto de estados (ADR-004). Requiere un modelo con licencia.
- [ ] Pantalla de remapeo de teclas y de botones, que edite `bindings.ts`.
- [ ] Probar el joystick con un mando físico y ajustar la zona muerta.
- [ ] Revisar la pose de reposo y la flexión de rodilla con un personaje real.
- [ ] Colisión entre jugadores (cuerpo simplificado), para que no se atraviesen.
- [ ] Cambio de lado o un jugador que pueda ir al lado contrario (si el reglamento lo permite en el modo elegido).

## Física (calibración, prioridad alta)
- [ ] Medir el coeficiente de restitución de una pelota de pádel sobre césped, a varias alturas y velocidades.
- [ ] Ajustar la fricción suelo–pelota con datos de rebote con efecto (combinada ≈ 0,52 hoy).
- [ ] Validar arrastre (Cd), Magnus y decaimiento del giro con trayectorias medidas.
- [ ] Modelar la altura de rebote dependiente del giro.
- [ ] Confirmar restitución y fricción del cristal y de la malla.

## Física: mejoras pendientes
- [ ] Barrido continuo (TOI) si aparecen velocidades mayores a 60 m/s.
- [ ] Porosidad de la malla de 3 a 4 m.
- [ ] Recuperación tras salir de juego, o un estado de juego definido por el marcador (etapa 5).
- [ ] Radio de la pelota como parámetro, con la malla visual sincronizada.

## Etapa 1 (menores)
- [ ] Confirmar alturas de paredes con el reglamento FIP vigente.
- [ ] Revisar sombras de paredes y de la red.
- [ ] Verificar rendimiento en GPU real.

## Etapas 5 a 8
- Etapa 5: cuatro jugadores con IA (compañero y rivales), reglamento, saque, devoluciones y marcador.
- Etapa 6: calidad visual, iluminación, público, cámaras, sonido y presentación; objetivo de 60 FPS en hardware compatible; optimización del bundle; GLB si hay licencia.
- Etapa 7. Tour 9 incorpora progreso con XP, copa corta, medias, parejas, clasificación y guardado entre partidos. Queda pendiente el editor de personajes.
- Etapa 8: backend autoritativo, salas, matchmaking, sincronización, reconexión, pruebas de red y preparación para publicación.
