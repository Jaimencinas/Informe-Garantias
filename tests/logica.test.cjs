// Pruebas de la lógica: node tests/logica.test.cjs
const assert = require("assert");
const G = require("../public/logica.js");

const factura = {
  docNumber: "FA26-44124", contactName: "TIENDA AMAZON SELLER", date: 1796943600,
  notes: "Albarán #AA26-51013<br><br>Pedido de venta #PVA26-51013<br><br>Nº Pedido: 403-0000000-0000000.\nGARANTÍA 24 MESES",
  shippingData: "CLIENTE DE PRUEBA\nCalle Falsa 1\nMadrid 28001\nEspaña\nContactar con el comprador:\tCLIENTE\nTeléfono:\t600000000",
  products: [
    { name: "TUDOR TL700", desc: "Batería TUDOR EFB START-STOP TL700 12V 70Ah 720A EN +Dcha. (278x175x190 mm).", units: 1 },
    { name: "Portes", desc: "", units: 1 },
  ],
};
const d = G.datosDeFactura(factura);
assert.strictEqual(d.canal, "Amazon");
assert.strictEqual(d.nombre, "CLIENTE DE PRUEBA");
assert.strictEqual(d.telefono, "600000000");
assert.strictEqual(d.pedido, "403-0000000-0000000");
assert.strictEqual(d.fechaFactura, "11.12.2026"); assert.strictEqual(d.fecha, G.hoyTexto());
assert.strictEqual(d.productos.length, 1);
assert.deepStrictEqual([d.productos[0].marca, d.productos[0].modelo, d.productos[0].voltaje, d.productos[0].capacidad, d.productos[0].cca], ["TUDOR", "TL700", 12, 70, 720]);

const casos = [
  ["Batería VOLTA CLASSIC 12V 95Ah 760A EN +Dcha. (353x175x190 mm).", [12, 95, 760]],
  ["Batería Moto LANDPORT AGM MA-LTZ10S-BS 12V 8,6Ah C10 190A CCA 150x88x93 mm.", [12, 8.6, 190]],
  ["Batería YUASA YTX7A-BS 12V 6Ah 105A EN +Izq (151x88x94 mm).", [12, 6, 105]],
  ["Batería BOSCH S5A08 AGM S&S 12V 70Ah 760A EN +Dcha Medidas: 278x175x190 mm.", [12, 70, 760]],
  ["Batería VOLTA SOLAR AGM 12V 200Ah C100 - 185Ah C20 +Izq. (513x223x223 mm).", [12, 200, null]],
];
for (const [t, esp] of casos) { const s = G.specs(t); assert.deepStrictEqual([s.voltaje, s.capacidad, s.cca], esp, t); }
assert.deepStrictEqual(G.marcaModelo("‎LANDPORT MA-LTZ10S-BS."), { marca: "LANDPORT", modelo: "MA-LTZ10S-BS" });

// Búsqueda simulada: un año de facturas
(async () => {
  const dias = []; let n = 1;
  for (let i = 0; i < 348; i++) { const f = new Date(2026, 0, 1 + i); const k = f.getDay() === 0 ? 0 : 100 + (i * 37) % 80; const arr = []; for (let j = 0; j < k; j++) arr.push(n++); dias.push({ f, arr }); }
  const hoy = new Date(2026, 11, 14);
  for (const t of [1, 777, 20000, n - 1]) {
    let llamadas = 0;
    const buscar = async (desde) => { llamadas++; const dia = dias.find((x) => x.f.getTime() === desde * 1000); const arr = dia ? dia.arr : []; return { numeros: arr.map((v) => "FA26-" + v), factura: arr.includes(t) ? { docNumber: "FA26-" + t } : null }; };
    const r = await G.localizarFactura("FA26-" + t, buscar, null, hoy);
    assert.strictEqual(r.docNumber, "FA26-" + t);
    assert.ok(llamadas <= 8, "demasiadas consultas: " + llamadas);
  }
  await assert.rejects(G.localizarFactura("FA26-" + (n + 3), async (desde) => { const dia = dias.find((x) => x.f.getTime() === desde * 1000); return { numeros: (dia ? dia.arr : []).map((v) => "FA26-" + v), factura: null }; }, null, hoy));
  // Excel
  const xml = '<row><c r="C14" s="77"/><c r="K14" s="59" t="s"><v>3</v></c><c r="C15" s="80"/><c r="K15" s="9"/><c r="C16" s="1"/><c r="K16" s="1"/><c r="C19" s="1"/><c r="K19" s="1"/><c r="C20" s="1"/><c r="K20" s="1"/><c r="C21" s="1"/><c r="K21" s="1"/></row>';
  const out = G.rellenarHoja(xml, { cliente: "Amazon - A & B", factura: "FA26-1", telefono: "600", ingen: "YAGO", pedido: "x", fecha: "11.12.2026", marca: "TUDOR", modelo: "TL700", voltaje: 12, capacidad: 70, cca: 720, numero: "26A1125" });
  assert.ok(out.includes('<c r="C14" s="77" t="inlineStr"><is><t xml:space="preserve">Amazon - A &amp; B</t></is></c>'));
  assert.ok(out.includes('<c r="K21" s="1"><v>720</v></c>'));
  assert.ok(out.includes('<c r="K14" s="59" t="inlineStr">'));
  console.log("OK: todas las pruebas pasan");
})().catch((e) => { console.error(e); process.exit(1); });

// ---------- Fase 2 ----------
(async () => {
  const hoy = new Date(2026, 11, 14);
  assert.strictEqual(G.prefijoFactura(hoy), "FA26-");
  assert.strictEqual(G.prefijoFactura(new Date(2027, 0, 2)), "FA27-");
  assert.strictEqual(G.normalizarFactura("44124", hoy), "FA26-44124");
  assert.strictEqual(G.normalizarFactura("fa26-44124", hoy), "FA26-44124");
  assert.strictEqual(G.normalizarFactura(" Fa26 44124 ", hoy), "FA26-44124");
  assert.strictEqual(G.normalizarFactura("FA2644124", hoy), "FA26-44124");
  assert.strictEqual(G.normalizarFactura("FA26-FA25-1276", hoy), "FA25-1276");
  assert.strictEqual(G.normalizarFactura("FA26-fa25-01276", hoy), "FA25-01276");
  // Fórmulas de la plantilla nueva, con el ejemplo de Jaime (C750D, CCA 700). Valores = Excel recalculado.
  const r2 = (x) => Math.round(x * 100) / 100;
  const med = { i: { volt: 12.45, pvolt: 75, cca18: 633, d2: 0, d50: 0 }, f: { volt: 13.08, pvolt: 100, cca18: 699, d2: 10.45, d50: 10.85 },
    m: { volt: 12.7, pvolt: 100, pcca0: 85, pcca18: 85, d2: 10.2, d50: 10.6, pd2: 100, pd50: 100 } };
  const ci = G.calcularColumna(med.i, med.m, 700), cf = G.calcularColumna(med.f, med.m, 700), cm = G.calcularMinimos(700);
  assert.deepStrictEqual([r2(ci.cca0), r2(ci.pcca0), r2(ci.pcca18), r2(ci.pd2), r2(ci.pd50)], [728.19, 90.46, 90.43, 0, 0]);
  assert.deepStrictEqual([r2(cf.cca0), r2(cf.pcca0), r2(cf.pcca18), r2(cf.pd2), r2(cf.pd50)], [804.09, 99.89, 99.86, 102.45, 102.36]);
  assert.deepStrictEqual([r2(cm.cca0), r2(cm.cca18)], [684.25, 595]);
  // Observaciones
  let o = G.observaciones(med, 700);
  assert.strictEqual(o.resultado, "OK");
  assert.strictEqual(o.textos[0], "Batería en buen estado tras recibirla al 75% de carga, ligeramente sulfatada por la baja carga y sin afectación interna.");
  assert.ok(o.textos[1].startsWith("Tras revisión") && o.textos[2].startsWith("Tras desulfatación"));
  o = G.observaciones({ ...med, i: { ...med.i, pvolt: 0 } }, 700); assert.ok(o.textos[0].includes("al 0% de carga, totalmente sulfatada"));
  o = G.observaciones({ ...med, i: { ...med.i, pvolt: 100 } }, 700); assert.ok(o.textos[0].includes("al 100% de carga, todos los valores superiores"));
  o = G.observaciones({ ...med, f: { ...med.f, d50: 10.5 } }, 700); assert.deepStrictEqual([o.resultado, o.textos[0], o.textos[1]], ["NO OK", "BATERIA NO OK. BAJA CAPACIDAD DE DESCARGA", ""]);
  o = G.observaciones({ ...med, vaso: 4, f: { ...med.f, pvolt: 60 } }, 700); assert.strictEqual(o.textos[0], "BATERIA NO OK. CORTOCIRCUITO EN VASO Nº 4");
  assert.strictEqual(G.observaciones({ ...med, f: {} }, 700), null);
  // Dirección desde la factura
  const d2 = G.datosDeFactura({ docNumber: "FA26-1", contactName: "TIENDA AMAZON SELLER", shippingData: "JOSE MARIA FERRER\nCalle Lucía Guardiola 31 CASA\nJedula, CADIZ 11620\nEspaña\nContactar con el comprador:\tJOSE\nTeléfono:\t675073624", notes: "", products: [] });
  assert.strictEqual(d2.direccion, "Calle Lucía Guardiola 31 CASA, Jedula, CADIZ 11620");
  // 17/12: teléfono fuera de nombre/dirección, web con nombre real, tabla de descargas
  const mk = (c, sd) => G.datosDeFactura({ docNumber: "FA25-1", contactName: c, date: 1736899200, notes: "", shippingData: sd, products: [] });
  let w = mk("TIENDA WEB VOLTA", "JOSÉ PRUEBA ORTIZ - 630.416.664.\nCALLE ÚNICA Nº 15\n01195 SUBIJANA (ÁLAVA).");
  assert.deepStrictEqual([w.canal, w.nombre, w.telefono, w.direccion], ["Web Volta", "JOSÉ PRUEBA ORTIZ", "630416664", "CALLE ÚNICA Nº 15, 01195 SUBIJANA (ÁLAVA)."]);
  w = mk("TIENDA AMAZON SELLER", "DORINA P\n+34628320240\nCALLE DERECHA 14\nALBURQUERQUE,\nBADAJOZ, 06510\nESPAÑA, ,");
  assert.deepStrictEqual([w.telefono, w.direccion], ["+34628320240", "CALLE DERECHA 14, ALBURQUERQUE, BADAJOZ, 06510"]);
  assert.strictEqual(G.quitarTelefonoYDni("ADRIÁN MARTÍN ÁLVAREZ - 75953523W - 669.348.094."), "ADRIÁN MARTÍN ÁLVAREZ");
  const tabla = [[39, null], [40, [9.7, 10.1]], [55, [9.7, 10.1]], [60, [9.9, 10.3]], [75, [10.2, 10.6]], [90, [10.4, 10.8]], [110, [10.5, 10.9]], [112, null], [120, [10.8, 11.2]], [150, null], [200, [10.9, 11.4]], [250, null]];
  for (const [ah, esp] of tabla) { const r = G.descargasMinimas(ah); assert.deepStrictEqual(r ? [r.d2, r.d50] : null, esp, "Ah " + ah); }
  console.log("OK: fase 2");
})().catch((e) => { console.error(e); process.exit(1); });
