// Handler HTTP de la demo. Lo usan el servidor local (src/server.js) y la función de Vercel (api/index.js).
import { timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { ErrorNegocio } from './logic.js';
import { crearProxyLlm } from './llm-proxy.js';
import { crearPersistencia } from './persistencia.js';
import { armarPrompt, sesionPortal, saludoPortal, SESION_TELEFONO, SALUDO_GENERICO } from './prompt.js';

// Herramientas que cambian el estado: después de usarlas hay que guardarlo.
const MODIFICAN = new Set(['cotizar_pedido', 'confirmar_pedido', 'derivar_vendedor']);

const herramientas = (s) => ({
  identificar_cliente: s.identificarCliente,
  estado_cuenta: s.estadoCuenta,
  estado_pedido: s.estadoPedido,
  ultimo_pedido: s.ultimoPedido,
  buscar_productos: s.buscarProductos,
  cotizar_pedido: s.cotizarPedido,
  confirmar_pedido: s.confirmarPedido,
  derivar_vendedor: s.derivarVendedor,
  info_empresa: s.infoEmpresa,
});

const responder = (res, status, body, tipo = 'application/json; charset=utf-8') => {
  res.writeHead(status, { 'content-type': tipo, 'cache-control': 'no-store' });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
};

async function leerJson(req, max = 100_000) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > max) throw new ErrorNegocio('payload_grande', 'Cuerpo demasiado grande.', 413);
  }
  if (!raw) return {};
  try { return JSON.parse(raw); } catch { throw new ErrorNegocio('json_invalido', 'JSON inválido.'); }
}

export const hora = () => new Date().toLocaleTimeString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires' });

export function crearApp({ env = process.env, persistencia = crearPersistencia(env), log = (m) => console.log(`[${hora()}] ${m}`) } = {}) {
  const API_KEY = env.API_KEY ?? '';
  const proxyLlm = env.GEMINI_API_KEY ? crearProxyLlm({ apiKey: env.GEMINI_API_KEY, modelo: env.GEMINI_MODEL, log }) : null;

  function autorizado(req) {
    if (!API_KEY) return true;
    // Las herramientas mandan x-api-key; el LLM propio de ElevenLabs manda "Authorization: Bearer".
    const bearer = String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
    const recibido = Buffer.from(String(req.headers['x-api-key'] ?? bearer));
    const esperado = Buffer.from(API_KEY);
    return recibido.length === esperado.length && timingSafeEqual(recibido, esperado);
  }

  async function manejar(req, res) {
    const url = new URL(req.url, 'http://localhost');
    // En Vercel todo entra por /api con la ruta original en ?ruta= (ver vercel.json).
    if (url.searchParams.has('ruta')) {
      url.pathname = url.searchParams.get('ruta') || '/';
      url.searchParams.delete('ruta');
    }
    try {
      if (req.method === 'GET' && url.pathname === '/health') return responder(res, 200, { ok: true, estado: persistencia.tipo, llm: !!proxyLlm });
      if (req.method === 'GET' && url.pathname === '/') return responder(res, 200, PANEL_HTML, 'text/html; charset=utf-8');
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
      if (req.method === 'GET' && url.pathname === '/portal/sesion' && !url.searchParams.get('cliente_id')) {
        // Sin cliente: versión sin sesión, Azul pide CUIT y PIN como por teléfono.
        return responder(res, 200, { prompt: armarPrompt(SESION_TELEFONO), saludo: SALUDO_GENERICO });
      }

      if (req.method === 'POST' && /^\/llm(\/v1)?\/chat\/completions$/.test(url.pathname)) {
        if (!autorizado(req)) return responder(res, 401, { error: 'no_autorizado' });
        if (!proxyLlm) return responder(res, 503, { error: 'Falta GEMINI_API_KEY' });
        return await proxyLlm.manejar(await leerJson(req, 2_000_000), res);
      }

      // Vuelve la demo a los datos de fábrica (antes de presentar). Pide la API_KEY.
      if (req.method === 'POST' && url.pathname === '/demo/reiniciar') {
        if (!autorizado(req)) return responder(res, 401, { error: 'no_autorizado' });
        await persistencia.reiniciar();
        log('demo reiniciada');
        return responder(res, 200, { ok: true });
      }

      // De acá para abajo todo usa el estado de la demo.
      const m = url.pathname.match(/^\/tools\/([a-z_]+)$/);
      const esHerramienta = req.method === 'POST' && m;
      if (esHerramienta && !autorizado(req)) return responder(res, 401, { error: 'no_autorizado' });
      const params = esHerramienta ? await leerJson(req) : null;

      const { store, guardar } = await persistencia.abrir();

      if (req.method === 'GET' && url.pathname === '/panel.json') return responder(res, 200, store._snapshot());
      // Simula la sesión del portal: en producción el cliente sale de la cookie de sesión, no de la query.
      if (req.method === 'GET' && url.pathname === '/portal/clientes') return responder(res, 200, store.listaClientesDemo());
      if (req.method === 'GET' && url.pathname === '/portal/resumen') {
        return responder(res, 200, store.resumenPortal({ cliente_id: url.searchParams.get('cliente_id') }));
      }
      // Prompt y saludo de la llamada desde el portal (se mandan como override al iniciar la sesión).
      if (req.method === 'GET' && url.pathname === '/portal/sesion') {
        const { cliente } = store.resumenPortal({ cliente_id: url.searchParams.get('cliente_id') });
        return responder(res, 200, { prompt: armarPrompt(sesionPortal(cliente)), saludo: saludoPortal(cliente) });
      }
      if (req.method === 'GET' && url.pathname === '/portal/publico') return responder(res, 200, store.catalogoPublico());

      const herramienta = esHerramienta && herramientas(store)[m[1]];
      if (herramienta) {
        log(`→ ${m[1]} ${JSON.stringify(params)}`);
        const resultado = herramienta(params);
        if (MODIFICAN.has(m[1])) await guardar();
        log(`← ${m[1]} ok`);
        return responder(res, 200, resultado);
      }
      return responder(res, 404, { error: 'no_encontrado' });
    } catch (err) {
      if (err instanceof ErrorNegocio) {
        log(`← ${err.codigo}: ${err.message}`);
        // 200 con "error" para que el agente lea el mensaje y lo maneje en la charla.
        return responder(res, 200, { error: err.codigo, mensaje: err.message });
      }
      console.error(err);
      return responder(res, 500, { error: 'error_interno', mensaje: 'Falla del sistema. Ofrecé derivar a un vendedor.' });
    }
  }

  return { manejar, persistencia, proxyLlm };
}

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
