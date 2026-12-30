// Una API falsa con las mismas rutas, páginas y unidades de tiempo que la de respond.io.
import http from "node:http";

export async function apiFalsa({ contactos = [], mensajes = {}, usuarios = [], canales = [], antes = () => null } = {}) {
  const pedidos = [];
  const s = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    let cuerpo = "";
    for await (const d of req) cuerpo += d;
    pedidos.push({ metodo: req.method, ruta: url.pathname, cuerpo, auth: req.headers.authorization });
    const forzado = antes({ url, cuerpo, n: pedidos.length });
    if (forzado) { res.writeHead(forzado.status, forzado.headers || {}); return res.end("{}"); }
    const m = url.pathname.match(/^\/contact\/id:(\d+)\/message\/list$/);
    const lista = url.pathname === "/space/user" ? usuarios : url.pathname === "/space/channel" ? canales : m ? mensajes[m[1]] || [] : contactos;
    const clave = m ? "messageId" : "id", limite = Number(url.searchParams.get("limit")), cursor = url.searchParams.get("cursorId");
    const inicio = cursor ? lista.findIndex((x) => String(x[clave]) === cursor) + 1 : 0;
    const items = lista.slice(inicio, inicio + limite);
    const next = inicio + limite < lista.length ? `/v2${url.pathname}?limit=${limite}&cursorId=${items.at(-1)[clave]}` : null;
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ items, pagination: { next, previous: null } }));
  });
  await new Promise((r) => s.listen(0, "127.0.0.1", r));
  return { url: `http://127.0.0.1:${s.address().port}`, pedidos, cerrar: () => { s.closeAllConnections(); s.close(); } };
}

export const mensaje = (t, trafico, extra = {}) => ({
  messageId: t * 1000, channelId: 1, traffic: trafico, message: { type: "text", text: "¿Precio?" },
  sender: trafico === "incoming" ? { source: "contact" } : { source: "user", userId: 7 }, status: [], ...extra,
});
