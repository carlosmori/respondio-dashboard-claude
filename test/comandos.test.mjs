// Los mismos comandos que corre la persona, de la lista vacía al "Confirmó". Sin internet.
import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { cp, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { RAIZ } from "../src/config.mjs";
import { evento } from "../src/modulos/recordatorios/falsas.mjs";

test("base, anotar, ensayo, enviar y la confirmación", async () => {
  const dir = await mkdtemp(join(tmpdir(), "comandos-")), estado = join(dir, "estado.json");
  for (const x of ["src", "test", "publico", "package.json", "config.json", "recordatorios.json"]) await cp(join(RAIZ, x), join(dir, x), { recursive: true });
  const ajustes = JSON.parse(await readFile(join(dir, "recordatorios.json"), "utf8"));
  await writeFile(join(dir, "recordatorios.json"), JSON.stringify({ ...ajustes, zonaHoraria: "UTC" }));
  const manana = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10) + "T15:00:00Z";
  await writeFile(estado, JSON.stringify({ eventos: [evento("e1", manana, "Ana Torres", "+1 202 555 0101")] }));
  const correr = async (que, env = {}) => (await promisify(execFile)(process.execPath, ["--import", "./test/simulado.mjs", "src/modulos/recordatorios/index.mjs", que], {
    cwd: dir, env: { PATH: process.env.PATH, HOME: process.env.HOME, ESTADO: estado, ESPERA_ENTREGA: "0", CALENDLY_TOKEN: "c", NOTION_TOKEN: "n", RESPONDIO_API_KEY: "r", ...env },
  })).stdout;
  const ver = async () => JSON.parse(await readFile(estado, "utf8"));

  await assert.rejects(correr("ensayo"), /Falta la lista de Notion/);
  assert.match(await correr("base"), /Lista creada en "Mi negocio".*\n.*Calendario, Por estado/);
  await assert.rejects(correr("base"), /Ya hay una lista/);
  assert.match(await correr("ensayo"), /Le escribiría a Ana Torres: "Hola Ana.*15:00/);
  assert.equal((await ver()).filas.length, 0);
  assert.match(await correr("anotar"), /Persona nueva: Ana Torres/);
  assert.equal((await ver()).filas.length, 1);
  assert.match(await correr("enviar"), /Enviado a Ana Torres/);
  const m = await ver();
  assert.equal(m.enviados.length, 1);
  m.mensajes[m.contactos[0].id].push({ messageId: (Date.now() + 1000) * 1000, traffic: "incoming", message: { type: "text", text: "Confirmo" }, status: [] });
  await writeFile(estado, JSON.stringify(m));
  const enGithub = await correr("enviar", { GITHUB_ACTIONS: "true" });
  assert.match(enGithub, /A\. T\.: Confirmó/);
  assert.doesNotMatch(enGithub, /Ana|Torres/);
  assert.equal((await ver()).enviados.length, 1);
});
