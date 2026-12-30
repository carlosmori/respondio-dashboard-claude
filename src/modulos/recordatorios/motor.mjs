// Las reglas. Tres modos: "ensayo" no toca nada, "anotar" solo pone al día Notion, "enviar" hace todo.
import { ESTADOS } from "./notion.mjs";
import { diaDelTurno, enZona, fechaLocal, horaDelTurno, sinTildes, zonaValida } from "./util.mjs";

const DIA = 86_400_000;
const NO_AVISAR = { [ESTADOS.cancelo]: "canceló el turno", [ESTADOS.cambia]: "pidió cambiarlo", [ESTADOS.confirmo]: "ya confirmó" };
const RESPUESTA = { confirma: ESTADOS.confirmo, cambia: ESTADOS.cambia, otra: ESTADOS.contesto, noLlego: ESTADOS.noLlego };

export async function ejecutar({ cfg, calendly, crm, whatsapp, modo = "ensayo", ahora = Date.now(), log = console.log, reservado = false, esperaEntrega = 15_000 }) {
  const zona = cfg.zonaHoraria;
  if (!zonaValida(zona)) throw new Error('Falta la zona horaria en recordatorios.json. Por ejemplo: "America/Argentina/Buenos_Aires".');
  if (!(cfg.maximoPorDia > 0)) throw new Error('"maximoPorDia" tiene que ser mayor que cero.');
  const anota = modo !== "ensayo", envia = modo === "enviar";
  const hoy = fechaLocal(ahora, zona), manana = fechaLocal(ahora, zona, 1);
  const r = { modo, zona, hoy, manana, anotados: [], respuestas: [], avisos: [], salteados: [], fallidos: [], filas: [] };
  // En GitHub el registro queda guardado: ahí las personas van con iniciales.
  const quien = (f) => (reservado ? (f.nombre || "?").split(/\s+/).map((p) => p[0] + ".").join(" ") : f.nombre || "Sin nombre");
  const limpio = (t) => (reservado ? t.replace(/\+?\d{7,}/g, "…").replace(/\S+@\S+/g, "…") : t);
  const cuando = (t) => [diaDelTurno(t, zona).split("-").reverse().slice(0, 2).join("/"), horaDelTurno(t, zona)].filter(Boolean).join(" ");

  log({ ensayo: "ENSAYO. No se manda ni se anota nada.", anotar: "SOLO ANOTAR. No se manda ningún mensaje.", enviar: "ENVÍO REAL." }[modo] + ` Hora de ${zona}.`);
  // Primero se comprueba todo lo que puede frenar. Así no queda nada por la mitad.
  const listo = modo === "anotar" ? null : await whatsapp.preparar(cfg);
  const filas = (r.filas = await crm.leer());
  // Sin Calendly también sirve: los turnos se cargan a mano en Notion.
  const turnos = cfg.calendly
    ? await calendly.turnos({ desde: ahora, hasta: ahora + cfg.calendly.diasQueMira * DIA, ...cfg.calendly })
    : { enPie: [], estaCancelado: () => false };

  const cambiar = async (f, datos) => {
    if (anota) await crm.cambiar(f.id, datos);
    Object.assign(f, datos);
  };

  // 1. De Calendly a Notion: una fila por persona, con su próximo turno.
  log(cfg.calendly ? "\n1. Turnos de Calendly" : "\n1. Sin Calendly: se usan los turnos cargados en Notion");
  const vistas = new Set();
  for (const t of turnos.enPie) {
    const f = filas.find((x) => x.calendly === t.id)
      ?? (t.telefono ? filas.find((x) => x.telefono === t.telefono) : filas.find((x) => t.email && sinTildes(x.email) === sinTildes(t.email)));
    if (f && vistas.has(f)) continue; // Ya tiene uno más cercano: el resto entra cuando ese pase.
    if (f?.calendly === t.id) { vistas.add(f); continue; } // Ya estaba anotado. Lo que la persona corrigió a mano se respeta.
    const datos = { turno: enZona(t.inicio, zona), estado: ESTADOS.agendado, servicio: t.servicio, calendly: t.id };
    if (!f) {
      const nueva = { nombre: t.nombre, telefono: t.telefono || t.dicho, email: t.email, etapa: "Nuevo", ...datos };
      const id = anota ? await crm.crear(nueva) : `nueva-${filas.length}`;
      filas.push({ ...nueva, id, telefono: t.telefono, dicho: t.dicho, aviso: "", nueva: true });
    } else {
      // Un turno cargado a mano que viene antes no se pisa.
      const aMano = f.turno && !f.calendly && f.estado !== ESTADOS.cancelo && diaDelTurno(f.turno, zona) >= hoy && Date.parse(f.turno) <= Date.parse(t.inicio);
      if (aMano) continue;
      await cambiar(f, datos);
    }
    const fila = f ?? filas.at(-1);
    vistas.add(fila);
    r.anotados.push(fila);
    log(`   ${f ? "Turno nuevo" : "Persona nueva"}: ${quien(fila)}, ${cuando(t.inicio)}.`);
  }
  for (const f of filas) {
    if (vistas.has(f) || f.estado === ESTADOS.cancelo || !turnos.estaCancelado(f.calendly)) continue;
    await cambiar(f, { estado: ESTADOS.cancelo });
    r.anotados.push(f);
    log(`   Canceló: ${quien(f)}, ${cuando(f.turno)}.`);
  }
  if (cfg.calendly && !r.anotados.length) log("   Sin novedades.");
  if (modo === "anotar") return r;

  // 2. De respond.io a Notion: qué contestaron los que recibieron el aviso.
  log("\n2. Respuestas de WhatsApp");
  for (const f of filas) {
    if (![ESTADOS.avisado, ESTADOS.contesto].includes(f.estado) || !f.aviso || !f.telefono || diaDelTurno(f.turno, zona) < hoy) continue;
    const estado = RESPUESTA[await whatsapp.respuesta(f.telefono, Date.parse(f.aviso), cfg.respuestas)];
    if (!estado || estado === f.estado) continue;
    await cambiar(f, { estado });
    r.respuestas.push(f);
    log(`   ${quien(f)}: ${estado}.`);
  }
  if (!r.respuestas.length) log("   Sin novedades.");

  // 3. Los avisos de mañana.
  log(`\n3. Turnos de mañana, ${manana.split("-").reverse().join("/")}`);
  const avisadoHoy = (f) => Boolean(f.aviso) && diaDelTurno(f.aviso, zona) === hoy;
  const yaAvisados = new Set(filas.filter(avisadoHoy).map((f) => f.telefono));
  let cupo = cfg.maximoPorDia - filas.filter(avisadoHoy).length;
  const prueba = cfg.soloEstosTelefonos.map((t) => t.replace(/[^\d+]/g, ""));
  const deManana = filas.filter((f) => diaDelTurno(f.turno, zona) === manana).sort((a, b) => Date.parse(a.turno) - Date.parse(b.turno));

  for (const f of deManana) {
    const nombre = f.nombre.split(/\s+/)[0], hora = horaDelTurno(f.turno, zona);
    const falta = [!nombre && "el nombre", !hora && "la hora", !f.telefono && (f.dicho ? "un WhatsApp completo, con código de país" : "el WhatsApp")].filter(Boolean);
    const motivo = NO_AVISAR[f.estado]
      || (yaAvisados.has(f.telefono) && f.telefono && "ya se le avisó hoy")
      || (falta.length && `le falta ${falta.join(" y ")}`)
      || (prueba.length && !prueba.includes(f.telefono) && "no está en la lista de prueba")
      || (cupo <= 0 && `se llegó al máximo de ${cfg.maximoPorDia} por día`);
    if (motivo) {
      r.salteados.push({ fila: f, motivo });
      log(`   Salteado: ${quien(f)}, ${motivo}.`);
      continue;
    }
    cupo--;
    yaAvisados.add(f.telefono);
    const aviso = { fila: f, hora, texto: listo.texto(nombre, hora) };
    if (!envia) {
      r.avisos.push(aviso);
      log(`   Le escribiría a ${quien(f)}: ${reservado ? hora : `"${aviso.texto}"`}`);
      continue;
    }

    const antes = { aviso: f.aviso, estado: f.estado };
    let mandando = false;
    try {
      const contacto = await whatsapp.contacto(f);
      // Primero se anota y después se manda. Si algo se corta en el medio,
      // es preferible un recordatorio de menos que uno repetido.
      await crm.cambiar(f.id, { aviso: enZona(ahora, zona), estado: ESTADOS.avisado });
      mandando = true;
      aviso.mensaje = await whatsapp.mandar(contacto, listo, nombre, hora);
      Object.assign(f, { aviso: enZona(ahora, zona), estado: ESTADOS.avisado });
      r.avisos.push({ ...aviso, contacto });
      log(`   Enviado a ${quien(f)}, ${hora}.`);
    } catch (e) {
      const rechazado = e.status >= 400 && e.status < 500;
      if (mandando && rechazado) await crm.cambiar(f.id, antes).catch(() => {});
      r.fallidos.push({ fila: f, error: e.message });
      log(`   ERROR con ${quien(f)}. ${limpio(e.message)}${mandando && !rechazado ? " No se sabe si salió: miralo en respond.io." : ""}`);
      log("   Freno acá para no repetir el error con el resto.");
      break;
    }
  }
  if (!deManana.length) log("   No hay turnos.");

  // "Enviado" quiere decir que respond.io lo aceptó. Un rato después se sabe si WhatsApp lo rechazó.
  if (envia && r.avisos.length) {
    await new Promise((ok) => setTimeout(ok, esperaEntrega));
    for (const a of r.avisos) {
      const error = await whatsapp.fallo(a.contacto, a.mensaje).catch(() => null);
      if (!error) continue;
      await cambiar(a.fila, { estado: ESTADOS.noLlego });
      r.fallidos.push({ fila: a.fila, error });
      log(`   No le llegó a ${quien(a.fila)}: ${limpio(error)}`);
    }
  }
  log(`\nListo. ${envia ? "Enviados" : "Para enviar"}: ${r.avisos.length}. Salteados: ${r.salteados.length}.${r.fallidos.length ? ` Con error: ${r.fallidos.length}.` : ""}`);
  return r;
}
