# Biblioteca de presets

[English](../en/presets.md) · Español · [Inicio](../../README.es.md)

Sonidos de artistas y canciones que vienen con el proyecto, aparte de los tonos de cada persona. Están en `presets/`, un archivo por estilo. `src/presets.ts` los lee y los valida.

> **Ninguno se ha escuchado en un ampli real. [Sin probar]** Se validaron contra las especificaciones y el simulador. Son puntos de partida: el parlante, la guitarra y el volumen cambian mucho el resultado.

## Qué significa la certeza

| Certeza | Qué dice la fuente | Qué es del proyecto |
|---|---|---|
| `ajustes publicados` | Una revista publicó las perillas del equipo de esa grabación | El paso de ese equipo a lo que trae el VT40X |
| `equipo conocido` | Nombra el equipo, sin ajustes completos | Las perillas |
| `aproximado` | Sugerencia de un sitio, o nada concreto | Las perillas, y a veces la elección del equipo |

Ni siquiera los «ajustes publicados» son necesariamente los del artista: suelen ser la reconstrucción de la revista. El campo `equipo` resume lo que dice la fuente y qué se cambió.

## Reglas

- **Sin volumen.** `validarPreset` rechaza un preset que traiga `amp.volume`. La app conserva el del ampli.
- **Sonido completo.** Traen todos los controles, para que el resultado no dependa del sonido anterior.
- **Sin extremos.** El nivel del pedal 1 no pasa de 7, y las repeticiones del eco no pasan de 6. Aun así, un preset con más ganancia puede sonar más fuerte.
- **Solo lo que existe.** El VT40X no trae wah, octavador, Hiwatt, Laney ni Mesa Mark, y admite un efecto por lugar. Cuando la fuente nombra algo así, `equipo` dice con qué se reemplazó.
- **Escritos aquí.** Se tomaron datos de las fuentes, y los textos son propios. No se incluyó ningún archivo de presets hecho por otros.
- **Nombres de artistas y canciones:** solo describen a qué se parece el sonido. No hay relación ni aval.

## Agregar uno

Añade un objeto a la lista de su estilo, con los campos de `Preset` en `src/presets.ts`, y corre `npm test`. Necesita al menos una fuente `https` que respalde lo que dice `equipo`.

Añade también su texto en inglés a `presets/idiomas/en.json`, con el mismo `id`. Lleva `guitarra`, `descripcion` y `equipo`, y `nombre` solo si el nombre no es el título de una canción. `npm test` avisa si falta.
