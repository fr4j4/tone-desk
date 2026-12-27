# Cómo usa la IA la app

[English](../en/ai.md) · Español · [Inicio](../../README.es.md)

**La IA es opcional.** Las perillas, los presets, la biblioteca, deshacer y la página del teléfono funcionan sin ella. No se envía nada a una IA hasta que le escribes al asistente. Si Claude Code no está instalado o no tiene sesión, el panel del asistente lo dice y el resto funciona igual.

## Qué existe hoy

| Opción | Estado | Necesita | Costo |
|---|---|---|---|
| Sin IA | Funciona | Nada | Ninguno |
| El asistente de la app, con Claude Code | Funciona | [Claude Code](https://claude.com/claude-code) instalado y con la sesión de tu cuenta de claude.ai | Gasta de los límites de tu plan |
| Tu propio cliente MCP con el servidor de este proyecto | Funciona con Claude Code; otros clientes, sin probar | Un cliente MCP. Ver [AGENTS.md](../../AGENTS.md#mcp-server) (en inglés) | Lo que cueste ese cliente |

<!-- PROVEEDORES: actualizar esta sección cuando la app tenga la configuración de proveedores. -->
> **En desarrollo: elegir proveedor.** Se está construyendo la configuración para elegir proveedor, usar una API key con tu propio endpoint, o usar otros modelos como Gemini. **Nada de eso está disponible todavía.** Esta sección lo describirá cuando lo esté.

## Preparar el asistente

1. Instala Claude Code desde [su página oficial](https://claude.com/claude-code). Este proyecto no lo instala por ti.
2. Escribe `claude auth login` en una terminal y entra con tu cuenta. La app nunca ve tu contraseña ni tu token.
3. Compruébalo con `claude auth status` y abre la app.

Usa el modelo Sonnet. Para cambiarlo, define la variable `VOX_IA_MODELO` al abrir la app. Las investigaciones largas gastan más de tu plan: ver [hilos](app.md#hilos).

## Qué se envía y a dónde

Cuando le escribes al asistente, la app ejecuta Claude Code en tu PC, y Claude Code envía esto a Anthropic:

- tu mensaje, la conversación hasta ahí y las instrucciones de la app;
- lo que la IA consulta con sus herramientas: el sonido actual, los controles que acabas de mover, la propuesta pendiente, tus tonos y efectos guardados, con los nombres, canciones, guitarra y comentarios que escribiste, y los presets.

Si la IA busca en internet, el texto de la búsqueda va al buscador de Claude Code, y Claude Code abre las páginas que lee. Las instrucciones le dicen a la IA que no ponga datos tuyos en una búsqueda. Eso es una instrucción, no un bloqueo técnico.

**No se envía:** audio, porque el USB del ampli no lo trae, ni otros archivos de tu PC, porque la IA no tiene una herramienta para leerlos.

## Qué queda en tu PC

- La conversación y lo investigado están en `asistente.json`, dentro de tu carpeta de datos. «Empezar de nuevo» borra la conversación, no lo investigado.
- Claude Code guarda su propia copia de las conversaciones en su carpeta habitual.

Cuánto tiempo guarda Anthropic los datos, y si puede usarlos para entrenar, depende de tu cuenta y de su configuración: ver [el uso de datos de Claude Code](https://code.claude.com/docs/en/data-usage) (en inglés).

**Límite conocido:** la app le pasa a Claude Code solo una lista cerrada de variables de entorno. Si apagaste su telemetría con `DISABLE_TELEMETRY` o una variable parecida, esa elección aquí no le llega.

## Qué no puede hacer la IA

No puede mover el volumen, escribir en los programas del ampli, ni borrar o reemplazar tus tonos. No existe una herramienta para nada de eso. Los cambios que podrían sonar más fuerte esperan a que toques «Probar», salvo que apagues ese aviso. Más detalles en [la app](app.md#el-asistente).

Tampoco puede oír el ampli. Trabaja con los ajustes y con lo que tú le cuentas.
