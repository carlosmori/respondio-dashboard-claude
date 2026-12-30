// Cliente de la API de respond.io. Solo lectura: lo que no está en PERMITIDO no sale.
// Referencia: https://developers.respond.io/docs/api

const URL_BASE = "https://api.respond.io/v2";

const PERMITIDO = [
  ["GET", /^\/space\/(user|channel)$/],
  ["GET", /^\/contact\/id:\d+\/message\/list$/],
  ["POST", /^\/contact\/list$/], // Es una búsqueda: usa POST para mandar el filtro, no cambia nada.
];

const AYUDA = {
  401: "respond.io no aceptó la llave. Creá una nueva y cargala con: npm run llave",
  403: "La llave no tiene permiso. La API viene desde el plan Growth y en la prueba gratis.",
  404: "respond.io no encontró ese dato.",
  429: "respond.io pidió frenar por exceso de pedidos. Probá de nuevo en un minuto.",
};

export class ErrorRespondio extends Error {
  constructor(status, mensaje) {
    super(mensaje || AYUDA[status] || `respond.io contestó con el error ${status}.`);
    this.status = status;
  }
}

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

// La API mezcla segundos, milisegundos y microsegundos. Todo pasa a milisegundos.
export function aMilisegundos(n) {
  n = Number(n);
  if (!Number.isFinite(n) || n <= 0) return null;
  if (n < 1e11) return n * 1000;
  if (n < 1e14) return n;
  return Math.floor(n / 1000);
}

// Los mensajes no traen fecha propia: el messageId es la hora en microsegundos.
// Si algún canal no lo cumple, se usa el primer estado de entrega.
export function horaDelMensaje(m) {
  const id = Number(m.messageId);
  if (id > 1e15 && id < 1e16) return aMilisegundos(id);
  const horas = (m.status || []).map((s) => aMilisegundos(s.timestamp)).filter(Boolean);
  return horas.length ? Math.min(...horas) : null;
}

export function crearCliente({ llave, urlBase = URL_BASE, porSegundo = 5, intentos = 4, pedir = fetch }) {
  // El límite publicado es de 5 pedidos por segundo. Se reparte parejo entre todos.
  const espacio = 1000 / porSegundo;
  let proximo = 0;

  async function turno() {
    const ahora = Date.now();
    const mio = Math.max(ahora, proximo);
    proximo = mio + espacio;
    if (mio > ahora) await dormir(mio - ahora);
  }

  async function llamar(metodo, ruta, { query = {}, cuerpo } = {}) {
    if (!PERMITIDO.some(([m, r]) => m === metodo && r.test(ruta))) {
      throw new Error(`Este panel es de solo lectura. Pedido bloqueado: ${metodo} ${ruta}`);
    }
    const q = new URLSearchParams(Object.entries(query).filter(([, v]) => v != null));
    for (let i = 1; ; i++) {
      await turno();
      let r;
      try {
        r = await pedir(`${urlBase}${ruta}?${q}`, {
          method: metodo,
          headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json" },
          body: cuerpo && JSON.stringify(cuerpo),
          signal: AbortSignal.timeout(30_000),
          redirect: "error",
        });
      } catch {
        if (i < intentos) { await dormir(500 * i); continue; }
        throw new ErrorRespondio(0, "No pude conectarme con respond.io. Revisá tu internet.");
      }
      if (r.ok) return r.json();
      if ((r.status === 429 || r.status >= 500) && i < intentos) {
        const seg = Number(r.headers.get("retry-after")) || i;
        proximo = Math.max(proximo, Date.now() + seg * 1000);
        continue;
      }
      throw new ErrorRespondio(r.status);
    }
  }

  async function paginas(metodo, ruta, { limite = 99, tope = Infinity, cuerpo, seguir = () => true } = {}) {
    const items = [];
    const vistos = new Set();
    let cursorId;
    for (;;) {
      const r = await llamar(metodo, ruta, { query: { limit: limite, cursorId }, cuerpo });
      items.push(...(r.items || []));
      const sig = r.pagination?.next && new URL(r.pagination.next, "https://api.respond.io").searchParams.get("cursorId");
      if (!sig || vistos.has(sig)) return { items, cortado: false };
      if (items.length >= tope || !seguir(r.items || [])) return { items: items.slice(0, tope), cortado: true };
      vistos.add(sig);
      cursorId = sig;
    }
  }

  const contactos = (condiciones, tope) =>
    paginas("POST", "/contact/list", { tope, cuerpo: { search: "", timezone: "UTC", filter: { $and: condiciones } } });

  return {
    usuarios: async () => (await paginas("GET", "/space/user")).items,
    canales: async () => (await paginas("GET", "/space/channel")).items,
    contactos: (tope) => contactos([], tope),
    // Filtro que usa respond.io pero que no figura en la referencia pública: si lo rechaza, devuelve null.
    async activosDesde(ms, tope) {
      const value = new Date(ms).toISOString().slice(0, 19).replace("T", " ");
      try {
        return await contactos([{ category: "contactField", field: "lastInteractionTime", operator: "isTimestampAfter", value }], tope);
      } catch (e) {
        if (e.status === 400 || e.status === 422) return null;
        throw e;
      }
    },
    // Del más nuevo al más viejo, hasta pasar la fecha pedida.
    mensajes: (id, desde, tope = 200) =>
      paginas("GET", `/contact/id:${id}/message/list`, {
        limite: 50,
        tope,
        seguir: (lote) => lote.every((m) => (horaDelMensaje(m) ?? Infinity) >= desde),
      }),
  };
}
