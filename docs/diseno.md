# Diseño y seguridad

> **Cómo leer las marcas.** **[VT40X]** comprobado en un VT40X real. **[Oficial]** según documentación de VOX. **[Terceros]** según otro proyecto; aquí no se comprobó. **[Sin probar]** suposición, deducción o función que falta probar en un ampli.

## Partes

| Archivo | Responsabilidad |
|---|---|
| `src/spec.ts` | Tabla de campos, modelos y pedales |
| `src/program.ts` | Empaquetado, decodificación, codificación y validación |
| `src/messages.ts` | Construir e interpretar mensajes |
| `src/transport.ts` | Puerto MIDI, buscado por nombre |
| `src/amp.ts` | Conversación con el ampli: espera, errores y relectura |
| `src/store.ts` | Biblioteca y copias en archivos JSON |
| `src/service.ts` | Reglas de seguridad |
| `src/server.ts` | Herramientas MCP |

## Reglas de seguridad

Todas tienen pruebas contra un ampli simulado. En un VT40X se comprobaron la copia previa, los cambios en vivo y la restauración. **[VT40X]** Guardar en un espacio sigue **[Sin probar]** en uno real.

1. **Copia antes de cambiar.** `try_tone`, `adjust_parameter` y `restore_live` guardan primero el sonido actual.
2. **El volumen está bloqueado.** Solo lo cambia la persona, con la perilla. Ninguna herramienta tiene opción para moverlo.
   - Antes de cada cambio se lee el volumen del ampli y se envía ese mismo dentro del tono. Si un tono o una copia trae otro, se ignora y se informa (`ignoredVolume`). `amp.volume` se rechaza en `adjust_parameter`.
   - Cambiar solo el modelo hace que el ampli cargue valores propios. No comprobamos si eso incluye el volumen, porque probarlo podría causar el salto que se quiere evitar. **[Sin probar]** Por eso el modelo se cambia enviando el tono completo en un mensaje, y si el ampli lo rechaza no se cambia nada.
   - Un espacio nunca se guarda con más volumen que el actual.
   - **Límites:** otros ajustes pueden sonar más fuerte con el mismo volumen (modelo, ganancia, niveles, ecualización). `mayBeLouder` los avisa, pero el programa no mide el sonido. Tampoco puede evitar que elegir un programa en el panel, o encender el ampli, cargue el volumen guardado en ese programa.
3. **Guardar en el ampli exige confirmación.** La primera llamada solo muestra qué se reemplazaría. Para escribir hay que repetirla con una frase exacta que incluye el espacio.
4. **Respaldo del espacio y relectura.** Antes de escribir se copia lo que había; después se lee y se compara byte a byte.
5. **Validar antes de enviar.** Un valor fuera de rango no llega al ampli.
6. **Una operación a la vez.** El puerto se abre para cada operación, y al terminar se libera el cliente MIDI. Cerrar solo el puerto dejaba clientes de ALSA abiertos hasta agotarlos. **[VT40X]** Conviene no usar otro editor al mismo tiempo: sus mensajes podrían mezclarse. **[Sin probar]**
7. **Modo solo lectura** con `VOX_READ_ONLY=1`.

La frase de confirmación protege contra errores, pero quien llama a la herramienta puede repetirla sin preguntar. La protección real es que la persona revise ese permiso en su cliente MCP.

## Decisiones

- **El documento oficial manda** cuando las fuentes no coinciden. Las diferencias están en [protocolo.md](protocolo.md#diferencias-entre-las-fuentes).
- **Conservar los bytes que no entendemos.** Cada tono guarda sus 62 bytes además de los valores legibles, y al editar solo cambia lo editado.
- **Enviar el tono completo en un mensaje.** Evita estados intermedios y la ráfaga de los pedales. Un VT40X lo aceptó. **[VT40X]** Si un ampli lo rechaza, se envía valor por valor, salvo que cambie el modelo. **[Sin probar]**
- **Guardar sin cambiar de programa.** `4C` no selecciona el espacio, así que no debería alterar lo que suena. Después se compara y se informa si cambió.
- **Al cambiar un solo tipo de pedal, el ampli elige los demás valores.** Así se respetan los que la persona haya personalizado.
- **Datos personales fuera de Git.** La biblioteca, las copias y los respaldos quedan en `data/` y `personal/`. Las pruebas usan tonos inventados y un mensaje de referencia escrito desde el documento oficial.
- **TypeScript y `@julusian/midi`.** El paquete trae binarios listos, y sirve también para el servidor MCP.

## Orden de trabajo, pensando en practicar

1. Primera prueba con sonido y restauración. Hecha la parte silenciosa (pasos 1 a 3 de más abajo); falta escuchar.
2. Tonos conversados, con notas sobre qué gustó y con qué guitarra.
3. Tonos por canción, y delay según el tempo.
4. Lista de práctica para avanzar con una tecla o un pedal MIDI.
5. Transiciones graduales.
6. Comparar el sonido con una grabación.

## Primera prueba con sonido

Los pasos 1 a 3 ya se hicieron en un VT40X, con resultado correcto ([detalle](protocolo.md#primera-prueba-de-cambio-en-un-vt40x)). Con POWER LEVEL al mínimo y sin otro editor abierto:

1. Leer el sonido actual y comprobar que coincide con lo esperado.
2. Cambiar un valor pequeño que no suba el volumen: `reverb.mix`, 0.5 menos.
3. Releer y restaurar la copia. Comprobar que el sonido vuelve a ser el mismo, byte a byte. Esto prueba el mensaje `40`.
4. Subir POWER LEVEL muy poco y probar un tono de la biblioteca con el volumen actual.
5. Restaurar otra vez.

Guardar en un espacio es una prueba aparte. Conviene usar un espacio repetido o prescindible, y después apagar y encender para saber si `4C` basta.

## Decisiones pendientes

- **Licencia del proyecto**, si se publica. Hoy no tiene ninguna.
- Nombre público, y si usar o no la marca VOX en él.
- Si se admite importar y exportar archivos `.vtxprog` de Tone Room.
- Si se guardan datos personalizados (USER A, B, C) desde aquí.
