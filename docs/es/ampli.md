# El ampli

[English](../en/amp.md) · Español · [Inicio](../../README.es.md)

> **Cómo leer las marcas.** **[VT40X]** comprobado en un VT40X real. **[Oficial]** según documentación de VOX. **[Terceros]** según otro proyecto; aquí no se comprobó. **[Sin probar]** suposición, deducción o función que falta probar en un ampli.

## Conexión en Linux

- Se identifica por USB como `0944:0132`, fabricante «VOX Amplification Ltd.», producto «Valvetronix X», sin número de serie. **[VT40X]**
- Solo ofrece MIDI por USB. No aparece como tarjeta de sonido, así que no graba ni reproduce audio por ese cable. **[VT40X]**
- Funciona con el controlador `snd-usb-audio` del kernel (probado con Linux 7.3). El puerto ALSA se llama `Valvetronix X _ CTRL`. **[VT40X]**
- El número de tarjeta puede cambiar al reconectar, por eso el programa busca el puerto por nombre. **[Sin probar]**
- Un VT100X se identifica igual (`0944:0132`, «Valvetronix X»). **[Terceros: pi-velvetronix]**
- Los datos USB no dicen si es VT20X, VT40X o VT100X. **[VT40X]** El protocolo tampoco documenta un campo que los distinga. **[Oficial]**

## Lo que USB no controla

- **POWER LEVEL** no se guarda en los programas **[Oficial: manual]** y no figura entre los parámetros MIDI **[Oficial: MIDI]**. Es el tope físico del volumen.
- **VOLUME** sí es parte del programa, y afecta la distorsión de la etapa de potencia. **[Oficial]** Por eso un tono nuevo puede sonar mucho más fuerte que el anterior.

## Contenido que el panel no muestra

| | En el panel | Por USB | Marca |
|---|---|---|---|
| Modelos de ampli | 11 | 20 | [Oficial] |
| Pedal 1 | 4 | 10 | [Oficial] |
| Pedal 2 | 4 | 7 | [Oficial] |
| Reverb | 4 | 4 | [Oficial] |
| Programas de fábrica | 33 | 60 | [Oficial: manual] |
| Programas del usuario | 8 | 8 | [Oficial] |

- Los pedales suman 17 tipos por USB, frente a 8 en el panel.
- USER A, B y C del selector de amplis guardan modelos personalizados. De fábrica traen BOUTIQUE CL, BRIT 1959 y BOUTIQUE METAL. **[Oficial]**
- El protocolo permite personalizar también los valores iniciales de los pedales y la reverb. Hay 4 bloques de datos para eso (0 a 3). **[Oficial]** Los 4 responden a la petición de lectura. **[VT40X]**
- Por USB hay parámetros que el panel no tiene, como el tono del delay o el pre-delay de la reverb. **[Oficial]**
- El documento MIDI de VOX no tiene ningún parámetro de gabinete o parlante: no aparece separado del modelo de ampli. **[Oficial: ausencia comprobada en el documento v1.0]** No consta si cada modelo incluye internamente su propio gabinete.

## Útil para practicar

- **AUX IN** mezcla música externa. La perilla POWER LEVEL no cambia su nivel en los audífonos. **[Oficial]**
- La salida de audífonos silencia el parlante. Lleva simulación de gabinete, se toma antes de la etapa de potencia y sirve para grabar. El interruptor de clase A/AB no la afecta. **[Oficial]**
- **TAP** ajusta la velocidad de la modulación y el tiempo del delay al ritmo de la canción. Si se mantiene un segundo, abre el afinador y anula los efectos. **[Oficial]**
- El pedal VFS5 se conecta y desconecta con el ampli apagado; hacerlo encendido puede dañarlo. **[Oficial]**
- Restaurar los ajustes de fábrica borra los programas del usuario y las personalizaciones hechas por USB. **[Oficial]**
- Los cambios sin guardar se pierden al cambiar de programa o apagar. **[Oficial]**
