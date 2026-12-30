// Escribe la tarea que GitHub corre todos los días, a la hora y en la zona de recordatorios.json.
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { RAIZ } from "../../config.mjs";
import { zonaValida } from "./util.mjs";

export const ARCHIVO_RELOJ = join(RAIZ, ".github/workflows/recordatorios.yml");

export function reloj({ hora, zonaHoraria }) {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(hora ?? "");
  if (!m) throw new Error('La hora de recordatorios.json va así: "9:07".');
  if (!zonaValida(zonaHoraria) || /["\\\s]/.test(zonaHoraria)) throw new Error('Falta la zona horaria en recordatorios.json. Por ejemplo: "America/Argentina/Buenos_Aires".');
  return `# Lo escribe "npm run recordatorios reloj". Para cambiar la hora: recordatorios.json, y correrlo de nuevo.
name: Recordatorios de turnos

on:
  schedule:
    - cron: "${Number(m[2])} ${Number(m[1])} * * *"
      timezone: "${zonaHoraria}"
  workflow_dispatch:
    inputs:
      modo:
        description: "Qué hacer"
        type: choice
        options: [ensayo, anotar, enviar]
        default: ensayo

permissions:
  contents: read

concurrency:
  group: recordatorios
  cancel-in-progress: false

jobs:
  recordar:
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      # El reloj manda de verdad solo si la variable ENVIO_ACTIVADO vale "si". Si no, es un ensayo.
      - name: Recordar
        env:
          CALENDLY_TOKEN: \${{ secrets.CALENDLY_TOKEN }}
          NOTION_TOKEN: \${{ secrets.NOTION_TOKEN }}
          RESPONDIO_API_KEY: \${{ secrets.RESPONDIO_API_KEY }}
          MODO: \${{ inputs.modo || (vars.ENVIO_ACTIVADO == 'si' && 'enviar') || 'ensayo' }}
        run: node src/modulos/recordatorios/index.mjs "$MODO"
`;
}

export async function escribirReloj(cfg, archivo = ARCHIVO_RELOJ) {
  const texto = reloj(cfg);
  await mkdir(dirname(archivo), { recursive: true });
  await writeFile(archivo, texto);
}
