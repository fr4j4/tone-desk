# La app gráfica y su asistente

[English](../en/app.md) · Español · [Inicio](../../README.es.md)

> **Estado:** funciona con un simulador y se conecta a un ampli real con `--ampli`. En un ampli real se probaron la ganancia y cargar sonidos completos; el resto, solo con el simulador.

```sh
npm ci
npm run app            # abre http://127.0.0.1:4040
npm run app -- --red   # además, para el teléfono: muestra dirección, código y QR
```

Otras opciones: `--puerto 4041`, `--datos <carpeta>` y `--copiar-biblioteca <carpeta>`, que copia tus tonos al simulador sin tocar los originales.

El simulador guarda sus tonos y copias en `data-simulador/`, que Git ignora. Rechaza cualquier carpeta llamada `data`, donde está la biblioteca real.

![En el PC](../capturas/es/escritorio.png)

| Equipo | Un efecto | Biblioteca | Asistente |
|---|---|---|---|
| ![](../capturas/es/telefono.png) | ![](../capturas/es/telefono-efecto.png) | ![](../capturas/es/telefono-biblioteca.png) | ![](../capturas/es/telefono-asistente.png) |

## Interfaz

- **PC** (desde 1240 px de ancho): biblioteca, ampli con sus tres efectos y asistente, todo en una pantalla y sin desplazar la página.
- **Ancho de los costados:** los bordes de la biblioteca y del asistente se arrastran (`web/tamanos.js`); una marca muestra dónde. Doble clic los devuelve a su ancho normal, y cada navegador recuerda los suyos. El ampli y los efectos se acomodan al espacio que queda.
- En una pantalla grande las perillas y los textos crecen poco: el espacio extra es para los gráficos y la biblioteca.
- **Teléfono y tableta:** una franja muestra el camino completo del sonido y se toca lo que se quiere ajustar. El cuadro para pedir cambios está siempre abajo, y la respuesta aparece ahí mismo.
- Arriba, el camino del sonido en su orden real. Debajo, el panel del ampli y los tres efectos, en los tres lugares que tiene el ampli.
- Cada uno de los 21 efectos tiene su color (`web/equipo.js`) y un gráfico que sigue a sus perillas mientras se mueven (`web/graficos.js`): repeticiones en segundos, cómo se apaga la reverb, cómo se recorta la onda. Son una ayuda visual: no miden el sonido.
- Nada cambia de alto cuando cambia un efecto o aparece un mensaje. La explicación de cada control sale en una línea fija: abajo en el PC, arriba en el teléfono.

## Biblioteca del PC

- **Una sola lista, «Presets».** Los tuyos llevan una **U** y van primero; el filtro «Míos» deja solo esos. Los de la app no se cambian: al guardar uno queda una copia tuya.
- **Crear uno a mano:** «Crear un preset nuevo» parte de cero (ampli limpio, sin efectos) o de lo que suena. Solo el nombre es obligatorio; categoría, artista, canción, guitarra y notas son opcionales, se pueden cambiar después y sirven para buscar.
- **Guardar** está siempre junto al nombre de lo que suena, y se pone amarillo cuando hay algo sin guardar. El menú de tres puntos tiene el resto: cambiar los datos, guardar una copia, descartar los cambios, borrar.
- **Presets de la app:** 238 sonidos que vienen con la app, por estilo, con sus fuentes y qué tan cerca están del original. Ver [presets](presets.md). Cargar uno no cambia el volumen.
- Sin límite de cantidad, frente a los 8 programas del ampli.
- **Efectos sueltos.** Un efecto se guarda con sus ajustes en `<datos>/effects/` y se puede usar con cualquier preset, siempre en su mismo lugar (antes del ampli, después o al final).
- Favoritos, buscar, filtrar por categoría, cambiar los datos, actualizar y borrar. Al borrar o actualizar, la versión anterior queda en `<datos>/papelera/`; nada se elimina.
- «Configuración → Copias → Los 8 programas del ampli» solo los lee y no repite los que ya están.

## Cambios sin guardar

Si el sonido tiene ajustes sin guardar, o lo creó el asistente o la persona y nunca se guardó, y se elige otro (un preset, una copia o una propuesta del asistente), la app pregunta: guardar y cambiar, cambiar sin guardar, o quedarse. Sin ajustes pendientes no pregunta, y el aviso se puede apagar. El servidor lo exige (`PideGuardar`), así que vale para cualquier pantalla. El asistente no reemplaza ajustes pendientes por su cuenta: deja una propuesta. No cubre un cambio de programa hecho en el propio ampli.

Cada respuesta del asistente que preparó un sonido lo conserva debajo, con «Ponerlo» y «Guardar», aunque ya suene otro o no se haya probado. Son los últimos 60, en `<datos>/sonidos-ia.json`.

## Idiomas

- Español e inglés. Se pregunta la primera vez, se recuerda en `<datos>/idioma.json` y se cambia con la bandera de la cabecera. Es uno para toda la app: las demás pantallas siguen.
- Los textos se escriben en español en el código. `web/idiomas/<id>.json` tiene la traducción de cada uno; el servidor traduce el HTML y la página, el resto (`web/traducir.js`). Lo que escribe la persona no se traduce.
- El asistente responde en el idioma elegido, con los nombres que se ven en la pantalla.
- **Agregar un idioma:** `web/idiomas/<id>.json`, su bandera `web/idiomas/<id>.svg` y los presets en `presets/idiomas/<id>.json`. `test/idioma.test.ts` dice qué falta. En `web/*.js`, todo texto va dentro de `_('…')`.
- Los mensajes de la terminal siguen en español.

## Partes

| Archivo | Responsabilidad |
|---|---|
| `src/app/main.ts` | Arranque y opciones |
| `src/app/servidor.ts` | Página, API, avisos en vivo y control de acceso |
| `src/app/estudio.ts` | Estado, perillas, tonos, deshacer, propuestas |
| `src/app/volumen.ts` | El único código que mueve el volumen |
| `src/app/guardia.ts` | Dueña de la conexión; revisa cada mensaje antes de enviarlo |
| `src/candado.ts` | Un solo programa usa el ampli a la vez |
| `src/app/dictado.ts`, `dictado-motor.ts` | Dictado opcional: la descarga, y el proceso que pasa la voz a texto |
| `src/app/conversacion.ts` | Conversación por voz: qué hacer con cada frase, y cuándo termina |
| `src/app/cola.ts` | Una operación a la vez; bajar el volumen pasa primero |
| `src/app/asistente.ts` | Conversación principal, hilos, cola de mensajes, detener, memoria |
| `src/app/instrucciones.ts` | Lo que se le dice a la IA, incluido cuándo usar hilos |
| `src/app/herramientas-ia.ts` | Lo único que la IA puede hacer |
| `src/app/proveedor.ts`, `claude.ts`, `proveedor-falso.ts` | Interfaz para proveedores de IA, Claude Code y uno de prueba |
| `src/app/proveedores.ts`, `ia-config.ts` | La IA elegida, su configuración y clave, y los instaladores oficiales |
| `src/app/programa.ts`, `antigravity.ts`, `puente-mcp.ts` | Cómo corren los programas oficiales, Antigravity CLI, y el puente que le da las herramientas del ampli |
| `src/app/proveedor-api.ts`, `anthropic.ts`, `openai.ts` | IA con API key: las mismas herramientas y límites, para Anthropic y para servicios del estilo de OpenAI |
| `src/fake-amp.ts` | Simulador, compartido con las pruebas |
| `src/app/favoritos.ts` | Favoritos de la biblioteca |
| `src/app/idioma.ts` | Idioma elegido y páginas traducidas |
| `web/` | La página, sin dependencias ni compilación |

Hay un solo proceso dueño del ampli. Las pantallas y la IA pasan por él.

## Volumen

- La IA no puede moverlo, ni hacia arriba ni hacia abajo. No existe una herramienta para eso, `amp.volume` se rechaza y un volumen dentro de un tono se descarta. Además, `Amp` reenvía siempre el que leyó del ampli.
- Tonos, copias y deshacer tampoco lo mueven.
- **Bloquear volumen**, bajo las perillas, viene puesto en cada arranque. Mientras está, **la app no cambia el volumen de ninguna forma, ni para subirlo ni para bajarlo**, y no sube el tope. Se mueve en el ampli, y la app muestra el valor nuevo. La IA ve si está puesto, pero no puede ponerlo ni quitarlo, y que esté quitado no le permite nada.
- **Bajar**, sin el bloqueo, es inmediato: interrumpe una subida en curso y también detiene las perillas que venían subiendo.
- **Subir** avanza 0,5 por toque, en escalones de 0,1. La orden no acepta un valor, y no se puede pedir otra subida hasta que termine.
- **El tope** parte en el volumen leído del ampli. Subirlo exige confirmar aparte y avanza de a 1 punto. Se reinicia al cerrar la app.
- **Límites:** la app no mide el sonido, no controla Power Level y no impide que alguien suba el volumen con la perilla del ampli.

El candado de `Service` y del servidor MCP no cambió. `volumen.ts` es un camino aparte que solo usan los botones de la página.

## Cambios que pueden sonar más fuerte

- Si los pide la IA, no se aplican: quedan como propuesta con un botón «Probar», salvo que la persona elija aplicarlos directamente. Deshacer también pasa por ahí si vuelve a algo que podría sonar más fuerte. Un turno junta todo en una sola tarjeta.
- Si la persona mueve una perilla, sube de a 0,3 hasta llegar.
- Cambiar de tono, de ampli o de pedal, o tocar «Probar» en una propuesta con esos cambios, se aplica de una vez, con el mismo volumen.
- La detección amplía `louderSettings` con brillo extra, válvulas, clase, ecualización del pedal 1 y otros casos. Es una regla escrita a mano: puede equivocarse.

Al cambiar el tipo de un pedal, la app envía el sonido completo con los valores por defecto de este proyecto. El servidor MCP, en cambio, deja que el ampli ponga los suyos.

## El asistente

Normalmente usa el programa **Claude Code** instalado en el PC, con la sesión que la persona ya inició en él, y cada mensaje gasta del plan de esa cuenta. La persona puede elegir [otra IA](ia.md#elegir-la-ia) con una API key. Qué se envía y cuánto cuesta está en [cómo usa la IA la app](ia.md).

```text
claude -p --output-format stream-json --verbose --include-partial-messages
  --tools WebSearch,WebFetch --strict-mcp-config --mcp-config <archivo privado>
  --allowedTools <las del ampli, las de hilos y las dos de internet>
  --disallowedTools WebFetch(domain:localhost),WebFetch(domain:127.0.0.1)
  --permission-mode dontAsk --permission-prompts none
  --restricted --setting-sources "" --disable-slash-commands --no-chrome
  --system-prompt <instrucciones> --max-turns 30 --model sonnet [--resume <sesión>]
```

- Se ejecuta por su ruta completa y sin shell. El mensaje va por la entrada estándar.
- Recibe solo una lista cerrada de variables de entorno, así que `ANTHROPIC_API_KEY` y similares no llegan. Si `claude auth status` no indica una cuenta de claude.ai, o si el programa informa que usa una API key, la app se detiene, salvo que la persona lo haya permitido donde se elige la IA; entonces recibe el entorno completo.
- Si el programa ofrece cualquier herramienta fuera de la lista, también se detiene.
- Trabaja en una carpeta propia y vacía, `~/.local/state/vox-ai/asistente`. Claude Code guarda ahí asociadas sus conversaciones, dentro de su carpeta habitual.
- Las herramientas llegan por un puerto aparte, solo para este PC, con un secreto distinto en cada turno. El secreto va en un archivo temporal privado que se borra al terminar.
- Cada conversación hace un turno a la vez: 4 minutos la principal, 10 un hilo. Lo que se escribe mientras responde espera su turno. Detener para todo, también los hilos.
- `VOX_IA_MODELO` cambia el modelo.

Puede: ver el estado y lo que movió la persona, ver opciones y tonos, ajustar, probar un tono o un efecto guardado, guardar ambos con un nombre nuevo (hasta 3 por turno) y deshacer. **No puede:** mover el volumen, guardar en A1–B4, borrar, cambiar nombres ni reemplazar.

Los nombres y comentarios de los tonos se tratan como datos. Las instrucciones ayudan, pero la protección real son las herramientas: aunque un comentario engañe a la IA, no hay ninguna que mueva el volumen.

### Internet

Usa la búsqueda y la lectura de páginas de Claude Code, Anthropic u OpenAI. Antigravity CLI solo busca. Los demás servicios no la tienen, y al asistente se le avisa. La página muestra debajo de cada respuesta qué páginas abrió y cuáles solo aparecieron en la búsqueda. Una página puede traer instrucciones engañosas: por eso lo que importa no depende del texto que se le da a la IA, sino de lo que las herramientas permiten.

### Hilos

La IA decide cuándo abrir un hilo: una conversación aparte, con su propia memoria, para una canción, un guitarrista o cualquier tema. Un hilo puede abrir subhilos. La persona solo habla con la conversación principal.

- Un hilo devuelve un informe a quien lo abrió. Cuando le llega a la principal, ella sigue sola y se lo cuenta a la persona.
- **Solo la conversación principal cambia el ampli.** Los hilos pueden mirar, no cambiar ni guardar, así que nunca hay dos cambiándolo a la vez.
- Si la principal sigue sola, sus cambios siempre esperan «Probar», aunque ese aviso esté apagado: el sonido no cambia por sorpresa mientras alguien toca.
- Cada hilo solo alcanza a los que él abrió, y no ve la conversación de la persona.
- Topes contra un bucle que gaste el plan: 3 trabajando a la vez, 3 niveles y 12 hilos abiertos o seguidos por mensaje de la persona. Si se acaba el plan, se detiene todo y se avisa.
- La conversación y los hilos se recuerdan en `<datos>/asistente.json`, solo en este PC. Si Claude Code ya olvidó la suya, la app sigue con un repaso.
- «Configuración → Asistente → Ver lo que investigó» muestra los informes y sus fuentes.

Para agregar otro programa, como `codex`, hay que implementar `Proveedor`. Debe permitir lo mismo: quitar las herramientas propias y usar solo las nuestras. No se ha comprobado que ese programa lo permita.

## Dictado

Es opcional, y solo en el PC. Configuración → Dictado lo descarga una vez (unos 690 MB) en `~/.local/share/vox-ai/dictado`, y también lo quita. El botón de micrófono junto al cuadro del chat graba hasta que lo tocas otra vez, con un máximo de un minuto, y envía al asistente lo que dijiste. El texto aparece en el cuadro mientras hablas, y puede corregir palabras anteriores a medida que sigues. «Revisar el texto antes de enviarlo» lo deja en el cuadro. Si el cuadro ya tenía algo escrito, nada se envía solo.

- Entiende español e inglés sin elegir uno, y una vez descargado funciona sin internet.
- El audio va de la página a la app en el mismo PC, queda en memoria y se descarta al escribir el texto. Al asistente solo le llega el texto.
- `src/app/dictado.ts` descarga y revisa cada archivo contra un SHA-256 o SHA-512 fijo, y corre el modelo en un proceso aparte (`dictado-motor.ts`) que se cierra tras 5 minutos sin uso. Ese proceso ocupa unos 1,3 GB de memoria.
- No toca el ampli ni el volumen.
- **En el teléfono el botón no aparece:** los navegadores niegan el micrófono sin HTTPS. El dictado del teclado del teléfono sí sirve.

### Conversación por voz

El botón con barras deja el micrófono abierto: cada vez que haces una pausa, esa frase va al asistente, que responde por escrito. El panel muestra la frase mientras hablas. Empieza preguntando si aplica los cambios solo. Un panel muestra que está escuchando, deja cambiar esa elección y termina la conversación. También termina si dices «terminar conversación», sales de la página o pasas 10 minutos sin hablar.

- **El permiso** vale solo para lo que dices en esa conversación, y se acaba con ella. El servidor la termina si la página deja de enviar audio por 6 segundos. Lo que escribes sigue el aviso de siempre. Si respondiste «pregúntame», pregunta aunque hubieras apagado ese aviso.
- **Con permiso, nada vuelve a preguntar.** Si respondiste que sí, se aplica todo lo que pidas hablando, también otro tipo de ampli, más ganancia u otro sonido. Si con eso se perdieran cambios tuyos sin guardar, antes se guardan como un preset tuyo, por ejemplo «Mi sonido (2)». Algunos cambios pueden sonar más fuerte de golpe; la pregunta del comienzo lo dice. Deshacer trae de vuelta el sonido anterior.
- **Preset actual o uno nuevo:** el asistente lo decide según el pedido. «Más eco» ajusta el preset actual; «dame un sonido roquero» crea uno nuevo, con su propio nombre. Dice cuál de las dos cosas hizo. El nuevo se guarda solo si lo pides o tocas Guardar. Vale también para lo que escribes.
- El chat muestra siempre lo último. Si subes a leer, se queda ahí y una flecha te lleva de vuelta abajo; un punto rojo avisa que hay algo nuevo.
- «Sí, pruébalo» y «ahora no» responden a la propuesta que estaba en pantalla cuando empezaste a hablar. La app compara la frase entera; la IA no participa.
- **El volumen y su bloqueo no se mueven.** La IA no puede guardar en los programas del ampli, ni borrar o reemplazar presets, ni por voz ni de otra forma.
- **Lo que no es voz:** Silero VAD separa las frases y deja pasar solo la voz. En pruebas con grabaciones de guitarra real, 28 s de guitarra distorsionada no dieron ninguna frase y la guitarra limpia dio un «Hmm.» falso, que el modo conversación descarta. Entendió la voz sobre una guitarra 12 dB más baja; a 6 dB, con distorsión, hubo errores. No se ha probado en una habitación con el ampli sonando. Se descartan las frases en otros alfabetos y las muletillas, y al asistente se le pide no cambiar nada si el pedido no es claro. También oye a otras personas que hablen cerca.

**Por qué este modelo.** Probado el 27 de diciembre de 2026 en un i5-9400F, sin tarjeta gráfica para Parakeet. Los aciertos de Whisper se midieron en una tarjeta gráfica, y sus tiempos en el procesador con solo 6 clips.

| | Parakeet TDT 0.6B v3 int8 | Whisper small | Whisper large-v3-turbo q5 |
|---|---|---|---|
| Palabras mal, voces reales en español (20 clips de FLEURS) | 2,8 % | 7,9 % | 6,9 % |
| Palabras mal, voces reales en inglés (20 clips de FLEURS) | 3,9 % | 6,0 % | 4,8 % |
| Frases en español con palabras de guitarra en inglés, todas esas palabras bien (65, voces sintéticas) | 17 | 11 (34 con lista de palabras) | 17 (36 con lista de palabras) |
| Tiempo por frase, mediana | 0,2 s | 6,8 s | sin medida fiable |
| 2 segundos de silencio o ruido | no escribe nada | inventa símbolos | inventa «Thank you.» |

Su punto débil son las palabras de guitarra dichas en medio del español: «phaser» sale como «faser», y «Malmsteen» de varias formas. Al asistente se le avisa que un nombre puede llegar mal oído. Las voces sintéticas no siempre eran claras, y no se ha medido con la voz de un guitarrista.

## Acceso

- Escucha en `127.0.0.1`. Con `--red` escucha además en una dirección de la red local.
- El teléfono entra con un código al azar, que cambia en cada arranque, y recibe una cookie. Se aceptan 5 errores por minuto.
- Cada petición comprueba `Host`, `Origin` y la cookie. No hay CORS, y la página no carga nada de internet.
- **Límites:** en la red viaja como HTTP, sin cifrar. Quien tenga el código controla la app, volumen incluido. Usa `--red` solo en una red de confianza. En el propio PC, cualquier programa del usuario puede usar la app.

## Con el ampli real

```sh
mkdir -p data           # solo la primera vez: la carpeta de tu biblioteca
npm run app -- --ampli
```

- Solo funciona en Linux. Si no existe `data/`, la app no arranca.

- **Antes de abrir**, se niega a arrancar si otro programa tiene el ampli (`src/candado.ts`) o si hay un servidor MCP `vox-ai` anterior al candado. También hace una copia de `data/` en `~/.local/state/vox-ai/respaldos/`.
- Usa la biblioteca real, `data/`. En una copia de trabajo de Git, usa la de la carpeta principal. Un tono solo se reemplaza o se borra si la persona lo pide, y la versión anterior queda en la papelera.
- **Abre también sin el ampli.** Muestra «Sin conexión», deja usar presets, biblioteca y configuración, y prueba cada 4 segundos. Cuando el ampli aparece, guarda una copia de su sonido, lo muestra y parte en solo lectura, como al abrir.
- **Parte en solo lectura.** Solo lee el modo y el sonido. Para cambiar algo, la persona toca «Activar cambios» y confirma que Power Level está al mínimo. Hay que hacerlo en cada arranque, salvo que apague ese aviso. La IA no puede.
- Si se corta la conexión, vuelve la conexión o alguien cambia de programa en el ampli, descarta lo pendiente, vuelve a solo lectura y bloquea el volumen. El tope queda en el más bajo entre el anterior y el volumen leído.
- Usa una sola conexión MIDI. `src/app/guardia.ts` revisa cada mensaje justo antes de enviarlo: rechaza escrituras en A1–B4, un sonido con un volumen distinto del último leído, un volumen que no venga de sus botones y un cambio de tipo de ampli por separado.
- Todo lo que sale y llega queda en `~/.local/state/vox-ai/midi-<fecha>.jsonl`, solo en este PC.

Si alguien mueve el volumen en el ampli, la app lo muestra y no lo corrige, aunque pase el tope. Volver a elegir el mismo programa en el ampli se ve igual que mover sus perillas, así que no vuelve a solo lectura.

### Conexión

La app busca sola el puerto MIDI que se llama «Valvetronix X». En «Configuración → Conexión» se ve el estado y los puertos de este PC, y se puede buscar otra vez, elegir un puerto o escribir su nombre.

- Buscar solo lee la lista: no abre ningún puerto ni envía nada (`src/app/conexion.ts`).
- Antes de usar un puerto elegido, la app le envía la lectura de modo, que lleva la marca y el modelo de Vox y no cambia nada. Si no contesta como un Valvetronix X, no lo usa y conserva la conexión anterior.
- Cambiar de puerto vuelve a solo lectura y bloquea el volumen. La IA no puede hacerlo.
- La elección se recuerda en `~/.local/state/vox-ai/conexion.json`. Vale para la app, no para el servidor MCP, que siempre busca el puerto por su nombre.

Todo esto se probó con puertos simulados. **[Sin probar en un ampli real]**

### El volumen al cargar un sonido completo

El mensaje de sonido completo siempre incluye un volumen, así que la app hace esto:

1. Si cambian hasta 8 controles, y no el tipo de ampli ni de efecto, los envía sueltos. El volumen no viaja.
2. Si no, espera a que nadie haya movido una perilla del ampli en 300 ms, lee el volumen y envía ese mismo valor de inmediato. Si el ampli avisa cualquier movimiento después de la lectura, no envía: vuelve a leer.
3. Al terminar, lee otra vez. Si el volumen no es el esperado, avisa y no lo corrige.

**Lo que no se puede evitar:** el ampli tarda unos 60 ms en confirmar un sonido completo. Si alguien empieza a girar VOLUME justo en ese momento, el ampli podría quedarse con el valor anterior al giro. La perilla física manda de nuevo en cuanto se vuelve a mover.

### Avisos

Cada aviso tiene «No volver a mostrar»: activar cambios, controles sueltos que pueden sonar más fuerte, presets y tipo de ampli, y propuestas del asistente. Se recuerda en `~/.local/state/vox-ai/avisos.json` (el simulador usa el suyo) y se vuelve a encender en «Configuración → Avisos». Sin el de activar, la app permite cambios sola tras leer el ampli, al abrir y al reconectar; abrir sigue sin escribir nada. Subir el tope siempre confirma. La IA no puede tocar esto.

### Un solo programa a la vez

La app y el servidor MCP comparten un candado (`src/candado.ts`), así que no pueden usar el ampli al mismo tiempo. Otros editores no lo conocen: ciérralos antes. Las versiones de `vox-ai` anteriores al candado tampoco lo respetan. Si la app encuentra uno de esos servidores abierto, no arranca, y si aparece después, vuelve a solo lectura.

## Licencias y términos

- Letras Barlow y Barlow Semi Condensed: SIL OFL 1.1, en `web/fuentes/OFL.txt`. Código QR: `qrcode-generator`, MIT. Ver [NOTICES](../../NOTICES.md).
- El arnés es propio. No se copió código de otro.
- El proyecto tiene [licencia MIT](../../LICENSE). El asistente lo usas con tu propia cuenta o key, bajo los términos de ese proveedor; los proveedores no han confirmado nuestra lectura: ver la [revisión de licencias](licencias.md#los-términos-del-proveedor-de-ia).
