// Proxy "LLM propio" para ElevenLabs → Gemini (endpoint compatible con OpenAI).
//
// Por qué existe:
// 1. Gemini 3 exige que cada tool_call de un turno anterior vuelva con su thought_signature
//    (extra_content.google.thought_signature). Si el cliente no la reenvía, responde 400.
//    El proxy guarda las firmas que devuelve Gemini y las reinyecta; si no la tiene, usa la
//    firma comodín que Google documenta para historiales que vienen de otro lado.
// 2. Fija el modelo y apaga el razonamiento: en voz, cada segundo de latencia se nota.
// 3. La clave de Gemini queda en esta máquina: ElevenLabs solo conoce la clave del proxy.

const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
const FIRMA_COMODIN = 'skip_thought_signature_validator';
const CAMPOS_PERMITIDOS = ['messages', 'tools', 'tool_choice', 'stream', 'stream_options', 'temperature', 'max_tokens', 'max_completion_tokens', 'top_p', 'stop', 'n'];

export function crearProxyLlm({ apiKey, modelo = 'gemini-3.5-flash-lite', razonamiento = 'none', fetchImpl = fetch, log = () => {} }) {
  const firmas = new Map(); // tool_call.id → thought_signature
  const MAX_FIRMAS = 2000;

  const recordar = (id, firma) => {
    if (!id || !firma) return;
    firmas.set(id, firma);
    if (firmas.size > MAX_FIRMAS) firmas.delete(firmas.keys().next().value);
  };

  function prepararCuerpo(entrada) {
    const cuerpo = Object.fromEntries(CAMPOS_PERMITIDOS.filter((k) => entrada[k] !== undefined).map((k) => [k, entrada[k]]));
    cuerpo.model = modelo;
    if (razonamiento) cuerpo.reasoning_effort = razonamiento;
    let reinyectadas = 0;
    let comodines = 0;
    cuerpo.messages = (entrada.messages ?? []).map((m) => {
      if (m?.role !== 'assistant' || !Array.isArray(m.tool_calls)) return m;
      return {
        ...m,
        tool_calls: m.tool_calls.map((tc) => {
          if (tc?.extra_content?.google?.thought_signature) return tc;
          const firma = firmas.get(tc.id);
          firma ? reinyectadas++ : comodines++;
          return { ...tc, extra_content: { google: { thought_signature: firma ?? FIRMA_COMODIN } } };
        }),
      };
    });
    return { cuerpo, reinyectadas, comodines };
  }

  // Lee las firmas de una respuesta (completa o un chunk de streaming).
  function capturarFirmas(json) {
    for (const choice of json?.choices ?? []) {
      for (const tc of (choice.message ?? choice.delta)?.tool_calls ?? []) {
        recordar(tc.id, tc.extra_content?.google?.thought_signature);
      }
    }
  }

  async function manejar(entrada, res) {
    const { cuerpo, reinyectadas, comodines } = prepararCuerpo(entrada);
    const inicio = Date.now();
    const r = await fetchImpl(GEMINI_URL, {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify(cuerpo),
    });
    log(`LLM ${modelo} → ${r.status} (${Date.now() - inicio} ms hasta headers, stream=${!!cuerpo.stream}, firmas reinyectadas=${reinyectadas}, comodín=${comodines})`);

    if (!cuerpo.stream || !r.ok) {
      const texto = await r.text();
      try { capturarFirmas(JSON.parse(texto)); } catch { /* error no JSON: se reenvía tal cual */ }
      res.writeHead(r.status, { 'content-type': r.headers.get('content-type') ?? 'application/json' });
      return res.end(texto);
    }

    // Streaming: se reenvía cada chunk apenas llega y, de paso, se leen las firmas.
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
    const decoder = new TextDecoder();
    let pendiente = '';
    for await (const chunk of r.body) {
      res.write(chunk);
      pendiente += decoder.decode(chunk, { stream: true });
      const lineas = pendiente.split('\n');
      pendiente = lineas.pop();
      for (const linea of lineas) {
        const dato = linea.startsWith('data:') ? linea.slice(5).trim() : '';
        if (dato && dato !== '[DONE]') { try { capturarFirmas(JSON.parse(dato)); } catch { /* chunk parcial */ } }
      }
    }
    res.end();
  }

  return { manejar, prepararCuerpo, capturarFirmas, _firmas: firmas };
}
