// Lee los turnos de Calendly. Solo lectura, y anda con el plan gratis.
// Referencia: https://developer.calendly.com/api-docs/calendly-api/scheduled-events/list-scheduled-events
import { crearPedidor, sinTildes, telefono } from "./util.mjs";

export function crearCalendly({ llave, base = "https://api.calendly.com", pedir, tope = 45 }) {
  // El plan gratis permite 50 pedidos por minuto. Queda un margen para lo que use la persona.
  const llamar = crearPedidor({ servicio: "Calendly", base, encabezados: { Authorization: `Bearer ${llave}` }, tope, cada: 60_000, pedir });

  async function todos(ruta, query) {
    const lista = [];
    let page_token;
    do {
      const r = await llamar("GET", ruta, { query: { ...query, count: 100, page_token } });
      lista.push(...r.collection);
      page_token = r.pagination?.next_page_token;
    } while (page_token);
    return lista;
  }

  const probar = async () => (await llamar("GET", "/users/me")).resource;

  return {
    probar,
    // Devuelve los turnos en pie, del más cercano al más lejano, y los números de los cancelados.
    async turnos({ desde, hasta, pregunta, soloEventos = [] }) {
      const { uri: user } = await probar();
      const eventos = await todos("/scheduled_events", {
        user, min_start_time: new Date(desde).toISOString(), max_start_time: new Date(hasta).toISOString(), sort: "start_time:asc",
      });
      const enPie = [], cancelados = new Set();
      const quiero = soloEventos.map(sinTildes);
      for (const e of eventos) {
        if (quiero.length && !quiero.includes(sinTildes(e.name))) continue;
        if (e.status === "canceled") { cancelados.add(corto(e.uri)); continue; }
        for (const p of await todos(`/scheduled_events/${corto(e.uri)}/invitees`, {})) {
          // Un turno grupal tiene varias personas: el número lleva las dos partes.
          const id = `${corto(e.uri)}/${corto(p.uri)}`;
          if (p.status === "canceled") { cancelados.add(id); continue; }
          enPie.push({ id, inicio: e.start_time, servicio: e.name || "", nombre: (p.name || [p.first_name, p.last_name].filter(Boolean).join(" ")).trim(), email: p.email || "", ...celular(p, e, pregunta) });
        }
      }
      return { enPie, estaCancelado: (id) => Boolean(id) && (cancelados.has(id) || cancelados.has(id.split("/")[0])) };
    },
  };
}

const corto = (uri) => uri.split("/").pop();

// El teléfono sale de la pregunta del formulario. Si no está, del lugar "llamada telefónica".
function celular(persona, evento, pregunta) {
  const dicho = (persona.questions_and_answers || []).find((q) => sinTildes(q.question).includes(sinTildes(pregunta)))?.answer
    || (evento.location?.type === "outbound_call" ? evento.location.location : "") || "";
  return { telefono: telefono(dicho), dicho };
}
