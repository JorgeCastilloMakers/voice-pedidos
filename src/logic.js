// Lógica de negocio de la distribuidora. Funciones puras sobre un "store" en memoria,
// así se pueden testear sin levantar el servidor. Lo que cambia durante la demo (pedidos por voz,
// cotizaciones, casos, stock) se puede exportar e importar como JSON: ver src/persistencia.js.
import { randomUUID } from 'node:crypto';
import { EMPRESA, LISTAS, TRANSPORTES, CLIENTES, PRODUCTOS, PEDIDOS_SEMILLA } from './data.js';

const DIA_MS = 24 * 60 * 60 * 1000;
const COTIZACION_VIGENCIA_MS = 30 * 60 * 1000;
// Mínimo entre cotizar y confirmar: si llega antes, el asistente confirmó en el mismo turno, sin que el
// cliente escuchara el total. Un humano tarda más que esto en oír el resumen y decir "sí".
const ESPERA_CONFIRMACION_MS = 4000;
const DESTACADOS = ['TAL-PER-650', 'AMO-115-850', 'MEC-WID-8', 'TOR-AUT-8x1', 'SIL-TRA-280', 'CAB-UNI-2.5'];

const ESTADOS = {
  pendiente_validacion: 'Pendiente de validación: administración revisa el crédito antes de aprobarlo.',
  aprobado: 'Aprobado: entra en la próxima tanda de preparación.',
  en_preparacion: 'En preparación en el depósito.',
  despachado: 'Despachado.',
  entregado: 'Entregado.',
  rechazado: 'Rechazado.',
};

export class ErrorNegocio extends Error {
  constructor(codigo, mensaje, status = 400) {
    super(mensaje);
    this.codigo = codigo;
    this.status = status;
  }
}

const pesos = (n) =>
  new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(n);

const fechaLarga = (d) =>
  new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Argentina/Buenos_Aires' }).format(d);

const soloDigitos = (s) => String(s ?? '').replace(/\D/g, '');

// --- Búsqueda tolerante a cómo habla la gente por teléfono -------------------------------------

const SINONIMOS = {
  broca: 'mecha', brocas: 'mecha', mm: 'milimetros', milimetro: 'milimetros', cm: 'centimetros',
  w: 'watts', v: 'volts', pulgada: 'pulgadas', taco: 'tarugo', tacos: 'tarugo', tarugos: 'tarugo',
  flexible: 'amoladora', amoladoras: 'amoladora', durlock: 'durlock', teflon: 'teflon',
  tornillos: 'tornillo', autoperforantes: 'autoperforante', mechas: 'mecha', discos: 'disco',
  pinzas: 'pinza', clavos: 'clavo', bulones: 'bulon', guantes: 'guante',
};
const STOPWORDS = new Set(['de', 'del', 'para', 'la', 'el', 'los', 'las', 'con', 'x', 'y', 'un', 'una', 'unos', 'unas', 'por', 'en', 'a']);

export function tokenizar(texto) {
  const limpio = String(texto ?? '')
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/(\d),(\d)/g, '$1.$2');
  const tokens = limpio.match(/[a-z0-9]+(?:[./][0-9]+)*/g) ?? [];
  return tokens
    .map((t) => SINONIMOS[t] ?? t)
    .filter((t) => !STOPWORDS.has(t));
}

const esNumero = (t) => /^[0-9][0-9./]*$/.test(t);

function puntaje(queryTokens, producto) {
  const tokensProducto = new Set(tokenizar(`${producto.nombre} ${producto.marca} ${producto.categoria} ${producto.sku}`));
  let score = 0;
  for (const q of queryTokens) {
    if (esNumero(q)) {
      // Las medidas tienen que coincidir exacto: "mecha de 8" no es la de 6.
      if (!tokensProducto.has(q)) return 0;
      score += 1;
    } else if (tokensProducto.has(q) || [...tokensProducto].some((p) => q.length >= 4 && (p.startsWith(q) || q.startsWith(p)) && p.length >= 4)) {
      score += 2;
    }
  }
  // Sin ninguna palabra que coincida, una medida sola no alcanza.
  const hayPalabra = queryTokens.some((q) => !esNumero(q));
  return hayPalabra && score < 2 ? 0 : score;
}

// --- Store -------------------------------------------------------------------------------------

export function crearStore({ ahora = () => new Date(), esperaConfirmacionMs = ESPERA_CONFIRMACION_MS } = {}) {
  const hoy = ahora();
  const pedidos = PEDIDOS_SEMILLA.map((p) => ({
    ...structuredClone(p),
    fecha: new Date(hoy.getTime() - p.hace_dias * DIA_MS),
    despachado_el: p.despachado_hace_dias != null ? new Date(hoy.getTime() - p.despachado_hace_dias * DIA_MS) : undefined,
  }));
  const cotizaciones = new Map();
  const derivaciones = [];
  let proximoPedido = 20800;
  let proximaDerivacion = 501;

  const productoPorSku = new Map(PRODUCTOS.map((p) => [p.sku, p]));
  // Las ventas confirmadas en la demo descuentan stock (en memoria).
  const stock = new Map(PRODUCTOS.map((p) => [p.sku, p.stock]));

  function cliente(id) {
    const c = CLIENTES.find((x) => x.id === id);
    if (!c) throw new ErrorNegocio('cliente_no_encontrado', `No existe el cliente ${id}. Identificalo primero con identificar_cliente.`, 404);
    return c;
  }

  const precioCliente = (c, producto) => Math.round(producto.precio * LISTAS[c.lista].factor);

  function vistaProducto(c, p) {
    const disponible = stock.get(p.sku);
    const vista = {
      sku: p.sku,
      descripcion: `${p.nombre} ${p.marca}`,
      unidad: p.unidad,
      precio_sin_iva: precioCliente(c, p),
      precio_texto: `${pesos(precioCliente(c, p))} más IVA por ${p.unidad}`,
      stock: disponible,
      hay_stock: disponible > 0,
    };
    if (disponible === 0 && p.alternativa) {
      const alt = productoPorSku.get(p.alternativa);
      vista.alternativa = {
        sku: alt.sku,
        descripcion: `${alt.nombre} ${alt.marca}`,
        precio_texto: `${pesos(precioCliente(c, alt))} más IVA por ${alt.unidad}`,
        stock: stock.get(alt.sku),
      };
    }
    return vista;
  }

  function opcionesEntrega(c) {
    const ops = c.entrega.transportes.map((codigo) => ({
      tipo: 'transporte', codigo, descripcion: `Transporte ${TRANSPORTES[codigo].nombre} (${TRANSPORTES[codigo].nota})`,
    }));
    if (c.entrega.retiro) ops.push({ tipo: 'retiro', descripcion: 'Retiro por el depósito de Tuerca Sur' });
    if (c.entrega.reparto_propio) ops.push({ tipo: 'reparto_propio', descripcion: 'Reparto propio de Tuerca Sur' });
    return ops;
  }

  const describirEntrega = (e) =>
    e.tipo === 'transporte' ? `Transporte ${TRANSPORTES[e.codigo]?.nombre ?? e.codigo}`
      : e.tipo === 'retiro' ? 'Retiro por el depósito' : 'Reparto propio de Tuerca Sur';

  function totales(c, items) {
    const subtotal = items.reduce((acc, it) => acc + precioCliente(c, productoPorSku.get(it.sku)) * it.cantidad, 0);
    const iva = Math.round(subtotal * EMPRESA.iva);
    return { subtotal, iva, total: subtotal + iva };
  }

  function credito(c) {
    // Lo comprometido: pedidos aún no facturados (pendientes, aprobados o en preparación).
    const comprometido = pedidos
      .filter((p) => p.cliente_id === c.id && ['pendiente_validacion', 'aprobado', 'en_preparacion'].includes(p.estado))
      .reduce((acc, p) => acc + totales(c, p.items).total, 0);
    const disponible = Math.max(0, c.cupo - c.deuda - comprometido);
    return { cupo: c.cupo, deuda: c.deuda, comprometido, disponible, facturas_vencidas: c.facturas_vencidas };
  }

  function vistaPedido(c, p) {
    const t = totales(c, p.items);
    const vista = {
      numero: p.numero,
      fecha: fechaLarga(p.fecha),
      estado: p.estado,
      estado_texto: ESTADOS[p.estado],
      entrega: describirEntrega(p.entrega),
      cantidad_items: p.items.length,
      items: p.items.map((it) => {
        const prod = productoPorSku.get(it.sku);
        return { sku: it.sku, descripcion: `${prod.nombre} ${prod.marca}`, unidad: prod.unidad, cantidad: it.cantidad };
      }),
      total_texto: `${pesos(t.total)} con IVA`,
      flete: 'Flete a liquidar al facturar',
    };
    if (p.guia) vista.guia = p.guia;
    if (p.despachado_el) vista.despachado = fechaLarga(p.despachado_el);
    if (p.motivo_estado) vista.motivo = p.motivo_estado;
    if (p.observaciones?.length) vista.observaciones = p.observaciones;
    return vista;
  }

  const pedidosDe = (c) => pedidos.filter((p) => p.cliente_id === c.id).sort((a, b) => b.fecha - a.fecha);

  // --- Herramientas (una por tool del agente) --------------------------------------------------

  function identificarCliente({ cuit, numero_cliente, pin }) {
    const digitosCuit = soloDigitos(cuit);
    const num = String(numero_cliente ?? '').toUpperCase().replace(/\s/g, '');
    const c = CLIENTES.find((x) =>
      (digitosCuit && x.cuit === digitosCuit) ||
      (num && (x.id === num || x.id === `C-${soloDigitos(num)}`)),
    );
    if (!c || soloDigitos(pin) !== c.pin) {
      // Mismo mensaje en los dos casos: no revelamos si el cliente existe.
      throw new ErrorNegocio('identificacion_invalida', 'Los datos no coinciden. Pedile que repita el CUIT o número de cliente y el PIN.', 401);
    }
    const cred = credito(c);
    return {
      cliente_id: c.id,
      razon_social: c.razon_social,
      contacto: c.contacto,
      localidad: c.localidad,
      vendedor: c.vendedor,
      lista_precios: LISTAS[c.lista].nombre,
      credito_disponible_texto: pesos(cred.disponible),
      facturas_vencidas: cred.facturas_vencidas,
      ultimo_pedido: pedidosDe(c)[0] ? { numero: pedidosDe(c)[0].numero, estado: pedidosDe(c)[0].estado } : null,
    };
  }

  function estadoCuenta({ cliente_id }) {
    const c = cliente(cliente_id);
    const cr = credito(c);
    return {
      cupo_texto: pesos(cr.cupo),
      deuda_texto: pesos(cr.deuda),
      comprometido_en_pedidos_texto: pesos(cr.comprometido),
      disponible: cr.disponible,
      disponible_texto: pesos(cr.disponible),
      facturas_vencidas: cr.facturas_vencidas,
      aviso: cr.facturas_vencidas > 0
        ? 'Tiene facturas vencidas: los pedidos nuevos quedan retenidos hasta que administración registre el pago.'
        : undefined,
    };
  }

  function estadoPedido({ cliente_id, numero_pedido }) {
    const c = cliente(cliente_id);
    if (numero_pedido) {
      const num = String(numero_pedido).toUpperCase().replace(/\s/g, '');
      const p = pedidosDe(c).find((x) => x.numero === num || x.numero === `P-${soloDigitos(num)}`);
      if (!p) throw new ErrorNegocio('pedido_no_encontrado', `No encuentro el pedido ${numero_pedido} para este cliente.`, 404);
      return { pedido: vistaPedido(c, p) };
    }
    return { pedidos: pedidosDe(c).slice(0, 3).map((p) => vistaPedido(c, p)) };
  }

  function ultimoPedido({ cliente_id }) {
    const c = cliente(cliente_id);
    const p = pedidosDe(c).find((x) => x.estado !== 'rechazado') ?? pedidosDe(c)[0];
    if (!p) throw new ErrorNegocio('sin_pedidos', 'Este cliente no tiene pedidos anteriores.', 404);
    return {
      ...vistaPedido(c, p),
      items: p.items.map((it) => ({ ...vistaProducto(c, productoPorSku.get(it.sku)), cantidad: it.cantidad })),
      nota: 'Precios actualizados a la lista de hoy. Para repetirlo, mandá estos items (con los cambios) a cotizar_pedido.',
    };
  }

  function buscarProductos({ cliente_id, consulta, limite = 5 }) {
    const c = cliente(cliente_id);
    const q = tokenizar(consulta);
    if (!q.length) throw new ErrorNegocio('consulta_vacia', 'Decime qué producto busca el cliente.');
    const resultados = PRODUCTOS
      .map((p) => ({ p, s: puntaje(q, p) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s || (stock.get(b.p.sku) > 0) - (stock.get(a.p.sku) > 0))
      .slice(0, Math.min(Number(limite) || 5, 10))
      .map((x) => vistaProducto(c, x.p));
    return { resultados, sin_resultados: resultados.length === 0 || undefined };
  }

  function cotizarPedido({ cliente_id, items }) {
    const c = cliente(cliente_id);
    if (!Array.isArray(items) || items.length === 0) throw new ErrorNegocio('sin_items', 'El pedido no tiene productos.');

    // Si el mismo SKU viene dos veces, se suman las cantidades.
    const agrupados = new Map();
    for (const it of items) {
      const cantidad = Math.floor(Number(it?.cantidad));
      if (!productoPorSku.has(it?.sku)) throw new ErrorNegocio('sku_invalido', `No existe el código ${it?.sku}. Buscalo con buscar_productos.`);
      if (!(cantidad > 0)) throw new ErrorNegocio('cantidad_invalida', `Cantidad inválida para ${it.sku}.`);
      agrupados.set(it.sku, (agrupados.get(it.sku) ?? 0) + cantidad);
    }

    const lineas = [];
    const problemas = [];
    for (const [sku, cantidad] of agrupados) {
      const prod = productoPorSku.get(sku);
      const disp = stock.get(sku);
      const vista = vistaProducto(c, prod);
      if (disp === 0) {
        problemas.push({ sku, descripcion: vista.descripcion, problema: 'sin_stock', pedido: cantidad, alternativa: vista.alternativa });
        continue;
      }
      const cant = Math.min(cantidad, disp);
      if (cant < cantidad) problemas.push({ sku, descripcion: vista.descripcion, problema: 'stock_parcial', pedido: cantidad, disponible: disp });
      lineas.push({ sku, descripcion: vista.descripcion, unidad: prod.unidad, cantidad: cant, precio_unitario_sin_iva: precioCliente(c, prod), importe_sin_iva: precioCliente(c, prod) * cant });
    }

    const t = totales(c, lineas);
    const cr = credito(c);
    const alcanza = t.total <= cr.disponible && cr.facturas_vencidas === 0;
    const id = `Q-${randomUUID().slice(0, 8)}`;
    cotizaciones.set(id, { id, cliente_id: c.id, lineas, total: t.total, creada: ahora().getTime(), pedido: null });

    return {
      cotizacion_id: id,
      lineas,
      problemas: problemas.length ? problemas : undefined,
      subtotal_texto: pesos(t.subtotal),
      iva_texto: pesos(t.iva),
      total: t.total,
      total_texto: `${pesos(t.total)} con IVA`,
      flete: 'Flete a liquidar al facturar',
      credito: {
        disponible_texto: pesos(cr.disponible),
        alcanza,
        quedaria_texto: alcanza ? pesos(cr.disponible - t.total) : undefined,
        aviso: alcanza ? undefined
          : cr.facturas_vencidas > 0
            ? 'Tiene facturas vencidas: si lo confirma, el pedido queda retenido hasta que se registre el pago.'
            : `Supera el crédito disponible por ${pesos(t.total - cr.disponible)}. Si lo confirma queda retenido para que lo revise administración; también puede achicarlo.`,
      },
      opciones_entrega: opcionesEntrega(c),
      entrega_habitual: c.entrega.default ? describirEntrega(c.entrega.default) : undefined,
      siguiente_paso: 'Leé el resumen al cliente y pedile confirmación explícita antes de llamar a confirmar_pedido.',
    };
  }

  function confirmarPedido({ cliente_id, cotizacion_id, entrega, nota }) {
    const c = cliente(cliente_id);
    const q = cotizaciones.get(cotizacion_id);
    if (!q || q.cliente_id !== c.id) throw new ErrorNegocio('cotizacion_invalida', 'No encuentro esa cotización. Volvé a cotizar el pedido.', 404);
    if (q.pedido) return { ...vistaPedido(c, q.pedido), ya_confirmado: true }; // idempotente: no duplica el pedido
    if (ahora().getTime() - q.creada > COTIZACION_VIGENCIA_MS) throw new ErrorNegocio('cotizacion_vencida', 'La cotización venció. Volvé a cotizar para tener precios y stock al día.');
    if (q.lineas.length === 0) throw new ErrorNegocio('sin_items', 'La cotización no tiene productos con stock.');
    if (ahora().getTime() - q.creada < esperaConfirmacionMs) {
      throw new ErrorNegocio('falta_confirmacion', 'Todavía no se confirmó. Leele al cliente el total con IVA y la forma de entrega, preguntale si lo confirmás y terminá tu turno. Llamá confirmar_pedido con esta misma cotización recién cuando diga que sí.');
    }

    const ent = entrega?.tipo ? entrega : c.entrega.default;
    const valida = opcionesEntrega(c).some((o) => o.tipo === ent?.tipo && (o.tipo !== 'transporte' || o.codigo === ent.codigo));
    if (!valida) throw new ErrorNegocio('entrega_invalida', 'Esa forma de entrega no está habilitada para este cliente. Ofrecé una de opciones_entrega.');

    // El stock pudo cambiar desde la cotización.
    for (const l of q.lineas) {
      if (stock.get(l.sku) < l.cantidad) throw new ErrorNegocio('stock_cambio', `Cambió el stock de ${l.descripcion}. Volvé a cotizar.`, 409);
    }

    const cr = credito(c);
    const observaciones = [];
    if (cr.facturas_vencidas > 0) observaciones.push('Retenido: tiene facturas vencidas.');
    else if (q.total > cr.disponible) observaciones.push('Retenido: supera el crédito disponible.');
    const notaLimpia = typeof nota === 'string' ? nota.trim().slice(0, 300) : '';
    if (notaLimpia) observaciones.push(`Pedido del cliente: ${notaLimpia}`);

    for (const l of q.lineas) stock.set(l.sku, stock.get(l.sku) - l.cantidad);
    const pedido = {
      numero: `P-${proximoPedido++}`,
      cliente_id: c.id,
      fecha: ahora(),
      estado: 'pendiente_validacion',
      entrega: { tipo: ent.tipo, ...(ent.codigo ? { codigo: ent.codigo } : {}) },
      items: q.lineas.map((l) => ({ sku: l.sku, cantidad: l.cantidad })),
      observaciones,
      origen: 'asistente_voz',
    };
    pedidos.push(pedido);
    q.pedido = pedido;
    return { ...vistaPedido(c, pedido), mensaje: `Pedido ${pedido.numero} cargado. ${EMPRESA.corte_despacho}` };
  }

  function derivarVendedor({ cliente_id, motivo, telefono_contacto }) {
    const c = cliente_id ? cliente(cliente_id) : null;
    if (!motivo) throw new ErrorNegocio('sin_motivo', 'Indicá el motivo para que el vendedor tenga contexto.');
    const caso = {
      numero: `CASO-${proximaDerivacion++}`,
      cliente_id: c?.id,
      vendedor: c?.vendedor ?? 'el equipo comercial',
      motivo,
      telefono_contacto,
      creado: ahora().toISOString(),
    };
    derivaciones.push(caso);
    return {
      caso: caso.numero,
      vendedor: caso.vendedor,
      mensaje: `${caso.vendedor} lo va a llamar dentro del horario de atención (${EMPRESA.horario_atencion}).`,
    };
  }

  // Datos para la home del portal (cliente con sesión iniciada). No es una herramienta del agente.
  function resumenPortal({ cliente_id }) {
    const c = cliente(cliente_id);
    const cr = credito(c);
    const destacados = DESTACADOS.map((sku) => vistaProducto(c, productoPorSku.get(sku)));
    return {
      cliente: { id: c.id, razon_social: c.razon_social, contacto: c.contacto, localidad: c.localidad, vendedor: c.vendedor, lista: LISTAS[c.lista].nombre },
      credito: { cupo: cr.cupo, usado: cr.deuda + cr.comprometido, disponible: cr.disponible, disponible_texto: pesos(cr.disponible), facturas_vencidas: cr.facturas_vencidas },
      pedidos: pedidosDe(c).slice(0, 3).map((p) => vistaPedido(c, p)),
      destacados,
    };
  }

  // Home sin sesión: mismos destacados pero sin precio (cada cliente tiene su lista).
  function catalogoPublico() {
    return {
      destacados: DESTACADOS.map((sku) => {
        const p = productoPorSku.get(sku);
        return { sku, descripcion: `${p.nombre} ${p.marca}`, unidad: p.unidad, stock: stock.get(sku) };
      }),
    };
  }

  const listaClientesDemo = () => CLIENTES.map((c) => ({ id: c.id, razon_social: c.razon_social, contacto: c.contacto }));

  function infoEmpresa() {
    return { ...EMPRESA, iva: '21%', transportes: Object.values(TRANSPORTES) };
  }

  return {
    identificarCliente, estadoCuenta, estadoPedido, ultimoPedido, buscarProductos,
    cotizarPedido, confirmarPedido, derivarVendedor, infoEmpresa, resumenPortal, catalogoPublico, listaClientesDemo,
    // para el panel de la demo
    _snapshot: () => ({ pedidos: pedidos.filter((p) => p.origen === 'asistente_voz'), derivaciones }),
    _exportar, _importar,
  };

  // Estado serializable de la demo. Los pedidos semilla no cambian, así que no viajan.
  function _exportar() {
    const vigentes = [...cotizaciones.values()].filter((q) => ahora().getTime() - q.creada <= COTIZACION_VIGENCIA_MS);
    return {
      version: 1,
      pedidos: pedidos.filter((p) => p.origen === 'asistente_voz').map((p) => ({ ...p, fecha: p.fecha.toISOString() })),
      cotizaciones: vigentes.map((q) => ({ ...q, pedido: q.pedido?.numero ?? null })),
      derivaciones,
      stock: [...stock],
      proximoPedido,
      proximaDerivacion,
    };
  }

  function _importar(estado) {
    if (estado?.version !== 1) return;
    for (const p of estado.pedidos) pedidos.push({ ...p, fecha: new Date(p.fecha) });
    const porNumero = new Map(pedidos.map((p) => [p.numero, p]));
    for (const q of estado.cotizaciones) cotizaciones.set(q.id, { ...q, pedido: q.pedido ? porNumero.get(q.pedido) ?? null : null });
    derivaciones.push(...estado.derivaciones);
    for (const [sku, n] of estado.stock) if (stock.has(sku)) stock.set(sku, n);
    proximoPedido = estado.proximoPedido;
    proximaDerivacion = estado.proximaDerivacion;
  }
}
