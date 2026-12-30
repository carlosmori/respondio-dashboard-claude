// Fechas, teléfonos y pedidos a las API. Sin dependencias.
import { ErrorRespondio } from "../../respondio.mjs";

const DIA = 86_400_000;
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
export const sinTildes = (t) => String(t ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

// La fecha en el lugar del negocio, corrida los días que se pidan. Devuelve AAAA-MM-DD.
export function fechaLocal(cuando, zona, dias = 0) {
  const dia = new Intl.DateTimeFormat("en-CA", { timeZone: zona, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(cuando));
  return new Date(Date.parse(dia + "T00:00:00Z") + dias * DIA).toISOString().slice(0, 10);
}

// Notion guarda "2027-01-11" cuando la persona no puso la hora. Esa fecha ya es la del negocio.
const SOLO_FECHA = /^\d{4}-\d{2}-\d{2}$/;
export const diaDelTurno = (turno, zona) => (!turno ? "" : SOLO_FECHA.test(turno) ? turno : fechaLocal(turno, zona));
export const horaDelTurno = (turno, zona) =>
  !turno || SOLO_FECHA.test(turno) ? "" : new Intl.DateTimeFormat("es", { timeZone: zona, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(turno));

// La misma hora, escrita como en el lugar del negocio: así Notion no le agrega "(GMT-3)".
export function enZona(cuando, zona) {
  const ms = Math.floor(new Date(cuando) / 1000) * 1000;
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: zona, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(ms).map((x) => [x.type, x.value]));
  const local = `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}`;
  const corre = (Date.parse(local + "Z") - ms) / 60_000, dos = (n) => String(Math.floor(n)).padStart(2, "0");
  return `${local}${corre < 0 ? "-" : "+"}${dos(Math.abs(corre) / 60)}:${dos(Math.abs(corre) % 60)}`;
}

export function zonaValida(zona) {
  try {
    return Boolean(zona && new Intl.DateTimeFormat("es", { timeZone: zona }));
  } catch {
    return false;
  }
}

// WhatsApp necesita el número completo, con país. Si no se entiende, devuelve "" y esa persona se saltea.
export function telefono(texto) {
  let n = String(texto ?? "").trim().replace(/^00/, "+").replace(/[^\d+]/g, "");
  if (!/^\+[1-9]\d{7,14}$/.test(n)) return "";
  if (n.startsWith("+54")) {
    // Argentina: en WhatsApp los celulares llevan un 9 después del 54, y muchos no lo escriben.
    if (n[3] !== "9") n = "+549" + n.slice(3);
    if (n.length !== 14) return "";
  }
  return n;
}

// Hace pedidos a una API sin pasarse de su límite: `tope` pedidos cada `cada` milisegundos.
export function crearPedidor({ servicio, base, encabezados, tope, cada, pedir = fetch, espera = 500 }) {
  const hechos = [];
  async function turno() {
    while (hechos.length >= tope) {
      const falta = hechos[0] + cada - Date.now();
      if (falta > 0) await dormir(falta);
      else hechos.shift();
    }
    hechos.push(Date.now());
  }
  // `repetir: false` es para lo que no se puede hacer dos veces, como mandar un mensaje.
  return async function llamar(metodo, ruta, { query = {}, cuerpo, repetir = true, intentos = 4 } = {}) {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) for (const x of [v].flat()) if (x != null) q.append(k, x);
    for (let i = 1; ; i++) {
      await turno();
      let r;
      try {
        r = await pedir(`${base}${ruta}${q.size ? "?" + q : ""}`, {
          method: metodo,
          headers: { "Content-Type": "application/json", ...encabezados },
          body: cuerpo && JSON.stringify(cuerpo),
          signal: AbortSignal.timeout(30_000),
          redirect: "error",
        });
      } catch {
        if (repetir && i < intentos) { await dormir(espera * i); continue; }
        throw new ErrorServicio(servicio, 0, "no pude conectarme");
      }
      const texto = await r.text().catch(() => "");
      if (r.ok) return texto ? JSON.parse(texto) : {};
      // Con un 429 el pedido no se hizo, así que repetirlo es seguro siempre.
      if (i < intentos && (r.status === 429 || (repetir && r.status >= 500))) {
        await dormir(Number(r.headers.get("retry-after")) * 1000 || espera * i);
        continue;
      }
      throw new ErrorServicio(servicio, r.status, motivo(r.status, texto));
    }
  };
}

function motivo(status, texto) {
  if (status === 401) return "no aceptó la llave. Cargala de nuevo con: npm run recordatorios llaves";
  let m = "";
  try {
    const j = JSON.parse(texto);
    m = [j.message || j.title, ...(j.details || []).map((d) => d.message)].filter(Boolean).join(": ");
  } catch {}
  return `contestó con el error ${status}${m ? `. ${String(m).slice(0, 200)}` : ""}`;
}

export class ErrorServicio extends ErrorRespondio {
  constructor(servicio, status, texto) {
    super(status, `${servicio} ${texto}.`.replace(/\.\.$/, "."));
    this.servicio = servicio;
  }
}
