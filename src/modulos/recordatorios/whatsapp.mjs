// Lo único de este repositorio que escribe en respond.io: crea el contacto y le manda la plantilla.
// Referencia: https://developers.respond.io/docs/api
import { horaDelMensaje } from "../../respondio.mjs";
import { crearPedidor, sinTildes } from "./util.mjs";

const ES_WHATSAPP = /whatsapp/;
const PERMITIDO = [
  ["GET", /^\/space\/channel(\/\d+\/template)?$/],
  ["GET", /^\/contact\/(phone:\+|id:)\d+(\/message\/(list|\d+))?$/],
  ["POST", /^\/contact\/phone:\+\d+$/],
  ["POST", /^\/contact\/id:\d+\/message$/],
];

export function crearWhatsapp({ llave, base = "https://api.respond.io/v2", pedir, tope = 5, esperaNuevo = 1500 }) {
  const crudo = crearPedidor({ servicio: "respond.io", base, encabezados: { Authorization: `Bearer ${llave}` }, tope, cada: 1100, pedir });
  const llamar = (metodo, ruta, op) => {
    if (!PERMITIDO.some(([m, r]) => m === metodo && r.test(ruta))) throw new Error(`Pedido bloqueado: ${metodo} ${ruta}`);
    return crudo(metodo, ruta, op);
  };
  async function todos(ruta, seguir = () => true) {
    const lista = [], vistos = new Set();
    let cursorId;
    for (;;) {
      const { items = [], pagination } = await llamar("GET", ruta, { query: { limit: 50, cursorId } });
      lista.push(...items);
      cursorId = pagination?.next && new URL(pagination.next, base).searchParams.get("cursorId");
      if (!cursorId || vistos.has(cursorId) || !seguir(items)) return lista;
      vistos.add(cursorId);
    }
  }
  const buscar = (tel) => llamar("GET", `/contact/phone:${tel}`).catch((e) => { if (e.status === 404) return null; throw e; });

  return {
    probar: () => todos("/space/channel"),
    // Busca el canal y la plantilla, y frena si algo no está listo.
    async preparar({ canalId, plantilla, idioma }) {
      const canales = (await todos("/space/channel")).filter((c) => ES_WHATSAPP.test(c.source));
      if (!canales.length) throw new Error("respond.io no tiene un WhatsApp conectado.");
      const canal = canalId ? canales.find((c) => c.id === Number(canalId)) : canales.length === 1 && canales[0];
      if (!canal) throw new Error(`Elegí el WhatsApp en recordatorios.json, en "canalId". Los que hay: ${canales.map((c) => `${c.id} (${c.name})`).join(", ")}.`);
      const iguales = (await todos(`/space/channel/${canal.id}/template`)).filter((t) => t.name === plantilla);
      const t = iguales.find((x) => x.languageCode === idioma);
      if (!t) throw new Error(`No encontré la plantilla "${plantilla}" en "${idioma}".${iguales.length ? ` Está en: ${iguales.map((x) => x.languageCode).join(", ")}.` : ""}`);
      if (t.status && !/^(approved|active)$/i.test(t.status)) throw new Error(`La plantilla "${plantilla}" todavía no está aprobada (${t.status}).`);
      const cuerpo = t.components.find((c) => c.type === "body");
      const huecos = [...new Set(t.components.flatMap((c) => JSON.stringify(c).match(/\{\{\s*[^}]+\}\}/g) || []))].sort();
      if (huecos.join() !== "{{1}},{{2}}" || !/\{\{1\}\}/.test(cuerpo?.text) || !/\{\{2\}\}/.test(cuerpo?.text)) {
        throw new Error(`La plantilla "${plantilla}" tiene que tener dos huecos en el texto: {{1}} para el nombre y {{2}} para la hora.`);
      }
      return { canal: canal.id, nombre: canal.name, plantilla: t, texto: (nombre, hora) => cuerpo.text.replaceAll("{{1}}", nombre).replaceAll("{{2}}", hora) };
    },

    // Si la persona ya está en respond.io no se le cambia nada. Si es nueva, se crea.
    async contacto({ telefono: tel, nombre, email }) {
      const ya = await buscar(tel);
      if (ya) return ya.id;
      const [firstName, ...resto] = nombre.split(/\s+/);
      await llamar("POST", `/contact/phone:${tel}`, { repetir: false, cuerpo: { firstName, lastName: resto.join(" ") || null, phone: tel, email: email || null } });
      for (let i = 0; i < 4; i++) {
        const nuevo = await buscar(tel);
        if (nuevo) return nuevo.id;
        await new Promise((r) => setTimeout(r, esperaNuevo));
      }
      throw new Error("respond.io creó el contacto pero todavía no lo muestra. Probá de nuevo en unos minutos.");
    },

    async mandar(contacto, { canal, plantilla }, nombre, hora) {
      const r = await llamar("POST", `/contact/id:${contacto}/message`, {
        repetir: false,
        cuerpo: {
          channelId: canal,
          message: {
            type: "whatsapp_template",
            template: {
              name: plantilla.name, languageCode: plantilla.languageCode,
              // Los componentes van tal cual están en la plantilla. Si falta alguno, en la bandeja se ve vacío.
              components: plantilla.components.map((c) => (c.type === "body" ? { ...c, parameters: [{ type: "text", text: nombre }, { type: "text", text: hora }] } : c)),
            },
          },
        },
      });
      return r.messageId;
    },
    async fallo(contacto, mensaje) {
      const m = await llamar("GET", `/contact/id:${contacto}/message/${mensaje}`);
      const f = (m.status || []).find((s) => s.value === "failed");
      return f ? f.message || "WhatsApp no lo entregó" : null;
    },

    // Qué contestó después del aviso: "confirma", "cambia", "otra", "noLlego" o null si no dijo nada.
    async respuesta(tel, desde, palabras) {
      const c = await buscar(tel);
      if (!c) return null;
      const nuevos = (await todos(`/contact/id:${c.id}/message/list`, (lote) => lote.every((m) => (horaDelMensaje(m) ?? Infinity) >= desde)))
        .filter((m) => (horaDelMensaje(m) ?? 0) >= desde)
        .sort((a, b) => horaDelMensaje(a) - horaDelMensaje(b));
      const dichos = nuevos.filter((m) => m.traffic === "incoming").map((m) => sinTildes(m.message?.text ?? m.message?.title ?? ""));
      if (!dichos.length) return nuevos.some((m) => m.message?.type === "whatsapp_template" && (m.status || []).some((s) => s.value === "failed")) ? "noLlego" : null;
      // Vale el último botón que tocó: puede confirmar y arrepentirse.
      const boton = (lista) => dichos.findLastIndex((d) => lista.map(sinTildes).includes(d));
      const si = boton(palabras.confirma), no = boton(palabras.cambia);
      return si < 0 && no < 0 ? "otra" : si > no ? "confirma" : "cambia";
    },
  };
}
