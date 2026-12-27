# Ideas

[English](../en/ideas.md) · Español · [Inicio](../../README.es.md)

> **Cómo leer las marcas.** **[VT40X]** comprobado en un VT40X real. **[Oficial]** según documentación de VOX. **[Terceros]** según otro proyecto; aquí no se comprobó. **[Sin probar]** suposición, deducción o función que falta probar en un ampli.

Nada de esto está hecho, salvo donde se indica. Todo es **[Sin probar]** si no lleva otra marca.

## Con lo que el ampli ya tiene

- **Tonos conversados.** Pedir «un lead neoclásico» y corregir con «menos ganancia, más cuerpo». Las herramientas básicas ya existen.
- **Memoria del gusto.** Anotar qué gustó, con qué guitarra y en qué canción, y partir de ahí. La biblioteca ya tiene campos para canción, guitarra y comentarios.
- **Tonos por canción.** Una lista sin límite de 8, para avanzar con una tecla o un pedal MIDI conectado al PC.
- **Delay según el tempo.** Una negra dura 60000 / BPM milisegundos; el delay admite de 30 a 1200 ms **[Oficial]**, así que la negra cabe desde 50 BPM.
- **Transiciones graduales.** Mover varios parámetros de a poco. Falta medir cuántos mensajes por segundo acepta el ampli y si se oyen saltos.
- **Programas de fábrica como punto de partida.** El protocolo permite leerlos. **[Oficial]**
- **Valores iniciales propios** para cada pedal, usando los datos personalizados. **[Oficial]**

## Con el sonido

- **Comparar con una grabación.** Escuchar el sonido y proponer ajustes. Es lo más incierto: una grabación mezcla guitarra, micrófono, sala y otros instrumentos. El USB del ampli no lleva audio **[VT40X]**, así que necesita una interfaz de audio o un micrófono.

## Efectos que el ampli no trae

- El protocolo solo permite elegir entre los modelos y efectos incluidos. **[Oficial]**
- No se encontró firmware modificado para esta serie en una búsqueda web. No encontrarlo no demuestra que no exista. **[Terceros]**
- Salirse de los rangos no parece un camino: un VT100X rechazó una ganancia de 101. **[Terceros: pi-velvetronix, docs/testing.md]**
- **Procesar fuera del ampli** sí permitiría efectos nuevos, con una interfaz de audio:
  - Antes: guitarra → interfaz → PC → entrada del ampli. Requiere cuidar el nivel, la impedancia y la latencia.
  - Después: salida de audífonos → interfaz → PC → parlantes o audífonos. Esa salida silencia el parlante del ampli. **[Oficial]**
  - De vuelta al ampli por AUX IN: hay que evitar un lazo si se toma la señal de la salida de audífonos.
