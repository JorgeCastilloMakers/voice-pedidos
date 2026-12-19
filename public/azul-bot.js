// "Azul": mascota del asistente de Tuerca Sur. Personaje original: una tuerca hexagonal celeste con dos ojos.
// Estilo de mascota plana (forma simple + ojos tipo píldora, sin boca): toda la expresión está en el movimiento.
//
// montarAzul(contenedor, estado) dibuja un SVG dentro del contenedor y lo anima en cada frame
// leyendo estado() → { modo: 'idle'|'listening'|'thinking'|'speaking', voz: 0..1, entrada: 0..1 }.
// Colores: variables CSS --bot (cuerpo), --bot-eye (ojos) y --bot-gear (headset).
// estado() puede traer auricular: true para que se ponga el headset (en llamada). Por defecto, Celeste de Minimalart.

const NS = 'http://www.w3.org/2000/svg';

// Hexágono con esquinas redondeadas (lados planos arriba y abajo, como una tuerca vista de frente).
function hexRedondeado(cx, cy, r, radioEsquina) {
  const pts = Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  });
  let d = '';
  pts.forEach((p, i) => {
    const prev = pts[(i + 5) % 6];
    const next = pts[(i + 1) % 6];
    const hacia = (q, dist) => {
      const dx = q[0] - p[0], dy = q[1] - p[1], len = Math.hypot(dx, dy);
      return [p[0] + (dx / len) * dist, p[1] + (dy / len) * dist];
    };
    const a = hacia(prev, radioEsquina), b = hacia(next, radioEsquina);
    d += `${i === 0 ? 'M' : 'L'}${a[0].toFixed(2)} ${a[1].toFixed(2)} Q${p[0].toFixed(2)} ${p[1].toFixed(2)} ${b[0].toFixed(2)} ${b[1].toFixed(2)} `;
  });
  return `${d}Z`;
}

export function montarAzul(contenedor, estado = () => ({ modo: 'idle', voz: 0, entrada: 0 })) {
  contenedor.innerHTML = `
    <svg viewBox="0 0 200 200" width="100%" height="100%" role="img" aria-label="Azul, asistente de Tuerca Sur" style="overflow:visible">
      <ellipse class="tq-sombra" cx="100" cy="188" rx="52" ry="7" fill="currentColor" opacity=".12"/>
      <g class="tq-cuerpo">
        <g class="tq-forma">
          <path class="tq-hex" d="${hexRedondeado(100, 100, 80, 20)}" fill="var(--bot, #4B8EEF)"/>
        </g>
        <g class="tq-ojos">
          <rect class="tq-ojo" x="78" y="82" width="15" height="36" rx="7.5" fill="var(--bot-eye, #E9F1FE)"/>
          <rect class="tq-ojo" x="107" y="82" width="15" height="36" rx="7.5" fill="var(--bot-eye, #E9F1FE)"/>
        </g>
        <g class="tq-headset" opacity="0">
          <path d="M22 96 C22 -2 178 -2 178 96" fill="none" stroke="var(--bot-gear, #0F172A)" stroke-width="9" stroke-linecap="round"/>
          <path d="M24 118 Q30 150 66 146" fill="none" stroke="var(--bot-gear, #0F172A)" stroke-width="5" stroke-linecap="round"/>
          <rect x="9" y="78" width="24" height="44" rx="12" fill="var(--bot-gear, #0F172A)"/>
          <rect x="167" y="78" width="24" height="44" rx="12" fill="var(--bot-gear, #0F172A)"/>
          <rect x="62" y="139" width="18" height="13" rx="6.5" fill="var(--bot-gear, #0F172A)"/>
          <rect x="15" y="88" width="6" height="24" rx="3" fill="var(--bot-eye, #E9F1FE)" opacity=".35"/>
        </g>
      </g>
    </svg>`;
  const cuerpo = contenedor.querySelector('.tq-cuerpo');
  const forma = contenedor.querySelector('.tq-forma');
  const ojos = contenedor.querySelector('.tq-ojos');
  const sombra = contenedor.querySelector('.tq-sombra');
  const headset = contenedor.querySelector('.tq-headset');

  let anterior = performance.now();
  let giro = 0;                 // acumulado: la tuerca "se ajusta" mientras piensa
  let voz = 0, entrada = 0;
  let parpadeo = 0, proximoParpadeo = 1.5;
  let mirada = { x: 0, y: 0 }, objetivoMirada = { x: 0, y: 0 }, proximaMirada = 2;
  // Headset: resorte 0 (afuera, arriba) → 1 (puesto). Se lo pone al entrar en llamada y se lo saca al cortar.
  let casco = 0, velCasco = 0, cascoPuesto = false;
  const suave = (actual, objetivo, k) => actual + (objetivo - actual) * k;

  function frame(ahora) {
    const dt = Math.min(0.05, (ahora - anterior) / 1000);
    anterior = ahora;
    const t = ahora / 1000;
    const e = estado() ?? {};
    const modo = e.modo ?? 'idle';
    voz = suave(voz, modo === 'speaking' ? Math.min(1, (e.voz ?? 0) * 2.4) : 0, 0.35);
    entrada = suave(entrada, modo === 'listening' ? Math.min(1, (e.entrada ?? 0) * 3) : 0, 0.25);

    // Giro: pensando, la tuerca gira; si no, vuelve al hexágono derecho más cercano (múltiplo de 60°).
    if (modo === 'thinking') giro += dt * 160;
    else giro = suave(giro, Math.round(giro / 60) * 60, 0.12);

    // Cuerpo: respiración + rebote; al hablar se estira y aplasta con la voz; al escuchar se acerca.
    const respira = Math.sin(t * 2.2);
    const sy = 1 + respira * 0.018 + voz * 0.13 + entrada * 0.04;
    const sx = 1 - respira * 0.012 - voz * 0.07 + entrada * 0.04;
    const dy = -Math.abs(Math.sin(t * 2.2)) * 3 - voz * 7 - (modo === 'listening' ? 2 : 0);
    const inclinacion = -8 + Math.sin(t * 0.9) * 3 + (modo === 'speaking' ? Math.sin(t * 6) * 3 * voz : 0);
    cuerpo.setAttribute('transform', `translate(100 ${(180 + dy).toFixed(2)}) scale(${sx.toFixed(3)} ${sy.toFixed(3)}) translate(-100 -180) rotate(${inclinacion.toFixed(2)} 100 100)`);
    forma.setAttribute('transform', `rotate(${giro.toFixed(2)} 100 100)`);
    sombra.setAttribute('transform', `translate(100 188) scale(${(1 + dy / 60).toFixed(3)} 1) translate(-100 -188)`);

    // Headset: baja con un rebote corto (resorte con amortiguación ~0,65) y se va hacia arriba al sacárselo.
    const conCasco = Boolean(e.auricular);
    velCasco += ((conCasco ? 1 : 0) - casco) * (conCasco ? 140 : 90) * dt;
    velCasco *= Math.pow(conCasco ? 3e-7 : 0.00005, dt);
    casco += velCasco * dt;
    if (conCasco && !cascoPuesto && casco > 0.97) { cascoPuesto = true; parpadeo = 1; }  // "¡listo!": parpadea al quedar puesto
    if (!conCasco) cascoPuesto = false;
    headset.setAttribute('opacity', Math.max(0, Math.min(1, casco * 2.5)).toFixed(3));
    headset.setAttribute('transform', `translate(0 ${((1 - casco) * -90).toFixed(2)})`);

    // Mirada: curiosa en reposo, al frente cuando escucha, hacia arriba cuando piensa.
    if (t > proximaMirada) {
      objetivoMirada = modo === 'idle' ? { x: (Math.random() - 0.5) * 14, y: (Math.random() - 0.5) * 6 } : { x: 0, y: 0 };
      proximaMirada = t + 1.5 + Math.random() * 2.5;
    }
    const objetivo = modo === 'thinking' ? { x: 6, y: -9 } : modo === 'idle' ? objetivoMirada : { x: 0, y: 0 };
    mirada = { x: suave(mirada.x, objetivo.x, 0.12), y: suave(mirada.y, objetivo.y, 0.12) };

    // Parpadeo cada 2–5 s; al hablar los ojos acompañan un poco la voz.
    if (t > proximoParpadeo) { parpadeo = 1; proximoParpadeo = t + 2 + Math.random() * 3; }
    parpadeo = Math.max(0, parpadeo - dt * 7);
    const cierre = Math.sin(parpadeo * Math.PI);
    const ojoY = (1 - cierre * 0.85) * (1 - voz * 0.15) * (1 + entrada * 0.12);
    ojos.setAttribute('transform', `translate(${mirada.x.toFixed(2)} ${mirada.y.toFixed(2)}) translate(100 100) scale(1 ${ojoY.toFixed(3)}) translate(-100 -100)`);

    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
