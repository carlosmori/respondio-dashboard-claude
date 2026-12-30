import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crearServidor } from "../src/servidor.mjs";
import { crearCliente } from "../src/respondio.mjs";
import { leerLlave, llaveDeTexto } from "../src/config.mjs";
import { guardarLlave, limpiar } from "../src/llave.mjs";
import { apiFalsa, mensaje } from "./ayuda.mjs";

const LLAVE = "llave-super-secreta-123";
async function abrir(t, op) {
  const s = crearServidor(op);
  await new Promise((r) => s.listen(0, "127.0.0.1", r));
  t.after(() => { s.closeAllConnections(); s.close(); });
  return `http://127.0.0.1:${s.address().port}`;
}
const crudo = (url, headers, method = "GET") => new Promise((ok, mal) => http.request(url, { headers, method }, (r) => { r.resume(); ok(r.statusCode); }).on("error", mal).end());

test("de la API al panel, sin que la llave ni los teléfonos lleguen al navegador", async (t) => {
  const ahora = Date.now();
  const api = await apiFalsa({
    usuarios: [{ id: 7, firstName: "Paula" }], canales: [{ id: 1, name: "Web", source: "webchat" }],
    contactos: [{ id: 5, firstName: "Ana", phone: "+5491100000000", email: "ana@example.com", status: "open", lifecycle: "Nuevo", created_at: 1 }],
    mensajes: { 5: [mensaje(ahora - 60_000, "incoming")] },
  });
  t.after(api.cerrar);
  const base = await abrir(t, { llave: async () => LLAVE, cliente: (l) => crearCliente({ llave: l, urlBase: api.url, porSegundo: 1000 }) });
  let r, texto;
  for (let i = 0; i < 50; i++) {
    texto = await (await fetch(base + "/api/panel")).text();
    r = JSON.parse(texto);
    if (r.estado === "listo") break;
    await new Promise((ok) => setTimeout(ok, 20));
  }
  assert.equal(r.panel.esperando[0].nombre, "Ana");
  for (const x of [LLAVE, "+549", "ana@example.com"]) assert.ok(!texto.includes(x), x);
});

test("muestra el error de la API sin la llave", async (t) => {
  const api = await apiFalsa({ antes: () => ({ status: 401 }) });
  t.after(api.cerrar);
  const base = await abrir(t, { llave: async () => LLAVE, cliente: (l) => crearCliente({ llave: l, urlBase: api.url, porSegundo: 1000 }) });
  await fetch(base + "/api/panel");
  await new Promise((r) => setTimeout(r, 150));
  const texto = await (await fetch(base + "/api/panel")).text();
  assert.equal(JSON.parse(texto).estado, "error");
  assert.ok(!texto.includes(LLAVE));
});

test("sin llave avisa y la demostración igual funciona", async (t) => {
  const base = await abrir(t, { llave: async () => "" });
  assert.equal((await (await fetch(base + "/api/panel")).json()).estado, "sin-llave");
  const r = await (await fetch(base + "/api/panel?demo=1&dias=7")).json();
  assert.equal(r.demo, true);
  assert.equal(r.panel.dias, 7);
});

test("rechaza a otras páginas y no entrega archivos privados", async (t) => {
  const base = await abrir(t, { llave: async () => "" });
  assert.equal(await crudo(base + "/api/panel", { host: "sitio-malo.com" }), 403);
  assert.equal(await crudo(base + "/api/actualizar", { origin: "https://sitio-malo.com" }, "POST"), 403);
  for (const ruta of ["/.env", "/..%2f.env", "/config.json", "/src/llave.mjs", "/constructor"]) assert.equal(await crudo(base + ruta), 404, ruta);
  const inicio = await fetch(base + "/");
  assert.equal(inicio.status, 200);
  assert.match(inicio.headers.get("content-security-policy"), /default-src 'self'/);
});

test("guarda la llave solo para tu usuario y respeta lo demás", async () => {
  const archivo = join(await mkdtemp(join(tmpdir(), "panel-")), ".env");
  await writeFile(archivo, "OTRA=1\nRESPONDIO_API_KEY=vieja\n");
  await guardarLlave(LLAVE, archivo);
  assert.equal(await readFile(archivo, "utf8"), `OTRA=1\nRESPONDIO_API_KEY=${LLAVE}\n`);
  if (process.platform !== "win32") assert.equal((await stat(archivo)).mode & 0o777, 0o600);
  assert.equal(await leerLlave(archivo), LLAVE);
  assert.equal(await leerLlave(archivo + "-no"), "");
  assert.equal(llaveDeTexto('RESPONDIO_API_KEY="abc"\r\n'), "abc");
  assert.equal(limpiar("\x1b[200~Bearer abc\x1b[201~\n"), "abc");
});
