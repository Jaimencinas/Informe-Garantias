// Lógica pura (sin pantalla): leer la factura de Holded y rellenar la plantilla Excel.
// Se usa en la web y en las pruebas.
(function (root) {
  "use strict";

  // Canales: si el contacto de la factura es un marketplace, el cliente real
  // está en la dirección de envío.
  var MARKETPLACES = [
    [/AMAZON/i, "Amazon"],
    [/LEROY/i, "Leroy Merlin"],
    [/MANO\s*A?\s*MANO/i, "ManoMano"],
    [/WORTEN/i, "Worten"],
    [/TEMU/i, "Temu"],
    [/ALIEXPRESS/i, "AliExpress"],
    [/GRUPO\s*ANDR/i, "Grupo Andrés"],
  ];
  var CANALES = ["Amazon", "Web Volta", "Leroy Merlin", "ManoMano", "Worten", "Temu", "AliExpress", "Grupo Andrés", "Tienda", "Otro"];

  function limpiar(t) {
    return String(t == null ? "" : t)
      .replace(/[‎‏ ]/g, " ")
      .replace(/<br\s*\/?>/gi, "\n")
      .trim();
  }
  function num(t) {
    return t == null ? null : Number(String(t).replace(",", "."));
  }

  function parseNumeroFactura(txt) {
    var s = String(txt || "").trim().toUpperCase().replace(/\s+/g, "");
    var m = s.match(/^([A-Z]+)(\d{2})-(\d+)$/);
    if (!m) return null;
    return { texto: s, serie: m[1] + m[2], anio: 2000 + Number(m[2]), n: Number(m[3]) };
  }

  // Voltaje, capacidad y CCA a partir de la descripción del producto:
  // "Batería TUDOR EFB START-STOP TL700 12V 70Ah 720A EN +Dcha. (278x175x190 mm)."
  function specs(texto) {
    var t = limpiar(texto);
    var v = t.match(/(\d+(?:[.,]\d+)?)\s*V(?![a-zA-Z])/);
    var ah = t.match(/(\d+(?:[.,]\d+)?)\s*Ah/i);
    var a = t.match(/(?:^|\s)(\d+)\s*A(?=\s|$|[.,;)])/);
    return { voltaje: v ? num(v[1]) : null, capacidad: ah ? num(ah[1]) : null, cca: a ? num(a[1]) : null };
  }

  // "TUDOR TL700" → marca TUDOR, modelo TL700 ;  "‎LANDPORT MA-LTZ10S-BS." → LANDPORT / MA-LTZ10S-BS
  function marcaModelo(nombre) {
    var t = limpiar(nombre).replace(/\.+$/, "").replace(/\s+/g, " ").trim();
    var i = t.indexOf(" ");
    if (i < 0) return { marca: t.toUpperCase(), modelo: "" };
    return { marca: t.slice(0, i).toUpperCase(), modelo: t.slice(i + 1) };
  }

  function esBateria(p) {
    var t = limpiar(p.desc) + " " + limpiar(p.name);
    return /bater/i.test(t) || /\d\s*V(?![a-zA-Z])/.test(t);
  }

  function fechaTexto(unix) {
    if (!unix) return "";
    var d = new Date(Number(unix) * 1000);
    var f = new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", day: "2-digit", month: "2-digit", year: "numeric" }).format(d);
    return f.replace(/\//g, ".");
  }

  function canalDe(contactName) {
    for (var i = 0; i < MARKETPLACES.length; i++) if (MARKETPLACES[i][0].test(contactName || "")) return MARKETPLACES[i][1];
    return null;
  }

  function datosDeFactura(f) {
    var envio = limpiar(f.shippingData);
    var notas = limpiar(f.notes);
    var lineasEnvio = envio.split(/\n/).map(function (s) { return s.trim(); }).filter(Boolean);
    var marketplace = canalDe(f.contactName);
    var canal = marketplace || "Web Volta";
    var nombre = marketplace ? lineasEnvio[0] || "" : limpiar(f.contactName) || lineasEnvio[0] || "";

    var tel = "";
    var mt = (envio + "\n" + notas).match(/Tel[eé]fono:?\s*([+\d][\d\s]{6,}\d)/i);
    if (mt) tel = mt[1].replace(/\s+/g, "");

    var pedido = "";
    var mp = notas.match(/N[ºo°]\.?\s*(?:de\s*)?Pedido:?\s*([A-Za-z0-9][A-Za-z0-9-]*[A-Za-z0-9])/i);
    if (mp) pedido = mp[1];
    else {
      var mpv = notas.match(/Pedido de venta\s*#\s*([A-Za-z0-9-]+)/i);
      if (mpv) pedido = mpv[1];
    }

    var productos = (f.products || []).map(function (p) {
      var mm = marcaModelo(p.name || p.sku || "");
      var sp = specs(p.desc || p.name || "");
      return {
        nombre: limpiar(p.name || p.sku),
        descripcion: limpiar(p.desc),
        unidades: p.units,
        esBateria: esBateria(p),
        marca: mm.marca,
        modelo: mm.modelo,
        voltaje: sp.voltaje,
        capacidad: sp.capacidad,
        cca: sp.cca,
      };
    });
    var baterias = productos.filter(function (p) { return p.esBateria; });

    return {
      factura: f.docNumber,
      canal: canal,
      nombre: nombre,
      telefono: tel,
      pedido: pedido,
      fecha: fechaTexto(f.date),
      productos: baterias.length ? baterias : productos,
    };
  }

  // ---------- Búsqueda por número (Holded solo filtra por fechas) ----------
  // buscarDia(desdeUnix, hastaUnix) → Promise<{numeros:[], factura:obj|null}>
  function inicioDia(y, m, d) {
    return Math.floor(new Date(y, m, d, 0, 0, 0).getTime() / 1000);
  }

  async function localizarFactura(textoFactura, buscarDia, avisar, hoy) {
    var obj = parseNumeroFactura(textoFactura);
    if (!obj) throw new Error("El número de factura debe tener el formato FA26-44124");
    hoy = hoy || new Date();
    var y = obj.anio;
    var DIA0 = new Date(y, 0, 1);
    var diaIdx = function (i) { return new Date(y, 0, 1 + i); };
    var ultimo = y === hoy.getFullYear() ? Math.floor((new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()) - DIA0) / 86400000) : Math.floor((new Date(y, 11, 31) - DIA0) / 86400000);
    if (ultimo < 0) throw new Error("La factura es de un año futuro");

    var vistos = {}; // idx → {min,max} | "vacio"
    var consultas = 0;
    async function sondear(i) {
      consultas++;
      var d = diaIdx(i);
      if (avisar) avisar(d, consultas);
      var desde = inicioDia(d.getFullYear(), d.getMonth(), d.getDate());
      var r = await buscarDia(desde, desde + 86399, obj.texto);
      if (r.factura) return { encontrada: r.factura };
      var nums = (r.numeros || []).map(parseNumeroFactura).filter(function (x) { return x && x.serie === obj.serie; }).map(function (x) { return x.n; });
      if (!nums.length) { vistos[i] = "vacio"; return {}; }
      var info = { min: Math.min.apply(null, nums), max: Math.max.apply(null, nums) };
      vistos[i] = info;
      return { info: info };
    }

    var lo = { i: -1, n: 0 };
    var hi = null;
    // 1) Ancla superior: el último día con facturas
    for (var k = ultimo; k >= Math.max(0, ultimo - 10) && !hi; k--) {
      var r0 = await sondear(k);
      if (r0.encontrada) return r0.encontrada;
      if (r0.info) {
        if (r0.info.max < obj.n) throw new Error("Esa factura todavía no existe en Holded (la última de la serie " + obj.serie + " es la nº " + r0.info.max + ")");
        if (r0.info.min > obj.n) hi = { i: k, n: r0.info.min };
        else hi = { i: k, n: r0.info.min, dentro: true };
      }
    }
    if (!hi) throw new Error("No encuentro facturas recientes de la serie " + obj.serie);
    if (hi.dentro) throw new Error("No existe la factura " + obj.texto + " en Holded");

    // 2) Interpolación entre anclas
    while (consultas < 30) {
      if (hi.i - lo.i <= 1) break;
      var est = lo.i + Math.round(((obj.n - lo.n) / (hi.n - lo.n)) * (hi.i - lo.i));
      est = Math.min(hi.i - 1, Math.max(lo.i + 1, est));
      // día más cercano a la estimación que no se haya mirado
      var g = null;
      for (var off = 0; off <= hi.i - lo.i; off++) {
        if (est + off < hi.i && vistos[est + off] === undefined) { g = est + off; break; }
        if (est - off > lo.i && vistos[est - off] === undefined) { g = est - off; break; }
      }
      if (g === null) break;
      var r = await sondear(g);
      if (r.encontrada) return r.encontrada;
      if (!r.info) continue;
      if (r.info.max < obj.n) lo = { i: g, n: r.info.max };
      else if (r.info.min > obj.n) hi = { i: g, n: r.info.min };
      else break; // el número cae dentro de ese día pero no está
    }
    // 3) Último recurso: facturas con fecha cambiada → repasar días vecinos
    var centro = lo.i + 1;
    for (var dd = 0; dd <= 4 && consultas < 40; dd++) {
      var cand = [centro + dd, centro - dd - 1];
      for (var c = 0; c < cand.length; c++) {
        var ci = cand[c];
        if (ci < 0 || ci > ultimo || vistos[ci] !== undefined) continue;
        var r2 = await sondear(ci);
        if (r2.encontrada) return r2.encontrada;
      }
    }
    throw new Error("No encuentro la factura " + obj.texto + " en Holded. Revisa el número.");
  }

  // ---------- Excel ----------
  function xmlEsc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function ponerCelda(xml, ref, valor) {
    var re = new RegExp('<c r="' + ref + '"([^>]*?)(?:/>|>[\\s\\S]*?</c>)');
    var m = xml.match(re);
    if (!m) throw new Error("La plantilla no tiene la celda " + ref);
    var attrs = m[1].replace(/\s+t="[^"]*"/, "");
    var nueva;
    if (valor === null || valor === undefined || valor === "") nueva = '<c r="' + ref + '"' + attrs + "/>";
    else if (typeof valor === "number" && isFinite(valor)) nueva = '<c r="' + ref + '"' + attrs + "><v>" + valor + "</v></c>";
    else nueva = '<c r="' + ref + '"' + attrs + ' t="inlineStr"><is><t xml:space="preserve">' + xmlEsc(valor) + "</t></is></c>";
    return xml.replace(re, nueva);
  }
  // ---------- 2º bloque: mediciones (igual que el Excel) ----------
  // Se escriben: volt, pvolt, cca0, cca18, d2, d50 (inicial "i", final "f", mínimos "m").
  // En mínimos los % son valores fijos editables (como en la plantilla).
  var MINIMOS_DEFECTO = { pvolt: 100, pcca0: 85, pcca18: 95, pd2: 100, pd50: 100 };
  var FILAS = [
    { k: "volt", fila: 25, label: "Voltaje", ud: "V" },
    { k: "pvolt", fila: 26, label: "% Voltaje", ud: "%" },
    { k: "cca0", fila: 27, label: "CCA 0ºC", ud: "A" },
    { k: "pcca0", fila: 28, label: "% CCA 0ºC", ud: "%", calc: true },
    { k: "cca18", fila: 29, label: "CCA -18ºC", ud: "A" },
    { k: "pcca18", fila: 30, label: "% CCA -18ºC", ud: "%", calc: true },
    { k: "d2", fila: 31, label: "Desc. 300A 2s", ud: "V" },
    { k: "d50", fila: 32, label: "Desc. 300A 50s", ud: "V" },
    { k: "pd2", fila: 33, label: "Desc. 300A 2s", ud: "%", calc: true },
    { k: "pd50", fila: 34, label: "Desc. 300A 50s", ud: "%", calc: true },
  ];
  function nuevasMediciones() {
    var m = {};
    Object.keys(MINIMOS_DEFECTO).forEach(function (k) { m[k] = MINIMOS_DEFECTO[k]; });
    return { i: {}, f: {}, m: m };
  }
  function esNum(v) { return typeof v === "number" && isFinite(v); }
  // Fórmulas de la plantilla (columnas C y G):
  //   %CCA-18 = CCA-18 / K21 * 100 ; %CCA0 = %CCA-18 + 0,03 ; %Desc = Desc * 100 / mínimo
  function calcularColumna(col, minimos, ccaNominal) {
    var r = {};
    r.pcca18 = esNum(col.cca18) && esNum(ccaNominal) && ccaNominal ? (col.cca18 / ccaNominal) * 100 : null;
    r.pcca0 = esNum(r.pcca18) ? r.pcca18 + 0.03 : null;
    r.pd2 = esNum(col.d2) && esNum(minimos.d2) && minimos.d2 ? (col.d2 * 100) / minimos.d2 : null;
    r.pd50 = esNum(col.d50) && esNum(minimos.d50) && minimos.d50 ? (col.d50 * 100) / minimos.d50 : null;
    return r;
  }

  // Nº de factura: siempre FA + año (2 cifras) + "-". Si escriben solo el número, se añade.
  function prefijoFactura(fecha) {
    return "FA" + String((fecha || new Date()).getFullYear()).slice(2) + "-";
  }
  function normalizarFactura(txt, fecha) {
    var s = String(txt || "").trim().toUpperCase().replace(/\s+/g, "");
    if (/^\d+$/.test(s)) return prefijoFactura(fecha) + s;
    var m = s.match(/^FA(\d{2})-?(\d+)$/);
    if (m) return "FA" + m[1] + "-" + m[2];
    return s;
  }

  function rellenarHoja(xml, c) {
    var celdas = {
      C14: c.cliente, K14: c.factura, C15: c.telefono, K15: c.ingen, C16: c.pedido, K16: c.fecha,
      C19: c.marca, K19: c.voltaje, C20: c.modelo, K20: c.capacidad, C21: c.numero, K21: c.cca,
    };
    var med = c.mediciones;
    if (med) {
      FILAS.forEach(function (f) {
        // C (inicial) y G (final): las filas calculadas conservan la fórmula de la plantilla
        if (!f.calc) {
          celdas["C" + f.fila] = esNum(med.i[f.k]) ? med.i[f.k] : null;
          celdas["G" + f.fila] = esNum(med.f[f.k]) ? med.f[f.k] : null;
        }
        celdas["K" + f.fila] = esNum(med.m[f.k]) ? med.m[f.k] : null;
      });
    }
    Object.keys(celdas).forEach(function (ref) { xml = ponerCelda(xml, ref, celdas[ref]); });
    return xml;
  }

  var api = { CANALES: CANALES, FILAS: FILAS, MINIMOS_DEFECTO: MINIMOS_DEFECTO, nuevasMediciones: nuevasMediciones, calcularColumna: calcularColumna, prefijoFactura: prefijoFactura, normalizarFactura: normalizarFactura, parseNumeroFactura: parseNumeroFactura, specs: specs, marcaModelo: marcaModelo, datosDeFactura: datosDeFactura, localizarFactura: localizarFactura, rellenarHoja: rellenarHoja, fechaTexto: fechaTexto };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Garantias = api;
})(this);
