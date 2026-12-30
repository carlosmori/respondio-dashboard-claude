import test from "node:test";
import assert from "node:assert/strict";
import { crearCliente, aMilisegundos, horaDelMensaje } from "../src/respondio.mjs";
import { apiFalsa, mensaje } from "./ayuda.mjs";

const crear = (api, extra) => crearCliente({ llave: "secreta", urlBase: api.url, porSegundo: 1000, ...extra });

test("entiende segundos, milisegundos y microsegundos", () => {
  assert.equal(aMilisegundos(1798565303), 1798565303000);
  assert.equal(aMilisegundos(1798565411487), 1798565411487);
  assert.equal(aMilisegundos(1798565411380636), 1798565411380);
  assert.equal(aMilisegundos(null), null);
  assert.equal(horaDelMensaje({ messageId: 1262965213, status: [{ timestamp: 1662965213 }] }), 1662965213000);
  assert.equal(horaDelMensaje({ messageId: 123 }), null);
});

test("recorre todas las páginas sin repetir y respeta el tope", async (t) => {
  const contactos = Array.from({ length: 250 }, (_, i) => ({ id: 1000 - i }));
  const api = await apiFalsa({ contactos });
  t.after(api.cerrar);
  const c = crear(api);
  const r = await c.contactos(5000);
  assert.equal(new Set(r.items.map((x) => x.id)).size, 250);
  assert.equal(r.cortado, false);
  const corto = await c.contactos(120);
  assert.equal(corto.items.length, 120);
  assert.equal(corto.cortado, true);
  assert.equal(api.pedidos[0].auth, "Bearer secreta");
});

test("deja de pedir mensajes cuando ya pasó la fecha", async (t) => {
  const ahora = Date.now();
  const api = await apiFalsa({ mensajes: { 5: Array.from({ length: 180 }, (_, i) => mensaje(ahora - i * 86_400_000, "incoming")) } });
  t.after(api.cerrar);
  const r = await crear(api).mensajes(5, ahora - 30 * 86_400_000);
  assert.equal(r.cortado, true);
  assert.equal(api.pedidos.length, 1);
});

test("espera y reintenta si respond.io pide frenar", async (t) => {
  const api = await apiFalsa({ usuarios: [{ id: 1 }], antes: ({ n }) => (n === 1 ? { status: 429, headers: { "retry-after": "1" } } : null) });
  t.after(api.cerrar);
  const inicio = Date.now();
  assert.equal((await crear(api).usuarios()).length, 1);
  assert.ok(Date.now() - inicio >= 950);
});

test("no pasa de los pedidos por segundo", async (t) => {
  const api = await apiFalsa();
  t.after(api.cerrar);
  const c = crear(api, { porSegundo: 20 }), inicio = Date.now();
  await Promise.all(Array.from({ length: 11 }, (_, i) => c.mensajes(i + 1, 0)));
  assert.ok(Date.now() - inicio >= 480);
});

test("los errores se entienden y no muestran la llave", async (t) => {
  const api = await apiFalsa({ antes: () => ({ status: 401 }) });
  t.after(api.cerrar);
  await assert.rejects(crear(api).usuarios(), (e) => e.status === 401 && /npm run llave/.test(e.message) && !e.message.includes("secreta"));
});

test("si la API no acepta el filtro de actividad, sigue sin él", async (t) => {
  const api = await apiFalsa({ antes: ({ cuerpo }) => (cuerpo.includes("lastInteractionTime") ? { status: 400 } : null) });
  t.after(api.cerrar);
  assert.equal(await crear(api).activosDesde(Date.now(), 10), null);
});

test("es de solo lectura", async () => {
  const salieron = [];
  const c = crearCliente({ llave: "x", porSegundo: 1000, pedir: async (u, o) => { salieron.push([o.method, new URL(u).pathname]); return Response.json({ items: [] }); } });
  await Promise.all([c.usuarios(), c.canales(), c.contactos(1), c.activosDesde(1, 1), c.mensajes(3, 0)]);
  for (const [metodo, ruta] of salieron) assert.ok(metodo === "GET" || ruta === "/v2/contact/list", `${metodo} ${ruta}`);
  await assert.rejects(c.mensajes("3/../../tag", 0), /solo lectura/);
});
