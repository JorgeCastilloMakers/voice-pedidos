// Dónde vive el estado de la demo.
// - Local (sin variables de Redis): un solo store en memoria, como siempre.
// - Vercel: cada request puede caer en una instancia distinta, así que el estado se guarda como un
//   JSON en Upstash Redis. Cada request arma un store nuevo, le carga el estado y, si una herramienta
//   lo cambió, lo vuelve a guardar. Para una demo alcanza; no está pensado para pedidos simultáneos.
import { crearStore } from './logic.js';

const SEMANA_S = 7 * 24 * 60 * 60;

export function crearPersistencia(env = process.env, { fetchImpl = fetch } = {}) {
  // La integración de Vercel crea KV_REST_API_*; una base creada en upstash.com usa UPSTASH_REDIS_REST_*.
  const url = env.KV_REST_API_URL ?? env.UPSTASH_REDIS_REST_URL;
  const token = env.KV_REST_API_TOKEN ?? env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? enRedis({ url, token, clave: env.ESTADO_CLAVE ?? 'tuerca-sur:estado', fetchImpl }) : enMemoria();
}

function enMemoria() {
  let store = crearStore();
  return {
    tipo: 'memoria',
    abrir: async () => ({ store, guardar: async () => {} }),
    reiniciar: async () => { store = crearStore(); },
  };
}

function enRedis({ url, token, clave, fetchImpl }) {
  // API REST de Upstash: un POST con el comando como array JSON.
  async function comando(...args) {
    const r = await fetchImpl(url, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(args),
    });
    const json = await r.json().catch(() => ({}));
    if (!r.ok || json.error) throw new Error(`Redis ${args[0]} falló: ${json.error ?? r.status}`);
    return json.result;
  }

  return {
    tipo: 'redis',
    async abrir() {
      const store = crearStore();
      const guardado = await comando('GET', clave);
      if (guardado) store._importar(JSON.parse(guardado));
      // El estado expira a la semana sin uso: la demo vuelve sola a los datos de fábrica.
      return { store, guardar: () => comando('SET', clave, JSON.stringify(store._exportar()), 'EX', String(SEMANA_S)) };
    },
    reiniciar: () => comando('DEL', clave),
  };
}
