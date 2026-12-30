// Convierte contactos y mensajes en las tres respuestas del panel. Funciones puras: no salen a internet.
import { horaDelMensaje, aMilisegundos } from "./respondio.mjs";
import { abierto } from "./datos.mjs";

const MIN = 60_000, HORA = 60 * MIN, DIA = 24 * HORA;
const DESPEDIDA = /^(ok(ey|a)?|dale|listo|gracias|muchas|mil|perfecto|genial|b[aá]rbaro|buen[ií]simo|excelente|entendido|de|acuerdo|s[ií]|nos|vemos|el|la|hasta|luego|ma[ñn]ana|pronto|lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|saludos|abrazo|un|chau|thanks|thank|you|great|perfect|bye)$/i;

export const mediana = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

// "Perfecto, nos vemos el jueves" es el último mensaje, pero nadie espera nada. Se marca, no se esconde.
export function pareceCierre(texto) {
  if (!texto || texto.includes("?")) return false;
  const palabras = texto.match(/[\p{L}]+/gu) || [];
  if (!palabras.length) return !/\d/.test(texto); // solo emojis
  return palabras.length <= 8 && palabras.every((p) => DESPEDIDA.test(p));
}

const TIPOS = { image: "una imagen", video: "un video", audio: "un audio", file: "un archivo" };
function textoDe(m) {
  const x = m.message || {};
  const t = x.text || x.title || (x.type === "attachment" ? `Mandó ${TIPOS[x.attachment?.type] || "un adjunto"}` : "Mensaje sin texto");
  return t.length > 180 ? t.slice(0, 179) + "…" : t;
}

const fallo = (m) => (m.status || []).some((s) => s.value === "failed");
const nombreDe = (x) => [x?.firstName, x?.lastName].filter(Boolean).join(" ").trim();

function quienContesto(m, nombres) {
  const s = m.sender || {}, id = s.userId == null ? null : String(s.userId);
  if (s.source === "echo") return { id: "echo", nombre: "Desde el celular" };
  if (id) return { id, nombre: nombres.get(id) || (s.source === "ai_agent" ? "Agente de IA" : "Usuario " + id), ia: s.source === "ai_agent" };
  return s.source === "ai_agent" ? { id: "ia", nombre: "Agente de IA", ia: true } : { id: "?", nombre: "Sin identificar" };
}

// Un turno: desde el primer mensaje sin contestar del cliente hasta la próxima respuesta que cuenta.
// Un "gracias" solo no abre un turno: contestarlo tres días después no es una demora.
export function turnos(mensajes, cuentan, cortado = false) {
  const orden = mensajes.map((m) => ({ m, t: horaDelMensaje(m) })).filter((x) => x.t).sort((a, b) => a.t - b.t);
  const hechos = [];
  let espera = null, ultimoCliente = null, vioSalida = !cortado, delAgente = null;
  for (const { m, t } of orden) {
    if (m.traffic === "incoming") {
      ultimoCliente = { t, m };
      const cierre = pareceCierre(textoDe(m));
      if (!espera) espera = { inicio: t, seguro: vioSalida, cierre };
      else if (espera.cierre && !cierre) { espera.inicio = t; espera.cierre = false; }
    } else if (!fallo(m) && (!m.sender?.source || cuentan.includes(m.sender.source))) {
      // Si contestó el agente de IA, se recuerda desde cuándo esperaba el cliente, por si después lo derivó a una persona.
      delAgente = m.sender?.source !== "ai_agent" ? null : espera && !espera.cierre ? { inicio: espera.inicio, id: String(m.sender.userId) } : delAgente;
      if (espera?.seguro && !espera.cierre) hechos.push({ inicio: espera.inicio, demora: t - espera.inicio, m });
      espera = null;
      vioSalida = true;
    }
  }
  return { hechos, espera, delAgente, ultimoCliente, ultimo: orden.at(-1)?.t ?? null };
}

const RANGOS = [
  ["Menos de 5 min", 5 * MIN], ["5 a 15 min", 15 * MIN], ["15 a 60 min", HORA],
  ["1 a 4 h", 4 * HORA], ["4 a 24 h", DIA], ["Más de 24 h", Infinity],
];

export function calcular(datos, cfg, { dias = 14, ahora = Date.now() } = {}) {
  const desde = ahora - dias * DIA;
  const objetivo = cfg.minutosObjetivo * MIN;
  const nombres = new Map(datos.usuarios.map((u) => [String(u.id), nombreDe(u) || "Usuario " + u.id]));
  const canales = new Map(datos.canales.map((c) => [c.id, c]));
  const horaLocal = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: cfg.zonaHoraria });

  const esperando = [], hechos = [], personas = new Map(), etapas = new Map();
  const persona = (id, nombre, ia = false) => {
    if (!personas.has(id)) personas.set(id, { nombre, ia, chats: new Set(), demoras: [], asignados: 0, esperando: 0 });
    return personas.get(id);
  };
  for (const c of datos.contactos) if (c.assignee?.id && !nombres.has(String(c.assignee.id))) nombres.set(String(c.assignee.id), nombreDe(c.assignee) || "Usuario " + c.assignee.id);

  for (const c of datos.contactos) {
    const leido = datos.mensajes.has(c.id);
    const t = turnos(datos.mensajes.get(c.id) || [], cfg.respuestasQueCuentan, datos.cortados.has(c.id));
    const dueno = c.assignee?.id ? String(c.assignee.id) : null;
    const esAbierto = abierto(c);
    const filaDueno = esAbierto ? persona(dueno ?? "nadie", dueno ? nombres.get(dueno) : "Sin asignar") : null;
    if (filaDueno) filaDueno.asignados++;

    // El agente dijo "te paso con una persona", el chat ya es de alguien del equipo y nadie siguió: sigue esperando.
    const derivado = Boolean(t.delAgente && dueno && dueno !== t.delAgente.id && (!t.espera || t.espera.cierre));
    const pendiente = derivado ? { inicio: t.delAgente.inicio, cierre: false } : t.espera;

    let espera = false;
    if (esAbierto && pendiente) {
      const texto = textoDe(t.ultimoCliente.m);
      const canal = canales.get(t.ultimoCliente.m.channelId);
      const cierre = pendiente.cierre;
      espera = !cierre;
      if (espera) filaDueno.esperando++;
      esperando.push({
        id: c.id, nombre: nombreDe(c) || "Sin nombre", texto, cierre, derivado,
        canal: canal?.name || "Canal", etapa: c.lifecycle || "Sin etapa",
        dueno: dueno ? nombres.get(dueno) : null, desde: pendiente.inicio,
        // WhatsApp deja escribir libre hasta 24 h después del último mensaje del cliente.
        ventana: /whatsapp/i.test(canal?.source || "") ? t.ultimoCliente.t + DIA : null,
      });
    }

    for (const h of t.hechos) if (h.inicio >= desde) {
      hechos.push(h);
      const q = quienContesto(h.m, nombres);
      persona(q.id, q.nombre, q.ia).demoras.push(h.demora);
    }
    for (const m of datos.mensajes.get(c.id) || []) {
      const h = horaDelMensaje(m);
      if (m.traffic !== "outgoing" || !h || h < desde || fallo(m)) continue;
      if (m.sender?.source && !cfg.respuestasQueCuentan.includes(m.sender.source)) continue;
      const q = quienContesto(m, nombres);
      persona(q.id, q.nombre, q.ia).chats.add(c.id);
    }

    if (!c.isBlocked) {
      const e = c.lifecycle || "Sin etapa";
      if (!etapas.has(e)) etapas.set(e, { nombre: e, total: 0, quietos: 0, esperando: 0, sinDato: 0 });
      const fila = etapas.get(e);
      fila.total++;
      if (espera) fila.esperando++;
      // Con mensajes leídos se sabe la fecha exacta. Si no, alcanza con saber que no hubo actividad en 30 días.
      const limite = ahora - cfg.diasSinMovimiento * DIA;
      const creado = aMilisegundos(c.created_at) ?? 0;
      if (leido) { if ((t.ultimo ?? (datos.idsActivos?.has(c.id) ? ahora : creado)) < limite) fila.quietos++; }
      else if (datos.idsActivos && !datos.idsActivos.has(c.id)) { if (creado < limite) fila.quietos++; }
      else fila.sinDato++;
    }
  }

  // Los que siguen esperando también cuentan como demora: si no, el número miente a favor.
  const siguen = esperando.filter((e) => !e.cierre && e.desde >= desde && ahora - e.desde > objetivo);
  const tarde = [...hechos.filter((h) => h.demora > objetivo).map((h) => h.inicio), ...siguen.map((e) => e.desde)];
  const porHora = Array(24).fill(0);
  for (const t of tarde) porHora[Number(horaLocal.format(t))]++;
  const rangos = RANGOS.map(([nombre]) => ({ nombre, cantidad: 0 }));
  for (const h of hechos) rangos[RANGOS.findIndex(([, max]) => h.demora < max)].cantidad++;

  const orden = new Map(cfg.etapas.map((e, i) => [e, i]));
  const listaEtapas = [...etapas.values()]
    .map((e) => ({ ...e, final: cfg.etapasFinales.includes(e.nombre) }))
    .sort((a, b) => (orden.get(a.nombre) ?? 1e6) - (orden.get(b.nombre) ?? 1e6) || a.final - b.final || b.total - a.total);
  const traba = listaEtapas.filter((e) => !e.final && e.nombre !== "Sin etapa" && e.quietos > 0)
    .sort((a, b) => b.quietos - a.quietos || b.quietos / b.total - a.quietos / a.total)[0];

  const total = hechos.length + siguen.length;
  return {
    negocio: cfg.negocio, dias, tomado: datos.tomado, lectura: datos.lectura,
    objetivo: cfg.minutosObjetivo, diasSinMovimiento: cfg.diasSinMovimiento,
    esperando: esperando.sort((a, b) => a.cierre - b.cierre || a.desde - b.desde),
    tiempos: {
      respuestas: hechos.length, mediana: mediana(hechos.map((h) => h.demora)),
      total, tarde: tarde.length, rangos, porHora,
    },
    equipo: [...personas.values()]
      .map((p) => ({ nombre: p.nombre, ia: p.ia, chats: p.chats.size, mediana: mediana(p.demoras), asignados: p.asignados, esperando: p.esperando }))
      .sort((a, b) => (a.nombre === "Sin asignar") - (b.nombre === "Sin asignar") || b.chats - a.chats || b.asignados - a.asignados),
    etapas: listaEtapas, etapasOrdenadas: cfg.etapas.length > 0, traba: traba?.nombre ?? null,
  };
}
