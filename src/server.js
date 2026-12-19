// API de prueba para las herramientas (webhooks) del agente de ElevenLabs.
// Sin dependencias: node src/server.js
import http from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { crearStore, ErrorNegocio } from './logic.js';
import { crearProxyLlm } from './llm-proxy.js';
import { armarPrompt, sesionPortal, saludoPortal, SESION_TELEFONO, SALUDO_GENERICO } from './prompt.js';

const PORT = Number(process.env.PORT ?? 8787);
const API_KEY = process.env.API_KEY ?? '';
const store = crearStore();
const proxyLlm = process.env.GEMINI_API_KEY
  ? crearProxyLlm({ apiKey: process.env.GEMINI_API_KEY, modelo: process.env.GEMINI_MODEL, log: (m) => console.log(`[${hora()}] ${m}`) })
  : null;

const HERRAMIENTAS = {
  identificar_cliente: store.identificarCliente,
  estado_cuenta: store.estadoCuenta,
  estado_pedido: store.estadoPedido,
  ultimo_pedido: store.ultimoPedido,
  buscar_productos: store.buscarProductos,
  cotizar_pedido: store.cotizarPedido,
  confirmar_pedido: store.confirmarPedido,
  derivar_vendedor: store.derivarVendedor,
  info_empresa: store.infoEmpresa,
};

const responder = (res, status, body, tipo = 'application/json; charset=utf-8') => {
  res.writeHead(status, { 'content-type': tipo });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
};

function autorizado(req) {
  if (!API_KEY) return true;
  // Las herramientas mandan x-api-key; el LLM propio de ElevenLabs manda "Authorization: Bearer".
  const bearer = String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
  const recibido = Buffer.from(String(req.headers['x-api-key'] ?? bearer));
  const esperado = Buffer.from(API_KEY);
  return recibido.length === esperado.length && timingSafeEqual(recibido, esperado);
}

async function leerJson(req, max = 100_000) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > max) throw new ErrorNegocio('payload_grande', 'Cuerpo demasiado grande.', 413);
  }
  if (!raw) return {};
  try { return JSON.parse(raw); } catch { throw new ErrorNegocio('json_invalido', 'JSON inválido.'); }
}

const hora = () => new Date().toLocaleTimeString('es-AR');

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (req.method === 'GET' && url.pathname === '/health') return responder(res, 200, { ok: true });
    if (req.method === 'GET' && url.pathname === '/') return responder(res, 200, PANEL_HTML, 'text/html; charset=utf-8');
    if (req.method === 'GET' && url.pathname === '/panel.json') return responder(res, 200, store._snapshot());
    if (req.method === 'GET' && url.pathname === '/portal') {
      return responder(res, 200, await readFile(new URL('../public/portal.html', import.meta.url), 'utf8'), 'text/html; charset=utf-8');
    }
    // Archivos estáticos de public/ (solo nombres simples y extensiones conocidas: nada de "../").
    const estatico = url.pathname.match(/^\/static\/([a-z0-9-]+\.(js|svg|png|css|woff2))$/i);
    if (req.method === 'GET' && estatico) {
      const tipos = { js: 'text/javascript', svg: 'image/svg+xml', png: 'image/png', css: 'text/css', woff2: 'font/woff2' };
      try {
        const contenido = await readFile(new URL(`../public/${estatico[1]}`, import.meta.url));
        const tipo = tipos[estatico[2].toLowerCase()];
        res.writeHead(200, { 'content-type': /^(text\/|image\/svg)/.test(tipo) ? `${tipo}; charset=utf-8` : tipo });
        return res.end(contenido);
      } catch { return responder(res, 404, { error: 'no_encontrado' }); }
    }
    // Simula la sesión del portal: en producción el cliente sale de la cookie de sesión, no de la query.
    if (req.method === 'GET' && url.pathname === '/portal/clientes') return responder(res, 200, store.listaClientesDemo());
    if (req.method === 'GET' && url.pathname === '/portal/resumen') {
      return responder(res, 200, store.resumenPortal({ cliente_id: url.searchParams.get('cliente_id') }));
    }
    // Prompt y saludo de la llamada desde el portal (se mandan como override al iniciar la sesión).
    // Sin cliente_id es la versión sin sesión: Azul pide CUIT y PIN, como por teléfono.
    if (req.method === 'GET' && url.pathname === '/portal/sesion') {
      const id = url.searchParams.get('cliente_id');
      if (!id) return responder(res, 200, { prompt: armarPrompt(SESION_TELEFONO), saludo: SALUDO_GENERICO });
      const { cliente } = store.resumenPortal({ cliente_id: id });
      return responder(res, 200, { prompt: armarPrompt(sesionPortal(cliente)), saludo: saludoPortal(cliente) });
    }
    if (req.method === 'GET' && url.pathname === '/portal/publico') return responder(res, 200, store.catalogoPublico());

    if (req.method === 'POST' && /^\/llm(\/v1)?\/chat\/completions$/.test(url.pathname)) {
      if (!autorizado(req)) return responder(res, 401, { error: 'no_autorizado' });
      if (!proxyLlm) return responder(res, 503, { error: 'Falta GEMINI_API_KEY' });
      return await proxyLlm.manejar(await leerJson(req, 2_000_000), res);
    }

    const m = url.pathname.match(/^\/tools\/([a-z_]+)$/);
    if (req.method === 'POST' && m && HERRAMIENTAS[m[1]]) {
      if (!autorizado(req)) return responder(res, 401, { error: 'no_autorizado' });
      const params = await leerJson(req);
      console.log(`[${hora()}] → ${m[1]}`, JSON.stringify(params));
      const resultado = HERRAMIENTAS[m[1]](params);
      console.log(`[${hora()}] ← ${m[1]} ok`);
      return responder(res, 200, resultado);
    }
    return responder(res, 404, { error: 'no_encontrado' });
  } catch (err) {
    if (err instanceof ErrorNegocio) {
      console.log(`[${hora()}] ← ${err.codigo}: ${err.message}`);
      // 200 con "error" para que el agente lea el mensaje y lo maneje en la charla.
      return responder(res, 200, { error: err.codigo, mensaje: err.message });
    }
    console.error(err);
    return responder(res, 500, { error: 'error_interno', mensaje: 'Falla del sistema. Ofrecé derivar a un vendedor.' });
  }
});

server.listen(PORT, () => {
  console.log(`API de Tuerca Sur en http://localhost:${PORT}  (panel en /)`);
  if (!API_KEY) console.warn('⚠ Sin API_KEY: cualquiera con la URL puede llamar a las herramientas.');
  console.log(proxyLlm ? `LLM propio activo en /llm → Gemini (${process.env.GEMINI_MODEL ?? 'gemini-3.5-flash-lite'})` : 'LLM propio desactivado (sin GEMINI_API_KEY)');
});

// Panel para proyectar en la demo: muestra en vivo los pedidos y casos que crea el agente.
const PANEL_HTML = `<!doctype html><html lang="es"><meta charset="utf-8"><title>Tuerca Sur · pedidos por voz</title>
<style>
body{font-family:system-ui,sans-serif;background:#111;color:#eee;margin:2rem}
h1{font-weight:600}h2{color:#f5a623;margin-top:2rem}
.card{background:#1d1d1d;border-radius:12px;padding:1rem 1.25rem;margin:.75rem 0;animation:in .4s}
@keyframes in{from{opacity:0;transform:translateY(8px)}}
.muted{color:#999}.tag{background:#333;border-radius:6px;padding:2px 8px;margin-left:.5rem;font-size:.85em}
.warn{color:#ff7b72}ul{margin:.5rem 0 0}
</style>
<h1>🔩 Distribuidora Tuerca Sur — pedidos tomados por el asistente</h1>
<div id="app" class="muted">Esperando la primera llamada…</div>
<script>
async function tick(){
  const d = await (await fetch('/panel.json')).json();
  if(!d.pedidos.length && !d.derivaciones.length) return;
  const ped = d.pedidos.slice().reverse().map(p => '<div class="card"><b>'+p.numero+'</b><span class="tag">'+p.cliente_id+'</span><span class="tag">'+p.estado+'</span>'
    + (p.observaciones.length ? '<div class="warn">'+p.observaciones.join(' ')+'</div>' : '')
    + '<ul>'+p.items.map(i => '<li>'+i.cantidad+' × '+i.sku+'</li>').join('')+'</ul></div>').join('');
  const cas = d.derivaciones.slice().reverse().map(c => '<div class="card"><b>'+c.numero+'</b><span class="tag">'+(c.cliente_id||'sin identificar')+'</span> → '+c.vendedor+'<div class="muted">'+c.motivo+'</div></div>').join('');
  document.getElementById('app').innerHTML = '<h2>Pedidos</h2>'+(ped||'<p class="muted">—</p>')+'<h2>Derivados a vendedor</h2>'+(cas||'<p class="muted">—</p>');
}
setInterval(tick, 1500); tick();
</script></html>`;
