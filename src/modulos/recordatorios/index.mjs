// npm run recordatorios <qué hacer>. Sin nada, es un ensayo.
import { execFile, spawn } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { ARCHIVO_LLAVE, RAIZ, leerConfig, leerLlave } from "../../config.mjs";
import { guardarLlave, preguntarLlave } from "../../llave.mjs";
import { crearCalendly } from "./calendly.mjs";
import { mundoDemo } from "./demo.mjs";
import { ejecutar } from "./motor.mjs";
import { crearNotion } from "./notion.mjs";
import { guardarPagina } from "./pagina.mjs";
import { escribirReloj } from "./reloj.mjs";
import { crearWhatsapp } from "./whatsapp.mjs";

const AJUSTES = join(RAIZ, "recordatorios.json");
const LLAVES = { CALENDLY_TOKEN: "Calendly", NOTION_TOKEN: "Notion", RESPONDIO_API_KEY: "respond.io" };
const AYUDA = `
  npm run recordatorios demo       Lo muestra con datos inventados, sin cuentas ni llaves
  npm run recordatorios llaves     Carga las llaves de Calendly, Notion y respond.io
  npm run recordatorios base       Crea la lista en Notion
  npm run recordatorios            Ensayo: a quién le escribiría. No manda ni anota nada
  npm run recordatorios ver        El mismo ensayo, en una página
  npm run recordatorios anotar     Pone al día Notion. No manda nada
  npm run recordatorios enviar     Manda los mensajes de verdad
  npm run recordatorios reloj      Prepara la tarea diaria de GitHub
`;

async function ajustes() {
  let j;
  try {
    j = JSON.parse(await readFile(AJUSTES, "utf8"));
  } catch (e) {
    throw new Error("recordatorios.json tiene un error de escritura: " + e.message);
  }
  return j;
}
// Node le dice a Buenos Aires por su nombre viejo.
const zonaDeAca = () => Intl.DateTimeFormat().resolvedOptions().timeZone.replace(/^America\/Buenos_Aires$/, "America/Argentina/Buenos_Aires");
const guardarAjustes = (j) => writeFile(AJUSTES, JSON.stringify(j, null, 2) + "\n");
const llave = async (nombre) => process.env[nombre] || (await leerLlave(ARCHIVO_LLAVE, nombre));
async function pedirLlave(nombre) {
  const v = await llave(nombre);
  if (!v) throw new Error(`Falta la llave de ${LLAVES[nombre]}. Cargala con: npm run recordatorios llaves`);
  return v;
}
function abrir(archivo) {
  const [cmd, args] = process.platform === "darwin" ? ["open", [archivo]] : process.platform === "win32" ? ["cmd", ["/c", "start", "", archivo]] : ["xdg-open", [archivo]];
  spawn(cmd, args, { stdio: "ignore", detached: true }).on("error", () => {}).unref();
}
const botones = ({ respuestas }) => [...respuestas.confirma.slice(0, 1), ...respuestas.cambia.slice(0, 1)];

const ACCIONES = {
  async demo() {
    const cfg = await ajustes();
    cfg.zonaHoraria ||= zonaDeAca();
    Object.assign(cfg, { soloEstosTelefonos: [], canalId: null, plantilla: "recordatorio_turno", idioma: "es", calendly: { ...cfg.calendly, pregunta: "WhatsApp", soloEventos: [] } });
    const { falsas: { pedir }, ahora } = mundoDemo(cfg.zonaHoraria);
    console.log("DEMOSTRACIÓN con datos inventados. No sale nada a internet.\n");
    const r = await ejecutar({ cfg, ahora, calendly: crearCalendly({ llave: "demo", pedir }), crm: crearNotion({ llave: "demo", fuente: "demo", pedir }), whatsapp: crearWhatsapp({ llave: "demo", pedir }) });
    const archivo = await guardarPagina(r, { negocio: "Clínica Aurora", demo: true, botones: botones(cfg) });
    console.log(`\nPara verlo en una página: ${archivo}`);
    if (!process.env.SIN_ABRIR) abrir(archivo);
  },

  // Sin nada más, pide las que faltan. Con un nombre, cambia esa: llaves notion
  async llaves(cual) {
    const nombres = Object.keys(LLAVES), elegida = nombres.find((n) => cual && LLAVES[n].toLowerCase().startsWith(cual.toLowerCase()));
    if (cual && !elegida) throw new Error("Las llaves son: calendly, notion y respond.io.");
    const { calendly } = await ajustes();
    for (const n of elegida ? [elegida] : nombres.filter((x) => calendly || x !== "CALENDLY_TOKEN")) {
      if (!elegida && (await llave(n))) { console.log(`  ${LLAVES[n]}: ya está cargada.`); continue; }
      const v = await preguntarLlave(LLAVES[n], "npm run recordatorios llaves");
      if (n === "CALENDLY_TOKEN") await crearCalendly({ llave: v }).probar();
      if (n === "NOTION_TOKEN") await crearNotion({ llave: v }).probar();
      if (n === "RESPONDIO_API_KEY") await crearWhatsapp({ llave: v }).probar();
      await guardarLlave(v, ARCHIVO_LLAVE, n);
      console.log(`  ${LLAVES[n]}: funciona y quedó guardada en .env`);
    }
  },

  async base(link) {
    const cfg = await ajustes();
    if (cfg.notion.fuente) throw new Error(`Ya hay una lista: ${cfg.notion.link}. Para hacer otra, poné "fuente": null en recordatorios.json.`);
    const notion = crearNotion({ llave: await pedirLlave("NOTION_TOKEN") });
    const paginas = await notion.paginas();
    const id = (t) => String(t).replace(/-/g, "").match(/[0-9a-f]{32}(?=$|\?|#)/i)?.[0];
    const p = link ? paginas.find((x) => id(x.id) === id(link)) : paginas.length === 1 && paginas[0];
    if (!p) {
      throw new Error(paginas.length
        ? `Elegí en qué página va y corré: npm run recordatorios base <link>\n${paginas.map((x) => `  ${x.nombre || "Sin título"}: ${x.link}`).join("\n")}`
        : "La conexión de Notion no ve ninguna página. En Notion: abrí la página, tres puntitos, Conexiones, y sumá la tuya.");
    }
    const { negocio } = await leerConfig();
    const b = await notion.crearBase(p.id, `Clientes y turnos de ${negocio}`);
    cfg.notion = { fuente: b.fuente, link: b.link };
    cfg.zonaHoraria ||= zonaDeAca();
    await guardarAjustes(cfg);
    console.log(`  Lista creada en "${p.nombre || "tu página"}": ${b.link}\n  Vistas: Tabla${b.vistas.map((v) => ", " + v).join("")}. Zona horaria: ${cfg.zonaHoraria}`);
  },

  ensayo: () => correr("ensayo"),
  ver: () => correr("ensayo", true),
  anotar: () => correr("anotar"),
  enviar: () => correr("enviar"),

  async reloj() {
    const cfg = await ajustes();
    // Una copia pública dejaría a la vista los registros y los ajustes del negocio.
    const v = await promisify(execFile)("gh", ["repo", "view", "--json", "visibility", "-q", ".visibility"], { cwd: RAIZ }).then((x) => x.stdout.trim(), () => "");
    if (v === "PUBLIC") throw new Error("Este repositorio es público. Creá uno privado tuyo antes de poner el reloj.");
    await escribirReloj(cfg);
    console.log(`  Listo: todos los días a las ${cfg.hora}, hora de ${cfg.zonaHoraria}.\n  Es un ensayo hasta que la variable ENVIO_ACTIVADO valga "si". Falta subirlo a tu repositorio privado.`);
  },
};

async function correr(modo, pagina = false) {
  const cfg = await ajustes();
  if (!cfg.notion.fuente) throw new Error("Falta la lista de Notion. Creala con: npm run recordatorios base");
  const calendly = cfg.calendly && crearCalendly({ llave: await pedirLlave("CALENDLY_TOKEN") });
  const crm = crearNotion({ llave: await pedirLlave("NOTION_TOKEN"), fuente: cfg.notion.fuente });
  const whatsapp = modo === "anotar" ? null : crearWhatsapp({ llave: await pedirLlave("RESPONDIO_API_KEY") });
  const r = await ejecutar({ cfg, calendly, crm, whatsapp, modo, reservado: Boolean(process.env.GITHUB_ACTIONS), ...(process.env.ESPERA_ENTREGA && { esperaEntrega: Number(process.env.ESPERA_ENTREGA) }) });
  if (pagina) abrir(await guardarPagina(r, { negocio: (await leerConfig()).negocio, botones: botones(cfg) }));
  if (r.fallidos.length) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [que = "ensayo", ...resto] = process.argv.slice(2);
  const accion = Object.hasOwn(ACCIONES, que) && ACCIONES[que];
  if (!accion) { console.log(AYUDA); process.exitCode = que === "ayuda" ? 0 : 1; }
  else await accion(...resto).catch((e) => { console.error(`\n  No se pudo terminar. ${e.message}\n`); process.exitCode = 1; });
}
