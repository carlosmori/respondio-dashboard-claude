import test from "node:test";
import assert from "node:assert/strict";
import { calcular, turnos, pareceCierre, mediana } from "../src/metricas.mjs";
import { leerConfig } from "../src/config.mjs";
import { datosDemo, CONFIG_DEMO } from "../src/demo.mjs";
import { mensaje } from "./ayuda.mjs";

const MIN = 60_000, HORA = 60 * MIN, DIA = 24 * HORA;
const AHORA = Date.UTC(2026, 11, 30, 15);
// Sin tu config.json: las pruebas tienen que dar lo mismo aunque cambies tus etapas.
const cfg = { ...(await leerConfig(new URL("./no-existe.json", import.meta.url))), etapasFinales: ["Cliente"], zonaHoraria: "UTC" };
const CUENTAN = cfg.respuestasQueCuentan;
const dice = (text) => ({ message: { type: "text", text } });

function datos(lista) {
  const mensajes = new Map(lista.map(([c, m]) => [c.id, m]).filter(([, m]) => m));
  return {
    tomado: AHORA, usuarios: [{ id: 7, firstName: "Paula" }], canales: [{ id: 1, name: "WhatsApp", source: "whatsapp_cloud" }],
    contactos: lista.map(([c]) => ({ firstName: "C" + c.id, status: "open", lifecycle: "Nuevo", assignee: null, created_at: (AHORA - 60 * DIA) / 1000, ...c })),
    idsActivos: new Set(mensajes.keys()), mensajes, cortados: new Set(), lectura: { leidas: 0, posibles: 0, contactosCortados: false },
  };
}
const ver = (lista, op) => calcular(datos(lista), cfg, { ahora: AHORA, ...op });

test("espera quien habló último, no quien ya tiene respuesta o el chat cerrado", () => {
  const p = ver([
    [{ id: 1 }, [mensaje(AHORA - 2 * HORA, "incoming")]],
    [{ id: 2 }, [mensaje(AHORA - HORA, "outgoing"), mensaje(AHORA - 2 * HORA, "incoming")]],
    [{ id: 3, status: "closed" }, [mensaje(AHORA - HORA, "incoming")]],
    [{ id: 4, isBlocked: true }, [mensaje(AHORA - HORA, "incoming")]],
  ]);
  assert.deepEqual(p.esperando.map((e) => e.id), [1]);
  assert.equal(p.esperando[0].ventana, AHORA + 22 * HORA);
});

test("un automático o un envío fallido no valen como respuesta", () => {
  const p = ver([
    [{ id: 1 }, [mensaje(AHORA - HORA, "incoming"), mensaje(AHORA - HORA + 5000, "outgoing", { sender: { source: "workflow" } })]],
    [{ id: 2 }, [mensaje(AHORA - HORA, "incoming"), mensaje(AHORA - 5000, "outgoing", { status: [{ value: "failed", timestamp: AHORA }] })]],
  ]);
  assert.equal(p.esperando.length, 2);
  assert.equal(p.tiempos.respuestas, 0);
});

test("la demora va del primer mensaje sin contestar hasta la respuesta", () => {
  const { hechos, espera } = turnos([mensaje(AHORA, "incoming"), mensaje(AHORA + MIN, "incoming"), mensaje(AHORA + 10 * MIN, "outgoing"), mensaje(AHORA + 11 * MIN, "outgoing")].reverse(), CUENTAN);
  assert.deepEqual(hechos.map((h) => h.demora), [10 * MIN]);
  assert.equal(espera, null);
});

test("un gracias no abre un turno, pero una pregunta anterior sí queda pendiente", () => {
  const gracias = [mensaje(AHORA, "incoming", dice("Gracias!")), mensaje(AHORA + 3 * DIA, "outgoing")];
  assert.equal(turnos(gracias, CUENTAN).hechos.length, 0);
  const pregunta = turnos([mensaje(AHORA, "incoming"), mensaje(AHORA + MIN, "incoming", dice("Gracias!"))], CUENTAN);
  assert.equal(pregunta.espera.cierre, false);
  assert.equal(pregunta.espera.inicio, AHORA);
});

test("si la conversación quedó cortada, no mide un turno que empezó antes", () => {
  const m = [mensaje(AHORA, "incoming"), mensaje(AHORA + MIN, "outgoing"), mensaje(AHORA + HORA, "incoming"), mensaje(AHORA + HORA + 2 * MIN, "outgoing")];
  assert.deepEqual(turnos(m, CUENTAN, true).hechos.map((h) => h.demora), [2 * MIN]);
});

test("reconoce despedidas sin confundir pedidos", () => {
  for (const x of ["Gracias!", "Perfecto, nos vemos el jueves", "👍", "ok"]) assert.equal(pareceCierre(x), true, x);
  for (const x of ["ok, quiero comprarlo", "gracias, ¿y el precio?", "Hola", "1500", "", "Dale, mandame el link"]) assert.equal(pareceCierre(x), false, x);
});

test("los que siguen esperando cuentan como demora larga", () => {
  const { tiempos: t } = ver([
    [{ id: 1 }, [mensaje(AHORA - 5 * HORA, "incoming")]],
    [{ id: 2 }, [mensaje(AHORA - 5 * HORA, "incoming"), mensaje(AHORA - 5 * HORA + 3 * MIN, "outgoing")]],
  ]);
  assert.deepEqual([t.tarde, t.total, t.mediana, t.rangos[0].cantidad, t.porHora[10]], [1, 2, 3 * MIN, 1, 1]);
});

test("atribuye la respuesta a quien contestó y el pendiente a quien lo tiene", () => {
  const p = ver([
    [{ id: 1, assignee: { id: 8, firstName: "Marcos" } }, [mensaje(AHORA - HORA, "incoming"), mensaje(AHORA - 2 * HORA, "outgoing"), mensaje(AHORA - 3 * HORA, "incoming")]],
    [{ id: 2 }, [mensaje(AHORA - HORA, "incoming"), mensaje(AHORA - 50 * MIN, "outgoing", { sender: { source: "echo" } })]],
  ]);
  const de = (n) => p.equipo.find((q) => q.nombre === n);
  assert.deepEqual([de("Paula").chats, de("Paula").mediana, de("Paula").asignados], [1, HORA, 0]);
  assert.deepEqual([de("Marcos").asignados, de("Marcos").esperando], [1, 1]);
  assert.equal(de("Desde el celular").chats, 1);
  assert.equal(de("Sin asignar").asignados, 1);
});

test("si el agente de IA derivó y nadie siguió, el cliente sigue esperando", () => {
  const ia = { sender: { source: "ai_agent", userId: 9 } };
  const charla = [mensaje(AHORA - 2 * HORA, "incoming"), mensaje(AHORA - 2 * HORA + MIN, "outgoing", ia)];
  const p = ver([
    [{ id: 1, assignee: { id: 7 } }, charla],
    [{ id: 2, assignee: { id: 9 } }, charla],
    [{ id: 3, assignee: { id: 7 } }, [...charla, mensaje(AHORA - HORA, "outgoing")]],
    [{ id: 4, assignee: { id: 7 } }, [...charla, mensaje(AHORA - HORA, "incoming", dice("Gracias!"))]],
  ]);
  assert.deepEqual(p.esperando.map((e) => [e.id, e.derivado, e.desde]), [[1, true, AHORA - 2 * HORA], [4, true, AHORA - 2 * HORA]]);
});

test("encuentra la etapa con más gente quieta y no cuenta las finales", () => {
  const p = ver([
    [{ id: 1, lifecycle: "Presupuesto" }, null], [{ id: 2, lifecycle: "Presupuesto" }, null],
    [{ id: 3, lifecycle: "Nuevo" }, [mensaje(AHORA - HORA, "incoming")]],
    [{ id: 4, lifecycle: "Nuevo" }, [mensaje(AHORA - 9 * DIA, "outgoing")]],
    ...[5, 6, 7, 8].map((id) => [{ id, lifecycle: "Cliente" }, null]),
  ]);
  assert.equal(p.traba, "Presupuesto");
  assert.deepEqual(p.etapas.find((e) => e.nombre === "Nuevo"), { nombre: "Nuevo", total: 2, quietos: 1, esperando: 1, sinDato: 0, final: false });
  assert.equal(p.etapas.at(-1).nombre, "Cliente");
});

test("el período solo mira lo que pasó adentro", () => {
  const lista = [[{ id: 1 }, [mensaje(AHORA - 10 * DIA, "incoming"), mensaje(AHORA - 10 * DIA + MIN, "outgoing")]]];
  assert.equal(ver(lista, { dias: 7 }).tiempos.respuestas, 0);
  assert.equal(ver(lista, { dias: 14 }).tiempos.respuestas, 1);
});

test("una cuenta vacía no rompe nada", () => {
  const p = ver([]);
  assert.equal(p.tiempos.mediana, null);
  assert.equal(p.traba, null);
  assert.equal(mediana([1, 3]), 2);
});

test("la demostración es coherente", () => {
  const p = calcular(datosDemo(AHORA), { ...cfg, ...CONFIG_DEMO }, { ahora: AHORA });
  assert.ok(p.esperando.length >= 5 && p.tiempos.respuestas > 40);
  assert.equal(p.traba, "Presupuesto enviado");
  assert.equal(p.esperando.filter((e) => e.derivado).length, 1);
  assert.ok(p.esperando.every((e) => e.desde < AHORA));
  assert.equal(p.tiempos.rangos.reduce((a, r) => a + r.cantidad, 0), p.tiempos.respuestas);
});
