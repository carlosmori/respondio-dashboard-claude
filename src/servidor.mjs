// Servidor local, sin dependencias. Escucha solo en esta computadora.
import http from "node:http";
import { readFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";
import { leerConfig, leerLlave } from "./config.mjs";
import { crearCliente, ErrorRespondio } from "./respondio.mjs";
import { juntar } from "./datos.mjs";
import { calcular } from "./metricas.mjs";
import { datosDemo, CONFIG_DEMO } from "./demo.mjs";

const ARCHIVOS = {
  "/": ["index.html", "text/html"], "/estilo.css": ["estilo.css", "text/css"],
  "/panel.js": ["panel.js", "text/javascript"], "/icono.svg": ["icono.svg", "image/svg+xml"],
};
const DIAS = [7, 14, 30];

export function crearServidor({ config = leerConfig, llave = leerLlave, cliente = (l) => crearCliente({ llave: l }), soloDemo = false } = {}) {
  let datos = null, demo = null, progreso = null, error = null;

  async function actualizar() {
    if (progreso) return;
    progreso = { paso: "Conectando con respond.io" };
    error = null;
    try {
      const l = await llave();
      if (l) datos = await juntar(cliente(l), await config(), { avisar: (p) => (progreso = p) });
      else datos = null;
    } catch (e) {
      // Solo se muestran mensajes propios: nunca el pedido ni sus encabezados.
      error = e instanceof ErrorRespondio ? e.message : "Algo falló al leer los datos.";
      if (!(e instanceof ErrorRespondio)) console.error("Error interno:", e?.message);
    } finally {
      progreso = null;
    }
  }

  async function api(req, url) {
    const cfg = await config();
    const pedidos = Number(url.searchParams.get("dias"));
    const dias = DIAS.includes(pedidos) ? pedidos : 14;
    const enDemo = soloDemo || url.searchParams.get("demo") === "1";
    if (url.pathname === "/api/actualizar" && req.method === "POST") {
      if (!enDemo) actualizar();
      else demo = null;
      return { ok: true };
    }
    if (url.pathname !== "/api/panel" || req.method !== "GET") return null;
    if (enDemo) {
      demo ??= datosDemo();
      return { estado: "listo", demo: true, soloDemo, panel: calcular(demo, { ...cfg, ...CONFIG_DEMO }, { dias }) };
    }
    if (!(await llave())) return { estado: "sin-llave" };
    if (!datos && !progreso && !error) actualizar();
    return { estado: progreso ? "cargando" : error ? "error" : "listo", progreso, error, panel: datos && calcular(datos, cfg, { dias }) };
  }

  const servidor = http.createServer(async (req, res) => {
    const responder = (codigo, tipo, cuerpo) => {
      res.writeHead(codigo, {
        "Content-Type": tipo + "; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer", "Cross-Origin-Resource-Policy": "same-origin",
        "Content-Security-Policy": "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      });
      res.end(cuerpo);
    };
    try {
      // Otra página abierta en el navegador no puede leer el panel ni darle órdenes.
      const puerto = servidor.address().port;
      const hosts = [`127.0.0.1:${puerto}`, `localhost:${puerto}`];
      const origen = req.headers.origin;
      if (!hosts.includes(req.headers.host) || (origen && !hosts.some((h) => origen === "http://" + h))) return responder(403, "text/plain", "No permitido");
      const url = new URL(req.url, "http://" + hosts[0]);
      if (url.pathname.startsWith("/api/")) {
        const r = await api(req, url);
        return r ? responder(200, "application/json", JSON.stringify(r)) : responder(404, "text/plain", "No existe");
      }
      const archivo = req.method === "GET" && Object.hasOwn(ARCHIVOS, url.pathname) && ARCHIVOS[url.pathname];
      if (!archivo) return responder(404, "text/plain", "No existe");
      responder(200, archivo[1], await readFile(new URL("../publico/" + archivo[0], import.meta.url)));
    } catch (e) {
      console.error("Error interno:", e?.message);
      responder(500, "application/json", JSON.stringify({ estado: "error", error: /config\.json/.test(e?.message) ? e.message : "Error interno del panel." }));
    }
  });
  return servidor;
}

function abrirNavegador(url) {
  const [cmd, args] = process.platform === "darwin" ? ["open", [url]] : process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : ["xdg-open", [url]];
  spawn(cmd, args, { stdio: "ignore", detached: true }).on("error", () => {}).unref();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const soloDemo = process.argv.includes("--demo");
  const cfg = await leerConfig().catch((e) => { console.error(e.message); process.exit(1); });
  const servidor = crearServidor({ soloDemo });
  let puerto = Number(process.env.PORT) || cfg.puerto, saltos = 0;
  servidor.on("error", (e) => {
    if (e.code === "EADDRINUSE" && saltos++ < 10) servidor.listen(++puerto, "127.0.0.1");
    else { console.error("No pude abrir el panel:", e.message); process.exit(1); }
  });
  servidor.on("listening", () => {
    const url = `http://localhost:${puerto}`;
    console.log(`\n  Panel listo: ${url}${soloDemo ? "  (datos inventados)" : ""}\n  Para cerrarlo: Ctrl + C\n`);
    if (!process.argv.includes("--sin-abrir")) abrirNavegador(url);
  });
  servidor.listen(puerto, "127.0.0.1");
}
