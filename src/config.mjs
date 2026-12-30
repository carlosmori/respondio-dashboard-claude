// Lee config.json (lo que se personaliza) y .env (la llave).
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

export const RAIZ = fileURLToPath(new URL("..", import.meta.url));
export const ARCHIVO_LLAVE = fileURLToPath(new URL("../.env", import.meta.url));

const BASE = {
  negocio: "Mi negocio",
  zonaHoraria: null,
  etapas: [],
  etapasFinales: [],
  minutosObjetivo: 60,
  diasSinMovimiento: 7,
  respuestasQueCuentan: ["user", "ai_agent", "echo"],
  maxContactos: 5000,
  maxConversaciones: 300,
  puerto: 4321,
};

export async function leerConfig(archivo = new URL("../config.json", import.meta.url)) {
  let propia = {};
  try {
    propia = JSON.parse(await readFile(archivo, "utf8"));
  } catch (e) {
    if (e.code !== "ENOENT") throw new Error("config.json tiene un error de escritura: " + e.message);
  }
  const cfg = { ...BASE, ...propia };
  cfg.zonaHoraria ||= Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  return cfg;
}

export function llaveDeTexto(texto, nombre = "RESPONDIO_API_KEY") {
  const linea = texto.split(/\r?\n/).find((l) => l.split("=")[0].trim() === nombre && l.includes("="));
  return linea ? linea.slice(linea.indexOf("=") + 1).trim().replace(/^(["'])(.*)\1$/, "$2") : "";
}

// Se lee cada vez que hace falta: si cargás la llave con el panel abierto, no hay que reiniciar.
export async function leerLlave(archivo = ARCHIVO_LLAVE, nombre) {
  try {
    return llaveDeTexto(await readFile(archivo, "utf8"), nombre);
  } catch (e) {
    if (e.code === "ENOENT") return "";
    throw e;
  }
}
