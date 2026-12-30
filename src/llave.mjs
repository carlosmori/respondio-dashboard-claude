// Guarda la llave de respond.io en .env sin mostrarla en pantalla.
import { writeFile, readFile, chmod } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { pathToFileURL } from "node:url";
import { ARCHIVO_LLAVE } from "./config.mjs";
import { crearCliente } from "./respondio.mjs";

export async function guardarLlave(llave, archivo = ARCHIVO_LLAVE, nombre = "RESPONDIO_API_KEY") {
  let resto = "";
  try {
    resto = (await readFile(archivo, "utf8")).split(/\r?\n/).filter((l) => l && l.split("=")[0].trim() !== nombre).join("\n");
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
  await writeFile(archivo, `${resto ? resto + "\n" : ""}${nombre}=${llave}\n`, { mode: 0o600 });
  await chmod(archivo, 0o600);
}

export const limpiar = (texto) => texto.replace(/\x1b\[20[01]~/g, "").trim().replace(/^Bearer\s+/i, "");

function preguntarEnTerminal(servicio) {
  return new Promise((listo, cancelar) => {
    const { stdin, stdout } = process;
    let texto = "";
    // Primero se oculta el teclado y recién después se pide la llave: al revés, podría verse.
    stdin.setRawMode(true).setEncoding("utf8").resume();
    stdout.write(`\n  Pegá tu llave de ${servicio} y apretá Enter (no se va a ver): `);
    stdin.on("data", function leer(d) {
      for (const c of d) {
        if (c === "\x03") { stdin.setRawMode(false); stdout.write("\n"); return cancelar(new Error("Cancelado.")); }
        if (c === "\r" || c === "\n") {
          stdin.setRawMode(false).pause().off("data", leer);
          stdout.write("\n");
          return listo(texto);
        }
        texto = c === "\x7f" || c === "\b" ? texto.slice(0, -1) : texto + c;
      }
    });
  });
}

// Cuando lo corre Claude Code no hay teclado: en Mac se abre un cartel con el texto oculto.
async function preguntarEnMac(servicio) {
  const guion = 'text returned of (display dialog "Pegá tu llave de ' + servicio + '.\n\nSe guarda solo en esta computadora." default answer "" with hidden answer with title "Panel de respond.io" buttons {"Cancelar", "Guardar"} default button "Guardar" cancel button "Cancelar")';
  try {
    return (await promisify(execFile)("osascript", ["-e", guion])).stdout;
  } catch {
    throw new Error("Cancelado.");
  }
}

// Pide una llave sin mostrarla. `servicio` es lo que lee la persona; `comando`, qué correr si no hay dónde preguntar.
export async function preguntarLlave(servicio, comando = "npm run llave") {
  let llave;
  if (process.stdin.isTTY) llave = await preguntarEnTerminal(servicio);
  else if (process.platform === "darwin") llave = await preguntarEnMac(servicio);
  else throw new Error(`Abrí una terminal en esta carpeta y corré: ${comando}`);
  llave = limpiar(llave);
  if (!llave) throw new Error("No pegaste nada. Probá de nuevo.");
  if (/\s/.test(llave)) throw new Error("La llave no lleva espacios. Copiala de nuevo, completa.");
  return llave;
}

async function principal() {
  const llave = await preguntarLlave("respond.io");
  console.log("  Probando la llave…");
  try {
    const usuarios = await crearCliente({ llave, intentos: 2 }).usuarios();
    await guardarLlave(llave);
    console.log(`  Listo: la llave funciona (${usuarios.length} usuarios) y quedó guardada en .env\n  Ahora: npm start\n`);
  } catch (e) {
    if (e.status !== 0) throw e;
    await guardarLlave(llave);
    console.log("  La guardé, pero no pude probarla porque no hay conexión.\n");
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  principal().catch((e) => { console.error("  " + e.message + "\n"); process.exit(1); });
}
