// Función de Vercel: todas las rutas entran acá (ver vercel.json) y las atiende el mismo handler
// que el servidor local. El estado va a Upstash Redis (variables KV_REST_API_URL y KV_REST_API_TOKEN).
import { crearApp } from '../src/app.js';

const { manejar } = crearApp();

export default manejar;
