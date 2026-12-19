import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crearStore, tokenizar, ErrorNegocio } from '../src/logic.js';

const nuevo = () => crearStore({ ahora: () => new Date('2026-12-19T12:00:00-03:00'), esperaConfirmacionMs: 0 });

test('identifica por CUIT con guiones o por número de cliente, y exige el PIN', () => {
  const s = nuevo();
  assert.equal(s.identificarCliente({ cuit: '20-12345678-9', pin: '1234' }).cliente_id, 'C-1001');
  assert.equal(s.identificarCliente({ numero_cliente: '1002', pin: '5678' }).cliente_id, 'C-1002');
  assert.throws(() => s.identificarCliente({ cuit: '20123456789', pin: '0000' }), { codigo: 'identificacion_invalida' });
  assert.throws(() => s.identificarCliente({ cuit: '99999999999', pin: '1234' }), { codigo: 'identificacion_invalida' });
});

test('la búsqueda entiende cómo se habla y respeta la medida', () => {
  const s = nuevo();
  const r = s.buscarProductos({ cliente_id: 'C-1001', consulta: 'broca de 8 mm' }).resultados;
  assert.ok(r.length >= 2);
  assert.ok(r.every((p) => / 8 /.test(p.descripcion)), 'solo mechas de 8');
  const tarugos = s.buscarProductos({ cliente_id: 'C-1001', consulta: 'tacos del 10' }).resultados;
  assert.equal(tarugos[0].sku, 'TAR-NYL-10');
  assert.deepEqual(tokenizar('Cable 2,5 mm'), ['cable', '2.5', 'milimetros']);
});

test('un producto sin stock ofrece la alternativa', () => {
  const s = nuevo();
  const r = s.buscarProductos({ cliente_id: 'C-1001', consulta: 'mecha acero rapido 8' }).resultados;
  const ezeta = r.find((p) => p.sku === 'MEC-HSS-8');
  assert.equal(ezeta.hay_stock, false);
  assert.equal(ezeta.alternativa.sku, 'MEC-HSS-8-B');
});

test('cada cliente ve su lista de precios', () => {
  const s = nuevo();
  const precio = (id) => s.buscarProductos({ cliente_id: id, consulta: 'taladro percutor' }).resultados[0].precio_sin_iva;
  assert.equal(precio('C-1001'), 98000);       // lista A
  assert.equal(precio('C-1002'), 90160);       // lista B -8%
  assert.equal(precio('C-1003'), 102900);      // lista C +5%
});

test('repetir el último pedido con cambios: cotiza, avisa sin stock y confirma', () => {
  const s = nuevo();
  const ultimo = s.ultimoPedido({ cliente_id: 'C-1001' });
  assert.equal(ultimo.numero, 'P-20733');

  const items = ultimo.items.map(({ sku, cantidad }) => ({ sku, cantidad }));
  items.find((i) => i.sku === 'TOR-AUT-8x1').cantidad += 10; // "sumale 10 cajas de tornillos"
  const q = s.cotizarPedido({ cliente_id: 'C-1001', items });

  assert.equal(q.problemas.length, 1);
  assert.equal(q.problemas[0].problema, 'sin_stock'); // la mecha Ezeta de 8
  assert.equal(q.problemas[0].alternativa.sku, 'MEC-HSS-8-B');
  assert.equal(q.lineas.find((l) => l.sku === 'TOR-AUT-8x1').cantidad, 30);

  const p = s.confirmarPedido({ cliente_id: 'C-1001', cotizacion_id: q.cotizacion_id, entrega: { tipo: 'reparto_propio' } });
  assert.equal(p.estado, 'pendiente_validacion');
  assert.match(p.numero, /^P-\d+$/);

  // Confirmar dos veces la misma cotización no duplica el pedido.
  const otra = s.confirmarPedido({ cliente_id: 'C-1001', cotizacion_id: q.cotizacion_id, entrega: { tipo: 'reparto_propio' } });
  assert.equal(otra.numero, p.numero);
  assert.equal(otra.ya_confirmado, true);
  assert.equal(s._snapshot().pedidos.length, 1);
});

test('el crédito avisa si no alcanza y el pedido queda retenido', () => {
  const s = nuevo();
  const q = s.cotizarPedido({ cliente_id: 'C-1003', items: [{ sku: 'TAL-PER-650', cantidad: 5 }] });
  assert.equal(q.credito.alcanza, false);
  assert.match(q.credito.aviso, /facturas vencidas/);
  const p = s.confirmarPedido({ cliente_id: 'C-1003', cotizacion_id: q.cotizacion_id, entrega: { tipo: 'retiro' } });
  assert.deepEqual(p.observaciones, ['Retenido: tiene facturas vencidas.']);
});

test('pedidos pendientes consumen cupo disponible', () => {
  const s = nuevo();
  const antes = s.estadoCuenta({ cliente_id: 'C-1002' }).disponible;
  const q = s.cotizarPedido({ cliente_id: 'C-1002', items: [{ sku: 'CIN-MET-5', cantidad: 10 }] });
  s.confirmarPedido({ cliente_id: 'C-1002', cotizacion_id: q.cotizacion_id });
  assert.equal(s.estadoCuenta({ cliente_id: 'C-1002' }).disponible, antes - q.total);
});

test('rechaza entregas no habilitadas y cotizaciones de otro cliente', () => {
  const s = nuevo();
  const q = s.cotizarPedido({ cliente_id: 'C-1002', items: [{ sku: 'CLA-2', cantidad: 5 }] });
  assert.throws(() => s.confirmarPedido({ cliente_id: 'C-1002', cotizacion_id: q.cotizacion_id, entrega: { tipo: 'retiro' } }), { codigo: 'entrega_invalida' });
  assert.throws(() => s.confirmarPedido({ cliente_id: 'C-1001', cotizacion_id: q.cotizacion_id }), { codigo: 'cotizacion_invalida' });
});

test('stock parcial: cotiza lo que hay', () => {
  const s = nuevo();
  const q = s.cotizarPedido({ cliente_id: 'C-1001', items: [{ sku: 'ATO-12V', cantidad: 5 }] });
  assert.equal(q.lineas[0].cantidad, 3);
  assert.equal(q.problemas[0].problema, 'stock_parcial');
});

test('estado de pedido por número y derivación a vendedor', () => {
  const s = nuevo();
  const { pedido } = s.estadoPedido({ cliente_id: 'C-1001', numero_pedido: '20733' });
  assert.equal(pedido.estado, 'despachado');
  assert.equal(pedido.guia, 'EN-558213');
  assert.throws(() => s.estadoPedido({ cliente_id: 'C-1001', numero_pedido: 'P-20702' }), ErrorNegocio); // es de otro cliente
  const caso = s.derivarVendedor({ cliente_id: 'C-1003', motivo: 'Quiere negociar plazo de pago' });
  assert.equal(caso.vendedor, 'Laura Giménez');
});

test('no confirma en el mismo turno de la cotización y guarda la nota del cliente', () => {
  let reloj = new Date('2026-12-19T12:00:00-03:00').getTime();
  const s = crearStore({ ahora: () => new Date(reloj) });   // con la espera real (4 s)
  const q = s.cotizarPedido({ cliente_id: 'C-1001', items: [{ sku: 'TOR-AUT-8x1', cantidad: 2 }] });
  reloj += 1000;                                            // el asistente confirmó 1 s después de cotizar
  assert.throws(() => s.confirmarPedido({ cliente_id: 'C-1001', cotizacion_id: q.cotizacion_id }), { codigo: 'falta_confirmacion' });
  reloj += 15000;                                           // leyó el total y el cliente dijo que sí
  const p = s.confirmarPedido({ cliente_id: 'C-1001', cotizacion_id: q.cotizacion_id, nota: 'Que salga la semana que viene' });
  assert.equal(p.estado, 'pendiente_validacion');
  assert.ok(p.observaciones.includes('Pedido del cliente: Que salga la semana que viene'));
});
