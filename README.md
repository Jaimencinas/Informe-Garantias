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

## Fase 2 (esta versión): mediciones y repositorio

- **Nº de factura:** el campo viene con `FA` + año + `-` (FA26-, en 2027 FA27-); basta escribir el número.
- **Mediciones** (2º bloque), igual que el Excel original:
  - Se escriben (inicial, final y mínimos): voltaje, % voltaje, CCA 0ºC, CCA -18ºC, desc. 300A 2s y 50s.
  - Se calculan (inicial y final), con las fórmulas de la plantilla:
    % CCA -18 = CCA -18 / CCA cabecera × 100 · % CCA 0 = % CCA -18 + 0,03 · % desc = desc × 100 / mínimo.
  - Mínimos: % fijos por defecto 100 / 85 / 95 / 100 / 100, editables.
- **Repositorio** (pestaña Informes): lista con buscador y filtro por estado
  (*Pendiente estado final* / *Terminado*). Se abre un informe, se completa y se descarga el Excel.
- Airtable INFORMES: campos ESTADO, MEDICIONES (JSON) y ACTUALIZADO.

## Fase 3 (esta versión): plantilla nueva de Jaime (15/12)

- La plantilla (`public/plantilla-informe.xlsx`) sale de "Copia de plantilla informe.xlsx" con todas sus fórmulas.
  Se escribe a mano solo lo que no tiene fórmula:
  - Inicial y final: voltaje, % voltaje, CCA -18ºC, desc. 2s y 50s (CCA 0ºC, % CCA y % desc. se calculan).
  - Mínimos: voltaje, desc. 2s y 50s y los % (100 / 85 / 85 / 100 / 100). CCA 0ºC = K22 × 0,85 y CCA -18ºC = K21 × 0,85.
- Dirección de la factura (B9), dirección nueva a mano (B11), préstamo NP/SP5… (K9), información adicional (B43).
- Observaciones automáticas (B37, B39, B41), editables:
  - OK si en el estado final % voltaje = 100 y % desc. 2s y 50s ≥ 100.
    Frase 1 según % voltaje inicial (0 / 1-99 / 100) + dos frases fijas.
  - NO OK: % voltaje final 100 → "BAJA CAPACIDAD DE DESCARGA"; menor → "CORTOCIRCUITO EN VASO Nº x" (x al azar 1-6, fijo por informe).
- Airtable: campos RESULTADO, DIRECCION, DIRECCION NUEVA, PRESTAMO, OBSERVACIONES, INFO ADICIONAL.
- Script para regenerar la plantilla desde un Excel de Jaime: `scripts/limpiar_plantilla.py origen.xlsx public/plantilla-informe.xlsx`.

## Cambios 17/12/2026

- Teléfono: se quita del nombre del cliente y de la dirección (formatos antiguos "NOMBRE - 661.661.000.", "+34…" en la dirección) y va a TLF. También se quita el DNI/NIE del nombre.
- Facturas web (contacto "TIENDA WEB VOLTA"): canal Web Volta y nombre real sacado de la dirección de envío.
- FECHA del informe = día en que se crea. La fecha de la factura se guarda en Airtable (FECHA FACTURA).
- Descargas mínimas 2s / 50s según capacidad (tabla de Jaime; el límite va al tramo de abajo; fuera de tabla a mano):
  40-55 → 9,70/10,10 · 55-65 → 9,90/10,30 · 65-75 → 10,20/10,60 · 75-90 → 10,40/10,80 · 90-110 → 10,50/10,90 · 115-135 → 10,80/11,20 · 180-240 → 10,90/11,40.
  Se rellenan solas en informes nuevos y se pueden cambiar a mano; no se tocan en informes ya guardados.
- Nº de factura pegado sobre el prefijo ("FA26-FA25-1276") se corrige a FA25-1276.

## Descargas

- **Excel**: plantilla oficial rellenada (JSZip).
- **PDF**: `public/pdf.js` dibuja el informe con jsPDF (`public/vendor/jspdf.umd.min.js`) imitando la plantilla
  (logo `public/logo-volta.jpg`, recuadros, columnas roja/verde, observaciones y texto legal). Texto real, no imagen.
- Desde el informe abierto (botones Excel / PDF; guarda antes si hay cambios) y desde cada fila de la lista.

## Cómo funciona

```
Web (public/index.html)
  └─ /api/facturas-dia  → Make (o Holded directo si hay HOLDED_API_KEY): facturas de un día
       La web busca la factura por interpolación de fechas (Holded no filtra por número)
  └─ /api/informes      → Make → Airtable "GARANTIAS VOLTA / INFORMES": listar, abrir, guardar (nuevo → siguiente nº)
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
