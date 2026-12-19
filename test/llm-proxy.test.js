import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crearProxyLlm } from '../src/llm-proxy.js';

const llamada = (id, firma) => ({ id, type: 'function', function: { name: 'buscar_productos', arguments: '{}' }, ...(firma ? { extra_content: { google: { thought_signature: firma } } } : {}) });

test('fija modelo y razonamiento, y descarta campos que Gemini no conoce', () => {
  const p = crearProxyLlm({ apiKey: 'x' });
  const { cuerpo } = p.prepararCuerpo({ model: 'otro', messages: [], stream: true, user_id: 'abc', elevenlabs_extra_body: {} });
  assert.equal(cuerpo.model, 'gemini-3.5-flash-lite');
  assert.equal(cuerpo.reasoning_effort, 'none');
  assert.equal(cuerpo.stream, true);
  assert.equal('user_id' in cuerpo, false);
  assert.equal('elevenlabs_extra_body' in cuerpo, false);
});

test('reinyecta la firma guardada y usa la comodín si no la tiene', () => {
  const p = crearProxyLlm({ apiKey: 'x' });
  p.capturarFirmas({ choices: [{ delta: { tool_calls: [llamada('call_1', 'FIRMA-REAL')] } }] });
  const { cuerpo, reinyectadas, comodines } = p.prepararCuerpo({
    messages: [
      { role: 'user', content: 'hola' },
      { role: 'assistant', content: null, tool_calls: [llamada('call_1'), llamada('call_2')] },
      { role: 'assistant', content: null, tool_calls: [llamada('call_3', 'YA-VENIA')] },
    ],
  });
  const firmas = cuerpo.messages.slice(1).flatMap((m) => m.tool_calls.map((t) => t.extra_content.google.thought_signature));
  assert.deepEqual(firmas, ['FIRMA-REAL', 'skip_thought_signature_validator', 'YA-VENIA']);
  assert.equal(reinyectadas, 1);
  assert.equal(comodines, 1);
});

test('en streaming reenvía los chunks tal cual y guarda las firmas', async () => {
  const chunks = [
    'data: {"choices":[{"delta":{"tool_calls":[{"id":"call_9","extra_content":{"google":{"thought_signature":"S9"}},',
    '"function":{"name":"x","arguments":"{}"}}]}}]}\n\n',
    'data: [DONE]\n\n',
  ].map((s) => new TextEncoder().encode(s));
  const fetchImpl = async () => ({ ok: true, status: 200, headers: new Map(), body: (async function* () { yield* chunks; })() });
  const p = crearProxyLlm({ apiKey: 'x', fetchImpl });
  const escrito = [];
  const res = { writeHead() {}, write: (c) => escrito.push(Buffer.from(c).toString()), end() {} };
  await p.manejar({ messages: [], stream: true }, res);
  assert.equal(escrito.join(''), chunks.map((c) => Buffer.from(c).toString()).join(''));
  assert.equal(p._firmas.get('call_9'), 'S9');
});
