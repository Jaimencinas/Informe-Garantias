# Informe de garantías · Volta Baterías

Web interna para atención al cliente. El trabajador escribe el nº de factura de Holded
(FA26-44124) y la cabecera del **Informe de revisión** se rellena sola. Al pulsar
**Generar informe** se reserva el nº de informe (26A1125, 26A1126…), se guarda en Airtable
y se descarga el Excel con la plantilla oficial.

## Fase 1 (esta versión): cabecera

| Celda | Origen |
|---|---|
| CLIENTE | Canal + nombre. Si el contacto de Holded es un marketplace (TIENDA AMAZON SELLER, Leroy, Worten…) el nombre sale de la 1ª línea de la dirección de envío; si no, del contacto ("Web Volta - nombre") |
| Nº FACTURA | docNumber |
| TLF | "Teléfono:" de la dirección de envío |
| PEDIDO | "Nº Pedido:" de las notas (si no, el pedido de venta PVA…) |
| INGEN | YAGO (fijo) |
| FECHA | fecha de la factura (dd.mm.aaaa) |
| MARCA / MODELO | nombre del producto (SKU de Holded): 1ª palabra / resto |
| VOLTAJE / CAPACIDAD / CCA -18ºC | descripción del producto: "12V 70Ah 720A EN" |
| CCA 0ºC | fórmula de la plantilla (CCA × 1,15) |
| NÚMERO | correlativo anual: AA + "A" + nº (26A1125). Lo da Airtable |

Todos los campos se pueden corregir antes de generar.

## Cómo funciona

```
Web (public/index.html)
  └─ /api/facturas-dia  → Make (o Holded directo si hay HOLDED_API_KEY): facturas de un día
       La web busca la factura por interpolación de fechas (Holded no filtra por número)
  └─ /api/registrar     → Make → Airtable "GARANTIAS VOLTA / INFORMES": siguiente nº y guarda
  └─ plantilla-informe.xlsx se rellena en el navegador (JSZip) y se descarga
```

- Escenario Make: **GARANTIAS – Web informe: buscar factura Holded + numerar informe** (id 10345104).
- Airtable: base **GARANTIAS VOLTA** (app1O2hw692fYpupw), tabla **INFORMES**.

## Variables de entorno en Netlify (ámbito Functions)

| Variable | Para qué |
|---|---|
| `ACCESS_KEY` | clave que escribe el trabajador la primera vez |
| `MAKE_WEBHOOK_URL` | webhook del escenario de Make |
| `MAKE_CLAVE` | clave compartida que comprueba el escenario |
| `HOLDED_API_KEY` | opcional: búsqueda directa en Holded, más rápida |

Los cambios de variables necesitan un nuevo deploy.

## Pruebas

`node tests/logica.test.cjs`
