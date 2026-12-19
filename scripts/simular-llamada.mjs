// Simula una llamada del portal contra el LLM (vía el proxy local) y las herramientas reales, sin voz:
// sirve para probar cambios de prompt sin gastar minutos de ElevenLabs.
//   node scripts/simular-llamada.mjs [cliente_id | publico] "frase 1" "frase 2" ...   (publico = sin sesión: pide CUIT y PIN)
import fs from 'node:fs';

const BASE = 'http://localhost:8787';
const key = fs.readFileSync(new URL('../.api-key', import.meta.url), 'utf8').trim();
const [clienteId = 'C-1001', ...frases] = process.argv.slice(2);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

const str = (description) => ({ type: 'string', description });
const tool = (name, description, properties, required) => ({ type: 'function', function: { name, description, parameters: { type: 'object', properties, required } } });
const ITEMS = { type: 'array', items: { type: 'object', properties: { sku: str('sku'), cantidad: { type: 'integer' } }, required: ['sku', 'cantidad'] } };
const TOOLS = [
  tool('identificar_cliente', 'Identifica al cliente con CUIT o número de cliente, más el PIN.', { cuit: str('CUIT, si lo dio'), numero_cliente: str('Número de cliente, si lo dio'), pin: str('PIN de 4 dígitos') }, ['pin']),
  tool('estado_pedido', 'Estado de los pedidos del cliente (los 3 últimos o uno por número).', { cliente_id: str('cliente'), numero_pedido: str('número') }, ['cliente_id']),
  tool('ultimo_pedido', 'Último pedido con productos, precios de hoy y stock, para repetirlo.', { cliente_id: str('cliente') }, ['cliente_id']),
  tool('estado_cuenta', 'Crédito y cuenta corriente.', { cliente_id: str('cliente') }, ['cliente_id']),
  tool('buscar_productos', 'Busca productos con precio y stock.', { cliente_id: str('cliente'), consulta: str('búsqueda') }, ['cliente_id', 'consulta']),
  tool('cotizar_pedido', 'Cotiza una lista completa de items.', { cliente_id: str('cliente'), items: ITEMS }, ['cliente_id', 'items']),
  tool('confirmar_pedido', 'Carga el pedido cotizado. NUNCA en el mismo turno que cotizar_pedido: primero leé el total y esperá un sí.', {
    cliente_id: str('cliente'), cotizacion_id: str('cotización'),
    entrega: { type: 'object', properties: { tipo: { type: 'string', enum: ['transporte', 'retiro', 'reparto_propio'] }, codigo: str('transporte') }, required: ['tipo'] },
    nota: str('Opcional. Pedido especial del cliente para administración.'),
  }, ['cliente_id', 'cotizacion_id', 'entrega']),
  tool('derivar_vendedor', 'Deriva a un vendedor.', { cliente_id: str('cliente'), motivo: str('motivo') }, ['cliente_id', 'motivo']),
  tool('end_call', 'Corta la llamada.', { reason: str('motivo') }, ['reason']),
];

const sesion = await (await fetch(`${BASE}/portal/sesion?cliente_id=${clienteId === 'publico' ? '' : clienteId}`)).json();
const mensajes = [{ role: 'system', content: sesion.prompt }, { role: 'assistant', content: sesion.saludo }];
console.log(`AZUL: ${sesion.saludo}`);

for (const frase of frases) {
  await espera(5000);                                 // el cliente escucha y responde
  console.log(`\nCLIENTE: ${frase}`);
  mensajes.push({ role: 'user', content: frase });
  for (let paso = 0; paso < 6; paso++) {
    let t0, m;
    for (let intento = 1; intento <= 4; intento++) {          // la clave gratis de Gemini limita pedidos por minuto (429)
      t0 = Date.now();
      const r = await fetch(`${BASE}/llm/chat/completions`, {
        method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
        body: JSON.stringify({ model: 'x', temperature: 0.2, tools: TOOLS, messages: mensajes }),
      });
      if (r.status !== 429) { m = (await r.json()).choices?.[0]?.message; break; }
      console.log(`  (Gemini 429: límite por minuto, espero 20 s)`);
      await espera(20000);
    }
    if (!m) throw new Error('Gemini no respondió');
    const ms = Date.now() - t0;
    mensajes.push(m);
    if (m.content) console.log(`AZUL (${ms} ms): ${m.content}`);
    if (!m.tool_calls?.length) break;
    for (const tc of m.tool_calls) {
      console.log(`  → ${tc.function.name} ${tc.function.arguments}`);
      let resultado = { ok: true };
      if (tc.function.name !== 'end_call') {
        const rr = await fetch(`${BASE}/tools/${tc.function.name}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': key }, body: tc.function.arguments });
        resultado = await rr.json();
        const breve = resultado.error ? `ERROR ${resultado.error}` : (resultado.numero ? `pedido ${resultado.numero}${resultado.observaciones ? ' ' + JSON.stringify(resultado.observaciones) : ''}` : resultado.cotizacion_id ? `cotización ${resultado.cotizacion_id} ${resultado.total_con_iva_texto ?? ''}` : 'ok');
        console.log(`  ← ${breve}`);
      }
      mensajes.push({ role: 'tool', tool_call_id: tc.id, content: JSON.stringify(resultado) });
    }
  }
}
