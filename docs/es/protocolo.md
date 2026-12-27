# El protocolo MIDI

[English](../en/protocol.md) · Español · [Inicio](../../README.es.md)

> **Cómo leer las marcas.** **[VT40X]** comprobado en un VT40X real. **[Oficial]** según documentación de VOX. **[Terceros]** según otro proyecto; aquí no se comprobó. **[Sin probar]** suposición, deducción o función que falta probar en un ampli.

La fuente principal es el documento oficial de VOX, versión 1.0 del 31 de julio de 2015 ([fuentes](fuentes.md)). Salvo que se indique otra cosa, lo que sigue es **[Oficial]**. Los números de mensajes y posiciones están en hexadecimal.

## Forma de los mensajes

Todos son SysEx: `F0 42 30 00 01 34 <función> <datos> F7`.

| Función | Sentido | Qué hace | Estado aquí |
|---|---|---|---|
| `12` | PC → ampli | Pide el modo actual. Responde `42 mm pp` | [VT40X] |
| `10` | PC → ampli | Pide el sonido actual. Responde `40` + programa | [VT40X] |
| `1C 00 pp` | PC → ampli | Pide un programa del usuario. Responde `4C 00 pp` + programa | [VT40X] |
| `1C 01 pp` | PC → ampli | Pide un programa de fábrica | [Sin probar] |
| `31 00 pp` | PC → ampli | Pide datos personalizados (0 a 3). Responde `65 00 pp` + datos | [VT40X] |
| `40` + programa | PC → ampli | Carga un programa completo en el sonido actual, sin guardarlo | [VT40X] |
| `4C 00 pp` + programa | PC → ampli | Guarda un programa en la memoria interna | [Sin probar] |
| `65 00 pp` + datos | PC → ampli | Guarda datos personalizados | [Sin probar], sin implementar |
| `11 00 pp` | PC → ampli | Guarda el sonido actual en un espacio. Responde `21` o `22` | [Sin probar], sin implementar |
| `41 id sub lo hi` | Ambos | Cambia un parámetro, o avisa que cambió | [VT40X] |
| `4E mm pp` | Ambos | Cambia de modo o programa, o avisa que cambió | [Sin probar], sin implementar |
| `23` | Ampli → PC | Recibido | [VT40X] |
| `24` / `26` | Ampli → PC | Error en los datos / error de formato | [Sin probar] |

- `pp` va de 0 a 7 para los espacios A1 a B4. `mm` es 0 usuario, 1 fábrica, 2 manual.
- En `41`, el valor usa 14 bits: `lo` lleva los 7 bajos y `hi` los 7 altos. Por ejemplo, 10 Hz son 10000 mHz, que se envían como `10 4E`.

### Lo que el ampli avisa por su cuenta

Según el documento oficial, el ampli envía solo tres avisos sin que se los pidan: `41` cuando se mueve un control en el panel, `4E` cuando se cambia de modo o de programa, y `21` cuando termina un guardado hecho desde el panel. **[Oficial]**

No describe ningún mensaje con el nivel de audio, el afinador ni las notas tocadas, y el USB del VT40X no trae audio. Un dibujo puede seguir los ajustes, pero para reaccionar a lo que se toca hace falta otra entrada de sonido en el PC.

## Empaquetado de 7 bits

Un programa ocupa 62 bytes. MIDI solo admite 7 bits por byte, así que cada grupo de hasta 7 bytes viaja precedido por uno que reúne sus bits altos; el bit 0 es el del primer byte. Los 62 bytes se convierten en 71.

Decodificar y recodificar los 8 programas y el sonido actual de un VT40X devuelve los mismos bytes. **[VT40X]**

Esto explica tres rarezas descritas por otros proyectos, que trabajaban sobre los bytes empaquetados **[Sin probar: deducción]**:

- Los «bytes desconocidos, casi siempre 00» son los bytes de bits altos.
- El «desplazamiento» de 80 del primer control del pedal 2 es el bit alto de ese valor.
- Los «saltos» cada 128 en frecuencias y tiempos son el paso de `lo` a `hi`.

## Contenido de un programa

Posiciones en los 62 bytes ya desempaquetados.

| Posición | Contenido | Valores | `41` id, sub |
|---|---|---|---|
| `00`–`0F` | Nombre | ASCII `20`–`7E` | `00`, 0–F |
| `10` | Reducción de ruido | 0–100 | `01`, `00` |
| `11` | Efectos activos | bit 1 pedal 1, bit 2 pedal 2, bit 4 reverb | `02`, `01` / `02` / `04` |
| `12` | Modelo de ampli | 0–19 | `03`, `00` |
| `13`–`17` | Gain, treble, middle, bass, volume | 0–100 | `04`, `00`–`04` |
| `18` | Presence, o tone en los AC30 | 0–100 | `04`, `05` |
| `19` | Resonance | 0–100 | `04`, `06` |
| `1A`–`1C` | Bright cap, low cut, mid boost | 0 o 1 | `04`, `07`–`09` |
| `1D` | Bias | 0 off, 1 cold, 2 hot | `04`, `0A` |
| `1E` | Clase | 0 A, 1 A/B | `04`, `0B` |
| `1F` | Tipo de pedal 1 | 0–9 | `03`, `01` |
| `20`–`26` | Pedal 1; el primer valor ocupa 2 bytes, el bajo primero | según tipo | `05`, `00`–`05` |
| `27` | Tipo de pedal 2 | 0–6 | `03`, `02` |
| `28`–`2E` | Pedal 2; el primer valor ocupa 2 bytes, el bajo primero | según tipo | `06`, `00`–`05` |
| `2F`–`36` | Reservado | | |
| `37` | Tipo de reverb | 0–3 | `03`, `04` |
| `38`–`3C` | Reverb | según parámetro | `08`, `00`–`04` |
| `3D` | Sin parámetro asignado | | |

Los valores de 0 a 100 se muestran como 0.0 a 10.0.

### Parámetros, en orden de índice

| Efecto | 0 | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|---|
| Comp | sens | level | attack | voice (0–2) | | |
| Chorus | speed 0.1–10 Hz | depth | manual | mix | low cut | high cut |
| Overdrive y distorsiones | drive | tone | level | treble | middle | bass |
| Flanger | speed 0.1–5 Hz | depth | manual | low cut | high cut | resonance |
| Phaser (3 tipos) | speed 0.1–10 Hz | resonance | manual | depth | | |
| Tremolo | speed 1.65–10 Hz | depth | duty | shape | level | |
| Delay (2 tipos) | time 30–1200 ms | level | feedback | tone | mod speed | mod depth |
| Reverb (4 tipos) | mix | time | pre-delay 0–70 ms | low damp | high damp | |

La lista de modelos y tipos, en el orden de sus números, está en [`src/spec.ts`](../../src/spec.ts). Cinco modelos no tienen bright cap: Deluxe CL Normal, Tweed 4x10 Normal, Brit 1959 Normal, Erupt III CH2 y Boutique Metal.

## Diferencias entre las fuentes

| Tema | Otras fuentes | Documento oficial | Qué usamos |
|---|---|---|---|
| Chorus | El código de vox-amp-librarian y vox-preset-cli lee depth, manual y mix en los bytes del pedal 2 | Tiene bytes propios, `22` a `24` | Oficial. Coincide con el formato VTXPROG que documenta vox-amp-librarian |
| Velocidad del Chorus en un programa | vox-preset-cli descuenta un «salto» | Entero normal de 2 bytes | Oficial |
| Phaser en vivo | El documento de vox-amp-librarian indica manual 03 y depth 04; su código usa 02 y 03 | 01 resonance, 02 manual, 03 depth. No hay 04 | Oficial |
| Delay en vivo | El documento de vox-amp-librarian indica mod depth 06; su código usa 05 | mod speed 04, mod depth 05 | Oficial |
| Pre-delay | vox-amp-librarian indica hasta 100 | Hasta 70 ms | Oficial |
| `4E 00 pp` tras guardar | vox-amp-librarian y vox-preset-cli lo tratan como «persistir» | Cambia de programa. `4C` ya guarda | Solo `4C` |
| `40` hacia el ampli | El documento de vox-amp-librarian no lo describe como envío | Carga el sonido actual | Se envía. OsciTronix también lo hace en su código |

Dos observaciones en un VT40X apoyan los índices oficiales del Phaser: el ampli nunca aceptó el 04, y «manual» no quedaba como se enviaba. **[Terceros: vox-preset-cli]**

## Primera prueba de cambio en un VT40X

26 de diciembre de 2026, con POWER LEVEL al mínimo. Todo lo de esta sección es **[VT40X]**, en una sola prueba.

| Paso | Mensaje | Respuesta | Resultado al releer |
|---|---|---|---|
| Bajar `reverb.mix` de 3.6 a 3.1 | `41 08 00 1F 00` | `23`, en unos 2 ms | Solo cambió ese byte (posición `38`, de 36 a 31) |
| Restaurar el sonido anterior | `40` + programa completo, un solo mensaje | `23`, en unos 58 ms | Los 62 bytes idénticos a la copia |

- El modo y el programa seleccionado no cambiaron, y los 8 programas guardados siguieron iguales.
- No llegaron avisos intercalados durante la prueba.
- Se comprobó lo que el ampli informa, no cómo suena.

## Prueba de todos los parámetros en un VT40X

26 de diciembre de 2026, con el volumen del programa en 0 y a través de las herramientas MCP. Todo es **[VT40X]**. Se comprobó lo que el ampli informa al releer, no cómo suena.

- **Tonos completos (`40`):** aceptó 8 tonos seguidos con 7 modelos de ampli y pedales distintos, y cada lectura coincidió con lo enviado.
- **Modelos:** los 20 se pueden elegir por USB.
- **Efectos:** los 10 tipos de pedal 1, los 7 de pedal 2 y las 4 reverbs, con todos sus parámetros. Se probó un valor por parámetro, no el rango completo.
- **Índices:** el Phaser responde con 01 resonance, 02 manual y 03 depth. El delay responde con 04 mod speed y 05 mod depth.
- **Chorus:** sus valores quedan en sus propios bytes.
- **Al final,** el sonido original volvió idéntico y los 8 programas no cambiaron.

## Volumen en vivo en un VT40X

El mismo día se cambió solo el volumen del programa con `41 04 04`, a pedido de la persona: de 1.8 a 5 y de 5 a 8, en escalones de 0.1, y de 8 a 2 en un solo mensaje. Cada lectura devolvió el valor pedido. En las subidas se compararon los 62 bytes: solo cambió la posición `17`. **[VT40X]**

También se pidió un tono con otro volumen a través de las herramientas MCP, y el ampli conservó el suyo. **[VT40X]**

## Lo que no se probó

El nombre en vivo (`41 00`) y los valores fuera de rango no se probaron. **[Sin probar]**

## Comportamientos que hay que cuidar

- **Bias y clase desactualizados.** Tras cambiarlos, la lectura del sonido actual puede devolver el valor anterior. **[Terceros: vox-amp-librarian]** En nuestra prueba no ocurrió: los tres valores de bias y los dos de clase se leyeron bien enseguida. **[VT40X]**
- **Ráfaga al cambiar un modelo o tipo de pedal.** El ampli confirma y anuncia los valores que puso: 13 mensajes para un modelo, 6 para un pedal y 5 para una reverb. Llegó completa entre 17 y 53 ms después del cambio. **[VT40X]** Los pedales con menos parámetros también anuncian 6. El documento oficial no lo describe como respuesta a un cambio hecho desde el PC. Se espera hasta que haya 150 ms de silencio, con un máximo de 1,5 s, y los valores enviados después se conservan. **[VT40X]**
- **Mensajes intercalados.** Pueden llegar avisos entre una petición y su respuesta; se ignoran sin tomarlos como respuesta. **[Terceros: vox-preset-cli]**
- **Fuera de rango.** Un VT100X rechazó una ganancia de 101. **[Terceros: pi-velvetronix]**
- **Guardar y releer.** Un VT100X devolvió bytes idénticos tras guardar en A1 y A2. **[Terceros: pi-velvetronix]**
- **Guardado permanente.** Los programas guardados con `4C` seguido de `4E` sobreviven al apagado en un VT40X. **[Terceros: vox-preset-cli]** Con `4C` solo falta comprobarlo. **[Sin probar]**
