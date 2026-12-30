// Datos inventados, con la misma forma que los de la API. Pasan por las mismas cuentas que los reales.
const MIN = 60_000, HORA = 60 * MIN, DIA = 24 * HORA;

export const CONFIG_DEMO = {
  negocio: "Tienda Luna",
  etapas: ["Nuevo", "Interesado", "Presupuesto enviado", "Cliente", "Perdido"],
  etapasFinales: ["Cliente", "Perdido"],
};

const NOMBRES = "Lucía Vega,Mateo Ibarra,Sol Medina,Tomás Rey,Julia Campos,Nicolás Paz,Emma Luna,Bautista Ríos,Olivia Sosa,Dante Molina,Renata Cruz,Simón Vidal,Abril Ponce,Lautaro Gil,Martina Salas,Joaquín Mora,Isabel Prado,Bruno Cano,Elena Duarte,Hugo Rivas,Clara Montes,Iván Costa,Alma Ferrer,León Aguirre".split(",");
const PEDIDOS = ["Hola, ¿tienen stock del modelo negro?", "¿Hacen envíos al interior?", "Me pasás el precio, por favor?", "¿Puedo pagar en cuotas?", "Quiero encargar dos, ¿cómo hago?", "¿Hasta qué hora están hoy?", "¿Me guardan uno hasta mañana?", "Vi el anuncio y me interesa, ¿cómo sigue?"];
const EQUIPO = [{ id: 1, firstName: "Paula", lastName: "Ríos" }, { id: 2, firstName: "Marcos", lastName: "Gil" }, { id: 3, firstName: "Inés", lastName: "Soto" }];
const LUNA = { id: 9, firstName: "Luna", lastName: "" };
const CANALES = [{ id: 10, name: "WhatsApp ventas", source: "whatsapp_cloud" }, { id: 11, name: "Instagram", source: "instagram" }];

function azar(semilla) {
  return () => {
    semilla = (semilla + 0x6d2b79f5) | 0;
    let t = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function datosDemo(ahora = Date.now()) {
  const r = azar(7), uno = (xs) => xs[Math.floor(r() * xs.length)];
  const contactos = [], mensajes = new Map(), idsActivos = new Set();
  const msj = (contactId, t, entra, texto, channelId, sender) => ({
    messageId: Math.floor(t) * 1000, contactId, channelId, traffic: entra ? "incoming" : "outgoing",
    message: { type: "text", text: texto }, sender: entra ? { source: "contact" } : sender,
    status: entra ? [] : [{ value: "sent", timestamp: Math.floor(t) }],
  });

  for (let i = 0; i < 148; i++) {
    const id = 5000 + i, canal = r() < 0.7 ? 10 : 11, x = r();
    const lifecycle = x < 0.2 ? "Nuevo" : x < 0.42 ? "Interesado" : x < 0.72 ? "Presupuesto enviado" : x < 0.9 ? "Cliente" : "Perdido";
    const final = CONFIG_DEMO.etapasFinales.includes(lifecycle);
    const derivado = i === 30; // el agente lo pasó a una persona y nadie siguió
    const dueno = derivado ? EQUIPO[1] : r() < 0.12 ? null : EQUIPO[r() < 0.5 ? 0 : r() < 0.65 ? 1 : 2];
    const quieto = r() < (lifecycle === "Presupuesto enviado" ? 0.62 : final ? 0.5 : 0.22);
    const charla = [];
    const esperaAhora = i % 21 === 4;
    let t = ahora - (quieto ? 8 + r() * 20 : 0.6 + r() * 6) * DIA;
    for (let v = 0, n = 1 + Math.floor(r() * 3); v < n && t < ahora - 14 * HORA; v++) {
      const dia = new Date(t);
      dia.setHours(r() < 0.6 ? 9 + Math.floor(r() * 9) : 18 + Math.floor(r() * 5), Math.floor(r() * 60));
      const t0 = Math.min(dia.getTime(), ahora - 13 * HORA), noche = new Date(t0).getHours() >= 18;
      const demora = noche && r() < 0.7 ? (2 + r() * 9) * HORA : (2 + r() * r() * 75) * MIN;
      charla.push(msj(id, t0, true, uno(PEDIDOS), canal));
      const quien = dueno && r() < 0.85 ? { source: "user", userId: dueno.id } : noche ? { source: "ai_agent", userId: 9 } : { source: "user", userId: uno(EQUIPO).id };
      charla.push(msj(id, t0 + (quien.source === "ai_agent" ? 20_000 : demora), false, "¡Hola! Te cuento…", canal, quien));
      t = t0 + (0.6 + r()) * DIA;
    }
    if (esperaAhora) charla.push(msj(id, ahora - [26, 3.2, 0.4, 7.5, 1.3, 19, 0.2, 5][Math.floor(i / 21)] * HORA, true, PEDIDOS[Math.floor(i / 21)], canal));
    else if (derivado) charla.push(msj(id, ahora - 2.4 * HORA, true, "¿Hacen factura A?", canal), msj(id, ahora - 2.4 * HORA + 15_000, false, "Te paso con una persona del equipo.", canal, { source: "ai_agent", userId: 9 }));
    else if (i % 50 === 9) charla.push(msj(id, ahora - 5 * HORA, true, "Perfecto, gracias!", canal));
    // Un agente de IA solo contesta los chats que tiene asignados: si fue el último en responder, sigue siendo suyo.
    const conAgente = !derivado && charla.findLast((m) => m.traffic === "outgoing")?.sender.source === "ai_agent";
    mensajes.set(id, charla.reverse());
    idsActivos.add(id);
    contactos.push({
      id, firstName: NOMBRES[i % NOMBRES.length].split(" ")[0], lastName: NOMBRES[(i * 7 + Math.floor(i / 24)) % NOMBRES.length].split(" ")[1],
      status: esperaAhora || derivado || i % 50 === 9 || (!final && r() < 0.6) ? "open" : "closed", assignee: conAgente ? LUNA : dueno, lifecycle, created_at: Math.floor((ahora - 40 * DIA) / 1000),
    });
  }
  return {
    tomado: ahora, usuarios: [...EQUIPO, LUNA], canales: CANALES, contactos, idsActivos, mensajes, cortados: new Set(),
    lectura: { leidas: contactos.length, posibles: contactos.length, contactosCortados: false },
  };
}
