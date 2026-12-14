// Reserva el siguiente nº de informe (26A1125, 26A1126…) y guarda la cabecera en
// Airtable (base GARANTIAS VOLTA → INFORMES) a través del escenario de Make.
//
// Petición:  POST /api/registrar  { factura, cliente, telefono, pedido, fecha, marca, modelo, voltaje, capacidad, cca, ingen }
// Cabecera:  x-clave: <ACCESS_KEY>
// Respuesta: { numero: "26A1125", correlativo: 1125, id: "rec…" }
import type { Config } from "@netlify/functions"

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  })

const CAMPOS = ["factura", "cliente", "telefono", "pedido", "fecha", "marca", "modelo", "voltaje", "capacidad", "cca", "ingen"]

export default async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405)
  const clave = Netlify.env.get("ACCESS_KEY")
  if (!clave || req.headers.get("x-clave") !== clave) return json({ error: "Clave de acceso incorrecta" }, 401)

  const hook = Netlify.env.get("MAKE_WEBHOOK_URL")
  if (!hook) return json({ error: "Falta configurar MAKE_WEBHOOK_URL en Netlify" }, 500)

  let body: any
  try {
    body = await req.json()
  } catch {
    return json({ error: "Petición no válida" }, 400)
  }
  const datos: Record<string, string> = {}
  for (const c of CAMPOS) datos[c] = String(body[c] ?? "").slice(0, 300)

  try {
    const r = await fetch(hook, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ clave: Netlify.env.get("MAKE_CLAVE"), accion: "registrar", ...datos }),
    })
    const txt = await r.text()
    if (!r.ok) return json({ error: `Make respondió ${r.status}: ${txt.slice(0, 200)}` }, 502)
    const out = JSON.parse(txt)
    if (!out.numero) return json({ error: "Make no devolvió el nº de informe" }, 502)
    return json(out)
  } catch (e: any) {
    return json({ error: e?.message || "Error registrando el informe" }, 502)
  }
}

export const config: Config = { path: "/api/registrar", method: "POST" }
