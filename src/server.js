// Servidor local de la demo. Sin dependencias: node src/server.js
// En Vercel el mismo handler corre como función (api/index.js).
import http from 'node:http';
import { crearApp } from './app.js';

const PORT = Number(process.env.PORT ?? 8787);
const { manejar, persistencia, proxyLlm } = crearApp();

http.createServer(manejar).listen(PORT, () => {
  console.log(`API de Tuerca Sur en http://localhost:${PORT}  (panel en /, portal en /portal)`);
  console.log(`Estado de la demo: ${persistencia.tipo === 'redis' ? 'Upstash Redis' : 'en memoria'}`);
  if (!process.env.API_KEY) console.warn('⚠ Sin API_KEY: cualquiera con la URL puede llamar a las herramientas.');
  console.log(proxyLlm ? `LLM propio activo en /llm → Gemini (${process.env.GEMINI_MODEL ?? 'gemini-3.5-flash-lite'})` : 'LLM propio desactivado (sin GEMINI_API_KEY)');
});
