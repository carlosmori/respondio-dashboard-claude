// Un día inventado de la Clínica Aurora, para ver el programa andando sin cuentas ni llaves.
import { crearFalsas, evento, fila } from "./falsas.mjs";
import { fechaLocal } from "./util.mjs";

// El instante en que son las hh:mm de ese día en el lugar del negocio.
export function instante(dia, hora, zona) {
  const [h, m] = hora.split(":").map(Number);
  const utc = Date.parse(`${dia}T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00Z`);
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: zona, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(utc).map((x) => [x.type, x.value]));
  return utc - (Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`) - utc);
}

export function mundoDemo(zona) {
  const hoy = fechaLocal(Date.now(), zona), ahora = instante(hoy, "9:07", zona), dia = (n) => fechaLocal(ahora, zona, n);
  const a = (n, h) => new Date(instante(dia(n), h, zona)).toISOString();
  const ayer = a(-1, "9:07");
  const falsas = crearFalsas({
    ahora,
    eventos: [
      evento("ana", a(1, "10:00"), "Ana Torres", "+1 202 555 0111", { name: "Limpieza facial" }),
      evento("bruno", a(1, "11:30"), "Bruno Díaz", "+1 202 555 0112", { name: "Depilación láser" }),
      evento("diego", a(1, "16:00"), "Diego Ruiz", "555 0114", { name: "Primera consulta" }),
      evento("carla", a(4, "15:00"), "Carla Méndez", "+1 202 555 0113", { name: "Limpieza facial" }),
      evento("elena", a(0, "17:00"), "Elena Paz", "+1 202 555 0115", { name: "Primera consulta" }),
    ],
    filas: [
      fila("f1", { nombre: "Elena Paz", telefono: "+12025550115", turno: a(0, "17:00"), estado: "Avisado", etapa: "Cliente", servicio: "Primera consulta", aviso: ayer, calendly: "elena/p-elena" }),
      fila("f2", { nombre: "Fabio Ríos", telefono: "+12025550116", turno: a(1, "14:00"), estado: "Agendado", etapa: "Cliente", servicio: "Botox", notas: "Llamó por teléfono" }),
      fila("f3", { nombre: "Bruno Díaz", telefono: "+12025550112", turno: a(-40, "11:00"), estado: "Confirmó", etapa: "Cliente", servicio: "Depilación láser", calendly: "viejo/p" }),
    ],
    contactos: [{ id: 5, firstName: "Elena", phone: "+12025550115" }],
    mensajes: { 5: [
      { messageId: (Date.parse(ayer) + 2000) * 1000, traffic: "outgoing", message: { type: "whatsapp_template" }, status: [{ value: "read", timestamp: Date.parse(ayer) }] },
      { messageId: (Date.parse(ayer) + 600_000) * 1000, traffic: "incoming", message: { type: "text", text: "Confirmo" }, status: [] },
    ] },
  });
  return { falsas, ahora };
}
