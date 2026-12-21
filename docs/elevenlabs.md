# Crear el agente en ElevenLabs

Guía para armar desde cero el agente "Azul" en una cuenta de ElevenLabs (alcanza con el plan gratis). Se hace una sola vez; después solo se ajusta el prompt.

**Antes de empezar** necesitás:

- La API publicada (Vercel, ver README) o corriendo en local con un túnel. En esta guía, `<DOMINIO>` es ese dominio, por ejemplo `mi-demo.vercel.app`. Comprobá que `https://<DOMINIO>/health` responda `"ok":true`.
- El valor de `API_KEY` (el mismo que pusiste en Vercel o en `.api-key`).

## 1. Crear el agente

1. En [elevenlabs.io](https://elevenlabs.io), menú **Agents → Create agent → Blank template**.
2. Nombre: `Tuerca Sur · Asistente de pedidos`.
3. **Agent language:** Spanish.

## 2. Guardar la clave como secreto

Las herramientas y el LLM usan la misma clave, así que conviene cargarla una vez:

1. **Agents → Settings → Secrets → Add secret**.
2. Nombre `tuerca-sur-api-key`, valor: tu `API_KEY`.

## 3. Pestaña Agent

| Campo | Valor |
|---|---|
| **First message** | `{{saludo}}` |
| **System prompt** | El contenido de [`agent/prompt.md`](../agent/prompt.md), reemplazando `{{sesion}}` por la versión telefónica: el texto `SESION_TELEFONO` de [`src/prompt.js`](../src/prompt.js). Más fácil: con la API corriendo, `GET https://<DOMINIO>/portal/sesion` devuelve el prompt ya armado en el campo `prompt`. |
| **Dynamic variables** | Al escribir `{{saludo}}` aparece la variable. Valor de prueba: `Hola, te habla Azul, de Distribuidora Tuerca Sur. ¿En qué te puedo ayudar?` |
| **Temperature** | 0.2 |

Sobre `{{saludo}}`: el portal manda el saludo con el nombre del cliente como variable al iniciar la llamada. ElevenLabs exige la variable en **cada** sesión (el valor de prueba no se usa como respaldo), así que si probás desde el panel de ElevenLabs tenés que completarla. Se usa variable y no override de `first_message` porque ElevenLabs rechaza ese override aunque esté habilitado.

### LLM

Dos opciones:

- **LLM propio (como está la demo, más barato):** en **LLM** elegí **Custom LLM**.
  - **Server URL:** `https://<DOMINIO>/llm`
  - **Model ID:** `gemini-3.5-flash-lite`
  - **API key:** el secreto `tuerca-sur-api-key` (ElevenLabs lo manda como `Authorization: Bearer`).
  - El servidor reenvía a Gemini con `GEMINI_API_KEY`, así que esa variable tiene que estar cargada.
- **LLM de ElevenLabs (más simple):** elegí cualquiera de la lista (por ejemplo un Gemini Flash). No necesitás `/llm` ni la clave de Gemini, pero el costo del LLM lo cobra ElevenLabs.

### Herramientas

Crear las 9 herramientas de [`agent/tools.json`](../agent/tools.json). Para cada una: **Tools → Add tool → Webhook**.

| Campo | Valor |
|---|---|
| Name | `name` del JSON (tiene que coincidir exacto: el servidor enruta por nombre) |
| Description | `description` del JSON, copiada tal cual (el modelo decide cuándo usarla leyendo esto) |
| Method / URL | `POST` · `https://<DOMINIO>/tools/<name>` |
| Response timeout | 10 s |
| Headers | `x-api-key` → tipo **Secret** → `tuerca-sur-api-key` |
| Body parameters | Los de `request_body.properties`, con su tipo, descripción y si son obligatorios (`required`). `cotizar_pedido.items` es un array de objetos `{sku, cantidad}` y `confirmar_pedido.entrega` es un objeto `{tipo, codigo}` con `tipo` en `transporte`, `retiro` o `reparto_propio`. |
| Pre-tool speech | **Force** en `estado_cuenta`, `estado_pedido`, `ultimo_pedido` y `buscar_productos` (dice "dame un segundo…" antes de buscar); **Auto** en el resto. |

Además, en **System tools** activá **End call** para que Azul corte cuando el cliente se despide.

Para probar una herramienta sin el agente:

```sh
curl -X POST https://<DOMINIO>/tools/info_empresa -H "x-api-key: <API_KEY>" -H "content-type: application/json" -d '{}'
```

## 4. Voz

- **Voice:** una voz en español rioplatense de la Voice Library. La demo usa "Azul María" (`5cAEl5pmt1KzVALYwoXh`); si no aparece en tu cuenta, agregala desde la biblioteca o elegí otra.
- **TTS model:** el turbo/flash más nuevo (menor latencia).
- Stability 0.5, Similarity 0.75, Speed 1.0.

## 5. Advanced y Security

- **Max conversation duration:** 240 s (cuida el saldo del plan gratis), con aviso 30 s antes.
- **Turn timeout:** 7 s.
- **Security → Overrides:** habilitá **System prompt**, **First message** y **Language**. El portal manda otro prompt cuando el cliente ya inició sesión ("no pidas CUIT ni PIN").
- **Security → Allowlist (recomendado):** agregá tu dominio (`<DOMINIO>`) y `localhost`. Así solo tu portal puede abrir llamadas con este agente; sin allowlist, cualquiera que tenga el ID del agente puede gastar tus créditos.

## 6. Conectar el portal

Copiá el ID del agente (arriba en la página del agente, empieza con `agent_`) y pegalo en `AGENT_ID` de [`public/portal.html`](../public/portal.html). Hacé push y Vercel publica el cambio.

## 7. Probar

1. Primero en **texto**: desde el panel del agente, **Test AI agent** en modo chat (completando `saludo`). No gasta minutos de voz. También sirve el simulador local: `node scripts/simular-llamada.mjs C-1001 "¿cómo viene mi último pedido?"`.
2. Después en el portal, `/portal`, con "Hablar con Azul". Los clientes y PIN de prueba están en el README.
3. Revisá la llamada en **Agents → Call history**: transcripción, herramientas llamadas y créditos.
4. Antes de una presentación, reiniciá los datos: `curl -X POST https://<DOMINIO>/demo/reiniciar -H "x-api-key: <API_KEY>"`.

## Problemas comunes

| Síntoma | Causa probable |
|---|---|
| "Missing required dynamic variables" o la llamada no arranca | La sesión no mandó `saludo`. |
| "Override for field … is not allowed" | Falta habilitar ese override en Security. |
| Azul dice que no pudo consultar el sistema | URL de la herramienta mal escrita, o `x-api-key` distinto de `API_KEY` (el servidor responde 401). |
| Silencios largos antes de responder | El LLM tardó más de lo que ElevenLabs espera y reintentó. Revisá `GET /health` (`"llm":true`) y la latencia de Gemini. |
