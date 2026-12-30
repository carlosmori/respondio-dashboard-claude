// Calendly, Notion y respond.io de mentira, con las mismas rutas y formas que los reales.
// Los usan la demostración y las pruebas: el programa que corre es el mismo, y no sale nada a internet.
const json = (status, cuerpo, encabezados = {}) => new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json", ...encabezados } });
const pagina = (lista, desde, cuantos) => ({ items: lista.slice(desde, desde + cuantos), sigue: desde + cuantos < lista.length ? String(desde + cuantos) : null });

export const PLANTILLA = {
  id: 1, name: "recordatorio_turno", languageCode: "es", status: "approved", category: "UTILITY", channelId: 7,
  components: [
    { type: "body", text: "Hola {{1}}, te recordamos tu turno de mañana a las {{2}}. ¿Nos confirmás?" },
    { type: "buttons", buttons: [{ type: "quick_reply", text: "Confirmo" }, { type: "quick_reply", text: "Necesito cambiarlo" }] },
  ],
};

export function crearFalsas({ eventos = [], filas = [], contactos = [], mensajes = {}, canales = [{ id: 7, name: "WhatsApp", source: "whatsapp_cloud" }], plantillas = [PLANTILLA], columnas, porPagina = 100, antes = () => null, ahora = Date.now() } = {}) {
  const mundo = { eventos, filas, contactos, mensajes, pedidos: [], enviados: [], esquema: null, vistas: [] };
  let serie = 1000;
  const ruta = {
    "api.calendly.com": (m, u) => {
      if (u.pathname === "/users/me") return json(200, { resource: { uri: "https://api.calendly.com/users/YO", name: "Clínica Aurora" } });
      const de = Number(u.searchParams.get("page_token") || 0);
      const lista = (l) => { const p = pagina(l, de, porPagina); return json(200, { collection: p.items, pagination: { next_page_token: p.sigue } }); };
      if (u.pathname === "/scheduled_events") {
        const min = Date.parse(u.searchParams.get("min_start_time")), max = Date.parse(u.searchParams.get("max_start_time"));
        return lista(mundo.eventos.filter((e) => Date.parse(e.start_time) >= min && Date.parse(e.start_time) < max).sort((a, b) => a.start_time.localeCompare(b.start_time)).map(({ personas, ...e }) => e));
      }
      const e = mundo.eventos.find((x) => u.pathname === `/scheduled_events/${x.uri.split("/").pop()}/invitees`);
      return e ? lista(e.personas) : json(404, { title: "Resource Not Found" });
    },
    "api.notion.com": (m, u, b) => {
      const p = u.pathname.replace("/v1", "");
      if (p === "/users/me") return json(200, { object: "user", type: "bot" });
      if (/^\/data_sources\/[^/]+\/query$/.test(p)) {
        const quiere = u.searchParams.getAll("filter_properties"), q = pagina(mundo.filas, Number(b.start_cursor || 0), Math.min(b.page_size, porPagina));
        // Como en la versión 2026-12-01: solo vuelven las columnas pedidas.
        return json(200, { results: q.items.map((f) => ({ id: f.id, properties: Object.fromEntries(Object.entries(f.properties).filter(([k]) => quiere.includes(k) && (!columnas || columnas.includes(k)))) })), has_more: Boolean(q.sigue), next_cursor: q.sigue });
      }
      const leer = (props) => Object.fromEntries(Object.entries(props).map(([k, v]) => { const t = Object.keys(v)[0]; return [k, { type: t, [t]: Array.isArray(v[t]) ? v[t].map((x) => ({ plain_text: x.text.content })) : v[t] }]; }));
      if (m === "POST" && p === "/pages") { const f = { id: `fila-${serie++}`, properties: { ...VACIA(), ...leer(b.properties) } }; mundo.filas.push(f); return json(200, { id: f.id }); }
      if (m === "PATCH" && p === "/views/tabla") { mundo.vistas.push({ ...b, type: "table" }); return json(200, { id: "tabla" }); }
      if (m === "PATCH") { const f = mundo.filas.find((x) => p === `/pages/${x.id}`); if (!f) return json(404, { message: "no existe" }); Object.assign(f.properties, leer(b.properties)); return json(200, { id: f.id }); }
      if (p === "/search") return json(200, { results: [{ id: "pagina-1", url: "https://www.notion.so/pagina-1", parent: { type: "workspace" }, properties: { title: { type: "title", title: [{ plain_text: "Mi negocio" }] } } }] });
      if (p === "/databases") { mundo.esquema = b.initial_data_source.properties; return json(200, { id: "base-1", url: "https://www.notion.so/base-1", data_sources: [{ id: "fuente-1" }] }); }
      if (m === "GET" && p === "/views") return json(200, { results: [{ object: "view", id: "tabla" }] });
      if (p === "/views") { mundo.vistas.push(b); return json(200, { id: "vista" }); }
      if (/^\/data_sources\//.test(p)) return json(200, { properties: Object.fromEntries(Object.keys(mundo.esquema || {}).map((k) => [k, { id: "id-" + k }])) });
      return json(404, { message: "no existe" });
    },
    "api.respond.io": (m, u, b) => {
      const p = u.pathname.replace("/v2", "");
      const lista = (l) => { const q = pagina(l, Number(u.searchParams.get("cursorId") || 0), porPagina); return json(200, { items: q.items, pagination: { next: q.sigue ? `https://api.respond.io/v2${p}?cursorId=${q.sigue}` : null } }); };
      if (p === "/space/channel") return lista(canales);
      if (/^\/space\/channel\/\d+\/template$/.test(p)) return lista(plantillas);
      const [, por, valor, resto = ""] = p.match(/^\/contact\/(phone|id):([^/]+)(\/.*)?$/) || [];
      const c = mundo.contactos.find((x) => (por === "id" ? String(x.id) === valor : x.phone === valor));
      if (m === "POST" && por === "phone" && !resto) { mundo.contactos.push({ id: serie++, ...b }); return json(200, { code: "ok", message: "Creado" }); }
      if (!c) return json(404, { message: "Contact not found" });
      const chat = (mundo.mensajes[c.id] ??= []);
      if (!resto) return json(200, c);
      if (resto === "/message") { const x = { messageId: (ahora + chat.length + 1) * 1000, traffic: "outgoing", message: b.message, status: [{ value: "sent", timestamp: ahora }] }; chat.push(x); mundo.enviados.push({ contacto: c.id, ...b }); return json(200, { messageId: x.messageId }); }
      if (resto === "/message/list") return lista([...chat].sort((a, z) => z.messageId - a.messageId));
      const x = chat.find((y) => resto === `/message/${y.messageId}`);
      return x ? json(200, x) : json(404, {});
    },
  };
  mundo.pedir = async (url, { method, body, headers }) => {
    const u = new URL(url), b = body ? JSON.parse(body) : undefined, p = { metodo: method, servicio: u.host.split(".").at(-2), ruta: u.pathname, cuerpo: b, headers, mundo };
    mundo.pedidos.push(p);
    const forzado = await antes(p);
    if (forzado instanceof Error) throw forzado;
    return forzado ? json(forzado, { message: "falla de prueba" }) : ruta[u.host](method, u, b);
  };
  return mundo;
}

const VACIA = () => fila("", {}).properties;
export function fila(id, d) {
  const t = (v) => (v ? [{ plain_text: v }] : []);
  return {
    id,
    properties: {
      Nombre: { type: "title", title: t(d.nombre) }, WhatsApp: { phone_number: d.telefono || null }, Email: { email: d.email || null },
      "Próximo turno": { date: d.turno ? { start: d.turno } : null }, "Último aviso": { date: d.aviso ? { start: d.aviso } : null },
      "Estado del turno": { select: d.estado ? { name: d.estado } : null }, Etapa: { select: d.etapa ? { name: d.etapa } : null },
      Servicio: { rich_text: t(d.servicio) }, Notas: { rich_text: t(d.notas) }, Calendly: { rich_text: t(d.calendly) },
    },
  };
}
export const evento = (id, inicio, nombre, celular, extra = {}) => ({
  uri: `https://api.calendly.com/scheduled_events/${id}`, name: "Consulta", status: "active", start_time: new Date(inicio).toISOString(), location: { type: "physical", location: "Consultorio" }, ...extra,
  personas: [{ uri: `https://api.calendly.com/scheduled_events/${id}/invitees/p-${id}`, name: nombre, email: extra.email ?? `${id}@example.com`, status: "active", questions_and_answers: celular ? [{ question: "Tu WhatsApp, para mandarte el recordatorio", answer: celular, position: 0 }] : [] }],
});
