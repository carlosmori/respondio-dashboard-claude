// Dibuja el panel. Todo texto que viene de un chat entra como texto, nunca como HTML.
const $ = (id) => document.getElementById(id);
const el = (etiqueta, clase, ...hijos) => {
  const n = document.createElement(etiqueta);
  if (clase) n.className = clase;
  n.append(...hijos.filter((h) => h != null));
  return n;
};
const MIN = 60_000, HORA = 60 * MIN, DIA = 24 * HORA;
const plural = (n, uno, varios) => `${n.toLocaleString("es")} ${n === 1 ? uno : varios}`;

function tiempo(ms) {
  if (ms == null) return "—";
  if (ms < MIN) return "menos de 1 min";
  if (ms < HORA) return Math.round(ms / MIN) + " min";
  if (ms < 10 * HORA) return (ms / HORA).toLocaleString("es", { maximumFractionDigits: 1 }) + " h";
  if (ms < 2 * DIA) return Math.round(ms / HORA) + " h";
  return Math.round(ms / DIA) + " días";
}
const objetivoTexto = (min) => (min === 60 ? "una hora" : min % 60 ? `${min} min` : `${min / 60} horas`);

let dias = 14, demo = new URLSearchParams(location.search).get("demo") === "1", reloj, pedido = 0;

function globo(nodo, texto) {
  nodo.tabIndex = 0;
  nodo.setAttribute("role", "img");
  nodo.setAttribute("aria-label", texto);
  const mostrar = () => {
    const g = $("globo"), c = nodo.getBoundingClientRect();
    g.textContent = texto;
    g.hidden = false;
    g.style.left = Math.max(8, Math.min(innerWidth - g.offsetWidth - 8, c.left + c.width / 2 - g.offsetWidth / 2)) + "px";
    g.style.top = Math.max(8, c.top - g.offsetHeight - 8) + "px";
  };
  const ocultar = () => ($("globo").hidden = true);
  nodo.addEventListener("pointerenter", mostrar);
  nodo.addEventListener("focus", mostrar);
  nodo.addEventListener("pointerleave", ocultar);
  nodo.addEventListener("blur", ocultar);
  return nodo;
}

function tabla(columnas, filas) {
  const cab = el("tr", "", ...columnas.map(([t, clase]) => { const th = el("th", clase, t); th.scope = "col"; return th; }));
  return el("div", "tabla", el("table", "", el("thead", "", cab), el("tbody", "", ...filas.map((f) => el("tr", "", ...f)))));
}
const titulo = (t, bajada) => el("div", "titulo", el("h2", "", t), bajada && el("p", "", bajada));

function verEspera(p) {
  const reales = p.esperando.filter((e) => !e.cierre), cierres = p.esperando.length - reales.length;
  const s = el("section", "", titulo("¿A quién no le contesté?", "Chats abiertos sin respuesta de tu equipo"));
  const frase = reales.length
    ? `${reales.length === 1 ? "persona espera" : "personas esperan"} una respuesta. ${reales[0].nombre} es quien más esperó: ${tiempo(Date.now() - reales[0].desde)}.`
    : "Nadie está esperando. Todos los chats abiertos que leí tienen respuesta.";
  s.append(el("div", "principal", el("b", "", String(reales.length)), el("p", "", frase)));
  const hayVentana = p.esperando.some((e) => e.ventana != null);
  const fila = (e) => {
    const resta = e.ventana && e.ventana - Date.now();
    const estado = e.ventana == null ? el("span", "suave", "—")
      : resta > 0 ? el("span", "pastilla" + (resta < 4 * HORA ? " aviso" : ""), `Quedan ${tiempo(resta)}`)
      : el("span", "pastilla alerta", "Solo con plantilla");
    return [
      el("td", "nombre", e.nombre, el("small", "", e.canal)), el("td", "nowrap", tiempo(Date.now() - e.desde)), el("td", "texto", e.texto, e.derivado ? el("small", "", "El agente lo derivó y nadie siguió") : e.cierre ? el("small", "", "Parece un cierre") : null), el("td", "nowrap", e.etapa),
      el("td", "nowrap" + (e.dueno ? "" : " suave"), e.dueno || "Sin asignar"), ...(hayVentana ? [el("td", "nowrap", estado)] : []),
    ];
  };
  if (p.esperando.length) {
    const columnas = [["Cliente"], ["Espera"], ["Qué escribió"], ["Etapa"], ["Lo tiene"], ...(hayVentana ? [["Ventana de WhatsApp"]] : [])];
    const cuerpo = tabla(columnas, p.esperando.slice(0, 10).map(fila));
    s.append(cuerpo);
    if (p.esperando.length > 10) {
      const mas = el("button", "", `Ver los ${p.esperando.length}`);
      mas.style.marginTop = "14px";
      mas.onclick = () => { cuerpo.replaceWith(tabla(columnas, p.esperando.map(fila))); mas.remove(); };
      s.append(mas);
    }
  }
  const notas = [];
  if (hayVentana) notas.push("En WhatsApp podés escribir libremente hasta 24 horas después del último mensaje del cliente. Después, solo con una plantilla.");
  if (cierres) notas.push(`${plural(cierres, "mensaje parece", "mensajes parecen")} un “gracias” o un “dale” y no ${cierres === 1 ? "suma" : "suman"} al total.`);
  if (notas.length) s.append(el("p", "nota", notas.join(" ")));
  return s;
}

function verTiempos(p) {
  const t = p.tiempos, meta = objetivoTexto(p.objetivo);
  const s = el("section", "", titulo("¿Cuánto tardamos y quién atiende?", `Últimos ${p.dias} días`));
  if (!t.total && !p.equipo.length) { s.append(el("p", "suave", "Todavía no hay respuestas en este período.")); return s; }
  const cifra = (n, v) => el("div", "", el("span", "", n), el("b", "", v));
  s.append(el("div", "cifras",
    cifra("Respuesta típica", tiempo(t.mediana)),
    cifra(`Esperaron más de ${meta}`, t.total ? `${t.tarde} de ${t.total}` : "—"),
    cifra("Respuestas medidas", t.respuestas.toLocaleString("es")),
  ));

  const max = Math.max(1, ...t.rangos.map((r) => r.cantidad));
  const barras = el("div", "barras");
  for (const r of t.rangos) {
    const b = el("div", "barra");
    b.style.width = (r.cantidad / max) * 80 + "%";
    barras.append(el("div", "nowrap", r.nombre), globo(el("div", "pista", r.cantidad ? b : null, el("span", "", String(r.cantidad))), `${r.nombre}: ${plural(r.cantidad, "respuesta", "respuestas")}`));
  }
  const maxHora = Math.max(1, ...t.porHora), pico = t.porHora.indexOf(maxHora);
  const horas = el("div", "horas", ...t.porHora.map((n, h) => {
    const i = el("i");
    i.style.height = (n / maxHora) * 86 + "%";
    return globo(el("div", "", n && h === pico ? String(n) : null, i), `De ${h} a ${h + 1} h: ${plural(n, "espera larga", "esperas largas")}`);
  }));
  s.append(el("div", "dos",
    el("div", "", el("h3", "", "Cuánto tardó cada respuesta"), barras),
    el("div", "", el("h3", "", `A qué hora escribieron los que esperaron más de ${meta}`), horas, el("div", "eje", ...["0 h", "6 h", "12 h", "18 h", "24 h"].map((x) => el("span", "", x)))),
  ));
  s.append(el("h3", "", "Quién atiende"), tabla(
    [["Persona"], ["Chats que atendió", "num"], ["Respuesta típica", "num"], ["Abiertos a su nombre", "num"], ["Esperando", "num"]],
    p.equipo.map((q) => [
      el("td", "nombre" + (q.nombre === "Sin asignar" ? " suave" : ""), q.nombre, q.ia ? el("small", "", "Agente de IA") : null),
      el("td", "num", String(q.chats)), el("td", "num", tiempo(q.mediana)), el("td", "num", String(q.asignados)), el("td", "num", String(q.esperando)),
    ]),
  ));
  s.append(el("p", "nota", "“Respuesta típica” es la mediana: la mitad tardó menos y la mitad, más. Cuenta las 24 horas, también las noches y los feriados. Los mensajes automáticos no valen como respuesta."));
  return s;
}

function verEtapas(p) {
  const s = el("section", "", titulo("¿Dónde se traba la gente?", `Sin movimiento: ni un mensaje en más de ${plural(p.diasSinMovimiento, "día", "días")}`));
  if (!p.etapas.length) { s.append(el("p", "suave", "Todavía no hay contactos.")); return s; }
  const e = p.etapas.find((x) => x.nombre === p.traba);
  if (e) s.append(el("p", "traba", el("b", "", e.nombre), ` es donde más gente quedó quieta: ${e.quietos} de ${plural(e.total, "contacto", "contactos")}.`));
  s.append(el("div", "leyenda", el("span", "", el("i"), "Sin movimiento"), el("span", "", el("i", "apagada"), "Con movimiento")));
  const max = Math.max(...p.etapas.map((x) => x.total)), barras = el("div", "barras");
  for (const x of p.etapas) {
    const quietos = el("div", "barra" + (x.total > x.quietos ? " media" : "")), resto = el("div", "barra apagada");
    quietos.style.width = (x.quietos / max) * 85 + "%";
    resto.style.width = ((x.total - x.quietos) / max) * 85 + "%";
    const detalle = `${x.nombre}: ${x.quietos} de ${x.total} sin movimiento. ${plural(x.esperando, "espera", "esperan")} respuesta.`;
    barras.append(el("div", "", x.nombre), globo(el("div", "pista", x.quietos ? quietos : null, x.total > x.quietos ? resto : null, el("span", "", String(x.total))), detalle));
  }
  s.append(barras);
  const notas = [];
  if (!p.etapasOrdenadas) notas.push("Las etapas van por cantidad. Para verlas en tu orden, escribilas en config.json o pedíselo a Claude.");
  const sinDato = p.etapas.reduce((a, x) => a + x.sinDato, 0);
  if (sinDato) notas.push(`De ${plural(sinDato, "contacto", "contactos")} no leí los mensajes: figuran como con movimiento.`);
  notas.push("La API muestra la etapa de hoy, no cuánto tiempo lleva cada persona ahí.");
  s.append(el("p", "nota", notas.join(" ")));
  return s;
}

function verVacio(tituloTexto, ...hijos) {
  $("controles").hidden = true;
  $("contenido").replaceChildren(el("div", "vacio", el("h2", "", tituloTexto), ...hijos));
  $("pie").textContent = "";
}
function boton(texto, clase, alHacer) { const b = el("button", clase, texto); b.onclick = alHacer; return b; }
const verDemo = () => { demo = true; cargar(); };
const salirDemo = () => { demo = false; cargar(); };

function sinLlave() {
  verVacio("Falta conectar tu cuenta",
    el("p", "suave", "La llave queda en esta computadora. El navegador nunca la recibe."),
    el("ol", "",
      el("li", "", "En respond.io: Configuración, Integraciones, API de desarrollador, Gestionar, Añadir token de acceso. Copiá la llave."),
      el("li", "", "En la terminal, dentro de esta carpeta: ", el("code", "", "npm run llave")),
      el("li", "", "Pegala, apretá Enter y volvé acá.")),
    el("div", "acciones", boton("Ya la cargué", "primario", cargar), boton("Ver con datos inventados", "", verDemo)));
}

function dibujar(r) {
  const p = r.panel;
  $("controles").hidden = false;
  $("negocio").textContent = p.negocio;
  document.title = "Panel de " + p.negocio;
  for (const b of document.querySelectorAll("[data-dias]")) b.setAttribute("aria-pressed", Number(b.dataset.dias) === p.dias);
  $("contenido").replaceChildren(verEspera(p), verTiempos(p), verEtapas(p));
  const partes = [`Actualizado a las ${new Date(p.tomado).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" })}.`, `Leí ${plural(p.lectura.leidas, "conversación", "conversaciones")}`];
  partes[1] += p.lectura.posibles > p.lectura.leidas ? ` de ${p.lectura.posibles}, las abiertas primero. Los números son parciales: el tope se cambia en config.json.` : ".";
  if (p.lectura.contactosCortados) partes.push("Hay más contactos que el tope de config.json.");
  partes.push("Este panel solo lee: no manda ni cambia nada.");
  $("pie").replaceChildren(partes.join(" "));
  if (r.demo && !r.soloDemo) $("pie").append(" ", boton("Salir de la demostración", "", salirDemo));
}

async function cargar() {
  clearTimeout(reloj);
  const mio = ++pedido;
  let r;
  try {
    r = await (await fetch(`/api/panel?dias=${dias}${demo ? "&demo=1" : ""}`)).json();
  } catch {
    if (mio === pedido) verVacio("El panel está apagado", el("p", "suave", "En la terminal, dentro de esta carpeta, corré ", el("code", "", "npm start"), " y recargá la página."));
    return;
  }
  if (mio !== pedido) return;
  $("demo").hidden = !r.demo;
  $("actualizar").disabled = r.estado === "cargando";
  $("actualizar").textContent = r.estado === "cargando" ? "Actualizando…" : "Actualizar";
  if (r.estado === "sin-llave") return sinLlave();
  if (r.estado === "cargando") reloj = setTimeout(cargar, 700);
  if (r.estado === "error") {
    return verVacio("No pude leer tus datos", el("p", "suave", r.error), el("br"),
      el("div", "acciones", boton("Probar de nuevo", "primario", actualizar), boton("Ver con datos inventados", "", verDemo)));
  }
  if (r.panel) return dibujar(r);
  const { paso, listos, total } = r.progreso || {};
  const barra = el("progress");
  if (total) { barra.max = total; barra.value = listos; }
  verVacio("Leyendo tus chats", el("p", "suave", total ? `${paso}: ${listos} de ${total}` : paso || "Un momento"), barra);
}

async function actualizar() {
  await fetch(`/api/actualizar${demo ? "?demo=1" : ""}`, { method: "POST" }).catch(() => {});
  cargar();
}

$("actualizar").onclick = actualizar;
for (const b of document.querySelectorAll("[data-dias]")) b.onclick = () => { dias = Number(b.dataset.dias); cargar(); };
cargar();
