// El mini CRM: una base de Notion con una fila por persona.
// Referencia: https://developers.notion.com/reference/query-a-data-source
import { crearPedidor, telefono } from "./util.mjs";

export const ESTADOS = { agendado: "Agendado", avisado: "Avisado", confirmo: "Confirmó", cambia: "Quiere cambiar", contesto: "Contestó", noLlego: "No le llegó", cancelo: "Canceló" };

const COLORES = { Agendado: "blue", Avisado: "yellow", Confirmó: "green", "Quiere cambiar": "orange", Contestó: "purple", "No le llegó": "red", Canceló: "gray" };
const opciones = (o) => ({ select: { options: Object.entries(o).map(([name, color]) => ({ name, color })) } });

// Los nombres de las columnas. Si se cambia uno en Notion, se cambia también acá.
export const COLUMNAS = {
  nombre: ["Nombre", { title: {} }],
  telefono: ["WhatsApp", { phone_number: {} }],
  turno: ["Próximo turno", { date: {} }],
  estado: ["Estado del turno", opciones(COLORES)],
  etapa: ["Etapa", opciones({ Nuevo: "blue", Cliente: "green", "Volver a llamar": "orange" })],
  servicio: ["Servicio", { rich_text: {} }],
  notas: ["Notas", { rich_text: {} }],
  email: ["Email", { email: {} }],
  aviso: ["Último aviso", { date: {} }],
  calendly: ["Calendly", { rich_text: {} }],
};
const NOTAS = "notas"; // El programa no la lee ni la escribe: es de la persona.

const texto = (p) => (p?.title || p?.rich_text || []).map((t) => t.plain_text ?? t.text?.content ?? "").join("").trim();
const corto = (t) => (t ? [{ text: { content: String(t).slice(0, 2000) } }] : []);

const LEER = {
  title: texto, rich_text: texto,
  phone_number: (p) => p?.phone_number || "", email: (p) => p?.email || "",
  date: (p) => p?.date?.start || "", select: (p) => p?.select?.name || "",
};
const ESCRIBIR = {
  title: (v) => ({ title: corto(v) }), rich_text: (v) => ({ rich_text: corto(v) }),
  phone_number: (v) => ({ phone_number: v || null }), email: (v) => ({ email: v || null }),
  date: (v) => ({ date: v ? { start: v } : null }), select: (v) => ({ select: v ? { name: v } : null }),
};
const tipo = (campo) => Object.keys(COLUMNAS[campo][1])[0];

export function crearNotion({ llave, fuente, base = "https://api.notion.com/v1", pedir, tope = 3 }) {
  const llamar = crearPedidor({
    servicio: "Notion", base, pedir, tope, cada: 1100,
    encabezados: { Authorization: `Bearer ${llave}`, "Notion-Version": "2026-12-01" },
  });
  const propiedades = (datos) => Object.fromEntries(Object.entries(datos).map(([c, v]) => [COLUMNAS[c][0], ESCRIBIR[tipo(c)](v)]));

  return {
    probar: () => llamar("GET", "/users/me"),

    async leer() {
      const campos = Object.keys(COLUMNAS).filter((c) => c !== NOTAS);
      const filas = [];
      let start_cursor;
      do {
        const r = await llamar("POST", `/data_sources/${fuente}/query`, {
          query: { filter_properties: campos.map((c) => COLUMNAS[c][0]) }, cuerpo: { page_size: 100, start_cursor },
        });
        if (r.request_status?.type === "incomplete") throw new Error("La base de Notion tiene más de 10.000 filas y no se puede leer entera. Freno.");
        for (const p of r.results) {
          const f = { id: p.id };
          for (const c of campos) {
            const prop = p.properties[COLUMNAS[c][0]];
            if (!prop) throw new Error(`En Notion falta la columna "${COLUMNAS[c][0]}". Volvé a ponerle ese nombre.`);
            f[c] = LEER[tipo(c)](prop);
          }
          filas.push({ ...f, dicho: f.telefono, telefono: telefono(f.telefono) });
        }
        start_cursor = r.has_more ? r.next_cursor : null;
      } while (start_cursor);
      return filas;
    },
    crear: async (datos) => (await llamar("POST", "/pages", { repetir: false, cuerpo: { parent: { type: "data_source_id", data_source_id: fuente }, properties: propiedades(datos) } })).id,
    cambiar: (id, datos) => llamar("PATCH", `/pages/${id}`, { cuerpo: { properties: propiedades(datos) } }),

    // Las páginas que la persona le compartió a la conexión.
    async paginas() {
      const r = await llamar("POST", "/search", { cuerpo: { filter: { property: "object", value: "page" }, page_size: 50 } });
      return r.results.filter((p) => !/data_source|database/.test(p.parent?.type)).map((p) => ({ id: p.id, link: p.url, nombre: texto(Object.values(p.properties || {}).find((x) => x.type === "title")) }));
    },
    async crearBase(pagina, nombre) {
      const b = await llamar("POST", "/databases", {
        repetir: false,
        cuerpo: {
          parent: { type: "page_id", page_id: pagina }, title: corto(nombre),
          initial_data_source: { properties: Object.fromEntries(Object.values(COLUMNAS)) },
        },
      });
      const id = b.data_sources[0].id;
      // Las vistas son un lujo: si Notion las rechaza, la base ya sirve igual.
      const vistas = [];
      try {
        const { properties } = await llamar("GET", `/data_sources/${id}`);
        const col = (c) => properties[COLUMNAS[c][0]].id;
        const mostrar = (...cuales) => Object.keys(COLUMNAS).sort((a, z) => (cuales.indexOf(a) + 1 || 99) - (cuales.indexOf(z) + 1 || 99)).map((c) => ({ property_id: col(c), visible: cuales.includes(c) }));
        // Notion arma la tabla con las columnas en orden alfabético y la llama "Default view".
        const [tabla] = (await llamar("GET", "/views", { query: { data_source_id: id } })).results;
        const anchos = { nombre: 190, telefono: 170, turno: 230, estado: 150, etapa: 130, servicio: 200, notas: 240 };
        const enTabla = Object.keys(COLUMNAS).map((c) => ({ property_id: col(c), visible: c !== "calendly", ...(anchos[c] && { width: anchos[c] }) }));
        await llamar("PATCH", `/views/${tabla.id}`, { cuerpo: { name: "Tabla", configuration: { type: "table", properties: enTabla } } });
        vistas.push("Tabla");
        for (const [name, type, configuration] of [
          ["Calendario", "calendar", { date_property_id: col("turno"), view_range: "week", properties: mostrar("nombre", "estado") }],
          ["Por estado", "board", { group_by: { type: "select", property_id: col("estado"), sort: { type: "manual" } }, properties: mostrar("nombre", "turno", "servicio") }],
        ]) {
          await llamar("POST", "/views", { repetir: false, cuerpo: { database_id: b.id, data_source_id: id, name, type, configuration: { type, ...configuration } } });
          vistas.push(name);
        }
      } catch {}
      return { fuente: id, link: b.url, vistas };
    },
  };
}
