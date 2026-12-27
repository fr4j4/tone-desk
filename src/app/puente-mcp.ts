/**
 * Une un programa que habla MCP por su entrada y salida con la puerta privada de la app.
 * Recibe la ruta de un archivo privado: el secreto no va en los argumentos, donde lo vería cualquier usuario del PC.
 */
import { readFileSync } from 'node:fs';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const { url, secreto } = JSON.parse(readFileSync(process.argv[2]!, 'utf8')) as { url: string; secreto: string };
const programa = new StdioServerTransport();
const app = new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers: { Authorization: `Bearer ${secreto}` } } });
const salir = () => process.exit(0);
programa.onmessage = (m) => {
  app.send(m).catch(() => { if ('id' in m && 'method' in m) void programa.send({ jsonrpc: '2.0', id: m.id, error: { code: -32000, message: 'La app no respondió.' } }); });
};
app.onmessage = (m) => { void programa.send(m); };
programa.onclose = salir;
process.stdin.on('end', salir);
await app.start();
await programa.start();
