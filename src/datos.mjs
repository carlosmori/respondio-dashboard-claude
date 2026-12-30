// Junta lo que hace falta para el panel. Queda en memoria: no se guarda en el disco.
export const DIAS_MAXIMO = 30;
const DIA = 86_400_000;

const abierto = (c) => !c.isBlocked && !["closed", "close", "done", "blocked"].includes(c.status);

export async function juntar(cliente, cfg, { avisar = () => {}, ahora = Date.now() } = {}) {
  const desde = ahora - DIAS_MAXIMO * DIA;
  avisar({ paso: "Buscando tus contactos" });
  const [usuarios, canales, todos, activos] = await Promise.all([
    cliente.usuarios(),
    cliente.canales(),
    cliente.contactos(cfg.maxContactos),
    cliente.activosDesde(desde, cfg.maxContactos),
  ]);

  const idsActivos = activos && new Set(activos.items.map((c) => c.id));
  // Un activo viejo puede quedar afuera del tope general: se suma igual.
  const porId = new Map([...todos.items, ...(activos?.items || [])].map((c) => [c.id, c]));
  const contactos = [...porId.values()];

  // Primero los chats abiertos (ahí está la gente que espera); después, los cerrados del período.
  const elegibles = contactos
    .filter((c) => abierto(c) || !idsActivos || idsActivos.has(c.id))
    .sort((a, b) => abierto(b) - abierto(a) || (idsActivos ? idsActivos.has(b.id) - idsActivos.has(a.id) : 0) || b.id - a.id);
  const leer = elegibles.slice(0, cfg.maxConversaciones);

  const mensajes = new Map();
  const cortados = new Set();
  let listos = 0;
  avisar({ paso: "Leyendo conversaciones", listos, total: leer.length });
  const cola = [...leer];
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      for (let c; (c = cola.shift()); ) {
        const r = await cliente.mensajes(c.id, desde);
        mensajes.set(c.id, r.items);
        if (r.cortado) cortados.add(c.id);
        avisar({ paso: "Leyendo conversaciones", listos: ++listos, total: leer.length });
      }
    }),
  );

  return {
    tomado: ahora, usuarios, canales, contactos, idsActivos, mensajes, cortados,
    lectura: { leidas: leer.length, posibles: elegibles.length, contactosCortados: todos.cortado },
  };
}

export { abierto };
