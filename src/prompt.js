// Prompt del agente: una sola plantilla (agent/prompt.md) con el marcador {{sesion}}, que se completa
// según el canal. El agente en ElevenLabs guarda la versión telefónica (sin variables, así la página de
// prueba y el teléfono funcionan sin datos extra); el portal pide la suya a /portal/sesion y la manda
// como override al iniciar la llamada; el saludo por nombre va como variable {{saludo}} (primer mensaje del agente).
import { readFileSync } from 'node:fs';

export const SALUDO_GENERICO = 'Hola, te habla Azul, de Distribuidora Tuerca Sur. ¿En qué te puedo ayudar?';

export const SESION_TELEFONO = 'Llamada telefónica: todavía no sabés quién es el cliente. Antes de dar cualquier dato de cuenta o pedido, '
  + 'pedí el CUIT o número de cliente y el PIN de 4 dígitos, y usá `identificar_cliente`. Si falla, pedí que repita una vez; '
  + 'si vuelve a fallar, ofrecé derivar a un vendedor. Después saludá por el nombre de contacto y usá el cliente_id que devuelve la herramienta en todas las demás.';

export function sesionPortal({ id, razon_social, contacto }) {
  return `El cliente YA está identificado: inició sesión en el portal web como ${razon_social} (contacto: ${contacto}, cliente_id: ${id}). `
    + `No le pidas CUIT, número de cliente ni PIN, y no uses identificar_cliente. Tratalo por su nombre y pasá cliente_id "${id}" directamente en todas las herramientas.`;
}

export const saludoPortal = ({ contacto }) => `Hola ${contacto}, te habla Azul, de Tuerca Sur. ¿En qué te ayudo?`;

// Se lee en cada llamada para que un cambio en prompt.md no requiera reiniciar el servidor.
export function armarPrompt(sesion) {
  const plantilla = readFileSync(new URL('../agent/prompt.md', import.meta.url), 'utf8');
  if (!plantilla.includes('{{sesion}}')) throw new Error('agent/prompt.md no tiene el marcador {{sesion}}');
  return plantilla.replace('{{sesion}}', sesion);
}
