<p align="center">
  <img src="docs/azul.svg" width="140" alt="Azul, la mascota del asistente: una tuerca celeste con headset">
</p>

<h1 align="center">Tuerca Sur · asistente de pedidos por voz</h1>

<p align="center"><b>Azul</b> toma pedidos, consulta stock y crédito por voz. POC con ElevenLabs + Gemini.</p>

Demo para el IA Café: un agente de voz de ElevenLabs que atiende a clientes de una distribuidora ferretera
mayorista **inventada** ("Distribuidora Tuerca Sur"). El modelo de negocio es el de un B2B mayorista típico:
lista de precios por cliente, cuenta corriente con cupo, pedido pendiente de validación y flete a liquidar al
facturar.

```
Portal web (/portal) ⇄ Agente ElevenLabs ──webhooks (x-api-key)──► túnel ──► API local (src/server.js)
                          └──LLM propio (Bearer)────────────► túnel ──► /llm (proxy) ──► Gemini
```

![Portal mayorista con sesión iniciada: crédito disponible, último pedido y el pedido tomado por voz con la nota del cliente](docs/portal-sesion.png)

## Qué hace el agente

1. Identifica al cliente (CUIT o número + PIN).
2. Estado de pedido (transporte, guía, motivo de rechazo).
3. Estado de cuenta y crédito disponible.
4. Busca productos con el precio de **su** lista y stock ("broca de 8" → mechas de 8 mm).
5. Repite el último pedido con cambios, cotiza, avisa faltantes con alternativa y controla el crédito.
6. Confirma el pedido (solo con un "sí" explícito) o deriva a un vendedor.

## Guion para la demo

| Cliente | Identificación | Qué mostrar |
|---|---|---|
| Ferretería Don Mario (Mario) | CUIT 20-12345678-9 · PIN 1234 | "¿Qué pasó con mi último pedido?" → despachado con guía. Después: "Mandame lo mismo pero sumale 10 cajas de autoperforantes" → la mecha Ezeta de 8 no hay, ofrece la Bosch. |
| Corralón Los Andes (Graciela) | Cliente 1002 · PIN 5678 | Lista B con descuento, pedido en preparación. |
| Bulonera El Faro (Ricardo) | Cliente 1003 · PIN 4321 | Factura vencida: el pedido queda retenido. "Quiero negociar el plazo" → deriva a Laura Giménez. |

**Portal web:** `http://localhost:8787/portal` simula la home del portal mayorista con sesión iniciada (se cambia de cliente arriba a la derecha). Usa una paleta celeste y neutros, Fraunces + Zalando Sans para textos e IBM Plex Mono para importes, con componentes típicos de un portal B2B (header, KPIs, lista de pedidos, catálogo). El botón "Hablar con Azul" abre el asistente con su mascota (`public/azul-bot.js`): una tuerca hexagonal con dos ojos, en SVG, que respira y mira alrededor en reposo, se estira con la voz al hablar, se acerca al escuchar gira mientras consulta el sistema y se pone un headset al entrar en llamada (se lo saca al cortar). En el selector de arriba a la derecha hay dos versiones: **con sesión** (un cliente elegido) y **sin sesión** ("Sin sesión (visitante)", `?cliente=publico`), una home pública con los destacados sin precio y un botón "Ingresar".

| Asistente abierto | Portal sin sesión |
|---|---|
| ![Panel de Azul con sugerencias de qué pedirle](docs/portal-azul.png) | ![Home pública: Azul identifica al cliente por CUIT y PIN](docs/portal-publico.png) |

**Panel interno (`/`):** lo que el asistente registró, para mostrar en pantalla durante la demo.

![Panel interno con el pedido confirmado por voz y el caso derivado al vendedor](docs/panel.png)

**Cómo se arma el prompt según el canal.** `agent/prompt.md` es una sola plantilla con el marcador `{{sesion}}`; `src/prompt.js` la completa:
- **Agente en ElevenLabs (teléfono y página de prueba):** guarda la versión telefónica del prompt. Pide CUIT o número de cliente y PIN y usa `identificar_cliente`. Su primer mensaje es `{{saludo}}` (ver abajo), así que quien inicie la sesión tiene que mandar esa variable.
- **Portal con sesión:** pide `GET /portal/sesion?cliente_id=…` y manda el prompt como *override* y el saludo como variable `saludo` al iniciar la llamada. El prompt dice "el cliente ya inició sesión, no pidas CUIT ni PIN" y el saludo va con su nombre. El saludo no va como override de `first_message` porque ElevenLabs lo rechaza ("Override for field 'first_message' is not allowed by config") aunque el permiso esté habilitado; como variable sí anda. La contra: ElevenLabs exige la variable en cada sesión (no usa el valor por defecto), así que una sesión que no la mande falla con "Missing required dynamic variables". Para teléfono hace falta un webhook de inicio de conversación que devuelva `saludo`.
- **Portal sin sesión:** `/portal/sesion` sin cliente devuelve la versión telefónica y el saludo genérico.

Si cambiás `agent/prompt.md`, el portal toma el cambio al instante. Para el teléfono hay que subir la versión telefónica al agente. En producción el override debería salir del servidor (signed URL), no del navegador.

**Probar sin gastar minutos:** `node scripts/simular-llamada.mjs C-1001 "frase 1" "frase 2" …` (o `publico` en vez del cliente) simula la llamada contra Gemini y las herramientas reales, solo texto.

El panel `http://localhost:8787` muestra en vivo los pedidos y derivaciones que carga el agente: proyectalo al lado.

## Levantarlo

```bash
# 1. API + proxy de Gemini (la clave de la API está en .api-key, fuera de git)
API_KEY=$(cat .api-key) GEMINI_API_KEY=<tu clave de Gemini> npm start

# 2. Túnel público (otra terminal)
"/c/Program Files (x86)/cloudflared/cloudflared.exe" tunnel --no-autoupdate --url http://localhost:8787
```

⚠️ El túnel rápido de cloudflared **cambia de URL cada vez que se reinicia**. Hay que actualizar la URL de las 9
herramientas del agente **y del LLM propio** en ElevenLabs, o pedírselo a Claude. Los datos viven en memoria: reiniciar la
API vuelve todo al estado inicial (útil antes de la demo).

## LLM: Gemini con clave propia

El agente usa "custom LLM" apuntando a `/llm` de esta API (src/llm-proxy.js), que reenvía a Gemini (`gemini-3.5-flash-lite`, sin razonamiento, ~1–1,5 s). El proxy:

- reinyecta las `thought_signature` que Gemini 3 exige en los turnos con herramientas (si no, responde 400);
- fija modelo y razonamiento, y descarta campos que Gemini no conoce;
- mantiene la clave de Gemini en esta máquina: ElevenLabs se autentica contra el proxy con la clave de la API.

Si el proxy no responde en 4 s, ElevenLabs cae a su LLM por defecto (backup), que sí consume créditos de ElevenLabs.

## Tests

```bash
npm test
```

## ElevenLabs

**Guía paso a paso para crear el agente: [docs/elevenlabs.md](docs/elevenlabs.md).** Las definiciones de las 9 herramientas están en [`agent/tools.json`](agent/tools.json) y el prompt en [`agent/prompt.md`](agent/prompt.md).

- Voz rioplatense, duración máxima 4 min con aviso a los 30 s, `end_call` activo.
- La clave de la API va como secreto de ElevenLabs en el header `x-api-key` de cada herramienta.
- Cuenta gratuita: probá primero en **modo texto** (panel del agente o `scripts/simular-llamada.mjs`) y guardá los minutos de voz para ensayar.

## Publicar en Vercel (URL fija, sin túnel)

El mismo handler (`src/app.js`) corre en local (`src/server.js`) y como función de Vercel (`api/index.js`); `vercel.json` manda todas las rutas a esa función. Como en Vercel cada request puede caer en una instancia distinta, el estado de la demo (pedidos por voz, cotizaciones, casos y stock) se guarda en **Upstash Redis** como un solo JSON. En local, sin esas variables, sigue en memoria.

1. En Vercel: **Add New → Project**, importar este repo. Framework: *Other*, sin build.
2. En el proyecto: **Storage → Upstash (Redis) → Create**, plan gratis, y conectarlo al proyecto. Eso crea `KV_REST_API_URL` y `KV_REST_API_TOKEN`.
3. **Settings → Environment Variables**:
   - `API_KEY`: el contenido de `.api-key` (tiene que coincidir con el secreto que usa el agente de ElevenLabs).
   - `GEMINI_API_KEY`: la clave de Gemini.
4. **Redeploy** para que tome las variables. `GET /health` tiene que responder `"estado":"redis","llm":true`.
5. Apuntar las herramientas y el LLM propio del agente de ElevenLabs al dominio de Vercel (una sola vez).

Antes de presentar, para volver a los datos de fábrica: `curl -X POST https://<dominio>/demo/reiniciar -H "x-api-key: <API_KEY>"`. Si nadie lo usa, el estado se borra solo a la semana.

Límite conocido: cada request lee y escribe el estado completo, así que dos pedidos confirmados en el mismo instante podrían pisarse. Para una demo no pasa; para producción iría una base de datos de verdad.
