// La misma corrida, en una página para mirarla. Se guarda en ensayo.html, que git ignora.
import { chmod, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { RAIZ } from "../../config.mjs";
import { ESTADOS } from "./notion.mjs";
import { diaDelTurno, horaDelTurno } from "./util.mjs";

const e = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const TONO = { [ESTADOS.confirmo]: "bien", [ESTADOS.noLlego]: "alerta", [ESTADOS.cambia]: "aviso", [ESTADOS.avisado]: "aviso" };

export async function guardarPagina(r, { negocio, demo = false, botones = [] }, archivo = join(RAIZ, "ensayo.html")) {
  const css = await readFile(join(RAIZ, "publico/estilo.css"), "utf8");
  const fecha = (t) => (t ? new Intl.DateTimeFormat("es", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).format(new Date(diaDelTurno(t, r.zona) + "T00:00:00Z")) + (horaDelTurno(t, r.zona) ? `, ${horaDelTurno(t, r.zona)}` : "") : "Sin turno");
  const filas = r.filas.filter((f) => diaDelTurno(f.turno, r.zona) >= r.hoy).sort((a, b) => Date.parse(a.turno) - Date.parse(b.turno));
  const enviado = r.modo === "enviar";
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Recordatorios de mañana</title><style>${css}
.pastilla.bien{background:#e3f5e9;color:#17663a}@media (prefers-color-scheme:dark){.pastilla.bien{background:#16351f;color:#8fe0ab}}
.avisos{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));gap:20px}
.para{display:flex;justify-content:space-between;gap:12px;font-size:14px;margin-bottom:8px}
.globo{background:#d9fdd3;color:#111b21;border-radius:4px 16px 16px 16px;padding:12px 14px;line-height:1.45}
.botones{display:grid;gap:4px;margin-top:4px}.botones span{background:#d9fdd3;color:#0b6b57;border-radius:12px;padding:8px;text-align:center;font-size:14px;font-weight:500}
li{margin:6px 0}ul{margin:0;padding-left:20px}header .pastilla{margin-left:auto}</style></head><body>
<header><h1>${e(negocio)}</h1><span class="pastilla${enviado ? "" : " aviso"}">${enviado ? "Envío real" : "Ensayo: no se mandó nada"}${demo ? ", con datos inventados" : ""}</span></header>
<main><section><div class="titulo"><h2>${enviado ? "Mensajes enviados" : "A quién le escribiría hoy"}</h2><p>Turnos de mañana, hora de ${e(r.zona.split("/").pop().replaceAll("_", " "))}</p></div>
<div class="avisos">${r.avisos.map((a) => `<div><div class="para"><b>${e(a.fila.nombre)}</b><span class="suave">${e(a.fila.servicio)}</span></div><div class="globo">${e(a.texto)}</div><div class="botones">${botones.map((b) => `<span>${e(b)}</span>`).join("")}</div></div>`).join("") || '<p class="suave">Nadie, por ahora.</p>'}</div></section>
${r.salteados.length ? `<section><h3>No les escribiría</h3><ul>${r.salteados.map((s) => `<li><b>${e(s.fila.nombre || "Sin nombre")}</b>: ${e(s.motivo)}.</li>`).join("")}</ul></section>` : ""}
<section><div class="titulo"><h2>Así queda tu lista en Notion</h2><p>Una fila por persona</p></div><div class="tabla"><table><thead><tr><th>Nombre</th><th>WhatsApp</th><th>Próximo turno</th><th>Servicio</th><th>Estado del turno</th><th>Etapa</th></tr></thead><tbody>
${filas.map((f) => `<tr><td class="nombre">${e(f.nombre || "Sin nombre")}</td><td class="nowrap">${e(f.telefono || f.dicho || "Falta")}</td><td class="nowrap">${e(fecha(f.turno))}</td><td>${e(f.servicio)}</td><td><span class="pastilla ${TONO[f.estado] || ""}">${e(f.estado || ESTADOS.agendado)}</span></td><td>${e(f.etapa)}</td></tr>`).join("")}</tbody></table></div></section></main></body></html>`;
  await writeFile(archivo, html, { mode: 0o600 });
  await chmod(archivo, 0o600);
  return archivo;
}
