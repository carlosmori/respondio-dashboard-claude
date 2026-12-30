// Todo corre contra servicios de mentira: no sale a internet ni manda mensajes.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { leerLlave } from "../src/config.mjs";
import { guardarLlave } from "../src/llave.mjs";
import { crearCalendly } from "../src/modulos/recordatorios/calendly.mjs";
import { instante, mundoDemo } from "../src/modulos/recordatorios/demo.mjs";
import { crearFalsas, evento, fila, PLANTILLA } from "../src/modulos/recordatorios/falsas.mjs";
import { ejecutar } from "../src/modulos/recordatorios/motor.mjs";
import { COLUMNAS, crearNotion } from "../src/modulos/recordatorios/notion.mjs";
import { guardarPagina } from "../src/modulos/recordatorios/pagina.mjs";
import { reloj } from "../src/modulos/recordatorios/reloj.mjs";
import { crearPedidor, diaDelTurno, fechaLocal, horaDelTurno, telefono, enZona } from "../src/modulos/recordatorios/util.mjs";
import { crearWhatsapp } from "../src/modulos/recordatorios/whatsapp.mjs";

const ZONA = "America/Argentina/Buenos_Aires";
const AHORA = Date.parse("2027-01-10T12:07:00Z"); // 9:07 en Buenos Aires
const MANANA = "2027-01-11T18:00:00Z"; // 15:00 en Buenos Aires
const TEL = (n) => `+1202555010${n}`;
const base = JSON.parse(await readFile(new URL("../recordatorios.json", import.meta.url), "utf8"));
const CFG = { ...base, zonaHoraria: ZONA };

function armar(datos = {}) {
  const mundo = crearFalsas({ ahora: AHORA, ...datos });
  const { pedir } = mundo, registro = [];
  const correr = (modo = "enviar", o = {}) => ejecutar({
    cfg: { ...CFG, ...o.cfg }, modo, ahora: o.ahora ?? AHORA, reservado: o.reservado, esperaEntrega: 0, log: (l) => registro.push(l),
    calendly: crearCalendly({ llave: "C", pedir, tope: 1e6 }), crm: crearNotion({ llave: "N", fuente: "F", pedir, tope: 1e6 }), whatsapp: crearWhatsapp({ llave: "R", pedir, tope: 1e6, esperaNuevo: 1 }),
  });
  const ver = (nombre) => { const p = mundo.filas.find((f) => f.properties.Nombre.title[0]?.plain_text === nombre)?.properties; return p && { tel: p.WhatsApp.phone_number, turno: p["Próximo turno"].date?.start, estado: p["Estado del turno"].select?.name, etapa: p.Etapa.select?.name, aviso: p["Último aviso"].date?.start, calendly: p.Calendly.rich_text[0]?.plain_text }; };
  return { mundo, correr, ver, registro, escrituras: () => mundo.pedidos.filter((p) => p.metodo === "PATCH" || (p.metodo === "POST" && !/\/(query|search)$/.test(p.ruta))) };
}
const agendado = (n, extra = {}) => fila(`f${n}`, { nombre: `Ana${n} Paz`, telefono: TEL(n), turno: MANANA, estado: "Agendado", ...extra });

test("la fecha y la hora son las del negocio, no las de la computadora", () => {
  const casiMedianoche = Date.parse("2027-01-11T01:30:00Z"); // todavía es 10 en Buenos Aires
  assert.equal(fechaLocal(casiMedianoche, ZONA), "2027-01-10");
  assert.equal(fechaLocal(Date.parse("2026-12-31T15:00:00Z"), ZONA, 1), "2027-01-01");
  assert.equal(diaDelTurno("2027-01-12T01:00:00Z", ZONA), "2027-01-11");
  assert.equal(horaDelTurno("2027-01-12T01:00:00Z", ZONA), "22:00");
  assert.equal(horaDelTurno("2027-01-11T03:05:00Z", ZONA), "00:05");
  assert.equal(diaDelTurno("2027-01-11", ZONA), "2027-01-11");
  assert.equal(horaDelTurno("2027-01-11", ZONA), "");
  // El día que cambia la hora en Madrid
  assert.equal(fechaLocal(instante("2027-03-28", "9:07", "Europe/Madrid"), "Europe/Madrid", 1), "2027-03-29");
  assert.equal(new Date(instante("2027-03-28", "9:07", "Europe/Madrid")).toISOString(), "2027-03-28T07:07:00.000Z");
});

test("arregla los teléfonos que se entienden y descarta los que no", () => {
  assert.equal(telefono("+1 (202) 555-0101"), "+12025550101");
  assert.equal(telefono("0034 600 00 00 00"), "+34600000000");
  assert.equal(telefono("+54 11 5555-0101"), "+5491155550101");
  assert.equal(telefono("+54 9 11 5555-0101"), "+5491155550101");
  for (const malo of ["", null, "11 5555 0101", "+54 11 15 5555 0101", "no tengo", "+12"]) assert.equal(telefono(malo), "");
});

test("de la reserva en Calendly al mensaje, con la fila en Notion", async () => {
  const { mundo, correr, ver } = armar({ eventos: [evento("e1", MANANA, "Ana Torres", "+1 202 555 0101")] });
  const r = await correr();
  assert.equal(r.avisos.length, 1);
  assert.deepEqual(ver("Ana Torres"), { tel: TEL(1), turno: "2027-01-11T15:00:00-03:00", estado: "Avisado", etapa: "Nuevo", aviso: "2027-01-10T09:07:00-03:00", calendly: "e1/p-e1" });
  const { message, channelId } = mundo.enviados[0];
  assert.equal(channelId, 7);
  assert.deepEqual(message.template.components[0].parameters.map((p) => p.text), ["Ana", "15:00"]);
  assert.deepEqual(message.template.components[1], PLANTILLA.components[1]); // los botones van tal cual
  assert.equal(mundo.contactos[0].lastName, "Torres");
});

test("el ensayo muestra lo mismo que mandaría y no escribe en ningún lado", async () => {
  const { correr, escrituras, mundo } = armar({ eventos: [evento("e1", MANANA, "Ana Torres", TEL(1))], filas: [agendado(2)] });
  const r = await correr("ensayo");
  assert.deepEqual(r.avisos.map((a) => a.texto.slice(0, 9)).sort(), ["Hola Ana,", "Hola Ana2"]);
  assert.deepEqual(escrituras(), []);
  assert.equal(mundo.filas.length, 1);
});

test("anotar pone al día Notion sin tocar respond.io", async () => {
  const { correr, mundo, ver } = armar({ eventos: [evento("e1", MANANA, "Ana Torres", TEL(1))] });
  await correr("anotar");
  assert.equal(ver("Ana Torres").estado, "Agendado");
  assert.ok(!mundo.pedidos.some((p) => p.servicio === "respond"));
});

test("primero anota y después manda", async () => {
  const { correr, escrituras } = armar({ filas: [agendado(1)], contactos: [{ id: 5, phone: TEL(1) }] });
  await correr();
  assert.deepEqual(escrituras().map((p) => p.servicio), ["notion", "respond"]);
});

test("correrlo dos veces no repite el mensaje ni la fila", async () => {
  const { correr, mundo } = armar({ eventos: [evento("e1", MANANA, "Ana Torres", TEL(1))], filas: [agendado(2)] });
  await correr(); await correr();
  assert.equal(mundo.enviados.length, 2);
  assert.equal(mundo.filas.length, 2);
});

test("dos filas con el mismo teléfono reciben un solo mensaje", async () => {
  const { correr, mundo } = armar({ filas: [agendado(1), fila("otra", { nombre: "Ana Paz", telefono: "+1 202-555-0101", turno: MANANA })] });
  const r = await correr();
  assert.equal(mundo.enviados.length, 1);
  assert.match(r.salteados[0].motivo, /ya se le avisó/);
});

test("saltea a quien le falta un dato y dice cuál", async () => {
  const { correr, mundo } = armar({ filas: [agendado(1, { nombre: "" }), agendado(2, { telefono: "" }), agendado(3, { telefono: "15 5555 0101" }), agendado(4, { turno: "2027-01-11" }), agendado(5)] });
  const r = await correr();
  assert.equal(mundo.enviados.length, 1);
  assert.deepEqual(r.salteados.map((s) => s.motivo).sort(), ["le falta el WhatsApp", "le falta el nombre", "le falta la hora", "le falta un WhatsApp completo, con código de país"].sort());
});

test("solo avisa los turnos de mañana, y no a quien canceló, confirmó o quiere cambiar", async () => {
  const { correr, mundo } = armar({ filas: [agendado(1, { turno: "2027-01-10T18:00:00Z" }), agendado(2, { turno: "2027-01-12T18:00:00Z" }), agendado(3, { estado: "Canceló" }), agendado(4, { estado: "Confirmó" }), agendado(5, { estado: "Quiere cambiar" }), agendado(6, { turno: "" })] });
  await correr();
  assert.deepEqual(mundo.enviados, []);
});

test("respeta el máximo por día, también en una segunda corrida", async () => {
  const { correr, mundo } = armar({ filas: [1, 2, 3, 4].map((n) => agendado(n)) });
  await correr("enviar", { cfg: { maximoPorDia: 2 } }); await correr("enviar", { cfg: { maximoPorDia: 2 } });
  assert.equal(mundo.enviados.length, 2);
});

test("con lista de prueba solo le escribe a esos teléfonos", async () => {
  const { correr, mundo } = armar({ filas: [agendado(1), agendado(2)] });
  await correr("enviar", { cfg: { soloEstosTelefonos: ["+1 202 555 0102"] } });
  assert.deepEqual(mundo.contactos.map((c) => c.phone), [TEL(2)]);
});

test("una cancelación en Calendly se anota y no recibe aviso", async () => {
  const { correr, mundo, ver } = armar({ eventos: [evento("e1", MANANA, "Ana1 Paz", TEL(1), { status: "canceled" })], filas: [agendado(1, { calendly: "e1/p-e1" })] });
  await correr();
  assert.equal(ver("Ana1 Paz").estado, "Canceló");
  assert.equal(mundo.enviados.length, 0);
});

test("si reprograma, queda una sola fila con el turno nuevo", async () => {
  const { correr, mundo, ver } = armar({
    eventos: [evento("e1", MANANA, "Ana1 Paz", TEL(1), { status: "canceled" }), evento("e2", "2027-01-14T18:00:00Z", "Ana1 Paz", TEL(1))],
    filas: [agendado(1, { calendly: "e1/p-e1", estado: "Quiere cambiar", etapa: "Cliente" })],
  });
  await correr();
  assert.deepEqual([mundo.filas.length, ver("Ana1 Paz").turno.slice(0, 10), ver("Ana1 Paz").estado, ver("Ana1 Paz").etapa], [1, "2027-01-14", "Agendado", "Cliente"]);
});

test("con dos turnos reservados anota el más cercano", async () => {
  const { correr, mundo, ver } = armar({ eventos: [evento("e2", "2027-01-14T18:00:00Z", "Ana Paz", TEL(1)), evento("e1", MANANA, "Ana Paz", TEL(1))] });
  await correr("anotar"); await correr("anotar");
  assert.equal(mundo.filas.length, 1);
  assert.equal(ver("Ana Paz").calendly, "e1/p-e1");
});

test("respeta lo que la persona corrigió o cargó a mano en Notion", async () => {
  const { correr, ver } = armar({
    eventos: [evento("e1", MANANA, "Ana Mal", "555 0101"), evento("e2", "2027-01-15T18:00:00Z", "Ana2 Paz", TEL(2))],
    filas: [fila("a", { nombre: "Ana Bien", telefono: TEL(1), turno: MANANA, estado: "Agendado", calendly: "e1/p-e1" }), agendado(2)],
  });
  await correr("anotar");
  assert.equal(ver("Ana Bien").tel, TEL(1));
  assert.equal(ver("Ana2 Paz").turno, MANANA);
});

test("sin Calendly alcanza con cargar los turnos en Notion", async () => {
  const { correr, mundo } = armar({ filas: [agendado(1, { estado: "" })] });
  await correr("enviar", { cfg: { calendly: null } });
  assert.equal(mundo.enviados.length, 1);
  assert.ok(!mundo.pedidos.some((p) => p.servicio === "calendly"));
});

test("en un turno grupal cada persona va por su lado", async () => {
  const e = evento("g", MANANA, "Ana Uno", TEL(1));
  e.personas.push({ ...e.personas[0], uri: e.personas[0].uri + "2", name: "Ana Dos", email: "dos@example.com", questions_and_answers: [{ question: "WhatsApp", answer: TEL(2) }] }, { ...e.personas[0], uri: "x/z", name: "Ana Tres", status: "canceled" });
  const { correr, mundo } = armar({ eventos: [e] });
  await correr();
  assert.equal(mundo.enviados.length, 2);
});

test("si Calendly llama a la persona, el teléfono sale de ahí; y se puede elegir qué eventos mirar", async () => {
  const { correr, ver } = armar({ eventos: [evento("e1", MANANA, "Ana Paz", null, { location: { type: "outbound_call", location: TEL(1) } }), evento("e2", MANANA, "Proveedor", TEL(2), { name: "Reunión" })] });
  await correr("anotar", { cfg: { calendly: { ...CFG.calendly, soloEventos: ["consulta"] } } });
  assert.equal(ver("Ana Paz").tel, TEL(1));
  assert.equal(ver("Proveedor"), undefined);
});

test("con soloEventos, a las otras reservas de la cuenta no se las mira ni se las toca", async () => {
  const { correr, mundo, ver, registro } = armar({
    eventos: [evento("prueba", MANANA, "Ana Prueba", TEL(1), { name: "Consulta Clínica Aurora" }), evento("real", MANANA, "Cliente Real", TEL(2), { name: "Reunión" }), evento("baja", MANANA, "Otro Real", TEL(3), { name: "Reunión", status: "canceled" })],
    filas: [agendado(3, { nombre: "Cargada a mano", calendly: "baja/p-baja" })],
  });
  await correr("enviar", { cfg: { calendly: { ...CFG.calendly, soloEventos: ["Consulta Clínica Aurora"] }, soloEstosTelefonos: [TEL(1)] } });
  assert.deepEqual(mundo.pedidos.filter((p) => /invitees/.test(p.ruta)).map((p) => p.ruta), ["/scheduled_events/prueba/invitees"]);
  assert.equal(ver("Cliente Real"), undefined);
  assert.equal(ver("Cargada a mano").estado, "Agendado");
  assert.deepEqual(mundo.contactos.map((c) => c.phone), [TEL(1)]);
  assert.doesNotMatch(registro.join() + JSON.stringify(mundo.pedidos.filter((p) => p.metodo !== "GET").map((p) => p.cuerpo)), /Real|Reunión/);
  assert.ok(mundo.pedidos.filter((p) => p.servicio === "calendly").every((p) => p.metodo === "GET"));
});

const chat = (minutos, texto, extra = {}) => ({ messageId: (AHORA - 86_400_000 + minutos * 60_000) * 1000, traffic: "incoming", message: { type: "text", text: texto }, status: [], ...extra });
test("anota lo que contestaron después del aviso", async () => {
  const hoy = "2027-01-10T18:00:00Z", aviso = new Date(AHORA - 86_400_000).toISOString();
  const filas = [1, 2, 3, 4, 5, 6].map((n) => agendado(n, { turno: hoy, estado: "Avisado", aviso }));
  const { correr, ver } = armar({
    filas, porPagina: 2, contactos: [1, 2, 3, 4, 5, 6].map((n) => ({ id: n, phone: TEL(n) })),
    mensajes: {
      1: [chat(-60, "Necesito cambiarlo"), chat(5, "Confirmo"), chat(6, "gracias!"), chat(7, "🙌")], 2: [chat(5, "CONFIRMO"), chat(9, "necesito cambiarlo")], 3: [chat(5, "¿puedo ir con mi hija?")], 4: [chat(-5, "Confirmo")],
      5: [chat(0, "", { traffic: "outgoing", message: { type: "whatsapp_template" }, status: [{ value: "failed", timestamp: 1 }] })],
    },
  });
  await correr("enviar");
  assert.deepEqual([1, 2, 3, 4, 5, 6].map((n) => ver(`Ana${n} Paz`).estado), ["Confirmó", "Quiere cambiar", "Contestó", "Avisado", "No le llegó", "Avisado"]);
});

test("si respond.io rechaza el mensaje, frena y borra la anotación", async () => {
  const { correr, mundo, ver } = armar({ filas: [agendado(1), agendado(2)], antes: (p) => (/\/message$/.test(p.ruta) ? 400 : null) });
  const r = await correr();
  assert.equal(r.fallidos.length, 1);
  assert.deepEqual([ver("Ana1 Paz").estado, ver("Ana1 Paz").aviso], ["Agendado", undefined]);
  assert.equal(mundo.pedidos.filter((p) => /\/message$/.test(p.ruta)).length, 1);
});

for (const [caso, falla] of [["da error", 500], ["se corta", new Error("corte")]]) test(`si respond.io ${caso} al mandar, no lo intenta de nuevo y deja la anotación`, async () => {
  const { correr, mundo, ver, registro } = armar({ filas: [agendado(1), agendado(2)], antes: (p) => (/\/message$/.test(p.ruta) ? falla : null) });
  await correr();
  assert.equal(mundo.pedidos.filter((p) => /\/message$/.test(p.ruta)).length, 1);
  assert.equal(ver("Ana1 Paz").estado, "Avisado");
  assert.match(registro.join("\n"), /No se sabe si salió/);
});

test("si Notion no deja anotar, no manda nada", async () => {
  const { correr, mundo } = armar({ filas: [agendado(1)], antes: (p) => (p.metodo === "PATCH" ? 403 : null) });
  const r = await correr();
  assert.equal(r.fallidos.length, 1);
  assert.equal(mundo.enviados.length, 0);
});

test("avisa si WhatsApp rechazó el mensaje después", async () => {
  const { correr, ver } = armar({ filas: [agendado(1)], antes: (p) => { if (p.metodo === "GET" && /\/message\/\d+$/.test(p.ruta)) for (const l of Object.values(p.mundo.mensajes)) l[0].status = [{ value: "failed", timestamp: 1, message: "Sin saldo" }]; } });
  const r = await correr();
  assert.deepEqual([r.fallidos[0].error, ver("Ana1 Paz").estado], ["Sin saldo", "No le llegó"]);
});

test("no cambia los datos de un contacto que ya existe en respond.io", async () => {
  const { correr, mundo } = armar({ filas: [agendado(1)], contactos: [{ id: 5, firstName: "Anita VIP", phone: TEL(1) }] });
  await correr();
  assert.equal(mundo.contactos[0].firstName, "Anita VIP");
  assert.ok(!mundo.pedidos.some((p) => p.metodo === "POST" && /\/contact\/phone/.test(p.ruta)));
});

test("frena antes de empezar si la plantilla, el canal, la zona o una columna no están bien", async () => {
  const con = (datos, o) => armar({ filas: [agendado(1)], ...datos }).correr("enviar", o);
  await assert.rejects(con({ plantillas: [] }), /No encontré la plantilla/);
  await assert.rejects(con({ plantillas: [{ ...PLANTILLA, status: "pending" }] }), /no está aprobada/);
  await assert.rejects(con({ plantillas: [{ ...PLANTILLA, components: [{ type: "body", text: "Hola {{1}}" }] }] }), /dos huecos/);
  await assert.rejects(con({ canales: [] }), /no tiene un WhatsApp/);
  await assert.rejects(con({ canales: [{ id: 1, name: "A", source: "whatsapp" }, { id: 2, name: "B", source: "whatsapp_cloud" }] }), /1 \(A\), 2 \(B\)/);
  await assert.rejects(con({}, { cfg: { zonaHoraria: null } }), /zona horaria/);
  await assert.rejects(con({ columnas: ["Nombre"] }), /falta la columna/);
  await assert.rejects(con({ antes: (p) => (p.servicio === "calendly" ? 401 : null) }), /Calendly no aceptó la llave/);
});

test("recorre todas las páginas de los tres servicios", async () => {
  const { correr, mundo } = armar({ porPagina: 2, eventos: [1, 2, 3].map((n) => evento(`e${n}`, MANANA, `Bea${n} Paz`, TEL(n))), filas: [4, 5, 6, 7, 8].map((n) => agendado(n)) });
  await correr();
  assert.equal(mundo.enviados.length, 8);
});

test("en GitHub el registro no lleva nombres, teléfonos ni textos", async () => {
  const { correr, registro } = armar({ eventos: [evento("e1", MANANA, "Zulema Torres", TEL(1))], filas: [agendado(2, { nombre: "Ramona Paz", telefono: "" })] });
  await correr("ensayo", { reservado: true });
  const todo = registro.join("\n");
  assert.match(todo, /Z\. T\./);
  assert.doesNotMatch(todo, /Zulema|Torres|Ramona|2025550|example\.com/);
});

test("cada llave va solo a su servicio", async () => {
  const { correr, mundo } = armar({ eventos: [evento("e1", MANANA, "Ana Torres", TEL(1))] });
  await correr();
  for (const p of mundo.pedidos) assert.equal(p.headers.Authorization, "Bearer " + { calendly: "C", notion: "N", respond: "R" }[p.servicio]);
});

test("el cliente de respond.io no puede borrar ni hacer difusiones", async () => {
  const w = await readFile(new URL("../src/modulos/recordatorios/whatsapp.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(w.match(/const PERMITIDO = \[[\s\S]*?\];/)[0], /DELETE|PUT|PATCH|broadcast/);
});

test("espera cuando un servicio pide frenar, y respeta el tope", async () => {
  let n = 0;
  const llamar = crearPedidor({ servicio: "X", base: "https://x.test", encabezados: {}, tope: 2, cada: 120, espera: 1, pedir: async () => (n++ === 0 ? new Response("{}", { status: 429 }) : new Response('{"ok":1}')) });
  const t0 = Date.now();
  await Promise.all([llamar("POST", "/", { repetir: false }), llamar("GET", "/"), llamar("GET", "/")]);
  assert.equal(n, 4);
  assert.ok(Date.now() - t0 >= 110);
});

test("escribe la hora como en el lugar del negocio", () => {
  assert.equal(enZona("2026-12-31T17:00:00.000000Z", ZONA), "2026-12-31T14:00:00-03:00");
  assert.equal(enZona("2027-01-01T02:30:00Z", ZONA), "2026-12-31T23:30:00-03:00");
  assert.equal(enZona("2027-07-01T12:00:00Z", "Europe/Madrid"), "2027-07-01T14:00:00+02:00");
  assert.equal(enZona("2027-01-01T12:00:00Z", "Asia/Kolkata"), "2027-01-01T17:30:00+05:30");
});

test("crea la lista de Notion con todas las columnas y sus vistas", async () => {
  const mundo = crearFalsas();
  const notion = crearNotion({ llave: "N", pedir: mundo.pedir });
  const [p] = await notion.paginas();
  const b = await notion.crearBase(p.id, "Clientes");
  assert.deepEqual(Object.keys(mundo.esquema), Object.values(COLUMNAS).map(([n]) => n));
  assert.equal(b.fuente, "fuente-1");
  assert.deepEqual(mundo.vistas.map((v) => v.type), ["table", "calendar", "board"]);
  assert.equal(mundo.vistas[0].name, "Tabla");
  assert.deepEqual(mundo.vistas[0].configuration.properties.slice(0, 3).map((x) => x.property_id), ["id-Nombre", "id-WhatsApp", "id-Próximo turno"]);
  assert.equal(mundo.vistas[1].configuration.date_property_id, "id-Próximo turno");
});

test("el reloj lleva la hora y la zona del negocio, y arranca en ensayo", () => {
  const y = reloj({ hora: "9:07", zonaHoraria: ZONA });
  assert.match(y, /cron: "7 9 \* \* \*"\n {6}timezone: "America\/Argentina\/Buenos_Aires"/);
  assert.match(y, /vars\.ENVIO_ACTIVADO == 'si' && 'enviar'\) \|\| 'ensayo'/);
  assert.doesNotMatch(y, /push:|pull_request/);
  assert.throws(() => reloj({ hora: "25:00", zonaHoraria: ZONA }), /hora/);
  assert.throws(() => reloj({ hora: "9:07", zonaHoraria: null }), /zona/);
});

test("las tres llaves conviven en .env", async () => {
  const f = join(await mkdtemp(join(tmpdir(), "llaves-")), ".env");
  await guardarLlave("uno", f); await guardarLlave("dos", f, "NOTION_TOKEN"); await guardarLlave("tres", f, "NOTION_TOKEN");
  assert.deepEqual([await leerLlave(f), await leerLlave(f, "NOTION_TOKEN"), await leerLlave(f, "CALENDLY_TOKEN")], ["uno", "tres", ""]);
});

test("la demostración anda y la página no deja pasar código", async () => {
  const { falsas, ahora } = mundoDemo(ZONA);
  falsas.filas[1].properties.Nombre.title[0].plain_text = "<img src=x> Ríos";
  const r = await ejecutar({ cfg: CFG, ahora, log: () => {}, calendly: crearCalendly({ llave: "d", pedir: falsas.pedir }), crm: crearNotion({ llave: "d", fuente: "d", pedir: falsas.pedir, tope: 1e6 }), whatsapp: crearWhatsapp({ llave: "d", pedir: falsas.pedir, tope: 1e6 }) });
  assert.deepEqual([r.avisos.length, r.salteados.length, r.respuestas.length], [3, 1, 1]);
  const f = join(await mkdtemp(join(tmpdir(), "pagina-")), "e.html");
  await guardarPagina(r, { negocio: "Aurora" }, f);
  assert.doesNotMatch(await readFile(f, "utf8"), /<img/);
  assert.equal((await stat(f)).mode & 0o777, 0o600);
});
