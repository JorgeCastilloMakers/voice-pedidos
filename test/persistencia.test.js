import test from 'node:test';
import assert from 'node:assert/strict';
import { crearPersistencia } from '../src/persistencia.js';

// Imita la API REST de Upstash: POST con el comando como array JSON.
function upstashFalso() {
  const datos = new Map();
  const fetchImpl = async (_url, { body }) => {
    const [cmd, clave, valor] = JSON.parse(body);
    let result = null;
    if (cmd === 'GET') result = datos.get(clave) ?? null;
    if (cmd === 'SET') { datos.set(clave, valor); result = 'OK'; }
    if (cmd === 'DEL') result = datos.delete(clave) ? 1 : 0;
    return new Response(JSON.stringify({ result }), { status: 200 });
  };
  return { datos, fetchImpl };
}

const ENV = { KV_REST_API_URL: 'https://falso.upstash.io', KV_REST_API_TOKEN: 't' };
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

test('sin variables de Redis usa memoria', () => {
  assert.equal(crearPersistencia({}).tipo, 'memoria');
});

test('un pedido cotizado en un request se confirma en otro y queda visible después', async () => {
  const { datos, fetchImpl } = upstashFalso();
  const p = crearPersistencia(ENV, { fetchImpl });
  assert.equal(p.tipo, 'redis');

  // Request 1: cotizar (como si cayera en una instancia).
  const a = await p.abrir();
  const q = a.store.cotizarPedido({ cliente_id: 'C-1001', items: [{ sku: 'TOR-AUT-8x1', cantidad: 2 }] });
  await a.guardar();

  // Request 2: otra instancia, store nuevo. Esperamos lo mínimo entre cotizar y confirmar.
  await espera(4100);
  const b = await p.abrir();
  const pedido = b.store.confirmarPedido({ cliente_id: 'C-1001', cotizacion_id: q.cotizacion_id, nota: 'la semana que viene' });
  await b.guardar();
  assert.match(pedido.numero, /^P-20800$/);

  // Request 3: el portal ve el pedido y confirmar de nuevo no lo duplica.
  const c = await p.abrir();
  assert.equal(c.store.resumenPortal({ cliente_id: 'C-1001' }).pedidos[0].numero, 'P-20800');
  assert.equal(c.store.confirmarPedido({ cliente_id: 'C-1001', cotizacion_id: q.cotizacion_id }).ya_confirmado, true);
  assert.equal(c.store._snapshot().pedidos.length, 1);

  // El número sigue avanzando y reiniciar vuelve a fábrica.
  const q2 = c.store.cotizarPedido({ cliente_id: 'C-1001', items: [{ sku: 'TOR-AUT-8x1', cantidad: 1 }] });
  await c.guardar();
  assert.ok(datos.size === 1 && q2.cotizacion_id);
  await p.reiniciar();
  const d = await p.abrir();
  assert.equal(d.store._snapshot().pedidos.length, 0);
});
