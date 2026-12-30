// Se carga con "node --import": los comandos de verdad, contra servicios de mentira que recuerdan entre una corrida y otra.
// ESTADO es el archivo donde queda guardado todo.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { crearFalsas } from "../src/modulos/recordatorios/falsas.mjs";

const archivo = process.env.ESTADO;
if (archivo) {
  const antes = existsSync(archivo) ? JSON.parse(readFileSync(archivo, "utf8")) : {};
  const mundo = Object.assign(crearFalsas(antes), { esquema: antes.esquema ?? null, vistas: antes.vistas ?? [] });
  mundo.enviados.push(...(antes.enviados ?? []));
  globalThis.fetch = mundo.pedir;
  process.on("exit", () => writeFileSync(archivo, JSON.stringify({ ...mundo, pedidos: undefined, pedir: undefined })));
}
