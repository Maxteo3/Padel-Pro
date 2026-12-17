# Referencias de lógica de pádel (estudio, no código copiado)

Fuentes revisadas (proporcionadas por el usuario):

- **courtsense-1.0.0**: análisis de partidos de pádel con visión por computadora. Lo útil está en
  `court.py` (geometría), `rallies/engine.py` (reglas de punto) y `shots/classify.py` (taxonomía de golpes).
- **padel-online-main**: juego de pádel 3D en TypeScript. Lo útil está en `engine.ts` (roles de la IA,
  posicionamiento, radio de golpe, prioridad, anti-bucle de voleas).
- **hyper-tennis-3d-main**: tenis en 3D. Lo útil está en `TennisAI.js` (dificultad por retardo de reacción
  y error de predicción). Ya lo usamos en `brain.ts`.
- **ball-simulator-main**: generador de video (Remotion). No aplica al juego.

Nota: no se copió código de estos proyectos. Solo se estudió la lógica.

## 1. Reglas de punto: cruce con nuestra implementación

| Caso | courtsense (`decide_point`) | Nuestro motor (`pointRules.ts`) | Reglamento FEP |
|---|---|---|---|
| Segundo bote en el campo rival sin devolución | Pierde el rival de quien golpeó | Igual (`double_bounce`) | Regla 13 b |
| Pelota fuera después del golpe | Pierde quien golpeó | Igual (`out`) | Regla 13 c |
| Golpe que toca la red | Pierde quien golpeó | Igual (`net`) | Regla 13 a |
| Pared o malla del campo rival antes del bote | Pierde quien golpeó (`wall_before_floor`) | Igual (`wall_before_bounce`) | Regla 13 e/f |
| Pared propia (cristal) después del golpe | Pierde quien golpeó, con confianza baja (`own_wall`) | **Distinto**: el cristal propio es válido; solo la malla metálica propia pierde (`own_mesh`) | Regla 13 j y 14 b |
| Pared del rival después de su bote | Devolución válida | Igual | Regla 14 c |

Conclusión: nuestras reglas coinciden con el reglamento donde courtsense es firme. En la pared propia
seguimos el reglamento, no la heurística de courtsense.

## 2. Taxonomía de golpes

courtsense distingue: derecha y revés de fondo, voleas de derecha y de revés, remate (smash, con subtipos
por la pared que lo termina), bandeja, víbora, globo, dejada (`drop_shot`), chiquita y saque.

Tenemos: drive, revés, volea de drive, volea de revés, globo, bandeja, víbora, remate, slice y saque.
**Falta**: dejada (`drop_shot`) y chiquita. Son golpes cortos y lentos cerca de la red. Agregarlos es
barato y mejora el juego de la IA y del humano.

Criterios de clasificación de courtsense (útiles para nuestro `shotSolver`):
- Remate/bandeja: altura de contacto > 1,95 m.
- Remate: velocidad de salida > 22 m/s o caída fuerte. Víbora: velocidad > 15 m/s y lateral > 0,25 m.
- Volea: sin bote previo y sin pared previa, en un intercambio que ya tiene al menos dos golpes.
- Globo: altura máxima > 4 m y elevación > 25°.
- Dejada: velocidad < 9 m/s en la zona de red. Chiquita: velocidad < 13 m/s en la zona de fondo y altura máxima < 1,7 m.

## 3. Lógica de la IA (padel-online)

Ideas que tiene el bot de padel-online:

1. **Roles fijos**: uno queda en la red y el otro atrás. En el saque, el que recibe se reparte un carril.
2. **Posicionarse en el punto de caída predicho**, no perseguir la pelota.
3. **Velocidad según la urgencia**: corre más rápido cuando la pelota viene hacia su lado.
4. **Radio de golpe de 1,85 m** (muy generoso).
5. **Prioridad**: si el humano está más cerca, el bot no golpea (evita el doble toque).
6. **Anti-bucle**: tras dos voleas seguidas en la red, lanza un globo.

Resultados de nuestras mediciones con las ideas 1 y 4 (motor headless, tres semillas):

| Experimento | Golpes por punto | Puntos | Resultado |
|---|---|---|---|
| Base (estado actual) | 2,46 | 576 | Referencia |
| Roles red/fondo en ambos equipos | 2,03 | 502 | **Empeora**. Revertido |
| Roles red/fondo solo en equipo B | 2,28 | 487 | Empeora |
| Roles red/fondo solo en equipo A | 2,23 | 496 | Empeora |
| Alcance de golpe 0,45 m (en vez de 0,32 m) | 2,32 | 387 | Empeora. Revertido |

Interpretación: copiar estas heurísticas tal cual no mejora nuestro juego. Los roles de red necesitan
que el jugador de la red cubra los lobs y que el de fondo llegue a tiempo, y eso implica rehacer la lógica
de quién recibe (`receiverChoice`) y el posicionamiento de los dos. El alcance mayor no sirve porque el
golpe se dispara antes y con el lado de la cara mal, así que el problema no es el radio.

## 4. Qué sigue (en orden)

1. Rehacer la asignación de roles: el jugador de la red y el de fondo se eligen según la altura y la
   dirección de la pelota, y el de fondo cubre los globos. Medir antes de dejarlo.
2. Agregar dejada y chiquita al `shotSolver` y al clasificador de golpes de la IA.
3. Prioridad de golpe entre humano y compañero: el más cercano golpea, el otro cede.
4. Anti-bucle de voleas: después de dos voleas seguidas en la red, la IA lanza un globo.
