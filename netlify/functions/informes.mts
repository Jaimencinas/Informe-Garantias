// Repositorio de informes (Airtable "GARANTIAS VOLTA" → INFORMES, a través de Make).
//
// POST /api/informes   cabecera x-clave: <ACCESS_KEY>
//   { accion: "listar",  buscar?, estado?: "pendientes"|"terminados", offset? }
//   { accion: "obtener", id }
//   { accion: "guardar", id?, informe: { cabecera..., estado, mediciones } }
//   { accion: "eliminar" | "recuperar", id }   (eliminar = marcar como Eliminado, no se borra)
//        sin id → reserva el siguiente nº (26A1126…) y crea el registro
import type { Config } from "@netlify/functions"

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  })

// Campos de Airtable (ids) ↔ nombres en la web
const F = {
  numero: "fldpGXq8PwQWUwc3d",
  anio: "flddKHprio2ezObC6",
  correlativo: "fldHJ4JxsZqMCDmzo",
  factura: "fldjYN5EZKIPF87pe",
  cliente: "fldcJy9aopJNQaAwL",
  telefono: "fldMlxIbwcwJRMHDa",
  pedido: "fldoV7YQgauZGmQqa",
  fecha: "fldgyMWBQwCPU5hcW",
  marca: "fldCAhqAFvsfDahoA",
  modelo: "fldE2EYvgxmzuZuSF",
  voltaje: "fldIIqhIiJo7TVu0g",
  capacidad: "fldDOOe3m1HhjRCK9",
  cca: "fld0O4TzsYJLT52dB",
  ingen: "fldVrmRi09o3bG1LW",
  creado: "fldqJGuvo27rwYg1j",
  estado: "fldKauKJfYvaGSzmW",
  mediciones: "fldI55pJQK0bWsoJO",
  actualizado: "fldqSiq0mGa8bbVVe",
  resultado: "fldUN1TOoWDKBehHS",
  direccion: "fldxi0Q3CiFLbpY5L",
  direccionNueva: "flda1PpdlzkDTJkwd",
  prestamo: "fldNdOq4p4i4YXVBn",
  observaciones: "fldvggxBsLo6XIXGA",
  infoAdicional: "fldiQ6KRKolVt3VhC",
  fechaFactura: "fldwJ3TVqO9kW6HeT",
} as const
const TEXTO = ["factura", "cliente", "telefono", "pedido", "fecha", "marca", "modelo", "ingen", "direccion", "direccionNueva", "prestamo", "fechaFactura"] as const
const TEXTO_LARGO = ["observaciones", "infoAdicional"] as const
const RESULTADOS = ["OK", "NO OK"]
const NUMERO = ["voltaje", "capacidad", "cca"] as const
const ESTADOS = ["Pendiente estado final", "Terminado", "Eliminado"]

async function make(payload: Record<string, unknown>) {
  const hook = Netlify.env.get("MAKE_WEBHOOK_URL")
  if (!hook) throw new Error("Falta configurar MAKE_WEBHOOK_URL en Netlify")
  const r = await fetch(hook, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ clave: Netlify.env.get("MAKE_CLAVE"), ...payload }),
  })
  const txt = await r.text()
  if (!r.ok) throw new Error(`Make respondió ${r.status}: ${txt.slice(0, 200)}`)
  try {
    return JSON.parse(txt)
  } catch {
    throw new Error(`Make no devolvió JSON: ${txt.slice(0, 200)}`)
  }
}
const airtable = (metodo: "GET" | "PATCH", sufijo: string, cuerpo?: unknown) =>
  make({ accion: "airtable", metodo, sufijo, cuerpo: cuerpo ? JSON.stringify(cuerpo) : "" })

// Nombres de columna por si Airtable devuelve los campos por nombre en lugar de por id
const NOMBRES: Record<string, string> = {
  [F.numero]: "Nº INFORME", [F.anio]: "AÑO", [F.correlativo]: "CORRELATIVO", [F.factura]: "Nº FACTURA",
  [F.cliente]: "CLIENTE", [F.telefono]: "TELEFONO", [F.pedido]: "PEDIDO", [F.fecha]: "FECHA",
  [F.marca]: "MARCA", [F.modelo]: "MODELO", [F.voltaje]: "VOLTAJE", [F.capacidad]: "CAPACIDAD",
  [F.cca]: "CCA -18", [F.ingen]: "INGEN", [F.creado]: "CREADO", [F.estado]: "ESTADO",
  [F.mediciones]: "MEDICIONES", [F.actualizado]: "ACTUALIZADO",
  [F.resultado]: "RESULTADO", [F.direccion]: "DIRECCION", [F.direccionNueva]: "DIRECCION NUEVA",
  [F.prestamo]: "PRESTAMO", [F.observaciones]: "OBSERVACIONES", [F.infoAdicional]: "INFO ADICIONAL",
  [F.fechaFactura]: "FECHA FACTURA",
}

function aWeb(rec: any) {
  const crudo = rec.fields || {}
  const f: Record<string, any> = {}
  for (const id of Object.keys(NOMBRES)) f[id] = crudo[id] ?? crudo[NOMBRES[id]]
  const est = f[F.estado]
  let mediciones = null
  try {
    mediciones = f[F.mediciones] ? JSON.parse(f[F.mediciones]) : null
  } catch {}
  return {
    id: rec.id,
    numero: f[F.numero] || "",
    correlativo: f[F.correlativo] ?? null,
    factura: f[F.factura] || "",
    cliente: f[F.cliente] || "",
    telefono: f[F.telefono] || "",
    pedido: f[F.pedido] || "",
    fecha: f[F.fecha] || "",
    marca: f[F.marca] || "",
    modelo: f[F.modelo] || "",
    voltaje: f[F.voltaje] ?? null,
    capacidad: f[F.capacidad] ?? null,
    cca: f[F.cca] ?? null,
    ingen: f[F.ingen] || "",
    creado: f[F.creado] || rec.createdTime || "",
    actualizado: f[F.actualizado] || "",
    estado: typeof est === "string" ? est : est?.name || "",
    resultado: typeof f[F.resultado] === "string" ? f[F.resultado] : f[F.resultado]?.name || "",
    direccion: f[F.direccion] || "",
    direccionNueva: f[F.direccionNueva] || "",
    prestamo: f[F.prestamo] || "",
    observaciones: f[F.observaciones] || "",
    infoAdicional: f[F.infoAdicional] || "",
    fechaFactura: f[F.fechaFactura] || "",
    mediciones,
  }
}

function camposDesdeWeb(inf: any) {
  const out: Record<string, unknown> = {}
  for (const k of TEXTO) if (k in inf) out[F[k]] = String(inf[k] ?? "").slice(0, 300)
  for (const k of NUMERO) if (k in inf) {
    const n = inf[k] === "" || inf[k] === null ? null : Number(inf[k])
    out[F[k]] = Number.isFinite(n as number) ? n : null
  }
  for (const k of TEXTO_LARGO) if (k in inf) out[F[k]] = String(inf[k] ?? "").slice(0, 5000)
  if ("resultado" in inf) out[F.resultado] = RESULTADOS.includes(inf.resultado) ? inf.resultado : null
  if (inf.estado && ESTADOS.includes(inf.estado)) out[F.estado] = inf.estado
  if (inf.mediciones) out[F.mediciones] = JSON.stringify(inf.mediciones).slice(0, 20000)
  out[F.actualizado] = new Date().toISOString()
  return out
}

const limpiarBusqueda = (s: string) => s.replace(/["'\\{}]/g, " ").trim().toLowerCase().slice(0, 60)

export default async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405)
  const clave = Netlify.env.get("ACCESS_KEY")
  if (!clave || req.headers.get("x-clave") !== clave) return json({ error: "Clave de acceso incorrecta" }, 401)
  let body: any
  try {
    body = await req.json()
  } catch {
    return json({ error: "Petición no válida" }, 400)
  }

  try {
    if (body.accion === "listar") {
      const q = new URLSearchParams()
      q.set("pageSize", "50")
      q.set("returnFieldsByFieldId", "true")
      q.append("sort[0][field]", "AÑO")
      q.append("sort[0][direction]", "desc")
      q.append("sort[1][field]", "CORRELATIVO")
      q.append("sort[1][direction]", "desc")
      const cond: string[] = []
      const b = limpiarBusqueda(String(body.buscar || ""))
      if (b) cond.push(`SEARCH("${b}", LOWER({Nº INFORME}&" "&{Nº FACTURA}&" "&{CLIENTE}&" "&{MARCA}&" "&{MODELO}&" "&{PEDIDO}&" "&{TELEFONO}))`)
      if (body.estado === "terminados") cond.push(`{ESTADO}="Terminado"`)
      else if (body.estado === "pendientes") cond.push(`AND({ESTADO}!="Terminado",{ESTADO}!="Eliminado")`)
      else if (body.estado === "eliminados") cond.push(`{ESTADO}="Eliminado"`)
      else cond.push(`{ESTADO}!="Eliminado"`)
      if (cond.length) q.set("filterByFormula", cond.length > 1 ? `AND(${cond.join(",")})` : cond[0])
      if (body.offset) q.set("offset", String(body.offset))
      const r = await airtable("GET", "?" + q.toString())
      return json({ informes: (r.records || []).map(aWeb), offset: r.offset || null })
    }

    if (body.accion === "obtener") {
      if (!/^rec[A-Za-z0-9]{14}$/.test(String(body.id))) return json({ error: "Informe no válido" }, 400)
      const r = await airtable("GET", "/" + body.id + "?returnFieldsByFieldId=true")
      return json({ informe: aWeb(r) })
    }

    if (body.accion === "eliminar" || body.accion === "recuperar") {
      // No se borra de Airtable: se marca como Eliminado (se puede recuperar y el nº no se reutiliza)
      if (!/^rec[A-Za-z0-9]{14}$/.test(String(body.id))) return json({ error: "Informe no válido" }, 400)
      const estado = body.accion === "eliminar" ? "Eliminado" : "Pendiente estado final"
      const r = await airtable("PATCH", "/" + body.id, {
        typecast: true, returnFieldsByFieldId: true,
        fields: { [F.estado]: estado, [F.actualizado]: new Date().toISOString() },
      })
      return json({ informe: aWeb(r) })
    }

    if (body.accion === "guardar") {
      const inf = body.informe || {}
      let id = body.id
      if (id && !/^rec[A-Za-z0-9]{14}$/.test(String(id))) return json({ error: "Informe no válido" }, 400)
      if (!id) {
        // Reserva el nº y crea el registro con la cabecera
        const nuevo = await make({
          accion: "registrar",
          factura: String(inf.factura ?? ""), cliente: String(inf.cliente ?? ""), telefono: String(inf.telefono ?? ""),
          pedido: String(inf.pedido ?? ""), fecha: String(inf.fecha ?? ""), marca: String(inf.marca ?? ""),
          modelo: String(inf.modelo ?? ""), voltaje: inf.voltaje ?? "", capacidad: inf.capacidad ?? "", cca: inf.cca ?? "",
          ingen: String(inf.ingen ?? ""),
        })
        if (!nuevo.id) throw new Error("Make no devolvió el informe creado")
        id = nuevo.id
        if (!inf.estado) inf.estado = "Pendiente estado final"
      }
      const r = await airtable("PATCH", "/" + id, { typecast: true, returnFieldsByFieldId: true, fields: camposDesdeWeb(inf) })
      return json({ informe: aWeb(r) })
    }

    return json({ error: "Acción no válida" }, 400)
  } catch (e: any) {
    return json({ error: e?.message || "Error con el repositorio de informes" }, 502)
  }
}

export const config: Config = { path: "/api/informes", method: "POST" }
