# Cómo usa la IA la app

[English](../en/ai.md) · Español · [Inicio](../../README.es.md)

**La IA es opcional.** Las perillas, los presets, la biblioteca, deshacer y la página del teléfono funcionan sin ella. No se envía nada a una IA hasta que le escribes al asistente. Si la IA elegida no está lista, el panel del asistente lo dice y el resto funciona igual.

## Qué existe hoy

| Opción | Estado | Necesita | Costo |
|---|---|---|---|
| Sin IA | Funciona | Nada | Ninguno |
| El asistente de la app, con Claude Code (lo normal) | Funciona | [Claude Code](https://claude.com/claude-code) instalado y con la sesión de tu cuenta de claude.ai | Gasta de los límites de tu plan |
| El asistente de la app, con una API key o un programa de tu PC | Funciona en pruebas con un servicio simulado; de los reales, solo Antigravity CLI | Ver [elegir la IA](#elegir-la-ia) | Los precios de ese servicio |
| Tu propio cliente MCP con el servidor de este proyecto | Funciona con Claude Code; otros clientes, sin probar | Un cliente MCP. Ver [AGENTS.md](../../AGENTS.md#mcp-server) (en inglés) | Lo que cueste ese cliente |

## Elegir la IA

Abre «Configuración» (el engranaje) → «Asistente». Las direcciones y las API keys solo se escriben en el PC, porque la conexión del teléfono no va cifrada. Desde el teléfono sí puedes [cambiar de modelo](#cambiar-de-modelo) entre las IA que ya dejaste listas.

| Servicio | Necesita | Búsqueda en internet | Comprobado |
|---|---|---|---|
| Claude Code, con tu cuenta | El programa instalado y con tu sesión | Sí | Usado de verdad |
| Antigravity CLI, con tu cuenta de Google | El programa instalado y con tu sesión | Sí, sin abrir páginas | Programa real, con un ampli simulado |
| Anthropic, con API key | Una clave de su consola | Sí, se cobra aparte | Solo con un servicio simulado |
| OpenAI, con API key | Una clave de su plataforma | Sí, se cobra aparte | Solo con un servicio simulado |
| Google Gemini, con API key | Una clave de Google AI Studio | No | Solo con un servicio simulado |
| OpenRouter, con API key | Una clave de OpenRouter | No | Solo con un servicio simulado |
| Ollama o LM Studio, en este PC | El programa abierto, con un modelo que sepa usar herramientas | No | Solo con un servicio simulado |
| Otro servicio | Una dirección compatible con chat completions de OpenAI | No | Solo con un servicio simulado |

Completa la dirección (endpoint), la API key y el modelo. En los servicios conocidos, la dirección y un modelo ya vienen puestos. **Probar la conexión** muestra los modelos del servicio y revisa que el elegido sepa usar herramientas, sin tocar el ampli. Esa prueba es un pedido real, así que puede costar una cantidad muy pequeña.

- **El servicio cobra la API key con sus propios precios.** Una suscripción al chat de Claude, ChatGPT o Gemini no la cubre.
- **La clave queda en tu PC**, en `~/.local/state/vox-ai/ia.json`, que solo tu usuario puede leer, pero sin cifrar. La página no la vuelve a mostrar, y no se escribe en los mensajes ni en los presets. «Borrar la clave guardada» la elimina.
- Una clave guardada se usa solo con el servicio y el sitio para los que se escribió. La app exige https, salvo para programas de este PC o, sin clave, de la red de tu casa.
- Con Anthropic, la app usa `claude-opus-5-6` si no lo cambias, y activa el respaldo del propio servicio: si un filtro de seguridad rechaza un pedido, puede responder otro modelo de Claude.

### Cambiar de modelo

El botón bajo el título del asistente muestra el modelo en uso. Al tocarlo se abre una lista con las IA que ya están listas, en el PC y en el teléfono.

- El modelo nuevo responde desde el próximo mensaje. La conversación sigue: si no puede retomarla tal cual, recibe un repaso de lo último. Las investigaciones usan el mismo modelo.
- Con Claude Code aparecen nombres cortos (Haiku, Sonnet, Opus y Fable), que [siempre llevan a la versión más nueva](https://code.claude.com/docs/en/model-config) (en inglés). Según tu plan, Fable puede cobrarse aparte.
- En los demás, la lista se le pide a cada servicio y se recuerda 10 minutos. «Actualizar la lista» la pide de nuevo. Se ocultan los modelos que por su nombre no parecen conversar, como los de voz o de imágenes.
- Si falta un modelo, escribe su nombre exacto en el buscador. La lista no comprueba que sepa usar herramientas: eso lo hace **Probar la conexión**.

Comprobado con servicios y programas simulados.

### Antigravity CLI

El programa oficial de Google es Antigravity CLI (`agy`), que reemplazó a Gemini CLI para las cuentas personales. No tiene una opción para quedarse solo con las herramientas de esta app, así que la app lo limita de tres formas:

1. Corre con un agente propio, que deja fuera las herramientas del programa y tus otros servidores MCP.
2. Unas reglas para esa ejecución niegan archivos, comandos y páginas web. Tu archivo de configuración no cambia.
3. La app comprueba que el agente se cargó y lee cada herramienta que el programa dice que usa. Si alguna está fuera de la lista, detiene el programa y lo dice. No se guía por la lista que anuncia al empezar: la versión 1.6.4 nombra ahí todas las suyas, aunque el agente no las tenga.

Tres herramientas del propio programa no se pueden quitar: `list_resources`, `read_resource` y `manage_task`. Sin otro servidor y sin comandos, no tienen nada que alcanzar. Puede buscar en internet, pero no abrir las páginas.

**Probado con el programa real** (versión 1.6.4, un solo modelo) y un ampli simulado: preparó un sonido y lo retocó, y no leyó un archivo, no corrió un comando, no abrió una página ni movió el volumen cuando se le pidió. Las reglas que niegan leer archivos y correr comandos se probaron también sin el agente propio, y los bloquearon. Que la app lo detenga al usar otra herramienta solo se probó con un programa simulado que sigue [su documentación](https://antigravity.google/docs/cli/headless) (en inglés). Al buscar, el programa no entrega la lista de páginas: los enlaces los escribe el modelo, y pueden ser direcciones largas de Google. Hay usuarios que [informan](https://wpnews.pro/news/google-antigravity-acp-using-custom-agent-consumes-4x-quota-per-token) (en inglés) que Google cuenta los pedidos hechos con un agente propio con un gasto mayor, de unas cuatro veces, contra los límites del plan.

Para prepararlo, instálalo con [la guía de Google](https://antigravity.google/docs/getting-started/) (en inglés) o con el botón de la app, y escribe `agy login`. El programa guarda su propia copia de cada conversación en `~/.gemini/antigravity-cli`.

## Preparar Claude Code

1. Instala Claude Code con [su guía oficial](https://code.claude.com/docs/en/setup) (en inglés). Si falta, la pantalla donde se elige la IA muestra la orden oficial de instalación y puede correrla por ti, solo cuando tocas el botón. Descarga el programa de Anthropic; este proyecto no lo incluye.
2. Escribe `claude auth login` en una terminal y entra con tu cuenta. La app nunca ve tu contraseña ni tu token.
3. Compruébalo con `claude auth status` y abre la app.

Empieza con el modelo Sonnet. Se cambia [desde el chat](#cambiar-de-modelo).

Si Claude Code está configurado con una API key, la app se detiene y lo dice, para que no aparezcan cobros que no esperabas. Para usar esa clave, marca «Permitir que Claude Code use una API key» donde se elige la IA.

Las investigaciones largas gastan más de tu plan: ver [hilos](app.md#hilos).

## Qué se envía y a dónde

Cuando le escribes al asistente, esto va a la IA que elegiste. Con Claude Code, el programa de tu PC lo envía a Anthropic; con Antigravity CLI, a Google. Con una API key, la app lo envía a la dirección que pusiste. Con Ollama o LM Studio va a ese programa de tu PC, que decide dónde corre el modelo.

- tu mensaje, la conversación hasta ahí y las instrucciones de la app;
- lo que la IA consulta con sus herramientas: el sonido actual, los controles que acabas de mover, la propuesta pendiente, tus presets y efectos guardados, con los nombres y datos que escribiste, y los presets de la app.

Si la IA busca en internet, el texto de la búsqueda va al buscador de Claude Code, Antigravity CLI, Anthropic u OpenAI, y ese servicio abre las páginas, salvo Antigravity CLI, que solo busca. Las instrucciones le dicen a la IA que no ponga datos tuyos en una búsqueda. Eso es una instrucción, no un bloqueo técnico.

**No se envía:** el audio del ampli, porque su USB no lo trae; tu voz, porque el [dictado](app.md#dictado) la pasa a texto en el PC; ni otros archivos de tu PC, porque la IA no tiene una herramienta para leerlos.

## Qué queda en tu PC

- La conversación y lo investigado están en `asistente.json`, dentro de tu carpeta de datos. «Empezar de nuevo» borra la conversación, no lo investigado.
- Claude Code guarda su propia copia de las conversaciones en su carpeta habitual. Con otra IA, la app guarda esa copia en `~/.local/state/vox-ai/asistente`.

Cuánto tiempo guarda los datos el servicio, y si puede usarlos para entrenar, depende del servicio, de tu cuenta y de su configuración. Para Claude Code, ver [el uso de datos de Claude Code](https://code.claude.com/docs/en/data-usage) (en inglés).

Si apagaste la telemetría de Claude Code con `DISABLE_TELEMETRY` o una variable parecida, la app le pasa esa elección.

## Qué no puede hacer la IA

No puede mover el volumen, escribir en los programas del ampli, ni borrar o reemplazar tus presets. No existe una herramienta para nada de eso. Los cambios que podrían sonar más fuerte esperan a que toques «Probar», salvo que apagues ese aviso. Más detalles en [la app](app.md#el-asistente).

Tampoco puede oír el ampli. Trabaja con los ajustes y con lo que tú le cuentas.
